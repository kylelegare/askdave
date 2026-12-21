import { HOURS, LIMITS, PRODUCT } from "../core/config.ts";
import { clock, sayDay } from "../core/hours.ts";
import { sourceTime, type Source } from "../core/rules.ts";
import { firstName, trimTo } from "../core/text.ts";
import { becauseYou, splitQuestion } from "../core/words.ts";
import type { AnswerRow, AskRow, Company, OutboxItem } from "../store/company.ts";
import { toMrkdwn } from "./text.ts";

/**
 * Every word people see in Slack. Anything a person or an AI wrote goes in a
 * plain_text or rich_text element, where Slack doesn't read markup, so nobody
 * can fake a link or ping a channel.
 */

export type Json = string | number | boolean | null | undefined | Json[] | { [key: string]: Json };
export interface SlackCall {
  method: "chat.postMessage" | "chat.update" | "views.publish";
  body: { [key: string]: Json };
}

type Block = { [key: string]: Json };
const plain = (text: string): Json => ({ type: "plain_text", text: trimTo(text, 3000), emoji: false });
const label = (text: string): Json => ({ type: "plain_text", text, emoji: false });
const say = (text: string): Block => ({ type: "section", text: plain(text) });
const small = (text: string): Block => ({ type: "context", elements: [plain(text)] });
const quote = (text: string): Block => ({ type: "rich_text", elements: [{ type: "rich_text_quote", elements: [{ type: "text", text }] }] });
const button = (text: string, action: string, value: string, extra: Block = {}): Json => ({ type: "button", text: label(text), action_id: action, value, ...extra });
const actions = (...elements: Json[]): Block => ({ type: "actions", elements });

/** `text` is the notification. Slack reads markup there, so it's escaped. */
function post(channel: string, text: string, blocks: Block[], extra: Block = {}): SlackCall {
  return { method: "chat.postMessage", body: { channel, text: toMrkdwn(trimTo(text, 300)), blocks, unfurl_links: false, unfurl_media: false, ...extra } };
}

export function render(company: Company, item: OutboxItem, urls: { connect: string }): SlackCall | undefined {
  switch (item.kind) {
    case "question": {
      const ask = company.ask(item.ref);
      return ask && question(company, ask);
    }
    case "reminder": {
      const ask = company.ask(item.ref);
      if (!ask?.ts || !ask.channel || ask.outcome) return undefined;
      const text = `${firstName(company.name(ask.asker))} is still hoping you can help with this. I won't remind you again.`;
      return post(ask.channel, text, [say(text)], { thread_ts: ask.ts });
    }
    case "close_question":
      return closed(company, item.ref);
    case "answer": {
      const answer = company.answer(item.ref);
      return answer && company.mayBeAsked(answer.asker) ? deliverAnswer(company, answer) : undefined;
    }
    case "ask_reuse": {
      const answer = company.answer(item.ref);
      const ask = answer && company.ask(company.question(answer.question_id)?.ask_id ?? "");
      if (!answer || !ask?.ts || !ask.channel) return undefined;
      const asker = firstName(company.name(answer.asker));
      const text = `Thanks. That's gone to ${asker}, and their AI assistant can read it. Can I reuse it if someone else asks?`;
      return post(ask.channel, text, [
        say(text),
        actions(button("Yes, anyone here", "reuse_yes", answer.id), button(`No, just ${trimTo(asker, 30)}`, "reuse_no", answer.id)),
      ], { thread_ts: ask.ts });
    }
    case "reuse_answered": {
      const answer = company.answer(item.ref);
      const ask = answer && company.ask(company.question(answer.question_id)?.ask_id ?? "");
      if (!answer || !ask?.reuse_ts || !ask.channel) return undefined;
      const text = item.detail === "yes" ? "Thanks. Anyone here can see that one. You can change your mind in my Home tab." : `Got it. That stays between you and ${firstName(company.name(answer.asker))}.`;
      return { method: "chat.update", body: { channel: ask.channel, ts: ask.reuse_ts, text: toMrkdwn(text), blocks: [say(text)] } };
    }
    case "note_asker":
      return noteAsker(company, item.ref, item.detail);
    case "note_person":
      return notePerson(company, item.ref, item.detail);
    case "welcome":
      return welcome(item.ref, urls.connect);
    case "home":
      return home(company, item.ref);
  }
}

