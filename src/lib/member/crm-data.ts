/**
 * The redesigned CRM's data (Claude Design handoff, 2026-10-09): everything one
 * person's CRM reads, as the screens use it. The rows come from crm-actions.ts
 * under the member's own session (row level security decides what comes back);
 * this file only reshapes them, so every rule is tested. The demo builds the
 * same shape (crm-demo-data.ts).
 */
import { CRM_LOST_REASONS, type CrmLead, type CrmLostReason, type CrmMessage, type CrmStatus } from "./crm";
import type { CrmRole } from "./crm-team";
import { goneAtMeta } from "@/lib/whatsapp/media";
import type { CrmContactRow, CrmMessageRow, CrmPeopleRow } from "./crm-live";
import type { TemplateParts } from "@/lib/whatsapp/template-import";
import type { SourceBrand } from "./crm-source";

export type CrmChannel = "whatsapp" | "messenger";

/**
 * Somebody opened to the CRM across teams (2026-11-12 — the owner: "不能view as" Josiah and Wei Jie, Marketing's
 * managers given CRM · View in People › Permissions): no CRM role, so never in `people` — no picker, team, split or
 * count meets them — but View as lists them, read-only, with what their own cells give.
 */
export interface CrmViewer {
  id: string;
  name: string;
  title: string;
  can: CrmCan;
}

export interface CrmPerson {
  id: string;
  name: string;
  role: CrmRole;
  uplineId: string | null;
  fullTime: boolean;
  /** Their title in People ("Senior Revenue Specialist"); the CRM shows it. Empty = the role's own name. */
  title?: string;
  /** Can sign in (People names a login) — false reads "No CRM login" (mig 20261109100000; before it, true). */
  login?: boolean;
  /** Up next's / People's Pause: no ad leads until Resume (crm_staff.paused). */
  paused?: boolean;
  /**
   * The CRM brands they hold (crm_brands_of_user, mig 20261124200000): a view lists only its own brand's people. Null —
   * no login, or a database before it — reads as IR's (lib/member/crm-view.ts › brandsOfPerson).
   */
  brands?: SourceBrand[] | null;
  /**
   * Their line in each brand's own chart (crm_people, mig 20261127170000; the owner, 2026-11-27: "need follow by dc
   * heirachy"): The Conts' is IR's Staff Hierarchy, Dream Crafter's DC's. A view draws its people from its brand's line
   * (lib/member/crm-view.ts › inView); absent — a database before it — the top-level role and upline (IR's) stand for all.
   */
  lines?: Partial<Record<SourceBrand, CrmPersonLine>>;
}

/** A person's place in one chart: their role there, whom they report to there, their title there. */
export interface CrmPersonLine { role: CrmRole; uplineId: string | null; title: string }

/**
 * Appointment types beside Showroom (mig 20261025040000; the owner, 2026-10-24: set on the desktop's Showrooms › Appointment
 * types, "做成類似customer form 一樣的"): each online or at a place, with its own questions. An online type sends its first
 * Link answer to the customer as the meeting link; a place type its Place answer as the location; the rest is staff-only.
 */
export type ApptFieldKind = "text" | "long" | "link" | "number" | "choice" | "place";
export interface ApptField { id: string; label: string; kind: ApptFieldKind; required?: boolean; options?: string[] }
export interface ApptType { id: string; label: string; on: boolean; base: "online" | "place"; fields: ApptField[] }
export const APPT_FIELD_KINDS: { k: ApptFieldKind; label: string }[] = [
  { k: "text", label: "Short text" }, { k: "long", label: "Long text" }, { k: "link", label: "Link" },
  { k: "number", label: "Number" }, { k: "choice", label: "Choice" }, { k: "place", label: "Place (sent to the customer)" },
];
/** The two built in, as crm_appt_types_in_force() has them. */
export const DEFAULT_APPT_TYPES: ApptType[] = [
  { id: "online", label: "Online", on: true, base: "online", fields: [{ id: "link", label: "Meeting link", kind: "link" }, { id: "remarks", label: "Remarks", kind: "long" }] },
  // A phone call (the owner, 2026-11-19: right of Online — the date, the time and remarks).
  { id: "phone", label: "Phone", on: true, base: "place", fields: [{ id: "remarks", label: "Remarks", kind: "long" }] },
  { id: "other", label: "Other", on: true, base: "place", fields: [{ id: "place", label: "Place", kind: "place", required: true }, { id: "remarks", label: "Remarks", kind: "long" }] },
];
/** crm_appt_types_read()'s answer as types; anything else = the two built in. */
export function apptTypesFrom(raw: unknown): ApptType[] {
  if (!Array.isArray(raw)) return DEFAULT_APPT_TYPES;
  const kinds = new Set(APPT_FIELD_KINDS.map(k => k.k));
  return raw.filter((t): t is ApptType => !!t && typeof t === "object" && typeof (t as ApptType).id === "string" && typeof (t as ApptType).label === "string")
    .map(t => ({ id: t.id, label: t.label, on: t.on !== false, base: t.base === "online" ? "online" : "place",
      fields: (Array.isArray(t.fields) ? t.fields : []).filter(f => f && typeof f.id === "string" && kinds.has(f.kind)).map(f => ({ id: f.id, label: String(f.label ?? ""), kind: f.kind, ...(f.required ? { required: true } : {}), ...(Array.isArray(f.options) ? { options: f.options.map(String) } : {}) })) }));
}
/** An instant as the office writes it: "2026-11-06T09:00". */
export const officeStamp = (iso: string | null | undefined): string | null => (iso ? new Date(new Date(iso).getTime() + 8 * 3_600_000).toISOString().slice(0, 16) : null);

/** The customers less the ones from an ad hidden from Ads Performance (crm_hide_ad) — Insight leaves them out too (the owner, 2026-10-24: "這裡的數據也是要減掉hide 的廣告"). */
export function withoutHiddenAds(d: CrmData): CrmData {
  const hid = d.adNames ? new Set(Object.entries(d.adNames).filter(([, n]) => n.hidden).map(([id]) => id)) : null;
  return hid?.size ? { ...d, customers: d.customers.filter(c => !(c.adId && hid.has(c.adId))) } : d;
}
/** What a typed appointment keeps, as crm_appt_values() works it out: kind, the name it goes by, link, place, remarks. */
export function apptValues(t: ApptType, answers: Record<string, string>): { kind: "online" | "other"; name: string; link?: string; place?: string; remarks?: string } {
  const v = (f: ApptField) => (answers[f.id] ?? "").trim();
  const link = t.base === "online" ? t.fields.filter(f => f.kind === "link").map(v).find(Boolean) : undefined;
  const place = t.base === "place" ? t.fields.filter(f => f.kind === "place").map(v).find(Boolean) : undefined;
  const remarks = (answers.remarks ?? "").trim() || undefined;
  return { kind: t.base === "online" ? "online" : "other", name: t.base === "online" ? t.label : place ?? t.label, ...(link ? { link } : {}), ...(place ? { place } : {}), ...(remarks ? { remarks } : {}) };
}

export interface CrmCard {
  kind: "Confirmed" | "Updated" | "Cancelled" | "Reminder"; start: string; room: string; addr: string;
  /** An appointment online or elsewhere (2026-10-24): what it is, and an online one's meeting link. */
  mode?: "online" | "other"; link?: string;
}

export interface CrmChatMessage {
  id: string;
  from: "lead" | "me";
  kind: string;
  text: string;
  at: string;
  /** "sending": on screen at once while it goes (user 2026-10-13: sending felt slow); never stored. */
  status?: "sending" | "sent" | "delivered" | "read" | "failed";
  error?: string;
  /** Who of us wrote it (staff id) when the server knows — "Sent by" shows when it is not the customer's own person. */
  by?: string;
  auto?: boolean;
  /** 3 or 5: the CRM's own follow-up template of that day. */
  followDay?: number;
  replyTo?: string;
  myReaction?: string;
  /** The customer's reaction to this message (mig 20261025050000). */
  theirReaction?: string;
  card?: CrmCard;
  media?: { kind: "image" | "video" | "audio" | "file"; url: string; name?: string; mime?: string;
    /** A customer's file Meta no longer serves and we never kept (2026-11-10): the chat draws "no longer available". */
    gone?: "whatsapp" | "messenger" };
  /** A call the customer made that we missed (Messenger, 2026-11-09) — drawn as Messenger's missed call with Call back. */
  call?: CrmMissedCall;
}

