import type { Fields } from '../model/Fields.js';
import { parseEventInvoice, type EventInvoice } from '../model/Invoice.js';
import { parseRefund, type Refund } from '../model/Refund.js';
import { isRefundEvent } from '../model/RefundEventType.js';
import { parseSubscription, type Subscription } from '../model/Subscription.js';
import { isSubscriptionEvent, SubscriptionEventType } from '../model/SubscriptionEventType.js';
import { parseSubscriptionInvoiceFailure, type SubscriptionInvoiceFailure } from '../model/SubscriptionInvoiceFailure.js';

/**
 * A verified webhook. Types: invoice.paid, invoice.overpaid, invoice.underpaid, invoice.expired, invoice.paid_late,
 * invoice.on_hold, invoice.cancelled, invoice.payment_flagged, the six subscription.* types (SubscriptionEventType),
 * store.payout_attention, store.payout_changed, api_key.leaked, webhook_secret.leaked and webhook.test.
 * invoice.payment_flagged: a payment of a settled invoice was flagged by screening; the invoice keeps its
 * status and `data.payment` holds the payment. subscription.*: `subscription` is the subscription; invoice_created and
 * past_due also carry the period invoice in `invoice` and its plain link in `checkoutUrl` (build the anchored link with
 * CheckoutLink.forEvent); invoice_failed, and a past_due whose invoice was refused, carry `failure`. store.payout_attention: the EVM payout wallet this store uses (its own or the
 * account's) became unconfirmed or is fine again; `invoice` is null and `data.payout` holds status, source ('store' or
 * 'account'), blockedNetworks and dashboardUrl. Read stores.current() again for the current state. store.payout_changed: the
 * payout wallet this store uses changed; `data.payout` holds family, address and source. A shop that anchors its payment
 * links (CheckoutLink) shows the merchant the new wallet to confirm and never takes it from this event. api_key.leaked: GitHub
 * found an API key of the store in public code and it was revoked; webhook_secret.leaked: the same for the webhook signing
 * secret, which the merchant rotates in the dashboard; `invoice` is null for both. refund.* (RefundEventType): `refund` is the
 * refund and `invoice` is null; read the invoice with invoices.get(refund.invoiceId) when you need it.
 * One invoice can send several events with a paid status (invoice.paid, then invoice.overpaid when the buyer sends more, and
 * invoice.payment_flagged), each with its own id, and they can arrive out of order. The id only recognises a repeated delivery:
 * give the goods once per invoice.id, saved in the same transaction as the credit, and compare amountUsdCents with the order.
 */
export interface WebhookEvent {
  readonly id: string;
  readonly type: string;
  readonly createdAt: Date;
  /** The invoice of an invoice.* event, or the period invoice of subscription.invoice_created and subscription.past_due; null otherwise. */
  readonly invoice: EventInvoice | null;
  /** The subscription of a subscription.* event, null for other types. */
  readonly subscription: Subscription | null;
  /** The refund of a refund.* event, null for other types. */
  readonly refund: Refund | null;
  /** The plain payment link of the period invoice of a subscription event, null when there is none. Prefer CheckoutLink.forEvent. */
  readonly checkoutUrl: string | null;
  /** Why a period invoice was refused (subscription.invoice_failed, a past_due without invoice), null otherwise. */
  readonly failure: SubscriptionInvoiceFailure | null;
  /** The event data as sent. */
  readonly data: Readonly<Record<string, unknown>>;
}

export function parseWebhookEvent(f: Fields): WebhookEvent {
  const type = f.string('type');
  const data = f.object('data');
  const base = { id: f.string('id'), type, createdAt: f.date('createdAt'), data: data.raw() };
  if (isRefundEvent(type)) return { ...base, invoice: null, subscription: null, refund: parseRefund(data.object('refund')), checkoutUrl: null, failure: null };
  if (!isSubscriptionEvent(type)) {
    return { ...base, invoice: type.startsWith('invoice.') ? parseEventInvoice(data.object('invoice')) : null, subscription: null, refund: null, checkoutUrl: null, failure: null };
  }
  const { invoice, failure } = subscriptionEventParts(type, data);
  return {
    ...base,
    subscription: parseSubscription(data.object('subscription')),
    refund: null,
    invoice: invoice === null ? null : parseEventInvoice(invoice),
    checkoutUrl: invoice === null ? null : invoice.string('checkoutUrl'),
    failure: failure === null ? null : parseSubscriptionInvoiceFailure(failure),
  };
}

/**
 * The invoice and the failure each known type carries, required where the API always sends them: invoice_created has the
 * invoice, invoice_failed the failure, past_due the invoice or, when it was refused, null and the failure. Other types,
 * including ones a newer API adds, are read as far as they carry them.
 */
function subscriptionEventParts(type: string, data: Fields): { invoice: Fields | null; failure: Fields | null } {
  switch (type) {
    case SubscriptionEventType.INVOICE_CREATED:
      return { invoice: data.object('invoice'), failure: null };
    case SubscriptionEventType.INVOICE_FAILED:
      return { invoice: null, failure: data.object('failure') };
    case SubscriptionEventType.PAST_DUE: {
      const invoice = data.nullableObject('invoice');
      return { invoice, failure: invoice === null ? data.object('failure') : null };
    }
    default:
      return {
        invoice: Object.hasOwn(data.raw(), 'invoice') ? data.nullableObject('invoice') : null,
        failure: Object.hasOwn(data.raw(), 'failure') ? data.nullableObject('failure') : null,
      };
  }
}
