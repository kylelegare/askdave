import { POINTS, ROUTING } from "./config.ts";
import { newest, type PersonRef, type Source } from "./rules.ts";
import { shared, topicMatches, wordSet, words } from "./text.ts";

export interface Person {
  id: string;
  name: string;
  title: string;
  slackId?: string | undefined;
}

export interface Listing {
  personId: string;
  topic: string;
  keywords: string[];
  role: "knows" | "decides";
}

/** Something that happened before: an answer, a "not me", or an asker's pick. */
export interface PastEvent {
  personId: string;
  askerId: string;
  kind: "answered" | "not_me" | "picked";
  subject: ReadonlySet<string>;
}

export type Availability = { ok: true } | { ok: false; why: string };

export interface RouteInput {
  topic: string;
  keywords: string[];
  question: string;
  /** Up to 3 job functions, chosen by the user's AI, likeliest first. */
  likelyRoles: string[];
  sources: Source[];
  sourcesDisagree: boolean;
  people: Person[];
  listings: Listing[];
  past: PastEvent[];
  askerId: string;
  availability: (personId: string) => Availability;
  fallbackId?: string | undefined;
  now: number;
}

export interface Suggestion {
  personId: string;
  name: string;
  title: string;
  reason: string;
  /** True when this is the admin's fallback and not a real lead. */
  guess: boolean;
}

export interface Unavailable {
  personId: string;
  name: string;
  why: string;
}

export interface RouteResult {
  people: Suggestion[];
  /** People who would have been offered, and why they weren't. */
  unavailable: Unavailable[];
  notes: string[];
}

export const NO_OWNER = "Nobody's down as owning this. That might be why there are two answers.";

/** Words that appear in every other job title and so say nothing. */
const TITLE_FILLER = new Set(
  "manager lead head chief officer director senior junior associate assistant analyst specialist coordinator vp of the and team staff".split(" "),
);

const ROLE_ALIASES: Record<string, string[]> = {
  ceo: ["ceo", "chief executive"],
  "chief executive": ["ceo", "chief executive"],
  "chief executive officer": ["ceo", "chief executive"],
  cfo: ["cfo", "finance"],
  cto: ["cto", "engineering", "technology"],
  hr: ["hr", "human resource", "people"],
  "human resource": ["hr", "human resource", "people"],
  it: ["it", "information technology", "helpdesk"],
  accounting: ["accounting", "finance"],
};

function titleWords(title: string): Set<string> {
  // "IT" is a stopword-looking word that matters in a title, so split by hand.
  return new Set((title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => words(w)[0] ?? w));
}

export function titleFits(title: string, role: string): boolean {
  const have = titleWords(title);
  const wanted = [...titleWords(role)];
  const phrases = [wanted.join(" "), ...(ROLE_ALIASES[wanted.join(" ")] ?? [])];
  return phrases.some((phrase) => {
    const all = phrase.split(" ").filter(Boolean);
    const telling = all.filter((w) => !TITLE_FILLER.has(w));
    // "chief executive" keeps its meaning only with the filler left in.
    const need = telling.length > 0 ? telling : all.length > 1 ? all : [];
    return need.length > 0 && need.every((w) => have.has(w));
  });
}

/** Match a name on a document to one person, or to nobody if it isn't clear. */
export function findPerson(ref: PersonRef, people: Person[]): Person | undefined {
  if (ref.slack_id) return people.find((p) => p.slackId === ref.slack_id);
  const tidy = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const name = tidy(ref.name);
  if (!name) return undefined;
  const hits = people.filter((p) => tidy(p.name) === name);
  return hits.length === 1 ? hits[0] : undefined;
}

interface Clue {
  points: number;
  reason: string;
}

