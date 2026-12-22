# Ask Dave

When your AI isn't sure, it asks the person who is.

Ask Dave is a connector for ChatGPT and Claude, plus a Slack bot. When an AI's answer to a question about your company isn't solid, it says why, works out who'd know, asks them on Slack once you say yes, and brings the answer back with a name and a date on it.

It isn't deployed anywhere yet, and it has never talked to a real Slack workspace. [HANDOFF.md](HANDOFF.md) has what works, what doesn't, and how to set it up.

## See it work

You need Node 22.18 or later. Nothing here needs an account.

```
npm install
npm test        # 240 tests, including the whole product running in Cloudflare's local runtime
npm run sim     # a made-up ladder company asks 20 questions
npm run check   # types
```

## Where things are

| Folder | What's in it |
| --- | --- |
| `core/` | The rules: is an answer solid, who to ask, working hours, spotting secrets. Plain functions. Every number is in `core/config.ts` |
| `store/` | One company's data, limits, reminders and deletion. `company.ts` has the behaviour, and `object.ts` puts it in a Cloudflare Durable Object |
| `slack/` | Everything Slack sends us, and every word people see there (`render.ts`) |
| `mcp/` | The five tools AI apps can call |
| `auth/` | Sign in with Slack |
| `worker.ts` | Joins them together |
| `sim/` | Pretty Good Ladders Inc., a pretend Slack and a pretend clock |
| `stub/` | A one-tool test server, for finding out whether real AI apps call the tool |
| `site/` | The website |

## Two rules worth knowing before you change anything

- The company and the person always come from the login, never from what the AI sends.
- Nothing is sent to Slack directly. It goes in the outbox, and the company's alarm sends it. That's how a question is never sent twice.

Results with real Claude as the assistant are in [docs/AI-TEST.md](docs/AI-TEST.md). Decisions are in [DECISIONS.md](DECISIONS.md), and the security review is in [docs/SECURITY-REVIEW.md](docs/SECURITY-REVIEW.md). There's no licence yet, so for now nobody else has permission to reuse this code.
