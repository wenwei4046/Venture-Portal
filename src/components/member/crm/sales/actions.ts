/**
 * Everything the salesperson CRM changes. Live: each is a database function
 * (or a send through Meta) under the member's own session, saved FIRST — the
 * screen changes only once it said yes, and says why when it did not. Demo
 * (/member/preview): the same changes, kept on the page.
 */
import type { Dispatch, SetStateAction } from "react";
import {
  crmWrite, fetchCrmTemplates, reactToMessage, forwardCrmMessage, sendCrmMedia, sendCrmMessage, sendCrmTemplate, type CrmWrite,
} from "@/app/(member)/member/crm-actions";
import type { CrmAutoReplySet, CrmCard, CrmChatMessage, CrmData, CrmLabel, CrmPrefs, CrmQuickReply, CrmVisit } from "@/lib/member/crm-data";
import { DEFAULT_APPT_TYPES, apptValues, virtualRoom, visitFromRow, type ApptType, type CrmVisitRow } from "@/lib/member/crm-data";
import type { WaTemplate } from "@/lib/whatsapp/send";
import type { CrmLostReason } from "@/lib/member/crm";
import { templateTail } from "@/lib/whatsapp/template-import";
import { createClient } from "@/lib/supabase/client";
import { BRAND_WHATSAPP, type SourceBrand } from "@/lib/member/crm-source";
import { withMapLinks } from "@/lib/member/crm-maps";
import { mediaKindOf, mediaLimit, mediaPath } from "@/lib/member/crm-media";
import { rememberLocalMedia } from "../shared/pending";
import { keepSent } from "../shared/media-cache";
import { isPrepared, prepareImage } from "../shared/image-prep";
import { fitVideo, fitVoice, VIDEO_PICK_MAX } from "../shared/video-fit";
import { dayLabel, timeLabel, windowShut } from "./vm/common";
import { askInvite, type AskKind } from "../shared/won-files";

export interface SalesActions {
  openChat(customerId: string): void;
  /** One's own chat's messages read (crm_mark_read) — from Mine, Team or the desktop, once its newest is on screen (shared/seen.ts). Anybody else's: nothing. */
  readChat(customerId: string): void;
  /** A TL / STL (2026-10-14), or a TA (2026-10-23), gives a customer to one of their own people (crm_assign_member). */
  assignMember(customerId: string, staffId: string): Promise<boolean>;
  send(customerId: string, text: string, replyTo?: string | null): Promise<boolean>;
  react(messageId: string, emoji: string): Promise<void>;
  hideMessage(messageId: string): Promise<void>;
  /** Star or unstar a message — one's own (mig 20261014060000). */
  star(messageId: string, on: boolean): Promise<void>;
  setPref(customerId: string, p: Partial<CrmPrefs>): Promise<void>;
  saveLabels(labels: { id?: string | null; name: string; color: string }[]): Promise<CrmLabel[] | null>;
  setLabel(customerId: string, labelId: string, on: boolean): Promise<void>;
  /** `extra`: answers to the questions the Control panel added to Customer info (CRM Desktop rev 1, B5); null clears one. */
  saveDetails(customerId: string, f: { name: string; phone: string; type: string; size: string; loc: string; req: string; budget: string; extra?: Record<string, string | null> }): Promise<boolean>;
  /** Whether the customer is sent the visit card (the owner, 2026-11-19: a sale closed on the phone needs none): left out, the
   * screen asks once Book is pressed (shared/won-files › askInvite); the question closed books nothing. */
  book(customerId: string, roomId: string, start: string, notify?: boolean): Promise<boolean>;
  /** A change and a cancellation ask the same way (the owner, 2026-12-21); the question closed changes nothing. */
  moveVisit(visitId: string, roomId: string, start: string, notify?: boolean): Promise<boolean>;
  /** An appointment online or elsewhere (the owner, 2026-10-24): booked, or a visit changed to one. */
  bookCustom(customerId: string, f: CustomVisit, notify?: boolean): Promise<boolean>;
  moveCustom(visitId: string, f: CustomVisit, notify?: boolean): Promise<boolean>;
  cancelVisit(visitId: string, notify?: boolean): Promise<boolean>;
  outcome(visitId: string, came: boolean, outcome: "follow_up" | "won" | "lost" | "rebooked", extra?: { amount?: number; reason?: string; note?: string }): Promise<boolean>;
  remind(visitId: string): Promise<boolean>;
  /** The unit’s key handed over with a photo (the owner, 2026-10-28; mig 20261028130000): "out" collected before the visit,
   * "back" returned after it. The photo goes upright and smaller into crm-media under the customer’s folder, then crm_set_key_photo. */
  keyPhoto(visitId: string, kind: "out" | "back", file: File): Promise<boolean>;
  /** A key photo’s address to look at it: a link signed for an hour (the demo keeps the phone’s own copy). */
  keyPhotoUrl(path: string): Promise<string | null>;
  /** Won's quotation and bank slip (the owner, 2026-11-19; mig 20261119230000): both into crm-media under the customer's
   * folder, then crm_set_won_files — before `outcome(…, "won")`, which refuses Won without them. */
  wonFiles(visitId: string, quote: File, slip: File): Promise<boolean>;
  /** Contacts' + (the owner, 2026-11-30: "业务可以自行加一个名单进来，mark 开单"): a customer added by hand — the desktop's
   * Add customer (crm_add_contact, given to oneself) — and, with `won`, marked Won at once the way a sale closed on the phone
   * is: a Phone appointment now, not announced (crm_book_typed), its quotation and bank slip (crm_set_won_files), then Won with
   * its amount (crm_visit_outcome). No write of its own. `resume` carries what an earlier try already did, so a retry after a
   * failed step neither books twice nor adds twice. */
  addCustomer(name: string, phone: string, won?: AddWon | null, resume?: AddResume | null): Promise<AddResult>;
  /** A customer's status set straight (crm_set_status — Follow up, Lost with its reason, back to New): the Add customer
   * sheet's Status (the owner, 2026-12-09: "won 那边改成status (New, Follow Up, won ,lost)"). Won goes through addCustomer. */
  setStatus(customerId: string, status: "new" | "follow_up" | "lost", lost?: { reason: CrmLostReason; note?: string } | null): Promise<boolean>;
  saveQuickReplies(items: { shortcut: string; message: string }[]): Promise<void>;
  /** Profile › Quick replies: typed in place, saved a moment after the last keystroke (a half-typed row is kept on screen, not saved). */
  editQuickReplies(items: CrmQuickReply[]): void;
  /** An auto-reply's picture: uploaded to the person's own folder; returns its public link. */
  uploadAutoReplyImage(file: File): Promise<string | null>;
  saveAutoReplies(set: CrmAutoReplySet): void;
  /** Mark notifications read: these ids, or (all) everything up to now — invitations stay until answered. */
  readNotifs(keys: string[], all?: boolean): void;
  /** The chat composer's Recents (mig 20261014251500): kept on the server a moment after the last emoji picked. */
  saveRecentEmoji(list: string[]): void;
  /** One's own screen choice on the server (crm_save_ui_pref, mig 20261110120000), as the desktop's saveUiPref: the marketing fee. */
  saveUiPref(key: "mktFee", value: unknown): void;
  invite(kind: "share" | "move", customerId: string, to: string): Promise<boolean>;
  answerInvite(inviteId: string, accept: boolean): Promise<void>;
  /** The templates switched on — `customerId`'s sub-department's (IR's, DC's …; mig 20261124210000). */
  loadTemplates(customerId?: string): Promise<WaTemplate[] | null>;
  sendTemplate(customerId: string, t: WaTemplate, params: string[]): Promise<boolean>;
  sendMedia(customerId: string, file: File, caption: string): Promise<boolean>;
  /** Forward a message to another customer (the message menu, 2026-10-14). */
  forward(messageId: string, toCustomerId: string): Promise<boolean>;
  slotCounts(roomId: string, from: Date, to: Date): Promise<Record<string, number>>;
  /** Say something on screen (the design's dark toast). */
  toast(text: string): void;
}

