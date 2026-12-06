import type { Fields } from './Fields.js';

/** Why a period invoice could not be made (subscription.invoice_failed, and a past_due without an invoice). */
export interface SubscriptionInvoiceFailure {
  /** The error code the invoice was refused with, for example networks_unavailable or payout_address_not_set. */
  readonly reason: string;
  readonly message: string;
  readonly nextAttemptAt: Date;
  /** After this moment the period counts as unpaid. */
  readonly givesUpAt: Date;
}

export function parseSubscriptionInvoiceFailure(f: Fields): SubscriptionInvoiceFailure {
  return { reason: f.string('reason'), message: f.string('message'), nextAttemptAt: f.date('nextAttemptAt'), givesUpAt: f.date('givesUpAt') };
}
