import { StablevoyError } from './StablevoyError.js';

export interface ProblemIssue {
  readonly path: string;
  readonly message: string;
}

export interface ApiErrorDetails {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly type: string | null;
  readonly issues: readonly ProblemIssue[];
  readonly retryAfterSeconds: number | null;
  readonly limitUsdCents: number | null;
}

/**
 * The API answered with an error: an RFC 7807 problem document with a stable code, a readable detail and a link to the
 * code's entry in the error catalog (https://stablevoy.com/docs/api/errors/).
 */
export class ApiError extends StablevoyError {
  /** No enabled network of the store has a payout wallet; canAcceptPayments(store) tells it in advance. */
  static readonly PAYOUT_ADDRESS_NOT_SET = 'payout_address_not_set';
  /**
   * The EVM payout wallet is not confirmed in the dashboard (or changed since) and the store has no other network to offer;
   * evmPayoutNeedsReview(store) and canAcceptPayments(store) tell it in advance.
   */
  static readonly PAYOUT_ADDRESS_UNACKNOWLEDGED = 'payout_address_unacknowledged';
  /** invoices.cancel() on an invoice that already has a payment seen on chain, or is paid, expired, underpaid or on hold. */
  static readonly INVOICE_NOT_CANCELLABLE = 'invoice_not_cancellable';
  /** expiresInMinutes is outside the bounds platform.limits() gives (15 to 10080 minutes). */
  static readonly INVALID_INVOICE_LIFETIME = 'invalid_invoice_lifetime';
  /** The store already has as many invoices awaiting payment as platform.limits() allows: cancel unused ones or let them expire. */
  static readonly OPEN_INVOICE_LIMIT_REACHED = 'open_invoice_limit_reached';
  /** No usable rate for the invoice currency right now: the market rate is missing or too old and the store has no own rate. Retry later or price in USD. */
  static readonly EXCHANGE_RATE_UNAVAILABLE = 'exchange_rate_unavailable';
  /** The currency is not one of currencies.forStore(): neither listed nor added by the store in the dashboard. */
  static readonly CURRENCY_NOT_SUPPORTED = 'currency_not_supported';
  /** A list or summary filter the API refuses, such as a summary range longer than 92 days or one that ends before it starts. */
  static readonly INVALID_INVOICE_FILTER = 'invalid_invoice_filter';
  /** stores.sendTestWebhook() for a store without a webhook URL. */
  static readonly WEBHOOK_NOT_CONFIGURED = 'webhook_not_configured';

  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly type: string | null;
  /** The fields a validation error names. */
  readonly issues: readonly ProblemIssue[];
  /** From the Retry-After header of a 429 or 503, else null. */
  readonly retryAfterSeconds: number | null;
  /** For an amount refused by a limit (amount_below_minimum, amount_above_store_limit, ...): that limit in US cents. */
  readonly limitUsdCents: number | null;

  constructor(details: ApiErrorDetails) {
    super(`${details.detail} (HTTP ${details.status}, ${details.code})`);
    this.status = details.status;
    this.code = details.code;
    this.detail = details.detail;
    this.type = details.type;
    this.issues = details.issues;
    this.retryAfterSeconds = details.retryAfterSeconds;
    this.limitUsdCents = details.limitUsdCents;
  }
}
