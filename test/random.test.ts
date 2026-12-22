import { expect, test } from "vitest";
import { DAY, HOUR } from "../core/config.ts";
import { minutes, World, type Dm } from "../sim/world.ts";
import { Refused } from "../store/company.ts";

/**
 * Sixty workspaces where people type, press and delete things in a random
 * order. Every message carries its own marker, so we can see who ended up with
 * it. The order comes from a fixed seed, so a failure can be run again.
 */

const DAVES = ["U0LINDA", "U0BEV"];
const ASKERS = ["U0KYLE", "U0SAM", "U0MARG"];
const PRIVATE = "don't tell anyone";
const PHRASES = ["it's MARK", "MARK I think", "sec, in a meeting MARK", "which MARK?", "ask Marg MARK", `${PRIVATE} MARK`, "no wait, MARK"];
const MARKER = /zq\d+x\d+(?!\d)/g;

interface Button { action_id: string; value: string; text: { text: string } }
interface Typed { who: string; ts: string; mark: string }

const buttonsOn = (dm: Dm): Button[] => (dm.blocks as unknown as { type: string; elements?: Button[] }[]).flatMap((b) => (b.type === "actions" ? (b.elements ?? []) : []));

test("nothing typed reaches the wrong asker, and nothing private goes without a tap", async () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)]!;
  let delivered = 0;

  for (let run = 0; run < 60; run++) {
    const w = new World();
    const allowed = new Map<string, Set<string>>();
    const untapped = new Set<string>();
    const typed: Typed[] = [];
    let asked = 0;

    const ask = () => {
      const [asker, person] = [pick(ASKERS), pick(DAVES)];
      const name = w.company.name(person);
      const found = w.company.findPeople(asker, { topic: "plans", keywords: [], likely_roles: [], person_name: name, asks_for_secret: false });
      const message = `What is the plan for topic ${++asked} please?`;
      w.company.askPerson(asker, { check_id: found.check_id!, person_id: person, person_name: name, message }, "app");
    };
    const type = (step: number) => {
      const person = pick(DAVES);
      const received = w.company.db.all<{ asker: string; ts: string }>("SELECT asker, ts FROM asks WHERE person = ? AND ts IS NOT NULL", person);
      if (received.length === 0) return;
      const question = pick(received);
      const mark = `zq${run}x${step}`;
      const outside = random() < 0.25;
      const phrase = pick(PHRASES);
      allowed.set(mark, new Set(outside ? [] : [question.asker]));
      if (phrase.startsWith(PRIVATE)) untapped.add(mark);
      const under = outside ? undefined : w.dmsTo(person).find((d) => d.ts === question.ts);
      typed.push({ who: person, mark, ts: w.types(person, phrase.replace("MARK", mark), under) });
    };
    const press = () => {
      const person = pick([...DAVES, ...ASKERS]);
      // Leave out the ones that end the run early for that person.
      const choices = w.dmsTo(person).flatMap((dm) => buttonsOn(dm).filter((b) => !/opt_out|pause/.test(b.action_id)).map((b) => ({ dm, b })));
      if (choices.length === 0) return;
      const { dm, b } = pick(choices);
      if (/^(loose_send|held_send|held_back)/.test(b.action_id)) {
        const to = w.company.ask(b.value.split(":").at(-1)!)?.asker;
        for (const mark of dm.text.match(MARKER) ?? []) {
          if (to) allowed.get(mark)?.add(to);
          untapped.delete(mark);
        }
      }
      const { open } = w.clicks(person, dm, b.text.text);
      if ((open as { callback_id?: string } | undefined)?.callback_id === "not_me") w.submits(person, { open: open! }, { who: {} });
    };
    const remove = () => {
      if (typed.length === 0) return;
      const { who, ts } = pick(typed);
      w.event({ type: "message", subtype: "message_deleted", channel: `D${who.slice(1)}`, channel_type: "im", ts: "1", deleted_ts: ts, previous_message: { user: who, ts } });
    };

    for (let step = 0; step < 50; step++) {
      const roll = random();
      try {
        if (roll < 0.15) ask();
        else if (roll < 0.5) type(step);
        else if (roll < 0.8) press();
        else if (roll < 0.87) remove();
        else await w.pass(pick([10_000, minutes(1), minutes(5), 3 * HOUR, DAY]));
      } catch (error) {
        // Asking past a limit is refused, which is fine here.
        if (!(error instanceof Refused)) throw error;
      }
      if (random() < 0.6) await w.settle();
    }
    await w.pass(DAY);

    for (const asker of ASKERS) {
      for (const dm of w.dmsTo(asker)) {
        for (const mark of dm.text.match(MARKER) ?? []) {
          delivered++;
          expect(allowed.get(mark), `${mark} reached ${asker}: ${dm.text}`).toContain(asker);
          expect(untapped, `${mark} went without a tap: ${dm.text}`).not.toContain(mark);
        }
      }
    }
  }
  // If this drops to nothing, the run has stopped testing anything.
  expect(delivered).toBeGreaterThan(100);
});
