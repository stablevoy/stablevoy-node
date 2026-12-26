import { readFileSync } from 'node:fs';

export interface Vectors {
  readonly secret: string;
  readonly cases: readonly { readonly name: string; readonly timestamp: number; readonly body: string; readonly header: string }[];
  /** Other headers for the first case. */
  readonly headers: { readonly accepted: readonly string[]; readonly refused: readonly string[] };
  /** JSON texts of a count; accepted ones with the number they give. */
  readonly numbers: { readonly accepted: Readonly<Record<string, number>>; readonly refused: readonly string[] };
  readonly amounts: { readonly accepted: readonly string[]; readonly refused: readonly string[] };
  /** Accepted ones with the moment they give, in milliseconds since 1970. */
  readonly dates: { readonly accepted: Readonly<Record<string, number>>; readonly refused: readonly string[] };
  /** Bodies no SDK accepts even when they are signed. */
  readonly bodies: { readonly refusedBase64: Readonly<Record<string, string>> };
}

/** The events the API's own TypeScript signer signed, and the odd values every SDK reads alike (the same file in all three). */
export const vectors = JSON.parse(readFileSync(new URL('../fixtures/webhook-vectors.json', import.meta.url), 'utf8')) as Vectors;
