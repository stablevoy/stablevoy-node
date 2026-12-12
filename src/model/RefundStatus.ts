/**
 * Refund statuses. A status is a plain string, so one added by a newer API version is kept, not lost; compare it with
 * these values. completed and cancelled are final.
 */
export const RefundStatus = {
  /** Waits for the buyer to give the address on the refund page (refundUrl). */
  AWAITING_ADDRESS: 'awaiting_address',
  /** The address is known: the merchant sends the refund from the payout wallet in the Stablevoy dashboard. */
  AWAITING_TRANSFER: 'awaiting_transfer',
  /** The transfer was seen on chain and waits for the network's confirmations. */
  CONFIRMING: 'confirming',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
} as const;
