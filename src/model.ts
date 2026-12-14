import { createHash } from 'node:crypto'
import { z } from 'zod'

export const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
export const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
export const escapeHTML = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const bots = [
  'Googlebot',
  'Bingbot',
  'OAI-SearchBot',
  'Claude-SearchBot',
  'PerplexityBot',
] as const
export const training = ['GPTBot', 'ClaudeBot', 'Google-Extended'] as const
export const rules = {
  inventory: 'Route inventory',
  private: 'Private routes',
  status: 'Status codes',
  index: 'Index controls',
  canonical: 'Canonical URLs',
  links: 'Internal links',
  sitemap: 'XML sitemap',
  html: 'HTML delivery',
  meta: 'Page metadata',
  facts: 'Answer visibility',
  schema: 'Structured data',
  bots: 'Search crawlers',
  permissions: 'AI permissions',
  locale: 'Locales and variants',
  mobile: 'Mobile rendering',
  media: 'Media and layout',
  interaction: 'Agent interaction',
  performance: 'Performance',
}
export type Rule = keyof typeof rules
export type Level = 'error' | 'warning' | 'unknown'
export type Issue = {
  rule: Rule
  level: Level
  path: string
  observed: string
  fix: string
  needsEvidence?: boolean
}
export type Add = (
  rule: Rule,
  path: string,
  observed: string,
  fix: string,
  level?: Level,
  qualifier?: 'verify',
) => void
export const route = z
  .string()
  .max(512)
  .regex(/^\/(?!\/)[^\s?#\\]*$/)
  .refine((p) => {
    try {
      return (
        new URL(p, 'https://site.invalid').pathname === p &&
        !/[\x00-\x1f\\?#]/.test(decodeURIComponent(p))
      )
    } catch {
      return false
    }
  }, 'Supply a normalized, URL-encoded absolute path')
export const pageSpec = z.strictObject({
  path: route,
  file: z.string().optional(),
  title: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
  facts: z.array(z.string().trim().min(1)).default([]),
  schema: z.record(z.string(), z.unknown()).optional(),
  task: z.string().trim().min(1).optional(),
  lang: z
    .string()
    .regex(/^[a-z]{2,3}(-[a-z0-9]+)*$/i)
    .optional(),
})
export type Spec = z.infer<typeof pageSpec>
export const origin = z
  .string()
  .url()
  .refine((x) => {
    const u = new URL(x)
    return u.protocol === 'https:' && x === u.origin
  }, 'Use an HTTPS origin without a trailing slash')
export const config = z
  .strictObject({
    origin,
    buildDir: z.string().min(1),
    publicDir: z.string().min(1),
    pages: z.array(pageSpec).min(1).max(250),
    excludedHTML: z.record(z.string(), z.string().trim().min(1)).default({}),
    private: z.array(route).default([]),
    redirects: z.array(z.strictObject({ from: route, to: route })).default([]),
    removed: z.array(route).default([]),
    search: z
      .array(z.enum(bots))
      .min(1)
      .default([...bots]),
    training: z.partialRecord(z.enum(training), z.boolean()).default({}),
    budgets: z
      .strictObject({
        lcpMs: z.number().positive(),
        cls: z.number().nonnegative(),
        tbtMs: z.number().nonnegative(),
      })
      .default({ lcpMs: 2500, cls: 0.1, tbtMs: 200 }),
    submissionRequired: z.boolean().default(false),
    preview: z
      .string()
      .regex(/^http:\/\/127\.0\.0\.1:\d{2,5}$/)
      .optional(),
    releaseId: z.string().trim().min(1).optional(),
  })
  .superRefine((c, ctx) => {
    const paths = [
      ...c.pages.map((p) => p.path),
      ...c.private,
      ...c.removed,
      ...c.redirects.map((r) => r.from),
    ]
    if (
      new Set(paths).size !== paths.length ||
      !c.pages.some((p) => p.path === '/') ||
      c.redirects.some((r) => !c.pages.some((p) => p.path === r.to))
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Use unique routes, a public / and public redirect targets',
      })
    if (c.preview && !c.releaseId)
      ctx.addIssue({
        code: 'custom',
        message: 'Dynamic preview requires releaseId and matching X-SEO-Release headers',
      })
  })
export type Config = z.infer<typeof config>
export type Page = {
  path: string
  title: string
  status: number
  canonical: string
  description: string
  heading: string
  links: string[]
  schemas: string[]
  access: Record<string, boolean>
  digest: string
}
export type Audit = {
  mode: 'audit' | 'preview' | 'live'
  site: string
  at: string
  pages: Page[]
  issues: Issue[]
  checked: Rule[]
  notApplicable?: Rule[]
  skipped: string[]
  coverage: {
    scope?: 'manifest' | 'sitemap' | 'discovery'
    requested: number
    discovered: number
    processed: number
    rendered: number
    sitemap: number
  }
  metrics: Record<string, { lcpMs: number; cls: number; tbtMs: number }>
  fingerprint: string
}
export type Report = Audit & {
  verdict: 'AUDIT ONLY' | 'BLOCKED' | 'READY TO DEPLOY' | 'LIVE VERIFIED'
  digest?: string
  blockers: string[]
}
export function checks(r: Report) {
  return Object.entries(rules).map(([key, name]) => {
    const issues = r.issues.filter((i) => i.rule === key)
    const status = issues.some((i) => i.level === 'error')
      ? 'FAIL'
      : issues.some((i) => i.level === 'unknown')
        ? 'UNKNOWN'
        : r.notApplicable?.includes(key as Rule)
          ? 'N/A'
          : !r.checked.includes(key as Rule)
            ? 'UNTESTED'
            : issues.length
              ? 'REVIEW'
              : 'PASS'
    return { key, name, status }
  })
}
