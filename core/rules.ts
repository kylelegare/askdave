import { DAY, DEFAULT_STRICT_TOPICS, RULES, type StrictTopic } from "./config.ts";
import { topicMatches, trimTo, wordSet } from "./text.ts";

export type Verdict = "solid" | "shaky" | "nothing";

export type Rule =
  | "saved_answer"
  | "newer_saved_answer"
  | "no_sources"
  | "sources_disagree"
  | "nothing_final"
  | "stale"
  | "strict_needs_two"
  | "solid";

export interface PersonRef {
  name: string;
  slack_id?: string | undefined;
}

export interface Source {
  title: string;
  url?: string | undefined;
  /** ISO date. Missing or unreadable counts as old. */
  date?: string | undefined;
  author?: PersonRef | undefined;
  people_involved: PersonRef[];
  says: string;
  sounds_final: boolean;
}

export interface CheckInput {
  sources: Source[];
  sourcesDisagree: boolean;
  strict: boolean;
  now: number;
  /**
   * A saved answer to weigh, if one might match. `decides` means they're listed
   * as having the final say. `involved` means they're on the newest source, so
   * they were there when it changed.
   */
  savedAnswer?: { at: number; staleAt: number; unsure: boolean; decides: boolean; involved: boolean } | undefined;
}

export interface CheckResult {
  verdict: Verdict;
  rule: Rule;
  /** Plain words, ready to show someone. Never a score. */
  reasons: string[];
}

/** When a source is from, or undefined if it has no usable date. */
export function sourceTime(source: Pick<Source, "date">, now: number): number | undefined {
  if (!source.date) return undefined;
  const at = Date.parse(source.date);
  if (Number.isNaN(at) || at > now + RULES.futureGraceDays * DAY) return undefined;
  return at;
}

export function newest<T extends Pick<Source, "date">>(sources: T[], now: number): T | undefined {
  let best: T | undefined;
  let bestAt = -Infinity;
  for (const source of sources) {
    const at = sourceTime(source, now);
    if (at !== undefined && at > bestAt) [best, bestAt] = [source, at];
  }
  return best;
}

export function isStrict(
  about: { topic: string; keywords: string[]; question: string; goesToCustomer: boolean },
  topics: StrictTopic[] = DEFAULT_STRICT_TOPICS,
): boolean {
  if (about.goesToCustomer) return true;
  const bag = wordSet(about.topic, about.question, ...about.keywords);
  return topics.some((topic) => topicMatches(bag, topic));
}

/** The table in section 9 of the spec, with the plan's changes. First match wins. */
export function checkAnswer(input: CheckInput): CheckResult {
  const { sources, now, strict, savedAnswer } = input;
  const limitDays = strict ? RULES.staleDaysStrict : RULES.staleDays;
  const times = sources.map((s) => sourceTime(s, now));

  if (savedAnswer) {
    const usable = savedAnswer.staleAt > now && !savedAnswer.unsure;
    // Dates have no time on them, so a document from the same day isn't older.
    const newer = times.every((at) => at === undefined || at + DAY <= savedAnswer.at);
    if (usable && newer) {
      if (savedAnswer.decides) return { verdict: "solid", rule: "saved_answer", reasons: ["The person with the final say answered this, more recently than any document"] };
      if (strict) return { verdict: "shaky", rule: "newer_saved_answer", reasons: ["A coworker answered this, but it's a topic to be careful with and they don't have the final say"] };
      if (input.sourcesDisagree && !savedAnswer.involved) return { verdict: "shaky", rule: "newer_saved_answer", reasons: ["A coworker answered this, but the sources disagree and they aren't on the newest one"] };
      return { verdict: "solid", rule: "saved_answer", reasons: ["A coworker answered this, more recently than any document"] };
    }
    if (sources.length === 0) return { verdict: "shaky", rule: "newer_saved_answer", reasons: [savedAnswer.unsure ? "The coworker who answered didn't sound sure" : "A coworker answered this a while ago"] };
  }

  if (sources.length === 0) {
    return { verdict: "nothing", rule: "no_sources", reasons: ["Nothing written down about this"] };
  }

  if (input.sourcesDisagree) {
    const said = [...new Set(sources.map((s) => trimTo(s.says, 80)))].slice(0, 3);
    const count = sources.length === 2 ? "Two sources" : "Your sources";
    return {
      verdict: "shaky",
      rule: "sources_disagree",
      reasons: [said.length > 1 ? `${count} disagree: ${said.map((s) => `“${s}”`).join(" and ")}` : `${count} disagree`],
    };
  }

  const final = sources.filter((s) => s.sounds_final);
  if (final.length === 0) {
    return {
      verdict: "shaky",
      rule: "nothing_final",
      reasons: [
        sources.length === 1
          ? "The only source is a draft, a guess or something someone heard"
          : "Every source is a draft, a guess or something someone heard",
      ],
    };
  }

  const recent = final.filter((s) => {
    const at = sourceTime(s, now);
    return at !== undefined && now - at <= limitDays * DAY;
  });
  if (recent.length === 0) {
    const latest = newest(final, now);
    return {
      verdict: "shaky",
      rule: "stale",
      reasons: [
        latest?.date
          ? `The newest firm source, “${latest.title}”, is from ${monthYear(sourceTime(latest, now)!)} and may be out of date`
          : "None of the firm sources has a date, so they may be out of date",
      ],
    };
  }

  const firmAt = Math.max(...recent.map((s) => sourceTime(s, now)!));
  const doubt = newest(sources.filter((s) => !s.sounds_final && (sourceTime(s, now) ?? -Infinity) > firmAt), now);
  if (doubt) {
    return { verdict: "shaky", rule: "nothing_final", reasons: [`“${doubt.title}” is newer than the firm sources, and it isn't settled`] };
  }

  if (strict && different(recent) < RULES.strictMinimum) {
    return {
      verdict: "shaky",
      rule: "strict_needs_two",
      reasons: ["This is a topic to be careful with, and only one recent source backs it up"],
    };
  }

  return {
    verdict: "solid",
    rule: "solid",
    reasons: [recent.length === 1 ? "A recent, firm source backs this up" : "Recent, firm sources agree"],
  };
}

/** The same document sent twice is one source. */
function different(sources: Source[]): number {
  const tidy = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const kept: { url: string; title: string; date: string; says: string }[] = [];
  for (const s of sources) {
    const one = { url: s.url?.replace(/[?#].*$/, "") ?? "", title: tidy(s.title), date: s.date ?? "", says: tidy(s.says) };
    // Two messages from "#sales" can share a title and still be two.
    // A copy under another name says the same words on the same day.
    const copied = (k: typeof one) => k.date === one.date && k.says === one.says && one.says.includes(" ");
    const same = (k: typeof one) => copied(k) || (k.url !== "" && k.url === one.url) || (k.title === one.title && (k.date === one.date || k.says === one.says));
    if (!kept.some(same)) kept.push(one);
  }
  return kept.length;
}

function monthYear(at: number): string {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(at);
}
