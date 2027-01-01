import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CrmApp from "./CrmApp";
import { changeWords } from "./shared/ir-insight";
import { IrSimple } from "./shared/ir-simple";
import { salesMonths } from "./shared/insight-overview";
import type { CrmOrder } from "@/lib/member/crm-orders";
vi.setConfig({ testTimeout: 20_000 });

// IR's simpler phone CRM (2026-12-27, shared/ir-simple.ts): fewer figures at once, every one and every action still
// reachable. Only inside IrSimple (IR's view); without it the screens are the ones every other test here draws.
vi.mock("@/app/(member)/member/crm-actions", () => ({ fetchAdInsights: vi.fn(), fetchAdDaily: vi.fn() }));
class NoResize { observe() {} unobserve() {} disconnect() {} }
// Mid-month: the demo's visits are laid around today, and on the 1st "this month" holds none of them (2027-01-01).
beforeEach(() => { vi.setSystemTime(new Date("2026-12-27T04:00:00Z")); vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });
async function tap(el: Element | null | undefined) { expect(el).toBeTruthy(); fireEvent.click(el!); await act(async () => {}); }
async function open(as = "boss", chat?: string) {
  window.history.replaceState({}, "", `/member/preview${as ? `?crmAs=${as}` : ""}`);
  render(<IrSimple.Provider value><CrmApp live={false} salesperson="You" onExit={() => {}} open={chat ? { chat } : null} /></IrSimple.Provider>);
  await act(async () => {});
}
const btn = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: string) => within(document.querySelector<HTMLElement>("[data-ir-bar]")!).getByRole("button", { name: new RegExp(name) });

