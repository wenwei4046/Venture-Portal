/**
 * An inbox search finds what was said anywhere in a chat (the owner, 2026-10-28: "输入某些字，聊天记录有聊到的也能被筛选出来").
 */
import { describe, expect, it, vi } from "vitest";
import type { CrmChatMessage, CrmCustomer, CrmData, CrmPerson } from "@/lib/member/crm-data";
import type { DeskCtx } from "../desk/vm/ctx";
import { inboxVM } from "../desk/vm/inbox";
import { foundLine, holds, saidInChat, snippetAround } from "./chat-search";

const msg = (id: string, from: "lead" | "me", text: string, at: string): CrmChatMessage => ({ id, from, kind: "text", text, at });

describe("saidInChat / snippetAround", () => {
  const c = { messages: [msg("1", "lead", "Astrum Ampang 2R1R", "2026-10-25T01:00:00Z"), msg("2", "me", "OK", "2026-10-25T01:01:00Z"), msg("3", "lead", "我想做 GRR 短租", "2026-10-25T02:00:00Z")] };
  it("finds the newest message holding the words, either side, any case", () => {
    expect(saidInChat(c, "astrum")?.id).toBe("1");
    expect(saidInChat(c, "grr")?.id).toBe("3");
    expect(saidInChat(c, "dual key")).toBeNull();
    expect(saidInChat(c, "")).toBeNull();
  });
  it("cuts a long message round the words", () => {
    const long = `${"a".repeat(60)} 年尾拿钥匙 ${"b".repeat(60)}`;
    const s = snippetAround(long, "年尾拿钥匙", 20);
    expect(s).toContain("年尾拿钥匙");
    expect(s.startsWith("…") && s.endsWith("…")).toBe(true);
    expect(snippetAround("short words", "words")).toBe("short words");
  });
});

// The owner again, 2026-12-25: "不单单要能够 search 名字，另外还要能够 search 聊天的内容". On production "i'm" typed on a computer
// found 114 of the 133 chats that say it: the other 19 were typed on an iPhone (I’m).
describe("what is typed and what was written are the same words", () => {
  it("a computer's straight quotes and an iPhone's curly ones, both ways", () => {
    expect(holds("Hi there! I’m your consultant", "i'm your")).toBe(true);
    expect(holds("Hi there! I'm your consultant", "I’m your")).toBe(true);
    expect(holds("He said “dual key”", '"dual key"')).toBe(true);
  });
  it("WhatsApp's marks, hidden characters and line breaks do not part them", () => {
    expect(holds("Learn more about *Dual Key* now", "about dual key")).toBe(true);
    expect(holds("Learn more about Dual Key now", "*dual key*")).toBe(true);
    expect(holds("Could you\nprovide me some photo", "could you provide")).toBe(true);
    expect(holds("floor\u200b plan", "Floor  Plan ")).toBe(true);
    expect(holds("see houzs_plan.pdf", "houzs_plan")).toBe(true);
  });
  it("every sign typed is that sign, never a pattern", () => {
    expect(holds("RM 2,500 (nett)?", "2,500 (nett)?")).toBe(true);
    expect(holds("RM 25000", "2.500")).toBe(false);
    for (const q of ["(", "[", "\\", "+", "?", "a|b", "$", "^", "{2}", "/", "-"]) expect(() => holds("plain words", q)).not.toThrow();
    expect(holds("plain words", ".*")).toBe(false);
  });
  it("only blanks or marks typed look for nothing", () => {
    expect(holds("anything", "  ")).toBe(false);
    expect(saidInChat({ messages: [msg("1", "lead", "*hi*", "2026-10-25T01:00:00Z")] }, " * ")).toBeNull();
  });
});

