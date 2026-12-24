import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import type { DeskCtx, DeskUi } from "./vm/ctx";

// A click on the desktop works out the page it opens and no other (2026-12-25, the owner: "can do this" — every click had
// worked out all of them, over every customer). What it shows must be what working out every page at once would show.
const seen = vi.hoisted(() => ({ ctx: null as unknown, pages: [] as string[] }));
vi.mock("./vm/app", async original => {
  const m = await original<typeof import("./vm/app")>();
  return { ...m, deskVM: (ctx: DeskCtx) => { const pages: string[] = []; seen.ctx = ctx; seen.pages = pages; return m.deskVM(ctx, (page, readFor) => pages.push(`${page} for ${readFor}`)); } };
});

import CrmApp from "../CrmApp";
import DeskApp from "./DeskApp";
import { deskVMAtOnce } from "./vm/app";

const { deskVM } = await vi.importActual<typeof import("./vm/app")>("./vm/app");
class NoResize { observe() {} unobserve() {} disconnect() {} }
const none = () => {};
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); window.history.replaceState(null, "", "/?crmAs=boss"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); sessionStorage.clear(); localStorage.clear(); });

/** The desktop CRM on the demo's customers, as the Principal: every page is theirs to open. */
async function open() {
  const app = { greeting: "Good morning", subName: "", dateLine: "", bellUnread: false, notifCount: 0, go: none, openNotifications: none, openBell: none, signOut: none };
  const { container } = render(<CrmApp live={false} desk salesperson="You" onExit={none} deskApp={app} />);
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  const press = async (b: HTMLElement | null | undefined, what: string) => {
    if (!b) throw new Error(`nothing says ${what}`);
    await act(async () => { b.click(); });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    return [...new Set(seen.pages.map(p => p.split(" ")[0]))];
  };
  const say = (label: string) => [...container.querySelectorAll<HTMLElement>("button, a")].find(x => (x.textContent ?? "").trim().replace(/\d+\+?$/, "").trim() === label);
  return { page: (label: string) => press(say(label), label), chat: (i: number) => press(container.querySelectorAll<HTMLElement>("[data-inbox-row]")[i], "a chat") };
}

describe("a click on the desktop CRM", () => {
  it("works out the page it opens, and no other", async () => {
    const s = await open();
    // Overview, where it opens: Insight's head, and Ads performance's figures asked of Meta ahead.
    const at: Record<string, string[]> = { Insight: seen.pages.map(p => p.split(" ")[0]) };
    for (const label of ["Inbox", "Contacts", "Calendar", "Assignment", "Showrooms", "Forms", "Channels", "Settings", "Audit log", "Reports", "Closed deals"]) at[label] = await s.page(label);
    await s.page("Inbox");
    at["a chat"] = await s.chat(1);
    const chat = ["inbox", "chatMenu", "chatLog", "assignTo"], sheet = ["assign", "assignV2"];
    const may: Record<string, string[]> = {
      Insight: ["insight", "adsperf"], Inbox: chat, "a chat": chat, Contacts: ["people", "rail"], Calendar: ["calendar", "leaveCal"], Assignment: sheet, Showrooms: [...sheet, "showrooms"],
      Forms: [...sheet, "forms", "settings"], Settings: [...sheet, "settings"], Channels: ["channels"], "Audit log": ["audit"], Reports: ["reports", "assign", "assignV2"], "Closed deals": [],
    };
    for (const [label, pages] of Object.entries(at)) expect({ [label]: pages.filter(p => !may[label].includes(p)) }).toEqual({ [label]: [] });
    expect(at["a chat"]).toContain("inbox");
  }, 60_000); // a dozen pages of the real screen
});

