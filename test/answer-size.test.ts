import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import { MAX_FILE_BYTES, MAX_JSON_BYTES, readAnswer } from '../src/http/readAnswer.js';
import { testClient } from './support/client.js';

const streamed = (...pieces: Uint8Array<ArrayBuffer>[]): ReadableStream<Uint8Array<ArrayBuffer>> =>
  new ReadableStream({ start: (controller) => { for (const piece of pieces) controller.enqueue(piece); controller.close(); } });
const bytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

describe('the size of an answer', () => {
  it('reads up to the limit and not a byte more', async () => {
    expect(await readAnswer(new Response('hello'), 5)).toBe('hello');
    expect(await readAnswer(new Response('hello!'), 5)).toBeNull();
    expect(await readAnswer(new Response(streamed(bytes('abc'), bytes('def'))), 5)).toBeNull();
  });

  it('reads an answer without a body', async () => {
    expect(await readAnswer(new Response(null, { status: 204 }), 5)).toBe('');
  });

  it('joins a character cut between two pieces', async () => {
    const text = bytes('caf\u00e9');
    expect(await readAnswer(new Response(streamed(text.slice(0, 4), text.slice(4))), 100)).toBe('caf\u00e9');
  });

  it('reads the Node stream a fetch of the caller may give', async () => {
    const answer = { body: Readable.from([Buffer.from('he'), Buffer.from('llo')]) } as unknown as Response;
    expect(await readAnswer(answer, 5)).toBe('hello');
  });

  it.each([200, 503])('refuses a larger answer with HTTP %i and does not ask again', async (status) => {
    const { client, http } = testClient([new Response(streamed(new Uint8Array(MAX_JSON_BYTES + 1)), { status })]);
    const error: unknown = await client.platform.limits().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect((error as Error).message).toBe('The API answered with more than 16777216 bytes');
    expect(http.requests).toHaveLength(1);
  });

  it('reads a file larger than a JSON answer may be, up to its own limit', async () => {
    const period = { createdFrom: '2026-11-01', createdTo: '2026-11-30' };
    const row = new Uint8Array(MAX_JSON_BYTES + 1).fill(97);
    expect(await testClient([new Response(streamed(row))]).client.exports.transactions(period)).toHaveLength(MAX_JSON_BYTES + 1);
    await expect(testClient([new Response(streamed(new Uint8Array(MAX_FILE_BYTES + 1)))]).client.exports.transactions(period)).rejects.toThrow('more than 268435456 bytes');
  });
});
