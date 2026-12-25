// Whose each closed deal is and when it closed (deals.ts hands these on), apart from the page that opens its files.
import type { CrmData, CrmVisit } from "@/lib/member/crm-data";

export interface ClosedDeal {
  customerId: string;
  name: string;
  amount: number | null;
  /** When it was won: the journey's status event to won, else the Won visit's start. */
  at: string;
  visit: CrmVisit | null;
  /** The customer's first contact (their chat's start) — how long the deal took (the owner, 2026-11-23). */
  firstAt?: string;
  /** Unit size and where the lead came from, for the desktop's table (2026-11-23). */
  unit?: string; ad?: string;
}

export function closedDeals(data: Pick<CrmData, "customers" | "visits" | "events">, ownerId: string): ClosedDeal[] {
  const out: ClosedDeal[] = [];
  for (const c of data.customers) {
    if (c.status !== "won") continue;
    const ev = data.events
      .filter(e => e.customerId === c.id && (e.kind === "won" || (e.kind === "status" && e.data?.to === "won")))
      .sort((a, b) => b.at.localeCompare(a.at))[0];
    if ((ev?.owner ?? c.assignedTo) !== ownerId) continue;
    const visit = data.visits.filter(v => v.customerId === c.id && v.outcome === "won").sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
    const at = ev?.at ?? visit?.start;
    if (!at) continue;
    out.push({ customerId: c.id, name: c.name, amount: c.wonAmount, at, visit, firstAt: c.createdAt, unit: c.details?.size || "", ad: c.ad || "" });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** How long a deal took, first contact to won: "Same day", "1 day", "18 days". */
export function tookOf(firstAt: string | undefined, at: string): string {
  if (!firstAt) return "";
  const a = new Date(firstAt), b = new Date(at);
  const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86_400_000);
  return days <= 0 ? "Same day" : days === 1 ? "1 day" : `${days} days`;
}

/** Every Won customer the CRM reads, each credited to its seller (the Team side's Closed deals, 2026-11-20). */
export function allClosedDeals(data: Pick<CrmData, "customers" | "visits" | "events">): (ClosedDeal & { seller: string | null })[] {
  const sellers = new Set<string | null>();
  for (const c of data.customers) if (c.status === "won") {
    const ev = data.events.filter(e => e.customerId === c.id && (e.kind === "won" || (e.kind === "status" && e.data?.to === "won"))).sort((a, b) => b.at.localeCompare(a.at))[0];
    sellers.add(ev?.owner ?? c.assignedTo);
  }
  return [...sellers].flatMap(s => (s ? closedDeals(data, s).map(d => ({ ...d, seller: s })) : [])).sort((a, b) => b.at.localeCompare(a.at));
}
