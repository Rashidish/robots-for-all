// The face check's download (submissions spec §3.2, SUB-1c1): its code chunk, TensorFlow.js's
// WebAssembly file (the SIMD one almost every phone takes; the plain one is smaller) and the
// BlazeFace model, fetched the first time a learner adds a photo. Budget: under 1 MB compressed.
// Usage: node scripts/measure-facecheck.mjs <buildDir> [budgetKB]
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const [buildDir, budget = '1024'] = process.argv.slice(2);
const root = resolve(buildDir);
const files = [
  ...readdirSync(join(root, '_astro'))
    .filter((f) => /^facecheck\..+\.js$/.test(f))
    .map((f) => join(root, '_astro', f)),
  ...readdirSync(join(root, 'models/blazeface-back-1')).map((f) =>
    join(root, 'models/blazeface-back-1', f)
  ),
  ...readdirSync(join(root, 'models'))
    .filter((d) => d.startsWith('tfjs-wasm-'))
    .map((d) => join(root, 'models', d, 'tfjs-backend-wasm-simd.wasm'))
];
if (!files.some((f) => f.endsWith('.js'))) {
  console.error('No facecheck chunk in the build: the face check must be its own chunk.');
  process.exit(1);
}
let total = 0;
for (const f of files) {
  const gz = gzipSync(readFileSync(f), { level: 9 }).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1)} KB  ${f.slice(root.length + 1)}`);
}
console.log(`face check: ${(total / 1024).toFixed(1)} KB gzip (budget ${budget} KB)`);
if (total > Number(budget) * 1024) {
  console.error(
    `OVER BUDGET: the face check is ${(total / 1024).toFixed(1)} KB; the limit is ${budget} KB.`
  );
  process.exit(1);
}
