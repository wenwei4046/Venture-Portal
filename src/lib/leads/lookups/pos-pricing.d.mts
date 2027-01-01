// What the POS's own rules take and give back (pos-pricing.mjs, made by tools/vendor-pos-pricing.mjs). Money is in sen.

export type PriceLevel = 'PRICE_1' | 'PRICE_2' | 'PRICE_3' | 'PRICE_HTL' | 'PRICE_4' | 'PRICE_FTL'
/** One piece where it stands: laid out by `standing`, never by hand. */
export interface Cell { id?: string; moduleId: string; x: number; y: number; rot: 0 | 90 | 180 | 270; depth?: string }
/** A sofa set: what its slots may be filled with, and what it costs at each level, seat size by seat size. */
export interface SetRow {
  id: string; baseModel: string; modules: string[][]; accessories?: Array<{ modelId: string; qty: number }>; tier: PriceLevel | null; customerId: null
  pricesByHeight: Record<string, number | null>; tierPrices?: Partial<Record<PriceLevel, { pricesByHeight: Record<string, number | null> }>>; effectiveFrom: string; createdAt?: string
}
export interface PieceRow { compartmentId: string; active: boolean; priceSen: number; tierPricesSen?: Partial<Record<PriceLevel, number>> }
export interface Pricing {
  compartments: PieceRow[]; compartmentsAt?: (size: string) => PieceRow[]; bundles: []; reclinerUpgradeSen: 0; combos: SetRow[]; fabricTier: PriceLevel | null; comboHeight: string; baseModel: string
}
/** What a sofa comes to. With any `unpricedCellIds` the total is short: it is no price. */
export interface SofaPrice { total: number; unpricedCellIds: string[]; groups: Array<{ comboIds: string[] }> }
export interface Bundle { id: string; label: string }
export interface PriceBook { at?: (size: string) => PriceBook }
export interface AddOnAmounts { tier2Delta: number | null; tier3Delta: number | null }

export const SOFA_PRICE_TIERS: readonly PriceLevel[]
export function computeSofaPrice(cells: Cell[], size: string, pricing: Pricing): SofaPrice
export function sofaModulePriceBookFromSkus(rows: Array<{ code: string; sellPriceSen: number | null; seatHeightPrices: Array<{ height: string; tier: PriceLevel; priceSen: number; sellingPriceSen: number }> }>, baseModel: string, size: string): PriceBook
export function sofaCompartmentsFromPriceBook(book: PriceBook): PieceRow[]
export function analyzeSofa(cells: Cell[], size: string): { closed: boolean; reason: string | null; violations: unknown[] }
export function completeWithoutArms(a: { group: Cell[]; violations: unknown[] }): boolean
export function groupSofas(cells: Cell[], size: string): Cell[][]
export function detectBundle(codes: string[]): Bundle | null
export function canonicalConversion(cells: Cell[], bundle: Bundle, size: string, nextId: () => string): Cell[] | null
export function findModule(code: string): { id: string; group?: string } | undefined
export function mirrorCode(code: string): string
export function normalizeCompartmentCode(code: string): string
export function normalizeComboModules(slots: unknown[]): string[][]
/** "2A(LHF) + L(RHF)", however it is written, as the POS spells its pieces; null when it is no list of pieces. */
export function modulesIn(text: string, among?: readonly string[]): string[] | null
/** Where each piece stands, left end to right as one faces the sofa; null when it turns more than a sofa can. */
export function standing(codes: readonly string[], size: string, turned?: 'left end' | 'right end'): Cell[] | null
/** The ways these slots make what `makes` says they do. */
export function ways(slots: readonly (readonly string[])[], makes: (codes: string[]) => boolean, most?: number): string[][]
export function fabricTierAddon(category: 'SOFA' | 'BEDFRAME', level: string | null, amounts: { sofaTier2Delta: number; sofaTier3Delta: number; bedframeTier2Delta: number; bedframeTier3Delta: number }, own?: AddOnAmounts | null): number
export function resolveFabricTierOverride(codes: string[], model: AddOnAmounts | null, compartments: Map<string, AddOnAmounts>): AddOnAmounts | null
