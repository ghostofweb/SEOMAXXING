import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { Project } from '../dist/workspace.js'
import { Reader } from '../dist/net.js'
import { plan } from '../dist/patch.js'
import { verify, decide, signOff, questions, technicalFailures } from '../dist/gate.js'
import { checks } from '../dist/model.js'
import { parse, stringify } from 'yaml'

function demo(t, patch = true) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'SEO demo '))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(folder)), fs.realpathSync(os.tmpdir()))
    assert.ok(path.basename(folder).startsWith('SEO demo '))
    fs.rmSync(folder, { recursive: true, force: true })
  })
  fs.cpSync('examples/demo', folder, { recursive: true })
  const project = new Project(folder)
  if (patch) {
    const c = project.load()
    c.budgets = { cls: 0.2, lcpMs: 9000, tbtMs: 1500 }
    project.write('seomaxxing.yml', stringify(c))
    const p = plan(project)
    p.apply(p.digest)
  }
  return project
}
test('safe patches preserve unrelated source, escape markup and converge', (t) => {
  const p = demo(t, false)
  const cfg = p.load()
  cfg.pages[0].title = 'Price "A" </title> & B'
  cfg.pages[0].schema.extra = '</script><img>'
  p.write('seomaxxing.yml', stringify(cfg))
  p.write('site/robots.txt', 'User-agent: GPTBot\nDisallow: /\n')
  const before = p.read('site/index.html')
  const diff = plan(p)
  assert.match(diff.diff, /&lt;\/title&gt;/)
  assert.equal(p.read('site/index.html'), before)
  assert.throws(() => diff.apply('wrong'))
  diff.apply(diff.digest)
  assert.equal(plan(p).diff, '')
  assert.equal(p.read('site/index.html').split('<body>')[1], before.split('<body>')[1])
  assert.match(p.read('site/robots.txt'), /Disallow: \//)
  assert.ok(!p.read('site/index.html').includes('</script><img>'))
  assert.equal(p.read('.seomaxxing/backups/' + diff.digest + '/site/index.html'), before)
})
test('reject stale patch, traversal, conflicting routes and config typos', (t) => {
  const p = demo(t, false)
  const patch = plan(p)
  p.write('site/index.html', 'changed')
  assert.throws(() => patch.apply(patch.digest), /changed/)
  for (const name of ['../other', 'site/../../keys', '.git/config', 'C:\\Windows', '/root'])
    assert.throws(() => p.file(name))
  const c = p.load()
  p.write('seomaxxing.yml', stringify({ ...c, unexpected: true }))
  assert.throws(() => p.load())
  p.write('seomaxxing.yml', stringify({ ...c, private: ['/'] }))
  assert.throws(() => p.load())
})
test('initialize a static project from HTML with nested pages', (t) => {
  const p = demo(t, false)
  const proj = new Project(p.file('site'))
  proj.write('products/index.html', p.read('site/index.html'))
  const c = proj.init('https://example.org')
  assert.deepEqual(
    c.pages.map((p) => p.path),
    ['/', '/products/'],
  )
  assert.equal(c.pages[0].title, 'Trail notebooks')
  assert.throws(() => proj.init(c.origin))
})
test('Next server components get metadata while client pages stay manual', (t) => {
  const p = demo(t, false)
  const proj = new Project(p.file('site'))
  proj.write('app/page.tsx', 'export default function Home(){return <h1>One</h1>}')
  proj.write('app/docs/page.tsx', '"use client"; export default function Docs(){return null}')
  const c = proj.init('https://sample.example')
  assert.equal(c.pages.length, 2)
  const candidate = plan(proj)
  assert.ok(candidate.manual.some((i) => i.includes('server layout')))
  candidate.apply(candidate.digest)
  assert.match(proj.read('app/page.tsx'), /export const metadata/)
  assert.doesNotMatch(proj.read('app/docs/page.tsx'), /metadata/)
  assert.equal(plan(proj).diff, '')
})
test(
  'real Playwright and Lighthouse gate requires independent review, rejects drift and missing checks',
  { timeout: 120000 },
  async (t) => {
    const p = demo(t)
    const r = await verify(p)
    assert.equal(r.verdict, 'BLOCKED')
    assert.deepEqual(technicalFailures(r), [], JSON.stringify(r.issues))
    assert.equal(r.coverage.rendered, 1)
    assert.ok(r.metrics['/'].lcpMs > 0)
    assert.equal(r.pages[0].access.GPTBot, false)
    assert.equal(r.pages[0].access['OAI-SearchBot'], true)
    assert.equal(checks(r).length, 18)
    assert.throws(() => signOff(p, r, 'Reviewer', [true]))
    const answers = questions.map(() => true)
    signOff(p, r, 'Reviewer', answers)
    assert.equal(decide(p, r, false).verdict, 'READY TO DEPLOY')
    // Same approved build on a simulated HTTPS origin. Change only the CDN response header.
    let restricted = false
    t.mock.method(Reader.prototype, 'get', async function (name) {
      const file = 'site/' + (name === '/' ? 'index.html' : name.slice(1))
      const body = p.read(file)
      const headers = { 'content-type': name === '/' ? 'text/html' : 'text/plain' }
      if (restricted && name === '/') headers['x-robots-tag'] = 'noindex'
      return { status: 200, headers, bytes: Buffer.from(body), body }
    })
    const live = await verify(p, true)
    assert.equal(live.verdict, 'LIVE VERIFIED', JSON.stringify(live.blockers))
    restricted = true
    const denied = await verify(p, true)
    assert.equal(denied.verdict, 'BLOCKED')
    assert.ok(denied.issues.some((i) => i.rule === 'index'))
    live.fingerprint = 'changed'
    assert.equal(decide(p, live, true).verdict, 'BLOCKED')
    const skipped = structuredClone(r)
    skipped.checked = skipped.checked.filter((c) => c !== 'html')
    assert.equal(decide(p, skipped, false).verdict, 'BLOCKED')
    const broken = structuredClone(r)
    broken.issues.push({ rule: 'index', level: 'error', path: '/', observed: 'noindex', fix: 'review' })
    assert.equal(decide(p, broken, false).verdict, 'BLOCKED')
    p.write('site/unlisted.html', '<p>extra</p>')
    assert.equal(decide(p, r, false).verdict, 'BLOCKED')
    assert.throws(() => signOff(p, r, 'Reviewer', answers))
  },
)
test(
  'empty app, hidden price, orphan file, missing task and malformed sitemap cannot pass',
  { timeout: 120000 },
  async (t) => {
    const p = demo(t)
    const cfg = parse(p.read('seomaxxing.yml'))
    cfg.pages[0].task = '#missing'
    p.write('seomaxxing.yml', stringify(cfg))
    p.write('site/extra.html', '<p>Undeclared</p>')
    p.write(
      'site/index.html',
      p
        .read('site/index.html')
        .replace('<head>', '<head><meta name="robots" content="noindex">')
        .replace('</body>', '<script>document.body.innerHTML="<button></button>"</script></body>'),
    )
    p.write('site/sitemap.xml', '<html>Oops</html>')
    const r = await verify(p)
    for (const rule of ['interaction', 'sitemap', 'facts', 'html', 'index', 'inventory'])
      assert.ok(
        r.issues.some((i) => i.rule === rule),
        JSON.stringify(r.issues),
      )
    assert.equal(r.verdict, 'BLOCKED')
    assert.throws(() =>
      signOff(
        p,
        r,
        'Reviewer',
        questions.map(() => true),
      ),
    )
  },
)
test('stdio MCP client negotiates, plans, applies, locks writes and reports errors', async (t) => {
  const p = demo(t, false)
  for (const writable of [false, true]) {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        path.resolve('dist/cli.js'),
        'mcp',
        '--project',
        p.root,
        ...(writable ? ['--allow-write'] : []),
      ],
    })
    const client = new Client({ name: 'integration-test', version: '1.0.0' })
    try {
      await client.connect(transport)
      const names = (await client.listTools()).tools.map((t) => t.name)
      assert.equal(names.includes('apply_patch'), writable)
      for (const name of ['scan', 'status', 'propose_patch', 'verify']) assert.ok(names.includes(name))
      const call = (name, args = {}) => client.callTool({ name, arguments: args })
      const planResult = await call('propose_patch')
      assert.equal(planResult.structuredContent.files.length, 3)
      if (writable) {
        assert.ok((await call('apply_patch', { digest: '0'.repeat(64) })).isError)
        assert.equal(
          (await call('apply_patch', { digest: planResult.structuredContent.digest })).structuredContent
            .changed.length,
          3,
        )
      }
      const result = await call('scan', { url: 'http://127.0.0.1/' })
      assert.equal(result.structuredContent.verdict, 'AUDIT ONLY')
      assert.equal(result.structuredContent.coverage.processed, 0)
      assert.equal(result.structuredContent.score.current, null)
      assert.equal(result.structuredContent.score.potential, null)
      assert.deepEqual((await call('status')).structuredContent.score, result.structuredContent.score)
      assert.ok(
        (await call('status')).structuredContent.issues.some((i) => /public internet/.test(i.observed)),
      )
      if (writable) {
        const r = await call('verify')
        assert.equal(r.structuredContent.verdict, 'BLOCKED')
        assert.equal(r.structuredContent.coverage.rendered, 1)
        assert.equal(r.structuredContent.score.scale, 10)
        assert.ok(r.structuredContent.score.current > 0)
        assert.deepEqual((await call('status')).structuredContent.score, r.structuredContent.score)
        assert.match(r.structuredContent.summary, /Human sign-off missing/)
      }
    } finally {
      await client.close()
    }
  }
})
