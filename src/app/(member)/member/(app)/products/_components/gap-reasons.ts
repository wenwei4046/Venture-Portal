/** Why a sold item has no cost, in Costing gaps' own words. */
export const REASONS: Record<string, string> = {
  not_in_sku_master: 'Missing from SKU Master',
  unpriced: 'Price needed',
  no_height: 'Seat size not matched',
  error: 'Pricing error',
}
