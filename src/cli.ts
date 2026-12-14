#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline/promises'
import { ui, openFile } from './ui.js'
import { audit } from './audit.js'
import { msg, type Report } from './model.js'
import { Project } from './workspace.js'
import { plan } from './patch.js'
import { questions, signOff, technicalFailures, verify, decide } from './gate.js'
import { rating } from './score.js'
import { save, summary } from './report.js'

const help = `SEOmaxxing 0.1 • SEO and AI search launch checks

  ui --open                        start a loopback-only audit form
  scan https://example.com [--pages 10] [--render 1] [--sitemap-only] [--prioritize /path/] [--open]
  init --origin https://example.com [--dir site]
  plan                              preview source edits
  apply --digest <patch digest>     apply the reviewed plan
  verify                            test a trusted production build
  approve --reviewer "Your name"    review a fresh preflight interactively
  verify --live                     check the published release
  mcp [--project <trusted dir>] [--allow-write] [--reports <dir>]

Set --project to the site directory (CLI defaults to cwd).
Use --json for scan, plan, apply or verify. Reports go in .seomaxxing/.
Exit codes: 0 completed, 1 blocked, 2 invalid input or failed operation.`

async function run() {
  const str = { type: 'string' as const },
    flag = { type: 'boolean' as const }
  const {
    positionals: [cmd, arg, ...rest],
    values: v,
  } = parseArgs({
    allowPositionals: true,
    options: {
      project: str,
      origin: str,
      dir: str,
      pages: str,
      render: str,
      'sitemap-only': flag,
      prioritize: { type: 'string', multiple: true },
      digest: str,
      reviewer: str,
      reports: str,
      live: flag,
      open: flag,
      json: flag,
      help: flag,
      'allow-write': flag,
    },
  })
  if (!cmd || v.help || cmd === 'help') {
    console.log(help)
    return
  }
  if (rest.length || (arg && cmd !== 'scan') || (v.live && cmd !== 'verify'))
    throw Error('Unexpected arguments. Run help.')
  if (cmd === 'mcp') {
    if (v['allow-write'] && !v.project) throw Error('Bind a project before enabling writes.')
    const { mcp } = await import('./mcp.js')
    return mcp(
      v.project ? new Project(v.project) : undefined,
      v['allow-write'],
      v.reports ? new Project(v.reports) : undefined,
    )
  }
  const project = new Project(v.project ?? '.')
  if (cmd === 'ui') {
    const { base } = await ui(project)
    console.log('SEOmaxxing: ' + base + '  (Ctrl+C to stop)')
    if (v.open) openFile(base)
    return
  }
  function output(r: Report) {
    const path = save(project, r)
    console.log(v.json ? JSON.stringify({ ...r, score: rating(r) }) : summary(r) + '\nReport: ' + path)
    if (v.open) openFile(path)
  }
  if (cmd === 'scan') {
    let url = arg
    if (!url) {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      try {
        url = (await rl.question('Public website address: ')).trim()
      } finally {
        rl.close()
      }
    }
    const render = Number(v.render ?? 1)
    if (!Number.isInteger(render) || render < 0 || render > 25 || !url)
      throw Error('Supply a URL and render count between 0 and 25.')
    const r = await audit({
      url: url.includes('://') ? url : 'https://' + url,
      limit: Number(v.pages ?? 10),
      render,
      sitemapOnly: v['sitemap-only'],
      prioritize: v.prioritize,
    })
    output(r)
    if (!r.pages.length) process.exitCode = 2
    return
  }
  if (cmd === 'init') {
    if (!v.origin) throw Error('Specify the production --origin https://example.com')
    const cfg = project.init(v.origin, v.dir)
    console.log(
      'Wrote seomaxxing.yml for ' +
        cfg.pages.length +
        ' routes. Review inferred fields, set facts and task, then run plan.',
    )
    return
  }
  if (cmd === 'plan' || cmd === 'apply') {
    const { diff, digest, manual, files, apply } = plan(project)
    if (cmd === 'apply') console.log(JSON.stringify(apply(v.digest ?? ''), null, 2))
    else
      console.log(
        v.json
          ? JSON.stringify({ diff, digest, manual, files })
          : [diff || 'No generated changes.', ...manual, 'Patch digest: ' + digest].join('\n'),
      )
    return
  }
  if (cmd === 'verify' || cmd === 'approve') {
    if (cmd === 'approve' && (!v.reviewer || !process.stdin.isTTY || v.json))
      throw Error('Use an interactive terminal and --reviewer for sign-off.')
    const r = await verify(project, v.live)
    output(r)
    if (cmd === 'approve' && v.reviewer && !technicalFailures(r).length) {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      try {
        const confirmations = []
        for (const q of questions) {
          if ((await rl.question(q + ' [yes/no] ')).trim().toLowerCase() !== 'yes')
            throw Error('Approval cancelled.')
          confirmations.push(true)
        }
        signOff(project, r, v.reviewer, confirmations)
        const reviewed = decide(project, r, false)
        save(project, reviewed)
        console.log('Approval saved locally. ' + reviewed.verdict)
        if (reviewed.verdict === 'BLOCKED') process.exitCode = 1
        return
      } finally {
        rl.close()
      }
    }
    if (r.verdict === 'BLOCKED') process.exitCode = 1
    return
  }
  throw Error(help)
}
run().catch((e) => {
  console.error(msg(e))
  process.exitCode = 2
})
