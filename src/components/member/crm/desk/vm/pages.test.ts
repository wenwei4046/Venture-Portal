import { describe, expect, it, vi } from "vitest";
import { atOnce, lay, learning, whenRead, type Names, type PageOf } from "./pages";

// The desktop's pages, each worked out when a name of it is first read (2026-12-25).
function setup() {
  const chats = vi.fn(() => ({ list: ["Ann"], count: 1, title: "Inbox" })), report = vi.fn(() => ({ rows: [1, 2], title: "Reports" }));
  const view = (page: PageOf) => lay({ tab: "inbox", title: "CRM" }, page("inbox", chats), page("reports", report), { count: 9 });
  const names: Names = new Map();
  view(learning(names));
  chats.mockClear(); report.mockClear();
  return { chats, report, names, view };
}

describe("a view model made of pages", () => {
  it("is what laying every page over the last would give", () => {
    const { names, view } = setup(), whole = { tab: "inbox", list: ["Ann"], rows: [1, 2], title: "Reports", count: 9 };
    expect({ ...view(atOnce) }).toEqual(whole);
    expect({ ...view(whenRead(names)) }).toEqual(whole);
  });

  it("works a page out when a name of it is read, once, and leaves the others alone", () => {
    const { chats, report, names, view } = setup(), heard: string[][] = [], v = view(whenRead(names, (...x) => heard.push(x)));
    expect(v.tab).toBe("inbox");
    expect(v.count).toBe(9); // a later layer's, so not the page's
    expect(chats).not.toHaveBeenCalled();
    expect(v.list).toEqual(["Ann"]);
    expect(v.list).toBe(v.list);
    expect(chats).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    expect(heard).toEqual([["inbox", "list"]]);
  });

  it("does not take a page that gives a name only sometimes: its names are learnt once", () => {
    const page = atOnce, some = (on: boolean): { a: number; b?: number } => (on ? { a: 1, b: 2 } : { a: 1 });
    // @ts-expect-error — `b` is not always there; the page must give undefined instead.
    expect(page("some", () => some(false))).toEqual({ a: 1 });
  });
});
