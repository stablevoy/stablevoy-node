import type { Fields } from './Fields.js';

/** An invoice of a period: attempt 1 is the period invoice, attempt 2 the second invoice made when the first went unpaid. */
export interface SubscriptionPeriodInvoice {
  readonly id: string;
  readonly attempt: number;
  /** See InvoiceStatus. */
  readonly status: string;
  readonly amountUsdCents: number;
}

/** One billing period, with its invoices. */
export interface SubscriptionPeriod {
  readonly index: number;
  readonly start: Date;
  readonly end: Date;
  /** See SubscriptionPeriodStatus. */
  readonly status: string;
  /** Error code of the last refusal of its invoice, for example networks_unavailable; null when none. */
  readonly failureReason: string | null;
  readonly failureMessage: string | null;
  readonly attempts: number;
  readonly invoices: readonly SubscriptionPeriodInvoice[];
}

export function parseSubscriptionPeriod(f: Fields): SubscriptionPeriod {
  return {
    index: f.int('index'),
    start: f.date('start'),
    end: f.date('end'),
    status: f.string('status'),
    failureReason: f.nullableString('failureReason'),
    failureMessage: f.nullableString('failureMessage'),
    attempts: f.int('attempts'),
    invoices: f.objects('invoices', (i) => ({ id: i.string('id'), attempt: i.int('attempt'), status: i.string('status'), amountUsdCents: i.int('amountUsdCents') })),
  };
}
