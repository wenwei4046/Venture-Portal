import type { CrmCustomer } from "@/lib/member/crm-data";

/** Replied within 24 h: the customer's first message answered by us (not an auto-reply) within 24 hours (dev changes B2 / D1). */
export function replied24(c: CrmCustomer): boolean {
  const firstIn = c.messages.find(m => m.from === "lead");
  if (!firstIn) return false;
  const t0 = new Date(firstIn.at).getTime();
  const reply = c.messages.find(m => m.from === "me" && !m.auto && new Date(m.at).getTime() > t0);
  return !!reply && new Date(reply.at).getTime() - t0 <= 24 * 3600_000;
}
