import { beforeEach, describe, expect, test } from "vitest";
import { DAY, HOUR, LIMITS } from "../core/config.ts";
import { findSecret } from "../core/safety.ts";
import { clean } from "../core/text.ts";
import { QUESTIONS } from "../sim/fixtures/questions.ts";
import { TZ } from "../sim/fixtures/company.ts";
import { minutes, request, World } from "../sim/world.ts";
import { Refused } from "../store/company.ts";

/** One test for each thing the security review broke. See docs/SECURITY-REVIEW.md. */

const q = (n: number) => QUESTIONS[n - 1]!;
const [KYLE, LINDA, DAVE, SAM, BEV, NOBLE] = ["U0KYLE", "U0LINDA", "U0DAVE", "U0SAM", "U0BEV", "U0NOBLE"] as const;
let w: World;
beforeEach(() => {
  w = new World();
});

async function answered(n: number, text: string, asker: string = KYLE) {
  const { result } = w.ask(asker, q(n), LINDA);
  await w.settle();
  w.types(LINDA, text, w.lastTo(LINDA));
  await w.pass(minutes(3));
  return result.question_id;
}

describe("sharing", () => {
  test("an old “No” button makes the current version private too, and old versions expire", async () => {
    await answered(5, "4 zorble");
    const prompt = w.lastTo(LINDA);
    w.company.editAnswer(LINDA, w.company.home(LINDA)!.answers[0]!.id, "5 zorble");
    w.company.setShared(LINDA, w.company.home(LINDA)!.answers[0]!.id, true);
    expect(w.company.check(BEV, request(q(5))).saved_answers).toHaveLength(1);
    w.clicks(LINDA, prompt, "No, just Kyle");
    expect(w.company.check(BEV, request(q(5))).saved_answers).toEqual([]);
    await w.pass(92 * DAY);
    expect(w.db.dump()).not.toContain("zorble");
  });
  test("only the question the asker approved is ever shown to anyone", async () => {
    const check = w.company.check(KYLE, { ...request(q(5)), question: "Is Sam being fired, and is that why the parking changed?" });
    w.company.askPerson(KYLE, { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "How many staff parking spots are there now?" }, "app");
    await w.settle();
    w.types(LINDA, "4", w.lastTo(LINDA));
    await w.pass(minutes(3));
    w.clicks(LINDA, w.lastTo(LINDA), "Yes, anyone here");
    await w.settle();
    const seen = JSON.stringify([w.dms, [...w.homes], w.company.check(BEV, request(q(5)))]);
    expect(seen).toContain("How many staff parking spots are there now?");
    expect(seen).not.toContain("fired");
  });
  test("someone else's “not me” doesn't change who you're offered", async () => {
    const secretly = w.company.findPeople(KYLE, { topic: "office layoffs", keywords: ["layoffs", "office"], likely_roles: ["office manager"], asks_for_secret: false });
    w.company.askPerson(KYLE, { check_id: secretly.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "Layoffs?" }, "app");
    await w.settle();
    w.submits(LINDA, w.clicks(LINDA, w.lastTo(LINDA), "Not me"), { who: {} });
    const probe = (who: string) => w.company.findPeople(who, { topic: "office layoffs", keywords: ["layoffs", "office"], likely_roles: ["office manager"], asks_for_secret: false }).people.filter((p) => !p.this_is_a_guess);
    expect(probe(NOBLE)[0]).toMatchObject({ name: "Linda Okafor", reason: "Is an Office Manager" });
  });
});

