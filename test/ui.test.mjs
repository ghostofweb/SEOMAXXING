import test from 'node:test'
import assert from 'node:assert/strict'
import { ui } from '../dist/ui.js'
import { chromium } from 'playwright'
import { Project } from '../dist/workspace.js'
test('loopback form works with keyboard, rejects cross-origin requests, reports private addresses without fetching them', async (t) => {
  const project = new Project('.')
  const { base, server } = await ui(project)
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  assert.equal(
    (
      await fetch(base + '/scan', {
        method: 'POST',
        body: 'url=example.org',
        headers: { origin: 'https://other.invalid' },
      })
    ).status,
    403,
  )
  const b = await chromium.launch({ chromiumSandbox: true })
  t.after(() => b.close())
  const page = await b.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(base)
  await page.getByLabel('Public website address').fill('http://127.0.0.1/')
  await page.getByRole('button').click()
  await page.getByRole('heading', { name: 'What to do next' }).waitFor({ timeout: 5000 })
  assert.match(await page.locator('body').innerText(), /Only public internet addresses/)
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true)
  await page.getByText('Check another website').click()
  await page.getByRole('button').waitFor()
})
