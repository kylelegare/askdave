/** Every number and word someone might want to tune lives in this file. */

export const PRODUCT = {
  name: "Ask Dave",
  firstLine: "I'm not Dave. I'm looking for Dave.",
} as const;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const RULES = {
  /** A source older than this is stale. */
  staleDays: 365,
  staleDaysStrict: 180,
  /** A saved answer older than this needs reconfirming. */
  answerFreshDays: 90,
  /** Recent, final sources a strict topic needs. */
  strictMinimum: 2,
  /** A document dated slightly ahead is a time zone, not a time traveller. */
  futureGraceDays: 2,
} as const;

export interface StrictTopic {
  name: string;
  keywords: string[];
}

/** Used when a company has no list of its own. */
export const DEFAULT_STRICT_TOPICS: StrictTopic[] = [
  { name: "pricing", keywords: ["price", "pricing", "discount"] },
  { name: "legal", keywords: ["legal", "contract", "lawsuit", "liability"] },
  { name: "security", keywords: ["security", "encryption", "breach"] },
  { name: "HR policy", keywords: ["vacation", "parental leave", "termination", "payroll", "salary"] },
];

export const POINTS = {
  answeredBefore: 5,
  /** They answered something nearby. A hint, not a claim to the whole subject. */
  answeredNearby: 2,
  decidesWhenDisagree: 6,
  knows: 4,
  wroteSource: 4,
  joinedSource: 3,
  /** Someone who wrote "TBC" or "I heard" was not sure either. */
  onUnsureSource: 1,
  /** Added for people on the newest source when sources disagree. */
  newestWhenDisagree: 2,
  titleFits: 2,
  /** The topic's own words are in their job title, or point at their kind of job. */
  topicFitsTitle: 1,
  pickedBefore: 1,
  saidNotMe: -5,
} as const;

export const ROUTING = {
  /** Offer one name when the top person has this many points and this lead. */
  aloneMinimum: 5,
  aloneLead: 3,
  maxOffered: 3,
  maxRoles: 3,
  /** Shared words before two questions count as the same subject. */
  sameSubjectWords: 2,
  /** How much of the new subject an old one has to cover before it's the same subject and not a neighbour. */
  sameSubjectPart: 0.66,
  /** Stricter, because one word is the difference between "new client policy" and "client data policy". */
  expertPart: 0.75,
  /** Having answered once doesn't make someone the expert for ever. */
  answeredFadesDays: 180,
} as const;

export const LIMITS = {
  perPersonPerDay: 3,
  perAskerPerDay: 10,
  perCompanyPerDay: 200,
  /** Unsolid checks we'll hold for one person in a day. Solid ones aren't kept. */
  checksPerAskerPerDay: 100,
  maxPasses: 3,
  /** After this many people say no, stop offering names, so one question doesn't go round the office. */
  noesPerQuestion: 3,
  messageWords: 80,
  messageChars: 1500,
  questionChars: 1000,
  sources: 10,
  sourceChars: 500,
  shownSources: 3,
  quoteChars: 200,
  replyChars: 3000,
  savedAnswers: 3,
  /** Questions to choose from when someone types outside a thread. */
  candidates: 4,
  /** A question has to stand on its own before its answer can be shared. */
  publicQuestionWords: 5,
} as const;

export const HOURS = { start: 9, end: 17, remindAfter: 4, expireAfter: 8 } as const;

/** Nobody is messaged on these days. Every year, unless the company sets its own list. */
export const DEFAULT_CLOSED: readonly string[] = ["12-25", "01-01"];

export const REPLY = {
  /** A reply is delivered once the person has been quiet this long... */
  quiet: 2 * MINUTE,
  /** ...or this long after their first message, whichever comes first. */
  max: 10 * MINUTE,
  /** Messages typed outside a thread this close together are shown back as one. */
  together: 2 * MINUTE,
} as const;

export const KEEP = {
  uncheckedCheck: DAY,
  check: 30 * DAY,
  unansweredQuestion: 30 * DAY,
  privateAnswer: 90 * DAY,
  audit: 180 * DAY,
  seenEvent: DAY,
  /** Something typed outside a thread, waiting for them to say who it's for. */
  loose: DAY,
  afterUninstall: 30 * DAY,
} as const;
