// The foundation's export (foundations FO-36): everything the admin can read, as one zip. Lessons
// in our lesson format (content/lessons/<id>/index.md, translations as index.<lang>.md, pictures
// in images/), the programmes as JSON, and the monthly reports as JSON. No learner's data: that
// follows M5's rules (teachers' and parents' own exports) and the licence's data terms.
import { frontMatter, translationFile } from '../../../lessonstore/src/format';
import type { ZipEntry } from './zip';

export interface ExportLesson {
  id: string;
  title: string;
  status: string;
  front: Record<string, unknown>;
  body: string;
  ai_generated: boolean;
}
export interface ExportTranslation {
  lesson_id: string;
  lang: string;
  words: Record<string, unknown>;
  body: string;
  status: string;
  ai_generated: boolean;
  translated_from: string;
}
export interface ExportPicture {
  lesson: string;
  name: string;
  bytes: Uint8Array;
}
export interface ExportInput {
  foundation: string;
  made: Date;
  lessons: ExportLesson[];
  translations: ExportTranslation[];
  pictures: ExportPicture[];
  /** Pictures that could not be fetched (for example after the agreement ended). */
  missing: { lesson: string; name: string }[];
  programmes: unknown[];
  reports: { month: string; report: unknown }[];
  readme: string;
}

/** Pictures in a foundation lesson point at the lesson store; in the export, at images/. */
export const localPictures = (body: string) =>
  body.replace(/\]\(picture:([a-z0-9-]+\.(?:webp|jpg))\)/g, '](images/$1)');

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

/** The zip's files, in a stable order. */
export function exportFiles(x: ExportInput): ZipEntry[] {
  const files: ZipEntry[] = [{ name: 'README.txt', data: x.readme }];
  files.push({
    name: 'lessons.json',
    data: json(
      x.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        status_in_workspace: l.status,
        ai_generated: l.ai_generated,
        languages: x.translations.filter((t) => t.lesson_id === l.id).map((t) => t.lang)
      }))
    )
  });
  for (const l of x.lessons) {
    const dir = `lessons/${l.id}`;
    files.push({
      name: `${dir}/index.md`,
      data: [
        ...frontMatter(l.front, l.id, [
          'templates: []',
          'status: draft',
          `ai_generated: ${String(l.ai_generated)}`,
          'reviewed_by: null',
          'build_tested_by: null'
        ]),
        '',
        localPictures(l.body).trim(),
        ''
      ].join('\n')
    });
    for (const t of x.translations.filter((t) => t.lesson_id === l.id))
      files.push({
        name: `${dir}/index.${t.lang}.md`,
        data: translationFile(t.words, localPictures(t.body), {
          status: 'draft',
          ai_generated: t.ai_generated,
          reviewed_by: null,
          translated_from: t.translated_from
        })
      });
    for (const p of x.pictures.filter((p) => p.lesson === l.id))
      files.push({ name: `${dir}/images/${p.name}`, data: p.bytes });
  }
  files.push({ name: 'programmes.json', data: json(x.programmes) });
  for (const r of x.reports)
    files.push({ name: `reports/monthly-${r.month.slice(0, 7)}.json`, data: json(r.report) });
  if (x.missing.length)
    files.push({
      name: 'pictures-not-included.txt',
      data: x.missing.map((m) => `lessons/${m.lesson}/images/${m.name}`).join('\n') + '\n'
    });
  return files;
}
