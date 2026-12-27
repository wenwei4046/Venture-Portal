/**
 * The chat's composer (the owner's Claude Design handoff "Typing bar UI mobile chat design", 2026-10-14 —
 * docs/design/chat-composer): the One pill typing bar — Sticker, the reply box, Attach and Camera in one pill, the mic
 * that becomes Send while there is a draft — and, in the phone keyboard's place at its height, the Sticker panel and the
 * Attach panel. Everything here is the prototype's own logic class (its names too, so SalesComposer — generated from it —
 * reads them unchanged); sales/ChatComposer.tsx adds what only a real phone has (its keyboard, the box's height, holding
 * the mic). The Sticker panel's GIF and Sticker tabs are not live (the owner: "这2个分页就不用上线先") — Emoji is its tab.
 */
import type { ChangeEvent, MouseEvent, PointerEvent as RPointerEvent, Ref } from "react";
import { FB_BLOCKED, FB_BLOCKED_LINE_SUB, FB_BLOCKED_SUB, fbBlockedLine } from "../../shared/fb-blocked";

/** null: the keyboard or nothing under the bar. */
export type ComposerPanel = null | "sticker" | "attach";

/** What the composer holds on screen (SalesUi.cmp); the keyboard is the reply box's focus. */
export interface ComposerState {
  panel: ComposerPanel;
  /** The phone's keyboard is up for the reply box (the prototype's kb). */
  kb: boolean;
  /** The keyboard was up when a panel took its place — brought back when Attach closes (the prototype's prevKb). */
  prevKb: boolean;
  searching: boolean;
  q: string;
  /** The emoji category (CATS). */
  ecat: string;
  toast: string;
}
export const initialComposer = (): ComposerState => ({ panel: null, kb: false, prevKb: false, searching: false, q: "", ecat: "recent", toast: "" });
/** The composer state on screen (SalesUi.cmp) if it is this chat's: a chat left any way (the Calendar, Assign, a switch)
 *  never hands its panel to the next. */
export const composerOf = (s: (ComposerState & { chat: string }) | null | undefined, chat: string): ComposerState | null =>
  (s && s.chat === chat ? s : null);

// ── The prototype's content ──

/** Icon paths, 24-unit viewBox (the handoff's Icons). */
export const ICON = {
  clock: "M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  smile: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8.5 14.5a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01",
  hand: "M7 10v10H4V10h3Zm0 0 4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7",
  home: "M4 11 12 4l8 7M6 9.5V20h12V9.5",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z",
  // The 4a frames (M04–M06) draw a smiley where the composer handoff drew a sticker (2026-10-18).
  stk: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01",
  kb: "M3 6h18v12H3V6Zm4 3h.01M10 9h.01M13 9h.01M16 9h.01M7 12h.01M10 12h.01M13 12h.01M16 12h.01M8 15h8",
  send: "M4 12 20 4l-4 16-4-7-8-1Zm8 1 8-9",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3",
} as const;

/** The emoji categories: id, label, icon, the 24 emoji (the prototype's CATS, as written). */
export const CATS: readonly (readonly [string, string, keyof typeof ICON, string])[] = [
  ["recent", "Recents", "clock", "👍🙏😂😊👌❤️🔥✅😅🎉💪😍🤝😮😢⭐🥰😎🙌👋💯✨😴🤔"],
  ["smileys", "Smileys", "smile", "😀😃😄😁😆😅😂🙂😉😊😇🥰😍😘😋😎🤔🤨😐😴😮😢😭😤"],
  ["gestures", "Gestures", "hand", "👍👎👌✌️🤞🤝🙏👏🙌💪👋☝️👉👈✋🤙🫶👊🤌🖐️🫡🙇💁🤷"],
  ["home", "Home", "home", "🛏️🛋️🪑🏠🏡🛁🚪🪟🖼️💡📦🚚🗓️📅🕙💳🧸🪴🕯️🧺🛒🏷️🔑☕"],
  ["symbols", "Symbols", "heart", "❤️🧡💛💚💙💜✨⭐🔥✅❌⚠️💯🎉🎁📌💬❓❗🆕🆓🔔💤➕"],
];

