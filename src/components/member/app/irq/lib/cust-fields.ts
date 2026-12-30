// Quote settings › Customer info as ONE list (the user, 2026-12-30: "这个部分让我灵活可以调整，比方调整顺序，下拉式的内容"):
// the CRM's fields and the quote's own in one order, and a drop-down's choices. A CRM field taken out is one not shown.
// Kept inside `custInfo`, so it is saved, published and thrown away with the rest of the settings.
import { QUOTE_HAS } from "./erp-fields";

/** The Conts' own lists (its migration 0112), word for word: a quotation's answer is then found on the sales order. */
export const PROPERTY_TYPES = ["Condo", "Landed", "Serviced apartment", "Commercial", "Other"];
export const LAYOUTS = ["1 bed 1 bath", "Studio", "2 bed 2 bath", "3 bed 2 bath", "4 bed 3 bath", "5 bed 4 bath", "3 bed 3 bath", "Others"];
/** The quote's own fields that are columns of the quotation, not answers in `extra`. */
export const CORE_OWN = ["unit", "bill", "building", "date", "by"];

export interface OwnField { id: string; label: string; type?: string; ph?: string; core?: boolean; required?: boolean; print?: boolean; opts?: string[]; /** What the sales order takes it as; it stays that when renamed. */ so?: "project" | "layout" }
export interface CrmTick { /** Not shown = taken out of the quote; the CRM still asks it. */ show?: boolean; print?: boolean; required?: boolean; opts?: string[] }
export interface CustInfo { v?: number; crm: Record<string, CrmTick>; own: OwnField[]; /** Every field's id, first to last; one that is not named stands after the one it always followed. */ order?: string[]; }
export interface CrmField { id: string; label: string; section?: string; core?: boolean }
/** `linked`: the quote's own field that the CRM's answer fills. */
export type CustRow = { id: string; from: "crm"; crm: CrmField } | { id: string; from: "own"; own: OwnField; linked: boolean };

const VERSION = 2;
const same = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * Settings saved before 2026-12-31, brought to the new list once: Property type gets The Conts' choices, Unit location goes,
 * and Project and Layout are the sales order's (the ones already typed by hand are kept, with their answers). Publishing
 * keeps the version, so what the Principal deletes or changes afterwards never comes back.
 */
export function readyCustInfo(ci: CustInfo): CustInfo {
  if ((ci.v ?? 1) >= VERSION) return ci;
  const own = (ci.own ?? []).map(f => ({ ...f }));
  const role = (so: "project" | "layout", label: string, more: Partial<OwnField>) => {
    const has = own.find(f => f.so === so) ?? own.find(f => !f.core && same(f.label, label));
    if (has) Object.assign(has, { so, ...more });
    else own.push({ id: `so-${so}`, label, type: "short", ph: "", required: false, print: so !== "layout", so, ...more }); // the quotation already prints LAYOUT: its room type
  };
  role("project", "Project", {});
  role("layout", "Layout", { type: "choice", opts: [...LAYOUTS] });
  const crm = { ...(ci.crm ?? {}) };
  crm.type = { ...(crm.type ?? {}), opts: crm.type?.opts ?? [...PROPERTY_TYPES] };
  crm.loc = { ...(crm.loc ?? {}), show: false, print: false };
  return { ...ci, v: VERSION, crm, own };
}

/** The fields of the quote in the order they are asked. */
export function custRows(ci: CustInfo, crmFields: readonly CrmField[]): CustRow[] {
  const inCrm = (id: string) => crmFields.some(f => f.id === id);
  const rows: CustRow[] = [
    ...crmFields.filter(f => !QUOTE_HAS.includes(f.id) && (f.core || !!ci.crm?.[f.id]?.show)).map(crm => ({ id: crm.id, from: "crm" as const, crm })),
    ...(ci.own ?? []).map(own => ({ id: own.id, from: "own" as const, own, linked: QUOTE_HAS.includes(own.id) && inCrm(own.id) })),
  ];
  const order = ci.order ?? [];
  if (!order.length) return rows;
  const out = order.flatMap(id => rows.find(r => r.id === id) ?? []);
  rows.forEach((r, i) => {
    if (out.includes(r)) return;
    const before = rows.slice(0, i).reverse().find(x => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, r);
  });
  return out;
}

/** The choices of a field, or null when it is typed. */
export function choicesOf(ci: CustInfo, r: CustRow): string[] | null {
  const list = r.from === "crm" ? (r.id === "type" || r.id === "ptype" ? ci.crm?.type?.opts ?? PROPERTY_TYPES : null) : r.own.type === "choice" ? r.own.opts ?? [] : null;
  return list && [...new Set(list.map(o => o.trim()).filter(Boolean))];
}
/** The choice as the list writes it, whatever its case; an answer that is not on the list (any more) stays as it was given. */
export const asChoice = (opts: readonly string[], v: unknown) => opts.find(o => same(o, v)) ?? String(v ?? "").trim();

/** One moved to where another stands. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from === to || from < 0 || to < 0 || from >= out.length || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** A new field of the quote's own; one named Project or Layout is the sales order's while there is none. */
export function newOwn(ci: CustInfo, id: string, label: string): OwnField {
  const so = (["project", "layout"] as const).find(x => same(x, label) && !(ci.own ?? []).some(f => f.so === x));
  return { id, label, type: "short", ph: "", required: false, print: so !== "layout", ...(so ? { so } : {}), ...(so === "layout" ? { type: "choice", opts: [...LAYOUTS] } : {}) };
}

/** What the sales order takes as its Project or Layout, by the field's role. */
export function soAnswer(ci: Partial<CustInfo> | undefined, extra: Record<string, unknown> | undefined, so: "project" | "layout"): string {
  const f = (ci?.own ?? []).find(x => x.so === so);
  return f ? String(extra?.["ci_" + f.id] ?? "").trim() : "";
}
/** The room type's rooms in The Conts' words: the sales order's Layout while nobody picked one. */
export function layoutOf(spec: { beds?: unknown; baths?: unknown } | null | undefined): string {
  const n = (v: unknown) => /^\d{1,2}$/.exec(String(v ?? "").trim())?.[0];
  const beds = n(spec?.beds), baths = n(spec?.baths);
  return beds && baths ? `${beds} bed ${baths} bath` : "";
}
