import { beforeEach, describe, expect, test } from "vitest";
import { DAY, HOUR, LIMITS } from "../core/config.ts";
import { minutes, request, World } from "../sim/world.ts";
import { QUESTIONS } from "../sim/fixtures/questions.ts";
import { NOW, PEOPLE, SOURCES, TZ } from "../sim/fixtures/company.ts";
import { toMember, awayUntil } from "../slack/inbound.ts";
import { fromSlack } from "../slack/text.ts";
import { Refused } from "../store/company.ts";

const [KYLE, LINDA, DAVE, CARLOS, PRIYA, NOBLE, BEV, RAJ, SAM, MARG] = PEOPLE.map((p) => p.slackId) as string[] as [string, string, string, string, string, string, string, string, string, string];
const q = (n: number) => QUESTIONS[n - 1]!;

let w: World;
beforeEach(() => {
  w = new World();
});

describe("the party scene", () => {
  test("runs start to finish, and Sam gets it second-hand on a later day", async () => {
    const check = w.company.check(KYLE, request(q(1)));
    expect(check).toMatchObject({ verdict: "shaky", reasons: ["Two sources disagree: “Budget is $5,000” and “We're at $3,500 now”"] });
    expect(check.people[0]).toMatchObject({ name: "Linda Okafor", would_get_it: "now" });
    await w.settle();
    expect(w.dms).toHaveLength(0);

    const { result } = w.ask(KYLE, q(1));
    await w.settle();
    const dm = w.lastTo(LINDA);
    expect(dm.text).toBe(
      [
        "You've been identified as someone who knows things. Sorry about that. I'm a bot that finds the coworker who'd know. Kyle and Kyle's AI app will get your reply, word for word. Nobody else will, unless you say so.",
        "At most three a day, never outside 9 to 5 on weekdays.",
        "[Don't ask me things]",
        "Kyle is asking about holiday party budget and found two answers that don't match.",
        "Holiday party plan, 1 Dec: Budget is $5,000",
        "#holiday-party thread, 9 Dec: We're at $3,500 now",
        "What's the holiday party budget?",
        "[Reply] [Not me] [Ask someone else]",
        "Asking you because you wrote something this came from. Sent by @U0KYLE using Ask Dave. Reply in this thread. It goes to them and their AI app, word for word.",
      ].join("\n"),
    );

    await w.pass(minutes(3));
    w.types(LINDA, "$3,500. And no karaoke this year.", dm);
    await w.settle();
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "waiting", tell_user: expect.stringContaining("replying now") });
    await w.pass(minutes(2));
    expect(w.lastTo(KYLE).text).toContain("$3,500. And no karaoke this year.");
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({
      status: "answered",
      answer: { exact_words: "$3,500. And no karaoke this year.", said_by: "Linda Okafor", say_it_like: "That's what Linda said today." },
    });
    expect(dm.text).toContain("Answered. Kyle has it, word for word.");
    expect(dm.text).not.toContain("[Reply]");

    // Nobody else sees it until she says so.
    expect(w.company.check(SAM, request(q(1))).saved_answers).toEqual([]);
    // She's asked in the message she already has, and sees exactly what they'd see.
    expect(w.dmsTo(LINDA)).toHaveLength(1);
    expect(dm.text).toContain("Linda Okafor was asked: What's the holiday party budget?\n$3,500. And no karaoke this year.");
    w.clicks(LINDA, dm, "Yes, anyone here");
    await w.settle();
    expect(dm.text).not.toContain("[Yes");
    expect(dm.text).toContain("Anyone here can see this one");

    await w.pass(3 * DAY);
    const later = w.company.check(SAM, request(q(1)));
    expect(later.saved_answers[0]).toMatchObject({ exact_words: "$3,500. And no karaoke this year.", say_it_like: "That's what Linda said on Monday.", fresh: true, verdict_if_it_matches: "solid" });
  });
});

