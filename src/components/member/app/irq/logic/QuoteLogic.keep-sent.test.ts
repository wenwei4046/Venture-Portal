import { beforeEach, describe, expect, it, vi } from "vitest";

// The user, 2026-12-22, on a quotation only saved as a PDF: "加自动存 Draft", then a list of its own, "done".
const store = vi.hoisted(() => ({ v: null as string | null, sets: 0 }));
vi.mock("../storage", () => ({ irqStorage: { getItem: () => store.v, setItem: (_k: string, v: string) => { store.v = v; store.sets++; }, on: () => () => {} } }));
import { QuoteLogic } from "./QuoteLogic";

type Draft = { id: string; name: string; total: number; done?: number };
const P = QuoteLogic.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
const kept = () => JSON.parse(store.v || "[]") as Draft[];

function quote(readOnly = false) {
  const self: Record<string, unknown> & { state: Record<string, unknown> } = {
    state: { cust: { att: "Tan Wei Ming" }, crmId: null, draftId: null, lines: [], extra: {}, sigs: {}, pid: "p1", step: 5, data: { packages: [] } },
    props: { user: { id: "u1" }, readOnly }, flash: vi.fn(), calc: () => ({ total: 100 }),
    checkReq: () => true, fileBase: () => "Quotation", saveFile: vi.fn(), pdfReady: () => new Blob(["%PDF"]), touch: () => false,
    setState(s: object) { self.state = { ...self.state, ...s }; },
  };
  for (const k of ["draftKey", "drafts", "saveDraft", "keepSent", "exportPdf"]) self[k] = P[k].bind(self);
  return self as typeof self & { keepSent: () => unknown; saveDraft: () => unknown; exportPdf: () => Promise<void> };
}

describe("a quotation that goes out", () => {
  beforeEach(() => { store.v = null; store.sets = 0; vi.useFakeTimers(); });

  it("is in Done once its PDF is downloaded, and written once while nothing changes", async () => {
    const q = quote();
    await q.exportPdf();
    expect(kept().map(d => d.name)).toEqual(["Tan Wei Ming"]);
    expect(kept()[0].done).toBeTruthy();
    expect(q.flash).toHaveBeenCalledWith("PDF downloaded · saved in Done");
    await q.exportPdf();
    expect(store.sets).toBe(1);
  });

  it("updates the same draft for the same customer", () => {
    const q = quote(); q.keepSent(); vi.advanceTimersByTime(1000);
    q.state = { ...q.state, discount: "50" }; q.keepSent();
    expect(kept()).toHaveLength(1); expect(store.sets).toBe(2);
  });

  it("never writes over the earlier customer's", () => {
    const q = quote(); q.keepSent(); vi.advanceTimersByTime(1000);
    q.state = { ...q.state, cust: { att: "Jason Lee" } }; q.keepSent();
    expect(kept().map(d => d.name)).toEqual(["Jason Lee", "Tan Wei Ming"]);
    expect(q.state.draftId).toBe(kept()[0].id);
  });

  it("moves a draft to Done, not a second copy of it", () => {
    const q = quote(); expect(q.saveDraft()).toBe("draft");
    expect(kept()[0].done).toBeUndefined();
    q.keepSent();
    expect(kept()).toHaveLength(1); expect(kept()[0].done).toBeTruthy();
  });

  it("keeps what was sent when a Done quotation is changed and saved", () => {
    const q = quote(); q.keepSent(); vi.advanceTimersByTime(1000);
    // the server hands a kept quotation back with its keys in another order
    store.v = JSON.stringify(kept().map(d => { const s = (d as unknown as { s: object }).s; return { ...d, s: Object.fromEntries(Object.entries(s).reverse()) }; }));
    q.state = { ...q.state, step: 4 };
    expect(q.saveDraft()).toBe("done"); expect(kept()).toHaveLength(1);
    q.state = { ...q.state, discount: "50" };
    expect(q.saveDraft()).toBe("draft");
    expect(kept().map(d => !!d.done)).toEqual([false, true]);
  });

  it("writes nothing under View as", async () => {
    const q = quote(true); await q.exportPdf();
    expect(store.v).toBeNull();
    expect(q.flash).toHaveBeenCalledWith("PDF downloaded");
  });
});
