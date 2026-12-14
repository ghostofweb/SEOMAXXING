# Website configuration and release evidence

Put `seomaxxing.yml` in the website root. Paths are relative to this folder. Use a dedicated build directory containing the actual publishable output. Avoid credentials, private files and user data. See the [working demo](../examples/demo/seomaxxing.yml).

```yaml
origin: https://www.example.org
buildDir: dist
publicDir: public
pages:
  - path: /
    file: src/index.html
    title: Workshop dates | Field School
    description: Find the next field workshop and see which materials are included.
    lang: en
    facts: ["Workshop dates", "Materials included"]
    task: 'main a[href="/dates/"]'
  - path: /dates/
    file: src/dates/index.html
    facts: ["Saturday workshops"]
private: ["/account/"]
removed: ["/old-event/"]
excludedHTML:
  404.html: Custom error document, served with HTTP 404
search: [Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot]
training:
  GPTBot: false
  ClaudeBot: false
  Google-Extended: false
budgets:
  lcpMs: 2500
  cls: 0.1
  tbtMs: 200
```

## Adjust for your project

- **Source and output**. `file` is the editable source. `publicDir` receives static sitemap and robots files. Your build must copy them into `buildDir`. A plain HTML site may use the same folder for both. Avoid modifying generated output that the next build will discard. Generated HTML patches require an explicit closing head tag. For unsupported frameworks omit `file` and use your coding agent to edit the actual source.
- **Inventory**. Start at `/`. Use unique origin-relative paths with the deployed trailing slash convention, including all dynamic pages, pagination and public variants. Add at least one visible `facts` string per page and one unique CSS `task` selector on a primary action. Text comparisons normalize whitespace and preserve case. The static server maps `/a` to `a`, `a.html` or `a/index.html`. Unexpected static HTML blocks verification unless listed in `excludedHTML` with a reason. Never treat an exclusion as access control.
- **Routing**. Protected routes must return 401, 403, 404 or 410 anonymously. Removed routes must return 404 or 410. Configure `redirects: [{from: /old, to: /new}]` for a permanent 301 or 308. The built-in preview serves files only. Use a real production-like loopback preview to verify redirects, middleware or SSR. An inaccessible route is unknown.
- **SSR and Next.js**. Set `preview: http://127.0.0.1:3000` and `releaseId` to an immutable build identifier. Serve the identifier in `X-SEO-Release` on every public HTML response in both environments. Start the production server yourself. Ensure the identifier changes for each deployment. Include all dynamic routes explicitly. Preview testing trusts the supplied project and server. Never bind an unfamiliar repository or a privileged local service. The server cannot run build scripts for you.
- **Metadata and markup**. The patcher adds or updates the configured title, description and canonical, and adds a missing viewport. It can add an approved `schema` object to HTML. Existing unowned JSON-LD, managed CMS output and existing Next.js metadata require review. Validation covers JSON syntax, type presence, configured fields and selected visible facts. Consult the [Rich Results Test](https://search.google.com/test/rich-results) for feature eligibility.
- **Search policy**. List the search bots you want to check. The training map is optional. Omission leaves training unasserted. A new robots file defaults to allowing public crawling with explicit training preferences applied. Existing rules stay intact. Keep intentional restrictions. The audit reads snippet controls and robots.txt, while actual provider account settings require confirmation.
- **Budgets**. Lighthouse evaluates LCP, CLS and total blocking time for every preview route. The example budgets are project defaults. TBT is a lab metric. Real-user INP needs field observations. Playwright checks both 390 and 1366 pixel layouts. Browser tests block third-party assets and non-GET requests in the isolated view. Lighthouse runs a normal trusted local navigation. Use test integrations in the preview.
- **Limits**. A project manifest supports up to 250 public paths. Public scans default to 10 pages and one rendered page. The crawler reads up to 10 same-origin XML sitemap files. It limits individual responses to 4 MB and browser assets to 8 MB, with an aggregate limit of 150 MB per run. Large sites, cross-domain languages, compressed sitemap files, query-based routes and unusual redirects may need another workflow. No raw external redirects are followed by the HTTP reader. An entry redirect between the HTTPS www and apex hosts can restart a public scan. Do not treat a truncated sample as a whole-site result.

## Release evidence

An approval covers the normalized manifest, local build files and response fingerprint. Static HTML, XML sitemaps and robots files are compared by bytes. An SSR release ID replaces the HTML byte check when configured. CDN rewriting can legitimately produce a mismatch. Investigate rather than overriding the result. The live report reuses the reviewed local lab pass and checks the deployed routes, TLS, headers, rendering and crawler policy again.

`.seomaxxing/approval.json` is a local human attestation. It is not a cryptographic identity check. Protect it separately from untrusted input. The CLI never calls webmaster APIs. If `submissionRequired: true`, a trusted external submission step must set `SEOMAXXING_SUBMITTED_DIGEST` to the verified build digest after obtaining a receipt. Treat this as an external assertion. No credential belongs in the manifest.

Every source patch is bound to the generated diff and current files. Existing files are backed up under `.seomaxxing/backups/<digest>/`. Files are replaced individually, so use a branch and review Git changes for rollback, including newly created files.

## GitHub Actions

Use a trusted branch and protected environment. Build the site first, then run this repository's composite action in the same job, before your deploy command. Make a second call with `stage: live` after deployment. Use a pinned commit for releases and grant the consuming repository access to the private action. Provide Node 24 and a Chromium-capable runner. The toolkit tests run on Windows.

```yaml
- name: Require SEO launch approval
  uses: ghostofweb/SEOMAXXING@main
  with:
    project: .
    stage: preview
  env:
    SEOMAXXING_APPROVAL: ${{ secrets.SEOMAXXING_APPROVAL }}
```

Store the exact reviewed approval JSON in the protected secret for that build or supply an equivalent protected release input. Never let an untrusted pull request supply the receipt or execute jobs with deployment secrets. Use the identical build artifact when output is nondeterministic. The action installs its own locked dependencies. It does not publish the website or change DNS.
