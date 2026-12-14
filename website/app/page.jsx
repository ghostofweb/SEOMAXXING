import { LockKeyhole, SquareTerminal, CirclePlay, Plus } from 'lucide-react'
import { repo, contact, prompt, site } from './project'
import { MenuButton, CopyButton, Sample, Connect } from './tools'

const faq = [
  [
    'Who can use the MCP today?',
    <>
      The GitHub repository is private. <a href={contact}>Message Sahiljeet on LinkedIn</a> with your
      GitHub username to request access. You can explore the sample audit here without an account.
    </>,
  ],
  [
    'Can I check a site that’s already live?',
    <>
      Yes. Use the local audit form with a public URL you have permission to check. It reads public pages
      and saves an HTML report and JSON on your computer. The MCP can scan up to 250 pages and render up
      to 25 of them at both desktop and mobile widths. A URL scan can’t approve a release.
    </>,
  ],
  [
    'What goes into the score?',
    <>
      Each group earns one point for a pass, half for review and zero for a failure or an unknown result.
      The score is scaled to ten. Untested and inapplicable groups are excluded. Potential assumes the
      suggested repairs pass a fresh check. A high score can still leave a release blocked.
    </>,
  ],
  [
    'Will my agent edit files or deploy my site?',
    <>
      The MCP starts with write access disabled. You can review a proposed diff and opt into applying it.
      A person has to confirm the public routes, claims, permissions, ownership and main user task for
      that build. Deployment stays in your hands.
    </>,
  ],
  [
    'Will this get my site cited by AI tools?',
    <>
      No tool can promise a citation or ranking. SEOMAXXING checks whether important copy is present in
      HTML and whether search crawlers can access it under your published rules. You choose which
      crawlers to allow.
    </>,
  ],
]
function Brand() {
  return (
    <a href="#top" className="brand" aria-label="SEOMAXXING home">
      <svg aria-hidden="true" viewBox="0 0 60 38">
        <path d="M0 34 13 11H25L12 34ZM17 34 34 4H46L29 34ZM34 34 47 11H59L46 34Z" />
      </svg>
      SEOMAXXING
    </a>
  )
}
const product = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'SEOMAXXING',
  url: site + '/',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Windows, macOS, Linux',
  softwareVersion: '0.1.0',
  description:
    'A local MCP server and command-line tool that checks technical SEO before deployment and audits public websites.',
}
export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(product) }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header id="top">
        <div className="shell head">
          <Brand />
          <nav aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#sample">Sample audit</a>
            <a href="#setup">Setup</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a
            className="github"
            href={repo}
            aria-label="GitHub repository, private access required"
            title="Private GitHub repository"
          >
            <img src="/assets/github.svg" width="20" height="20" alt="" />
            GitHub
            <LockKeyhole size={14} aria-hidden />
          </a>
          <MenuButton />
        </div>
      </header>
      <main id="main">
        <section className="hero" aria-labelledby="intro">
          <div className="shell hero-grid">
            <div className="intro">
              <div className="eyebrow">
                <img src="/assets/mcp.svg" width="21" height="21" alt="" />
                Local MCP server <span className="tinysep">/</span> v0.1.0
              </div>
              <h1 id="intro">
                SEO that ships <br />
                <em>with your code.</em>
              </h1>
              <p>
                Give your coding agent 18 technical SEO checks. Catch indexing errors, broken links and
                blocked AI crawlers before you deploy.
              </p>
              <div className="actions">
                <CopyButton value={prompt} title="Copy agent prompt" primary />
                <a className="button subtle" href="#sample">
                  <CirclePlay size={19} aria-hidden />
                  See sample audit
                </a>
              </div>
              <div className="access">
                The repo is private. <a href={contact}>Request access on LinkedIn</a>
              </div>
            </div>
            <div className="art" aria-hidden="true">
              <img src="/assets/engine.svg" width="650" height="595" fetchPriority="high" alt="" />
            </div>
          </div>
        </section>
        <div className="band">
          <div className="shell clients">
            <span>Works with</span>
            <div>
              <img width="31" height="31" src="/assets/claude.svg" alt="" />
              Claude Code
            </div>
            <div>
              <img width="29" height="29" src="/assets/codex.svg" alt="" />
              Codex
            </div>
            <div>
              <img width="28" height="28" src="/assets/cursor.svg" alt="" />
              Cursor
            </div>
            <div>
              <SquareTerminal strokeWidth={1.9} size={28} aria-hidden />
              Terminal
            </div>
          </div>
        </div>
        <section className="shell flow" id="how">
          <div>
            <div className="eyebrow">
              <span className="greenline" />
              How it works
            </div>
            <h2>
              Give your agent <br />
              the repo link.
            </h2>
            <p>
              Open the website project in your coding agent. Paste the prompt with the GitHub link and
              let it work through the build.
            </p>
            <p>
              It checks the routes, proposes changes and runs verification again. You review the diff and
              sign off on the exact build.
            </p>
          </div>
          <div className="promptBox">
            <div className="boxhead">
              <span>Agent prompt</span>
              <CopyButton value={prompt} title="Copy" compact />
            </div>
            <p>
              {prompt.split(repo)[0]}
              <a href={repo}>{repo}</a>
              {prompt.split(repo)[1]}
            </p>
          </div>
        </section>
        <section className="example" id="sample">
          <div className="shell demoGrid">
            <div className="story">
              <div className="eyebrow">
                <span className="greenline" />
                Sample audit
              </div>
              <h2>A single line can hide a page.</h2>
              <p>
                Say your pricing page still has a <code>noindex</code> tag from staging. The build
                succeeds. Search engines get a request to leave it out.
              </p>
              <p>
                Try the three fixes in this example. Watch the score change and see what still needs your
                approval.
              </p>
            </div>
            <Sample />
          </div>
        </section>
        <section className="shell connect" id="setup">
          <div>
            <div className="eyebrow">
              <span className="greenline" />
              Manual setup
            </div>
            <h2>Run the MCP locally.</h2>
            <p>
              Once you have <a href={repo}>repository access</a>, install Node.js 24 LTS and Git. Choose
              your client for the setup commands.
            </p>
            <p>Prefer a public URL check? Pick Terminal to open the local audit form.</p>
          </div>
          <Connect />
        </section>
        <section className="shell faq" id="faq">
          <h2>Questions</h2>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus size={20} aria-hidden />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer>
        <div className="shell end">
          <Brand />
          <div>
            Built by <a href={contact}>Sahiljeet Singh Kalsi</a>
          </div>
          <a href={repo}>GitHub</a>
          <a href="#setup">MCP setup</a>
        </div>
      </footer>
    </>
  )
}