export function suggestPeople(input: RouteInput): RouteResult {
  const subject = wordSet(input.topic, ...input.keywords);
  const wide = wordSet(input.topic, input.question, ...input.keywords);
  const clues = new Map<string, Clue[]>();
  const known = new Map(input.people.map((p) => [p.id, p]));
  const add = (id: string, points: number, reason = "") => {
    if (!known.has(id)) return;
    clues.set(id, [...(clues.get(id) ?? []), { points, reason }]);
  };

  const sameSubject = (other: ReadonlySet<string>) => {
    const need = Math.min(ROUTING.sameSubjectWords, subject.size, other.size);
    return need > 0 && shared(subject, other) >= need;
  };
  const seen = new Set<string>();
  for (const event of input.past) {
    if (event.kind === "picked" && event.askerId !== input.askerId) continue;
    const key = `${event.kind}:${event.personId}`;
    if (seen.has(key) || !sameSubject(event.subject)) continue;
    seen.add(key);
    if (event.kind === "answered") add(event.personId, POINTS.answeredBefore, "Answered something similar before");
    if (event.kind === "picked") add(event.personId, POINTS.pickedBefore, "You asked them about this before");
    if (event.kind === "not_me") add(event.personId, POINTS.saidNotMe);
  }

  const listings = input.listings.filter((l) => topicMatches(wide, { name: l.topic, keywords: l.keywords }));
  const listed = new Map<string, Clue>();
  for (const l of listings) {
    const decides = l.role === "decides";
    const points = decides && input.sourcesDisagree ? POINTS.decidesWhenDisagree : POINTS.knows;
    const reason = decides ? `Has the final say on ${l.topic}` : `Knows about ${l.topic}`;
    if (points > (listed.get(l.personId)?.points ?? 0)) listed.set(l.personId, { points, reason });
  }
  for (const [id, clue] of listed) add(id, clue.points, clue.reason);

  // Count each person once across all sources, at their best.
  const latest = input.sourcesDisagree ? newest(input.sources, input.now) : undefined;
  const onSources = new Map<string, Clue>();
  for (const source of input.sources) {
    const extra = source === latest ? POINTS.newestWhenDisagree : 0;
    const title = source.title;
    const mark = (ref: PersonRef, base: number, reason: string) => {
      const person = findPerson(ref, input.people);
      if (!person) return;
      const points = (source.sounds_final ? base : POINTS.onUnsureSource) + extra;
      if (points > (onSources.get(person.id)?.points ?? 0)) onSources.set(person.id, { points, reason });
    };
    if (source.author) mark(source.author, POINTS.wroteSource, `Wrote “${title}”`);
    for (const ref of source.people_involved) mark(ref, POINTS.joinedSource, `Was part of “${title}”`);
  }
  for (const [id, clue] of onSources) add(id, clue.points, clue.reason);

  const roleRank = new Map<string, number>();
  input.likelyRoles.slice(0, ROUTING.maxRoles).forEach((role, i) => {
    for (const person of input.people) {
      if (roleRank.has(person.id) || !titleFits(person.title, role)) continue;
      roleRank.set(person.id, i);
      add(person.id, POINTS.titleFits, `Is ${article(person.title)}`);
    }
  });

  const decides = new Set(listings.filter((l) => l.role === "decides").map((l) => l.personId));
  const ranked = [...clues]
    .map(([id, found]) => ({
      person: known.get(id)!,
      total: found.reduce((sum, c) => sum + c.points, 0),
      reason: found.reduce((a, b) => (b.points > a.points ? b : a)).reason,
    }))
    .filter((r) => r.total > 0 && r.person.id !== input.askerId)
    .sort(
      (a, b) =>
        b.total - a.total ||
        Number(decides.has(b.person.id)) - Number(decides.has(a.person.id)) ||
        (roleRank.get(a.person.id) ?? 9) - (roleRank.get(b.person.id) ?? 9) ||
        a.person.name.localeCompare(b.person.name),
    );

  const people: Suggestion[] = [];
  const unavailable: Unavailable[] = [];
  const free: typeof ranked = [];
  ranked.forEach((entry, i) => {
    const state = input.availability(entry.person.id);
    if (state.ok) free.push(entry);
    else if (i < ROUTING.maxOffered) unavailable.push({ personId: entry.person.id, name: entry.person.name, why: state.why });
  });

  const top = free[0];
  if (top) {
    const lead = top.total - (free[1]?.total ?? 0);
    const alone = top.total >= ROUTING.aloneMinimum && lead >= ROUTING.aloneLead;
    for (const r of free.slice(0, alone ? 1 : ROUTING.maxOffered)) {
      people.push({ personId: r.person.id, name: r.person.name, title: r.person.title, reason: r.reason, guess: false });
    }
  } else if (input.fallbackId && input.fallbackId !== input.askerId) {
    const person = known.get(input.fallbackId);
    if (person && input.availability(person.id).ok) {
      people.push({
        personId: person.id,
        name: person.name,
        title: person.title,
        reason: "A guess. They're the person to try when nobody obvious turns up",
        guess: true,
      });
    }
  }

  const notes: string[] = [];
  if (input.sourcesDisagree && decides.size === 0) notes.push(NO_OWNER);
  return { people, unavailable, notes };
}

function article(title: string): string {
  if (/^(head|chief|director|vp|ceo|cto|cfo|people|marketing|it )/i.test(title)) return title;
  return `${/^[aeiou]/i.test(title) ? "an" : "a"} ${title}`;
}
