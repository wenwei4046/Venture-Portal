/**
 * Ads Performance (CRM Desktop rev 1, F1–F4), CRM · Manage, desktop only: one row per ad, a column per chosen metric
 * (Customise metrics: groups, search, order by drag, Save), sort by a header (▼ ▲ off), a date range with presets or
 * typed dates and a compare range, Download report (Excel / CSV / PDF, what is on screen). The "From this CRM" metrics
 * are the CRM's own; Meta's (spend, impressions, clicks …) show "—" until Meta is connected (PROPOSALS.md C).
 */
import type { CrmCustomer } from "@/lib/member/crm-data";
import type { MetaFig } from "@/lib/member/crm-ad-names-meta";
import { adsReportParam } from "@/lib/member/crm-ads-report";
import { adRunLine, adStatusOf } from "@/lib/member/crm-ad-running";
import type { DeskCtx } from "./ctx";
import { AD_APPTS, AD_LEADS, AD_NOREPLY, AD_REPLIED, AD_WON, INS_CARDS, MON, insightDates, insightRange } from "./insight";
import { replyGroups } from "../../shared/reply-groups";
import { columnSizer } from "./columns";
import { CHART_DEF, CHART_MAX, chartFmt, chartFmtOf, dailySeries, dayLabel, daysOf, SERIES, SERIES_TINT } from "./adschart";
import { ST_META } from "./tokens";
import { adPageInSource, BRAND_LABEL, brandOf, inSource, SOURCE_PICKS, sourceLabel, sourceOf, type SourceBrand, type SourcePick } from "@/lib/member/crm-source";
import { pickedSource, sourcePickInView } from "@/lib/member/crm-view";

type Fmt = "rm" | "rm2" | "n" | "pct" | "x" | "t";
export const METRICS: [string, string, [string, string, string, Fmt][]][] = [
  ["Popular", "Meta Ads", [["spend", "Amount spent", "Total charged in the period", "rm"], ["dbudget", "Daily budget", "Set in Ads Manager today: the ad set's, else its campaign's (shared by its ad sets)", "rm"], ["impr", "Impressions", "Times the ad was on screen", "n"], ["reach", "Reach", "People who saw the ad at least once", "n"], ["results", "Results", "Messaging conversations started", "n"], ["cpr", "Cost per result", "Amount spent ÷ results", "rm2"], ["delivery", "Delivery", "Running, paused or in review", "t"], ["adstart", "Start date", "When the ad set starts running, as set in Ads Manager", "t"], ["adend", "End date", "When the ad set stops; — when it runs until turned off", "t"]]],
  ["Delivery", "Meta Ads", [["freq", "Frequency", "Impressions ÷ reach", "x"], ["cpm", "CPM", "Cost per 1,000 impressions", "rm2"], ["cpp", "Cost per 1,000 reached", "Amount spent ÷ reach × 1,000", "rm2"]]],
  ["Messaging", "Meta Ads", [["msgconv", "Messaging conversations started", "Chats opened from the ad", "n"], ["cpmsg", "Cost per conversation started", "Amount spent ÷ conversations started", "rm2"], ["newmsg", "New messaging contacts", "People who messaged the page for the first time", "n"], ["msgreply", "Conversations replied", "Chats where the page replied", "n"], ["blocks", "Messaging blocks", "People who blocked the page after the ad", "n"]]],
  ["Clicks", "Meta Ads", [["clicks", "Link clicks", "Clicks on the ad link", "n"], ["cpc", "Cost per link click", "Amount spent ÷ link clicks", "rm2"], ["ctr", "CTR (link)", "Link clicks ÷ impressions", "pct"], ["allclk", "Clicks (all)", "Every click on the ad, incl. profile and likes", "n"], ["ctrall", "CTR (all)", "Clicks (all) ÷ impressions", "pct"], ["cpcall", "CPC (all)", "Amount spent ÷ clicks (all)", "rm2"], ["outclk", "Outbound clicks", "Clicks that left Facebook or Instagram", "n"]]],
  ["Engagement", "Meta Ads", [["eng", "Post engagement", "Reactions, comments, shares, saves and clicks", "n"], ["reacts", "Post reactions", "Likes and other reactions", "n"], ["comments", "Post comments", "Comments on the ad", "n"], ["shares", "Post shares", "Times the ad was shared", "n"], ["saves", "Post saves", "Times the ad was saved", "n"], ["follows", "Page follows", "New followers from the ad", "n"], ["cpe", "Cost per engagement", "Amount spent ÷ post engagement", "rm2"]]],
  ["Video", "Meta Ads", [["v3", "3-second video plays", "Plays of at least 3 seconds", "n"], ["thru", "ThruPlays", "Played to the end or at least 15 seconds", "n"], ["cpthru", "Cost per ThruPlay", "Amount spent ÷ ThruPlays", "rm2"], ["v25", "Video plays at 25%", "Watched a quarter of the video", "n"], ["v50", "Video plays at 50%", "Watched half of the video", "n"], ["v75", "Video plays at 75%", "Watched three quarters of the video", "n"], ["v100", "Video plays at 100%", "Watched the whole video", "n"], ["hook", "Hook rate", "3-second plays ÷ impressions", "pct"]]],
  ["From this CRM", "Revenue app", [["leads", "Leads", "Chats that came in from the ad", "n"], ["cpl", "Cost per lead", "Amount spent ÷ leads", "rm2"], ["appt", "Appointments", "Leads who booked a visit", "n"], ["showup", "Showed up", "Visits marked as showed up", "n"], ["won", "Won", "Leads marked won", "n"], ["apptrate", "Appointment rate", "Appointments ÷ leads", "pct"], ["cpappt", "Cost per appointment", "Amount spent ÷ appointments", "rm2"], ["showrate", "Show-up rate", "Showed up ÷ appointments", "pct"], ["winrate", "Win rate", "Won ÷ leads", "pct"], ["cpwon", "Cost per won", "Amount spent ÷ won", "rm2"]]],
];
export const ALL = METRICS.flatMap(g => g[2]);

/** Column order's drag: the row held (`from`, as the state has it now) moved to where the pointer is; null when it is there already. */
/**
 * A drag passes a row or chip only once the pointer is past its middle, in the way it is moving (the owner, 2026-10-29: "无法
 * 拉动/根本不灵敏"): two neighbours of different sizes swapped back and forth under a pointer that sat over both.
 */
export function pastMiddle(from: number | null | undefined, to: number, e: { clientX?: number; clientY?: number; currentTarget?: unknown }, axis: "x" | "y"): boolean {
  if (from == null || from === to) return false;
  const el = e.currentTarget as { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | undefined;
  const r = el?.getBoundingClientRect?.(), at = axis === "x" ? e.clientX : e.clientY;
  if (!r || at == null || (!r.width && !r.height)) return true;
  const mid = axis === "x" ? r.left + r.width / 2 : r.top + r.height / 2;
  return to > from ? at >= mid : at <= mid;
}
/**
 * What a drag's start changes on screen waits a moment (2026-10-29): Chrome drops a drag whose element is redrawn inside its
 * own dragstart, which is why the metrics would not move at all.
 */
export const afterDragStart = (run: () => void) => { setTimeout(run, 0); };
export function moveHeld(list: string[], from: number | null | undefined, to: number): string[] | null {
  if (from == null || from === to || from < 0 || from >= list.length) return null;
  const c = [...list]; const [x] = c.splice(from, 1); c.splice(to, 0, x); return c;
}
/** The chart's metrics are the table's (2026-10-23, the owner: "他的资料跟下方的 + 是一样的"), less Delivery. */
// The daily budget is today's setting, not a day-by-day figure, so the chart leaves it out.
const NOT_CHARTED = new Set(["dbudget"]);
const CHART_METRICS = ALL.filter(m => m[3] !== "t" && !NOT_CHARTED.has(m[0])).map(m => [m[0], m[1], chartFmtOf(m[3])] as const);
// 4a's columns (frame 05): Leads, Appts, Appt rate, Show-up, Won, Won rate, Spend, Per lead — the rest from +. Spend and Per
// lead say RM in their heads (2026-10-23, the owner: "spend（加RM） & per lead （加RM）").
/** The figures picked for the strip and the chart, as kept on the server (v4 notes/21). */
export interface AdsFigures { figures: string[]; open: boolean }
/** The kept choice read back: only metrics the chart knows, six at most; folded unless kept open. Null figures = today's five. */
export function adsFiguresPref(raw: unknown): { figures: string[] | null; open: boolean } {
  const o = raw && typeof raw === "object" ? (raw as Partial<AdsFigures>) : {};
  const figs = Array.isArray(o.figures) ? [...new Set(o.figures.filter((k): k is string => typeof k === "string" && CHART_METRICS.some(m => m[0] === k)))].slice(0, CHART_MAX) : [];
  return { figures: figs.length ? figs : null, open: o.open === true };
}
const chartPick = (l: string[]) => (l.length ? l.slice(0, CHART_MAX) : CHART_DEF);
/** The strip's words (D2a): Spent · Leads · Per lead · Appointments · Impressions. */
const STRIP_LABEL: Record<string, string> = { spend: "Spent", leads: "Leads", cpl: "Per lead", appt: "Appointments", impr: "Impressions", reach: "Reach", won: "Won", showup: "Show-ups" };
export const DEF = ["leads", "appt", "apptrate", "showrate", "won", "winrate", "spend", "cpl"];
/** 4a's short headers (frame 05) for the columns it draws; others keep their names. */
const SHORT: Record<string, string> = { leads: "Leads", appt: "Appts", apptrate: "Appt rate", showrate: "Show-up", won: "Won", winrate: "Won rate", spend: "Spend (RM)", cpl: "Per lead" };
const COSTY = /^(cpr|cpm|cpc|cpl|spend|cpp|cpmsg|cpcall|cpe|cpthru|cpappt|cpwon|blocks)$/;
const DAY = 86_400_000;
export const isoOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const tOf = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
const dfmt = (iso: string) => { if (!iso) return ""; const [, m, d] = iso.split("-"); return `${parseInt(d, 10)} ${MON[parseInt(m, 10) - 1].slice(0, 3)}`; };
const shown = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };

