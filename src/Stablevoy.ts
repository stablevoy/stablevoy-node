import type { ConnectionOptions } from './ConnectionOptions.js';
import { createFetchTransport } from './http/createFetchTransport.js';
import type { Transport } from './http/Transport.js';
import { Exports } from './resources/Exports.js';
import { Invoices } from './resources/Invoices.js';
import { Platform } from './resources/Platform.js';
import { Refunds } from './resources/Refunds.js';
import { Stores } from './resources/Stores.js';
import { Subscriptions } from './resources/Subscriptions.js';
import { UnmatchedTransfers } from './resources/UnmatchedTransfers.js';
import { Currencies } from './resources/Currencies.js';

export interface StablevoyOptions extends ConnectionOptions {
  /** The store's API key (sk_live_... or sk_test_...). */
  readonly apiKey: string;
}

/** The Stablevoy API: `const stablevoy = Stablevoy.create({ apiKey: process.env.STABLEVOY_API_KEY })`. */
export class Stablevoy {
  constructor(
    readonly invoices: Invoices,
    readonly stores: Stores,
    readonly platform: Platform,
    readonly unmatchedTransfers: UnmatchedTransfers,
    readonly currencies: Currencies,
    readonly subscriptions: Subscriptions,
    readonly refunds: Refunds,
    readonly exports: Exports,
  ) {}

  static create(options: StablevoyOptions): Stablevoy {
    return Stablevoy.fromTransport(createFetchTransport(options.apiKey, options));
  }

  static fromTransport(transport: Transport): Stablevoy {
    return new Stablevoy(new Invoices(transport), new Stores(transport), new Platform(transport), new UnmatchedTransfers(transport), new Currencies(transport), new Subscriptions(transport), new Refunds(transport), new Exports(transport));
  }
}
