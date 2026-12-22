# Website decisions

## Before it goes live

1. Set `domain` in `config.mjs`. It's `askdave.example` now, and it appears on the certificate and the connect page.
2. Set `contactEmail`. Slack and the privacy page both need a real one.
3. Set `installOpen` to true once the product has a public `/install` route with invite codes. Version 1 has neither, so `/add` says it isn't open.
4. Check every promise on the home, privacy and security pages against a test or a line of product code. They were compared with the version 1 code on 21 and 22 December 2026 and corrected, but that was a read-through and not a set of tests. Check again after any change to what's stored or for how long.
5. Have someone qualified review the privacy page and terms, then remove the draft notices.
6. Click through the ChatGPT and Claude steps on `/connect` with real accounts. They come from the help pages as read on 21 December 2026, and nobody has tried them.

## Calls made

| What | Why | To change it |
| --- | --- | --- |
| The demo shows the answer arriving as a Slack message, then Kyle asks the AI for it | PLAN.md: version 1 can't push an answer into a chat. The spec's scene shows it landing by itself | `static/demo.js` and the transcript in `pages/index.html` |
| "We only store what goes through Ask Dave" also lists sign-in records and basic Slack details | Version 1 stores those, so the shorter promise wasn't true | `pages/index.html` |
| The AI promise says the asker's AI app sees the answer | Same reason | `pages/index.html`, `pages/privacy.html` |
| How long checks are kept follows PLAN.md, not the spec | PLAN.md is newer: solid checks aren't kept, others last 24 hours, or 30 days once a question is sent | `pages/privacy.html` |
| The site doesn't mention admin screens, exports or lower limits set by an admin | Version 1 has none of them. Setup and full deletion are run from the command line | `pages/privacy.html`, `pages/installed.html`, `pages/index.html` |
| The security page says the yes can't be checked in every AI app | The server can only show its own form where the app supports it | `pages/security.html` |
| "Add to Slack" goes to an extra page, `/add` | There's nothing to install yet, and an invite code needs somewhere to go | `installOpen` in `config.mjs` |
| Plain "Add to Slack" button without Slack's logo | Slack's brand rules weren't checked | `build.mjs`, `pages/index.html` |
| The demo's question is longer than the spec's "Which is it?" | Version 1 only lets an answer be shared if the question is at least five words | `static/demo.js` and `pages/index.html` |
| No dark mode | It's a noticeboard, with one set of paper colours | `static/style.css` |
| Fonts are served from the site | Google Fonts would see every visitor, and the site promises no trackers | `static/fonts/` |
| The word filter is short and matches whole words | Longer lists block real names | `static/certificate.js` |
