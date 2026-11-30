/**
 * The desktop chat says what the CRM sent by itself beside its time, as the phone does (2026-11-30, the owner: "电脑版也标"):
 * an Instant Form lead's template reads "Auto · form template", an auto-reply "Auto-reply"; a person's message only its time.
 */
import { describe, expect, it } from "vitest";
import type { CrmCustomer, CrmData } from "@/lib/member/crm-data";
import type { DeskCtx } from "./ctx";
import { initialDeskUi } from "./ctx";
import { messagesOf } from "./chat";

const NOW = new Date(2026, 10, 30, 12, 30);
const at = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();

function rows(messages: Record<string, unknown>[]) {
  const c = { id: "c1", name: "Didi Tan", channel: "whatsapp", lastCustomerAt: at(60), messages } as unknown as CrmCustomer;
  const data = { customers: [c], prefs: {}, hiddenMessages: [], events: [], notes: [], visits: [] } as unknown as CrmData;
  const ctx = { ui: initialDeskUi(), data, now: NOW, me: { id: "me", name: "Peter" }, nameOf: (x: string) => x,
    act: {}, deskAct: {}, set: () => {}, patch: () => {} } as unknown as DeskCtx;
  return messagesOf(ctx, c).filter(m => !m.sys);
}

describe("the desktop chat's auto label", () => {
  it("marks an auto template and an auto-reply, and leaves a person's message and the customer's alone", () => {
    const [lead, tpl, reply, person] = rows([
      { id: "m1", from: "lead", text: "📝 Facebook form", at: at(60) },
      { id: "m2", from: "me", kind: "template", auto: true, text: "Hi 您好！", at: at(59), status: "delivered" },
      { id: "m3", from: "me", kind: "text", auto: true, text: "Thanks!", at: at(58), status: "delivered" },
      { id: "m4", from: "me", kind: "text", by: "stanley", text: "Hello", at: at(10), status: "read" },
    ]);
    expect(lead.time).not.toMatch(/Auto/);
    expect(tpl.time).toMatch(/^Auto · form template · /);
    expect(reply.time).toMatch(/^Auto-reply · /);
    expect(person.time).not.toMatch(/Auto/);
  });
});
