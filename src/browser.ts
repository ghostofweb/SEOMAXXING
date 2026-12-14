import { chromium, type Browser } from 'playwright'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { clean, type Add, type Spec, type Page, type Config } from './model.js'
import type { Reader, ResponseData } from './net.js'

export class Render {
  private browser?: Browser
  private cache = new Map<string, Promise<ResponseData>>()
  async close() {
    await this.browser?.close()
  }
  async test(
    client: Reader,
    raw: ResponseData,
    page: Page,
    add: Add,
    allowed: (p: string) => boolean,
    spec?: Spec,
  ) {
    const browser = (this.browser ??= await chromium.launch({
      chromiumSandbox: true,
      args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
    }))
    const path = page.path
    const url = client.origin + path
    const names = new Map<string, string[]>()
    for (const mobile of [false, true]) {
      const ctx = await browser.newContext({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
        acceptDownloads: false,
        serviceWorkers: 'block',
      })
      const missing = new Set<string>()
      const external = new Set<string>()
      try {
        await ctx.routeWebSocket(/.*/, (s) => s.close())
        await ctx.route('**/*', async (route) => {
          const req = route.request()
          try {
            const u = new URL(req.url())
            if (req.method() !== 'GET' || (req.isNavigationRequest() && u.href !== url))
              return await route.abort()
            if (u.origin !== client.origin || !allowed(u.pathname + u.search)) {
              if (['script', 'stylesheet', 'fetch', 'xhr', 'image'].includes(req.resourceType()))
                external.add(u.hostname)
              return await route.abort()
            }
            let response = raw
            if (u.href !== url) {
              if (this.cache.size >= 125 && !this.cache.has(u.href))
                throw Error('Asset budget exhausted')
              if (!this.cache.has(u.href)) this.cache.set(u.href, client.get(u.href, true))
              response = await this.cache.get(u.href)!
            }
            if (response.status >= 300 && response.status < 400) {
              missing.add(u.pathname)
              return await route.abort()
            }
            if (response.status >= 400) missing.add(u.pathname)
            await route.fulfill({
              status: response.status,
              headers: response.headers,
              body: response.bytes,
            })
          } catch {
            missing.add(new URL(req.url()).pathname)
            await route.abort().catch(() => {})
          }
        })
        const p = await ctx.newPage()
        p.setDefaultTimeout(10000)
        await p.goto(url, { waitUntil: 'domcontentloaded' })
        await p.waitForLoadState('load', { timeout: 6000 })
        await p.waitForTimeout(350)
        const data = await p.evaluate(() => {
          const norm = (value: string) => value.replace(/\s+/g, ' ').trim()
          const body = norm(document.body.innerText)
          const controls = [
            ...document.querySelectorAll<HTMLElement>(
              'a[href],button,input:not([type=hidden]),select,textarea,[role=button]',
            ),
          ].filter((e) => e.getClientRects().length && !e.matches(':disabled'))

          return {
            body,
            title: norm(document.title),
            overflow: document.documentElement.scrollWidth > innerWidth + 2,
            canonical: document
              .querySelector<HTMLLinkElement>('link[rel~=canonical]')
              ?.getAttribute('href'),
            directives: [
              ...document.querySelectorAll<HTMLMetaElement>(
                'meta[name=robots i],meta[name=googlebot i]',
              ),
            ]
              .map((el) => el.content)
              .join(' '),
            broken: [...document.images].filter(
              (i) =>
                i.currentSrc &&
                i.complete &&
                !i.naturalWidth &&
                new URL(i.currentSrc).origin === location.origin,
            ).length,
            keyboard: controls.filter((e) => e.tabIndex < 0 && !e.closest('[aria-hidden=true], [inert]'))
              .length,
            controls: controls.length,
            links: [...document.links]
              .filter((a) => a.origin === location.origin)
              .map((a) => a.pathname),
          }
        })
        if (data.overflow)
          add(
            'mobile',
            path,
            'Horizontal overflow at ' + (mobile ? '390' : '1366') + 'px',
            'Fix the layout or constrain wide elements.',
          )
        if (
          data.title !== page.title ||
          /\b(noindex|none)\b/i.test(data.directives) ||
          (data.canonical && new URL(data.canonical, url).href !== page.canonical)
        )
          add(
            'html',
            path,
            'Rendered metadata conflicts with source',
            'Keep metadata stable during hydration.',
          )
        if (!data.body || !data.body.includes(page.heading))
          add(
            'html',
            path,
            'Initial heading absent from visible page',
            'Keep the public answer visible after scripts run.',
          )

        for (const f of spec?.facts ?? [])
          if (!data.body.includes(clean(f)))
            add(
              'facts',
              path,
              'Rendered page missing ' + f.slice(0, 90),
              'Show approved facts in both views.',
            )
        for (const role of [
          'link',
          'button',
          'textbox',
          'combobox',
          'checkbox',
          'radio',
          'searchbox',
        ] as const) {
          const unnamed = await p
            .getByRole(role, { name: '', exact: true })
            .evaluateAll((els) =>
              els
                .filter((el) => el.getClientRects().length > 0)
                .map(
                  (el) =>
                    el.localName +
                    (el.id ? '#' + el.id : el.classList.length ? '.' + el.classList[0] : ''),
                ),
            )
          if (unnamed.length) {
            const key = unnamed.length + ' unnamed ' + role + ' (' + unnamed.slice(0, 3).join(', ') + ')'
            names.set(key, [...(names.get(key) ?? []), mobile ? 'mobile' : 'desktop'])
          }
        }
        if (data.keyboard)
          add(
            'interaction',
            path,
            'Controls outside keyboard order',
            'Check intentional focus management.',
            'warning',
            'verify',
          )
        if (data.controls) {
          await p.keyboard.press('Tab')
          if (await p.evaluate(() => document.activeElement === document.body))
            add('interaction', path, 'First Tab did not focus a control', 'Review keyboard navigation.')
        }
        if (spec?.task) {
          const task = p.locator(spec.task)
          if ((await task.count()) !== 1 || !(await task.isVisible()) || !(await task.isEnabled()))
            add(
              'interaction',
              path,
              'Primary action absent, ambiguous or disabled',
              'Provide a unique visible, enabled primary control.',
            )
          else await task.click({ trial: true, timeout: 2000 })
        }
        if (data.broken || missing.size)
          add(
            'media',
            path,
            'Broken or unavailable resources: ' +
              ([...missing].slice(0, 4).join(', ') || 'image decode'),
            'Fix asset URLs and delivery.',
          )
        if (external.size)
          add(
            'html',
            path,
            'Isolated browser skipped resources from ' + [...external].slice(0, 4).join(', '),
            'Confirm third-party dependencies independently.',
            'warning',
            'verify',
          )
        if (page.links.some((l) => !data.links.includes(l)))
          add(
            'links',
            path,
            'Internal links removed after rendering',
            'Review hydrated navigation and mobile links.',
            'warning',
          )
      } finally {
        await ctx.close()
      }
    }
    for (const [label, views] of names)
      add(
        'interaction',
        path,
        label + ' on ' + views.join(' and '),
        'Give the control a visible label or an accessible name such as aria-label.',
      )
  }
}

