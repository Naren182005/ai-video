import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index';

export * from './schema/index';
export { schema };

export type Database = PostgresJsDatabase<typeof schema>;

export interface CreateDbOptions {
  url: string;
  /** Pool size per process. Keep total across replicas under Postgres max_connections. */
  max?: number;
}

/** Creates a pooled Drizzle client. Call once per process and share it. */
export function createDb({ url, max = 10 }: CreateDbOptions): { db: Database; close: () => Promise<void> } {
  const client = postgres(url, { max, prepare: true, onnotice: () => {} });
  return { db: drizzle(client, { schema, casing: 'snake_case' }), close: () => client.end() };
}