describe("saying yes", () => {
  test("only people on the check's list, with the right name, on your own check", () => {
    const check = w.company.check(KYLE, request(q(1)));
    const go = (over: object, who = KYLE) => () => w.company.askPerson(who, { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "Which is it?", ...over }, "app");
    expect(go({ person_id: MARG, person_name: "Marg Doyle" })).toThrow(Refused);
    expect(go({ person_name: "Priya Raman" })).toThrow(/doesn't match/);
    expect(go({ check_id: "chk_nope" })).toThrow(/expired or isn't yours/);
    expect(go({}, SAM)).toThrow(/expired or isn't yours/);
    expect(go({ message: "hey @channel?" })).toThrow(/channel/);
    expect(go({ message: "word ".repeat(81) })).toThrow(/80 words/);
    expect(go({ message: "The password is hunter2, right?" })).toThrow(/password/);
    expect(go({ message: "\u200b" })).toThrow(/empty/);
  });
  test("the same ask twice sends one DM", async () => {
    const check = w.company.check(KYLE, request(q(1)));
    const input = { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "Which is it?" };
    const a = w.company.askPerson(KYLE, input, "app");
    const b = w.company.askPerson(KYLE, input, "app");
    await w.settle();
    expect(b).toMatchObject({ question_id: (a as { question_id: string }).question_id });
    expect(w.dmsTo(LINDA)).toHaveLength(1);
    expect(() => w.company.askPerson(KYLE, { ...input, message: "Which one?" }, "app")).toThrow(/already has this question/);
  });
  test("asking for a secret offers nobody and can't be sent", () => {
    const check = w.company.check(KYLE, request(q(10)));
    expect(check.people).toEqual([]);
    expect(check.verdict).toBe("nothing");
    expect(check.check_id).toBeNull();
    expect(check.next_step).toContain("Don't send this one");
    expect(check.talk_to_in_person).toMatchObject({ name: "Dave Kowalski" });
    expect(() => w.company.askPerson(KYLE, { check_id: "null", person_id: DAVE, person_name: "Dave Kowalski", message: "What's the alarm code?" }, "app")).toThrow(Refused);
    expect(w.db.dump()).not.toContain("4417");
  });
  test("naming someone finds them", () => {
    const found = w.company.findPeople(KYLE, { topic: "forklifts", keywords: [], likely_roles: [], person_name: "raj", asks_for_secret: false });
    expect(found.people).toMatchObject([{ name: "Raj Gill" }]);
    expect(w.company.findPeople(KYLE, { topic: "x", keywords: [], likely_roles: [], person_name: "Kyle", asks_for_secret: false }).people).toEqual([]);
  });
});

describe("not annoying people", () => {
  test("nothing goes out at night, and it can be called off", async () => {
    w.now = Date.parse("2026-12-22T02:00:00Z");
    const { result, person } = w.ask(KYLE, q(1));
    expect(person.would_get_it).toBe("at 9am tomorrow");
    expect(result).toMatchObject({ status: "scheduled", tell_user: expect.stringContaining("It's 9pm for Linda") });
    await w.pass(HOUR);
    expect(w.dms).toHaveLength(0);
    const second = w.ask(SAM, q(5));
    w.company.cancel(SAM, second.result.question_id);
    await w.pass(12 * HOUR);
    const got = w.dmsTo(LINDA);
    expect(got).toHaveLength(1);
    expect(got[0]!.at).toBe(Date.parse("2026-12-22T14:00:00Z"));
  });
  test("three a day per person, counted on the day they'd get it", async () => {
    const saturday = Date.parse("2026-12-19T16:00:00Z");
    w.now = saturday;
    w.ask(KYLE, q(5));
    w.ask(SAM, q(5));
    w.ask(PRIYA, q(5));
    const check = w.company.check(BEV, request(q(5)));
    expect(check.people.map((p) => p.person_id)).not.toContain(LINDA);
    expect(check.not_available).toContainEqual({ name: "Linda Okafor", why: "had enough questions for one day" });
    w.now = Date.parse("2026-12-22T15:00:00Z");
    expect(w.company.check(BEV, request(q(5))).people[0]!.person_id).toBe(LINDA);
  });
  test("a limit reached between the check and the yes still holds", () => {
    const check = w.company.check(BEV, request(q(5)));
    for (const who of [KYLE, SAM, PRIYA]) w.ask(who, q(5));
    expect(() => w.company.askPerson(BEV, { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "How many?" }, "app")).toThrow(/enough questions/);
  });
  test("ten a day per asker", () => {
    let sent = 0;
    const people = [LINDA, DAVE, CARLOS, PRIYA, NOBLE];
    const names = Object.fromEntries(PEOPLE.map((p) => [p.slackId, p.name]));
    expect(() => {
      for (let i = 0; i < 15; i++) {
        const id = people[i % people.length]!;
        const found = w.company.findPeople(KYLE, { topic: `thing ${i}`, keywords: [], likely_roles: [], person_name: names[id]!, asks_for_secret: false });
        w.company.askPerson(KYLE, { check_id: found.check_id!, person_id: id, person_name: names[id]!, message: `Thing ${i}?` }, "app");
        sent++;
      }
    }).toThrow(/limit/);
    expect(sent).toBe(LIMITS.perAskerPerDay);
  });
  test("one reminder, then it expires, and a late answer still counts", async () => {
    const { result, check } = w.ask(KYLE, q(1));
    await w.pass(4 * HOUR + 1000);
    expect(w.dmsTo(LINDA)).toHaveLength(2);
    expect(w.lastTo(LINDA).text).toContain("won't remind you again");
    await w.pass(20 * HOUR);
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "expired" });
    expect(w.lastTo(KYLE).text).toContain("Linda hasn't replied. They might be busy.");
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ try_next: { check_id: check.check_id, people: [{ name: "Priya Raman" }, { name: "Sam Whitlock" }] } });
    expect(w.dmsTo(LINDA)).toHaveLength(2);
    w.types(LINDA, "$3,500, sorry", w.dmsTo(LINDA)[0]);
    await w.settle();
    expect(() => w.company.askPerson(KYLE, { check_id: check.check_id!, person_id: PRIYA, person_name: "Priya Raman", message: "Which?" }, "app")).toThrow(/replying right now/);
    await w.pass(minutes(3));
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "answered" });
  });
  test("pause, stop, away and do not disturb", async () => {
    w.company.pause(LINDA, true);
    expect(w.company.check(KYLE, request(q(1))).not_available?.[0]).toMatchObject({ name: "Linda Okafor", why: expect.stringContaining("break") });
    await w.pass(8 * DAY);
    expect(w.company.check(KYLE, request(q(1))).people[0]!.person_id).toBe(LINDA);
    w.company.optOut(LINDA, true);
    expect(w.company.check(KYLE, request(q(1))).people.map((p) => p.person_id)).not.toContain(LINDA);
    w.company.optOut(LINDA, false);
    w.company.setDnd({ [LINDA]: w.now + HOUR });
    expect(w.company.check(KYLE, request(q(1))).not_available?.[0]?.why).toMatch(/do not disturb/);
  });
  test("stopping while a question waits closes it and tells the asker", async () => {
    const { result } = w.ask(KYLE, q(1));
    await w.settle();
    w.company.optOut(LINDA, true);
    await w.settle();
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "declined" });
    expect(w.lastTo(KYLE).text).toContain("try someone else");
  });
  test("pausing overnight stops the morning's question", async () => {
    w.now = Date.parse("2026-12-22T02:00:00Z");
    w.ask(KYLE, q(1));
    w.company.pause(LINDA, true);
    await w.pass(DAY);
    expect(w.dmsTo(LINDA)).toHaveLength(0);
    expect(w.lastTo(KYLE).text).toContain("isn't available");
  });
});

