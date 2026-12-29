import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/ApiError.js';
import { RateLimitedError } from '../src/errors/RateLimitedError.js';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import { WEBHOOK_DELIVERY_STATUS } from '../src/model/WebhookEventRecord.js';
import { json, problem } from './support/FakeFetch.js';
import { example } from './support/openApi.js';
import { testClient } from './support/client.js';

const STORE = '7c3360b5-e8cc-4775-8a13-7324d4f1296e';
const EVENT = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('webhook delivery', () => {
  it('sends a test event and returns its id', async () => {
    const answer = example('POST', '/v1/stores/{storeId}/webhook/test', 202);
    const { client, http } = testClient([json(202, answer)]);
    expect(await client.stores.sendTestWebhook(STORE)).toBe(answer['eventId']);
    expect(http.last()).toMatchObject({ method: 'POST', url: `https://api.stablevoy.com/v1/stores/${STORE}/webhook/test` });
  });

  it('names a store without a webhook URL and a used up allowance, and does not repeat the request', async () => {
    const { client, http } = testClient([
      json(409, problem(409, ApiError.WEBHOOK_NOT_CONFIGURED, 'The store has no webhook URL')),
      json(429, problem(429, 'rate_limited', 'Too many test events')),
    ]);
    await expect(client.stores.sendTestWebhook(STORE)).rejects.toMatchObject({ code: 'webhook_not_configured' });
    await expect(client.stores.sendTestWebhook(STORE)).rejects.toBeInstanceOf(RateLimitedError);
    expect(http.requests).toHaveLength(2);
  });

  it('reads a delivered event', async () => {
    const { client, http } = testClient([json(200, example('GET', '/v1/stores/{storeId}/webhook-events/{eventId}', 200))]);
    const event = await client.stores.webhookEvent(STORE, EVENT);
    expect(http.last()).toMatchObject({ method: 'GET', url: `https://api.stablevoy.com/v1/stores/${STORE}/webhook-events/${EVENT}` });
    expect(event).toMatchObject({ deliveryStatus: WEBHOOK_DELIVERY_STATUS.DELIVERED, attempts: 1, lastError: null });
    expect(event.deliveries).toEqual([{ attempt: 1, statusCode: 200, error: null, durationMs: 182, attemptedAt: new Date('2026-10-16T12:00:01.000Z') }]);
  });

  it('reads what the endpoint answered to a refused event', async () => {
    const deliveries = [
      { attempt: 1, statusCode: 403, error: 'Endpoint answered HTTP 403', durationMs: 95, attemptedAt: '2026-10-16T12:00:01.000Z' },
      { attempt: 2, statusCode: null, error: 'Timed out', durationMs: 10000, attemptedAt: '2026-10-16T12:00:31.000Z' },
    ];
    const refused = { id: EVENT, type: 'webhook.test', deliveryStatus: 'pending', attempts: 2, nextAttemptAt: '2026-10-16T12:02:31.000Z', lastError: 'Timed out', createdAt: '2026-10-16T12:00:00.000Z', deliveries };
    const event = await testClient([json(200, refused)]).client.stores.webhookEvent(STORE, EVENT);
    expect(event).toEqual({
      ...refused,
      nextAttemptAt: new Date('2026-10-16T12:02:31.000Z'),
      createdAt: new Date('2026-10-16T12:00:00.000Z'),
      deliveries: deliveries.map((d) => ({ ...d, attemptedAt: new Date(d.attemptedAt) })),
    });
  });

  it('refuses an event without its deliveries', async () => {
    const answer = example('GET', '/v1/stores/{storeId}/webhook-events/{eventId}', 200);
    delete answer['deliveries'];
    const reading = testClient([json(200, answer)]).client.stores.webhookEvent(STORE, EVENT);
    await expect(reading).rejects.toThrow('webhook event.deliveries is missing');
    await expect(reading).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('refuses an id that is not a UUID before a request', async () => {
    const { client, http } = testClient([]);
    await expect(client.stores.sendTestWebhook('..')).rejects.toThrow('A store id is a UUID');
    await expect(client.stores.webhookEvent('..', EVENT)).rejects.toThrow('A store id is a UUID');
    await expect(client.stores.webhookEvent(STORE, '../secret')).rejects.toThrow('An event id is a UUID');
    // A list of one id turns into that id as text, so only the type tells it apart.
    await expect(client.invoices.get([EVENT] as unknown as string)).rejects.toThrow('An invoice id is a UUID');
    expect(http.requests).toEqual([]);
  });
});