/** The demo's CRM with what the demo leaves out: journeys, notes, a share, an invitation, a split, labels. */
function lived(d: CrmData): CrmData {
  const [a, b, c] = d.customers, tl = d.people.find(p => p.role === "tl")!, rs = d.people.find(p => p.role === "rs") ?? d.people[d.people.length - 1], boss = d.viewerId;
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  const ev = (id: number, kind: string, customerId: string, h: number, data: Record<string, unknown> = {}, actor: string | null = boss) => ({ id, kind, customerId, actor, owner: rs.id, data, at: ago(h) });
  return { ...d,
    events: [ev(1, "assigned", a.id, 30, { to: rs.id }), ev(2, "first_reply", a.id, 29, {}, rs.id), ev(3, "appt_booked", a.id, 20, { when: "Sat 2 pm", room: "Ampang" }, rs.id), ev(4, "moved", b.id, 10, { from: rs.id, to: tl.id }), ev(5, "shared", b.id, 8, { to: boss }, tl.id),
      ev(6, "won", c.id, 5, { amount: 3280 }, rs.id), ev(7, "lost", b.id, 4, { reason: "other", note: "Moved abroad" }, rs.id)] as unknown as CrmData["events"],
    notes: [{ id: "n1", customerId: a.id, by: boss, text: "Wants grey fabric", at: ago(3) }],
    shares: [{ customerId: a.id, staffId: tl.id, invitedBy: rs.id, joinedAt: ago(6) }] as unknown as CrmData["shares"],
    invites: [{ id: "i1", kind: "share", customerId: b.id, customerName: b.name, from: tl.id, to: boss, state: "pending", createdAt: ago(1), decidedAt: null }] as unknown as CrmData["invites"],
    labels: [{ id: "l1", name: "Hot", color: "#c00" }] as unknown as CrmData["labels"], customerLabels: { [a.id]: ["l1"] }, prefs: { [b.id]: { pinned: true, muted: true, hidden: false, blocked: false } } as unknown as CrmData["prefs"],
  };
}

/** The screen a view model draws, windows over it included; React numbers its ids afresh each time. */
function drawn(v: ReturnType<typeof deskVM>) {
  render(<DeskApp v={v} />);
  const html = document.body.innerHTML.replace(/[«:_]+r_?[0-9a-z]+[»:_]+/g, "id");
  cleanup();
  return html;
}
/** Where two screens part, or nothing. */
const apart = (a: string, b: string) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a === b ? "" : `${a.slice(Math.max(0, i - 80), i + 80)} | ${b.slice(Math.max(0, i - 80), i + 80)}`; };
/** Drawn as well as compared, one of each kind (a drawing takes a third of a second). */
const DRAWN = new Set(["Insight › overview", "Insight › a customer's info and log", "Inbox › its menu", "Contacts › its rail and a customer", "Calendar › a visit", "Assignment › an ad", "Settings › 3", "Reports › overview"]);
/** Values as they would be read: a function is only a function. */
const plain = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "function" ? "ƒ" : x instanceof Map ? [...x] : x instanceof Set ? [...x] : x === undefined ? "undefined" : x));

