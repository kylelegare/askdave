import { DAY, POINTS, ROUTING } from "./config.ts";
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
  /** When. Leave out for "just now". */
  at?: number;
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
  /** Names of people who have left, so nobody new is credited with their work. */
  leftNames?: readonly string[];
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
  "manager lead head chief officer director senior junior associate assistant analyst specialist coordinator executive vp of the and team staff".split(" "),
);

/**
 * Different companies' words for the same job. A title has to contain a whole
 * phrase, so "managing director" never finds an "Executive Assistant".
 */
const SAME_JOB: string[][] = [
  ["ceo", "chief executive", "chief executive officer", "managing director", "founder", "co founder", "president", "owner", "executive director", "general manager"],
  ["finance", "financial", "accounting", "accountant", "accounts payable", "accounts receivable", "controller", "bookkeeper", "bookkeeping", "treasurer", "cfo"],
  ["it", "it support", "tech support", "information technology", "helpdesk", "help desk", "systems administrator", "system administrator", "sysadmin", "network administrator", "desktop support"],
  ["hr", "human resources", "people operations", "people and culture", "people partner", "people", "personnel", "chro"],
  ["recruiting", "recruiter", "recruitment", "talent acquisition", "talent"],
  ["legal", "counsel", "lawyer", "attorney", "solicitor", "paralegal"],
  ["operations", "ops", "coo"],
  ["engineering", "engineer", "developer", "software", "technology", "cto"],
  ["health and safety", "safety", "ehs"],
  ["purchasing", "procurement", "buyer", "sourcing"],
  ["office manager", "office administrator", "facilities", "workplace"],
  ["customer support", "customer service", "customer care", "customer success"],
  ["marketing", "communications", "brand", "cmo"],
  ["sales", "account manager", "account executive", "business development"],
];

/** A nudge for when the AI names no job role: what each kind of office job usually looks after. */
const LOOKS_AFTER: [string, string][] = [
  ["finance", "invoice expense budget payment reimbursement tax payroll receipt audit"],
  ["hr", "vacation holiday leave benefit onboarding hiring payroll probation pension"],
  ["it", "laptop printer wifi vpn login software computer"],
  ["legal", "contract nda agreement lawsuit gdpr trademark"],
  ["office manager", "parking desk stationery cleaner courier visitor"],
  ["purchasing", "supplier vendor"],
];

function titleWords(title: string): string[] {
  // "IT" on its own is a department here, whatever its case.
  return (title.replace(/\bit\b/gi, "IT").match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => words(w)[0] ?? w.toLowerCase());
}

/** True when `phrase` appears in the title, in order. */
function has(title: string[], phrase: string[]): boolean {
  return phrase.length > 0 && title.some((_, i) => phrase.every((w, j) => title[i + j] === w));
}

function sameJob(role: string[]): string[][] {
  const telling = role.filter((w) => !TITLE_FILLER.has(w));
  return SAME_JOB.map((group) => group.map(titleWords)).find((group) => group.some((p) => p.join(" ") === role.join(" ") || (telling.length > 0 && p.join(" ") === telling.join(" ")))) ?? [];
}

export function titleFits(title: string, role: string): boolean {
  const have = titleWords(title);
  const wanted = titleWords(role);
  const telling = wanted.filter((w) => !TITLE_FILLER.has(w));
  if (telling.length > 0 ? telling.every((w) => have.includes(w)) : wanted.length > 1 && has(have, wanted)) return true;
  // "Vice President" isn't the president, and an assistant to the owner isn't the owner.
  const boss = has(titleWords("ceo"), wanted) || sameJob(wanted).some((p) => p.join(" ") === "ceo");
  if (boss && have.some((w) => ["vice", "assistant", "deputy", "product", "regional", "associate"].includes(w))) return false;
  return sameJob(wanted).some((phrase) => has(have, phrase));
}

