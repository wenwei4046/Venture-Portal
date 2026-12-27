import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { IrSimple } from "../shared/ir-simple";
import { DeskAdsTable4a, DeskInsight4a, type AdsBits, type InsightBits } from "./Desk4a";
import { DeskDeals } from "./DeskDeals";

// IR's Ads performance, Team performance and Closed deals are laid out again (2026-12-27 — the owner: "把 Ads performance 等页也像
// Overview 那样重排，功能不减"): the same view models, so no figure, link or control may be missing.
beforeAll(() => { globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver; });
const ir = (x: React.ReactNode, on = true) => render(<IrSimple.Provider value={on}>{x}</IrSimple.Provider>);

const f = Object.fromEntries(["fee", "add", "toggle", "removeLeads", "openAppt", "sortName", "sortLeads", "openAd", "metrics", "hidden", "page", "cell"].map(k => [k, vi.fn()]));
const cell = (v: string, extra = {}) => ({ v, d: "", db: "", dc: "", bg: "", ...extra });
const ads = (open = false) => ({
  apSortName: f.sortName, apNameArrow: "▼", openMetrics: f.metrics,
  ap4: { cmp: true, cols: [{ id: "leads", label: "Leads", arrow: "↓", num: true, sort: f.sortLeads }, { id: "won", label: "Won", arrow: "", num: true, sort: () => {} }],
    rows: [{ name: "Skyline Video", ch: "whatsapp", open: f.openAd, run: "Running · since 2 Nov", replies: { replied: [], noReply: [] }, cells: [cell("12", { d: "+3", open: f.cell }), cell("4")] }],
    total: { label: "All ads", cells: [cell("12"), cell("4")] }, hiddenN: 2, showHidden: false, toggleHidden: f.hidden },
  apChartV: { shut: !open, fold: () => {}, reading: false, range: "1 – 30 Nov", adsN: 7, days: [{ iso: "2026-11-01", label: "1 Nov" }, { iso: "2026-11-02", label: "2 Nov" }],
    tiles: [], canAdd: true, add: () => {}, lines: [{ key: "leads", color: "#000", fmt: "n", label: "Leads", values: [5, 7] }, { key: "spend", color: "#000", fmt: "rm", label: "Spent", values: [10, 90] }] },
  apStrip: { canAdd: true, add: f.add, open, toggle: f.toggle, items: [
    { key: "spend", label: "Spent", total: "RM 100", color: "#000", remove: () => {}, sub: ["Running ads RM 80"] },
    { key: "mktfee", label: "Marketing fee", total: "RM 0", color: "#000", remove: null, sub: ["RM 0 × 1"], title: "Fee rule", fee: { value: 0, save: f.fee } },
    { key: "leads", label: "Leads", total: "12", color: "#000", remove: f.removeLeads, sub: ["Paused ads 3"] },
    { key: "appt", label: "Appointments", total: "6", color: "#000", remove: null, open: f.openAppt }] },
  apPager: { range: "1–5 of 7 ads", per: 5, sizes: [5, 10], setPer: () => {}, pages: 2, cur: 0, go: f.page },
}) as unknown as AdsBits;

