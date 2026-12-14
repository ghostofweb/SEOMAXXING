import { load } from 'cheerio'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { clean, hash, type Spec, type Add, type Page } from './model.js'
import { safePath, type ResponseData } from './net.js'

export function readMap(xml: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true)
    throw Error('Invalid or unsupported XML')
  const tree = new XMLParser({ removeNSPrefix: true, parseTagValue: false, trimValues: true }).parse(xml)
  const index = tree.sitemapindex !== undefined
  const rows = index ? tree.sitemapindex?.sitemap : tree.urlset?.url
  const items = [rows].flat()
  if (!rows || items.length > 50000 || items.some((row) => typeof row?.loc !== 'string'))
    throw Error('Expected sitemapindex or urlset with loc elements')
  return { index, urls: items.map((row) => row.loc as string) as string[] }
}
export const linkURL = (href: string | undefined, base: string) => {
  try {
    return href ? new URL(href.trim(), base) : null
  } catch {
    return null
  }
}
const textOf = (s?: string) => clean(s ?? '')
const excludeFile =
  /\.(?:gif|png|jpe?g|webp|svg|ico|pdf|xml|json|css|js|avif|zip|webm|mp[34]|txt|woff2?|csv)$/i
export type Parsed = { page: Page; text: string; alternates: Map<string, string>; taskLinks: string[] }

