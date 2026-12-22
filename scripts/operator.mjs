// npm run operator -- setup company.json | status | off | on | delete-everything --yes
import { readFileSync } from "node:fs";

const [action, ...rest] = process.argv.slice(2);
const { ASKDAVE_URL, ASKDAVE_OPERATOR_KEY } = process.env;
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
if (!["setup", "status", "off", "on", "delete-everything"].includes(action)) stop("Use: setup company.json, status, off, on, or delete-everything --yes");
if (!ASKDAVE_URL || !ASKDAVE_OPERATOR_KEY) stop("Set ASKDAVE_URL and ASKDAVE_OPERATOR_KEY first.");
if (action === "delete-everything" && !rest.includes("--yes")) stop("This deletes every question, answer and login, and can't be undone. Add --yes if you mean it.");
if (action === "setup" && !rest[0]) stop("Say which file: npm run operator -- setup company.json");

const settings = action === "setup" ? JSON.parse(readFileSync(rest[0], "utf8")) : {};
const response = await fetch(new URL("/operator", ASKDAVE_URL), {
  method: "POST",
  headers: { authorization: `Bearer ${ASKDAVE_OPERATOR_KEY}`, "content-type": "application/json" },
  body: JSON.stringify({ action, settings }),
});
if (!response.ok) stop(response.status === 404 ? "Refused. Check ASKDAVE_URL and ASKDAVE_OPERATOR_KEY." : `Failed: ${response.status} ${await response.text()}`);
const result = await response.json();
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exit(1);
