// Copies the built simulator firmware into the competition service for reruns (CPT-2b, CP-5b):
// apps/web/public/simulator/<upstream>-<build>/build/firmware.{mjs,wasm} to apps/compete/firmware/.
// Run after scripts/build-simulator.sh (or the CI cache), before `wrangler deploy`.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const sim = JSON.parse(readFileSync(join(root, 'apps/web/simulator.json'), 'utf8'));
const from = join(root, 'apps/web/public/simulator', `${sim.upstream}-${sim.build}`, 'build');
const to = join(root, 'apps/compete/firmware');
mkdirSync(to, { recursive: true });
for (const name of ['firmware.mjs', 'firmware.wasm']) {
  if (!existsSync(join(from, name))) {
    console.error(
      `The simulator isn't built: no ${join(from, name)} (run scripts/build-simulator.sh).`
    );
    process.exit(1);
  }
  copyFileSync(join(from, name), join(to, name));
}
console.log(`Firmware ${sim.upstream}-${sim.build} copied to apps/compete/firmware/.`);
