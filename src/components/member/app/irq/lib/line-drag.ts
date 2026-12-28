// Hold an item in Customize and drag it to another category (the user, 2026-12-28: "能不能长按就能移来移去，同时能复制").
// One set of listeners on the screen's root: a row is `[data-line]`, a category `[data-cat]`, a phone's tab `[data-cztab]`.
// A category's title (`[data-cathead]`) held is the whole category, dropped before or after another: a bar shows where.
// An item, too, lands where the bar shows, in its own category or another ("category 里面的item 可以移动").
// Held and let go without moving, the row opens its Move | Copy choices instead.
const HOLD_MS = 380, SLOP = 8, EDGE = 72, TAB_MS = 350;

export interface LineDragHost {
  /** Dropped on a category: before or after one of its items, or with none named, just in it. */
  drop: (line: string, cat: string, by?: { line: string; after: boolean }) => void;
  /** A whole category dropped before or after another. */
  dropCat: (cat: string, to: string, after: boolean) => void;
  /** Held and let go where it was. */
  hold: (line: string) => void;
  /** Held over a tab that is not open. */
  tab: (key: string) => void;
}

const NOT_A_HANDLE = "button,input,textarea,select,a,[role=group]";
const inside = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export function lineDrag(root: HTMLElement, host: LineDragHost): () => void {
  let held: { id: number; line: string | null; row: HTMLElement; from: string; target: EventTarget | null; touch: boolean; x0: number; y0: number; x: number; y: number; dy: number; timer: number } | null = null;
  let spot: { to: string; after: boolean } | null = null, into: string | undefined, bar: HTMLElement | null = null;
  let on = false, moved = false, ghost: HTMLElement | null = null, over: HTMLElement | null = null, tab = "", tabT = 0, raf = 0, eatClick = 0;

  const scroller = () => root.querySelector<HTMLElement>("main");
  const light = (el: HTMLElement | null) => {
    if (over === el) return;
    if (over) over.style.outline = "";
    over = el;
    if (over) { over.style.outline = "2px solid var(--irq-cta, #111111)"; over.style.outlineOffset = "2px"; }
  };
  const place = () => { if (ghost && held) ghost.style.transform = `translate(0, ${held.y - held.dy}px)`; };
  /** A category held: the bar between the two it would stand between. */
  const mark = (x: number, y: number, box: DOMRect | undefined) => {
    let best: { el: HTMLElement; r: DOMRect; off: number } | null = null;
    if (!box || inside(box, x, y)) for (const el of root.querySelectorAll<HTMLElement>("[data-cat]")) {
      const r = el.getBoundingClientRect(), off = Math.max(r.top - y, y - r.bottom, 0) + Math.max(r.left - x, x - r.right, 0);
      if (!best || off < best.off) best = { el, r, off };
    }
    const to = best?.el.dataset.cat;
    spot = best && to !== undefined && to !== held?.from ? { to, after: y > best.r.top + best.r.height / 2 } : null;
    if (!bar || !best) return;
    const at = spot?.after ? best.r.bottom + 4 : best.r.top - 8;
    Object.assign(bar.style, { display: spot ? "block" : "none", left: `${best.r.left}px`, width: `${best.r.width}px`, top: `${box ? Math.min(box.bottom - 4, Math.max(box.top, at)) : at}px` });
  };
  /** An item held over a category: the bar between the two items it would stand between; none where it already stands. */
  const markLine = (y: number, cat: HTMLElement | undefined, box: DOMRect | undefined) => {
    spot = null;
    const all = cat ? [...cat.querySelectorAll<HTMLElement>("[data-line]")] : [], at = all.findIndex(e => e.dataset.line === held?.line);
    let best: { i: number; r: DOMRect; off: number } | null = null;
    all.forEach((e, i) => {
      if (i === at) return;
      const r = e.getBoundingClientRect(), off = Math.max(r.top - y, y - r.bottom, 0);
      if (!best || off < best.off) best = { i, r, off };
    });
    const b = best as { i: number; r: DOMRect; off: number } | null, own = at >= 0 ? all[at].getBoundingClientRect() : null;
    if (b && !(own && y >= own.top && y <= own.bottom)) {
      const after = y > b.r.top + b.r.height / 2, stays = at >= 0 && b.i + (after ? 1 : -1) === at;
      if (!stays) spot = { to: all[b.i].dataset.line || "", after };
    }
    if (!bar) return;
    if (!b || !spot) { bar.style.display = "none"; return; }
    const top = (spot as { after: boolean }).after ? b.r.bottom - 2 : b.r.top - 2;
    Object.assign(bar.style, { display: "block", left: `${b.r.left}px`, width: `${b.r.width}px`, top: `${box ? Math.min(box.bottom - 4, Math.max(box.top, top)) : top}px` });
  };
  const look = () => {
    if (!held) return;
    const { x, y } = held;
    const t = [...root.querySelectorAll<HTMLElement>("[data-cztab]")].find(e => inside(e.getBoundingClientRect(), x, y));
    const key = t?.dataset.cztab || "";
    if (key !== tab) { tab = key; clearTimeout(tabT); if (key) tabT = window.setTimeout(() => host.tab(key), TAB_MS); }
    const box = scroller()?.getBoundingClientRect();
    if (held.line === null) { if (t) { spot = null; if (bar) bar.style.display = "none"; } else mark(x, y, box); return; }
    const seen = !t && (!box || inside(box, x, y));
    const cat = seen ? [...root.querySelectorAll<HTMLElement>("[data-cat]")].find(e => inside(e.getBoundingClientRect(), x, y)) : undefined;
    light(cat && cat.dataset.cat !== held.from ? cat : null);
    into = cat?.dataset.cat;
    markLine(y, cat, box);
  };
  const roll = () => { // the page follows an item held near its top or foot
    const m = scroller(), r = m?.getBoundingClientRect();
    if (on && moved && held && m && r && !tab) {
      const up = r.top + EDGE - held.y, down = held.y - (r.bottom - EDGE);
      if (up > 0 || down > 0) { m.scrollTop += up > 0 ? -Math.min(16, up / 4) : Math.min(16, down / 4); look(); }
    }
    raf = on ? requestAnimationFrame(roll) : 0;
  };
  /** What is on its way: the row, or the whole category. */
  const dim = (h: { line: string | null; row: HTMLElement }) => (h.line === null ? h.row.closest<HTMLElement>("[data-cat]") ?? h.row : h.row);
  const start = () => {
    if (!held) return;
    const r = held.row.getBoundingClientRect();
    on = true; moved = false; held.dy = held.y - r.top;
    ghost = held.row.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("data-line"); ghost.removeAttribute("data-cathead"); ghost.setAttribute("aria-hidden", "true"); ghost.setAttribute("data-irq-ghost", "");
    Object.assign(ghost.style, { position: "fixed", left: `${r.left}px`, top: "0", width: `${r.width}px`, boxSizing: "border-box", zIndex: "400", margin: "0", pointerEvents: "none", borderRadius: "14px", padding: "10px 12px", background: "var(--irq-c-ffffff, #FFFFFF)", boxShadow: "0 14px 34px rgba(0,0,0,.28)" });
    bar = root.appendChild(document.createElement("div"));
    bar.setAttribute("data-irq-bar", "");
    Object.assign(bar.style, { position: "fixed", display: "none", height: "4px", borderRadius: "2px", background: "var(--irq-cta, #111111)", zIndex: "401", pointerEvents: "none" }); // over what is held, or it hides the place
    root.appendChild(ghost); dim(held).style.opacity = ".35"; place();
    try { navigator.vibrate?.(12); } catch { /* not every phone */ }
    raf = requestAnimationFrame(roll);
  };
  const end = () => {
    if (held) { clearTimeout(held.timer); dim(held).style.opacity = ""; held.target?.removeEventListener("touchmove", still as EventListener); }
    clearTimeout(tabT); cancelAnimationFrame(raf); light(null); ghost?.remove(); bar?.remove();
    held = null; on = false; ghost = null; bar = null; spot = null; into = undefined; tab = "";
  };
  // An iPhone scrolls the page under the finger unless a listener that was there before the touch says no.
  const still = (e: Event) => { if (on && e.cancelable) e.preventDefault(); };

  const down = (e: PointerEvent) => {
    if (held) { end(); return; } // a second finger
    if (e.button) return;
    const el = e.composedPath()[0] as HTMLElement, row = el.closest?.<HTMLElement>("[data-line],[data-cathead]");
    if (!row || el.closest(NOT_A_HANDLE)) return;
    const touch = e.pointerType !== "mouse";
    held = { id: e.pointerId, line: row.dataset.line ?? null, row, from: row.closest<HTMLElement>("[data-cat]")?.dataset.cat || "", target: e.composedPath()[0], touch, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, dy: 0, timer: window.setTimeout(start, HOLD_MS) };
    held.target?.addEventListener("touchmove", still, { passive: false }); // the row may leave the page as a tab opens
  };
  const move = (e: PointerEvent) => {
    if (!held || e.pointerId !== held.id) return;
    held.x = e.clientX; held.y = e.clientY;
    const far = Math.hypot(held.x - held.x0, held.y - held.y0) > SLOP;
    if (!on) { if (far) { if (held.touch) end(); else start(); } if (!on) return; }
    moved = moved || far; place(); if (moved) look();
  };
  const up = (e: PointerEvent) => {
    if (!held || e.pointerId !== held.id) return;
    const { line, from } = held, to = spot, cat = into, was = on, went = moved;
    end();
    if (!was) return;
    eatClick = Date.now() + 400; // the click a browser sends after a hold would open the photo
    if (line === null) { if (went && to) host.dropCat(from, to.to, to.after); return; }
    if (!went) host.hold(line); else if (cat !== undefined && to) host.drop(line, cat, { line: to.to, after: to.after }); else if (cat !== undefined && cat !== from) host.drop(line, cat);
  };
  const cancel = (e: Event) => { if (held && (e as PointerEvent).pointerId === held.id) end(); };
  const click = (e: Event) => { if (Date.now() < eatClick) { eatClick = 0; e.stopPropagation(); e.preventDefault(); } };
  const menu = (e: Event) => { if (held?.touch) e.preventDefault(); };
  const native = (e: Event) => { if (held) e.preventDefault(); }; // words selected on the page: the browser would drag those and cancel ours
  const key = (e: KeyboardEvent) => { if (on && e.key === "Escape") end(); };

  root.addEventListener("pointerdown", down);
  root.addEventListener("touchmove", still, { passive: false });
  root.addEventListener("click", click, true);
  root.addEventListener("contextmenu", menu); root.addEventListener("dragstart", native);
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key);
  return () => {
    end();
    root.removeEventListener("pointerdown", down); root.removeEventListener("touchmove", still); root.removeEventListener("click", click, true); root.removeEventListener("contextmenu", menu); root.removeEventListener("dragstart", native);
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key);
  };
}
