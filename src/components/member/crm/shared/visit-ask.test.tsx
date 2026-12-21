import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { DEFAULT_APPT_TYPES, type CrmData } from "@/lib/member/crm-data";
import { makeSalesActions } from "../sales/actions";
import { windowShut } from "../sales/vm/common";
import { InviteAskHost } from "./won-files";

// The owner, 2026-12-21 ("也要先问"): a visit changed or cancelled asks first whether the customer is sent the card, as Book does.
vi.mock("@/app/(member)/member/crm-actions", () => ({}));

function world() {
  let data: CrmData = crmDemoData("You");
  // The customer must be inside the channel's window, or no card goes at all.
  const v = data.visits.find(x => { const c = data.customers.find(k => k.id === x.customerId); return x.state === "booked" && !!c && !windowShut(c, new Date()); })!;
  const setData = (f: CrmData | ((d: CrmData) => CrmData)) => { data = typeof f === "function" ? f(data) : f; };
  const toast = vi.fn();
  const acts = makeSalesActions({ live: false, me: data.viewerId ?? "a1", data: () => data, setData: setData as never, toast, viewBrands: () => null });
  const cards = () => data.customers.find(c => c.id === v.customerId)!.messages.filter(m => m.card).length;
  return { acts, v, toast, cards, visit: () => data.visits.find(x => x.id === v.id)! };
}
type World = ReturnType<typeof world>;

const at = "2027-01-15T04:00:00.000Z";
const online = DEFAULT_APPT_TYPES.find(t => t.id === "online")!;
const CASES: { name: string; run: (w: World) => Promise<boolean>; send: string; skip: string; card: string; told: string; changed: (w: World) => boolean }[] = [
  { name: "a change of time", run: w => w.acts.moveVisit(w.v.id, w.v.showroomId, at), send: "Send update", skip: "Change without sending", card: "Updated", told: "Changed · the customer was not told", changed: w => w.visit().start === at },
  { name: "a change to an online visit", run: w => w.acts.moveCustom(w.v.id, { type: online, start: at, answers: {} } as never), send: "Send update", skip: "Change without sending", card: "Updated", told: "Changed · the customer was not told", changed: w => w.visit().start === at },
  { name: "a cancellation", run: w => w.acts.cancelVisit(w.v.id), send: "Send cancellation", skip: "Cancel without sending", card: "Cancelled", told: "Cancelled · the customer was not told", changed: w => w.visit().state === "cancelled" },
];

beforeEach(() => { render(<InviteAskHost />); });
afterEach(cleanup);

async function answer(w: World, run: (w: World) => Promise<boolean>, press: () => void) {
  let done!: Promise<boolean>;
  await act(async () => { done = run(w); });
  await act(async () => { press(); });
  let ok = false;
  await act(async () => { ok = await done; });
  return ok;
}

describe.each(CASES)("$name asks first", c => {
  it("sends the card when told to", async () => {
    const w = world(), before = w.cards();
    expect(await answer(w, c.run, () => fireEvent.click(screen.getByText(c.send)))).toBe(true);
    expect(c.changed(w)).toBe(true);
    expect(w.cards()).toBe(before + 1);
  });
  it("is done without a card when told not to", async () => {
    const w = world(), before = w.cards();
    expect(await answer(w, c.run, () => fireEvent.click(screen.getByText(c.skip)))).toBe(true);
    expect(c.changed(w)).toBe(true);
    expect(w.cards()).toBe(before);
    expect(w.toast).toHaveBeenCalledWith(c.told);
  });
  it("changes nothing when the question is closed", async () => {
    const w = world(), before = w.cards(), was = w.visit();
    expect(await answer(w, c.run, () => fireEvent.keyDown(window, { key: "Escape" }))).toBe(false);
    expect(w.visit()).toEqual(was);
    expect(w.cards()).toBe(before);
  });
});
