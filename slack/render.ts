import { readReply } from "../core/replies.ts";
import { HOURS, LIMITS, PRODUCT } from "../core/config.ts";
import { clock, sayDay } from "../core/hours.ts";
import { sourceTime, type Source } from "../core/rules.ts";
import { firstName, trimTo } from "../core/text.ts";
import { becauseYou, splitQuestion, withoutGreeting } from "../core/words.ts";
import type { AnswerRow, AskRow, Back, Company, Held, HeldKind, OutboxItem, Part } from "../store/company.ts";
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

const person = (id: string): Json => ({ type: "user", user_id: id });
const line = (...elements: Json[]): Block => ({ type: "rich_text", elements: [{ type: "rich_text_section", elements }] });
const typed = (parts: Part[]): string => parts.map((p) => p.text).join("\n");

/** `text` is the notification. Slack reads markup there, so it's escaped. `from` is a Slack ID, which Slack turns into a name. */
function post(channel: string, text: string, blocks: Block[], extra: Block = {}, from?: string): SlackCall {
  return { method: "chat.postMessage", body: { channel, text: `${from ? `<@${from}>` : ""}${toMrkdwn(trimTo(text, 300))}`, blocks, unfurl_links: false, unfurl_media: false, ...extra } };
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
      return answer && company.mayBeAsked(answer.asker) ? deliverAnswer(company, answer, item.detail) : undefined;
    }
    case "prompt": {
      const ask = company.ask(item.ref);
      return ask && prompt(company, ask);
    }
    case "loose":
      return loose(company, item.ref);
    case "back": {
      const ask = company.ask(item.ref);
      return ask && askedBack(company, ask);
    }
    case "back_reply": {
      const ask = company.ask(item.ref);
      const back: Back | undefined = ask?.back ? JSON.parse(ask.back) : undefined;
      if (!ask?.ts || !ask.channel || !back?.reply) return undefined;
      const text = `${firstName(company.name(ask.asker))} replied to your question:`;
      return post(ask.channel, text, [say(text), quote(back.reply), small("Reply here when you're ready.")], { thread_ts: ask.ts });
    }
    case "swap": {
      const { channel, ts, text } = JSON.parse(item.detail) as { channel: string; ts: string; text: string };
      return { method: "chat.update", body: { channel, ts, text: toMrkdwn(text), blocks: [say(text)] } };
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
    const first = firstName(asker);
    blocks.push(say(
      `You've been identified as someone who knows things. Sorry about that. I'm a bot that finds the coworker who'd know. ${first} and ${first}'s AI app will get your reply, word for word. Nobody else will, unless you say so.`,
    ));
    blocks.push(small(`At most ${words(LIMITS.perPersonPerDay)} a day, never outside ${HOURS.start} to ${HOURS.end - 12} on weekdays.`));
    blocks.push(actions(button("Don't ask me things", "me_opt_out", "x", {
      confirm: { title: label("Stop all questions?"), text: plain("I'll tell them this one isn't for you, and I won't message you again. You can turn me back on in my Home tab."), confirm: label("Stop"), deny: label("Not yet") },
    })));
  }
  if (ask.passed_by) blocks.push(small(passedNote(company, ask)));
  if (lead) blocks.push(say(lead));
  if (sources) blocks.push(sources);
  blocks.push(say(q));
  blocks.push(actions(button("Reply", "q_reply", ask.id, { style: "primary" }), button("Not me", "q_not_me", ask.id), button("Ask someone else", "q_other", ask.id)));
  // Slack fills in the sender from their ID, so changing your name to your boss's doesn't work.
  blocks.push(line(
    { type: "text", text: `Asking you because ${ask.passed_by ? lowerNote(ask.reason) : becauseYou(ask.reason)}. Sent by ` },
    person(ask.asker),
    { type: "text", text: ` using ${PRODUCT.name}. Reply in this thread. It goes to them and their AI app, word for word.` },
  ));
  return post(ask.person, ` has a question: ${q}`, blocks, {}, ask.asker);
}

