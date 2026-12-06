/** The webhook event types of subscriptions. Each carries `subscription`; see WebhookEvent for the other fields. */
export const SubscriptionEventType = {
  /** A period invoice was made: send the buyer its payment link (CheckoutLink.forEvent). Not sent for the first period, which is in the create answer. */
  INVOICE_CREATED: 'subscription.invoice_created',
  /** A period invoice was refused (`failure`); it is tried again for 24 hours. Sent once per new reason. */
  INVOICE_FAILED: 'subscription.invoice_failed',
  /** A period went unpaid. `invoice` is the second invoice for the same period, or null with `failure` when it was refused. */
  PAST_DUE: 'subscription.past_due',
  /** A past-due period was paid; the subscription is active again. */
  RECOVERED: 'subscription.recovered',
  /** See subscription.cancelReason. */
  CANCELLED: 'subscription.cancelled',
  ENDED: 'subscription.ended',
} as const;

/** True for every subscription.* event type, including ones a newer API adds. */
export function isSubscriptionEvent(type: string): boolean {
  return type.startsWith('subscription.');
}