// ------------------------------------------------------------ the question

function question(company: Company, ask: AskRow): SlackCall {
  const { lead, sources, question: q } = parts(company, ask);
  const asker = company.name(ask.asker);
  const blocks: Block[] = [];
  if (!company.person(ask.person)?.introduced) {
    blocks.push(small(
      `You've been identified as someone who knows things. Sorry about that. At most ${words(LIMITS.perPersonPerDay)} a day, never outside ${HOURS.start} to ${HOURS.end - 12} on weekdays, and you can turn me off in my Home tab.`,
    ));
  }
  if (lead) blocks.push(say(lead));
  if (sources) blocks.push(sources);
  blocks.push(say(q));
  blocks.push(actions(button("Reply", "q_reply", ask.id, { style: "primary" }), button("Not me", "q_not_me", ask.id), button("Ask someone else", "q_other", ask.id)));
  // Slack fills in the sender from their ID, so changing your name to your boss's doesn't work.
  blocks.push({
    type: "rich_text",
    elements: [{
      type: "rich_text_section",
      elements: [
        { type: "text", text: `Asking you because ${ask.passed_by ? lowerNote(ask.reason) : becauseYou(ask.reason)}. Sent by ` },
        { type: "user", user_id: ask.asker },
        { type: "text", text: ` using ${PRODUCT.name}. You can also just type your answer here.` },
      ],
    }],
  });
  return post(ask.person, `${asker} has a question: ${q}`, blocks);
}

const lowerNote = (reason: string) => reason.replace(/ of them$/, " of you");
const words = (n: number) => ["zero", "one", "two", "three", "four", "five"][n] ?? String(n);

function parts(company: Company, ask: AskRow): { lead: string; sources: Block | undefined; question: string } {
  const { lead, question: q } = splitQuestion(ask.message);
  const sources = company.sourcesFor(ask.check_id);
  return { lead, sources: sources.length > 0 ? sourceList(sources, company.clock()) : undefined, question: q };
}

function sourceList(sources: Source[], now: number): Block {
  return {
    type: "rich_text",
    elements: [
      {
        type: "rich_text_list",
        style: "bullet",
        elements: sources.map((s) => ({
          type: "rich_text_section",
          elements: [
            s.url ? { type: "link", url: s.url, text: s.title } : { type: "text", text: s.title },
            { type: "text", text: `${s.url ? ` (${new URL(s.url).hostname})` : ""}${shortDate(s, now)}: ${s.says}` },
          ],
        })),
      },
    ],
  };
}

export function shortDate(source: Source, now: number): string {
  const at = sourceTime(source, now);
  if (at === undefined) return ", no date";
  const year = new Date(at).getUTCFullYear() === new Date(now).getUTCFullYear() ? undefined : "numeric";
  return `, ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year, timeZone: "UTC" }).format(at)}`;
}

/** Swap the buttons for what happened, so it's clear the question's been dealt with. */
function closed(company: Company, askId: string): SlackCall | undefined {
  const ask = company.ask(askId);
  if (!ask?.ts || !ask.channel || !ask.outcome) return undefined;
  const asker = firstName(company.name(ask.asker));
  const next = company.question(ask.question_id);
  const passedTo = next && next.ask_id !== ask.id ? company.name(company.ask(next.ask_id)!.person) : "someone else";
  const outcome: Record<NonNullable<AskRow["outcome"]>, string> = {
    answered: `Answered. ${asker} has it.`,
    not_me: "Not one for you. I've told them.",
    dont_know: "No problem. I've told them you don't know.",
    passed: `Passed to ${passedTo}. Nothing more to do.`,
    expired: "This one's timed out, but you can still answer under this message.",
    cancelled: `${asker} doesn't need this any more.`,
    unsent: "",
    failed: "This question is closed.",
  };
  const { lead, sources, question: q } = parts(company, ask);
  const blocks: Block[] = [...(lead ? [say(lead)] : []), ...(sources ? [sources] : []), say(q || "This question has been cleared."), small(outcome[ask.outcome])];
  return { method: "chat.update", body: { channel: ask.channel, ts: ask.ts, text: toMrkdwn(outcome[ask.outcome]), blocks } };
}

