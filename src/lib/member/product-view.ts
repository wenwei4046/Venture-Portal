import { subDeptSlug } from "@/lib/revenue";

/**
 * Whose Product List a view of the Revenue app shows (2026-12-26 — the user: "分开 DC View, IR view, fair view, 例如我在 IR view
 * 里，不应该在 product list 里看到 fair 的所有东西；如果没有的，就写没有资讯就好"): Fair's is the Houzs ERP's catalogue and its costing,
 * IR's is The Conts ERP's SKUs, and any other sub-department (DC) has none yet. The name, not the code: IR's code may be empty.
 */
export type ProductList = "fair" | "ir" | "none";

export function productListOf(subName: string | null | undefined): ProductList {
  const slug = subDeptSlug(subName ?? "");
  return slug === "fair" || slug === "ir" ? slug : "none";
}

/** The sub-department a Product List address is for: the one it names, else Fair's, else the first held. */
export function productListSub<S extends { id: string; name: string }>(subs: readonly S[], asked: string | null | undefined): S | undefined {
  return subs.find(s => s.id === asked) ?? subs.find(s => productListOf(s.name) === "fair") ?? subs[0];
}