/**
 * A customer's Messenger call (the owner, 2026-11-09: Ly Loong's empty 10:06 "这个是客户打了 miss call 进来，可以一摸一样显示在
 * crm 中，业务能打回去"). Meta sends a Page no call event; the call reaches the webhook as a message with nothing in it, and the
 * Graph API holds nothing for it either. A Page cannot place a Messenger call through the API, so Call back opens the
 * conversation in Meta Business Suite (its call button calls them back on Messenger), and the customer's phone when known.
 */
export interface CrmMissedCall { thread: string; phone?: string }

/** The customer's Messenger conversation in Meta Business Suite — on a phone it opens the Business Suite app. */
export const businessSuiteThread = (page: string, psid: string) =>
  `https://business.facebook.com/latest/inbox/all?asset_id=${encodeURIComponent(page)}&mailbox_id=${encodeURIComponent(page)}&selected_item_id=${encodeURIComponent(psid)}&thread_type=FB_MESSAGE`;

export interface CrmDetails { type: string; size: string; loc: string; req: string; budget: string }

export interface CrmCustomer {
  id: string;
  name: string;
  phone: string;
  channel: CrmChannel;
  /** The WhatsApp number id or Page id the customer wrote to — its source (lib/member/crm-source.ts). */
  accountId?: string | null;
  adId: string | null;
  ad: string;
  /** What Meta sent as the ad's headline ("Chat with us"); `ad` is the ad's name where it has one (crm_ad_names). */
  adHeadline?: string;
  /** Meta's link to the ad (its video or picture), when the customer came from one. */
  adUrl?: string | null;
  /** The ad's kind, "video" or "image", when Meta said (mig 20261015210000). */
  adMedia?: "video" | "image" | null;
  status: CrmStatus;
  lost?: { reason: CrmLostReason; note?: string };
  previous?: "won" | "lost";
  wonAmount: number | null;
  assignedTo: string | null;
  /** Over the limit (rev 1011 §6.6): a By max team was full, so the customer waits, kept in that team, nobody yet. */
  held?: boolean;
  heldTeam?: string | null;
  /** When the customer was given to them, and by whom (null: the CRM dealt it) — the bell's "new enquiry for you". */
  assignedAt?: string | null;
  assignedBy?: string | null;
  teamId: string | null;
  lastCustomerAt: string | null;
  createdAt: string;
  unread: number;
  details: CrmDetails;
  /** CRM Desktop rev 1 (B5): answers to the fields the Principal / Director added to the Customer info form. */
  extra?: Record<string, string>;
  /** A lead form ad's answers (2026-10-30): a Messenger lead ad's or a Facebook Instant Form's, as Meta sent them. */
  leadForm?: CrmLeadForm;
  /** Book visit's customer form was saved once (then a booking goes straight to the time). */
  detailsSaved: boolean;
  messages: CrmChatMessage[];
}

export type CrmVisitState = "booked" | "attended" | "no_show" | "cancelled";
export interface CrmVisit {
  id: string;
  customerId: string;
  showroomId: string;
  start: string;
  minutes: number;
  state: CrmVisitState;
  outcome: "follow_up" | "won" | "lost" | "rebooked" | null;
  remindedAt: string | null;
  /** Online or somewhere else instead of a showroom (the owner, 2026-10-24; mig 20261025020000): its link, its place, the
   * salesperson's remarks. Such a visit's showroomId names a room made for it (`virtual`, not active) so every place that
   * names a visit by its room reads "Online meeting" or the place. */
  kind?: "online" | "other";
  link?: string;
  place?: string;
  remarks?: string;
  /** Its appointment type (an id of ApptType; mig 20261025040000), the name it goes by, and every answer typed. */
  typeId?: string;
  label?: string;
  answers?: Record<string, string>;
  /** The unit’s key handed over with a photo (the owner, 2026-10-28; mig 20261028130000): collected before the visit, returned
   * after it — each a file in crm-media under the customer’s folder. A Show up needs the key returned; a No show too once collected. */
  keyOut?: CrmKeyPhoto;
  keyBack?: CrmKeyPhoto;
  /** A visit marked Won carries its quotation and bank slip (the owner, 2026-11-19; mig 20261119230000) — files in crm-media
   * under the customer's folder, both required before Won. */
  wonFiles?: { quote: CrmWonFile; slip: CrmWonFile };
}
export interface CrmWonFile { path: string; name: string }
/** `by`: the staff member who took the photo (crm_appointments.key_*_by). */
export interface CrmKeyPhoto { path: string; at: string; by?: string | null }

/**
 * A closure from a to b (YYYY-MM-DD). With hours, only those hours each day; without, the whole day. Hours come two
 * ways and both count: t1 / t2 (one window — the phone panel's Blocked time slots, round 2) and ranges (several — the
 * desktop's Showrooms editor, CRM Desktop rev 1). crm_slot_check reads both (mig 20261013220000); use blockHours().
 */
export interface CrmBlock { a: string; b: string; why: string; t1?: string; t2?: string; ranges?: { f: string; t: string }[] }
/** A closure's hours, whichever way they were written; none = the whole day. */
export const blockHours = (b: CrmBlock): { f: string; t: string }[] =>
  [...(b.ranges ?? []).filter(g => g.f && g.t), ...(b.t1 && b.t2 ? [{ f: b.t1, t: b.t2 }] : [])];
export interface CrmRoom {
  id: string;
  name: string;
  active: boolean;
  address: string;
  /** "HH:MM" every day, or "HH:MM@0123456" on those weekdays (0 = Monday). */
  slots: string[];
  cap: number;
  /** Closed every week: 0 = Sunday … 6 = Saturday (Date.getDay). */
  weekly: number[];
  blocks: CrmBlock[];
  /** CRM Desktop rev 1 (B4): the showroom's photo (a signed link) and map links typed over the address's own. */
  photo?: string | null;
  mapGoogle?: string | null;
  mapWaze?: string | null;
  /** v2 frame 07: staff only — never sent to a customer; shown to sales in Book visit. */
  remarks?: string;
  /** Deleted (soft): left out of every list, kept so past visits keep the showroom's name. */
  deleted?: boolean;
  /** Made for one online / elsewhere visit (crmDataFromRows), never a showroom: no list, picker or count shows it. */
  virtual?: boolean;
  /** The unit's key is handed over here (the owner, 2026-10-29; mig 20261029100000): a visit takes the key photos on the phone
   * and is marked Show up only with the key returned (No show too once collected). Off, a visit is marked as before. */
  keys?: boolean;
  /** The sub-department whose list it is on (mig 20261124210000 — "IR 是 IR，DC 是 DC"); none read: the CRM's own (`scope`). */
  sub?: string | null;
}
/** Hidden by the Principal (the owner, 2026-12-21): closed but not deleted — in Settings alone; no list or Book visit offers it,
 * and crm_slot_check refuses it. Its booked visits stay. */
export const roomHidden = (r: Pick<CrmRoom, "active" | "deleted" | "virtual"> | null | undefined): boolean => !!r && !r.active && !r.deleted && !r.virtual;
/** The showrooms Settings › Showrooms lists: the open ones and the hidden ones. */
export const settingsRooms = (rooms: CrmRoom[]): CrmRoom[] => rooms.filter(r => r.active || roomHidden(r));

