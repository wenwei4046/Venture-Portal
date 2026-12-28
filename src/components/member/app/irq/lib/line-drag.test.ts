import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineDrag } from "./line-drag";

// Hold and drag an item to another category (the user, 2026-12-28: "能不能长按就能移来移去").
const box = (el: Element, top: number, h: number) => { el.getBoundingClientRect = () => ({ left: 0, right: 300, top, bottom: top + h, width: 300, height: h, x: 0, y: top, toJSON: () => ({}) }) as DOMRect; };
let root: HTMLElement, off: () => void;
const host = { drop: vi.fn(), dropCat: vi.fn(), hold: vi.fn(), tab: vi.fn() };
const $ = (q: string) => root.querySelector<HTMLElement>(q)!;
const fire = (el: EventTarget, type: string, y: number, pointerType = "touch") => el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 1, pointerType, clientX: 50, clientY: y }));

beforeEach(() => {
  vi.useFakeTimers(); Object.values(host).forEach(f => f.mockReset());
  document.body.innerHTML = `<div id="r"><main><button data-cztab="serv">Services</button><section data-cat="0"><div data-cathead><h2 id="h">Living</h2></div><div data-line="a"><span id="n">Sofa</span><button id="b">+</button></div></section><section data-cat="own1"></section></main></div>`;
  root = document.getElementById("r")!;
  box($("main"), 0, 800); box($("[data-cztab]"), 0, 40); box($('[data-cat="0"]'), 100, 100); box($("[data-line]"), 120, 60); box($('[data-cat="own1"]'), 300, 100);
  off = lineDrag(root, host);
});
afterEach(() => { off(); vi.useRealTimers(); });

describe("an item held in Customize", () => {
  it("is dropped on the category under it, which is lit meanwhile, and leaves nothing behind", () => {
    fire($("#n"), "pointerdown", 140); vi.advanceTimersByTime(400);
    expect($("[data-irq-ghost]")).not.toBeNull();
    fire(window, "pointermove", 340);
    expect($('[data-cat="own1"]').style.outlineOffset).toBe("2px");
    fire(window, "pointerup", 340);
    expect(host.drop).toHaveBeenCalledWith("a", "own1");
    expect([$("[data-irq-ghost]"), $('[data-cat="own1"]').style.outline, $("[data-line]").style.opacity]).toEqual([null, "", ""]);
  });

  it("let go where it was opens Move | Copy; a finger that scrolls, a button, or its own category does nothing", () => {
    fire($("#n"), "pointerdown", 140); vi.advanceTimersByTime(400); fire(window, "pointerup", 140);
    expect(host.hold).toHaveBeenCalledWith("a");
    host.hold.mockReset();
    fire($("#n"), "pointerdown", 140); fire(window, "pointermove", 180); vi.advanceTimersByTime(400); fire(window, "pointerup", 340);
    fire($("#b"), "pointerdown", 140); vi.advanceTimersByTime(400); fire(window, "pointerup", 140);
    fire($("#n"), "pointerdown", 140); vi.advanceTimersByTime(400); fire(window, "pointermove", 190); fire(window, "pointerup", 190);
    expect(host.drop).not.toHaveBeenCalled(); expect(host.hold).not.toHaveBeenCalled();
  });

  it("goes before or after another item of its category, a bar showing where, and nowhere when it would stay", () => {
    const cat = $('[data-cat="0"]');
    cat.insertAdjacentHTML("beforeend", '<div data-line="b">Table</div><div data-line="c">Lamp</div>');
    box(cat, 100, 200); box($('[data-line="b"]'), 180, 40); box($('[data-line="c"]'), 220, 40);
    const drag = (y: number) => { fire($("#n"), "pointerdown", 140); vi.advanceTimersByTime(400); fire(window, "pointermove", y); };
    drag(185);
    expect($("[data-irq-bar]").style.display).toBe("none"); // before the next one is where it stands
    fire(window, "pointerup", 185);
    expect(host.drop).not.toHaveBeenCalled();
    drag(255);
    expect([$("[data-irq-bar]").style.display, $("[data-irq-bar]").style.top, cat.style.outline]).toEqual(["block", "258px", ""]);
    fire(window, "pointerup", 255);
    expect(host.drop).toHaveBeenCalledExactlyOnceWith("a", "0", { line: "c", after: true });
    expect($("[data-irq-bar]")).toBeNull();
  });

  it("held by its title, the whole category goes before or after another, a bar showing where", () => {
    fire($("#h"), "pointerdown", 105); vi.advanceTimersByTime(400);
    expect($('[data-cat="0"]').style.opacity).toBe(".35");
    fire(window, "pointermove", 320);
    expect($("[data-irq-bar]").style.top).toBe("292px");
    fire(window, "pointermove", 390); fire(window, "pointerup", 390);
    expect(host.dropCat).toHaveBeenCalledWith("0", "own1", true);
    expect([$("[data-irq-bar]"), $("[data-irq-ghost]"), $('[data-cat="0"]').style.opacity]).toEqual([null, null, ""]);
    expect(host.drop).not.toHaveBeenCalled(); expect(host.hold).not.toHaveBeenCalled();
  });

  it("keeps the browser from dragging selected words in its place", () => {
    const drag = () => { const e = new Event("dragstart", { bubbles: true, cancelable: true }); $("#n").dispatchEvent(e); return e.defaultPrevented; };
    expect(drag()).toBe(false);
    fire($("#n"), "pointerdown", 140, "mouse");
    expect(drag()).toBe(true);
    fire(window, "pointerup", 140, "mouse");
  });

  it("a mouse drags at once; held over a tab, the tab opens", () => {
    fire($("#n"), "pointerdown", 140, "mouse"); fire(window, "pointermove", 20, "mouse"); vi.advanceTimersByTime(400);
    expect(host.tab).toHaveBeenCalledWith("serv");
    fire(window, "pointermove", 340, "mouse"); fire(window, "pointerup", 340, "mouse");
    expect(host.drop).toHaveBeenCalledWith("a", "own1");
  });
});
