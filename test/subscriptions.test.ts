import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/ApiError.js';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import { SubscriptionInterval } from '../src/model/SubscriptionInterval.js';
import { SubscriptionStatus } from '../src/model/SubscriptionStatus.js';
import type { CreateSubscriptionInput } from '../src/model/Subscription.js';
import { json, problem } from './support/FakeFetch.js';
import { example } from './support/openApi.js';
import { testClient } from './support/client.js';

const ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const MONTHLY: CreateSubscriptionInput = { amountUsdCents: 1999, interval: SubscriptionInterval.MONTH };

describe('subscriptions.create', () => {
  it('sends every field and reads the subscription and its first invoice', async () => {
    const answer = example('POST', '/v1/subscriptions', 201);
    const { client, http } = testClient([json(201, answer)]);
    const created = await client.subscriptions.create(
      {
        amount: 1850,
        currency: 'EUR',
        interval: SubscriptionInterval.WEEK,
        intervalCount: 2,
        startsAt: new Date('2027-01-01T00:00:00Z'),
        endsAfter: 12,
        paymentWindowMinutes: 4320,
        externalReference: 'customer-77-gold',
        returnUrl: 'https://shop.example/thanks',
      },
      { idempotencyKey: 'customer-77-gold' },
    );
    expect(http.last()).toMatchObject({ method: 'POST', url: 'https://api.stablevoy.com/v1/subscriptions' });
    expect(http.last().headers['Idempotency-Key']).toBe('customer-77-gold');
    expect(JSON.parse(http.last().body ?? '')).toEqual({
      amount: 1850,
      currency: 'EUR',
      interval: 'week',
      intervalCount: 2,
      endsAfter: 12,
      paymentWindowMinutes: 4320,
      startsAt: '2027-01-01T00:00:00.000Z',
      externalReference: 'customer-77-gold',
      returnUrl: 'https://shop.example/thanks',
    });
    const sub = answer['subscription'] as Record<string, unknown>;
    expect(created.subscription).toMatchObject({ id: sub['id'], status: SubscriptionStatus.ACTIVE, price: sub['price'], interval: 'month', paymentWindowMinutes: 4320, endsAt: null });
    expect(created.subscription.startsAt).toEqual(new Date(sub['startsAt'] as string));
    expect(created.subscription.nextPeriodAt).toEqual(new Date(sub['nextPeriodAt'] as string));
    expect(created.invoice?.invoice.id).toBe((answer['invoice'] as Record<string, unknown>)['id']);
    expect(created.invoice?.checkoutUrl).toMatch(/\/pay\/\?i=/);
    expect(created.replayed).toBe(answer['replayed']);
  });

  it('reads a subscription that starts later, without an invoice', async () => {
    const answer = { ...example('POST', '/v1/subscriptions', 201), invoice: null };
    const created = await testClient([json(201, answer)]).client.subscriptions.create({ ...MONTHLY, startsAt: new Date('2027-01-01T00:00:00Z') });
    expect(created.invoice).toBeNull();
  });

  it.each([
    ['no price', { interval: 'month' }],
    ['both price forms', { ...MONTHLY, amount: 100, currency: 'EUR' }],
    ['an unknown interval', { ...MONTHLY, interval: 'fortnight' }],
    ['a fractional count', { ...MONTHLY, intervalCount: 1.5 }],
    ['a zero window', { ...MONTHLY, paymentWindowMinutes: 0 }],
    ['both ends', { ...MONTHLY, endsAfter: 3, endsAt: new Date('2027-06-01T00:00:00Z') }],
    ['an invalid date', { ...MONTHLY, startsAt: new Date('not a date') }],
  ])('refuses %s before sending anything', async (_name, input) => {
    const { client, http } = testClient([]);
    await expect(client.subscriptions.create(input as CreateSubscriptionInput)).rejects.toThrow(RangeError);
    expect(http.requests).toEqual([]);
  });

  it('refuses an idempotency key with spaces', async () => {
    const { client, http } = testClient([]);
    await expect(client.subscriptions.create(MONTHLY, { idempotencyKey: 'customer 77' })).rejects.toThrow(RangeError);
    expect(http.requests).toEqual([]);
  });

  it('passes on the code of a refusal', async () => {
    const { client } = testClient([json(422, problem(422, 'invalid_payment_window', 'The payment window is longer than one period'))]);
    const error = await client.subscriptions.create({ ...MONTHLY, interval: 'day', paymentWindowMinutes: 10080 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('invalid_payment_window');
  });

  it('refuses an answer without the subscription', async () => {
    const answer = { ...example('POST', '/v1/subscriptions', 201) };
    delete answer['subscription'];
    await expect(testClient([json(201, answer)]).client.subscriptions.create(MONTHLY)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});

describe('subscriptions.get, list and cancel', () => {
  it('reads one subscription with its periods and their invoices', async () => {
    const answer = example('GET', '/v1/subscriptions/{subscriptionId}', 200);
    const { client, http } = testClient([json(200, answer)]);
    const sub = await client.subscriptions.get(ID);
    expect(http.last()).toMatchObject({ method: 'GET', url: `https://api.stablevoy.com/v1/subscriptions/${ID}` });
    const period = (answer['periods'] as Record<string, unknown>[])[0] ?? {};
    expect(sub.periods[0]).toEqual({ ...period, start: new Date(period['start'] as string), end: new Date(period['end'] as string) });
  });

  it.each(['../invoices', '7a1b2c3d', ''])('refuses the id %j before sending anything', async (id) => {
    const { client, http } = testClient([]);
    await expect(client.subscriptions.get(id)).rejects.toThrow(RangeError);
    await expect(client.subscriptions.cancel(id, { atPeriodEnd: true })).rejects.toThrow(RangeError);
    expect(http.requests).toEqual([]);
  });

  it('lists with filters and walks every page', async () => {
    const page = example('GET', '/v1/subscriptions', 200);
    const { client, http } = testClient([json(200, { ...page, nextCursor: ID }), json(200, page)]);
    const ids: string[] = [];
    for await (const s of client.subscriptions.all({ status: SubscriptionStatus.PAST_DUE, externalReference: 'customer 77', createdFrom: '2026-11-01', pageSize: 20 })) ids.push(s.id);
    expect(ids).toHaveLength(2);
    expect(http.requests.map((r) => r.url)).toEqual([
      'https://api.stablevoy.com/v1/subscriptions?limit=20&status=past_due&externalReference=customer+77&createdFrom=2026-11-01',
      `https://api.stablevoy.com/v1/subscriptions?limit=20&cursor=${ID}&status=past_due&externalReference=customer+77&createdFrom=2026-11-01`,
    ]);
  });

  it('lists the first page without filters and walks it with the default page size', async () => {
    const page = example('GET', '/v1/subscriptions', 200);
    const { client, http } = testClient([json(200, page), json(200, page)]);
    expect((await client.subscriptions.list()).items).toHaveLength(1);
    for await (const s of client.subscriptions.all()) expect(s.id).toBeTypeOf('string');
    expect(http.requests.map((r) => r.url)).toEqual(['https://api.stablevoy.com/v1/subscriptions?limit=50', 'https://api.stablevoy.com/v1/subscriptions?limit=100']);
  });

  it.each([{ limit: 0 }, { limit: 101 }, { createdFrom: '1.11.2026' }, { externalReference: '' }, { cursor: 'next' }])('refuses the list options %o', async (options) => {
    const { client, http } = testClient([]);
    await expect(client.subscriptions.list(options)).rejects.toThrow(RangeError);
    expect(http.requests).toEqual([]);
  });

  it('cancels at the end of the period or now, as asked', async () => {
    const answer = example('POST', '/v1/subscriptions/{subscriptionId}/cancel', 200);
    const { client, http } = testClient([json(200, answer), json(200, answer)]);
    expect((await client.subscriptions.cancel(ID, { atPeriodEnd: true })).cancelAtPeriodEnd).toBe(true);
    expect(http.last()).toMatchObject({ method: 'POST', url: `https://api.stablevoy.com/v1/subscriptions/${ID}/cancel` });
    expect(JSON.parse(http.last().body ?? '')).toEqual({ atPeriodEnd: true });
    await client.subscriptions.cancel(ID, { atPeriodEnd: false });
    expect(JSON.parse(http.last().body ?? '')).toEqual({ atPeriodEnd: false });
  });

  it('never picks the cancel choice for the caller', async () => {
    const { client, http } = testClient([]);
    await expect(client.subscriptions.cancel(ID, {} as { atPeriodEnd: boolean })).rejects.toThrow(RangeError);
    await expect(client.subscriptions.cancel(ID, undefined as unknown as { atPeriodEnd: boolean })).rejects.toThrow(RangeError);
    expect(http.requests).toEqual([]);
  });
});
