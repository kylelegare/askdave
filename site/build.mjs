// Turns pages/*.html into dist/*.html by adding the shared head, header and footer.
// No dependencies. Placeholders look like {{this}}.
import { readdir, readFile, writeFile, rm, mkdir, cp } from 'node:fs/promises';
import config from './config.mjs';

const here = new URL('./', import.meta.url);
const out = new URL('dist/', here);

const contact = config.contactEmail
  ? `<a href="mailto:${config.contactEmail}">${config.contactEmail}</a>`
  : '<strong>There isn’t an address yet. One goes here before anyone can install Ask Dave.</strong>';

const install = config.installOpen
  ? `<form class="form" action="/install" method="get">
  <label for="code">Invite code</label>
  <input id="code" name="code" required autocomplete="off" spellcheck="false">
  <button class="button">Continue to Slack</button>
</form>`
  : `<div class="notice"><p><strong>Ask Dave isn’t open yet.</strong> It’s being tried out first. When it opens it’ll be free and invite-only, and this is where the invite code will go.</p></div>`;

const values = {
  name: config.name,
  domain: config.domain,
  github: config.github,
  connector: `https://${config.domain}/mcp`,
  contact,
  install,
};

const fill = (html) =>
  html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Unknown placeholder {{${key}}}`);
    return values[key];
  });

const layout = (page, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title}</title>
<meta name="description" content="${page.description}">
${page.noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta property="og:title" content="${page.title}">
<meta property="og:description" content="${page.description}">
<meta property="og:image" content="https://{{domain}}/share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A memo reading: Your AI read everything. It still needs to ask Dave. Beside it, a framed Employee of the Month portrait of Dave.">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#D9DEE0">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
${(page.scripts ?? []).map((s) => `<script src="/${s}" defer></script>\n`).join('')}</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
  <a class="name" href="/">{{name}}</a>
  <nav aria-label="Main">
    <a href="/#how">How it works</a>
    <a href="/privacy">Privacy</a>
    <a class="button small" href="/add">Add to Slack</a>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <nav aria-label="Footer">
    <a href="/privacy">Privacy</a>
    <a href="/terms">Terms</a>
    <a href="/security">Security</a>
    <a href="/support">Support</a>
    <a href="{{github}}">GitHub</a>
  </nav>
  <p>Made in Vancouver. Dave was consulted.</p>
</footer>
</body>
</html>
`;

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL('static/', here), out, { recursive: true });

for (const file of await readdir(new URL('pages/', here))) {
  const source = await readFile(new URL(`pages/${file}`, here), 'utf8');
  // The first line of every page is a comment holding its settings as JSON.
  const [, settings, body] = source.match(/^<!--(\{.*?\})-->\n([\s\S]*)$/);
  await writeFile(new URL(file, out), fill(layout(JSON.parse(settings), body.trim())));
}

if (config.domain.endsWith('.example')) console.warn('Note: config.mjs still has the placeholder domain.');
if (!config.contactEmail) console.warn('Note: config.mjs has no contact email.');
