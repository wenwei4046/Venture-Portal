import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Phone4aDeals, type DealsVM } from "./closed-deals";

describe("Profile › Closed deals page", () => {
  it("draws the total, each month and each deal with its files; a tap opens the chat and a file", () => {
    const openChat = vi.fn(), openQuote = vi.fn();
    const v: DealsVM = {
      back: () => {}, periods: [{ label: "All", on: true, pick: () => {} }], total: "RM 42,000", count: "2", avg: "RM 21,000", empty: "",
      months: [{ key: "2026-11", label: "November 2026", total: "RM 12,000", n: 1, noun: "deal", rows: [{ key: "a", name: "Siti Hajar", ini: "SH", when: "18 Nov", doc: "TC-SO-2611-009", where: "Kuala Lumpur Showroom", amount: "RM 12,000",
        files: [{ label: "Quotation", file: { path: "a/q.pdf", name: "Q.pdf" }, open: openQuote }], open: openChat },
        { key: "x", name: "Mr Lee", ini: "ML", when: "2 Nov", doc: "TC-SO-2611-001", where: "", amount: "RM 500", note: "No chat linked", files: [], open: null }] }],
    };
    render(<Phone4aDeals v={v} />);
    expect(screen.getByText("RM 42,000")).toBeTruthy();
    expect(screen.getByText("November 2026")).toBeTruthy();
    expect([...document.querySelectorAll("[data-deal-note]")].map(x => x.textContent)).toEqual(["TC-SO-2611-009", "TC-SO-2611-001 · No chat linked"]);
    expect(screen.getByText("Mr Lee").closest("button")!.disabled).toBe(true);
    // The SO number opens that order in the ERP, and nothing else (the user, 2026-12-28: "点了So number 之后，可以去erp看").
    const so = document.querySelector<HTMLAnchorElement>("a[data-deal-doc]")!;
    expect([so.target, so.href]).toEqual(["_blank", "https://erp.theconts.com/engine?path=%2Fscm%2Fsales-orders%2FTC-SO-2611-009"]);
    fireEvent.click(so);
    expect(openChat).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Siti Hajar"));
    expect(openChat).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Quotation"));
    expect(openQuote).toHaveBeenCalled();
  });
});
