import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { MemberBookOrder, MemberOrderBook } from "@/lib/member/order-book";
import { insightMain, type InsightInput } from "./insight-model";
import { Personal } from "./InsightMain";
import { monthPeriod } from "./period";

afterEach(cleanup);

const own = (id: string, revenue: number): MemberBookOrder => ({
  id, number: `2990-SO-2611-${id}`, ref: null, customer: "Helena Kong", date: "2026-11-03", sourceMonth: "2026-11", recognitionMonth: "2026-11",
  brand: "2990S", booth: "2990S", venue: "PENANG WATERFRONT CONVENTION CENTRE", fairStart: "2026-10-29", fairEnd: "2026-12-31", organiser: "MALL MGMT",
  week: "2026-10-30", revenue, margin: null, noSales: false, ownScheme: true, kpiQty: 0, cleared: true, carried: false, manual: false,
  total: revenue, paid: revenue, depositNeeded: 0, lines: [], own: true, share: null,
});
const book = (orders: MemberBookOrder[]): MemberOrderBook => ({
  from: "2026-11", through: "2026-11", asOf: "2026-11-12T00:00:00Z", paysFrom: "2026-11", closedMonths: [], brandWeeks: {}, orders,
  margins: { overall: null, brands: {} },
});
const input = (orders: MemberBookOrder[]): InsightInput => ({
  period: monthPeriod("2026-11", "2026-11"), book: book(orders), me: null, downline: [], target: null,
  kpi: { schemeId: "s", period: "2026-11", asOf: "2026-11-12T00:00:00Z", enabled: false, items: [], total: 0, threshold: null, hit: null },
  bands: [], name: "ETHAN", title: "Revenue Specialist",
});
const actions = { toBills() {}, toKpi() {}, toWaiting() {}, openBrand() {} };
/** The stylesheet's rule for a class, as written. */
const rule = (name: string) => readFileSync("src/components/member/app/insight/insight.module.css", "utf8").match(new RegExp(`^\\.${name} \\{([^}]*)\\}`, "m"))?.[1] ?? "";

// 2027-01-02 — the user, two pictures: the KPI card ran past the phone's edge with Orders behind it, and "这一根不能滑去右边".
// It never slid: a button's text does not wrap (base.module.css), so a KPI item's long name stretched its half of the grid.
describe("Insight › the KPI items and Orders cards", () => {
  it("are two halves of the page whatever they hold", () => {
    expect(rule("pair")).toContain("grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)");
    expect(rule("miniBody")).toContain("min-width: 0");
    expect(rule("miniSub")).toContain("white-space: normal");
  });

  it("give a KPI item a line, its name cut before its count is", () => {
    const vm = insightMain(input([own("017", 3_740)])).personal;
    render(<Personal vm={{ ...vm, kpi: { ...vm.kpi, value: "27", top: [{ name: "WEAVE · Sofa fabric", n: 9 }, { name: "TRION (A) (HB STR) BEDFRAME", n: 18 }] } }} actions={actions} />);
    const card = screen.getByRole("button", { name: /KPI items/ });
    for (const text of ["WEAVE · Sofa fabric", "9", "TRION (A) (HB STR) BEDFRAME", "18"]) expect(within(card).getByText(text)).toBeVisible();
    expect(within(card).queryByText("No KPI items yet")).toBeNull();
    expect(rule("miniItems")).toContain("grid-template-columns: minmax(0, 1fr) auto");
    expect(rule("miniItem")).toMatch(/overflow: hidden;.*text-overflow: ellipsis/);
  });

  it("say so where there is none to name", () => {
    render(<Personal vm={insightMain(input([own("017", 3_740)])).personal} actions={actions} />);
    expect(within(screen.getByRole("button", { name: /KPI items/ })).getByText("KPI is off this month")).toBeVisible();
  });
});

const margins = () => screen.getByRole("heading", { name: "Margin by brand" }).closest("section")!;

// 2026-11-12 — found on production the day 2990s went onto its own scheme: ETHAN's November (six 2990s bills,
// RM 21,200) read "Margin by brand · No sales yet" over "No counted sales yet."
describe("Insight › Margin by brand", () => {
  it("says Own scheme of a month sold on a brand's own scheme — never that nothing was sold", () => {
    render(<Personal vm={insightMain(input([own("017", 3_740), own("020", 3_990)])).personal} actions={actions} />);
    expect(screen.getByText("RM 7,730")).toBeVisible();
    expect(within(margins()).getByText("Own scheme")).toBeVisible();
    expect(screen.queryByText("No sales yet")).toBeNull();
    expect(screen.queryByText("No counted sales yet.")).toBeNull();
  });

  it("still says so of a month with no bill", () => {
    render(<Personal vm={insightMain(input([])).personal} actions={actions} />);
    expect(within(margins()).getByText("No sales yet")).toBeVisible();
    expect(within(margins()).getByText("No counted sales yet.")).toBeVisible();
  });
});