describe("Insight", () => {
  it("keeps the five sides, the period, the comparison, the brand and the house", async () => {
    await open();
    for (const n of ["Overview", "Team performance", "Ads performance", "Up next", "Team activity"]) expect(screen.getAllByRole("button", { name: n }).length).toBeGreaterThan(0);
    expect(btn("Back to Revenue app")).toBeTruthy();
    expect(btn(/^Period: /)).toBeTruthy();
    expect(btn(/Change the comparison$/)).toBeTruthy();
    await tap(btn("Brand: All brands"));
    await tap(btn("The Conts"));
    expect(btn("Brand: The Conts")).toBeTruthy();
  });
  it("All figures has every figure and the fee; the fee is typed in place; its Back closes it", async () => {
    await open();
    await tap(btn(/all figures/i));
    const page = within(screen.getByRole("dialog", { name: "All figures" }));
    for (const n of ["Total sales", "Average order", "ROAS", "Leads", "Appointments", "Showed up", "Won", "Average reply", "Conversion", "Ads spend", "Marketing fee", "Total cost", "Cost per lead"]) expect(page.getByText(n)).toBeTruthy();
    expect(page.getByRole("button", { name: /Change the comparison$/ })).toBeTruthy();
    await tap(page.getByRole("button", { name: /^Marketing fee .*change$/ }));
    expect(page.getByRole("textbox", { name: "Marketing fee a brand a month" })).toBeTruthy();
    await tap(page.getByRole("button", { name: "Back to Insight" }));
    expect(screen.queryByRole("dialog", { name: "All figures" })).toBeNull();
  });
  it("an ad opens its spend, per lead, lists, replies and teams; a team its reply, appointments and people", async () => {
    await open();
    await tap(document.querySelector("[data-ov-ads] button[aria-expanded]"));
    const ads = within(document.querySelector<HTMLElement>("[data-ov-ads]")!);
    for (const n of ["Spend", "Cost per lead", "Appointments", "Teams"]) expect(ads.getByText(n)).toBeTruthy();
    expect(document.querySelector("[data-ov-replies]")).not.toBeNull();
    await tap(document.querySelector("[data-ov-team] button[aria-expanded]"));
    expect(within(document.querySelector<HTMLElement>("[data-ov-team]")!).getByText("Average reply")).toBeTruthy();
  });
  it("the ads and the teams list their appointments between the leads and the won, as the row says opened", async () => {
    await open();
    for (const part of ["[data-ov-ads]", "[data-ov-team]"]) {
      const box = document.querySelector<HTMLElement>(part)!;
      expect([...box.querySelector("h2")!.parentElement!.children].slice(1).map(x => x.textContent)).toEqual(["Leads", "Appt", "Won"]);
      const row = [...box.querySelectorAll("button[aria-expanded]")].find(b => b.children[2].textContent !== "0")!;
      expect(row).toBeTruthy();
      const appt = row.children[2].textContent!;
      await tap(row);
      expect(within(box).getByText("Appointments").parentElement!.textContent).toMatch(new RegExp("^Appointments" + appt + "(?!\\d)"));
    }
  });
  it("Ads performance keeps its filters, figures, fee, chart, and each ad's figures and lists", async () => {
    await open();
    await tap(screen.getAllByRole("button", { name: "Ads performance" })[0]);
    const page = document.querySelector<HTMLElement>("[data-ir-ads]")!, q = within(page);
    await tap(q.getByRole("button", { name: /^Period: / }));
    for (const n of ["Today", "Custom…"]) expect(q.getByRole("button", { name: n })).toBeTruthy();
    await tap(q.getByRole("button", { name: /^Source: / }));
    expect(q.queryByRole("group", { name: "Period" })).toBeNull();
    expect(within(q.getByRole("group", { name: "Source" })).getAllByRole("button").length).toBeGreaterThan(1);
    await tap(q.getByRole("button", { name: /^Status: / }));
    await tap(within(q.getByRole("group", { name: "Status" })).getAllByRole("button")[0]);
    // The figure tapped becomes the large one, and the ads' column.
    const list = page.querySelector<HTMLElement>("[data-ads-list]")!, col = () => list.firstElementChild!.lastElementChild!.textContent;
    expect(col()).toBe("Leads");
    await tap(q.getByRole("button", { name: /^Appt rate .*show it large$/ }));
    expect(col()).toBe("Appt rate");
    // Figures: four at most, one at least; the fee beside them.
    await tap(q.getByRole("button", { name: "Change figures and fee" }));
    const sheet = within(q.getByRole("dialog", { name: "Figures" }));
    expect(sheet.getByRole("button", { name: /^Marketing fee/ })).toBeTruthy();
    expect(sheet.getByText("4 of 4")).toBeTruthy();
    expect(sheet.getByText("4 at most. Take one off to add another.")).toBeTruthy();
    expect(sheet.getAllByRole("button", { pressed: false }).every(b => (b as HTMLButtonElement).disabled)).toBe(true);
    for (let i = 0; i < 3; i++) await tap(sheet.getAllByRole("button", { pressed: true }).find(b => !/^Leads/.test(b.textContent!)));
    expect(sheet.getByText("1 of 4")).toBeTruthy();
    expect((sheet.getByRole("button", { pressed: true }) as HTMLButtonElement).disabled).toBe(true);
    await tap(sheet.getByRole("button", { name: "Close" }));
    expect(col()).toBe("Leads");
    // An ad opened: every figure, its lists, the ad itself.
    await tap(within(list).getAllByRole("button", { expanded: false })[0]);
    for (const n of ["Appts", "Showed up", "Won", "Spend", "Per lead"]) expect(within(list).getAllByText(n).length).toBeGreaterThan(0);
    expect(within(list).getByRole("link", { name: "View ad" })).toBeTruthy();
    await tap(within(list).getAllByRole("button", { name: /^Leads/ })[0]);
    expect(screen.getAllByText(/^Leads · /).length).toBeGreaterThan(0);
  });
  it("the sales by month: whole months, a stopped order out, none before the first order", () => {
    const o = (date: string, total: number, stopped: string | null = null) => ({ date, total, stopped, holders: [{ id: "a", name: "A", part: 1 }] }) as unknown as CrmOrder;
    const m = salesMonths([o("2026-10-31", 100), o("2026-11-01", 50), o("2026-11-30", 25), o("2026-12-02", 7), o("2026-12-03", 9, "Cancelled")], new Date(2026, 11, 31).getTime(), new Date(2026, 11, 27));
    expect(m.map(x => [x.label, x.sales, x.running])).toEqual([["Oct", 100, false], ["Nov", 75, false], ["Dec", 7, true]]);
    expect(salesMonths([], Date.now(), new Date())).toEqual([]);
  });
  it("a change is said in words, and a cost or a wait the right way round", () => {
    expect(changeWords({ label: "Leads", d: "+12%" })).toBe("12% more");
    expect(changeWords({ label: "Per lead", d: "−6%" })).toBe("6% less");
    expect(changeWords({ label: "Avg. reply", d: "−1 h 5 min" })).toBe("1 h 5 min faster");
    expect(changeWords({ label: "Appt rate", d: "+3 pts" })).toBe("3 points higher");
    expect(changeWords({ label: "Leads", d: "—" })).toBe("");
  });
});

