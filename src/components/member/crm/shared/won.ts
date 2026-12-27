/**
 * IR's Won, one rule for the computer and the phone (the owner, 2026-12-27: "won 的要算这段时间成交的，这样才准确", then
 * "手機的計算方式也一起改；電腦& 手機的計算方式要相同"): a customer still Won counts on the day the deal closed (their last
 * won event), whenever they came in; a deal taken back is no deal. CrmApp works the days out once, on IR alone; without
 * them (Fair, DC) Won stays the period's leads that are now Won.
 */
import type { CrmCustomer, CrmData } from "@/lib/member/crm-data";

/** Each customer still Won → the start of the day their deal closed. */
export type ClosedDays = ReadonlyMap<string, number>;

export function closedDays(data: Pick<CrmData, "customers" | "events">): ClosedDays {
  const won = new Set(data.customers.filter(c => c.status === "won").map(c => c.id)), out = new Map<string, number>();
  for (const e of data.events) {
    if (e.kind !== "won" || !e.customerId || !won.has(e.customerId)) continue;
    const day = new Date(e.at).setHours(0, 0, 0, 0);
    if (day > (out.get(e.customerId) ?? -Infinity)) out.set(e.customerId, day);
  }
  return out;
}
/** Those of `cs` whose deal closed from day `a` to day `b`. */
export const closedOf = (cs: CrmCustomer[], closed: ClosedDays, a: number, b: number) =>
  cs.filter(c => { const d = closed.get(c.id); return d != null && d >= a && d <= b; });
/** Won of a period: the deals closed in it (IR), else its leads now Won. */
export const wonOf = (cs: CrmCustomer[], leads: CrmCustomer[], closed: ClosedDays | undefined, a: number, b: number) =>
  closed ? closedOf(cs, closed, a, b) : leads.filter(c => c.status === "won");
/** A figure's words where Won is counted by the day it closed. */
export const wonWords = (key: string, words: string, closed: ClosedDays | undefined) =>
  closed && key === "won" ? "Deals closed in the period, whenever the lead came in" : words;