describe("replying", () => {
  test("several messages become one answer, edits and deletions included", async () => {
    const { result } = w.ask(KYLE, q(1));
    await w.settle();
    const dm = w.lastTo(LINDA);
    w.types(LINDA, "$3,500", dm);
    await w.pass(minutes(1));
    const typo = w.types(LINDA, "no karoke", dm);
    const oops = w.types(LINDA, "wait wrong chat", dm);
    w.event({ type: "message", subtype: "message_changed", channel: dm.channel, channel_type: "im", ts: "1", message: { user: LINDA, text: "no karaoke", ts: typo } });
    w.event({ type: "message", subtype: "message_deleted", channel: dm.channel, channel_type: "im", ts: "2", deleted_ts: oops, previous_message: { user: LINDA, ts: oops } });
    await w.pass(minutes(2));
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ answer: { exact_words: "$3,500\nno karaoke" } });
    // Never too late: it's added, and Kyle hears what changed.
    w.types(LINDA, "actually $4,000", dm);
    await w.pass(minutes(3));
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ answer: { exact_words: "$3,500\nno karaoke\nactually $4,000" } });
    expect(w.lastTo(KYLE).text).toContain("Linda added to their answer");
    expect(w.lastTo(KYLE).text).toContain("Before, it said: $3,500");
  });
  test("a chatty person still gets delivered within ten minutes", async () => {
    const { result } = w.ask(KYLE, q(1));
    await w.settle();
    const dm = w.lastTo(LINDA);
    for (let i = 0; i < 9; i++) {
      w.types(LINDA, `part ${i}`, dm);
      await w.pass(minutes(1.25));
    }
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "answered" });
  });
  test("typing next to the question takes one tap, even when there's only one", async () => {
    const one = w.ask(KYLE, q(1));
    await w.settle();
    w.types(LINDA, "$3,500");
    await w.pass(minutes(3));
    expect(w.company.checkReply(KYLE, one.result.question_id)).toMatchObject({ status: "waiting" });
    expect(w.lastTo(LINDA).text).toContain("Send this to Kyle, about “What's the holiday party budget?”?");
    w.clicks(LINDA, w.lastTo(LINDA), "Yes, send it");
    await w.pass(minutes(3));
    expect(w.company.checkReply(KYLE, one.result.question_id)).toMatchObject({ status: "answered" });
    w.types(NOBLE, "anyone there?");
    await w.settle();
    expect(w.lastTo(NOBLE).text).toContain("I'm not Dave. I'm looking for Dave.");
    w.ask(KYLE, q(5));
    w.ask(SAM, q(5));
    await w.settle();
    w.types(LINDA, "4");
    await w.settle();
    expect(w.lastTo(LINDA).text).toContain("Which question is this for?");
    w.clicks(LINDA, w.lastTo(LINDA), "1. Send to Kyle");
    await w.pass(minutes(3));
    expect(w.lastTo(KYLE).text).toMatch(/parking[\s\S]*4/);
    expect(w.dmsTo(SAM)).toHaveLength(0);
  });
  test("the Reply box, and I don't know", async () => {
    const { result } = w.ask(KYLE, q(1));
    await w.settle();
    const open = w.clicks(LINDA, w.lastTo(LINDA), "Reply");
    expect(w.submits(LINDA, open, { answer: {}, dunno: { selected_options: [] } }).respond).toMatchObject({ response_action: "errors" });
    expect(w.submits(LINDA, open, { answer: { value: "door code is 4417" }, dunno: {} }).respond).toMatchObject({ response_action: "errors" });
    expect(w.submits(LINDA, open, { answer: {}, dunno: { selected_options: [{ value: "yes" }] } })).toEqual({});
    await w.settle();
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "declined", tell_user: expect.stringContaining("Linda doesn't know") });
    expect(w.db.dump()).not.toContain("4417");
  });
  test("nobody else's buttons work", async () => {
    w.ask(KYLE, q(1));
    await w.settle();
    expect(w.clicks(SAM, w.lastTo(LINDA), "Reply")).toEqual({});
    const mine = w.clicks(LINDA, w.lastTo(LINDA), "Not me");
    expect(w.submits(SAM, mine, { who: {} }).respond).toMatchObject({ response_action: "errors" });
  });
  test("Slack markup turns back into what they saw", () => {
    const names = (id: string) => ({ U1: "Priya Raman" })[id];
    expect(fromSlack("ask <@U1> in <#C1|sales> &amp; see <https://a.example/x|a.example/x> or <https://b.example|this> <!channel> 1 &lt; 2", names)).toBe(
      "ask Priya Raman in #sales & see https://a.example/x or this (https://b.example) channel 1 < 2",
    );
  });
});