/** Emoji search: English keywords (the prototype's NAMES). */
export const NAMES: Readonly<Record<string, string>> = { bed: "🛏️", mattress: "🛏️", sofa: "🛋️", chair: "🪑", thanks: "🙏", thank: "🙏", ok: "👌", like: "👍", yes: "✅", done: "✅", no: "❌", love: "❤️", heart: "❤️", home: "🏠", house: "🏡", deliver: "🚚", truck: "🚚", box: "📦", date: "📅", calendar: "🗓️", time: "🕙", pay: "💳", card: "💳", fire: "🔥", happy: "😊", smile: "🙂", laugh: "😂", sad: "😢", cry: "😭", party: "🎉", gift: "🎁", deal: "🤝", strong: "💪", star: "⭐", wow: "😮", cool: "😎", think: "🤔", key: "🔑", coffee: "☕", sale: "🏷️", new: "🆕", free: "🆓", sleep: "💤", wave: "👋", sorry: "🙇" };

/** The panel's tabs: Emoji alone while GIF and Sticker wait (the owner, 2026-10-14). */
export const TABS: readonly (readonly [string, string, string])[] = [["emoji", "Emoji", ICON.smile]];

/** The Attach panel's tiles (the prototype's TILES) — the CRM's own Photos, Document, Quick replies and Auto replies (frame M05;
 * back in tile 4 since CRM v4, notes/09 — Suggest reply, which held it from 2026-10-29, is gone). Its icon is lucide's bot. */
/** lucide bot (docs/design_handoff_crm_redesign_v4/icons/bot.svg) as one path. */
export const BOT_ICON = "M12 8V4H8M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM2 14h2M20 14h2M15 13v2M9 13v2";
/** lucide triangle-alert as one path: the WhatsApp cold warning row (notes/11). */
export const ALERT_ICON = "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3ZM12 9v4M12 17h.01";
/** The grey of Send and the mic while WhatsApp's window is shut (frame 6a·2: --crm-faint-2). */
export const SHUT_GREY = "var(--crm-faint-2)";
/** The warning row's words (frame 6a·2). */
export const waShutText = (first: string) => `WhatsApp won’t deliver this. After 24 h only a template reaches ${first}.`;
/** Messenger past 7 days (the owner, 2026-11-10: "messenger 超过7天的要有提示语，像 WA 超过24小时的那样"): the same row, its words —
 *  Messenger has no template, so no button. Nothing reaches the customer until they write again. */
export const msShutText = (first: string) => `Messenger won’t deliver this. After 7 days only a new message from ${first} reopens the chat.`;
/** A Messenger customer's last message more than 7 days ago (Meta's outer limit, with or without Human Agent). */
export const messengerPast7 = (c: { channel: string; lastCustomerAt: string | null }, now: Date | number) =>
  c.channel === "messenger" && !!c.lastCustomerAt && +now - new Date(c.lastCustomerAt).getTime() > 7 * 86_400_000;

export const TILES = [
  ["Photos", "M4 5h16v14H4V5Zm0 10 4-4 4 4 3-3 5 5M15 9h.01", "var(--crm-ink-soft)"],
  ["Document", "M7 3h7l5 5v13H7V3Zm7 0v5h5", "var(--crm-rust)"],
  ["Quick replies", "M13 2 4 14h7l-1 8 9-12h-7l1-8Z", "var(--crm-brown)"],
  ["Auto replies", BOT_ICON, "var(--crm-brown)"],
] as const;
export type TileLabel = (typeof TILES)[number][0];
const CAMERA_ICON = "M3 9a2 2 0 0 1 2-2h2l1.5-2.2A1.5 1.5 0 0 1 9.75 4h4.5a1.5 1.5 0 0 1 1.25.8L17 7h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9ZM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z";
/** Cold template's tile: the envelope the ⋮ menu's Send template message wears. */
export const COLD_ICON = "M4 6h16v12H4zM4 7l8 6 8-6";

/** How many emoji Recents holds — one category's worth, three rows of eight. */
export const RECENT_MAX = 24;
/** The keyboard area's height before the phone's keyboard has been measured (the handoff: 280, its top padding in). */
export const PANEL_H = 280;
/** The tallest the reply box grows before it scrolls (the handoff: 154px — six lines). */
export const BOX_MAX = 154;
/** One line of the reply box: 12px padding, a 22px line, 12px padding. */
/** The reply box's least height: the 4a frames' 52 px bar (it was the composer handoff's 46). */
export const BOX_MIN = 52;
/** What a tap on the mic says (the prototype's toast): it is held to record. */
export const HOLD_HINT = "Hold to record a voice note";

