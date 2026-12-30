import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useIrLook } from "./look";
import { LOOK_BOOT } from "./look-boot";

const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const html = document.documentElement;

describe("IR's own look (2026-12-27)", () => {
  beforeEach(() => { localStorage.clear(); html.removeAttribute("data-rv-look"); html.removeAttribute("data-rv-mode"); });

  it("leaves white white everywhere but on IR", () => {
    const names = ["--rv-page", "--rv-on", "--rv-on-board", "--crm-on", "--crm-card"];
    const outside = rules.filter(r => !r.sel.includes('data-rv-look="ir"'));
    for (const n of names) {
      const values = outside.flatMap(r => [...r.body.matchAll(new RegExp(`(?:^|[;\\s])${n}:\\s*([^;]+);`, "g"))].map(m => m[1].trim().toUpperCase()));
      expect(values.length, n).toBeGreaterThan(0);
      expect(new Set(values), n).toEqual(new Set(["#FFFFFF"]));
    }
  });

  it("gives the quote's look colours to IR alone", () => {
    const setting = rules.filter(r => /--irq-look-[\w]+:/.test(r.body));
    expect(setting.length).toBeGreaterThan(1);
    for (const r of setting) expect(r.sel).toContain('data-rv-look="ir"');
  });

  it("gives the glass to IR alone", () => {
    const setting = rules.filter(r => /--rv-(?:glass-\w+|ambient):/.test(r.body));
    expect(setting.length).toBeGreaterThan(1);
    for (const r of setting) expect(r.sel).toContain('data-rv-look="ir"');
  });

  it("draws no blur on Android, light or dark, and leaves the others their glass", () => {
    const boot = (ua: string) => { html.removeAttribute("data-rv-flat"); new Function("navigator", LOOK_BOOT)({ userAgent: ua }); return html.hasAttribute("data-rv-flat"); };
    expect(boot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(false);
    expect(boot("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe(true);
    html.removeAttribute("data-rv-flat");
    const flat = rules.filter(r => r.sel.includes("data-rv-flat"));
    expect(flat[0].body).toContain("--rv-glass-blur: none");
    // After the glass it replaces: the same names, the later rule wins.
    expect(rules.indexOf(flat[0])).toBeGreaterThan(rules.findLastIndex(r => /--rv-glass-blur: blur/.test(r.body)));
    expect(flat.some(r => r.sel.includes('data-rv-mode="dark"'))).toBe(true);
  });

  it("leaves the small words out on IR alone, light and dark", () => {
    const hide = rules.filter(r => r.sel.includes("data-ir-small"));
    expect(hide.map(r => r.sel)).toEqual(['html[data-rv-look="ir"] [data-ir-small]']);
    expect(hide[0].body).toContain("display: none");
  });

  it("has no purple on dark: the page, the light behind it, the main colour and the categories", () => {
    const dark = rules.filter(r => r.sel.includes('data-rv-mode="dark"')).map(r => r.body).join(";");
    const hue = (c: number[]) => { const [r, g, b] = c, hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return d / (hi || 1) < 0.12 ? -1 : ((hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360; };
    const purple = [...dark.matchAll(/(--(?:rv|crm)-[\w-]+):\s*([^;]+)/g)].filter(([, , v]) =>
      [...v.matchAll(/#([0-9a-f]{6})\b/gi)].map(m => [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)))
        .concat([...v.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+)/g)].map(m => [+m[1], +m[2], +m[3]]))
        .some(c => { const h = hue(c); return h > 228 && h < 325; })).map(m => m[1]);
    expect(dark.length).toBeGreaterThan(1000);
    expect(purple).toEqual([]);
  });

  it("scopes every selector that names the look", () => {
    const dir = "src/components/member/app";
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter(f => f.endsWith(".module.css"));
    let seen = 0;
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, sel] of text.matchAll(/([^{};]+)\{/g)) {
        if (!sel.includes("data-rv-look")) continue;
        seen++;
        for (const one of sel.split(/,(?![^(]*\))/)) expect(one, f).toContain("data-rv-look");
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("keeps the CRM's gold tiles, chat labels and dark cards readable on dark", () => {
    const dark = rules.filter(r => r.sel.includes('data-rv-mode="dark"') && r.body.includes("--crm-page:")).map(r => r.body).join("");
    for (const t of ["--crm-on-rust", "--crm-veil", "--crm-mine-time", "--crm-view-sub"]) expect(dark, t).toContain(`${t}:`);
    // The phone's Up next is a glass card on IR and keeps the dark band elsewhere.
    for (const f of ["shared/PhoneUpNext.tsx", "desk/DeskUpNext.tsx"]) expect(readFileSync(join("src/components/member/crm", f), "utf8"), f).toMatch(/data-crm-band=(""|\{ir \? undefined : ""\})/);
  });

  it("stands on <html> while the app is on IR and leaves with it", () => {
    const { rerender, unmount } = renderHook(({ ir }) => useIrLook(ir), { initialProps: { ir: false } });
    expect(html.hasAttribute("data-rv-look")).toBe(false);
    rerender({ ir: true });
    expect(html.getAttribute("data-rv-look")).toBe("ir");
    rerender({ ir: false });
    expect(html.hasAttribute("data-rv-look")).toBe(false);
    unmount();
  });

  it("keeps the appearance picked on this device", () => {
    const { result } = renderHook(() => useIrLook(true));
    expect(result.current.appearance).toBe("auto");
    act(() => result.current.pick("dark"));
    expect(html.getAttribute("data-rv-mode")).toBe("dark");
    expect(localStorage.getItem("rv-appearance")).toBe("dark");
    expect(renderHook(() => useIrLook(true)).result.current.appearance).toBe("dark");
  });
});
