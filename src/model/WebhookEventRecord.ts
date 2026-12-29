import type { Fields } from './Fields.js';
import { parseWebhookDeliveryAttempt, type WebhookDeliveryAttempt } from './WebhookDeliveryAttempt.js';

/** Values of WebhookEventRecord.deliveryStatus. */
export const WEBHOOK_DELIVERY_STATUS = {
  PENDING: 'pending',
  DELIVERED: 'delivered',
  FAILED: 'failed',
} as const;

/** A webhook event as Stablevoy keeps it, with its delivery to the store's endpoint. The event your endpoint receives is WebhookEvent. */
export interface WebhookEventRecord {
  /** The same id the webhook body carries. */
  readonly id: string;
  readonly type: string;
  /**
   * 'pending', 'delivered' or 'failed' (WEBHOOK_DELIVERY_STATUS). pending with one or more attempts: the endpoint refused the
   * event and it is sent again at nextAttemptAt. failed: every retry was used up.
   */
  readonly deliveryStatus: string;
  readonly attempts: number;
  readonly nextAttemptAt: Date;
  /** The error of the last failed attempt; null once the event is delivered. */
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly deliveries: readonly WebhookDeliveryAttempt[];
}

export function parseWebhookEventRecord(f: Fields): WebhookEventRecord {
  return {
    id: f.string('id'),
    type: f.string('type'),
    deliveryStatus: f.string('deliveryStatus'),
    attempts: f.int('attempts'),
    nextAttemptAt: f.date('nextAttemptAt'),
    lastError: f.nullableString('lastError'),
    createdAt: f.date('createdAt'),
    deliveries: f.objects('deliveries', parseWebhookDeliveryAttempt),
  };
}
