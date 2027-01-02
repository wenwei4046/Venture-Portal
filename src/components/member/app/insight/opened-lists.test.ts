import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MemberReadContext } from "@/lib/member/types";
import type { NotMineRequest } from "@/lib/member/not-mine-requests";
import type { ShareRequest } from "@/lib/member/share-requests";
import type { RevenueSource } from "../source";
import { useNotMineRequests } from "./notmine/useNotMineRequests";
import { useShareRequests } from "./share/useShareRequests";

// The live source reaches for the Server Actions; the hooks take only this of it.
vi.mock("../source", () => ({ settleRead: (read: Promise<unknown>) => read }));

// The app's open brings the member's two lists of requests (2027-01-02, lib/member/opening.ts): they are not asked for again at the
// open, and everything else reads them as before.
const BROUGHT = [{ id: "brought" }], READ = [{ id: "read" }];
type Props = { opened?: unknown[]; on?: boolean; context?: MemberReadContext; gen?: number; signal?: string };
const lists = {
  share: { ask: "shareRequests", use: (source: RevenueSource, p: Props) => useShareRequests({ source, opened: p.opened as ShareRequest[] | undefined, on: p.on ?? true, context: p.context, staffId: "me", gen: p.gen ?? 0, signal: p.signal ?? "" }) },
  "not mine": { ask: "notMineRequests", use: (source: RevenueSource, p: Props) => useNotMineRequests({ source, opened: p.opened as NotMineRequest[] | undefined, on: p.on ?? true, context: p.context, gen: p.gen ?? 0, signal: p.signal ?? "" }) },
} as const;

describe.each(Object.entries(lists))("the %s requests", (_name, { ask, use }) => {
  const start = (initialProps: Props) => {
    const read = vi.fn(async () => ({ ok: true as const, data: READ }));
    const source = { [ask]: read } as unknown as RevenueSource;
    return { read, ...renderHook((p: Props) => use(source, p), { initialProps }) };
  };

  it("brought by the open: there at once, and not asked for", async () => {
    const { read, result, rerender } = start({ opened: BROUGHT, on: false });
    expect(result.current.list).toEqual(BROUGHT);
    rerender({ opened: BROUGHT, on: true });
    await Promise.resolve();
    expect([read.mock.calls.length, result.current.list]).toEqual([0, BROUGHT]);
    // Drawn again by the page, with a list of its own: what is on the screen is the app's.
    rerender({ opened: [{ id: "drawn again" }], on: true });
    await Promise.resolve();
    expect([read.mock.calls.length, result.current.list]).toEqual([0, BROUGHT]);
  });

  it.each([["a pull", { gen: 1 }], ["a notice", { signal: "n1" }]])("%s reads them again", async (_what, change) => {
    const { read, result, rerender } = start({ opened: BROUGHT });
    rerender({ opened: BROUGHT, ...change });
    await waitFor(() => expect(result.current.list).toEqual(READ));
    expect(read).toHaveBeenCalledTimes(1);
  });

  // A view that shows the CRM alone asks for none of these, for as long as it is open.
  it.each([["a pull", { gen: 1 }], ["a notice", { signal: "n1" }]])("%s while the view does not ask for them: read once it does", async (_what, change) => {
    const { read, result, rerender } = start({ opened: BROUGHT, on: false });
    rerender({ opened: BROUGHT, on: false, ...change });
    rerender({ opened: BROUGHT, on: true, ...change });
    await waitFor(() => expect(result.current.list).toEqual(READ));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("opened in a view that does not show them: none there, and read on the way to one that does", async () => {
    const { read, result, rerender } = start({ on: false });
    expect(result.current.list).toBeNull();
    rerender({ opened: BROUGHT, on: true });
    await waitFor(() => expect(result.current.list).toEqual(READ));
    // And back again, as ever.
    rerender({ on: false });
    rerender({ opened: BROUGHT, on: true });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    // Or gone there before the first was asked for at all.
    const quick = start({ opened: BROUGHT, on: false });
    quick.rerender({ on: false });
    quick.rerender({ opened: BROUGHT, on: true });
    await waitFor(() => expect(quick.read).toHaveBeenCalledTimes(1));
  });

  it("an empty list is an answer; none at all is read here, as before", async () => {
    const none = start({ opened: [] });
    await Promise.resolve();
    expect([none.read.mock.calls.length, none.result.current.list]).toEqual([0, []]);
    const { read, result } = start({});
    expect(result.current.list).toBeNull();
    await waitFor(() => expect(result.current.list).toEqual(READ));
    expect(read).toHaveBeenCalledWith(undefined);
  });

  it("a member viewed: their own are read, and the last one's never stand meanwhile", async () => {
    const PETER = { staffId: "peter", subDepartmentId: "fair" }, MARY = { staffId: "mary", subDepartmentId: "fair" };
    const { read, result, rerender } = start({ opened: BROUGHT });
    rerender({ opened: BROUGHT, context: PETER });
    expect(result.current.list).toBeNull();
    await waitFor(() => expect(result.current.list).toEqual(READ));
    expect(read).toHaveBeenLastCalledWith(PETER);
    rerender({ opened: BROUGHT, context: MARY });
    expect(result.current.list).toBeNull();
    await waitFor(() => expect(result.current.list).toEqual(READ));
    rerender({ opened: BROUGHT });
    expect(result.current.list).toBeNull();
    await waitFor(() => expect(result.current.list).toEqual(READ));
    expect(read).toHaveBeenLastCalledWith(undefined);
  });
});
