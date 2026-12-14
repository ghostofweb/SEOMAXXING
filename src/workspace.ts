import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import mime from 'mime-types'
import { parse, stringify } from 'yaml'
import { load } from 'cheerio'
import { config, clean, hash, type Config } from './model.js'

export class Project {
  root: string
  constructor(folder: string) {
    this.root = fs.realpathSync(folder)
    if (!fs.statSync(this.root).isDirectory()) throw Error('Expected project directory')
  }
  file(name: string) {
    if (path.isAbsolute(name) || name.includes(':') || name.includes('\0'))
      throw Error('Expected relative project path')
    const pieces = name.split(/[\\/]/)
    let result = this.root
    for (const part of pieces) {
      if (part === '..' || part.toLowerCase() === '.git' || (/[. ]$/.test(part) && part !== '.'))
        throw Error('Unsafe project path')
      if (part === '.' || part === '') continue
      result = path.join(result, part)
      const st = fs.lstatSync(result, { throwIfNoEntry: false })
      if (st?.isSymbolicLink()) throw Error('Symlinks are unsupported: ' + name)
    }
    return result
  }
  exists(name: string) {
    return fs.existsSync(this.file(name))
  }
  read(name: string) {
    const f = this.file(name)
    if (fs.statSync(f).size > 4_000_000) throw Error('Source file too large: ' + name)
    return fs.readFileSync(f, 'utf8')
  }
  write(name: string, data: string) {
    const file = this.file(name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = file + '.' + randomUUID() + '.tmp'
    fs.writeFileSync(tmp, data, { flag: 'wx' })
    fs.renameSync(tmp, file)
  }
  load() {
    const cfg = config.parse(parse(this.read('seomaxxing.yml'), { maxAliasCount: 0 }))
    this.file(cfg.publicDir)
    this.file(cfg.buildDir)
    return cfg
  }
  files(folder: string) {
    const items: string[] = []
    const walk = (p: string, depth: number) => {
      if (depth > 24 || items.length > 20000) throw Error('Build too large')
      for (const d of fs
        .readdirSync(this.file(p), { withFileTypes: true })
        .sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (
          ['node_modules', '.git', '.seomaxxing'].includes(d.name) ||
          d.name.startsWith('.env') ||
          (p === '.next' && d.name === 'cache')
        )
          continue
        const name = p + '/' + d.name
        if (d.isSymbolicLink()) throw Error('Unexpected symlink: ' + name)
        if (d.isFile()) items.push(name)
        if (d.isDirectory()) walk(name, depth + 1)
      }
    }
    walk(folder, 0)
    return items
  }
  digest(cfg: Config) {
    const h = createHash('sha256').update(JSON.stringify(cfg))
    const files = this.files(cfg.buildDir)
    if (!files.length) throw Error('Build output is empty. Build your project before verification.')
    for (const f of files) {
      h.update(JSON.stringify([f, hash(fs.readFileSync(this.file(f)))]))
    }
    return h.digest('hex')
  }
  init(url: string, folder?: string) {
    if (this.exists('seomaxxing.yml')) throw Error('seomaxxing.yml already exists')
    const origin = new URL(url)
    if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
      throw Error('Use a production origin only')
    const next = folder
      ? undefined
      : ['app', 'src/app'].find(
          (d) =>
            this.exists(d + '/page.tsx') || this.exists(d + '/page.jsx') || this.exists(d + '/page.js'),
        )
    const dir =
      folder ??
      next ??
      (this.exists('index.html') ? '.' : this.exists('public/index.html') ? 'public' : 'dist')
    if (!this.exists(dir))
      throw Error('Build your site first or specify the HTML source directory with --dir.')
    const pages = []
    for (const file of this.files(dir)) {
      const rel = file.slice(dir.length + 1)
      if (
        /[()[\]]/.test(rel) ||
        /(^|\/)(404|500|_error|not-found|admin|account|checkout|drafts?)(\.|\/)/i.test(rel)
      )
        continue
      const isNext = !!next && dir === next
      if (isNext ? !/(^|\/)page\.[jt]sx?$/.test(rel) : !rel.endsWith('.html')) continue
      const route =
        '/' +
        (isNext
          ? rel.replace(/(^|\/)page\.[jt]sx?$/, '')
          : rel.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''))
      const page = { path: route, file, title: '', description: '', facts: [] as string[], task: '' }
      if (!isNext) {
        const $ = load(this.read(file))
        const heading = clean($('h1').first().text())
        page.title = clean($('title').first().text()) || heading
        page.description = clean(
          $('meta[name=description]').attr('content') ?? $('main p').first().text(),
        )
        if (heading) page.facts.push(heading)
        if (route === '/' && $('main a[href],main button').length === 1)
          page.task = 'main a[href],main button'
      }
      pages.push(Object.fromEntries(Object.entries(page).filter(([, v]) => v !== '')))
    }
    const cfg = config.parse({
      origin: origin.origin,
      pages,
      buildDir: next ? '.next' : dir,
      publicDir: next ? 'public' : dir,
      ...(next
        ? { preview: 'http://127.0.0.1:3000', releaseId: 'replace-with-immutable-build-id' }
        : {}),
    })
    this.write(
      'seomaxxing.yml',
      '# Review all routes and inferred copy. Add facts per page and a primary task CSS selector.\n' +
        stringify(cfg),
    )
    return cfg
  }
}

// Preview only files in the chosen build directory. Never run a package script from a scanned repository.
export async function serve(project: Project, cfg: Config) {
  const server = createServer((req, res) => {
    try {
      if (req.method !== 'GET' || !req.url) throw Error()
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if (
        pathname.includes('\\') ||
        pathname.split('/').some((p) => p.startsWith('.') || p === 'node_modules')
      )
        throw Error()
      const rel = pathname.slice(1)
      const options =
        rel === ''
          ? ['index.html']
          : rel.endsWith('/')
            ? [rel + 'index.html']
            : [rel, rel + '.html', rel + '/index.html']
      for (const name of options) {
        if (
          !/\.(?:html?|css|js|mjs|json|xml|txt|svg|ico|png|gif|webp|jpe?g|avif|woff2?|ttf|webmanifest|mp4|pdf|wasm)$/i.test(
            name,
          )
        )
          continue
        const file = project.file(cfg.buildDir + '/' + name)
        if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) continue
        res.setHeader('Content-Type', mime.contentType(path.extname(file)) || 'application/octet-stream')
        fs.createReadStream(file)
          .on('error', () => res.destroy())
          .pipe(res)
        return
      }
    } catch {}
    res.writeHead(404)
    res.end('Not found')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Preview did not start')
  return {
    url: 'http://127.0.0.1:' + address.port,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}
