import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { CrmTemplate } from "@/lib/member/crm-data";
import { formTemplateFrom, settingsFrom } from "@/lib/member/crm-data";
import { DeskFormTemplate } from "./DeskFormTemplate";
import { formTemplateOptions, formTemplateSaved, formTemplateVM } from "./vm/form-template";

// Settings › Cold lead templates' "Send a template when a form comes in" (2026-11-30, mig 20261130041254).
const t = (id: string, name: string, extra: Partial<CrmTemplate> = {}): CrmTemplate =>
  ({ id, name, ch: "whatsapp", st: "approved", body: "Hi {name}", on: false, metaName: `crm_${id}`, language: "en", reason: null, ...extra });
const TPLS = [t("zh", "华语 Welcome", { language: "zh_CN" }), t("en", "English welcome"), t("ms", "Selamat datang"),
  t("draft", "Draft one", { st: "draft", metaName: null }), t("msgr", "Messenger one", { ch: "messenger" }),
  t("grr", "GRR video", { source: "meta", parts: { header: { format: "VIDEO" } } })];

describe("the box's view model", () => {
  it("offers Approved WhatsApp templates only, by name", () => {
    expect(formTemplateOptions(TPLS).map(o => [o.id, o.file])).toEqual([["en", false], ["grr", true], ["ms", false], ["zh", false]]);
  });
  it("a saved pick no longer on the list reads Don't send; nothing saved reads off", () => {
    const opts = formTemplateOptions(TPLS);
    expect(formTemplateSaved({ on: true, zh: "zh", en: "draft", other: "gone" }, opts)).toEqual({ on: true, zh: "zh", en: null, other: null });
    expect(formTemplateSaved(null, opts)).toEqual({ on: false, zh: null, en: null, other: null });
  });
  it("is read softly from crm_settings_read: the sub-department's own row, nothing before the migration", () => {
    const ft = { on: true, zh: "zh", en: null, other: "ms" };
    expect(settingsFrom({ scope: "IR", bySub: { IR: { formTemplate: ft } } }).formTemplate).toEqual(ft);
    expect(settingsFrom({ scope: "IR", bySub: { IR: {} } })).not.toHaveProperty("formTemplate");
    expect(settingsFrom({})).not.toHaveProperty("formTemplate");
    expect(formTemplateFrom("x")).toBeNull();
    expect(formTemplateFrom({ on: "yes", zh: 3 })).toEqual({ on: false, zh: null, en: null, other: null });
  });
});

describe("DeskFormTemplate", () => {
  it("draws the title, the sub-text, the switch and the three dropdowns with Don't send", () => {
    render(<DeskFormTemplate v={formTemplateVM(TPLS, null, true, async () => true)} />);
    expect(screen.getByText("Send a template when a form comes in")).toBeTruthy();
    expect(screen.getByText(/Sent straight away to a customer who fills in an Instant Form, in the language they picked\. Only Approved templates can be picked\./)).toBeTruthy();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    for (const l of ["Chinese", "English", "Other languages"]) {
      const s = screen.getByLabelText(l) as HTMLSelectElement;
      expect([...s.options].map(o => o.text)).toEqual(["Don't send", "English welcome", "GRR video", "Selamat datang", "华语 Welcome"]);
    }
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("one Save sends the switch and the three picks together", async () => {
    const save = vi.fn(async () => true);
    render(<DeskFormTemplate v={formTemplateVM(TPLS, null, true, save)} />);
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.change(screen.getByLabelText("Chinese"), { target: { value: "zh" } });
    fireEvent.change(screen.getByLabelText("English"), { target: { value: "en" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ on: true, zh: "zh", en: "en", other: null }));
  });

  it("says a picked template with a file header is not sent by itself", () => {
    render(<DeskFormTemplate v={formTemplateVM(TPLS, { on: true, zh: null, en: null, other: "grr" }, true, async () => true)} />);
    expect(screen.getByText(/not sent by itself/)).toBeTruthy();
  });

  it("without CRM · Manage: read only, no Save", () => {
    render(<DeskFormTemplate v={formTemplateVM(TPLS, { on: true, zh: "zh", en: null, other: null }, false, async () => true)} />);
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Chinese") as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("nothing to draw without its view model (the prototype harness)", () => {
    const { container } = render(<DeskFormTemplate v={null} />);
    expect(container.innerHTML).toBe("");
  });
});
