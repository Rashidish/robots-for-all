// A library a page loads only when someone taps to use it (left out of the page budgets by
// scripts/measure-build.mjs): its own budget, so it can't grow unnoticed.
// Usage: node scripts/measure-ontap.mjs <buildDir> <chunkName> <budgetKB>
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const [buildDir, name, budget] = process.argv.slice(2);
const dir = join(resolve(buildDir), '_astro');
const files = readdirSync(dir).filter((f) => f.startsWith(`${name}.`) && f.endsWith('.js'));
if (!files.length) {
  console.error(`No ${name} chunk in the build.`);
  process.exit(1);
}
let total = 0;
for (const f of files) total += gzipSync(readFileSync(join(dir, f)), { level: 9 }).length;
const kb = total / 1024;
if (budget && kb > Number(budget)) {
  console.error(`OVER BUDGET: ${name} is ${kb.toFixed(1)} KB gzip; the limit is ${budget} KB.`);
  process.exit(1);
}
console.log(`${name}: ${kb.toFixed(1)} KB gzip${budget ? ` (budget ${budget} KB)` : ''}`);
