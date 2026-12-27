import { describe, expect, it, vi } from "vitest";
import { QuoteLogic, copyLines } from "./QuoteLogic";
import * as lib from "../lib/quote-doc";

// + Category in Customize (the user, 2026-12-27: "業務可以自己加catagory, 比方說masterroom, 2nd room 之類的").
const item = (name: string, cost: number) => ({ name, code: name, cost, qty: 1 });
const pack = (id: string, style: string) => ({ id, group: "g", style, price: 1000, cats: [{ name: "LIVING AREA", section: "furn", items: [item("SOFA", 1000)] }, { name: "SERVICES", section: "serv", items: [] }] });
type Any = Record<string, unknown>;
type Line = { id: string; ci: number | string; name: string; qty: number; cost: number; orig: unknown };

function quote() {
  const P = QuoteLogic.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const self: Any & { state: Any } = {
    state: { data: { packages: [pack("a", "classic"), pack("b", "build")] }, catalog: { items: [] }, pid: "a", discount: "", ownCats: [], lines: [] },
    cfg: { doc: { blocks: [] } }, lib, flash: vi.fn(), colorFor: () => "", imgFor: () => "",
  };
  self.setState = (s: unknown) => { self.state = { ...self.state, ...(typeof s === "function" ? s(self.state) : s as object) }; };
  for (const k of ["addCat", "catAddBox", "ownCatRemove", "calc", "docRows", "load"]) self[k] = (...a: unknown[]) => P[k].apply(self, a);
  const call = (k: string, ...a: unknown[]) => (self[k] as (...x: unknown[]) => unknown)(...a);
  const pkg = () => (call("calc") as { pkg: { cats: { name: string; key: number | string }[] } }).pkg;
  const add = (section: string, name: string) => { call("addCat", section, name, pkg()); return (self.state.ownCats as { id: string }[]).at(-1)?.id; };
  const put = (ci: unknown, name: string, cost: number) => call("setState", (s: Any) => ({ lines: [...s.lines as Line[], { id: "n" + name, ci, ...item(name, cost), orig: null }] }));
  call("load", "a");
  return { self, call, pkg, add, put };
}

describe("+ Category", () => {
  it("adds one under its tab, and its items count in the total and print under its name", () => {
    const q = quote(), id = q.add("furn", "  Master   room ");
    expect(q.self.state.ownCats).toEqual([{ id, name: "Master room", section: "furn" }]);
    q.put(id, "FAN", 455);
    expect((q.call("calc") as { total: number }).total).toBe(1455);
    expect((q.call("docRows", q.pkg(), 1) as { name: string; rows: { item: string }[] }[]).map(c => [c.name, c.rows.map(r => r.item)])).toEqual([["LIVING AREA", ["SOFA"]], ["MASTER ROOM", ["FAN"]]]);
  });

  it("says why a name is refused, and adds nothing", () => {
    const q = quote(); q.add("furn", "Living area");
    expect(q.self.state.ownCats).toEqual([]);
    expect(q.self.state.catAdd).toMatchObject({ key: "furn", error: "Living area is already there" });
  });

  it("stays with its items from Classic to Build in, and goes with another room type", () => {
    const q = quote(), id = q.add("furn", "Master bedroom"); q.put(id, "FAN", 455);
    q.call("load", "b", q.self.state.data, true);
    expect((q.self.state.lines as Line[]).map(l => [l.ci, l.name])).toEqual([[0, "SOFA"], [id, "FAN"]]);
    expect(q.self.state.ownCats).toHaveLength(1);
    q.call("load", "a");
    expect(q.self.state.ownCats).toEqual([]);
    expect((q.self.state.lines as Line[]).map(l => l.name)).toEqual(["SOFA"]);
  });

  it("is removed at once while empty; with items a second press is needed", () => {
    const q = quote(), id = q.add("furn", "Kitchen"); q.put(id, "SINK", 390);
    const bin = () => q.call("ownCatRemove", { key: id }, (q.self.state.lines as Line[]).filter(l => l.ci === id)) as { removeText: string; remove: () => void };
    bin().remove();
    expect(q.self.state.ownCats).toHaveLength(1);
    expect(bin().removeText).toBe("Remove 1 item?");
    bin().remove();
    expect(q.self.state.ownCats).toEqual([]);
    expect((q.self.state.lines as Line[]).map(l => l.name)).toEqual(["SOFA"]);
  });

  it("an item's ERP category opens its Change item on The Conts, and Add item on every one of its SKUs", () => {
    const P = QuoteLogic.prototype as unknown as Record<string, (...a: unknown[]) => { home: string; cur: string; kind?: string }>;
    const catalog = { kinds: { "ct:Ceiling fan": { label: "Ceiling fan", src: "conts" } }, items: [{ code: "F", name: "FAN", cost: 1, src: "conts", kind: "ct:Ceiling fan" }, { code: "B", name: "BED", cost: 1, url: "x", kind: "bed" }] };
    const lines = [{ id: "l", kind: "ct:Ceiling fan" }], pkg = { cats: [{ items: [{ kind: "ct:Ceiling fan" }] }] };
    expect(P.sheetSources.call({}, { catalog, lines, sheet: { mode: "swap", id: "l" } }, pkg).home).toBe("conts");
    // One list, the ERP's (the user, 2026-12-27), with no category picked.
    expect(P.sheetSources.call({}, { catalog, lines, sheet: { mode: "add", ci: 0 } }, pkg)).toMatchObject({ cur: "conts", kind: "" });
  });

  it("comes along on a duplicate", () => {
    const old = [{ id: "n1", ci: "o1", ...item("FAN", 455), orig: null }];
    const lines = (copyLines as unknown as (o: unknown, p: unknown, c: unknown) => Line[])(old, pack("a", "classic"), { items: [] });
    expect(lines.map(l => [l.ci, l.name])).toEqual([[0, "SOFA"], ["o1", "FAN"]]);
  });
});
