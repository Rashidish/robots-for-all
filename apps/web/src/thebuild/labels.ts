// The words The Build's pages use (TB-8), in the page's language, with their placeholders kept
// for the page to fill ("Issue {number} · {month}"): every build_ key and the worlds' names and
// challenges (for the mission pictures' alt text).
import { m } from '../i18n';

const KEEP = [
  'number',
  'month',
  'source',
  'byline',
  'where',
  'n',
  'world',
  'title',
  'challenge',
  'total',
  'next',
  'sheets',
  'pages',
  'event',
  'date',
  'rule',
  'words',
  'over',
  'names'
];

export function buildLabels(locale?: string): Record<string, string> {
  const vars = Object.fromEntries(KEEP.map((k) => [k, `{${k}}`]));
  const options = locale ? { locale } : {};
  return Object.fromEntries(
    Object.entries(m)
      .filter(([key]) => key.startsWith('build_') || /^world_[a-z_]+_(name|challenge)$/.test(key))
      .map(([key, message]) => [
        key,
        (message as (i: Record<string, string>, o: { locale?: string }) => string)(vars, options)
      ])
  );
}
