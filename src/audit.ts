import robotsParser from 'robots-parser'
import { Reader, safePath, target, agent, type ResponseData } from './net.js'
import {
  rules,
  hash,
  msg,
  bots,
  training,
  type Report,
  type Config,
  type Add,
  type Rule,
} from './model.js'
import { inspect, readMap, type Parsed } from './page.js'
import { Render, lab } from './browser.js'

export type Options = {
  url: string
  limit?: number
  render?: number
  sitemapOnly?: boolean
  prioritize?: string[]
  config?: Config
  local?: boolean
  signal?: AbortSignal
}
export async function audit(opt: Options, hops = 0): Promise<Report> {
  const cfg = opt.config
  const start = opt.local ? new URL(opt.url) : target(opt.url)
  const origin = cfg?.origin ?? start.origin
  const client = new Reader(start.origin, opt.local, opt.signal)
  const publicSet = new Set(cfg?.pages.map((p) => p.path))
  const limit = cfg?.pages.length ?? opt.limit ?? 10
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 250) throw Error('Page limit must be 1-250')
  const results: Report = {
    mode: cfg ? (opt.local ? 'preview' : 'live') : 'audit',
    site: origin,
    at: new Date().toISOString(),
    pages: [],
    issues: [],
    checked: [],
    skipped: [],
    metrics: {},
    coverage: {
      scope: cfg ? 'manifest' : opt.sitemapOnly ? 'sitemap' : 'discovery',
      requested: limit,
      discovered: 0,
      processed: 0,
      rendered: 0,
      sitemap: 0,
    },
    fingerprint: '',
    verdict: cfg ? 'BLOCKED' : 'AUDIT ONLY',
    blockers: [],
  }
  const coverage = results.coverage
  const seenIssues = new Set<string>()
  const add: Add = (rule, path, observed, fix, level = 'error', qualifier) => {
    const key = JSON.stringify([rule, path, observed, level])
    if (seenIssues.has(key)) return
    seenIssues.add(key)
    results.issues.push({
      rule,
      path,
      observed: observed.slice(0, 320),
      fix,
      level,
      ...(qualifier ? { needsEvidence: true } : {}),
    })
  }
  const checked = new Set<Rule>()
  const mark = (...r: Rule[]) => r.forEach((key) => checked.add(key))
  const render = new Render()
  let robot = robotsParser(start.origin + '/robots.txt', '')
  let policyKnown = false
  const allowed = (p: string) => safePath(p) && robot.isAllowed(start.origin + p, agent) === true
  const read = async (p: string) => {
    if (!allowed(p)) throw Error('Outside read-only scope or excluded by robots.txt')
    return client.get(p)
  }
  const mapPages = new Set<string>()
  const docs = new Map<string, Parsed>()
  const queue = new Set(cfg ? publicSet : [start.pathname])
  const maps = new Set<string>()
  const fingerprints: Record<string, string> = {}
  const skip = (item: string) => {
    if (results.skipped.length < 25) results.skipped.push(item)
  }
  try {
    if (!opt.local && start.protocol !== 'https:')
      add('status', '/', 'HTTP origin', 'Use HTTPS and re-run on the final host.')
    const rr = await client.get('/robots.txt')
    if (!cfg && !opt.local && hops < 2 && rr.status >= 300 && rr.status < 400 && rr.headers.location) {
      const dest = new URL(rr.headers.location, start.origin)
      if (
        dest.protocol === 'https:' &&
        dest.pathname === '/robots.txt' &&
        !dest.username &&
        !dest.password &&
        dest.origin !== start.origin &&
        dest.hostname.replace(/^www\./, '') === start.hostname.replace(/^www\./, '')
      ) {
        return audit({ ...opt, url: dest.origin + start.pathname }, hops + 1)
      }
    }
    const exists = rr.status === 200
    if (!exists && ![404, 410].includes(rr.status))
      throw Error(
        'Cannot establish robots policy (HTTP ' + rr.status + '). Try the final HTTPS hostname.',
      )
    if (
      exists &&
      (/^\s*</.test(rr.body) ||
        rr.bytes.length > 512000 ||
        rr.body.split('\n').some((l) => l.length > 4096))
    )
      throw Error('Invalid or oversized robots.txt')
    if (!exists)
      add(
        'bots',
        '/robots.txt',
        'No robots.txt. Default crawler access applies.',
        'Publish explicit rules and a sitemap location.',
        'warning',
      )
    robot = robotsParser(start.origin + '/robots.txt', exists ? rr.body : '')
    client.gap = Math.max(client.gap, (robot.getCrawlDelay(agent) ?? 0) * 1000)
    policyKnown = true
    fingerprints['robots.txt'] = hash(rr.bytes)
    mark('bots', 'permissions', 'sitemap')
    const refs = robot.getSitemaps()
    if (!refs.length)
      add(
        'sitemap',
        '/robots.txt',
        'No Sitemap directive',
        'Declare the absolute production sitemap URL.',
        'warning',
      )
    for (const ref of refs.length ? refs : [origin + '/sitemap.xml']) {
      try {
        const u = new URL(ref)
        if (u.origin !== origin || u.search || u.hash || u.username || u.password) throw Error()
        maps.add(u.pathname)
      } catch {
        add(
          'sitemap',
          '/robots.txt',
          'External or invalid sitemap reference',
          'Verify the sitemap host manually or use a same-origin sitemap.',
          'unknown',
        )
      }
    }
    let mapCount = 0
    for (const path of maps) {
      if (++mapCount > 10) {
        add(
          'sitemap',
          path,
          'Sitemap file limit reached',
          'Split the audit into smaller scopes.',
          'unknown',
        )
        break
      }
      try {
        const resp = await read(path)
        if (resp.status !== 200) throw Error('HTTP ' + resp.status)
        const { index, urls } = readMap(resp.body)
        fingerprints['map:' + path] = hash(resp.bytes)
        let invalid = 0
        for (const url of urls) {
          try {
            const u = new URL(url)
            if (u.origin !== origin || u.search || u.hash || u.username || u.password) throw Error()
            if (index) maps.add(u.pathname)
            else mapPages.add(u.pathname)
          } catch {
            invalid++
          }
        }
        if (invalid)
          add(
            'sitemap',
            path,
            invalid + ' URL(s) outside configured origin or path policy',
            'Use canonical production URLs. Review parameterized routes separately.',
          )
      } catch (e) {
        add(
          'sitemap',
          path,
          msg(e),
          'Serve a readable sitemap with absolute loc values.',
          'error',
          'verify',
        )
      }
    }
    coverage.sitemap = mapPages.size
    if (!cfg) {
      if (opt.sitemapOnly && !mapPages.has(start.pathname)) queue.clear()
      for (const p of opt.prioritize ?? []) {
        if (mapPages.has(p)) queue.add(p)
        else skip('Requested path absent from sitemap: ' + p)
      }
      if (opt.sitemapOnly) for (const p of mapPages) queue.add(p)
    }
    if (!mapPages.size)
      add('sitemap', '/sitemap.xml', 'No public page URLs verified', 'Generate a valid XML sitemap.')
    if (cfg) {
      mark('inventory', 'private')
      for (const path of mapPages)
        if (!publicSet.has(path))
          add(
            'inventory',
            path,
            'Unclassified sitemap entry',
            'Add the public route to the manifest or remove it from the sitemap.',
          )
      for (const path of [...cfg.private, ...cfg.removed, ...cfg.redirects.map((r) => r.from)]) {
        const priv = cfg.private.includes(path)
        try {
          const res = await read(path)
          const redir = cfg.redirects.find((r) => r.from === path)
          if (priv && ![401, 403, 404, 410].includes(res.status))
            add(
              'private',
              path,
              'Anonymous HTTP ' + res.status,
              'Return 401, 403 or a not-found response for protected routes.',
            )
          if (cfg.removed.includes(path) && ![404, 410].includes(res.status))
            add('status', path, 'Removed route returned ' + res.status, 'Serve 404 or 410.')
          if (
            redir &&
            (![301, 308].includes(res.status) ||
              !res.headers.location ||
              new URL(res.headers.location, origin + path).href !== origin + redir.to)
          )
            add('status', path, 'Permanent redirect mismatch', 'Redirect directly to ' + redir.to)
        } catch (e) {
          add(priv ? 'private' : 'status', path, msg(e), 'Verify the route anonymously.', 'unknown')
        }
      }
    }
    const processed = new Set<string>()
    while (processed.size < limit) {
      if (opt.signal?.aborted) throw Error('Cancelled')
      const path =
        [...queue].find((p) => !processed.has(p)) ??
        (!cfg ? [...mapPages].find((p) => !processed.has(p)) : undefined)
      if (path === undefined) break
      processed.add(path)
      coverage.processed++
      const spec = cfg?.pages.find((p) => p.path === path)
      const access = Object.fromEntries(
        [...bots, ...training].map((b) => [b, robot.isAllowed(start.origin + path, b) === true]),
      )
      for (const b of cfg?.search ?? bots)
        if (!access[b])
          add(
            'bots',
            path,
            b + ' denied by robots.txt line ' + robot.getMatchingLineNumber(start.origin + path, b),
            'Review the specific user-agent policy for this public page.',
          )
      for (const b of training)
        if (cfg?.training[b] !== undefined && cfg.training[b] !== access[b])
          add(
            'permissions',
            path,
            b + ' differs from the owner policy',
            'Keep model training preferences separate from search.',
          )
      if (!allowed(path)) {
        skip(path)
        add(
          'index',
          path,
          'Not fetched due to robots.txt or read-only policy',
          'Review crawl eligibility.',
          'unknown',
        )
        continue
      }
      let res: ResponseData
      try {
        res = await read(path)
      } catch (e) {
        add(
          'status',
          path,
          msg(e),
          'Check reachability, certificates, response size and crawl limits.',
          'unknown',
        )
        continue
      }
      mark('status')
      if (res.status !== 200) {
        const to = res.headers.location ? new URL(res.headers.location, origin + path) : null
        const redirect = res.status >= 300 && res.status < 400 && to
        if (
          !cfg &&
          !opt.local &&
          hops < 2 &&
          redirect &&
          to &&
          processed.size === 1 &&
          to.protocol === 'https:' &&
          to.origin !== origin &&
          to.hostname.replace(/^www\./, '') === start.hostname.replace(/^www\./, '') &&
          !to.username &&
          !to.password &&
          !to.search
        )
          return audit({ ...opt, url: to.href }, hops + 1)
        add(
          'status',
          path,
          'HTTP ' + res.status + (to ? ' to ' + to.origin + to.pathname : ''),
          redirect
            ? 'Link directly to the final page. For a host redirect, scan the destination origin.'
            : 'Serve a valid page or remove broken references.',
          redirect && !cfg && !mapPages.has(path) ? 'warning' : 'error',
        )
        if (!cfg && !opt.sitemapOnly && to?.origin === origin && !to.search) queue.add(to.pathname)
        continue
      }
      if (!/text\/html|application\/xhtml\+xml/i.test(res.headers['content-type'] ?? '')) {
        add(
          'status',
          path,
          'Expected HTML',
          'Check the content type or exclude non-page resources.',
          cfg ? 'error' : 'warning',
        )
        continue
      }
      if (cfg?.releaseId && res.headers['x-seo-release'] !== cfg.releaseId)
        add(
          'inventory',
          path,
          'Release identifier mismatch',
          'Return the same X-SEO-Release on the preview and production build.',
        )
      const doc = inspect(res, path, origin, add, spec)
      const page = doc.page
      page.access = access
      docs.set(path, doc)
      results.pages.push(page)
      fingerprints['page:' + path] = cfg?.releaseId ?? page.digest
      mark('index', 'canonical', 'links', 'html', 'meta', 'locale', 'media')
      if (page.schemas.length || spec?.schema) mark('schema')
      if (spec?.facts.length) mark('facts')
      if (!mapPages.has(path))
        add(
          'sitemap',
          path,
          'Absent from sitemap',
          'Include the canonical URL if it should appear in search.',
          cfg ? 'error' : 'warning',
        )
      if (doc.taskLinks.length)
        add(
          'links',
          path,
          'Parameterized links require review',
          'Check filter and pagination URLs separately.',
          'warning',
          'verify',
        )
      for (const link of page.links) {
        if (!cfg) {
          if (!opt.sitemapOnly) queue.add(link)
        } else if (!publicSet.has(link) && !cfg.private.includes(link))
          add(
            'links',
            path,
            'Unclassified or obsolete link to ' + link,
            'Register the route or update the link.',
          )
      }
      for (const prior of results.pages.slice(0, -1)) {
        for (const key of ['title', 'description'] as const)
          if (page[key] && prior[key] === page[key])
            add(
              'meta',
              path,
              'Duplicate ' + key + ' with ' + prior.path,
              'Differentiate pages or consolidate duplicates.',
              key === 'title' ? 'error' : 'warning',
            )
      }
      if (cfg || processed.size <= (opt.render ?? 1)) {
        try {
          await render.test(client, res, page, add, allowed, spec)
          coverage.rendered++
          mark('mobile', 'interaction')
        } catch (e) {
          add(
            'mobile',
            path,
            msg(e),
            'Install Chromium and rerun both browser views. Check blocked navigation or task selector.',
            'unknown',
          )
        }
      }
    }
    coverage.discovered = new Set([...queue, ...mapPages]).size
    if (!cfg && coverage.discovered > processed.size)
      skip(`${coverage.discovered - processed.size} additional discovered paths beyond page limit`)
    const reachable = new Set([start.pathname])
    for (const path of reachable)
      for (const link of docs.get(path)?.page.links ?? []) reachable.add(link)
    for (const [path, doc] of docs) {
      if (docs.has(start.pathname) && !reachable.has(path))
        add(
          'links',
          path,
          'No crawlable path from entry URL',
          'Add a relevant internal link.',
          cfg ? 'error' : 'warning',
          cfg ? undefined : 'verify',
        )
      for (const other of doc.alternates.values()) {
        const u = new URL(other)
        const dest = u.origin === origin ? docs.get(u.pathname) : undefined
        if (!dest)
          add(
            'locale',
            path,
            'Unverified alternate at ' + u.origin + u.pathname,
            'Check all alternate URLs together.',
            cfg ? 'unknown' : 'warning',
            'verify',
          )
        else if (![...dest.alternates.values()].includes(origin + path))
          add('locale', path, 'Missing return hreflang from ' + u.pathname, 'Add reciprocal hreflang.')
      }
    }
    if (cfg && opt.local) {
      for (const page of results.pages) {
        if (opt.signal?.aborted) throw Error('Cancelled')
        try {
          results.metrics[page.path] = await lab(start.origin + page.path, cfg.budgets, add)
          mark('performance')
        } catch (e) {
          add(
            'performance',
            page.path,
            msg(e),
            'Run the trusted preview with Lighthouse and Chromium installed.',
            'unknown',
          )
        }
      }
    }
  } catch (e) {
    add(
      policyKnown ? 'inventory' : 'bots',
      '/',
      msg(e),
      'Resolve the incomplete run before trusting this report.',
      'unknown',
    )
  } finally {
    await render.close()
  }
  if (!results.pages.length)
    add(
      'inventory',
      start.pathname,
      'No HTML pages inspected',
      'Check the final URL and crawl permissions.',
      'unknown',
    )
  if (cfg) {
    if (results.pages.length !== limit || coverage.rendered !== limit)
      add(
        'inventory',
        '/',
        'Incomplete page or browser coverage',
        'Verify every declared public route.',
        'unknown',
      )
    if (opt.local && Object.keys(results.metrics).length !== limit)
      add(
        'performance',
        '/',
        'Incomplete lab results',
        'Collect budgets on every declared page.',
        'unknown',
      )
    if (!cfg.pages.some((p) => p.task))
      add(
        'interaction',
        '/',
        'No primary task selector declared',
        'Set task on at least one page.',
        'unknown',
      )
    for (const p of cfg.pages)
      if (!p.facts.length)
        add(
          'facts',
          p.path,
          'No approved visible facts specified',
          'Set facts for every public page.',
          'unknown',
        )
    results.notApplicable = []
    if (!cfg.pages.some((p) => p.schema) && !results.pages.some((p) => p.schemas.length))
      results.notApplicable.push('schema')
    if (cfg.private.length === 0) results.notApplicable.push('private')
  }
  results.checked = (Object.keys(rules) as Rule[]).filter((r) => checked.has(r))
  results.fingerprint = hash(JSON.stringify(Object.entries(fingerprints).sort()))
  return results
}