/** It was written to someone else, so say so before they read it. */
function passedNote(company: Company, ask: AskRow): string {
  const asker = firstName(company.name(ask.asker));
  const to = firstName(company.name(company.writtenTo(ask)));
  return `${asker} asked ${to} first. This is what ${asker} wrote to ${to}:`;
}

const lowerNote = (reason: string) => reason.replace(/ of them$/, " of you");
const words = (n: number) => ["zero", "one", "two", "three", "four", "five"][n] ?? String(n);

function parts(company: Company, ask: AskRow): { lead: string; sources: Block | undefined; question: string } {
  const { lead, question: q } = splitQuestion(ask.passed_by ? withoutGreeting(ask.message, firstName(company.name(company.writtenTo(ask)))) : ask.message);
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
    answered: "",
    not_me: "Not one for you. I've told them.",
    dont_know: "No problem. I've told them you don't know.",
    passed: `Passed to ${passedTo}. Nothing more to do.`,
    expired: "This one's timed out, but you can still answer under this message.",
    cancelled: `${asker} doesn't need this any more.`,
    covered: `${asker} has an answer from someone else now. Nothing more to do.`,
    unsent: "",
    failed: "This question is closed.",
  };
  const { lead, sources, question: q } = parts(company, ask);
  const blocks: Block[] = [...(lead ? [say(lead)] : []), ...(sources ? [sources] : []), say(q || "This question has been cleared.")];
  const after = ask.outcome === "answered" ? answeredNote(company, ask, asker) : [small(outcome[ask.outcome])];
  return { method: "chat.update", body: { channel: ask.channel, ts: ask.ts, text: ask.outcome === "answered" ? "Answered." : toMrkdwn(outcome[ask.outcome]), blocks: [...blocks, ...after] } };
}

/**
 * Goes in place of the buttons, so answering a question never earns you a
 * second message. Shows exactly what others would see before asking to share.
 */
function answeredNote(company: Company, ask: AskRow, asker: string): Block[] {
  const a = company.currentAnswer(ask.question_id, ask.person);
  if (!a) return [small("You deleted your answer to this.")];
  if (a.delivered === null) return [small("Answered.")];
  const sent = a.delivered ? `Answered. ${asker} has this, word for word:` : `Slack wouldn't deliver this to ${asker}, so you may want to tell them yourself. Their AI app can still read it:`;
  const change = "Reply here to add to it, or edit or delete your message.";
  if (a.shared === null && a.delivered && company.canShare(a)) {
    return [
      small(`Answered. ${asker} has it, word for word. ${change}`),
      say("Thanks. Can I reuse this if someone else asks? This is all they'd see, with your name on it:"),
      quote(`${a.said_by} was asked: ${a.public}\n${a.text}`),
      actions(button("Yes, anyone here", "reuse_yes", a.id), button(`No, just ${trimTo(asker, 30)}`, "reuse_no", a.id)),
    ];
  }
  const seen = a.shared === 1 ? "Anyone here can see this one. You can change your mind in my Home tab." : `Only you and ${asker} can see it.`;
  return [small(sent), quote(a.text), small(`${seen} ${change}`)];
}

// ------------------------------------------- what they typed, played back

