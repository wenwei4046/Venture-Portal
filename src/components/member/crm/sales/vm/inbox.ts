/**
 * Inbox (design 3b): search, the chip row (All · Attention · statuses · Cold
 * leads · labels in use), the ad filter sheet, and the rows — channel badge,
 * last-chat time, ad in green, preview, urgency, labels; pinned first, then
 * newest message. Swipe a row left for More (Pin, Mute, Contact info, Label,
 * Block).
 */
import { sourceOf } from "@/lib/member/crm-source";
import type { ChangeEvent, MouseEvent } from "react";
import type { CrmCustomer, CrmLabel } from "@/lib/member/crm-data";
import { labelSheetVM } from "../../shared/label-sheet";
import { BORDER, CHANNEL, dayLabel, firstName, ini, INK, isCold, lastChat, lastReal, STATUS_LABEL, stop, timeLabel, urgencyOf, type PEvent, type SalesCtx } from "./common";
import type { InboxFilter } from "../ui";
import { isNewChat } from "../../shared/new-chat";
import { foundLine, saidInChat } from "../../shared/chat-search";
import { mediaWord } from "../../shared/chat-media";
import { leaderAssignees } from "./chat";
import { STATUS, avatarTint } from "../../shared/palette";
import { FB_BLOCKED_CATEGORY, isFbBlocked } from "../../shared/fb-blocked";
import type { Icon4a } from "../../shared/icons4a";
import { bookedIds, NOREPLY_PICK, REPLIED_PICK, REPLY_MARK, replyPickOk, replyTag } from "../../shared/reply-groups";

/** One row's preview: a card we sent reads as what it was; ours start "You: ". */
export function previewOf(c: CrmCustomer): string {
  const m = lastReal(c);
  if (!m) return "";
  if (m.card) return `You: ${m.card.kind === "Reminder" ? "Reminder" : "Calendar invite"} · ${dayLabel(new Date(m.card.start))}, ${timeLabel(new Date(m.card.start))}`;
  // A photo, video, voice note or file with no words is named (it read "You:" and nothing, 2026-10-14).
  return (m.from === "me" ? "You: " : "") + (m.text ? m.text.replace(/\*([^*\n]+)\*/g, "$1") : m.media ? mediaWord(m) : "");
}

/** The time of the newest message (customer's or ours) — the Inbox's order. */
export const lastAt = (c: CrmCustomer) => {
  const m = lastReal(c);
  return m ? new Date(m.at).getTime() : new Date(c.createdAt).getTime();
};

/** v4 10b / 2d: the wait that replaces a waiting chat's time — its icon, "9 h", and the urgency's colour (the frames:
 * Overdue triangle and Urgent clock in oxblood, Reply soon's clock in the appointment amber's text colour). */
export function waitOf(u: { level: string; waitingMinutes: number }, on: boolean) {
  const show = on && u.level !== "none";
  return {
    waitShow: show,
    waitIc: (u.level === "overdue" ? "triangle-alert" : "clock") as "triangle-alert" | "clock",
    waitTxt: show ? `${Math.floor(u.waitingMinutes / 60)} h` : "",
    waitC: u.level === "soon" ? "var(--crm-text-appt)" : "var(--crm-oxblood)",
  };
}

/** v4 10b: the customer's next booked visit, short — "Sat 11 am" within the week ahead, else "14 Nov, 11 am"; "" with none. */
export function visitShort(visits: { customerId: string; state: string; start: string }[], customerId: string, now: Date): string {
  const v = visits.filter(x => x.customerId === customerId && x.state === "booked").sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!v) return "";
  const d = new Date(v.start), h = d.getHours(), m = d.getMinutes();
  const t = `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  return days >= 0 && days < 7 ? `${d.toLocaleDateString("en-MY", { weekday: "short" })} ${t}` : `${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" }).slice(0, 3)}, ${t}`;
}

const OWNER_COLORS =["var(--crm-ink-soft)", "var(--crm-ink-soft)", "var(--crm-brown)", "var(--crm-brown)", "var(--crm-muted)"];

