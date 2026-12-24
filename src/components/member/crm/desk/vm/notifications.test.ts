import { expect, it } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { initialDeskUi, type DeskCtx } from "./ctx";
import { notificationsVM } from "./settings";

// Settings › Notifications lists the last 30 days (2026-12-25): the CRM reads every event since that day, and the page listed
// them all, back to October — twice as many "unread" as the day before, and 12,000 elements to draw.
it("a customer handed on last week is listed, one from two months ago is not", () => {
  const demo = crmDemoData("You", "boss"), now = new Date(), day = 86_400_000, to = demo.people[0].id;
  const given = (id: number, days: number) => ({ id, kind: "assigned", customerId: demo.customers[0].id, actor: null, owner: to, data: { to }, at: new Date(now.getTime() - days * day).toISOString() });
  const data = { ...demo, customers: demo.customers.map(c => ({ ...c, assignedTo: c.assignedTo ?? to, lastCustomerAt: null })), events: [given(1, 7), given(2, 29), given(3, 60)] as unknown as CrmData["events"] };
  const ctx = { data, now, ui: { ...initialDeskUi(), ntfCat: "assign" }, me: data.people.find(p => p.id === "boss"), teams: [], directors: [], nameOf: () => "Ann", act: {}, deskAct: {}, set: () => {}, patch: () => {} } as unknown as DeskCtx;
  expect(notificationsVM(ctx).ntfGroups.flatMap(g => g.items).length).toBe(2);
  expect(notificationsVM(ctx).ntfCats.find(c => c.label === "Assign")?.n).toBe("2");
});
