import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordingSupabase } from "@/test/recording-supabase";

/**
 * What a CRM screen asks the database as it opens, and after (2027-01-02, PR 8 of the database's lightening). Opening it sent
 * 29 requests in one moment for everything but the chats, each after a connection of its own; they are one question now
 * (crm_rest). A list more belongs in that function, not in a request beside it.
 */
const mocks = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => {
  const user = { id: "u", role: "revenue_member", is_active: true, permissions: ["crm"], actions: { "crm.view": "own" } };
  return { getMemberUser: async () => user, getAccountUser: async () => user };
});
vi.mock("@/lib/permission-actions", () => ({ canDo: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => mocks.db }));

import { syncCrm } from "./crm-actions";

const STAMPS = { me: "u", tx: 7, at: "2027-01-02T01:00:00+00:00", contacts: "1.1", messages: "1.1", events: "1.1", rest: "1.1", access: "1.1" };
/** crm_rest()'s answer for somebody with no customer, no list and no right over anybody. */
const NOTHING = {
  people: { me: "s", role: "rs", people: [], viewers: [] }, can: { viewAll: false, editOwn: true, editAll: false, manage: false },
  rooms: [{ id: "r1", name: "PJ", active: true, sort_order: 1, photo_path: "a b.jpg", deleted_at: null, key_handover: true, slots: [], weekly: [], blocks: [] }],
  staff: [{ staff_id: "s1", locked: true, up_next: false }, { staff_id: "s2", locked: false, up_next: true }], roomDrafts: [], partnerLinks: null,
  visits: [], prefs: [], hides: [], stars: [], labels: [], contactLabels: [], quickReplies: [], autoReplies: [], invites: [], shares: [], staffPrefs: [],
  adRules: [], adNames: [], ftRules: [], templates: [], forms: [], notes: [], leaves: [], partnerBookings: [], settings: {}, apptTypes: [], upNextEvents: [], orders: [],
};

let now = STAMPS, broken = false, asked: () => string[];
beforeEach(() => {
  now = STAMPS; broken = false;
  const r = recordingSupabase(() => ({ data: [], count: 0 }), fn =>
    fn === "crm_pulse" ? { data: now } : fn !== "crm_rest" ? { data: [] } : broken ? { error: { message: "canceling statement due to statement timeout" } } : { data: NOTHING });
  mocks.db = r.client;
  asked = () => [...r.rpcs.splice(0).map(x => x.fn), ...r.calls.splice(0).map(c => c.table)];
});

describe("what a CRM screen asks", () => {
  it("opening: whether anything changed, everything but the chats in one question, and the customers, their messages and events", async () => {
    const r = await syncCrm(null);
    expect(r.ok).toBe(true);
    expect(asked().sort()).toEqual(["crm_contacts", "crm_events", "crm_messages", "crm_pulse", "crm_rest"]);
    const rest = r.ok ? r.answer.rest! : null!;
    expect(rest.rooms).toMatchObject([{ id: "r1", name: "PJ", keys: true, photo: "/member/crm-room-photo/r1?v=a%20b.jpg" }]);
    expect([rest.lockedStaff, rest.upNextStaff, rest.partnerLinks]).toEqual([["s1"], ["s2"], []]);
  });
  it("looking again with nothing changed: one question", async () => {
    await syncCrm(STAMPS);
    expect(asked()).toEqual(["crm_pulse"]);
  });
  it("a list or a setting changed: one more", async () => {
    now = { ...STAMPS, rest: "1.2" };
    await syncCrm(STAMPS);
    expect(asked()).toEqual(["crm_pulse", "crm_rest"]);
  });
  it("the question failing is said, never taken for an empty CRM", async () => {
    broken = true;
    expect(await syncCrm(null)).toEqual({ ok: false, error: "canceling statement due to statement timeout" });
  });
});
