/**
 * Profile › Closed deals (the owner, 2026-11-20: "在 crm profile 里面设计一个是可以让业务看到自己过往的成交记录"): The Conts
 * ERP's sales orders of this person (2026-12-26; deals-figures.ts) — the day, the number, the total, and of one linked to a
 * chat the customer, the visit it was won at and its quotation. A Won customer with no sales order linked stands among them at
 * the amount typed when they were won (2026-12-28), and says so; with none typed, in a group under the months, in no total.
 */
import type { DealRow, DealsVM } from "../../shared/closed-deals";
import { openViewer } from "../../shared/viewer";
import { formatIntlDate } from "@/lib/utils";
import { money } from "./common";
import { allClosedDeals, closedDeals, countedIn, dealsOf, partsOf, tookOf, type ClosedDeal } from "./deals-figures";

export { allClosedDeals, closedDeals, countedIn, tookOf };
export type { ClosedDeal };

export type DealPeriod = "today" | "week" | "month" | "3m" | "year" | "all" | "custom";
export const DEAL_PERIODS: [DealPeriod, string][] = [["month", "This month"], ["3m", "3 months"], ["year", "This year"], ["all", "All"]];

/** The deals inside a period ending now: this calendar month, the last three months with this one, this year, or all. */
export function dealsIn<D extends { at: string }>(deals: D[], period: DealPeriod, now: Date, range?: { a: number; b: number } | null): D[] {
  if (period === "all") return deals;
  // Custom (the desktop, 2026-11-23: "加可 custom 时间线（像 insight 一样）"): from the first day's start to the last day's end.
  if (period === "custom") {
    if (!range) return deals;
    const a = new Date(range.a), b = new Date(range.b), from = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime(), to = new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getTime();
    return deals.filter(d => { const t = new Date(d.at).getTime(); return t >= from && t < to; });
  }
  const y = now.getFullYear(), m = now.getMonth(), dd = now.getDate();
  const from = period === "today" ? new Date(y, m, dd) : period === "week" ? new Date(y, m, dd - ((now.getDay() + 6) % 7))
    : period === "month" ? new Date(y, m, 1) : period === "3m" ? new Date(y, m - 2, 1) : new Date(y, 0, 1);
  return deals.filter(d => new Date(d.at).getTime() >= from.getTime());
}

/** Month by month, newest first: "November 2026", its deals and their total. */
export function dealsByMonth(deals: ClosedDeal[]): { key: string; label: string; deals: ClosedDeal[]; total: number }[] {
  const groups = new Map<string, ClosedDeal[]>();
  for (const d of deals) if (d.amount != null) {
    const t = new Date(d.at), key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([key, ds]) => ({
    key, label: new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    deals: ds, total: ds.reduce((s, d) => s + (d.amount ?? 0), 0),
  }));
}

const TYPED = "CRM amount, not linked to ERP";
const IMAGE = /\.(jpe?g|png|webp|heic|gif)$/i, PDF = /\.pdf$/i;

/** The page's view model, for Mine (one's own) and the Team side (everybody's, a person to pick, each row says who). */
export function dealsView(o: {
  deals: ClosedDeal[]; per: DealPeriod; setPer: (p: DealPeriod) => void; now: Date;
  roomName: (id: string) => string; fileUrl: (path: string) => Promise<string | null>;
  openChat: (customerId: string) => (() => void) | null; back: () => void; ownBack?: boolean;
  nameOf?: (id: string | null | undefined) => string; who?: string | null; setWho?: (id: string | null) => void;
  /** The desktop's own periods (Today … Custom) and Custom's days; the phone keeps DEAL_PERIODS. */
  periods?: [DealPeriod, string][]; range?: { a: number; b: number } | null;
}): DealsVM {
  const shown = dealsIn(o.who ? dealsOf(o.deals, new Set([o.who])) : o.deals, o.per, o.now, o.range);
  const sum = shown.reduce((t, d) => t + (d.amount ?? 0), 0), n = countedIn(shown), waiting = shown.filter(d => d.amount == null);
  const fileOpen = (path: string, name: string) => () => {
    void o.fileUrl(path).then(url => { if (url) openViewer([{ kind: IMAGE.test(path) ? "image" : "file", url, name, ...(PDF.test(path) ? { mime: "application/pdf" } : {}) }], 0); });
  };
  const nameOf = (s: ClosedDeal["sellers"][number]) => { const n = o.nameOf?.(s.id); return n && n !== "—" ? n : s.name || "—"; };
  const sellers = o.setWho && o.nameOf ? [...new Map(o.deals.flatMap(d => d.sellers).map(s => [s.id, nameOf(s)]))] : [];
  const dayOf = (at: string) => formatIntlDate(new Date(at), { day: "numeric", month: "short" }, "en-GB");
  const row = (d: ClosedDeal): DealRow => {
    const by = o.nameOf ? d.sellers.map(nameOf).join(" + ") : "", day = dayOf(d.at), part = partsOf(d), files = d.visit?.wonFiles;
    return {
      day, by, first: d.firstAt ? dayOf(d.firstAt) : "", took: d.customerId ? tookOf(d.firstAt, d.at) : "", unit: d.unit ?? "", ad: d.ad ?? "", doc: d.doc ?? "", typed: d.typed ? TYPED : "",
      key: d.key, name: d.name, ini: initials(d.name), amount: d.amount != null ? money(d.amount) : "—",
      note: [d.customerId ? "" : "No chat linked", d.doc && part < 0.995 ? `${Math.round(part * 100)}% share` : ""].filter(Boolean).join(" · "),
      when: [d.doc ? day : "Won " + day, by].filter(Boolean).join(" · "),
      where: d.visit ? (d.visit.kind ? d.visit.label || d.visit.place || "" : o.roomName(d.visit.showroomId)) : "",
      files: files ? [{ label: "Quotation", file: files.quote, open: fileOpen(files.quote.path, files.quote.name) },
        ...(files.slip ? [{ label: "Bank slip", file: files.slip, open: fileOpen(files.slip.path, files.slip.name) }] : [])] : [],
      open: d.customerId ? o.openChat(d.customerId) : null,
    };
  };
  return {
    back: o.back, ownBack: o.ownBack,
    periods: (o.periods ?? DEAL_PERIODS).map(([k, label]) => ({ label, on: o.per === k, pick: () => o.setPer(k) })),
    people: sellers.length && o.setWho && o.nameOf ? [{ label: "Everyone", on: !o.who, pick: () => o.setWho!(null) },
      ...sellers.map(([id, label]) => ({ label, on: o.who === id, pick: () => o.setWho!(id) })).sort((a, b) => a.label.localeCompare(b.label))] : undefined,
    total: money(sum), count: String(n), avg: n ? money(Math.round(sum / n)) : "—",
    empty: o.deals.length ? "No deals closed in this period." : "No closed deals yet. The Conts ERP’s sales orders show here.",
    months: [
      ...dealsByMonth(shown).map(m => ({ key: m.key, label: m.label, total: money(m.total), n: m.deals.length, noun: m.deals.length === 1 ? "deal" : "deals", rows: m.deals.map(row) })),
      ...(waiting.length ? [{ key: "none", label: "Won, no sales order yet", total: "", n: waiting.length, noun: waiting.length === 1 ? "customer" : "customers", rows: waiting.map(row) }] : []),
    ],
  };
}
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";
