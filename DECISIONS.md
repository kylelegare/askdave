# Decisions

What was decided while building without Kyle, why, and how to change it. None of these change a DECIDED item in the spec. Website decisions are in `site/DECISIONS.md`.

## From the plan

These replaced the spec where the two differed.

| What | To change it |
| --- | --- |
| It serves one Slack workspace for now. All the code still treats the company as something that varies, and each has its own database, so other companies can be added after the trial | `companyFor` in `env.ts` is the only place that picks the company. Add an install flow and a token store there |
| A fresh saved answer that's newer than every document makes the verdict solid. The user's AI decides if it really answers the question | `checkAnswer` in `core/rules.ts` |
| Staleness is judged on the newest firm source, not the newest guess | Same |
| When sources disagree, people on the newest one get 2 extra points | `POINTS` in `core/config.ts` |
| The AI suggests likely job roles and keywords, and says if the answer would be a secret | `mcp/server.ts` |
| Solid checks aren't kept. Others last a day, or 30 days once a question is sent | `KEEP` in `core/config.ts` |
| A reply is delivered after 2 quiet minutes, or 10 at most | `REPLY` in `core/config.ts` |
| Left out: live replies into the chat, admin screens, invite codes, the paid AI simulation | See `IDEAS.md` |

## Made while building

| What | Why | To change it |
| --- | --- | --- |
| Email addresses aren't collected, though the plan allowed matching on them | It needs another Slack permission, and the privacy page doesn't list emails. People are matched by Slack ID or exact name | Add `users:read.email` in `scripts/manifest.mjs`, then `findPerson` in `core/routing.ts` |
| Naming a coworker works. `find_people` takes `person_name` | Otherwise "ask Raj" could only reach Raj if the rules had already suggested him | `mcp/server.ts` |
| After a "not me" or a silence, `check_reply` suggests who to try next | When one person was offered alone, there was nobody left to pick | `tryNext` in `store/company.ts` |
| The author of a draft or a guess counts for 1 point, not 4 | They weren't sure either | `onUnsureSource` in `core/config.ts` |
| After three people say no, no more names are offered | In a test, one question went round four people | `noesPerQuestion` in `core/config.ts` |
| For a secret, it names who to see in person | Refusing without a name left the user stuck. Nothing is sent or stored | `offer` in `store/company.ts` |
| An answer that arrives after a question expires still counts | Throwing it away wastes the person's time | `core/states.ts` |
| Typing beside the question works, if only one is waiting | People don't always reply in a thread | `personSaid` in `store/company.ts` |
| "Not me" opens a small box with an optional name, in place of a separate skip button | Closing it by mistake doesn't lose the question | `slack/render.ts` |
| If Slack doesn't confirm a question arrived, it isn't sent again, and the asker is told | Two copies are worse than an honest "not sure" | `sent` in `store/company.ts` |
| Nobody sees that someone else has a similar question waiting | It would give away what they're asking about | `similarWaiting` in `store/company.ts` |
| The "asking you because" line doesn't name the source, and Slack fills in the sender's name from their ID | Otherwise someone could fake who a message is from | `slack/render.ts` |
| Saved answers keep the question the asker approved, not the AI's wording | Nobody had seen or agreed to the AI's version | `approvedQuestion` in `store/company.ts` |
| The AI's draft answer isn't stored | Nothing uses it | `withoutSecrets` in `store/company.ts` |
| An asker gets 10 questions per rolling 24 hours, counting any still waiting to go out | By calendar day, a weekend's worth could all land on Monday | `recentAsks` in `store/company.ts` |
| At most 100 unsolid checks per person per day | Stops one login filling the database | `LIMITS` in `core/config.ts` |
| No Cloudflare Queue. Messages wait in the company's own database | One less service, and it makes "never send twice" simple | `slack/pump.ts` |
| Topics, the fallback person, the off switch and full deletion are run from the command line | The plan leaves admin screens until after the trial | `scripts/operator.mjs` |
| Requests are limited to 100 a minute per address or person | Slows down floods of sign-ins and tool calls | `ratelimits` in `wrangler.jsonc` |
| `SPEC.md` and `PLAN.md` aren't in the repo | It's public, and they weren't written for the public | Add them once it's private |
