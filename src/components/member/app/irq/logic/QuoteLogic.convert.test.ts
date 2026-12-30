import { afterEach, describe, expect, it, vi } from "vitest";
import { QuoteLogic } from "./QuoteLogic";

// Convert to Sales Order (the user, 2026-12-23): the quotation goes to The Conts, whose New Sales Order opens in a tab.
type Box = { title: string; sub: string; note: string; ok: string; act: () => void; who: { sub: string } };
const P = QuoteLogic.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

function quote(answer: object, over: { readOnly?: boolean; total?: number } = {}) {
  const convertToSo = vi.fn(async () => answer), tab = { opener: {}, location: { href: "" }, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  let list = [{ id: "old", at: 1 }];
  const pkg = { cats: [{ name: "LIVING" }] };
  const self: Record<string, unknown> & { state: Record<string, unknown> } = {
    state: { cust: { att: "Lim" }, crm: {}, draftId: null, catalog: { items: [] }, lines: [{ ci: 0, name: "Sofa", code: "S1", cost: 100, qty: 2, src: "conts" }, { ci: 0, name: "Lamp", code: "L1", cost: 50, qty: 1 }] },
    props: { convertToSo, readOnly: !!over.readOnly }, cfg: { buildings: [] }, lib: { packageName: () => "2R1B" }, flash: vi.fn(), checkReq: () => true,
    calc: () => ({ pkg, total: over.total ?? 250, disc: 0, adjust: [], xrows: [], xTitle: "OTHERS" }),
    drafts: () => list, keepSent: vi.fn(() => { list = [{ id: "d9", at: 2 }, ...list]; return "done"; }),
    setState(s: Record<string, unknown>) { self.state = { ...self.state, ...s }; },
  };
  for (const k of ["convertSo", "soPayload", "soGo", "soBox"]) self[k] = P[k].bind(self);
  return { self, tab, open, convertToSo, box: () => (self.soBox as () => Box)(), start: () => (self.convertSo as () => void)() };
}
afterEach(() => vi.restoreAllMocks());

type Foot = { so: boolean; main: { label: string; run: () => void }; icon: { label: string; run: () => void } };
describe("the phone's quotation page", () => {
  const foot = (convertToSo?: object) => {
    const self: Record<string, unknown> = { props: { convertToSo }, convertSo: vi.fn(), exportPdf: vi.fn(), openShare: vi.fn() };
    return { self, f: (P.docFoot as () => Foot).call(self) };
  };
  it("converts with its main button and downloads with the icon, Share at the top", () => {
    const { self, f } = foot(vi.fn());
    expect([f.so, f.main.label, f.icon.label]).toEqual([true, "Convert to Sales Order", "Download PDF"]);
    f.main.run(); expect(self.convertSo).toHaveBeenCalledOnce(); expect(self.exportPdf).not.toHaveBeenCalled();
    f.icon.run(); expect(self.exportPdf).toHaveBeenCalledOnce();
  });
  it("keeps Download PDF and Share where The Conts is not connected", () => {
    const { self, f } = foot();
    expect([f.so, f.main.label, f.icon.label]).toEqual([false, "Download PDF", "Share"]);
    f.main.run(); expect(self.exportPdf).toHaveBeenCalledOnce();
    f.icon.run(); expect(self.openShare).toHaveBeenCalledOnce();
  });
});

describe("Convert to Sales Order", () => {
  it("says what will need matching, keeps the quotation in Done and opens The Conts", async () => {
    const q = quote({ ok: true, url: "https://erp.example/engine?path=x" });
    q.start();
    expect(q.box().note).toContain("1 item is not from The Conts SKU list");
    expect(q.box().who.sub).toBe("2 items · RM 250.00");
    q.box().act(); await flush();
    expect(q.self.keepSent).toHaveBeenCalledTimes(1);
    expect(q.convertToSo).toHaveBeenCalledWith(expect.objectContaining({ quoteRef: "d9", totalSen: 25_000 }), false);
    expect(q.tab.location.href).toBe("https://erp.example/engine?path=x");
    expect(q.box().ok).toBe("Open again");
  });
  it("says when it is already a sales order, and converts again only on a press", async () => {
    const q = quote({ ok: false, error: "already", docNo: "SO-1" });
    q.start(); q.box().act(); await flush();
    expect(q.tab.close).toHaveBeenCalled();
    expect(q.box().sub).toContain("SO-1");
    q.box().act(); await flush();
    expect(q.convertToSo).toHaveBeenLastCalledWith(expect.anything(), true);
  });
  it("sends nothing while viewing as, nor a quotation that does not add up", async () => {
    const a = quote({}, { readOnly: true }); a.start(); a.box().act(); await flush();
    expect(a.convertToSo).not.toHaveBeenCalled();
    const b = quote({}, { total: 251 }); b.start(); b.box().act(); await flush();
    expect(b.convertToSo).not.toHaveBeenCalled();
    expect(b.box().note).toContain("do not add up");
  });
});

// The user, 2026-12-30: "要确保convert to so 时可以连接到erp" — step 1's Project, Layout and Property type stand on the sales order.
describe("the unit on the sales order", () => {
  const custInfo = { v: 2, crm: { type: { show: true, opts: ["Condo"] } }, own: [{ id: "cf-p", label: "Development", so: "project" }, { id: "cf-l", label: "Layout", type: "choice", so: "layout" }] };
  const sent = async (state: object) => {
    const q = quote({ ok: true, url: "https://erp.example/x" });
    Object.assign(q.self, { cfg: { buildings: [], custInfo } });
    q.self.state = { ...q.self.state, ...state };
    (q.self.calc as unknown) = () => ({ pkg: { cats: [{ name: "LIVING" }], spec: { beds: "3", baths: "2" } }, total: 250, disc: 0, adjust: [], xrows: [], xTitle: "OTHERS" });
    q.start(); q.box().act(); await flush();
    return (q.convertToSo.mock.calls as unknown as [{ customer: object }][])[0][0].customer;
  };
  it("is what step 1 answered, whatever the fields are called now", async () => {
    expect(await sent({ crm: { type: "Serviced apartment" }, extra: { "ci_cf-p": "Astrum", "ci_cf-l": "2 bed 2 bath" } })).toMatchObject({ propertyType: "Serviced apartment", project: "Astrum", layout: "2 bed 2 bath" });
  });
  it("takes the room type's rooms while no layout is picked", async () => {
    expect(await sent({ extra: {} })).toMatchObject({ project: "", layout: "3 bed 2 bath" });
  });
});
