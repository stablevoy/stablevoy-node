import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import type { Currency } from './Currency.js';

const DECIMAL = /^(\d{1,5})(?:\.(\d{1,10}))?$/;

/**
 * An amount in this currency's smallest unit as US cents, rounded up as the API rounds it when it creates an invoice, at
 * the rate an invoice created now would use (currency.effective). Integer math only, so the result is the API's to the
 * cent. Use it to check a cart total against the store's invoice range before creating the invoice; the API still
 * converts the real price at creation. Returns null when the currency has no usable rate right now (effective null): an
 * invoice in it would be refused with exchange_rate_unavailable.
 */
export function estimateUsdCents(currency: Currency, amount: number): number | null {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('amount must be a whole number of the smallest unit of the currency, 0 or more, for example 4999 for 49.99 EUR');
  if (currency.effective === null) return null;
  const match = DECIMAL.exec(currency.effective.usdPerUnit);
  if (match === null) throw new UnexpectedResponseError(`The rate of ${currency.code} is not a plain decimal: ${currency.effective.usdPerUnit}`);
  const fraction = match[2] ?? '';
  const scaledRate = BigInt(`${match[1]}${fraction}`);
  // cents = amount / 10^exponent * usdPerUnit * 100, usdPerUnit = scaledRate / 10^fraction digits; rounded up.
  const numerator = BigInt(amount) * scaledRate * 100n;
  const denominator = 10n ** BigInt(currency.exponent + fraction.length);
  const cents = (numerator + denominator - 1n) / denominator;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('amount is too large');
  return Number(cents);
}