// ----------------------------------------------------------- to the asker

function deliverAnswer(company: Company, a: AnswerRow): SlackCall {
  const text = `${firstName(company.name(a.person))} answered your question about ${a.topic}:`;
  return post(a.asker, text, [say(text), small(a.question), quote(a.text)]);
}

function noteAsker(company: Company, questionId: string, what: string): SlackCall | undefined {
  const q = company.question(questionId);
  if (!q) return undefined;
  const ask = company.ask(q.ask_id);
  if (!ask) return undefined;
  const first = firstName(company.name(ask.person));
  const passer = ask.passed_by ? firstName(company.name(ask.passed_by)) : "They";
  const again = "Ask your AI to try someone else.";
  const now = company.clock();
  const tz = company.person(ask.person)?.tz ?? "UTC";
  const later = ask.send_at > now ? ` They'll get it ${sayDay(now, now, tz) === sayDay(ask.send_at, now, tz) ? "later today" : "when they're next working"}.` : "";
  const real = first.toLowerCase() === "dave" ? " A real one, this time." : "";
  const notes: Record<string, string> = {
    passed_on: `${passer} says it's a ${first} question.${real} Asking ${first}.${later}`,
    not_me: `${first} says it's not one for them. ${again}`,
    dont_know: `${first} doesn't know. ${again}`,
    passed_enough: `This one's been passed around ${words(LIMITS.maxPasses)} times, so I've stopped. ${again}`,
    expired: `${first} hasn't replied. They might be busy. ${again}`,
    unsent: `${first} isn't available, so I didn't send your question. ${again}`,
    left: `${first} can't be asked any more. ${again}`,
    not_delivered: `Slack wouldn't deliver your question to ${first}. ${again}`,
    maybe_sent: `Slack didn't confirm that ${first} got your question, and I won't send it twice. You could check with them, or ask your AI to try someone else.`,
  };
  const text = notes[what];
  return text ? post(q.asker, text, [say(text), small(q.question)]) : undefined;
}

// ---------------------------------------------------------- to the person

function notePerson(company: Company, ref: string, what: string): SlackCall | undefined {
  const notes: Record<string, string> = {
    secret: "That looks like it has a password, key, code or card number in it, so I haven't saved it or passed it on. You may want to delete your message. If you meant something else, try wording it differently, or tell them in person.",
    already_closed: "This question's already been dealt with, so I haven't passed that on. You can change an answer you've given in my Home tab.",
    nothing_open: `${PRODUCT.firstLine} There's no question waiting for you here. If you've got one, ask ChatGPT or Claude and tell it to ask Dave.`,
    which_one: "You've got more than one question waiting. Reply under the one you mean, so I send it to the right person.",
    text_only: "I can only pass on text. Could you type it?",
  };
  const text = notes[what];
  if (!text) return undefined;
  const ask = company.ask(ref);
  if (ask) return ask.ts && ask.channel ? post(ask.channel, text, [say(text)], { thread_ts: ask.ts }) : undefined;
  return post(ref, text, [say(text)]);
}

function welcome(personId: string, connectUrl: string): SlackCall {
  const text = `Hi. ${PRODUCT.firstLine}`;
  return post(personId, text, [
    say(text),
    say("When someone's AI isn't sure about something here, I find the person who knows and ask them. Next step: connect ChatGPT or Claude."),
    { type: "rich_text", elements: [{ type: "rich_text_section", elements: [{ type: "link", url: connectUrl, text: connectUrl }] }] },
  ]);
}

// --------------------------------------------------------------- home tab

