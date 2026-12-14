'use client'
import { useState, useEffect, useRef } from 'react'
import { Copy, Check, Menu, X, RotateCcw, CircleCheck, CircleAlert, TriangleAlert } from 'lucide-react'
import { repo } from './project'

export function MenuButton() {
  const [open, toggle] = useState(false)
  const button = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.key === 'Escape') {
        toggle(false)
        button.current?.focus()
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [open])
  return (
    <div className="hamburger">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => toggle(!open)}
      >
        {open ? <X /> : <Menu />}
      </button>
      {open && (
        <nav aria-label="Mobile" onClick={() => toggle(false)}>
          <a href="#how">How it works</a>
          <a href="#sample">Sample audit</a>
          <a href="#setup">Setup</a>
          <a href="#faq">FAQ</a>
        </nav>
      )}
    </div>
  )
}
export function CopyButton({ value, title, primary, compact }) {
  const [status, set] = useState('idle')
  const timeout = useRef(null)
  useEffect(() => () => clearTimeout(timeout.current), [])
  async function copy() {
    clearTimeout(timeout.current)
    try {
      await navigator.clipboard.writeText(value)
      set('done')
      timeout.current = setTimeout(() => set('idle'), 2400)
    } catch {
      set('manual')
    }
  }
  return (
    <>
      <button
        className={'button ' + (primary ? 'primary' : compact ? 'compact' : '')}
        type="button"
        onClick={copy}
      >
        {status === 'done' ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
        <span aria-live="polite">{status === 'done' ? 'Copied' : title}</span>
      </button>
      {status === 'manual' && (
        <div className="fallback">
          <label>
            Select and copy the text below
            <textarea readOnly autoFocus rows={5} onFocus={(e) => e.target.select()} value={value} />
          </label>
          <button type="button" onClick={() => set('idle')}>
            Close
          </button>
        </div>
      )}
    </>
  )
}
const items = [
  {
    name: 'Index controls',
    path: '/pricing',
    problem: 'Remove the staging noindex directive.',
    fixed: 'The pricing page allows indexing.',
  },
  {
    name: 'Canonical URL',
    path: '/docs',
    problem: 'Replace the preview host with the live domain.',
    fixed: 'The canonical points to the live URL.',
  },
  {
    name: 'Media and layout',
    path: '/',
    problem: 'Reserve space for the cover image.',
    fixed: 'Image dimensions are set in the HTML.',
  },
]
export function Sample() {
  const [done, set] = useState([false, false, false])
  const n = done.filter(Boolean).length
  const score = (((13.5 + Number(done[0]) + Number(done[1]) + Number(done[2]) * 0.5) / 16) * 10).toFixed(
    1,
  )
  return (
    <div className="report">
      <div className="reportHead">
        <strong>example.com</strong>
        <span>Illustrative preview</span>
      </div>
      <div className="scores" aria-live="polite">
        <div>
          <span>Current</span>
          <strong>
            {score}
            <small> / 10</small>
          </strong>
        </div>
        <div>
          <span>Potential</span>
          <strong>
            10.0<small> / 10</small>
          </strong>
        </div>
        <div className="assessed">
          16 of 18 groups tested
          <br />
          {13 + n} passed
        </div>
      </div>
      <ul>
        {items.map((item, i) => {
          const Icon = done[i] ? CircleCheck : i === 2 ? TriangleAlert : CircleAlert
          return (
            <li key={item.path} className={done[i] ? 'fixed' : i === 2 ? 'warn' : 'err'}>
              <Icon size={19} aria-hidden />
              <div>
                <strong>{item.name}</strong> <code>{item.path}</code>
                <p>{done[i] ? item.fixed : item.problem}</p>
              </div>
              <button
                type="button"
                aria-label={(done[i] ? 'Undo fix for ' : 'Try fix for ') + item.name}
                onClick={() => set(done.map((d, j) => (i === j ? !d : d)))}
              >
                {done[i] ? 'Undo' : 'Try fix'}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="result">
        <span aria-live="polite">
          {n === 3
            ? 'Checks passed. Human sign-off required.'
            : n === 2 && done[0] && done[1]
              ? 'Review the warning before sign-off.'
              : 'Release blocked until errors are fixed.'}
        </span>
        <button type="button" disabled={!n} onClick={() => set([false, false, false])}>
          <RotateCcw aria-hidden size={14} />
          Reset
        </button>
      </div>
    </div>
  )
}
const base = `git clone ${repo}.git
cd SEOMAXXING
npm ci --ignore-scripts
npm run build
npm run browser`
const commands = {
  'Claude Code':
    'claude mcp add --transport stdio seomaxxing -- node "/path/to/SEOMAXXING/dist/cli.js" mcp --project "/path/to/website"',
  Codex:
    'codex mcp add seomaxxing -- node "/path/to/SEOMAXXING/dist/cli.js" mcp --project "/path/to/website"',
  Cursor: JSON.stringify(
    {
      mcpServers: {
        seomaxxing: {
          command: 'node',
          args: ['/path/to/SEOMAXXING/dist/cli.js', 'mcp', '--project', '/path/to/website'],
        },
      },
    },
    null,
    2,
  ),
  Terminal: 'npm run ui',
}
export function Connect() {
  const [client, set] = useState('Claude Code')
  return (
    <div className="terminal">
      <div className="choices" role="group" aria-label="Choose a client">
        {Object.keys(commands).map((k) => (
          <button type="button" key={k} aria-pressed={client === k} onClick={() => set(k)}>
            {k}
          </button>
        ))}
      </div>
      <div className="snippet">
        <div className="boxhead">
          <span>Build once</span>
          <CopyButton value={base} title="Copy" compact />
        </div>
        <pre>
          <code>{base}</code>
        </pre>
      </div>
      <div className="snippet" key={client}>
        <div className="boxhead">
          <span>
            {client === 'Cursor'
              ? '.cursor/mcp.json'
              : client === 'Terminal'
                ? 'Start the audit form'
                : 'Connect ' + client}
          </span>
          <CopyButton value={commands[client]} title="Copy" compact />
        </div>
        <pre>
          <code>{commands[client]}</code>
        </pre>
        {client !== 'Terminal' && (
          <p>
            {client === 'Cursor'
              ? 'Merge this into your website project’s MCP config.'
              : 'Run this from your website project.'}{' '}
            Replace both paths with absolute paths on your machine. Restart {client} to load the server.
          </p>
        )}
      </div>
    </div>
  )
}
