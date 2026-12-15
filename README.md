# SEOmaxxing

Built by [Sahiljeet Singh Kalsi](https://ghostofweb.com/).

[View the landing page and try the sample audit](https://seomaxxing.ghostofweb.com/). Copy the prompt into your coding agent or follow the local setup below.

Give a coding agent a website project and ask it to prepare the first release. Or enter a public URL for a read-only website check. Both use the same TypeScript rules, with separate standards for evidence.

| Input | Output |
| --- | --- |
| Website folder | Reviewable source patch, browser tests, Lighthouse budgets, human sign-off and a build-specific release decision |
| Public HTTPS URL | Prioritized HTML and JSON findings, page evidence and a crawler policy table. Always **AUDIT ONLY** |

## Start here

Install Node.js 24 LTS. Clone this repository with `git clone https://github.com/ghostofweb/SEOMAXXING.git` and run `cd SEOMAXXING`. On Windows you can double-click **Audit Website.cmd** in the checkout. It installs the dependencies on first use, prepares Chromium and opens a form on your computer. Close the terminal when finished.

For a terminal or coding agent, run these commands from the checkout.

```sh
npm ci --ignore-scripts
npm run build
npm run browser
npm run ui
```

Use the terminal instead of the form with `node dist/cli.js scan https://example.org --pages 5 --render 1 --open`. Replace the example with an authorized public URL. Reports are saved under `.seomaxxing/` in the working directory. A subsequent scan of the same host replaces that local report. The app has no hosted backend, analytics or API key requirement.

## Ask an agent

> Use the SEOmaxxing skill on this website project. Prepare it for the first deployment. Inspect routes and existing crawl policy, show the source changes, apply authorized fixes, build the site and run verification. Preserve private routes and training choices. Tell me what still needs human review. Do not publish anything.

Point the agent at [SKILL.md](skills/seomaxxing/SKILL.md) or copy its parent folder into the client's skills directory. An agent with shell access can use the CLI directly. A chat without tools can review an exported report.

### Read both scores

Every scan and verification reports **current** and **potential** technical readiness out of 10. The HTML report groups identical findings by affected path. CLI JSON, saved JSON and the MCP tools `scan`, `verify` and `status` expose `score.current`, `score.potential`, `score.fixes` and coverage. Empty scans return null for both scores.

- Each assessed group counts once. Pass earns 1, review earns 0.5, fail or unknown earns 0. Divide by assessed groups, multiply by ten and round to one decimal place. Untested and inapplicable groups are shown separately.
- Potential models a passing retest of the listed repairs on the same pages. It holds access policy, host responses, approvals, unverified dependencies, missing evidence and performance measurements constant. Some repairs require a developer. Re-run to measure the result.
- Compare scores only for matching scopes. A high score can coexist with a critical blocker. The verdict still governs release. Search placement, traffic, conversions and AI citations require independent evidence.

For a larger site use `seomaxxing scan https://example.org --sitemap-only --pages 100 --render 5 --prioritize /pricing/ --open` after setup. Repeat `--prioritize` for additional sitemap paths. This mode samples the entry page if listed, then the prioritized paths and remaining sitemap entries up to the page limit. It excludes off-map links, so use a discovery scan as well when checking archives or missing URLs. Larger runs can exceed client timeouts.

### Connect the MCP server

Use an absolute path to the compiled CLI. Run **one** of the following commands for your client, replacing both paths. Use `node` even on Windows. Run Claude Code configuration in the target website project.

```sh
codex mcp add seomaxxing -- node "/path/to/SEOMAXXING/dist/cli.js" mcp --project "/path/to/website"
claude mcp add --transport stdio seomaxxing -- node "/path/to/SEOMAXXING/dist/cli.js" mcp --project "/path/to/website"
```

For other local stdio clients see [the example configuration](examples/mcp.json). Only bind a **trusted** project. Without `--project` the server works for public audits and status queries. Add `--reports /existing/directory` to save local reports. Source writes require a separate `--allow-write` flag and the reviewed patch digest. Prefer one server per project. For larger verifications increase the client timeout or use the CLI.

| MCP tool | What it does |
| --- | --- |
| `scan` | Accepts `url`, optional `pages` (1–250), `render` (0–25), `sitemapOnly` and `prioritize` (up to 25 sitemap paths). Reports coverage and both scores. |
| `propose_patch` | Produces a unified diff, manual tasks and a SHA-256 digest from the bound project's manifest. |
| `apply_patch` | Opt-in. Recomputes the diff, checks the digest, backs up existing files and writes approved changes. |
| `verify` | Runs a new preflight. Use `live: true` to check the configured production origin after release. |
| `status` | Returns a historical snapshot, 10 issues and 10 URL summaries at a time. Supply `offset` for more. |

No MCP tool grants human approval, executes arbitrary shell commands, deploys a build or submits URLs to an external service.

## Try the developer workflow

All commands below run from the toolkit folder. Copy [the intentionally incomplete demo](examples/demo) first so its original files stay unchanged.

```sh
node -e "require('node:fs').cpSync('examples/demo','.seomaxxing/demo',{recursive:true})"
node dist/cli.js plan --project .seomaxxing/demo
node dist/cli.js apply --project .seomaxxing/demo --digest REPLACE_WITH_REVIEWED_DIGEST
node dist/cli.js verify --project .seomaxxing/demo
```

The example adds a title, description, viewport, canonical, Product JSON-LD, robots.txt and a sitemap. Verification should stay **BLOCKED** pending review. The demo domain is fictional. Do not claim real ownership or deployment for it. `npm test` exercises successful approval and a simulated live host.

### Use a real website

1. Keep the toolkit separate from the website. Run `npm link` in the built toolkit if you want the local `seomaxxing` command. Alternatively substitute `node /absolute/path/to/dist/cli.js` throughout. Add `.seomaxxing/` to the website's `.gitignore` before generating reports or backups.
2. In the website root, run `seomaxxing init --origin https://your-domain.example --dir site` with the actual production origin and HTML folder. Omit `--dir` for Next.js App Router detection. You can also create [the manifest](docs/manifest.md) manually.
3. Review the inferred routes, production output folder, factual copy, task selector and policy. Run `seomaxxing plan`. Check the diff, then `seomaxxing apply --digest HASH`. Fix any remaining template or component issues in the source. Rebuild using the project's normal build command.
4. Run `seomaxxing verify`. Inspect `.seomaxxing/preview.html`. Correct blockers and repeat. A human then runs `seomaxxing approve --reviewer "Your name"` and answers the five prompts after the fresh tests. Run `seomaxxing verify` again before deployment.
5. Deploy the exact reviewed build through your existing process. Run `seomaxxing verify --live` against the configured HTTPS origin. Review `.seomaxxing/live.html`. A production header, missing sitemap or changed page can block the live check even if preview passed.

**Exit codes** for verification are 0 for a successful gate, 1 for blocked and 2 for setup or runtime errors. A public scan exits 0 when it inspected HTML, even when it found problems. Use `--json` for machine-readable CLI output. [GitHub Actions integration](docs/manifest.md#github-actions) runs the same gate.

## Scope of the 18 checks

| Area | Checks |
| --- | --- |
| Discovery | Route inventory, private paths, status codes, index directives, canonical URLs, internal links, sitemap |
| Readability | Initial HTML, metadata, required visible facts, structured data, crawler rules, AI permissions, languages and variants |
| Browser | Mobile rendering, images and assets, accessible interactions, lab performance |

A failure, an unknown required result, a skipped required test or missing approval blocks the release. Warnings need review. An empty private-route list or absent structured data is outside scope when the owner accepts that manifest. The report includes these as N/A. No score overrides failures.

## Limits worth knowing

- Automatic patching covers static HTML, simple Next.js App Router server metadata and static crawl files. Existing framework metadata, private access, rendering architecture, JavaScript bugs and business copy often need project-specific edits. Repeatable builds matter.
- Public scans are bounded samples. Query variants, external dependencies, robots exclusions and protected URLs restrict coverage. Playwright loads a same-origin view without cookies or third-party scripts. It checks the primary control without committing a transaction. Lighthouse runs only against a trusted local preview.
- A permissions table describes robots rules. It cannot verify requests from actual search providers, indexing, rich-result eligibility, rankings or citations. Google Search AI settings and model training preferences are separate owner decisions. No special AI mirror or llms.txt file is required by this gate.
- Keep reports, approval receipts and backups private. They may contain page text, route names and source fragments. Review any agent-proposed diff. Use Git for rollback. See [constraints and evidence](docs/manifest.md).

[Research and original plan](SEOmaxxing.md) · [Developer brief](output/pdf/SEOmaxxing-Launch-Gate.pdf) · [Google AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) · [OpenAI crawlers](https://developers.openai.com/api/docs/bots) · [Anthropic crawlers](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler) · [Perplexity crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)

The research files describe the proposal. This README and the manifest reference describe the implementation.
