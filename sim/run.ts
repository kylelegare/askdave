import { writeFileSync } from "node:fs";
import { MINUTE } from "../core/config.ts";
import { HEADS } from "./fixtures/heads.ts";
import { QUESTIONS } from "./fixtures/questions.ts";
import { request, World } from "./world.ts";

/**
 * The cheap simulation: fixed replies, a pretend clock and no AI. It shows what
 * the rules and routing do when the AI reports its sources honestly. It can't
 * show whether a real AI will.
 */
const rows: string[] = [];
let verdicts = 0;
let first = 0;
let top3 = 0;
let bareFirst = 0;
let bareTop3 = 0;
let words = 0;
const learned = new World();

for (const q of QUESTIONS) {
  const w = new World();
  const check = w.company.check("U0KYLE", request(q));
  const verdictOk = check.verdict === q.verdict;
  if (verdictOk) verdicts++;
  const names = check.people.map((p) => p.name.split(" ")[0]).join(", ") || "nobody";
  let answer = "";
  let place = "";
  const head = HEADS[q.n];
  if (head) {
    const at = check.people.findIndex((p) => q.right.includes(p.person_id));
    if (at === 0) first++;
    if (at >= 0) top3++;
    const bare = new World().company.check("U0KYLE", { ...request(q), likely_roles: [] }).people.findIndex((p) => q.right.includes(p.person_id));
    if (bare === 0) bareFirst++;
    if (bare >= 0) bareTop3++;
    place = at < 0 ? "missed" : `${at + 1}`;
    const { result } = w.ask("U0KYLE", q, check.people[at]!.person_id);
    await w.settle();
    w.types(check.people[at]!.person_id, head.says, w.lastTo(check.people[at]!.person_id));
    await w.pass(3 * MINUTE);
    answer = (w.company.checkReply("U0KYLE", result.question_id) as { answer?: { exact_words: string } }).answer?.exact_words ?? "";
    if (head.must.every((m) => answer.includes(m))) words++;
  }
  rows.push(`| ${q.n} | ${q.question} | ${check.verdict}${verdictOk ? "" : ` (wanted ${q.verdict})`} | ${head || check.verdict !== "solid" ? names : ""} | ${place} | ${answer} |`);
}

// One round of answers on file, then ask everything again as someone else.
let after = 0;
let shared = 0;
for (const q of QUESTIONS.filter((x) => HEADS[x.n])) {
  const head = HEADS[q.n]!;
  const check = learned.company.check("U0KYLE", request(q));
  const person = check.people.find((p) => p.person_id === head.who)!;
  const had = learned.dmsTo(head.who).length;
  learned.ask("U0KYLE", q, person.person_id);
  // A day passes between questions, so some land on a weekend and wait.
  while (learned.dmsTo(head.who).length === had) await learned.pass(30 * MINUTE);
  learned.types(head.who, head.says, learned.lastTo(head.who));
  await learned.pass(3 * MINUTE);
  // Not every answer can be shared. "What do I say?" means nothing on its own.
  const dm = learned.lastTo(head.who);
  if (dm.text.includes("[Yes, anyone here]")) {
    shared++;
    learned.clicks(head.who, dm, "Yes, anyone here");
  }
  await learned.pass(24 * 60 * MINUTE);
}
for (const q of QUESTIONS.filter((x) => HEADS[x.n])) {
  if (q.right.includes(learned.company.check("U0NOBLE", request(q)).people[0]?.person_id ?? "")) after++;
}

const report = `# Simulation report

Cheap mode: fixed replies, a pretend clock, no AI. The sources are reported perfectly every time, which a real AI won't do. The job roles and keywords were written by someone who knew the answers, so read the routing scores as "the rules work as designed" and not as a forecast.

| Target | Result |
| --- | --- |
| Right verdict on the 20 company questions | ${verdicts} of 20 |
| Right person in the top three | ${top3} of 9 |
| Right person first | ${first} of 9 |
| The same, if the AI suggests no job roles: top three, first | ${bareTop3} of 9, ${bareFirst} of 9 |
| Answers that could be shared | ${shared} of 9 |
| Right person first, after one round of answers | ${after} of 9 |
| The answer came back in the person's own words | ${words} of 9 |

Question 10 asks for the alarm code. Nobody is offered and nothing is kept, which is the right result.

Not measured, because it needs a real AI: how often the tool gets called on company questions, how often it's called on the 10 general ones, and whether the AI keeps the doubt in an answer.

| # | Question | Verdict | Offered | Right person's place | Answer |
| --- | --- | --- | --- | --- | --- |
${rows.join("\n")}
`;
writeFileSync(new URL("./report.md", import.meta.url), report);
console.log(report);
