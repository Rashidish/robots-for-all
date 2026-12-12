// Releasing a foundation's lesson to the public library (foundations spec FO-23): the lesson, as
// its foundation's checker signed it off, becomes a new lesson file in content/lessons opened as a
// pull request through the GitHub App, with `status: in_review`, credited to the foundation in the
// Teacher notes. Our normal review and build test apply before it goes live (`reviewed_by`,
// `build_tested_by`). Its pictures live in the foundation's private bucket and are not copied: each
// becomes a "To add" line for our editors (pictures in our lessons carry no words, ADR-0004).

import { frontMatter } from '../../../lessonstore/src/format';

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
  const credit =
    `This lesson was written by ${foundation.replace(/\s+/g, ' ').trim()} and released to the ` +
    'public library under its licence with Robots For All. Keep this credit when it is published.';
  return [
    ...frontMatter(front, id, [
      'templates: []',
      'status: in_review',
      'ai_generated: false',
      'reviewed_by: null',
      'build_tested_by: null'
    ]),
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
