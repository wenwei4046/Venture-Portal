import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateQuote } from "@/lib/member/calculator";
import type { MemberBand, MemberProduct, QuoteInput, QuoteResult } from "@/lib/member/types";
import type { Outcome } from "../source";
import { SETTLE_MS, SOON_MS } from "./quote-book";
import { EMPTY_MEMORY, NO_SOFA_CHOICES, type CartLine, type QCatalog } from "./quote-model";
import { STAND_IN_PRICE } from "./reprice";
import { useQuote, type UseQuoteArgs } from "./useQuote";

// 2026-10-14 (the user, on step 2: "我一输完它就跳出来 … 就像计算器一样"): the margin follows each
// digit at once — the server is asked about the cart once, never about each digit.

const band = (key: string, kind: MemberBand["kind"], threshold: number, multiplier: number | null = null): MemberBand =>
  ({ brand: "AKEMI", key, kind, threshold, multiplier, amount: 0 });
const BANDS = [band("Incentive Tier 2", "incentive", 43), band("Incentive Tier 1", "incentive", 36), band("Standard margin", "reference", 33),
  band("Low margin", "reference", 30), band("Below margin Tier 1", "penalty", 27, 0.5), band("Below margin Tier 3", "penalty", 24, 0, )];
const MATTRESS: MemberProduct = { id: "ak-q", code: "AK-Q", name: "Serene", brand: "AKEMI", category: "Mattress", size: "Queen", color: "",
  available: true, gift: false, kind: "MATTRESS", cost: 2099.99, version: "v1" };
const server = (input: QuoteInput): Outcome<QuoteResult> => {
  const r = calculateQuote(input, [MATTRESS], BANDS, { costDivisor: 0.7 });
  return r.valid ? { ok: true, data: { ...r, customerText: "quote" } } : { ok: false, error: r.error! };
};
const marginAt = (price: string) => {
  const r = server({ schemeId: "fair", lines: [{ productId: "ak-q", quantity: 1, gift: false }], price, delivery: "0" });
  return r.ok ? `${r.data.margin!.toFixed(1)}%` : null;
};

const CATALOG: QCatalog = {
  brand: "AKEMI", name: "Akemi", sofa: false, frames: [], accs: [], kpis: [], accSummary: "",
  models: [{ key: "serene", name: "Serene", desc: "", sizes: { Q: "ak-q" }, modules: [], choices: NO_SOFA_CHOICES }],
};
const LINE: CartLine = { id: "m-serene-Q", kind: "mattress", key: "serene", name: "Serene", size: "Queen", qty: 1, productId: "ak-q" };