function home(company: Company, personId: string): SlackCall | undefined {
  const h = company.home(personId);
  if (!h) return undefined;
  const header = (text: string): Block => ({ type: "header", text: label(text) });
  const blocks: Block[] = [say(PRODUCT.firstLine)];

  blocks.push(header("Waiting for you"));
  if (h.waiting.length === 0) blocks.push(say("Nothing waiting. Nobody needs you right now. Enjoy it."));
  for (const w of h.waiting.slice(0, 10)) {
    blocks.push(say(splitQuestion(w.ask.message).question), small(`From ${w.asker}`));
    blocks.push(actions(button("Reply", "q_reply", w.ask.id, { style: "primary" }), button("Not me", "q_not_me", w.ask.id), button("Ask someone else", "q_other", w.ask.id)));
  }

  blocks.push(header("Your answers"));
  if (h.answers.length === 0) blocks.push(say("None yet."));
  for (const a of h.answers.slice(0, 15)) {
    blocks.push(small(a.question), quote(trimTo(a.text, 500)));
    blocks.push(small(`You said this ${sayDay(a.created, h.now, h.person.tz)}. ${a.shared ? "Anyone here can see it." : `Only ${firstName(company.name(a.asker))} can see it.`}`));
    blocks.push(actions(
      button("Edit", "ans_edit", a.id),
      a.shared ? button("Make private", "ans_private", a.id) : button("Share with anyone here", "ans_share", a.id),
      button("Delete", "ans_delete", a.id, { style: "danger", confirm: { title: label("Delete this answer?"), text: plain("It's removed for everyone, for good. It may still be in the chats of people who've already seen it."), confirm: label("Delete"), deny: label("Keep") } }),
    ));
  }

  blocks.push(header("Your settings"));
  if (h.optedOut) {
    blocks.push(say("I've stopped asking you things."), actions(button("Start asking me again", "me_opt_in", "x")));
  } else if (h.paused) {
    const until = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: h.person.tz }).format(h.paused);
    blocks.push(say(`Paused until ${until}, ${clock(h.paused, h.person.tz)}.`), actions(button("Start again now", "me_resume", "x"), button("Stop asking me", "me_opt_out", "x")));
  } else {
    blocks.push(actions(button("Pause for a week", "me_pause", "x"), button("Stop asking me", "me_opt_out", "x")));
  }
  blocks.push(actions(button("Sign out of all AI apps", "me_sign_out", "x")));
  blocks.push(small("I can't read your channels or your DMs with other people. Private answers stay between you and the person who asked. Admins can't see them."));
  return { method: "views.publish", body: { user_id: personId, view: { type: "home", blocks: blocks.slice(0, 100) } } };
}

// ----------------------------------------------------------------- modals

const modal = (callback: string, id: string, title: string, submit: string, blocks: Block[]): Block => ({
  type: "modal", callback_id: callback, private_metadata: id, title: label(title), submit: label(submit), close: label("Cancel"), blocks,
});

export function replyModal(askId: string, q: string): Block {
  return modal("reply", askId, "Your answer", "Send", [
    say(q),
    { type: "input", block_id: "answer", optional: true, label: label("Answer"), element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: LIMITS.replyChars } },
    { type: "input", block_id: "dunno", optional: true, label: label("Or"), element: { type: "checkboxes", action_id: "v", options: [{ text: label("I don't know"), value: "yes" }] } },
  ]);
}

export function notMeModal(askId: string): Block {
  return modal("not_me", askId, "Not you", "Done", [
    { type: "input", block_id: "who", optional: true, label: label("Know who would?"), hint: label("Leave it empty to skip."), element: { type: "users_select", action_id: "v" } },
  ]);
}

export function otherModal(askId: string): Block {
  return modal("other", askId, "Ask someone else", "Ask them", [
    { type: "input", block_id: "who", label: label("Who should I ask?"), element: { type: "users_select", action_id: "v" } },
  ]);
}

export function editModal(answer: AnswerRow): Block {
  return modal("edit", answer.id, "Change your answer", "Save", [
    say(answer.question),
    { type: "input", block_id: "answer", label: label("Answer"), hint: label("People who've already seen the old one won't be told."), element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: LIMITS.replyChars, initial_value: answer.text } },
  ]);
}