/** Something that didn't look like an answer. Every version of this can still be sent as it is. */
function prompt(company: Company, ask: AskRow): SlackCall | undefined {
  if (!ask.held || !ask.ts || !ask.channel) return undefined;
  const held: Held = JSON.parse(ask.held);
  const text = typed(held.parts);
  const asker = firstName(company.name(ask.asker));
  const named = held.kind === "pass" ? company.namedIn(ask, text) : undefined;
  const live = company.isWaitingOn(ask.person, ask.id);
  const send = (words: string): Json => button(words, "held_send", ask.id);
  const drop = button("Don't send it", "held_drop", ask.id);
  const other = button("Ask someone else", "q_other", ask.id);
  const kinds: Record<HeldKind, [string, Json[]]> = {
    wait: ["No rush. Reply here when you're ready.", [send("That was my answer")]],
    question: company.canAskBack(ask)
      ? [`${/\bwho (?:is|are)\b|\bwho's this\b|\bwhat(?:'s| is) this\b/i.test(text) ? `I'm a bot. ${asker} used me to ask you this. ` : ""}Is that a question for ${asker}?`, [button(`Yes, ask ${trimTo(asker, 30)}`, "held_back", ask.id, { style: "primary" }), send("No, it's my answer"), button("Not me", "q_not_me", ask.id)]]
      : [`You've already asked ${asker} something once, and that's all I can do. Shall I send this as your answer?`, [send("Yes, send it"), drop]],
    pass: named
      ? [`Shall I ask ${firstName(named.name)}?`, [button(`Yes, ask ${trimTo(named.name, 50)}`, "held_pass", `${ask.id}:${named.id}`, { style: "primary" }), other, send(`No, send that to ${trimTo(asker, 30)}`)]]
      : ["Shall I pass this on?", [other, button("Not me", "q_not_me", ask.id), send(`Send that to ${trimTo(asker, 30)}`)]],
    stop: ["Want me to stop? I'm a bot that passes on questions from your coworkers.", [button("Pause for a week", "me_pause", "x"), button("Don't ask me things", "me_opt_out", "x"), ...(live ? [button("Not me", "q_not_me", ask.id)] : []), send(`Send that to ${trimTo(asker, 30)}`)]],
    private: [`I pass replies on word for word, so ${asker} and their AI app would see all of this. Nothing's been sent.`, [send("Send it as it is"), drop]],
    unclear: [`Is that your answer? I haven't sent it to ${asker} yet.`, [send("Yes, send it"), drop]],
    not_me: [`Shall I send this to ${asker} too?`, [send("Yes, send it"), drop]],
    dont_know: [`Shall I send this to ${asker} too?`, [send("Yes, send it"), drop]],
    add: [`Shall I send this to ${asker} too?`, [send("Yes, send it"), drop]],
    leftover: [`You'd typed this before you handed the question back. Shall I send it to ${asker} anyway?`, [send("Yes, send it"), drop]],
    file: [`I can only pass on text, so ${asker} won't get the file. Could you type what matters? I haven't sent this.`, [send("Send just the words"), drop]],
    reuse: ["Was that about reusing your answer? Tap one, so I know.", []],
  };
  const [ask1, options] = kinds[held.kind];
  let buttons = live || held.kind === "stop" ? options : options.filter((b) => !["q_other", "q_not_me", "held_pass"].includes((b as { action_id: string }).action_id));
  if (held.kind === "reuse") {
    const a = company.currentAnswer(ask.question_id, ask.person);
    if (!a) return undefined;
    buttons = [button("Yes, anyone here", "reuse_yes", a.id), button(`No, just ${trimTo(asker, 30)}`, "reuse_no", a.id), send("Add it to my answer")];
  }
  const blocks = [quote(text), say(ask1), actions(...buttons)];
  if (ask.prompt_ts) return { method: "chat.update", body: { channel: ask.channel, ts: ask.prompt_ts, text: toMrkdwn(ask1), blocks } };
  return post(ask.channel, ask1, blocks, { thread_ts: ask.ts });
}

/** Typed next to a question, not under it. One tap says who it's for. */
function loose(company: Company, id: string): SlackCall | undefined {
  const row = company.loose(id);
  if (!row) return undefined;
  const choices = company.candidates(row.person);
  if (choices.length === 0) return undefined;
  const about = (c: (typeof choices)[number]) => trimTo(c.q.public ?? c.q.question, 150);
  const who = (c: (typeof choices)[number]) => firstName(company.name(c.ask.asker));
  const one = choices.length === 1 ? choices[0]! : undefined;
  const text = one
    ? `${one.ask.outcome === "answered" ? `Add this to your answer to ${who(one)}` : `Send this to ${who(one)}`}, about “${about(one)}”?`
    : "Which question is this for? I haven't sent it to anyone.";
  const stop = readReply(typed(JSON.parse(row.parts))) === "stop";
  const blocks = [
    quote(typed(JSON.parse(row.parts))),
    ...(stop ? [say("Want me to stop? I'm a bot that passes on questions from your coworkers."), actions(button("Pause for a week", "me_pause", "x"), button("Don't ask me things", "me_opt_out", "x")), say("Or was it an answer?")] : []),
    say(text),
    ...(one ? [] : choices.map((c, i) => say(`${i + 1}. ${who(c)}: ${about(c)}`))),
    actions(
      ...choices.map((c, i) => button(one ? "Yes, send it" : `${i + 1}. Send to ${trimTo(who(c), 40)}`, `loose_send_${i}`, `${row.id}:${c.ask.id}`)),
      button(one ? "Don't send it" : "None of these", "loose_drop", row.id),
    ),
    small("Reply under a question next time and it goes straight there."),
  ];
  if (row.prompt_ts) return { method: "chat.update", body: { channel: row.channel, ts: row.prompt_ts, text: toMrkdwn(text), blocks } };
  return post(row.channel, text, blocks);
}

function askedBack(company: Company, ask: AskRow): SlackCall | undefined {
  const back: Back | undefined = ask.back ? JSON.parse(ask.back) : undefined;
  if (!back || back.reply || !company.mayBeAsked(ask.asker)) return undefined;
  const first = firstName(company.name(ask.person));
  const text = `${first} has a question for you before answering:`;
  return post(ask.asker, text, [
    say(text),
    quote(back.text),
    small(`You asked: ${splitQuestion(ask.message).question}`),
    actions(button(`Reply to ${trimTo(first, 40)}`, "back_reply", ask.id, { style: "primary" })),
  ]);
}

// ----------------------------------------------------------- to the asker

function deliverAnswer(company: Company, a: AnswerRow, how: string): SlackCall {
  const did = how === "added" ? "added to their answer" : how !== "new" ? "changed their answer" : "answered your question";
  const text = `${firstName(company.name(a.person))} ${did} about ${a.topic}:`;
  // Never the words they took out. Only an addition says what was there, because it still is.
  const before = how === "added" ? company.versionBefore(a.id) : undefined;
  return post(a.asker, text, [say(text), small(a.question), quote(a.text), ...(before ? [small(`Before, it said: ${trimTo(before.text, 500)}`)] : [])]);
}

function noteAsker(company: Company, questionId: string, what: string): SlackCall | undefined {
  const q = company.question(questionId);
  if (!q || !company.mayBeAsked(q.asker)) return undefined;
  const ask = company.ask(q.ask_id);
  if (!ask) return undefined;
  const first = firstName(company.name(ask.person));
  const passer = ask.passed_by ? firstName(company.name(ask.passed_by)) : "They";
  const again = "Ask your AI to try someone else.";
  const now = company.clock();
  const tz = company.person(ask.person)?.tz ?? "UTC";
  const away = company.person(ask.person)?.away_until ?? 0;
  const later = ask.send_at > now ? ` They'll get it ${sayDay(now, now, tz) === sayDay(ask.send_at, now, tz) ? "later today" : "when they're next working"}.` : "";
  const real = first.toLowerCase() === "dave" ? " A real one, this time." : "";
  const notes: Record<string, string> = {
    passed_on: `${passer} says it's a ${first} question.${real} Asking ${first}.${later}`,
    not_me: `${first} says it's not one for them. ${again}`,
    dont_know: `${first} doesn't know. ${again}`,
    passed_enough: `This one's been passed around ${words(LIMITS.maxPasses)} times, so I've stopped. ${again}`,
    expired: `${first} hasn't replied. ${away > now ? "They're away." : "They might be busy."} ${again}`,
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
  const ask = company.ask(ref);
  const asker = ask ? firstName(company.name(ask.asker)) : "They";
  const notes: Record<string, string> = {
    secret: `That looks like it might have a password, code or card number in it, so I haven't saved it or passed it on. If it does, delete your message and tell ${ask ? asker : "them"} in person. If it doesn't, saying it a different way usually works.`,
    secret_edit: `That change looks like it might have a password, code or card number in it, so I've kept your answer as it was. If it does, take it out of your message.`,
    called_off: `${asker} doesn't need this any more, so I haven't passed that on.`,
    asker_gone: `${asker} can't get messages from me any more, so I haven't passed that on.`,
    nothing_open: `${PRODUCT.firstLine} There's no question waiting for you here. If you've got one, ask ChatGPT or Claude and tell it to ask Dave.`,
    too_late: "I only hold on to those for a day, so I don't have that one any more. You can type it again under the question.",
    text_only: "I can only pass on text. Could you type it?",
    file_left_out: `I can only pass on text, so I'm sending ${asker} your words without the file.`,
    changed_unseen: `Changed. ${asker} will only see the new version.`,
    changed_seen: `Changed. ${asker} may have read the old version, so I've taken it out of their messages from me and sent the new one.`,
    changed_shared: `Changed, and private again until you say it can be shared. I've sent ${asker} the new version. They may have read the old one, and so may others here.`,
    changed_still_shared: `Fixed. ${asker} has the new version, and anyone here can still see it.`,
    cut_unseen: `Deleted that part. ${asker} hadn't seen it yet.`,
    cut_seen: `Deleted that part, and taken it out of ${asker}'s messages from me. They may have already read it.`,
    cut_shared: `Deleted that part, and made the rest private until you say it can be shared. ${asker} may have already read it, and so may others here.`,
    deleted_unseen: `Deleted. ${asker} hadn't seen it yet.`,
    deleted_seen: `Deleted, and taken out of ${asker}'s messages from me. They may have already read it.`,
    deleted_shared: `Deleted, and taken out of ${asker}'s messages from me. ${asker} may have already read it, and so may others here.`,
    stopped: "Done. I won't ask you anything else. You can turn me back on in my Home tab.",
    paused: "Done. No questions for a week. You can start again sooner in my Home tab.",
    stop: "Want me to stop? I'm a bot that passes on questions from your coworkers.",
  };
  const text = notes[what];
  if (!text) return undefined;
  const blocks = [say(text), ...(what === "stop" ? [actions(button("Pause for a week", "me_pause", "x"), button("Don't ask me things", "me_opt_out", "x"))] : [])];
  if (ask) return ask.ts && ask.channel ? post(ask.channel, text, blocks, { thread_ts: ask.ts }) : undefined;
  return post(ref, text, blocks);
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
    blocks.push(say(splitQuestion(w.ask.message).question), line({ type: "text", text: "From " }, person(w.ask.asker)));
    blocks.push(actions(button("Reply", "q_reply", w.ask.id, { style: "primary" }), button("Not me", "q_not_me", w.ask.id), button("Ask someone else", "q_other", w.ask.id)));
  }

  blocks.push(header("Your answers"));
  if (h.answers.length === 0) blocks.push(say("None yet."));
  for (const a of h.answers.slice(0, 15)) {
    blocks.push(small(a.shared && a.public ? a.public : a.question), quote(trimTo(a.text, 500)));
    blocks.push(small(`You said this ${sayDay(a.created, h.now, h.person.tz)}. ${a.shared ? "Anyone here can see it." : `Only ${firstName(company.name(a.asker))} can see it.`}`));
    blocks.push(actions(
      button("Edit", "ans_edit", a.id),
      ...(a.shared ? [button("Make private", "ans_private", a.id)] : a.public ? [button("Share with anyone here", "ans_share", a.id, { confirm: { title: label("Share this answer?"), text: plain(`Anyone here will be able to see this, with your name on it: ${trimTo(a.public, 120)} ${trimTo(a.text, 120)}`), confirm: label("Share"), deny: label("Keep private") } })] : []),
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

export function otherModal(askId: string, problem?: string): Block {
  return modal("other", askId, "Ask someone else", "Ask them", [
    ...(problem ? [say(problem)] : []),
    { type: "input", block_id: "who", label: label("Who should I ask?"), element: { type: "users_select", action_id: "v" } },
  ]);
}

export function editModal(answer: AnswerRow): Block {
  return modal("edit", answer.id, "Change your answer", "Save", [
    say(answer.question),
    { type: "input", block_id: "answer", label: label("Answer"), hint: label("The person who asked gets the new version. If you'd shared it, it's private until you share it again."), element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: LIMITS.replyChars, initial_value: answer.text } },
  ]);
}

export function backModal(askId: string, theirs: string): Block {
  return modal("back", askId, "Your reply", "Send", [
    quote(theirs),
    { type: "input", block_id: "answer", label: label("Reply"), hint: label("They'll see this word for word."), element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: LIMITS.questionChars } },
  ]);
}
