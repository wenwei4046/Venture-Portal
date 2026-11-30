import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CrmApp from "../CrmApp";

// The owner, 2026-10-23: on Team Insight a member opens the Team inbox filtered to them, still as the Principal — not
// their own CRM as them (that is Profile's View as). Won is back on the team rows (2026-11-30).
vi.mock("@/app/(member)/member/crm-actions", () => ({}));
class NoResize { observe() {} unobserve() {} disconnect() {} }
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });

async function tap(el: Element) { fireEvent.click(el); await act(async () => {}); }
// Insight opens on Overview since 2026-11-17; these are Team performance's.
const toTeam = () => tap(screen.getByRole("button", { name: "Team performance" }));

describe("a member on Team Insight", () => {
  it("opens the Team inbox filtered to them, as oneself", async () => {
    window.history.replaceState({}, "", "/member/preview?crmAs=boss");
    render(<CrmApp live={false} salesperson="You" onExit={() => {}} />);
    await act(async () => {});
    await toTeam();
    // Teams reads Overview's columns — Leads · Reply · Appt · Show · Won (the owner, 2026-11-30: "insight 的 team 跟 overview
    // 的 team performance 一样，可以看到 won，appt 等"; Won had been left out on 2026-11-10).
    for (const c of ["Leads", "Reply", "Appt", "Show", "Won"]) expect(screen.getAllByText(c).length).toBeGreaterThan(0);
    await tap(screen.getByText("Team Kelvin"));
    await tap(screen.getByText("Farah Aziz"));
    expect(screen.getByRole("heading", { name: "Inbox" })).toBeInTheDocument();
    // Still the Team side (Team | Mine shows Team), not Farah's own CRM.
    expect(screen.getByLabelText("Team · switch to Mine")).toBeInTheDocument();
    expect(screen.queryByText(/Viewing .*CRM/)).toBeNull();
  });
});

describe("Insight's Leads", () => {
  it("opens the period's leads (the owner, 2026-10-24: 點20，可以看到list)", async () => {
    window.history.replaceState({}, "", "/member/preview?crmAs=boss");
    render(<CrmApp live={false} salesperson="You" onExit={() => {}} />);
    await act(async () => {});
    await toTeam();
    expect(screen.queryByText("Tap a team for its people")).toBeNull();
    await tap(screen.getByRole("button", { name: /^Leads/ }));
    expect(screen.getByText(/^Leads · /)).toBeInTheDocument();
    expect(screen.getByText(/\d+ leads?$/)).toBeInTheDocument();
  });
});
