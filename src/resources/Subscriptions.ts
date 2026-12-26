import type { Query, Transport } from '../http/Transport.js';
import { Fields } from '../model/Fields.js';
import {
  parseCreatedSubscription,
  parseSubscriptionDetail,
  parseSubscriptionPage,
  type CreatedSubscription,
  type CreateSubscriptionInput,
  type Subscription,
  type SubscriptionDetail,
  type SubscriptionPage,
} from '../model/Subscription.js';
import { SubscriptionInterval } from '../model/SubscriptionInterval.js';
import { priceBody } from './PriceBody.js';
import { isUtcDay } from '../time/isUtcDay.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,255}$/;
const INTERVALS: readonly string[] = Object.values(SubscriptionInterval);

/** Which subscriptions to list. Every filter is optional and they combine. */
export interface SubscriptionListFilter {
  /** See SubscriptionStatus. */
  readonly status?: string;
  /** Exactly this external reference. */
  readonly externalReference?: string;
  /** Created on or after this UTC day, YYYY-MM-DD. */
  readonly createdFrom?: string;
}

export interface ListSubscriptionsOptions extends SubscriptionListFilter {
  /** 1 to 100, 50 by default. */
  readonly limit?: number;
  readonly cursor?: string;
}

/**
 * Subscriptions of the store the API key belongs to, billed by invoice: each period the API makes an invoice and sends
 * subscription.invoice_created; the shop sends the buyer the payment link (CheckoutLink.forEvent). Nothing is charged
 * automatically.
 */
export class Subscriptions {
  constructor(private readonly transport: Transport) {}

  /**
   * Creates a subscription. When it starts now, the answer carries the first period invoice with its checkoutUrl; that
   * invoice gets no subscription.invoice_created event. Pass your own id as the idempotency key: a retry with the same key
   * and request returns the first subscription (replayed: true), and only then does this library retry on its own.
   */
  async create(input: CreateSubscriptionInput, options: { readonly idempotencyKey?: string } = {}): Promise<CreatedSubscription> {
    if (options.idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(options.idempotencyKey)) {
      throw new RangeError('The idempotency key must be 1 to 255 printable ASCII characters without spaces, such as your customer and plan id');
    }
    const body: Record<string, string | number> = priceBody(input);
    if (!INTERVALS.includes(input.interval)) throw new RangeError(`interval must be one of ${INTERVALS.join(', ')}`);
    body['interval'] = input.interval;
    if (input.endsAfter !== undefined && input.endsAt !== undefined) throw new RangeError('Give endsAfter or endsAt, not both');
    // The ranges (interval counts, window bounds, a start at most a year ahead) are the API's to check: it names the field.
    for (const name of ['intervalCount', 'endsAfter', 'paymentWindowMinutes'] as const) {
      const value = input[name];
      if (value === undefined) continue;
      if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive whole number`);
      body[name] = value;
    }
    for (const name of ['startsAt', 'endsAt'] as const) {
      const value = input[name];
      if (value === undefined) continue;
      if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new RangeError(`${name} must be a valid Date`);
      body[name] = value.toISOString();
    }
    if (input.externalReference !== undefined) body['externalReference'] = input.externalReference;
    if (input.returnUrl !== undefined) body['returnUrl'] = input.returnUrl;
    return parseCreatedSubscription(Fields.of(await this.transport.post('/v1/subscriptions', body, options.idempotencyKey), 'subscription'));
  }

  /** One subscription with its last 24 periods and their invoices, newest first. */
  async get(subscriptionId: string): Promise<SubscriptionDetail> {
    Subscriptions.checkId(subscriptionId);
    return parseSubscriptionDetail(Fields.of(await this.transport.get(`/v1/subscriptions/${subscriptionId}`), 'subscription'));
  }

  /** One page of subscriptions, newest first. */
  async list(options: ListSubscriptionsOptions = {}): Promise<SubscriptionPage> {
    const limit = options.limit ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('limit must be a whole number from 1 to 100');
    if (options.createdFrom !== undefined && !isUtcDay(options.createdFrom)) throw new RangeError('createdFrom must be a date as YYYY-MM-DD');
    if (options.externalReference !== undefined && (options.externalReference === '' || options.externalReference.length > 200)) {
      throw new RangeError('externalReference must be 1 to 200 characters');
    }
    if (options.cursor !== undefined) Subscriptions.checkId(options.cursor, 'A cursor is the nextCursor of the previous page');
    const query: Record<string, string | number> = { limit };
    if (options.cursor !== undefined) query['cursor'] = options.cursor;
    if (options.status !== undefined) query['status'] = options.status;
    if (options.externalReference !== undefined) query['externalReference'] = options.externalReference;
    if (options.createdFrom !== undefined) query['createdFrom'] = options.createdFrom;
    return parseSubscriptionPage(Fields.of(await this.transport.get('/v1/subscriptions', query satisfies Query), 'subscriptions'));
  }

  /** Every subscription, newest first, fetching the pages as you iterate: `for await (const s of subscriptions.all())`. */
  async *all(options: SubscriptionListFilter & { readonly pageSize?: number } = {}): AsyncGenerator<Subscription> {
    const { pageSize, ...filter } = options;
    let cursor: string | null = null;
    do {
      const page: SubscriptionPage = await this.list({ ...filter, limit: pageSize ?? 100, ...(cursor === null ? {} : { cursor }) });
      yield* page.items;
      cursor = page.nextCursor;
    } while (cursor !== null);
  }

  /**
   * Cancels a subscription. atPeriodEnd true: no further period is made, the current invoice stays payable and the
   * subscription becomes cancelled when the period ends. false: cancelled now, with its open invoices. There is no default:
   * the choice is yours on every call. A cancelled or ended subscription is refused with subscription_not_cancellable.
   */
  async cancel(subscriptionId: string, options: { readonly atPeriodEnd: boolean }): Promise<SubscriptionDetail> {
    Subscriptions.checkId(subscriptionId);
    // Checked at run time too: a JavaScript caller can leave it out, and a missing choice must not become one.
    const atPeriodEnd: unknown = (options as Partial<Record<'atPeriodEnd', unknown>> | undefined)?.atPeriodEnd;
    if (typeof atPeriodEnd !== 'boolean') throw new RangeError('atPeriodEnd must be true (cancel when the current period ends) or false (cancel now)');
    return parseSubscriptionDetail(Fields.of(await this.transport.post(`/v1/subscriptions/${subscriptionId}/cancel`, { atPeriodEnd }), 'subscription'));
  }

  // Ids are UUIDs; anything else (such as "..") could make the request reach another path with your key.
  private static checkId(id: string, what = 'A subscription id is a UUID'): void {
    if (!UUID.test(id)) throw new RangeError(`${what}, like 7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d`);
  }
}
