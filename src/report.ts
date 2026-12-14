import { escapeHTML as e, rules, type Report, checks, bots, training } from './model.js'
import { rating, ratingText } from './score.js'
import { Project } from './workspace.js'

function grouped(r: Report) {
  const groups = new Map<string, { issue: Report['issues'][number]; paths: string[] }>()
  for (const i of r.issues) {
    const key = JSON.stringify([i.rule, i.level, i.observed, i.fix])
    const group = groups.get(key) ?? { issue: i, paths: [] as string[] }
    group.paths.push(i.path)
    groups.set(key, group)
  }
  const priority = { error: 0, unknown: 1, warning: 2 }
  return [...groups.values()].sort((a, b) => priority[a.issue.level] - priority[b.issue.level])
}
export function summary(r: Report, count = 15) {
  const c = r.coverage,
    items = grouped(r)
  return [
    `${r.verdict} | ${r.site} (${r.mode})`,
    `${r.pages.length} HTML pages inspected • ${c.discovered} paths discovered • ${c.rendered} browser checks • ${r.issues.length} findings in ${items.length} groups • ${c.scope ?? r.mode} scope`,
    ratingText(rating(r)),
    ...r.blockers,
    ...items
      .slice(0, count)
      .map(
        ({ issue: i, paths }) =>
          `[${i.level}] ${i.path}${paths.length > 1 ? ' and ' + (paths.length - 1) + ' more' : ''} | ${rules[i.rule]}: ${i.observed} → ${i.fix}`,
      ),
    items.length > count ? 'See the full report for more findings.' : '',
    r.mode === 'audit'
      ? 'Public sample only. Search indexing, rankings, citations and ownership are not verified.'
      : '',
    r.digest ? 'Build ' + r.digest : '',
  ]
    .filter(Boolean)
    .join('\n')
    .replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ')
}
export function html(r: Report) {
  const c = r.coverage,
    items = grouped(r)
  const count = (name: string, n: number) => `<div><strong>${n}</strong>${name}</div>`
  const botRows = r.pages
    .map(
      (p) =>
        `<tr><th>${e(p.path)}</th>${[...bots, ...training].map((b) => `<td class="${p.access[b] ? 'ok' : 'warn'}">${p.access[b] ? 'Allowed' : 'Denied'}</td>`).join('')}</tr>`,
    )
    .join('')
  const score = rating(r)
  const list = items
    .map(
      ({ issue: i, paths }) =>
        `<article><aside class="${i.level}">${i.level === 'error' ? 'Fix' : i.level === 'unknown' ? 'Check' : 'Review'}</aside><div><b>${rules[i.rule]}</b> ${paths.length > 1 ? `<details><summary><b>${paths.length} affected paths</b></summary><code>${paths.map(e).join('<br>')}</code></details>` : `<code>${e(i.path)}</code>`}<p>${e(i.observed)}</p><strong>${e(i.fix)}</strong></div></article>`,
    )
    .join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
 <title>SEOmaxxing | ${e(r.site)}</title><style>
 *{box-sizing:border-box}body{margin:0;background:#f3f6f5;color:#132c3b;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
 main,header>div{width:min(1100px,92%);margin:auto}header{background:#10283a;color:#fff;padding:32px 0 40px}
 nav,.columns,.row,article,summary{display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap}
 nav{color:#c6f473;font-weight:700;letter-spacing:.05em}time{font-size:13px;color:#cee1de}h1{font-size:clamp(25px,4vw,42px);margin:22px 0 12px;letter-spacing:-.03em}
 header p{color:#d1e2de;margin:0;max-width:80ch}.columns{margin-top:24px;display:grid;grid-template-columns:repeat(4,1fr)}.columns div{color:#cbdfde;border-top:1px solid #648384;padding-top:10px;font-size:14px}
 .columns strong{color:white;font-size:28px;display:block}section{margin:30px 0}h2{font-size:21px;margin:0 0 10px}
 article,details,.panel{padding:17px 22px;background:white;border:1px solid #dbe5e3;border-radius:9px;margin:8px 0}
 article{justify-content:flex-start;flex-wrap:nowrap}article div{min-width:0}article p{margin:4px 0;color:#43606b}article strong{font-weight:550}code{font:14px ui-monospace,monospace;color:#426368}
 aside,small{font:bold 12px/1.45 system-ui;letter-spacing:.025em;text-transform:uppercase}aside{width:74px;flex-shrink:0;text-align:center;border-radius:4px;padding:4px}
 .error,.FAIL{color:#a52f19;background:#ffede8}.warning,.warn,.REVIEW{color:#865000;background:#fff4da}.unknown,.UNKNOWN,.UNTESTED{background:#edf1f5;color:#385472}.ok,.PASS{color:#006959;background:#e9f6ef}
 .grid{display:grid;gap:1px 24px;grid-template-columns:1fr 1fr}.row{padding:9px 0;border-bottom:1px solid #e5ecea}small{padding:2px 7px;border-radius:4px}
 summary{cursor:pointer}summary b:before{content:"+ ";color:#006959}details[open] summary b:before{content:"- "}
 .scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:10px;text-align:left;border:1px solid #dfeae7}th{min-width:100px}
 thead th{white-space:nowrap}footer{padding:20px 0 35px;color:#47616b;font-size:14px}
 @media(max-width:680px){.columns{grid-template-columns:1fr 1fr}.grid{grid-template-columns:1fr}article{flex-wrap:wrap;padding:14px}article code{display:block;margin-top:4px}}
 @media print{header,header *{background:white!important;color:black!important}article,.row{break-inside:avoid}.scroll{overflow:visible}table{font-size:9px}th{min-width:0}}
 </style></head><body><header><div><nav>SEOmaxxing / ${e(r.verdict)}<time>${e(r.at.replace('T', ' ').slice(0, 16))} UTC</time></nav>
 <h1>${e(r.site)}</h1><p>${r.mode === 'audit' ? (c.scope === 'sitemap' ? 'This sample covers sitemap URLs only. ' : 'This is a public sample. ') + 'A pass applies to inspected pages only. Release approval requires the source project and the owner’s review.' : 'Release checks for the ' + e(r.mode) + ' environment.'}</p>
 <div class="columns">${count('Paths discovered', c.discovered)}${count('HTML pages checked', r.pages.length)}${count('Rendered in both views', c.rendered)}${count('Items to fix', r.issues.filter((i) => i.level === 'error').length)}</div></div></header>
 <main><section class="panel"><h2>${e(ratingText(score))}</h2><p>${e(score.basis)}</p>${score.fixes.length ? '<b>Potential assumes these fixes</b><ul>' + score.fixes.map((f) => '<li>' + e(f.action) + '</li>').join('') + '</ul>' : ''}</section>${r.blockers.length ? '<section><h2>Release blockers</h2><div class="panel">' + r.blockers.map(e).join('<br>') + '</div></section>' : ''}
 <section><h2>What to do next</h2>${items.length ? `<p>${r.issues.length} findings grouped into ${items.length} items.</p>` : ''}${list || '<p>No findings in the checks that ran. Review untested items below.</p>'}</section>
 <section><h2>Check coverage</h2><div class="panel grid">${checks(r)
   .map((x) => `<div class="row">${x.name}<small class="${x.status}">${x.status}</small></div>`)
   .join('')}</div>
 ${r.skipped.length ? '<p>Outside this sample: ' + r.skipped.map(e).join(', ') + '</p>' : ''}</section>
 ${botRows ? `<section><h2>Crawler permissions</h2><p>These are robots.txt decisions. The final three columns relate to model training or other products. A denial there can be intentional. Actual access through the hosting provider is unconfirmed.</p><div class="scroll"><table><thead><tr><th>Path</th>${[...bots, ...training].map((b) => '<th>' + b + '</th>').join('')}</tr></thead><tbody>${botRows}</tbody></table></div></section>` : ''}
 <section><h2>Page evidence</h2>${r.pages.map((p) => `<details><summary><b>${e(p.path)}</b><code>${p.status} · ${p.links.length} internal links</code></summary><p>Title · ${e(p.title)}<br>Heading · ${e(p.heading)}<br>Description · ${e(p.description)}<br>Canonical · ${e(p.canonical)}<br>JSON-LD · ${e(p.schemas.join(', ') || 'None detected')}</p>${r.metrics[p.path] ? '<code>' + e(JSON.stringify(r.metrics[p.path])) + '</code>' : ''}</details>`).join('')}</section>
 <footer>SEOmaxxing • ${c.sitemap} sitemap entries • Search engines decide indexing, placement and AI citations. ${r.digest ? 'Build ' + e(r.digest) : ''}</footer></main></body></html>`
}
export function save(project: Project, r: Report) {
  const key = r.mode === 'audit' ? 'audit-' + new URL(r.site).hostname.replace(/[^\w.-]/g, '_') : r.mode
  const out = '.seomaxxing/' + key
  project.write(out + '.html', html(r))
  project.write(out + '.json', JSON.stringify({ ...r, score: rating(r) }, null, 2))
  return project.file(out + '.html')
}
