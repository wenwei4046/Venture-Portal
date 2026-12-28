import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DeskDeals } from "./DeskDeals";
import { allClosedDeals, dealsView } from "../sales/vm/deals";
import { NAV_GROUPS, PANEL_TABS } from "./vm/tokens";
import type { CrmData } from "@/lib/member/crm-data";
import { ordersFrom } from "@/lib/member/crm-orders";

// The owner, 2026-11-20: "电脑版也做 closed deals"; the deals are The Conts ERP's sales orders since 2026-12-26.
const C = (id: string, assignedTo: string, wonAmount: number) => ({ id, name: id.toUpperCase() + " Tan", status: "won", assignedTo, wonAmount,
  createdAt: id === "a" ? "2026-11-01T02:00:00Z" : "2026-10-03T01:00:00Z", ad: id === "a" ? "Video Ads-15/10" : "WhatsApp · no ad", details: { size: id === "a" ? "800 sqft" : "" } });
const order = (doc: string, date: string, total: number, seller: string, contact: string | null) => ({ doc, brand: "conts", date, customer: "Mr Lee", project: "", total, paid: 0, seller, sellerName: seller,
  holders: [{ id: seller, name: seller, part: 1 }], contact });
const data = {
  orders: ordersFrom([order("TC-SO-2611-009", "2026-11-18", 12000, "me", "a"), order("TC-SO-2610-002", "2026-10-03", 30000, "other", "b"), order("TC-SO-2610-001", "2026-10-02", 500, "other", null)]),
  customers: [C("a", "me", 12000), C("b", "other", 30000)],
  visits: [{ id: "v1", customerId: "a", start: "2026-11-18T06:00:00Z", outcome: "won", showroomId: "kl", wonFiles: { quote: { path: "a/q.pdf", name: "Q" }, slip: { path: "a/s.jpg", name: "S" } } }],
  events: [{ id: 1, kind: "status", customerId: "b", actor: "other", owner: "other", data: { to: "won" }, at: "2026-10-03T02:00:00Z" }],
} as unknown as CrmData;

describe("Closed deals on the desktop", () => {
  it("is a sidebar page under REPORTS", () => {
    expect(PANEL_TABS.find(t => t[0] === "deals")?.[1]).toBe("Closed deals");
    expect(NAV_GROUPS.find(g => g[0] === "REPORTS")?.[1]).toContain("deals");
  });

  it("draws the tiles, a month a table with who sold it, and a row opens the chat", () => {
    const open = vi.fn(), setWho = vi.fn();
    const v = dealsView({ deals: allClosedDeals(data), per: "all", setPer: () => {}, now: new Date("2026-11-20T04:00:00Z"), roomName: () => "Kuala Lumpur",
      fileUrl: async () => null, openChat: id => (id === "a" ? open : null), back: () => {}, nameOf: id => (id === "me" ? "JIA HUI" : "KELVIN"), who: null, setWho });
    render(<DeskDeals v={{ ...v, alertsN: "", openAlerts: () => {}, rangeText: "", picker: null }} />);
    expect(screen.getByText("Closed deals")).toBeTruthy();
    expect(document.querySelector('[data-deals-tile="Total closed"]')!.textContent).toBe("RM 42,500");
    expect(document.querySelectorAll("[data-deals-month]").length).toBe(2);
    const rows = document.querySelectorAll("[data-deal]");
    expect([...document.querySelectorAll("[data-deal-doc]")].map(x => x.textContent)).toEqual(["TC-SO-2611-009", "TC-SO-2610-002", "TC-SO-2610-001"]);
    // One no chat is linked to: the ERP's name, no way in, and it says so where the ad would be.
    expect(within(rows[2] as HTMLElement).getByText("Mr Lee")).toBeTruthy();
    expect(rows[2].querySelector("[data-deal-note]")!.textContent).toBe("No chat linked");
    expect(rows[2].getAttribute("role")).toBeNull();
    expect(within(rows[0] as HTMLElement).getByText("JIA HUI")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("Kuala Lumpur")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("KELVIN")).toBeTruthy();
    // First contact, how long it took, unit size and the ad (the owner, 2026-11-23).
    expect(within(rows[0] as HTMLElement).getByText("1 Nov")).toBeTruthy();
    expect(rows[0].querySelector("[data-deal-took]")!.textContent).toBe("17 days");
    expect(within(rows[0] as HTMLElement).getByText("800 sqft")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("Video Ads-15/10")).toBeTruthy();
    expect(rows[1].querySelector("[data-deal-took]")!.textContent).toBe("Same day");
    // One table: every month's rows under the same heads.
    expect(document.querySelectorAll("[data-deals-table]").length).toBe(1);
    // The SO number opens that order in the ERP, and nothing else (the user, 2026-12-28: "点了So number 之后，可以去erp看").
    const so = rows[0].querySelector<HTMLAnchorElement>("a[data-deal-doc]")!;
    expect([so.target, so.href]).toEqual(["_blank", "https://erp.theconts.com/engine?path=%2Fscm%2Fsales-orders%2FTC-SO-2611-009"]);
    fireEvent.click(so);
    fireEvent.keyDown(so, { key: "Enter" });
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(rows[0]);
    expect(open).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Sold by: Everyone/ }));
    fireEvent.click(screen.getByText("KELVIN", { selector: "button *, button" }));
    expect(setWho).toHaveBeenCalledWith("other");
  });
});
