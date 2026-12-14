import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { audit } from '../dist/audit.js'
import { inspect, readMap } from '../dist/page.js'
import { isPublic, safePath, target } from '../dist/net.js'
import { html } from '../dist/report.js'
import { checks } from '../dist/model.js'
import { load } from 'cheerio'

test('network policy excludes private, special-purpose, credentialed and action URLs', () => {
  for (const addr of [
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '192.168.1.2',
    '::1',
    '::ffff:10.1.1.1',
    'fd12::5',
    'fe80::1',
    '100.64.1.3',
    '0.0.0.0',
  ])
    assert.equal(isPublic(addr), false, addr)
  assert.equal(isPublic('8.8.8.8'), true)
  for (const url of [
    'file:///tmp/file',
    'https://a:b@example.com',
    'https://example.com:8443/',
    'https://example.com/?key=secret',
  ])
    assert.throws(() => target(url))
  assert.equal(safePath('/logout'), false)
  assert.equal(safePath('/%75nsubscribe'), false)
})
test('XML supports sitemap indexes and rejects entities, malformed and HTML responses', () => {
  assert.deepEqual(
    readMap('<sitemapindex><sitemap><loc>https://s.test/one.xml</loc></sitemap></sitemapindex>'),
    { index: true, urls: ['https://s.test/one.xml'] },
  )
  for (const x of ['<!DOCTYPE x><urlset/>', '<urlset><url></urlset>', '<html></html>'])
    assert.throws(() => readMap(x))
})
test('detect canonical, robots, broken schema and missing accessibility fields', () => {
  const errors = []
  inspect(
    {
      status: 200,
      body: '<html><head><title>Page</title><link rel="alternate" hreflang="en" href="/en"><link rel="canonical" href="/wrong"><script type="application/ld+json">not json</script></head><body><img src="/pic.jpg"></body></html>',
      headers: { 'x-robots-tag': 'noindex, nosnippet' },
      bytes: Buffer.alloc(0),
    },
    '/',
    'https://example.org',
    (r) => errors.push(r),
  )
  for (const r of [
    'index',
    'permissions',
    'canonical',
    'schema',
    'locale',
    'media',
    'html',
    'meta',
    'mobile',
  ])
    assert.ok(errors.includes(r), r)
})
async function fixture(t, handler) {
  const log = []
  const srv = createServer((req, res) => {
    log.push(req.url)
    handler(req.url, res, 'http://' + req.headers.host)
  })
  srv.listen(0, '127.0.0.1')
  await once(srv, 'listening')
  t.after(() => {
    srv.close()
    srv.closeAllConnections()
  })
  return { log, url: 'http://127.0.0.1:' + srv.address().port }
}
test('audit honors robots, checks sitemaps, keeps credentials out, never follows cross-site redirects', async (t) => {
  const { log, url } = await fixture(t, (p, res, base) => {
    if (p === '/robots.txt')
      return res.end(
        'User-agent: *\nDisallow: /private\nUser-agent: OAI-SearchBot\nDisallow: /\nSitemap: ' +
          base +
          '/index.xml',
      )
    if (p === '/index.xml')
      return res.end('<sitemapindex><sitemap><loc>' + base + '/pages.xml</loc></sitemap></sitemapindex>')
    if (p === '/pages.xml') return res.end('<urlset><url><loc>' + base + '/</loc></url></urlset>')
    if (p === '/jump') {
      res.writeHead(302, { Location: 'http://127.0.0.1/hidden?token=privatevalue' })
      return res.end()
    }
    if (p === '/gone') {
      res.writeHead(404)
      return res.end()
    }
    res.setHeader('Content-Type', 'text/html')
    res.end(
      '<title>&lt;script&gt;bad()&lt;/script&gt;</title><h1>Title</h1><p>Info</p><a href="/private">private</a><a href="/jump">link</a><a href="/gone">gone</a><a href="/?token=privatevalue">secret</a><a href="/logout">logout</a>',
    )
  })
  const r = await audit({ url, local: true, render: 0 })
  assert.deepEqual(log, ['/robots.txt', '/index.xml', '/pages.xml', '/', '/jump', '/gone'])
  assert.equal(r.verdict, 'AUDIT ONLY')
  assert.equal(r.coverage.sitemap, 1)
  assert.equal(r.pages[0].access['OAI-SearchBot'], false)
  assert.ok(r.issues.some((i) => i.observed.includes('404')))
  assert.ok(!JSON.stringify(r).includes('privatevalue'))
  assert.equal(checks(r).find((c) => c.key === 'performance').status, 'UNTESTED')
  const $ = load(html(r))
  assert.equal($('script').length, 0)
  assert.ok($('body').text().includes('<script>bad()'))
})
test('sitemap scope respects priorities, coverage, page budget and off-map boundaries', async (t) => {
  const { log, url } = await fixture(t, (p, res, base) => {
    if (p === '/robots.txt') return res.end('User-agent: *\nAllow: /\nSitemap: ' + base + '/map.xml')
    if (p === '/map.xml')
      return res.end(
        '<urlset>' +
          ['/a', '/b', '/c'].map((path) => '<url><loc>' + base + path + '</loc></url>').join('') +
          '</urlset>',
      )
    res.setHeader('Content-Type', 'text/html')
    res.end('<main><h1>Public page</h1><p>Welcome</p><a href="/archive">archive</a></main>')
  })
  const r = await audit({
    url,
    local: true,
    sitemapOnly: true,
    prioritize: ['/b', '/archive'],
    limit: 2,
    render: 0,
  })
  assert.deepEqual(log, ['/robots.txt', '/map.xml', '/b', '/a'])
  assert.equal(r.coverage.scope, 'sitemap')
  assert.equal(r.coverage.discovered, 3)
  assert.equal(r.coverage.processed, 2)
  assert.ok(r.skipped.some((s) => s.includes('/archive')))
  assert.ok(!r.issues.some((i) => i.observed.includes('No crawlable path')))
  assert.match(html(r), /sitemap URLs only/)
})
test('unavailable robots policy stops all content requests', async (t) => {
  const { url, log } = await fixture(t, (_, res) => {
    res.writeHead(503)
    res.end()
  })
  const r = await audit({ url, local: true })
  assert.deepEqual(log, ['/robots.txt'])
  assert.equal(r.pages.length, 0)
  assert.ok(r.issues.some((i) => i.level === 'unknown'))
})
