import { afterEach, describe, expect, it, vi } from "vitest";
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
  for (const k of ["addCat", "catAddBox", "ownCatRemove", "calc", "docRows", "load", "moveBox", "moveTo", "copyTo", "places", "secOfCat", "dropCat", "dropLine"]) self[k] = (...a: unknown[]) => P[k].apply(self, a);
  const call = (k: string, ...a: unknown[]) => (self[k] as (...x: unknown[]) => unknown)(...a);
  const pkg = () => (call("calc") as { pkg: { cats: { name: string; key: number | string }[] } }).pkg;
  const add = (section: string, name: string) => { call("addCat", section, name, pkg()); return (self.state.ownCats as { id: string }[]).at(-1)?.id; };
  const put = (ci: unknown, name: string, cost: number) => call("setState", (s: Any) => ({ lines: [...s.lines as Line[], { id: "n" + name, ci, ...item(name, cost), orig: null }] }));
  call("load", "a");
  return { self, call, pkg, add, put };
}

// Move (the user, 2026-12-28: "quotation 的items 可以移来移去不同的catagory").
afterEach(() => { vi.restoreAllMocks(); });

describe("Move to another category", () => {
  type Box = { moveOn: boolean; moveTabs: { label: string; pick: () => void }[]; moveGo: () => void; moveTo: { label: string; pick: () => void }[] };
  const line = (q: ReturnType<typeof quote>, name: string) => (q.self.state.lines as (Line & { home?: unknown })[]).find(l => l.name === name)!;
  const box = (q: ReturnType<typeof quote>, name: string) => q.call("moveBox", line(q, name), q.pkg()) as Box;
  const move = (q: ReturnType<typeof quote>, name: string, to: string) => { box(q, name).moveGo(); box(q, name).moveTo.find(t => t.label === to)!.pick(); };
  const printed = (q: ReturnType<typeof quote>) => (q.call("docRows", q.pkg(), 1) as { name: string; rows: { item: string }[] }[]).map(c => [c.name, c.rows.map(r => r.item)]);

  it("offers every other category, moves the item, and prints it there at the same total with no change listed", () => {
    const q = quote(); q.add("furn", "Master bedroom");
    box(q, "SOFA").moveGo();
    expect(box(q, "SOFA").moveTo.map(t => t.label)).toEqual(["Master bedroom", "Services"]);
    box(q, "SOFA").moveTo[0].pick();
    expect(box(q, "SOFA").moveOn).toBe(false);
    expect(printed(q)).toEqual([["MASTER BEDROOM", ["SOFA"]]]);
    expect(q.call("calc")).toMatchObject({ total: 1000, changes: [] });
  });

  it("copies the item to another category, or its own, as one added at its price; the one copied stays", () => {
    const q = quote(); q.add("furn", "Kitchen");
    const copy = (to: string) => { box(q, "SOFA").moveGo(); box(q, "SOFA").moveTabs[1].pick(); box(q, "SOFA").moveTo.find(t => t.label === to)!.pick(); };
    copy("Kitchen");
    expect(printed(q)).toEqual([["LIVING AREA", ["SOFA"]], ["KITCHEN", ["SOFA"]]]);
    expect(q.call("calc")).toMatchObject({ total: 2000, changes: [{ tag: "Added", d: 1000 }] });
    copy("Living Area (here)");
    const ls = q.self.state.lines as Line[];
    expect([ls.length, new Set(ls.map(l => l.id)).size]).toEqual([3, 3]);
    box(q, "SOFA").moveGo();
    expect(box(q, "SOFA").moveTo.map(t => t.label)).not.toContain("Living Area (here)"); // opens on Move again
  });

  it("back where it came from, it is as it was", () => {
    const q = quote(), was = line(q, "SOFA"); q.add("furn", "Kitchen");
    move(q, "SOFA", "Kitchen"); move(q, "SOFA", "Services"); move(q, "SOFA", "Living Area");
    expect(line(q, "SOFA")).toEqual(was);
  });

  it("an own category removed sends home what was moved in, and takes what was added in it", () => {
    const q = quote(), id = q.add("furn", "Kitchen"); q.put(id, "SINK", 390); move(q, "SOFA", "Kitchen");
    const bin = () => q.call("ownCatRemove", { key: id }, (q.self.state.lines as Line[]).filter(l => l.ci === id)) as { removeText: string; remove: () => void };
    bin().remove();
    expect(bin().removeText).toBe("Remove 1 item?");
    bin().remove();
    expect((q.self.state.lines as Line[]).map(l => [l.name, l.ci])).toEqual([["SOFA", 0]]);
  });

  it("stays moved from Classic to Build in, and on a duplicate", () => {
    const q = quote(), id = q.add("furn", "Kitchen"); move(q, "SOFA", "Kitchen");
    const old = q.self.state.lines;
    q.call("load", "b", q.self.state.data, true);
    expect((q.self.state.lines as Line[]).map(l => [l.name, l.ci])).toEqual([["SOFA", id]]);
    const copy = copyLines(old, (q.self.state.data as { packages: unknown[] }).packages[0], { items: [] }) as (Line & { home?: unknown })[];
    expect(copy.map(l => [l.name, l.ci, l.home, l.qty])).toEqual([["SOFA", id, 0, 1]]);
  });
});

