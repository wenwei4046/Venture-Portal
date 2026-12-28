import { describe, expect, it, vi } from "vitest";
import { QuoteLogic, copyLines } from "./QuoteLogic";

// Duplicate (the user, 2026-12-22: "for the same project n unit type, we can straight away duplicate previous quotation
// and just amend on customer details n item").
type Line = { id: string; ci: number; name: string; code: string; cost: number; qty: number; adjust?: boolean; orig: Omit<Line, "id" | "ci" | "orig"> | null };
const item = (name: string, code: string, cost: number, more = {}) => ({ name, code, cost, qty: 1, ...more });
const pack = (...items: ReturnType<typeof item>[]) => ({ id: "p1", price: 0, cats: [{ name: "LIVING", items }] });
const line = (i: number, orig: ReturnType<typeof item>, now = {}): Line => ({ id: `p1-0-${i}`, ci: 0, ...orig, ...now, orig });
const copy = copyLines as unknown as (old: Line[], p: unknown, catalog: unknown) => Line[];
const brief = (ls: Line[]) => ls.map(l => [l.name, l.cost, l.qty, l.orig ? "own" : "added"]);

describe("a duplicate's items", () => {
  const sofa = item("SOFA", "S1", 1000), table = item("TABLE", "T1", 300), paint = item("PAINT", "", 500, { adjust: true });

  it("keeps a swap, a removal, a typed price and an added item", () => {
    const old = [line(0, sofa, { name: "SOFA B", code: "S2", cost: 1200 }), line(1, table, { qty: 0 }), line(2, paint, { cost: 650 }),
      { id: "n1", ci: 0, ...item("LAMP", "L1", 80), orig: null }];
    expect(brief(copy(old, pack(sofa, table, paint), { items: [] }))).toEqual([["SOFA B", 1200, 1, "own"], ["TABLE", 300, 0, "own"], ["PAINT", 650, 1, "own"], ["LAMP", 80, 1, "added"]]);
  });

  it("charges today's prices", () => {
    const old = [line(0, sofa, { name: "SOFA B", code: "S2", cost: 1200 }), line(1, table, { qty: 2 }), { id: "n1", ci: 0, ...item("LAMP", "L1", 80), orig: null }];
    const catalog = { items: [item("SOFA B", "S2", 1300), item("LAMP", "l1 ", 95)] };
    expect(brief(copy(old, pack(sofa, { ...table, cost: 320 }), catalog))).toEqual([["SOFA B", 1300, 1, "own"], ["TABLE", 320, 2, "own"], ["LAMP", 95, 1, "added"]]);
  });

  it("does not guess between two products of one code", () => {
    const old = [{ id: "n1", ci: 0, ...item("LAMP", "L1", 80), orig: null }];
    expect(copy(old, pack(sofa), { items: [item("LAMP X", "L1", 90), item("LAMP Y", "L1", 99)] })[1].cost).toBe(80);
  });

  it("keeps what was chosen for a line the room type has moved or lost", () => {
    const old = [line(0, sofa, { name: "SOFA B", code: "S2", cost: 1200 }), line(1, table, { qty: 3 })];
    expect(brief(copy(old, pack(table), { items: [] }))).toEqual([["SOFA B", 1200, 1, "added"], ["TABLE", 300, 3, "own"]]); // each where it stood in the earlier quotation
  });
});

function quote() {
  const P = QuoteLogic.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const sofa = item("SOFA", "S1", 1000);
  const p = { ...pack(sofa), spec: { beds: "3", baths: "2" }, style: "classic" };
  const self = {
    state: { data: { packages: [p] }, catalog: { items: [] }, cust: { by: "Me" }, draftId: "d0", home: true } as Record<string, unknown>,
    cfg: { doc: { blocks: [{ type: "facts", labels: [{ key: "keyDate", custom: true }] }] } }, lib: { CRM_FIELDS: [{ id: "name" }, { id: "phone" }, { id: "size" }] },
    flash: vi.fn(), load: vi.fn(),
    setState(s: unknown) { self.state = { ...self.state, ...(typeof s === "function" ? s(self.state) : s as object) }; },
  };
  const draft = { id: "d1", name: "Tan Wei Ming", s: { step: 5, pid: "p1", room: "3-2", styleId: "muji", discount: "500", sigs: { a: { left: "x" } }, crmId: "c1", crmPick: { id: "c1" },
    crm: { phone: "012", budget: "RM 40k", req: "By March", size: "3R 2R", type: "Condo" }, extra: { ci_ic: "9001", keyDate: "March", remarks: "Lift access" },
    cust: { att: "Tan Wei Ming", bill: "1 Jalan", building: "Skyline", unit: "B-1", date: "2026-01-01", by: "Me", ptype: "Condo" },
    lines: [line(0, sofa, { name: "SOFA B", code: "S2", cost: 1200 })] } };
  return { self, draft, dup: (d: unknown = draft) => P.duplicateDraft.call(self, d), pick: (c: unknown) => P.pickCrm.call(self, c) };
}

describe("Duplicate", () => {
  it("starts an unsaved quotation on step 1 with the unit and items, and none of the old customer", () => {
    const q = quote(); const before = JSON.stringify(q.draft); q.dup();
    const st = q.self.state;
    expect(st).toMatchObject({ step: 1, home: false, draftId: null, pid: "p1", room: "3-2", styleId: "muji", discount: "500", crmId: null, crmPick: null, sigs: {} });
    expect(st.cust).toMatchObject({ att: "", bill: "", unit: "", building: "Skyline", ptype: "Condo" });
    expect((st.cust as { date: string }).date).not.toBe("2026-01-01");
    expect(st.crm).toEqual({ size: "3R 2R", type: "Condo" });
    expect(st.extra).toEqual({ remarks: "Lift access" });
    expect((st.lines as Line[])[0].name).toBe("SOFA B");
    expect(JSON.stringify(q.draft)).toBe(before);
  });

  it("keeps the copied items when a CRM customer with a unit size is picked", () => {
    const q = quote(); q.dup();
    q.pick({ id: "c2", name: "Jason Lee", phone: "016", usize: "3R 2R" });
    expect(q.self.load).not.toHaveBeenCalled();
    expect(q.self.state).toMatchObject({ crmId: "c2", crm: { phone: "016", size: "3R 2R" }, cust: { att: "Jason Lee" } });
  });

  it("still picks the room type from the CRM on a quotation that is not a copy", () => {
    const q = quote(); q.pick({ id: "c2", name: "Jason Lee", usize: "3R 2R" });
    expect(q.self.load).toHaveBeenCalledWith("p1");
  });

  it("says so when the room type is gone", () => {
    const q = quote(); q.dup({ ...q.draft, s: { ...q.draft.s, pid: "gone" } });
    expect(q.self.state.draftId).toBe("d0");
    expect(q.self.flash).toHaveBeenCalledWith(expect.stringContaining("Can't duplicate"));
  });
});