// Lighthouse runs exclusively on a configured, trusted loopback build.
export async function lab(url: string, budgets: Config['budgets'], add: Add) {
  if (new URL(url).hostname !== '127.0.0.1') throw Error('Expected local preview')
  const { default: lighthouse } = await import('lighthouse')
  // The Playwright pipe can be ready before Chromium starts its HTTP endpoint.
  // Ask the OS for an ephemeral loopback port instead of relying on a profile file.
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const address = socket.address()
  await new Promise<void>((resolve, reject) => socket.close((e) => (e ? reject(e) : resolve())))
  if (!address || typeof address === 'string') throw Error('No loopback port available')
  const port = address.port
  const browser = await chromium.launch({
    args: ['--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port],
    chromiumSandbox: true,
  })
  try {
    const deadline = Date.now() + 10000
    while (true) {
      const ready = await fetch('http://127.0.0.1:' + port + '/json/version', {
        signal: AbortSignal.timeout(500),
        redirect: 'error',
      })
        .then(
          async (res) =>
            res.ok && !!((await res.json()) as { webSocketDebuggerUrl?: string }).webSocketDebuggerUrl,
        )
        .catch(() => false)
      if (ready) break
      if (Date.now() >= deadline) throw Error('Timed out starting the local Lighthouse browser')
      await delay(100)
    }
    const run = await lighthouse(url, {
      port,
      logLevel: 'error',
      onlyAudits: ['largest-contentful-paint', 'cumulative-layout-shift', 'total-blocking-time'],
      maxWaitForLoad: 15000,
    })
    const a = run?.lhr.audits
    if (!a || run?.lhr.runtimeError || run?.lhr.finalDisplayedUrl !== url)
      throw Error(run?.lhr.runtimeError?.message ?? 'Incomplete Lighthouse navigation')
    const metrics = {
      lcpMs: a['largest-contentful-paint'].numericValue!,
      cls: a['cumulative-layout-shift'].numericValue!,
      tbtMs: a['total-blocking-time'].numericValue!,
    }
    for (const key of Object.keys(metrics) as (keyof typeof metrics)[]) {
      if (!Number.isFinite(metrics[key])) throw Error('No value for ' + key)
      if (metrics[key] > budgets[key])
        add(
          'performance',
          new URL(url).pathname,
          `${key} ${metrics[key].toFixed(3)} exceeds ${budgets[key]}`,
          'Improve loading, layout stability or main-thread work. Rerun the same budget.',
        )
    }
    return metrics
  } finally {
    await browser.close()
  }
}
