import { splitQuestion } from "../core/words.ts";
import type { Company, Member } from "../store/company.ts";
import { editModal, notMeModal, otherModal, replyModal, type Json } from "./render.ts";
import { fromSlack } from "./text.ts";

/** What Slack tells us, turned into calls on the company. Signatures are checked before this. */

export interface SlackUser {
  id: string;
  team_id?: string;
  name?: string;
  deleted?: boolean;
  is_bot?: boolean;
  is_app_user?: boolean;
  is_restricted?: boolean;
  is_ultra_restricted?: boolean;
  is_stranger?: boolean;
  tz?: string;
  profile?: { real_name?: string; display_name?: string; title?: string; status_text?: string; status_emoji?: string; status_expiration?: number };
}

interface MessageEvent {
  type: "message";
  subtype?: string;
  channel: string;
  channel_type?: string;
  user?: string;
  bot_id?: string;
  text?: string;
  ts: string;
  thread_ts?: string;
  files?: unknown[];
  message?: { user?: string; bot_id?: string; text?: string; ts: string };
  previous_message?: { user?: string; bot_id?: string; ts: string };
  deleted_ts?: string;
}

export type SlackEvent =
  | MessageEvent
  | { type: "app_home_opened"; user: string; tab?: string }
  | { type: "user_change" | "team_join"; user: SlackUser }
  | { type: "app_uninstalled" }
  | { type: "tokens_revoked"; tokens?: { bot?: string[] } };

/** A status only counts as "away" if it says so and says when it ends. */
export function awayUntil(profile: SlackUser["profile"]): number | undefined {
  const until = (profile?.status_expiration ?? 0) * 1000;
  if (!until) return undefined;
  const away = /palm_tree|beach|airplane|desert_island|face_with_thermometer|baby_bottle|no_entry/.test(profile?.status_emoji ?? "") ||
    /\b(away|vacation|holiday|ooo|out of (the )?office|on leave|parental|sick|off today|pto|back (on|in|next))\b/i.test(profile?.status_text ?? "");
  return away ? until : undefined;
}

export function toMember(user: SlackUser, teamId: string): Member {
  const bot = !!user.is_bot || !!user.is_app_user || user.id === "USLACKBOT";
  const outsider = !!user.is_stranger || (user.team_id !== undefined && user.team_id !== teamId);
  const guest = !!user.is_restricted || !!user.is_ultra_restricted;
  return {
    id: user.id,
    name: user.profile?.real_name || user.profile?.display_name || user.name || user.id,
    title: user.profile?.title ?? "",
    tz: user.tz ?? "UTC",
    canBeAsked: !bot && !outsider && !guest && !user.deleted,
    gone: !!user.deleted,
    awayUntil: awayUntil(user.profile),
  };
}

export function handleEvent(company: Company, eventId: string, event: SlackEvent): void {
  // After an uninstall or a wipe, nothing Slack sends may start a new record.
  if (company.status !== "active" && company.status !== "off") return;
  if (!company.firstTime(eventId)) return;
  const teamId = company.company?.teamId ?? "";
  switch (event.type) {
    case "message":
      return handleMessage(company, event);
    case "app_home_opened":
      if (event.tab === undefined || event.tab === "home") company.queueHome(event.user);
      return;
    case "user_change":
    case "team_join":
      return company.saveMember(toMember(event.user, teamId));
    case "app_uninstalled":
      return company.uninstall();
    case "tokens_revoked":
      if (event.tokens?.bot?.length) company.uninstall();
      return;
  }
}

function handleMessage(company: Company, m: MessageEvent): void {
  // Direct messages with the bot, and nothing else, whatever we get sent.
  if (m.channel_type !== "im") return;
  const read = (text: string) => fromSlack(text, (id) => company.person(id)?.name);
  if (m.subtype === "message_changed") {
    if (m.message?.user && !m.message.bot_id) company.replyChanged(m.message.user, m.channel, m.message.ts, read(m.message.text ?? ""));
    return;
  }
  if (m.subtype === "message_deleted") {
    if (m.previous_message?.user && m.deleted_ts) company.replyChanged(m.previous_message.user, m.channel, m.deleted_ts, null);
    return;
  }
  if (!m.user || m.bot_id || (m.subtype && m.subtype !== "file_share" && m.subtype !== "thread_broadcast")) return;
  company.personSaid(m.user, { ts: m.ts, threadTs: m.thread_ts, channel: m.channel, text: read(m.text ?? ""), hasFiles: !!m.files?.length });
}

