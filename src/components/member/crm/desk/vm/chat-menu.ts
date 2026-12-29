/**
 * The desktop chat's ⋮ menu (CRM redesign v4, notes/24 §3 — frame D5a of docs/design_handoff_crm_redesign_v4/CRM Optimized
 * Desktop.dc.html): the phone's items (sales/vm/chat.ts › hm.items) — Assign to (if allowed) · Share · Move (if allowed) ·
 * Customer info · Appointment · Label (notes/15) — then a divider and Block NAME in oxblood, the Inbox's More › Block.
 * Each a 34px tile in its tint, the name 600 14px, a second line 12px muted where it has one.
 */
import type { DeskCtx } from "./ctx";
import { askVisitResult, markWon, visitToMark } from "../../shared/visit-result";
import { WON_ICON, wonVisitOf } from "../../shared/won-later";
import { SO_ICON, takesSo } from "../../shared/link-so";
import { askLinkSo, soSub } from "../../shared/link-so-sheet";
import { LABEL_ICON, labelSub } from "../../shared/label-sheet";

export interface DeskMenuItem {
  label: string; sub: string | null; d: string; bg: string; fg: string; run: () => void;
  /** A line above it (Block). */
  sep: boolean; danger: boolean;
  /** The icon's colour, as the v2 markup reads it. */
  c: string;
}

const ICON = {
  assign: "M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12m-8-4 4-4 4 4",
  info: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  appt: "M5 5h14v16H5V5Zm3-3v6m8-6v6M5 11h14",
  block: "M5.6 5.6l12.8 12.8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  audit: "M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 7v5l3 2",
};

export function deskChatMenu(ctx: DeskCtx, c: DeskCtx["data"]["customers"][number] | undefined,
  o: { assign: boolean; assignSub: string; move: boolean; moveSub: string }): DeskMenuItem[] {
  const { patch, act, data } = ctx;
  if (!c) return [];
  const it = (label: string, d: string, bg: string, fg: string, run: () => void, sub = "", extra: Partial<DeskMenuItem> = {}): DeskMenuItem =>
    ({ label, sub: sub || null, d, bg, fg, run, sep: false, danger: false, c: fg, ...extra });
  const wonVisit = wonVisitOf(c, data, ctx.now), pastVisit = visitToMark(c, data, ctx.now);
  const book = () => patch({ menu: false, kind: "book", book: null });
  return [
    ...(o.assign ? [it("Assign to", ICON.assign, "var(--crm-tint-lost)", "var(--crm-ink-soft)", () => patch({ menu: false, kind: "assign" }), o.assignSub)] : []),
    it("Share", ICON.share, "var(--crm-tint-attention)", "var(--crm-rust)", () => patch({ menu: false, kind: "share" }), "Invite a teammate"),
    ...(o.move ? [it("Move", ICON.assign, "var(--crm-tint-cold)", "var(--crm-ink-soft)", () => patch({ menu: false, kind: "move" }), o.moveSub)] : []),
    it("Customer info", ICON.info, "var(--crm-tint-follow)", "var(--crm-brown)", () => patch({ menu: false, kind: "info", infoId: c.id, visit: null, infoFromChat: true, infoAudit: false })),
    it("Appointment", ICON.appt, "var(--crm-cream)", "var(--crm-ink-soft)", () => {
      // A visit that has been: its result, marked again if need be (2026-12-24), as the phone's.
      if (!pastVisit) { book(); return; }
      patch({ menu: false });
      askVisitResult(pastVisit, c, data, act, { label: "Book another appointment", run: book });
    }),
    // The customer bought after the visit (2026-12-23), as the phone's.
    ...(wonVisit ? [it("Mark as Won", WON_ICON, "var(--crm-tint-follow)", "var(--crm-brown)", () => { patch({ menu: false }); markWon(wonVisit, c, data, act); })] : []),
    // The customer's sales order in The Conts ERP (2026-12-29), as the phone's.
    ...(takesSo(c) ? [it("Link to SO", SO_ICON, "var(--crm-tint-follow)", "var(--crm-brown)", () => { patch({ menu: false }); askLinkSo({ customerId: c.id, act, readOnly: !!ctx.viewingAs }); }, soSub(data, c.id))] : []),
    it("Label", LABEL_ICON, "var(--crm-tint-appt)", "var(--crm-text-appt)", () => patch({ menu: false, labPop: { view: "labels", form: null } }), labelSub(data, c.id)),
    // Kept on the desktop past the phone's list (the owner, 2026-11-10, asked whether they should stay reachable: "要"):
    // Mark as unread · Mute · Pin, as before v4 — the Inbox list shows each.
    ...prefItems(ctx, c, it),
    // The customer's Audit log (the owner, 2026-11-17: "增加 audit log", then "audit log 在 block 的上面"): the last item before
    // Block — Customer info opened on its log, the one log per customer (shared/customer-audit.ts: given / moved / shared,
    // status, visits, Won with its amount, notes — who and when).
    it("Audit log", ICON.audit, "var(--crm-field)", "var(--crm-ink-soft)", () => patch({ menu: false, kind: "info", infoId: c.id, visit: null, infoFromChat: true, infoAudit: true }), "Who did what, and when"),
    // Block: off one's Inbox and Contacts — the customer stays in the CRM, WhatsApp / Messenger are not told (the Inbox's More).
    it(`Block ${c.name}`, ICON.block, "var(--crm-tint-attention)", "var(--crm-oxblood)", () => {
      const name = c.name;
      patch({ menu: false });
      void act.setPref(c.id, { blocked: true, hidden: true }).then(() => patch({ chat: null, toast: `${name} blocked · removed from your Inbox` }));
    }, "", { sep: true, danger: true }),
  ];
}

type MakeItem = (label: string, d: string, bg: string, fg: string, run: () => void, sub?: string) => DeskMenuItem;

/** Mark as unread / read, Mute / Unmute, Pin / Unpin — one's own view of the chat (crm_set_pref), each with its toast. */
function prefItems(ctx: DeskCtx, c: DeskCtx["data"]["customers"][number], it: MakeItem): DeskMenuItem[] {
  const { patch, act, data, me } = ctx;
  const pref = data.prefs[c.id];
  const unread = !!pref?.markedUnread || c.unread > 0, muted = !!pref?.muted, pinned = !!pref?.pinned;
  const flag = (p: Partial<{ markedUnread: boolean; muted: boolean; pinned: boolean }>, msg: string) => { patch({ menu: false, toast: msg }); void act.setPref(c.id, p); };
  return [
    it(unread ? "Mark as read" : "Mark as unread", "M21 12a9 9 0 1 1-9-9M19 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z", "var(--crm-field)", "var(--crm-ink-soft)", () => {
      if (unread) { flag({ markedUnread: false }, "Marked as read"); if (c.assignedTo === me.id) act.openChat(c.id); } else flag({ markedUnread: true }, "Marked as unread");
    }),
    it(muted ? "Unmute" : "Mute notifications", muted ? "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" : "M18 8a6 6 0 0 0-9.3-5M6 8c0 7-3 7-3 9h14M10 21h4M2 2l20 20",
      "var(--crm-field)", "var(--crm-ink-soft)", () => flag({ muted: !muted }, muted ? "Notifications on" : "Muted · no alerts for this chat"), muted ? "Muted" : ""),
    it(pinned ? "Unpin chat" : "Pin chat", "M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z", "var(--crm-field)", "var(--crm-ink-soft)",
      () => flag({ pinned: !pinned }, pinned ? "Unpinned" : "Pinned to the top of Inbox")),
  ];
}
