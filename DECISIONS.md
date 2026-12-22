# Decisions

What was decided while building without Kyle, why, and how to change it. None of these change a DECIDED item in the spec. Website decisions are in `site/DECISIONS.md`.

## From the plan

These replaced the spec where the two differed.

| What | To change it |
| --- | --- |
| It serves one Slack workspace for now. All the code still treats the company as something that varies, and each has its own database, so other companies can be added after the trial | `companyFor` in `env.ts` is the only place that picks the company. Add an install flow and a token store there |
| A fresh saved answer that's newer than every document makes the verdict solid, with the limits listed under "After the break test". The user's AI decides if it really answers the question | `checkAnswer` in `core/rules.ts` |
| Staleness is judged on the newest firm source, not the newest guess | Same |
| When sources disagree, people on the newest one get 2 extra points | `POINTS` in `core/config.ts` |
| The AI suggests likely job roles and keywords, and says if the answer would be a secret | `mcp/server.ts` |
| Solid checks aren't kept. Others last a day, or 30 days once a question is sent | `KEEP` in `core/config.ts` |
| A reply is delivered after 2 quiet minutes, or 10 at most | `REPLY` in `core/config.ts` |
| Left out: live replies into the chat, admin screens, invite codes, the paid AI simulation | See `IDEAS.md` |

## Made while building

| What | Why | To change it |
| --- | --- | --- |
| Email addresses aren't collected, though the plan allowed matching on them | It needs another Slack permission, and the privacy page doesn't list emails. People are matched by Slack ID or name | Add `users:read.email` in `scripts/manifest.mjs`, then `findPerson` in `core/routing.ts` |
| Naming a coworker works. `find_people` takes `person_name` | Otherwise "ask Raj" could only reach Raj if the rules had already suggested him | `mcp/server.ts` |
| After a "not me" or a silence, `check_reply` suggests who to try next | When one person was offered alone, there was nobody left to pick | `tryNext` in `store/company.ts` |
| The author of a draft or a guess counts for 1 point, not 4 | They weren't sure either | `onUnsureSource` in `core/config.ts` |
| After three people say no, no more names are offered | In a test, one question went round four people | `noesPerQuestion` in `core/config.ts` |
| For a secret, it names who to see in person | Refusing without a name left the user stuck. Nothing is sent or stored | `offer` in `store/company.ts` |
| An answer that arrives after a question expires still counts | Throwing it away wastes the person's time | `core/states.ts` |
| Typing beside the question works, after a tap to say who it's for | People don't always reply in a thread | `personSaid` in `store/company.ts` |
| "Not me" opens a small box with an optional name, in place of a separate skip button | Closing it by mistake doesn't lose the question | `slack/render.ts` |
| If Slack doesn't confirm a question arrived, it isn't sent again, and the asker is told | Two copies are worse than an honest "not sure" | `sent` in `store/company.ts` |
| Nobody sees that someone else has a similar question waiting | It would give away what they're asking about | `similarWaiting` in `store/company.ts` |
| The "asking you because" line doesn't name the source, and Slack fills in the sender's name from their ID | Otherwise someone could fake who a message is from | `slack/render.ts` |
| Saved answers show only the last question of the message the asker approved, and can't be shared if it's under five words | Nobody had agreed to the AI's version, or to publishing the rest of the message | `publicQuestion` in `core/words.ts` |
| The AI's draft answer isn't stored | Nothing uses it | `withoutSecrets` in `store/company.ts` |
| An asker gets 10 questions per rolling 24 hours, counting any still waiting to go out | By calendar day, a weekend's worth could all land on Monday | `recentAsks` in `store/company.ts` |
| At most 100 unsolid checks per person per day | Stops one login filling the database | `LIMITS` in `core/config.ts` |
| No Cloudflare Queue. Messages wait in the company's own database | One less service, and it makes "never send twice" simple | `slack/pump.ts` |
| Topics, the fallback person, the off switch and full deletion are run from the command line | The plan leaves admin screens until after the trial | `scripts/operator.mjs` |
| Requests are limited to 100 a minute per address or person | Slows down floods of sign-ins and tool calls | `ratelimits` in `wrangler.jsonc` |
| `SPEC.md` and `PLAN.md` aren't in the repo | The repo is public, and they weren't written for the public | Add them if you're happy for anyone to read them |

## After the break test

Three reviewers who didn't write the code attacked commit 6ee6670. These are the calls made while fixing what they found. Each fix has a test in `test/break.test.ts` or `test/live.test.ts`. The 63 in `test/break.test.ts` all fail on 6ee6670.

