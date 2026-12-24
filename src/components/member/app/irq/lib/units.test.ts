import { describe, expect, it } from "vitest";
import { lineUnit, per, unitWord } from "./units";

describe("a price's unit", () => {
  it("reads as one of the thing", () => {
    expect(["SQFT", "Per sqft", "per wall", "1 PCS", "1 PFR", "3 PCS", "2nd wall +", "UNIT"].map(unitWord)).toEqual(["sqft", "sqft", "wall", "pcs", "pfr", "3 pcs", "2nd wall +", "unit"]);
    expect(["", "-", "A", "BASIC", null, undefined].map(unitWord)).toEqual(["", "", "", "", "", ""]);
    expect([per("sqft"), per("")]).toEqual([" /\u00a0sqft", ""]);
  });
  it("is the line's own item's, never another row's of the same code", () => {
    const items = [
      { src: "excel", code: "EL-05", name: "Aircond 2.0 HP", unit: "UNIT" }, { src: "excel", code: "EL-05", name: "COPPER PIPING LUMPSUM", unit: "-" },
      { src: "excel", code: "RN-02", name: "Plaster Ceiling", unit: "SQFT" }, { src: "conts", code: "RN-02", name: "Other", unit: "LOT" }, { src: "excel", code: "", name: "STUDY TABLE", unit: "1 PFR" },
    ];
    expect(lineUnit({ code: "EL-05", name: "aircond 2.0 hp" }, items)).toBe("unit");
    expect(lineUnit({ code: "EL-05", name: "Renamed" }, items)).toBe("");
    expect(lineUnit({ code: "RN-02", name: "Renamed" }, items)).toBe("sqft");
    expect(lineUnit({ code: "RN-02", name: "Other", src: "conts" }, items)).toBe("lot");
    expect(lineUnit({ name: "Study table" }, items)).toBe("pfr");
    expect(lineUnit({ code: "GONE", unit: "FT", src: "conts" }, items)).toBe("ft");
    expect(lineUnit({ name: "By hand" }, items)).toBe("");
  });
});
