import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { roomHidden, settingsRooms, type CrmRoom } from "@/lib/member/crm-data";
import CrmApp from "../CrmApp";
import type { DeskApp } from "../desk/vm/ctx";
import { hideRoomVM } from "./hide-room";

// The owner, 2026-12-21: "showroom setting那边，帮我做一个是可以隐藏的 … sales team 就看不到，也预约不到了".
vi.mock("@/app/(member)/member/crm-actions", () => ({}));

class NoResize { observe() {} unobserve() {} disconnect() {} }
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });

const tap = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); fireEvent.click(el!); await act(async () => {}); };

describe("a hidden showroom", () => {
  const room = (p: Partial<CrmRoom>): CrmRoom => ({ id: "x", name: "X", active: true, address: "", slots: [], cap: 2, weekly: [], blocks: [], ...p });
  it("is closed, not deleted, and in Settings with the open ones", () => {
    const open = room({ id: "a" }), hidden = room({ id: "b", active: false }), gone = room({ id: "c", active: false, deleted: true }), online = room({ id: "d", active: false, virtual: true });
    expect([open, hidden, gone, online].map(roomHidden)).toEqual([false, true, false, false]);
    expect(settingsRooms([open, hidden, gone, online]).map(r => r.id)).toEqual(["a", "b"]);
  });
  it("says how many booked visits stay, and is written once with everything else as it was", async () => {
    const now = new Date("2026-12-21T02:00:00Z"), visit = { ...crmDemoData("You").visits[0], showroomId: "x", state: "booked" as const };
    const visits = [{ ...visit, start: "2026-12-22T02:00:00Z" }, { ...visit, start: "2026-12-20T02:00:00Z" }];
    const setRoomHidden = vi.fn(async () => true), toast = vi.fn();
    const vm = hideRoomVM(room({}), { visits }, now, { setRoomHidden }, toast);
    vm.toggle();
    await act(async () => {});
    expect(setRoomHidden).toHaveBeenCalledWith("x", true);
    expect(toast).toHaveBeenCalledWith("X is hidden from sales · 1 booked visit stays");
    expect(hideRoomVM(room({ active: false }), { visits: [] }, now, { setRoomHidden }, toast)).toMatchObject({ on: true, sub: "Sales can't see or book it" });
  });
});

describe("Hide from sales in Settings", () => {
  it("phone: hides at once, stays on its tab, and Publish keeps it hidden", async () => {
    window.history.replaceState({}, "", "/member/preview?crmAs=boss");
    render(<CrmApp live={false} salesperson="You" onExit={() => {}} />);
    await act(async () => {});
    await tap(screen.getAllByText("Profile", { exact: true }).find(e => e.closest("nav")));
    await tap(screen.getByText("Showrooms", { exact: true }));
    const page = document.querySelector("[data-showrooms4]") as HTMLElement;
    const sw = () => within(page).getByRole("switch", { name: "Hide from sales" });
    expect(sw()).toHaveAttribute("aria-checked", "false");
    await tap(sw());
    expect(sw()).toHaveAttribute("aria-checked", "true");
    const tabs = () => [...page.querySelectorAll("button[aria-pressed]")].map(b => b.textContent);
    expect(tabs()).toEqual(["Kuala Lumpur ShowroomHidden", "Penang Showroom"]);
    fireEvent.change(within(page).getByLabelText("Name"), { target: { value: "KL Flagship" } });
    await act(async () => {});
    await tap(within(page.querySelector("[data-room-bar]") as HTMLElement).getByText("Publish"));
    expect(tabs()).toEqual(["KL FlagshipHidden", "Penang Showroom"]);
    await tap(sw());
    expect(tabs()).toEqual(["KL Flagship", "Penang Showroom"]);
  });
});
