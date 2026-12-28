import { describe, expect, it, vi } from "vitest";
import { SettingsLogic } from "./SettingsLogic";

/* eslint-disable @typescript-eslint/no-explicit-any */
const screen = (answer: object) => {
  const s = new (SettingsLogic as unknown as new (p: object) => any)({ addCrmField: vi.fn(async () => answer) });
  s.setState = (x: any) => { s.state = { ...s.state, ...(typeof x === "function" ? x(s.state) : x) }; };
  s.state = { ...s.state, lib: { CRM_FIELDS: [{ id: "name" }] }, cfg: { custInfo: { crm: {}, own: [] } }, erpOpen: true };
  return s;
};

describe("From CRM › + (2026-12-28)", () => {
  it("lists the CRM's fields as they are now, and leaves the quote's own field as it is", async () => {
    const s = screen({ ok: true, data: [{ id: "name" }, { id: "building" }] });
    await s.addErpField({ id: "building", label: "Building" });
    expect(s.state.lib.CRM_FIELDS).toHaveLength(2);
    expect(s.state).toMatchObject({ erpOpen: false, erpBusy: false, notice: "Building is now asked in the CRM" });
    expect(s.state.cfg.custInfo.crm).toEqual({});
  });
  it("shows one the quote does not have, once published", async () => {
    const s = screen({ ok: true, data: [{ id: "name" }, { id: "email" }] });
    await s.addErpField({ id: "email", label: "Email" });
    expect(s.state.cfg.custInfo.crm.email).toEqual({ show: true, print: false });
  });
  it("changes nothing when the CRM refuses", async () => {
    const s = screen({ ok: false, error: "No." });
    await s.addErpField({ id: "email", label: "Email" });
    expect(s.state).toMatchObject({ notice: "No.", erpBusy: false, erpOpen: true });
    expect(s.state.lib.CRM_FIELDS).toHaveLength(1);
  });
});
