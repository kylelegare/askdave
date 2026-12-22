import { shortReply } from "./safety.ts";
import { countWords } from "./text.ts";

/**
 * Is a typed reply really an answer? Pattern matching, so it will be wrong
 * sometimes. That's why nothing here throws a message away: anything that
 * doesn't look like an answer is shown back to the person with a button that
 * sends it anyway.
 */
export type ReplyKind =
  | "answer"
  /** An answer, but they said they weren't certain. It's passed on, and never counts as solid. */
  | "unsure"
  | "dont_know"
  | "not_me"
  /** "sec, in a meeting" */
  | "wait"
  /** "which party?" */
  | "question"
  /** "ask Marg" */
  | "pass"
  /** "stop messaging me" */
  | "stop"
  /** "don't tell him, but..." */
  | "private"
  /** An emoji, or "ok" */
  | "unclear"
  | "thanks";

const FILLER = /\b(?:lol|lmao|ha(?:ha)+|hm+|um+|uh+|er+|sorry|honestly|tbh|hi|hey|hello|hiya|oh|ah|well|afraid|i'm afraid|unfortunately|nope|man|mate)\b/g;

const STOP = [
  /\b(?:stop|quit) (?:messaging|asking|bothering|dming|pinging|texting|contacting|spamming|sending)(?: (?:me|us|these|this|things?|questions?|stuff|messages?))*(?: please| now)?(?:[.!?]|$)/,
  /\bunsubscribe\b|\bleave me alone\b|\bremove me\b|\bopt(?: me)? out\b/,
  // "Turn it off and on again" is a good answer to a lot of questions. This has to be about us.
  /\b(?:turn|switch|shut) (?:off (?:you|(?:this|the|these|your) (?:\w+ )?(?:bot|app|messages?|dms?|notifications?|questions?)|ask dave)|(?:you|(?:this|the|these|your) (?:\w+ )?(?:bot|app|messages?|dms?|notifications?|questions?)|ask dave) off)\b/,
  /\bhow (?:do|can|would) (?:i|you|we) (?:turn|switch|shut) (?:this|you) off\b/,
  /\b(?:is|are) (?:this|you) (?:a |some kind of )?(?:spam|scam|phishing|bot|real|legit)\b/,
  /\b(?:don't|do not) (?:message|dm|contact|ask|ping) me\b/,
  /^(?:please )?(?:stop|go away|no more|stop it|stop this)(?: please)?[.!]*$/,
];
/** The one list of ways to say "keep this quiet", or "I'd rather not say". */
const PRIVATE = [
  /\b(?:don't|dont|do not|never|please don't) (?:tell|share|repeat|pass (?:this|it|that)|mention|forward|quote)\b/,
  /\bkeep (?:this|it|that|these|things) (?:\S+ ){0,2}?(?:quiet|private|to yourself|to yourselves|between|confidential|secret|under)\b/,
  /\bbetween (?:us|ourselves|(?:just )?(?:you|me|\S+) and (?:you|me|i|myself))\b/,
  /\boff the record\b|\bconfidential(?:ly)?\b|\bin confidence\b|\bhush[- ]hush\b|\bnot (?:for sharing|public)\b/,
  /\b(?:not|isn't|aren't) (?:\w+ )?comfortable (?:\w+ )?(?:answering|saying|sharing|discussing|talking|telling|with)\b/,
  /\b(?:rather not|can't|cannot|not allowed to|shouldn't|not supposed to|shouldn't be) (?:really )?(?:say|discuss|talk about|share|telling|saying|sharing)\b|\bno comment\b/,
];
const WAIT = [
  /^(?:just )?(?:one|1|a|give me a|gimme a|in a|wait a|hang on a|just a)? ?(?:sec|secs|second|min|minute|moment|mo|bit)\b/,
  /\b(?:in|on) (?:a|an|another|back to back) (?:\w+ )?(?:meetings?|calls?)\b/,
  /\b(?:get|be|come|circle) back to (?:you|u|this|them|him|her)\b|\bbrb\b|\bhang on\b|\bhold on\b/,
  /\b(?:let me|lemme|i'll|i will|ill|will|gonna|going to|need to|have to) (?:just )?(?:check|look|find out|have a look|dig|see|get back to you)\b/,
  /^(?:i'm |im )?(?:out|off) (?:sick|today|this week)\b|^(?:i'm |im )?on (?:holiday|vacation|leave|pto)\b|^\d+ ?(?:mins?|minutes|secs?)[.!]*$|^(?:call|ring|phone) me\b/,
  /\b(?:ask|try|remind|ping) me (?:again )?(?:later|tomorrow|after|next|in|on|when)\b|\bcan (?:this|it) wait\b/,
  /\bbusy (?:right now|atm|at the moment|today|now)\b|\bnot (?:right )?now\b|\bi'm (?:driving|on it|away|busy)\b/,
  /^(?:give me|need|back in|back at) (?:about |like )?\d+\b/,
  /^(?:later|driving|afk|in a bit|on it|busy)[.!]*$/,
];
const NO_IDEA = /^(?:i (?:really |honestly )?(?:have )?)?(?:no (?:idea|clue)|don't (?:really )?know|dont know|dunno|idk|not (?:\w+ )?sure|not me|wasn't me|not my (?:area|call|department|thing)|wrong person)\b[\s,.;:!-]*(?:but )?/;
const PASS = [
  /^(?:please |maybe |just |better |best |probably |you (?:should|could|can|might|need to|want to) |you'd better |try |go )*(?:ask(?:ing)?|check with|talk to|speak (?:to|with)|ping) (?!me\b|us\b|about\b|for\b|your\b)\S+/,
  /^(?:\S+ ){1,2}(?:handles|does|deals with|looks after|owns|runs) (?:that|this|it|those|these)(?: now| these days)?[.!]*$/,
  /\bnot something i (?:do|deal with|handle|look after)\b|\bi left that team\b/,
  /^(?:i think |maybe |probably )?(?:\S+ ){1,3}(?:would|will|might|should|may) (?:probably )?know\b/,
  /^(?:(?:it|that|this)(?:'s| is) )?(?:one for|a question for|down to|up to) \S+/,
  /^(?:it|that|this)(?:'s| is) (?:a |an )?(?:\S+ ){1,2}(?:call|area|question|department|decision|thing)\b/,
];
const ASKS = /^(?:which|why|who is this|who's this|who are you|what is this|what's this|what do you|what does that|how come|huh|what)\b/;
const TAG = /\b(?:right|no|yeah|correct|i think|isn't it|maybe|probably)\?+$/;
const UNSURE = /\b(?:no idea|no clue|not (?:\w+ )?(?:sure|certain)|(?:don't|dont) (?:really )?know|dunno|idk|maybe|might|perhaps|probably|possibly|presumably|(?:i|i'd|we) (?:don't )?(?:think|guess|reckon|believe|suppose|assume|imagine)|iirc|afaik|if i remember|from memory|last i (?:heard|checked)|i heard|guessing|\d+% sure|tb[cda])\b|^(?:see|check|read|look at|it's (?:all )?in) (?:the|my|that|this) \w+[.!]*$/;
const THANKS = /^(?:thanks?|thank you|thx|ty|cheers|np|no problem|no worries|you're welcome|yw|welcome|any ?time|happy to help|great|cool|nice|perfect|glad to help)(?: \w+)?$/;

export function readReply(text: string): ReplyKind {
  const lower = text.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/(?<=^|\s):[a-z0-9_+-]+:/g, " ").replace(/\s+/g, " ").trim();
  const said = lower.replace(FILLER, " ").replace(/^[\s,.!;:-]+/, "").replace(/\s+/g, " ").trim();
  const plain = said.replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();

  const short = shortReply(plain) ?? shortReply(lower);
  if (short) return short;
  if (THANKS.test(plain)) return "thanks";
  if (STOP.some((p) => p.test(said))) return "stop";
  if (soundsPrivate(text)) return "private";
  if (!plain && /\bnope\b/.test(lower)) return "answer";
  if (!plain || /^(?:ok|okay|k|right|yikes|wow)$/.test(plain)) return "unclear";

  const brief = countWords(said) <= 12;
  const numbers = /\d/.test(said);
  if (brief && !numbers) {
    const rest = said.replace(NO_IDEA, "");
    if (PASS.some((p) => p.test(rest))) return "pass";
  }
  if (brief && WAIT.some((p) => p.test(said)) && !/[$£€%]/.test(said)) return "wait";

  // Only a question if there's nothing else in it. "The holiday one is 3500. Why?" is an answer.
  const sentences = said.match(/[^.!?]+[.!?]*/g) ?? [];
  if (sentences.every((s) => s.trim().endsWith("?")) && !TAG.test(said)) {
    return countWords(said) > 2 || ASKS.test(said) ? "question" : "unsure";
  }
  if (countWords(said) <= 6 && !numbers && ASKS.test(said) && !/[.!]/.test(said.slice(0, -1))) return "question";

  return UNSURE.test(said) || TAG.test(said) ? "unsure" : "answer";
}

/** "yes" on its own, after they've answered, is probably about reusing it. */
export function isBareYesOrNo(text: string): boolean {
  return /^(?:yes|yep|yeah|yup|sure|no|nope|ok|okay|fine|go ahead|yes sure|yes please|sure thing|no thanks|yes that's fine)$/.test(text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}' ]+/gu, "").trim());
}

/** They asked for it to be kept quiet, so don't send it without checking, and don't offer to share it. */
export function soundsPrivate(text: string): boolean {
  const said = text.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  return PRIVATE.some((p) => p.test(said));
}
