import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as quoteDoc from "../lib/quote-doc";
import seedPackages from "../data/packages.json";
import seedCatalog from "../data/catalog.json";
import { SettingsLogic } from "./SettingsLogic";

// Quote settings › Customer info (the user, 2026-12-30: "让我灵活可以调整，比方调整顺序，下拉式的内容").
/* eslint-disable @typescript-eslint/no-explicit-any */
function open() {
  const s = new (SettingsLogic as unknown as new (p: object) => any)({});
  const cfg = quoteDoc.load(seedPackages, seedCatalog, "irq.test.none") as any;
  s.setState = (x: any) => { s.state = { ...s.state, ...(typeof x === "function" ? x(s.state) : x) }; };
  s.state = { ...s.state, lib: quoteDoc, base: {}, cfg, savedJson: JSON.stringify(cfg), tab: "cust", pid: cfg.packages[0]?.id };
  const view = render(s.renderVals().ciFields);
  const draw = () => view.rerender(s.renderVals().ciFields);
  return { s, draw, press: (name: string | RegExp, role = "button") => { fireEvent.click(screen.getByRole(role, { name })); draw(); },
    order: () => [...view.container.querySelectorAll("[data-field]")].map(e => e.getAttribute("data-field")), ci: () => s.state.cfg.custInfo };
}

describe("Customer info's one list", () => {
  it("has Property type, Project and Layout, and no Unit location", () => {
    const { order } = open();
    expect(order()).toEqual(expect.arrayContaining(["type", "so-project", "so-layout"]));
    expect(order()).not.toContain("loc");
  });
  it("moves a field with the arrow keys, and the form's preview with it", () => {
    const { s, draw, order } = open(), at = order().indexOf("so-layout");
    fireEvent.keyDown(screen.getByRole("button", { name: "Move Layout" }), { key: "ArrowUp" }); draw();
    expect(order().indexOf("so-layout")).toBe(at - 1);
    const preview = s.renderVals().ciPrevForm.map((f: any) => f.label);
    expect(preview.indexOf("Layout")).toBeLessThan(preview.indexOf("Project"));
  });
  it("adds, renames and deletes a choice", () => {
    const { ci, draw, press } = open(), opts = () => ci().own.find((f: any) => f.so === "layout").opts;
    press("Layout choices");
    fireEvent.change(screen.getByLabelText("New choice"), { target: { value: "Penthouse" } });
    press("Add: New choice");
    expect(opts().at(-1)).toBe("Penthouse");
    press("Delete Studio");
    expect(opts()).not.toContain("Studio");
    fireEvent.change(screen.getByLabelText("Choice 1"), { target: { value: "1R 1B" } }); draw();
    expect(opts()[0]).toBe("1R 1B");
    press("Property type choices");
    press("Delete Commercial");
    expect(ci().crm.type.opts).toEqual(["Condo", "Landed", "Serviced apartment", "Other"]);
  });
  it("deletes on the second press; a CRM field can be put back", () => {
    const { order, press } = open();
    press("Delete Phone"); expect(order()).toContain("phone");
    press("Press again to delete Phone"); expect(order()).not.toContain("phone");
    press("Add a CRM field"); press("+ Phone");
    expect(order()).toContain("phone");
  });
  it("turns a new field into a drop-down", () => {
    const { ci, draw, press } = open();
    fireEvent.change(screen.getByLabelText("New field"), { target: { value: "Race" } });
    press("Add: New field");
    fireEvent.change(screen.getByLabelText("Race answer type"), { target: { value: "choice" } }); draw();
    expect(screen.getByRole("group", { name: "Race choices" })).toBeTruthy();
    expect(ci().own.at(-1)).toMatchObject({ label: "Race", type: "choice", opts: [] });
  });
});
