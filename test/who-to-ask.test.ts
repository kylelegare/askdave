import { describe, expect, test } from "vitest";
import { CHECK_ANSWER } from "../mcp/server.ts";
import { NodeDb } from "../sim/sqlite.ts";
import { Company, type CheckRequest } from "../store/company.ts";
import { THEATRE } from "./companies/theatre.ts";
import { NOW, type Case, type MadeUp } from "./companies/types.ts";
import { VETS } from "./companies/vets.ts";

/**
 * Two companies the routing wasn't written for. It gets some of these wrong,
 * and the numbers below are what it scored on 22 December 2026. They're floors:
 * raise them when it improves. Don't tune the rules to these questions, or the
 * scores stop meaning anything. Write a new company to measure a change.
 */

function check(company: MadeUp, question: Case, withRoles = true) {
  let n = 0;
  const c = new Company(new NodeDb(), () => NOW, () => String(++n));
  c.install("T0MADEUP", "A made-up company");
  c.saveMembers(company.members);
  c.configure(company.settings);
  const input = { ...question.input, sources_disagree: false, asks_for_secret: false, ...question.input, likely_roles: withRoles ? question.input.likely_roles : [] };
  // Through the real schema, so defaults and limits apply as they would for an AI.
  return c.check(company.asker, CHECK_ANSWER.inputSchema.parse(input) as CheckRequest);
}

function score(company: MadeUp, withRoles: boolean) {
  const places = company.questions
    .filter((q) => q.right.length > 0)
    .map((q) => check(company, q, withRoles).people.findIndex((p) => q.right.includes(p.person_id)));
  return { first: places.filter((i) => i === 0).length, offered: places.filter((i) => i >= 0).length, of: places.length };
}

describe("the right person is offered", () => {
  test.each([
    ["vets", VETS, true, { first: 14, offered: 19, of: 22 }],
    ["vets, when the AI suggests no job roles", VETS, false, { first: 10, offered: 12, of: 22 }],
    ["theatre", THEATRE, true, { first: 7, offered: 10, of: 14 }],
    ["theatre, when the AI suggests no job roles", THEATRE, false, { first: 6, offered: 6, of: 14 }],
  ])("%s", (_name, company, withRoles, floor) => {
    const got = score(company, withRoles);
    expect(got.of).toBe(floor.of);
    expect(got.first).toBeGreaterThanOrEqual(floor.first);
    expect(got.offered).toBeGreaterThanOrEqual(floor.offered);
  });
});

test("nobody is named when nobody would know, except as a labelled guess", () => {
  const nobody = VETS.questions.filter((q) => q.nobody);
  expect(nobody).toHaveLength(2);
  for (const q of nobody) expect(check(VETS, q).people.filter((p) => !p.this_is_a_guess), q.name).toEqual([]);
});

test("the asker, leavers, guests and people on leave are never offered", () => {
  const never = new Set([VETS.asker, ...VETS.members.filter((m) => m.gone || !m.canBeAsked || m.awayUntil).map((m) => m.id)]);
  expect(never.size).toBe(4);
  for (const q of VETS.questions) for (const roles of [true, false]) expect(check(VETS, q, roles).people.filter((p) => never.has(p.person_id)), q.name).toEqual([]);
});

describe("verdicts", () => {
  // "Sick pay" is a careful topic, but not in this company's list, so one firm source is enough.
  const known = "29. Strict topic in other words (pay, not salary)";
  test.each(VETS.questions.filter((q) => q.name !== known).map((q) => [q.name, q] as const))("%s", (_name, q) => {
    expect(check(VETS, q).verdict).toBe(q.verdict);
  });
  test.fails(known, () => {
    expect(check(VETS, VETS.questions.find((q) => q.name === known)!).verdict).toBe("shaky");
  });
});
