import type { CrmData } from "@/lib/member/crm-data";
import type { CrmAnswer } from "@/lib/member/crm-sync";

/** What syncCrm answers a screen that knows nothing, for a CRM that is this data (the demo's, in the tests that open CrmApp live). */
export function wholeAnswer(d: CrmData): { ok: true; answer: CrmAnswer } {
  const { customers, events, messengerBlocked, ...rest } = d, blocked = new Set(messengerBlocked);
  return { ok: true, answer: {
    known: { me: "u", tx: 1, at: "2026-01-01T00:00:00+00:00", contacts: "1", messages: "1", events: "1", rest: "1", access: "1" },
    whole: true, rest, events, everyCustomer: true,
    customers: customers.map(({ messages: _said, ...c }) => ({ ...c, ...(blocked.has(c.id) ? { fbBlocked: true as const } : {}) })),
    messages: Object.fromEntries(customers.map(c => [c.id, c.messages])),
  } };
}
