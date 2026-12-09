/**
 * Contacts' + (the owner, 2026-11-30: "帮我手机版的contacts 加一个+ 的功能，业务可以自行加一个名单进来，mark 开单"): a
 * salesperson adds a customer themselves — a name and a WhatsApp phone, as the desktop's Add customer asks — and may mark the
 * sale Won there and then, with what Won always asks: the amount, the quotation and the bank slip. The writes are the
 * existing ones (actions.ts › addCustomer: crm_add_contact, then a Phone appointment, its files and Won).
 */
import type { ChangeEvent } from "react";
import type { SalesCtx } from "./common";
import type { WonFilesVM } from "../../shared/won-files";
import { addedPhone, type AddResume } from "../actions";
import { customerForm, customerFormVM } from "./customer";
import { withSource } from "../../shared/add-source";
import type { CrmCustomer } from "@/lib/member/crm-data";
import { CRM_LOST_REASONS, type CrmLostReason } from "@/lib/member/crm";

/** The status a customer added by hand starts in (the owner, 2026-12-09: "won 那边改成status (New, Follow Up, won ,lost)"). */
export type AddStatus = "new" | "follow_up" | "won" | "lost";
export const ADD_STATUSES: { value: AddStatus; label: string }[] = [
  { value: "new", label: "New" }, { value: "follow_up", label: "Follow up" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" },
];

export interface AddDraft {
  name: string;
  phone: string;
  /** Where they came from (free text — Cold call, Property list …); saved with Customer info as extra.source. */
  source?: string;
  /** The Status picked; `won` is status === "won", kept beside it. */
  status?: AddStatus;
  won: boolean;
  /** Lost asks why, as every Lost does (crm_set_status); Other asks what happened. */
  lostReason?: CrmLostReason | "";
  lostNote?: string;
  amount: string;
  quote: File | null;
  slip: File | null;
  busy: boolean;
  /** What an earlier press already did (the customer added, the appointment booked) — the next press goes on from there. */
  resume: AddResume | null;
  /** "add": this sheet; "info": the customer is added and Customer info (the CRM's Customer form) is being filled — the
   * owner, 2026-11-30: "+contact的要填customer info". The Won, when ticked, is saved after it. */
  step?: "add" | "info";
}
export const emptyAdd = (): AddDraft => ({ name: "", phone: "", source: "", status: "new", won: false, lostReason: "", lostNote: "", amount: "", quote: null, slip: null, busy: false, resume: null, step: "add" });

/** The phone as crm_add_contact reads it: 9 to 15 digits once a leading 0 is Malaysia's 60. */
export function phoneOk(phone: string): boolean {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0")) d = `6${d}`;
  return d.length >= 9 && d.length <= 15;
}
/** The amount typed (RM, commas allowed), or NaN. */
export function amountOf(s: string): number {
  const t = s.replace(/[,\s]/g, "").replace(/^RM/i, "");
  return t && /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}
/** What still stops Add, in the order the sheet asks it; "" when nothing does. */
export function addProblem(d: AddDraft): string {
  if (!d.name.trim()) return "Give the customer a name.";
  if (!phoneOk(d.phone)) return "Type the phone, e.g. 012-345 6789.";
  if (d.status === "lost") {
    if (!d.lostReason) return "Pick why they were lost.";
    if (d.lostReason === "other" && !d.lostNote?.trim()) return "Say what happened.";
    return "";
  }
  if (!d.won) return "";
  if (!(amountOf(d.amount) > 0)) return "Enter the amount of the sale.";
  if (!d.quote || !d.slip) return "Attach the quotation and the bank slip.";
  return "";
}

export interface AddCustomerVM {
  open: boolean;
  openSheet: () => void;
  close: () => void;
  name: string;
  setName: (e: ChangeEvent<HTMLInputElement>) => void;
  phone: string;
  setPhone: (e: ChangeEvent<HTMLInputElement>) => void;
  source: string;
  setSource: (s: string) => void;
  /** Phone and name can be changed only until the customer is added (a retry of the Won goes on with that customer). */
  locked: boolean;
  won: boolean;
  /** New · Follow up · Won · Lost — Won asks the amount and the files, Lost its reason. */
  statuses: { value: AddStatus; label: string; on: boolean; pick: () => void }[];
  lost: boolean;
  lostReasons: { value: CrmLostReason; label: string; on: boolean; pick: () => void }[];
  lostNote: string;
  setLostNote: (e: ChangeEvent<HTMLInputElement>) => void;
  amount: string;
  setAmount: (e: ChangeEvent<HTMLInputElement>) => void;
  files: WonFilesVM;
  /** "" when Add can be pressed, else what is missing (shown under the button). */
  problem: string;
  busy: boolean;
  go: string;
  /** Added already, the Won not yet saved: said over the button. */
  note: string;
  save: () => Promise<void>;
}

/** The + and its sheet — null where the person may not add customers (no CRM · Edit, or somebody else's CRM on screen). */
export function addCustomerVM(ctx: SalesCtx): AddCustomerVM | null {
  const { ui, set, act, data } = ctx;
  if (!data.can.editOwn || ctx.viewingOther) return null;
  const d = ui.cAdd && ui.cAdd.step !== "info" ? ui.cAdd : null, cur = d ?? emptyAdd();
  const put = (p: Partial<AddDraft>) => set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, ...p } } : u));
  const added = !!cur.resume?.id;
  const problem = addProblem(cur);
  return {
    open: !!d,
    openSheet: () => set(u => ({ ...u, cAdd: emptyAdd(), cSwipe: null, rename: null })),
    // Once Next added the customer there is no way out but on (the owner, 2026-12-08: "下一步后不能取消").
    close: () => { if (!cur.busy && !added) set(u => ({ ...u, cAdd: null, cform: u.cform?.customerId === ADD_DRAFT_ID ? null : u.cform })); },
    name: cur.name, setName: e => put({ name: e.target.value }),
    phone: cur.phone, setPhone: e => put({ phone: e.target.value }),
    source: cur.source ?? "", setSource: s => put({ source: s }),
    locked: added,
    won: cur.won,
    statuses: ADD_STATUSES.map(x => ({ ...x, on: (cur.status ?? (cur.won ? "won" : "new")) === x.value, pick: () => put({ status: x.value, won: x.value === "won" }) })),
    lost: cur.status === "lost",
    lostReasons: CRM_LOST_REASONS.map(x => ({ ...x, on: cur.lostReason === x.value, pick: () => put({ lostReason: x.value }) })),
    lostNote: cur.lostNote ?? "", setLostNote: e => put({ lostNote: e.target.value }),
    amount: cur.amount, setAmount: e => put({ amount: e.target.value }),
    files: {
      quote: { label: "Quotation", name: cur.quote?.name ?? null, pick: f => put({ quote: f }) },
      slip: { label: "Bank slip", name: cur.slip?.name ?? null, pick: f => put({ slip: f }) },
    },
    problem, busy: cur.busy,
    // Step 1 only moves on: nothing is stored until Customer info's Save (the owner, 2026-12-09: "只有当save了才会储存"),
    // which adds the customer, keeps their info, then the Won. A Won refused after that comes back here.
    go: cur.busy ? "Saving…" : added ? (cur.won ? "Mark Won" : "Done") : "Next",
    note: added && cur.won ? `${cur.name.trim()} is added. Mark Won again to save the sale.` : added && cur.status && cur.status !== "new" ? `${cur.name.trim()} is added. Press Done to set the status again.` : "",
    save: async () => {
      if (!d || cur.busy || problem) return;
      if (added) { await finishAdd(ctx, cur); return; }
      // Back from Customer info keeps what it held (the same draft form).
      set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, step: "info" }, cq: "", cform: u.cform?.customerId === ADD_DRAFT_ID ? u.cform : { customerId: ADD_DRAFT_ID, edit: true } } : u));
    },
  };
}