export function inboxVM(ctx: SalesCtx) {
  const { ui, set, patch, data, now, mine, refs, act, owner, nameOf } = ctx;
  const labelsOf = (c: CrmCustomer) => (data.customerLabels[c.id] ?? []).map(id => data.labels.find(l => l.id === id)).filter((l): l is CrmLabel => !!l);
  // Blocked on Facebook (2026-11-08): its own category and no other, ahead even of Cold leads (shared/fb-blocked.ts).
  const blocked = (c: CrmCustomer) => isFbBlocked(c, data);
  const coldOf = (c: CrmCustomer) => !blocked(c) && isCold(c, now);
  const warm = mine.filter(c => !blocked(c) && !isCold(c, now));
  // Unread: its messages, or one marked unread — this person's own view (2026-10-14).
  const marked = (c: CrmCustomer) => !!data.prefs[c.id]?.markedUnread;
  const showsUnread = (c: CrmCustomer) => c.unread > 0 || marked(c);
  const f = ui.filter;
  const booked = bookedIds(data.visits);
  const match = (c: CrmCustomer) => {
    // Unread (the owner, 2026-11-27: "in phone view, it should have unread status pick as well" — the desktop's Status ›
    // Unread since 2026-11-16, and Team's Filter chats the same day): every unread chat, a cold or blocked one too.
    if (f?.type === "unread") return showsUnread(c);
    // Replied / No reply after our template (2026-11-28): a lead form's chat that never replied is cold — kept here too.
    if (f?.type === "reply") return replyPickOk(f.v, c);
    if (f?.type === "blocked") return blocked(c);
    if (blocked(c)) return false;
    const cold = isCold(c, now);
    if (f?.type === "cold") return cold;
    if (cold) return false;
    if (!f) return true;
    if (f.type === "status") return STATUS_LABEL[c.status] === f.v;
    if (f.type === "urgency") return urgencyOf(c, now).level !== "none";
    if (f.type === "new") return isNewChat(c);
    return labelsOf(c).some(l => l.name === f.v);
  };
  const usedLabels = data.labels.filter(l => mine.some(c => (data.customerLabels[c.id] ?? []).includes(l.id)));
  const chipDefs: [string, NonNullable<InboxFilter>["type"] | null, string | null, number][] = [
    ["All", null, null, warm.length],
    // Unread first, as the desktop's Status and Team's Filter chats offer it (MINE AND TEAM SHOW THE SAME CATEGORIES).
    ["Unread", "unread", "var(--crm-rust)", mine.filter(showsUnread).length],
    // New (2026-10-13): not answered by them since it came or was handed to them — shared/new-chat.ts.
    ["New", "new", STATUS.New.dot, warm.filter(isNewChat).length],
    ["Attention", "urgency", STATUS.Attention.dot, warm.filter(c => urgencyOf(c, now).level !== "none").length],
    ...([["Follow up", STATUS["Follow up"].dot], ["Appointment", STATUS.Appointment.dot], ["Won", STATUS.Won.dot], ["Lost", STATUS.Lost.dot]] as const)
      .map(([s, dot]): [string, "status", string, number] => [s, "status", dot, warm.filter(c => STATUS_LABEL[c.status] === s).length]),
    ["Cold leads", "cold", STATUS["Cold leads"].dot, mine.filter(coldOf).length],
    [FB_BLOCKED_CATEGORY, "blocked", STATUS.Blocked.dot, mine.filter(blocked).length],
    // After our template: who replied and who has not (2026-11-28, shared/reply-groups.ts) — after the statuses, as the
    // desktop's Status and Team's Filter chats list them; only when one was sent.
    ...([REPLIED_PICK, NOREPLY_PICK] as const).map((k): [string, "reply", string, number] => [k, "reply", k === REPLIED_PICK ? REPLY_MARK.replied.color : REPLY_MARK.noreply.color, mine.filter(c => replyPickOk(k, c)).length])
      .filter(([, , , n]) => n > 0),
    ...usedLabels.map((l): [string, "label", string, number] => [l.name, "label", l.color, warm.filter(c => labelsOf(c).some(x => x.id === l.id)).length]),
  ];
  const chips3b = chipDefs.map(([label, type, dot, n]) => {
    const on = type ? !!f && f.type === type && f.v === label : !f;
    // Attention's and Unread's counts in the hot colour (a label of the same name is still a label).
    return { label, n, dot, on, hot: type === "urgency" || type === "unread", bg: on ? "var(--crm-rust)" : "var(--crm-card)", fg: on ? "var(--crm-on)" : INK, border: on ? "var(--crm-rust)" : BORDER, weight: on ? 650 : 500,
      pick: () => patch({ filter: type ? { type, v: label } : null }) };
  });

  // Ad filter: pick one or more ads, Save applies.
  const ads = [...new Set(mine.map(c => c.ad))];
  const draft = ui.adSheet ? ui.adSheet.sel : ui.adSel;
  const nSel = mine.filter(c => !blocked(c) && !isCold(c, now) && (!draft.length || draft.includes(c.ad))).length;
  const q = ui.q.trim().toLowerCase();
  const pinned = (c: CrmCustomer) => !!data.prefs[c.id]?.pinned;
  const view = mine
    .filter(c => (!ui.adSel.length || ui.adSel.includes(c.ad)) && match(c) && (!q || `${c.name} ${previewOf(c)} ${c.ad} ${sourceOf(c).label}`.toLowerCase().includes(q) || !!saidInChat(c, q)))
    .sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || lastAt(b) - lastAt(a));

  // ── Row swipes ──
  const W = 84;
  const canAssign = (c: CrmCustomer) => !!ctx.embedded?.assignTo || leaderAssignees(ctx, c).length > 0;
  // Right: Read for an unread chat (its messages, or one marked unread), else Unread (showsUnread, above).
  const canRead = (_c: CrmCustomer) => !ctx.viewingOther;
  const nRight = (c: CrmCustomer) => (canAssign(c) ? 2 : 1), nLeft = (c: CrmCustomer) => (canRead(c) ? 2 : 1);
  const goAssign = (c: CrmCustomer) => { set(u => ({ ...u, swipe: null, swipeR: null, moreLead: null, moreView: "main", chat: c.id, hm: { assign: true, sel: null } })); act.openChat(c.id); };
  /** Puts a row dragged by hand where React will draw it (its inline style), with the glide back on. */
  const settleRow = (px?: number) => {
    const s = refs.rowSw; refs.rowSw = null;
    if (!s) return;
    s.el.style.transition = s.tr;
    s.el.style.transform = `translateX(${px ?? s.base}px)`;
  };
  const rowSwipe = (c: CrmCustomer, nR: number, nL: number) => {
    const base = ui.swipe === c.id ? -W * nR : ui.swipeR === c.id ? W * nL : 0;
    return {
      tx: `${base}px`,
      // A long press opens More (user 2026-10-13: "按久久跳出功能鍵").
      down: (e: PEvent) => {
        refs.ls = { x: e.clientX, y: e.clientY };
        const el = e.currentTarget as HTMLElement;
        refs.rowSw = { el, base, drag: false, x: base, tr: el.style.transition };
        clearTimeout(refs.lp);
        refs.lp = setTimeout(() => { refs.ls = null; refs.rowSw = null; refs.lsT = Date.now(); navigator.vibrate?.(10); patch({ swipe: null, swipeR: null, moreLead: c.id, moreView: "main" }); }, 500);
      },
      move: (e: PEvent) => {
        const s = refs.ls, r = refs.rowSw;
        if (!s || !r) return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (!r.drag) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { clearTimeout(refs.lp); refs.ls = null; refs.rowSw = null; return; }
          if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
          r.drag = true; clearTimeout(refs.lp);
          try { r.el.setPointerCapture((e as unknown as PointerEvent).pointerId); } catch { /* fine */ }
          r.el.style.transition = "none";
        }
        r.x = Math.max(-W * nR - 24, Math.min(W * nL + 24, r.base + dx));
        r.el.style.transform = `translateX(${r.x}px)`;
      },
      up: () => {
        clearTimeout(refs.lp);
        const r = refs.rowSw; refs.ls = null;
        if (!r) return;
        if (!r.drag) { refs.rowSw = null; return; }
        refs.lsT = Date.now();
        const side = r.x < -W * nR / 2 ? "L" : r.x > W * nL / 2 ? "R" : "";
        settleRow(side === "L" ? -W * nR : side === "R" ? W * nL : 0);
        patch({ swipe: side === "L" ? c.id : null, swipeR: side === "R" ? c.id : null });
      },
    };
  };
  const ownerColor = new Map<string, string>();
  const leadsView = view.map((c, n) => {
    const p = data.prefs[c.id], mu = !!p?.muted, pi = !!p?.pinned, bl = blocked(c), cold = coldOf(c), u = urgencyOf(c, now), ch = CHANNEL[c.channel];
    const shared = c.assignedTo && c.assignedTo !== owner.id;
    if (shared && !ownerColor.has(c.assignedTo!)) ownerColor.set(c.assignedTo!, OWNER_COLORS[ownerColor.size % OWNER_COLORS.length]);
    const firstMarked = ctx.data.visits.filter(v => v.customerId === c.id && (v.state === "attended" || v.state === "no_show")).sort((a, b) => a.start.localeCompare(b.start))[0];
    const open = () => { set(u2 => ({ ...u2, chat: c.id, swipe: null })); act.openChat(c.id); };
    return {
      // 4a (M01): the customer's avatar tint, the name 600 and the time rust while unread, the urgency line's icon.
      avBg: avatarTint(c.name)[0], avFg: avatarTint(c.name)[1], nameW: c.unread || marked(c) ? 600 : 500, whenC: c.unread || marked(c) ? "var(--crm-rust)" : "var(--crm-faint)",
      chanIc: (c.channel === "whatsapp" ? "phone" : "message-circle") as "phone" | "message-circle",
      urgW: u.level === "soon" ? 500 : 600, urgIc: (u.level === "overdue" ? "triangle-alert" : "clock") as "triangle-alert" | "clock",
      name: c.name, ini: ini(c.name), ad: c.ad, preview: foundLine(c, q) ?? previewOf(c), when: lastChat(new Date(lastAt(c)).toISOString(), now),
      // A chat marked unread shows the badge as a dot, as WhatsApp's.
      unread: c.unread || (marked(c) ? "\u00a0" : 0), chanName: sourceOf(c).label, chanFg: ch.fg, chanIcon: ch.icon, cold,
      ownerTag: shared ? firstName(nameOf(c.assignedTo)) : "", ownerC: shared ? ownerColor.get(c.assignedTo!)! : "var(--crm-muted)",
      urgShow: !cold && !bl && u.level !== "none", urg: u.label, urg3b: u.color,
      // v4 10b (notes/16): a waiting chat shows the wait where the time is — clock / triangle + "9 h", 13px 600; Reply soon
      // in the frame's amber text, Urgent and Overdue oxblood. A cold chat's name is muted and its message has a lock; a
      // booked visit leads the message line.
      ...waitOf(u, !cold && !bl),
      nameC: cold ? "var(--crm-muted)" : "var(--crm-ink)",
      visit: visitShort(ctx.data.visits, c.id, now),
      // Where the chat stands, in words (IR's simpler rows, shared/ir-inbox.tsx), by the Inbox's own categories.
      ...(() => { const k = (bl ? FB_BLOCKED_CATEGORY : cold ? "Cold leads" : STATUS_LABEL[c.status]) as keyof typeof STATUS; return { stName: k as string, stDot: STATUS[k]?.dot ?? "var(--crm-faint-2)" }; })(),
      firstVisit: firstMarked ? `${dayLabel(new Date(firstMarked.start))}, ${timeLabel(new Date(firstMarked.start))}` : "",
      tags: [...replyTag(c, booked), ...labelsOf(c).map(l => ({ t: l.name, c: l.color }))],
      rule: n ? `1px solid ${BORDER}` : "0", isMuted: mu, isPinned: pi, iconRight: c.unread || marked(c) ? "28px" : "0px", padR: `${32 + (mu ? 22 : 0) + (pi ? 22 : 0)}px`,
      // Swipe as WhatsApp's (the owner, 2026-10-14: "往左滑很慢"): the row follows the finger and lets go open or shut.
      // Left: Assign (a TL / STL / TA, to their own people) · More. Right: Read (an unread chat of one's own) · Pin / Unpin.
      // A tap opens the chat (or closes an open swipe).
      ...rowSwipe(c, nRight(c), nLeft(c)),
      moreOp: 1,
      canAssign: canAssign(c), assign: (e: PEvent | MouseEvent) => { e.stopPropagation(); goAssign(c); },
      canRead: canRead(c), readLabel: showsUnread(c) ? "Read" : "Unread",
      read: (e: PEvent | MouseEvent) => { e.stopPropagation(); patch({ swipeR: null }); if (showsUnread(c)) act.openChat(c.id); else void act.setPref(c.id, { markedUnread: true }); },
      pinLabel: pi ? "Unpin" : "Pin", pin: (e: PEvent | MouseEvent) => { e.stopPropagation(); patch({ swipeR: null }); void act.setPref(c.id, { pinned: !pi }); },
      cancel: () => { clearTimeout(refs.lp); refs.ls = null; settleRow(); },
      noMenu: (e: MouseEvent) => e.preventDefault(),
      open: () => { if (refs.lsT && Date.now() - refs.lsT < 300) return; if (ui.swipe != null || ui.swipeR) { patch({ swipe: null, swipeR: null }); return; } open(); },
      more: (e: PEvent | MouseEvent) => { e.stopPropagation(); patch({ swipe: null, moreLead: c.id, moreView: "main" }); },
    };
  });

  // More sheet + labels.
  const ml = ui.moreLead ? mine.find(c => c.id === ui.moreLead) : undefined;
  const mp = ml ? data.prefs[ml.id] : undefined;
  const closeMore = () => patch({ moreLead: null, moreView: "main" });
  // The Label view: one code path with the chat's ⋮ › Label (shared/label-sheet.ts, notes/15).
  const { names: mine2, ...labelSheet } = labelSheetVM({ data, act, customerId: ml?.id ?? null, form: ui.labelForm,
    put: p => patch({ ...(p.view ? { moreView: p.view } : {}), ...("form" in p ? { labelForm: p.form ?? null } : {}) }) });
  const togglePref = (k: "pinned" | "muted") => async () => { if (!ml) return; closeMore(); await act.setPref(ml.id, { [k]: !mp?.[k] }); };

  // Frame M03: a filter (or a search) with nothing in it says what shows there and offers every chat again.
  const EMPTY: Record<string, [Icon4a, string, string]> = {
    Unread: ["mail-open", "No unread chats", "A chat shows here while a customer's message waits to be read, or when you mark it unread."],
    New: ["inbox", "No new chats", "A chat shows here when it first comes to you, until you answer it."],
    Attention: ["clock", "Nothing waiting", "A chat shows here when the customer has waited past your reply time."],
    "Follow up": ["message-circle", "No follow-ups", "A chat moves here once you have answered it and are following up."],
    Appointment: ["calendar-check", "No appointments yet", "A chat moves here when you book a showroom visit from it."],
    Won: ["circle-check", "No won deals yet", "A chat moves here when you mark the customer Won."],
    Lost: ["circle-x", "No lost chats", "A chat moves here when you mark the customer Lost."],
    "Cold leads": ["lock", "No cold leads", "A chat moves here when its reply window shuts."],
    [FB_BLOCKED_CATEGORY]: ["circle-x", "No blocked chats", "A Messenger chat moves here when Facebook says the Page can no longer reply."],
  };
  const all = () => patch({ filter: null, q: "" });
  const empty4 = leadsView.length ? null
    : q ? { icon: "search" as Icon4a, title: "No chat matches", sub: `Nothing in this list matches “${ui.q.trim()}”.`, all }
    : f ? (([icon, title, sub]) => ({ icon, title, sub, all }))(EMPTY[f.v] ?? ["inbox", `Nothing in ${f.v}`, "A chat shows here when it gets this label."])
    : { icon: "inbox" as Icon4a, title: "No chats yet", sub: "A customer's first message to you shows here.", all: null };
  return {
    empty4,
    q: ui.q, setQ: (e: ChangeEvent<HTMLInputElement>) => patch({ q: e.target.value }), clearQ: () => patch({ q: "" }),
    // v4 10b: search is an icon; it opens the field in place of the chip row, and Cancel clears it and closes it. A search
    // already typed (kept across a chat) keeps the field open.
    searchOpen: !!ui.qOpen || !!ui.q, openSearch: () => patch({ qOpen: true }), cancelSearch: () => patch({ qOpen: false, q: "" }),
    inboxToast: !ui.chat && ui.toast ? ui.toast : "",
    chips3b, leadsView, stop,
    adLabel: !ui.adSel.length ? "All ads" : ui.adSel.length === 1 ? ui.adSel[0].split(" · ")[0] : `${ui.adSel.length} ads`,
    adOpen: !!ui.adSheet, openAd: () => patch({ adSheet: { sel: ui.adSel } }), closeAd: () => patch({ adSheet: null }),
    adClear: () => patch({ adSheet: { sel: [] } }),
    adList: ads.map((a, k) => {
      const on = draft.includes(a), first = mine.find(c => c.ad === a), cnt = mine.filter(c => c.ad === a && !blocked(c) && !isCold(c, now)).length, cc = mine.filter(c => c.ad === a && coldOf(c)).length;
      return { name: a, chan: first ? CHANNEL[first.channel].name : "", chanFg: first ? CHANNEL[first.channel].fg : "var(--crm-muted)", n: cnt, s: cnt === 1 ? "" : "s", coldNote: cc ? ` · ${cc} cold` : "", on,
        rule: k ? "1px solid var(--crm-rule)" : "0", ring: on ? "var(--crm-rust)" : "var(--crm-line)", fill: on ? "var(--crm-rust)" : "transparent",
        toggle: () => patch({ adSheet: { sel: on ? draft.filter(x => x !== a) : [...draft, a] } }) };
    }),
    adSaveLabel: draft.length ? `Save · show ${nSel} lead${nSel === 1 ? "" : "s"}` : "Save · all ads",
    adSave: () => patch({ adSel: draft, adSheet: null }),
    moreOpen: !!ml, closeMore, moreLead: ml ? { name: ml.name, ini: ini(ml.name) } : { name: "", ini: "" },
    moreMain: ui.moreView === "main", moreLabels: ui.moreView === "labels", moreLabelEdit: ui.moreView === "labelEdit",
    moreBackMain: () => patch({ moreView: "main" }),
    moreItems: ([
      [mp?.pinned ? "Unpin" : "Pin", "M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z", togglePref("pinned")],
      [mp?.muted ? "Unmute" : "Mute", "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4M3 3l18 18", togglePref("muted")],
      // Opens the chat on its Customer info sheet.
      ["Contact info", "M12 16v-4M12 8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", () => { if (!ml) return; set(u => ({ ...u, moreLead: null, moreView: "main", chat: ml.id, hm: { info: true } })); act.openChat(ml.id); }],
      [mine2.length ? `Label · ${mine2.join(", ")}` : "Label", "M3 12V4h8l10 10-8 8L3 12Zm5-4h.01", () => patch({ moreView: "labels" })],
      // Assign to (user 2026-10-13): for whoever may assign (the Principal / Director in someone's CRM) — the chat's own
      // Assign to sheet, opened over the chat.
      ...(ml && canAssign(ml) ? [["Assign to", "M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3", () => { if (!ml) return; set(u => ({ ...u, moreLead: null, moreView: "main", chat: ml.id, hm: { assign: true, sel: null } })); act.openChat(ml.id); }] as [string, string, () => void]] : []),
    ] as [string, string, () => void][]).map(([label, icon, go], k) => ({ label, icon, go, rule: k ? "1px solid var(--crm-rule)" : "0" })),
    // Block: off this person's Inbox and Contacts (the customer stays in the CRM; WhatsApp itself is not told).
    moreBlockLabel: ml ? `Block ${ml.name}` : "",
    moreBlock: async () => { if (!ml) return; const name = ml.name; closeMore(); await act.setPref(ml.id, { blocked: true, hidden: true }); act.toast(`${name} blocked · removed from your Inbox`); },
    // Label · tick, edit, New label, the form (shared/label-sheet.ts — the chat’s ⋮ › Label uses the same).
    ...labelSheet,
  };
}
export type InboxVM = ReturnType<typeof inboxVM>;