export function inspect(res: ResponseData, path: string, origin: string, add: Add, spec?: Spec): Parsed {
  const $ = load(res.body)
  const full = origin + path
  const base = linkURL($('base[href]').attr('href'), full)?.href ?? full
  const title = clean($('head title').first().text())
  const description = textOf($('meta[name="description" i]').first().attr('content'))
  if (
    $('head title').length !== 1 ||
    !title ||
    $('meta[name="description" i]').length !== 1 ||
    !description
  )
    add(
      'meta',
      path,
      `Found ${$('head title').length} title(s), ${$('meta[name="description" i]').length} description(s). ${!title ? 'Missing title.' : ''} ${!description ? 'Missing description.' : ''}`,
      'Write a distinct, nonempty title and description in the initial head.',
    )
  if (
    (spec?.title && title !== clean(spec.title)) ||
    (spec?.description && description !== clean(spec.description))
  )
    add('meta', path, 'Head differs from approved copy', 'Use the configured title and description.')
  if (!$('html').attr('lang') || (spec?.lang && $('html').attr('lang') !== spec.lang))
    add('locale', path, 'Missing or unexpected html lang', 'Set the language of this page.')
  if (!/width\s*=\s*device-width/i.test($('meta[name=viewport]').attr('content') ?? ''))
    add('mobile', path, 'Missing device-width viewport', 'Add a responsive viewport meta tag.')
  const canon = $('link[rel~="canonical" i]')
    .toArray()
    .map((el) => $(el).attr('href') ?? '')
  for (const m of (res.headers.link ?? '').matchAll(/<([^>]+)>\s*;\s*rel=["']?canonical\b/gi))
    canon.push(m[1])
  const canonical = linkURL(canon[0], base)
  if (
    canon.length !== 1 ||
    canonical?.href !== full ||
    (!$('head link[rel~="canonical" i]').length && !res.headers.link)
  )
    add(
      'canonical',
      path,
      `Expected one canonical, found ${canon.length}${canonical ? ' targeting ' + canonical.origin + canonical.pathname : ''}`,
      `Consolidate duplicate URLs or declare ${full} for this public route.`,
    )
  const directives = [res.headers['x-robots-tag'] ?? '']
  $('meta[name]').each((_, el) => {
    if (
      /^(robots|googlebot|bingbot|oai-searchbot|claude-searchbot|perplexitybot)$/i.test(
        $(el).attr('name')!,
      )
    )
      directives.push($(el).attr('content') ?? '')
  })
  for (const value of directives) {
    if (/\b(noindex|none)\b/i.test(value))
      add(
        'index',
        path,
        'Indexing restriction: ' + value.slice(0, 100),
        'Remove unintended noindex in the HTML or response header.',
      )
    if (/nosnippet|max-snippet\s*:\s*0\b/i.test(value))
      add(
        'permissions',
        path,
        'Snippets restricted: ' + value.slice(0, 100),
        'Review whether this page should allow search snippets.',
      )
    if (/\bnofollow\b/i.test(value))
      add('links', path, 'Page-wide nofollow', 'Check discovery of linked pages.', 'warning')
  }
  const alternates = new Map<string, string>()
  $('link[hreflang][rel~="alternate" i]').each((_, el) => {
    const lang = $(el).attr('hreflang')!.toLowerCase()
    const dest = linkURL($(el).attr('href'), base)
    if (!dest || !lang || alternates.has(lang))
      add('locale', path, 'Invalid or duplicate hreflang', 'Use one absolute target per language.')
    else alternates.set(lang, dest.href)
  })
  if (alternates.size && ![...alternates.values()].includes(full))
    add('locale', path, 'Missing self hreflang', 'Include this version in the language cluster.')
  const links = new Set<string>(),
    taskLinks: string[] = []
  $('a[href]').each((_, a) => {
    const u = linkURL($(a).attr('href'), base)
    if (!u || u.origin !== origin || u.username || u.password) return
    if (u.search) {
      if (!/^(utm_|gclid|fbclid)/i.test(u.search.slice(1))) taskLinks.push(u.pathname)
      return
    }
    if (!excludeFile.test(u.pathname) && safePath(u.pathname)) links.add(u.pathname)
  })
  const schemaTypes = new Set<string>()
  let match = !spec?.schema
  const values: Record<string, unknown>[] = []
  function visit(node: any, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 12) return
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, depth + 1))
      return
    }
    if (node['@graph']) visit(node['@graph'], depth + 1)
    if (node.mainEntity) visit(node.mainEntity, depth + 1)
    if (node.about) visit(node.about, depth + 1)
    if (node['@type']) {
      values.push(node)
      for (const t of [node['@type']].flat()) if (typeof t === 'string' && t.trim()) schemaTypes.add(t)
    }
  }
  $('script[type="application/ld+json" i]').each((_, s) => {
    try {
      const obj = JSON.parse($(s).text())
      const before = values.length
      visit(obj)
      if (values.length === before) throw Error()
      if (
        spec?.schema &&
        Object.entries(spec.schema).every(([k, v]) => JSON.stringify(obj[k]) === JSON.stringify(v))
      )
        match = true
    } catch {
      add(
        'schema',
        path,
        'Unreadable JSON-LD or missing @type',
        'Supply valid typed JSON-LD matching visible information.',
      )
    }
  })
  if (!match)
    add(
      'schema',
      path,
      'Approved JSON-LD absent or different',
      'Publish the reviewed schema for this route.',
    )
  $('script,style,noscript,template,[hidden]').remove()
  $('br').replaceWith(' ')
  const text = clean($('body').text())
  const heading = clean($('h1').first().text())
  if (!heading || !text.replace(heading, '').trim())
    add(
      'html',
      path,
      'No primary heading or supporting HTML text',
      'Render a meaningful H1 and primary copy on the server or at build time.',
    )
  if ($('h1').length > 1)
    add('html', path, 'Multiple H1 elements', 'Check that the heading hierarchy is clear.', 'warning')
  for (const fact of spec?.facts ?? [])
    if (!text.includes(clean(fact)))
      add(
        'facts',
        path,
        'Missing required text: ' + fact.slice(0, 90),
        'Include the approved claim in the initial HTML.',
      )
  for (const item of values) {
    if (['Product', 'Article', 'LocalBusiness'].includes(String(item['@type']))) {
      const name = item.name ?? item.headline
      if (typeof name !== 'string' || !name || !text.toLowerCase().includes(clean(name).toLowerCase()))
        add(
          'schema',
          path,
          'Entity name or headline missing in schema or page',
          'Align structured data with visible facts.',
        )
    }
    const offers = item.offers as any
    for (const offer of [offers].flat()) {
      if (offer?.price != null && !text.replaceAll(',', '').includes(String(offer.price)))
        add(
          'schema',
          path,
          'Could not confirm offer price in the HTML',
          'Review currency formatting and displayed price.',
          'warning',
          'verify',
        )
    }
  }
  const lead = $('main img,article img').first()
  if (
    lead.attr('data-src') &&
    (!lead.attr('src') || lead.attr('src')?.startsWith('data:')) &&
    !lead.closest('picture').length
  )
    add(
      'media',
      path,
      'First content image uses a JavaScript placeholder',
      'Check which image paints first. Exclude above-the-fold hero images from lazy loading and serve real src and srcset values.',
      'warning',
    )
  if ($('img:not([alt])').length)
    add(
      'media',
      path,
      'Image missing alt attribute',
      'Describe meaningful images. Use empty alt on decorative images.',
    )
  if ($('img:not([width]),img:not([height])').length)
    add(
      'media',
      path,
      'Some images lack width or height',
      'Reserve space in HTML or CSS to prevent shifts.',
      'warning',
    )
  if (
    $('img[width]')
      .toArray()
      .some(
        (el) =>
          Number($(el).attr('width')) > 800 &&
          !$(el).attr('srcset') &&
          !$(el).attr('data-srcset') &&
          !/\.svg(?:[?#]|$)/i.test($(el).attr('data-src') || $(el).attr('src') || '') &&
          !$(el).closest('picture').length,
      )
  )
    add('media', path, 'Large image without responsive sources', 'Consider sizes and srcset.', 'warning')
  return {
    page: {
      path,
      status: res.status,
      title,
      heading,
      description,
      canonical: canonical ? canonical.origin + canonical.pathname : '',
      links: [...links],
      schemas: [...schemaTypes],
      access: {},
      digest: hash(res.bytes),
    },
    text,
    alternates,
    taskLinks,
  }
}