/** The customer Customer info is filled for before Save adds them — not in the CRM yet, so not in any list. */
export const ADD_DRAFT_ID = "add-draft";

/** Customer info saved (or the Won pressed again): the Won when ticked, then the customer's info sheet. */
async function finishAdd(ctx: SalesCtx, cur: AddDraft): Promise<void> {
  const { set, act } = ctx, id = cur.resume?.id, nm = cur.name.trim();
  if (!id) return;
  const won = cur.won && cur.quote && cur.slip ? { amount: amountOf(cur.amount), quote: cur.quote, slip: cur.slip } : null;
  if (!won) {
    const st = cur.status ?? "new";
    if (st === "follow_up" || st === "lost") {
      set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, busy: true } } : u));
      const ok = await act.setStatus(id, st, st === "lost" && cur.lostReason ? { reason: cur.lostReason, note: cur.lostNote?.trim() || undefined } : null);
      // Refused (said by the toast): back on the + sheet, the customer kept — Done tries the status again.
      if (!ok) { set(u => ({ ...u, cform: null, cAdd: u.cAdd ? { ...u.cAdd, busy: false, resume: cur.resume, step: "add" } : null })); return; }
    }
    set(u => ({ ...u, cAdd: null, cform: null, cInfo: id }));
    act.toast(st === "follow_up" ? `${nm} added · Follow up` : st === "lost" ? `${nm} added · marked Lost` : `${nm} added · their chat opens with a template`);
    return;
  }
  set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, busy: true } } : u));
  const r = await act.addCustomer(cur.name, cur.phone, won, cur.resume);
  if (r.won) {
    set(u => ({ ...u, cAdd: null, cform: null, cInfo: id }));
    act.toast(`${nm} added · marked Won`);
    return;
  }
  // The Won refused (said by the toast): back on the + sheet with what was done, Mark Won to try again.
  set(u => ({ ...u, cform: null, cAdd: u.cAdd ? { ...u.cAdd, busy: false, resume: r.resume, step: "add" } : null }));
}

