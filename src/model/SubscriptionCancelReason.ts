/** Why a subscription was cancelled (cancelReason). */
export const SubscriptionCancelReason = {
  /** Cancelled through the API or the dashboard. */
  SHOP: 'shop',
  /** Past due for longer than the dunning window. */
  PAYMENT_FAILED: 'payment_failed',
  /** The store was archived. */
  STORE_ARCHIVED: 'store_archived',
} as const;
