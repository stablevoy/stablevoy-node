import { currencyCode } from './CurrencyCode.js';

/** A price as invoices and subscriptions take it: US cents, or an amount in the smallest unit of another currency. */
export interface PriceInput {
  readonly amountUsdCents?: number | undefined;
  readonly amount?: number | undefined;
  readonly currency?: string | undefined;
}

/** The price part of a request body: amountUsdCents, or amount with currency, never both. Checked before anything is sent. */
export function priceBody(input: PriceInput): Record<string, string | number> {
  if (input.amountUsdCents !== undefined) {
    if (input.amount !== undefined || input.currency !== undefined) throw new RangeError('Give amountUsdCents, or amount with currency, not both');
    if (!Number.isSafeInteger(input.amountUsdCents) || input.amountUsdCents < 1) throw new RangeError('amountUsdCents must be a positive whole number of US cents, for example 1999 for $19.99');
    return { amountUsdCents: input.amountUsdCents };
  }
  if (input.amount === undefined || input.currency === undefined) throw new RangeError('Give amountUsdCents, or amount with currency');
  if (!Number.isSafeInteger(input.amount) || input.amount < 1) throw new RangeError('amount must be a positive whole number of the smallest unit of the currency, for example 4999 for 49.99 EUR');
  return { amount: input.amount, currency: currencyCode(input.currency) };
}
