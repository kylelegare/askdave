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

/** Drop invisible and direction-changing characters that can disguise text. */
export function clean(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0]/g, "")
    .replace(/[\u{e0000}-\u{e01ef}]/gu, "")
    .trim();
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

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}