export interface CrmPrefs { pinned: boolean; muted: boolean; hidden: boolean; blocked: boolean; pinnedMessageId: string | null; /** Marked unread by this person (swipe right › Unread, 2026-10-14); opening the chat takes it off. */ markedUnread?: boolean }
export interface CrmLabel { id: string; name: string; color: string }
export interface CrmQuickReply { id: string; shortcut: string; message: string }
/** A booking a partner made through its link (mig 20261029190000): it takes its slot on the calendar; no CRM customer. */
export interface CrmPartnerBooking {
  id: string; ref: string; partner: string; showroomId: string; start: string; minutes: number; state: "booked" | "cancelled";
  booker: string; bookerPhone: string; customer: string; customerPhone: string; info: Record<string, string>; remarks: string; note: string; createdAt: string;
}
/** A member's leave (mig 20261029220000): no new lead goes to them from the first day to the last, both included. */
/** Since mig 20261108120000 a leave has a time and a reason (`fromAt` / `toAt`, the office's "2026-11-06T09:00"); `from` / `to` are their days. */
export interface CrmLeave { id: string; staffId: string; from: string; to: string; note: string; fromAt: string; toAt: string; reason: "Annual" | "Sick" | "Training" | "Other" }
/** One Up next action on the record (crm_events, kind up_next): who, when, what, before and after. */
export interface CrmUpNextEvent { id: number; at: string; actor: string | null; action: string; staff: string | null; ad: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
/** A partner's booking link (CRM · Manage only). */
export interface CrmPartnerLink { id: string; name: string; code: string; on: boolean; /** Its sub-department (mig 20261124210000): its showrooms and booking form are that one's. */ sub?: string | null }

export interface CrmAutoReply { on: boolean; text: string; img?: string | null; imgName?: string }
export interface CrmAutoReplySet {
  welcome: CrmAutoReply;
  after: CrmAutoReply & { from: string; to: string };
  /** Away / holiday (2026-10-24, the owner: "休假 / 不在时段 增加這個"): from and to are the office's date and time,
   * "2026-12-24T18:00"; inside them it is sent in place of the after-hours reply. */
  away?: CrmAutoReply & { from: string; to: string };
  kws: (CrmAutoReply & { id: string; words: string })[];
}

export interface CrmInvite {
  id: string;
  kind: "share" | "move";
  customerId: string;
  customerName: string;
  from: string;
  to: string;
  state: "pending" | "accepted" | "declined";
  createdAt: string;
  decidedAt: string | null;
}
export interface CrmShare { customerId: string; staffId: string; invitedBy: string | null; joinedAt: string }
export interface CrmEvent {
  id: number;
  kind: "won" | "lost" | "moved" | "shared" | "share_declined" | "move_declined"
    // CRM Desktop rev 1 (B1 / B2, mig 20261013100000): a customer's journey, and the Control panel's reminders.
    | "assigned" | "first_reply" | "appt_booked" | "appt_changed" | "appt_cancelled" | "visit" | "status" | "reminded";
  customerId: string;
  actor: string | null;
  owner: string | null;
  data: Record<string, unknown>;
  at: string;
}

/** Ads to teams (mig 20261009180000): how one ad's enquiries are dealt. */
export interface CrmAdRule {
  adId: string; label: string; mode: "even" | "split" | "people"; split: Record<string, number>; pm: "cnt" | "pct"; pp: Record<string, number>; startedAt: string;
  /** By team, inside each team (rev 1011 §6.6): Evenly · By % (the default) · By max. Absent = By % with an even split. */
  tm?: Record<string, "even" | "pct" | "cnt">;
  /** Counted together with the other together ads — saved by "Save and apply to all" (2026-10-24, mig 20261025121500): the
   *  next lead of any of them goes by all of their leads this month. Absent = apart, the ad counts only its own. */
  together?: boolean;
}
/** Full time lead allocation for one team: on these weekdays (0 = Monday) the full-time RS take their maximum or % first. */
/** rev 1011 §6.2: "turns" — vals[staff][day] = 1 where ticked; one ticked gets that day's leads, two or more take turns. */
export interface CrmFtRule { tlId: string; mode: "cnt" | "pct" | "turns"; days: number[]; vals: Record<string, Record<string, number>> }

/**
 * What the signed-in person may do in the CRM — their CRM cells in the
 * permission matrix (crm_my_can, mig 20261010030000). The database refuses
 * the rest whatever the screens draw; the screens only stop offering it.
 */
export interface CrmCan {
  /** CRM · View at All: everybody's customers — the Control panel. */
  viewAll: boolean;
  /** CRM · Edit at Own: work their own line's customers. */
  editOwn: boolean;
  /** CRM · Edit at All: act in anybody's chat. */
  editAll: boolean;
  /** CRM · Manage: assignment, ads, full time, showrooms. */
  manage: boolean;
}

/**
 * Before the database answered (a page left open across the release): what the
 * CRM role gave until 2026-10-10 — the Boss and the HOD everything, a
 * salesperson their own line.
 */
export function canFromRole(role: CrmRole | null): CrmCan {
  if (role === "boss" || role === "hod") return { viewAll: true, editOwn: true, editAll: true, manage: true };
  return { viewAll: false, editOwn: !!role, editAll: false, manage: false };
}

/**
 * Who reads the ads' figures — Ads Performance, Insight's Ads, Reports — and Meta's numbers behind them: CRM · Manage, or
 * CRM · View at All, read-only (2026-11-12 — the owner, of Marketing's managers given CRM · View · All: "看不到CRM的ads 功能").
 * Every change to an ad (its name, hiding it, adding one, its split) stays CRM · Manage's.
 */
export const readsAds = (can: CrmCan): boolean => can.manage || can.viewAll;

export function canFrom(value: unknown, role: CrmRole | null): CrmCan {
  if (!value || typeof value !== "object") return canFromRole(role);
  const v = value as Record<string, unknown>;
  return { viewAll: v.viewAll === true, editOwn: v.editOwn === true, editAll: v.editAll === true, manage: v.manage === true };
}

export interface CrmData {
  /**
   * The Revenue app's view this CRM is held to (2026-11-23 — the owner: "IR 的 view 就只可以看到 IR，DC 就只可以看到 DC，同等的 fair
   * 也只能看到 fair"; lib/member/crm-view.ts › inView): its brands — IR's The Conts, DC's Dream Crafter, Fair none — and the
   * people who hold one of them. Absent: no view (every brand one holds). While it is set no screen offers a brand to pick.
   */
  view?: { brands: SourceBrand[]; people: string[]; /** The view's sub-department: its Management (settings, showrooms, forms, templates, booking link). */ sub?: string | null };
  /**
   * The CRM's own sub-department (crm_scope(), IR — mig 20261124210000): a showroom, form, template or link read with no
   * sub-department is its. Absent before the migration: no list is held to a sub-department.
   */
  scope?: string | null;
  /** Settings › General and the appointment types of every sub-department, by its id (crm_settings_read's `bySub`). */
  settingsBySub?: Record<string, CrmSettings>;
  apptTypesBySub?: Record<string, ApptType[]>;
  viewerId: string | null;
  /** Their CRM cells (crm_my_can). */
  can: CrmCan;
  setup: "not_linked" | "no_role" | null;
  people: CrmPerson[];
  /** View as's cross-team viewers (CrmViewer) — only for whoever sees everybody's CRM; none before mig 20261112010000. */
  viewers?: CrmViewer[];
  customers: CrmCustomer[];
  visits: CrmVisit[];
  rooms: CrmRoom[];
  prefs: Record<string, CrmPrefs>;
  hiddenMessages: string[];
  /** One's own starred messages (the message menu's Star, 2026-10-14). */
  starredMessages?: string[];
  labels: CrmLabel[];
  customerLabels: Record<string, string[]>;
  quickReplies: CrmQuickReply[];
  /** Partners' bookings through their links (mig 20261029190000) and the links themselves (CRM · Manage). */
  partnerBookings?: CrmPartnerBooking[];
  partnerLinks?: CrmPartnerLink[];
  /** Members' leave that has not ended (mig 20261029220000). */
  leaves?: CrmLeave[];
  /** Up next's actions, for the Audit log (CRM · Manage reads them). */
  upNextEvents?: CrmUpNextEvent[];
  /** Leaders CRM › Settings › Up next lets act on their people. */
  upNextStaff?: string[];
  /** Messenger customers Facebook says the Page cannot reply to (blocked on Facebook; mig 20261108150000), by contact id. */
  messengerBlocked?: string[];
  autoReplies: CrmAutoReplySet;
  /** Other people's auto-replies, for View as (read only) — only for whoever sees everybody's CRM. */
  autoRepliesOf?: Record<string, CrmAutoReplySet>;
  invites: CrmInvite[];
  shares: CrmShare[];
  events: CrmEvent[];
  notifsSeenAt: string | null;
  /** Notifications read one by one (the Control panel). */
  notifRead: string[];
  adRules: CrmAdRule[];
  /**
   * An ad's name by its id (mig 20261016120000, crm_ad_names): one the Principal / Director gave it, else Meta's once
   * ads_read is granted. A customer's `ad` already reads it; `adHeadline` keeps what Meta sent.
   */
  /** A showroom's unsaved draft (mig 20261103100000, CRM · Manage only): by its id, 'new' for one not added yet. */
  roomDrafts?: Record<string, { draft: unknown; by: string | null; at: string }>;
  adNames?: Record<string, { name: string; source: "manual" | "meta"; status?: string | null; statusAt?: string | null; added?: boolean; startAt?: string | null; endAt?: string | null; pageId?: string | null; pageName?: string | null; /** Taken off Ads performance (crm_hide_ad, 2026-10-24); its leads stay. */ hidden?: boolean }>;
  /** Members locked out of the dealing for now (mig 20261022130000, crm_staff.locked): off Assignment's lists. */
  lockedStaff?: string[];
  ftRules: CrmFtRule[];
  /** Cold lead templates (rev 1011, mig 20261011140000): every one for the Control panel, Approved + On for everybody else. */
  templates?: CrmTemplate[];
  /** CRM · Manage: Meta's WhatsApp Manager list of the templates, to follow their review (2026-11-04). */
  templatesUrl?: string | null;
  /** CRM Desktop rev 1 (B3): notifications this person deleted (their own; keys as notifRead's). */
  notifDeleted?: string[];
  /** The chat composer's Recents (mig 20261014251500): this person's recent emoji, most recent first. */
  recentEmoji?: string[];
  /** One's own screen choices kept on the server (mig 20261110120000, crm_save_ui_pref): adsFigures, reportCols. */
  uiPrefs?: Record<string, unknown>;
  /** CRM Desktop rev 1 (B5): the Customer info form the Principal / Director set — every salesperson's Customer info follows it. */
  forms?: CrmForm[];
  /** The booking link's forms (mig 20261030040000, crm_forms.kind = 'booking'), the one in use first — what /b/<code> asks. */
  bookingForms?: CrmForm[];
  /** CRM Desktop rev 1 (B6): notes on customers, newest first. */
  notes?: CrmNote[];
  /** Settings › General (mig 20261018100000, crm_settings_read): the reply lines, the template button, auto-assign. */
  settings?: CrmSettings;
  /** The appointment types beside Showroom (mig 20261025040000); the two built in until it is read. */
  apptTypes?: ApptType[];
}

/** Settings › General, editable round 1 (the owner, 2026-10-18: "可以，照这三项做"). */
export interface CrmSettings {
  replySoonH: number;
  replyUrgentH: number;
  replyOverdueH: number;
  /** The template button on a cold chat. */
  suggestTemplate: boolean;
  /** Off: a new lead is dealt to nobody and waits in the Team inbox to be sent by hand. */
  autoAssign: boolean;
  /** Off: no phone is told of a customer's message (the CRM's inbox is untouched). */
  pushMessages: boolean;
  /** Off: no reminders — the hourly sweep's pushes, and the screens' own. */
  reminders: boolean;
  /** v2 frame 10 (mig 20261024170000): a manager's CRM alerts also tell of their own people's chats (off = one's own only). */
  teamAlerts: boolean;
  /** v2 frame 10: off — no auto-reply for anyone, even one set in a Profile. */
  sendAutoReply: boolean;
  /** The template an Instant Form lead is sent at once, by its "Preferred language" (mig 20261130041254); absent before it. */
  formTemplate?: CrmFormTemplate | null;
  /** Cold lead templates' categories, in order (mig 20261211120000) — each sub-department's own; absent before it. */
  templateGroups?: CrmTemplateGroup[];
  /** The day 3 and day 5 templates the CRM sends by itself (mig 20261222080000); absent before it. */
  followUp?: CrmFollowUp | null;
}

/** Settings › Cold lead templates' "Follow up by itself": a crm_templates id per day and language, null = none. */
export interface CrmFollowUp { on: boolean; d3: { zh: string | null; en: string | null }; d5: { zh: string | null; en: string | null } }

/** The database's follow_up, read softly: anything but an object is none (off). */
export function followUpFrom(raw: unknown): CrmFollowUp | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>, id = (v: unknown) => (typeof v === "string" && v ? v : null);
  const day = (v: unknown) => { const d = (v && typeof v === "object" ? v : {}) as Record<string, unknown>; return { zh: id(d.zh), en: id(d.en) }; };
  return { on: r.on === true, d3: day(r.d3), d5: day(r.d5) };
}

