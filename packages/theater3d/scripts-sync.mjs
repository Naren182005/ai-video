// Copies the optimised GLBs (not the raw sources) into each app's public/models so Next can serve them.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'assets', 'models');
for (const app of ['web', 'partner']) {
  for (const dir of ['seats', 'props']) {
    const to = join(here, '..', '..', 'apps', app, 'public', 'models', dir);
    mkdirSync(to, { recursive: true });
    for (const f of readdirSync(join(src, dir))) if (f.endsWith('.glb')) cpSync(join(src, dir, f), join(to, f));
  }
}
console.log('models synced');