describe("the person's own controls", () => {
  async function answered(share: boolean) {
    const { result } = w.ask(KYLE, q(5));
    await w.settle();
    w.types(LINDA, "4 now", w.lastTo(LINDA));
    await w.pass(minutes(2));
    w.clicks(LINDA, w.lastTo(LINDA), share ? "Yes, anyone here" : "No, just Kyle");
    await w.settle();
    return { id: result.question_id, answer: w.company.home(LINDA)!.answers[0]!.id };
  }
  test("edit keeps history and tells the asker, delete removes all of it", async () => {
    const { id, answer } = await answered(true);
    expect(w.company.editAnswer(SAM, answer, "9")).toBe("gone");
    expect(w.company.editAnswer(LINDA, answer, "4, and spot 2 is Marg's")).toBe("ok");
    // Sam was shown words she'd agreed to share. These are new ones.
    expect(w.company.check(SAM, request(q(5))).saved_answers).toEqual([]);
    expect(w.company.setShared(LINDA, w.company.home(LINDA)!.answers[0]!.id, true)).toBe(true);
    const seen = w.company.check(SAM, request(q(5))).saved_answers;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ exact_words: "4, and spot 2 is Marg's" });
    expect(w.db.dump()).toContain("4 now");
    await w.settle();
    expect(w.lastTo(KYLE).text).toContain("Linda changed their answer");
    const current = w.company.home(LINDA)!.answers[0]!.id;
    expect(w.company.deleteAnswer(SAM, current)).toBe(false);
    expect(w.company.deleteAnswer(LINDA, current)).toBe(true);
    expect(w.db.dump()).not.toContain("4 now");
    expect(w.db.dump()).not.toContain("spot 2 is Marg");
    await w.settle();
    expect(JSON.stringify(w.dms)).not.toContain("spot 2 is Marg");
    expect(w.company.checkReply(KYLE, id)).toMatchObject({ tell_user: expect.stringContaining("since been deleted") });
  });
  test("a private answer doesn't leak through routing or search", async () => {
    await answered(false);
    const forSam = w.company.check(SAM, request({ ...q(5), sources: [], roles: [] }));
    expect(forSam.saved_answers).toEqual([]);
    expect(JSON.stringify(forSam)).not.toContain("Answered something similar");
    expect(w.company.check(KYLE, request(q(5))).saved_answers).toHaveLength(1);
  });
  test("home tab", async () => {
    await answered(true);
    w.event({ type: "app_home_opened", user: LINDA, tab: "home" });
    await w.settle();
    expect(w.homes.get(LINDA)).toContain("Nothing waiting. Nobody needs you right now. Enjoy it.");
    expect(w.homes.get(LINDA)).toContain("You said this today. Anyone here can see it.");
    w.event({ type: "app_home_opened", user: "UNOBODY", tab: "home" });
    await w.settle();
    expect(w.homes.has("UNOBODY")).toBe(false);
  });
});

