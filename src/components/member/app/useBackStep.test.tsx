import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const land = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });

/** A page as it is loaded: the module afresh, on the entry the browser stands on. */
async function load() {
  vi.resetModules();
  const { useBackStep } = await import("./useBackStep");
  return function Layer({ onBack }: { onBack: () => void }) { useBackStep("layer", onBack); return null; };
}

beforeEach(() => { window.history.pushState({}, "", "/lead-app"); });
afterEach(async () => { cleanup(); await land(); });

it("one Back closes a layer", async () => {
  const Layer = await load();
  const onBack = vi.fn();
  render(<Layer onBack={onBack} />);
  expect(window.history.state).toHaveProperty("layer");
  window.history.back();
  await land();
  expect(onBack).toHaveBeenCalledTimes(1);
});

// A new release loads the page on the layer's own step, and the app opens the layer again (2026-12-26).
it("one Back closes a layer open again after the page was loaded on its step", async () => {
  window.history.pushState({ layer: 1 }, "");
  const steps = window.history.length;
  const Layer = await load();
  const onBack = vi.fn();
  render(<Layer onBack={onBack} />);
  expect(window.history.length).toBe(steps);
  window.history.back();
  await land();
  expect(onBack).toHaveBeenCalledTimes(1);
});

it("…and a second layer after it pushes a step of its own", async () => {
  window.history.pushState({ layer: 1 }, "");
  const Layer = await load();
  render(<Layer onBack={() => undefined} />).unmount();
  await land();
  expect(window.history.state).not.toHaveProperty("layer");
  const steps = window.history.length;
  const onBack = vi.fn();
  render(<Layer onBack={onBack} />);
  expect(window.history.state).toHaveProperty("layer");
  expect(window.history.length).toBeGreaterThanOrEqual(steps);
  window.history.back();
  await land();
  expect(onBack).toHaveBeenCalledTimes(1);
});
