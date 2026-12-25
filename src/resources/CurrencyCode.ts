const CODE = /^[A-Z][A-Z0-9]{2,9}$/;

/**
 * The currency code of a request, checked for its shape only: an ISO 4217 code or the code of a currency the store added
 * itself. Which codes a store can use is the API's to say (currencies.forStore()).
 */
export function currencyCode(value: string): string {
  if (typeof value !== 'string' || !CODE.test(value)) throw new RangeError('currency must be 3 to 10 capital letters and digits, the first a letter, such as EUR or COINS');
  return value;
}