interface Deps {
  live: boolean;
  me: string;
  data: () => CrmData;
  setData: Dispatch<SetStateAction<CrmData>>;
  toast: (text: string) => void;
  /** The Revenue app's view's brands (CrmApp's `view`): Add customer keeps a customer on that brand's WhatsApp number. */
  viewBrands?: () => SourceBrand[] | null;
}

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/** The words a visit card sends the customer (the chat draws them as the card), with the way there. */
/** An appointment online or somewhere else: its kind, start (ISO), meeting link, place and the salesperson's remarks. */
/** An appointment of one of the Control panel's types (mig 20261025040000): the type, its start (ISO) and what was typed. */
export interface CustomVisit { type: ApptType; start: string; answers: Record<string, string> }

/** Contacts' + › Won: the sale's amount and its two files, as a visit's Won asks. */
export interface AddWon { amount: number; quote: File; slip: File }
/** What a try of addCustomer got done: the customer, and the Phone appointment booked for the Won. */
export interface AddResume { id?: string; visitId?: string }
/** `id`: the customer (added, or the one already on that phone); `won`: marked Won; `resume`: carried into the next try. */
export type AddResult = { id: string | null; won: boolean; resume: AddResume };

/** The appointment type a sale closed by hand is booked as: Phone (the owner's own reason for it, 2026-11-19 — "有些是业务直接
 * 打电话过去就 close sell 的了"), while it is on and asks nothing that must be filled in. */
export function wonApptType(types: ApptType[] | undefined): ApptType | null {
  const t = (types ?? DEFAULT_APPT_TYPES).find(x => x.id === "phone" && x.on);
  return t && !t.fields.some(f => f.required) ? t : null;
}

/** The WhatsApp number of the view one adds a customer in (2026-12-10 — PETER added a customer in IR's view right after a
 * DC lead came in, and it went onto DC's number, out of IR's list): a view of one brand, that brand's; else none, and
 * crm_add_contact_on keeps its old pick. */
export function viewAccount(brands: SourceBrand[] | null | undefined): string | null {
  return brands && brands.length === 1 ? BRAND_WHATSAPP[brands[0]] : null;
}

/** The WhatsApp number crm_add_contact_on keeps a customer added by hand on: the view's brand's (viewAccount); without
 * one, the newest WhatsApp customer's (a number id); with none on screen, The Conts' (IR's) number. */
export function addedAccount(customers: Pick<CrmData["customers"][number], "channel" | "accountId" | "createdAt">[], brands?: SourceBrand[] | null): string {
  const own = viewAccount(brands);
  if (own) return own;
  let best: { at: string; acc: string } | null = null;
  for (const c of customers) if (c.channel === "whatsapp" && c.accountId && /^\d+$/.test(c.accountId) && (!best || c.createdAt > best.at)) best = { at: c.createdAt, acc: c.accountId };
  return best?.acc ?? BRAND_WHATSAPP.conts;
}

/** A typed phone as crm_add_contact keeps it: digits, a leading 0 read as Malaysia's 60, with its +. */
export function addedPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return `+${d.startsWith("0") ? `6${d}` : d}`;
}

/** A visit's card: its room's name and address, and an online / elsewhere one's kind and link. */
export function visitCard(kind: CrmCard["kind"], v: Pick<CrmVisit, "start" | "kind" | "link">, rm: { name: string; address: string } | undefined): CrmCard {
  return { kind, start: v.start, room: rm?.name ?? "", addr: rm?.address ?? "", ...(v.kind ? { mode: v.kind } : {}), ...(v.link ? { link: v.link } : {}) };
}

