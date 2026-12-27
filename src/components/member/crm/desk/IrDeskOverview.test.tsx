import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { BRAND_WHATSAPP } from "@/lib/member/crm-source";
import { metaKey } from "../shared/insight-overview";
import { IrSimple } from "../shared/ir-simple";
import { DeskOverview } from "./DeskOverview";
import type { DeskCtx, DeskUi } from "./vm/ctx";
import { initialDeskUi } from "./vm/ctx";
import { deskOverviewVM } from "./vm/overview";

// IR's desktop Overview is simpler (2026-12-27 — the owner: "电脑版也要玻璃感，简化，要容易看得懂，但是功能上要齐全"):
// drawn from the same figures, it may not drop one, nor its explanation, nor anything that can be pressed.
const AD = "120210000000001", AD2 = "120210000000002";
const c = (id: string, o: Record<string, unknown>) => ({ id, name: id, phone: id, channel: "whatsapp", accountId: BRAND_WHATSAPP.conts, adId: AD, ad: "Skyline", status: "new", assignedTo: "p1", teamId: null,
  createdAt: new Date(2026, 10, 3, 10).toISOString(), lastCustomerAt: null, unread: 0, details: { type: "", size: "", loc: "", req: "", budget: "" }, messages: [], ...o });
const data = {
  customers: [c("a", {}), c("b", { assignedTo: "p2" }), c("d", { accountId: BRAND_WHATSAPP.dc, adId: AD2, ad: "Dream Reel", assignedTo: "p2" })],
  adNames: {}, visits: [], events: [], adRules: [], people: [], can: { viewAll: true, manage: true, editAll: true },
} as unknown as CrmData;
const teams = [{ id: "t1", name: "Team Ann", people: [{ id: "p1", name: "ANN" }, { id: "p2", name: "BEN" }] }];
const fig = (spend: number) => ({ spend, impr: 0, reach: 0, clicks: 0, allClicks: 0, msgconv: 0 });
const apMeta = { [metaKey(new Date(2026, 10, 1).getTime(), new Date(2026, 10, 30).getTime())]: { [AD]: fig(800), [AD2]: fig(200) } };
const model = (over: Partial<DeskUi> = {}) => deskOverviewVM({ ui: { ...initialDeskUi(), stage: "op", tab: "insight", insPer: "month", apMeta, ...over }, data, now: new Date(2026, 10, 17, 12),
  nameOf: (x: string) => x, act: {}, deskAct: {}, set: () => {}, patch: () => {}, teams, directors: [], me: { id: "boss", name: "Boss" } } as unknown as DeskCtx);
const draw = (o: ReturnType<typeof model>, ir = true, src?: Parameters<typeof DeskOverview>[0]["src"]) => render(<IrSimple.Provider value={ir}><DeskOverview o={o} src={src} /></IrSimple.Provider>);

describe("IR's desktop Overview", () => {
  it("is IR's alone", () => {
    expect(draw(model(), false).container.querySelector("[data-ir-desk-overview]")).toBeNull();
    expect(draw(model()).container.querySelector("[data-ir-desk-overview]")).not.toBeNull();
  });
  it("draws every figure once, each with its explanation on hover", () => {
    const o = model(), { container } = draw(o);
    const boxes = [...container.querySelectorAll<HTMLElement>("[data-ov-tile]")];
    expect(o.tiles.length).toBeGreaterThan(8);
    expect(boxes.map(b => b.dataset.ovTile).sort()).toEqual(o.tiles.map(t => t.label).sort());
    for (const b of boxes) {
      const tip = o.tiles.find(t => t.label === b.dataset.ovTile)!.tip, before = b.textContent!.length;
      fireEvent.mouseEnter(b);
      expect(b.textContent).toContain(tip.title);
      expect(b.textContent!.length).toBeGreaterThan(before);
      fireEvent.mouseLeave(b);
    }
  });
  it("lists every ad, team and brand, and leads on to the two pages", () => {
    const o = model(), goAds = vi.fn(), goTeam = vi.fn(), { getByText, container } = draw({ ...o, goAds, goTeam });
    for (const n of [...o.ads.map(a => a.name), ...o.teams.map(t => t.name), ...o.brands.map(b => b.label)]) expect(within(container).getAllByText(n).length).toBeGreaterThan(0);
    fireEvent.click(getByText(/^Ads performance/)); fireEvent.click(getByText(/^Team performance/));
    expect([goAds.mock.calls.length, goTeam.mock.calls.length]).toEqual([1, 1]);
  });
  it("an ad opens to its teams and a team to its people", () => {
    const o = model(), toggle = vi.fn(), pick = vi.fn();
    const { getByText } = draw({ ...o, ads: o.ads.map(a => ({ ...a, toggle })), teams: o.teams.map(t => ({ ...t, pick })) });
    fireEvent.click(getByText("Skyline")); fireEvent.click(getByText("Team Ann"));
    expect([toggle.mock.calls.length, pick.mock.calls.length]).toEqual([1, 1]);
  });
  it("keeps the brand switch and the columns added with +", () => {
    const pick = vi.fn(), base = model(), first = base.adCol.options[0];
    const { getByRole, container } = draw(base, true, [{ label: "All", on: true, pick: () => {} }, { label: "DC", on: false, pick }]);
    fireEvent.click(getByRole("button", { name: "DC" }));
    expect(pick).toHaveBeenCalledTimes(1);
    expect(first).toBeTruthy();
    const plain = draw(base, false).container;
    const plus = (el: Element) => [...el.querySelectorAll("button")].filter(b => /column/i.test(`${b.getAttribute("aria-label")} ${b.title}`)).length;
    expect(plus(plain)).toBeGreaterThan(0);
    expect(plus(container)).toBeGreaterThanOrEqual(2);
  });
});
