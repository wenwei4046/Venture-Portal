import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RevenueSource, TrackRead } from "../source";

// Today's CRM chat button, its figure (2026-10-14 — the user: it moves the moment a customer's message comes in, like a
// notification, and nothing else on the screen reads again). Since 2027-01-02 the database tells the login that it moved, on
// their own channel: an app that listened to the table had Supabase ask the database nine times a second.
const realtime = vi.hoisted(() => ({
  /** Everything ever listened to: its kind, and of a broadcast its event. */
  kinds: [] as string[],
  handlers: {} as Record<string, () => void>,
  status: null as null | ((s: string) => void),
  joined: [] as string[],
  removed: 0,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    realtime: { setAuth: async () => {} },
    getChannels: () => [],
    channel: (name: string) => {
      const channel = {
        on: (kind: string, filter: { event: string }, cb: () => void) => { realtime.kinds.push(kind); if (kind === "broadcast") realtime.handlers[filter.event] = cb; return channel; },
        subscribe: (cb: (s: string) => void) => { realtime.joined.push(name); realtime.status = cb; cb("SUBSCRIBED"); return channel; },
      };
      return channel;
    },
    removeChannel: async () => { realtime.removed++; realtime.handlers = {}; return "ok"; },
  }),
}));
vi.mock("@/app/(member)/member/batch-actions", () => ({ readMemberBatch: vi.fn() }));
vi.mock("@/app/(member)/member/actions", () => ({}));
vi.mock("@/app/(member)/member/rooms-actions", () => ({}));
vi.mock("@/app/(member)/member/docs-actions", () => ({}));
vi.mock("@/app/(member)/member/it-actions", () => ({}));
vi.mock("@/app/(member)/member/share-actions", () => ({}));
vi.mock("@/app/(member)/member/not-mine-actions", () => ({}));
vi.mock("@/app/(member)/member/comm-ratio-actions", () => ({}));

const { useCrmUnread, LIVE_SETTLE_MS, DEAF_MS, BACK_MS } = await import("./useCrmUnread");

function sourceWith(answers: number[], kept?: number) {
  const crmUnread = vi.fn(async () => ({ ok: true as const, data: answers.length > 1 ? answers.shift()! : answers[0] }));
  const source = { crmUnread, peek: vi.fn(() => kept) } as unknown as RevenueSource;
  return { source, crmUnread };
}
const tracked: TrackRead = vi.fn((_gen, read) => read);
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const told = (event: string) => act(() => { realtime.handlers[event]?.(); });
const channelIs = (status: string) => act(() => { realtime.status?.(status); });
const visibility = (state: "hidden" | "visible") => act(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
});

beforeEach(() => { realtime.kinds = []; realtime.handlers = {}; realtime.status = null; realtime.joined = []; realtime.removed = 0; vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});

