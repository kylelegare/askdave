import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { PRODUCT } from "../core/config.ts";

export function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const CSS = `body{margin:0;background:#D9DEE0;color:#1f2426;font:17px/1.5 system-ui,sans-serif;display:grid;min-height:100vh;place-items:center}
main{background:#fff;max-width:26rem;margin:1rem;padding:2rem;box-shadow:0 2px 6px #0003}h1{font-size:1.4rem;line-height:1.25;margin:0 0 1rem}
button{font:inherit;font-weight:600;width:100%;padding:.8rem;margin-top:.6rem;border:2px solid #1f2426;background:#1f2426;color:#fff;cursor:pointer}
button.no{background:#fff;color:#1f2426}button:focus-visible{outline:3px solid #c2410c;outline-offset:2px}code{overflow-wrap:anywhere}.warn{border-left:4px solid #c2410c;padding-left:.8rem}`;

function page(title: string, body: string, status: number, headers = new Headers()): Response {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · ${PRODUCT.name}</title><style>${CSS}</style></head><body><main><h1>${escape(title)}</h1>${body}</main></body></html>`,
    { status, headers },
  );
}

export function messagePage(title: string, text: string, status: number, headers?: Headers): Response {
  return page(title, `<p>${escape(text)}</p>`, status, headers);
}

/** Every string here may have come from the app that's asking, so all of it is escaped. */
export function consentPage(app: ConsentDescription, handle: string, headers: Headers): Response {
  const name = escape(app.clientName);
  const unchecked = `<p>The app chose the name “${name}” itself. Nobody has checked it.${app.clientDomain ? ` Go by the address, <code>${escape(app.clientDomain)}</code>.` : ""}</p>`;
  const where = app.redirectIsLoopback
    ? `<p class="warn">This connects an app running on your computer. Only go on if you just started it yourself.</p>`
    : `<p>You'll be sent back to <code>${escape(app.redirectHost)}</code>. If you don't recognise that, stop here.</p>`;
  return page(
    `Connect ${app.clientName} to ${PRODUCT.name}?`,
    `<p>${name}${app.clientDomain ? ` (${escape(app.clientDomain)})` : ""} will be able to look for coworkers who'd know something, message them on Slack in your name after you say yes, and read the answers you're allowed to see.</p>
${unchecked}${where}
<form method="post" action="/oauth/authorize"><input type="hidden" name="handle" value="${escape(handle)}">
<button name="choice" value="yes">Sign in with Slack</button><button class="no" name="choice" value="no">Cancel</button></form>`,
    200,
    headers,
  );
}