export interface Interaction {
  type: string;
  user: { id: string };
  trigger_id?: string;
  actions?: { action_id: string; value?: string }[];
  view?: { callback_id: string; private_metadata: string; state: { values: Record<string, Record<string, { value?: string | null; selected_user?: string | null; selected_options?: { value: string }[] }>> } };
}

/** `open` is a modal to show. `respond` is the body to answer Slack with. */
export interface InteractionResult {
  open?: Json;
  respond?: Json;
}

export function handleInteraction(company: Company, payload: Interaction): InteractionResult {
  if (company.status !== "active") return {};
  if (payload.type === "block_actions") {
    const action = payload.actions?.[0];
    return action ? handleButton(company, payload.user.id, action.action_id, action.value ?? "") : {};
  }
  if (payload.type === "view_submission" && payload.view) return handleSubmit(company, payload.user.id, payload.view);
  return {};
}

function handleButton(company: Company, user: string, action: string, ref: string): InteractionResult {
  switch (action) {
    case "q_reply":
    case "q_not_me":
    case "q_other": {
      const ask = company.ask(ref);
      // An old button, or someone else's.
      if (!ask || !company.canAnswer(user, ref)) return {};
      if (action === "q_reply") return { open: replyModal(ref, splitQuestion(ask.message).question) };
      return { open: action === "q_not_me" ? notMeModal(ref) : otherModal(ref) };
    }
    case "reuse_yes":
    case "reuse_no":
      company.answerReuse(user, ref, action === "reuse_yes");
      return {};
    case "ans_edit": {
      const answer = company.answer(ref);
      return answer && answer.person === user ? { open: editModal(answer) } : {};
    }
    case "ans_share":
    case "ans_private":
      company.setShared(user, ref, action === "ans_share");
      return {};
    case "ans_delete":
      company.deleteAnswer(user, ref);
      return {};
    case "me_pause":
    case "me_resume":
      company.pause(user, action === "me_pause");
      return {};
    case "me_opt_out":
    case "me_opt_in":
      company.optOut(user, action === "me_opt_out");
      return {};
    case "me_sign_out":
      company.signOutEverywhere(user);
      return {};
    default:
      return {};
  }
}

function handleSubmit(company: Company, user: string, view: NonNullable<Interaction["view"]>): InteractionResult {
  const id = view.private_metadata;
  const field = (block: string) => view.state.values[block]?.["v"];
  const error = (block: string, text: string): InteractionResult => ({ respond: { response_action: "errors", errors: { [block]: text } } });
  const closed = "This question's already been dealt with.";
  const secret = "That looks like a password, key, code or card number, so I can't pass it on or save it. Tell them in person instead.";
  switch (view.callback_id) {
    case "reply": {
      const text = field("answer")?.value?.trim() ?? "";
      if (!text) {
        if (!field("dunno")?.selected_options?.length) return error("answer", "Type an answer, or tick “I don't know”.");
        return company.decline(user, id, "dont_know") ? {} : error("answer", closed);
      }
      const result = company.reply(user, id, { ts: `modal-${company.newId()}`, text }, { quietly: true });
      return result === "ok" ? {} : error("answer", result === "secret" ? secret : closed);
    }
    case "not_me": {
      const to = field("who")?.selected_user;
      if (!to) return company.decline(user, id, "not_me") ? {} : error("who", closed);
      const problem = company.passOn(user, id, to);
      return problem ? error("who", problem) : {};
    }
    case "other": {
      const to = field("who")?.selected_user;
      if (!to) return error("who", "Pick someone.");
      const problem = company.passOn(user, id, to);
      return problem ? error("who", problem) : {};
    }
    case "edit": {
      const result = company.editAnswer(user, id, field("answer")?.value ?? "");
      return result === "ok" ? {} : error("answer", result === "secret" ? secret : "That answer isn't there any more.");
    }
    default:
      return {};
  }
}
