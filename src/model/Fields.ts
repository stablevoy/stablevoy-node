import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import { isUtcDay } from '../time/isUtcDay.js';

/** An ISO 8601 moment with seconds and a zone, the only form the API sends. Date alone reads much more, some of it in local time. */
const MOMENT = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** Counts and amounts only: the API sends no negative number, and one above 2^53 - 1 cannot be read exactly. */
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/**
 * Strict reads from a decoded JSON object. A missing field or one of the wrong type is an error naming the field,
 * never a silent default.
 */
export class Fields {
  private constructor(
    private readonly data: Readonly<Record<string, unknown>>,
    private readonly path: string,
  ) {}

  static of(value: unknown, path: string): Fields {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new UnexpectedResponseError(`${path} is not a JSON object`);
    return new Fields(value as Record<string, unknown>, path);
  }

  /** Each item of a decoded JSON list of objects, parsed with `parse`; the items are named path[0], path[1], ... in errors. */
  static listOf<T>(value: unknown, path: string, parse: (item: Fields) => T): T[] {
    if (!Array.isArray(value)) throw new UnexpectedResponseError(`${path} is not a list`);
    return value.map((item, i) => parse(Fields.of(item, `${path}[${i}]`)));
  }

  string(key: string): string {
    const value = this.value(key);
    if (typeof value !== 'string') throw this.wrong(key, 'a string');
    return value;
  }

  nullableString(key: string): string | null {
    const value = this.value(key);
    if (value !== null && typeof value !== 'string') throw this.wrong(key, 'a string or null');
    return value;
  }

  /** A whole number, 0 or more. */
  int(key: string): number {
    const value = this.value(key);
    if (!isCount(value)) throw this.wrong(key, 'a whole number, 0 or more');
    return value;
  }

  nullableInt(key: string): number | null {
    const value = this.value(key);
    if (value !== null && !isCount(value)) throw this.wrong(key, 'a whole number, 0 or more, or null');
    return value;
  }

  /** An amount in the smallest unit of a token, sent as text because it can be larger than a number holds. */
  amount(key: string): string {
    const value = this.string(key);
    if (!/^[0-9]+$/.test(value)) throw this.wrong(key, 'an amount in digits');
    return value;
  }

  bool(key: string): boolean {
    const value = this.value(key);
    if (typeof value !== 'boolean') throw this.wrong(key, 'a boolean');
    return value;
  }

  date(key: string): Date {
    return this.parseDate(key, this.string(key));
  }

  nullableDate(key: string): Date | null {
    const value = this.nullableString(key);
    return value === null ? null : this.parseDate(key, value);
  }

  strings(key: string): string[] {
    return this.list(key).map((item) => {
      if (typeof item !== 'string') throw this.wrong(key, 'a list of strings');
      return item;
    });
  }

  list(key: string): unknown[] {
    const value = this.value(key);
    if (!Array.isArray(value)) throw this.wrong(key, 'a list');
    return value;
  }

  /** Each item of a list of objects, parsed with `parse`. */
  objects<T>(key: string, parse: (item: Fields) => T): T[] {
    return Fields.listOf(this.list(key), this.pathOf(key), parse);
  }

  object(key: string): Fields {
    return Fields.of(this.value(key), this.pathOf(key));
  }

  /** An object or null; the key itself must be there. */
  nullableObject(key: string): Fields | null {
    return this.value(key) === null ? null : this.object(key);
  }

  /** Where a field of this object is, for error messages. */
  pathOf(key: string): string {
    return `${this.path}.${key}`;
  }
  /** The object as decoded, for data this library does not model. */
  raw(): Readonly<Record<string, unknown>> {
    return this.data;
  }

  private value(key: string): unknown {
    if (!Object.hasOwn(this.data, key)) throw new UnexpectedResponseError(`${this.pathOf(key)} is missing`);
    return this.data[key];
  }

  private parseDate(key: string, value: string): Date {
    const day = MOMENT.exec(value)?.[1];
    if (day === undefined || !isUtcDay(day)) throw this.wrong(key, 'an ISO 8601 date with a time zone');
    return new Date(value);
  }

  private wrong(key: string, expected: string): UnexpectedResponseError {
    return new UnexpectedResponseError(`${this.pathOf(key)} is not ${expected}`);
  }
}
