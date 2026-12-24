import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setWaitingUpdate } from "@/lib/update-moment";
import { initialPanelUi, type PanelUi } from "../panel/ui";
import { initialSalesUi, type SalesUi } from "../sales/ui";
import { initialDeskUi } from "../desk/vm/ctx";
import { navFrameOf } from "./nav-frame";
import { holdsWork, phonePlaceAfterUpdate, useDeskUpdate, usePhoneUpdate } from "./update-place";

function Phone({ ui, panel = initialPanelUi() }: { ui: SalesUi; panel?: PanelUi }) {
  usePhoneUpdate(navFrameOf(ui, panel, "crm", null, null), ui, panel);
  return null;
}
const mine = (x: Partial<SalesUi> = {}): SalesUi => ({ ...initialSalesUi(), ...x });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

let take = vi.fn(() => true);
beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); take = vi.fn(() => true); setWaitingUpdate(take); });
afterEach(() => { cleanup(); setWaitingUpdate(null); vi.useRealTimers(); });

describe("a new release in the phone's CRM", () => {
  it("is loaded on another tab, which it opens on again — once", async () => {
    const v = render(<Phone ui={mine()} />);
    await wait(5_000);
    expect(take).not.toHaveBeenCalled();
    v.rerender(<Phone ui={mine({ tab: "calendar" })} />);
    await wait(1_000);
    expect(take).toHaveBeenCalledTimes(1);
    expect(phonePlaceAfterUpdate()).toMatchObject({ hodMode: "crm", viewing: null, teamAs: null, tab: "calendar" });
    expect(phonePlaceAfterUpdate()).toBeNull();
  });

  it("is loaded as a chat opens, and opens it again over its tab; a sheet is waited out", async () => {
    const v = render(<Phone ui={mine()} />);
    v.rerender(<Phone ui={mine({ chat: "c1", book: {} as SalesUi["book"] })} />);
    await wait(5_000);
    expect(take).not.toHaveBeenCalled();
    v.rerender(<Phone ui={mine({ chat: "c1" })} />);
    await wait(1_000);
    expect(take).toHaveBeenCalledTimes(1);
    expect(phonePlaceAfterUpdate()).toMatchObject({ tab: "inbox", chat: "c1", lead: null });
  });

  it("never over a message not sent, a recording, or the Team side's own draft", async () => {
    for (const [ui, panel] of [
      [{ draft: { c1: "half a rep" } }, {}],
      [{ rec: 1 }, {}],
      [{}, { pDrafts: { c1: "hi" } }],
    ] as [Partial<SalesUi>, Partial<PanelUi>][]) {
      const p = { ...initialPanelUi(), ...panel };
      const v = render(<Phone ui={mine(ui)} panel={p} />);
      v.rerender(<Phone ui={mine({ ...ui, tab: "contacts" })} panel={p} />);
      await wait(5_000);
      v.unmount();
    }
    expect(take).not.toHaveBeenCalled();
  });

  it("asks again while the CRM is reading, and keeps no tab when it was not loaded", async () => {
    take.mockReturnValue(false);
    const v = render(<Phone ui={mine()} />);
    v.rerender(<Phone ui={mine({ tab: "insight" })} />);
    await wait(10_000);
    expect(take.mock.calls.length).toBeGreaterThan(5);
    expect(take.mock.calls.length).toBeLessThan(30);
    expect(phonePlaceAfterUpdate()).toBeNull();
  });
});

describe("in the desktop's CRM", () => {
  function Desk({ place, ui }: { place: string; ui: object }) { useDeskUpdate(place, ui); return null; }

  it("a fresh desk holds nothing; a draft, an Undo or an editor does", () => {
    expect(holdsWork(initialDeskUi())).toBe(false);
    expect(holdsWork(initialSalesUi())).toBe(false);
    expect(holdsWork(initialPanelUi())).toBe(false);
    expect(holdsWork({ ...initialDeskUi(), draft: { c1: " " } })).toBe(false);
    expect(holdsWork({ ...initialDeskUi(), draft: { c1: "hello" } })).toBe(true);
    expect(holdsWork({ ...initialDeskUi(), undo: { kind: "send", until: 1 } })).toBe(true);
    expect(holdsWork({ ...initialDeskUi(), actDraft: { a: false, b: true } })).toBe(true);
  });

  it("is loaded as the place changes, unless something is held", async () => {
    const v = render(<Desk place="inbox" ui={{ draft: { c1: "hello" } }} />);
    v.rerender(<Desk place="calendar" ui={{ draft: { c1: "hello" } }} />);
    await wait(5_000);
    expect(take).not.toHaveBeenCalled();
    v.rerender(<Desk place="contacts" ui={{ draft: {} }} />);
    await wait(1_000);
    expect(take).toHaveBeenCalledTimes(1);
  });
});
