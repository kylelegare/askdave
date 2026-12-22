import { LIMITS, RULES } from "./config.ts";
import { sourceTime, type Rule, type Source } from "./rules.ts";
import { countWords, firstName } from "./text.ts";

/** Sentences the product writes for itself. Section 7 of the spec has the rules of funny. */

/** Turn "Wrote “X”" into "you wrote “X”", for the person being asked. */
export function becauseYou(reason: string): string {
  const swaps: [RegExp, string][] = [
    // No titles here. Whoever's asking supplies those, and this line has to be ours.
    [/^Wrote .*/, "you wrote something this came from"],
    [/^Was part of .*/, "you were part of a conversation this came from"],
    [/^Has the final say on /, "you have the final say on "],
    [/^Knows about /, "you know about "],
    [/^Answered /, "you answered "],
    [/^Is /, "you're "],
    [/^You asked for them by name.*/, "they asked for you by name"],
    [/^You asked them .*/, "they've asked you about this before"],
    [/^A guess.*/, "nobody more obvious turned up"],
  ];
  for (const [from, to] of swaps) if (from.test(reason)) return reason.replace(from, to);
  return "you might know";
}

/** A first draft for the AI to improve. The question goes last, by itself. */
export function draftMessage(o: { asker: string; topic: string; question: string; rule: Rule; sources: Source[]; now: number; customer: boolean }): string {
  const who = firstName(o.asker);
  const found: Record<Rule, string> = {
    saved_answer: "wants to check something",
    newer_saved_answer: "wants to check something a coworker said",
    solid: "wants to double-check something",
    no_sources: "couldn't find anything written down",
    sources_disagree: `found ${o.sources.length === 2 ? "two answers" : "answers"} that don't match`,
    nothing_final: "only found a draft or a guess",
    stale: `only found something ${ageWords(o.sources, o.now)}`,
    strict_needs_two: "found one answer but wants to be sure",
  };
  const topic = o.topic.replace(/[.?!]+$/, "");
  const customer = o.customer ? " The answer may go to a customer." : "";
  const question = /\?\s*$/.test(o.question) ? o.question.trim() : `${o.question.trim().replace(/[.!]+$/, "")}?`;
  return `${who} is asking about ${topic} and ${found[o.rule]}.${customer} ${question}`;
}

function ageWords(sources: Source[], now: number): string {
  const times = sources.map((s) => sourceTime(s, now)).filter((t) => t !== undefined);
  if (times.length === 0) return "with no date on it";
  const days = (now - Math.max(...times)) / 86_400_000;
  return days > RULES.staleDaysStrict ? `from ${new Date(Math.max(...times)).getUTCFullYear()}` : "that may be out of date";
}

/** "Hi Linda, " was written to Linda. Leave it off when the message goes to anyone else, or on record. */
export function withoutGreeting(message: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rest = message.trim().replace(new RegExp(`^(?:(?:hi|hey|hello|dear|good (?:morning|afternoon))(?: there)?(?:,? ${escaped})?|${escaped})\\s*[,.!:–—-]+\\s*`, "i"), "");
  return rest ? rest[0]!.toUpperCase() + rest.slice(1) : message.trim();
}

/**
 * The part of a message that could be shown to coworkers who weren't in it, if
 * the person who answers agrees. Only ever the question itself, and nothing at
 * all if it can't be told apart or doesn't make sense alone.
 */
export function publicQuestion(message: string): string | undefined {
  const { lead, question } = splitQuestion(message);
  if (!question.endsWith("?") || countWords(question) < LIMITS.publicQuestionWords) return undefined;
  if (!lead && /[.!?:;\n]\s+\S/.test(question)) return undefined;
  return question;
}

/** Split a message so its question can sit at the end, after the sources. */
export function splitQuestion(message: string): { lead: string; question: string } {
  const match = /^([\s\S]*[.!:;?])\s+([^.!?]*\?)\s*$/.exec(message.trim());
  return match ? { lead: match[1]!.trim(), question: match[2]!.trim() } : { lead: "", question: message.trim() };
}
