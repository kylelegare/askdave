# Ask Dave website

Plain HTML, CSS and a little JavaScript. No framework and no dependencies. Needs Node 20 or later.

```
npm run build   # pages/ + static/ -> dist/
npm start       # http://localhost:4173, with the real security headers
npm test        # links, page weight, no outside requests, certificate filter
```

- `config.mjs`: name, domain, contact address, and whether installs are open
- `pages/`: one file per page. The first line holds its title and description
- `static/`: copied as is
- `share.html`: the source of `static/share.png`

`dist/` is ready to be the static assets folder of the Cloudflare Worker. `_headers` is Cloudflare's format.

Fonts are Archivo, Courier Prime and Reenie Beanie, all under the SIL Open Font License. Their licences are in `static/fonts/`. The drawing of Dave is original.

See [DECISIONS.md](DECISIONS.md) for the calls made along the way and what must be true before this goes live.