describe("the Inboxes", () => {
  it("Team: search, contacts, notifications, Mine, and one Filter for people and status with its tags and count", async () => {
    await open();
    await tap(tab("Inbox"));
    for (const n of ["Contacts", /^Notifications/, "Search"]) expect(btn(n)).toBeTruthy();
    await tap(btn("Filter by people or status"));
    const sheet = within(screen.getByRole("dialog", { name: "Filter chats" }));
    expect(sheet.getByText("People")).toBeTruthy();
    expect(sheet.getByText("Status")).toBeTruthy();
    await tap(sheet.getAllByRole("button").find(b => /^Won\d+$/.test(b.textContent ?? "")));
    await tap(sheet.getByRole("button", { name: /^Show \d+ chat/ }));
    expect(btn("Remove Won")).toBeTruthy();
    expect(screen.getByText(/^of \d+$/)).toBeTruthy();
    await tap(btn("Clear all"));
    expect(screen.queryByRole("button", { name: "Remove Won" })).toBeNull();
    await tap(btn("Team · switch to Mine"));
    expect(btn("Mine · switch to Team")).toBeTruthy();
  });
  it("Mine: the ad filter, the status words, and each row's swipe actions", async () => {
    await open("");
    expect(btn(/^Ads: /)).toBeTruthy();
    for (const n of [/^All ?\d/, /^Unread ?\d/, /^New ?\d/]) expect(btn(n)).toBeTruthy();
    const row = document.querySelector<HTMLElement>("[data-ir-row]")!;
    for (const n of ["Read", "Pin", "More"]) expect(row.textContent).toContain(n);
    expect(document.querySelector("[data-ir-slide]")!.getAttribute("style")).toContain("translateX(0px)");
  });
});

describe("the chat", () => {
  it("+ holds Camera and Emoji beside the four tiles; the mic becomes Send", async () => {
    await open("", "l3");
    const c = document.querySelector<HTMLElement>("[data-composer]")!;
    for (const t of ["Sticker", "Attach", "Camera"]) expect(c.querySelector(`[title="${t}"]`)).toBeNull();
    expect(c.querySelector('[title="Voice note"]')).not.toBeNull();
    await tap(c.querySelector('[title="Add"]'));
    for (const t of ["Camera", "Emoji", "Photos", "Document", "Quick replies", "Auto replies"]) expect(c.querySelector("[data-attach]")!.textContent).toContain(t);
    await tap([...c.querySelectorAll("[data-attach] span")].find(e => e.textContent === "Emoji"));
    expect(c.querySelector("[data-panel]")).not.toBeNull();
    fireEvent.change(c.querySelector("textarea")!, { target: { value: "Hi" } });
    await act(async () => {});
    expect(c.querySelector('[title="Send"]')).not.toBeNull();
  });
});

