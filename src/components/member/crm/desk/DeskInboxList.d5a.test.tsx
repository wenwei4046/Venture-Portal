// v4 D5a (notes/24): the Inbox's list head — Search + Brand, People / Status each opening its own picker (several at once,
// "Show N chats"), the picked ones as tags, "N chats of M"; each row the same three lines.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DeskInboxList4a } from "./Desk4a";
import type { InboxFilterBits } from "./DeskMenuChip";

const filter = (over: Partial<InboxFilterBits> = {}): InboxFilterBits => ({
  peopleN: 0, statusN: 0, who: [], st: [],
  teams: [{ key: "t1", val: "team:t1", label: "Team Cyrus", dot: "red", n: 5, people: [{ id: "p1", label: "Cyrus Lim", n: 3 }, { id: "p2", label: "Amanda Koh", n: 2 }] }],
  statuses: [{ label: "Attention", dot: "orange", n: 2, hot: true }, { label: "Follow up", dot: "brown", n: 4, hot: false }],
  chips: [], shownN: 9, totalN: 9, count: (w, s) => 9 - w.length - s.length, apply: vi.fn(), clear: vi.fn(), ...over,
});
const row = { id: "c1", name: "Rajesh Kumar", ini: "RK", avBg: "x", avFg: "y", ch: "whatsapp" as const, ad: "Sofa Raya Sale", msg: "Photo", time: "Thu", unread: "3", dot: false, hot: true,
  owner: "Cyrus Lim", ownerDot: "brown", pinned: false, muted: false, sel: false, open: vi.fn(), tags: [{ t: "VIP", c: "brown" }],
  wait: { text: "9 h", icon: "triangle-alert" as const, color: "red" }, visit: "", cold: false, blocked: false };
/** The list's data: `find` answers the rows whose message holds the text, as vm/inbox.ts does. */
const list = (f: InboxFilterBits = filter(), rows = [row], q = "") => ({ q, keepQ: vi.fn(), filter: f, rows,
  find: vi.fn((t: string) => { const r = rows.filter(x => x.msg.toLowerCase().includes(t.toLowerCase())); return { filter: { ...f, shownN: r.length }, rows: r }; }) });
const brandOpts = [{ label: "All", title: "All brands", n: 0, on: true, pick: vi.fn() }, { label: "The Conts", title: "The Conts", n: 2, on: false, pick: vi.fn() }];

