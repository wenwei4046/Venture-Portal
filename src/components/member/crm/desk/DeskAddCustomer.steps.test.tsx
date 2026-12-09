import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DeskAddCustomer, addedPhoneOf, type AddCustomerSteps, type AddCustomerV } from "./DeskExtras";

const steps = (over: Partial<AddCustomerSteps> = {}): AddCustomerSteps => ({
  sections: [{ id: "lead", title: "Lead", fields: [
    { id: "type", label: "Property type", req: 1, type: "Choice", opts: ["Condo", "Landed"] },
    { id: "budget", label: "Budget", req: 0, type: "Text", ph: "RM" },
  ] }],
  add: vi.fn(async () => "c1"),
  saveInfo: vi.fn(async () => true),
  markWon: vi.fn(async () => ({ id: "c1", won: true, resume: { id: "c1", visitId: "v1" } })),
  setStatus: vi.fn(async () => true),
  done: vi.fn(),
  refuse: vi.fn(),
  ...over,
});
const view = (s: AddCustomerSteps): AddCustomerV => ({ title: "Add customer", go: "Add customer", people: null, me: "me", close: vi.fn(), save: vi.fn(async () => true), steps: s });
const type = (ph: string, v: string) => fireEvent.change(screen.getByPlaceholderText(ph), { target: { value: v } });
const press = async (el: Element) => { await act(async () => { fireEvent.click(el); }); };
const go = () => document.querySelector("[data-add-go]")!;
const save = () => document.querySelector("[data-add-save]")!;

describe("the desktop's Add customer: Customer info, then Won", () => {
  // The owner, 2026-12-09: "只有当save了才会储存" — Next adds nothing; leaving Customer info goes back; Save adds.
  it("Next adds nothing, Customer info's Save adds the customer and keeps the info, then is done", async () => {
    const s = steps();
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "012-345 6789");
    expect(go().textContent).toBe("Next");
    await press(go());
    expect(s.add).not.toHaveBeenCalled();
    expect(document.querySelector("[data-add-step]")!.getAttribute("data-add-step")).toBe("info");
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    await press(screen.getByText("Condo"));
    await press(document.querySelector("[role=dialog]")!.parentElement!);
    expect(s.refuse).not.toHaveBeenCalled();
    expect(document.querySelector("[data-add-step]")!.getAttribute("data-add-step")).toBe("add");
    expect(s.add).not.toHaveBeenCalled();
    await press(go());
    await press(save());
    expect(s.add).toHaveBeenCalledWith("Mr Lim", "012-345 6789", "me");
    expect(s.saveInfo).toHaveBeenCalledWith("c1", { name: "Mr Lim", phone: "+60123456789", type: "Condo" }, "Mr Lim");
    expect(s.markWon).not.toHaveBeenCalled();
    expect(s.done).toHaveBeenCalledWith("c1", "Mr Lim", false);
  });

  it("with Won ticked asks the amount and both files, then marks Won after Customer info", async () => {
    const s = steps();
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    await press(document.querySelector("[data-add-status=won]")!);
    type("e.g. 12,000", "12,000");
    expect((go() as HTMLButtonElement).disabled).toBe(true);
    const [q, b] = Array.from(document.querySelectorAll("[data-won-files] input[type=file]")) as HTMLInputElement[];
    const file = (n: string) => new File(["x"], n, { type: "application/pdf" });
    fireEvent.change(q, { target: { files: [file("quote.pdf")] } });
    fireEvent.change(b, { target: { files: [file("slip.pdf")] } });
    await press(go());
    await press(screen.getByText("Landed"));
    expect(save().textContent).toBe("Save & mark Won");
    await press(save());
    expect(s.markWon).toHaveBeenCalledWith("c1", "Mr Lim", "0123456789", expect.objectContaining({ amount: 12000 }), { id: "c1" });
    expect(s.done).toHaveBeenCalledWith("c1", "Mr Lim", true);
  });

  it("a refused Won comes back to the first step, Mark Won tries again from where it stopped", async () => {
    const markWon = vi.fn()
      .mockResolvedValueOnce({ id: "c1", won: false, resume: { id: "c1", visitId: "v1" } })
      .mockResolvedValueOnce({ id: "c1", won: true, resume: { id: "c1", visitId: "v1" } });
    const s = steps({ markWon, sections: [] });
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    await press(document.querySelector("[data-add-status=won]")!);
    type("e.g. 12,000", "500");
    const [q, b] = Array.from(document.querySelectorAll("[data-won-files] input[type=file]")) as HTMLInputElement[];
    fireEvent.change(q, { target: { files: [new File(["x"], "q.pdf")] } });
    fireEvent.change(b, { target: { files: [new File(["x"], "s.pdf")] } });
    await press(go());
    await press(save());
    expect(go().textContent).toBe("Mark Won");
    expect(screen.getByText("Mr Lim is added. Mark Won again to save the sale.")).toBeTruthy();
    await press(go());
    expect(markWon).toHaveBeenLastCalledWith("c1", "Mr Lim", "0123456789", expect.anything(), { id: "c1", visitId: "v1" });
    expect(s.done).toHaveBeenCalledWith("c1", "Mr Lim", true);
  });

  it("New chat (no steps) adds at once, as before", async () => {
    const v: AddCustomerV = { ...view(steps()), title: "New chat", go: "Start chat", steps: null };
    render(<DeskAddCustomer v={v} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    expect(go().textContent).toBe("Start chat");
    await press(go());
    expect(v.save).toHaveBeenCalledWith("Mr Lim", "0123456789", "me");
  });

  it("keeps the phone as crm_add_contact does", () => {
    expect(addedPhoneOf("012-345 6789")).toBe("+60123456789");
    expect(addedPhoneOf("+65 9123 4567")).toBe("+6591234567");
  });
});

