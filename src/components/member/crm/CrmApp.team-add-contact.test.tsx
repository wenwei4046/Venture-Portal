import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CrmApp from "./CrmApp";

// The owner, 2026-12-08: "手机版也要有可以加contact" — the phone's Team side (where the Principal and the Director open) had no
// way to add a customer; Mine's Contacts had the +. Team › Contacts now has the same + and opens Mine's Contacts with Add
// customer, the one flow (Name · Phone · Source · Won, then Customer info). On the demo's data.
vi.mock("@/app/(member)/member/crm-actions", () => ({}));

class NoResize { observe() {} unobserve() {} disconnect() {} }
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });

async function tap(el: Element | null) {
  expect(el).not.toBeNull();
  fireEvent.click(el!);
  await act(async () => {});
}

describe("Team › Contacts' +", () => {
  it("opens Mine's Contacts with Add customer, Source and all", async () => {
    window.history.replaceState({}, "", "/member/preview?crmAs=boss");
    render(<CrmApp live={false} salesperson="You" onExit={() => {}} />);
    await act(async () => {});
    await tap(screen.getAllByText("Inbox", { exact: true }).find(e => e.closest("nav")) ?? null);
    await tap(screen.getByTitle("Contacts"));
    expect(screen.getByRole("heading", { name: "Contacts" })).toBeInTheDocument();
    expect(document.querySelector("[data-add-sheet]")).toBeNull();
    await tap(document.querySelector("[data-add-customer]"));
    expect(document.querySelector("[data-add-sheet]")).not.toBeNull();
    expect(document.querySelector("[data-add-source]")).not.toBeNull();
    expect(screen.getByText("Cold call")).toBeInTheDocument();
  });
});
