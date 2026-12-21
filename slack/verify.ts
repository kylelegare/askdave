const FIVE_MINUTES = 5 * 60;

/** Slack signs every request. Anything unsigned, altered or old isn't from Slack. */
export async function fromSlackForReal(secret: string, headers: Headers, body: string, now = Date.now()): Promise<boolean> {
  const stamp = headers.get("x-slack-request-timestamp") ?? "";
  const given = /^v0=([0-9a-f]{64})$/.exec(headers.get("x-slack-signature") ?? "")?.[1];
  if (!secret || !given || !/^\d{1,12}$/.test(stamp) || Math.abs(now / 1000 - Number(stamp)) > FIVE_MINUTES) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(given.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(`v0:${stamp}:${body}`));
}
