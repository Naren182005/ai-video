import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './index';

const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
const { db, close } = createDb({ url, max: 1 });

try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  console.log('Migrations applied');
} finally {
  await close();
}
