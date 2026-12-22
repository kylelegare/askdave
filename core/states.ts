import { LIMITS } from "./config.ts";

export const STATES = [
  "scheduled",
  "waiting",
  "passed_on",
  "answered",
  "declined",
  "expired",
  "cancelled",
  /** Reserved. A question back is kept on the ask, and the question stays "waiting". */
  "needs_asker",
] as const;

export type State = (typeof STATES)[number];

const MOVES: Record<State, readonly State[]> = {
  // Someone asked earlier can answer after all, while the next person is still waiting for it.
  scheduled: ["waiting", "answered", "declined", "expired", "cancelled"],
  waiting: ["answered", "passed_on", "declined", "expired", "cancelled"],
  passed_on: ["answered", "passed_on", "declined", "expired", "cancelled"],
  answered: [],
  // The asker picked someone else, or the person pressed "Not me" by mistake and then answered.
  declined: ["waiting", "scheduled", "answered"],
  // A late reply is still an answer, and a late "not me" is still useful.
  expired: ["waiting", "scheduled", "answered", "passed_on", "declined"],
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