const RUST = "var(--crm-rust)", SUB = "rgb(128 107 96)", MUTED = "var(--crm-muted)";

/** A string's user-perceived characters — a flag, a family or a skin tone is one (the prototype's split). */
export function graphemes(s: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) return [...new Intl.Segmenter().segment(s)].map(x => x.segment);
  return Array.from(s);
}
/** The draft less its last character, a multi-codepoint emoji whole (the Delete key). */
export const dropLast = (s: string) => graphemes(s).slice(0, -1).join("");

/** Recents as shown: one's own, most recent first, then the design's set, 24 in all (an emoji once). */
export function recentList(mine: readonly string[]): string[] {
  const out: string[] = [];
  for (const e of [...mine, ...graphemes(CATS[0][3])]) if (e && !out.includes(e)) out.push(e);
  return out.slice(0, RECENT_MAX);
}
/** One's recents after picking `e`: it goes first, once, 24 at most. */
export const pushRecent = (mine: readonly string[], e: string) => [e, ...mine.filter(x => x !== e)].slice(0, RECENT_MAX);

/** One's recent emoji in this visit, shared by Mine's chat and the Team side's (CrmApp keeps it, so neither saves over the
 *  other's picks): null until one is picked — the server's copy (crm_staff_prefs.recent_emoji) until then. */
export interface SharedRecents { list: readonly string[] | null; keep: (list: string[]) => void }

/** The emoji grid's label and emoji: the category's, or — searching — every emoji a keyword holds the query in. */
export function emojiView(s: Pick<ComposerState, "searching" | "q" | "ecat">, mine: readonly string[]): { label: string; list: string[] } {
  const ql = s.searching ? s.q.trim().toLowerCase() : "";
  if (ql) {
    const list = [...new Set(Object.entries(NAMES).filter(([n]) => n.includes(ql)).map(([, e]) => e))];
    return { label: list.length ? "Results" : `No emoji match “${s.q.trim()}”`, list };
  }
  const c = CATS.find(x => x[0] === s.ecat) ?? CATS[0];
  return { label: c[1], list: c[0] === "recent" ? recentList(mine) : graphemes(c[3]) };
}

// ── The prototype's state changes ──

/** Sticker or Attach tapped (the prototype's set): the same one closes — Sticker brings the keyboard back, Attach only if
 *  it was up before; another takes the keyboard's (or the other panel's) place. Attach floats over the chat since
 *  2026-10-15, so it leaves the keyboard as it is — the bar and the chat do not move ("android 點了 attach 後 … 有點卡"). */
export function togglePanel(s: ComposerState, p: Exclude<ComposerPanel, null>): ComposerState {
  // From Sticker (which had taken the keyboard's place) Attach remembers the keyboard from before it.
  if (p === "attach") return s.panel === "attach"
    ? { ...s, panel: null, kb: s.kb || s.prevKb }
    : { ...s, panel: "attach", prevKb: s.panel === "sticker" ? s.prevKb : s.kb, kb: s.panel === "sticker" ? false : s.kb };
  return s.panel === p ? { ...s, panel: null, kb: p === "sticker" ? true : s.prevKb } : { ...s, panel: p, prevKb: s.kb || (s.prevKb && !!s.panel), kb: false };
}
/** The reply box takes focus: the keyboard opens and any panel closes. */
export const focusBox = (s: ComposerState): ComposerState => (s.kb && !s.panel ? s : { ...s, kb: true, panel: null });
/** The message list tapped: everything closes. */
export const dismiss = (s: ComposerState): ComposerState => ({ ...s, kb: false, panel: null, prevKb: false });
/** A toast (the mic tapped): it shows, and everything closes (the prototype's flash). */
export const flash = (s: ComposerState, toast: string): ComposerState => ({ ...s, toast, panel: null, kb: false });
/** Sent: the Sticker panel stays if it was open; Attach closes. */
export const afterSend = (s: ComposerState): ComposerState => ({ ...s, panel: s.panel === "sticker" ? "sticker" : null });
export const toggleSearch = (s: ComposerState): ComposerState => ({ ...s, searching: !s.searching, q: "" });
/** A category picked: it shows, and search mode ends. */
export const pickCat = (s: ComposerState, id: string): ComposerState => ({ ...s, ecat: id, searching: false, q: "" });

