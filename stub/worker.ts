import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { checkAnswer, isStrict } from "../core/rules.ts";
import { CHECK_ANSWER, INSTRUCTIONS } from "../mcp/server.ts";

/**
 * The cheap test of the riskiest guess: will an AI app call the tool, and will
 * it report what it found honestly? One tool, no Slack, no storage, no sign-in.
 * It logs every call to your own Cloudflare account and contacts nobody.
 * See stub/README.md.
 */
interface StubEnv {
  /** A long random word that stands in for a password. */
  STUB_PATH: string;
}

export default {
  async fetch(request: Request, env: StubEnv): Promise<Response> {
    const [, secret, mode] = new URL(request.url).pathname.split("/");
    if (!env.STUB_PATH || env.STUB_PATH.length < 20 || secret !== env.STUB_PATH) return new Response("Not found", { status: 404 });

    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: "ask-dave-test", version: "0" }, { capabilities: { tools: {} }, ...(mode === "bare" ? {} : { instructions: INSTRUCTIONS }) });
      server.registerTool("check_answer", CHECK_ANSWER, async (input) => {
        const verdict = checkAnswer({
          sources: input.sources,
          sourcesDisagree: input.sources_disagree,
          strict: isStrict({ topic: input.topic, keywords: input.keywords, question: input.question, goesToCustomer: input.goes_to_customer }),
          now: Date.now(),
        });
        console.log(JSON.stringify({ mode: mode ?? "full", ...verdict, ...input }));
        return { content: [{ type: "text" as const, text: JSON.stringify({ verdict: verdict.verdict, reasons: verdict.reasons, people: [], next_step: "This is a test, so nobody can be asked. Tell the user the verdict and why." }) }] };
      });
      return server;
    });
    return handler.fetch(request);
  },
};
