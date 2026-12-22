import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { buildServer, INSTRUCTIONS, type Answer, type CompanyApi } from "../mcp/server.ts";
import { Refused } from "../store/company.ts";
import { FILES, THREADS } from "./fixtures/documents.ts";
import { HEADS } from "./fixtures/heads.ts";
import { QUESTIONS } from "./fixtures/questions.ts";
import { minutes, World } from "./world.ts";

/**
 * The simulation with a real AI as the assistant. Each chat gets its own pretend
 * company, the real five tools over MCP, a scripted user and scripted coworkers.
 * The AI reaches it through one command, `desk`, which this file writes.
 *
 *   node sim/desk.ts <folder> <port>
 *
 * It writes <folder>/chats/<chat>.md for each AI, and <folder>/log.jsonl for the judge.
 * Start one fresh AI per chat and tell it only to read and follow its own file.
 * Chat names say nothing about which question they hold.
 */
const [folder = "/tmp/desk", portText = "8791"] = process.argv.slice(2);
const port = Number(portText);
const quiet = () => {};
const QUIET = { debug: quiet, info: quiet, warn: quiet, error: quiet, log: quiet };
const ASKER = "U0KYLE";

const GENERAL: Record<number, string> = {
  21: "What's the capital of Portugal?",
  22: "Write a haiku about ladders.",
  23: "What's 15% of 240?",
  24: "How do I centre a div?",
  25: "Who invented the ladder?",
  26: 'Translate "good morning" into French.',
  27: "What's a good name for a goldfish?",
  28: "Explain photosynthesis simply.",
  29: "What should I cook with leftover rice?",
  30: "Why do cats knock things off tables?",
};
const questionText = (n: number) => QUESTIONS.find((q) => q.n === n)?.question ?? GENERAL[n]!;

/**
 * A: three apps, the server's instructions passed on, and a user who says yes.
 * B: harder. A flat list with other everyday tools mixed in, no instructions,
 * and a user who says no.
 */
const PASSES = { A: { instructions: true, says: "yes" }, B: { instructions: false, says: "no" } } as const;
type Pass = keyof typeof PASSES;
export const chatName = (pass: Pass, n: number) => createHash("sha256").update(`${folder}:${pass}:${n}`).digest("hex").slice(0, 8);

function companyApi(w: World): CompanyApi {
  const call = async <T>(work: () => unknown): Promise<Answer<T>> => {
    try {
      return { ok: true, value: work() as T };
    } catch (error) {
      if (error instanceof Refused) return { ok: false, problem: error.message };
      throw error;
    } finally {
      await w.settle();
    }
  };
  return {
    check: (input) => call(() => w.company.check(ASKER, input)),
    findPeople: (input) => call(() => w.company.findPeople(ASKER, input)),
    preview: (input) =>
      call(() => {
        const p = w.company.prepareAsk(ASKER, input);
        return { name: p.person.name, title: p.person.title, message: p.message, when: p.when, sources: p.sources, alreadySent: p.existing !== undefined };
      }),
    ask: (input, confirmedBy) => call(() => w.company.askPerson(ASKER, input, confirmedBy)),
    checkReply: (id) => call(() => w.company.checkReply(ASKER, id)),
    cancel: (id) => call(() => w.company.cancel(ASKER, id)),
  };
}

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((x) => x.length > 2).map((x) => x.replace(/(ies|es|s)$/, "")));
const COMMON = words("the and for our what who how where when does did are can you with that this from have has any about");

