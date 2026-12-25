/**
 * What Insight's and Ads Performance's figures are counted by — days, the period before, the marketing fee, one person one
 * lead — apart from their pages' view models (insight.ts and adsperf.ts, which hand them on), so that the server may count
 * the same way.
 */
import type { CrmCustomer } from "@/lib/member/crm-data";
import type { SourceBrand } from "@/lib/member/crm-source";

export const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const isoOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** The period before: a whole month the month before, otherwise the same number of days just before (v2's deltas). */
export function prevRange(r: { a: number; b: number }): { a: number; b: number } {
  const a = new Date(r.a), b = new Date(r.b);
  const wholeMonth = a.getDate() === 1 && new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getDate() === 1 && a.getMonth() === b.getMonth();
  if (wholeMonth) return { a: new Date(a.getFullYear(), a.getMonth() - 1, 1).getTime(), b: new Date(a.getFullYear(), a.getMonth(), 0).getTime() };
  const days = Math.round((r.b - r.a) / 86_400_000) + 1;
  return { a: new Date(a.getFullYear(), a.getMonth(), a.getDate() - days).getTime(), b: new Date(a.getFullYear(), a.getMonth(), a.getDate() - 1).getTime() };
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
