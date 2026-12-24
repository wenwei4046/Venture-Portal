import { describe, expect, it } from "vitest";
import { QuoteLogic } from "./QuoteLogic";

// The user, 2026-11-24: items come from b2b or the company's Excel price list; Change item / Add item pick the source
// first ("先选来源，再选品项"), and a source switched off in Quote settings offers nothing.
type Sources = { list: string[]; cur: string; home: string };
const P = QuoteLogic.prototype as unknown as { sheetSources: (this: object, st: object, pkg: object) => Sources };
const catalog = (sources = {}) => ({
  sources,
  kinds: { sofa: { label: "Sofa", url: "https://b2b" }, "xl-paint": { label: "WALL & PAINTING", src: "excel" } },
  items: [
    { id: "c1", kind: "sofa", code: "232114", name: "HIACE SOFA", cost: 1290, url: "https://b2b/p" },
    { id: "x1", src: "excel", kind: "xl-paint", code: "PW-01", name: "Paint", cost: 4.94 },
    { id: "x2", src: "excel", kind: "xl-paint", code: "PW-02", name: "Fluted Panel", cost: 499.85, paused: true },
  ],
});
const pkg = { cats: [{ label: "Living", items: [{ kind: "sofa" }] }, { label: "Painting", items: [{ kind: "xl-paint" }] }] };
const at = (st: Record<string, unknown>) => P.sheetSources.call({}, { lines: [], sheetSrc: null, ...st }, pkg);

// The user, 2026-12-24: "Partiton door 放上quote,提醒我补价格" — listed without a price, and never added at RM 0.
describe("one of IR's own items with no price yet", () => {
  it("asks for a price instead of going on the quotation", () => {
    const applied: unknown[] = [], said: string[] = []; let custom: Record<string, string> = { code: "", name: "", cost: "" };
    const it2 = { code: "RN-PARTITION-DOOR", name: "PARTITION DOOR", cost: null as number | null, noPrice: true };
    const self = { apply: (x: unknown) => applied.push(x), flash: (t: string) => said.push(t), setState: (fn: (s: object) => { custom: typeof custom }) => { custom = fn({ custom }).custom; } };
    const press = (QuoteLogic.prototype as unknown as { applyPriced: (this: object, x: object) => void }).applyPriced;
    press.call(self, it2);
    expect(applied).toEqual([]);
    expect(custom).toEqual({ code: "RN-PARTITION-DOOR", name: "PARTITION DOOR", cost: "" });
    expect(said[0]).toContain("no price yet");
    press.call(self, { ...it2, cost: 780, noPrice: false });
    expect(applied).toHaveLength(1);
  });
});

describe("the item sheet's source", () => {
  it("offers Manual — items added by hand — as a source of its own, with its own switch (2026-11-25)", () => {
    const c = catalog() as unknown as { kinds: Record<string, object>; items: object[]; sources: object }; c.kinds["air"] = { label: "Airbnb Service" }; c.items.push({ id: "m1", kind: "air", code: "", name: "Linens Set", cost: 600 });
    const p2 = { cats: [...pkg.cats, { label: "Airbnb", items: [{ kind: "air" }] }] };
    const at2 = (st: Record<string, unknown>) => P.sheetSources.call({}, { lines: [], sheetSrc: null, ...st }, p2);
    expect(at2({ catalog: c, sheet: { mode: "add", ci: 2 } })).toEqual({ list: ["b2b", "excel", "manual"], cur: "manual", home: "manual" });
    c.sources = { manual: { off: true } };
    expect(at2({ catalog: c, sheet: { mode: "add", ci: 2 } })).toMatchObject({ list: ["b2b", "excel"], cur: "b2b" });
  });

  it("offers the Airbnb list as a source of its own, opening there on its own category (2026-11-29)", () => {
    const c = catalog() as unknown as { kinds: Record<string, object>; items: object[]; sources: object };
    c.kinds["ab-kitchen-items"] = { label: "Kitchen Items", src: "airbnb" }; c.items.push({ id: "ab1", src: "airbnb", kind: "ab-kitchen-items", code: "", name: "BOWL (15CM)", cost: 3.5 });
    const p2 = { cats: [...pkg.cats, { label: "Kitchen", items: [{ kind: "ab-kitchen-items" }] }] };
    const at2 = (st: Record<string, unknown>) => P.sheetSources.call({}, { lines: [], sheetSrc: null, ...st }, p2);
    expect(at2({ catalog: c, sheet: { mode: "add", ci: 2 } })).toEqual({ list: ["b2b", "excel", "airbnb"], cur: "airbnb", home: "airbnb" });
    c.sources = { airbnb: { off: true } };
    expect(at2({ catalog: c, sheet: { mode: "add", ci: 2 } })).toMatchObject({ list: ["b2b", "excel"], cur: "b2b" });
  });

  it("offers both sources and opens on the category's own", () => {
    expect(at({ catalog: catalog(), sheet: { mode: "add", ci: 0 } })).toEqual({ list: ["b2b", "excel"], cur: "b2b", home: "b2b" });
    expect(at({ catalog: catalog(), sheet: { mode: "add", ci: 1 } })).toMatchObject({ cur: "excel", home: "excel" });
  });

  it("opens Change item on the line's own source, and keeps what was picked", () => {
    const lines = [{ id: "L1", kind: "xl-paint" }];
    expect(at({ catalog: catalog(), lines, sheet: { mode: "swap", id: "L1" } })).toMatchObject({ cur: "excel" });
    expect(at({ catalog: catalog(), lines, sheet: { mode: "swap", id: "L1" }, sheetSrc: "b2b" })).toMatchObject({ cur: "b2b", home: "excel" });
  });

  it("leaves out a source switched off", () => {
    expect(at({ catalog: catalog({ excel: { off: true } }), sheet: { mode: "add", ci: 1 } })).toEqual({ list: ["b2b"], cur: "b2b", home: "excel" });
    expect(at({ catalog: catalog({ b2b: { off: true } }), sheet: { mode: "add", ci: 0 }, sheetSrc: "b2b" })).toMatchObject({ list: ["excel"], cur: "excel" });
  });
});
