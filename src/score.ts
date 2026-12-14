import { checks, rules, type Report, type Rule } from './model.js'

// Deterministic scenario. Access decisions, unavailable evidence, release checks,
// and host behavior never turn green on the strength of this projection.
const changes: Partial<Record<Rule, string>> = {
  canonical: 'Align preferred URLs and canonical tags.',
  html: 'Keep the primary answer and metadata in the initial and rendered page.',
  meta: 'Correct missing, conflicting or repeated head fields.',
  media: 'Resolve the flagged image delivery, sizing or accessibility issues.',
  locale: 'Fix language annotations and reciprocal alternates.',
  schema: 'Correct structured markup using approved, visible facts.',
  interaction: 'Label controls and repair keyboard and primary-action behavior.',
  links: 'Repair navigation and link directly to preferred pages.',
  sitemap: 'Rebuild and validate the sitemap from reviewed public URLs.',
  mobile: 'Fix mobile layout and viewport issues.',
}
export function rating(r: Report) {
  const categories = checks(r)
  const evaluated = categories.filter((c) => c.status !== 'N/A' && c.status !== 'UNTESTED')
  const unknown = evaluated.filter((c) => c.status === 'UNKNOWN').length
  const base = {
    version: 1,
    scale: 10,
    assessed: evaluated.length,
    total: categories.length,
    unknown,
    untested: categories.filter((c) => c.status === 'UNTESTED').map((c) => c.key),
    notApplicable: categories.filter((c) => c.status === 'N/A').map((c) => c.key),
  }
  type Fix = { rule: string; name: string; action: string }
  const fixes: Fix[] = []
  let earned = 0,
    possible = 0
  for (const c of evaluated) {
    const credit = c.status === 'PASS' ? 1 : c.status === 'REVIEW' ? 0.5 : 0
    earned += credit
    const action = changes[c.key as Rule]
    const issues = r.issues.filter((i) => i.rule === c.key)
    const uncertain = issues.some((i) => i.level === 'unknown' || i.needsEvidence)
    if (credit < 1 && action && !uncertain && r.checked.includes(c.key as Rule)) {
      possible += 1
      fixes.push({ rule: c.key, name: rules[c.key as Rule], action })
    } else possible += credit
  }
  const enough = r.pages.length > 0 && evaluated.length > 0
  const normalize = (v: number) => (enough ? Math.round((v * 100) / evaluated.length) / 10 : null)
  return {
    ...base,
    current: normalize(earned),
    potential: normalize(possible),
    fixes: enough ? fixes : [],
    basis:
      'Technical sample. Each assessed category earns 1 for pass, 0.5 for review or 0 for fail or unknown. Untested and inapplicable categories are excluded. Potential assumes listed repairs pass retesting on the same scope. Rankings and traffic are outside this score.',
  }
}

export function ratingText(score: ReturnType<typeof rating>) {
  const format = (value: number | null) => (value === null ? 'unavailable' : value.toFixed(1) + '/10')
  return (
    'Current ' +
    format(score.current) +
    ' | Potential ' +
    format(score.potential) +
    ' | ' +
    score.assessed +
    '/' +
    score.total +
    ' check groups assessed'
  )
}
