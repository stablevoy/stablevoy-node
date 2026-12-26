import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import type { Transport } from '../http/Transport.js';
import { isUtcDay } from '../time/isUtcDay.js';

/** A period of whole UTC days, both included. The API refuses more than 366 days. */
export interface ExportPeriod {
  /** First UTC day, YYYY-MM-DD. */
  readonly createdFrom: string;
  /** Last UTC day, YYYY-MM-DD, included. */
  readonly createdTo: string;
}

export interface InvoiceExportFilter extends ExportPeriod {
  /** Only invoices in this status (see InvoiceStatus). */
  readonly status?: string;
  /** Only invoices made this way, as in invoices.list(). */
  readonly source?: string;
}

/** CSV files for accounting of the store the API key belongs to, returned as text with its header row. The API sends UTF-8 with a byte order mark for spreadsheets; the returned string has no mark, so prepend '\ufeff' when saving a file for Excel. */
export class Exports {
  constructor(private readonly transport: Transport) {}

  /** Payments confirmed and refunds completed in the period, one row each, with fees and transaction hashes. */
  async transactions(period: ExportPeriod): Promise<string> {
    return this.file('/v1/exports/transactions.csv', Exports.period(period));
  }

  /** Invoices created in the period, one row each. */
  async invoices(filter: InvoiceExportFilter): Promise<string> {
    const query: Record<string, string> = { ...Exports.period(filter) };
    for (const name of ['status', 'source'] as const) {
      const value = filter[name];
      if (value === undefined) continue;
      if (typeof value !== 'string' || !/^[a-z_]{1,32}$/.test(value)) throw new RangeError(`${name} must be a value such as "paid"`);
      query[name] = value;
    }
    return this.file('/v1/exports/invoices.csv', query);
  }

  /** A file always has its header row, so an empty one is a broken answer, never a period without payments. */
  private async file(path: string, query: Record<string, string>): Promise<string> {
    const csv = await this.transport.getText(path, query);
    if (csv === '') throw new UnexpectedResponseError('The API answered with an empty file, without even its header row');
    return csv;
  }

  private static period(period: ExportPeriod): Record<string, string> {
    for (const name of ['createdFrom', 'createdTo'] as const) {
      const value = period[name];
      if (typeof value !== 'string' || !isUtcDay(value)) throw new RangeError(`${name} must be a UTC day, YYYY-MM-DD`);
    }
    return { createdFrom: period.createdFrom, createdTo: period.createdTo };
  }
}