describe("foundLine — the row says why it is in the list", () => {
  const chat = (name: string, messages: CrmChatMessage[]) => ({ name, messages });
  it("the newest message holding the words, and whose it is", () => {
    const c = chat("Ruxin", [msg("1", "me", "Could you provide the floor plan?", "2026-12-08T01:00:00Z"), msg("2", "lead", "Sent", "2026-12-08T02:00:00Z")]);
    expect(foundLine(c, "could you provide")).toBe("You: Could you provide the floor plan?");
    expect(foundLine(c, "sent")).toBe("Sent");
    expect(foundLine(c, "sofa")).toBeNull();
    expect(foundLine(c, "")).toBeNull();
  });
  it("found by its name, a row keeps its last message", () => {
    expect(foundLine(chat("Sam Chai", [msg("1", "me", "Hi Sam, thanks for the form", "2026-12-08T01:00:00Z"), msg("2", "lead", "ok", "2026-12-08T02:00:00Z")]), "sam")).toBeNull();
  });
  it("a document is found by its name", () => {
    const doc = { ...msg("1", "me", "", "2026-12-08T01:00:00Z"), kind: "document", media: { kind: "file", url: "/x", name: "Skyline Embassy.pdf" } } as CrmChatMessage;
    expect(foundLine(chat("A", [doc]), "skyline")).toBe("You: 📄 Skyline Embassy.pdf");
  });
  it("words far into a long message stand near the line's start — a row shows its first 20 or 40 letters only", () => {
    const line = foundLine(chat("A", [msg("1", "lead", `${"我们目前还在考虑装修的预算和时间".repeat(4)}钥匙还没有拿回${"之后再联络".repeat(20)}`, "2026-12-08T01:00:00Z")]), "钥匙")!;
    expect(line.startsWith("…")).toBe(true);
    expect(line.indexOf("钥匙")).toBeLessThanOrEqual(13);
  });
  it("never shows half an emoji at a cut", () => {
    const line = foundLine(chat("A", [msg("1", "lead", `${"😊".repeat(20)} dual key ${"😊".repeat(60)}`, "2026-12-08T01:00:00Z")]), "dual key")!;
    expect(line).toContain("dual key");
    expect(line.isWellFormed()).toBe(true);
  });
});

describe("the desktop Inbox's search reads the whole chat", () => {
  const ME: CrmPerson = { id: "boss", name: "BOSS", role: "boss", uplineId: null, fullTime: false };
  const customer = (id: string, name: string, messages: CrmChatMessage[]): CrmCustomer => ({
    id, name, phone: "60123456789", channel: "whatsapp", adId: null, ad: "WhatsApp · no ad", status: "follow_up", wonAmount: null,
    assignedTo: "boss", teamId: null, lastCustomerAt: messages.at(-1)?.at ?? null, createdAt: "2026-10-20T02:00:00Z", unread: 0, messages,
    details: { type: "", size: "", loc: "", req: "", budget: "" }, detailsSaved: false,
  });
  const ctxWith = (q: string) => ({
    data: {
      people: [ME], customers: [
        customer("wah", "Wah Leong", [msg("w1", "lead", "我unit 目前做完了defect check，钥匙还没有拿回。", "2026-10-25T01:00:00Z"), msg("w2", "me", "好的，周末见", "2026-10-25T02:00:00Z")]),
        customer("vivi", "vivi", [msg("v1", "lead", "空空", "2026-10-26T01:00:00Z")]),
      ],
      visits: [], shares: [], invites: [], prefs: {}, events: [], notifRead: [], notifsSeenAt: null, notifDeleted: [], can: { viewAll: true, editOwn: true, editAll: true, manage: true },
    } as unknown as CrmData,
    me: ME, now: new Date("2026-10-27T04:00:00Z"), live: true, act: {}, patch: vi.fn(), set: vi.fn(), teams: [], directors: [],
    nameOf: () => "BOSS", ui: { tab: "inbox", inbF: "All", ibQ: q, whoSel: [], pane: "docked", chat: null }, exit: () => {},
  }) as unknown as DeskCtx;

  it("an earlier message's words find the chat, and its row shows that message", () => {
    const rows = inboxVM(ctxWith("钥匙")).list4.rows;
    expect(rows.map(r => r.name)).toEqual(["Wah Leong"]);
    expect(rows[0].msg).toContain("钥匙还没有拿回");
  });
  it("a name still finds it, showing the last message as before", () => {
    const rows = inboxVM(ctxWith("vivi")).list4.rows;
    expect(rows.map(r => [r.name, r.msg])).toEqual([["vivi", "空空"]]);
  });
  it("any text can be asked of the list without the screen, and opening what it found keeps the text", () => {
    const ctx = ctxWith(""), L = inboxVM(ctx).list4;
    expect(L.rows).toHaveLength(2);
    const found = L.find("钥匙");
    expect(found.rows.map(r => r.name)).toEqual(["Wah Leong"]);
    expect([found.filter.shownN, found.filter.totalN, found.filter.count([], [])]).toEqual([1, 2, 1]);
    found.rows[0].open();
    expect(ctx.patch).toHaveBeenCalledWith(expect.objectContaining({ chat: "wah", ibQ: "钥匙" }));
  });
});
