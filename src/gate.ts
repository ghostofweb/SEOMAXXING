import { z } from 'zod'
import { audit } from './audit.js'
import { type Report, checks } from './model.js'
import { Project, serve } from './workspace.js'

export const questions = [
  'All public routes, CMS entries, private paths, redirects, variants and exclusions have been reviewed.',
  'Claims, prices, authorship, schema, rights and image descriptions are accurate.',
  'The domain, search crawler policy, snippets, Google Search AI setting and training choices are approved.',
  'I have verified the required webmaster accounts or documented why they do not apply.',
  'I tested the primary task on mobile and keyboard, reviewed warnings and approved this exact build.',
]
const id = z.string().regex(/^[0-9a-f]{64}$/)
const acknowledgment = z.strictObject({
  digest: id,
  fingerprint: id,
  reviewer: z.string().trim().min(1),
  at: z.string().datetime(),
  answers: z.array(z.literal(true)).length(questions.length),
})
const file = '.seomaxxing/approval.json'
export function signOff(project: Project, r: Report, reviewer: string, answers: boolean[]) {
  if (
    !r.digest ||
    r.mode !== 'preview' ||
    r.digest !== project.digest(project.load()) ||
    technicalFailures(r).length
  )
    throw Error('Run a clean preview verification on this build before approving.')
  const receipt = acknowledgment.parse({
    digest: r.digest,
    fingerprint: r.fingerprint,
    reviewer,
    answers,
    at: new Date().toISOString(),
  })
  project.write(file, JSON.stringify(receipt, null, 2))
  return receipt
}
export function technicalFailures(r: Report) {
  return checks(r)
    .filter((c) => ['FAIL', 'UNKNOWN', 'UNTESTED'].includes(c.status))
    .map((c) => c.name + ' ' + c.status)
}
export function decide(project: Project, r: Report, live: boolean) {
  r.verdict = 'BLOCKED'
  const config = project.load()
  r.blockers = []
  if (
    r.mode !== (live ? 'live' : 'preview') ||
    r.site !== config.origin ||
    r.digest !== project.digest(config)
  ) {
    r.blockers.push('Verification does not match the project build or mode.')
    return r
  }
  try {
    const receipt = acknowledgment.parse(
      JSON.parse(process.env.SEOMAXXING_APPROVAL || project.read(file)),
    )
    if (receipt.digest !== r.digest || receipt.fingerprint !== r.fingerprint)
      r.blockers.push('Approval is for a different build, policy or response fingerprint.')
    else if (live) {
      // Only a successful, human-reviewed preview can attest to local lab budgets.
      if (!r.checked.includes('performance')) r.checked.push('performance')
      if (config.submissionRequired && process.env.SEOMAXXING_SUBMITTED_DIGEST !== r.digest)
        r.blockers.push('Missing sitemap submission receipt for this build.')
    }
  } catch {
    r.blockers.push('Human sign-off missing. Review results and run approve.')
  }
  r.blockers.push(...technicalFailures(r))
  if (!r.blockers.length) r.verdict = live ? 'LIVE VERIFIED' : 'READY TO DEPLOY'
  return r
}
export async function verify(project: Project, live = false, signal?: AbortSignal) {
  const cfg = project.load()
  const digest = project.digest(cfg)
  if (cfg.releaseId === 'replace-with-immutable-build-id')
    throw Error('Set releaseId to the immutable production build ID and serve the X-SEO-Release header.')
  const orphaned: string[] = []
  if (!cfg.preview) {
    const declared = new Set(
      cfg.pages.flatMap((page) => {
        const p = decodeURIComponent(page.path.slice(1))
        return p.endsWith('/') || !p ? [p + 'index.html'] : [p, p + '.html', p + '/index.html']
      }),
    )
    for (const f of project.files(cfg.buildDir)) {
      const name = f.slice(cfg.buildDir.length + 1)
      if (/\.html?$/i.test(name) && !declared.has(name) && !Object.hasOwn(cfg.excludedHTML, name))
        orphaned.push(name)
    }
  }
  const server = live || cfg.preview ? null : await serve(project, cfg)
  try {
    const r = await audit({
      url: live ? cfg.origin : (cfg.preview ?? server!.url),
      local: !live,
      config: cfg,
      signal,
    })
    for (const path of orphaned)
      r.issues.push({
        path,
        rule: 'inventory',
        level: 'error',
        observed: 'HTML file missing from reviewed build inventory',
        fix: 'Declare its public route or document the reason in excludedHTML.',
      })
    r.digest = digest
    return decide(project, r, live)
  } finally {
    server?.close()
  }
}
