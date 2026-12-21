/** Slack's wire format, in and out. */

/** Turn what Slack sends us into what the person saw on their screen. */
export function fromSlack(text: string, nameOf: (id: string) => string | undefined): string {
  return text
    .replace(/<([^<>]+)>/g, (_all, inner: string) => {
      const bar = inner.indexOf("|");
      const target = bar < 0 ? inner : inner.slice(0, bar);
      const label = bar < 0 ? "" : inner.slice(bar + 1);
      if (target.startsWith("@")) return nameOf(target.slice(1)) ?? (label || "someone");
      if (target.startsWith("#")) return label ? `#${label}` : "a channel";
      if (target.startsWith("!")) return label.replace(/^@/, "") || target.slice(1).split("^")[0]!;
      const url = target.replace(/^mailto:|^tel:/, "");
      return !label || label === url || label === target || `https://${label}` === url || `http://${label}` === url ? url : `${label} (${url})`;
    })
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

export function toMrkdwn(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
