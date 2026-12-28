import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { protoData, protoFixture } from "./fixtures/proto";
import RevenueApp from "./RevenueApp";

// One row of the computer's sidebar is lit, the page on screen (2026-12-28 — Product List and Quote settings both were).
const nav = vi.hoisted(() => ({ path: "/member" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} }),
}));
vi.mock("@/app/(member)/member/actions", () => ({}));
vi.mock("@/app/(member)/member/rooms-actions", () => ({}));
vi.mock("@/app/(member)/member/docs-actions", () => ({}));
vi.mock("@/app/(member)/member/it-actions", () => ({}));
vi.mock("@/app/(member)/member/share-actions", () => ({}));
vi.mock("@/app/(member)/member/not-mine-actions", () => ({}));
vi.mock("@/app/(member)/member/comm-ratio-actions", () => ({}));
vi.mock("@/app/(member)/member/arena-actions", () => ({}));
vi.mock("@/app/(member)/member/kpi-summary-actions", () => ({}));
vi.mock("@/app/(member)/member/ir-quote-actions", () => ({
  loadIrQuote: vi.fn(async () => ({ ok: false, error: "the preview reads nothing" })),
  searchIrQuoteCustomers: vi.fn(),
}));
vi.mock("./irq/IrQuoteScreens", () => ({
  IrQuoteScreen: (p: { inApp: boolean; offline?: unknown; onSettings?: unknown }) => (
    <div data-testid="irq-quote" data-in-app={String(p.inApp)} data-offline={String(!!p.offline)} data-settings={String(!!p.onSettings)} />
  ),
  IrQuoteSettingsScreen: (p: { phone: boolean }) => <div data-testid="irq-settings" data-phone={String(p.phone)} />,
}));

class NoResize { observe() {} unobserve() {} disconnect() {} }
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const app = () => <RevenueApp initialData={protoData()} initialSearch="?department=ir&page=today" today="2026-10-03" fixture={protoFixture()} productList={{ group: "PRINCIPAL", audience: "Principal only" }} />;
const aside = () => document.querySelector("aside")!;
const lit = () => [...aside().querySelectorAll('[aria-current="page"]')].map(b => b.textContent);
const press = (name: string) => fireEvent.click([...aside().querySelectorAll("button")].find(b => b.textContent === name)!);

describe("the sidebar's lit row", () => {
  it("is Quote settings alone, then the Product List alone, then Quote settings again", () => {
    nav.path = "/member";
    window.history.replaceState(null, "", "/member?department=ir&page=today");
    const view = render(app());
    expect(lit()).toEqual(["Today"]);
    press("Quote settings");
    expect(screen.getByTestId("irq-settings")).toBeTruthy();
    expect(lit()).toEqual(["Quote settings"]);

    press("Product List");
    nav.path = "/member/products"; // the router's page arrives
    view.rerender(app());
    expect(lit()).toEqual(["Product List"]);

    press("Quote settings");
    expect(lit()).toEqual(["Product List"]); // until the page changes
    nav.path = "/member";
    view.rerender(app());
    expect(screen.getByTestId("irq-settings")).toBeTruthy();
    expect(lit()).toEqual(["Quote settings"]);
  });
});