/** A category the owner puts cold lead templates in (2026-12-11); a template may be in several. */
export interface CrmTemplateGroup { id: string; name: string }

/** The database's template_groups, read softly: an array of {id, name}; anything else is none. */
export function templateGroupsFrom(raw: unknown): CrmTemplateGroup[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap(g => {
    const r = g && typeof g === "object" ? (g as Record<string, unknown>) : null;
    return r && typeof r.id === "string" && typeof r.name === "string" ? [{ id: r.id, name: r.name }] : [];
  });
}

/** Settings › Cold lead templates' "Send a template when a form comes in": a crm_templates id per language, null = none. */
export interface CrmFormTemplate { on: boolean; zh: string | null; en: string | null; other: string | null }

/** The database's form_template, read softly: anything but an object is none (off). */
export function formTemplateFrom(raw: unknown): CrmFormTemplate | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>, id = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { on: r.on === true, zh: id(r.zh), en: id(r.en), other: id(r.other) };
}

/** What the CRM did before Settings were stored — and what it reads when the database gives nothing. */
export const DEFAULT_CRM_SETTINGS: CrmSettings = { replySoonH: 3, replyUrgentH: 6, replyOverdueH: 9, suggestTemplate: true, autoAssign: true, pushMessages: true, reminders: true, teamAlerts: false, sendAutoReply: true };

/** The database's answer, checked: the three lines rising within 1–24 h, else today's values. */
export function settingsFrom(raw: unknown): CrmSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isInteger(v) ? v : d);
  const D = DEFAULT_CRM_SETTINGS;
  const s = n(r.replySoonH, D.replySoonH), u = n(r.replyUrgentH, D.replyUrgentH), o = n(r.replyOverdueH, D.replyOverdueH);
  const lines = s >= 1 && u > s && o > u && o <= 24 ? { replySoonH: s, replyUrgentH: u, replyOverdueH: o } : { replySoonH: D.replySoonH, replyUrgentH: D.replyUrgentH, replyOverdueH: D.replyOverdueH };
  // The form template is each sub-department's own (crm_sub_settings_json): crm_settings_read's top level carries none, so
  // the CRM's own reads its sub-department's (the scope's) row; a database before the migration has none.
  const own = typeof r.scope === "string" && r.bySub && typeof r.bySub === "object" ? (r.bySub as Record<string, unknown>)[r.scope] : null;
  const ownOf = (k: string) => (own && typeof own === "object" ? (own as Record<string, unknown>)[k] : null);
  const ft = formTemplateFrom(r.formTemplate ?? ownOf("formTemplate"));
  const tg = templateGroupsFrom(r.templateGroups ?? ownOf("templateGroups"));
  const fu = followUpFrom(r.followUp ?? ownOf("followUp"));
  return { ...lines, suggestTemplate: r.suggestTemplate !== false, autoAssign: r.autoAssign !== false, pushMessages: r.pushMessages !== false, reminders: r.reminders !== false, teamAlerts: r.teamAlerts === true, sendAutoReply: r.sendAutoReply !== false,
    ...(ft ? { formTemplate: ft } : {}), ...(tg ? { templateGroups: tg } : {}), ...(fu ? { followUp: fu } : {}) };
}

/**
 * crm_settings_read()'s every sub-department (mig 20261124210000 — "IR 是 IR，DC 是 DC，包括 setting 等等都要分开"): each one's
 * Settings › General and appointment types by its id, and the CRM's own id (IR's). Nothing before the migration.
 */
export function subSettingsFrom(raw: unknown): Pick<CrmData, "scope" | "settingsBySub" | "apptTypesBySub"> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.scope !== "string" || !r.bySub || typeof r.bySub !== "object") return {};
  const settingsBySub: Record<string, CrmSettings> = {}, apptTypesBySub: Record<string, ApptType[]> = {};
  for (const [id, v] of Object.entries(r.bySub as Record<string, unknown>)) {
    settingsBySub[id] = settingsFrom(v);
    const types = v && typeof v === "object" ? (v as Record<string, unknown>).apptTypes : null;
    if (Array.isArray(types)) apptTypesBySub[id] = apptTypesFrom(types);
  }
  return { scope: r.scope, settingsBySub, apptTypesBySub };
}