describe("IR's desktop Ads performance", () => {
  it("is IR's alone", () => {
    expect(ir(<DeskAdsTable4a v={ads()} />, false).container.querySelector("[data-ir-desk-ads]")).toBeNull();
    expect(ir(<DeskAdsTable4a v={ads()} />).container.querySelector("[data-ir-desk-ads]")).not.toBeNull();
  });
  it("draws every figure once with its hover, and presses everything", () => {
    const v = ads(), { container } = ir(<DeskAdsTable4a v={v} />);
    const boxes = [...container.querySelectorAll<HTMLElement>("[data-ads-figure]")];
    expect(boxes.map(b => b.dataset.adsFigure).sort()).toEqual(["appt", "leads", "mktfee", "spend"]);
    for (const it of v.apStrip!.items) {
      const b = boxes.find(x => x.dataset.adsFigure === it.key)!;
      expect(b.textContent).toContain(it.total.replace("RM ", ""));
      fireEvent.mouseEnter(b); for (const s of it.sub ?? []) expect(b.textContent).toContain(s); fireEvent.mouseLeave(b);
    }
    fireEvent.click(boxes.find(b => b.dataset.adsFigure === "appt")!);
    for (const n of ["Remove Leads", "Add a figure"]) fireEvent.click(screen.getByLabelText(n));
    for (const n of ["Show chart", "Columns", "Ad ↓", "Leads ↓", "Hidden ads (2) · show"]) fireEvent.click(screen.getByText(n, { selector: "button" }));
    fireEvent.click(screen.getByText("12", { selector: "[data-ads-row] *" }));
    expect(f.cell).toHaveBeenCalled();
    fireEvent.click(container.querySelector("[data-ads-row]")!);
    for (const k of ["openAppt", "removeLeads", "add", "toggle", "metrics", "sortName", "sortLeads", "hidden", "openAd"]) expect(f[k], k).toHaveBeenCalled();
    for (const t of ["Skyline Video", "Running · since 2 Nov", "+3", "All ads"]) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    expect(container.textContent).toContain("1–5 of 7 ads");
  });
  it("another figure can be the large one, drawn day by day", () => {
    ir(<DeskAdsTable4a v={ads()} />);
    expect(screen.getByLabelText("Leads by day")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Show Spent by day"));
    expect(screen.getByLabelText("Spent by day")).toBeTruthy();
    expect(f.removeLeads.mock.calls.length).toBe(1);
  });
});

describe("IR's desktop Team performance", () => {
  const metric = (label: string, open = vi.fn()) => ({ label, value: "9", unit: "%", d: "+2", deltaColor: "", first: false, open });
  it("keeps the brands, every figure, team and status, each opening its own", () => {
    const m = ["Leads", "Appt rate", "Show-up", "Won", "Avg. reply", "Lost"].map(l => ({ ...metric(l), ...(l === "Appt rate" ? { value: "42%", unit: "", count: { value: "11", d: "+3", good: true } } : {}) })), brand = vi.fn(), pick = vi.fn(), st = vi.fn(), shut = vi.fn();
    const row = { name: "Team Ann", sub: "4 people", leads: "9", appt: "5 (56%)", apptW: "56%", show: "3 (60%)", won: "22%", lost: "11%", wonN: 2, lostN: 1, dot: "", person: false, open: false, pick };
    const v = { src4: [{ label: "All", on: true, pick: () => {} }, { label: "DC", on: false, pick: brand }], metrics4: m, teams4: [row, { ...row, name: "Ben", person: true }],
      status4: [{ label: "New", n: 9, color: "", text: "", pct: "100%", open: st }, { label: "Won", n: 1, color: "", text: "", pct: "11%", open: vi.fn(), closed: { n: 7, open: shut } }], statusTotal: 9 } as unknown as InsightBits;
    const { container } = ir(<DeskInsight4a v={v} />);
    fireEvent.click(screen.getByText("DC"));
    for (const x of m) fireEvent.click(screen.getAllByText(x.label === "Appt rate" ? "Appts" : x.label).find(e => e.closest("button"))!.closest("button")!);
    for (const x of m) expect(x.open, x.label).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Team Ann")); fireEvent.click(screen.getByText("Ben")); fireEvent.click(screen.getByText("New"));
    expect([brand, pick, st].map(x => x.mock.calls.length)).toEqual([1, 2, 1]);
    for (const t of ["4 people", "vs last"]) expect(container.textContent).toContain(t);
    // A rate reads as its people, never a % (the owner, 2026-12-27: "抓个数，不要%").
    expect(screen.getByText("Appts").closest("button")!.textContent).toMatch(/11.*\+3/);
    for (const t of ["42%", "22%", "11%", "100%"]) expect(container.textContent).not.toContain(t);
    // Won by status is what closed in the period.
    const won = screen.getAllByText("Won").map(e => e.closest("button")).find(b => b?.textContent === "Won7")!;
    fireEvent.click(won); expect(shut).toHaveBeenCalledTimes(1);
  });
});

describe("IR's desktop Closed deals", () => {
  it("keeps the three totals, the months and a deal's ten facts, its files opening by themselves", () => {
    const open = vi.fn(), file = vi.fn();
    const deal = { key: "a", ini: "AT", name: "A Tan", doc: "SO-1", first: "1 Nov", day: "18 Nov", took: "17 days", unit: "800 sqft", ad: "Skyline", note: "", by: "ANN", where: "KL", files: [{ label: "Quote", file: { name: "q.pdf" }, open: file }], amount: "RM 12,000", open };
    const v = { total: "RM 42,500", count: "2", avg: "RM 21,250", periods: [], picker: null, rangeText: "", people: null, alertsN: "", openAlerts: () => {}, empty: "",
      months: [{ key: "11", label: "November 2026", n: 1, noun: "deal", total: "RM 12,000", rows: [deal] }, { key: "10", label: "October 2026", n: 1, noun: "deal", total: "RM 30,500", rows: [{ ...deal, key: "b", open: null, ad: "", note: "No chat linked", files: [] }] }] };
    const { container } = ir(<DeskDeals v={v as unknown as Parameters<typeof DeskDeals>[0]["v"]} />);
    expect([...container.querySelectorAll<HTMLElement>("[data-deals-tile]")].map(x => x.dataset.dealsTile)).toEqual(["Total closed", "Deals", "Average"]);
    const rows = container.querySelectorAll<HTMLElement>("[data-deal]");
    for (const t of ["A Tan", "SO-1", "1 Nov", "18 Nov", "17 days", "800 sqft", "Skyline", "ANN", "KL", "RM 12,000"]) expect(rows[0].textContent).toContain(t);
    fireEvent.click(screen.getByText("Quote"));
    expect([file.mock.calls.length, open.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(rows[0]); expect(open).toHaveBeenCalledTimes(1);
    expect(rows[1].getAttribute("role")).toBeNull(); expect(rows[1].textContent).toContain("No chat linked");
  });
});
