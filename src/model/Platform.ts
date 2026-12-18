import type { Fields } from './Fields.js';
import { parseWebhookHealth, type WebhookHealth } from './WebhookHealth.js';
import { parseInvoiceRange, type InvoiceRange } from './InvoiceRange.js';
import { parseUnderpaymentTolerance, type UnderpaymentTolerance } from './UnderpaymentTolerance.js';

/** Values of Store.evmPayoutStatus. */
export const EVM_PAYOUT_STATUS = {
  PLAIN: 'plain',
  ACKNOWLEDGED: 'acknowledged',
  UNACKNOWLEDGED: 'unacknowledged',
  UNCHECKED: 'unchecked',
} as const;

/** Values of Store.payoutSources: the store's own payout wallet, or the account's. */
export const PAYOUT_SOURCE = {
  STORE: 'store',
  ACCOUNT: 'account',
} as const;

/** The store the API key belongs to. */
export interface Store {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  /** Network keys, e.g. "base", "tron". */
  readonly enabledNetworks: readonly string[];
  /** Enabled networks with no payout wallet for their family (EVM or Tron), neither the store's own nor the account's: buyers are not offered them. */
  readonly networksWithoutPayout: readonly string[];
  readonly minInvoiceUsdCents: number | null;
  readonly maxInvoiceUsdCents: number | null;
  readonly webhookUrl: string | null;
  readonly websiteUrl: string | null;
  readonly defaultReturnUrl: string | null;
  /** The store's payment window: how long its invoices can be paid, in minutes, when the request names none; null means the platform default. */
  readonly invoiceLifetimeMinutes: number | null;
  readonly createdAt: Date;
  /** The plugin connected to the store in one click ('woocommerce', 'edd', 'whmcs'), or null. */
  readonly connectedPlatform: string | null;
  /**
   * The EVM payout wallet this store uses (its own or the account's, see payoutSources) as last read on every EVM network: plain (a regular wallet), acknowledged (a smart contract wallet
   * or EIP-7702 delegation the merchant confirmed), unacknowledged (not confirmed, or changed since: the EVM networks are
   * left out of new invoices until the merchant reviews it in the dashboard), unchecked (not read yet), or null when the
   * store has no EVM payout wallet.
   */
  readonly evmPayoutStatus: string | null;
  /** Enabled EVM networks new invoices leave out because evmPayoutStatus is unacknowledged; empty otherwise. */
  readonly evmNetworksBlocked: readonly string[];
  /**
   * The payout wallets this store's new invoices use, per network family: the store's own, else the account's; null when neither
   * is set. Read only: they change in the dashboard with a wallet signature.
   */
  readonly payoutAddresses: PayoutAddresses;
  /** Where each payout wallet comes from: 'store' or 'account' (PAYOUT_SOURCE), null when the store has none for that family. */
  readonly payoutSources: PayoutSources;
  /** The account's payout wallets, also when the store uses its own. */
  readonly accountPayoutAddresses: PayoutAddresses;
  /** When the store was archived; null while it is not. The keys of an archived store are revoked. */
  readonly archivedAt: Date | null;
  /** State of the webhook endpoint (failing, paused); null when the store has no webhook URL. Resumed only in the dashboard. */
  readonly webhookHealth: WebhookHealth | null;
  /** The amounts an invoice of this store may have now; offer the payment method only inside it (invoiceRangeContains). */
  readonly invoiceRange: InvoiceRange;
  /** How much less than the amount due new EVM invoices accept. Absent from an API older than December 2026. */
  readonly underpaymentTolerance?: UnderpaymentTolerance;
}

export interface PayoutSources {
  readonly evm: string | null;
  readonly tron: string | null;
}

export interface PayoutAddresses {
  readonly evm: string | null;
  readonly tron: string | null;
}

