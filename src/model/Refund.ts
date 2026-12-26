import type { Fields } from './Fields.js';

/** The token a refund is paid in. */
export interface RefundToken {
  readonly symbol: string;
  /** Contract address on the refund's network. */
  readonly address: string;
  readonly decimals: number;
}

/** The transfer that pays the refund, once seen on chain. */
export interface RefundTransfer {
  readonly txHash: string;
  readonly from: string;
  readonly blockNumber: number;
  readonly explorerUrl: string;
}

/** The last transaction sent for a refund from the dashboard. It may still fail: the refund is paid only once `transfer` is set. */
export interface RefundSending {
  readonly txHash: string;
  readonly at: Date;
  readonly explorerUrl: string;
}

/** The last time the buyer link of a refund was replaced by a new one. */
export interface RefundLinkReplacement {
  readonly at: Date;
  /** The API key that asked for the new link; null when it was done in the dashboard. */
  readonly apiKeyName: string | null;
}

/** The last address the buyer gave was on a sanctions list; the refund still waits for another one. */
export interface RefundAddressRefusal {
  readonly code: string;
  readonly at: Date;
}

/**
 * A refund of a paid invoice. No API key can move funds: the merchant sends it from the store's payout wallet in the
 * Stablevoy dashboard, and refund.completed arrives once the transfer is confirmed.
 */
export interface Refund {
  readonly id: string;
  readonly invoiceId: string;
  readonly storeId: string;
  /** See RefundStatus. */
  readonly status: string;
  readonly network: string;
  readonly token: RefundToken;
  /** The exact amount to send, in the token's base units, as a decimal string. */
  readonly amount: string;
  /** Where the refund goes; null until the buyer gives it. */
  readonly refundAddress: string | null;
  /** 'buyer_link' or 'merchant'; null until an address is known. */
  readonly addressSource: string | null;
  readonly addressRefusal: RefundAddressRefusal | null;
  /** Your one-line reason; never shown to the buyer. */
  readonly reason: string | null;
  /** 'dashboard' or 'api_key'. */
  readonly createdVia: string;
  /** The payout wallets a transfer counts from. */
  readonly senders: readonly string[];
  readonly transfer: RefundTransfer | null;
  readonly createdAt: Date;
  readonly addressSetAt: Date | null;
  readonly transferSeenAt: Date | null;
  readonly completedAt: Date | null;
  readonly cancelledAt: Date | null;
  /**
   * The wallets that paid the invoice on this network in this token. Compare refundAddress with them before the refund is
   * sent: another wallet is possible, but ask the buyer. Absent, like the two below, only in a webhook event recorded before
   * the API sent it.
   */
  readonly paidFrom?: readonly string[];
  readonly linkReplacement?: RefundLinkReplacement | null;
  readonly sent?: RefundSending | null;
}

function parseLinkReplacement(f: Fields | null): RefundLinkReplacement | null {
  return f === null ? null : { at: f.date('at'), apiKeyName: f.nullableString('apiKeyName') };
}

function parseSending(f: Fields | null): RefundSending | null {
  return f === null ? null : { txHash: f.string('txHash'), at: f.date('at'), explorerUrl: f.string('explorerUrl') };
}

export function parseRefund(f: Fields): Refund {
  const token = f.object('token');
  const refusal = f.nullableObject('addressRefusal');
  const transfer = f.nullableObject('transfer');
  const carried = (key: 'paidFrom' | 'linkReplacement' | 'sent'): boolean => Object.hasOwn(f.raw(), key);
  return {
    id: f.string('id'),
    invoiceId: f.string('invoiceId'),
    storeId: f.string('storeId'),
    status: f.string('status'),
    network: f.string('network'),
    token: { symbol: token.string('symbol'), address: token.string('address'), decimals: token.int('decimals') },
    amount: f.amount('amount'),
    refundAddress: f.nullableString('refundAddress'),
    addressSource: f.nullableString('addressSource'),
    addressRefusal: refusal === null ? null : { code: refusal.string('code'), at: refusal.date('at') },
    reason: f.nullableString('reason'),
    createdVia: f.string('createdVia'),
    senders: f.strings('senders'),
    transfer: transfer === null ? null : { txHash: transfer.string('txHash'), from: transfer.string('from'), blockNumber: transfer.int('blockNumber'), explorerUrl: transfer.string('explorerUrl') },
    createdAt: f.date('createdAt'),
    addressSetAt: f.nullableDate('addressSetAt'),
    transferSeenAt: f.nullableDate('transferSeenAt'),
    completedAt: f.nullableDate('completedAt'),
    cancelledAt: f.nullableDate('cancelledAt'),
    ...(carried('paidFrom') ? { paidFrom: f.strings('paidFrom') } : {}),
    ...(carried('linkReplacement') ? { linkReplacement: parseLinkReplacement(f.nullableObject('linkReplacement')) } : {}),
    ...(carried('sent') ? { sent: parseSending(f.nullableObject('sent')) } : {}),
  };
}

/** The answer to creating a refund. */
export interface CreatedRefund {
  readonly refund: Refund;
  /**
   * The page where the buyer gives the address: send it to the buyer. Shown only in this answer; null when you gave the
   * address, and on a repeated request with the same idempotency key (get a new one with refunds.newLink()).
   */
  readonly refundUrl: string | null;
}

export function parseCreatedRefund(f: Fields): CreatedRefund {
  return { refund: parseRefund(f.object('refund')), refundUrl: f.nullableString('refundUrl') };
}

/** What can still be refunded on one network and token, in the token's base units. */
export interface RefundableAmount {
  readonly network: string;
  /** Token contract address. */
  readonly token: string;
  readonly tokenDecimals: number;
  /** Confirmed payments on this network and token. */
  readonly confirmed: string;
  readonly remaining: string;
}

/** Every refund of an invoice, oldest first, and what can still be refunded. */
export interface InvoiceRefunds {
  readonly refunds: readonly Refund[];
  readonly refundable: readonly RefundableAmount[];
}

export function parseInvoiceRefunds(f: Fields): InvoiceRefunds {
  return {
    refunds: f.objects('refunds', parseRefund),
    refundable: f.objects('refundable', (r) => ({
      network: r.string('network'),
      token: r.string('token'),
      tokenDecimals: r.int('tokenDecimals'),
      confirmed: r.amount('confirmed'),
      remaining: r.amount('remaining'),
    })),
  };
}

/**
 * What to refund. Leave amount and currency out to refund everything still refundable; give both for a partial refund.
 */
export interface CreateRefundInput {
  /** A plain decimal such as "12.50", in currency. Never a float. */
  readonly amount?: string;
  /** 'USD', or the currency the invoice was priced in. Goes with amount. */
  readonly currency?: string;
  /** Needed only when the invoice was paid on more than one network. */
  readonly network?: string;
  /** Token contract address; needed only when the invoice was paid in more than one token on the network. */
  readonly token?: string;
  /** The buyer's wallet, when you already have it. Left out: the answer carries refundUrl for the buyer. */
  readonly refundAddress?: string;
  /** One line, at most 200 characters, shown to you and sent in the webhooks; never shown to the buyer. */
  readonly reason?: string;
}
