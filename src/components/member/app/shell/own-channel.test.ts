import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The login's own channel, shared (2027-01-02): the bell and the CRM's number both go by `bell:<login>`. The library hands a
// second join under the same name the first one's channel, and closing it closes it for both: so it is joined once.
const realtime = vi.hoisted(() => ({
  handlers: {} as Record<string, () => void>,
  status: null as null | ((s: string) => void),
  log: [] as string[],
  standing: [] as { topic: string }[],
  auth: async () => {},
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    realtime: { setAuth: () => { realtime.log.push("auth"); return realtime.auth(); } },
    getChannels: () => realtime.standing,
    channel: (name: string, opts: { config: { private: boolean } }) => {
      const channel = {
        topic: `realtime:${name}`,
        on: (_kind: string, filter: { event: string }, cb: () => void) => { realtime.handlers[filter.event] = cb; return channel; },
        subscribe: (cb: (s: string) => void) => { realtime.log.push(`join ${name}${opts.config.private ? " private" : ""}`); realtime.standing.push(channel); realtime.status = cb; return channel; },
      };
      return channel;
    },
    removeChannel: async (channel: { topic: string }) => {
      await Promise.resolve();
      realtime.log.push(`leave ${channel.topic.replace("realtime:", "")}`);
      realtime.standing = realtime.standing.filter(c => c !== channel);
      return "ok";
    },
  }),
}));
const { listenToOwn } = await import("./own-channel");

const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const leaves: (() => void)[] = [];
const listen = (account: string, ear: Parameters<typeof listenToOwn>[1]) => { const leave = listenToOwn(account, ear); leaves.push(leave); return leave; };

beforeEach(() => { vi.useFakeTimers(); realtime.handlers = {}; realtime.status = null; realtime.log = []; realtime.standing = []; realtime.auth = async () => {}; });
afterEach(async () => { leaves.splice(0).forEach(leave => leave()); vi.runAllTimers(); await settle(); vi.useRealTimers(); });

describe("listenToOwn", () => {
  it("joins once for everybody who listens, private, with the session's token, and says which thing moved", async () => {
    const bell = vi.fn(), crm = vi.fn();
    listen("u1", { hear: bell });
    listen("u1", { hear: crm });
    await settle();
    expect(realtime.log).toEqual(["auth", "join bell:u1 private"]);
    realtime.handlers.crm(); realtime.handlers.notice();
    expect(bell.mock.calls).toEqual([["crm"], ["notice"]]);
    expect(crm.mock.calls).toEqual([["crm"], ["notice"]]);
  });

  it("stays open until the last one leaves", async () => {
    const bell = vi.fn();
    listen("u1", { hear: bell });
    const gone = listen("u1", { hear: vi.fn() });
    await settle();
    gone(); vi.runAllTimers(); await settle();
    expect(realtime.log).not.toContain("leave bell:u1");
    realtime.handlers.memo();
    expect(bell).toHaveBeenCalledWith("memo");
    leaves[0](); vi.runAllTimers(); await settle();
    expect(realtime.log.at(-1)).toBe("leave bell:u1");
  });

  it("drawn again, it leaves and listens again without closing anything", async () => {
    listen("u1", { hear: vi.fn() })();
    const again = vi.fn();
    listen("u1", { hear: again });
    vi.runAllTimers(); await settle();
    expect(realtime.log).toEqual(["auth", "join bell:u1 private"]);
    realtime.handlers.request();
    expect(again).toHaveBeenCalledWith("request");
  });

  it("waits for one of the same name to be gone: another view's shell stood here a moment ago", async () => {
    realtime.standing = [{ topic: "realtime:bell:u1" }, { topic: "realtime:leads:inbox" }];
    listen("u1", { hear: vi.fn() });
    await settle();
    expect(realtime.log).toEqual(["auth", "leave bell:u1", "join bell:u1 private"]);
  });

  it("tells when it is heard, lost and heard again, once each, and a latecomer at once", async () => {
    const first = vi.fn(), late = vi.fn();
    listen("u1", { hear: vi.fn(), heard: first });
    await settle();
    expect(first).not.toHaveBeenCalled();
    realtime.status?.("SUBSCRIBED"); realtime.status?.("SUBSCRIBED");
    listen("u1", { hear: vi.fn(), heard: late });
    realtime.status?.("CHANNEL_ERROR"); realtime.status?.("TIMED_OUT"); realtime.status?.("SUBSCRIBED");
    expect(first.mock.calls).toEqual([[true], [false], [true]]);
    expect(late.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("left before it was joined, it is never joined; a token that cannot be had is no reason not to try", async () => {
    let token = () => {};
    realtime.auth = () => new Promise<void>(r => { token = r; });
    listen("u1", { hear: vi.fn() })();
    vi.runAllTimers();
    token(); await settle();
    expect(realtime.log).toEqual(["auth"]);
    realtime.auth = async () => { throw new Error("no session"); };
    listen("u2", { hear: vi.fn() });
    await settle();
    expect(realtime.log).toEqual(["auth", "auth", "join bell:u2 private"]);
  });
});
