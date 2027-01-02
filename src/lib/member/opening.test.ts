import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/types";
import { memberDemo } from "./demo";

// The app's open is one question (2027-01-02, mig 20270103200000; tests/member-sql/validate-today-asks-less.mjs holds the function).
const at = vi.hoisted(() => ({ user: null as unknown, asked: [] as string[], says: {} as Record<string, { data?: unknown; error?: { message: string } }>, viewing: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({ getMemberUser: async () => at.user }));
vi.mock("@/lib/view-as-person", () => ({ viewingAsSomebody: async () => at.viewing }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => { throw new Error("nothing of the open is the server's own"); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: async (fn: string) => { at.asked.push(fn); return { data: null, error: null, ...at.says[fn] }; } }),
}));
import { loadOpening } from "./opening";

const member = (over: Partial<User> = {}) => ({ id: "me", name: "Me", email: "me@example.com", role: "revenue_member", is_active: true, permissions: ["member_portal"], created_at: "", updated_at: "", ...over }) as User;
const PRINCIPAL = member({ role: "principal", permissions: ["member_portal", "view_switch"] });
const NOTICE = { id: "1", kind: "memo", title: "A memo", body: "", refKind: "memo", refId: "m1", at: "2027-01-02T00:00:00Z", read: false };
const ALL = { snapshot: memberDemo(), notices: { unread: 1, items: [NOTICE] }, personal: true, shares: [], notMine: [] };

beforeEach(() => { at.user = member(); at.asked = []; at.viewing = false; at.says = { member_opening: { data: ALL } }; });

describe("the Revenue app's open", () => {
  it("is one question, and brings everything", async () => {
    const o = await loadOpening(member());
    expect(at.asked).toEqual(["member_opening"]);
    expect([o.data.configured, o.data.demo, o.data.principalView, o.data.memberships.length > 0]).toEqual([true, false, false, true]);
    expect([o.notices?.unread, o.notices?.items.length, o.personal, o.shares, o.notMine]).toEqual([1, 1, true, [], []]);
  });

  it("a part that was refused is not there: an empty bell, no Change password, and the app reads the lists itself", async () => {
    at.says = { member_opening: { data: { snapshot: ALL.snapshot } } };
    const o = await loadOpening(member());
    expect([o.data.configured, o.notices, o.personal, o.shares, o.notMine]).toEqual([true, { unread: 0, items: [] }, false, undefined, undefined]);
  });

  it("the snapshot refused says why, and the bell still comes", async () => {
    at.says = { member_opening: { data: { ...ALL, snapshot: undefined, refused: "Member account access is not enabled" } } };
    const o = await loadOpening(member());
    expect([o.data.configured, o.data.message, o.notices?.unread]).toEqual([false, "Member account access is not enabled", 1]);
  });

  it("not answered in one, as when one part is too slow: asked apart, so that part stops itself alone", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const slow = { error: { message: "canceling statement due to statement timeout" } };
    at.says = { member_opening: slow, member_data_snapshot: { data: ALL.snapshot }, notifications_mine: { data: ALL.notices }, my_login_is_personal: { data: true } };
    const o = await loadOpening(member());
    expect([o.data.configured, o.notices?.unread, o.personal, o.shares, o.notMine]).toEqual([true, 1, true, undefined, undefined]);
    expect([at.asked[0], ...at.asked.slice(1).sort()]).toEqual(["member_opening", "member_data_snapshot", "my_login_is_personal", "notifications_mine"]);
    expect(log.mock.calls.flat().join(" ")).toContain("the open did not come in one");
    at.says = { member_opening: slow, member_data_snapshot: slow };
    expect(await loadOpening(member())).toMatchObject({ data: { configured: false, message: "canceling statement due to statement timeout" }, notices: { unread: 0, items: [] }, personal: false });
    log.mockRestore();
  });

  it("an account without the app is told so, whatever came", async () => {
    at.user = member({ permissions: [] });
    expect((await loadOpening(member({ permissions: [] }))).data.message).toBe("This account does not have access to this member feature.");
  });

  it("viewing as somebody, the login is not theirs to change", async () => {
    at.viewing = true;
    expect((await loadOpening(member())).personal).toBe(false);
  });

  it("the Principal reads another snapshot, and has no bell and no requests here", async () => {
    at.user = PRINCIPAL;
    at.says = { member_principal_snapshot: { data: ALL.snapshot }, my_login_is_personal: { data: true } };
    const o = await loadOpening(PRINCIPAL);
    expect(at.asked.sort()).toEqual(["member_principal_snapshot", "my_login_is_personal"]);
    expect([o.data.principalView, o.notices, o.personal, o.shares, o.notMine]).toEqual([true, undefined, true, undefined, undefined]);
  });
});
