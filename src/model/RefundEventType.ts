/** Webhook event types of refunds. They carry `refund` and no invoice. */
export const RefundEventType = {
  /** The buyer gave the address: the merchant can send the refund from the payout wallet in the dashboard. */
  ADDRESS_PROVIDED: 'refund.address_provided',
  /** The refund transfer has the network's confirmations: record the refund in the shop now. */
  COMPLETED: 'refund.completed',
  CANCELLED: 'refund.cancelled',
} as const;

/** True for every refund.* event type, including ones a newer API adds. */
export function isRefundEvent(type: string): boolean {
  return type.startsWith('refund.');
}
