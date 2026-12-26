"use server";

import type { ContsBook, ContsCustomer } from "@/lib/member/conts-book";
import type { SourceBrand } from "@/lib/member/crm-source";
import type { MemberOutcome } from "@/lib/member/server";
import type { MemberReadContext } from "@/lib/member/types";

/**
 * IR's and DC's Insight (2026-12-26): The Conts ERP's orders, and the CRM customers one may be linked to. The reader is
 * loaded when it is asked: the app's source names these actions, and its `server-only` would fail every test of the app.
 */
const reader = () => import("@/lib/member/conts-book-server");

export async function fetchContsBook(subDepartmentId: string, context?: MemberReadContext, whole = false): Promise<MemberOutcome<ContsBook>> {
  return (await reader()).loadContsBook(subDepartmentId, context, whole);
}

export async function searchContsCustomers(brand: SourceBrand, query: string, order: { customer: string; seller: string }): Promise<MemberOutcome<ContsCustomer[]>> {
  return (await reader()).findContsCustomers(brand, String(query ?? ""), { customer: String(order?.customer ?? ""), seller: String(order?.seller ?? "") });
}