// The other four pages ("四页都做", 2026-12-27; shared/ir-pages.tsx).
describe("Assignment, Calendar, Profile and Mine's Insight", () => {
  it("Assignment keeps its tabs, an ad opens its editor, a team its people and their switch, Save and Cancel", async () => {
    await open();
    await tap(tab("Assignment"));
    const tabs = document.querySelector<HTMLElement>("[data-assign-tabs]")!;
    for (const t of ["Ads to teams", "Active", "Full time", "Work type", "Leave"]) expect(tabs.textContent).toContain(t);
    const pick = (t: string) => tap([...tabs.children].find(e => e.textContent === t));
    await pick("Active");
    await tap(screen.getAllByRole("button", { expanded: false }).find(b => /active/.test(b.textContent ?? "")));
    const person = screen.getAllByRole("button", { pressed: true })[0];
    await tap(person);
    expect(screen.getByText("Locked · no new leads")).toBeTruthy();
    await tap(btn("Cancel"));
    expect(screen.queryByText("Locked · no new leads")).toBeNull();
    await pick("Leave");
    expect(screen.getAllByText("No lead days").length).toBeGreaterThan(0);
  });
  it("Team's Calendar keeps the months, both layers and +", async () => {
    await open();
    await tap(tab("Calendar"));
    expect(document.querySelector("[data-cal-month]")).not.toBeNull();
    for (const n of [/Appointments/, /^Leave/]) expect(btn(n)).toBeTruthy();
    expect(document.querySelector("[data-cal-day]")).not.toBeNull();
  });
  it("Team's Profile keeps View as, every row and the house", async () => {
    await open();
    await tap(tab("Profile"));
    for (const n of [/^View as a team member/, /^Notifications/, /^Showrooms/, /^Cold lead templates/, /^Ads Performance/, /^Closed deals/, "Back to Revenue app"]) expect(btn(n)).toBeTruthy();
    await tap(btn(/^Closed deals/));
    expect(document.querySelector("[data-ir-profile]")).toBeNull();
  });
  it("Mine's Calendar keeps Month, Week, Day, Today, both arrows, Book appt and every visit's buttons", async () => {
    // Mid-month: the preview's visits stand days from today, and the last days of a month put the next ones in another.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T10:00:00+08:00") });
    await open("");
    await tap(tab("Calendar"));
    for (const n of ["Month", "Week", "Day", "Today", "Previous month", "Next month", "Book appt"]) expect(btn(n)).toBeTruthy();
    const visits = within(document.querySelector<HTMLElement>("[data-ir-visits]")!);
    for (const n of ["Change", "No show", "Show up", "Send reminder"]) expect(visits.getAllByRole("button", { name: n }).length).toBeGreaterThan(0);
    expect(visits.queryByText(/[A-Z]{3} \d+ [A-Z]{3}/)).toBeNull();
    await tap(btn("Week"));
    expect(screen.queryByRole("button", { name: "Next month" })).toBeNull();
  });
  it("Mine's Insight keeps its periods, lists, rates and statuses; a status opens the Inbox", async () => {
    await open("");
    await tap(tab("Insight"));
    for (const n of ["Month", "Week", "Day", "Range", /^Leads ?\d/, /^Appointments ?\d/, /^Upcoming ?\d/]) expect(btn(n)).toBeTruthy();
    for (const n of ["Average reply", "Leads by status"]) expect(screen.getByText(n)).toBeTruthy();
    await tap(btn(/^Follow up ?\d/));
    expect(document.querySelector("[data-ir-row]")).not.toBeNull();
  });
  it("Mine's Profile keeps its four rows and the house", async () => {
    await open("");
    await tap(tab("Profile"));
    for (const n of [/^Notifications/, /^Auto-reply/, /^Quick replies/, /^Closed deals/, "Back to Revenue app"]) expect(btn(n)).toBeTruthy();
  });
});

