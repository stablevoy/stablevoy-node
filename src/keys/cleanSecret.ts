/**
 * An API key or a webhook secret as it is used: spaces and line breaks around it are dropped, since a value read from a file
 * often ends with one. Null when nothing is left, or when a character is left that no key or secret has.
 */
export function cleanSecret(value: string): string | null {
  const text = value.replace(/^[ \t\r\n]+/, '').replace(/[ \t\r\n]+$/, '');
  return /^[\x21-\x7e]+$/.test(text) ? text : null;
}
