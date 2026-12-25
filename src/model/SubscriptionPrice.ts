import type { Fields } from './Fields.js';

/** The price of every period as the shop set it, converted to US cents when each period invoice is made. */
export interface SubscriptionPrice {
  /** ISO 4217 code, or the code of a currency the store added itself. */
  readonly currency: string;
  /** In the smallest unit: 1999 with exponent 2 is 19.99. */
  readonly amount: number;
  readonly exponent: number;
}

export function parseSubscriptionPrice(f: Fields): SubscriptionPrice {
  return { currency: f.string('currency'), amount: f.int('amount'), exponent: f.int('exponent') };
}
