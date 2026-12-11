// Releasing a foundation's lesson to the public library (foundations spec FO-23): the lesson, as
// its foundation's checker signed it off, becomes a new lesson file in content/lessons opened as a
// pull request through the GitHub App, with `status: in_review`, credited to the foundation in the
// Teacher notes. Our normal review and build test apply before it goes live (`reviewed_by`,
// `build_tested_by`). Its pictures live in the foundation's private bucket and are not copied: each
// becomes a "To add" line for our editors (pictures in our lessons carry no words, ADR-0004).

/** The front matter keys of our lesson format, in the order our lessons use. */
const ORDER = [
  'title',
  'phase',
  'grades',
  'mechanism',
  'history',
  'home_question',
  'machines',
  'electronics',
  'syllabus_links',
  'duration_minutes',
  'cost_estimate_zar',
  'parts',
  'outcomes',
  'concepts',
  'safety',
  'assessment',
  'prerequisites',
  'next',
  'caps',
  'hardware'
] as const;

/** A YAML scalar: JSON strings, numbers, booleans and null are valid YAML. */
const scalar = (v: unknown): string => JSON.stringify(v ?? null);

/** One flow mapping on a line: { item: "card", qty: 2 }. */
const flow = (o: Record<string, unknown>): string =>
  `{ ${Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}: ${scalar(v)}`)
    .join(', ')} }`;

function yaml(key: string, value: unknown, indent = ''): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${indent}${key}: []`];
    return [
      `${indent}${key}:`,
      ...value.map((v) =>
        typeof v === 'object' && v !== null
          ? `${indent}  - ${flow(v as Record<string, unknown>)}`
          : `${indent}  - ${scalar(v)}`
      )
    ];
  }
  if (typeof value === 'object' && value !== null) {
    return [
      `${indent}${key}:`,
      ...Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        yaml(k, v, `${indent}  `)
      )
    ];
  }
  return [`${indent}${key}: ${scalar(value)}`];
}

const PICTURE = /^!\[([^\]]*)\]\(picture:[a-z0-9-]+\.(?:webp|jpg)\)$/;

/** The body with pictures as "To add" lines and the foundation credited in the Teacher notes. */
export function releaseBody(body: string, credit: string): string {
  const lines = body.split(/\r?\n/).map((line) => {
    const m = PICTURE.exec(line.trim());
    return m ? `To add: a picture without words showing ${m[1] ?? ''}.` : line;
  });
  const notes = lines.findIndex((l) => /^##\s+Teacher notes\s*$/.test(l));
  if (notes >= 0) {
    lines.splice(notes + 1, 0, '', credit);
    return lines.join('\n');
  }
  const home = lines.findIndex((l) => /^##\s+Try at home\s*$/.test(l));
  const at = home >= 0 ? home : lines.length;
  lines.splice(at, 0, ...(home >= 0 ? [] : ['']), '## Teacher notes', '', credit, '');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** The lesson file (content/lessons/<id>/index.md) for a foundation lesson due for release. */
export function lessonFromFoundation(
  front: Readonly<Record<string, unknown>>,
  body: string,
  id: string,
  foundation: string
): string {
  const facts = ORDER.filter((k) => front[k] !== undefined).flatMap((k) => yaml(k, front[k]));
  const credit =
    `This lesson was written by ${foundation.replace(/\s+/g, ' ').trim()} and released to the ` +
    'public library under its licence with Robots For All. Keep this credit when it is published.';
  return [
    '---',
    `id: ${id}`,
    ...facts,
    'templates: []',
    'status: in_review',
    'ai_generated: false',
    'reviewed_by: null',
    'build_tested_by: null',
    '---',
    '',
    releaseBody(body.trim(), credit).trim(),
    ''
  ].join('\n');
}

/** The branch the release goes on (admin/…, like every back-office change). */
export function releaseBranch(id: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `admin/foundation-lesson-${id}-${stamp}`;
}
