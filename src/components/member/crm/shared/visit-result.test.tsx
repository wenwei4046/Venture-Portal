import { readFileSync } from "node:fs";
import { act as rAct, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrmData, CrmVisit } from "@/lib/member/crm-data";
import { actionsOnScreen, closeActions } from "./action-sheet";
import { keyPhotoPicked } from "./key-photo";
import { askVisitResult, markWon, visitToMark } from "./visit-result";
import { WonLaterHost } from "./won-later";

// The owner, 2026-12-24: "当我点回appointment 我可以再次去remark ，即使过了很久，因为这个需要时间去f/up".
afterEach(() => { rAct(() => closeActions()); cleanup(); window.history.replaceState({}, "", "/"); });

const now = new Date("2026-12-24T04:00:00Z");
const v = (id: string, over: Partial<CrmVisit> = {}) => ({ id, customerId: "c1", showroomId: "sky", start: "2026-11-01T02:00:00Z", minutes: 60, state: "attended", outcome: "follow_up", ...over }) as CrmVisit;
const data = (...visits: CrmVisit[]) => ({ visits, rooms: [{ id: "sky", name: "Unit A", keys: false }, { id: "key", name: "Unit B", keys: true }] }) as unknown as CrmData;
const c = { id: "c1", name: "Demo Customer", status: "follow_up" } as const;
const acts = (ok = true) => ({ wonFiles: vi.fn(async () => ok), outcome: vi.fn(async () => ok), toast: vi.fn(), keyPhoto: vi.fn(async () => ok) });
const labels = () => actionsOnScreen()?.actions.map(a => a.label);
const tap = (label: string) => rAct(() => actionsOnScreen()!.actions.find(a => a.label === label)!.run());
const other = { label: "Book another appointment", run: vi.fn() };
const open = (visit: CrmVisit, a = acts()) => { render(<WonLaterHost />); rAct(() => askVisitResult(visit, c, data(visit), a as never, other)); return a; };

describe("the visit Appointment marks", () => {
  it("the last one, however old and whatever it was marked", () => {
    for (const over of [{}, { outcome: "lost" }, { state: "no_show" }, { state: "booked", outcome: null }] as Partial<CrmVisit>[])
      expect(visitToMark(c, data(v("old", { start: "2026-09-01T02:00:00Z" }), v("last", over)), now)?.id).toBe("last");
  });
  it("none while a visit is ahead, once Won, or when the only one was cancelled", () => {
    expect(visitToMark(c, data(v("a"), v("next", { state: "booked", outcome: null, start: "2026-12-26T02:00:00Z" })), now)).toBeUndefined();
    expect(visitToMark({ ...c, status: "won" }, data(v("a")), now)).toBeUndefined();
    expect(visitToMark(c, data(v("a", { state: "cancelled" }), v("b", { customerId: "c2" })), now)).toBeUndefined();
  });
});

describe("marking it again", () => {
  it("says what it is marked, and offers what Appointment did before", () => {
    open(v("a"));
    expect(actionsOnScreen()?.sub).toContain("Marked Show up · Follow up");
    expect(labels()).toEqual(["Show up", "No show", "Book another appointment"]);
    tap("Book another appointment");
    expect(other.run).toHaveBeenCalledTimes(1);
  });
  it("Show up → Follow up, Won or Lost; a No show is never Won", async () => {
    const a = open(v("a"));
    tap("No show");
    expect(labels()).toEqual(["Follow up", "Lost"]);
    tap("Follow up");
    await waitFor(() => expect(a.toast).toHaveBeenCalledWith("Demo Customer marked Follow up"));
    expect(a.outcome).toHaveBeenCalledWith("a", false, "follow_up");
    rAct(() => askVisitResult(v("a"), c, data(v("a")), a as never, other));
    tap("Show up");
    expect(labels()).toEqual(["Follow up", "Won", "Lost"]);
    tap("Won");
    expect(screen.getByRole("dialog", { name: "Mark as Won" })).toBeTruthy();
  });
  it("Lost waits for its reason, and Other for its words", async () => {
    const a = open(v("a"));
    tap("Show up"); tap("Lost");
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect(screen.queryByRole("button", { name: "No response" })).toBeNull();
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("What happened"), { target: { value: " moved away " } });
    fireEvent.click(save());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(a.outcome).toHaveBeenCalledWith("a", true, "lost", { reason: "other", note: "moved away" });
  });
  it("refused, the Lost sheet stays open", async () => {
    const a = open(v("a", { state: "no_show" }), acts(false));
    tap("No show"); tap("Lost");
    fireEvent.click(screen.getByRole("button", { name: "No response" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(a.outcome).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(false));
    expect(a.toast).not.toHaveBeenCalled();
  });
});

describe("the photo of the key returned", () => {
  const booked = v("k", { state: "booked", outcome: null, showroomId: "key" });
  const pick = () => rAct(async () => { await keyPhotoPicked(new File(["x"], "k.jpg", { type: "image/jpeg" })); });
  it("Mark as Won asks for it first, then opens the sheet", async () => {
    const a = acts(); render(<WonLaterHost />);
    rAct(() => markWon(booked, c, data(booked), a as never));
    expect(actionsOnScreen()?.title).toBe("Photo of the key returned");
    expect(screen.queryByRole("dialog")).toBeNull();
    await pick();
    expect(a.keyPhoto).toHaveBeenCalledWith("k", "back", expect.anything());
    expect(screen.getByRole("dialog", { name: "Mark as Won" })).toBeTruthy();
  });
  it("not saved, nothing opens", async () => {
    const a = acts(false); render(<WonLaterHost />);
    rAct(() => markWon(booked, c, data(booked), a as never));
    await pick();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("not asked again of a visit marked Show up, nor for a No show whose key was never collected", () => {
    open(v("k", { showroomId: "key" })); tap("Show up");
    expect(labels()).toContain("Won");
    rAct(() => askVisitResult(booked, c, data(booked), acts() as never, other)); tap("No show");
    expect(labels()).toEqual(["Follow up", "Lost"]);
  });
});

it("every screen with the chat's ⋮ mounts the sheets it opens (the desktop did not: Mark as Won opened nothing)", () => {
  const src = (p: string) => readFileSync(`src/components/member/crm/${p}`, "utf8");
  for (const p of ["CrmApp.tsx", "desk/DeskScreens.tsx"]) for (const host of ["<WonLaterHost", "<ActionSheetHost"]) expect(src(p)).toContain(host);
  for (const p of ["sales/SalesScreens.tsx", "panel/PanelScreens.tsx", "desk/DeskScreens.tsx"]) expect(src(p)).toContain("<KeyPhotoHost");
});
