import { beforeEach, describe, expect, it, vi } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import type { CrmData } from "@/lib/member/crm-data";
import { DEFAULT_APPT_TYPES } from "@/lib/member/crm-data";
import { initialSalesUi, type SalesUi } from "../ui";
import type { SalesCtx } from "./common";

// Contacts' + (the owner, 2026-11-30: "帮我手机版的contacts 加一个+ 的功能，业务可以自行加一个名单进来，mark 开单"): a
// salesperson adds a customer (crm_add_contact, as the desktop's Add customer) and may mark the sale Won at once — through
// the writes Won already goes through: a Phone appointment, its quotation and bank slip, then Won with the amount.
const net = vi.hoisted(() => ({
  crmWrite: vi.fn(async (name: string, _args: Record<string, unknown>): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> => {
    if (name === "crm_add_contact_on") return { ok: true, data: "c-new" };
    if (name === "crm_book_typed") return { ok: true, data: { id: "v-new", contact_id: "c-new", showroom: "Phone", start_at: new Date().toISOString(), minutes: 60, state: "booked", kind: "other", type_id: "phone" } };
    return { ok: true, data: null };
  }),
  upload: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/app/(member)/member/crm-actions", () => ({ crmWrite: net.crmWrite }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: () => ({ upload: net.upload }) } }) }));

import type { SourceBrand } from "@/lib/member/crm-source";
import { addedAccount, addedPhone, makeSalesActions, viewAccount, wonApptType } from "../actions";
import { addCustomerVM, addProblem, amountOf, emptyAdd, phoneOk } from "./add-customer";
import { contactsVM } from "./contacts";

const pdf = (name: string) => new File(["%PDF-1.4"], name, { type: "application/pdf" });

function world(opts: { live?: boolean; editOwn?: boolean; viewingOther?: boolean; forms?: CrmData["forms"]; view?: SourceBrand[] | null } = {}) {
  const base = crmDemoData("You");
  const me = base.viewerId ?? "a1";
  let data: CrmData = { ...base, forms: opts.forms, can: { ...base.can, editOwn: opts.editOwn ?? true } };
  let ui: SalesUi = initialSalesUi();
  const toast = vi.fn();
  const setData = (f: CrmData | ((d: CrmData) => CrmData)) => { data = typeof f === "function" ? f(data) : f; };
  const act = makeSalesActions({ live: opts.live ?? false, me, data: () => data, setData: setData as never, toast, viewBrands: () => opts.view ?? null });
  const set = (f: SalesUi | ((u: SalesUi) => SalesUi)) => { ui = typeof f === "function" ? f(ui) : f; };
  const ctx = (): SalesCtx => ({
    data, me: { id: me } as never, owner: { id: me } as never, viewingOther: !!opts.viewingOther, now: new Date(), live: !!opts.live,
    ui, set: set as never, patch: p => set(u => ({ ...u, ...p })), act, nameOf: () => "", mine: data.customers.filter(c => c.assignedTo === me),
    refs: {} as never, slotCounts: {}, embedded: undefined as never,
  });
  const vm = () => addCustomerVM(ctx())!;
  const type = (k: "setName" | "setPhone" | "setAmount", value: string) => vm()[k]({ target: { value } } as never);
  return { act, me, vm, type, ctx, toast, get data() { return data; }, get ui() { return ui; } };
}

beforeEach(() => { net.crmWrite.mockClear(); net.upload.mockClear(); });

describe("what Add asks", () => {
  it("a name and a phone crm_add_contact takes (a leading 0 is Malaysia's 60)", () => {
    expect(phoneOk("012-345 6789")).toBe(true);
    expect(phoneOk("+60 12 345 6789")).toBe(true);
    expect(phoneOk("12345")).toBe(false);
    expect(addedPhone("012-345 6789")).toBe("+60123456789");
    expect(addedPhone("+65 9123 4567")).toBe("+6591234567");
    expect(addProblem({ ...emptyAdd(), phone: "0123456789" })).toBe("Give the customer a name.");
    expect(addProblem({ ...emptyAdd(), name: "Mr Lim", phone: "01" })).toMatch(/phone/);
    expect(addProblem({ ...emptyAdd(), name: "Mr Lim", phone: "0123456789" })).toBe("");
  });
  it("Won asks what a visit's Won asks: the amount, the quotation and the bank slip", () => {
    const d = { ...emptyAdd(), name: "Mr Lim", phone: "0123456789", won: true };
    expect(addProblem(d)).toBe("Enter the amount of the sale.");
    expect(amountOf("12,000.50")).toBe(12000.5);
    expect(amountOf("RM 800")).toBe(800);
    expect(Number.isNaN(amountOf("12k"))).toBe(true);
    expect(addProblem({ ...d, amount: "12000" })).toBe("Attach the quotation and the bank slip.");
    expect(addProblem({ ...d, amount: "12000", quote: pdf("q.pdf") })).toBe("Attach the quotation and the bank slip.");
    expect(addProblem({ ...d, amount: "12000", quote: pdf("q.pdf"), slip: pdf("s.pdf") })).toBe("");
  });
  it("shows at once on the number crm_add_contact keeps it on — the newest WhatsApp customer's", () => {
    const c = (channel: "whatsapp" | "messenger", accountId: string | null, createdAt: string) => ({ channel, accountId, createdAt });
    expect(addedAccount([c("whatsapp", "111", "2026-11-01"), c("whatsapp", "222", "2026-11-20"), c("messenger", "333", "2026-11-29")])).toBe("222");
    expect(addedAccount([])).toBe("1438056256053876");
  });
  // 2026-12-10 — PETER, in IR's view, added a customer right after a DC lead came in: it went onto DC's number (the newest
  // customer's), so IR's list never showed it, and each try again answered that DC customer ("added") instead of adding one.
  it("in a view of one brand, the customer goes on that brand's WhatsApp number — not the newest customer's", () => {
    const c = (channel: "whatsapp" | "messenger", accountId: string | null, createdAt: string) => ({ channel, accountId, createdAt });
    const dcNewest = [c("whatsapp", "1438056256053876", "2026-12-10T03:32:19Z"), c("whatsapp", "1422533724269131", "2026-12-10T05:41:33Z")];
    expect(viewAccount(["conts"])).toBe("1438056256053876");
    expect(viewAccount(["dc"])).toBe("1422533724269131");
    expect(viewAccount(null)).toBeNull();
    expect(viewAccount([])).toBeNull();
    expect(viewAccount(["conts", "dc"])).toBeNull();
    expect(addedAccount(dcNewest, ["conts"])).toBe("1438056256053876");
    expect(addedAccount(dcNewest, null)).toBe("1422533724269131");
  });
  it("asks the database for the view's number: IR's view sends The Conts', DC's Dream Crafter's, no view none", async () => {
    for (const [view, account] of [[["conts"], "1438056256053876"], [["dc"], "1422533724269131"], [null, null]] as const) {
      net.crmWrite.mockClear();
      const w = world({ live: true, view: view ? [...view] : null });
      const r = await w.act.addCustomer("peter", "011-2885 8819");
      expect(r.id).toBe("c-new");
      expect(net.crmWrite).toHaveBeenCalledWith("crm_add_contact_on", { p_name: "peter", p_phone: "011-2885 8819", p_assign: null, p_account: account });
      if (account) expect(w.data.customers.find(x => x.id === "c-new")?.accountId).toBe(account);
    }
  });
  it("a sale is booked as Phone — not when the Principal turned Phone off or made it ask something", () => {
    expect(wonApptType(undefined)?.id).toBe("phone");
    expect(wonApptType(DEFAULT_APPT_TYPES.map(t => (t.id === "phone" ? { ...t, on: false } : t)))).toBeNull();
    expect(wonApptType(DEFAULT_APPT_TYPES.map(t => (t.id === "phone" ? { ...t, fields: [{ id: "x", label: "X", kind: "text" as const, required: true }] } : t)))).toBeNull();
  });
});

describe("the + on Contacts", () => {
  it("is there for whoever may work their customers (CRM · Edit), on their own CRM", () => {
    expect(contactsVM(world().ctx()).addC).not.toBeNull();
    expect(contactsVM(world({ editOwn: false }).ctx()).addC).toBeNull();
    expect(contactsVM(world({ viewingOther: true }).ctx()).addC).toBeNull();
  });
  it("opens an empty sheet; Cancel closes it", () => {
    const w = world();
    expect(w.vm().open).toBe(false);
    w.vm().openSheet();
    expect(w.vm().open).toBe(true);
    expect(w.vm().go).toBe("Next");
    w.vm().close();
    expect(w.vm().open).toBe(false);
  });
  // The owner, 2026-12-09: "只有当save了才会储存" — Next stores nothing; Customer info's Save adds the customer.
  it("Next asks Customer info and stores nothing; leaving it goes back to step 1; Save adds the customer", async () => {
    const w = world();
    const form = () => contactsVM(w.ctx());
    const n = w.data.customers.length;
    w.vm().openSheet(); w.type("setName", "  Mr Lim "); w.type("setPhone", "012-345 6789");
    await w.vm().save();
    expect(w.data.customers.length).toBe(n);
    expect(w.vm().open).toBe(false);
    expect(form().cfOpen).toBe(true);
    expect(form().cfName).toBe("Mr Lim");
    expect(form().cfStep).toBe("Step 2 of 2");
    expect(form().cfSaveLabel).toBe("Save");
    form().cfType[0].pick();
    form().cfClose();
    expect(form().cfOpen).toBe(false);
    expect(w.vm().open).toBe(true);
    expect(w.vm().name).toBe("  Mr Lim ");
    expect(w.vm().locked).toBe(false);
    expect(w.data.customers.length).toBe(n);
    w.vm().close();
    expect(w.vm().open).toBe(false);
    w.vm().openSheet(); w.type("setName", "  Mr Lim "); w.type("setPhone", "012-345 6789");
    await w.vm().save();
    form().cfType[0].pick(); form().cfSetLoc({ target: { value: "Mont Kiara" } } as never);
    await form().cfSave!();
    const c = w.data.customers[0];
    expect(w.data.customers.length).toBe(n + 1);
    // Saved with Customer info as the form wrote it; the database keeps it as +60….
    expect(c).toMatchObject({ name: "Mr Lim", status: "new", assignedTo: w.me });
    expect(c.phone.replace(/[^0-9]/g, "")).toMatch(/123456789$/);
    expect(w.data.customers[0].details).toMatchObject({ type: "Condo", loc: "Mont Kiara" });
    expect(w.ui.cAdd).toBeNull();
    expect(w.ui.cform).toBeNull();
    expect(w.ui.cInfo).toBe(c.id);
    expect(w.toast).toHaveBeenCalledWith("Mr Lim added · their chat opens with a template");
  });
  it("Customer info's required questions must be answered before it saves", async () => {
    const w = world({ forms: [{ id: "f1", name: "Form", sections: [{ id: "s1", title: "Customer", fields: [
      { id: "name", label: "Name", type: "Text", req: 1 }, { id: "q1", label: "How did you hear of us?", type: "Text", req: 1 }] }] }] });
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    await w.vm().save();
    expect(form().cfSave).toBeUndefined();
    form().cfExtra[0].fields[0].set({ target: { value: "Friend" } } as never);
    expect(typeof form().cfSave).toBe("function");
  });
  it("adds, fills Customer info, then marks Won (demo): a Phone appointment marked Won with both files", async () => {
    const w = world();
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    w.vm().statuses.find(x => x.value === "won")!.pick(); w.type("setAmount", "12,000");
    w.vm().files.quote.pick(pdf("quote.pdf")); w.vm().files.slip.pick(pdf("slip.pdf"));
    const n = w.data.customers.length;
    await w.vm().save();
    expect(w.data.customers.length).toBe(n);
    expect(form().cfSaveLabel).toBe("Save & mark Won");
    await form().cfSave!();
    await vi.waitFor(() => expect(w.ui.cAdd).toBeNull());
    const c = w.data.customers[0];
    expect(c).toMatchObject({ name: "Mr Lim", status: "won", wonAmount: 12000 });
    const v = w.data.visits.find(x => x.customerId === c.id)!;
    expect(v).toMatchObject({ typeId: "phone", state: "attended", outcome: "won" });
    expect(v.wonFiles?.quote.name).toBe("quote.pdf");
    expect(v.wonFiles?.slip.name).toBe("slip.pdf");
    expect(w.toast).toHaveBeenCalledWith("Mr Lim added · marked Won");
  });
});

describe("live: the existing writes, in Won's order", () => {
  it("crm_add_contact → crm_book_typed (Phone, now) → files → crm_set_won_files → crm_visit_outcome", async () => {
    const w = world({ live: true });
    const r = await w.act.addCustomer("Mr Lim", "0123456789", { amount: 12000, quote: pdf("q.pdf"), slip: pdf("s.pdf") });
    expect(r).toMatchObject({ id: "c-new", won: true });
    const calls = net.crmWrite.mock.calls.map(c => c[0]);
    expect(calls).toEqual(["crm_add_contact_on", "crm_book_typed", "crm_set_won_files", "crm_visit_outcome"]);
    expect(net.crmWrite.mock.calls[0][1]).toEqual({ p_name: "Mr Lim", p_phone: "0123456789", p_assign: null, p_account: null });
    expect(net.crmWrite.mock.calls[1][1]).toMatchObject({ p_contact: "c-new", p_type: "phone", p_minutes: 60 });
    expect(net.crmWrite.mock.calls[3][1]).toMatchObject({ p_appointment: "v-new", p_came: true, p_outcome: "won", p_amount: 12000 });
    expect(net.upload).toHaveBeenCalledTimes(2);
    expect(w.data.customers.find(c => c.id === "c-new")).toMatchObject({ status: "won", wonAmount: 12000 });
  });
  it("Won refused after the customer was added: the next press neither adds nor books again", async () => {
    const w = world({ live: true });
    net.crmWrite.mockImplementationOnce(async () => ({ ok: true, data: "c-new" }))
      .mockImplementationOnce(async () => ({ ok: true, data: { id: "v-new", contact_id: "c-new", showroom: "Phone", start_at: new Date().toISOString(), minutes: 60, state: "booked" } }))
      .mockImplementationOnce(async () => ({ ok: true, data: null }))
      .mockImplementationOnce(async () => ({ ok: false, error: "Enter the amount of the sale." }));
    const won = { amount: 12000, quote: pdf("q.pdf"), slip: pdf("s.pdf") };
    const first = await w.act.addCustomer("Mr Lim", "0123456789", won);
    expect(first).toMatchObject({ id: "c-new", won: false, resume: { id: "c-new", visitId: "v-new" } });
    expect(w.toast).toHaveBeenCalledWith("Enter the amount of the sale.");
    net.crmWrite.mockClear();
    const again = await w.act.addCustomer("Mr Lim", "0123456789", won, first.resume);
    expect(again.won).toBe(true);
    expect(net.crmWrite.mock.calls.map(c => c[0])).toEqual(["crm_set_won_files", "crm_visit_outcome"]);
  });
  it("the sheet keeps what was done and says so, and the next press goes on from there", async () => {
    const w = world({ live: true });
    net.crmWrite.mockImplementationOnce(async () => ({ ok: true, data: "c-new" }))
      .mockImplementationOnce(async () => ({ ok: true, data: null })) // crm_save_details — Customer info
      .mockImplementationOnce(async () => ({ ok: false, error: "That appointment type is not in use." }));
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    w.vm().statuses.find(x => x.value === "won")!.pick(); w.type("setAmount", "500");
    w.vm().files.quote.pick(pdf("q.pdf")); w.vm().files.slip.pick(pdf("s.pdf"));
    await w.vm().save();
    await contactsVM(w.ctx()).cfSave!();
    await vi.waitFor(() => expect(w.vm().open).toBe(true));
    expect(w.vm().locked).toBe(true);
    expect(w.vm().go).toBe("Mark Won");
    expect(w.vm().note).toMatch(/Mr Lim is added/);
    net.crmWrite.mockClear();
    await w.vm().save();
    expect(net.crmWrite.mock.calls.map(c => c[0])).toEqual(["crm_book_typed", "crm_set_won_files", "crm_visit_outcome"]);
    expect(w.ui.cAdd).toBeNull();
  });
  it("a refused add changes nothing on screen", async () => {
    const w = world({ live: true });
    net.crmWrite.mockImplementationOnce(async () => ({ ok: false, error: "Type the phone with its country code, e.g. 6012 345 6789." }));
    const n = w.data.customers.length;
    const r = await w.act.addCustomer("Mr Lim", "0123456789");
    expect(r).toMatchObject({ id: null, won: false });
    expect(w.data.customers.length).toBe(n);
    expect(net.crmWrite).toHaveBeenCalledTimes(1);
  });
});

// The owner, 2026-12-08: "多一个来源可以让他们写 (Ex: Cold Call, from property list)" and "下一步后不能取消".
describe("Source, and no way out after Next", () => {
  it("the Source typed is saved with Customer info as extra.source", async () => {
    const w = world();
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    w.vm().setSource("  Cold call ");
    expect(w.vm().source).toBe("  Cold call ");
    await w.vm().save();
    form().cfType[0].pick();
    await form().cfSave!();
    expect(w.data.customers[0].extra).toMatchObject({ source: "Cold call" });
  });
  it("no Source, no extra sent for it", async () => {
    const w = world();
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    await w.vm().save();
    form().cfType[0].pick();
    await form().cfSave!();
    expect(w.data.customers[0].extra?.source).toBeUndefined();
  });
  it("once added, the + sheet cannot be closed (a refused Won comes back to it)", async () => {
    const w = world();
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    await w.vm().save();
    // Back on the sheet as a refused Won leaves it: added, step "add".
    w.ctx().set(u => ({ ...u, cform: null, cAdd: u.cAdd ? { ...u.cAdd, resume: { id: "c-x" }, step: "add" } : null }));
    expect(w.vm().locked).toBe(true);
    w.vm().close();
    expect(w.vm().open).toBe(true);
  });
});

// The owner, 2026-12-09: "won 那边改成status (New, Follow Up, won ,lost)".
describe("Status: New · Follow up · Won · Lost", () => {
  it("live: Next writes nothing; Save adds, keeps the info, then sets Follow up", async () => {
    const w = world({ live: true });
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    expect(w.vm().statuses.map(x => [x.label, x.on])).toEqual([["New", true], ["Follow up", false], ["Won", false], ["Lost", false]]);
    w.vm().statuses.find(x => x.value === "follow_up")!.pick();
    await w.vm().save();
    expect(net.crmWrite).not.toHaveBeenCalled();
    form().cfType[0].pick();
    await form().cfSave!();
    await vi.waitFor(() => expect(w.ui.cAdd).toBeNull());
    expect(net.crmWrite.mock.calls.map(c => c[0])).toEqual(["crm_add_contact_on", "crm_save_details", "crm_set_status"]);
    expect(net.crmWrite.mock.calls[2][1]).toEqual({ p_contact: "c-new", p_status: "follow_up", p_reason: null, p_note: null });
    expect(w.data.customers.find(c => c.id === "c-new")?.status).toBe("follow_up");
    expect(w.toast).toHaveBeenCalledWith("Mr Lim added · Follow up");
  });
  it("Lost asks why (Other: what happened), then sets it with the reason", async () => {
    const w = world({ live: true });
    const form = () => contactsVM(w.ctx());
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    w.vm().statuses.find(x => x.value === "lost")!.pick();
    expect(w.vm().lost).toBe(true);
    expect(w.vm().problem).toBe("Pick why they were lost.");
    w.vm().lostReasons.find(x => x.value === "other")!.pick();
    expect(w.vm().problem).toBe("Say what happened.");
    w.vm().setLostNote({ target: { value: "Moved overseas" } } as never);
    expect(w.vm().problem).toBe("");
    await w.vm().save();
    form().cfType[0].pick();
    await form().cfSave!();
    await vi.waitFor(() => expect(w.ui.cAdd).toBeNull());
    expect(net.crmWrite.mock.calls[2]).toEqual(["crm_set_status", { p_contact: "c-new", p_status: "lost", p_reason: "other", p_note: "Moved overseas" }]);
    expect(w.data.customers.find(c => c.id === "c-new")).toMatchObject({ status: "lost", lost: { reason: "other", note: "Moved overseas" } });
  });
  it("New sets no status", async () => {
    const w = world({ live: true });
    w.vm().openSheet(); w.type("setName", "Mr Lim"); w.type("setPhone", "0123456789");
    await w.vm().save();
    contactsVM(w.ctx()).cfType[0].pick();
    await contactsVM(w.ctx()).cfSave!();
    await vi.waitFor(() => expect(w.ui.cAdd).toBeNull());
    expect(net.crmWrite.mock.calls.map(c => c[0])).toEqual(["crm_add_contact_on", "crm_save_details"]);
  });
});
