import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import ipaddr from 'ipaddr.js'
import { setTimeout as delay } from 'node:timers/promises'
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib'
export const agent = 'SEOmaxxing'
export type ResponseData = {
  status: number
  headers: Record<string, string>
  bytes: Buffer
  body: string
}
export function isPublic(ip: string) {
  if (!ipaddr.isValid(ip)) return false
  const addr = ipaddr.process(ip)
  return addr.range() === 'unicast' && (addr.kind() === 'ipv4' || /^[23]/i.test(addr.toString()))
}
export function target(input: string) {
  const u = new URL(input)
  if (
    !['https:', 'http:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.port
  )
    throw Error('Provide a public HTTP(S) URL without credentials, custom port, query or fragment.')
  return u
}
export const safePath = (raw: string) => {
  try {
    return !/(?:^|[\/._-])(logout|log-?out|sign-?out|unsubscribe|delete|remove|checkout|admin|wp-admin|add-to-cart|reset-password|token)(?:[\/._-]|$)/i.test(
      decodeURIComponent(raw),
    )
  } catch {
    return false
  }
}
// Resolve once, reject mixed private answers, and connect to the checked IP. Never follow redirects implicitly.
export class Reader {
  private ip?: Promise<string>
  private count = 0
  private total = 0
  private stop = false
  private last = 0
  private until: number
  gap = 125
  constructor(
    readonly origin: string,
    private local = false,
    private signal?: AbortSignal,
  ) {
    if (local) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('Preview must use loopback')
    } else target(origin)
    this.until = Date.now() + (local ? 1800000 : 120000)
  }
  private async address() {
    if (this.local) return '127.0.0.1'
    const host = new URL(this.origin).hostname.replace(/^\[|\]$/g, '')
    const results = await lookup(host, { all: true, verbatim: false })
    if (!results.length || results.some((r) => !isPublic(r.address)))
      throw Error('Only public internet addresses are allowed')
    return (results.find((r) => r.family === 4) ?? results[0]).address
  }
  async get(path: string, asset = false): Promise<ResponseData> {
    const u = new URL(path, this.origin)
    if (u.origin !== this.origin || u.username || u.password || !safePath(u.pathname))
      throw Error('Request outside read-only scope')
    if (
      this.stop ||
      this.signal?.aborted ||
      Date.now() > this.until ||
      ++this.count > 1500 ||
      this.total > 150_000_000
    )
      throw Error('Scan stopped or request budget exhausted')
    if (!asset && !this.local) {
      const wait = Math.max(0, this.gap + this.last - Date.now())
      if (wait > 10000) throw Error('Crawl delay exceeds audit budget')
      await delay(wait, undefined, { signal: this.signal })
      this.last = Date.now()
    }
    const address = await (this.ip ??= this.address())
    const lib = u.protocol === 'https:' ? https : http
    const timeout = AbortSignal.timeout(12000)
    const signal = this.signal ? AbortSignal.any([this.signal, timeout]) : timeout
    return new Promise((resolve, reject) => {
      const req = lib.get(
        u,
        {
          agent: false,
          family: address.includes(':') ? 6 : 4,
          signal,
          lookup: (_host, _opt, cb) => cb(null, address, address.includes(':') ? 6 : 4),
          headers: {
            'user-agent': agent + '/0.1 (+SEO launch checks)',
            accept: '*/*',
            'accept-encoding': 'gzip, deflate, br',
          },
        },
        (res) => {
          const status = res.statusCode ?? 0
          if (status === 429 || status === 503) this.stop = true
          const headers = Object.fromEntries(
            Object.entries(res.headers)
              .filter(([k]) =>
                [
                  'content-type',
                  'location',
                  'x-robots-tag',
                  'link',
                  'x-seo-release',
                  'content-security-policy',
                  'access-control-allow-origin',
                ].includes(k),
              )
              .map(([k, v]) => [k, String(v)]),
          )
          const enc = res.headers['content-encoding']
          const stream =
            enc === 'gzip'
              ? res.pipe(createGunzip())
              : enc === 'deflate'
                ? res.pipe(createInflate())
                : enc === 'br'
                  ? res.pipe(createBrotliDecompress())
                  : res
          res.on('error', reject)
          const chunks: Buffer[] = []
          let size = 0
          stream.on('error', reject)
          stream.on('data', (buf: Buffer) => {
            size += buf.length
            this.total += buf.length
            if (size > (asset ? 8_000_000 : 4_000_000) || this.total > 150_000_000) {
              stream.destroy()
              res.destroy()
              reject(Error('Response exceeded byte budget'))
              return
            }
            chunks.push(buf)
          })
          stream.on('end', () => {
            const bytes = Buffer.concat(chunks)
            resolve({ status, headers, bytes, body: asset ? '' : bytes.toString('utf8') })
          })
        },
      )
      req.on('error', reject)
    })
  }
}
