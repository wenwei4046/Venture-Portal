import { describe, expect, it } from "vitest";
import { nearestFirst, readContsBook, whoFromRow, type ContsContactRow } from "./conts-book";

const raw = {
  doc: "TC-SO-2612-001", id: "b1", date: "2026-12-05", month: "2026-12", customer: " Mr Goh ", project: "Skyline", total: "11000.00", paid: 0, balance: 11000,
  steps: [{ label: "1ST PAYMENT", bp: 1500, amount: 1650, paid: 0, waiting: 0, received: false }], payments: [], firstIn: false, firstOn: null, paidUp: false, fullOn: null, stopped: null,
  seller: { id: "h", name: "HECTOR" }, holders: [{ id: "h", name: "HECTOR", part: 1 }], chat: null, canLink: true,
};

describe("the sales orders as the database hands them", () => {
  it("reads an order, its figures as numbers", () => {
    const book = readContsBook({ syncedAt: "2026-12-26T07:38:00Z", orders: [raw] });
    expect(book?.syncedAt).toBe("2026-12-26T07:38:00Z");
    expect(book?.orders[0]).toMatchObject({ doc: "TC-SO-2612-001", customer: "Mr Goh", total: 11000, balance: 11000, chat: null, canLink: true });
  });
  it("reads a link with its customer still to be named", () => {
    expect(readContsBook({ orders: [{ ...raw, chat: { contact: "c1", by: "HECTOR", at: "2026-12-26T00:00:00Z" } }] })?.orders[0].chat).toEqual({ contact: "c1", by: "HECTOR", at: "2026-12-26T00:00:00Z", who: null });
  });
  it("leaves out a row with no number or no day, and refuses an answer of another shape", () => {
    expect(readContsBook({ orders: [{ ...raw, doc: "" }, { ...raw, date: null }, raw] })?.orders).toHaveLength(1);
    expect(readContsBook(null)).toBeNull();
    expect(readContsBook({ orders: "none" })).toBeNull();
  });
});

const row = (r: Partial<ContsContactRow> & { id: string }): ContsContactRow => ({ name: r.id, phone: null, channel: "whatsapp", status: "new", ad_source_id: null, ad_headline: null, ad_media: null, created_at: "2026-12-01T00:00:00Z", assigned_to: null, won_amount: null, ...r });

describe("whose order it may be", () => {
  it("names a customer by the ad that brought them, as the CRM does", () => {
    const ad = row({ id: "1", name: "Wong", ad_source_id: "a1", ad_headline: "Chat with us", ad_media: "video" });
    expect(whoFromRow(ad, new Map([["a1", "Skyline launch"]])).ad).toBe("Video ad · Skyline launch");
    expect(whoFromRow(ad, new Map()).ad).toBe("Video ad · Chat with us");
    expect(whoFromRow(row({ id: "2", name: null, phone: "60123" }), new Map())).toMatchObject({ name: "60123", ad: "" });
  });
  it("puts the likeliest first: a word of the name, Won with no order, the salesperson's own; then the newest", () => {
    const rows = [
      row({ id: "stranger", created_at: "2026-12-25T00:00:00Z" }), row({ id: "older", created_at: "2026-12-02T00:00:00Z" }), row({ id: "won", status: "won" }),
      row({ id: "hers", assigned_to: "lim" }), row({ id: "named", name: "Mr Wong KC" }), row({ id: "has one", status: "won", won_amount: 5000, assigned_to: "lim" }),
    ];
    expect(nearestFirst(rows, { customer: "WONG", seller: "lim" }).map(r => r.id)).toEqual(["named", "won", "hers", "stranger", "older", "has one"]);
  });
});