describe("Work type and an ad's split", () => {
  const TABS = () => document.querySelector<HTMLElement>("[data-ir-worktype] [data-assign-tabs]") ?? document.querySelector<HTMLElement>("[data-assign-tabs]")!;
  const pick = (t: string) => tap([...TABS().children].find(e => e.textContent === t));
  const val = (el: HTMLElement, value: string) => act(async () => { fireEvent.change(el, { target: { value } }); });
  it("Work type stands as a tab: a switch waits for Save, Cancel drops it, another tab leaves", async () => {
    await open();
    await tap(tab("Assignment"));
    await pick("Work type");
    const page = () => document.querySelector<HTMLElement>("[data-ir-worktype]");
    expect(page()).not.toBeNull();
    expect((btn("Save") as HTMLButtonElement).disabled).toBe(true);
    await tap(within(page()!).getAllByRole("button", { expanded: false })[0]);
    const person = page()!.querySelector<HTMLElement>("[aria-pressed]")!, was = person.getAttribute("aria-pressed");
    await tap(person);
    expect(page()!.querySelector("[aria-pressed]")!.getAttribute("aria-pressed")).not.toBe(was);
    expect(btn("Save 1 change")).toBeTruthy();
    await tap(btn("Cancel"));
    expect(page()!.querySelector("[aria-pressed]")!.getAttribute("aria-pressed")).toBe(was);
    for (const t of ["Leave", "Work type", "Full time", "Work type", "Ads to teams"]) { await pick(t); expect(!!page()).toBe(t === "Work type"); }
  });
  it("an ad's split keeps its name, both ways, each team's share, inside modes, Adjust split, Save and Save to all", async () => {
    await open();
    await tap(tab("Assignment"));
    await tap(screen.getByText("Akemi Mattress · October Fair", { exact: true }));
    const page = document.querySelector<HTMLElement>("[data-ir-split]")!, q = within(page);
    expect(page.querySelector("[data-scroll-keep]")).not.toBeNull();
    expect(q.getByLabelText("Ad name")).toBeTruthy();
    for (const n of ["Back to Assignment", "Evenly", "By team", "Cancel", "Save", "Save and apply to all"]) expect(q.getByRole("button", { name: n })).toBeTruthy();
    await tap(q.getByRole("button", { name: "Evenly" }));
    expect(q.getByText("people share equally")).toBeTruthy();
    const chosen = (n: string) => q.getAllByRole("button", { name: n })[0].getAttribute("aria-pressed");
    expect([chosen("Evenly"), chosen("By team")]).toEqual(["true", "false"]);
    await tap(q.getByRole("button", { name: "By team" }));
    const boxes = q.getAllByRole("textbox", { name: / share$/ }), sliders = q.getAllByRole("slider");
    expect(sliders.length).toBe(boxes.length);
    const save = (n: string) => q.getByRole("button", { name: n }) as HTMLButtonElement;
    // A share typed: the other teams make up the rest, as before.
    await val(boxes[1], "70");
    expect(q.getAllByRole("textbox", { name: / share$/ }).reduce((n, b) => n + Number((b as HTMLInputElement).value), 0)).toBe(100);
    expect(save("Save").disabled).toBe(false);
    await tap(q.getAllByRole("button", { expanded: false })[1]);
    for (const n of ["By %", "By max"]) expect(q.getAllByRole("button", { name: n }).length).toBe(1);
    // By max with nobody's maximum: the reason, and nothing can be saved.
    await tap(q.getByRole("button", { name: "By max" }));
    expect(q.getByRole("status").textContent).toMatch(/needs a maximum/);
    for (const n of ["Save", "Save and apply to all"]) expect(save(n).disabled).toBe(true);
    await tap(q.getByRole("button", { name: "By %" }));
    await tap(q.getByRole("button", { name: "Adjust split" }));
    const sheet = within(q.getByRole("dialog", { name: /^Adjust split/ }));
    const first = sheet.getAllByRole("textbox")[0];
    await val(first, "40.5");
    expect((sheet.getAllByRole("textbox")[0] as HTMLInputElement).value).toBe("40.5");
    expect(sheet.getByText("100%")).toBeTruthy();
    await tap(sheet.getByRole("button", { name: "Apply" }));
    expect(q.queryByRole("dialog")).toBeNull();
    expect(q.getByText("40.5%")).toBeTruthy();
    await tap(q.getByRole("button", { name: "Save and apply to all" }));
    expect(screen.getByRole("dialog", { name: "Save and apply to all" })).toBeTruthy();
    await tap(btn("Close"));
    await tap(q.getByRole("button", { name: "Cancel" }));
    expect(document.querySelector("[data-ir-split]")).toBeNull();
  });
  it("without IR's view both pages are the first drawing", async () => {
    window.history.replaceState({}, "", "/member/preview?crmAs=boss");
    render(<CrmApp live={false} salesperson="You" onExit={() => {}} />);
    await act(async () => {});
    await tap(screen.getAllByText("Assignment", { exact: true }).find(e => e.closest("nav")));
    await tap(screen.getByText("Akemi Mattress · October Fair", { exact: true }));
    expect(screen.getByText("Split leads")).toBeTruthy();
    expect(document.querySelector("[data-ir-split]")).toBeNull();
    await tap(screen.getAllByText("Cancel")[0]);
    await pick("Work type");
    expect(screen.getByText("Member work type")).toBeTruthy();
    expect(document.querySelector("[data-ir-worktype]")).toBeNull();
  });
});