function args(calc: UseQuoteArgs["calc"], over: Partial<UseQuoteArgs> = {}): UseQuoteArgs {
  return {
    catalogs: { AKEMI: CATALOG }, fallbackBrand: "AKEMI", schemeId: "fair", bands: BANDS, storeKey: null, readOnly: false, calc, pricing: true,
    initial: { brand: "AKEMI", cart: [LINE], price: "", memory: EMPTY_MEMORY, sheet: null },
    ...over,
  };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const prices = (calc: ReturnType<typeof vi.fn>) => calc.mock.calls.map(([input]) => (input as QuoteInput).price);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("step 2's margin", () => {
  it("asks about the cart once, then answers every digit at once — no question per digit", async () => {
    const calc = vi.fn(async (input: QuoteInput) => server(input));
    const { result } = renderHook(() => useQuote(args(calc)));
    await wait(SOON_MS);
    expect(prices(calc)).toEqual([STAND_IN_PRICE]);
    for (const [key, typed] of [["2", "2"], ["9", "29"], ["9", "299"], ["9", "2999"]] as const) {
      act(() => result.current.press(key));
      // Before any timer or answer: the margin is already the server's for this price.
      expect(result.current.vm.marginText).toBe(marginAt(`${typed}.00`));
      expect(result.current.vm.tierLabel).not.toBe("Calculating");
    }
    expect(calc).toHaveBeenCalledTimes(1);
    // Once the typing pauses, the price on screen is asked once, for the customer's quote.
    expect(result.current.confirmed).toBeNull();
    await wait(SETTLE_MS);
    expect(prices(calc)).toEqual([STAND_IN_PRICE, "2999.00"]);
    expect(result.current.confirmed?.customerText).toBe("quote");
  });

  it("tells *Reach … at RM x* at once, and *Use price* reaches it", async () => {
    const calc = vi.fn(async (input: QuoteInput) => server(input));
    const { result } = renderHook(() => useQuote(args(calc, { initial: { ...args(calc).initial!, price: "3000" } })));
    await wait(SOON_MS);
    const next = result.current.vm.next!;
    expect(next.tier).toBe("Incentive Tier 1 (36%)");
    act(() => result.current.applyNext());
    expect(result.current.price).toBe(next.value.toFixed(2));
    expect(result.current.vm.tierLabel).toBe("Incentive Tier 1");
  });

  it("asks one question at a time, and only the newest: four digits typed during an answer are one question after it", async () => {
    const pending: ((r: Outcome<QuoteResult>) => void)[] = [];
    const calc = vi.fn((input: QuoteInput) => new Promise<Outcome<QuoteResult>>(resolve => pending.push(() => resolve(server(input)))));
    const { result } = renderHook(() => useQuote(args(calc)));
    await wait(SOON_MS);
    expect(prices(calc)).toEqual([STAND_IN_PRICE]);
    for (const key of ["2", "9", "9", "9"]) act(() => result.current.press(key));
    // The cart's answer is not back yet: the margin waits for it, and nothing else is asked meanwhile.
    expect(result.current.vm.tierLabel).toBe("Calculating");
    await wait(5_000);
    expect(calc).toHaveBeenCalledTimes(1);
    await act(async () => { pending.shift()!({ ok: true } as never); await Promise.resolve(); });
    expect(result.current.vm.marginText).toBe(marginAt("2999.00"));
    await wait(SETTLE_MS);
    expect(prices(calc)).toEqual([STAND_IN_PRICE, "2999.00"]);
  });

  it("asks about a cart as it is built, on the products page, so step 2 opens already answering", async () => {
    const calc = vi.fn(async (input: QuoteInput) => server(input));
    const { result } = renderHook(() => useQuote(args(calc, { pricing: false, initial: { ...args(calc).initial!, cart: [] } })));
    await wait(1_000);
    expect(calc).not.toHaveBeenCalled();
    act(() => result.current.openModel("serene"));
    act(() => result.current.addSheet());
    await wait(SOON_MS);
    expect(prices(calc)).toEqual([STAND_IN_PRICE]);
    act(() => result.current.press("5"));
    expect(result.current.vm.marginText).toBe(marginAt("5.00"));
  });

  it("asks nothing for View as on the products page", async () => {
    const calc = vi.fn(async (input: QuoteInput) => server(input));
    renderHook(() => useQuote(args(calc, { readOnly: true, pricing: false })));
    await wait(1_000);
    expect(calc).not.toHaveBeenCalled();
  });

  it("is not left waiting when the calculator cannot be reached, and asks again at the next price", async () => {
    let reachable = false;
    const calc = vi.fn((input: QuoteInput) => {
      if (!reachable) throw new Error("Failed to fetch");
      return Promise.resolve(server(input));
    });
    const { result } = renderHook(() => useQuote(args(calc, { initial: { ...args(calc).initial!, price: "3000" } })));
    await wait(SOON_MS);
    expect(result.current.vm.note).toMatch(/could not be reached/);
    reachable = true;
    act(() => result.current.press("0"));
    await wait(SOON_MS);
    expect(prices(calc)).toEqual(["3000.00", "30000.00"]);
    expect(result.current.vm.marginText).toBe(marginAt("30000.00"));
  });

  it("says the server's reason when it refuses the cart, at every price", async () => {
    const calc = vi.fn(async (): Promise<Outcome<QuoteResult>> => ({ ok: false, error: "Product cost is pending a Principal update. Margin cannot be confirmed yet." }));
    const { result } = renderHook(() => useQuote(args(calc)));
    await wait(SOON_MS);
    act(() => result.current.press("4"));
    expect(result.current.vm).toMatchObject({ tierLabel: "Cost pending", note: "Product cost is pending a Principal update. Margin cannot be confirmed yet." });
  });
});

// 2027-01-02, HC11877 as the salesperson keyed it: RM 3,750 read *Option charges + RM 250 · Customer pays RM 4,000*
// while the frame's own line said + RM 450 — HB Straight, a KPI item, was on neither.
describe("step 2's Customer pays", () => {
  it("is the calculator's own total, a bed frame's HB Straight in it", async () => {
    const specials = ["HB Straight", "HB Fully Cover", "Divan Full Cover"];
    const product = (id: string, kind: string, brand: string | null, cost: number, modelId?: string): MemberProduct =>
      ({ ...MATTRESS, id, code: id, name: id, brand, kind, cost, modelId } as MemberProduct);
    const products = [product("solitude", "MATTRESS", "AKEMI", 839), product("trion", "BEDFRAME", null, 725, "trion"),
      product("pillow", "ACCESSORY", null, 38), product("bamboo", "ACCESSORY", null, 40.63)];
    const options = [["HB Straight", 200], ["HB Fully Cover", 125], ["Divan Full Cover", 125]]
      .map(([value, price]) => ({ pool: "bedframe_specials", value: value as string, price: price as number }));
    const calc = vi.fn(async (input: QuoteInput): Promise<Outcome<QuoteResult>> => {
      const r = calculateQuote(input, products, BANDS, { costDivisor: 0.7,
        kpiItems: [{ source: "option", optionPool: "bedframe_specials", optionValue: "HB Straight", kpiAmount: 50 }] },
        { options, combos: [], models: [{ id: "trion", kind: "BEDFRAME", options: { specials }, charges: { specials: options.map(o => ({ value: o.value, charge: o.price })) } }] });
      return r.valid ? { ok: true, data: r } : { ok: false, error: r.error! };
    });
    const line = (productId: string, kind: CartLine["kind"], qty = 1): CartLine => ({ id: productId, kind, key: productId, name: productId, size: "Queen", qty, productId });
    const cart = [line("solitude", "mattress"), { ...line("trion", "frame"), bedframe: { specials }, charge: 450 }, line("pillow", "acc", 4), line("bamboo", "acc")];
    const acc = (id: string) => ({ key: id, name: id, any: id, sizes: {} });
    const catalog: QCatalog = { ...CATALOG, models: [{ ...CATALOG.models[0], sizes: { Q: "solitude" } }], accs: [acc("pillow"), acc("bamboo")],
      frames: [{ key: "trion", name: "trion", sizes: { Q: "trion" }, choices: { divans: [], legs: [], gaps: [], totals: [], specials: [], upgrades: [] } }] };
    const { result } = renderHook(() => useQuote(args(calc, { catalogs: { AKEMI: catalog }, initial: { ...args(calc).initial!, cart, price: "3750" } })));
    await wait(SOON_MS);
    await wait(SETTLE_MS);
    expect(result.current.vm).toMatchObject({ marginText: "33.1%", kpi: null, options: { total: "RM 450" }, pay: "RM 4,200" });
    expect(result.current.confirmed?.customerPays).toBe(4200);
  });
});

// A mattress brand's All models (2026-11-03): the quick sheet, its accessories on its second tab — step 1 has no
// Accessories only for it (2026-11-04); a sofa keeps its own.
describe("step 1's entries", () => {
  const SOFA: QCatalog = { ...CATALOG, brand: "ZANOTTI", name: "Zanotti", sofa: true, models: [] };
  const calc = () => vi.fn(async (): Promise<Outcome<QuoteResult>> => ({ ok: false, error: "not asked" }));

  it("a mattress brand: All models opens the quick sheet on its mattresses; Add to cart adds to the cart's lines", () => {
    const { result } = renderHook(() => useQuote(args(calc(), { pricing: false })));
    act(() => result.current.openAll());
    expect(result.current.sheet).toMatchObject({ mode: "quick", tab: "mattress", picks: {}, acc: {} });
    expect(result.current.allOpen).toBe(false);
    act(() => result.current.patch({ picks: { "ak-q": 2 } }));
    act(() => result.current.addSheet());
    expect(result.current.sheet).toBeNull();
    expect(result.current.cart).toEqual([{ ...LINE, qty: 3 }]);
    expect(result.current.memory.sets.AKEMI).toEqual([{ kind: "mattress", key: "serene", size: "Q", bfs: [] }]);
  });

  it("a sofa brand: All models is the list of models, Sofa accessories only its own sheet", () => {
    const { result } = renderHook(() => useQuote(args(calc(), { pricing: false, catalogs: { ZANOTTI: SOFA }, fallbackBrand: "ZANOTTI",
      initial: { brand: "ZANOTTI", cart: [], price: "", memory: EMPTY_MEMORY, sheet: null } })));
    act(() => result.current.openAll());
    expect(result.current.allOpen).toBe(true);
    expect(result.current.sheet).toBeNull();
    act(() => result.current.openAccOnly());
    expect(result.current.sheet).toEqual({ mode: "acc", acc: {}, accAll: false });
  });

  it("asks nothing while View as fills it, and adds nothing", () => {
    const { result } = renderHook(() => useQuote(args(calc(), { pricing: false, readOnly: true })));
    act(() => result.current.openAll());
    act(() => result.current.patch({ picks: { "ak-q": 1 } }));
    act(() => result.current.addSheet());
    expect(result.current.cart).toEqual([LINE]);
  });
});
