import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentSession, asAgent } from "@/lib/mcp/session";
import type { User } from "@/types";
import { readMemberBatch, type MemberRead, type MemberReadSlot } from "./batch-actions";

/**
 * A batch recognises its caller once (2027-01-01, lib/caller-once.ts), in one question (lib/current-caller.ts). The actions, the loaders and lib/auth.ts here are
 * the real ones; only the database is a stand-in, which writes down every question and who asked it. Who is signed in
 * goes by the request, as cookies do. React's cache() joins nothing in these tests, exactly as in a Server Action.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => agentSession()?.db ?? sessionOf(signedIn.getStore()!) }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => { throw new Error("No read here needs the service role."); } }));

/** Every question there is about the caller: the one, and the six it stands for. */
const WHO = ["current_caller", "users", "current_permissions", "current_actions", "current_sensitive_fields", "current_tabs", "my_sub_department_reach"];
const ONCE = { current_caller: 1 };
const MEMBER = ["member_portal", "member_insight", "member_request", "member_crm"];
const DEPT = "11111111-1111-4111-8111-111111111111";

const SIXTEEN: MemberRead[] = [
  { kind: "refresh", lite: true }, { kind: "insight", period: "2026-12" }, { kind: "kpi", schemeId: DEPT, period: "2026-12" },
  { kind: "arena", membershipId: DEPT, period: "2026-12", window: "monthly" }, { kind: "orgMap" },
  { kind: "orderBook", subDepartmentId: DEPT, from: "2026-12-01", until: "2026-12-31" },
  { kind: "insightRange", subDepartmentId: DEPT, from: "2026-12-01", until: "2026-12-31" },
  { kind: "claimRates" }, { kind: "waitingForm" }, { kind: "replacementForm" }, { kind: "waitingQueue" },
  { kind: "rooms", from: "2026-12-01", to: "2026-12-31" }, { kind: "documents" }, { kind: "notices" },
  { kind: "shareRequests" }, { kind: "notMineRequests" },
];

const signedIn = new AsyncLocalStorage<string>();
let people: Record<string, { role: User["role"]; permissions: string[]; active: boolean; unread: number; ticks?: string[] }>;
let asked: { who: string; question: string }[];
let turn: number;
/** Questions the database does not answer, once each: supabase-js says so in `error`, it does not throw. */
let lost: string[];

const personOf = (who: string) => ({ id: who, name: who, email: "", role: people[who].role, is_active: people[who].active, created_at: "", updated_at: "" });

function sessionOf(who: string): SupabaseClient {
  // Every answer takes a moment, and not the same one, so that batches running together really do cross.
  const answer = async (question: string, data: unknown) => {
    asked.push({ who, question });
    await new Promise(done => setTimeout(done, (turn++ * 3) % 7));
    if (!lost.includes(question)) return { data, error: null };
    lost.splice(lost.indexOf(question), 1);
    return { data: null, error: { message: "canceling statement due to statement timeout" } };
  };
  return {
    auth: { getClaims: async () => ({ data: { claims: { sub: who } }, error: null }) },
    rpc: (name: string) => answer(name,
      name === "current_caller" ? {
        user: personOf(who), permissions: people[who].permissions, actions: { "crm.view": "own" }, sensitive: [], reach: null,
        tabs: people[who].ticks ? { ticks: people[who].ticks, boxes: [], cells: false } : null,
      }
        : name === "notifications_mine" ? { unread: people[who].unread, items: [] }
        : name === "crm_my_unread" ? 7
        : null),
  } as unknown as SupabaseClient;
}

/** One request of `who`'s, sending `reads` as the app does. */
const batch = (who: string, reads: MemberRead[] = SIXTEEN) => signedIn.run(who, () => readMemberBatch(reads));
/** How often each question about the caller was asked, under `who`'s session or anybody's. */
const aboutTheCaller = (who?: string) => asked.reduce<Record<string, number>>((times, a) =>
  WHO.includes(a.question) && (!who || a.who === who) ? { ...times, [a.question]: (times[a.question] ?? 0) + 1 } : times, {});
const answerTo = (slots: MemberReadSlot[], kind: MemberRead["kind"], reads = SIXTEEN) => {
  const slot = slots[reads.findIndex(r => r.kind === kind)];
  return "value" in slot ? (slot.value as { ok: boolean; data?: unknown; error?: string }) : { ok: false, error: slot.thrown };
};

beforeEach(() => {
  asked = [];
  turn = 0;
  lost = [];
  people = {
    // A Principal's bell is always empty here; a salesperson's says what is theirs.
    BOSS: { role: "principal", permissions: ["dashboard", "view_switch", ...MEMBER], active: true, unread: 9 },
    SELLER: { role: "revenue_member", permissions: MEMBER, active: true, unread: 3 },
  };
});

