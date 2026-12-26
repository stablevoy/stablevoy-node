import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/ApiError.js';
import { RefundEventType, isRefundEvent } from '../src/model/RefundEventType.js';
import { RefundStatus } from '../src/model/RefundStatus.js';
import { WebhookVerifier } from '../src/webhook/WebhookVerifier.js';
import { json, problem } from './support/FakeFetch.js';
import { example } from './support/openApi.js';
import { testClient } from './support/client.js';

const INVOICE_ID = '0b7e2f4c-8d1a-4c3b-9e5f-1a2b3c4d5e6f';
const REFUND_ID = '2c4e6a8b-1d3f-4a5b-9c7d-0e2f4a6b8c1d';
const API = 'https://api.stablevoy.com';

describe('refunds.create', () => {
  it('sends every field with the idempotency key and reads the refund and the buyer link', async () => {
    const answer = example('POST', '/v1/invoices/{invoiceId}/refunds', 201);
    const { client, http } = testClient([json(201, answer)]);
    const created = await client.refunds.create(
      INVOICE_ID,
      { amount: '12.50', currency: 'EUR', network: 'base', token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', refundAddress: '0x3f5ce5fbfe3e9af3971dd833d26ba9b5c936f0be', reason: 'Out of stock' },
      { idempotencyKey: 'order-1001-refund-1' },
    );
    expect(http.last()).toMatchObject({ method: 'POST', url: `${API}/v1/invoices/${INVOICE_ID}/refunds` });
    expect(http.last().headers['Idempotency-Key']).toBe('order-1001-refund-1');
    expect(JSON.parse(http.last().body ?? '')).toEqual({ amount: '12.50', currency: 'EUR', network: 'base', token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', refundAddress: '0x3f5ce5fbfe3e9af3971dd833d26ba9b5c936f0be', reason: 'Out of stock' });
    expect(created.refundUrl).toBe(answer['refundUrl']);
    expect(created.refund).toMatchObject({ id: REFUND_ID, invoiceId: INVOICE_ID, status: RefundStatus.AWAITING_ADDRESS, network: 'base', amount: '19990000', refundAddress: null, addressRefusal: null, transfer: null, createdVia: 'api_key' });
    expect(created.refund.token).toEqual({ symbol: 'USDC', address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', decimals: 6 });
    expect(created.refund.createdAt).toEqual(new Date('2026-12-12T10:00:00.000Z'));
  });

  it('sends an empty body for a full refund', async () => {
    const { client, http } = testClient([json(201, example('POST', '/v1/invoices/{invoiceId}/refunds', 201))]);
    await client.refunds.create(INVOICE_ID);
    expect(JSON.parse(http.last().body ?? '')).toEqual({});
    expect(http.last().headers['Idempotency-Key']).toBeUndefined();
  });

  it('refuses bad input before any request', async () => {
    const { client, http } = testClient([]);
    await expect(client.refunds.create('order-1')).rejects.toThrow('An invoice id is a UUID');
    await expect(client.refunds.create(INVOICE_ID, { amount: '1' })).rejects.toThrow('amount and currency go together');
    await expect(client.refunds.create(INVOICE_ID, { currency: 'USD' })).rejects.toThrow('amount and currency go together');
    await expect(client.refunds.create(INVOICE_ID, { amount: '1,5', currency: 'USD' })).rejects.toThrow('plain decimal string');
    await expect(client.refunds.create(INVOICE_ID, { amount: 12.5 as unknown as string, currency: 'USD' })).rejects.toThrow('plain decimal string');
    await expect(client.refunds.create(INVOICE_ID, { amount: '1'.repeat(25), currency: 'USD' })).rejects.toThrow('plain decimal string');
    await expect(client.refunds.create(INVOICE_ID, { amount: '1', currency: 'usd' })).rejects.toThrow('3 to 10 capital letters');
    await expect(client.refunds.create(INVOICE_ID, { network: '' })).rejects.toThrow('network must be 1 to 64 characters');
    await expect(client.refunds.create(INVOICE_ID, { refundAddress: 'x'.repeat(65) })).rejects.toThrow('refundAddress must be 1 to 64 characters');
    await expect(client.refunds.create(INVOICE_ID, { reason: 'x'.repeat(201) })).rejects.toThrow('reason must be 1 to 200 characters');
    await expect(client.refunds.create(INVOICE_ID, {}, { idempotencyKey: 'has space' })).rejects.toThrow('idempotency key');
    expect(http.requests).toHaveLength(0);
  });

  it('passes the API refusal through with its code', async () => {
    const { client } = testClient([json(409, problem(409, 'refunds_unavailable_with_plugin', 'Refund this order from the order screen of your shop.'))]);
    const error = await client.refunds.create(INVOICE_ID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'refunds_unavailable_with_plugin' });
  });
});

describe('refunds read and change', () => {
  it('lists the refunds of an invoice with what is left to refund', async () => {
    const answer = example('GET', '/v1/invoices/{invoiceId}/refunds', 200);
    const { client, http } = testClient([json(200, answer)]);
    const list = await client.refunds.list(INVOICE_ID);
    expect(http.last()).toMatchObject({ method: 'GET', url: `${API}/v1/invoices/${INVOICE_ID}/refunds` });
    expect(list.refunds.map((r) => r.id)).toEqual([REFUND_ID]);
    expect(list.refundable).toEqual([{ network: 'base', token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', tokenDecimals: 6, confirmed: '19990000', remaining: '0' }]);
  });

  it('reads who paid, the replaced buyer link and the transaction sent from the dashboard', async () => {
    const answer = example('GET', '/v1/refunds/{refundId}', 200);
    const at = '2026-12-12T11:00:00.000Z';
    const { client } = testClient([
      json(200, { ...answer, linkReplacement: { at, apiKeyName: 'My Shop' }, sent: { txHash: '0xab', at, explorerUrl: 'https://basescan.org/tx/0xab' } }),
      json(200, answer),
    ]);
    const refund = await client.refunds.get(REFUND_ID);
    expect(refund.paidFrom).toEqual(answer['paidFrom']);
    expect(refund.linkReplacement).toEqual({ at: new Date(at), apiKeyName: 'My Shop' });
    expect(refund.sent).toEqual({ txHash: '0xab', at: new Date(at), explorerUrl: 'https://basescan.org/tx/0xab' });
    expect(await client.refunds.get(REFUND_ID)).toMatchObject({ linkReplacement: null, sent: null });
  });

  it('reads a refund event recorded before the API sent those fields, without them', async () => {
    const older = Object.fromEntries(Object.entries(example('GET', '/v1/refunds/{refundId}', 200)).filter(([key]) => !['paidFrom', 'linkReplacement', 'sent'].includes(key)));
    const refund = await testClient([json(200, older)]).client.refunds.get(REFUND_ID);
    expect(refund.id).toBe(REFUND_ID);
    for (const key of ['paidFrom', 'linkReplacement', 'sent']) expect(refund).not.toHaveProperty(key);
  });

  it('gets a completed refund with its transfer and dates', async () => {
    const { client, http } = testClient([json(200, example('GET', '/v1/refunds/{refundId}', 200))]);
    const refund = await client.refunds.get(REFUND_ID);
    expect(http.last()).toMatchObject({ method: 'GET', url: `${API}/v1/refunds/${REFUND_ID}` });
    expect(refund).toMatchObject({ status: RefundStatus.COMPLETED, addressSource: 'buyer_link', reason: 'Out of stock', senders: ['0x8ba1f109551bd432803012645ac136ddd64dba72'] });
    expect(refund.transfer).toEqual({ txHash: '0x9b2f0e4c1a7d3b5e8f6a2c4d0e1b3a5c7d9f2e4b6a8c0d1e3f5a7b9c2d4e6f8a', from: '0x8ba1f109551bd432803012645ac136ddd64dba72', blockNumber: 23456789, explorerUrl: 'https://basescan.org/tx/0x9b2f0e4c1a7d3b5e8f6a2c4d0e1b3a5c7d9f2e4b6a8c0d1e3f5a7b9c2d4e6f8a' });
    expect(refund.completedAt).toEqual(new Date('2026-12-12T11:03:00.000Z'));
    expect(refund.cancelledAt).toBeNull();
  });

  it('reads an address refused by screening', async () => {
    const answer = { ...example('GET', '/v1/refunds/{refundId}', 200), status: 'awaiting_address', addressRefusal: { code: 'sanctioned_address', at: '2026-12-12T10:10:00.000Z' } };
    const { client } = testClient([json(200, answer)]);
    expect((await client.refunds.get(REFUND_ID)).addressRefusal).toEqual({ code: 'sanctioned_address', at: new Date('2026-12-12T10:10:00.000Z') });
  });

  it('cancels a refund and makes a new buyer link', async () => {
    const cancelled = example('POST', '/v1/refunds/{refundId}/cancel', 200);
    const link = example('POST', '/v1/refunds/{refundId}/link', 200);
    const { client, http } = testClient([json(200, cancelled), json(200, link)]);
    expect((await client.refunds.cancel(REFUND_ID)).status).toBe(RefundStatus.CANCELLED);
    expect(http.last()).toMatchObject({ method: 'POST', url: `${API}/v1/refunds/${REFUND_ID}/cancel` });
    expect(await client.refunds.newLink(REFUND_ID)).toBe(link['refundUrl']);
    expect(http.last()).toMatchObject({ method: 'POST', url: `${API}/v1/refunds/${REFUND_ID}/link` });
  });

  it('refuses an id that is not a UUID', async () => {
    const { client, http } = testClient([]);
    await expect(client.refunds.get('1')).rejects.toThrow('A refund id is a UUID');
    await expect(client.refunds.list('1')).rejects.toThrow('An invoice id is a UUID');
    await expect(client.refunds.cancel('1')).rejects.toThrow('A refund id is a UUID');
    await expect(client.refunds.newLink('1')).rejects.toThrow('A refund id is a UUID');
    expect(http.requests).toHaveLength(0);
  });
});

describe('invoice refund fields', () => {
  it('reads refundedAmount and fullyRefunded', async () => {
    const invoice = { ...example('GET', '/v1/invoices/{invoiceId}', 200), refundedAmount: [{ network: 'base', token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', amount: '5000000' }], fullyRefunded: false };
    const { client } = testClient([json(200, invoice)]);
    const read = await client.invoices.get(INVOICE_ID);
    expect(read.refundedAmount).toEqual([{ network: 'base', token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', amount: '5000000' }]);
    expect(read.fullyRefunded).toBe(false);
  });
});

describe('refund events', () => {
  const SECRET = 'svwhsec_test_refund_events';
  const NOW = 1_796_000_000;
  const deliver = (type: string, data: Record<string, unknown>) => {
    const body = JSON.stringify({ id: '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', type, createdAt: '2026-12-12T11:03:05.000Z', data });
    const v1 = createHmac('sha256', SECRET).update(`${NOW}.${body}`).digest('hex');
    return new WebhookVerifier(SECRET, 300, { now: () => NOW }).verify(body, `t=${NOW},v1=${v1}`);
  };

  it('gives the refund of every refund.* event and no invoice', async () => {
    const refund = example('GET', '/v1/refunds/{refundId}', 200);
    for (const type of Object.values(RefundEventType)) {
      const event = await deliver(type, { refund });
      expect(isRefundEvent(event.type)).toBe(true);
      expect(event.invoice).toBeNull();
      expect(event.subscription).toBeNull();
      expect(event.refund).toMatchObject({ id: REFUND_ID, invoiceId: INVOICE_ID, status: RefundStatus.COMPLETED });
    }
  });

  it('gives no refund on other events', async () => {
    const event = await deliver('invoice.paid', { invoice: example('GET', '/v1/invoices/{invoiceId}', 200) });
    expect(event.refund).toBeNull();
    expect(isRefundEvent(event.type)).toBe(false);
  });
});