export function cardText(card: CrmCard): string {
  return withMapLinks(cardWords(card), card);
}
function cardWords(card: CrmCard): string {
  const d = new Date(card.start), when = `${dayLabel(d)}, ${timeLabel(d)}`;
  const what = card.mode === "online" ? "online meeting" : card.mode === "other" ? "appointment" : "showroom visit";
  const where = card.mode === "online" ? (card.link ? `Online meeting\n${card.link}` : "Online meeting") : card.addr && card.addr !== card.room ? `${card.room}\n${card.addr}` : card.room;
  return card.kind === "Cancelled" ? `Your ${what} on ${when}${card.mode === "online" ? "" : ` at ${card.room}`} is cancelled. Reply here to book another time.`
    : card.kind === "Reminder" ? `Reminder: your ${what} is on ${when}.\n${where}`
      : card.kind === "Updated" ? `Your ${what} is changed to ${when}.\n${where}`
        : `Your ${what} is confirmed for ${when}.\n${where}`;
}

export function makeSalesActions({ live, me, data, setData, toast, viewBrands }: Deps): SalesActions {
  const write = async (name: CrmWrite, args: Record<string, unknown>): Promise<{ ok: true; data: unknown } | { ok: false }> => {
    if (!live) return { ok: true, data: null };
    const r = await crmWrite(name, args);
    if (!r.ok) { toast(r.error); return { ok: false }; }
    return r;
  };
  const patchCustomer = (id: string, f: (c: CrmData["customers"][number]) => CrmData["customers"][number]) =>
    setData(d => ({ ...d, customers: d.customers.map(c => (c.id === id ? f(c) : c)) }));
  // A reply from anyone clears the chat's unread (crm_record_out, user 2026-10-09: 谁回复都清零).
  const addMessage = (customerId: string, m: CrmChatMessage) => patchCustomer(customerId, c => ({ ...c, messages: [...c.messages, m], status: c.status === "new" ? "follow_up" : c.status, unread: m.from === "me" ? 0 : c.unread }));
  // Sending shows at once (user 2026-10-13: a message took seconds to appear): a "sending" copy goes into the chat, the
  // real one takes its place when it went and was kept, or it leaves again and the caller says why. One chat's sends go
  // one after another, in the order tapped.
  const swapMessage = (customerId: string, tempId: string, m: CrmChatMessage | null) =>
    patchCustomer(customerId, c => ({ ...c, messages: m ? c.messages.map(x => (x.id === tempId ? m : x)) : c.messages.filter(x => x.id !== tempId) }));
  const queues = new Map<string, Promise<unknown>>();
  const inTurn = <T,>(customerId: string, run: () => Promise<T>): Promise<T> => {
    const next = (queues.get(customerId) ?? Promise.resolve()).catch(() => undefined).then(run);
    queues.set(customerId, next);
    return next;
  };
  const room = (id: string) => data().rooms.find(r => r.id === id);
  const visit = (id: string) => data().visits.find(v => v.id === id);
  const askVisit = (id: string, kind: AskKind) => askInvite(data().customers.find(x => x.id === visit(id)?.customerId)?.name ?? "", kind);
  const setVisit = (id: string, f: (v: CrmVisit) => CrmVisit) => setData(d => ({ ...d, visits: d.visits.map(v => (v.id === id ? f(v) : v)) }));
  /** Won's quotation and bank slip into crm-media under the customer's folder, then crm_set_won_files on the visit — what the
   * files become on screen, or null (and why, said) when either did not go. */
  const putWonFiles = async (visitId: string, customerId: string, quote: File, slip: File): Promise<NonNullable<CrmVisit["wonFiles"]> | null> => {
    if (!live) {
      const own = (f: File) => ({ path: typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(f) : "demo", name: f.name });
      return { quote: own(quote), slip: own(slip) };
    }
    const up = async (f: File, fallback: string) => {
      if (f.size > 25 * 1024 * 1024) { toast(`${f.name} is over 25 MB.`); return null; }
      const file = f.type.startsWith("image/") && f.type !== "image/gif" ? await prepareImage(f, false) : f;
      const mime = (file.type || "application/octet-stream").split(";")[0];
      const path = mediaPath(customerId, file.name || fallback, mime);
      const r = await createClient().storage.from("crm-media").upload(path, file, { contentType: mime, upsert: false });
      if (r.error) { toast(`${f.name || fallback} could not be uploaded. Check the connection and try again.`); return null; }
      return path;
    };
    const [q, s] = await Promise.all([up(quote, "quotation"), up(slip, "bank-slip")]);
    if (!q || !s) return null;
    const r = await write("crm_set_won_files", { p_appointment: visitId, p_quote_path: q, p_quote_name: quote.name, p_slip_path: s, p_slip_name: slip.name });
    if (!r.ok) return null;
    return { quote: { path: q, name: quote.name }, slip: { path: s, name: slip.name } };
  };
  // Only the owner reads a chat (crm_mark_read clears it for its owner alone): an upline looking at a downline's chat on
  // the Team side leaves it unread for them (the owner, 2026-10-17: "Team 那边，我点进去任意的 chat 都不应该标记为已读").
  const readChat = (customerId: string) => {
    const c = data().customers.find(x => x.id === customerId);
    if (!c || c.assignedTo !== me || c.unread === 0) return;
    patchCustomer(customerId, x => ({ ...x, unread: 0 }));
    if (live) void crmWrite("crm_mark_read", { p_contact: customerId }); // nothing to undo if it fails
  };

  /** Send a card's words when the window allows; the card shows in the chat once it went. */
  async function sendCard(customerId: string, card: CrmCard): Promise<void> {
    const c = data().customers.find(x => x.id === customerId);
    if (!c) return;
    if (windowShut(c, new Date())) {
      toast(c.channel === "messenger"
        ? "Saved. Messenger's 7-day window is closed, so the customer was not told — call them."
        : "Saved. WhatsApp's 24-hour window is closed, so the customer was not told — send a template.");
      return;
    }
    if (!live) { addMessage(customerId, { id: uid(), from: "me", kind: "text", text: cardText(card), at: new Date().toISOString(), status: "sent", by: me, card }); return; }
    const r = await sendCrmMessage(customerId, cardText(card), { card });
    if (r.ok) addMessage(customerId, r.message);
    else toast(`Saved, but the customer was not told: ${r.error}`);
  }

  return {
    toast,
    async assignMember(customerId, staffId) {
      if (!(await write("crm_assign_member", { p_contact: customerId, p_member: staffId })).ok) return false;
      patchCustomer(customerId, c => ({ ...c, assignedTo: staffId }));
      return true;
    },
    openChat(customerId) {
      // Opening a chat this person marked unread takes the mark off (theirs alone).
      if (data().prefs[customerId]?.markedUnread) {
        setData(d => ({ ...d, prefs: { ...d.prefs, [customerId]: { ...d.prefs[customerId]!, markedUnread: false } } }));
        void write("crm_set_pref", { p_contact: customerId, p_pinned: null, p_muted: null, p_hidden: null, p_blocked: null, p_pinned_message: null, p_clear_pinned_message: false, p_marked_unread: false });
      }
      readChat(customerId);
    },
    readChat,
    async send(customerId, text, replyTo) {
      if (!live) { addMessage(customerId, { id: uid(), from: "me", kind: "text", text: text.trim(), at: new Date().toISOString(), status: "sent", by: me, ...(replyTo ? { replyTo } : {}) }); return true; }
      const tempId = `sending-${uid()}`;
      addMessage(customerId, { id: tempId, from: "me", kind: "text", text: text.trim(), at: new Date().toISOString(), status: "sending", by: me, ...(replyTo ? { replyTo } : {}) });
      const r = await inTurn(customerId, () => sendCrmMessage(customerId, text, { replyTo }));
      if (!r.ok) { swapMessage(customerId, tempId, null); toast(r.error); return false; }
      swapMessage(customerId, tempId, r.message);
      return true;
    },
    async react(messageId, emoji) {
      if (live) { const r = await reactToMessage(messageId, emoji); if (!r.ok) { toast(r.error); return; } }
      setData(d => ({ ...d, customers: d.customers.map(c => ({ ...c, messages: c.messages.map(m => (m.id === messageId ? { ...m, myReaction: emoji || undefined } : m)) })) }));
    },
    async star(messageId, on) {
      const toggle = (d: CrmData) => ({ ...d, starredMessages: on ? [...new Set([...(d.starredMessages ?? []), messageId])] : (d.starredMessages ?? []).filter(x => x !== messageId) });
      setData(toggle);
      if (!(await write("crm_star_message", { p_message: messageId, p_on: on })).ok) setData(d => ({ ...d, starredMessages: on ? (d.starredMessages ?? []).filter(x => x !== messageId) : [...(d.starredMessages ?? []), messageId] }));
      else toast(on ? "Starred" : "Unstarred");
    },
    async hideMessage(messageId) {
      if (!(await write("crm_hide_message", { p_message: messageId })).ok) return;
      setData(d => ({ ...d, hiddenMessages: [...d.hiddenMessages, messageId] }));
    },
    async setPref(customerId, p) {
      const args: Record<string, unknown> = { p_contact: customerId, p_pinned: p.pinned ?? null, p_muted: p.muted ?? null, p_hidden: p.hidden ?? null, p_blocked: p.blocked ?? null };
      // All eight names go, so PostgREST picks the eight-argument crm_set_pref (mig 20261014130000; null = unchanged).
      args.p_pinned_message = p.pinnedMessageId ?? null; args.p_clear_pinned_message = p.pinnedMessageId === null;
      args.p_marked_unread = p.markedUnread ?? null;
      if (!(await write("crm_set_pref", args)).ok) return;
      setData(d => ({ ...d, prefs: { ...d.prefs, [customerId]: { ...(d.prefs[customerId] ?? { pinned: false, muted: false, hidden: false, blocked: false, pinnedMessageId: null }), ...p } } }));
    },
    async saveLabels(labels) {
      const r = await write("crm_save_labels", { p_labels: labels.map(l => ({ ...(l.id ? { id: l.id } : {}), name: l.name, color: l.color })) });
      if (!r.ok) return null;
      const saved: CrmLabel[] = live ? (r.data as CrmLabel[]) : labels.map(l => ({ id: l.id ?? uid(), name: l.name, color: l.color }));
      setData(d => {
        const ids = new Set(saved.map(l => l.id));
        return { ...d, labels: saved, customerLabels: Object.fromEntries(Object.entries(d.customerLabels).map(([k, v]) => [k, v.filter(x => ids.has(x))])) };
      });
      return saved;
    },
    async setLabel(customerId, labelId, on) {
      if (!(await write("crm_set_label", { p_contact: customerId, p_label: labelId, p_on: on })).ok) return;
      setData(d => {
        const cur = d.customerLabels[customerId] ?? [];
        return { ...d, customerLabels: { ...d.customerLabels, [customerId]: on ? [...new Set([...cur, labelId])] : cur.filter(x => x !== labelId) } };
      });
    },
    async setStatus(customerId, status, lost) {
      const r = await write("crm_set_status", { p_contact: customerId, p_status: status, p_reason: status === "lost" ? lost?.reason ?? null : null, p_note: status === "lost" ? lost?.note ?? null : null });
      if (!r.ok) return false;
      patchCustomer(customerId, c => ({ ...c, status, lost: status === "lost" && lost ? { reason: lost.reason, ...(lost.reason === "other" && lost.note ? { note: lost.note } : {}) } : undefined }));
      return true;
    },
    async saveDetails(customerId, f) {
      // With answers to the form's own questions, the nine-argument function (mig 20261013100000); else the eight as before.
      if (!(await write("crm_save_details", { p_contact: customerId, p_name: f.name, p_phone: f.phone, p_type: f.type, p_size: f.size, p_location: f.loc, p_requirement: f.req, p_budget: f.budget, ...(f.extra ? { p_extra: f.extra } : {}) })).ok) return false;
      const merged = (old: Record<string, string> | undefined) => {
        if (!f.extra) return old;
        const next: Record<string, string> = { ...(old ?? {}) };
        for (const [k, v] of Object.entries(f.extra)) { if (v == null || v === "") delete next[k]; else next[k] = v; }
        return next;
      };
      patchCustomer(customerId, c => ({ ...c, name: f.name.trim(), phone: f.phone.trim() || c.phone, details: { type: f.type, size: f.size, loc: f.loc.trim(), req: f.req.trim(), budget: f.budget.trim() }, extra: merged(c.extra) }));
      return true;
    },
    async book(customerId, roomId, start, notify) {
      const send = notify ?? (await askInvite(data().customers.find(x => x.id === customerId)?.name ?? ""));
      if (send === null) return false;
      const r = await write("crm_book", { p_contact: customerId, p_showroom: roomId, p_start: start, p_minutes: 60 });
      if (!r.ok) return false;
      const saved = r.data as { id: string } | null;
      setData(d => ({ ...d, visits: [...d.visits, { id: saved?.id ?? uid(), customerId, showroomId: roomId, start, minutes: 60, state: "booked", outcome: null, remindedAt: null }] }));
      patchCustomer(customerId, c => ({ ...c, status: "appointment", lost: undefined, previous: undefined }));
      const rm = room(roomId);
      if (send) await sendCard(customerId, { kind: "Confirmed", start, room: rm?.name ?? "", addr: rm?.address ?? "" });
      else toast("Booked · the customer was not sent the invitation");
      return true;
    },
    async bookCustom(customerId, f, notify) {
      const send = notify ?? (await askInvite(data().customers.find(x => x.id === customerId)?.name ?? ""));
      if (send === null) return false;
      const r = await write("crm_book_typed", { p_contact: customerId, p_type: f.type.id, p_start: f.start, p_answers: f.answers, p_minutes: 60 });
      if (!r.ok) return false;
      // The database's own row when there is one; else (the demo) worked out here as the database would.
      const row = r.data as CrmVisitRow | null, val = apptValues(f.type, f.answers);
      const v: CrmVisit = row?.id ? visitFromRow(row) : { id: uid(), customerId, showroomId: "", start: f.start, minutes: 60, state: "booked", outcome: null, remindedAt: null,
        kind: val.kind, typeId: f.type.id, label: val.name, answers: f.answers, ...(val.link ? { link: val.link } : {}), ...(val.place ? { place: val.place } : {}), ...(val.remarks ? { remarks: val.remarks } : {}) };
      const vr = virtualRoom(v);
      setData(d => ({ ...d, visits: [...d.visits, { ...v, showroomId: vr.id }], rooms: [...d.rooms, vr] }));
      patchCustomer(customerId, c => ({ ...c, status: "appointment", lost: undefined, previous: undefined }));
      if (send) await sendCard(customerId, visitCard("Confirmed", v, vr));
      else toast("Booked · the customer was not sent the invitation");
      return true;
    },
    async moveCustom(visitId, f, notify) {
      const send = notify ?? (await askVisit(visitId, "move"));
      if (send === null) return false;
      const r = await write("crm_move_typed", { p_appointment: visitId, p_type: f.type.id, p_start: f.start, p_answers: f.answers });
      if (!r.ok) return false;
      const old = visit(visitId);
      if (!old) return true;
      const row = r.data as CrmVisitRow | null, val = apptValues(f.type, f.answers);
      const v: CrmVisit = row?.id ? visitFromRow(row) : { ...old, start: f.start, kind: val.kind, typeId: f.type.id, label: val.name, answers: f.answers, link: val.link, place: val.place, remarks: val.remarks };
      const vr = virtualRoom(v);
      setData(d => ({ ...d, visits: d.visits.map(x => (x.id === visitId ? { ...v, showroomId: vr.id } : x)), rooms: [...d.rooms.filter(r => r.id !== vr.id), vr] }));
      if (send) await sendCard(old.customerId, visitCard("Updated", v, vr));
      else toast("Changed · the customer was not told");
      return true;
    },
    async moveVisit(visitId, roomId, start, notify) {
      const send = notify ?? (await askVisit(visitId, "move"));
      if (send === null) return false;
      if (!(await write("crm_move_appointment", { p_appointment: visitId, p_start: start, p_showroom: roomId })).ok) return false;
      const v = visit(visitId);
      setVisit(visitId, x => ({ ...x, start, showroomId: roomId, kind: undefined, link: undefined, place: undefined }));
      const rm = room(roomId);
      if (!send) toast("Changed · the customer was not told");
      else if (v) await sendCard(v.customerId, { kind: "Updated", start, room: rm?.name ?? "", addr: rm?.address ?? "" });
      return true;
    },
    async cancelVisit(visitId, notify) {
      const send = notify ?? (await askVisit(visitId, "cancel"));
      if (send === null) return false;
      if (!(await write("crm_set_appointment_state", { p_appointment: visitId, p_state: "cancelled" })).ok) return false;
      const v = visit(visitId);
      setVisit(visitId, x => ({ ...x, state: "cancelled" }));
      if (v) {
        const stillBooked = data().visits.some(x => x.customerId === v.customerId && x.id !== visitId && x.state === "booked");
        if (!stillBooked) patchCustomer(v.customerId, c => (c.status === "appointment" ? { ...c, status: "follow_up" } : c));
        const rm = room(v.showroomId);
        if (send) await sendCard(v.customerId, visitCard("Cancelled", v, rm));
        else toast("Cancelled · the customer was not told");
      }
      return true;
    },
    async outcome(visitId, came, outcome, extra = {}) {
      const v = visit(visitId);
      if (!v) return false;
      if (!(await write("crm_visit_outcome", { p_appointment: visitId, p_came: came, p_outcome: outcome, p_amount: extra.amount ?? null, p_reason: extra.reason ?? null, p_note: extra.note ?? null })).ok) return false;
      setVisit(visitId, x => ({ ...x, state: came ? "attended" : "no_show", outcome }));
      if (outcome !== "rebooked") patchCustomer(v.customerId, c => ({
        ...c,
        status: outcome === "won" ? "won" : outcome === "lost" ? "lost" : "follow_up",
        wonAmount: outcome === "won" ? extra.amount ?? null : c.wonAmount,
        lost: outcome === "lost" && extra.reason ? { reason: extra.reason as NonNullable<typeof c.lost>["reason"], ...(extra.note ? { note: extra.note } : {}) } : undefined,
      }));
      if (!live && (outcome === "won" || outcome === "lost")) setData(d => ({ ...d, events: [{ id: Date.now(), kind: outcome, customerId: v.customerId, actor: me, owner: me, data: outcome === "won" ? { amount: extra.amount } : { reason: extra.reason }, at: new Date().toISOString() }, ...d.events] }));
      return true;
    },
    async keyPhoto(visitId, kind, file) {
      const v = visit(visitId);
      if (!v) return false;
      if (!file.type.startsWith("image/")) { toast("Choose a photo of the key."); return false; }
      if (!live) {
        const at = new Date().toISOString(), path = typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "demo";
        setVisit(visitId, x => ({ ...x, [kind === "out" ? "keyOut" : "keyBack"]: { path, at, by: me } }));
        return true;
      }
      const photo = file.type === "image/gif" ? file : await prepareImage(file, false);
      const mime = (photo.type || "image/jpeg").split(";")[0];
      const path = mediaPath(v.customerId, photo.name || "key.jpg", mime);
      const up = await createClient().storage.from("crm-media").upload(path, photo, { contentType: mime, upsert: false });
      if (up.error) { toast("The photo could not be uploaded. Check the connection and try again."); return false; }
      const r = await write("crm_set_key_photo", { p_appointment: visitId, p_kind: kind, p_path: path });
      if (!r.ok) return false;
      const row = r.data as { key_out_at?: string | null; key_back_at?: string | null } | null, at = (kind === "out" ? row?.key_out_at : row?.key_back_at) ?? new Date().toISOString();
      setVisit(visitId, x => ({ ...x, [kind === "out" ? "keyOut" : "keyBack"]: { path, at, by: me } }));
      return true;
    },
    async keyPhotoUrl(path) {
      if (!live || path.startsWith("blob:")) return path;
      const r = await createClient().storage.from("crm-media").createSignedUrl(path, 3600);
      if (r.error || !r.data?.signedUrl) { toast("The photo could not be opened."); return null; }
      return r.data.signedUrl;
    },
    async wonFiles(visitId, quote, slip) {
      const v = visit(visitId);
      if (!v) return false;
      const files = await putWonFiles(visitId, v.customerId, quote, slip);
      if (!files) return false;
      setVisit(visitId, x => ({ ...x, wonFiles: files }));
      return true;
    },
    async addCustomer(name, phone, won, resume) {
      const done: AddResume = { ...resume };
      const fail = (): AddResult => ({ id: done.id ?? null, won: false, resume: done });
      const nm = name.trim();
      if (!done.id) {
        const brands = viewBrands?.() ?? null;
        const r = await write("crm_add_contact_on", { p_name: nm, p_phone: phone, p_assign: null, p_account: viewAccount(brands) });
        if (!r.ok) return fail();
        const id = live ? String(r.data ?? "") : `demo-${uid()}`;
        if (!id) { toast("The customer could not be added. Try again."); return fail(); }
        done.id = id;
        // Shown at once; the next read (≤ 5 s) brings the row as the database keeps it. A phone already in the CRM answers
        // its own customer, which is left as it is.
        // Its number is the one crm_add_contact_on keeps it on — the view's brand's — so the view shows it.
        const at = new Date().toISOString(), accountId = addedAccount(data().customers, brands);
        setData(x => (x.customers.some(c => c.id === id) ? x : { ...x, customers: [{ id, name: nm, phone: addedPhone(phone), channel: "whatsapp", accountId, adId: null, ad: "", status: "new", wonAmount: null,
          assignedTo: me, teamId: null, lastCustomerAt: null, createdAt: at, assignedAt: at, assignedBy: me, unread: 0, details: { type: "", size: "", loc: "", req: "", budget: "" }, detailsSaved: false, messages: [] }, ...x.customers] }));
      }
      const id = done.id;
      if (!won) return { id, won: false, resume: done };
      if (!done.visitId) {
        const type = wonApptType(data().apptTypes);
        if (!type) { toast("Turn on the Phone appointment type (Settings) to mark a sale here."); return fail(); }
        const start = new Date().toISOString(), answers = { remarks: "Closed by phone · added from Contacts" };
        const r = await write("crm_book_typed", { p_contact: id, p_type: type.id, p_start: start, p_answers: answers, p_minutes: 60 });
        if (!r.ok) return fail();
        const row = r.data as CrmVisitRow | null, val = apptValues(type, answers);
        const v: CrmVisit = row?.id ? visitFromRow(row) : { id: uid(), customerId: id, showroomId: "", start, minutes: 60, state: "booked", outcome: null, remindedAt: null,
          kind: val.kind, typeId: type.id, label: val.name, answers, ...(val.remarks ? { remarks: val.remarks } : {}) };
        const vr = virtualRoom(v);
        setData(d => ({ ...d, visits: [...d.visits, { ...v, showroomId: vr.id }], rooms: [...d.rooms.filter(x => x.id !== vr.id), vr] }));
        done.visitId = v.id;
      }
      const visitId = done.visitId;
      const files = await putWonFiles(visitId, id, won.quote, won.slip);
      if (!files) return fail();
      const r = await write("crm_visit_outcome", { p_appointment: visitId, p_came: true, p_outcome: "won", p_amount: won.amount, p_reason: null, p_note: null });
      if (!r.ok) return fail();
      setVisit(visitId, x => ({ ...x, wonFiles: files, state: "attended", outcome: "won" }));
      patchCustomer(id, c => ({ ...c, status: "won", wonAmount: Math.round(won.amount * 100) / 100, lost: undefined, previous: undefined }));
      if (!live) setData(d => ({ ...d, events: [{ id: Date.now(), kind: "won", customerId: id, actor: me, owner: me, data: { amount: won.amount }, at: new Date().toISOString() }, ...d.events] }));
      return { id, won: true, resume: done };
    },
    async remind(visitId) {
      const v = visit(visitId);
      if (!v) return false;
      const rm = room(v.showroomId), c = data().customers.find(x => x.id === v.customerId);
      if (!c) return false;
      if (windowShut(c, new Date())) { toast(c.channel === "messenger" ? "Messenger's 7-day window is closed — call the customer." : "WhatsApp's 24-hour window is closed — send a template instead."); return false; }
      await sendCard(v.customerId, visitCard("Reminder", v, rm));
      if (live) await crmWrite("crm_mark_reminded", { p_appointment: visitId }).catch(() => null);
      setVisit(visitId, x => ({ ...x, remindedAt: new Date().toISOString() }));
      return true;
    },
    async saveQuickReplies(items) {
      const r = await write("crm_save_quick_replies", { p_items: items });
      if (!r.ok) return;
      const saved: CrmQuickReply[] = live ? (r.data as CrmQuickReply[]) : items.filter(i => i.shortcut.trim() && i.message.trim()).map(i => ({ id: uid(), ...i }));
      setData(d => ({ ...d, quickReplies: saved }));
    },
    editQuickReplies: (() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      return (items: CrmQuickReply[]) => {
        // The rest of the CRM (the chat's "/") sees only finished rows, as the database keeps them; the page keeps its draft.
        setData(d => ({ ...d, quickReplies: items.filter(i => i.shortcut.trim() && i.message.trim()) }));
        if (!live) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { void crmWrite("crm_save_quick_replies", { p_items: items.map(i => ({ shortcut: i.shortcut, message: i.message })) }).then(r => { if (!r.ok) toast(r.error); }); }, 700);
      };
    })(),
    async uploadAutoReplyImage(file) {
      if (!["image/jpeg", "image/png"].includes(file.type)) { toast("Choose a JPG or PNG picture."); return null; }
      if (file.size > 5 * 1024 * 1024) { toast("A picture can be up to 5 MB."); return null; }
      if (!live) return URL.createObjectURL(file);
      const supabase = createClient();
      const path = `${me}/${Date.now()}-${file.name.replace(/[^w.-]+/g, "_")}`;
      const { error } = await supabase.storage.from("crm-auto-reply").upload(path, file, { contentType: file.type, upsert: false });
      if (error) { toast("The picture could not be uploaded. Try again."); return null; }
      return supabase.storage.from("crm-auto-reply").getPublicUrl(path).data.publicUrl;
    },
    saveAutoReplies: (() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      return (set: CrmAutoReplySet) => {
        setData(d => ({ ...d, autoReplies: set }));
        if (!live) return;
        if (timer) clearTimeout(timer);
        // Saved a moment after the last keystroke.
        timer = setTimeout(() => { void crmWrite("crm_save_auto_replies", { p_settings: set }).then(r => { if (!r.ok) toast(r.error); }); }, 700);
      };
    })(),
    readNotifs(keys, all = false) {
      setData(d => ({ ...d, notifRead: all ? [] : [...new Set([...d.notifRead, ...keys])], notifsSeenAt: all ? new Date().toISOString() : d.notifsSeenAt }));
      if (live) void crmWrite("crm_read_notifs", { p_keys: keys, p_all: all });
    },
    saveUiPref: (() => {
      // A burst of typing is one write per key, as the desktop's (DeskScreens).
      const timers = new Map<string, ReturnType<typeof setTimeout>>();
      return (key: string, value: unknown) => {
        setData(d => ({ ...d, uiPrefs: { ...(d.uiPrefs ?? {}), [key]: value } }));
        if (!live) return;
        const t = timers.get(key); if (t) clearTimeout(t);
        timers.set(key, setTimeout(() => { timers.delete(key); void crmWrite("crm_save_ui_pref", { p_key: key, p_value: value ?? null }); }, 600));
      };
    })(),
    saveRecentEmoji: (() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      return (list: string[]) => {
        if (!live) return;
        if (timer) clearTimeout(timer);
        // A burst of emoji is one save, and never in front of a send (Server Actions go one at a time). The screen shows
        // the list already (SalesUi.recents); a save that fails changes nothing there, so it says nothing.
        timer = setTimeout(() => { timer = null; void crmWrite("crm_save_recent_emoji", { p_emoji: list }); }, 1200);
      };
    })(),
    async invite(kind, customerId, to) {
      const r = await write("crm_invite", { p_kind: kind, p_contact: customerId, p_to: to });
      if (!r.ok) return false;
      const c = data().customers.find(x => x.id === customerId);
      const row = r.data as { id?: string } | null;
      setData(d => ({ ...d, invites: [{ id: row?.id ?? uid(), kind, customerId, customerName: c?.name ?? "", from: me, to, state: "pending", createdAt: new Date().toISOString(), decidedAt: null }, ...d.invites] }));
      return true;
    },
    async answerInvite(inviteId, accept) {
      if (!(await write("crm_answer_invite", { p_invite: inviteId, p_accept: accept })).ok) return;
      setData(d => ({ ...d, invites: d.invites.map(i => (i.id === inviteId ? { ...i, state: accept ? "accepted" : "declined", decidedAt: new Date().toISOString() } : i)) }));
    },
    async loadTemplates(customerId) {
      // Demo: the switched-on WhatsApp templates of the demo data, as the live read gives them (rev 1011).
      if (!live) {
        // Categories (2026-12-11) by name, in the list's order, as fetchCrmTemplates gives them.
        const list = data().settings?.templateGroups ?? [];
        return (data().templates ?? []).filter(t => t.ch === "whatsapp" && t.st === "approved" && t.on && t.metaName).map(t => {
          const text = t.body.replace(/\{name\}/g, "{{1}}");
          const groups = list.filter(g => t.groups?.includes(g.id)).map(g => g.name);
          return { name: t.metaName!, label: t.name, language: t.language, category: "MARKETING", text, params: text.includes("{{1}}") ? 1 : 0, ...(groups.length ? { groups } : {}) };
        });
      }
      const r = await fetchCrmTemplates(customerId);
      if (!r.ok) { toast(r.error); return null; }
      return r.templates;
    },
    async sendTemplate(customerId, t, params) {
      if (!live) { addMessage(customerId, { id: uid(), from: "me", kind: "template", text: t.text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => params[Number(n) - 1] ?? "") + templateTail(t), at: new Date().toISOString(), status: "sent", by: me }); return true; }
      const tempId = `sending-${uid()}`;
      addMessage(customerId, { id: tempId, from: "me", kind: "template", text: t.text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => params[Number(n) - 1] ?? "") + templateTail(t), at: new Date().toISOString(), status: "sending", by: me });
      const r = await inTurn(customerId, () => sendCrmTemplate(customerId, t, params));
      if (!r.ok) { swapMessage(customerId, tempId, null); toast(r.error); return false; }
      swapMessage(customerId, tempId, r.message);
      return true;
    },
    async sendMedia(customerId, file, caption) {
      // Photos, videos and voice notes (2026-10-13): shown at once from the phone itself, then put in the private bucket
      // crm-media straight from the browser (no 4 MB Server Action), then sent by the server from there.
      const kind0 = mediaKindOf((file.type || "").split(";")[0]);
      // A video may be picked bigger: it is shrunk to fit its channel below (shared/video-fit.ts, 2026-10-14).
      const channel = data().customers.find(c => c.id === customerId)?.channel ?? "whatsapp";
      // A document goes as it is, so its channel's own limit (WhatsApp 100 MB since the bucket moved to R2, 2026-10-23;
      // Messenger 25 MB); a photo is made smaller before it goes, so 25 MB to start with.
      const pickMax = kind0 === "video" ? VIDEO_PICK_MAX : kind0 === "document" ? mediaLimit(channel, "document") : 25 * 1024 * 1024;
      if (file.size > pickMax) {
        toast(kind0 === "video" ? "A video can be up to 400 MB to start with." : kind0 === "document" ? `A file can be up to ${Math.round(pickMax / 1048576)} MB on ${channel === "messenger" ? "Messenger" : "WhatsApp"}.` : "A photo can be up to 25 MB.");
        return false;
      }
      const kind = kind0, shown = kind === "document" ? "file" : kind;
      const local = typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "";
      const draft: CrmChatMessage = { id: `sending-${uid()}`, from: "me", kind, text: kind === "document" ? file.name : caption, at: new Date().toISOString(), status: live ? "sending" : "sent", by: me,
        ...(local ? { media: { kind: shown, url: local, ...(shown === "file" ? { name: file.name, mime: file.type } : {}) } } : {}) };
      addMessage(customerId, draft);
      if (!live) return true;
      const r = await inTurn(customerId, async () => {
        // Every photo is sent as an upright JPEG — a PNG screenshot went to WhatsApp as it was and came back 131053
        // (2026-10-14, 9:57 am); one the preview already made ready is sent as it is (HD stays HD).
        if (kind === "image" && file.type !== "image/gif" && !isPrepared(file)) file = await prepareImage(file, false);
        // A video too big for its channel, one WhatsApp cannot play (an iPhone HEVC video), or a standard (not HD) one is
        // encoded again to fit (shared/video-fit.ts); one that already fits goes as it is.
        if (kind === "video") {
          const max = mediaLimit(channel, "video"), name = channel === "messenger" ? "Messenger" : "WhatsApp";
          // No progress toast (the owner, 2026-10-14: "能不能不顯示 preparing video"): the video is already in the chat with its clock;
          // only a refusal is said.
          const fit = await fitVideo(file, max, name);
          if (!fit.ok) return { ok: false as const, error: fit.error };
          file = fit.file;
        }
        // A voice note as WhatsApp takes it: Ogg Opus (a voice message), else a plain MP4 — the iPhone's recording is refused.
        if (kind === "audio") file = await fitVoice(file, channel);
        const mime = (file.type || "application/octet-stream").split(";")[0];
        const path = mediaPath(customerId, file.name || "file", mime);
        const up = await createClient().storage.from("crm-media").upload(path, file, { contentType: mime, upsert: false });
        if (up.error) return { ok: false as const, error: "The file could not be uploaded. Check the connection and try again." };
        return sendCrmMedia({ contact: customerId, path, name: file.name || "file", mime, caption });
      });
      if (!r.ok) { swapMessage(customerId, draft.id, null); toast(r.error); return false; }
      // Keep showing the phone's own copy, through every later read too (shared/pending.ts) — no second download.
      if (r.message.media && local) rememberLocalMedia(r.message.id, local);
      // …and on the phone for the next open (shared/media-cache.ts): the photo as sent, a video's first frame.
      if (r.message.media) keepSent(r.message.id, file);
      swapMessage(customerId, draft.id, r.message.media && local ? { ...r.message, media: { ...r.message.media, url: local } } : r.message);
      return true;
    },
    async forward(messageId, toCustomerId) {
      const to = data().customers.find(c => c.id === toCustomerId), name = to?.name ?? "the customer";
      if (!live) {
        const src = data().customers.flatMap(c => c.messages).find(m => m.id === messageId);
        if (!src) return false;
        addMessage(toCustomerId, { ...src, id: uid(), from: "me", at: new Date().toISOString(), status: "sent", by: me, replyTo: undefined, myReaction: undefined });
        toast(`Forwarded to ${name}`);
        return true;
      }
      toast(`Forwarding to ${name}…`);
      const r = await inTurn(toCustomerId, () => forwardCrmMessage(messageId, toCustomerId));
      if (!r.ok) { toast(r.error); return false; }
      addMessage(toCustomerId, r.message);
      toast(`Forwarded to ${name}`);
      return true;
    },
    async slotCounts(roomId, from, to) {
      if (!live) {
        const out: Record<string, number> = {};
        for (const v of data().visits) if (v.showroomId === roomId && v.state === "booked") out[new Date(v.start).toISOString()] = (out[new Date(v.start).toISOString()] ?? 0) + 1;
        return out;
      }
      const r = await crmWrite("crm_slot_counts", { p_showroom: roomId, p_from: from.toISOString(), p_to: to.toISOString() });
      if (!r.ok) return {};
      return Object.fromEntries(((r.data ?? []) as { start_at: string; booked: number }[]).map(x => [new Date(x.start_at).toISOString(), x.booked]));
    },
  };
}