/** The CRM's own figures for one ad over a range (Meta's are null until connected). */
export function crmFigures(cs: CrmCustomer[], ctx: DeskCtx, a: number, b: number): Record<string, number | null> {
  const inR = (iso: string) => { const t = new Date(iso).getTime(); return t >= a && t < b + DAY; };
  const leads = cs.filter(c => inR(c.createdAt)), ids = new Set(leads.map(c => c.id));
  const vs = ctx.data.visits.filter(v => ids.has(v.customerId) && v.state !== "cancelled");
  const appt = new Set(vs.map(v => v.customerId)).size, showup = new Set(vs.filter(v => v.state === "attended").map(v => v.customerId)).size, won = leads.filter(c => c.status === "won").length;
  return { leads: leads.length, appt, showup, won, apptrate: leads.length ? (appt / leads.length) * 100 : null, showrate: appt ? (showup / appt) * 100 : null, winrate: leads.length ? (won / leads.length) * 100 : null };
}
/** The leads of a range — the Leads figure's customers (crmFigures' `leads`), newest first. */
export function leadIds(cs: CrmCustomer[], a: number, b: number): string[] {
  const inR = (iso: string) => { const t = new Date(iso).getTime(); return t >= a && t < b + DAY; };
  return cs.filter(c => inR(c.createdAt)).sort((x, y) => y.createdAt.localeCompare(x.createdAt)).map(c => c.id);
}
/** The leads of a range who booked a visit — the Appointments figure's customers (crmFigures' `appt`). */
export function apptIds(cs: CrmCustomer[], ctx: DeskCtx, a: number, b: number): string[] {
  const inR = (iso: string) => { const t = new Date(iso).getTime(); return t >= a && t < b + DAY; };
  const ids = new Set(cs.filter(c => inR(c.createdAt)).map(c => c.id));
  return [...new Set(ctx.data.visits.filter(v => ids.has(v.customerId) && v.state !== "cancelled").map(v => v.customerId))];
}
/**
 * Meta's figures for a set of ads over a range, summed (null when none of them could be read), and every metric built
 * from them with the CRM's own (2026-10-22, the owner: "做花费和每个名单成本"): cost per lead / appointment / won.
 */
/** The daily budgets of some ads, a shared (campaign) budget counted once; null when none of them has a daily budget. */
export function dailyBudget(figs: (MetaFig | null | undefined)[]): number | null {
  const by = new Map<string, number>();
  for (const f of figs) if (f?.budget?.daily) by.set(f.budget.key, f.budget.daily);
  return by.size ? [...by.values()].reduce((a, b) => a + b, 0) : null;
}
export function metaFigures(figs: (MetaFig | null | undefined)[], crm: Record<string, number | null>): Record<string, number | null> {
  const got = figs.filter((f): f is MetaFig => !!f);
  if (!got.length) return {};
  const s = got.reduce((a, f) => ({ spend: a.spend + f.spend, impr: a.impr + f.impr, reach: a.reach + f.reach, clicks: a.clicks + f.clicks, allClicks: a.allClicks + f.allClicks, msgconv: a.msgconv + f.msgconv }),
    { spend: 0, impr: 0, reach: 0, clicks: 0, allClicks: 0, msgconv: 0 });
  const per = (n: number | null | undefined) => (n ? s.spend / n : null);
  return { spend: s.spend, impr: s.impr, reach: s.reach, results: s.msgconv, msgconv: s.msgconv, cpr: per(s.msgconv), cpmsg: per(s.msgconv),
    freq: s.reach ? s.impr / s.reach : null, cpm: s.impr ? (s.spend / s.impr) * 1000 : null, cpp: s.reach ? (s.spend / s.reach) * 1000 : null,
    clicks: s.clicks, cpc: per(s.clicks), ctr: s.impr ? (s.clicks / s.impr) * 100 : null, allclk: s.allClicks, ctrall: s.impr ? (s.allClicks / s.impr) * 100 : null, cpcall: per(s.allClicks),
    cpl: per(crm.leads), cpappt: per(crm.appt), cpwon: per(crm.won), dbudget: dailyBudget(got) };
}
/**
 * The Revenue Team's marketing fee for a calendar month of ads spend: a FIXED RM 2,500 (the owner, 2026-11-25: "手续费固定2500"
 * — until then 25% of the first RM 30,000 + 20% above, never under RM 2,500). Nothing spent, no fee; unknown spend, unknown fee.
 */
export const FEE_FIXED = 2500;
/** What a viewer who never set their own fee sees (the owner, 2026-11-27: "先default marketing fee 都是0，然后他们可以自己调整"). */
export const FEE_DEFAULT = 0;
/**
 * Each viewer's own fee a brand a month (the owner, 2026-11-27: "RM 2500 的 marketing fee 变成可调整式 … 不同的人去看数据，
 * 要求的价值有不同"; "DC & IR 都一样" — one figure for every brand): kept per person on the server (crm_save_ui_pref
 * "mktFee"), RM 0 until they change it (FEE_DEFAULT); 0 takes the fee out of Total cost, Per lead and ROAS everywhere they look.
 */
export const FEE_PREF = "mktFee";
export function feeFixedOf(prefs: Record<string, unknown> | null | undefined): number {
  const v = prefs?.[FEE_PREF];
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v * 100) / 100, 1_000_000) : FEE_DEFAULT;
}
/** What a typed figure saves as: a whole sen amount from 0 to RM 1,000,000; anything else is null (not saved). */
export function feeTyped(text: string): number | null {
  const t = text.replace(/[,\s]/g, "").replace(/^rm/i, "");
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n <= 1_000_000 ? n : null;
}
export function marketingFee(spend: number | null | undefined, fixed: number = FEE_FIXED): number | null {
  if (spend == null) return null;
  return spend > 0 ? fixed : 0;
}
const rmFee = (n: number) => `RM ${n.toLocaleString("en-MY", { maximumFractionDigits: 2 })}`;
/** The fee's one rule, in the viewer's own figure. */
export function feeRule(fixed: number = FEE_FIXED) {
  return { n: 1, price: `Fixed ${rmFee(fixed)}`, rule: `Fixed ${rmFee(fixed)} a month for each brand that spent` };
}
/** The fee's one rule at the default figure (the hover names the viewer's own through feeRule). */
export const FEE_TIERS = [feeRule()] as const;
/** The fee's rule for a month (one rule since 2026-11-25; no next tier). */
export function feeTier(_spend: number): { tier: (typeof FEE_TIERS)[number]; toNext: number | null } {
  return { tier: FEE_TIERS[0], toNext: null };
}
/** An ad's brand: its first lead's number or Page, else the Page Meta named for it. */
export function adBrandOf(customers: { adId?: string | null; channel: CrmCustomer["channel"]; accountId?: string | null }[], pageOf: (id: string) => string | null | undefined) {
  return (id: string): SourceBrand | null => { const c = customers.find(x => x.adId === id); return (c ? sourceOf(c).brand : null) ?? brandOf(pageOf(id)); };
}
/**
 * One calendar month's spend and fee over some ads: RM 2,500 for EACH brand that spent (the owner, 2026-11-25: "每个品牌各
 * 2500") — All with both brands spending is RM 5,000. An ad of no known brand adds its spend; it is billed on its own only
 * when no brand spent. Null until every ad's spend is read.
 */
export function monthFee(ids: string[], brandOfAd: (id: string) => SourceBrand | null, spendOf: (ids: string[]) => number | null, fixed: number = FEE_FIXED): { spent: number; fee: number; billed: number } | null {
  const by = new Map<string, string[]>();
  for (const id of ids) { const k = brandOfAd(id) ?? "none"; by.set(k, [...(by.get(k) ?? []), id]); }
  // `billed` = the brands charged this month, whatever the figure (at RM 0 the fee is 0 but they were still billed).
  let spent = 0, billed = 0, none = 0;
  for (const [k, g] of by) {
    const s = spendOf(g);
    if (s == null) return null;
    spent += s;
    if (k === "none") none = s; else if (s > 0) billed++;
  }
  if (!billed && none > 0) billed = 1;
  return { spent, fee: billed * fixed, billed };
}
/** The fee's working in words, for the hover: a fixed fee needs none. */
export function feeWorking(spend: number): string {
  return spend <= 0 ? "No spend, no fee" : "";
}
/** A phone as one person's: the digits without Malaysia's 60 and the trunk 0s ("+60 0186…" and "+60186…" agree). */
const phoneKey = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").replace(/^60/, "").replace(/^0+/, "");
const REPEAT_MS = 10 * 60_000;
/**
 * The "no ad" customers who are already one of an ad's leads (the owner, 2026-11-16, of November's 17 "WhatsApp · no ad" /
 * "Messenger · no ad" leads, 6 of them the same people as Instant Form leads: "他们的聊天室不动，但是 ads performance 的数字要
 * 更动，不然数据会不准"). Their chats stay as they are; Ads Performance does not count them a second time:
 * - the same phone as an ad's customer (an Instant Form number typed "+60 0…" opened a second WhatsApp chat — four pairs
 *   from before #1074, left unmerged by the owner's "只修不合并");
 * - the same name as an ad's customer who came within 10 minutes (an Instant Form lead's Messenger chat, opened with it).
 */
