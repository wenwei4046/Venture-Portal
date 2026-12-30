import { describe, expect, it } from "vitest";
import * as lib from "../lib/quote-doc";
import { LAYOUTS, readyCustInfo, type CustInfo } from "../lib/cust-fields";
import { QuoteLogic } from "./QuoteLogic";

// Step 1, the check before Export and the printed details all read Quote settings › Customer info's one list.
/* eslint-disable @typescript-eslint/no-explicit-any */
const P = QuoteLogic.prototype as any;
function quote(change: (ci: CustInfo) => void = () => {}, state: object = {}) {
  const custInfo = readyCustInfo(lib.defaultCustInfo() as unknown as CustInfo); change(custInfo);
  const self: any = { lib, cfg: { custInfo, doc: { blocks: [] } }, props: {}, touch: () => false, flash: () => {}, state: { cust: { att: "Lim", ptype: "" }, crm: {}, extra: {}, selOpen: null, ...state },
    setState(u: any) { self.state = { ...self.state, ...(typeof u === "function" ? u(self.state) : u) }; } };
  const fields = () => P.custView.call(self, () => () => {}).custFields as any[];
  return { self, fields, field: (label: string) => fields().find(f => f.label === label), labels: () => fields().map(f => f.label) };
}

describe("step 1 follows the settings", () => {
  it("asks Property type and Layout as drop-downs, Project as text, and no Unit location", () => {
    const q = quote();
    expect(q.field("Property type").opts.map((o: any) => o.label)).toEqual(["Condo", "Landed", "Serviced apartment", "Commercial", "Other"]);
    expect(q.field("Layout").opts.map((o: any) => o.label)).toEqual(LAYOUTS);
    expect(q.field("Project")).toMatchObject({ isPlain: true, type: "text" });
    expect(q.labels()).not.toContain("Unit location");
  });
  it("closes on a press beside it, without the field's label opening it again", () => {
    const q = quote(), e = new MouseEvent("click", { cancelable: true });
    q.field("Layout").toggle(); expect(q.field("Layout").open).toBe(true);
    q.field("Layout").close(e);
    expect([q.field("Layout").open, e.defaultPrevented]).toEqual([false, true]);
  });
  it("asks them in the order set", () => {
    const q = quote(ci => { ci.order = ["so-layout", "name"]; });
    expect(q.labels().slice(0, 2)).toEqual(["Layout", lib.CRM_FIELDS.find((f: any) => f.id === "name")!.label]);
  });
  it("keeps what is picked, and an answer the list no longer has", () => {
    const q = quote(() => {}, { extra: { "ci_so-layout": "Loft" } });
    expect(q.field("Layout")).toMatchObject({ value: "Loft", selLabel: "Loft" });
    q.field("Layout").opts.find((o: any) => o.label === "Studio").pick();
    expect(q.self.state).toMatchObject({ extra: { "ci_so-layout": "Studio" }, selOpen: null });
    q.field("Property type").opts[2].pick();
    expect(q.self.state).toMatchObject({ crm: { type: "Serviced apartment" }, cust: { ptype: "Serviced apartment" } });
  });
  it("asks for a required one before the quotation goes out", () => {
    const require = (ci: CustInfo) => { ci.own.find(f => f.so === "layout")!.required = true; };
    expect(P.checkReq.call(quote(require).self)).toBeFalsy();
    expect(P.checkReq.call(quote(require, { extra: { "ci_so-layout": "Studio" } }).self)).toBeTruthy();
  });
});