/** A form's field (CRM Desktop rev 1, H3). `id` of a built-in field is the customer's own column (name, phone, type, size, loc, req, budget). */
export interface CrmFormField {
  id: string; label: string; type: "Text" | "Long text" | "Choice" | "Number" | "Phone" | "Date" | "Range"; req: 0 | 1; locked?: 1; ph?: string; opts?: string[]; isNew?: 1;
  /** Kept only for its place (2026-10-16): filled by the CRM (First contact, Platform …) or the chat's own (Status) — never asked. */
  sys?: 1;
}
export interface CrmForm {
  id: string; name: string; base?: boolean;
  /** `page` / `pageTitle`: the page a section is on (0 = the first) since the paged form (2026-10-16); none — one page. */
  sections: { id: string; title: string; fields: CrmFormField[]; page?: number; pageTitle?: string }[];
  /** Its sub-department (mig 20261124210000); none read: the CRM's own (`scope`). */
  sub?: string | null;
}
/** A lead form ad's answers on a customer (2026-10-30). */
export interface CrmLeadForm { kind: "messenger" | "instant"; complete: boolean; at: string | null; answers: { q: string; a: string }[] }
export interface CrmNote { id: string; customerId: string; by: string | null; text: string; at: string }

/** A cold lead template. `body` writes the customer's first name as {name}; `metaName` is what Meta keeps it by. */
export interface CrmTemplate {
  id: string; name: string; ch: "whatsapp" | "messenger"; st: "draft" | "review" | "approved" | "rejected"; body: string; on: boolean;
  metaName: string | null; language: string; reason: string | null;
  /** Meta's category: MARKETING or UTILITY (2026-11-04; a row read before has none → MARKETING). */
  category?: string;
  /**
   * Imported from Meta (2026-11-19): 'meta' — its words are edited in WhatsApp Manager; `parts` = its header, footer and
   * buttons; `headerName` = the picture / video / PDF attached for a header that is a file (null = none yet).
   */
  source?: "crm" | "meta"; parts?: TemplateParts; headerName?: string | null;
  /** Its sub-department (mig 20261124210000): a Meta template may be on more than one's list, each its own On / Off. */
  sub?: string | null;
  /** The categories it is in (mig 20261211120000): ids of its sub-department's `templateGroups`; none = no category. */
  groups?: string[];
}

/* ── Defaults the design starts with ───────────────────────────────────── */

export const DEFAULT_LABELS: Omit<CrmLabel, "id">[] = [
  { name: "Hot lead", color: "#BD4A19" }, { name: "VIP", color: "#A46312" },
  { name: "Price enquiry", color: "#387557" }, { name: "Follow up later", color: "#2F8FD8" },
];
export const LABEL_SWATCHES = ["#BD4A19", "#A46312", "#387557", "#2F8FD8", "#7A4FB5", "#806B60"];

export const DEFAULT_QUICK_REPLIES: Omit<CrmQuickReply, "id">[] = [
  { shortcut: "Price", message: "Our prices depend on size and design. Share your measurements and we'll send a quote." },
  { shortcut: "Hours", message: "Thanks for your message! We're open 8am–8pm daily and will reply first thing tomorrow." },
];

/** Everyone starts with auto-replies empty and off (user 2026-10-09); they write and switch on their own. */
export const DEFAULT_AUTO_REPLY_SET: CrmAutoReplySet = {
  welcome: { on: false, text: "" },
  after: { on: false, text: "", from: "08:00", to: "20:00" },
  away: { on: false, text: "", from: "", to: "" },
  kws: [],
};

/* ── The rows, as PostgREST returns them (the new ones) ────────────────── */

export interface CrmContactRowX extends CrmContactRow {
  ad_source_url?: string | null;
  ad_media?: string | null;
  property_type?: string | null;
  unit_size?: string | null;
  unit_location?: string | null;
  requirement?: string | null;
  budget?: string | null;
  won_amount?: number | string | null;
  details_at?: string | null;
  assigned_at?: string | null;
  assigned_by?: string | null;
  /** rev 1011: "limit" while it waits Over the limit in its team (mig 20261011130000). */
  held_reason?: string | null;
  /** CRM Desktop rev 1 (B5): answers to the form's own questions. */
  extra?: Record<string, string> | null;
  lead_form?: { kind?: string; complete?: boolean; at?: string; answers?: { q?: string; a?: string }[] } | null;
}
export interface CrmMessageRowX extends CrmMessageRow {
  reply_to?: string | null;
  my_reaction?: string | null;
  their_reaction?: string | null;
  /** A customer's document's own file name, beside its caption (mig 20261027100000). */
  media_name?: string | null;
  card?: CrmCard | null;
  /** 3 or 5: a follow-up template the CRM sent by itself (mig 20261222080000). */
  follow_day?: number | null;
}
/**
 * Show-up counts a customer ONCE (the owner, 2026-10-27: "appt rate, show up rate 一个客户只记录一次"): of the visits given
 * (cancelled ones already left out), the customers with one already due (marked, or past its time), the customers who came
 * at least once, and the customers marked No show who never came.
 */
export function showUpOnce(vs: CrmVisit[], now: Date): { due: Set<string>; came: Set<string>; noshow: Set<string> } {
  const due = new Set(vs.filter(v => v.state !== "booked" || new Date(v.start) <= now).map(v => v.customerId));
  const came = new Set(vs.filter(v => v.state === "attended").map(v => v.customerId));
  const noshow = new Set(vs.filter(v => v.state === "no_show" && !came.has(v.customerId)).map(v => v.customerId));
  return { due, came, noshow };
}
/** A calendar's Show-up %, a customer once: came ÷ came or marked No show (pastAsNo: a past visit not marked counts as not come). */
export function showRateOnce(vs: CrmVisit[], now: Date, pastAsNo = false): string {
  const { came, noshow } = showUpOnce(vs, now);
  const no = pastAsNo ? new Set(vs.filter(v => new Date(v.start) < now && !came.has(v.customerId)).map(v => v.customerId)) : noshow;
  return came.size + no.size ? `${Math.round((came.size / (came.size + no.size)) * 100)}%` : "—";
}

export interface CrmVisitRow {
  id: string; contact_id: string; showroom: string; start_at: string; minutes: number; state: CrmVisitState;
  outcome?: CrmVisit["outcome"]; reminded_at?: string | null;
  kind?: string | null; meeting_link?: string | null; place?: string | null; remarks?: string | null;
  type_id?: string | null; answers?: Record<string, string> | null;
  key_out_path?: string | null; key_out_at?: string | null; key_back_path?: string | null; key_back_at?: string | null; key_out_by?: string | null; key_back_by?: string | null;
  won_quote_path?: string | null; won_quote_name?: string | null; won_slip_path?: string | null; won_slip_name?: string | null;
}
export interface CrmRoomRow {
  id: string; name: string; active: boolean; sort_order: number;
  address?: string | null; slots?: string[] | null; cap?: number | null; weekly?: number[] | null; blocks?: CrmBlock[] | null;
  /** CRM Desktop rev 1 (B4): the photo's signed link (made by the read), the map links typed over the address's own. */
  photo_url?: string | null; map_google?: string | null; map_waze?: string | null;
  /** v2 frame 07 (mig 20261024150000): staff-only remarks; a deleted showroom stays for its past visits' names. */
  remarks?: string; deleted?: boolean;
  /** Its sub-department (mig 20261124210000). */
  sub_department_id?: string | null;
  /** Hands a unit's key over (mig 20261029100000). */
  keys?: boolean;
}
export interface CrmPrefRow { contact_id: string; pinned: boolean; muted: boolean; hidden: boolean; blocked: boolean; pinned_message_id: string | null; marked_unread?: boolean }
export interface CrmInviteRow {
  id: string; kind: "share" | "move"; contact_id: string; contact_name: string; from_staff: string; to_staff: string;
  state: CrmInvite["state"]; created_at: string; decided_at: string | null;
}
export interface CrmEventRow { id: number; kind: CrmEvent["kind"]; contact_id: string; actor: string | null; owner: string | null; data: Record<string, unknown> | null; at: string }

