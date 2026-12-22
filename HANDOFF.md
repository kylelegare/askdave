# Handoff

Ask Dave is built as far as it can be without real accounts. The next steps are yours: set it up in a test Slack workspace, then try it with two or three real people.

## What works, and how to see it in five minutes

With Node 22.18 or later: `npm install`, then `npm test`, then `npm run sim`. The simulation writes `sim/report.md`, with every question, who was picked and why.

Built: checking an answer, suggesting who to ask, asking on Slack after a yes, working hours and limits, "not me", passing it on, one question back, reminders, editing, sharing and deleting answers, saved answers, Sign in with Slack, an off switch, full deletion and the website.

## What doesn't

- **It has never met real Slack, Cloudflare, ChatGPT or the Claude app.** Tests use stand-ins I wrote from the documentation, so expect small surprises on day one.
- **We don't know if ChatGPT or the Claude app will call it on their own.** Claude's model does, in a test outside the app. The stub test below checks the apps.
- **It can miss the person who decides.** When the only sources were rumours, real Claude suggested the people who'd heard them, and never the CEO who knew. The AI is now told to include whoever decides, but that hasn't been tried with a real AI since.
- **It can misread a reply.** "Sec, in a meeting" and "ask Marg" are held back and she's asked what she meant. That's done by matching phrases. A reviewer wrote 29 more non-answers by hand, such as "I thought we already decided this", and 26 went through as answers. The common ones were added and 8 still do, but those phrases are known now, so expect worse in real use. What limits the harm: the asker's AI is told a reply may not be an answer, and nobody else sees it unless she agrees after seeing the exact words.
- **It queries some real answers.** Of 23 short real answers, 11 were held for a tap, such as "Ask reception for a badge". It's now 9. One tap sends them. I'd rather be wrong that way round.
- **It suggests the wrong people about 3 times in 10.** On a made-up company I never saw, the right person was in the top three 10 of 14 times, or 6 of 14 without job roles.
- **In apps that can't show our form, probably including ChatGPT, the server can't prove the person said yes.** It relies on the app's own confirmation and the AI's honesty.
- **One Slack workspace only.** There's no public install, invite codes, admin screens or export.
- **The website promises things that don't exist yet.** Before anyone outside sees it, fix: `/install`, adding people and exporting from the Home tab, and the privacy page's wording on Slack keys, which are Cloudflare secrets and not in our database. It also says we keep the AI's draft. We don't. We do keep topic words and sign-in records, which it should mention.
- **No licence.** Until you pick one, nobody else may reuse the code.

## Test results

| Check | Result |
| --- | --- |
| Automated tests | 271 of 271 pass |
| Right verdict, 20 made-up company questions | 20 of 20 |
| Right person in the top three, 9 questions that needed one | 9 of 9 |
| The same, when the AI doesn't suggest job roles | **7 of 9** |
| Right person in the top three, on the reviewers' second made-up company | **19 of 22**, or 12 of 22 without job roles |
| The same, on a company the builder never saw | **10 of 14**, or 6 of 14 without job roles |
| Typed messages that reached the wrong asker, in a random run of 629 | 0 |
| Nobody suggested when nobody knows | Yes |
| Real Claude checked company questions by itself | 20 of 20, and 14 of 15 in a harder round |
| Real Claude left general questions alone | 12 of 12 |
| Real Claude reached the right person and brought the answer back | **8 of 9** |
| Messages sent without a yes | 0 |

The rows about made-up questions had no AI in them, so read those as "the rules work as designed". The real Claude rows are in `docs/AI-TEST.md`, with the misses and what they can't tell us. They were run before the changes below.

A security review found 19 problems. Then three reviewers who didn't write the code tried to break it, and found eight things that had to be fixed first, plus smaller ones. All but the ones listed in `docs/SECURITY-REVIEW.md` were changed. One of them attacked the fixes again and found eight more problems, two of them serious. Those are changed too, each with its own test, and held when attacked once more.

## Ten decisions you might disagree with

