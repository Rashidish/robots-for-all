// Our lesson format (ADR-0004) written from a foundation lesson as the database keeps it (front
// matter as JSON, the body as Markdown): used by the back office to release a lesson to the public
// library (FO-23) and by the Foundation console's export (FO-36).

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

/** A YAML front matter block in our lesson order, from the stored front matter. */
export function frontMatter(front: Readonly<Record<string, unknown>>, id: string, tail: string[]) {
  return [
    '---',
    `id: ${id}`,
    ...ORDER.filter((k) => front[k] !== undefined).flatMap((k) => yaml(k, front[k])),
    ...tail,
    '---'
  ];
}

/** A translation's file (index.<lang>.md): its words, its status and the body. */
export function translationFile(
  words: Readonly<Record<string, unknown>>,
  body: string,
  extra: Readonly<Record<string, unknown>>
): string {
  return [
    '---',
    ...Object.entries({ ...words, ...extra }).flatMap(([k, v]) => yaml(k, v)),
    '---',
    '',
    body.trim(),
    ''
  ].join('\n');
}
