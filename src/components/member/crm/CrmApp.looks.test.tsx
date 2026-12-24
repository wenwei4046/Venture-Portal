import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import type { CrmAnswer, CrmKnown } from "@/lib/member/crm-sync";
import { wholeAnswer } from "@/test/crm-answer";

// The open CRM reads everything once and then asks every 5 seconds only what changed (2026-12-25; the owner: "WhatsApp 那些怎么办？
// 它那些聊天记录不是会越滚越多"): until then it read every chat again each time.
const net = vi.hoisted(() => ({ syncCrm: vi.fn(), crmChatsOf: vi.fn(), saveSnapshot: vi.fn() }));
vi.mock("@/app/(member)/member/crm-actions", () => ({ syncCrm: net.syncCrm, crmChatsOf: net.crmChatsOf, crmWrite: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("./shared/snapshot", () => ({ loadSnapshot: vi.fn(async () => null), saveSnapshot: net.saveSnapshot }));

import CrmApp from "./CrmApp";

class NoResize { observe() {} unobserve() {} disconnect() {} }
const FULL = crmDemoData("You"), whole = wholeAnswer(FULL), KNOWN = whole.answer.known;
const next = (n: number): CrmKnown => ({ ...KNOWN, tx: n, contacts: `${n}`, messages: `${n}` });
const nothing = (n: number) => ({ ok: true, answer: { known: next(n) } });
/** Ahmad Faizal (l2) writes once more. */
const said = (n: number, text: string): { ok: true; answer: CrmAnswer } => ({ ok: true, answer: { known: next(n), messages: { l2: [{ id: `new${n}`, from: "lead", kind: "text", text, at: new Date().toISOString() }] } } });
let hidden = false;
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(), toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  vi.stubGlobal("ResizeObserver", NoResize);
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
  net.syncCrm.mockReset(); net.crmChatsOf.mockReset(); net.saveSnapshot.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const open = async () => { render(<CrmApp live salesperson="You" onExit={() => {}} />); await later(0); };

describe("the open CRM", () => {
  it("reads everything once, then hands back what it knows every 5 seconds; nothing new draws and keeps nothing", async () => {
    net.syncCrm.mockResolvedValueOnce(whole).mockResolvedValueOnce(nothing(2)).mockResolvedValue(nothing(3));
    await open();
    expect(net.syncCrm.mock.calls.map(c => c[0])).toEqual([null]);
    expect(net.saveSnapshot).toHaveBeenCalledTimes(1);
    await later(5_000);
    await later(5_000);
    expect(net.syncCrm.mock.calls.map(c => c[0])).toEqual([null, KNOWN, next(2)]);
    expect(net.saveSnapshot).toHaveBeenCalledTimes(1);
  });

  it("a computer reads everything once, not once more as the phone it is drawn as before its width is measured", async () => {
    net.syncCrm.mockResolvedValueOnce(whole).mockResolvedValue(nothing(2));
    const { rerender } = render(<CrmApp live salesperson="You" onExit={() => {}} />);
    rerender(<CrmApp live desk salesperson="You" onExit={() => {}} />);
    await later(0);
    expect(net.syncCrm.mock.calls).toEqual([[null, { journey: true }]]);
  });

  it("a customer's new message is on screen with the next look, and kept for the next opening", async () => {
    net.syncCrm.mockResolvedValueOnce(whole).mockResolvedValueOnce(said(2, "Is the sofa still on offer")).mockResolvedValue(nothing(3));
    await open();
    expect(screen.queryByText(/Is the sofa still on offer/)).toBeNull();
    await later(5_000);
    expect(screen.getAllByText(/Is the sofa still on offer/).length).toBeGreaterThan(0);
    expect(net.saveSnapshot).toHaveBeenCalledTimes(2);
  });

  it("asks nothing while it is not in front, and at once on coming back", async () => {
    net.syncCrm.mockResolvedValueOnce(whole).mockResolvedValue(nothing(2));
    await open();
    hidden = true;
    await later(60_000);
    expect(net.syncCrm).toHaveBeenCalledTimes(1);
    hidden = false;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
    expect(net.syncCrm).toHaveBeenCalledTimes(2);
  });

  it("a look that fails, or a line that drops, leaves the screen as it is; the next one starts from what it knew", async () => {
    net.syncCrm.mockResolvedValueOnce(whole).mockResolvedValueOnce({ ok: false, error: "timeout" }).mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue(said(4, "Hello again"));
    await open();
    await later(5_000);
    await later(5_000);
    expect(screen.queryByText("timeout")).toBeNull();
    await later(5_000);
    expect(net.syncCrm.mock.calls.map(c => c[0])).toEqual([null, KNOWN, KNOWN, KNOWN]);
    expect(screen.getAllByText(/Hello again/).length).toBeGreaterThan(0);
  });

  it("the first read failing says why, and the words go when one lands", async () => {
    net.syncCrm.mockResolvedValueOnce({ ok: false, error: "Could not load your customers." }).mockResolvedValue(whole);
    await open();
    expect(screen.getByText("Could not load your customers.")).toBeTruthy();
    await later(5_000);
    expect(screen.queryByText("Could not load your customers.")).toBeNull();
    expect(screen.getAllByText("Inbox").length).toBeGreaterThan(0);
  });
});
