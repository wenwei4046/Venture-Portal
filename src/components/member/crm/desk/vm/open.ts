/**
 * Which page of the desktop is open, by the names its markup asks before it draws one (DeskApp.tsx, 2026-12-25). They are
 * asked on every page, so they stand by themselves: a page that had to be worked out to say that it is shut would be
 * worked out on every click for nothing (pages.ts). Contacts, the Audit log, Channels and Forms: frame.ts.
 */
import { upNextOpen } from "../../shared/up-next-data";
import type { DeskCtx } from "./ctx";

export function openVM({ ui, data, me }: Pick<DeskCtx, "ui" | "data" | "me">, opItem = "") {
  const tab = ui.tab, ins = tab === "insight" ? ui.insTab ?? "overview" : null;
  // Up next and Team activity (docs/design_handoff_crm_up_next): the Principal, the Director and whoever has a downline.
  const leads = (ins === "upnext" || ins === "activity") && upNextOpen(data, me.id), kUpNext = leads && ins === "upnext", kInsAct = leads && ins === "activity";
  const chatOver = ui.kind === "chat" && ui.pane === "overlay";
  return {
    kList: tab === "inbox", kCal: tab === "calendar", kReports: tab === "reports" || tab === "workspace",
    // Insight › Ads performance and Reports › Ads performance are Ads Performance's own body under their heads.
    kAdsPerf: tab === "adsperf" || ins === "ads" || (tab === "reports" && ui.rpCat === "ads"),
    // Overview (2026-11-17) is Insight's first tab and where it opens; Team performance is a tab of its own beside it.
    kInsight: !!ins && ins !== "overview" && ins !== "ads" && !kUpNext && !kInsAct, kUpNext, kInsAct,
    // Contacts alone has the rail (the Calendar's went with docs/design_handoff_crm).
    railOn: tab === "people",
    // A chat opened over the page from a list of leads by status, or from a team's person: the way back stands above it.
    chatFromList: chatOver && ui.fromList && (ui.clist || "Leads").startsWith("st:"), chatFromTeam: chatOver && ui.fromTeam && !!ui.person,
    // The editors Assignment, Settings, Showrooms and Forms would open beside their list (`opItem`: the section on screen, frame.ts).
    cpOpen: opItem === "Chat progress" && !ui.awChat && !!ui.cpSel && data.customers.some(c => c.id === ui.cpSel), frmOpen: ui.frmOpen && opItem === "Forms",
    srOpen: false as boolean, // Showrooms has 4a's own page (showrooms.ts › sr4)
    listMin: opItem === "Ads to teams" ? 240 : 0,
  };
}
