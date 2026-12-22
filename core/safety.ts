import { bare } from "./text.ts";

/**
 * Mechanical checks only. Deciding whether a question *asks* for a secret is a
 * judgement about meaning, so the user's AI makes it (`asks_for_secret`).
 */

export type SecretKind = "card number" | "key" | "password";

const KEY_SHAPES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bxox[a-z]-[A-Za-z0-9-]{10,}/,
  /\bxapp-[A-Za-z0-9-]{10,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bhooks\.slack\.com\/(?:services|workflows|triggers)\/\S{10,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/,
  /\bAIza[A-Za-z0-9_-]{30,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /\bhttps?:\/\/[^\s/:@]+:[^\s/@]+@/,
];

const SECRET_NOUN =
  "(?:password|passwd|passcode|passphrase|pwd|pin(?: code| number)?|(?:alarm|door|gate|access|entry|security|safe|lock|entrance)[ -]code|secret|api[ -]?key|access key|token|combination)";

/** Words that follow "the password is" when nobody is giving a password away. */
const HARMLESS_NEXT = new Set(
  ("a about above also always an any at available behind below being by changed changing different expired from given going handled " +
    "held here in inside just kept known locked managed missing needed never no not now obsolete old on only optional out " +
    "ask please posted printed private required reset rotated secret set shared somewhere still stored taped that the their there " +
    "another anything same something unchanged under unknown up usually with within wrong written your").split(" "),
);

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1 && (d *= 2) > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
}

function hasCardNumber(text: string): boolean {
  for (const match of text.matchAll(/(?<![\d.])\d(?:[ -]?\d){12,18}(?![\d])/g)) {
    const digits = match[0].replace(/\D/g, "");
    if (/^[2-6]/.test(digits) && luhn(digits)) return true;
  }
  return false;
}

function hasKey(text: string): boolean {
  if (KEY_SHAPES.some((shape) => shape.test(text))) return true;
  // A long run mixing cases and digits, that isn't part of a link.
  const noLinks = text.replace(/https?:\/\/\S+/g, " ");
  return (noLinks.match(/[A-Za-z0-9+/_=-]{28,}/g) ?? []).some(
    (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && (run.match(/\d/g)?.length ?? 0) >= 3,
  );
}

function hasPassword(text: string): boolean {
  const stated = new RegExp(`\\b${SECRET_NOUN}(?:\\s+(?:for|to|on|of)\\s+(?:\\S+\\s+){1,4}?)?(?:\\s*(?:'s|’s|\\b(?:is|was|will be|(?:has |just |got )*changed to|(?:is |was )?(?:now )?set to|became)\\b|:|=)\\s*)+(?:(?:now|still|currently|actually|just|again|really|probably|basically|simply|always|also)\\s+)*["'“‘\`]?([^\\s"'”’\`]+)`, "gi");
  for (const match of text.matchAll(stated)) {
    const next = match[1]!.replace(/[.,;!?)]+$/, "");
    // "The secret is patience" and "the combination is chicken or fish" are ordinary English.
    if (/^(?:secret|token|combination)\b/i.test(match[0]) && !/\d/.test(next) && next.length < 12) continue;
    if (next && !HARMLESS_NEXT.has(next.toLowerCase())) return true;
  }
  // "Password - Summer2026!", "alarm code 4821", "login: admin / Summer2026!"
  if (new RegExp(`\\b${SECRET_NOUN}(?:\\s*\\([^)]*\\))?\\s*(?:-|–|—|→|->|=>|\\bis\\b|:)?\\s*["'“‘\`]?(?=\\S*\\d)(?=\\S*[A-Za-z!@#$%^&*]|\\d{4,10}\\b)[^\\s"'”’\`]{4,}`, "i").test(text)) return true;
  if (/\b(?:pass|passwd|pw|login|credentials)\s*(?:is|:|=|-)\s*(?:\S+\s*\/\s*)?(?=\S*\d)(?=\S*[A-Za-z])\S{6,}/i.test(text)) return true;
  if (/\b(?:code|combo|number) (?:for|to|on|of) (?:the |our |my )?(?:\S+ ){0,2}?(?:safe|door|alarm|gate|garage|lock|lockbox|padlock|keypad|entrance|vault|key ?box)\b\s*(?:'s|’s|is|was|:|=)\s*(?:now\s+)?["'“‘]?[#*]?\d{3,10}\b/i.test(text)) return true;
  // A bare code is only a worry when it isn't an everyday kind of code.
  return [...text.matchAll(/(\b\S+\s+)?\b(?:code|combo)(?:\s*(?:'s|’s|is|:|=)\s*)+["'“‘]?[#*]?\d{3,10}\b/gi)].some((m) => !EVERYDAY_CODE.test(m[1] ?? ""));
}

const EVERYDAY_CODE = /\b(?:cost|gl|ledger|department|dept|project|area|zip|post|postal|dress|discount|promo|coupon|country|dialling|dialing|product|item|error|status|sort|tax|nominal|job|charge|billing|budget|expense|account|centre|center|supplier|vendor|colour|color|branch|store|site|hs|tariff|course|class)\s*$/i;

/** A question about a password or door code, answered with just the code. */
export function isBareSecret(question: string, reply: string): boolean {
  if (!new RegExp(`\\b${SECRET_NOUN}\\b`, "i").test(bare(question))) return false;
  const words = bare(reply).trim().split(/\s+/);
  if (words.length === 1) return /\d/.test(words[0]!);
  // "It's 4821 now", but not "changed in 2024" or "ask Raj, ext 4821".
  return words.length <= 8 && words.some((w, i) => {
    const code = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}#*!]+$/gu, "");
    if (/^(?:ext|extension|x|room|floor|unit)\.?:?$/i.test(words[i - 1] ?? "") || /^(?:19|20)\d\d$/.test(code)) return false;
    return /^\d{4,8}[#*]?$/.test(code) || (code.length >= 6 && /\d/.test(code) && /\p{L}/u.test(code));
  });
}

/** Looked at with everything invisible taken out, whatever the text will be shown with. */
export function findSecret(shown: string): SecretKind | undefined {
  const text = bare(shown);
  if (hasCardNumber(text)) return "card number";
  if (hasKey(text)) return "key";
  if (hasPassword(text)) return "password";
  return undefined;
}

/** Attempts to notify a whole channel, in either Slack's typed or wire form. */
export function hasBroadcast(text: string): boolean {
  return /[@＠](?:channel|here|everyone)\b|<!(?:channel|here|everyone|subteam)/i.test(text);
}

const NO_IDEA = new Set([
  "i don't know", "i dont know", "don't know", "dont know", "dunno", "i dunno", "idk", "no idea", "i have no idea",
  "no clue", "i have no clue", "not sure", "i'm not sure", "im not sure", "no idea sorry", "sorry no idea",
  "sorry i don't know", "sorry i dont know", "i really don't know", "i really have no idea",
  "keine ahnung", "no sé", "no se", "je ne sais pas", "aucune idée", "não sei", "non lo so", "weet ik niet", "i don't know sorry", "beats me", "haven't a clue", "i haven't a clue", "above my pay grade", "that's above my pay grade", "couldn't tell you", "can't help sorry",
]);

const NOT_ME = new Set(["not me", "not me sorry", "sorry not me", "wrong person", "wasn't me", "wasnt me", "not my area", "not my department", "not my thing", "ask someone else"]);

/** Whole-message matches only, so "I don't know, probably $3,500" is still an answer. */
export function shortReply(text: string): "dont_know" | "not_me" | undefined {
  const tidy = text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  if (NO_IDEA.has(tidy)) return "dont_know";
  if (NOT_ME.has(tidy)) return "not_me";
  return undefined;
}

/** Only ordinary web links are ever made clickable. */
export function safeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.href;
  } catch {
    return undefined;
  }
}
