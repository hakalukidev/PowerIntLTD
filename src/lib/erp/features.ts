/**
 * Switches for whole sections of the app. A section turned off here is hidden from the sidebar
 * and its page shows a "disabled" notice, but its code and data stay untouched, so setting the
 * flag back to `true` brings it back exactly as it was.
 */
export const FEATURES = {
  /** Seller List (sub-dealer ledger), /admin/seller. Not used for now. */
  sellerList: false,
} as const

export type FeatureKey = keyof typeof FEATURES

export function isFeatureEnabled(feature: FeatureKey) {
  return FEATURES[feature]
}
