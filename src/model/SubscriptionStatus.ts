/**
 * Subscription statuses. A status is a plain string, so one added by a newer API version is kept, not lost; compare it
 * with these values. cancelled and ended are final.
 */
export const SubscriptionStatus = {
  ACTIVE: 'active',
  /** A period went unpaid (its invoice expired, or none could be made in 24 hours); a second invoice for the same period is open until pastDueUntil. */
  PAST_DUE: 'past_due',
  /** See cancelReason. */
  CANCELLED: 'cancelled',
  /** The last period of endsAfter or endsAt has ended. */
  ENDED: 'ended',
} as const;