export function noAdRepeats(customers: Pick<CrmCustomer, "id" | "adId" | "phone" | "name" | "createdAt">[]): Set<string> {
  const withAd = customers.filter(c => c.adId);
  const phones = new Set(withAd.map(c => phoneKey(c.phone)).filter(k => k.length >= 8));
  const nameOf = (n: string) => n.trim().toLowerCase();
  const out = new Set<string>();
  for (const c of customers) {
    if (c.adId) continue;
    const k = phoneKey(c.phone), at = new Date(c.createdAt).getTime();
    if ((k.length >= 8 && phones.has(k))
      || (!!nameOf(c.name ?? "") && withAd.some(a => nameOf(a.name ?? "") === nameOf(c.name ?? "") && Math.abs(new Date(a.createdAt).getTime() - at) <= REPEAT_MS))) out.add(c.id);
  }
  return out;
}
/**
 * Spent's and Leads' hover on the figure strip (the owner, 2026-11-16: "增加指向 spent 要出现 running ads fee, & pause ads
 * fee", "leads 也是"): the running ads' part and the rest (paused, or Meta says nothing yet). Spend is the fee's months over
 * every ad of the source (`feeIds`, hidden ones too — Total cost's own spend, so the two parts add up to it); null until
 * every month is read. Leads are the range's over the ads the list shows (`listAds`), so with Running picked the running
 * part is the Leads figure.
 */
export function runSplit<A extends { id: string; cs: CrmCustomer[] }>(listAds: A[], status: (id: string) => string | null,
  feeIds: string[], feeRanges: [number, number][], ra: number, rb: number,
  spendOf: (ids: string[], a: number, b: number) => number | null, leadsOf: (cs: CrmCustomer[], a: number, b: number) => number) {
  const isRun = (id: string) => status(id) === "Running";
  const runIds = feeIds.filter(id => isRun(id)), restIds = feeIds.filter(id => !isRun(id));
  const known = feeRanges.length > 0 && feeRanges.every(([a, b]) => spendOf(feeIds, a, b) != null);
  const sum = (ids: string[]) => feeRanges.reduce((n, [a, b]) => n + (ids.length ? spendOf(ids, a, b) ?? 0 : 0), 0);
  const leads = (ads: A[]) => leadsOf(ads.flatMap(x => x.cs), ra, rb);
  return {
    spend: known ? { running: sum(runIds), paused: sum(restIds) } : null,
    leads: { running: leads(listAds.filter(x => isRun(x.id))), paused: leads(listAds.filter(x => !isRun(x.id))) },
  };
}
/**
 * The calendar months a range touches, each whole from its 1st to its last day — or to today for the month still running.
 * The fee is billed by the month (the owner, 2026-11-12: "Marketing fee 是以一个月去计算的"), so a week or a day shows
 * its month's fee, and a range over two months the two months' fees.
 */
export function feeMonths(a: number, b: number, today: number): [number, number][] {
  const out: [number, number][] = [];
  const d0 = new Date(a), last = new Date(b);
  for (let y = d0.getFullYear(), m = d0.getMonth(); y < last.getFullYear() || (y === last.getFullYear() && m <= last.getMonth()); m === 11 ? (y++, m = 0) : m++) {
    const start = new Date(y, m, 1).getTime(), end = new Date(y, m + 1, 0).getTime();
    if (start > today) break;
    out.push([start, Math.min(end, today)]);
  }
  return out;
}
/** An ad's run date in Malaysia time: "24 Oct", with the year when it is not this year's ("24 Oct 2025"). */
export function adDay(iso: string, now: Date): string {
  const tz = "Asia/Kuala_Lumpur", d = new Date(iso), y = (x: Date) => x.toLocaleDateString("en-GB", { year: "numeric", timeZone: tz });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(y(d) === y(now) ? {} : { year: "numeric" }), timeZone: tz }).replace("Sept", "Sep");
}
export const fmt = (v: number | null | undefined, t: Fmt) => (v == null ? "—" : t === "rm" ? Math.round(v).toLocaleString("en-MY") : t === "rm2" ? v.toFixed(2) : t === "pct" ? `${v.toFixed(2)}%` : t === "x" ? v.toFixed(2) : Math.round(v).toLocaleString("en-MY"));

