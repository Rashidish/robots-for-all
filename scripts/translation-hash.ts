// Prints the translated_from value for an English lesson (more content spec §2.7), Machines
// topic (machines spec FR-10), Cyber topic (cyber spec CY-1), Understand AI topic (AI Lab AI-f2b), Electronics topic or Electronics map (electronics spec EL-13):
//   npm run translation-hash -- p1-crank-01
//   npm run translation-hash -- bushing
// Put it in the translation's front matter after checking the translation against that text.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mapWordsSource, translationHash } from '../packages/settings/src/translation.ts';

const id = process.argv[2] ?? '';
const root = join(import.meta.dirname, '..');
const read = (...parts: string[]) => readFileSync(join(root, ...parts), 'utf8');

if (/^p[1-3]-[a-z]+-\d{2}$/.test(id)) {
  const file = read('content/lessons', id, 'index.md');
  // The lesson's template sheets count too: changing one makes its translations "need updating".
  const folder = join(root, 'content/projects', id, 'templates');
  const names = existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.ts')) : [];
  const sheets = names.map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') }));
  console.log(`translated_from: ${await translationHash(file, sheets)}`);
} else if (
  /^[a-z]+(-[a-z]+)*$/.test(id) &&
  existsSync(join(root, 'content/electronics/maps', id))
) {
  // An Electronics map: its words (title, alt text, each part) and its picture (EL-13).
  const map = JSON.parse(read('content/electronics/maps', id, 'map.json')) as Parameters<
    typeof mapWordsSource
  >[0];
  const svg = read('content/electronics/maps', id, 'map.svg');
  console.log(
    `translated_from: ${await translationHash(mapWordsSource(map), [{ name: 'map.svg', text: svg }])}`
  );
} else if (
  /^[a-z]+(-[a-z]+)*$/.test(id) &&
  (existsSync(join(root, 'content/machines', id)) ||
    existsSync(join(root, 'content/electronics', id)) ||
    existsSync(join(root, 'content/cyber', id)) ||
    existsSync(join(root, 'content/ai', id)))
) {
  // A topic: its index.md and its picture (new callouts make translations "need updating").
  const kind = ['content/machines', 'content/electronics', 'content/cyber', 'content/ai'].find(
    (k) => existsSync(join(root, k, id))
  ) as string;
  const file = read(kind, id, 'index.md');
  const svg = join(root, kind, id, 'picture.svg');
  const picture = existsSync(svg) ? [{ name: 'picture.svg', text: readFileSync(svg, 'utf8') }] : [];
  console.log(`translated_from: ${await translationHash(file, picture)}`);
} else {
  console.error(
    'Usage: npm run translation-hash -- <lesson, topic or map id>, e.g. p1-crank-01, bushing, led or two-wheel-car'
  );
  process.exit(1);
}
