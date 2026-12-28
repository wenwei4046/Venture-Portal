import { describe, expect, it } from "vitest";
import { ERP_FIELDS, filledFrom, withErpField } from "./erp-fields";
import { convertPayload } from "./conts";
import { QuoteLogic } from "../logic/QuoteLogic";

const f = (id: string) => ERP_FIELDS.find(x => x.id === id)!;
const form = () => [
  { title: "Contact", fields: [{ id: "name", label: "Name" }, { id: "phone", label: "Phone" }, { id: "last", label: "Last chat", sys: 1 }] },
  { title: "Property", fields: [{ id: "type", label: "Property type" }, { id: "loc", label: "Unit location" }, { id: "req", label: "Requirement" }] },
];
const ids = (s: { fields?: { id: string }[] }[]) => s.map(x => (x.fields ?? []).map(y => y.id));

describe("a field The Conts takes, added to the CRM's Customer form", () => {
  it("goes in its own section, beside what it belongs with, and nothing else moves", () => {
    const a = withErpField(form(), f("building"));
    expect(ids(a)).toEqual([["name", "phone", "last"], ["type", "loc", "building", "req"]]);
    expect(ids(withErpField(a, f("unit")))[1]).toEqual(["type", "loc", "building", "unit", "req"]);
    expect(ids(withErpField(form(), f("email")))[0]).toEqual(["name", "phone", "email", "last"]);
  });
  it("is added once", () => {
    const a = withErpField(form(), f("building"));
    expect(withErpField(a, f("building"))).toEqual(a);
  });
  it("still finds a place on a form without its neighbours", () => {
    expect(ids(withErpField([{ title: "A", fields: [{ id: "name", label: "Name" }] }], f("building")))).toEqual([["name", "building"]]);
  });
});

describe("the CRM's answer in the quote", () => {
  it("fills the field, keeps what was typed when the CRM is empty, never the customer before's", () => {
    expect(filledFrom("", "Tower A", undefined)).toBe("Tower A");
    expect(filledFrom("Typed", "", undefined)).toBe("Typed");
    expect(filledFrom("Tower A", "", "Tower A")).toBe("");
  });

  it("is asked once, filled on picking a customer, and goes to The Conts", () => {
    const q = new (QuoteLogic as unknown as new (p: object) => Record<string, any>)({}); // eslint-disable-line @typescript-eslint/no-explicit-any
    q.setState = (s: any) => { q.state = { ...q.state, ...(typeof s === "function" ? s(q.state) : s) }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    q.flash = () => {};
    q.lib = { CRM_FIELDS: [{ id: "name", label: "Name", core: true }, { id: "building", label: "Building" }, { id: "email", label: "Email" }], billOn: () => false };
    q.cfg = { custInfo: { crm: { email: { show: true }, building: { show: true } }, own: [{ id: "building", label: "Building", core: true }] }, doc: { blocks: [] } };
    q.pickCrm({ id: "1", name: "Sample", building: "Tower A", unit: "A-1", email: "a@example.com" });
    expect(q.state.cust).toMatchObject({ att: "Sample", building: "Tower A", unit: "A-1" });
    const labels = q.custView(() => () => {}).custFields.map((x: { label: string }) => x.label);
    expect(labels).toEqual(["Name", "Email", "Building"]);
    const so = convertPayload({ ref: "r", lines: [], cats: [], money: { disc: 0, total: 0, xrows: [], adjust: [], xTitle: "" }, items: [], cust: q.state.cust, crm: q.state.crm });
    expect(so.customer).toMatchObject({ building: "Tower A", unitNo: "A-1", email: "a@example.com" });
    q.pickCrm({ id: "2", name: "Other" });
    expect(q.state.cust).toMatchObject({ building: "", unit: "" });
  });
});
