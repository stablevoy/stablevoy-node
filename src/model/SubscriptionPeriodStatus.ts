/** Status of one billing period. */
export const SubscriptionPeriodStatus = {
  /** Its invoice is still being tried; failureReason says why it was refused so far. */
  ISSUING: 'issuing',
  INVOICED: 'invoiced',
  PAID: 'paid',
  UNPAID: 'unpaid',
  /** No invoice could be made within 24 hours. */
  FAILED: 'failed',
  /** The period passed while the subscription was past due. */
  SKIPPED: 'skipped',
} as const;