/** The strip under the composer takes the colour of what sits above it. */
export const homeBg = (panel: ComposerPanel) => (panel === "sticker" ? "var(--crm-card)" : panel === "attach" ? "var(--crm-page)" : "transparent");

// ── The binding surface SalesComposer reads (every p.<name>; tools/crm-design/composer-bindings.txt) ──

type Click = (e: MouseEvent<HTMLElement>) => void;
export interface ComposerVM {
  isA: boolean; recOn: boolean; chatCold: boolean;
  /** Blocked on Facebook (v4 frame 7b): one grey line in the bar's place — "Kumar can’t receive messages" — and why under it. */
  fbLine: string; fbSub: string;
  draft: string; placeholder: string; taH: string; taRef: Ref<HTMLTextAreaElement>;
  onDraft: (e: ChangeEvent<HTMLTextAreaElement>) => void; focus: () => void; blur: () => void;
  toggleSticker: Click; stkFg: string; stkIcon: string;
  toggleAttach: Click; attFg: string; camera: Click;
  mainAct: Click; mainTitle: string; mainIcon: string; mainDown: (e: RPointerEvent<HTMLElement>) => void; noMenu: Click; keep: Click;
  sticker: boolean; attach: boolean; panelH: string;
  searching: boolean; notSearching: boolean; q: string; onQ: (e: ChangeEvent<HTMLInputElement>) => void; searchPh: string; searchBg: string; searchFg: string; toggleSearch: Click;
  tabs: { label: string; icon: string; bg: string; sh: string; fg: string; pick: Click }[];
  delKey: Click;
  isEmoji: boolean; emoLabel: string; emojis: { e: string; pick: Click }[];
  barIcons: boolean; bar: { label: string; icon: string; fg: string; sw: number; line: string; pick: Click }[];
  tiles: { label: string; icon: string; color: string; go: Click }[];
  homeBg: string; toast: string;
  /** IR's simpler bar (shared/ir-simple.ts): + · the reply box · the mic; Camera and Emoji are tiles behind the +. */
  simple: boolean;
  replyText: string; replyWho: string; cancelReply: Click;
  slashOpen: boolean; slashQ: string; slashEmpty: boolean; slashList: { title: string; text: string; rule: string; pick: () => void }[]; qrEdit?: Click;
  openTpl: Click;
  /** notes/11: the WhatsApp cold warning row over the bar, its words, and its Template button (Suggest a template on). */
  warnOn: boolean; warnText: string; warnBtn: boolean; alertIcon: string;
  /** The main button: rust, or grey and inactive while WhatsApp's window is shut. */
  mainBg: string; mainSh: string; mainCursor: string;
  /** Settings › Suggest a template: the cold chat's template button, else the line saying the window is shut. */
  tplOn: boolean; tplOff: boolean;
  /** Frame M08: the cold card's line — who last wrote when, and what opens the chat again. */
  coldSub: string;
  /** The cold card's title: "This chat is cold", or "Blocked on Facebook". */
  coldTitle: string;
  recTime: string; recCancel: Click; trashRef: Ref<HTMLSpanElement>;
  /** Slide to cancel: the hint follows the finger (a transform), red near the line. */
  recSlide: string; recHintC: string;
}