| What | Why | To change it |
| --- | --- | --- |
| Nothing typed outside a question's thread goes anywhere without a tap | It used to go to whoever's question was open, which wasn't always the person they meant | `personSaid` |
| A reply that looks like "hang on", "ask Marg", "stop" or a question is shown back with buttons, and nothing is sent until one is pressed | They were being delivered and saved as answers | `core/replies.ts` |
| An unsure answer is delivered, but never counts as solid or as knowing the subject | A guess is still useful if it's labelled as one | `UNSURE` in `core/replies.ts` |
| One question back, one reply, then it's over | Spec section 11 asks for one round | `askBack` |
| Threaded answers are accepted in any state except cancelled, or when the asker is gone | Section 11 asks for late answers and additions | `canTake` |
| A question can't be cancelled while its reply is in the two-minute wait | The person has done the work, and it was being thrown away without a word | `cancel` |
| Editing or deleting a Slack message edits or deletes the answer, and the asker's copy | It's what people expect it to do | `replyChanged` |
| A small typo fix keeps the answer's old date. Anything bigger makes it new | Otherwise an old answer could look fresh | `newVersion` |
| Anything beyond a typo makes a shared answer private until they agree again | They hadn't agreed to share the new words | Same |
| When sources disagree, a saved answer settles it only from the listed decider or someone on the newest source | The reviewers suggested the decider alone. That broke the spec's own scene, where Linda settles the party budget and isn't listed as deciding it | `involved` in `core/rules.ts` |
| On a careful topic, only the listed decider's saved answer is solid | "25% I reckon" from social media was beating the price list | Same |
| Sharing is offered inside the original message, not in a new one | It halves the messages people get. It gives no notification, so fewer answers may be shared | `answeredNote` in `slack/render.ts` |
| 25 December and 1 January are closed unless `company.json` says otherwise | Nobody wants this on Christmas Day | `DEFAULT_CLOSED` in `core/config.ts` |
| Someone who told you "not me" isn't offered to you again on that subject. Other askers aren't affected | Changing what others see would give away your question | `declined` in `core/routing.ts` |
| Job titles match through a small table of common jobs, then by the topic's own words for people with no other clue | Literal matching missed a Financial Controller for "finance" | `SAME_JOB` in `core/routing.ts` |
| Having answered once counts for 180 days, and only a little for nearby subjects | One answer was making someone the expert on everything close to it | `ROUTING` in `core/config.ts` |
| Suspected secrets still can't be sent with a button | The reviewers agreed. The wording now explains it, and she isn't reminded | `core/safety.ts` |

### Existing tests that changed

These insisted on something the review showed was wrong. No other test was loosened.

| Test | Was | Is |
| --- | --- | --- |
| Typing next to the question | Delivered straight away | Needs one tap |
| Two questions waiting, typed outside a thread | Refused, and the words were lost | Offers a button for each |
| A message after delivery | "Already been dealt with" | Added, and the asker is told |
| Editing an answer | Nobody told | The asker is told |
| "Which party?" is passed on word for word | Counted as an answer | Taken out of that list. It has its own tests as a question back |
| A saved answer beats a disagreement | From anyone | From the decider or someone on the newest source |
| Two sources on a careful topic | The same document twice was enough | Two different ones |
| "Area code is 416" | Held back as a known false alarm | Allowed. Unplaced codes are still held |
| The reuse question | A second message | In the first one |
| The fallback person, with no other clue | Used question 7 | Uses a subject no title matches, because question 7 now finds the warehouse lead |
| Message wording, and finding the Reply button | Old wording and first position | New wording, and by its ID |

## After the second attack

One reviewer attacked commit dea6520 and found eight problems. The tests are under "the second attack" in `test/break.test.ts`.

| What | Why | To change it |
| --- | --- | --- |
| Deleting one message of an answer removes it from the asker's Slack and from the database, with every version that had it | It was being quoted back to the asker as "Before, it said" | `newVersion`, "cut" |
| Editing an answer replaces the asker's old copies and never quotes the old words. The old version stays in the database until the answer is deleted | The spec says history stays. Someone may be editing because the old words were a mistake | `takeBack` |
| Anything that sounds private is held for a tap, whatever else is waiting. That includes edits | "Don't tell Kyle, but" was going to Kyle if it followed an answer | `reply`, `replyChanged` |
| The Reply and edit boxes refuse private-sounding words and say why. The Reply box says typing it in the thread gives the choice to send it anyway | A box can show an error, but not a choice | `slack/inbound.ts` |
| Two messages typed outside a thread are joined only when one question is open | They can be answers to two people | `typedLoose` |
| When a question asked for a code, a few words with a code in them are held back too, such as "it's 4821 now" | The reviewer found a second message and an edit got through. This is the same gap | `isBareSecret` in `core/safety.ts` |
| A typo is a letter or two in a longer word. Numbers, days, months and "not" never count | "Yes" to "no" was passing as a typo, and keeping the answer shared | `isTypo` |
| A saved answer is never solid if two people share the name it was said under | Someone could rename themselves, answer, and rename back | `namesake` |

One existing test changed: editing a shared answer from the Home tab now makes it private until it's shared again.
