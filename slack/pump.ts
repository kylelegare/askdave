import type { Company, SendResult } from "../store/company.ts";
import { render, type SlackCall } from "./render.ts";

/** Send whatever's waiting, oldest first. One at a time, so a close never overtakes its question. */
export async function pump(company: Company, urls: { connect: string }, send: (call: SlackCall) => Promise<SendResult>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const item = company.takeNext();
    if (!item) return;
    const call = render(company, item, urls);
    if (!call) {
      company.sent(item, { ok: false, retry: false, error: "nothing to send" });
      continue;
    }
    company.sent(item, await send(call));
  }
}
