import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { pageScrollStore, usePageScroll } from "./page-scroll";

// The user, 2026-12-28: "android 再滑动时有点卡顿": a scroll draws again only what shows it.
it("draws a reader again only when its own fact changes, and nothing above it", () => {
  const store = pageScrollStore(), drawn = { app: 0, line: 0, mini: 0 };
  const Line = () => { drawn.line++; return <i data-testid="line">{String(usePageScroll(store, p => p.scrolled))}</i>; };
  const Mini = () => { drawn.mini++; return <i data-testid="mini">{String(usePageScroll(store, p => p.compact))}</i>; };
  const App = () => { drawn.app++; return <><Line /><Mini /></>; };
  render(<App />);
  act(() => { for (const y of [1, 5, 40, 90]) store.to(y); });
  expect([screen.getByTestId("line").textContent, screen.getByTestId("mini").textContent]).toEqual(["true", "false"]);
  expect(drawn).toEqual({ app: 1, line: 2, mini: 1 });
  act(() => store.to(200));
  expect(screen.getByTestId("mini").textContent).toBe("true");
  act(() => store.to(0));
  expect([screen.getByTestId("line").textContent, screen.getByTestId("mini").textContent]).toEqual(["false", "false"]);
  expect(drawn.app).toBe(1);
});
