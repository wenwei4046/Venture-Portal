import { describe, expect, it } from "vitest";
import { asChoice, choicesOf, custRows, LAYOUTS, layoutOf, moved, newOwn, PROPERTY_TYPES, readyCustInfo, soAnswer, type CustInfo } from "./cust-fields";
import { defaultCustInfo } from "./quote-doc";

const CRM = [{ id: "name", label: "Name", core: true }, { id: "phone", label: "Phone" }, { id: "type", label: "Property type" }, { id: "loc", label: "Unit location" }, { id: "building", label: "Building" }];
const shown = { show: true, print: true };
// Production's settings on 2026-12-31: Project and Layout typed by hand, free text.
const live = (): CustInfo => ({ crm: { phone: shown, type: shown, loc: shown }, own: [{ id: "building", label: "Building", core: true }, { id: "cf-p", label: "project ", type: "short", print: true }, { id: "cf-l", label: "Layout", type: "short", print: true }] });
const ids = (ci: CustInfo) => custRows(ci, CRM).map(r => r.id);

describe("settings saved before the one list", () => {
  it("get The Conts' choices, lose Unit location and keep the fields already typed", () => {
    const before = live(), ci = readyCustInfo(before);
    expect(ci.crm.type).toEqual({ ...shown, opts: PROPERTY_TYPES });
    expect(ci.crm.loc).toEqual({ show: false, print: false });
    expect(ci.own.map(f => [f.id, f.so, f.type, f.opts])).toEqual([["building", undefined, undefined, undefined], ["cf-p", "project", "short", undefined], ["cf-l", "layout", "choice", LAYOUTS]]);
    expect(before).toEqual(live());
  });
  it("gain Project and Layout when there are none", () => {
    expect(readyCustInfo(defaultCustInfo() as CustInfo).own.filter(f => f.so).map(f => [f.label, f.print])).toEqual([["Project", true], ["Layout", false]]); // LAYOUT is on the quotation already
  });
  it("are brought over once: what the Principal then takes away or renames stays so", () => {
    const ci = readyCustInfo(live());
    const after = { ...ci, crm: { ...ci.crm, loc: shown }, own: ci.own.filter(f => f.so !== "layout").map(f => (f.so ? { ...f, label: "Development" } : f)) };
    expect(readyCustInfo(after)).toBe(after);
    expect(soAnswer(after, { "ci_cf-p": " Astrum " }, "project")).toBe("Astrum");
    expect(soAnswer(after, { "ci_cf-l": "Studio" }, "layout")).toBe("");
  });
});

describe("the one list", () => {
  it("asks Building once, filled by the CRM, and leaves out what is not shown", () => {
    const ci = readyCustInfo(live()), rows = custRows(ci, CRM);
    expect(rows.map(r => r.id)).toEqual(["name", "phone", "type", "building", "cf-p", "cf-l"]);
    expect(rows.find(r => r.id === "building")).toMatchObject({ from: "own", linked: true });
  });
  it("follows the order set, a field added later after the one it always followed", () => {
    const ci = { ...readyCustInfo(live()), order: ["cf-l", "name", "gone", "type"] };
    expect(ids(ci)).toEqual(["cf-l", "name", "phone", "type", "building", "cf-p"]);
    expect(ids({ ...ci, order: ["type", "name"] }).sort()).toEqual(ids(ci).sort());
    expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moved(["a"], 0, 1)).toEqual(["a"]);
  });
  it("offers a drop-down's choices without a blank or a repeat, and keeps an answer no longer on it", () => {
    const ci = readyCustInfo(live()), at = (id: string) => custRows(ci, CRM).find(r => r.id === id)!;
    ci.own[2].opts = ["Studio", " ", "Studio ", "Loft"];
    expect(choicesOf(ci, at("cf-l"))).toEqual(["Studio", "Loft"]);
    expect(choicesOf(ci, at("type"))).toEqual(PROPERTY_TYPES);
    expect(choicesOf(ci, at("phone"))).toBeNull();
    expect([asChoice(["Condo"], "CONDO "), asChoice(["Condo"], "Shoplot"), asChoice(["Condo"], null)]).toEqual(["Condo", "Shoplot", ""]);
  });
  it("makes a new field named Layout the sales order's, while there is none", () => {
    const none: CustInfo = { v: 2, crm: {}, own: [] };
    expect(newOwn(none, "x", "Layout")).toMatchObject({ so: "layout", type: "choice", opts: LAYOUTS });
    expect(newOwn(readyCustInfo(live()), "x", "Layout").so).toBeUndefined();
    expect(newOwn(none, "x", "Race").type).toBe("short");
  });
  it("reads a room type's rooms in The Conts' words", () => {
    expect([layoutOf({ beds: "3", baths: 2 }), layoutOf({ beds: "3+1", baths: "2" }), layoutOf(null)]).toEqual(["3 bed 2 bath", "", ""]);
  });
});