export function adsPerfVM(ctx: DeskCtx) {
  const { ui, set, patch, data, now } = ctx;
  const T = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthA = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  // The viewer's own fee a brand a month (feeFixedOf; RM 2,500 until they change it on the Marketing fee figure).
  const fixed = feeFixedOf(data.uiPrefs);
  // Customise metrics picks for Ads Performance's columns, (ui.mFor "cards") Insight's ad cards, or (ui.mFor "chart") the
  // chart's tiles, six at most — the same pane and list (2026-10-23: the chart's + opens it too).
  const forCards = ui.mFor === "cards", forChart = ui.mFor === "chart";
  const baseOf = (u: typeof ui) => (u.mFor === "cards" ? u.insCards ?? INS_CARDS : u.mFor === "chart" ? (u.apChart ?? CHART_DEF).filter((k): k is string => !!k) : u.apSel ?? DEF);
  const sel = ui.apSel ?? DEF, dsel = ui.mDraft ?? baseOf(ui), q = ui.mq.toLowerCase();
  // Drag a header's right edge to size its column (the owner, 2026-10-13); double-click the edge to give it back.
  const W = ui.apW;
  const sz = columnSizer(set, "apW"), resizer = (k: string, min: number) => sz.resize(k, min === 220 ? 140 : 64), unsize = (k: string) => sz.reset(k)();
  const cols = sel.map(k => ALL.find(m => m[0] === k)).filter((x): x is NonNullable<typeof x> => !!x);
  const dcols = dsel.map(k => ALL.find(m => m[0] === k)).filter((x): x is NonNullable<typeof x> => !!x);
  // The range: five presets, or the date picker's (custom); the compare range is the period before, last month, last year, or picked.
  const R: [string, number, number, string][] = [["This month", monthA, T, "Previous period"], ["Last 7 days", T - 7 * DAY, T - DAY, ""], ["Last 30 days", T - 30 * DAY, T - DAY, ""],
    ["Last month", new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), monthA - DAY, ""], ["Today", T, T, ""],
    // 4a's head tab This week (frame 05).
    ["This week", T - ((now.getDay() + 6) % 7) * DAY, T, ""]];
  const custom = ui.apRange === "custom";
  // v4 notes/21 (D2a): under Insight the head's period is the range — the third filter ("This month · 1 Nov – 10 Nov") went —
  // up to today, so its dates read "1–10 Nov"; Compare in the head compares with the days just before.
  const onIns = ui.tab === "insight", ir = onIns ? insightRange(ctx).r : null;
  const [ra, rb] = ir ? [Math.min(ir.a, T), Math.max(Math.min(ir.a, T), Math.min(ir.b, T))] : custom ? [tOf(ui.apF), tOf(ui.apT)] : [R[ui.apRange as number][1], R[ui.apRange as number][2]];
  const len = Math.round((rb - ra) / DAY) + 1;
  // Under Insight the compare range is the period before, or the dates picked on the chip (2026-11-11, the owner: the
  // "vs 21 Oct – 31 Oct ×" chip only offered Stop comparing — pressing its dates now opens the date picker).
  const cmp = ui.apCmp, cmode = ir ? (ui.apCmpMode === "custom" && ui.apCF && ui.apCT ? "custom" : 0) : ui.apCmpMode ?? 0;
  const [ca, cb] = cmode === "range" || cmode === "custom" ? [tOf(ui.apCF), tOf(ui.apCT)]
    : cmode === 1 ? [new Date(new Date(ra).getFullYear(), new Date(ra).getMonth() - 1, new Date(ra).getDate()).getTime(), new Date(new Date(rb).getFullYear(), new Date(rb).getMonth() - 1, new Date(rb).getDate()).getTime()]
      : cmode === 2 ? [new Date(new Date(ra).getFullYear() - 1, new Date(ra).getMonth(), new Date(ra).getDate()).getTime(), new Date(new Date(rb).getFullYear() - 1, new Date(rb).getMonth(), new Date(rb).getDate()).getTime()]
        : [ra - len * DAY, ra - DAY];
  const rangeTxt = (a: number, b: number) => (a === b ? dfmt(isoOf(a)) : `${dfmt(isoOf(a))} – ${dfmt(isoOf(b))}`);
  // Meta's delivery, as Ads Manager last said (crm_ad_names.meta_status, hourly).
  // …else by its last lead, as Assignment's filter (adStatusOf, 2026-10-23).
  const status = (adId: string): string | null => adStatusOf(data.adNames?.[adId], data.customers.filter(c => (c.adId ?? `ch:${c.channel}`) === adId).map(c => c.createdAt).sort().at(-1) ?? null, now);
  // The ad set's Start date / End date (2026-12-08, the owner: "我要怎么看到这个广告开始的日期" — Reports' old columns, back on
  // Ads performance): crm_ad_names.starts_at / ends_at, kept hourly from Meta; a paused or ended ad still shows its dates.
  const runDate = (adId: string, k: string): string | null => { const n = data.adNames?.[adId]; return (k === "adstart" ? n?.startAt : n?.endAt) ?? null; };
  const textOf = (adId: string, k: string): string => { if (k === "delivery") return status(adId) ?? "—"; const iso = runDate(adId, k); return iso ? adDay(iso, now) : "—"; };
  const textSort = (adId: string, k: string): string => (k === "delivery" ? status(adId) ?? "" : runDate(adId, k) ?? "");
  // Meta's figures for a range (read by DeskScreens through fetchAdInsights into ui.apMeta, keyed "from|to").
  const rkey = (a: number, b: number) => `${isoOf(a)}|${isoOf(b)}`;
  const metaOf = (ids: string[], a: number, b: number) => ids.map(id => ui.apMeta?.[rkey(a, b)]?.[id]);
  // Every ad, as Ads to teams lists them (the owner, 2026-10-22: "全部的广告也要在这里"): the ones that brought leads, and the
  // ones added before their first lead (adNames' `added`, crm_add_ad) with 0s.
  const added = Object.entries(data.adNames ?? {}).filter(([, n]) => n.added).map(([id]) => id);
  // A "no ad" customer who is already one of an ad's leads is not a lead again (noAdRepeats, 2026-11-16).
  const repeats = noAdRepeats(data.customers);
  // An ad hidden by a right click on its name (crm_hide_ad, CRM · Manage; the owner, 2026-10-24: "hide ads 的部分只需要在電腦版，
  // 你幫我做右鍵點擊廣告名稱可以選擇hide") is left out — the list and the total — unless *Hidden ads · show* is on.
  const hiddenN = new Set([...data.customers.map(c => c.adId ?? ""), ...added].filter(id => id && data.adNames?.[id]?.hidden)).size;
  // The source picked (the owner, 2026-10-27: DC and The Conts, each WhatsApp · Messenger): an ad's leads from that source, an ad
  // with none yet by its Page; the list, the chart and the total all follow it.
  // In the Revenue app's view (2026-11-23) only its own brand's channels are offered — a pick kept from before that is not, reads All.
  const src = (sourcePickInView(data, (ui.apSrc ?? "all") as SourcePick) ? ui.apSrc ?? "all" : "all") as SourcePick;
  const adsAll = [...new Set([...data.customers.map(c => c.adId ?? `ch:${c.channel}`), ...added])].map(id => { const all = data.customers.filter(c => (c.adId ?? `ch:${c.channel}`) === id), cs = all.filter(c => inSource(c, src) && !repeats.has(c.id));
    const s0 = all[0] ? sourceOf(all[0]) : null, brand = s0?.brandLabel || (brandOf(data.adNames?.[id]?.pageId) ? BRAND_LABEL[brandOf(data.adNames?.[id]?.pageId)!] : "");
    return { id, name: all[0]?.ad ?? data.adNames?.[id]?.name ?? id, ch: !all.length || all.some(c => c.channel === "whatsapp") ? "WhatsApp" : "Messenger", cs, brand, // An ad with no lead in the brand picked at the top (Insight's DC / The Conts) is listed only when its Page is that brand's — else
    // the other brand's ads stood there with 0 leads (the owner, 2026-10-30: "我在msg 跑广告怎么都没显示出来？" — the page was on Dream Crafter).
    keep: (all.length > 0 || adPageInSource(data.adNames?.[id]?.pageId, pickedSource(data, ui.insSrc as SourcePick | undefined))) && (src === "all" || cs.length > 0 || (!all.length && adPageInSource(data.adNames?.[id]?.pageId, src))) }; }).filter(a => a.keep);
  const ads = adsAll.filter(a => ui.apShowHidden || !data.adNames?.[a.id]?.hidden);
  const apStF = ui.apStF;
  const AD = ads.filter(a => apStF === "all" || status(a.id) === apStF);
  // The marketing fee is billed by the calendar month (the owner, 2026-11-12: "Marketing fee 是以一个月去计算的"): each month
  // the range touches, on that whole month's spend up to today — every ad of the source picked, paused and hidden ones too
  // (they were spent), whatever the Running / Paused filter shows.
  const feeIds = adsAll.map(x => x.id).filter(id => /^[0-9]{5,32}$/.test(id));
  // RM 2,500 a month for each brand that spent (monthFee).
  const brandOfFee = adBrandOf(data.customers, id => data.adNames?.[id]?.pageId);
  // The fee on a range's months as a share of their spend (RM 2,500 on RM 3,192 = 78%); null until every month is read.
  const feeRate = (a: number, b: number): number | null => {
    const ms = feeMonths(a, b, T).map(([x, y]) => monthFee(feeIds, brandOfFee, ids => metaFigures(metaOf(ids, x, y), {}).spend, fixed));
    if (!ms.length || ms.some(m => m == null)) return null;
    const spent = ms.reduce((n: number, m) => n + (m?.spent ?? 0), 0), fee = ms.reduce((n: number, m) => n + (m?.fee ?? 0), 0);
    return spent > 0 ? fee / spent : 0;
  };
  // Every lead of the period in the source picked — Overview's Leads: an ad's, a "no ad" chat, one that came back; not a
  // hidden ad's unless they are shown, whatever the Running / Paused filter (the owner, 2026-11-17: "ads performance 的 per
  // lead 也一起改" — Per lead ÷ total leads, as Overview's).
  const day0 = (iso: string) => { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  // Each person once (2026-11-23, "一人只算一次"): a "no ad" repeat is not a lead again, as the strip's Leads.
  const totalLeads = (a: number, b: number) => data.customers.filter(c => !repeats.has(c.id) && inSource(c, src) && (ui.apShowHidden || !(c.adId && data.adNames?.[c.adId]?.hidden)) && day0(c.createdAt) >= a && day0(c.createdAt) <= b).length;
  const val = (cs: CrmCustomer[], ids: string[], k: string, a: number, b: number, whole = false): number | null => {
    const crm = crmFigures(cs, ctx, a, b);
    // The whole (the strip and the Total row): (ads spend + the fee's share) ÷ every lead of the period, not the ads' alone.
    if (k === "cpl" && whole) { const spend = metaFigures(metaOf(ids, a, b), crm).spend, rate = feeRate(a, b), n = totalLeads(a, b); return spend == null || rate == null || !n ? null : (spend * (1 + rate)) / n; }
    // Per lead is the whole cost a lead (the owner, 2026-11-12: "per lead 的价钱是 total cost / leads"): the spend with its
    // share of the month's marketing fee, ÷ leads — for the overview, every ad's row and the total; the month on screen
    // gives exactly the Total cost figure divided by Leads.
    if (k === "cpl") { const spend = metaFigures(metaOf(ids, a, b), crm).spend, rate = feeRate(a, b); return spend == null || rate == null || !crm.leads ? null : (spend * (1 + rate)) / crm.leads; }
    return crm[k] ?? metaFigures(metaOf(ids, a, b), crm)[k] ?? null; };
  const cell = (cs: CrmCustomer[], m: (typeof ALL)[number], isTotal: boolean, adId: string, ids: string[]) => {
    if (m[3] === "t") return { v: isTotal ? "" : textOf(adId, m[0]), cv: "", d: "", dc: "", db: "" };
    const v = val(cs, ids, m[0], ra, rb, isTotal);
    // Appt rate and Show-up rate say how many too (2026-12-08, the owner: "appt rate & showup & conversion 显示 数字 和 %"): "3 (25.00%)".
    const of = m[0] === "apptrate" ? "appt" : m[0] === "showrate" ? "showup" : "";
    const show = (x: number | null, a: number, b: number) => { const s = fmt(x, m[3]); return of && x != null ? `${fmt(val(cs, ids, of, a, b, isTotal), "n")} (${s})` : s; };
    if (!cmp) return { v: show(v, ra, rb), cv: "", d: "", dc: "", db: "" };
    const pv = val(cs, ids, m[0], ca, cb, isTotal); let dd = "—", dc = "var(--crm-muted)", db = "var(--crm-field)";
    if (v != null && pv) { const p = ((v - pv) / pv) * 100, good = p > 0 !== COSTY.test(m[0]); dd = Math.abs(p) < 0.5 ? "0%" : `${p > 0 ? "▲ " : "▼ "}${Math.abs(p).toFixed(0)}%`;
      if (Math.abs(p) >= 0.5) { dc = good ? "var(--crm-brown)" : "var(--crm-oxblood)"; db = good ? "var(--crm-tint-follow)" : "var(--crm-tint-attention)"; } }
    else if (v && !pv) { dd = "New"; dc = "var(--crm-brown)"; db = "var(--crm-tint-follow)"; }
    return { v: show(v, ra, rb), cv: show(pv, ca, cb), d: dd, dc, db };
  };
  const srt = ui.apSort;
  const sv = (a: (typeof ads)[number], k: string): number | string => (k === "name" ? a.name : ALL.some(m => m[0] === k && m[3] === "t") ? textSort(a.id, k) : val(a.cs, [a.id], k, ra, rb) ?? -Infinity);
  // By ad lists ads alone (the owner, 2026-12-08, crossing out "WhatsApp · no ad": "删掉whatapps no lead"): a chat from no ad is
  // no row of its own; its leads, visits and sales still count in the strip and the totals (allCs, totalLeads).
  const listed = AD.filter(a => !a.id.startsWith("ch:"));
  const ADs = srt ? listed.slice().sort((a, b) => { const x = sv(a, srt.k), y = sv(b, srt.k); const c = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y); return srt.dir === "asc" ? c : -c; }) : listed;
  const allCs = AD.flatMap(a => a.cs);
  const rows = ADs.map(a => { const st = status(a.id); return { name: a.name, meta: `${a.ch} · ${st ?? "Not synced"}`, dot: st ? ST_META[st][1] : "var(--crm-faint-2)", bg: "#fff", w: 600, cells: cols.map(m => cell(a.cs, m, false, a.id, [a.id])) }; });
  rows.push({ name: `Total · ${listed.length} ads`, meta: rangeTxt(ra, rb), dot: "transparent", bg: "var(--crm-cream-nav)", w: 700, cells: cols.map(m => (m[3] === "t" ? { v: "", cv: "", d: "", dc: "", db: "" } : cell(allCs, m, true, "", AD.map(a => a.id)))) });
  const CM: [string, string][] = [["Previous period", rangeTxt(ra - len * DAY, ra - DAY)], ["Same period last month", MON[(new Date(ra).getMonth() + 11) % 12].slice(0, 3)], ["Same period last year", `${MON[new Date(ra).getMonth()].slice(0, 3)} ${new Date(ra).getFullYear() - 1}`]];
  if (cmode === "custom") CM.push(["Custom", rangeTxt(ca, cb)]);
  // The date picker (F2): presets, a two-month calendar, typed DD/MM/YYYY dates (- or . too), Compare in blue.
  const d = ui.dp;
  const upd = (x: Partial<NonNullable<DeskCtxDp>>) => set(u => (u.dp ? { ...u, dp: { ...u.dp, ...x } } : u));
  const PR: [string, number, number][] = [["Today", T, T], ["Yesterday", T - DAY, T - DAY], ["This week (Mon – today)", T - ((now.getDay() + 6) % 7) * DAY, T], ["Last 7 days", T - 7 * DAY, T - DAY],
    ["Last week (Mon – Sun)", T - ((now.getDay() + 6) % 7) * DAY - 7 * DAY, T - ((now.getDay() + 6) % 7) * DAY - DAY], ["Last 14 days", T - 14 * DAY, T - DAY], ["This month", monthA, T],
    ["Last 30 days", T - 30 * DAY, T - DAY], ["Last month", new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), monthA - DAY], ["All time", new Date(now.getFullYear(), 0, 1).getTime(), T]];
  const parse = (v: string) => { const m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (!m) return null; const dt = new Date(+m[3], +m[2] - 1, +m[1]);
    return dt.getMonth() !== +m[2] - 1 || dt.getDate() !== +m[1] ? null : isoOf(dt.getTime()); };
  const dpVM = (() => {
    const mo = d?.month ?? now.getMonth(), yr = d?.year ?? now.getFullYear(), first = new Date(yr, mo, 1), lead = (first.getDay() + 6) % 7, days = new Date(yr, mo + 1, 0).getDate();
    const f = d?.from ?? "", t = d?.to ?? "", cf = d?.cf ?? "", ct = d?.ct ?? "", tg = d?.target ?? "main", fKey = tg === "cmp" ? "cf" : "from", tKey = tg === "cmp" ? "ct" : "to";
    const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, k) => { const dt = new Date(yr, mo, 1 - lead + k), io = isoOf(dt.getTime()), off = dt.getMonth() !== mo, future = dt.getTime() > T;
      const inM = !off && !!f && !!t && io >= f && io <= t, edgeM = !off && (io === f || io === t), inC = !!d?.cmp && !off && !!cf && !!ct && io >= cf && io <= ct && !inM, edgeC = !!d?.cmp && !off && !edgeM && (io === cf || io === ct);
      const [rf, rt] = inM || edgeM ? [f, t] : [cf, ct];
      return { num: dt.getDate(), off: off || future, band: inM && f !== t ? "var(--crm-tint-attention)" : inC && cf !== ct ? "var(--crm-tint-cold)" : "transparent", br: io === rf && rf !== rt ? "19px 0 0 19px" : io === rt && rf !== rt ? "0 19px 19px 0" : "0",
        dotBg: edgeM ? "var(--crm-rust)" : edgeC ? "var(--crm-ink-soft)" : "transparent", fg: edgeM || edgeC ? "#fff" : off || future ? "var(--crm-faint-2)" : "var(--crm-ink)", w: edgeM || edgeC || io === isoOf(T) ? 700 : 500,
        ring: io === isoOf(T) && !edgeM && !edgeC ? "1.5px solid var(--crm-rust)" : "0",
        pick: () => { if (off || future || !d) return; const F = d[fKey]; if (!d.step) upd({ [fKey]: io, [tKey]: io, step: 1, ...(tg === "main" ? { preset: "Custom" } : {}) }); else upd({ [fKey]: io < F ? io : F, [tKey]: io < F ? F : io, step: 0 }); } }; });
    const raw = d?.txt ?? {}, src: Record<string, string> = { from: f, to: t, cf, ct };
    const field = (k: "from" | "to" | "cf" | "ct") => { const isCmp = k === "cf" || k === "ct", bad = raw[k] != null && raw[k] !== "" && !parse(raw[k]);
      return { v: raw[k] ?? (src[k] ? shown(src[k]) : ""), err: bad ? "var(--crm-oxblood)" : "transparent",
        onIn: (e: { target: { value: string } }) => { const v = e.target.value; set(u => (u.dp ? { ...u, dp: { ...u.dp, txt: { ...u.dp.txt, [k]: v } } } : u)); },
        onFocus: () => upd({ target: isCmp ? "cmp" : "main", step: k === "to" || k === "ct" ? 1 : 0 }),
        onBlur: (e: { target: { value: string } }) => { const p = parse(e.target.value); set(u => { if (!u.dp) return u; const tx = { ...u.dp.txt }; if (p) { delete tx[k]; return { ...u, dp: { ...u.dp, [k]: p, txt: tx, preset: "Custom", month: +p.slice(5, 7) - 1, year: +p.slice(0, 4) } }; } if (!e.target.value) delete tx[k]; return { ...u, dp: { ...u.dp, txt: tx } }; }); },
        onKey: (e: { key: string; currentTarget: { blur(): void } }) => { if (e.key === "Enter") e.currentTarget.blur(); } }; };
    const F1 = field("from"), F2 = field("to"), F3 = field("cf"), F4 = field("ct");
    const o = { fromV: F1.v, fromErr: F1.err, fromIn: F1.onIn, fromFocus: F1.onFocus, fromBlur: F1.onBlur, fromKey: F1.onKey,
      toV: F2.v, toErr: F2.err, toIn: F2.onIn, toFocus: F2.onFocus, toBlur: F2.onBlur, toKey: F2.onKey,
      cfV: F3.v, cfErr: F3.err, cfIn: F3.onIn, cfFocus: F3.onFocus, cfBlur: F3.onBlur, cfKey: F3.onKey,
      ctV: F4.v, ctErr: F4.err, ctIn: F4.onIn, ctFocus: F4.onFocus, ctBlur: F4.onBlur, ctKey: F4.onKey };
    return { open: !!d?.open, days: d?.days ?? 30, cmp: !!d?.cmp, cmpTrack: d?.cmp ? "var(--crm-rust)" : "var(--crm-line)", cmpKnob: d?.cmp ? 19 : 3, cmpHint: "Compared with the period just before",
      monthLabel: `${MON[mo]} ${yr}`, from: f ? shown(f) : "", to: t ? shown(t) : "", cf: cf ? shown(cf) : "", ct: ct ? shown(ct) : "",
      fromBd: tg === "main" && d?.step !== 1 ? "var(--crm-rust)" : tg === "main" ? "var(--crm-line)" : "var(--crm-rule)", toBd: tg === "main" && d?.step === 1 ? "var(--crm-rust)" : "var(--crm-rule)",
      cfBd: tg === "cmp" && d?.step !== 1 ? "var(--crm-ink-soft)" : "var(--crm-rule)", ctBd: tg === "cmp" && d?.step === 1 ? "var(--crm-ink-soft)" : "var(--crm-rule)",
      pickMain: () => upd({ target: "main", step: 0 }), pickCmp: () => upd({ target: "cmp", step: 0 }), ...o,
      tgtHint: tg === "cmp" ? "Picking the compare range (blue) · tap a date on the calendar" : "Picking the main range (orange) · tap Compare start to pick the blue one",
      presets: PR.map(([label, a, b]) => { const on = d?.preset === label; return { label, bg: on ? "var(--crm-tint-attention)" : "transparent", fg: on ? "var(--crm-rust)" : "var(--crm-ink)", w: on ? 700 : 550,
        pick: () => { if (tg === "cmp") { upd({ cf: isoOf(a), ct: isoOf(b), step: 0 }); return; } const L = Math.round((b - a) / DAY) + 1; upd({ preset: label, from: isoOf(a), to: isoOf(b), cf: isoOf(a - L * DAY), ct: isoOf(a - DAY), step: 0 }); } }; }),
      cells };
  })();
  // The ranges whose Meta figures the table needs (DeskScreens reads the missing ones; numeric ad ids only).
  const metaIds = AD.map(x => x.id).filter(id => /^[0-9]{5,32}$/.test(id));
  // …and the months the fee is read on: the range's, and the compare range's (its Per lead carries its own months' fee).
  const feeRanges = feeMonths(ra, rb, T);
  const apNeed = [...(cmp ? [[ra, rb], [ca, cb]] : [[ra, rb]]).map(([a, b]) => ({ a, b, ids: metaIds })), ...[...feeRanges, ...(cmp ? feeMonths(ca, cb, T) : [])].map(([a, b]) => ({ a, b, ids: feeIds }))]
    .filter((n, i, l) => l.findIndex(x => x.a === n.a && x.b === n.b && x.ids === n.ids) === i)
    .map(({ a, b, ids: want }) => ({ key: rkey(a, b), since: isoOf(a), until: isoOf(b), ids: want.filter(id => !(id in (ui.apMeta?.[rkey(a, b)] ?? {}))) })).filter(n => n.ids.length);

  // The chart over the table (vm/adschart.ts): the range's days, a tile a metric — its total as the table's — and its line.
  const dayKey = rkey(ra, rb), daily = ui.apDaily?.[dayKey] ?? {};
  const apDayNeed = metaIds.filter(id => !(id in daily)).length ? { key: dayKey, since: isoOf(ra), until: isoOf(rb), ids: metaIds.filter(id => !(id in daily)) } : null;
  // v4 notes/21: the figures picked (which, in their order) and the chart folded / open are the user's own, kept on the
  // server (data.uiPrefs.adsFigures, saveUiPref) so they follow them across refresh, next login and another computer; the
  // first visit has today's five, folded. The same figures are the chart's lines.
  const pref = adsFiguresPref(data.uiPrefs?.adsFigures);
  const slots: (string | null)[] = pref.figures ?? ui.apChart ?? CHART_DEF, chosen = slots.filter((k): k is string => !!k);
  const chartOpen = pref.open;
  const keepFigures = (figures: string[], open: boolean) => ctx.deskAct.saveUiPref("adsFigures", { figures, open } satisfies AdsFigures);
  const days = daysOf(ra, rb);
  const series = dailySeries(chosen, days, allCs, data.visits, metaIds.map(id => daily[id]));
  const total = (k: string) => val(allCs, AD.map(x => x.id), k, ra, rb, true);
  const setSlot = (i: number, k: string | null) => set(u => { const s = [...(u.apChart ?? CHART_DEF)]; while (s.length <= i) s.push(null); s[i] = k; return { ...u, apChart: s }; });
  const apChartV = {
    shut: !chartOpen, fold: () => keepFigures(chosen, !chartOpen), plain: true,
    tableShut: ui.apTableShut, foldTable: () => set(u => ({ ...u, apTableShut: !u.apTableShut })), adsN: listed.length,
    reading: !!apDayNeed && metaIds.length > 0, range: rangeTxt(ra, rb),
    days: days.map(d => ({ iso: d, label: dayLabel(d) })),
    tiles: slots.map((k, i) => {
      if (!k) return null;
      const m = CHART_METRICS.find(x => x[0] === k)!, on = !ui.apChartOff[k];
      return { key: k, label: m[1], total: chartFmt(total(k), m[2]), color: SERIES[i], tint: SERIES_TINT[i], on,
        toggle: () => set(u => ({ ...u, apChartOff: { ...u.apChartOff, [k]: !u.apChartOff[k] } })),
        options: CHART_METRICS.filter(x => x[0] === k || !chosen.includes(x[0])).map(x => ({ v: x[0], label: x[1] })),
        change: (e: { target: { value: string } }) => setSlot(i, e.target.value),
        remove: chosen.length > 1 ? () => setSlot(i, null) : null };
    }),
    canAdd: chosen.length < CHART_MAX,
    // + opens Customise metrics on the chart's tiles — the table's + list (2026-10-23).
    add: () => patch({ pane: "docked", kind: "metrics", mFor: "chart", mDraft: null, mDrag: null }),
    lines: slots.map((k, i) => (k && !ui.apChartOff[k] ? { key: k, color: SERIES[i], fmt: CHART_METRICS.find(x => x[0] === k)![2], label: CHART_METRICS.find(x => x[0] === k)![1], values: series[k] } : null))
      .filter((l): l is NonNullable<typeof l> => !!l),
  };
  // The figure strip over the table (D2a): the figures in equal centred columns, each with its line's colour; + adds one
  // (Customise metrics, the chart's list), hover × takes one off, Show chart opens the chart under it.
  // Per lead's hover (the owner, 2026-11-12: "鼠标指向它是 spent / leads", "记得写出他的算法"): how the figure is made, in
  // the period's own numbers, then the ads' spend alone ÷ leads.
  const cplHint = (): { sub?: string[]; title?: string } => {
    const crm = crmFigures(allCs, ctx, ra, rb), spent = metaFigures(metaOf(AD.map(x => x.id), ra, rb), crm).spend, rate = feeRate(ra, rb), n = totalLeads(ra, rb);
    if (spent == null || rate == null || !n) return {};
    const r2 = (v: number) => `RM ${v.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, share = spent * rate;
    return {
      sub: [`Spent ÷ total leads: ${r2(spent / n)}`, "Ads only, without the marketing fee"],
      title: [
        "Per lead = (Spent + marketing fee) ÷ Total leads",
        `(${r2(spent)} + ${r2(share)}) ÷ ${n} = ${r2((spent + share) / n)}`,
        // The fee's share line and Spent ÷ Leads again went (the owner, 2026-11-16, circling them): the first line says it.
      ].join("\n"),
    };
  };
  // Spent's and Leads' hover (the owner, 2026-11-16, Total cost RM 7,142 beside Spent RM 1,151 with Running picked: "增加指向
  // spent 要出现 running ads fee, & pause ads fee", then "leads 也是"): the running ads' part and the paused ads' part.
  const split = runSplit(ads, status, feeIds, feeRanges, ra, rb, (ids, a, b) => metaFigures(metaOf(ids, a, b), {}).spend ?? null, (cs, a, b) => crmFigures(cs, ctx, a, b).leads ?? 0);
  const spendHint = (): { sub?: string[]; title?: string } => {
    const s = split.spend;
    if (!s) return {};
    const r2 = (v: number) => `RM ${v.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, mon = feeRanges.map(([a]) => MON[new Date(a).getMonth()].slice(0, 3)).join(" + ");
    return { sub: [`Running ads ${r2(s.running)}`, `Paused ads ${r2(s.paused)}`, `${mon} all ads ${r2(s.running + s.paused)} · in Total cost`] };
  };
  const leadsHint = (): { sub?: string[]; title?: string } => {
    const l = split.leads;
    return { sub: [`Running ads ${l.running}`, `Paused ads ${l.paused}`, `All ads ${l.running + l.paused}`] };
  };
  const hintOf = (k: string) => (k === "cpl" ? cplHint() : k === "spend" ? spendHint() : k === "leads" ? leadsHint() : {});
  const picked = slots.map((k, i) => (k ? { key: k, label: STRIP_LABEL[k] ?? CHART_METRICS.find(x => x[0] === k)![1], total: chartFmt(total(k), CHART_METRICS.find(x => x[0] === k)![2]), color: SERIES[i],
    remove: chosen.length > 1 ? () => keepFigures(chosen.filter(x => x !== k), chartOpen) : null, ...hintOf(k),
    // Appointments opens its customers (the owner, 2026-11-23: "点 appt 6 的时候可以显示该客户资料"), Insight's list pane.
    ...(k === "appt" ? { open: () => ctx.patch({ pane: "overlay", kind: "clist", clist: "Appointments", clistIds: apptIds(allCs, ctx, ra, rb), infoId: null, visit: null }) } : {}) } : null)).filter((x): x is NonNullable<typeof x> => !!x);
  // The Revenue Team's marketing fee and the whole cost (the owner, 2026-11-12: the spend alone is not the whole cost; "mkt
  // fee 就只需要在 ads performance 的总览出现"): on the overview only, never an ad's column — the fee is the bill's, worked
  // out on each calendar month's whole spend (feeMonths, feeIds above). Always shown, not one of the picked figures, after
  // Spent; under the fee, the tier the month has reached and the spend to the next. Total cost = those months' spend + fee.
  const feeMon = feeRanges.map(([a, b]) => { const s = metaFigures(metaOf(feeIds, a, b), {}).spend; const m = monthFee(feeIds, brandOfFee, ids => metaFigures(metaOf(ids, a, b), {}).spend, fixed);
    return { a, s, fee: m?.fee ?? marketingFee(s, fixed), billed: m?.billed ?? (s != null && s > 0 ? 1 : 0) }; });
  const feeKnown = feeMon.length > 0 && feeMon.every(m => m.s != null);
  const feeSum = feeKnown ? feeMon.reduce((n, m) => n + (m.fee ?? 0), 0) : null, monSpend = feeKnown ? feeMon.reduce((n, m) => n + (m.s ?? 0), 0) : null;
  const monName = (t: number) => MON[new Date(t).getMonth()].slice(0, 3);
  const rmW = (n: number) => `RM ${Math.round(n).toLocaleString("en-MY")}`;
  // A fixed fee a month since 2026-11-25 (feeTier): its line says so, with nothing to reach.
  // Per brand since the same evening ("每个品牌各2500"): RM 2,500 × the brands that spent, each month.
  // Since 2026-11-27 the figure is the viewer's own (feeFixedOf) — RM 0 keeps the count of brands billed, at RM 0 each.
  const billed = feeMon.reduce((n, m) => n + m.billed, 0), rule = feeRule(fixed);
  const feeSub = !feeKnown ? [] : [`${rule.price} × ${billed}`, feeMon.length === 1 ? "Each brand that spent" : "Each brand, each month"];
  const feeTitle = [
    rule.rule, "",
    ...(feeKnown ? feeMon.flatMap(m => [`${monName(m.a)} ${new Date(m.a).getFullYear()}: spend ${rmW(m.s ?? 0)} → fee ${rmW(m.fee ?? 0)}`, feeWorking(m.s ?? 0)].filter(Boolean)) : []),
  ].join("\n");
  const feeItems = [
    { key: "mktfee", label: "Marketing fee", total: chartFmt(feeSum, "rm"), color: "var(--crm-faint-2)", remove: null, sub: feeSub, title: feeTitle,
      // Typed in place, the viewer's own (saved on the server per person; every figure that adds the fee follows it).
      fee: { value: fixed, save: (n: number) => ctx.deskAct.saveUiPref(FEE_PREF, n) } },
    { key: "totalcost", label: "Total cost", total: chartFmt(feeSum == null || monSpend == null ? null : monSpend + feeSum, "rm"), color: "var(--crm-ink)", remove: null,
      sub: feeKnown ? [`${feeMon.map(m => monName(m.a)).join(" + ")} spend + fee`] : [], title: feeKnown ? `${rmW(monSpend ?? 0)} spent + ${rmW(feeSum ?? 0)} marketing fee` : undefined },
  ];
  const at = picked.findIndex(x => x.key === "spend");
  const apStrip = {
    items: at < 0 ? [...picked, ...feeItems] : [...picked.slice(0, at + 1), ...feeItems, ...picked.slice(at + 1)],
    canAdd: chosen.length < CHART_MAX, add: () => patch({ pane: "docked", kind: "metrics", mFor: "chart", mDraft: null, mDrag: null }),
    open: chartOpen, toggle: () => keepFigures(chosen, !chartOpen),
  };
  // The table a page at a time: 5 / 10 / 20 (v2 frame 05); the total row stays every ad's.
  const per = ui.apPer || 5, pages = Math.max(1, Math.ceil(ADs.length / per)), pg = Math.min(ui.apPg, pages - 1);
  const apPager = { range: ADs.length ? `${pg * per + 1}–${Math.min(ADs.length, pg * per + per)} of ${ADs.length} ads` : "0 ads", per, sizes: [5, 10, 20],
    setPer: (n: number) => patch({ apPer: n, apPg: 0 }), pages, cur: pg, go: (i: number) => patch({ apPg: i }) };
  // v4 D2a: under Insight, Running is the v4 green (`--crm-v4-green`); the Ads Performance page keeps v2 brown.
  const stDot = (k: string) => (onIns && k === "Running" ? "var(--crm-v4-green)" : ST_META[k][1]);
  return {
    apNeed, apDayNeed, apChartV, apPager, apStrip,
    // D2a: under Insight the range button (the third filter) goes — the head's period drives the page.
    apInIns: onIns,
    // D2a: "+ Compare" in Insight's head (the range button that held it went); on, it reads "vs 22–31 Oct" with ×.
    insCmp: onIns && ui.insTab === "ads" ? { on: cmp, label: `vs ${rangeTxt(ca, cb)}`, toggle: () => patch({ apCmp: !cmp, apCmpMode: 0, insCmpPick: false }),
      // The chip's dates open the picker on the range compared now; Apply compares with the days picked.
      open: () => patch({ insCmpPick: true }),
      pick: cmp && ui.insCmpPick ? { value: { a: ca, b: cb }, apply: (r: { a: number; b: number }) => patch({ apCmp: true, apCmpMode: "custom", apCF: isoOf(r.a), apCT: isoOf(r.b), insCmpPick: false }),
        cancel: () => patch({ insCmpPick: false }) } : null } : null,
    // v4 notes/20: the head reads its dates as every Insight tab does ("1–10 Nov", D2a), so switching tabs changes no width.
    ...(onIns && ui.insTab === "ads" ? { insightSub: insightDates({ a: ra, b: rb }) } : {}),
    // Insight › Ads performance (v2 frame 01b) is this page's body under Insight's head.
    kAdsPerf: ui.tab === "adsperf" || (ui.tab === "insight" && ui.insTab === "ads") || (ui.tab === "reports" && ui.rpCat === "ads"),
    // 4a (frame 05): the head's tabs, the table's rows with their channel and Meta's headline, the total under an ink rule.
    ap4: {
      tabs: ([["Today", 4], ["This week", 5], ["This month", 0], ["Custom", "custom"]] as const).map(([label, k]) => ({ label, on: ui.apRange === k,
        custom: k === "custom", pick: () => { if (k !== "custom") patch({ apRange: k }); } })),
      cols: cols.map(m => ({ id: m[0], label: SHORT[m[0]] ?? m[1] + (m[3] === "rm" || m[3] === "rm2" ? " (RM)" : ""), arrow: srt?.k === m[0] ? (srt.dir === "asc" ? "↑" : "↓") : "", num: m[3] !== "t",
        sort: () => set(u => { const c = u.apSort; return { ...u, apSort: !c || c.k !== m[0] ? { k: m[0], dir: "desc" } : c.dir === "desc" ? { k: m[0], dir: "asc" } : null }; }) })),
      // Under the name, Assignment's line (the owner, 2026-12-08: "广告下方能不能显示广告开始日期" … "像assignment 一样"):
      // Running · since 3 Dec, Scheduled · starts …, Paused, Ended … — Meta's start date as Ads Manager keeps it (adRunLine).
      rows: ADs.slice(pg * per, pg * per + per).map(a => ({ name: a.name, brand: a.brand, run: adRunLine(data.adNames?.[a.id], now), headline: [a.brand, a.cs.find(c => c.adHeadline)?.adHeadline ?? ""].filter(Boolean).join(" · "), ch: (a.ch === "WhatsApp" ? "whatsapp" : "messenger") as "whatsapp" | "messenger",
        // The ad itself (the newest https link Meta sent with its leads, else Ads Manager), and hiding it from this list.
        // The ad itself, asked of Meta by the server (/member/crm-ad), not one customer's referral link (2026-10-29).
        url: a.id.startsWith("ch:") ? "" : `/member/crm-ad/${encodeURIComponent(a.id)}`,
        hidden: !!data.adNames?.[a.id]?.hidden,
        // A row pressed lists the ad's leads of the range — the Leads cell's customers (the owner, 2026-11-27: "点击后看到所有
        // 的 leads 名单"), in Insight's list pane, each to Customer info.
        open: () => ctx.patch({ pane: "overlay", kind: "clist", clist: `${AD_LEADS}${a.name}`, clistIds: leadIds(a.cs, ra, rb), clistSub: rangeTxt(ra, rb), clRep: null, infoId: null, visit: null }),
        // Overview's reply colours under the ad (the owner, 2026-11-28: "Ads performance 也要加这个颜色"), each to its customers.
        replies: (() => {
          const ids = new Set(leadIds(a.cs, ra, rb)), g = replyGroups(a.cs.filter(c => ids.has(c.id)), data.visits);
          const go = (pre: string, list: string[]) => (list.length ? () => ctx.patch({ pane: "overlay", kind: "clist", clist: `${pre}${a.name}`, clistIds: list, clistSub: rangeTxt(ra, rb), clRep: null, infoId: null, visit: null }) : undefined);
          return { ...g, openReplied: go(AD_REPLIED, g.replied), openNoReply: go(AD_NOREPLY, g.noReply), openAppt: go(AD_APPTS, g.appt), openWon: go(AD_WON, g.won) };
        })(),
        hide: data.can.manage && !a.id.startsWith("ch:") ? () => { const on = !data.adNames?.[a.id]?.hidden; void ctx.act.hideAd(a.id, on).then(ok => { if (ok) patch({ toast: on ? `${a.name} hidden from Ads Performance` : `${a.name} shown again` }); }); } : undefined,
        cells: cols.map(m => { const c = cell(a.cs, m, false, a.id, [a.id]), raw = val(a.cs, [a.id], m[0], ra, rb);
          // The Appts cell opens that ad's leads who booked a visit (the owner, 2026-11-27: "我要如何看到appt 的时候呢？") — the
          // cell's own customers (apptIds, as the strip's Appointments), only when there are some.
          const appts = m[0] === "appt" && raw ? () => ctx.patch({ pane: "overlay", kind: "clist", clist: `${AD_APPTS}${a.name}`, clistIds: apptIds(a.cs, ctx, ra, rb), clistSub: rangeTxt(ra, rb), clRep: null, infoId: null, visit: null }) : undefined;
          return { ...c, bar: m[0] === "apptrate" && raw != null ? Math.min(100, Math.round(raw * 2)) : null, ...(appts ? { open: appts } : {}) }; }) })),
      hiddenN, showHidden: !!ui.apShowHidden, toggleHidden: () => patch({ apShowHidden: !ui.apShowHidden }),
      total: { label: `All ${listed.length} ads`, cells: cols.map(m => (m[3] === "t" ? { v: "", cv: "", d: "", dc: "", db: "" } : cell(allCs, m, true, "", AD.map(x => x.id)))) },
      cmp,
    },
    apSrcOpen: !!ui.apSrcOpen, apSrcToggle: () => set(u => ({ ...u, apSrcOpen: !u.apSrcOpen, apStOpen: false })), apSrcCur: { label: sourceLabel(src), n: listed.length },
    apSrcOpts: SOURCE_PICKS.filter(p => sourcePickInView(data, p.v)).map(p => { const on = src === p.v; return { label: p.label, sub: p.sub, bg: on ? "var(--crm-tint-attention)" : "transparent", w: on ? 700 : 550, pad: p.sub ? "22px" : "10px", pick: () => patch({ apSrc: p.v, apSrcOpen: false, apPg: 0 } as Partial<typeof ui>) }; }),
    apStOpen: ui.apStOpen, apStToggle: () => set(u => ({ ...u, apStOpen: !u.apStOpen })), apStCur: { label: ST_META[apStF][0], dot: stDot(apStF), n: listed.length },
    apStOpts: (["all", "Running", "Paused"] as const).map(k => { const on = apStF === k, n = (k === "all" ? ads : ads.filter(a => status(a.id) === k)).filter(a => !a.id.startsWith("ch:")).length;
      return { label: ST_META[k][0], dot: stDot(k), n, bg: on ? ST_META[k][3] : "transparent", fg: on ? ST_META[k][4] : "var(--crm-ink)", w: on ? 700 : 550, pick: () => patch({ apStF: k, apStOpen: false }) }; }),
    apHead: cols.map(m => { const on = srt?.k === m[0]; return { resize: resizer(m[0], 104), unsize: () => unsize(m[0]), label: m[1] + (m[3] === "rm" || m[3] === "rm2" ? " (RM)" : ""), arrow: on ? (srt?.dir === "asc" ? "▲" : "▼") : "↕", ac: on ? "var(--crm-rust)" : "var(--crm-faint-2)", fg: on ? "var(--crm-ink)" : "var(--crm-muted)",
      sort: () => set(u => { const c = u.apSort; return { ...u, apSort: !c || c.k !== m[0] ? { k: m[0], dir: "desc" } : c.dir === "desc" ? { k: m[0], dir: "asc" } : null }; }) }; }),
    apNameArrow: srt?.k === "name" ? (srt.dir === "asc" ? "▲" : "▼") : "↕", apNameAc: srt?.k === "name" ? "var(--crm-rust)" : "var(--crm-faint-2)",
    apSortName: () => set(u => { const c = u.apSort; return { ...u, apSort: !c || c.k !== "name" ? { k: "name", dir: "asc" } : c.dir === "asc" ? { k: "name", dir: "desc" } : null }; }),
    apNameResize: resizer("name", 220), apNameUnsize: () => unsize("name"),
    // A dragged column keeps its width; the others share what is left, as the design's.
    apRows: rows, apNSel: cols.length,
    apCols: [W.name ? `${W.name}px` : "minmax(220px, 1.6fr)", ...(cols.length ? cols : [null]).map(m => (m && W[m[0]] ? `${W[m[0]]}px` : "minmax(104px, 1fr)"))].join(" "),
    apMinW: 40 + (W.name ?? 220) + cols.reduce((n, m) => n + (W[m[0]] ?? 104) + 12, 0),
    apRangeLabel: `${custom ? ui.apPreset || "Custom" : R[ui.apRange as number][0]} · ${rangeTxt(ra, rb)}`, apCmpOn: cmp, apMainShort: rangeTxt(ra, rb), apCmpShort: rangeTxt(ca, cb),
    apCmpLabel: cmp ? `vs ${(CM[cmode === "custom" ? 3 : typeof cmode === "number" ? cmode : 0] ?? CM[0])[1]}` : "Compare",
    apDlOpen: ui.apDlOpen, apToggleDl: () => set(u => ({ ...u, apDlOpen: !u.apDlOpen })),
    apDl: ([["XLS", "Excel (.xlsx)", "var(--crm-tint-follow)", "var(--crm-brown)", "xlsx"], ["CSV", "CSV", "var(--crm-field)", "var(--crm-muted)", "csv"], ["PDF", "PDF report", "var(--crm-tint-attention)", "var(--crm-oxblood)", "pdf"]] as const).map(([tag, label, bg, fg, kind]) => ({ tag, label, bg, fg, hint: "", v: kind,
      pick: () => { patch({ apDlOpen: false }); void download(kind, ["Ad", ...cols.map(m => m[1] + (m[3] === "rm" || m[3] === "rm2" ? " (RM)" : ""))], rows.map(r => [r.name, ...r.cells.map(c => c.v)]), `Ads Performance ${rangeTxt(ra, rb)}`); } })),
    dpOpen: () => set(u => ({ ...u, dp: { open: true, from: custom ? u.apF : isoOf(ra), to: custom ? u.apT : isoOf(rb), cf: isoOf(ca), ct: isoOf(cb), preset: custom ? u.apPreset || "Custom" : R[u.apRange as number][0], cmp: u.apCmp, days: 30, step: 0, target: "main", month: new Date(ra).getMonth(), year: new Date(ra).getFullYear(), txt: {} } })),
    dpCancel: () => upd({ open: false }), dpToggleCmp: () => upd({ cmp: !d?.cmp, target: !d?.cmp ? "cmp" : "main", step: 0 }),
    dpPrev: () => upd({ month: ((d?.month ?? now.getMonth()) + 11) % 12, year: (d?.month ?? now.getMonth()) === 0 ? (d?.year ?? now.getFullYear()) - 1 : d?.year ?? now.getFullYear() }),
    dpNext: () => upd({ month: ((d?.month ?? now.getMonth()) + 1) % 12, year: (d?.month ?? now.getMonth()) === 11 ? (d?.year ?? now.getFullYear()) + 1 : d?.year ?? now.getFullYear() }),
    dpSetDays: (e: { target: { value: string } }) => { const n = Math.max(1, parseInt(e.target.value, 10) || 1); upd({ days: n, preset: `Last ${n} days`, from: isoOf(T - (n - 1) * DAY), to: isoOf(T) }); },
    dpApply: () => set(u => (u.dp ? { ...u, apRange: "custom", apF: u.dp.from, apT: u.dp.to, apCF: u.dp.cf, apCT: u.dp.ct, apPreset: u.dp.preset, apCmp: u.dp.cmp, apCmpMode: "range", dp: { ...u.dp, open: false } } : u)),
    dp: dpVM,
    openMetrics: () => patch({ pane: "docked", kind: "metrics", mFor: "ads", mDraft: null, mDrag: null }),
    saveMetrics: () => { if (forChart) keepFigures(chartPick(ui.mDraft ?? baseOf(ui)).filter((k): k is string => !!k), chartOpen); set(u => ({ ...u, ...(u.mFor === "cards" ? { insCards: (u.mDraft ?? baseOf(u)).length ? u.mDraft ?? baseOf(u) : INS_CARDS }
      : u.mFor === "chart" ? { apChart: chartPick(u.mDraft ?? baseOf(u)) } : { apSel: u.mDraft ?? baseOf(u) }), mDraft: null, mDrag: null, pane: "closed" })); },
    mDirty: !!ui.mDraft && JSON.stringify(ui.mDraft) !== JSON.stringify(baseOf(ui)),
    mq: ui.mq, setMq: (e: { target: { value: string } }) => patch({ mq: e.target.value }), resetMetrics: () => patch({ mDraft: [...(forCards ? INS_CARDS : forChart ? CHART_DEF.filter((k): k is string => !!k) : DEF)] }),
    mFoldAllLabel: METRICS.every(g => ui.mFold[g[0]]) ? "Expand all" : "Collapse all",
    mFoldAll: () => set(u => { const all = METRICS.every(g => u.mFold[g[0]]); return { ...u, mFold: { ...u.mFold, ...Object.fromEntries(METRICS.map(g => [g[0], !all])) } }; }),
    mGroups: METRICS.map(([label, src, items]) => ({ label, src, open: !!q || !ui.mFold[label], rot: !!q || !ui.mFold[label] ? 0 : -90, nSel: `${items.filter(m => dsel.includes(m[0])).length} of ${items.filter(m => !(forChart && (m[3] === "t" || NOT_CHARTED.has(m[0])))).length}`,
      fold: () => set(u => ({ ...u, mFold: { ...u.mFold, [label]: !u.mFold[label] } })),
      items: items.filter(m => (!q || m[1].toLowerCase().includes(q)) && !(forChart && (m[3] === "t" || NOT_CHARTED.has(m[0])))).map(m => { const on = dsel.includes(m[0]);
        return { label: m[1], hint: m[2], on, bg: on ? "var(--crm-rust)" : "#fff", bd: on ? "var(--crm-rust)" : "var(--crm-faint-2)",
          toggle: () => set(u => { const c = u.mDraft ?? baseOf(u); if (!c.includes(m[0]) && u.mFor === "chart" && c.length >= CHART_MAX) return u; return { ...u, mDraft: c.includes(m[0]) ? c.filter(x => x !== m[0]) : [...c, m[0]] }; }) }; }) })).filter(g => g.items.length),
    mOrder: dcols.map((m, i) => { const mvTo = (j: number) => set(u => { const c = [...(u.mDraft ?? baseOf(u))].filter(k => ALL.some(x => x[0] === k)); const [x] = c.splice(i, 1); c.splice(j, 0, x); return { ...u, mDraft: c, mDrag: null }; });
      const dragging = ui.mDrag === i;
      return { n: i + 1, label: m[1], first: i === 0, last: i === dcols.length - 1, upC: i === 0 ? "var(--crm-line)" : "var(--crm-ink-soft)", dnC: i === dcols.length - 1 ? "var(--crm-line)" : "var(--crm-ink-soft)", bg: "#fff",
        sh: dragging ? "0 6px 18px rgba(42,22,12,.22)" : "none", bd: dragging ? "transparent" : "var(--crm-field)", z: dragging ? 2 : 1,
        up: () => { if (i > 0) mvTo(i - 1); }, down: () => { if (i < dcols.length - 1) mvTo(i + 1); },
        rm: () => set(u => ({ ...u, mDraft: (u.mDraft ?? baseOf(u)).filter(k => k !== m[0]) })),
        // The row held is read from the state itself, not this render's copy: a drag's dragover events come faster than the
        // list redraws, and a stale index swapped the row straight back (the owner, 2026-10-27: "拉住无法调整"). setData:
        // Firefox starts no drag without it.
        dStart: (e: { dataTransfer: DataTransfer }) => { e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", String(i)); } catch { /* not every browser lets it */ } afterDragStart(() => patch({ mDrag: i })); },
        dOver: (e: { preventDefault(): void; dataTransfer?: DataTransfer; clientY?: number; currentTarget?: unknown }) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "move"; set(u => { if (!pastMiddle(u.mDrag, i, e, "y")) return u; const c = moveHeld((u.mDraft ?? baseOf(u)).filter(k => ALL.some(x => x[0] === k)), u.mDrag, i); return c ? { ...u, mDraft: c, mDrag: i } : u; }); },
        dDrop: (e: { preventDefault(): void }) => { e.preventDefault(); patch({ mDrag: null }); }, dEnd: () => patch({ mDrag: null }) }; }),
    mOrdOpen: !ui.mFold.__order, mOrdRot: ui.mFold.__order ? -90 : 0, mOrdFold: () => set(u => ({ ...u, mFold: { ...u.mFold, __order: !u.mFold.__order } })),
    syncedNote: "Not connected to Meta Ads yet",
  };
}
type DeskCtxDp = DeskCtx["ui"]["dp"];

/** Download report (F1): what is on screen — Excel through `xlsx` and CSV as text in the browser; the PDF from the server
 * (/member/crm-ads-report, the portal's PDF house style — its library is not the browser's to load). */
async function download(kind: "xlsx" | "csv" | "pdf", head: string[], rows: string[][], title: string) {
  const name = title.replace(/[^\w –-]+/g, "").trim();
  const save = (blob: Blob, ext: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  if (kind === "csv") { const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s); save(new Blob([[head, ...rows].map(r => r.map(esc).join(",")).join("\n")], { type: "text/csv" }), "csv"); return; }
  if (kind === "xlsx") { const XLSX = await import("xlsx"); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), "Ads Performance");
    save(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "xlsx"); return; }
  const a = document.createElement("a"); a.href = `/member/crm-ads-report?d=${adsReportParam({ title, head, rows })}`; a.download = `${name}.pdf`; a.click();
}
