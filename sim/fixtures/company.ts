import type { Source } from "../../core/rules.ts";
import type { StrictTopic } from "../../core/config.ts";

/** Pretty Good Ladders Inc. "They hold." Everything here is invented. */

export const TODAY = "2026-12-21";
/** 10am on Monday 21 December in Toronto, where the ladders are. */
export const NOW = Date.parse("2026-12-21T15:00:00Z");
export const TZ = "America/Toronto";
export const TEAM = "T0LADDERS";

export const PEOPLE = [
  { slackId: "U0KYLE", name: "Kyle Legare", title: "Marketing" },
  { slackId: "U0LINDA", name: "Linda Okafor", title: "Office Manager" },
  { slackId: "U0DAVE", name: "Dave Kowalski", title: "Head of Security" },
  { slackId: "U0CARLOS", name: "Carlos Mendes", title: "IT Support" },
  { slackId: "U0PRIYA", name: "Priya Raman", title: "Finance Lead" },
  { slackId: "U0NOBLE", name: "Noble Adeyemi", title: "Security Analyst" },
  { slackId: "U0BEV", name: "Bev Tran", title: "Customer Support Lead" },
  { slackId: "U0RAJ", name: "Raj Gill", title: "Warehouse Manager" },
  { slackId: "U0SAM", name: "Sam Whitlock", title: "People and Culture" },
  { slackId: "U0MARG", name: "Marg Doyle", title: "CEO" },
] as const;

export const LISTINGS = [
  { slackId: "U0MARG", topic: "reseller discounts", keywords: [], role: "decides" },
  { slackId: "U0DAVE", topic: "security", keywords: ["customer data"], role: "decides" },
  { slackId: "U0DAVE", topic: "building access", keywords: ["alarm", "door"], role: "decides" },
  { slackId: "U0PRIYA", topic: "expenses", keywords: ["receipt"], role: "knows" },
  { slackId: "U0CARLOS", topic: "printers", keywords: ["printer", "toner"], role: "knows" },
  { slackId: "U0CARLOS", topic: "wifi", keywords: [], role: "knows" },
] as const;

export const STRICT_TOPICS: StrictTopic[] = [
  { name: "reseller discounts", keywords: ["reseller discount"] },
  { name: "refunds", keywords: ["refund"] },
  { name: "security", keywords: ["customer data"] },
  { name: "product safety", keywords: ["weight limit", "load"] },
  { name: "warranty", keywords: [] },
];

const p = (name: string) => ({ name });
const doc = (title: string, date: string, author: string, says: string, sounds_final = true): Source => ({
  title,
  date,
  author: p(author),
  people_involved: [],
  says,
  sounds_final,
});
const thread = (title: string, date: string, author: string, others: string[], says: string, sounds_final: boolean): Source => ({
  title,
  date,
  author: p(author),
  people_involved: others.map(p),
  says,
  sounds_final,
});

/** What the assistant can find, as an honest assistant would report it. */
export const SOURCES = {
  D1: doc("Holiday party plan", "2026-12-01", "Sam Whitlock", "Budget is $5,000"),
  D2: doc("Refund policy", "2024-02-10", "Bev Tran", "Refunds within 30 days with receipt."),
  D3: doc("Security questionnaire answers, DRAFT", "2026-05-20", "Noble Adeyemi", "Customer data stored in Canada, I think. TBC with Dave.", false),
  D4: doc("Guest wifi", "2026-11-20", "Carlos Mendes", "Guest network is LadderGuest. Password's at the front desk."),
  D5: doc("Time off policy", "2026-09-01", "Linda Okafor", "15 vacation days a year. Up to 5 carry over."),
  D6: doc("Expenses", "2026-10-05", "Priya Raman", "Receipts needed over $25. Submit by the 5th of each month."),
  D7: doc("Model 6 product sheet", "2026-11-02", "Raj Gill", "8 feet tall. Holds 300 lb. 5-year warranty."),
  D8: doc("Reseller price list", "2026-07-15", "Priya Raman", "Reseller discount is 10% maximum."),
  D9: doc("Office basics", "2026-11-15", "Linda Okafor", "Open 8:30 to 5. Closed 24 December to 1 January."),
  D10: doc("Parking", "2022-03-08", "Linda Okafor", "Six staff spots, first come, first served."),
  // PLAN.md swaps who says the number here, so the thread matches the scene in section 6.
  S1: thread("#holiday-party thread", "2026-12-09", "Linda Okafor", ["Priya Raman"], "We're at $3,500 now", true),
  S2: thread("#support thread", "2026-10-14", "Bev Tran", ["Raj Gill"], "Aren't resellers on 60 days now? Think so.", false),
  S3: thread("#sales thread", "2026-11-28", "Marg Doyle", [], "Let's do 12% for resellers.", true),
  S4: thread("#random thread", "2026-11-10", "Bev Tran", ["Sam Whitlock"], "I heard we're skipping LadderCon? News to me.", false),
  S5: thread("#product thread", "2026-11-03", "Raj Gill", [], "Confirmed for the site: Model 6 is 8 feet, 300 lb, 5-year warranty.", true),
} satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
