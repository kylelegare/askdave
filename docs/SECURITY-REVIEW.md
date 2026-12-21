# Security review

21 December 2026. A separate Claude session with no part in writing the code attacked it, working down section 18 of the spec. It found 3 serious, 9 moderate and 7 minor problems. All 19 were changed. The fixes were checked by tests, but **not by a second independent review**. Before a real company uses this, someone other than the builder should look at it, as the spec says.

## What it found

"Test" means there's an automated test for that fix, mostly in `test/security.test.ts`.

| # | Level | Problem | Fix | Test |
| --- | --- | --- | --- | --- |
| 1 | Serious | Pressing an old "No, just Kyle" button could leave an edited answer public | Sharing applies to every version of an answer | Yes |
| 2 | Serious | The AI's wording of a question, which the asker never approved, was shown to others | Only the approved message's question is kept and shown. Coworkers' text is labelled as information, not instructions | Yes |
| 3 | Serious | Passwords in quoted sources were sent and stored | Sources are scanned before anything's saved. Requests for secrets aren't stored at all | Yes |
| 4 | Moderate | A secret could be slipped through by editing a message, or by "the password is now…" | All of someone's messages are scanned together, again on edit and on delivery | Yes |
| 5 | Moderate | Someone else's "not me" changed who you were offered, which hinted at their question | Only your own questions count | Yes |
| 6 | Moderate | Changing your Slack name let you pose as your boss | Slack fills in the sender from their ID | Yes |
| 7 | Moderate | Slack events could recreate records after a wipe | Events are ignored, and logins are deleted too | Yes, except a wipe during a people sync |
| 8 | Moderate | Wiping and setting up again revived signed-out logins | Logins from before an install are refused | Yes |
| 9 | Moderate | Deletion on schedule stopped while switched off | It carries on | Yes |
| 10 | Moderate | Limits could be beaten with weekends, time zones or the off switch | Limits are checked again when a question lands | Yes, except the company-wide cap |
| 11 | Moderate | One person could fill the database, and sign-in had no rate limit | 100 checks a day each, 100 requests a minute | Checks only. The rate limit needs real Cloudflare |
| 12 | Moderate | A late answer could reach someone who'd become a guest | Access is checked before delivery | Yes |
| 13 | Minor | A question delayed by Slack could arrive after someone paused | Checked just before sending | Yes |
| 14 | Minor | Old private versions of an answer outlived their 90 days | Same fix as 1 | Yes |
| 15 | Minor | Some invisible characters got through | Removed | Yes |
| 16 | Minor | The confirmation didn't show links | It does now | No |
| 17 | Minor | Job titles reached the AI unlabelled | Covered by the label in 2 | No |
| 18 | Minor | Large requests were read before being refused | Declared size is checked first | No |
| 19 | Minor | The sign-in page didn't say an app picked its own name | It does now | No |

## Section 18, row by row

| Risk | Where it stands |
| --- | --- |
| One company sees another's data | Each company has its own database, and the company comes only from the login. Tested. Only one company can be served today |
| Something private goes to the wrong coworker | Claude can show a form with the recipient, message, quotes and links. **Other apps, probably including ChatGPT, rely on their own confirmation and the AI doing as it's told.** The server can't tell if they did |
| Someone reads a private answer | Checked on every read. Tested with every question from three other people |
| A reply has instructions aimed at the AI | Returned as a labelled quote. This lowers the risk. It can't remove it, because the AI still reads the words |
| A question has a trick aimed at the person | Slack shows our text without reading markup in it. Links show their real site |
| Fake requests from Slack | Signature and time checked on every request. Tested |
| Stolen database | Slack's keys are never in it. They're Cloudflare secrets. Logins are stored as hashes. **Questions and answers rely on Cloudflare's own disk encryption** |
| Callbacks reaching internal systems | There are none, because MCP Events was left out |
| An agent pings everyone | Limits per asker, person and company, plus an off switch |
| "What's the admin password?" | The AI has to flag it. If it doesn't, the question can still be sent, but a reply that looks like a secret is held back |
| Bad install links | There's no public install yet. Every sign-in step is single-use and tied to one browser |

## Known limits

- Spotting secrets is pattern matching. "It's hunter2" on its own looks like any other word and gets through. "Area code is 416" gets held back by mistake.
- Deleting an answer can't remove it from chats where someone has already seen it.
- Whoever holds the operator key can delete everything, though not read answers. Whoever runs the Cloudflare account can read the database.
