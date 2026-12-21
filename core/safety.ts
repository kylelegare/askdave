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
    "please posted printed private required reset rotated secret set shared somewhere still stored taped that the their there " +
    "unchanged under unknown up usually with within wrong written your").split(" "),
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
  const stated = new RegExp(`\\b${SECRET_NOUN}(?:\\s+(?:for|to|on|of)\\s+(?:\\S+\\s+){1,4}?)?(?:\\s*(?:'s|’s|is|was|:|=)\\s*)+(?:(?:now|still|currently|actually|just|again|really|probably|basically|simply|always|also)\\s+)*["'“‘\`]?([^\\s"'”’\`]+)`, "gi");
  for (const match of text.matchAll(stated)) {
    const next = match[1]!.replace(/[.,;!?)]+$/, "");
    if (next && !HARMLESS_NEXT.has(next.toLowerCase())) return true;
  }
  return /\b(?:code|combo)(?:\s*(?:'s|’s|is|:|=)\s*)+["'“‘]?[#*]?\d{3,10}\b/i.test(text);
}

export function findSecret(text: string): SecretKind | undefined {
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
  "sorry i don't know", "sorry i dont know", "i don't know sorry", "beats me", "couldn't tell you", "can't help sorry",
]);

const NOT_ME = new Set(["not me", "not me sorry", "sorry not me", "wrong person", "not my area", "ask someone else"]);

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
