import { SignatureError } from '../errors/SignatureError.js';
import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import { cleanSecret } from '../keys/cleanSecret.js';
import { Fields } from '../model/Fields.js';
import { systemClock, type Clock } from '../time/Clock.js';
import { parseWebhookEvent, type WebhookEvent } from './WebhookEvent.js';

export interface WebhookVerifierOptions {
  /** How old a signature may be, against replays; 300 seconds by default. */
  readonly toleranceSeconds?: number;
}

const encoder = new TextEncoder();
/** The two parts of the header that count, each whole: a part of another form is passed over, as a future version may add one. */
const TIMESTAMP_PART = /^[ \t]*t=([0-9]{1,12})[ \t]*$/;
const SIGNATURE_PART = /^[ \t]*v1=([0-9a-f]{64})[ \t]*$/;

/** Compares two signatures, both 64 characters long, without leaking where they differ through timing. */
function constantTimeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Checks the X-Stablevoy-Signature header of a webhook (t=<unix>,v1=<hex hmac-sha256(secret, t + "." + raw body)>) and
 * returns the event. Pass the raw request body exactly as received, before any JSON parsing. Uses Web Crypto, so it runs
 * on Node, Bun, Deno and edge runtimes.
 */
export class WebhookVerifier {
  private readonly key: Promise<CryptoKey>;
  private readonly toleranceSeconds: number;
  private readonly clock: Clock;

  /**
   * `secret` is the webhook signing secret of the store (svwhsec_...; older whsec_... secrets keep working), `toleranceSeconds`
   * how old a signature may be, `clock` the time to compare it with. WebhookVerifier.create() passes the system clock.
   */
  constructor(secret: string, toleranceSeconds: number, clock: Clock) {
    const text = cleanSecret(secret);
    if (text === null) throw new RangeError('The webhook signing secret is empty or has a space, a line break or another character a secret never has. It is shown once when you set the webhook URL in the dashboard.');
    if (!Number.isInteger(toleranceSeconds) || toleranceSeconds < 1) throw new RangeError('toleranceSeconds must be a whole number of at least 1');
    this.toleranceSeconds = toleranceSeconds;
    this.clock = clock;
    this.key = crypto.subtle.importKey('raw', encoder.encode(text), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }

  /** The verifier for a server: the system clock, signatures up to 300 seconds old unless `toleranceSeconds` says otherwise. */
  static create(secret: string, options: WebhookVerifierOptions = {}): WebhookVerifier {
    return new WebhookVerifier(secret, options.toleranceSeconds ?? 300, systemClock);
  }

  async verify(rawBody: string | Uint8Array, signatureHeader: string | null | undefined): Promise<WebhookEvent> {
    const body = typeof rawBody === 'string' ? rawBody : WebhookVerifier.text(rawBody);
    const { timestamp, signatures } = WebhookVerifier.parse(signatureHeader ?? '');
    if (Math.abs(this.clock.now() - timestamp) > this.toleranceSeconds) throw new SignatureError('The webhook signature is too old or from the future; check the server clock');
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await this.key, encoder.encode(`${timestamp}.${body}`)));
    const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
    if (!signatures.some((signature) => constantTimeEqual(expected, signature))) throw new SignatureError('The webhook signature does not match: wrong secret, or the body was changed');
    let decoded: unknown;
    try {
      decoded = JSON.parse(body);
    } catch (error) {
      throw new SignatureError('The webhook is signed but its body is not JSON', { cause: error });
    }
    try {
      return parseWebhookEvent(Fields.of(decoded, 'event'));
    } catch (error) {
      throw new SignatureError(`The webhook is signed but its body is not a Stablevoy event: ${(error as UnexpectedResponseError).message}`, { cause: error });
    }
  }

  /** The bytes as sent: a leading byte order mark is kept, so the signed text is exactly what arrived. */
  private static text(bytes: Uint8Array): string {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch (error) {
      throw new SignatureError('The webhook body is not UTF-8 text', { cause: error });
    }
  }

  private static parse(header: string): { timestamp: number; signatures: string[] } {
    if (header.trim() === '') throw new SignatureError('The X-Stablevoy-Signature header is missing');
    let timestamp: number | null = null;
    const signatures: string[] = [];
    for (const part of header.split(',')) {
      const time = TIMESTAMP_PART.exec(part)?.[1];
      const signature = SIGNATURE_PART.exec(part)?.[1];
      if (time !== undefined) timestamp = Number(time);
      if (signature !== undefined) signatures.push(signature);
    }
    if (timestamp === null || signatures.length === 0) throw new SignatureError('The X-Stablevoy-Signature header is malformed');
    return { timestamp, signatures };
  }
}
