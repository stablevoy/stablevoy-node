import type { ApiError } from '../errors/ApiError.js';
import { ConfigurationError } from '../errors/ConfigurationError.js';
import { TransportError } from '../errors/TransportError.js';
import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import { cleanSecret } from '../keys/cleanSecret.js';
import type { ErrorFactory } from './ErrorFactory.js';
import { MAX_FILE_BYTES, MAX_JSON_BYTES, readAnswer } from './readAnswer.js';
import type { RetryPolicy } from './RetryPolicy.js';
import type { Sleep } from './Sleep.js';
import type { Query, Transport } from './Transport.js';

export interface FetchTransportOptions {
  /** null only for the one call made before a shop has a key, the connect exchange: then no Authorization is sent. */
  readonly apiKey: string | null;
  readonly baseUrl: string;
  readonly userAgent: string;
  readonly retries: RetryPolicy;
  readonly fetch: typeof fetch;
  readonly sleep: Sleep;
  readonly errors: ErrorFactory;
  /** Each attempt is aborted after this many seconds, so a server that never answers cannot hang the caller. */
  readonly timeoutSeconds: number;
}

/**
 * The API over fetch: Bearer API key, JSON in and out, errors as exceptions, and retries only where a repeat cannot do
 * harm (reads, deletes, and creates that carry an Idempotency-Key).
 */
export class FetchTransport implements Transport {
  /** Private at run time too: the options hold the API key, and a logged or serialized client must not show it. */
  readonly #options: FetchTransportOptions;
  private readonly baseUrl: string;

  constructor(options: FetchTransportOptions) {
    const apiKey = options.apiKey === null ? null : cleanSecret(options.apiKey);
    if (options.apiKey !== null && apiKey === null) throw new ConfigurationError('The API key is empty or has a space, a line break or another character a key never has. Copy it again from the Stablevoy dashboard.');
    if (!(options.timeoutSeconds > 0 && options.timeoutSeconds <= 600)) throw new ConfigurationError(`timeoutSeconds must be more than 0 and at most 600; got ${String(options.timeoutSeconds)}`);
    this.#options = { ...options, apiKey };
    this.baseUrl = FetchTransport.checkedBaseUrl(options.baseUrl);
  }

  get(path: string, query: Query = {}): Promise<unknown> {
    return this.send(this.url(path, query), { method: 'GET' }, true, MAX_JSON_BYTES).then((text) => FetchTransport.decode(text));
  }

  getText(path: string, query: Query = {}): Promise<string> {
    return this.send(this.url(path, query), { method: 'GET', headers: { Accept: 'text/csv' } }, true, MAX_FILE_BYTES);
  }

  async delete(path: string): Promise<void> {
    await this.send(`${this.baseUrl}${path}`, { method: 'DELETE' }, true, MAX_JSON_BYTES);
  }

  post(path: string, body: unknown, idempotencyKey?: string): Promise<unknown> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idempotencyKey !== undefined) headers['Idempotency-Key'] = idempotencyKey;
    return this.send(`${this.baseUrl}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }, idempotencyKey !== undefined, MAX_JSON_BYTES).then((text) => FetchTransport.decode(text));
  }

  /** The body of the first successful answer, or the error of the last failed attempt. */
  private async send(url: string, init: { method: string; headers?: Record<string, string>; body?: string }, retryable: boolean, maxBytes: number): Promise<string> {
    const headers: Record<string, string> = { Accept: 'application/json', ...init.headers, 'User-Agent': this.#options.userAgent };
    if (this.#options.apiKey !== null) headers['Authorization'] = `Bearer ${this.#options.apiKey}`;
    // The API never redirects; following one would carry the key wherever it points. 'manual' gives the 3xx back, which is an
    // error like any other status but 2xx. Cloudflare Workers refuse the stricter 'error'.
    const request: RequestInit = { ...init, redirect: 'manual', headers };
    // Called on its own, not as a method of the options: Cloudflare Workers refuse their fetch with any other `this`.
    const { fetch } = this.#options;
    for (let attempt = 1; ; attempt++) {
      let response: Response;
      let text: string | null;
      try {
        // The signal also covers reading the body, so a server that sends headers and then stalls is cut off too.
        response = await fetch(url, { ...request, signal: AbortSignal.timeout(this.#options.timeoutSeconds * 1000) });
        text = await readAnswer(response, maxBytes);
      } catch (error) {
        const wait = retryable ? this.#options.retries.waitBefore(attempt, null) : null;
        if (wait === null) throw new TransportError(`Cannot reach the Stablevoy API: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        await this.#options.sleep(wait);
        continue;
      }
      if (text === null) throw new UnexpectedResponseError(`The API answered with more than ${maxBytes} bytes`);
      if (response.ok) return text;
      const apiError = this.#options.errors.fromProblem(response.status, text, FetchTransport.retryAfter(response));
      const wait = retryable && FetchTransport.isRetryable(apiError) ? this.#options.retries.waitBefore(attempt, apiError.retryAfterSeconds) : null;
      if (wait === null) throw apiError;
      await this.#options.sleep(wait);
    }
  }

  private url(path: string, query: Query): string {
    const search = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
    return `${this.baseUrl}${path}${search === '' ? '' : `?${search}`}`;
  }

  /**
   * Only a scheme, a host and an optional port. The API key travels in every request, so plain http is refused except
   * for a local development server, and so are credentials, paths, queries and fragments in the URL.
   */
  private static checkedBaseUrl(baseUrl: string): string {
    const trimmed = baseUrl.replace(/\/+$/, '');
    const refuse = (): never => {
      throw new ConfigurationError(`The base URL must be https and only a host, like https://api.stablevoy.com (http only for localhost); got ${baseUrl}`);
    };
    if (!URL.canParse(trimmed)) return refuse();
    const url = new URL(trimmed);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const extra = url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '' || !trimmed.startsWith(`${url.protocol}//`);
    if (extra || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) return refuse();
    return url.origin;
  }

  /**
   * 429 and 503, and the gateway errors nginx and Cloudflare answer while the API restarts (502, 504, 520 to 524). A 500 is
   * a fault of the API, not a moment: repeating it would not help.
   */
  private static isRetryable(error: ApiError): boolean {
    return [429, 502, 503, 504, 520, 521, 522, 523, 524].includes(error.status);
  }

  private static decode(text: string): unknown {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (error) {
      throw new UnexpectedResponseError('The API answered with a body that is not JSON', { cause: error });
    }
    if (typeof value !== 'object' || value === null) throw new UnexpectedResponseError('The API answered with JSON that is not an object or a list');
    return value;
  }

  private static retryAfter(response: Response): number | null {
    const value = response.headers.get('Retry-After')?.trim() ?? '';
    return /^\d+$/.test(value) ? Number(value) : null;
  }
}