/** What the chat hands the composer (vm/chat.ts › cmp): its draft and sends, its other rows, the CRM's own actions. */
export interface ComposerIn {
  /** The chat's id: the composer starts afresh in another chat. */
  key: string;
  state: ComposerState;
  set: (f: (s: ComposerState) => ComposerState) => void;
  /** "Reply to Lim…". */
  placeholder: string;
  draft: string;
  setDraft: (text: string) => void;
  /** Words to send, and nothing being sent. */
  canSend: boolean;
  send: () => void;
  warm: boolean;
  /** Blocked on Facebook (shared/fb-blocked.ts): no composer, the cold card says why (pass warm: false too). */
  blocked?: boolean;
  /** The customer's first name for the blocked line (7b). */
  blockedWho?: string;
  openTpl: () => void;
  /** Settings › Suggest a template (on unless Settings turned it off). */
  tplOn?: boolean;
  /** A WhatsApp chat past its window (2026-11-04, the owner: "我在crm 没找到可以send cold template 的地方，帮我suggest reply 改成cold"):
   *  Attach's tile 4 is Cold template, opening the templates (openTpl). */
  coldTile?: boolean;
  /** The cold card's line (common.ts › coldLine). */
  coldSub?: string;
  reply: { who: string; text: string } | null;
  cancelReply: () => void;
  slash: { q: string; empty: boolean; list: { title: string; text: string; rule: string; pick: () => void }[] } | null;
  /** The quick replies' Edit page (Mine's chat); none on the Team side — no Edit there. */
  qrEdit?: () => void;
  /** A voice note being recorded: its clock. */
  rec: { time: string } | null;
  /** Start recording; false when the phone said no (the reason is already on screen). */
  voiceStart: () => Promise<boolean>;
  /** Stop recording: send it, or throw it away. */
  voiceStop: (send: boolean) => void;
  camera: () => void;
  tile: (label: TileLabel) => void;
  /** One's recent emoji (crm_staff_prefs.recent_emoji), most recent first. */
  recents: readonly string[];
  saveRecents: (list: string[]) => void;
  /** A WhatsApp chat whose 24 h window is shut (notes/11, frame 6a·2), not blocked on Facebook: the customer's first name.
   *  The warning row stands over the bar from the moment the chat opens; Send and the mic are grey and do nothing; typing
   *  is allowed and the draft kept. */
  waShut?: string;
  /** A Messenger chat past 7 days (the owner, 2026-11-10): the customer's first name — the same row in Messenger's words,
   *  no Template button; Send and the mic grey, as waShut. */
  msShut?: string;
}

/** What only the phone knows, measured by ChatComposer. */
export interface ComposerDom {
  taH: number;
  panelH: number;
  /** How far left the finger holding the mic has slid (px, 0 or less). */
  slide: number;
  taRef: Ref<HTMLTextAreaElement>;
  trashRef: Ref<HTMLSpanElement>;
  /** The panel on screen: the state's, or the one being left while the keyboard comes up over it. */
  shown: ComposerPanel;
  focusBox: () => void;
  blurBox: () => void;
  /** Sticker / Attach: change the state and the keyboard in one step. */
  swap: (p: Exclude<ComposerPanel, null>) => void;
  mainDown: (e: RPointerEvent<HTMLElement>) => void;
  /** The main button tapped while a recording runs that no finger holds (Send). */
  recTap: () => void;
  /** The bin tapped: the recording is thrown away, and the press it belonged to is over. */
  recCancel: () => void;
  delKey: () => void;
}

const noop = () => {};
const keep: Click = e => e.preventDefault();
const noMenu: Click = e => e.preventDefault();

