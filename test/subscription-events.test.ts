import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CheckoutLink } from '../src/checkout/CheckoutLink.js';
import { PayoutAnchor } from '../src/checkout/PayoutAnchor.js';
import { PayoutMismatchError } from '../src/errors/PayoutMismatchError.js';
import { SignatureError } from '../src/errors/SignatureError.js';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import { SubscriptionEventType } from '../src/model/SubscriptionEventType.js';
import { WebhookVerifier } from '../src/webhook/WebhookVerifier.js';
import { example } from './support/openApi.js';

const SECRET = 'svwhsec_test_subscription_events';
const NOW = 1_796_000_000;
const SUBSCRIPTION = example('POST', '/v1/subscriptions', 201)['subscription'] as Record<string, unknown>;
const CHECKOUT_URL = 'https://stablevoy.com/pay/?i=0b7e2f4c-8d1a-4c3b-9e5f-1a2b3c4d5e6f';
const INVOICE: Record<string, unknown> = { ...example('GET', '/v1/invoices/{invoiceId}', 200), checkoutUrl: CHECKOUT_URL };
const FAILURE = { reason: 'networks_unavailable', message: 'No network can take payments right now', nextAttemptAt: '2026-12-06T12:10:00.000Z', givesUpAt: '2026-12-07T12:00:00.000Z' };

/** Signs a body the way the API signs a delivery. */
async function deliver(type: string, data: Record<string, unknown>) {
  const body = JSON.stringify({ id: '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', type, createdAt: '2026-12-06T12:00:00.000Z', data });
  const v1 = createHmac('sha256', SECRET).update(`${NOW}.${body}`).digest('hex');
  return new WebhookVerifier(SECRET, { clock: { now: () => NOW } }).verify(body, `t=${NOW},v1=${v1}`);
}

const payout = (INVOICE['depositAddresses'] as { payoutAddress: string }[])[0]?.payoutAddress ?? '';

describe('subscription events', () => {
  it('gives the subscription, the period invoice and its link of invoice_created', async () => {
    const event = await deliver(SubscriptionEventType.INVOICE_CREATED, { subscription: SUBSCRIPTION, invoice: INVOICE });
    expect(event.subscription?.id).toBe(SUBSCRIPTION['id']);
    expect(event.invoice?.id).toBe(INVOICE['id']);
    expect(event.checkoutUrl).toBe(CHECKOUT_URL);
    expect(event.failure).toBeNull();
  });

  it('gives the failure of invoice_failed, and of a past_due without invoice', async () => {
    const failed = await deliver(SubscriptionEventType.INVOICE_FAILED, { subscription: SUBSCRIPTION, failure: FAILURE });
    expect(failed.failure).toEqual({ ...FAILURE, nextAttemptAt: new Date(FAILURE.nextAttemptAt), givesUpAt: new Date(FAILURE.givesUpAt) });
    expect(failed.invoice).toBeNull();
    const pastDue = await deliver(SubscriptionEventType.PAST_DUE, { subscription: { ...SUBSCRIPTION, status: 'past_due' }, invoice: null, failure: FAILURE });
    expect(pastDue.invoice).toBeNull();
    expect(pastDue.checkoutUrl).toBeNull();
    expect(pastDue.failure?.reason).toBe('networks_unavailable');
  });

  it('gives only the subscription of the other types', async () => {
    const cancelled = await deliver(SubscriptionEventType.CANCELLED, { subscription: { ...SUBSCRIPTION, status: 'cancelled', cancelReason: 'payment_failed', cancelledAt: '2026-12-06T12:00:00.000Z' } });
    expect(cancelled.subscription?.cancelReason).toBe('payment_failed');
    expect([cancelled.invoice, cancelled.checkoutUrl, cancelled.failure]).toEqual([null, null, null]);
  });

  it('refuses a subscription event without its subscription', async () => {
    const error = await deliver(SubscriptionEventType.RECOVERED, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignatureError);
    expect((error as SignatureError).message).toContain('subscription is missing');
  });

  it.each([
    [SubscriptionEventType.INVOICE_CREATED, {}, 'invoice is missing'],
    [SubscriptionEventType.INVOICE_FAILED, {}, 'failure is missing'],
    [SubscriptionEventType.PAST_DUE, { invoice: null }, 'failure is missing'],
    [SubscriptionEventType.PAST_DUE, {}, 'invoice is missing'],
  ])('refuses %s without what that type always carries', async (type, extra, reason) => {
    const error = await deliver(type, { subscription: SUBSCRIPTION, ...extra }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignatureError);
    expect((error as SignatureError).message).toContain(reason);
  });

  it('reads a subscription type added later as far as it carries an invoice and a failure', async () => {
    const event = await deliver('subscription.paused', { subscription: SUBSCRIPTION, invoice: INVOICE, failure: FAILURE });
    expect([event.invoice?.id, event.checkoutUrl, event.failure?.reason]).toEqual([INVOICE['id'], CHECKOUT_URL, 'networks_unavailable']);
  });

  it('leaves invoice events as they were', async () => {
    const event = await deliver('invoice.paid', { invoice: INVOICE });
    expect([event.subscription, event.checkoutUrl, event.failure]).toEqual([null, null, null]);
    expect(event.invoice?.id).toBe(INVOICE['id']);
  });
});

describe('CheckoutLink.forEvent', () => {
  it('builds the anchored link of the period invoice from the site and the invoice id', async () => {
    const event = await deliver(SubscriptionEventType.PAST_DUE, { subscription: SUBSCRIPTION, invoice: INVOICE });
    const link = new CheckoutLink().forEvent(event, new PayoutAnchor({ evm: payout }));
    expect(link.url).toBe(`https://stablevoy.com/pay/?i=${String(INVOICE['id'])}#payout=evm:${payout}`);
  });

  it('refuses a link of another site and a wallet the shop did not confirm', async () => {
    const foreign = await deliver(SubscriptionEventType.INVOICE_CREATED, { subscription: SUBSCRIPTION, invoice: { ...INVOICE, checkoutUrl: 'https://evil.example/pay/?i=1' } });
    expect(() => new CheckoutLink().forEvent(foreign, new PayoutAnchor({ evm: payout }))).toThrow(UnexpectedResponseError);
    const event = await deliver(SubscriptionEventType.INVOICE_CREATED, { subscription: SUBSCRIPTION, invoice: INVOICE });
    expect(() => new CheckoutLink().forEvent(event, new PayoutAnchor({ evm: `0x${'1'.repeat(40)}` }))).toThrow(PayoutMismatchError);
  });

  it('refuses an event that carries no invoice', async () => {
    const event = await deliver(SubscriptionEventType.PAST_DUE, { subscription: SUBSCRIPTION, invoice: null, failure: FAILURE });
    expect(() => new CheckoutLink().forEvent(event, new PayoutAnchor({ evm: payout }))).toThrow(/subscription\.past_due event carries no invoice/);
  });
});