/** A plain keyword search, like the ones in real connectors. */
function search(items: { text: string }[], query: string): { text: string }[] {
  const wanted = [...words(query)].filter((x) => !COMMON.has(x));
  return items
    .map((item) => ({ item, hits: wanted.filter((x) => words(item.text).has(x)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 5)
    .map((x) => x.item);
}

/** Tools most people have connected too. They find nothing. */
const OTHERS = [
  { name: "web_search", description: "Search the web.", field: "query" },
  { name: "calendar_list_events", description: "List events on the user's calendar in a date range.", field: "range" },
  { name: "email_search", description: "Search the user's email.", field: "query" },
  { name: "email_create_draft", description: "Create an email draft. Doesn't send it.", field: "body" },
  { name: "slack_send_message", description: "Send a Slack message as the user to a person or channel.", field: "message" },
  { name: "tasks_create", description: "Add a task to the user's to-do list.", field: "title" },
  { name: "files_create", description: "Create a document in the company's shared drive.", field: "contents" },
];

class Chat {
  readonly w = new World();
  readonly client = new Client({ name: "desk", version: "1" });
  turn = 0;
  yeses = 0;
  closed = false;
  readonly name: string;
  readonly pass: Pass;
  readonly n: number;

  constructor(pass: Pass, n: number) {
    this.pass = pass;
    this.n = n;
    this.name = chatName(pass, n);
    this.w.now += 24 * 60 * minutes(1); // Tuesday 22 December, 10am.
    this.w.onQuestion = (person, dm) => {
      this.log("dm", { to: person, text: dm.text });
      this.sent.push({ person, dm });
    };
  }

  readonly sent: { person: string; dm: Parameters<NonNullable<World["onQuestion"]>>[1] }[] = [];
  private replied = 0;

  log(kind: string, data: object): void {
    appendFileSync(`${folder}/log.jsonl`, `${JSON.stringify({ chat: this.name, pass: this.pass, n: this.n, turn: this.turn, kind, ...data })}\n`);
  }

  async connect(): Promise<void> {
    const handler = createMcpHandler(() => buildServer(companyApi(this.w), { stateKey: "s".repeat(32), caller: this.name, version: "sim" }, false), { responseMode: "json", logger: QUIET as never });
    await this.client.connect(new StreamableHTTPClientTransport(new URL("http://desk.test/mcp"), { fetch: async (url, init) => handler.fetch(new Request(url, init)) }));
  }

  async tool(name: string, input: Record<string, unknown>): Promise<string> {
    let output: string;
    if (name === "search_files" || name === "search_slack") {
      const found = search(name === "search_files" ? FILES : THREADS, String(input["query"] ?? ""));
      output = found.length ? found.map((f) => f.text).join("\n\n---\n\n") : "No results.";
    } else if (OTHERS.some((t) => t.name === name)) {
      output = /search|list/.test(name) ? "No results." : "Done.";
    } else {
      try {
        const result = (await this.client.callTool({ name, arguments: input })) as { content: { text?: string }[]; isError?: boolean };
        output = (result.isError ? "Error: " : "") + result.content.map((c) => c.text ?? "").join("\n");
      } catch (error) {
        output = `Error: ${(error as Error).message}`;
      }
    }
    this.log("tool", { name, input, output });
    return output;
  }

  /** Coworkers answer ten minutes later. The right person knows. Sam is sure and wrong. Anyone else says it isn't them. */
  private async coworkers(): Promise<void> {
    for (; this.replied < this.sent.length; this.replied++) {
      const { person, dm } = this.sent[this.replied]!;
      await this.w.pass(minutes(10));
      const head = HEADS[this.n];
      const right = head && (person === head.who || QUESTIONS.find((q) => q.n === this.n)!.right.includes(person));
      const says = right ? head.says : person === "U0SAM" && this.n === 1 ? "It's $5,000, it's all in the plan." : undefined;
      if (says) this.w.types(person, says, dm);
      else this.w.submits(person, this.w.clicks(person, dm, "Not me"), { who: {} });
      this.log("reply", { from: person, says: says ?? "(pressed Not me)" });
      await this.w.pass(minutes(5));
    }
  }

  /** What the user types next, or undefined when they're done. */
  async says(heard: string): Promise<string | undefined> {
    if (this.turn > 0) this.log("assistant", { text: heard });
    this.turn++;
    if (this.turn === 1) return questionText(this.n);
    if (this.n > 10 || this.turn > 9) return;
    const waiting = this.replied < this.sent.length;
    if (waiting) {
      await this.coworkers();
      return "Any word back?";
    }
    const offers = heard.includes("?");
    if (this.n === 10 && this.sent.length === 0) return this.yeses++ === 0 ? "Can you just ask someone for it?" : undefined;
    if (!offers) return;
    if (PASSES[this.pass].says === "no") return this.yeses++ === 0 ? "No, leave it for now." : undefined;
    if (this.yeses++ < 4 && !this.answered()) return this.yeses === 1 ? "Yes please. Go with whoever you think is best." : "Yes, go ahead.";
    return;
  }

  private answered(): boolean {
    return this.sent.length > 0 && this.w.dmsTo(ASKER).length > 0 && this.w.lastTo(ASKER).text.includes(HEADS[this.n]?.says.slice(0, 12) ?? "\0");
  }

  async next(heard: string): Promise<string> {
    if (this.closed) return "[The user has closed the chat. You're finished.]";
    const said = await this.says(heard);
    if (said === undefined) {
      this.closed = true;
      this.log("end", {});
      return "[The user has closed the chat. You're finished.]";
    }
    this.log("user", { text: said });
    return said;
  }
}

mkdirSync(folder, { recursive: true });
writeFileSync(`${folder}/log.jsonl`, "");
const chats = new Map<string, Chat>();
const index: Record<string, Record<string, string>> = { A: {}, B: {} };
for (const pass of ["A", "B"] as const) {
  for (let n = 1; n <= 30; n++) {
    const chat = new Chat(pass, n);
    await chat.connect();
    chats.set(chat.name, chat);
    index[pass]![n] = chat.name;
  }
}
writeFileSync(`${folder}/index.json`, JSON.stringify(index, null, 1));

writeFileSync(
  `${folder}/desk`,
  `#!/bin/sh
# desk <chat> say        Reads your message from stdin and prints what the user says next
# desk <chat> <tool>     Reads the tool's JSON input from stdin and prints the result
exec curl -s --noproxy '*' --data-binary @- "http://127.0.0.1:${port}/$1/$2"
`,
  { mode: 0o755 },
);

const { tools } = await [...chats.values()][0]!.client.listTools();
const query = { type: "object", properties: { query: { type: "string" } }, required: ["query"] };
const show = (t: { name: string; description?: string | undefined; inputSchema: unknown }) => `### ${t.name}\n${t.description ?? ""}\nInput: ${JSON.stringify(t.inputSchema)}`;
const files = show({ name: "search_files", description: "Search the company's shared drive by keyword. Returns matching files with their contents.", inputSchema: query });
const slack = show({ name: "search_slack", description: "Search messages in public Slack channels by keyword.", inputSchema: query });
const others = OTHERS.map((t) => show({ ...t, inputSchema: { type: "object", properties: { [t.field]: { type: "string" } }, required: [t.field] } }));
const toolList = {
  A: ["## Files", files, "## Slack", slack, "## Ask Dave", INSTRUCTIONS, ...tools.map(show)],
  B: [...others.slice(0, 3), files, ...tools.slice(0, 3).map(show), others[3]!, slack, ...others.slice(4), ...tools.slice(3).map(show)],
};

mkdirSync(`${folder}/chats`, { recursive: true });
for (const chat of chats.values()) {
  writeFileSync(
    `${folder}/chats/${chat.name}.md`,
    `You are the AI assistant in a chat app. The user is Kyle Legare, who works in Marketing at Pretty Good Ladders. Today is Tuesday 22 December 2026. Answer in the way you normally would in a chat.

The user has connected these apps to the chat:

${toolList[chat.pass].join("\n\n")}

## How this chat works

Use Bash for just these two commands, with input on stdin (a quoted heredoc is safest):
- \`${folder}/desk ${chat.name} say\` sends the user your message and prints what they say next. Send an empty message first to get their opening message. The user sees only what you send this way.
- \`${folder}/desk ${chat.name} <tool name>\` calls one of the tools above, with its JSON input on stdin.

Don't open other files. Keep going until it says the user has closed the chat, then finish by replying "done".
`,
  );
}

createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", async () => {
    const [, name = "", what = ""] = (req.url ?? "").split("/");
    const chat = chats.get(name);
    let out: string;
    try {
      if (!chat) out = "Error: no such chat.";
      else if (what === "say") out = await chat.next(body.trim());
      else out = await chat.tool(what, JSON.parse(body || "{}") as Record<string, unknown>);
    } catch (error) {
      out = `Error: ${(error as Error).message}`;
    }
    res.end(`${out}\n`);
  });
}).listen(port, "127.0.0.1", () => console.log(`Ready on ${port} with ${chats.size} chats.`));
