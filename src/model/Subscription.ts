import type { Fields } from './Fields.js';
import { parseCreatedInvoice, type CreatedInvoice } from './Invoice.js';
import { parseSubscriptionPeriod, type SubscriptionPeriod } from './SubscriptionPeriod.js';
import { parseSubscriptionPrice, type SubscriptionPrice } from './SubscriptionPrice.js';

/**
 * A subscription billed by invoice: each period Stablevoy makes an invoice the buyer pays by hand, and the shop sends the
 * buyer its payment link. Nothing is charged automatically.
 */
export interface Subscription {
  readonly id: string;
  readonly storeId: string;
  readonly externalReference: string | null;
  readonly price: SubscriptionPrice;
  /** See SubscriptionInterval. */
  readonly interval: string;
  readonly intervalCount: number;
  /** Minutes the buyer has to pay each period invoice; null: the store's payment window. */
  readonly paymentWindowMinutes: number | null;
  readonly startsAt: Date;
  /** Number of periods after which it ends; null: no such end. */
  readonly endsAfter: number | null;
  readonly endsAt: Date | null;
  /** See SubscriptionStatus. */
  readonly status: string;
  /** Cancelled at the end of the current period: no further period is made. */
  readonly cancelAtPeriodEnd: boolean;
  readonly cancelledAt: Date | null;
  /** See SubscriptionCancelReason; null unless cancelled. */
  readonly cancelReason: string | null;
  readonly pastDueSince: Date | null;
  /** Until when the past-due period can still be paid; then the subscription is cancelled with payment_failed. */
  readonly pastDueUntil: Date | null;
  readonly endedAt: Date | null;
  readonly nextPeriodIndex: number;
  /** When the next period invoice is made; null when no further period will be. */
  readonly nextPeriodAt: Date | null;
  readonly returnUrl: string | null;
  readonly createdAt: Date;
}

/** A subscription with its last 24 periods, newest first (subscriptions.get() and cancel()). */
export interface SubscriptionDetail extends Subscription {
  readonly periods: readonly SubscriptionPeriod[];
}

export function parseSubscription(f: Fields): Subscription {
  return {
    id: f.string('id'),
    storeId: f.string('storeId'),
    externalReference: f.nullableString('externalReference'),
    price: parseSubscriptionPrice(f.object('price')),
    interval: f.string('interval'),
    intervalCount: f.int('intervalCount'),
    paymentWindowMinutes: f.nullableInt('paymentWindowMinutes'),
    startsAt: f.date('startsAt'),
    endsAfter: f.nullableInt('endsAfter'),
    endsAt: f.nullableDate('endsAt'),
    status: f.string('status'),
    cancelAtPeriodEnd: f.bool('cancelAtPeriodEnd'),
    cancelledAt: f.nullableDate('cancelledAt'),
    cancelReason: f.nullableString('cancelReason'),
    pastDueSince: f.nullableDate('pastDueSince'),
    pastDueUntil: f.nullableDate('pastDueUntil'),
    endedAt: f.nullableDate('endedAt'),
    nextPeriodIndex: f.int('nextPeriodIndex'),
    nextPeriodAt: f.nullableDate('nextPeriodAt'),
    returnUrl: f.nullableString('returnUrl'),
    createdAt: f.date('createdAt'),
  };
}

export function parseSubscriptionDetail(f: Fields): SubscriptionDetail {
  return { ...parseSubscription(f), periods: f.objects('periods', parseSubscriptionPeriod) };
}

/** The answer to creating a subscription. */
export interface CreatedSubscription {
  readonly subscription: Subscription;
  /** The invoice of the first period, with its checkoutUrl, when the subscription starts now; null when it starts later. */
  readonly invoice: CreatedInvoice | null;
  /** True when the idempotency key matched an earlier request and that subscription is returned. */
  readonly replayed: boolean;
}

export function parseCreatedSubscription(f: Fields): CreatedSubscription {
  const invoice = f.nullableObject('invoice');
  return { subscription: parseSubscription(f.object('subscription')), invoice: invoice === null ? null : parseCreatedInvoice(invoice), replayed: f.bool('replayed') };
}

/** One page of subscriptions, newest first; pass nextCursor to get the next page, null on the last one. */
export interface SubscriptionPage {
  readonly items: readonly Subscription[];
  readonly nextCursor: string | null;
}

export function parseSubscriptionPage(f: Fields): SubscriptionPage {
  return { items: f.objects('items', parseSubscription), nextCursor: f.nullableString('nextCursor') };
}

/**
 * What to bill: the price of each period (amountUsdCents, or amount with currency as for invoices) and the interval.
 * Ranges such as interval counts and the payment window are checked by the API, which names the field it refused.
 */
export interface CreateSubscriptionInput {
  readonly amountUsdCents?: number;
  /** In the smallest unit of currency. Goes with currency; converted at each period invoice. */
  readonly amount?: number;
  readonly currency?: string;
  /** See SubscriptionInterval. */
  readonly interval: string;
  /** How many intervals make one period; 1 when left out. */
  readonly intervalCount?: number;
  /** A future start of the first period, at most a year ahead (a free trial); now when left out. */
  readonly startsAt?: Date;
  /** End after this many periods. Not together with endsAt. */
  readonly endsAfter?: number;
  /** No period starts at or after this moment. Not together with endsAfter. */
  readonly endsAt?: Date;
  /** Minutes the buyer has to pay each period invoice, 15 to 10080 and not longer than a period. */
  readonly paymentWindowMinutes?: number;
  /** Your customer or plan id; every period invoice carries it too. */
  readonly externalReference?: string;
  readonly returnUrl?: string;
}