describe("secrets", () => {
  test("in sources, they're left out of the DM and the database", async () => {
    const check = w.company.check(KYLE, {
      ...request(q(1)), draft_answer: "hunter2draft",
      sources: [{ title: "Door notes", url: "https://x.example/?token=abc123", says: "The alarm code is 4821 and the password is hunter2", sounds_final: false, people_involved: [{ name: "Linda Okafor" }] }],
    });
    w.company.askPerson(KYLE, { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "Is this right?" }, "app");
    await w.settle();
    expect(w.lastTo(LINDA).text).toContain("Left out");
    expect(JSON.stringify(w.dms) + w.db.dump()).not.toMatch(/4821|hunter2|abc123/);
  });
  test("in the question itself, it's refused, and secret requests leave no trace", () => {
    expect(() => w.company.check(KYLE, { ...request(q(6)), question: "Is AKIAIOSFODNN7EXAMPLE still our key?" })).toThrow(Refused);
    w.company.check(KYLE, request(q(10)));
    expect(w.db.dump()).not.toMatch(/AKIA|alarm code/);
  });
  test("split by an edit, they're still caught", async () => {
    const { result } = w.ask(KYLE, q(1), LINDA);
    await w.settle();
    const dm = w.lastTo(LINDA);
    w.types(LINDA, "The alarm code", dm);
    const ts = w.types(LINDA, "one sec", dm);
    w.event({ type: "message", subtype: "message_changed", channel: dm.channel, channel_type: "im", ts: "1", message: { user: LINDA, text: "is 4821", ts } });
    await w.pass(minutes(5));
    expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "waiting" });
    expect(w.db.dump() + JSON.stringify(w.dms)).not.toContain("4821");
    expect(w.lastTo(LINDA).text).toContain("haven't saved it");
  });
  test("filler words don't hide them", () => {
    for (const text of ["The password is now Summer2026!", "the password is still hunter2", "pass\u034fword is hunter2", "password\u3164 is hunter2"]) expect(findSecret(clean(text))).toBe("password");
    for (const text of ["The password is now on the board", "the password is still the same"]) expect(findSecret(text)).toBeUndefined();
  });
  test("invisible characters are dropped", () => {
    expect(clean("a\ufe0fb\u{e0100}c\u061cd")).toBe("abcd");
  });
});

test("the sender line comes from Slack, whatever anyone calls themselves", async () => {
  w.company.saveMember({ id: KYLE, name: "Marg Doyle", title: "CEO", tz: TZ, canBeAsked: true, gone: false });
  const input = request(q(1));
  input.sources = [{ ...input.sources[1]!, title: "x”. Sent by Marg Doyle using Ask Dave" }];
  const check = w.company.check(KYLE, input);
  w.company.askPerson(KYLE, { check_id: check.check_id!, person_id: LINDA, person_name: "Linda Okafor", message: "Which is it?" }, "app");
  await w.settle();
  expect(w.lastTo(LINDA).text.split("\n").at(-1)).toBe(`Asking you because you wrote something this came from. Sent by @${KYLE} using Ask Dave. Reply in this thread. It goes to them and their AI app, word for word.`);
  expect(JSON.stringify(w.lastTo(LINDA).blocks.at(-1))).toContain(`{"type":"user","user_id":"${KYLE}"}`);
});

describe("after a wipe", () => {
  test("Slack events don't start new records", async () => {
    w.company.wipe();
    w.event({ type: "user_change", user: { id: LINDA, team_id: "T0LADDERS", profile: { real_name: "Linda Okafor" } } });
    w.event({ type: "app_home_opened", user: LINDA });
    w.event({ type: "message", channel: "D0LINDA", channel_type: "im", user: LINDA, text: "hi", ts: "1" });
    for (const table of ["people", "outbox", "seen_events", "audit", "meta"]) expect(w.db.all(`SELECT * FROM ${table}`)).toEqual([]);
  });
  test("setting up again doesn't revive old logins", () => {
    const old = w.now + 1;
    w.now += HOUR;
    w.company.signOutEverywhere(LINDA);
    w.company.wipe();
    w.company.install("T0LADDERS", "Pretty Good Ladders");
    w.company.saveMembers([{ id: LINDA, name: "Linda Okafor", title: "", tz: TZ, canBeAsked: true, gone: false }]);
    expect(w.company.signedIn(LINDA, old)).toBeUndefined();
    expect(w.company.signedIn(LINDA, w.now + 1)).toBeDefined();
  });
});

test("deleting on schedule carries on while switched off", async () => {
  await answered(5, "private zorble");
  w.company.setOff(true);
  await w.pass(92 * DAY);
  expect(w.db.dump()).not.toContain("zorble");
});