export function parseStore(f: Fields): Store {
  return {
    id: f.string('id'),
    name: f.string('name'),
    status: f.string('status'),
    enabledNetworks: f.strings('enabledNetworks'),
    networksWithoutPayout: f.strings('networksWithoutPayout'),
    minInvoiceUsdCents: f.nullableInt('minInvoiceUsdCents'),
    maxInvoiceUsdCents: f.nullableInt('maxInvoiceUsdCents'),
    webhookUrl: f.nullableString('webhookUrl'),
    websiteUrl: f.nullableString('websiteUrl'),
    defaultReturnUrl: f.nullableString('defaultReturnUrl'),
    invoiceLifetimeMinutes: f.nullableInt('invoiceLifetimeMinutes'),
    createdAt: f.date('createdAt'),
    connectedPlatform: f.nullableString('connectedPlatform'),
    evmPayoutStatus: f.nullableString('evmPayoutStatus'),
    evmNetworksBlocked: f.strings('evmNetworksBlocked'),
    payoutAddresses: parsePayoutAddresses(f.object('payoutAddresses')),
    payoutSources: parsePayoutSources(f.object('payoutSources')),
    accountPayoutAddresses: parsePayoutAddresses(f.object('accountPayoutAddresses')),
    archivedAt: f.nullableDate('archivedAt'),
    webhookHealth: parseOptionalWebhookHealth(f.nullableObject('webhookHealth')),
    invoiceRange: parseInvoiceRange(f.object('invoiceRange')),
    ...(Object.hasOwn(f.raw(), 'underpaymentTolerance') ? { underpaymentTolerance: parseUnderpaymentTolerance(f.object('underpaymentTolerance')) } : {}),
  };
}

function parseOptionalWebhookHealth(f: Fields | null): WebhookHealth | null {
  return f === null ? null : parseWebhookHealth(f);
}

function parsePayoutSources(f: Fields): PayoutSources {
  return { evm: f.nullableString('evm'), tron: f.nullableString('tron') };
}

function parsePayoutAddresses(f: Fields): PayoutAddresses {
  return { evm: f.nullableString('evm'), tron: f.nullableString('tron') };
}

/**
 * False when no enabled network can be paid: none has a payout wallet (invoices are refused with payout_address_not_set),
 * or the only ones left are EVM networks blocked by an unconfirmed EVM payout wallet (payout_address_unacknowledged). Check
 * it before offering the payment method, and show the merchant networksWithoutPayout and evmNetworksBlocked when they are
 * not empty.
 */
export function canAcceptPayments(store: Store): boolean {
  return store.enabledNetworks.some((key) => !store.networksWithoutPayout.includes(key) && !store.evmNetworksBlocked.includes(key));
}

/**
 * True while the EVM payout wallet is not confirmed in the Stablevoy dashboard: show the merchant evmNetworksBlocked and
 * send them to the dashboard. A store.payout_attention webhook tells when this changes.
 */
export function evmPayoutNeedsReview(store: Store): boolean {
  return store.evmPayoutStatus === EVM_PAYOUT_STATUS.UNACKNOWLEDGED;
}

/** The smallest and largest invoice the platform accepts, in US cents, and how long an invoice can be paid, in minutes. */
export interface Limits {
  readonly minInvoiceUsdCents: number;
  readonly maxInvoiceUsdCents: number;
  /** Cap per invoice of a store whose website domain is verified by a file. */
  readonly fileVerifiedMaxInvoiceUsdCents: number;
  /** Cap per invoice of a store whose domain is verified by a DNS TXT record. */
  readonly dnsVerifiedMaxInvoiceUsdCents: number;
  /** The lifetime of an invoice when neither the request nor the store names one. */
  readonly defaultInvoiceLifetimeMinutes: number;
  /** The bounds of expiresInMinutes and of a store's payment window. */
  readonly minInvoiceLifetimeMinutes: number;
  readonly maxInvoiceLifetimeMinutes: number;
  /** How many active API keys one store may hold per integration; revoked keys do not count. */
  readonly apiKeysPerStore: ApiKeysPerStore;
  /** Invoices awaiting payment one store may have at once; over it invoices.create() fails with ApiError.OPEN_INVOICE_LIMIT_REACHED. */
  readonly openInvoicesPerStore: number;
  /** New invoices one store may create per minute; over it the API answers 429 (RateLimitedError). */
  readonly invoicesPerMinutePerStore: number;
}

