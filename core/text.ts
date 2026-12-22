/** Small word-matching helpers. Meaning is the user's AI's job, not ours. */

const STOP = new Set(
  ("a an and any are as at be but by can do does for from get give have how i if in into is it its last long many " +
    "me much my need of on or our say so some someone something take than that the their them there they this to up " +
    "us use was we what when where which who whose why will with you your").split(" "),
);

/** Crude singulars, so "keys" finds "key" and "policies" finds "policy". */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && /(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

export function words(text: string): string[] {
  const found = text
    .normalize("NFKC")
    // The department, not the pronoun. "it" is too common a word to keep otherwise.
    .replace(/\bI\.?T\b\.?|\bit(?= (?:support|help|helpdesk|department|dept|team|desk|manager|admin)\b)/g, " infotech ")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .match(/[\p{L}\p{N}]+/gu);
  return (found ?? []).filter((w) => !STOP.has(w)).map(stem);
}

export function wordSet(...texts: string[]): Set<string> {
  return new Set(texts.flatMap(words));
}

export function shared(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

/** True when every word of `phrase` appears in `bag`. */
export function covers(bag: ReadonlySet<string>, phrase: string): boolean {
  const needed = words(phrase);
  return needed.length > 0 && needed.every((w) => bag.has(w));
}

export function topicMatches(bag: ReadonlySet<string>, topic: { name: string; keywords: string[] }): boolean {
  return covers(bag, topic.name) || topic.keywords.some((k) => covers(bag, k));
}

/** Everything Unicode says to draw as nothing, plus the blank Braille cell. A few "format" characters are visible, so they stay. */
const INVISIBLE = /(?![\u0600-\u0605\u06dd\u070f\u0890\u0891\u08e2\u{110bd}\u{110cd}])[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu;

/** Drop invisible and direction-changing characters that can disguise text. */
export function clean(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, "")
    .replace(INVISIBLE, (ch, at: number, all: string) => (needed(ch, all.slice(0, at), all.slice(at + ch.length)) ? ch : ""))
    .trim();
}

/** Joined emoji, and scripts such as Persian and Hindi, need a joiner to read properly. */
function needed(ch: string, before: string, after: string): boolean {
  if (ch === "\ufe0f") return /[\p{Extended_Pictographic}#*0-9]$/u.test(before) && (!/[#*0-9]$/.test(before) || after.startsWith("\u20e3"));
  if (ch === "\u200d" && /\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*$/u.test(before)) return /^\p{Extended_Pictographic}/u.test(after);
  if (ch !== "\u200d" && ch !== "\u200c") return false;
  const joins = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}]/u;
  return joins.test(before.slice(-1)) && (ch === "\u200d" || joins.test(after.slice(0, 1)));
}

/** For checking, never for showing: every invisible character gone, and look-alike widths flattened. */
export function bare(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE, "");
}

export function trimTo(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max ? text : chars.slice(0, max - 1).join("").trimEnd() + "…";
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function list(items: string[], joiner = "and"): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${joiner} ${items.at(-1)}`;
}

/**
 * A first name to put inside a sentence we wrote for the user's AI. People
 * choose their own names, so anything that isn't plainly a name stays out.
 */
export function plainFirst(name: string): string {
  const first = firstName(name);
  return /^[\p{L}\p{M}'’.-]{1,30}$/u.test(first) ? first : "Your coworker";
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}
