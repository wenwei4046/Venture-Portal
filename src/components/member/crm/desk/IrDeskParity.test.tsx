import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrmData, CrmPerson } from "@/lib/member/crm-data";
import { DEFAULT_CRM_SETTINGS } from "@/lib/member/crm-data";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { teamsOf } from "../panel/vm/common";
import { IrSimple } from "../shared/ir-simple";
import { peopleBook } from "../shared/people-book";
import { activityVM, type ActivityUi, type AssignedRow } from "../shared/team-activity";
import { DEMO_ADS, demoBook } from "../shared/up-next-demo";
import { DeskReports } from "./DeskReports";
import { DeskTeamActivityView } from "./DeskTeamActivity";
import { DeskUpNext } from "./DeskUpNext";
import { initialDeskUi, type DeskCtx, type DeskUi } from "./vm/ctx";
import { reportsVM } from "./vm/reports-page";

// IR's Team activity, Up next and Reports are drawn again in place (2026-12-27, "功能不减"): each page is drawn both ways from the
// same data, and every control and every word of the first drawing must be in IR's.
afterEach(cleanup);
const CTL = 'button,[role="button"],[role="tab"],[role="combobox"],a,input,select';
const read = () => {
  const words: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode.textContent!.trim(); if (t) words.push(t); }
  return { words: words.sort(), controls: document.querySelectorAll(CTL).length };
};
const both = (x: ReactNode, open: () => void = () => {}) => [false, true].map(on => {
  cleanup(); render(<IrSimple.Provider value={on}>{x}</IrSimple.Provider>); open(); return read();
});
const lost = (a: string[], b: string[]) => { const left = [...b]; return a.filter(x => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; }); };

const P = (id: string, name: string, uplineId: string | null, role: CrmPerson["role"] = "rs"): CrmPerson => ({ id, name, role, uplineId, fullTime: true, login: true });
const people = [P("tl", "Stanley", null, "tl"), P("p0", "Aina", "tl"), P("p1", "Bala", "tl")];
const customers = [["c0", "Grace Lee"], ["c1", "Tan Wei Ming"], ["c2", "Nurul Huda"]].map(([id, name]) => ({ id, name, channel: "whatsapp", messages: [], status: "new", createdAt: "2026-11-06T00:00:00Z", adId: null, ad: "" }));
const rows: AssignedRow[] = [["c0", "p0"], ["c1", "p0"], ["c2", "p1"]].map(([contact_id, to]) => ({ contact_id, actor: null, data: { to }, at: "2026-11-06T00:40:00Z" }));
const d = { people, customers, visits: [], events: [], leaves: [], ftRules: [], lockedStaff: [], settings: DEFAULT_CRM_SETTINGS, can: { viewAll: true, editAll: true, editOwn: true, manage: true } } as unknown as CrmData;
function Activity() {
  const [ui, setUi] = useState<ActivityUi>({ team: "all", who: null, menu: false, per: "Today", from: "2026-11-01", to: "2026-11-06", open: {}, lead: null, sort: null, pMenu: false, pOpen: {}, pLead: null });
  const v = activityVM({ data: d, book: peopleBook(d, [{ id: "tl", name: "Team Stanley", tl: people[0], people: people.slice(1) }], []), rows, now: new Date("2026-11-06T10:00:00+08:00"), ui,
    set: p => setUi(u => ({ ...u, ...(typeof p === "function" ? p(u) : p) })), nameOf: id => people.find(p => p.id === id)?.name ?? "", roleOf: () => "", openChat: () => {} });
  return <DeskTeamActivityView v={v} />;
}

const data = { ...crmDemoData("a1"), viewerId: "a1" } as CrmData, now = new Date();
function reports(ui: Partial<DeskUi>) {
  const ctx = { data, me: data.people.find(p => p.id === data.viewerId), now, live: true, set: vi.fn(), patch: vi.fn(), deskAct: { saveUiPref: vi.fn() }, act: {}, nameOf: (id: string) => data.people.find(p => p.id === id)?.name ?? "",
    ui: { ...initialDeskUi(), tab: "reports", rpPer: "custom", rpRange: { a: new Date(2020, 0, 1).getTime(), b: now.getTime() }, ...ui }, teams: teamsOf(data), directors: [], W: 1440, H: 900, slotCounts: {} } as unknown as DeskCtx;
  return <DeskReports r={reportsVM(ctx).reports} />;
}

describe("IR's desktop pages keep every control and every word", () => {
  it("Team activity, a person and a lead open", () => {
    const [a, b] = both(<Activity />, () => { fireEvent.click(screen.getByText("Aina")); fireEvent.click(screen.getAllByText("Grace Lee")[0]); });
    expect(a.words.join()).toContain("Grace Lee");
    expect(lost(a.words, b.words)).toEqual(["Team"]); // the column's head: the team stands under the name
    expect(b.controls).toBe(a.controls);
  });
  it("Up next", () => {
    const [a, b] = both(<DeskUpNext live={false} book={demoBook} ads={DEMO_ADS} canAct line={null} />);
    expect(lost(a.words, b.words)).toEqual(["1", "Next in turn", "Team"]); // the card says "Next lead goes to"; the team under the name
    expect(b.controls).toBe(a.controls);
  });
  it.each(["overview", "appt"])("Reports › %s", cat => {
    const [a, b] = both(reports({ rpCat: cat } as unknown as Partial<DeskUi>));
    expect(a.words.length).toBeGreaterThan(20);
    expect(lost(a.words, b.words)).toEqual([]);
    expect(b.controls).toBe(a.controls);
  });
});