export interface ApiKeysPerStore {
  /** Keys of one plugin (WooCommerce, Easy Digital Downloads, WHMCS). */
  readonly plugin: number;
  /** AI assistant (MCP) keys, one per computer. */
  readonly mcp: number;
  /** Keys for your own code. */
  readonly api: number;
}

export function parseLimits(f: Fields): Limits {
  return {
    minInvoiceUsdCents: f.int('minInvoiceUsdCents'),
    maxInvoiceUsdCents: f.int('maxInvoiceUsdCents'),
    fileVerifiedMaxInvoiceUsdCents: f.int('fileVerifiedMaxInvoiceUsdCents'),
    dnsVerifiedMaxInvoiceUsdCents: f.int('dnsVerifiedMaxInvoiceUsdCents'),
    defaultInvoiceLifetimeMinutes: f.int('defaultInvoiceLifetimeMinutes'),
    minInvoiceLifetimeMinutes: f.int('minInvoiceLifetimeMinutes'),
    maxInvoiceLifetimeMinutes: f.int('maxInvoiceLifetimeMinutes'),
    apiKeysPerStore: parseApiKeysPerStore(f.object('apiKeysPerStore')),
    openInvoicesPerStore: f.int('openInvoicesPerStore'),
    invoicesPerMinutePerStore: f.int('invoicesPerMinutePerStore'),
  };
}

function parseApiKeysPerStore(f: Fields): ApiKeysPerStore {
  return { plugin: f.int('plugin'), mcp: f.int('mcp'), api: f.int('api') };
}

/** The live price list: the free volume per payout wallet, the fee and the cap written into the contracts (50 bps is 0.5%). */
export interface Pricing {
  readonly freeVolumeUsdCents: number;
  readonly feeBps: number;
  readonly maxFeeBps: number;
}

export function parsePricing(f: Fields): Pricing {
  return { freeVolumeUsdCents: f.int('freeVolumeUsdCents'), feeBps: f.int('feeBps'), maxFeeBps: f.int('maxFeeBps') };
}

export interface Token {
  readonly symbol: string;
  readonly address: string;
  readonly decimals: number;
}

/** A network the platform accepts payments on. settlement is "forwarder" (deposit contracts) or "direct" (Tron: the merchant's own wallet). */
export interface Network {
  readonly key: string;
  readonly displayName: string;
  readonly family: string;
  readonly chainId: number;
  readonly confirmations: number;
  readonly settlement: string;
  readonly factoryAddress: string | null;
  readonly explorerUrl: string | null;
  readonly tokens: readonly Token[];
  /** The forwarder contract the deposit addresses clone; with factoryAddress it is what a manual recovery needs. */
  readonly forwarderImplementation: string | null;
  /** The explorer page of an address is this followed by the address. */
  readonly explorerAddressUrl: string | null;
  /** A public RPC endpoint of the network. */
  readonly rpcUrl: string | null;
}

export function parseNetwork(f: Fields): Network {
  return {
    key: f.string('key'),
    displayName: f.string('displayName'),
    family: f.string('family'),
    chainId: f.int('chainId'),
    confirmations: f.int('confirmations'),
    settlement: f.string('settlement'),
    factoryAddress: f.nullableString('factoryAddress'),
    explorerUrl: f.nullableString('explorerUrl'),
    tokens: f.objects('tokens', (t) => ({ symbol: t.string('symbol'), address: t.string('address'), decimals: t.int('decimals') })),
    forwarderImplementation: f.nullableString('forwarderImplementation'),
    explorerAddressUrl: f.nullableString('explorerAddressUrl'),
    rpcUrl: f.nullableString('rpcUrl'),
  };
}
