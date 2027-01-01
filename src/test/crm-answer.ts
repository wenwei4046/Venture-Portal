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

/** crm_pulse()'s answer: where the CRM stands. */
export const STAMPS = { me: "u", tx: 7, at: "2027-01-02T01:00:00+00:00", contacts: "1.1", messages: "1.1", events: "1.1", rest: "1.1", access: "1.1" };
/** crm_rest()'s answer for somebody with no customer, no list and no right over anybody. */
export const NO_CRM = {
  people: { me: "s", role: "rs", people: [], viewers: [] }, can: { viewAll: false, editOwn: true, editAll: false, manage: false },
  rooms: [{ id: "r1", name: "PJ", active: true, sort_order: 1, photo_path: "a b.jpg", deleted_at: null, key_handover: true, slots: [], weekly: [], blocks: [] }],
  staff: [{ staff_id: "s1", locked: true, up_next: false }, { staff_id: "s2", locked: false, up_next: true }], roomDrafts: [], partnerLinks: null,
  visits: [], prefs: [], hides: [], stars: [], labels: [], contactLabels: [], quickReplies: [], autoReplies: [], invites: [], shares: [], staffPrefs: [],
  adRules: [], adNames: [], ftRules: [], templates: [], forms: [], notes: [], leaves: [], partnerBookings: [], settings: {}, apptTypes: [], upNextEvents: [], orders: [],
};
