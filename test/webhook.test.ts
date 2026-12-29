import { createHmac } from 'node:crypto';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { SignatureError } from '../src/errors/SignatureError.js';
import { WebhookVerifier } from '../src/webhook/WebhookVerifier.js';
import { example } from './support/openApi.js';
import { vectors } from './support/vectors.js';

const [paid, test] = vectors.cases;
if (paid === undefined || test === undefined) throw new Error('fixture');
const at = (now: number) => ({ now: () => now });

describe('WebhookVerifier', () => {
  it('accepts what the API signed, from a string or from bytes', async () => {
    for (const c of vectors.cases) {
      const verifier = new WebhookVerifier(vectors.secret, 300, at(c.timestamp + 10));
      const body = JSON.parse(c.body) as { id: string; type: string };
      expect(await verifier.verify(c.body, c.header)).toMatchObject({ id: body.id, type: body.type });
      expect((await verifier.verify(new TextEncoder().encode(c.body), c.header)).id).toBe(body.id);
    }
  });

  it('reads the source of an invoice event and accepts an older event without it', async () => {
    const current = vectors.cases[2];
    if (current === undefined) throw new Error('fixture');
    const withSource = await new WebhookVerifier(vectors.secret, 300, at(current.timestamp)).verify(current.body, current.header);
    expect(withSource.invoice?.source).toEqual({ kind: 'plugin', platform: 'woocommerce', apiKeyId: '2f6a8c1e-4b3d-4e5f-9a7b-8c9d0e1f2a3b', apiKeyName: null, subscriptionId: null, periodIndex: null, periodAttempt: null });
    const older = await new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, paid.header);
    expect(older.invoice?.source).toBeUndefined();
  });

  it('accepts a stored invoice event recorded before the late invoice fields, without them', async () => {
    const older = await new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, paid.header);
    expect(older.invoice).not.toBeNull();
    for (const key of ['pricing', 'source', 'refundedAmount', 'fullyRefunded', 'shortfallUsdCents']) expect(older.invoice).not.toHaveProperty(key);
  });

  it('reads every late invoice field an event carries', async () => {
    const invoice = { ...example('GET', '/v1/invoices/{invoiceId}', 200), shortfallUsdCents: 80, fullyRefunded: true };
    const body = JSON.stringify({ id: 'e2a5c1d4-3b6f-4e8a-9c7d-1f2e3a4b5c6d', type: 'invoice.paid', createdAt: '2026-12-18T10:00:00.000Z', data: { invoice } });
    const header = `t=1000,v1=${createHmac('sha256', vectors.secret).update(`1000.${body}`).digest('hex')}`;
    const event = await new WebhookVerifier(vectors.secret, 300, at(1000)).verify(body, header);
    expect(event.invoice).toMatchObject({ pricing: null, source: { kind: 'plugin' }, refundedAmount: [], fullyRefunded: true, shortfallUsdCents: 80 });
  });

  it('gives the data of a payout attention event without an invoice', async () => {
    const c = vectors.cases[3];
    if (c === undefined || c.name !== 'store.payout_attention') throw new Error('fixture');
    const event = await new WebhookVerifier(vectors.secret, 300, at(c.timestamp)).verify(c.body, c.header);
    expect(event.type).toBe('store.payout_attention');
    expect(event.invoice).toBeNull();
    expect(event.data['payout']).toMatchObject({ status: 'unacknowledged', blockedNetworks: ['base', 'arbitrum'], dashboardUrl: 'https://stablevoy.com/app/' });
  });

  it('gives the invoice of an invoice event and the data of others', async () => {
    const event = await new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, paid.header);
    expect(event.invoice).not.toBeNull();
    expect(event.createdAt.toISOString()).toBe('2026-10-25T10:00:00.000Z');
    const other = await new WebhookVerifier(vectors.secret, 300, at(test.timestamp)).verify(test.body, test.header);
    expect(other.invoice).toBeNull();
    expect(other.data['message']).toBe('Test event from Stablevoy, café');
  });

  it.each([
    ['a changed body', { body: paid.body.replace('paid', 'pa1d') }, 'does not match'],
    ['a wrong secret', { secret: 'whsec_other' }, 'does not match'],
    ['a missing header', { header: undefined }, 'header is missing'],
    ['an empty header', { header: '  ' }, 'header is missing'],
    ['no timestamp', { header: 'v1=abc' }, 'malformed'],
    ['no signature', { header: `t=${paid.timestamp}` }, 'malformed'],
    ['an absurd timestamp', { header: paid.header.replace(/t=\d+/, 't=99999999999999999999') }, 'malformed'],
    ['an old signature', { now: paid.timestamp + 301 }, 'too old'],
    ['a signature from the future', { now: paid.timestamp - 301 }, 'too old'],
  ] as const)('refuses %s', async (_what, change, reason) => {
    const c = { body: paid.body, header: paid.header as string | undefined, secret: vectors.secret, now: paid.timestamp, ...change };
    await expect(new WebhookVerifier(c.secret, 300, at(c.now)).verify(c.body, c.header)).rejects.toThrow(reason);
  });

  it('accepts any of several signatures', async () => {
    const header = paid.header.replace(',v1=', `,v1=${'0'.repeat(64)},v1=`);
    expect((await new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, header)).type).toBe('invoice.paid');
  });

  it.each(vectors.headers.accepted)('reads the header %j', async (header) => {
    expect((await new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, header)).type).toBe('invoice.paid');
  });

  it.each(vectors.headers.refused)('refuses the header %j', async (header) => {
    await expect(new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(paid.body, header)).rejects.toThrow('malformed');
  });

  it.each(Object.entries(vectors.bodies.refusedBase64))('refuses a signed body with %s', async (_what, base64) => {
    const body = Buffer.from(base64, 'base64');
    const signature = createHmac('sha256', vectors.secret).update('1000.').update(body).digest('hex');
    await expect(new WebhookVerifier(vectors.secret, 300, at(1000)).verify(body, `t=1000,v1=${signature}`)).rejects.toThrow(SignatureError);
  });

  it.each([
    ['not JSON', 'hello', 'is not JSON'],
    ['JSON that is no event', '{"hello":"world"}', 'is not a Stablevoy event'],
  ])('refuses a signed body that is %s', async (_what, body, reason) => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(vectors.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`1000.${body}`)));
    const header = `t=1000,v1=${Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    await expect(new WebhookVerifier(vectors.secret, 300, at(1000)).verify(body, header)).rejects.toThrow(reason);
  });

  // A SignatureError, like every other refusal, so "catch SignatureError, answer 401" covers it.
  it('refuses bytes that are not UTF-8 as a bad signature', async () => {
    await expect(new WebhookVerifier(vectors.secret, 300, at(paid.timestamp)).verify(new Uint8Array([0xff, 0xfe]), paid.header)).rejects.toThrow(SignatureError);
  });

  it('create() uses the system clock, so an old vector is refused', async () => {
    await expect(WebhookVerifier.create(vectors.secret).verify(paid.body, paid.header)).rejects.toThrow(SignatureError);
    await expect(WebhookVerifier.create(vectors.secret, { toleranceSeconds: 600 }).verify(paid.body, paid.header)).rejects.toThrow('too old');
  });

  it('create() takes 300 seconds by default and the tolerance it is given', async () => {
    const now = Math.floor(Date.now() / 1000);
    const sign = async (timestamp: number): Promise<string> => {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(vectors.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${paid.body}`)));
      return `t=${timestamp},v1=${Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    };
    const tenMinutesAgo = await sign(now - 600);
    await expect(WebhookVerifier.create(vectors.secret).verify(paid.body, tenMinutesAgo)).rejects.toThrow('too old');
    expect((await WebhookVerifier.create(vectors.secret, { toleranceSeconds: 900 }).verify(paid.body, tenMinutesAgo)).type).toBe('invoice.paid');
    expect((await WebhookVerifier.create(vectors.secret).verify(paid.body, await sign(now - 60))).type).toBe('invoice.paid');
  });

  it.each([' ', '\n', '\r\n', 'whsec_first\nsecond', 'whsec_\u00e9'])('refuses the secret %j without repeating it, so no event signed with it can pass', (secret) => {
    const create = () => WebhookVerifier.create(secret);
    expect(create).toThrow(RangeError);
    expect(create).toThrow('The webhook signing secret is empty or has a space');
    expect(create).not.toThrow(/first|second/);
  });

  it('accepts a secret read from a file with a line break at the end', async () => {
    expect((await new WebhookVerifier(`${vectors.secret}\n`, 300, at(paid.timestamp)).verify(paid.body, paid.header)).type).toBe('invoice.paid');
  });

  it('does not show the secret when it is logged', () => {
    const verifier = WebhookVerifier.create(vectors.secret);
    expect(JSON.stringify(verifier) + inspect(verifier, { depth: null, showHidden: true })).not.toContain(vectors.secret);
  });

  it('needs a secret and a whole positive tolerance', () => {
    expect(() => new WebhookVerifier('', 300, at(0))).toThrow(RangeError);
    expect(() => new WebhookVerifier('whsec_x', 0, at(0))).toThrow(RangeError);
    expect(() => new WebhookVerifier('whsec_x', 1.5, at(0))).toThrow(RangeError);
    expect(() => WebhookVerifier.create('')).toThrow(RangeError);
    expect(() => WebhookVerifier.create('whsec_x', { toleranceSeconds: 0 })).toThrow(RangeError);
  });
});
