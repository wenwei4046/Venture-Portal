import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { CrmTemplate } from "@/lib/member/crm-data";
import { chatMessage, settingsFrom } from "@/lib/member/crm-data";
import { autoWord } from "../shared/auto-word";
import { DeskFollowUp } from "./DeskFollowUp";
import { followUpVM } from "./vm/follow-up";

// Settings › Cold lead templates' "Follow up by itself" (2026-12-22, mig 20261222080000).
const t = (id: string, name: string): CrmTemplate => ({ id, name, ch: "whatsapp", st: "approved", body: "Hi", on: false, metaName: `crm_${id}`, language: "en", reason: null });
const TPLS = [t("a", "Followup"), t("b", "Promo")];
const F = { on: true, d3: { zh: "a", en: null }, d5: { zh: null, en: "gone" } };

describe("DeskFollowUp", () => {
  it("one Save sends the switch and the four picks; a pick no longer on the list reads Don't send", async () => {
    const save = vi.fn(async () => true);
    render(<DeskFollowUp v={followUpVM(TPLS, F, true, save)} />);
    expect((screen.getByLabelText("Day 5 · English") as HTMLSelectElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Day 5 · English"), { target: { value: "b" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ on: true, d3: { zh: "a", en: null }, d5: { zh: null, en: "b" } }));
  });
  it("off and read only without CRM · Manage; nothing without its view model", () => {
    const { container } = render(<DeskFollowUp v={null} />);
    expect(container.innerHTML).toBe("");
    render(<DeskFollowUp v={followUpVM(TPLS, null, false, async () => true)} />);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
  it("is read from the sub-department's own row, and its message says the day", () => {
    expect(settingsFrom({ scope: "IR", bySub: { IR: { followUp: { ...F, since: "x" } } } }).followUp).toEqual(F);
    expect(settingsFrom({})).not.toHaveProperty("followUp");
    const m = chatMessage({ id: "1", contact_id: "c", direction: "out", kind: "template", body: "Hi", auto: true, sent_at: "2026-12-22T03:00:00Z", status: "sent", follow_day: 3 } as never, "whatsapp");
    expect(autoWord(m)).toBe("Auto · Day 3");
  });
});
