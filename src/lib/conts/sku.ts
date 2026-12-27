/**
 * IR's SKU Master from The Conts ERP (2026-12-23): the shapes the page, the sync and the quote share. Pure.
 * The rule for what a quote may offer is the database's alone (conts_sku_list_v, mig 20261223110500).
 */
export interface ContsSku {
  code: string; name: string; description: string; erp_group: string; sub_category: string; model: string; model_name: string; uom: string;
  active: boolean; gone: boolean; /** What is shown: IR's own photo, else the ERP's (of one of IR's own items: that of the SKU it is sold as). */ photo_url: string | null; own_photo: string | null; erp_price: number | null; own_price: number | null; price: number | null;
  /** For the Product List alone: a quote never reads it. */ main_supplier: string; /** IR's own item: kept in the CRM alone. */ own: boolean;
  /** The ERP SKU one of IR's own items is sold as; empty = none. Many items may name one. */ erp_sku: string; /** It is still active there. */ erp_sku_ok: boolean;
  /** The words IR typed for an ERP SKU, which go before the ERP's; null = none. */ own_name: string | null; own_description: string | null; erp_name: string; erp_description: string;
  is_on: boolean; category: string; own_category: string | null; group_on: boolean; category_on: boolean; model_on: boolean; offered: boolean;
}
export type ContsState = "" | "on" | "off" | "offered" | "attention" | "new" | "gone";
export interface ContsFilter { q?: string; group?: string; category?: string; model?: string; state?: ContsState }
export interface ContsPage { total: number; rows: ContsSku[] }
export interface ContsSwitch { key: string; name?: string; on: boolean; skus: number; offered: number; groups?: string[]; categories?: string[] }
export interface ContsOverview {
  total: number; on: number; offered: number; /** The ERP's own categories, as its Products page has them. */ groups: ContsSwitch[]; /** IR's own items on the quote's list without a price, by name. */ unpriced: string[]; /** The sub-categories, IR's own names among them. */ categories: ContsSwitch[]; models: ContsSwitch[];
  sync: { startedAt: string | null; finishedAt: string | null; total: number | null; /** No sync finished in 3 hours, though one runs every hour. */ late?: boolean } | null;
}
/** Modular (conts_sku_board): a model with its SKUs, or a SKU that has none (`solo`: its key is the SKU's code). */
export interface ContsCard { key: string; solo: boolean; group: string; category: string; model_on: boolean; offered: number; skus: ContsCardSku[] }
export type ContsCardSku = Pick<ContsSku, "code" | "name" | "description" | "model_name" | "uom" | "active" | "gone" | "price" | "is_on" | "offered" | "group_on" | "category_on" | "model_on">;
export interface ContsBoardFilter { q?: string; group?: string; category?: string; show?: "" | "on" | "off" | "new" }
/** `sections`: every sub-category the filters keep, in the ERP's order, with all its cards counted — not only the page's. */
export interface ContsBoard { total: number; sections: { group: string; category: string; cards: number; on: number }[]; cards: ContsCard[] }
export type ContsPatch = { on?: boolean; category?: string | null; price?: number | null; /** An address uploadSkuPhoto answered; null = the ERP's again. */ photo?: string | null; /** One ERP SKU's own words here; null = the ERP's again. */ name?: string | null; description?: string | null };
/** An item IR adds itself (conts_sku_own_save). A blank code on a new one is the next IR number; price and on are a new one's alone. */
export interface ContsOwnItem { code: string; name: string; description: string; category: string; uom: string; /** Blank = none; absent = left as it is. */ erpSku?: string; price?: number | null; on?: boolean }
/** A SKU a quote may pick (conts_sku_for_quote). */
export interface QuoteSku { code: string; name: string; description: string; category: string; model: string; uom: string; /** Null: IR's own item that still needs one. */ price: number | null; photo: string | null; /** One of IR's own items. */ own?: boolean; /** An ERP SKU's description is one IR typed: customers may see it. */ said?: boolean; /** What it is sold as in the ERP, by the ERP's name; of an ERP SKU, there when IR named it otherwise. */ erp?: { code: string; name: string } }

/** Why a SKU that is switched on is still not on the quote; empty when it is offered or simply off. */
export function heldBack(s: ContsCardSku): string {
  if (!s.is_on || s.offered) return "";
  if (s.gone) return "Gone from the ERP";
  if (!s.active) return "Inactive in the ERP";
  if (s.price === null) return "No price";
  if (!s.group_on) return "Category off";
  if (!s.category_on) return "Sub-category off";
  if (!s.model_on) return "Model off";
  return "";
}

/** A typed price: a number above 0 with at most 2 decimals, null for a blank (none typed: the ERP's selling price, if it has one), or undefined when it is neither. */
export function typedPrice(raw: string): number | null | undefined {
  const s = raw.replace(/[,\s]|^RM/gi, "");
  if (!s) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return undefined;
  const n = Number(s);
  return n > 0 ? n : undefined;
}

/** b2b's own photo of a Hin Lim SKU: its code there is what follows -HLM- (FUR-HLM-336103 is b2b's 336103). Empty for any other SKU. */
export function b2bPhotoOf(code: string): string {
  const b2b = /-HLM-(\d{5,8})$/.exec(code.trim())?.[1];
  return b2b ? `https://mm.hinlim.com/cache/b2bfs/product/${b2b}/${b2b}-550x500.jpg` : "";
}

/** One SKU as the ERP sends it (engine conts/ir-crm/model.ts IrSku), in the shape conts_sku_ingest keeps. Null = not a SKU.
 *  Of prices only the selling one is taken, never a cost; a price typed in the CRM goes before it.
 *  A Hin Lim SKU with no photo in the ERP takes b2b's (the user, 2026-12-24: "图片也一并抓了"). */
export function fromErp(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>, str = (v: unknown) => (typeof v === "string" ? v : "");
  if (!str(r.code).trim()) return null;
  const sen = typeof r.sellPriceSen === "number" && Number.isSafeInteger(r.sellPriceSen) && r.sellPriceSen > 0 ? r.sellPriceSen : null;
  const photo = str(r.photoUrl), place = (v: unknown) => (Number.isSafeInteger(v) ? v : 9999);
  return {
    code: str(r.code), name: str(r.name), description: str(r.description), group: str(r.group), subCategory: str(r.subCategory), groupSort: place(r.groupSort), subSort: place(r.subSort), model: str(r.model),
    modelName: str(r.modelName), uom: str(r.uom), active: r.active === true, price: sen === null ? null : (sen / 100).toFixed(2), photo: /^https:\/\//.test(photo) ? photo : b2bPhotoOf(str(r.code)) || null,
    mainSupplier: str(r.mainSupplier).trim(),
  };
}
