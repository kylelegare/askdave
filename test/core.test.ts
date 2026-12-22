import { describe, expect, test } from "vitest";
import { checkAnswer, isStrict, type Source } from "../core/rules.ts";
import { suggestPeople, titleFits, findPerson, NO_OWNER, type PastEvent, type RouteInput } from "../core/routing.ts";
import { addWorkingHours, isWorkingTime, nextWorkingTime, sayDay, sayWhen } from "../core/hours.ts";
import { canMove, canPassOn, move, STATES } from "../core/states.ts";
import { findSecret, hasBroadcast, safeUrl, shortReply } from "../core/safety.ts";
import { clean, wordSet } from "../core/text.ts";
import { LISTINGS, NOW, PEOPLE, SOURCES, STRICT_TOPICS } from "../sim/fixtures/company.ts";
import { QUESTIONS, type TestQuestion } from "../sim/fixtures/questions.ts";

const DAY = 86_400_000;
const people = PEOPLE.map((p) => ({ id: p.slackId, name: p.name, title: p.title, slackId: p.slackId }));
const listings = LISTINGS.map((l) => ({ personId: l.slackId, topic: l.topic, keywords: [...l.keywords], role: l.role }));

function route(q: TestQuestion, over: Partial<RouteInput> = {}) {
  return suggestPeople({
    topic: q.topic, keywords: q.keywords, question: q.question, likelyRoles: q.roles,
    sources: q.sources.map((id) => SOURCES[id]), sourcesDisagree: q.disagree ?? false,
    people, listings, past: [], askerId: "U0KYLE", availability: () => ({ ok: true }), now: NOW, ...over,
  });
}

describe("when to ask", () => {
  test.each(QUESTIONS)("question $n gives $verdict", (q) => {
    const strict = isStrict({ topic: q.topic, keywords: q.keywords, question: q.question, goesToCustomer: q.customer ?? false }, STRICT_TOPICS);
    const got = checkAnswer({ sources: q.sources.map((id) => SOURCES[id]), sourcesDisagree: q.disagree ?? false, strict, now: NOW });
    expect(got.verdict).toBe(q.verdict);
    expect(got.reasons.join()).not.toMatch(/confidence|score|\d\.\d/);
  });

  const src = (over: Partial<Source> = {}): Source => ({ title: "T", date: "2026-12-01", says: "x", sounds_final: true, people_involved: [], ...over });
  const check = (sources: Source[], over = {}) => checkAnswer({ sources, sourcesDisagree: false, strict: false, now: NOW, ...over });

  test("a recent guess doesn't hide an old policy", () => {
    expect(check([src({ date: "2024-02-10" }), src({ sounds_final: false })]).rule).toBe("stale");
  });
  test("no date, a bad date and a far-future date all count as old", () => {
    for (const date of [undefined, "soon", "2031-01-01"]) expect(check([src({ date })]).rule).toBe("stale");
  });
  test("strict topics go stale sooner and need two", () => {
    expect(check([src({ date: "2026-05-01" }), src({ date: "2026-05-01" })], { strict: true }).rule).toBe("stale");
    expect(check([src()], { strict: true }).rule).toBe("strict_needs_two");
    expect(check([src(), src({ title: "Another" })], { strict: true }).verdict).toBe("solid");
    // The same document twice is one source.
    expect(check([src(), src()], { strict: true }).rule).toBe("strict_needs_two");
  });
  test("a fresh saved answer beats older documents, but not newer ones, and not once stale", () => {
    const at = NOW - DAY;
    const saved = (over = {}) => ({ savedAnswer: { at, staleAt: at + 90 * DAY, unsure: false, decides: false, involved: false, ...over } });
    const old = [src({ date: "2024-01-01" })];
    expect(check(old, saved()).rule).toBe("saved_answer");
    expect(check([], saved()).verdict).toBe("solid");
    // Dates have no time on them, so the same day isn't older.
    for (const date of ["2026-12-20", "2026-12-21"]) expect(check([src({ date, sounds_final: false })], saved()).verdict).toBe("shaky");
    expect(check(old, saved({ staleAt: NOW - 1 })).verdict).toBe("shaky");
    expect(check(old, saved({ unsure: true })).verdict).toBe("shaky");
    expect(check([], saved({ unsure: true })).verdict).toBe("shaky");
  });
  test("one coworker's word doesn't settle a disagreement or a careful topic, unless they're the one who decides", () => {
    const at = NOW - DAY;
    const said = (decides: boolean, involved = false) => ({ savedAnswer: { at, staleAt: at + 90 * DAY, unsure: false, decides, involved } });
    const two = [src(), src({ title: "Another", says: "y" })];
    for (const over of [{ sourcesDisagree: true }, { strict: true }]) {
      expect(check(two, { ...over, ...said(false) })).toMatchObject({ verdict: "shaky", rule: "newer_saved_answer" });
      expect(check(two, { ...over, ...said(true) }).rule).toBe("saved_answer");
    }
    // Being on the newest source settles a disagreement, but never a careful topic.
    expect(check(two, { sourcesDisagree: true, ...said(false, true) }).rule).toBe("saved_answer");
    expect(check(two, { sourcesDisagree: true, strict: true, ...said(false, true) }).verdict).toBe("shaky");
  });
  test("a newer doubt unsettles an older firm source", () => {
    expect(check([src(), src({ title: "#ops", date: "2026-12-10", sounds_final: false })]).verdict).toBe("shaky");
    expect(check([src(), src({ title: "#ops", date: "2026-11-10", sounds_final: false })]).verdict).toBe("solid");
  });
  test("anything going to a customer is strict", () => {
    expect(isStrict({ topic: "opening hours", keywords: [], question: "", goesToCustomer: true }, [])).toBe(true);
  });
});

