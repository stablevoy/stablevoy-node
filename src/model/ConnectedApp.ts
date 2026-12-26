import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import type { Fields } from './Fields.js';
import { checkApiKey } from '../keys/KeyFormat.js';

/** One store an app on the merchant's computer was approved for, with its new API key in plain text: save it, never log this object. */
export interface ConnectedAppStore {
  readonly storeId: string;
  readonly storeName: string;
  readonly apiKey: string;
}

/** What a redeemed app connect code gives: one API key per approved store, in the order they were approved. */
export interface ConnectedApp {
  /** The wallet the merchant signs in with: show it, so the person sees which account the app works for. */
  readonly loginAddress: string;
  /** What the keys may do: 'full', or 'read' for keys that change nothing (a change is refused with api_key_read_only). */
  readonly access: string;
  readonly stores: readonly ConnectedAppStore[];
}

export function parseConnectedApp(f: Fields): ConnectedApp {
  const stores = f.objects('stores', (s) => {
    const apiKey = s.string('apiKey');
    if (checkApiKey(apiKey) !== 'ok') throw new UnexpectedResponseError(`${s.pathOf('apiKey')} is not an API key (svk_live_, svk_test_, or the older sk_live_, sk_test_)`);
    return { storeId: s.string('id'), storeName: s.string('name'), apiKey };
  });
  if (stores.length === 0) throw new UnexpectedResponseError(`${f.pathOf('stores')} is empty`);
  return { loginAddress: f.string('loginAddress'), access: f.string('access'), stores };
}
