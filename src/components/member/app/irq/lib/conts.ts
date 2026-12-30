// IR Quote's fourth source: The Conts ERP's SKUs that IR switched on (Product List › IR SKU Master; the user, 2026-12-23:
// "让IR CRM的quote 功能直接抓取这些SKU … b2b 网站仍然要可以读取"). They are put beside Quote settings' own items when a quote
// opens and are never saved into the settings: what is sold and at what price is the SKU Master's alone.
// And the way back: a finished quotation as The Conts takes it, to become a sales order there.
import type { QuoteSku } from "@/lib/conts/sku";
import { catOf, type CatKey } from "./own-cats";
import { isFileSrc, srcOf, type Catalog, type CatItem } from "./price-list";

/** What a line says of itself to the customer. The ERP's description of a SKU stays out of the quotation, its Excel and the order's
 *  remarks: it names the supplier's codes and quotations (the user, 2026-12-24). Those of IR's own items, b2b and Excel go, and one IR typed for a SKU. */
export const customerDesc = (l: { src?: string; desc?: string }, sold?: { own?: boolean; said?: boolean } | null) => (l.src === "conts" && !sold?.own && !sold?.said ? "" : l.desc || "");

export const contsKind = (category: string) => "ct:" + category;

export function withContsSkus<T extends Catalog>(catalog: T, skus: readonly QuoteSku[]): T {
  if (!skus.length) return catalog;
  const kinds = { ...(catalog.kinds || {}) };
  const items: CatItem[] = skus.map(s => {
    const kind = contsKind(s.category);
    kinds[kind] = kinds[kind] || { label: s.category, url: "", src: "conts" };
    return { id: "ct:" + s.code, src: "conts", kind, kindLocked: true, code: s.code, name: s.name, desc: s.own || s.said ? s.description : "", spec: [s.model, s.uom].filter(Boolean).join(" · "),
      unit: s.uom, cost: s.price === null ? null : Number(s.price), noPrice: s.price === null, own: !!s.own, said: !!s.said, erp: s.erp, sample: false, img: s.photo || "", paused: false };
  });
  return { ...catalog, items: [...(catalog.items || []).filter(i => i.src !== "conts"), ...items], kinds };
}

export interface ConvertLine { code: string; name: string; description: string; qty: number; uom: string; unitPriceSen: number; source: string; /** One of IR's own items that names no SKU there: The Conts is told its code so it matches once there is one. */ noSku?: true }
export interface ConvertQuote {
  quoteRef: string; quoteDate: string;
  customer: { name: string; phone: string; email: string; building: string; unitNo: string; address: string; propertyType: string; builtUpSqft: string; /** As answered in step 1: The Conts finds its project and its layout by them. */ project: string; layout: string };
  rooms: { name: string; lines: ConvertLine[] }[]; discountSen: number; totalSen: number; note: string;
}
type Line = { ci: CatKey; name?: string; desc?: string; code?: string; cost?: number; qty: number; src?: string; /** The room type's own item this line started as; `sku` = its product in The Conts (Quote settings). */ orig?: { name?: string; code?: string; sku?: string } | null };
type Money = { disc: number; total: number; xrows: { item?: string; price?: unknown; qty?: unknown }[]; adjust: { label: string; amount: number }[]; xTitle: string };

const sen = (rm: number) => Math.round(rm * 100);

/**
 * The quotation as The Conts takes it, line for line what the PDF charges (a line is a whole-ringgit unit price × quantity).
 * Only a code The Conts could know goes as a code — its own SKU's, or the company's Excel list's; a b2b code is the
 * supplier's, so it goes as words and the item is matched there — unless the room type's item names its SKU in Quote settings. A "less" row is discount; an added charge is a line.
 */
/** The Conts' SKU a room type's item stands for, while the line is still that item: one swapped for another has its own code. */
export const packageSku = (l: Line) => (l.src !== "conts" && l.orig?.sku && l.orig.name === l.name && (l.orig.code || "") === (l.code || "") ? l.orig.sku.trim() : "");

/** The photo of The Conts SKU a room type's item is sold as (the user, 2026-12-31: "改成ERP 的图"): IR's own, else the ERP's. Empty when the
 *  line was swapped, names no SKU, or that SKU has none: the item then keeps the photo it had. */
