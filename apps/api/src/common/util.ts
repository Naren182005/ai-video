import { ConflictException } from '@nestjs/common';
import type { Page } from '@cinekart/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { isUniqueViolation } from './db-errors';

export const slugify = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';

export const offsetOf = (page: number, pageSize: number) => (page - 1) * pageSize;

export const toPage = <T>(items: T[], total: number, page: number, pageSize: number): Page<T> => ({ items, total, page, pageSize });

/** Case-insensitive "contains" with LIKE wildcards in user input escaped. */
export const containsPattern = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export const iso = (d: Date | string | null | undefined): string | null => (d ? new Date(d).toISOString() : null);

/** Runs a write and maps a unique-violation to a friendly 409. */
export async function orConflict<T>(fn: () => Promise<T>, code: string, message: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isUniqueViolation(e)) throw new ConflictException({ code, message });
    throw e;
  }
}

export const and2 = (conds: (SQL | undefined)[]): SQL | undefined => {
  const present = conds.filter((c): c is SQL => c !== undefined);
  return present.length ? sql.join(present, sql` and `) : undefined;
};

/** Asia/Kolkata calendar day of a timestamptz column expression. */
export const istDay = (col: SQL | string) => sql`((${typeof col === 'string' ? sql.raw(col) : col}) at time zone 'Asia/Kolkata')::date`;
