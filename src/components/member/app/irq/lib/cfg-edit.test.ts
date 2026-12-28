import { describe, expect, it, vi } from "vitest";
import { cfgDiffer, editCfg, savedReader } from "./cfg-edit";

// Quote settings copied its whole 1.7 MB at every letter typed (the user, 2026-12-28: "要改东西的时候很慢").
const cfg = () => ({ company: { name: "A" }, packages: [{ id: "p", price: 1 }], catalog: { items: [{ code: "X", cost: 5 }] } });
type Any = Record<string, never>;

describe("editCfg", () => {
  it("copies only the part an edit reaches, and never changes the original", () => {
    const was = cfg(), sync = vi.fn(), next = editCfg(was, c => { c.company.name = "B"; }, sync);
    expect(next.company.name).toBe("B");
    expect(was).toEqual(cfg());
    expect(next.catalog).toBe(was.catalog);
    expect(next.packages).toBe(was.packages);
    expect(sync).not.toHaveBeenCalled();
  });

  it("runs the prices again when the Master list or a room type is reached, on copies", () => {
    const was = cfg(), next = editCfg(was, c => { c.catalog.items[0].cost = 9; }, c => { c.packages[0].price = c.catalog.items[0].cost; });
    expect(next.packages[0].price).toBe(9);
    expect(was).toEqual(cfg());
  });

  it("takes a part replaced whole, one added and one taken away", () => {
    const was = cfg() as unknown as Any;
    const next = editCfg(was, c => { (c as Record<string, unknown>).packages = []; (c as Record<string, unknown>).fresh = 1; delete (c as Record<string, unknown>).company; });
    expect(next).toEqual({ packages: [], fresh: 1, catalog: cfg().catalog });
    expect(was).toEqual(cfg());
  });
});

describe("what differs from the published settings", () => {
  it("is asked once for the same two parts, and again for a new one", () => {
    const differ = cfgDiffer(), a = { v: 1 }, b = { v: 1 }, spy = vi.spyOn(JSON, "stringify");
    expect([differ("k", a, b), differ("k", a, b)]).toEqual([false, false]);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(differ("k", { v: 2 }, b)).toBe(true);
    spy.mockRestore();
  });

  it("reads the published text once until it changes", () => {
    const read = savedReader(), one = read('{"v":1}');
    expect(read('{"v":1}')).toBe(one);
    expect(read('{"v":2}')).toEqual({ v: 2 });
  });
});
