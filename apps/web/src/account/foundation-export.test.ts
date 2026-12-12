// The foundation's export (foundations FO-36): lessons in our lesson format, programmes, reports.
import { describe, expect, it } from 'vitest';
import { exportFiles, localPictures } from './foundation-export';

const input = {
  foundation: 'Ubuntu Robotics Trust',
  made: new Date('2026-12-11T10:00:00Z'),
  lessons: [
    {
      id: 'f-abc1234567',
      title: 'Crank fan',
      status: 'published',
      front: { title: 'Crank fan', phase: 1, grades: [4], duration_minutes: 45 },
      body: '## Predict\n\n![The fan](picture:fan.webp)\n\n## Run\n\nTurn it.',
      ai_generated: true
    }
  ],
  translations: [
    {
      lesson_id: 'f-abc1234567',
      lang: 'zu',
      words: { title: 'Ifeni' },
      body: '## Predict\n\nBikezela.',
      status: 'published',
      ai_generated: false,
      translated_from: 'a'.repeat(64)
    }
  ],
  pictures: [{ lesson: 'f-abc1234567', name: 'fan.webp', bytes: new Uint8Array([1, 2]) }],
  missing: [],
  programmes: [{ name: 'Term robots', lessons: ['f-abc1234567', 'p1-crank-01'] }],
  reports: [{ month: '2026-11-01', report: { totals: { classes: 1 } } }],
  readme: 'Read me'
};

describe('the foundation export', () => {
  it('points pictures at images/', () => {
    expect(localPictures('![a](picture:fan.webp) and ![b](picture:x-1.jpg)')).toBe(
      '![a](images/fan.webp) and ![b](images/x-1.jpg)'
    );
  });

  it('writes each lesson in our format, its translation, pictures, programmes and reports', () => {
    const files = new Map(exportFiles(input).map((f) => [f.name, f.data]));
    expect([...files.keys()]).toEqual([
      'README.txt',
      'lessons.json',
      'lessons/f-abc1234567/index.md',
      'lessons/f-abc1234567/index.zu.md',
      'lessons/f-abc1234567/images/fan.webp',
      'programmes.json',
      'reports/monthly-2026-11.json'
    ]);
    const md = String(files.get('lessons/f-abc1234567/index.md'));
    expect(md).toMatch(/^---\nid: f-abc1234567\ntitle: "Crank fan"\nphase: 1\ngrades:\n {2}- 4\n/);
    expect(md).toContain('status: draft\nai_generated: true\n');
    expect(md).toContain('![The fan](images/fan.webp)');
    const zu = String(files.get('lessons/f-abc1234567/index.zu.md'));
    expect(zu).toContain('title: "Ifeni"');
    expect(zu).toContain(`translated_from: "${'a'.repeat(64)}"`);
    expect(JSON.parse(String(files.get('lessons.json')))).toEqual([
      {
        id: 'f-abc1234567',
        title: 'Crank fan',
        status_in_workspace: 'published',
        ai_generated: true,
        languages: ['zu']
      }
    ]);
  });

  it('lists pictures it could not fetch', () => {
    const files = exportFiles({
      ...input,
      pictures: [],
      missing: [{ lesson: 'f-abc1234567', name: 'fan.webp' }]
    });
    expect(files.at(-1)).toEqual({
      name: 'pictures-not-included.txt',
      data: 'lessons/f-abc1234567/images/fan.webp\n'
    });
  });
});