/** Contacts' customer form: as everywhere (customerFormVM) — but while the + is on Customer info it cannot be left unsaved
 * (the owner: "+contact的要填customer info"), and its Save goes on to the Won. */
export function contactsFormVM(ctx: SalesCtx) {
  const { ui, set, act } = ctx, a = ui.cAdd;
  const addedId = a?.resume?.id;
  if (!a || a.step !== "info" || !ui.cform || (ui.cform.customerId !== ADD_DRAFT_ID && ui.cform.customerId !== addedId)) return customerFormVM(ctx);
  // The form is filled for a customer not yet in the CRM: drawn from what step 1 holds, added only at Save.
  const at = new Date().toISOString();
  const draft: CrmCustomer = { id: ADD_DRAFT_ID, name: a.name.trim(), phone: addedPhone(a.phone), channel: "whatsapp", accountId: "", adId: null, ad: "", status: "new", wonAmount: null,
    assignedTo: ctx.me.id, teamId: null, lastCustomerAt: null, createdAt: at, unread: 0, details: { type: "", size: "", loc: "", req: "", budget: "" }, messages: [] } as unknown as CrmCustomer;
  let added = a;
  const f = customerForm({
    form: ui.cform, data: addedId ? ctx.data : { ...ctx.data, customers: [draft, ...ctx.data.customers] },
    saveDetails: async (_id, f) => {
      // Added by an earlier press whose info was refused: only the info again.
      if (addedId) return act.saveDetails(addedId, withSource(f, a.source ?? ""));
      set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, busy: true } } : u));
      const r = await act.addCustomer(a.name, a.phone, null, a.resume);
      if (!r.id) { set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, busy: false, resume: r.resume } } : u)); return false; }
      added = { ...a, busy: false, resume: r.resume };
      const id = r.id;
      // From here the customer is in the CRM: the form follows them, so a refused save is retried on them, never added twice.
      set(u => (u.cAdd ? { ...u, cAdd: added, cform: u.cform ? { ...u.cform, customerId: id } : u.cform } : u));
      return act.saveDetails(id, withSource(f, a.source ?? ""));
    },
    setForm: x => set(u => ({ ...u, cform: typeof x === "function" ? (u.cform ? x(u.cform) : null) : x })),
    onSaved: () => { void finishAdd(ctx, added); },
  });
  return {
    ...f,
    // Leaving Customer info before Save goes back to step 1 with what was typed — nothing was stored.
    // Once added (an earlier Save) there is no way out but Save (2026-12-08: "下一步后不能取消").
    cfClose: () => (addedId ? act.toast(`Fill in ${a.name.trim() || "the customer"}'s customer info to finish adding them.`) : set(u => (u.cAdd ? { ...u, cAdd: { ...u.cAdd, step: "add" } } : u))),
    cfStep: f.cfStep || "Step 2 of 2",
    cfSaveLabel: a.busy ? "Saving…" : f.cfSaveLabel === "Next" ? "Next" : a.won ? "Save & mark Won" : "Save",
    cfSave: a.busy ? undefined : f.cfSave,
  };
}