describe("useCrmUnread", () => {
  const base = { enabled: true, live: true, ready: true, gen: 0, track: tracked, account: "u1", onCrm: false };

  it("opens on the phone's kept figure, then the read's, tracked with the open", async () => {
    const { source, crmUnread } = sourceWith([7], 3);
    const { result } = renderHook(() => useCrmUnread({ ...base, source }));
    expect(result.current).toBe(3);
    await flush();
    expect(result.current).toBe(7);
    expect(crmUnread).toHaveBeenCalledTimes(1);
    expect(tracked).toHaveBeenCalledWith(0, expect.any(Promise));
  });

  it("moves on its own when the database says so — one silent read a moment after a burst", async () => {
    const { source, crmUnread } = sourceWith([2, 5]);
    const { result } = renderHook(() => useCrmUnread({ ...base, source }));
    await flush();
    expect(result.current).toBe(2);
    expect(realtime.joined).toEqual(["bell:u1"]);
    told("crm"); told("crm"); told("crm");
    expect(crmUnread).toHaveBeenCalledTimes(1);
    await pass(LIVE_SETTLE_MS);
    await flush();
    expect(crmUnread).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(5);
    // Silent: the pull's tracker saw only the open.
    expect(tracked).toHaveBeenCalledTimes(1);
  });

  it("listens to no table, and the bell's news are not its own", async () => {
    const { source, crmUnread } = sourceWith([2]);
    renderHook(() => useCrmUnread({ ...base, source }));
    await flush();
    expect(new Set(realtime.kinds)).toEqual(new Set(["broadcast"]));
    told("notice"); told("memo"); told("request");
    await pass(LIVE_SETTLE_MS);
    // Heard, it asks nothing by the clock.
    await pass(4 * DEAF_MS);
    expect(crmUnread).toHaveBeenCalledTimes(1);
  });

  it("not heard, it is read every five minutes; heard again, once, and the clock rests", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { source, crmUnread } = sourceWith([2, 3, 4, 9]);
    const { result } = renderHook(() => useCrmUnread({ ...base, source }));
    await flush();
    channelIs("CHANNEL_ERROR");
    await pass(DEAF_MS); await flush();
    expect(result.current).toBe(3);
    await pass(DEAF_MS); await flush();
    expect(result.current).toBe(4);
    expect(crmUnread).toHaveBeenCalledTimes(3);
    // What was said while it was lost nobody heard: read once, at some moment of the next twenty seconds.
    channelIs("SUBSCRIBED");
    await pass(BACK_MS / 2 - 1);
    expect(crmUnread).toHaveBeenCalledTimes(3);
    await pass(1); await flush();
    expect(result.current).toBe(9);
    await pass(4 * DEAF_MS);
    expect(crmUnread).toHaveBeenCalledTimes(4);
  });

  it("asks nothing by the clock while the database owes an answer", async () => {
    const crmUnread = vi.fn(() => new Promise<{ ok: true; data: number }>(() => {}));
    const source = { crmUnread, peek: () => undefined } as unknown as RevenueSource;
    renderHook(() => useCrmUnread({ ...base, source }));
    await flush();
    channelIs("TIMED_OUT");
    await pass(6 * DEAF_MS);
    expect(crmUnread).toHaveBeenCalledTimes(1);
  });

  it("out of sight it reads nothing, told or not; looked at again, once", async () => {
    const { source, crmUnread } = sourceWith([1, 6]);
    const { result } = renderHook(() => useCrmUnread({ ...base, source }));
    await flush();
    visibility("hidden");
    told("crm");
    channelIs("CLOSED");
    await pass(3 * DEAF_MS);
    expect(crmUnread).toHaveBeenCalledTimes(1);
    visibility("visible");
    await pass(LIVE_SETTLE_MS); await flush();
    expect(crmUnread).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(6);
  });

  it("reads again on leaving the CRM, and stops listening when it goes", async () => {
    const { source, crmUnread } = sourceWith([4, 0]);
    const { result, rerender, unmount } = renderHook((p: { onCrm: boolean }) => useCrmUnread({ ...base, source, onCrm: p.onCrm }), { initialProps: { onCrm: true } });
    await flush();
    expect(result.current).toBe(4);
    rerender({ onCrm: false });
    await flush();
    expect(crmUnread).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(0);
    unmount();
    await pass(0);
    expect(realtime.removed).toBe(1);
  });

  it("reads and listens to nothing without the CRM, on a desktop, or on the preview's figure", async () => {
    const { source, crmUnread } = sourceWith([9]);
    const off = renderHook(() => useCrmUnread({ ...base, enabled: false, source }));
    await flush();
    expect(off.result.current).toBeNull();
    const preview = renderHook(() => useCrmUnread({ ...base, live: false, source, fixture: 4 }));
    await flush();
    expect(preview.result.current).toBe(4);
    expect(crmUnread).not.toHaveBeenCalled();
    expect(realtime.joined).toEqual([]);
  });
});
