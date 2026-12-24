/**
 * An inbox search finds a chat by what was said in it, not only by its name and last message
 * (the owner, 2026-10-28: "输入某些字，聊天记录有聊到的也能被筛选出来"). What is typed and what was written are the same words
 * whatever the keyboard made of them (2026-12-25): an iPhone's curly ’ and a computer's ', WhatsApp's *bold* _italic_
 * ~struck~ marks, hidden characters, and a line break where a space is typed.
 */
import type { CrmCustomer } from "@/lib/member/crm-data";

type Msg = CrmCustomer["messages"][number];

/** What may stand between two letters without parting the word: WhatsApp's marks and characters nobody sees. */
const UNSEEN = "[*_~\\u200b-\\u200f\\u2060\\ufeff]";
let last: { q: string; re: RegExp | null } = { q: "", re: null };
/** The typed text as it is looked for; null when nothing is typed. The last one is kept — a search asks every message for it. */
function finder(typed: string): RegExp | null {
  if (typed === last.q) return last.re;
  const letters = [...typed.replace(new RegExp(UNSEEN, "g"), "").replace(/\s+/g, " ").trim()].map(ch => (ch === " " ? "\\s+" : "'‘’".includes(ch) ? "['‘’]" : "\"“”".includes(ch) ? "[\"“”]" : ch.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&")));
  last = { q: typed, re: letters.length ? new RegExp(letters.join(`${UNSEEN}*`), "iu") : null };
  return last.re;
}

/** Does this text hold the words typed? */
export const holds = (text: string | null | undefined, q: string): boolean => !!text && !!finder(q)?.test(text);

/** What a message says in the chat: its words, and a document's name. */
function wordsOf(m: Msg): string {
  const file = m.media?.kind === "file" ? m.media.name ?? "" : "";
  return file && file !== m.text ? [`📄 ${file}`, m.text].filter(Boolean).join(" · ") : m.text;
}

/** The newest message of the chat that holds the words typed, else null. */
export function saidInChat(c: Pick<CrmCustomer, "messages">, q: string): Msg | null {
  if (!finder(q)) return null;
  for (let i = c.messages.length - 1; i >= 0; i--) if (holds(wordsOf(c.messages[i]), q)) return c.messages[i];
  return null;
}

/**
 * The row's line for a chat found by what was said: that message round the words ("You: …" when it is ours). Null keeps the
 * last message there: nothing typed, nothing said, or a name that already says why the row is in the list.
 */
export function foundLine(c: Pick<CrmCustomer, "name" | "messages">, q: string): string | null {
  const m = holds(c.name, q) ? null : saidInChat(c, q);
  return m ? `${m.from === "me" ? "You: " : ""}${snippetAround(wordsOf(m), q)}` : null;
}

/** A message cut round the words found, for one line of a row — the words near its start, since a row shows only its first part. */
export function snippetAround(text: string, q: string, room = 80): string {
  const flat = text.replace(/\*([^*\n]+)\*/g, "$1").replace(/\s+/g, " ").trim(), m = finder(q)?.exec(flat);
  if (!m) return flat;
  const from = Math.max(0, m.index - Math.min(12, Math.max(0, Math.floor((room - m[0].length) / 2)))), to = Math.max(from + room, m.index + m[0].length);
  // Never half an emoji at either cut.
  return `${from > 0 ? "…" : ""}${flat.slice(from, to).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, "")}${to < flat.length ? "…" : ""}`;
}