describe("who to ask", () => {
  const needPerson = QUESTIONS.filter((q) => q.n <= 9);
  test.each(needPerson)("question $n has the right person in the top three", (q) => {
    expect(route(q).people.map((p) => p.personId).some((id) => q.right.includes(id))).toBe(true);
  });
  test("the right person is first on at least 7 of 9", () => {
    const first = needPerson.filter((q) => q.right.includes(route(q).people[0]!.personId));
    expect(first.length).toBeGreaterThanOrEqual(7);
  });
  test("after one round of answers, the right person is first on all 9", () => {
    const past: PastEvent[] = needPerson.map((q) => ({ personId: q.right[0]!, askerId: "U0SAM", kind: "answered", subject: wordSet(q.topic, ...q.keywords) }));
    for (const q of needPerson) expect(q.right).toContain(route(q, { past }).people[0]!.personId);
  });
  test("the party question offers Linda first", () => {
    const got = route(QUESTIONS[0]!);
    expect(got.people[0]!.personId).toBe("U0LINDA");
    expect(got.people[0]!.reason).toContain("#holiday-party thread");
    expect(got.notes).toContain(NO_OWNER);
  });
  test("Linda is still first without any job title hints", () => {
    expect(route(QUESTIONS[0]!, { likelyRoles: [] }).people[0]!.personId).toBe("U0LINDA");
  });
  test("someone away is named but not offered", () => {
    const got = route(QUESTIONS[0]!, { availability: (id) => (id === "U0LINDA" ? { ok: false, why: "away until Thursday" } : { ok: true }) });
    expect(got.people.map((p) => p.personId)).not.toContain("U0LINDA");
    expect(got.unavailable).toEqual([{ personId: "U0LINDA", name: "Linda Okafor", why: "away until Thursday" }]);
  });
  test("the asker is never offered to themselves, even as the fallback", () => {
    const got = route(QUESTIONS[8]!, { askerId: "U0PRIYA", fallbackId: "U0PRIYA" });
    expect(got.people).toEqual([]);
  });
  test("the fallback is labelled a guess", () => {
    const got = route({ ...QUESTIONS[6]!, topic: "summer picnic", keywords: [], roles: [] }, { fallbackId: "U0LINDA" });
    expect(got.people).toMatchObject([{ personId: "U0LINDA", guess: true }]);
  });
  test("'not me' counts against someone", () => {
    const q = QUESTIONS[5]!;
    const past: PastEvent[] = [{ personId: "U0CARLOS", askerId: "x", kind: "not_me", subject: wordSet(q.topic, ...q.keywords) }];
    expect(route(q, { past }).people[0]!.personId).not.toBe("U0CARLOS");
  });
  test("titles", () => {
    expect(titleFits("IT Support", "IT support")).toBe(true);
    expect(titleFits("Customer Support Lead", "IT support")).toBe(false);
    expect(titleFits("People and Culture", "HR")).toBe(true);
    expect(titleFits("Chief Executive Officer", "CEO")).toBe(true);
    expect(titleFits("CEO", "chief executive officer")).toBe(true);
    expect(titleFits("Warehouse Manager", "manager")).toBe(false);
  });
  test("two people with the same name match nobody", () => {
    const twins = [...people, { id: "U2", name: "linda  okafor", title: "", slackId: "U2" }];
    expect(findPerson({ name: "Linda Okafor" }, twins)).toBeUndefined();
    expect(findPerson({ name: "Linda Okafor", slack_id: "U2" }, twins)?.id).toBe("U2");
  });
});

