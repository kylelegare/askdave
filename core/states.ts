import { LIMITS } from "./config.ts";

export const STATES = [
  "scheduled",
  "waiting",
  "passed_on",
  "answered",
  "declined",
  "expired",
  "cancelled",
  /** Reserved for a question sent back to the asker. Nothing enters it in version 1. */
  "needs_asker",
] as const;

export type State = (typeof STATES)[number];

const MOVES: Record<State, readonly State[]> = {
  scheduled: ["waiting", "declined", "expired", "cancelled"],
  waiting: ["answered", "passed_on", "declined", "expired", "cancelled"],
  passed_on: ["answered", "passed_on", "declined", "expired", "cancelled"],
  answered: [],
  // The asker picked someone else.
  declined: ["waiting", "scheduled"],
  // A late reply is still an answer. Throwing it away would waste the person's time.
  expired: ["waiting", "scheduled", "answered"],
  cancelled: [],
  needs_asker: [],
};

export function canMove(from: State, to: State): boolean {
  return MOVES[from].includes(to);
}

export function move(from: State, to: State): State {
  if (!canMove(from, to)) throw new Error(`A question can't go from ${from} to ${to}`);
  return to;
}

export function isOpen(state: State): boolean {
  return state === "scheduled" || state === "waiting" || state === "passed_on";
}

export function canPassOn(state: State, passes: number): boolean {
  return canMove(state, "passed_on") && passes < LIMITS.maxPasses;
}
