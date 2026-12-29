import type { Transport } from '../http/Transport.js';
import { Fields } from '../model/Fields.js';
import { checkUuid } from './checkUuid.js';
import { parseCurrency, type Currency } from '../model/Currency.js';

/** Currencies an invoice can be priced in, and their exchange rates. Read only: a store's own rate is set in the dashboard. */
export class Currencies {
  constructor(private readonly transport: Transport) {}

  /** Every supported currency with the market rate in use (ECB reference rates, checked against Coinbase). */
  async list(): Promise<Currency[]> {
    return Currencies.parse(await this.transport.get('/v1/currencies'));
  }

  /**
   * The same list for one store (the key's own store), with its own fixed rates and the rate an invoice of the store would
   * use now. effective null: an invoice in that currency is refused right now. store.divergesFromMarket: the own rate is more
   * than 10% away from the market rate.
   */
  async forStore(storeId: string): Promise<Currency[]> {
    checkUuid(storeId, 'A store id is a UUID');
    return Currencies.parse(await this.transport.get(`/v1/stores/${storeId}/currencies`));
  }

  private static parse(data: unknown): Currency[] {
    return Fields.listOf(data, 'currencies', parseCurrency);
  }
}
