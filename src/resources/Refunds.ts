import type { Transport } from '../http/Transport.js';
import { Fields } from '../model/Fields.js';
import { parseCreatedRefund, parseInvoiceRefunds, parseRefund, type CreatedRefund, type CreateRefundInput, type InvoiceRefunds, type Refund } from '../model/Refund.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,255}$/;
const DECIMAL = /^(0|[1-9]\d*)(\.\d+)?$/;
const CURRENCY = /^[A-Z]{3}$/;
const REASON_MAX = 200;
const ADDRESS_MAX = 64;

/**
 * Refunds of paid invoices of the store the API key belongs to. An API key cannot move funds: create the refund here, send
 * the buyer refundUrl, and the merchant sends it from the payout wallet in the Stablevoy dashboard. refund.completed tells
 * when the money arrived.
 */
export class Refunds {
  constructor(private readonly transport: Transport) {}

  /**
   * Creates a refund. Pass your own id as the idempotency key (such as the order id and a counter): a retry with the same
   * key returns the first refund, without refundUrl, and only then does this library retry on its own.
   */
  async create(invoiceId: string, input: CreateRefundInput = {}, options: { readonly idempotencyKey?: string } = {}): Promise<CreatedRefund> {
    Refunds.checkId(invoiceId, 'An invoice id is a UUID');
    if (options.idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(options.idempotencyKey)) {
      throw new RangeError('The idempotency key must be 1 to 255 printable ASCII characters without spaces, such as your order id and a counter');
    }
    if ((input.amount === undefined) !== (input.currency === undefined)) throw new RangeError('amount and currency go together: give both, or neither for a full refund');
    const body: Record<string, string> = {};
    if (input.amount !== undefined) {
      if (typeof input.amount !== 'string' || input.amount.length > 24 || !DECIMAL.test(input.amount)) throw new RangeError('amount must be a plain decimal string such as "12.50", at most 24 characters');
      body['amount'] = input.amount;
    }
    if (input.currency !== undefined) {
      if (!CURRENCY.test(input.currency)) throw new RangeError('currency must be an ISO 4217 code such as "USD"');
      body['currency'] = input.currency;
    }
    for (const name of ['network', 'token', 'refundAddress'] as const) {
      const value = input[name];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length === 0 || value.length > ADDRESS_MAX) throw new RangeError(`${name} must be 1 to ${ADDRESS_MAX} characters`);
      body[name] = value;
    }
    if (input.reason !== undefined) {
      if (typeof input.reason !== 'string' || input.reason.length === 0 || input.reason.length > REASON_MAX) throw new RangeError(`reason must be 1 to ${REASON_MAX} characters`);
      body['reason'] = input.reason;
    }
    return parseCreatedRefund(Fields.of(await this.transport.post(`/v1/invoices/${invoiceId}/refunds`, body, options.idempotencyKey), 'refund'));
  }

  /** Every refund of the invoice, oldest first, and what can still be refunded per network and token. */
  async list(invoiceId: string): Promise<InvoiceRefunds> {
    Refunds.checkId(invoiceId, 'An invoice id is a UUID');
    return parseInvoiceRefunds(Fields.of(await this.transport.get(`/v1/invoices/${invoiceId}/refunds`), 'refunds'));
  }

  async get(refundId: string): Promise<Refund> {
    Refunds.checkId(refundId);
    return parseRefund(Fields.of(await this.transport.get(`/v1/refunds/${refundId}`), 'refund'));
  }

  /** Cancels a refund that was not sent yet (awaiting_address or awaiting_transfer). */
  async cancel(refundId: string): Promise<Refund> {
    Refunds.checkId(refundId);
    return parseRefund(Fields.of(await this.transport.post(`/v1/refunds/${refundId}/cancel`, {}), 'refund'));
  }

  /** A new buyer link for a refund that waits for the address; the previous link stops working. */
  async newLink(refundId: string): Promise<string> {
    Refunds.checkId(refundId);
    return Fields.of(await this.transport.post(`/v1/refunds/${refundId}/link`, {}), 'refund link').string('refundUrl');
  }

  private static checkId(id: string, what = 'A refund id is a UUID'): void {
    if (typeof id !== 'string' || !UUID.test(id)) throw new RangeError(what);
  }
}