/** Titles, brackets, "Last, First" and email addresses are ways of writing the same name. */
function nameParts(name: string): string[] {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim()
    .replace(/^@/, "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/@\S+\.\S+$/, " ")
    .replace(/^\s*(?:dr|mr|mrs|ms|miss|mx|prof|professor|sir)\b\.?\s+/, "").replace(/['’]/g, "");
  return plain.match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function sameName(a: string, b: string): boolean {
  const [x, y] = [nameParts(a).sort().join(" "), nameParts(b).sort().join(" ")];
  return x !== "" && x === y;
}

/** Match a name on a document to one person, or to nobody if it isn't clear. `left` is people who used to work here. */
export function findPerson(ref: PersonRef, people: Person[], left: readonly string[] = []): Person | undefined {
  if (ref.slack_id) return people.find((p) => p.slackId === ref.slack_id);
  const parts = nameParts(ref.name);
  if (parts.length === 0) return undefined;
  const first = parts.length === 1;
  const fits = (name: string) => sameName(name, ref.name) || (first && nameParts(name)[0] === parts[0]);
  const hits = people.filter((p) => fits(p.name));
  // It may be the one who left who wrote it.
  return hits.length === 1 && !left.some(fits) ? hits[0] : undefined;
}

/** Listings the question falls under. */
export function listingsFor(listings: Listing[], about: { topic: string; question: string; keywords: string[] }): Listing[] {
  const wide = wordSet(about.topic, about.question, ...about.keywords);
  return listings.filter((l) => topicMatches(wide, { name: l.topic, keywords: l.keywords }));
}

interface Clue {
  points: number;
  reason: string;
}

export function suggestPeople(input: RouteInput): RouteResult {
  const subject = wordSet(input.topic, ...input.keywords);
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
  /** Nearly all of this subject, and not only a couple of everyday words in it. */
  const covered = (other: ReadonlySet<string>) => (subject.size > 0 ? shared(subject, other) / subject.size : 0);
  const best = new Map<string, Clue>();
  /** Told this asker it isn't one for them. Not offered again, not even as the fallback. */
  const declined = new Set<string>();
  for (const event of input.past) {
    if (event.kind === "picked" && event.askerId !== input.askerId) continue;
    if (!sameSubject(event.subject)) continue;
    let clue: Clue;
    if (event.kind === "not_me") {
      if (covered(event.subject) >= ROUTING.sameSubjectPart) declined.add(event.personId);
      clue = { points: POINTS.saidNotMe, reason: "" };
    } else if (event.kind === "picked") {
      clue = { points: POINTS.pickedBefore, reason: "You asked them about this before" };
    } else {
      if (input.now - (event.at ?? input.now) > ROUTING.answeredFadesDays * DAY) continue;
      clue = covered(event.subject) >= ROUTING.expertPart ? { points: POINTS.answeredBefore, reason: "Answered something similar before" } : { points: POINTS.answeredNearby, reason: "Answered something close to this before" };
    }
    // Each kind counts once, at its strongest.
    const key = `${event.kind}:${event.personId}`;
    if (Math.abs(clue.points) > Math.abs(best.get(key)?.points ?? 0)) best.set(key, clue);
  }
  for (const [key, clue] of best) add(key.slice(key.indexOf(":") + 1), clue.points, clue.reason);

  const listings = listingsFor(input.listings, input);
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
  const twins = new Set<string>();
  for (const source of input.sources) {
    const extra = source === latest ? POINTS.newestWhenDisagree : 0;
    const title = source.title;
    const mark = (ref: PersonRef, base: number, reason: string) => {
      const person = findPerson(ref, input.people, input.leftNames);
      if (!person) {
        if (input.people.filter((p) => sameName(p.name, ref.name)).length > 1) twins.add(ref.name);
        return;
      }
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

  // The topic's own words against job titles. It helps most when no role was suggested.
  const jobs = LOOKS_AFTER.filter(([, things]) => things.split(" ").some((w) => subject.has(words(w)[0] ?? w))).map(([job]) => job);
  for (const person of input.people) {
    // It only brings someone in. It doesn't outweigh a real lead, or add to one.
    if (clues.has(person.id)) continue;
    const named = titleWords(person.title).some((w) => w.length > 2 && !TITLE_FILLER.has(w) && subject.has(w));
    if (named || jobs.some((job) => titleFits(person.title, job))) add(person.id, POINTS.topicFitsTitle, `Is ${article(person.title)}`);
  }

  const decides = new Set(listings.filter((l) => l.role === "decides").map((l) => l.personId));
  const ranked = [...clues]
    .map(([id, found]) => ({
      person: known.get(id)!,
      total: found.reduce((sum, c) => sum + c.points, 0),
      reason: found.reduce((a, b) => (b.points > a.points ? b : a)).reason,
    }))
    .filter((r) => r.total > 0 && r.person.id !== input.askerId && !declined.has(r.person.id))
    .sort(
      (a, b) =>
        // Two answers need a decision, not another opinion.
        (input.sourcesDisagree ? Number(decides.has(b.person.id)) - Number(decides.has(a.person.id)) : 0) ||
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
  } else if (input.fallbackId && input.fallbackId !== input.askerId && !declined.has(input.fallbackId)) {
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
  if (twins.size > 0) notes.push("More than one person here has the same name as someone on a source, so I couldn't tell which one it was.");
  return { people, unavailable, notes };
}

function article(title: string): string {
  if (/^(head|chief|director|vp|ceo|cto|cfo|people|marketing|it )/i.test(title)) return title;
  return `${/^[aeiou]/i.test(title) ? "an" : "a"} ${title}`;
}