describe("how long things are kept", () => {
  test("solid checks not at all, other checks a day", async () => {
    w.company.check(KYLE, request(q(12)));
    expect(w.db.all("SELECT * FROM checks")).toHaveLength(0);
    expect(w.db.dump()).not.toContain("vacation");
    w.company.check(KYLE, request(q(6)));
    expect(w.db.all("SELECT * FROM checks")).toHaveLength(1);
    await w.pass(DAY + 2 * HOUR);
    expect(w.db.all("SELECT * FROM checks")).toHaveLength(0);
    expect(w.db.dump()).not.toContain("toner?");
  });
  test("private answers 90 days, shared answers stay, drafts and messages 30 days", async () => {
    for (const [n, share] of [[1, true], [5, false]] as const) {
      w.ask(KYLE, q(n));
      await w.settle();
      w.types(LINDA, n === 1 ? "Shared words" : "Private words", w.lastTo(LINDA));
      await w.pass(minutes(2));
      w.clicks(LINDA, w.lastTo(LINDA), share ? "Yes, anyone here" : "No, just Kyle");
    }
    await w.pass(32 * DAY);
    expect(w.db.dump()).not.toContain("Six staff spots");
    expect(w.db.dump()).not.toContain("don't match");
    expect(w.db.dump()).toContain("Private words");
    await w.pass(60 * DAY);
    expect(w.db.dump()).not.toContain("Private words");
    expect(w.db.dump()).not.toContain("parking");
    expect(w.db.dump()).toContain("Shared words");
    const stale = w.company.check(SAM, request(q(1))).saved_answers[0];
    expect(stale).toMatchObject({ fresh: false, verdict_if_it_matches: "shaky" });
  });
  test("the activity log never holds what anyone said", async () => {
    w.ask(KYLE, q(1));
    await w.settle();
    w.types(LINDA, "karaoke", w.lastTo(LINDA));
    await w.pass(minutes(2));
    const audit = JSON.stringify(w.db.all("SELECT * FROM audit"));
    for (const word of ["karaoke", "budget", "3,500", "holiday"]) expect(audit).not.toContain(word);
  });
});

