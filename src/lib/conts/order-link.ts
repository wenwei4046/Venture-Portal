/**
 * One sales order's page in The Conts ERP (2026-12-28 — the user: "点了So number 之后，可以去erp看"). `/engine?path=` is that
 * ERP's own door for a link from outside, the one *Convert to Sales Order* opens too: it signs the reader in there as
 * themselves, so what they may see is the ERP's to say.
 */
const CONTS_ERP_SITE = "https://erp.theconts.com";

/** Null: not a number the ERP gives an order. */
export const contsOrderUrl = (doc: string | null | undefined): string | null =>
  doc && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(doc) ? `${CONTS_ERP_SITE}/engine?path=${encodeURIComponent(`/scm/sales-orders/${doc}`)}` : null;