// Its place among the others (the user, 2026-12-28: "category 里面的item 可以移动").
describe("Drag an item within a category", () => {
  const items = (q: ReturnType<typeof quote>) => (q.call("docRows", q.pkg(), 1) as { name: string; rows: { item: string }[] }[]).map(c => [c.name, c.rows.map(r => r.item)]);
  const id = (q: ReturnType<typeof quote>, name: string) => (q.self.state.lines as Line[]).find(l => l.name === name)!.id;
  const three = () => {
    const q = quote();
    for (const p of (q.self.state.data as { packages: { cats: { items: unknown[] }[] }[] }).packages) p.cats[0].items = [item("SOFA", 1000), item("TABLE", 300), item("LAMP", 90)];
    q.call("load", "a");
    return q;
  };
  const drag = (q: ReturnType<typeof quote>, name: string, cat: unknown, by: string, after: boolean) => q.call("dropLine", id(q, name), String(cat), { line: id(q, by), after });

  it("stands where it was dropped, on screen and as printed, with no change of price listed", () => {
    const q = three(), was = (q.call("calc") as { total: number }).total;
    drag(q, "LAMP", 0, "SOFA", false);
    expect(items(q)).toEqual([["LIVING AREA", ["LAMP", "SOFA", "TABLE"]]]);
    drag(q, "LAMP", 0, "SOFA", true);
    expect(items(q)).toEqual([["LIVING AREA", ["SOFA", "LAMP", "TABLE"]]]);
    expect(q.call("calc")).toMatchObject({ total: was, changes: [] });
  });

  it("dropped where it stands, nothing is said or changed", () => {
    const q = three(), was = q.self.state.lines;
    drag(q, "TABLE", 0, "SOFA", true);
    expect(q.self.state.lines).toBe(was);
    expect(q.self.flash).not.toHaveBeenCalled();
  });

  it("goes to another category at the place dropped", () => {
    const q = three(), kitchen = q.add("furn", "Kitchen"); q.put(kitchen, "SINK", 390); q.put(kitchen, "TAP", 50);
    drag(q, "LAMP", kitchen, "TAP", false);
    expect(items(q)).toEqual([["LIVING AREA", ["SOFA", "TABLE"]], ["KITCHEN", ["SINK", "LAMP", "TAP"]]]);
  });

  it("keeps the order from Classic to Build in, and on a duplicate", () => {
    const q = three(); q.put(0, "FAN", 455);
    drag(q, "LAMP", 0, "SOFA", false); drag(q, "FAN", 0, "SOFA", false);
    const copy = copyLines(q.self.state.lines, (q.self.state.data as { packages: unknown[] }).packages[0], { items: [] }) as Line[];
    expect(copy.map(l => l.name)).toEqual(["LAMP", "FAN", "SOFA", "TABLE"]);
    q.call("load", "b", q.self.state.data, true);
    expect((q.self.state.lines as Line[]).map(l => l.name)).toEqual(["LAMP", "FAN", "SOFA", "TABLE"]);
  });
});

// A whole category (the user, 2026-12-28: "categories 可以整个移动，包含里面的items").
describe("Drag a category", () => {
  const order = (q: ReturnType<typeof quote>) => q.pkg().cats.map(c => c.name);
  const filled = () => { let t = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => ++t); const q = quote(); q.put(q.add("furn", "Kitchen"), "SINK", 390); q.put(q.add("furn", "Balcony"), "FAN", 455); return q; };

  it("takes its items to the new place, on screen and as printed, at the same total", () => {
    const q = filled(), key = String(q.pkg().cats.find(c => c.name === "BALCONY")!.key), was = (q.call("calc") as { total: number }).total;
    q.call("dropCat", key, "0", false);
    expect(order(q).slice(0, 3)).toEqual(["BALCONY", "LIVING AREA", "KITCHEN"]);
    expect((q.call("docRows", q.pkg(), 1) as { name: string; rows: { item: string }[] }[]).map(c => [c.name, c.rows.map(r => r.item)])).toEqual([["BALCONY", ["FAN"]], ["LIVING AREA", ["SOFA"]], ["KITCHEN", ["SINK"]]]);
    expect((q.call("calc") as { total: number }).total).toBe(was);
  });

  it("goes to another tab beside the one it was dropped on, but the last of a tab stays", () => {
    const q = filled();
    q.call("dropCat", "0", "1", true);
    expect((q.pkg().cats as { name: string; section?: string }[]).map(c => [c.name, c.section]).at(-1)).toEqual(["LIVING AREA", "serv"]);
    const r = filled(), was = order(r);
    r.call("dropCat", "1", "0", false); // SERVICES, alone on its tab
    expect(order(r)).toEqual(was);
    expect(r.self.flash).toHaveBeenLastCalledWith("Services is the only category on its tab");
  });

  it("stays from Classic to Build in, a category added after stands on its tab, and another room type starts afresh", () => {
    const q = filled();
    q.call("dropCat", "0", String(q.pkg().cats.find(c => c.name === "BALCONY")!.key), true);
    q.call("load", "b", q.self.state.data, true);
    q.add("furn", "Bathroom");
    expect(order(q)).toEqual(["KITCHEN", "BALCONY", "LIVING AREA", "BATHROOM", "SERVICES"]);
    q.call("load", "a");
    expect(q.self.state.catOrder).toEqual([]);
  });
});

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
