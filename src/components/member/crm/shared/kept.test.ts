import { describe, expect, it, vi } from "vitest";
import type { CrmEvent } from "@/lib/member/crm-data";
import { eventsOf, kept } from "./kept";

describe("a list kept until the CRM's data changes", () => {
  it("is made once for the same data, minute and people, and again when any of them is another", () => {
    const make = vi.fn((c: { data: { n: number }; now: Date }) => [c.data.n]), list = kept(c => [c.now], make);
    const data = { n: 1 }, now = new Date();
    expect(list({ data, now })).toBe(list({ data, now }));
    expect(make).toHaveBeenCalledTimes(1);
    expect(list({ data: { n: 2 }, now })).toEqual([2]);
    expect(list({ data, now: new Date(now.getTime() + 60_000) })).toEqual([1]);
    expect(make).toHaveBeenCalledTimes(3);
  });

  it("gives a customer's own events, in the data's order", () => {
    const e = (id: number, customerId: string) => ({ id, customerId }) as CrmEvent, events = [e(3, "a"), e(2, "b"), e(1, "a")];
    expect(eventsOf(events, "a").map(x => x.id)).toEqual([3, 1]);
    expect(eventsOf(events, "nobody")).toEqual([]);
    expect(eventsOf([...events, e(4, "a")], "a").map(x => x.id)).toEqual([3, 1, 4]);
  });
});