/** The bindings: the prototype's phone(k), on the chat's live draft and the phone's measurements. */
export function composerVM(v: ComposerIn, d: ComposerDom, simple = false): ComposerVM {
  const s = v.state, set = v.set, has = !!v.draft.trim(), shown = d.shown;
  // WhatsApp past its window (notes/11): nothing sends and the mic records nothing — a voice note would not be delivered either.
  const waShut = v.warm && (!!v.waShut || !!v.msShut), isMs = !v.waShut && !!v.msShut;
  const emo = emojiView(s, v.recents);
  const add = (e: string) => {
    v.setDraft(v.draft + e);
    v.saveRecents(pushRecent(v.recents, e));
  };
  return {
    // The bar's row stays while recording — its pill gives way to the recording row and the main button is Send.
    isA: v.warm, recOn: v.warm && !!v.rec, chatCold: !v.warm && !v.blocked,
    // Blocked on Facebook: one grey line, not the cold card (v4 frame 7b).
    fbLine: v.blocked ? fbBlockedLine(v.blockedWho) : "", fbSub: v.blocked ? FB_BLOCKED_LINE_SUB : "",
    draft: v.draft, placeholder: v.placeholder, taH: `${d.taH}px`, taRef: d.taRef,
    onDraft: e => v.setDraft(e.target.value), focus: d.focusBox, blur: d.blurBox,
    toggleSticker: () => d.swap("sticker"), stkIcon: shown === "sticker" ? ICON.kb : ICON.stk, stkFg: shown === "sticker" ? RUST : SUB,
    toggleAttach: () => d.swap("attach"), attFg: shown === "attach" ? RUST : SUB,
    camera: () => { set(x => ({ ...x, panel: null, kb: false })); v.camera(); },
    // Send: the message goes, the box empties (the chat's own send); the Sticker panel stays if open. With no words the
    // mic is held (ChatComposer › mainDown); a tap only says so.
    mainAct: waShut ? noop : has ? () => { if (!v.canSend) return; set(afterSend); v.send(); } : v.rec ? d.recTap : noop,
    mainTitle: v.rec ? "Send voice note" : has ? "Send" : "Voice note", mainIcon: has || v.rec ? ICON.send : ICON.mic,
    mainDown: has || waShut ? noop : d.mainDown, noMenu, keep,
    mainBg: waShut ? SHUT_GREY : RUST, mainSh: waShut ? "none" : "0 3px 9px rgba(189,74,25,.18)", mainCursor: waShut ? "default" : "pointer",
    sticker: shown === "sticker", attach: shown === "attach", panelH: `${d.panelH}px`,
    searching: s.searching, notSearching: !s.searching, q: s.q, onQ: e => set(x => ({ ...x, q: e.target.value })),
    searchPh: "Search emoji", searchBg: s.searching ? "var(--crm-tint-attention)" : "var(--crm-rule-soft)", searchFg: s.searching ? RUST : "var(--crm-ink)",
    toggleSearch: () => set(toggleSearch),
    tabs: TABS.map(([, label, icon]) => ({ label, icon, bg: "var(--crm-card)", sh: "0 1px 3px rgba(42,22,12,.14)", fg: RUST, pick: noop })),
    delKey: d.delKey,
    isEmoji: true, emoLabel: emo.label, emojis: emo.list.map(e => ({ e, pick: () => add(e) })),
    barIcons: true,
    bar: CATS.map(([id, label, ic]) => {
      const a = s.ecat === id && !(s.searching && s.q.trim());
      return { label, icon: ICON[ic], fg: a ? RUST : MUTED, sw: a ? 2 : 1.7, line: a ? RUST : "transparent", pick: () => set(x => pickCat(x, id)) };
    }),
    // Past the window on WhatsApp tile 4 is Cold template, unchanged from 2026-11-04 (rust, the envelope).
    simple,
    tiles: [...(simple ? [
      { label: "Camera", icon: CAMERA_ICON, color: "var(--crm-ink-soft)", go: () => { set(x => ({ ...x, panel: null, kb: false })); v.camera(); } },
      { label: "Emoji", icon: ICON.stk, color: "var(--crm-brown)", go: () => d.swap("sticker") },
    ] : []), ...TILES.map(([label, icon, color]) => label === "Auto replies" && v.coldTile
      ? { label: "Cold template", icon: COLD_ICON, color: RUST, go: () => { set(x => ({ ...x, panel: null, kb: false })); v.openTpl(); } }
      : { label, icon, color, go: () => { set(x => ({ ...x, panel: null, kb: false })); v.tile(label); } })],
    homeBg: homeBg(shown), toast: s.toast,
    replyText: v.reply?.text ?? "", replyWho: v.reply?.who ?? "", cancelReply: () => v.cancelReply(),
    slashOpen: !!v.slash, slashQ: v.slash ? `/${v.slash.q}` : "", slashEmpty: !!v.slash?.empty, slashList: v.slash?.list ?? [], qrEdit: v.qrEdit ? () => v.qrEdit?.() : undefined,
    openTpl: () => v.openTpl(),
    warnOn: waShut, warnText: !waShut ? "" : isMs ? msShutText(v.msShut as string) : waShutText(v.waShut as string), warnBtn: waShut && !isMs && v.tplOn !== false, alertIcon: ALERT_ICON, tplOn: v.tplOn !== false && !v.blocked, tplOff: v.tplOn === false && !v.blocked,
    // Blocked on Facebook: the cold card says so, with no template button (shared/fb-blocked.ts).
    coldTitle: v.blocked ? FB_BLOCKED : "This chat is cold", coldSub: v.blocked ? FB_BLOCKED_SUB : v.coldSub ?? "",
    recTime: v.rec?.time ?? "", recCancel: () => d.recCancel(), trashRef: d.trashRef,
    recSlide: `translateX(${d.slide}px)`, recHintC: d.slide <= -70 ? "var(--crm-oxblood)" : "var(--crm-muted)",
  };
}
