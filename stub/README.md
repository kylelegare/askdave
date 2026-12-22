# The cheap test

The riskiest guess in this project is that an AI app will call the tool on company questions, and report honestly what it found. This finds out before anyone real is involved.

It's one tool, `check_answer`, using the real description and rules. It contacts nobody, stores nothing itself, and has no sign-in. It prints each call to your Cloudflare logs, **including the question and the quotes from your documents**, so use it only with your own account and documents you're happy to have there.

## Set it up

```
npx wrangler login
openssl rand -hex 16                                       # copy this
npx wrangler secret put STUB_PATH -c stub/wrangler.jsonc   # paste it
npm run deploy:stub
```

Your connector address is the one it prints, plus `/` and the random word. Treat the whole address like a password. In Claude or ChatGPT, add it as a custom connector with no authentication.

Watch the calls with `npx wrangler tail askdave-stub`.

## Run it

Ask the 30 questions in the spec's Appendix B, changed to fit your real company, plus your normal work for a week. Do it three ways:

1. The address with `/bare` on the end: the tool description only
2. The address as it is: with server instructions too
3. The same, with the paragraph from `HANDOFF.md` pasted into your AI's instructions

Count how many company questions got checked, how many general ones did, and how often `sources_disagree` was right.

**Stop sign:** if fewer than 60% of company questions get checked even with the paragraph, the automatic trigger isn't reliable. The product is then "ask Dave" on request, and the trigger is a bonus.

When you're done: `npx wrangler delete -c stub/wrangler.jsonc`.
