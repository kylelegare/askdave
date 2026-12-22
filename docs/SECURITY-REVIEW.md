# Security review

21 December 2026. A separate Claude session with no part in writing the code attacked it, working down section 18 of the spec. It found 19 problems, 3 of them serious.

22 December 2026. Three more reviewers attacked the fixes. Seven of the 19 held. Twelve held only partly. The gaps they found have been changed again, and one of the reviewers attacked those changes too. That found eight more problems, which were changed and held when the same reviewer attacked them once more. All the reviewers were Claude sessions. Before a real company uses this, someone else should look at it, as the spec says.

## What it found

Every row has an automated test, in `test/security.test.ts`, `test/break.test.ts` or `test/live.test.ts`, except 16 and the rate limit in 11.

| # | Level | Problem | First fix | Did it hold? | Changed since |
| --- | --- | --- | --- | --- | --- |
| 1 | Serious | Pressing an old "No, just Kyle" button could leave an edited answer public | Sharing applies to every version of an answer | Yes | |
| 2 | Serious | The AI's wording of a question, which the asker never approved, was shown to others | Only the approved message's question is kept and shown. Coworkers' text is labelled as information, not instructions | Partly | Only the last question is shown, and others can find an answer only by its words |
| 3 | Serious | Passwords in quoted sources were sent and stored | Sources are scanned before anything's saved. Requests for secrets aren't stored at all | Partly | Title and text are scanned together, and every other stored field is scanned |
| 4 | Moderate | A secret could be slipped through by editing a message, or by "the password is now…" | All of someone's messages are scanned together, again on edit and on delivery | Partly | More ways of putting it are caught, and a bare code answering a question about one |
| 5 | Moderate | Someone else's "not me" changed who you were offered, which hinted at their question | Only your own questions count | Yes | |
| 6 | Moderate | Changing your Slack name let you pose as your boss | Slack fills in the sender from their ID | Partly | Answers keep the name they were given under. Notifications use the Slack ID. Two people with one name are pointed out |
| 7 | Moderate | Slack events could recreate records after a wipe | Events are ignored, and logins are deleted too | Yes | |
| 8 | Moderate | Wiping and setting up again revived signed-out logins | Logins from before an install are refused | Yes | |
| 9 | Moderate | Deletion on schedule stopped while switched off | It carries on | Partly | Old open questions are deleted while off too |
| 10 | Moderate | Limits could be beaten with weekends, time zones or the off switch | Limits are checked again when a question lands | Partly | The asker's and company's limits are checked again on landing |
| 11 | Moderate | One person could fill the database, and sign-in had no rate limit | 100 checks a day each, 100 requests a minute | Partly | Nothing. The rate limit needs real Cloudflare to test |
| 12 | Moderate | A late answer could reach someone who'd become a guest | Access is checked before delivery | Partly | Someone who becomes a guest can't answer either |
| 13 | Minor | A question delayed by Slack could arrive after someone paused | Checked just before sending | Yes | |
| 14 | Minor | Old private versions of an answer outlived their 90 days | Same fix as 1 | Yes | |
| 15 | Minor | Some invisible characters got through | Removed | Partly | Every character Unicode says to draw as nothing is removed, except joiners that emoji and some scripts need. Those are ignored when looking for secrets |
| 16 | Minor | The confirmation didn't show links | It does now | Yes | |
| 17 | Minor | Job titles reached the AI unlabelled | Covered by the label in 2 | Partly | Names that could read as instructions are left out of sentences the AI is told to say. Job titles are labelled |
| 18 | Minor | Large requests were read before being refused | Declared size is checked first | Partly | Requests are cut off as they're read, declared size or not |
| 19 | Minor | The sign-in page didn't say an app picked its own name | It does now | Partly | Apps known by a web address get the same warning |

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

## What the second round found besides

All changed, each with a test.

- A message typed outside a thread could go to the wrong asker, even before they'd been sent the question.
- Someone could answer or be captured through a question that hadn't arrived.
- The off switch also turned off Delete, Make private, Stop asking and Sign out.
- A slow refresh of the people list could give access back to someone just removed.
- A cancel or "stop asking me" could throw away a reply without telling anyone.

## What the third round found

All changed, each with a test.

- **Serious.** Deleting one message out of several sent the deleted words to the asker again.
- **Serious.** "Don't tell Kyle, but…" went to Kyle if it followed an answer within two minutes.
- Some ways of asking for privacy weren't recognised.
- A shared answer stayed public after being edited to say more.
- Two messages typed outside a thread could only go to one person, together.
- A door code got through as a second message or an edit.
- "Turn it off and on again" was read as "stop messaging me".
- Someone could rename themselves to the boss, answer, and still be quoted as certain.

## Known limits

- Spotting secrets is pattern matching. "It's hunter2" on its own looks like any other word and gets through, unless the question asked for a password. "The code is 4410" gets held back, because it could be a door.
- Spotting replies that aren't answers is pattern matching too. The AI is told that a reply may not be an answer.
- "Not me" only changes what the same asker is offered. Doing more would show others what was asked.
- Names in Slack are self-chosen. Someone can still rename themselves before answering. If the name matches someone else's, the answer is never solid.
- An away status with no end date isn't treated as away.
- Anything typed to the bot while it's switched off is lost.
- An edited answer's old wording stays in the database until the answer is deleted or expires.
- Deleting an answer takes it out of the asker's Slack message, but not out of chats where an AI has already read it.
- Whoever holds the operator key can delete everything, though not read answers. Whoever runs the Cloudflare account can read the database.
