import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/ApiError.js';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import { json, problem } from './support/FakeFetch.js';
import { testClient } from './support/client.js';

const ROWS = 'type,invoice_id,amount\r\npayment,0b7e2f4c-8d1a-4c3b-9e5f-1a2b3c4d5e6f,19.99\r\n';
const csv = () => new Response(`\ufeff${ROWS}`, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8' } });

describe('exports', () => {
  it('downloads the transactions file of a period as text without the byte order mark, asking for CSV', async () => {
    const { client, http } = testClient([csv()]);
    expect(await client.exports.transactions({ createdFrom: '2026-11-01', createdTo: '2026-11-30' })).toBe(ROWS);
    expect(http.last()).toMatchObject({ method: 'GET', url: 'https://api.stablevoy.com/v1/exports/transactions.csv?createdFrom=2026-11-01&createdTo=2026-11-30' });
    expect(http.last().headers['Accept']).toBe('text/csv');
  });

  it('downloads the invoices file with its filters', async () => {
    const { client, http } = testClient([csv(), csv()]);
    await client.exports.invoices({ createdFrom: '2026-11-01', createdTo: '2026-11-30', status: 'paid', source: 'woocommerce' });
    expect(http.last().url).toBe('https://api.stablevoy.com/v1/exports/invoices.csv?createdFrom=2026-11-01&createdTo=2026-11-30&status=paid&source=woocommerce');
    await client.exports.invoices({ createdFrom: '2026-11-01', createdTo: '2026-11-30' });
    expect(http.last().url).toBe('https://api.stablevoy.com/v1/exports/invoices.csv?createdFrom=2026-11-01&createdTo=2026-11-30');
  });

  it('refuses a day or a filter it cannot send, before any request', async () => {
    const { client, http } = testClient([]);
    await expect(client.exports.transactions({ createdFrom: '2026-11-1', createdTo: '2026-11-30' })).rejects.toThrow('createdFrom must be a UTC day');
    await expect(client.exports.transactions({ createdFrom: '2026-11-01', createdTo: '2026-13-45' })).rejects.toThrow('createdTo must be a UTC day');
    await expect(client.exports.transactions({ createdFrom: '2026-02-30', createdTo: '2026-03-01' })).rejects.toThrow('createdFrom must be a UTC day');
    await expect(client.exports.invoices({ createdFrom: '2026-11-01', createdTo: '2026-11-30', status: 'Paid; drop' })).rejects.toThrow('status must be a value');
    expect(http.requests).toHaveLength(0);
  });

  it.each(['', '\ufeff'])('refuses the empty file %j, which lacks even the header row', async (text) => {
    const { client } = testClient([new Response(text), new Response(text)]);
    const period = { createdFrom: '2026-11-01', createdTo: '2026-11-30' };
    await expect(client.exports.transactions(period)).rejects.toThrow(UnexpectedResponseError);
    await expect(client.exports.invoices(period)).rejects.toThrow('empty file');
  });

  it('passes the API refusal of a too long period through', async () => {
    const { client } = testClient([json(400, problem(400, 'invalid_export_period', 'At most 366 days'))]);
    const error = await client.exports.transactions({ createdFrom: '2025-01-01', createdTo: '2026-11-30' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'invalid_export_period' });
  });
});
