import type { CompanySettings, Member } from "../../store/company.ts";

/** Monday 21 December 2026, 10am in Toronto. */
export const NOW = Date.parse("2026-12-21T15:00:00Z");

export interface Case {
  name: string;
  /** Any of these people would do. Empty when the question isn't about who to ask. */
  right: string[];
  /** Nobody at the company knows, so nobody should be named. */
  nobody?: boolean;
  verdict?: "solid" | "shaky" | "nothing";
  /** What the user's AI would send to check_answer. */
  input: { likely_roles: string[]; [key: string]: unknown };
}

export interface MadeUp {
  asker: string;
  members: Member[];
  settings: CompanySettings;
  questions: Case[];
}

export const source = (title: string, date: string | undefined, author: string | undefined, says: string, sounds_final = true, people_involved: string[] = []) => ({
  title, date, author, says, sounds_final, people_involved,
});