export interface CrmDataRows {
  people: CrmPeopleRow;
  contacts: CrmContactRowX[];
  messages: CrmMessageRowX[];
  visits: CrmVisitRow[];
  rooms: CrmRoomRow[];
  prefs: CrmPrefRow[];
  hides: { message_id: string }[];
  /** One's own starred messages (mig 20261014060000); absent before it. */
  stars?: { message_id: string }[];
  partnerBookings?: { id: string; ref: string; partner: string; showroom: string; start_at: string; minutes: number | null; state: "booked" | "cancelled"; booker_name: string; booker_phone: string | null; customer_name: string; customer_phone: string | null; info: Record<string, string> | null; remarks: string | null; booker_note: string | null; created_at: string }[];
  partnerLinks?: { id: string; name: string; code: string; on: boolean; sub?: string | null }[];
  leaves?: { id: string; staff_id: string; starts_on: string; ends_on: string; note: string | null; from_at?: string | null; to_at?: string | null; reason?: string | null }[];
  upNextEvents?: { id: number; at: string; actor: string | null; data: Record<string, unknown> }[];
  upNextStaff?: string[];
  messengerBlocked?: string[];
  labels: { id: string; name: string; color: string; sort_order: number }[];
  contactLabels: { label_id: string; contact_id: string }[];
  quickReplies: { id: string; shortcut: string; message: string; sort_order: number }[];
  autoReplies: { staff_id?: string; settings: Partial<CrmAutoReplySet> }[];
  invites: CrmInviteRow[];
  shares: { contact_id: string; staff_id: string; invited_by: string | null; joined_at: string }[];
  events: CrmEventRow[];
  staffPrefs: { notifs_seen_at: string | null; notif_read?: string[] | null; notif_deleted?: string[] | null; recent_emoji?: string[] | null; ui_prefs?: Record<string, unknown> | null }[];
  /** CRM Desktop rev 1 (B5 / B6): absent where the database has none yet. */
  forms?: { id: string; name: string; sections: CrmForm["sections"] | null; sort_order: number; kind?: string | null; sub_department_id?: string | null }[];
  notes?: { id: string; contact_id: string; body: string; author: string | null; created_at: string }[];
  adNames?: { ad_source_id: string; name: string; source: string; meta_status?: string | null; status_at?: string | null; added_at?: string | null; starts_at?: string | null; ends_at?: string | null; page_id?: string | null; page_name?: string | null; hidden_at?: string | null }[];
  locked?: string[];
  /** crm_appt_types_read()'s answer (mig 20261025040000); absent before it. */
  apptTypes?: unknown;
  /** crm_settings_read()'s answer; absent before the migration. */
  settings?: unknown;
  adRules: { ad_source_id: string; ad_label: string | null; mode: CrmAdRule["mode"]; team_split: Record<string, number> | null; people_mode: "cnt" | "pct"; people: Record<string, number> | null; started_at: string; team_modes?: Record<string, "even" | "pct" | "cnt"> | null; together?: boolean | null }[];
  ftRules: { tl_id: string; mode: CrmFtRule["mode"]; days: number[] | null; vals: Record<string, Record<string, number>> | null }[];
  templates?: { id: string; name: string; channel: CrmTemplate["ch"]; body: string; status: CrmTemplate["st"]; is_on: boolean; meta_name: string | null; language: string; reject_reason: string | null; category?: string;
    source?: "crm" | "meta"; parts?: TemplateParts | null; header_path?: string | null; header_name?: string | null; sub_department_id?: string | null; group_ids?: string[] | null }[];
  /** crm_my_can()'s answer; null when the database did not give one. */
  can?: unknown;
}

/* ── Rows → screens ────────────────────────────────────────────────────── */

const CHANNEL_LABEL: Record<CrmChannel, string> = { whatsapp: "WhatsApp", messenger: "Messenger" };
const MEDIA_LABEL: Record<string, string> = {
  image: "📷 Photo", video: "🎥 Video", audio: "🎤 Voice message", document: "📄 Document",
  sticker: "Sticker", location: "📍 Location", template: "Template message",
};
const MEDIA_KIND: Record<string, NonNullable<CrmChatMessage["media"]>["kind"]> = { image: "image", sticker: "image", video: "video", audio: "audio", document: "file" };
const lostReasons = new Set<string>(CRM_LOST_REASONS.map(r => r.value));

/** What a customer's message the channel handed over empty reads as — in the chat and its inbox line. */
export const unshownWords = (ch?: string | null) =>
  ch === "whatsapp" ? "📎 Sent something WhatsApp does not pass on · see it on the WhatsApp Business app"
    : "📎 Sent something Messenger does not pass on · see it in Meta Business Suite";

export function chatMessage(row: CrmMessageRowX, channel?: string | null, who?: { page?: string | null; psid?: string | null; phone?: string | null }): CrmChatMessage {
  const label = MEDIA_LABEL[row.kind];
  // A file to show: WhatsApp's media id, our own copy of what we sent, or Messenger's address — all through our route.
  const shown = row.media_id || row.media_path || row.media_url ? MEDIA_KIND[row.kind] : undefined;
  // A template we sent is its text; media with a file is its caption; media without one is named.
  // A document with its own name kept (2026-10-27): the name is the file's, the body its caption — WhatsApp's "￼" alone is none.
  const fileName = row.media_name?.trim() || null;
  const caption = fileName ? (row.body ?? "").replace(/￼/g, "").trim() : null;
  const text = row.kind === "template" || row.kind === "text" ? row.body ?? ""
    : fileName ? (caption && caption !== fileName ? caption : "")
    : shown ? row.body ?? "" : label ? (row.body ? `${label} · ${row.body}` : label) : row.body ?? "";
  // A customer's message the channel handed over with nothing in it (the owner, 2026-11-09: "客户发的 attachment 又看不到了" —
  // Ly Loong's 10:06 came from Messenger as its id alone, and Meta's own API holds no words, file or share for it: a post or
  // reel Messenger does not pass to apps). It is named, never an empty bubble.
  const unshown = row.direction === "in" && !shown && !text.trim() && !row.card;
  // Gone at Meta (WhatsApp keeps a customer's file 7 days, Messenger until its oe=) and never kept in crm-media.
  const gone = shown && row.direction === "in" ? goneAtMeta(row) : null;
  return {
    id: row.id,
    from: row.direction === "in" ? "lead" : "me",
    kind: row.kind,
    // Messenger: the empty message is a call (above); WhatsApp keeps the words.
    text: unshown ? (channel === "messenger" ? "" : unshownWords(channel)) : text,
    ...(unshown && channel === "messenger" && who?.page && who.psid ? { call: { thread: businessSuiteThread(who.page, who.psid), ...(who.phone ? { phone: who.phone } : {}) } } : {}),
    at: row.sent_at,
    ...(shown ? { media: { kind: shown, url: `/member/crm-media/${row.id}`, ...(shown === "file" ? { name: fileName || row.body || "Document", ...(row.media_mime ? { mime: row.media_mime } : {}) } : {}), ...(gone ? { gone } : {}) } } : {}),
    ...(row.direction === "out" && row.status && row.status !== "received" ? { status: row.status } : {}),
    ...(row.error ? { error: row.error } : {}),
    ...(row.auto ? { auto: true } : {}),
    ...(row.follow_day ? { followDay: row.follow_day } : {}),
    ...(row.direction === "out" && row.sent_by ? { by: row.sent_by } : {}),
    ...(row.reply_to ? { replyTo: row.reply_to } : {}),
    ...(row.my_reaction ? { myReaction: row.my_reaction } : {}),
    ...(row.their_reaction ? { theirReaction: row.their_reaction } : {}),
    ...(row.card ? { card: row.card } : {}),
  };
}