// The owner, 2026-12-08: "多一个来源可以让他们写 (Ex: Cold Call, from property list)" and "下一步后不能取消".
describe("the desktop's Add customer: Source, and no cancel after Next", () => {
  it("a Source chip or typed words go to Customer info's save as source", async () => {
    const s = steps();
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    await press(screen.getByText("Property list"));
    expect((document.querySelector("[data-add-source]") as HTMLInputElement).value).toBe("Property list");
    await press(go());
    await press(screen.getByText("Condo"));
    await press(save());
    expect(s.saveInfo).toHaveBeenCalledWith("c1", { name: "Mr Lim", phone: "+60123456789", source: "Property list", type: "Condo" }, "Mr Lim");
  });
  it("after a refused Won, the first step has no Cancel or ×, and the backdrop does not close it", async () => {
    const markWon = vi.fn().mockResolvedValue({ id: "c1", won: false, resume: { id: "c1", visitId: "v1" } });
    const s = steps({ markWon, sections: [] });
    const v = view(s);
    render(<DeskAddCustomer v={v} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    await press(document.querySelector("[data-add-status=won]")!);
    type("e.g. 12,000", "500");
    const [q, b] = Array.from(document.querySelectorAll("[data-won-files] input[type=file]")) as HTMLInputElement[];
    fireEvent.change(q, { target: { files: [new File(["x"], "q.pdf")] } });
    fireEvent.change(b, { target: { files: [new File(["x"], "s.pdf")] } });
    await press(go());
    await press(save());
    expect(go().textContent).toBe("Mark Won");
    expect(screen.queryByText("Cancel")).toBeNull();
    expect(screen.queryByText("Close")).toBeNull();
    expect(screen.queryByLabelText("Close")).toBeNull();
    await press(document.querySelector("[role=dialog]")!.parentElement!);
    expect(v.close).not.toHaveBeenCalled();
    expect(s.done).not.toHaveBeenCalled();
  });
});

// The owner, 2026-12-09: "won 那边改成status (New, Follow Up, won ,lost)".
describe("the desktop's Add customer: Status", () => {
  it("Follow up is set after Customer info's Save", async () => {
    const s = steps({ sections: [] });
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    expect(Array.from(document.querySelectorAll("[data-add-status]")).map(x => x.textContent)).toEqual(["New", "Follow up", "Won", "Lost"]);
    await press(document.querySelector("[data-add-status=follow_up]")!);
    await press(go());
    await press(save());
    expect(s.setStatus).toHaveBeenCalledWith("c1", "follow_up", null);
    expect(s.done).toHaveBeenCalledWith("c1", "Mr Lim", false, "follow_up");
  });
  it("Lost asks why before Next", async () => {
    const s = steps({ sections: [] });
    render(<DeskAddCustomer v={view(s)} />);
    type("e.g. Tan Mei Ling", "Mr Lim"); type("012-345 6789", "0123456789");
    await press(document.querySelector("[data-add-status=lost]")!);
    expect((go() as HTMLButtonElement).disabled).toBe(true);
    await press(document.querySelector("[data-lost-reason=too_expensive]")!);
    await press(go());
    await press(save());
    expect(s.setStatus).toHaveBeenCalledWith("c1", "lost", { reason: "too_expensive", note: undefined });
    expect(s.done).toHaveBeenCalledWith("c1", "Mr Lim", false, "lost");
  });
});
