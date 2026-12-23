import { act as rAct, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrmData, CrmVisit } from "@/lib/member/crm-data";
import { deskChatMenu } from "../desk/vm/chat-menu";
import type { DeskCtx } from "../desk/vm/ctx";
import { askWon, WonLaterHost, wonVisitOf } from "./won-later";

// The owner, 2026-12-23: "AFTER APPT MEET CUSTOMER APP CANT PICK WON" — a visit marked Follow up left the Calendar and nothing
// could make its customer Won.
afterEach(() => { cleanup(); window.history.replaceState({}, "", "/"); });

const now = new Date("2026-12-23T04:00:00Z");
const v = (id: string, over: Partial<CrmVisit>) => ({ id, customerId: "c1", showroomId: "sky", start: "2026-12-21T02:00:00Z", minutes: 60, state: "attended", outcome: "follow_up", ...over }) as CrmVisit;
const data = (...visits: CrmVisit[]) => ({ visits, rooms: [{ id: "sky", keys: false }, { id: "key", keys: true }] }) as unknown as CrmData;
const c = { id: "c1", name: "Martin Choo", status: "follow_up" } as const;

describe("which visit a Won goes on", () => {
  it("the visit that came and was marked Follow up; the newest of them", () => {
    expect(wonVisitOf(c, data(v("a", { start: "2026-12-01T02:00:00Z" }), v("b", {})), now)?.id).toBe("b");
  });
  it("a visit whose time has come and nobody marked, however old — not one still to come", () => {
    expect(wonVisitOf(c, data(v("old", { state: "booked", outcome: null, start: "2026-11-20T02:00:00Z" })), now)?.id).toBe("old");
    expect(wonVisitOf(c, data(v("next", { state: "booked", outcome: null, start: "2026-12-24T02:00:00Z" })), now)).toBeUndefined();
  });
  it("not before the key is back, where the showroom hands one over", () => {
    const key = { state: "booked" as const, outcome: null, showroomId: "key" };
    expect(wonVisitOf(c, data(v("k", key)), now)).toBeUndefined();
    expect(wonVisitOf(c, data(v("k", { ...key, keyBack: { path: "x", at: "", by: null } })), now)?.id).toBe("k");
  });
  it("none for a customer already Won, a No show, a Lost visit or somebody else's", () => {
    expect(wonVisitOf({ ...c, status: "won" }, data(v("a", {})), now)).toBeUndefined();
    expect(wonVisitOf(c, data(v("n", { state: "no_show" }), v("l", { outcome: "lost" }), v("o", { customerId: "c2" })), now)).toBeUndefined();
    expect(wonVisitOf(undefined, data(v("a", {})), now)).toBeUndefined();
  });
});

const pdf = (n: string) => new File(["x"], n, { type: "application/pdf" });
const acts = (filed = true, marked = true) => ({ wonFiles: vi.fn(async () => filed), outcome: vi.fn(async () => marked), toast: vi.fn() });
const open = (a: ReturnType<typeof acts>) => { render(<WonLaterHost />); rAct(() => askWon({ visitId: "b", name: "Martin Choo", act: a as never })); };
const fill = () => {
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "RM 25,800.50" } });
  const files = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
  fireEvent.change(files[0], { target: { files: [pdf("quote.pdf")] } });
  fireEvent.change(files[1], { target: { files: [pdf("slip.pdf")] } });
};
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

describe("the Mark as Won sheet", () => {
  it("Save waits for the amount and both files, then files them and marks the same visit Won", async () => {
    const a = acts(); open(a);
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "25800" } });
    expect(save().disabled).toBe(true);
    fill();
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(a.wonFiles).toHaveBeenCalledWith("b", expect.objectContaining({ name: "quote.pdf" }), expect.objectContaining({ name: "slip.pdf" }));
    expect(a.outcome).toHaveBeenCalledWith("b", true, "won", { amount: 25800.5 });
    expect(a.toast).toHaveBeenCalledTimes(1);
  });
  it("refused: it stays open with what was typed; files refused, nothing is marked", async () => {
    const a = acts(false); open(a); fill();
    fireEvent.click(save());
    await waitFor(() => expect(save().disabled).toBe(false));
    expect(a.outcome).not.toHaveBeenCalled();
    expect(a.toast).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>("Amount").value).toBe("25,800.50");
  });
  it("is one Back step, and Cancel writes nothing", () => {
    const a = acts(); open(a);
    expect((history.state as Record<string, unknown>).crmWonLater).toBe(1);
    rAct(() => { window.history.replaceState({}, ""); window.dispatchEvent(new PopStateEvent("popstate", { state: {} })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    rAct(() => askWon({ visitId: "b", name: "Martin Choo", act: a as never }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(a.wonFiles).not.toHaveBeenCalled();
  });
});

describe("the desktop chat's menu", () => {
  const menu = (d: CrmData, patch = vi.fn()) => deskChatMenu({ data: { ...d, labels: [], customerLabels: {}, prefs: {} }, patch, act: acts(), now } as unknown as DeskCtx, c as never, { assign: false, assignSub: "", move: false, moveSub: "" });
  it("offers Mark as Won right after Appointment, only when there is such a visit", () => {
    const labels = menu(data(v("b", {}))).map(i => i.label);
    expect(labels[labels.indexOf("Appointment") + 1]).toBe("Mark as Won");
    expect(menu(data()).map(i => i.label)).not.toContain("Mark as Won");
  });
  it("opens the sheet on that visit", () => {
    render(<WonLaterHost />);
    rAct(() => menu(data(v("b", {}))).find(i => i.label === "Mark as Won")!.run());
    expect(screen.getByRole("dialog", { name: "Mark as Won" })).toBeTruthy();
  });
});
