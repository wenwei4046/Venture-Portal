import { act as rAct, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { BRAND_WHATSAPP } from "@/lib/member/crm-source";
import { deskChatMenu } from "../desk/vm/chat-menu";
import type { DeskCtx } from "../desk/vm/ctx";
import { freeOrders, soWaiting, withLink } from "./link-so";
import { askLinkSo, LinkSoHost } from "./link-so-sheet";

// The user, 2026-12-29: "要做pop up notification, and 一个link to so"; "当他们mark as won 之后，就要开始有pop up notification".
afterEach(() => { cleanup(); window.history.replaceState({}, "", "/"); });

const c = (id: string, over = {}) => ({ id, name: `Customer ${id}`, status: "won", wonAmount: null, assignedTo: "me", accountId: BRAND_WHATSAPP.conts, ...over });
const o = (doc: string, over = {}) => ({ doc, brand: "conts", date: "2026-12-20", customer: "Somebody", project: "", total: 22300, stopped: null, seller: "me", sellerName: "Stanley", holders: [{ id: "me", name: "Stanley", part: 1 }], contact: null, ...over });
const data = (customers: unknown[], orders: unknown[] = []) => ({ customers, orders, visits: [], rooms: [], prefs: {}, labels: [], customerLabels: {} }) as unknown as CrmData;
const acts = (ok = true) => ({ linkSo: vi.fn(async () => ok), toast: vi.fn() });
const host = (d: CrmData, a = acts(), over = {}) => <LinkSoHost data={d} act={a} staffId="me" {...over} />;
const settle = () => rAct(() => new Promise<void>(r => setTimeout(r, 450)));
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

describe("which orders, and who is waiting for one", () => {
  it("an order nobody has, counted, of The Conts: the customer's name first, then its salesperson's, then the newest", () => {
    const d = data([], [o("A", { seller: "x", holders: [] }), o("B"), o("C", { customer: "TAY AH KOW", seller: "x", holders: [] }), o("taken", { contact: "c9" }), o("off", { stopped: "Cancelled" }), o("dc", { brand: "dc" })]);
    expect(freeOrders(d, c("c1", { name: "Tay" }) as never).map(x => x.doc)).toEqual(["C", "B", "A"]);
    expect(freeOrders(d, c("c1") as never, "ah kow").map(x => x.doc)).toEqual(["C"]);
  });
  it("one's own IR customers Won with no order: not another's, not Dream Crafter's, not one linked", () => {
    const d = data([c("a"), c("b", { assignedTo: "x" }), c("d", { accountId: BRAND_WHATSAPP.dc }), c("e"), c("f", { status: "follow_up" })], [o("A", { contact: "e" })]);
    expect(soWaiting(d, "me").map(x => x.id)).toEqual(["a"]);
  });
  it("the order with the customer's phone comes first, and asks even before they are Won or for a second order; never another's", () => {
    const d = data([c("a", { status: "follow_up" }), c("b", { assignedTo: "x", status: "follow_up" }), c("e", { wonAmount: 5 }), c("f", { status: "follow_up" })],
      [o("NAME", { customer: "Customer a" }), o("PHONE", { customer: "LEE MEI MEI", samePhone: ["a", "b", "e"] }), o("E1", { contact: "e" }), o("GONE", { stopped: "Cancelled", samePhone: ["f"] })]);
    expect(freeOrders(d, d.customers[0]).map(x => x.doc)).toEqual(["PHONE", "NAME"]);
    expect(soWaiting(d, "me").map(x => x.id)).toEqual(["a", "e"]);
  });
  it("linked, the customer is Won at the order's total; taken off, the amount goes", () => {
    const on = withLink(data([c("a", { status: "follow_up" })], [o("A")]), "A", "a", null);
    expect(on.customers[0]).toMatchObject({ status: "won", wonAmount: 22300 });
    expect(withLink(on, "A", null, null).customers[0].wonAmount).toBeNull();
  });
});

describe("the pop-up", () => {
  it("asks on opening the CRM; Later rests it for this visit", async () => {
    const d = data([c("a"), c("b")]); const v = render(host(d)); await settle();
    expect(document.querySelectorAll("[data-so-waiting] button").length).toBe(2);
    fireEvent.click(button("Later"));
    expect(screen.queryByRole("dialog")).toBeNull();
    v.rerender(host({ ...d }));
    expect(screen.queryByRole("dialog")).toBeNull();
    v.unmount(); render(host(d)); await settle();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("marked Won with the chat open: at once, about that customer alone", async () => {
    const old = c("old"), v = render(host(data([old, c("a", { status: "appointment" })]), acts(), { chat: true })); await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    v.rerender(host(data([old, c("a")]), acts(), { chat: true }));
    expect(button("Link to SO: Customer a")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Link to SO: Customer old" })).toBeNull();
  });
  it("waits for a form being filled in, and leaves once the order is linked", async () => {
    const v = render(host(data([c("a")]), acts(), { form: true })); await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    v.rerender(host(data([c("a")])));
    expect(screen.getByRole("dialog")).toBeTruthy();
    v.rerender(host(data([c("a", { wonAmount: 1 })], [o("A", { contact: "a" })])));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the same phone number", () => {
  const d = (over = {}) => data([c("a", { name: "Rose", ...over })], [o("TC-1", { customer: "LEE MEI MEI", samePhone: ["a"] }), o("TC-2")]);
  it("is said in the pop-up, and links only once the salesperson presses it", async () => {
    const a = acts(); render(host(d(), a)); await settle();
    expect(document.querySelector("[data-so-same-phone]")!.textContent).toBe("Same phone number: TC-1 · LEE MEI MEI · RM 22,300");
    fireEvent.click(button("Link to SO: Rose"));
    expect(screen.getAllByRole("radio").map(r => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(screen.getAllByText("Same phone number").length).toBe(1);
    expect(a.linkSo).not.toHaveBeenCalled();
    fireEvent.click(button("Link TC-1"));
    await waitFor(() => expect(a.linkSo).toHaveBeenCalledWith("TC-1", "a"));
  });
  it("of somebody not Won: said as it is, not over a chat, and Later rests it", async () => {
    const v = render(host(d({ status: "follow_up" }))); await settle();
    expect(screen.getByText("This customer has a sales order to link.")).toBeTruthy();
    fireEvent.click(button("Later"));
    v.rerender(host(d({ status: "follow_up" })));
    expect(screen.queryByRole("dialog")).toBeNull();
    v.rerender(host(d({ status: "follow_up" }), acts(), { chat: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("two orders with it: neither is picked for them", () => {
    const two = data([c("a")], [o("TC-1", { samePhone: ["a"] }), o("TC-2", { samePhone: ["a"] })]), a = acts();
    render(host(two, a)); rAct(() => askLinkSo({ customerId: "a", act: a, readOnly: false }));
    expect(button("Pick the sales order").disabled).toBe(true);
  });
});

describe("Link to SO", () => {
  const d = data([c("a", { status: "follow_up" })], [o("TC-1"), o("TC-2")]);
  it("links the order picked, then closes", async () => {
    const a = acts(); render(host(d, a)); rAct(() => askLinkSo({ customerId: "a", act: a, readOnly: false }));
    expect(button("Pick the sales order").disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("radio")[1]);
    fireEvent.click(button("Link TC-1"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(a.linkSo).toHaveBeenCalledWith("TC-1", "a");
  });
  it("refused, it stays with what was picked; viewing as, it sends nothing", async () => {
    const a = acts(false), v = render(host(d, a)); rAct(() => askLinkSo({ customerId: "a", act: a, readOnly: false }));
    fireEvent.click(screen.getAllByRole("radio")[0]); fireEvent.click(button("Link TC-2"));
    await waitFor(() => expect(button("Link TC-2").disabled).toBe(false));
    expect(a.toast).not.toHaveBeenCalled();
    v.unmount();
    render(host(d, a)); rAct(() => askLinkSo({ customerId: "a", act: a, readOnly: true }));
    fireEvent.click(screen.getAllByRole("radio")[0]);
    expect(button("Read-only while viewing as").disabled).toBe(true);
  });
  it("shows the order the customer has, to take off; and says when the ERP has none", async () => {
    const a = acts(), has = data([c("a", { wonAmount: 1 })], [o("TC-9", { contact: "a" })]);
    render(host(has, a)); rAct(() => askLinkSo({ customerId: "a", act: a, readOnly: false }));
    expect(screen.getByText(/No other sales order to link/)).toBeTruthy();
    fireEvent.click(button("Remove link"));
    await waitFor(() => expect(a.linkSo).toHaveBeenCalledWith("TC-9", null));
  });
  it("is in the chat's menu for IR's customers alone, with the order they have", () => {
    const ctx = (x: CrmData) => ({ data: x, now: new Date(), act: acts(), patch: vi.fn(), me: { id: "me" } }) as unknown as DeskCtx;
    const item = (x: CrmData) => deskChatMenu(ctx(x), x.customers[0], { assign: false, assignSub: "", move: false, moveSub: "" }).find(i => i.label === "Link to SO");
    expect(item(d)?.sub).toBe("No SO linked yet");
    expect(item(data([c("a")], [o("TC-9", { contact: "a" })]))?.sub).toBe("TC-9");
    expect(item(data([c("a", { accountId: BRAND_WHATSAPP.dc })]))).toBeUndefined();
  });
  it("every screen with the chat's ⋮ mounts it", () => {
    for (const p of ["CrmApp.tsx", "desk/DeskScreens.tsx"]) expect(readFileSync(`src/components/member/crm/${p}`, "utf8")).toContain("<LinkSoHost");
  });
});