export function customerFromRow(row: CrmContactRowX, messages: CrmMessageRowX[]): CrmCustomer {
  const reason = row.lost_reason && lostReasons.has(row.lost_reason) ? (row.lost_reason as CrmLostReason) : row.lost_reason ? "other" : null;
  return {
    id: row.id,
    name: row.name?.trim() || row.phone || "Customer",
    phone: row.phone ?? "",
    channel: row.channel,
    accountId: row.account_id ?? null,
    adId: row.ad_source_id,
    adUrl: row.ad_source_url ?? null,
    adMedia: row.ad_media === "video" || row.ad_media === "image" ? row.ad_media : null,
    ad: row.ad_headline?.trim() || (row.ad_source_id ? `Ad ${row.ad_source_id}` : `${CHANNEL_LABEL[row.channel]} · no ad`),
    adHeadline: row.ad_headline?.trim() || "",
    status: row.status,
    ...(row.status === "lost" && reason ? { lost: { reason, ...(row.lost_note ? { note: row.lost_note } : {}) } } : {}),
    ...(row.previous_status ? { previous: row.previous_status } : {}),
    wonAmount: row.won_amount == null ? null : Number(row.won_amount),
    assignedTo: row.assigned_to,
    assignedAt: row.assigned_at ?? null,
    assignedBy: row.assigned_by ?? null,
    ...(row.held_reason === "limit" ? { held: true, heldTeam: row.team_id } : {}),
    teamId: row.team_id,
    lastCustomerAt: row.last_customer_at ?? null,
    createdAt: row.created_at,
    unread: row.unread,
    details: {
      type: row.property_type ?? "", size: row.unit_size ?? "", loc: row.unit_location ?? "",
      req: row.requirement ?? "", budget: row.budget ?? "",
    },
    ...(row.extra && Object.keys(row.extra).length ? { extra: row.extra } : {}),
    ...(row.lead_form && Array.isArray(row.lead_form.answers) ? { leadForm: { kind: row.lead_form.kind === "instant" ? "instant" as const : "messenger" as const, complete: row.lead_form.complete !== false,
      at: row.lead_form.at ?? null, answers: row.lead_form.answers.filter(x => x?.q).map(x => ({ q: String(x.q), a: String(x.a ?? "") })) } } : {}),
    detailsSaved: !!row.details_at,
    messages: messages.filter(m => m.contact_id === row.id).sort((a, b) => a.sent_at.localeCompare(b.sent_at)).map(m => chatMessage(m, row.channel, { page: row.account_id, psid: row.external_id, phone: row.phone })),
  };
}

export const roomFromRow = (r: CrmRoomRow): CrmRoom => ({
  id: r.id, name: r.name, active: r.active, address: r.address ?? "",
  slots: r.slots ?? [], cap: r.cap ?? 2, weekly: r.weekly ?? [], blocks: Array.isArray(r.blocks) ? r.blocks : [],
  ...(r.photo_url ? { photo: r.photo_url } : {}), ...(r.map_google ? { mapGoogle: r.map_google } : {}), ...(r.map_waze ? { mapWaze: r.map_waze } : {}),
  ...(r.remarks ? { remarks: r.remarks } : {}), ...(r.deleted ? { deleted: true } : {}), ...(r.keys ? { keys: true } : {}),
  ...(r.sub_department_id ? { sub: r.sub_department_id } : {}),
});

export const visitFromRow = (a: CrmVisitRow): CrmVisit => {
  const custom = a.kind === "online" || a.kind === "other" ? a.kind : null;
  return {
    id: a.id, customerId: a.contact_id, showroomId: custom ? virtualRoomId(a.id) : a.showroom, start: a.start_at, minutes: a.minutes, state: a.state,
    outcome: a.outcome ?? null, remindedAt: a.reminded_at ?? null,
    ...(custom ? { kind: custom, typeId: a.type_id ?? custom, label: a.showroom, ...(a.meeting_link ? { link: a.meeting_link } : {}), ...(a.place ? { place: a.place } : {}), ...(a.answers ? { answers: a.answers } : {}) } : {}),
    ...(a.remarks ? { remarks: a.remarks } : {}),
    ...(a.key_out_path ? { keyOut: { path: a.key_out_path, at: a.key_out_at ?? "", by: a.key_out_by ?? null } } : {}),
    ...(a.key_back_path ? { keyBack: { path: a.key_back_path, at: a.key_back_at ?? "", by: a.key_back_by ?? null } } : {}),
    ...(a.won_quote_path && a.won_slip_path ? { wonFiles: { quote: { path: a.won_quote_path, name: a.won_quote_name ?? "Quotation" }, slip: { path: a.won_slip_path, name: a.won_slip_name ?? "Bank slip" } } } : {}),
  };
};
/** The room an online / elsewhere visit is named by. */
export const virtualRoomId = (visitId: string) => `visit:${visitId}`;
export function virtualRoom(v: Pick<CrmVisit, "id" | "kind" | "place" | "label">): CrmRoom {
  const name = v.label || (v.kind === "online" ? "Online meeting" : v.place || "Other place");
  return { id: virtualRoomId(v.id), name, active: false, address: v.kind === "other" ? (v.place ?? "") : "", slots: [], cap: 0, weekly: [], blocks: [], virtual: true };
}

/** Saved auto-replies over the defaults, so a half-saved set still has every part. */
export function autoReplySet(saved: Partial<CrmAutoReplySet> | undefined): CrmAutoReplySet {
  const d = DEFAULT_AUTO_REPLY_SET;
  if (!saved) return d;
  return {
    welcome: { ...d.welcome, ...(saved.welcome ?? {}) },
    after: { ...d.after, ...(saved.after ?? {}) },
    away: { ...d.away!, ...(saved.away ?? {}) },
    kws: Array.isArray(saved.kws) ? saved.kws : d.kws,
  };
}

/** A person's name as the CRM shows it — each word's first letter capital, the rest small ("Harm Hao Hong HECTOR" →
 * "Harm Hao Hong Hector"; the owner, 2026-10-23: "人名…第一個字大寫 其餘小寫，全部人名都統一"). After a hyphen or an
 * apostrophe a new word starts; scripts without case (Chinese, …) are left as they are. */