export function skuPhoto(l: Line & { sku?: string }, items: readonly { src?: string; code?: string; img?: string }[]): string {
  const sku = l.orig ? packageSku(l) : l.src === "conts" ? "" : (l.sku || "").trim(); // the room type's own row (no `orig`) carries it itself
  return (sku && items.find(i => i.src === "conts" && i.code === sku)?.img) || "";
}

export function convertPayload(q: { ref: string; lines: Line[]; cats: { name: string; key?: CatKey }[]; money: Money; items: CatItem[]; cust: Record<string, string>; crm: Record<string, string>; address?: string; layout?: string; /** Step 1's own Project and Layout. */ so?: { project: string; layout: string } }): ConvertQuote {
  const byRoom = new Map<string, ConvertLine[]>();
  const put = (room: string, line: ConvertLine) => { const r = room.trim() || "Others"; byRoom.set(r, [...(byRoom.get(r) || []), line]); };
  for (const l of q.lines) {
    if (!(l.qty > 0) || !l.name) continue;
    const it = l.src === "conts" ? undefined : q.items.find(i => i.name === l.name && (i.code || "") === (l.code || "") && i.src !== "conts");
    const source = l.src === "conts" ? "conts" : it ? srcOf(it) : "manual", sku = packageSku(l), ours = !!sku || source === "conts" || isFileSrc(source);
    const sold = source === "conts" ? q.items.find(i => i.src === "conts" && i.code === l.code) : it, unit = sold?.unit;
    const said = customerDesc(l, sold), there = source === "conts" ? sold?.erp : undefined;
    // Sold there as another SKU: the line's own name is its remark, so many items may share one (the user, 2026-12-27).
    put(catOf(q.cats, l.ci)?.name ?? "", { code: sku || there?.code || (ours ? l.code || "" : ""), name: there?.name || l.name, description: [sku || (there && there.name !== l.name) ? l.name : "", said, !ours && l.code ? `Supplier code ${l.code}` : ""].filter(Boolean).join("\n"),
      qty: l.qty, uom: unit || "", unitPriceSen: sen(Math.round(Number(l.cost) || 0)), source, ...(source === "conts" && sold?.own && !there ? { noSku: true as const } : {}) });
  }
  let less = sen(q.money.disc);
  const extra = (name: string, qty: number, rm: number) => rm < 0 ? void (less += sen(-rm * qty)) : put(q.money.xTitle || "Others", { code: "", name, description: "", qty, uom: "", unitPriceSen: sen(rm), source: "manual" });
  for (const r of q.money.xrows) if (r.item) extra(r.item, Number(r.qty) || 1, Number(r.price) || 0);
  for (const a of q.money.adjust) { if (a.amount > 0) extra(a.label, 1, a.amount); else less += sen(-a.amount); }
  return {
    quoteRef: q.ref, quoteDate: q.cust.date || "",
    customer: { name: q.cust.att || "", phone: q.crm.phone || "", email: q.crm.email || "", building: q.cust.building || "", unitNo: q.cust.unit || "",
      address: q.cust.bill || q.address || "", propertyType: q.crm.type || q.cust.ptype || "", builtUpSqft: /^\s*([\d,]+(?:\.\d+)?)\s*(?:sq\s*ft|sqft)?\s*$/i.exec(q.crm.size || "")?.[1].replace(/,/g, "") ?? "",
      project: q.so?.project || "", layout: q.so?.layout || "" },
    rooms: [...byRoom].map(([name, lines]) => ({ name, lines })), discountSen: less, totalSen: sen(q.money.total), note: q.layout ? `Layout: ${q.layout}` : "",
  };
}
/** How many items The Conts will ask to be matched to a product. */
export const unmatchedCount = (q: ConvertQuote) => q.rooms.reduce((n, r) => n + r.lines.filter(l => !l.code || l.noSku).length, 0);
/** The lines, less the discount, come to the total (The Conts refuses a quotation that does not). */
export const addsUp = (q: ConvertQuote) => q.discountSen >= 0 && q.rooms.reduce((s, r) => s + r.lines.reduce((a, l) => a + Math.round(l.qty * l.unitPriceSen), 0), 0) - q.discountSen === q.totalSen;
