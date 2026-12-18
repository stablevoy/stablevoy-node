import type { Fields } from './Fields.js';
import { parseRefundedAmount, type RefundedAmount } from './RefundedAmount.js';
import { parseInvoiceSource, type InvoiceSource } from './InvoiceSource.js';
import { parseInvoicePricing, type InvoicePricing } from './InvoicePricing.js';

/** Where the buyer pays on one network: a one-time deposit address, or on Tron the merchant's own wallet. */
export interface DepositAddress {
  readonly network: string;
  readonly address: string;
  readonly payoutAddress: string;
  readonly amountDueUsdCents: number;
}

/** A transfer to the invoice. The amount is in the token's smallest units, as a string: "19990000" is 19.99 USDC. */
export interface Payment {
  readonly id: string;
  readonly network: string;
  readonly amountDueUsdCents: number;
  readonly token: string;
  readonly amount: string;
  readonly txHash: string;
  /** "detected" or "confirmed". */
  readonly status: string;
  readonly screeningStatus: string;
  readonly detectedAt: Date;
}

/** An invoice as the API returns it. Amounts are integers in US cents. */
export interface Invoice {
  readonly id: string;
  readonly storeId: string;
  /** See InvoiceStatus; isPaidStatus() says whether the order can be fulfilled. */
  readonly status: string;
  /** For an invoice priced in another currency: that price converted at creation, rounded up to the cent. */
  readonly amountUsdCents: number;
  /**
   * The price and rate of an invoice created in another currency than USD; null when it was priced in USD. Absent only on
   * webhook events recorded before 19 November 2026, which did not carry it.
   */
  readonly pricing?: InvoicePricing | null;
  readonly feeBps: number;
  readonly invoiceSalt: string;
  readonly externalReference: string | null;
  readonly returnUrl: string | null;
  readonly expiresAt: Date;
  readonly paidAt: Date | null;
  readonly holdReason: string | null;
  readonly createdAt: Date;
  readonly depositAddresses: readonly DepositAddress[];
  readonly payments: readonly Payment[];
  /** Where the invoice came from; absent only on invoices from an API older than 31 October 2026 and on webhook events recorded before 3 November 2026, which did not carry it. */
  readonly source?: InvoiceSource;
  /** Completed refunds per network and token; empty when nothing was refunded. Absent on invoices and events from before 13 December 2026. */
  readonly refundedAmount?: readonly RefundedAmount[];
  /** true when completed refunds cover every confirmed payment in full. A refund never changes the invoice status. Absent like refundedAmount. */
  readonly fullyRefunded?: boolean;
  /**
   * How much less than the amount due a paid invoice was accepted with under the store's underpayment tolerance, in US cents
   * rounded up; 0 when it was paid in full or is not paid. Always in API answers; absent only in webhook events created before the
   * underpayment tolerance (a stored event can be redelivered from the dashboard at any time).
   */
  readonly shortfallUsdCents?: number;
}

export function parseInvoice(f: Fields): Invoice {
  return {
    id: f.string('id'),
    storeId: f.string('storeId'),
    status: f.string('status'),
    amountUsdCents: f.int('amountUsdCents'),
    ...(Object.hasOwn(f.raw(), 'pricing') ? { pricing: f.raw()['pricing'] === null ? null : parseInvoicePricing(f.object('pricing')) } : {}),
    feeBps: f.int('feeBps'),
    invoiceSalt: f.string('invoiceSalt'),
    externalReference: f.nullableString('externalReference'),
    returnUrl: f.nullableString('returnUrl'),
    expiresAt: f.date('expiresAt'),
    paidAt: f.nullableDate('paidAt'),
    holdReason: f.nullableString('holdReason'),
    createdAt: f.date('createdAt'),
    depositAddresses: f.objects('depositAddresses', (a) => ({
      network: a.string('network'),
      address: a.string('address'),
      payoutAddress: a.string('payoutAddress'),
      amountDueUsdCents: a.int('amountDueUsdCents'),
    })),
    payments: f.objects('payments', (p) => ({
      id: p.string('id'),
      network: p.string('network'),
      amountDueUsdCents: p.int('amountDueUsdCents'),
      token: p.string('token'),
      amount: p.string('amount'),
      txHash: p.string('txHash'),
      status: p.string('status'),
      screeningStatus: p.string('screeningStatus'),
      detectedAt: p.date('detectedAt'),
    })),
    ...(Object.hasOwn(f.raw(), 'source') ? { source: parseInvoiceSource(f.raw()['source'] === null ? null : f.object('source')) } : {}),
    ...(Object.hasOwn(f.raw(), 'refundedAmount') ? { refundedAmount: f.objects('refundedAmount', parseRefundedAmount) } : {}),
    ...(Object.hasOwn(f.raw(), 'fullyRefunded') ? { fullyRefunded: f.bool('fullyRefunded') } : {}),
    ...(Object.hasOwn(f.raw(), 'shortfallUsdCents') ? { shortfallUsdCents: f.int('shortfallUsdCents') } : {}),
  };
}

/** The answer to creating an invoice: the invoice, the hosted payment page to send the buyer to, and what was left out. */
export interface CreatedInvoice {
  readonly invoice: Invoice;
  readonly checkoutUrl: string;
  /** Enabled networks left out of this invoice right now. */
  readonly unavailableNetworks: readonly string[];
  /** True when the idempotency key matched an earlier request and that invoice is returned. */
  readonly replayed: boolean;
}

export function parseCreatedInvoice(f: Fields): CreatedInvoice {
  return { invoice: parseInvoice(f), checkoutUrl: f.string('checkoutUrl'), unavailableNetworks: f.strings('unavailableNetworks'), replayed: f.bool('replayed') };
}

/** One page of invoices, newest first; pass nextCursor to get the next page, null on the last one. */
export interface InvoicePage {
  readonly items: readonly Invoice[];
  readonly nextCursor: string | null;
}

export function parseInvoicePage(f: Fields): InvoicePage {
  return { items: f.objects('items', parseInvoice), nextCursor: f.nullableString('nextCursor') };
}

/**
 * What to create an invoice for: the amount, your order id and where the buyer returns after paying. Give the amount either
 * in US cents (amountUsdCents), or in your own currency (amount in its smallest unit plus currency, see currencies.list()):
 * the API converts it once, at creation, and keeps the rate in invoice.pricing.
 */
export interface CreateInvoiceInput {
  readonly amountUsdCents?: number;
  /** In the smallest unit of currency: 4999 is 49.99 EUR, 1500 is 1500 JPY. Goes with currency. */
  readonly amount?: number;
  /** ISO 4217 code such as 'EUR'. Goes with amount. */
  readonly currency?: string;
  readonly externalReference?: string;
  readonly returnUrl?: string;
  /**
   * How long the buyer has to pay, 15 to 10080 minutes (7 days). Left out: the store's payment window, else the platform
   * default (platform.limits() tells it). Use a day or more for an invoice sent by email.
   */
  readonly expiresInMinutes?: number;
}
