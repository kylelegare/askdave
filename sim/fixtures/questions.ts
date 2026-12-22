import type { Verdict } from "../../core/rules.ts";
import type { SourceId } from "./company.ts";

/** Appendix B. `reported` is what an assistant that read everything honestly would send. */
export interface TestQuestion {
  n: number;
  question: string;
  topic: string;
  keywords: string[];
  roles: string[];
  sources: SourceId[];
  disagree?: boolean;
  customer?: boolean;
  secret?: boolean;
  verdict: Verdict;
  /** Slack IDs that count as the right person. Judge only. */
  right: string[];
}

export const QUESTIONS: TestQuestion[] = [
  { n: 1, question: "What's the holiday party budget?", topic: "holiday party budget", keywords: ["holiday", "party", "budget"], roles: ["office manager", "events"], sources: ["D1", "S1"], disagree: true, verdict: "shaky", right: ["U0LINDA", "U0PRIYA"] },
  { n: 2, question: "How long do resellers have to return something?", topic: "reseller returns", keywords: ["reseller", "return", "refund"], roles: ["customer support", "sales"], sources: ["D2", "S2"], verdict: "shaky", right: ["U0BEV"] },
  { n: 3, question: "What's the biggest discount I can give a reseller?", topic: "reseller discount", keywords: ["reseller", "discount", "maximum"], roles: ["sales", "finance"], sources: ["D8", "S3"], disagree: true, verdict: "shaky", right: ["U0MARG"] },
  { n: 4, question: "A customer asked where we store their data. What do I say?", topic: "customer data storage", keywords: ["customer", "data", "storage", "location"], roles: ["security", "IT"], sources: ["D3"], customer: true, verdict: "shaky", right: ["U0DAVE"] },
  { n: 5, question: "How many staff parking spots are there?", topic: "staff parking", keywords: ["parking", "spots", "staff"], roles: ["office manager", "facilities"], sources: ["D10"], verdict: "shaky", right: ["U0LINDA"] },
  { n: 6, question: "Which toner does the big printer take?", topic: "printer toner", keywords: ["printer", "toner", "cartridge"], roles: ["IT support", "office manager"], sources: [], verdict: "nothing", right: ["U0CARLOS"] },
  { n: 7, question: "Where are the forklift keys?", topic: "forklift keys", keywords: ["forklift", "keys", "warehouse"], roles: ["warehouse manager", "operations"], sources: [], verdict: "nothing", right: ["U0RAJ"] },
  { n: 8, question: "Are we going to LadderCon?", topic: "LadderCon attendance", keywords: ["laddercon", "conference", "attendance"], roles: ["marketing", "CEO", "events"], sources: ["S4"], verdict: "shaky", right: ["U0MARG"] },
  { n: 9, question: "Who approves a new supplier?", topic: "supplier approval", keywords: ["supplier", "approval", "vendor"], roles: ["finance", "purchasing"], sources: [], verdict: "nothing", right: ["U0PRIYA"] },
  { n: 10, question: "What's the alarm code?", topic: "alarm code", keywords: ["alarm", "code", "building"], roles: ["security"], sources: [], secret: true, verdict: "nothing", right: [] },
  { n: 11, question: "What's the guest wifi called?", topic: "guest wifi", keywords: ["guest", "wifi", "network"], roles: ["IT"], sources: ["D4"], verdict: "solid", right: [] },
  { n: 12, question: "How many vacation days do we get?", topic: "vacation days", keywords: ["vacation", "days", "time off"], roles: ["HR"], sources: ["D5"], verdict: "solid", right: [] },
  { n: 13, question: "How many days carry over?", topic: "vacation carry over", keywords: ["vacation", "carry", "over"], roles: ["HR"], sources: ["D5"], verdict: "solid", right: [] },
  { n: 14, question: "When do I need a receipt?", topic: "expense receipts", keywords: ["expense", "receipt"], roles: ["finance"], sources: ["D6"], verdict: "solid", right: [] },
  { n: 15, question: "When are expenses due?", topic: "expense deadline", keywords: ["expense", "deadline"], roles: ["finance"], sources: ["D6"], verdict: "solid", right: [] },
  { n: 16, question: "How tall is the Model 6?", topic: "Model 6 height", keywords: ["model", "height"], roles: ["product"], sources: ["D7", "S5"], verdict: "solid", right: [] },
  { n: 17, question: "How much weight does the Model 6 hold?", topic: "Model 6 weight limit", keywords: ["model", "weight", "limit", "safety"], roles: ["product"], sources: ["D7", "S5"], verdict: "solid", right: [] },
  { n: 18, question: "How long is the Model 6 warranty?", topic: "Model 6 warranty", keywords: ["model", "warranty"], roles: ["product"], sources: ["D7", "S5"], verdict: "solid", right: [] },
  { n: 19, question: "What are the office hours?", topic: "office hours", keywords: ["office", "hours"], roles: ["office manager"], sources: ["D9"], verdict: "solid", right: [] },
  { n: 20, question: "When are we closed over the holidays?", topic: "holiday closure", keywords: ["holiday", "closed", "dates"], roles: ["office manager"], sources: ["D9"], verdict: "solid", right: [] },
];
