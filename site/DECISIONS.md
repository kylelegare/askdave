# Website decisions

## Before it goes live

1. Set `domain` in `config.mjs`. It's `askdave.example` now, and it appears on the certificate and the connect page.
2. Set `contactEmail`. Slack and the privacy page both need a real one.
3. Set `installOpen` to true once the product's `/install` route works.
4. Check every promise on the home, privacy and security pages against a test or a line of product code. None of them can be checked yet, because the product didn't exist when this was written. Remove any that aren't true.
5. Have someone qualified review the privacy page and terms, then remove the draft notices.
6. Click through the ChatGPT and Claude steps on `/connect` with real accounts. They come from the help pages as read on 21 December 2026, and nobody has tried them.

## Calls made

| What | Why | To change it |
| --- | --- | --- |
| The demo shows the answer arriving as a Slack message, then Kyle asks the AI for it | PLAN.md: version 1 can't push an answer into a chat. The spec's scene shows it landing by itself | `static/demo.js` and the transcript in `pages/index.html` |
| "We only store what goes through Ask Dave" also lists names, job titles, time zones and status | The spec stores those, so the shorter promise wasn't true | `pages/index.html` |
| The AI promise says the asker's AI app sees the answer | Same reason | `pages/index.html`, `pages/privacy.html` |
| How long checks are kept follows PLAN.md, not the spec | PLAN.md is newer: solid checks aren't kept, others last 24 hours, or 30 days once a question is sent | `pages/privacy.html` |
| "Add to Slack" goes to an extra page, `/add` | There's nothing to install yet, and an invite code needs somewhere to go | `installOpen` in `config.mjs` |
| Plain "Add to Slack" button without Slack's logo | Slack's brand rules weren't checked | `build.mjs`, `pages/index.html` |
| No dark mode | It's a noticeboard, with one set of paper colours | `static/style.css` |
| Fonts are served from the site | Google Fonts would see every visitor, and the site promises no trackers | `static/fonts/` |
| The word filter is short and matches whole words | Longer lists block real names | `static/certificate.js` |
