# SEOMAXXING landing page

The public Next.js page lives at [seomaxxing-mcp.vercel.app](https://seomaxxing-mcp.vercel.app/). Deploy from this directory only. No website request triggers a crawler, asks for a GitHub credential or sends a client project to a server.

Run `npm ci` and `npm run dev` in this folder. For a production check use `npm run build` and `npm start`. The audit interaction uses an illustrative 16-group sample and three reversible changes. The MCP runs locally from the public repository.

## Editing

- Update the site URL, repository link, contact and copyable prompt in `app/project.js`. The same origin drives metadata, robots and sitemap. Keep the alternate-host redirect in `vercel.json` in sync.
- The custom illustration is `public/assets/engine.svg`. The social preview is `public/share.png` at 1200 by 630. Icons from Lobe Icons and Hanken Grotesk fonts include their license files in `public/assets/`.
- Check with `npx impeccable@4.13.14 detect http://localhost:3000` and repeat with `--viewport 390x844`. Verify the copy buttons, sample fixes, reset, client switcher, FAQs and mobile navigation.
- From the toolkit root, run `node dist/cli.js scan https://seomaxxing-mcp.vercel.app --pages 1 --render 1` for a public smoke test.