export function personName(name: string): string {
  return name.trim().toLowerCase().replace(/(^|[\s\-'’(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

const CRM_ROLES: ReadonlySet<string> = new Set<CrmRole>(["boss", "hod", "stl", "tl", "ta", "rs"]);

/** crm_people's `lines` → each brand's line, keeping only a brand and a role the CRM knows. */
export function linesFromRow(raw: Record<string, { role: CrmRole; uplineId: string | null; title?: string | null }>): Partial<Record<SourceBrand, CrmPersonLine>> {
  const out: Partial<Record<SourceBrand, CrmPersonLine>> = {};
  for (const brand of ["conts", "dc"] as const) {
    const l = raw[brand];
    if (l && CRM_ROLES.has(l.role)) out[brand] = { role: l.role, uplineId: l.uplineId ?? null, title: l.title ?? "" };
  }
  return out;
}

export function crmDataFromRows(rows: CrmDataRows): CrmData {
  const adNames: NonNullable<CrmData["adNames"]> = {};
  for (const a of rows.adNames ?? []) if (a.name?.trim()) adNames[a.ad_source_id] = { name: a.name.trim(), source: a.source === "meta" ? "meta" : "manual", ...(a.meta_status ? { status: a.meta_status, statusAt: a.status_at ?? null } : {}), ...(a.added_at ? { added: true } : {}), ...(a.starts_at || a.ends_at ? { startAt: a.starts_at ?? null, endAt: a.ends_at ?? null } : {}), ...(a.page_id ? { pageId: a.page_id, pageName: a.page_name ?? null } : {}), ...(a.hidden_at ? { hidden: true } : {}) };
  const customerLabels: Record<string, string[]> = {};
  for (const cl of rows.contactLabels) (customerLabels[cl.contact_id] ??= []).push(cl.label_id);
  return {
    viewerId: rows.people.role ? rows.people.me : null,
    can: canFrom(rows.can, rows.people.role),
    setup: !rows.people.me ? "not_linked" : !rows.people.role ? "no_role" : null,
    people: rows.people.people.map(p => ({ id: p.id, name: personName(p.name), role: p.role, uplineId: p.uplineId, fullTime: p.fullTime, title: p.title ?? "", login: p.login ?? true, paused: !!p.paused,
      ...(Array.isArray(p.brands) ? { brands: p.brands.filter((b): b is SourceBrand => b === "conts" || b === "dc") } : {}),
      ...(p.lines && typeof p.lines === "object" ? { lines: linesFromRow(p.lines) } : {}) })),
    viewers: (rows.people.viewers ?? []).map(v => ({ id: v.id, name: personName(v.name), title: v.title ?? "",
      can: { viewAll: v.reach === "all", editOwn: !!v.editOwn, editAll: !!v.editAll, manage: !!v.manage } })),
    // An ad's name (crm_ad_names) where it has one: the chat's header, Customer info, the inbox and the ad filters read
    // a customer's `ad` (the owner, 2026-10-16: "顯示廣告的名稱，不然業務也看不懂"); Meta's headline stays in adHeadline.
    customers: rows.contacts.map(c => {
      const cu = customerFromRow(c, rows.messages), nm = c.ad_source_id ? adNames[c.ad_source_id]?.name : undefined;
      return nm ? { ...cu, ad: nm } : cu;
    }),
    adNames,
    lockedStaff: rows.locked ?? [],
    visits: rows.visits.map(visitFromRow),
    rooms: [...[...rows.rooms].sort((a, b) => a.sort_order - b.sort_order).map(roomFromRow), ...rows.visits.map(visitFromRow).filter(v => v.kind).map(virtualRoom)],
    prefs: Object.fromEntries(rows.prefs.map(p => [p.contact_id, { pinned: p.pinned, muted: p.muted, hidden: p.hidden, blocked: p.blocked, pinnedMessageId: p.pinned_message_id, markedUnread: !!p.marked_unread }])),
    hiddenMessages: rows.hides.map(h => h.message_id),
    starredMessages: (rows.stars ?? []).map(s => s.message_id),
    partnerBookings: (rows.partnerBookings ?? []).map(b => ({ id: b.id, ref: b.ref, partner: b.partner, showroomId: b.showroom, start: b.start_at, minutes: b.minutes ?? 60, state: b.state,
      booker: b.booker_name, bookerPhone: b.booker_phone ?? "", customer: b.customer_name, customerPhone: b.customer_phone ?? "", info: b.info ?? {}, remarks: b.remarks ?? "", note: b.booker_note ?? "", createdAt: b.created_at })),
    partnerLinks: (rows.partnerLinks ?? []).map(l => ({ id: l.id, name: l.name, code: l.code, on: l.on, ...(l.sub ? { sub: l.sub } : {}) })),
    leaves: (rows.leaves ?? []).map(l => ({ id: l.id, staffId: l.staff_id, from: l.starts_on, to: l.ends_on, note: l.note ?? "",
      fromAt: officeStamp(l.from_at) ?? `${l.starts_on}T00:00`, toAt: officeStamp(l.to_at) ?? `${l.ends_on}T23:30`,
      reason: (["Annual", "Sick", "Training", "Other"].includes(l.reason ?? "") ? l.reason : "Other") as CrmLeave["reason"] })),
    upNextStaff: rows.upNextStaff ?? [],
    messengerBlocked: rows.messengerBlocked ?? [],
    upNextEvents: (rows.upNextEvents ?? []).map(e => ({ id: e.id, at: e.at, actor: e.actor, action: String(e.data.action ?? ""), staff: (e.data.staff as string | null) ?? null, ad: (e.data.ad as string | null) ?? null,
      before: (e.data.before as Record<string, unknown> | null) ?? null, after: (e.data.after as Record<string, unknown> | null) ?? null })),
    labels: [...rows.labels].sort((a, b) => a.sort_order - b.sort_order).map(l => ({ id: l.id, name: l.name, color: l.color })),
    customerLabels,
    quickReplies: [...rows.quickReplies].sort((a, b) => a.sort_order - b.sort_order).map(q => ({ id: q.id, shortcut: q.shortcut, message: q.message })),
    // One's own; whoever sees everybody's CRM reads everybody's rows too (mig 20261025010000), kept for View as, read only.
    autoReplies: autoReplySet((rows.autoReplies.find(r => !r.staff_id || r.staff_id === rows.people.me) ?? (rows.autoReplies.some(r => r.staff_id) ? undefined : rows.autoReplies[0]))?.settings),
    autoRepliesOf: Object.fromEntries(rows.autoReplies.filter(r => r.staff_id && r.staff_id !== rows.people.me).map(r => [r.staff_id!, autoReplySet(r.settings)])),
    invites: rows.invites.map(i => ({ id: i.id, kind: i.kind, customerId: i.contact_id, customerName: i.contact_name, from: i.from_staff, to: i.to_staff, state: i.state, createdAt: i.created_at, decidedAt: i.decided_at })),
    shares: rows.shares.map(s => ({ customerId: s.contact_id, staffId: s.staff_id, invitedBy: s.invited_by, joinedAt: s.joined_at })),
    events: rows.events.map(e => ({ id: e.id, kind: e.kind, customerId: e.contact_id, actor: e.actor, owner: e.owner, data: e.data ?? {}, at: e.at })),
    notifsSeenAt: rows.staffPrefs[0]?.notifs_seen_at ?? null,
    notifRead: rows.staffPrefs[0]?.notif_read ?? [],
    notifDeleted: rows.staffPrefs[0]?.notif_deleted ?? [],
    recentEmoji: rows.staffPrefs[0]?.recent_emoji ?? [],
    uiPrefs: rows.staffPrefs[0]?.ui_prefs ?? {},
    settings: settingsFrom(rows.settings),
    apptTypes: apptTypesFrom(rows.apptTypes),
    ...subSettingsFrom(rows.settings),
    adRules: rows.adRules.map(r => ({ adId: r.ad_source_id, label: r.ad_label ?? "", mode: r.mode, split: r.team_split ?? {}, pm: r.people_mode, pp: r.people ?? {}, startedAt: r.started_at, ...(r.team_modes ? { tm: r.team_modes } : {}), ...(r.together ? { together: true } : {}) })),
    ftRules: rows.ftRules.map(r => ({ tlId: r.tl_id, mode: r.mode, days: r.days ?? [], vals: r.vals ?? {} })),
    templates: (rows.templates ?? []).map(t => ({ id: t.id, name: t.name, ch: t.channel, st: t.status, body: t.body, on: t.is_on, metaName: t.meta_name, language: t.language, reason: t.reject_reason, category: t.category ?? "MARKETING",
      ...(t.source === "meta" ? { source: "meta" as const, parts: t.parts ?? {}, headerName: t.header_path ? (t.header_name ?? "file") : null } : {}),
      ...(t.sub_department_id ? { sub: t.sub_department_id } : {}), ...(t.group_ids?.length ? { groups: t.group_ids } : {}) })),
    forms: [...(rows.forms ?? [])].filter(x => x.kind !== "booking").sort((a, b) => a.sort_order - b.sort_order).map(x => ({ id: x.id, name: x.name, sections: Array.isArray(x.sections) ? x.sections : [], ...(x.sub_department_id ? { sub: x.sub_department_id } : {}) })),
    bookingForms: [...(rows.forms ?? [])].filter(x => x.kind === "booking").sort((a, b) => a.sort_order - b.sort_order).map(x => ({ id: x.id, name: x.name, sections: Array.isArray(x.sections) ? x.sections : [], ...(x.sub_department_id ? { sub: x.sub_department_id } : {}) })),
    notes: (rows.notes ?? []).map(n => ({ id: n.id, customerId: n.contact_id, by: n.author, text: n.body, at: n.created_at })).sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/**
 * The CRM's rules (crm.ts) were written for CrmLead; a customer is one. The
 * reply clock, Follow up after Overdue, show-up rate — one set of rules for
 * every screen.
 */
export function asLead(c: CrmCustomer): CrmLead {
  return {
    id: c.id, name: c.name, phone: c.phone, adName: c.ad, pageName: CHANNEL_LABEL[c.channel], channel: c.channel,
    campaign: c.adId ?? "", status: c.status, ...(c.lost ? { lost: c.lost } : {}),
    ...(c.previous ? { previous: { status: c.previous } } : {}),
    ...(c.assignedTo ? { assignedTo: c.assignedTo } : {}), ...(c.teamId ? { teamId: c.teamId } : {}),
    ...(c.lastCustomerAt ? { lastCustomerAt: c.lastCustomerAt } : {}),
    createdAt: c.createdAt, unread: c.unread,
    messages: c.messages.map((m): CrmMessage => ({ id: m.id, from: m.from, text: m.text, at: m.at, ...(m.auto ? { auto: true } : {}) })),
  };
}

export { CHANNEL_LABEL };
