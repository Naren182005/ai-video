// Shrinks the raw Sketchfab downloads in assets/models/source into web-ready GLBs in assets/models.
// Usage: pnpm models:optimize [name ...]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'assets', 'models');
// out name -> [source file, simplify ratio, texture size]
const JOBS = {
  'seats/couple': ['seats/Ceni_Lagoon_Blue_Loveseat.glb', 0.08, 1024],
  'seats/premium': ['seats/leather_chair.glb', 0.1, 1024],
  'seats/recliner': ['seats/pipishell_recliner.glb', 0.08, 1024],
  'seats/wheelchair': ['seats/wheel_chair.glb', 0.03, 512],
  'props/speaker': ['props/5.1_woodgrain_surround_-_subwoofer.glb', 0.03, 512],
  'props/exit-sign': ['props/exit_sign.glb', 1, 512],
  'props/wall-sconce': ['props/wall_sconce.glb', 0.5, 512],
};
const only = process.argv.slice(2);
const bin = join(root, '..', '..', '..', '..', 'node_modules', '.bin', process.platform === 'win32' ? 'gltf-transform.CMD' : 'gltf-transform');
for (const [out, [src, ratio, tex]] of Object.entries(JOBS)) {
  if (only.length && !only.some((o) => out.endsWith(o))) continue;
  const from = join(root, 'source', src);
  const to = join(root, `${out}.glb`);
  if (!existsSync(from)) { console.log('skip (missing source):', src); continue; }
  mkdirSync(dirname(to), { recursive: true });
  execFileSync(bin, ['optimize', from, to, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(tex), '--simplify-ratio', String(ratio), '--simplify-error', ratio < 0.05 ? '0.15' : '0.02'], { stdio: 'inherit', shell: process.platform === 'win32' });
  console.log(`${out}.glb  ${(statSync(to).size / 1e6).toFixed(2)} MB`);
}