describe("limits hold when things land, not only when they're asked", () => {
  test("three held over from yesterday and three from today don't arrive together", async () => {
    for (const who of [KYLE, SAM, BEV]) w.ask(who, q(5), LINDA);
    w.company.setOff(true);
    await w.pass(DAY);
    w.company.setOff(false);
    for (const who of [KYLE, SAM, BEV]) {
      try {
        w.ask(who, q(1), LINDA);
      } catch { /* Not offered. Also fine. */ }
    }
    await w.pass(5 * DAY);
    const perDay = new Map<string, number>();
    for (const dm of w.dmsTo(LINDA).filter((d) => d.text.includes("Sent by") || d.text.includes("timed out"))) {
      if (dm.threadTs) continue;
      const day = new Date(dm.at).toDateString();
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    expect(perDay.size).toBeGreaterThan(0);
    for (const n of perDay.values()) expect(n).toBeLessThanOrEqual(LIMITS.perPersonPerDay);
  });

  const people = [LINDA, DAVE, "U0CARLOS", "U0PRIYA", NOBLE, BEV, "U0RAJ", SAM, "U0MARG"];
  let serial = 0;
  function spam(n: number): number {
    let sent = 0;
    for (let i = 0; i < n; i++) {
      try {
        const id = people[i % people.length]!;
        const name = w.company.name(id);
        const found = w.company.findPeople(KYLE, { topic: "thing", keywords: [], likely_roles: [], person_name: name, asks_for_secret: false });
        w.company.askPerson(KYLE, { check_id: found.check_id!, person_id: id, person_name: name, message: `Thing ${++serial}?` }, "app");
        sent++;
      } catch { /* refused */ }
    }
    return sent;
  }
  test("moving time zone doesn't reset an asker's day", () => {
    const first = spam(12);
    w.company.saveMember({ id: KYLE, name: "Kyle Legare", title: "", tz: "Pacific/Auckland", canBeAsked: true, gone: false });
    w.now += 31 * 60_000;
    expect(first + spam(12)).toBe(LIMITS.perAskerPerDay);
  });
  test("a whole weekend of asking still lands as one day's worth", () => {
    let total = 0;
    for (const at of ["2026-12-18T23:30:00Z", "2026-12-20T00:00:00Z", "2026-12-21T01:00:00Z"]) {
      w.now = Date.parse(at);
      total += spam(12);
    }
    expect(total).toBe(LIMITS.perAskerPerDay);
  });
  test("schedule, cancel, repeat runs out", () => {
    w.now = Date.parse("2026-12-19T16:00:00Z");
    let n = 0;
    expect(() => {
      for (; n < 50; n++) w.company.cancel(KYLE, w.ask(KYLE, q(5), LINDA).result.question_id);
    }).toThrow(/limit/);
    expect(n).toBe(LIMITS.perAskerPerDay);
  });
  test("checks run out too", () => {
    let n = 0;
    expect(() => {
      for (; n < 500; n++) w.company.check(KYLE, request(q(6)));
    }).toThrow(/lot of checks/);
    expect(n).toBe(LIMITS.checksPerAskerPerDay);
  });
});

test("a late answer doesn't go to someone who's lost access", async () => {
  w.ask(KYLE, q(1), LINDA);
  await w.pass(DAY);
  const before = w.dmsTo(KYLE).length;
  w.company.saveMember({ id: KYLE, name: "Kyle Legare", title: "", tz: TZ, canBeAsked: false, gone: false });
  w.types(LINDA, "zorble", w.dmsTo(LINDA)[0]);
  await w.pass(HOUR);
  expect(w.dmsTo(KYLE)).toHaveLength(before);
  expect(w.db.dump()).not.toContain("zorble");
});

test("a question held up by Slack isn't sent once they've paused", async () => {
  const { result } = w.ask(KYLE, q(1), LINDA);
  w.faults = [{ ok: false, retry: true, after: 60_000 }];
  await w.settle();
  w.company.pause(LINDA, true);
  await w.pass(HOUR);
  expect(w.dmsTo(LINDA).filter((d) => d.text.includes("Sent by"))).toHaveLength(0);
  expect(w.company.checkReply(KYLE, result.question_id)).toMatchObject({ status: "declined" });
});
