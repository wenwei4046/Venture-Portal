import type { ConvertQuote } from "./conts";

/**
 * What The Conts' sales order takes of a customer that the CRM's Customer info form does not ask on its own (the user,
 * 2026-12-28: "我这边加选，就可以连到erp，业务不用打2次"). Quote settings › Customer info › From CRM › + adds one to that form;
 * the CRM's answer then fills the quote and goes with Convert to Sales Order. `id` is the form's field id and the quote's.
 */
export interface ErpField { id: "building" | "unit" | "email"; label: string; section: "Property" | "Contact"; /** The built-in it stands after on the form. */ after: string; so: keyof ConvertQuote["customer"] }
export const ERP_FIELDS: readonly ErpField[] = [
  { id: "building", label: "Building", section: "Property", after: "loc", so: "building" },
  { id: "unit", label: "Unit no.", section: "Property", after: "building", so: "unitNo" },
  { id: "email", label: "Email", section: "Contact", after: "phone", so: "email" },
];

/** The quote has a field of its own for these: a CRM field of the same id fills it, and it is asked and printed once. */
export const QUOTE_HAS: readonly string[] = ["building", "unit"];

/** The quote's own value after a customer is picked: the CRM's; else what was typed, never the customer before's. */
export const filledFrom = (now: string, crm: string | undefined, before: string | undefined) => (crm || "").trim() || (before && now === before.trim() ? "" : now);

interface FormField { id: string; label: string; type?: string; req?: number; sys?: number; opts?: string[] }
export interface FormSection { title?: string; fields?: FormField[] }

/** The form with the field in its section, after the one it belongs with; the same form when it is asked already. */
export function withErpField<T extends FormSection>(sections: readonly T[], f: ErpField): T[] {
  if (sections.some(s => (s.fields ?? []).some(x => x.id === f.id))) return [...sections];
  const has = (id: string) => sections.findIndex(s => (s.fields ?? []).some(x => x.id === id));
  const anchor = f.section === "Contact" ? "phone" : ["loc", "size", "type", "req", "budget"].find(id => has(id) >= 0) ?? "";
  const named = has(f.after) >= 0 ? has(f.after) : has(anchor);
  const at = named >= 0 ? named : sections.length - 1;
  return sections.map((s, i) => {
    if (i !== at) return s;
    const fields = [...(s.fields ?? [])], after = fields.findIndex(x => x.id === f.after);
    fields.splice(after >= 0 ? after + 1 : fields.length, 0, { id: f.id, label: f.label, type: "Text", req: 0 });
    return { ...s, fields };
  });
}