describe("a batch recognises its caller once", () => {
  it("sixteen reads ask who the caller is once, in one question", async () => {
    const slots = await batch("SELLER");
    expect(slots).toHaveLength(16);
    expect(aboutTheCaller()).toEqual(ONCE);
    // …and the reads went on to their own questions under that answer.
    expect(answerTo(slots, "notices")).toEqual({ ok: true, data: { unread: 3, items: [] } });
    // Each of the sixteen does ask who the caller is: sent one by one, that is sixteen times.
    asked = [];
    for (const read of SIXTEEN) await batch("SELLER", [read]);
    expect(aboutTheCaller()).toEqual({ current_caller: 16 });
  });

  it("two people asking at the same moment each get their own", async () => {
    const [boss, seller] = await Promise.all([batch("BOSS"), batch("SELLER")]);
    expect(answerTo(boss, "notices")).toEqual({ ok: true, data: { unread: 0, items: [] } });
    expect(answerTo(seller, "notices")).toEqual({ ok: true, data: { unread: 3, items: [] } });
    expect(aboutTheCaller("BOSS")).toEqual(ONCE);
    expect(aboutTheCaller("SELLER")).toEqual(ONCE);
    // They did cross: both had asked who they are before either was told.
    expect(new Set(asked.slice(0, 2).map(a => a.who)).size).toBe(2);
  });

  it("an account switched off after one batch is refused in the next", async () => {
    expect(answerTo(await batch("SELLER"), "notices").ok).toBe(true);
    people.SELLER.active = false;
    const next = await batch("SELLER");
    expect(SIXTEEN.filter(r => answerTo(next, r.kind).ok)).toEqual([]);
    expect(answerTo(next, "notices").error).toBe("Sign in with an active work account.");
  });

  it("a permission taken away after one batch is gone in the next, and given back is there", async () => {
    const reads: MemberRead[] = [{ kind: "rooms", from: "2026-12-01", to: "2026-12-31" }, { kind: "documents" }];
    const refusal = "This account does not have access to this member feature.";
    expect(answerTo(await batch("SELLER", reads), "documents", reads).error).not.toBe(refusal);
    people.SELLER.permissions = [];
    expect(answerTo(await batch("SELLER", reads), "documents", reads).error).toBe(refusal);
    people.SELLER.permissions = MEMBER;
    expect(answerTo(await batch("SELLER", reads), "documents", reads).error).not.toBe(refusal);
  });

  it("one lost answer refuses nobody, and opens no page that was closed", async () => {
    const reads: MemberRead[] = [{ kind: "documents" }, { kind: "rooms", from: "2026-12-01", to: "2026-12-31" }, { kind: "notices" }];
    people.SELLER.ticks = ["rev.today.view"]; // Documentation and Book a room unticked
    lost = ["current_caller"];
    const slots = await batch("SELLER", reads);
    expect(answerTo(slots, "notices", reads)).toEqual({ ok: true, data: { unread: 3, items: [] } });
    expect(answerTo(slots, "documents", reads).error).toBe("Documentation is not open to your account.");
    expect(answerTo(slots, "rooms", reads).error).toBe("Book a room is not open to your account.");
    expect(aboutTheCaller()).toEqual({ current_caller: 2 });
    // Lost twice, everybody is refused: nothing opens for want of knowing what is closed.
    lost = ["current_caller", "current_caller"];
    const none = await batch("SELLER", reads);
    expect(reads.filter(r => answerTo(none, r.kind, reads).ok)).toEqual([]);
  });

  it("the CRM's badge asks for the account beside the member: one question to the database for the two of them", async () => {
    const reads: MemberRead[] = [{ kind: "crmUnread" }, { kind: "notices" }, { kind: "documents" }, { kind: "crmUnread" }];
    const slots = await batch("SELLER", reads);
    expect(answerTo(slots, "crmUnread", reads)).toEqual({ ok: true, data: 7 });
    expect(aboutTheCaller()).toEqual({ current_caller: 1 });
  });

  it("an AI's question is its person's: nobody is asked about, whoever the browser belongs to", async () => {
    const user = { ...personOf("SELLER"), permissions: MEMBER, actions: {}, sensitive: [] } as User;
    const slots = await asAgent({ db: sessionOf("SELLER"), user }, () => batch("BOSS"));
    expect(answerTo(slots, "notices")).toEqual({ ok: true, data: { unread: 3, items: [] } });
    expect(aboutTheCaller()).toEqual({});
    expect(new Set(asked.map(a => a.who))).toEqual(new Set(["SELLER"]));
  });
});
