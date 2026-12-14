import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from 'cheerio'
import { rating, ratingText } from '../dist/score.js'
import { inspect } from '../dist/page.js'
import { html, summary } from '../dist/report.js'

const report = () => ({
  mode: 'audit',
  site: 'https://example.org',
  at: new Date(0).toISOString(),
  verdict: 'AUDIT ONLY',
  blockers: [],
  coverage: { scope: 'discovery', discovered: 3, sitemap: 3, rendered: 1 },
  checked: ['canonical', 'media', 'html', 'index', 'private'],
  notApplicable: ['private'],
  skipped: [],
  metrics: {},
  pages: [
    {
      path: '/',
      status: 200,
      title: 'Home',
      description: 'Text',
      heading: 'Home',
      canonical: 'https://example.org/',
      schemas: [],
      links: [],
      access: {},
    },
  ],
  issues: [
    { rule: 'media', level: 'warning', path: '/', observed: 'Size', fix: 'Add dimensions' },
    {
      rule: 'html',
      level: 'warning',
      path: '/',
      observed: 'External resource',
      fix: 'Check independently',
      needsEvidence: true,
    },
    { rule: 'index', level: 'error', path: '/', observed: 'noindex', fix: 'Review' },
  ],
})
test('a transparent technical score counts check groups once and reserves policy and evidence decisions', () => {
  const r = report()
  const before = structuredClone(r)
  const s = rating(r)
  assert.equal(s.current, 5)
  assert.equal(s.potential, 6.3)
  assert.equal(s.assessed, 4)
  assert.deepEqual(
    s.fixes.map((f) => f.rule),
    ['media'],
  )
  assert.deepEqual(s.notApplicable, ['private'])
  assert.ok(s.untested.includes('performance'))
  assert.deepEqual(r, before)
  r.issues.push({ ...r.issues[0], path: '/<img onerror=alert()>' })
  assert.deepEqual(rating(r), s)
  const $ = load(html(r))
  assert.equal($('article').length, 3)
  assert.equal($('img').length, 0)
  assert.match($('article details').text(), /2 affected paths/)
  assert.match(summary(r), /Current 5\.0\/10 \| Potential 6\.3\/10/)
})
test('unknown and missing evidence cannot earn a projected pass, empty scans remain unscored', () => {
  const r = report()
  r.issues.push({ ...r.issues[0], level: 'unknown' })
  const score = rating(r)
  assert.equal(score.unknown, 1)
  assert.equal(score.current, 3.8)
  assert.equal(score.potential, score.current)
  r.pages = []
  assert.equal(rating(r).current, null)
  assert.equal(rating(r).potential, null)
  assert.match(ratingText(rating(r)), /unavailable/)
})
test('technical perfection alone cannot change a release decision', () => {
  const r = report()
  r.issues = []
  r.verdict = 'BLOCKED'
  r.blockers = ['Human sign-off missing']
  assert.equal(rating(r).current, 10)
  assert.equal(rating(r).potential, 10)
  assert.match(summary(r), /^BLOCKED/)
  assert.match(html(r), /Human sign-off missing/)
})
test('inspect handles heading breaks, nested entities, lazy responsive images and scalable icons', () => {
  const body = `<html><head><script type="application/ld+json">{"@graph":[{"@type":"WebPage","about":{"@type":"Service"},"mainEntity":{"@type":"Question"}}]}</script></head>
 <body><main><h1>Web<br>Design</h1><p>Good design.</p><img src="data:image/png;base64,AA" data-src="/large.jpg" data-srcset="/small.jpg 400w, /large.jpg 1200w" width="1200" height="400" alt="Cover"><img src="/icon.svg?v=3" alt="" width="1200" height="600"></main></body></html>`
  const media = []
  const { page } = inspect(
    { status: 200, headers: {}, body, bytes: Buffer.from(body) },
    '/',
    'https://example.org',
    (key, path, obs) => {
      if (key === 'media') media.push(obs)
    },
  )
  assert.equal(page.heading, 'Web Design')
  assert.deepEqual(page.schemas.sort(), ['Question', 'Service', 'WebPage'])
  assert.deepEqual(media, ['First content image uses a JavaScript placeholder'])
})
