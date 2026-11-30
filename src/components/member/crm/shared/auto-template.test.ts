import { describe, expect, it } from "vitest";
import type { CrmCustomer } from "@/lib/member/crm-data";
import { asLead } from "@/lib/member/crm-data";
import { replyUrgency } from "@/lib/member/crm";
import { isNewChat } from "./new-chat";
import { replyAnchor, templateReplies } from "./reply-groups";
import { autoWord } from "./auto-word";
import { messageInfo } from "./msg-info";

// Form leads get their template at once (2026-11-30, mig 20261130041254): the template the CRM sends by itself is kept
// `auto`, so the chat still reads New and unanswered, and it is the template the reply colours count from.
const at = (m: number) => new Date(Date.UTC(2026, 10, 30, 2, m)).toISOString();
const lead = (msgs: Partial<CrmCustomer["messages"][number]>[]): CrmCustomer => ({
  id: "c1", name: "Tan Ah Kow", phone: "+60123", channel: "whatsapp", status: "new", unread: 1, createdAt: at(0), assignedTo: "s1",
  messages: msgs.map((m, i) => ({ id: `m${i}`, from: "me", kind: "text", text: "", at: at(i), ...m })),
} as unknown as CrmCustomer);
const form = { from: "lead" as const, text: "📝 Facebook form\nPreferred language: chinese" };
const auto = { from: "me" as const, kind: "template", text: "你好 Tan", auto: true, status: "sent" as const };

describe("an auto-sent form template", () => {
  it("leaves the chat New", () => {
    expect(isNewChat(lead([form, auto]))).toBe(true);
    expect(isNewChat(lead([form, auto, { from: "me", text: "Hi, I am Ann" }]))).toBe(false);
  });

  it("is no answer to the customer's waiting: Attention still counts from their message", () => {
    const c = lead([form, auto]);
    const u = replyUrgency(asLead(c), new Date(Date.parse(at(0)) + 4 * 3_600_000));
    expect(u.level).toBe("soon");
  });

  it("is the template the reply colours count from", () => {
    const c = lead([form, auto, { from: "lead", text: "好的" }]);
    expect(replyAnchor(c)).toBe(Date.parse(at(1)));
    expect(templateReplies([c])).toEqual({ replied: ["c1"], noReply: [] });
    expect(templateReplies([lead([form, auto])])).toEqual({ replied: [], noReply: ["c1"] });
  });

  it("says it was sent by itself", () => {
    expect(autoWord({ kind: "template" })).toBe("Auto · form template");
    expect(autoWord({ kind: "text" })).toBe("Auto-reply");
    const c = lead([form, auto]);
    expect(messageInfo(c.messages[1], c, () => "ANN")).toContainEqual(["Sent by", "Auto · form template"]);
  });
});
