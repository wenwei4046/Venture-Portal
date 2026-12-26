import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import type { CrmData } from "@/lib/member/crm-data";
import type { CrmAnswer } from "@/lib/member/crm-sync";
import { wholeAnswer } from "@/test/crm-answer";

// A tapped phone notice opens its chat (2026-10-17 — the user: "when i press the pop up notification, it wont jump
// direct to the chat screen"). The CRM opens on the phone's kept copy of its last answer and reads the network behind it
// (shared/snapshot.ts); a chat that copy does not have yet — a new lead's first message, a customer handed over since —
// was given up on the copy, before the network's answer could bring it. On the demo's data, as "a1" (their own chats).
const net = vi.hoisted(() => ({ syncCrm: vi.fn(), loadSnapshot: vi.fn() }));
vi.mock("@/app/(member)/member/crm-actions", () => ({
  syncCrm: net.syncCrm,
  crmChatsOf: vi.fn(),
  crmWrite: vi.fn(async () => ({ ok: true, data: null })),
}));
vi.mock("./shared/snapshot", () => ({ loadSnapshot: net.loadSnapshot, saveSnapshot: vi.fn() }));

import CrmApp from "./CrmApp";

class NoResize { observe() {} unobserve() {} disconnect() {} }
let land: (r: { ok: true; answer: CrmAnswer }) => void = () => {};
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  net.syncCrm.mockReset().mockImplementation(() => new Promise(resolve => { land = resolve; }));
  net.loadSnapshot.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const FULL = crmDemoData("You");
/** Ahmad Faizal's chat (l2): its first reply is drawn only inside the chat — the Inbox shows the last line. */
const INSIDE = /Which colour are you looking for\?/;
const without = (id: string): CrmData => ({ ...FULL, customers: FULL.customers.filter(c => c.id !== id) });

async function openOn(kept: CrmData | null) {
  net.loadSnapshot.mockResolvedValue(kept);
  render(<CrmApp live salesperson="You" onExit={() => {}} open={{ chat: "l2" }} />);
  // Its first look begins once the app's width is measured, just after it is drawn.
  await act(async () => { await vi.waitFor(() => expect(net.syncCrm).toHaveBeenCalled()); });
}

describe("a tapped notice opens its chat", () => {
  it("a chat the phone's kept copy lacks opens when the network's answer brings it", async () => {
    await openOn(without("l2"));
    expect(screen.queryByText(INSIDE)).toBeNull();
    await act(async () => { land(wholeAnswer(FULL)); });
    expect(screen.getByText(INSIDE)).toBeTruthy();
  });

  it("a chat in the kept copy opens at once, before the network answers", async () => {
    await openOn(FULL);
    expect(screen.getByText(INSIDE)).toBeTruthy();
  });

  it("with nothing kept, it opens on the network's answer", async () => {
    await openOn(null);
    await act(async () => { land(wholeAnswer(FULL)); });
    expect(screen.getByText(INSIDE)).toBeTruthy();
  });

  // Insight › a sales order › its chat (2026-12-26): a leader opens their downline's, read on the Team side as they read every one of them.
  it("a leader's downline's chat opens on their Team side", async () => {
    const lead = crmDemoData("You", "lkv"), below = new Set(lead.people.filter(p => p.uplineId === "lkv").map(p => p.id));
    const theirs = lead.customers.find(c => c.assignedTo && below.has(c.assignedTo) && c.messages.length > 1)!;
    net.loadSnapshot.mockResolvedValue(lead);
    render(<CrmApp live salesperson="You" onExit={() => {}} open={{ chat: theirs.id }} />);
    await act(async () => { await vi.waitFor(() => expect(net.syncCrm).toHaveBeenCalled()); });
    expect(document.querySelector("[data-chat-list]")).not.toBeNull();
    expect(screen.getAllByText(theirs.name).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain(theirs.messages[0].text);
  });

  it("a chat the network's answer lacks too is let go — the Inbox stays", async () => {
    await openOn(without("l2"));
    await act(async () => { land(wholeAnswer(without("l2"))); });
    expect(screen.queryByText(INSIDE)).toBeNull();
    expect(screen.getAllByText("Inbox").length).toBeGreaterThan(0);
  });
});
