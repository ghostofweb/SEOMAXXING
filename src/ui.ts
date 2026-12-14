import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { audit } from './audit.js'
import { html, save } from './report.js'
import { Project } from './workspace.js'
import { msg } from './model.js'
import { spawn } from 'node:child_process'

export function openFile(file: string) {
  const app =
    process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const child = spawn(app, [file], { stdio: 'ignore', detached: true, windowsHide: true })
  child.on('error', () => console.error('Open the address manually.'))
  child.unref()
}
function form(token: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>SEOmaxxing | Website check</title>
 <style>*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;color:#152d3b;margin:0;background:#eff5f2}
 nav{display:flex;justify-content:space-between;align-items:center;padding:22px 6vw;background:#10283a;color:white;font-size:21px;font-weight:750;letter-spacing:-.7px}
 nav span{color:#c6f473}small{font:12px monospace;letter-spacing:1px;text-transform:uppercase;color:#d8efe9}
 main{width:min(680px,90%);margin:10vh auto}h1{font-size:clamp(32px,6vw,46px);line-height:1.1;letter-spacing:-.045em;margin:0 0 18px}
 p{color:#405868}form{border-radius:14px;padding:clamp(18px,4vw,34px);background:white;border:1px solid #cfdfda;margin-top:28px}
 label{display:block;font-weight:650;margin:0 0 8px}input,button,select{font:inherit;border-radius:7px;padding:13px;width:100%;margin-bottom:20px;border:1px solid #96aba8;background:white;color:#132e39}
 button{background:#006853;color:#fff;font-weight:700;cursor:pointer;border:none;margin:4px 0}button:disabled{opacity:.75}button:hover{background:#004e40}
 input:focus,select:focus,button:focus{outline:3px solid #8fd6b9}footer{font-size:14px;color:#48665e;margin:20px 0}a{color:#006853}</style></head>
 <body><nav><div>SEO<span>maxxing</span></div><small>Local audit</small></nav><main><h1>Check your website</h1>
 <p>See what search engines and AI crawlers can read. Get a list of problems, the pages affected and how to fix them.</p>
 <form method="post" action="/scan"><input type="hidden" name="token" value="${token}">
 <label for="url">Public website address</label><input type="text" name="url" placeholder="https://example.com" required id="url" maxlength="2000" autocomplete="off" inputmode="url">
 <label for="pages">Pages to check</label><select id="pages" name="pages"><option value="1">One page</option><option value="5" selected>Up to 5 pages</option><option value="15">Up to 15 pages</option></select>
 <button>Run website check</button></form>
 <footer>Use a site you’re authorized to check. The first page gets desktop and mobile tests. Reports stay on this computer. This check makes no edits to your website.</footer></main>
 <script nonce="${token}">const b=document.querySelector('button');window.onpageshow=()=>{b.disabled=false;b.textContent='Run website check'};document.querySelector('form').onsubmit=()=>{b.disabled=true;b.textContent='Checking pages and rendering the first page…'}</script></body></html>`
}
export async function ui(project: Project) {
  const token = randomBytes(32).toString('hex')
  let busy = false,
    base = ''
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none';style-src 'unsafe-inline';script-src 'nonce-${token}';frame-ancestors 'none';form-action 'self';base-uri 'none'`,
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const error = (code: number, s: string) => {
      res.writeHead(code, { 'content-type': 'text/plain;charset=utf-8' })
      res.end(s)
    }
    if ('http://' + req.headers.host !== base) return error(403, 'Invalid host.')
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html;charset=utf-8' })
      res.end(form(token))
      return
    }
    if (req.method !== 'POST' || req.url !== '/scan' || req.headers.origin !== base)
      return error(403, 'Use the local audit form.')
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 8192) return error(400, 'Address too long.')
    }
    const input = new URLSearchParams(body)
    if (input.get('token') !== token) return error(403, 'Reload the form.')
    if (busy) return error(409, 'Wait for the current check to finish.')
    const url = input.get('url')?.trim()
    const limit = Number(input.get('pages'))
    if (!url || ![1, 5, 15].includes(limit)) return error(400, 'Check the web address and sample size.')
    busy = true
    try {
      const ctrl = new AbortController()
      res.once('close', () => ctrl.abort())
      const r = await audit({
        url: url.includes('://') ? url : 'https://' + url,
        limit,
        render: 1,
        signal: ctrl.signal,
      })
      console.log('Saved ' + save(project, r))
      res.writeHead(200, { 'content-type': 'text/html;charset=utf-8' })
      res.end(
        html(r).replace(
          '<main>',
          '<main><p><a href="/" style="color:#006853">← Check another website</a></p>',
        ),
      )
    } catch (e) {
      error(400, msg(e))
    } finally {
      busy = false
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Cannot bind the local auditor.')
  base = 'http://127.0.0.1:' + addr.port
  return { base, server }
}