describe("people and Slack's flags", () => {
  test("bots, guests, outsiders and leavers can't be asked", () => {
    const base = { id: "U9", team_id: "T0LADDERS", profile: { real_name: "X" } };
    expect(toMember(base, "T0LADDERS").canBeAsked).toBe(true);
    for (const flag of [{ is_bot: true }, { is_restricted: true }, { is_ultra_restricted: true }, { is_stranger: true }, { deleted: true }, { team_id: "T0OTHER" }, { id: "USLACKBOT" }]) {
      expect(toMember({ ...base, ...flag }, "T0LADDERS").canBeAsked).toBe(false);
    }
  });
  test("away needs a reason and an end date", () => {
    const end = NOW / 1000 + 86400;
    expect(awayUntil({ status_text: "Vacation", status_expiration: end })).toBe(end * 1000);
    expect(awayUntil({ status_text: "Vacation", status_expiration: 0 })).toBeUndefined();
    expect(awayUntil({ status_text: "Lunch", status_expiration: end })).toBeUndefined();
  });
  test("someone leaving: tokens die, their question goes back, shared answers go stale", async () => {
    w.ask(KYLE, q(1));
    await w.settle();
    w.types(LINDA, "$3,500", w.lastTo(LINDA));
    await w.pass(minutes(2));
    w.clicks(LINDA, w.lastTo(LINDA), "Yes, anyone here");
    const second = w.ask(KYLE, q(5));
    await w.settle();
    expect(w.company.signedIn(LINDA, w.now)).toBeDefined();
    w.event({ type: "user_change", user: { id: LINDA, deleted: true, tz: TZ, profile: { real_name: "Linda Okafor" } } });
    await w.settle();
    expect(w.company.signedIn(LINDA, w.now)).toBeUndefined();
    expect(w.company.checkReply(KYLE, second.result.question_id)).toMatchObject({ status: "declined" });
    expect(w.company.check(SAM, request(q(1))).saved_answers[0]).toMatchObject({ fresh: false, note: expect.stringContaining("Linda has left") });
  });
});

describe("Slack misbehaving", () => {
  test("no word back means no second copy, and the asker is told", async () => {
    const { result } = w.ask(KYLE, q(1));
    w.faults = [{ ok: false, retry: "unknown" }];
    await w.pass(HOUR);
    expect(w.dmsTo(LINDA)).toHaveLength(0);
    expect(w.lastTo(KYLE).text).toContain("won't send it twice");
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "expired" });
  });
  test("a crash mid-send doesn't send twice either", async () => {
    w.ask(KYLE, q(1));
    expect(w.company.takeNext()).toMatchObject({ kind: "question" });
    await w.pass(minutes(30));
    expect(w.dmsTo(LINDA)).toHaveLength(0);
    expect(w.lastTo(KYLE).text).toContain("won't send it twice");
  });
  test("being told to slow down is safe to retry", async () => {
    w.ask(KYLE, q(1));
    w.faults = [{ ok: false, retry: true, after: 5000 }];
    await w.pass(minutes(1));
    expect(w.dmsTo(LINDA)).toHaveLength(1);
  });
  test("cancelling before the DM goes means it never goes", async () => {
    const { result } = w.ask(KYLE, q(1));
    w.company.cancel(KYLE, result.question_id);
    await w.pass(HOUR);
    expect(w.dms).toHaveLength(0);
  });
});

test("the fixtures agree with each other", () => {
  expect(SOURCES.S1.says).toContain("3,500");
  expect(CARLOS && RAJ).toBeTruthy();
});