describe("what the desktop CRM shows", () => {
  it("is the same, page by page, as with every page worked out at once", async () => {
    await open();
    cleanup();
    const base = seen.ctx as DeskCtx, data = lived(base.data), [a, b] = data.customers, visit = data.visits[0], team = base.teams[0], month = { a: Date.now() - 20 * 86_400_000, b: Date.now() };
    const chat: Partial<DeskUi> = { tab: "inbox", pane: "docked", kind: "chat", chat: a.id }, over: Partial<DeskUi> = { pane: "overlay", chat: a.id };
    const states: [string, Partial<DeskUi>][] = [
      ...(["overview", "team", "ads", "upnext", "activity"] as const).map(t => [`Insight › ${t}`, { tab: "insight", insTab: t, insTeam: team.id }] as [string, Partial<DeskUi>]),
      ["Insight › its dates picked", { tab: "insight", insTab: "team", insPer: "custom", insRange: month, insPick: true }],
      ["Insight › Ads performance compared", { tab: "insight", insTab: "ads", apCmp: true, insCmpPick: true }],
      ["Insight › CRM alerts", { tab: "insight", pane: "overlay", kind: "alerts" }],
      ["Insight › the customers of a figure", { tab: "insight", pane: "overlay", kind: "clist", clist: "Leads" }], ["Insight › the visits of a figure", { tab: "insight", pane: "overlay", kind: "clist", clist: "Show-up" }],
      ["Insight › a chat from Leads by status", { tab: "insight", ...over, kind: "chat", clist: "st:New", fromList: true }],
      ["Insight › a team", { tab: "insight", pane: "overlay", kind: "team", team: team.id }], ["Insight › a team's person", { tab: "insight", pane: "overlay", kind: "team", team: team.id, person: team.people[0].id }],
      ["Insight › a chat from a team's person", { tab: "insight", ...over, kind: "chat", team: team.id, person: team.people[0].id, fromTeam: true }],
      ["Insight › a customer's info and log", { tab: "insight", pane: "overlay", kind: "info", infoId: a.id, infoAudit: true }], ["Insight › its columns", { tab: "insight", pane: "docked", kind: "metrics", mFor: "chart" }],
      ["Inbox", { tab: "inbox", pane: "empty" }], ["Inbox › picked", { tab: "inbox", pane: "empty", whoSel: [team.id], inbF: "Follow up", ibQ: "sofa" }],
      ["Inbox › a chat", chat], ["Inbox › its menu", { ...chat, menu: true }], ["Inbox › its log", { ...chat, ibCp: true }], ["Inbox › its label", { ...chat, labPop: { view: "labels", form: null } }],
      ...(["assign", "move", "share", "book", "note", "form", "info"] as const).map(kind => [`Inbox › ${kind}`, { ...chat, kind, infoId: kind === "info" ? b.id : null }] as [string, Partial<DeskUi>]),
      ["Contacts", { tab: "people" }], ["Contacts › its rail and a customer", { tab: "people", rail: true, ppSel: a.id }],
      ...(["month", "week", "day", "upcoming"] as const).map(calView => [`Calendar › ${calView}`, { tab: "calendar", calView }] as [string, Partial<DeskUi>]),
      ["Calendar › a visit", { tab: "calendar", pane: "docked", kind: "info", visit: visit?.id ?? null }], ["Calendar › Book a visit", { tab: "calendar", bookPick: true }],
      ["Ads Performance", { tab: "adsperf" }], ["Ads Performance › Export", { tab: "adsperf", apDlOpen: true }],
      ...[0, 1, 2, 3, 4].map(pick => [`Assignment › ${pick}`, { tab: "assignment", stage: "op", pick }] as [string, Partial<DeskUi>]),
      ["Assignment › an ad", { tab: "assignment", stage: "op", pick: 0, ad: a.adId }], ["Assignment › an ad's figures", { tab: "assignment", stage: "op", pick: 0, ad: a.adId, adPane: "perf" }],
      ["Assignment › Add ad", { tab: "assignment", stage: "op", pick: 0, addAdOpen: true }], ["Settings › Add ad left open", { tab: "settings", stage: "op", pick: 0, addAdOpen: true }], ["Assignment › its menu", { tab: "assignment", stage: "menu" }],
      ...(["rooms", "types", "keys"] as const).map(srPage => [`Showrooms › ${srPage}`, { tab: "showrooms", stage: "op", srPage }] as [string, Partial<DeskUi>]),
      ["Forms", { tab: "forms", stage: "op" }], ["Channels", { tab: "channels" }], ...[0, 1, 2, 3].map(pick => [`Settings › ${pick}`, { tab: "settings", stage: "op", pick }] as [string, Partial<DeskUi>]),
      ["Settings › a template", { tab: "settings", stage: "op", pick: 2, cltEdit: data.templates?.[0].id ?? null }], ["Audit log", { tab: "auditlog" }],
      ...(["overview", "ads", "appt"] as const).map(rpCat => [`Reports › ${rpCat}`, { tab: "reports", rpCat }] as [string, Partial<DeskUi>]),
      ["Workspace", { tab: "workspace" }], ["Team activity", { tab: "activity" }], ["Closed deals", { tab: "deals" }],
      ["a toast with Undo", { tab: "inbox", pane: "empty", toast: "Sent Ann to Ben", undo: { kind: "send", customerId: a.id, prev: null, until: Date.now() + 30_000 } }],
    ];
    for (const [what, ui] of states) {
      const ctx: DeskCtx = { ...base, data, ui: { ...base.ui, collapsed: false, ...ui } }, one = deskVM(ctx), all = deskVMAtOnce(ctx);
      if (DRAWN.has(what)) expect({ [what]: apart(drawn(one), drawn(all)) }).toEqual({ [what]: "" });
      expect(Object.keys(one).sort()).toEqual(Object.keys(all).sort());
      const differ = Object.keys(all).filter(k => plain(one[k as keyof typeof one]) !== plain(all[k as keyof typeof all]));
      expect({ [what]: differ }).toEqual({ [what]: [] });
    }
  }, 60_000);
});