1. It serves one workspace until the trial is over. Other companies come after.
2. You run setup, the off switch and deletion from a terminal. There's no admin screen.
3. Email addresses aren't collected, so people are matched by Slack ID or name.
4. If Slack doesn't confirm a question arrived, it's never sent again. The asker is told.
5. A saved answer newer than every document counts as solid. On a careful topic, only if it came from the person who decides. If sources disagree, only from them or someone on the newest source.
6. Pricing, legal, HR and security need two recent, agreeing sources, unless you put your own `strictTopics` list in `company.json`, which replaces ours.
7. Answers are private to the asker unless the person who answered chooses to share.
8. Late answers and corrections still count, and the asker is told what changed. Anything typed outside a question's thread needs a tap before it goes anywhere.
9. Nobody is told that a coworker has a similar question waiting.
10. Requests for passwords are refused and not recorded.

The rest are in `DECISIONS.md`.

## Set it up

**First, the cheap test.** Follow `stub/README.md`. It needs only a Cloudflare account and nobody else sees it. If fewer than 60% of company questions get checked, stop and rethink the trigger.

**Then the real thing.** You need a Cloudflare account and a Slack workspace where you can install apps. Make a new, empty workspace for the first run. I expect a trial to fit Cloudflare's free plan, but haven't confirmed that.

1. **Create the storage.** Run `npx wrangler login`, then `npx wrangler kv namespace create OAUTH_KV`. Put the ID it prints in `wrangler.jsonc`, replacing `FILL_ME_IN`.
2. **Get your address.** Run `npm run deploy`. Put the address it prints in `PUBLIC_URL`, with no slash at the end.
3. **Create the Slack app.** Run `npm run manifest -- https://your-address`. At api.slack.com/apps, choose to create an app from a manifest, and paste it in. Slack may say it can't verify the events address yet. That's fixed in step 6.
4. **Fill in the rest of `wrangler.jsonc`.** `SLACK_CLIENT_ID` is under Basic Information. `SLACK_TEAM_ID` starts with T and is in your workspace's web address after `app.slack.com/client/`.
5. **Install the app, then add the keys.** Install it to the workspace from its settings page. Run each of these and paste the value when asked:

   ```
   npx wrangler secret put SLACK_CLIENT_SECRET    # Basic Information
   npx wrangler secret put SLACK_SIGNING_SECRET   # Basic Information
   npx wrangler secret put SLACK_BOT_TOKEN        # OAuth & Permissions, starts with xoxb-
   npx wrangler secret put STATE_KEY              # output of: openssl rand -hex 32
   npx wrangler secret put OPERATOR_KEY           # run openssl again, and keep a copy
   ```

6. **Deploy again** with `npm run deploy`. In the Slack app's Event Subscriptions, press Retry if the address isn't verified.
7. **Say who your Daves are.** Copy `company.example.json` to `company.json` and use names as they appear in Slack. `closed` lists the days nobody should be messaged, such as `"2026-12-24 to 2027-01-01"`. It replaces our two, 25 December and 1 January. Then:

   ```
   export ASKDAVE_URL=https://your-address ASKDAVE_OPERATOR_KEY=your-operator-key
   npm run operator -- setup company.json
   npm run operator -- status
   ```

8. **Connect your AI.** Add `https://your-address/mcp` as a custom connector in Claude or ChatGPT, and sign in with Slack.
9. **Add this to your AI's instructions:**

   > For questions about our company, including people, policies, budgets, pricing, customers, systems and projects, check your answer with Ask Dave before replying. If it says the answer is shaky or missing, tell the user why and offer to ask the person it suggests. Never contact anyone without the user's yes.

`npm run operator -- off` stops all messages at once. People can still delete their answers and sign out. Anything they type while it's off is lost. `delete-everything --yes` can't be undone.

## What to try first with real people

1. Alone in the empty workspace, ask yourself something from a second account. Press every button, then edit and delete the answer.
2. Tell two or three people what's coming, and add them as Daves. Use it for two weeks on real work.
3. Count three things: how often it checked without being told to, how often it picked the right person, and whether anyone paused it. If someone pauses it, ask why before changing anything.

Before another company uses it, get an outside security review.