describe("working hours", () => {
  const t = (s: string) => Date.parse(s);
  test("nights, weekends and the 5pm edge", () => {
    expect(isWorkingTime(NOW, "America/Toronto")).toBe(true);
    expect(isWorkingTime(t("2026-12-21T22:00:00Z"), "America/Toronto")).toBe(false);
    expect(isWorkingTime(t("2026-12-19T16:00:00Z"), "America/Toronto")).toBe(false);
    expect(nextWorkingTime(t("2026-12-18T23:00:00Z"), "America/Toronto")).toBe(t("2026-12-21T14:00:00Z"));
    expect(nextWorkingTime(t("2026-12-21T10:00:00Z"), "America/Toronto")).toBe(t("2026-12-21T14:00:00Z"));
  });
  test("8 working hours spill into the next day", () => {
    expect(addWorkingHours(NOW, 8, "America/Toronto")).toBe(t("2026-12-22T15:00:00Z"));
    expect(addWorkingHours(t("2026-12-18T20:00:00Z"), 4, "America/Toronto")).toBe(t("2026-12-21T16:00:00Z"));
  });
  test("clock changes don't move 9am", () => {
    // Toronto springs forward on 14 March 2027.
    expect(nextWorkingTime(t("2027-03-13T12:00:00Z"), "America/Toronto")).toBe(t("2027-03-15T13:00:00Z"));
    expect(nextWorkingTime(t("2026-10-31T12:00:00Z"), "America/Toronto")).toBe(t("2026-11-02T14:00:00Z"));
  });
  test("half-hour zones, far zones and nonsense zones", () => {
    expect(nextWorkingTime(t("2026-12-21T00:00:00Z"), "Asia/Kolkata")).toBe(t("2026-12-21T03:30:00Z"));
    expect(nextWorkingTime(t("2026-12-21T06:00:00Z"), "Pacific/Auckland")).toBe(t("2026-12-21T20:00:00Z"));
    expect(isWorkingTime(NOW, "Not/AZone")).toBe(true);
  });
  test("plain words", () => {
    expect(sayDay(NOW - 3 * DAY, NOW, "America/Toronto")).toBe("on Friday");
    expect(sayDay(NOW, NOW, "America/Toronto")).toBe("today");
    expect(sayDay(t("2025-03-04T15:00:00Z"), NOW, "America/Toronto")).toBe("on 4 March 2025");
    expect(sayWhen(t("2026-12-22T14:00:00Z"), NOW, "America/Toronto")).toBe("at 9am tomorrow");
  });
});

describe("states", () => {
  test("finished questions stay finished", () => {
    for (const to of STATES) {
      expect(canMove("answered", to)).toBe(false);
      expect(canMove("cancelled", to)).toBe(false);
    }
    expect(() => move("answered", "waiting")).toThrow();
  });
  test("three passes, then back to the asker", () => {
    expect(canPassOn("waiting", 0)).toBe(true);
    expect(canPassOn("passed_on", 2)).toBe(true);
    expect(canPassOn("passed_on", 3)).toBe(false);
    expect(canPassOn("scheduled", 0)).toBe(false);
  });
});

describe("safety", () => {
  test.each([
    ["the password is hunter2", "password"], ["Password: Ladders!", "password"], ["wifi password's Rung4567", "password"],
    ["The password for the guest wifi is climb-on", "password"], ["alarm code is 4417", "password"], ["The code is 4417#", "password"], ["pin: 0000", "password"],
    ["4242 4242 4242 4242", "card number"], ["use 4111-1111-1111-1111 exp 04/29", "card number"],
    ["AKIAIOSFODNN7EXAMPLE", "key"], ["ghp_0123456789abcdefghijABCDEFGHIJ012345", "key"], ["-----BEGIN PRIVATE KEY-----", "key"],
    ["postgres is https://admin:hunter2@db.example.com", "key"],
  ])("catches %s", (text, kind) => expect(findSecret(text)).toBe(kind));
  test.each([
    "$3,500. And no karaoke this year.", "Password's at the front desk.", "The password is on the whiteboard", "Forklift keys are behind the fake plant",
    "The keys: ask Raj", "12% until 31 March", "Call me on 416 555 0199", "https://docs.example.com/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT/edit",
    "the dress code is smart casual", "Order 1234567890123456 shipped", 
  ])("lets %s through", (text) => {
    expect(findSecret(text)).toBeUndefined();
  });
  test("everyday codes aren't secrets, but one nobody can place is", () => {
    for (const t of ["Area code is 416", "The cost code is 62100", "cost code: 6120", "use GL code 6120", "Zip code is 90210", "The department code is 4410"]) expect(findSecret(t)).toBeUndefined();
    for (const t of ["the code is 4410", "door code: 4410", "alarm code 4821", "Password - Summer2026!", "wifi pass is Summer2026!", "login: admin / Summer2026!"]) expect(findSecret(t)).toBe("password");
  });
  test("channel pings", () => {
    expect(hasBroadcast("hey @channel")).toBe(true);
    expect(hasBroadcast("<!here> hi")).toBe(true);
    expect(hasBroadcast("which channel is it here?")).toBe(false);
  });
  test("whole-message replies only", () => {
    expect(shortReply("I don’t know!")).toBe("dont_know");
    expect(shortReply("Not me.")).toBe("not_me");
    expect(shortReply("I don't know, probably $3,500")).toBeUndefined();
  });
  test("links and invisible characters", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("https://a:b@evil.example")).toBeUndefined();
    expect(clean("a\u202eb\u200bc\u{e0041}")).toBe("abc");
  });
});
