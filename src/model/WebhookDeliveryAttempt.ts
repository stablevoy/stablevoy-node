import type { Fields } from './Fields.js';

/** One attempt to deliver a webhook event to the store's endpoint. */
export interface WebhookDeliveryAttempt {
  /** 1 for the first attempt. */
  readonly attempt: number;
  /** The HTTP status the endpoint answered; null when it could not be reached. */
  readonly statusCode: number | null;
  /** Why the attempt failed, such as "Endpoint answered HTTP 403"; null when it was delivered. */
  readonly error: string | null;
  readonly durationMs: number;
  readonly attemptedAt: Date;
}

export function parseWebhookDeliveryAttempt(f: Fields): WebhookDeliveryAttempt {
  return {
    attempt: f.int('attempt'),
    statusCode: f.nullableInt('statusCode'),
    error: f.nullableString('error'),
    durationMs: f.int('durationMs'),
    attemptedAt: f.date('attemptedAt'),
  };
}
