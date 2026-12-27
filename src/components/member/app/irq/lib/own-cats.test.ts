import { describe, expect, it } from "vitest";
import { catNameError, catOf, withOwnCats } from "./own-cats";
import { convertPayload } from "./conts";

const cats = [{ name: "LIVING AREA", section: "furn" }, { name: "DINING AREA", section: "furn" }, { name: "SERVICES & OTHERS", section: "serv" }];
const own = [{ id: "o1", name: "Master room", section: "furn" }, { id: "o2", name: "2nd room", section: "furn" }, { id: "o3", name: "Extra works", section: "serv" }];
const all = withOwnCats(cats, own, c => c.section);

describe("a quotation's own categories", () => {
  it("stand last under the tab they were added on, in the order added; the room type's keep their places", () => {
    expect(all.map(c => [c.name, c.key])).toEqual([["LIVING AREA", 0], ["DINING AREA", 1], ["MASTER ROOM", "o1"], ["2ND ROOM", "o2"], ["SERVICES & OTHERS", 2], ["EXTRA WORKS", "o3"]]);
    expect(catOf(all, 2)?.name).toBe("SERVICES & OTHERS");
    expect(catOf(all, "o2")?.name).toBe("2ND ROOM");
    expect(catOf(all, "gone")).toBeUndefined();
    expect(cats).toHaveLength(3);
    expect(withOwnCats(cats, undefined, c => c.section).map(c => c.key)).toEqual([0, 1, 2]);
  });

  it("need a name nothing else has", () => {
    expect(catNameError("  ", all)).toBe("Type a name");
    expect(catNameError(" master ROOM ", all)).toBe("master ROOM is already there");
    expect(catNameError("x".repeat(41), all)).toBe("At most 40 characters");
    expect(catNameError("主人房", all)).toBe("");
  });

  it("go to The Conts as rooms of their own, the others under the right name", () => {
    const line = (ci: number | string, name: string) => ({ ci, name, code: name, cost: 100, qty: 1, src: "conts" });
    const q = convertPayload({ ref: "r", lines: [line("o1", "FAN"), line(2, "CLEAN"), line(0, "SOFA")], cats: all, items: [], cust: {}, crm: {}, money: { disc: 0, total: 300, xrows: [], adjust: [], xTitle: "" } });
    expect(q.rooms.map(r => [r.name, r.lines[0].name])).toEqual([["MASTER ROOM", "FAN"], ["SERVICES & OTHERS", "CLEAN"], ["LIVING AREA", "SOFA"]]);
  });
});