describe("the Inbox's list (D5a)", () => {
  // 2026-11-11 (the owner: People and Status filtered separately): each button opens its own picker, and applying one
  // keeps what the other has applied.
  it("People opens the people picker alone and keeps the statuses applied", () => {
    const f = filter({ st: ["Attention"], statusN: 1 });
    render(<DeskInboxList4a v={{ brandOpts, list4: list(f) }} />);
    fireEvent.click(screen.getByRole("button", { name: /^People/ }));
    const dlg = screen.getByRole("dialog", { name: "Filter by people" });
    expect(within(dlg).queryByRole("button", { name: /Follow up/ })).toBeNull();
    fireEvent.click(within(dlg).getByRole("button", { name: /Team Cyrus/ }));
    // The team's people show under it once it is picked; a person narrows it to them.
    fireEvent.click(within(dlg).getByRole("button", { name: /Amanda Koh/ }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Show 7 chats" }));
    expect(f.apply).toHaveBeenCalledWith(["p2"], ["Attention"]);
  });
  it("Status opens the status picker alone; its Clear clears the statuses only", () => {
    const f = filter({ who: ["p1"], st: ["Attention"], peopleN: 1, statusN: 1 });
    render(<DeskInboxList4a v={{ brandOpts, list4: list(f) }} />);
    fireEvent.click(screen.getByRole("button", { name: /^Status/ }));
    const dlg = screen.getByRole("dialog", { name: "Filter by status" });
    expect(within(dlg).queryByRole("button", { name: /Team Cyrus/ })).toBeNull();
    fireEvent.click(within(dlg).getByRole("button", { name: "Clear" }));
    fireEvent.click(within(dlg).getByRole("button", { name: /Follow up/ }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Show 7 chats" }));
    expect(f.apply).toHaveBeenCalledWith(["p1"], ["Follow up"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  // 2026-11-16 (the owner: People split into team + person rows): each team is a row, its people one per row under it.
  it("People lists each team as a row with its people under it; a team row picks the whole team", () => {
    const f = filter();
    render(<DeskInboxList4a v={{ brandOpts, list4: list(f) }} />);
    fireEvent.click(screen.getByRole("button", { name: /^People/ }));
    const dlg = screen.getByRole("dialog", { name: "Filter by people" });
    const grp = within(dlg).getByRole("group", { name: "Team Cyrus" });
    // The members show before anything is picked, one row each, after the team's own row.
    expect(within(grp).getAllByRole("button").map(b => b.textContent)).toEqual(["Team Cyrus5", "Cyrus Lim3", "Amanda Koh2"]);
    fireEvent.click(within(grp).getByRole("button", { name: /Team Cyrus/ }));
    // A picked team ticks its people too.
    expect(within(grp).getByRole("button", { name: /Amanda Koh/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(dlg).getByRole("button", { name: "Show 8 chats" }));
    expect(f.apply).toHaveBeenCalledWith(["team:t1"], []);
  });
  it("Status offers Unread", () => {
    const f = filter({ statuses: [{ label: "Unread", dot: "rust", n: 3, hot: true }, ...filter().statuses] });
    render(<DeskInboxList4a v={{ brandOpts, list4: list(f) }} />);
    fireEvent.click(screen.getByRole("button", { name: /^Status/ }));
    const dlg = screen.getByRole("dialog", { name: "Filter by status" });
    fireEvent.click(within(dlg).getByRole("button", { name: /Unread/ }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Show 8 chats" }));
    expect(f.apply).toHaveBeenCalledWith([], ["Unread"]);
  });
  it("Brand is a menu beside Search; the row has the wait, owner · ad, the message and unread", () => {
    render(<DeskInboxList4a v={{ brandOpts, list4: list(filter({ chips: [{ key: "st:Follow up", label: "Follow up", dot: "x", round: false, remove: vi.fn() }], statusN: 1, shownN: 3 })) }} />);
    fireEvent.click(screen.getByRole("button", { name: "Brand: All brands" }));
    fireEvent.click(screen.getByRole("option", { name: /The Conts/ }));
    expect(brandOpts[1].pick).toHaveBeenCalled();
    expect(screen.getByText("9 h")).toBeTruthy();
    expect(screen.getByText("Cyrus Lim")).toBeTruthy();
    expect(screen.getByText("Sofa Raya Sale")).toBeTruthy();
    expect(screen.getByText("VIP")).toBeTruthy();
    expect(screen.getByText("3 chats")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Follow up" })).toBeTruthy();
  });
  // 2026-12-25 (the owner: "show chat 本身还是 lock 在下面，要不然我在上面点了 lawrence，然后还要滑到下面按 show chat").
  it.each([["People", "Filter by people", "people", "Amanda Koh"], ["Status", "Filter by status", "status", "Follow up"]])("%s: only the list scrolls — the title, Clear, Cancel and Show N chats stand still", (button, dialog, sec, pick) => {
    render(<DeskInboxList4a v={{ brandOpts, list4: list() }} />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${button}`) }));
    const dlg = screen.getByRole("dialog", { name: dialog }), scroller = dlg.querySelector<HTMLElement>(`[data-ib-sec="${sec}"]`)!;
    expect(dlg.style.overflow).toBe("hidden");
    expect([scroller.style.overflow, scroller.style.minHeight]).toEqual(["auto", "0"]);
    expect(within(scroller).getByRole("button", { name: new RegExp(pick) })).toBeTruthy();
    for (const name of [/^Clear$/, /^Cancel$/, /^Show 9 chats$/]) {
      const b = within(dlg).getByRole("button", { name });
      expect(scroller.contains(b)).toBe(false);
      expect(b.parentElement!.style.flexShrink).toBe("0");
    }
  });
});

// 2026-12-25 (the owner: "不单单要能够 search 名字，另外还要能够 search 聊天的内容"): it did read the chat, but every letter went
// through the screen and drew every page of the desktop again — half a second a letter on production.
describe("the Inbox's search", () => {
  const other = { ...row, id: "c2", name: "Ruxin", msg: "Could you provide a revised quotation" };
  const names = () => [...document.querySelectorAll("[data-inbox-row]")].map(r => r.textContent!.match(/Rajesh Kumar|Ruxin/)![0]);
  it("says it reads messages, and answers each letter by itself — the screen is not told", () => {
    const L = list(filter(), [row, other]);
    render(<DeskInboxList4a v={{ brandOpts, list4: L }} />);
    const box = screen.getByLabelText("Search chats") as HTMLInputElement;
    expect(box.placeholder).toBe("Search name or message");
    expect(names()).toEqual(["Rajesh Kumar", "Ruxin"]);
    for (const t of ["c", "co", "could you provide"]) fireEvent.change(box, { target: { value: t } });
    expect(box.value).toBe("could you provide");
    expect(names()).toEqual(["Ruxin"]);
    expect(screen.getByText("1 chat")).toBeTruthy();
    expect(L.keepQ).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "" } });
    expect(names()).toEqual(["Rajesh Kumar", "Ruxin"]);
  });
  it("new messages arriving keep what is typed; leaving for another page hands it over once, so coming back finds it", () => {
    const L = list(filter(), [row, other]);
    const { rerender, unmount } = render(<DeskInboxList4a v={{ brandOpts, list4: L }} />);
    fireEvent.change(screen.getByLabelText("Search chats"), { target: { value: "revised" } });
    const next = list(filter(), [row, other]);
    rerender(<DeskInboxList4a v={{ brandOpts, list4: next }} />);
    expect((screen.getByLabelText("Search chats") as HTMLInputElement).value).toBe("revised");
    expect(names()).toEqual(["Ruxin"]);
    unmount();
    expect(next.keepQ).toHaveBeenCalledExactlyOnceWith("revised");
    const back = render(<DeskInboxList4a v={{ brandOpts, list4: list(filter(), [other], "revised") }} />);
    expect((screen.getByLabelText("Search chats") as HTMLInputElement).value).toBe("revised");
    back.unmount();
  });
  it("nothing typed, nothing handed over", () => {
    const L = list();
    render(<DeskInboxList4a v={{ brandOpts, list4: L }} />).unmount();
    expect(L.keepQ).not.toHaveBeenCalled();
  });
});
