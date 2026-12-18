import { describe, expect, it } from 'vitest';
import { captionLangs, shownLangs, videoProblems, videoSize } from './check';

const good = {
  id: 'lab-tour',
  status: 'in_review',
  reviewed_by: null,
  place: 'lab',
  file: 'video.webm',
  bytes: 3_000_000,
  seconds: 75
};
const folder = ['video.json', 'video.webm', 'captions.en.vtt', 'transcript.en.md'];

describe('orientation videos (OV-1 to OV-6)', () => {
  it('accepts a light video with English captions and a transcript', () => {
    expect(videoProblems('lab-tour', good, folder)).toEqual([]);
  });

  it('refuses a heavy, long or captionless video', () => {
    const problems = videoProblems('lab-tour', { ...good, seconds: 300, bytes: 9_000_000 }, [
      'video.json',
      'video.webm',
      'notes.txt'
    ]);
    expect(problems).toContain('$.bytes: at most 6 MB (OV-2)');
    expect(problems).toContain('$.seconds: 30 to 120');
    expect(problems.some((p) => p.startsWith('captions.en.vtt'))).toBe(true);
    expect(problems.some((p) => p.startsWith('transcript.en.md'))).toBe(true);
    expect(problems.some((p) => p.startsWith('notes.txt'))).toBe(true);
  });

  it('needs a reviewer to publish, a known place and a matching id', () => {
    const problems = videoProblems(
      'lab-tour',
      { ...good, status: 'published', place: 'home', id: 'x' },
      folder
    );
    expect(problems).toContain('$.reviewed_by: a published video names its reviewer');
    expect(problems).toContain('$.place: one of lab, editor, board-care');
    expect(problems).toContain('$.id: must match the folder name');
  });

  it('needs a review status for each other language, with both files (OV-a2b)', () => {
    const zu = [...folder, 'captions.zu.vtt', 'transcript.zu.md'];
    expect(videoProblems('lab-tour', good, zu)).toContain(
      '$.languages.zu: every other language needs its review status'
    );
    const reviewed = { ...good, languages: { zu: { status: 'in_review', reviewed_by: null } } };
    expect(videoProblems('lab-tour', reviewed, zu)).toEqual([]);
    expect(videoProblems('lab-tour', reviewed, [...folder, 'captions.zu.vtt'])).toContain(
      '$.languages.zu: transcript.zu.md is missing'
    );
    expect(
      videoProblems(
        'lab-tour',
        { ...good, languages: { zu: { status: 'published', reviewed_by: null }, en: {} } },
        zu
      )
    ).toEqual([
      '$.languages.zu.reviewed_by: a published language names its reviewer',
      '$.languages.en: a language code other than en'
    ]);
  });

  it('shows other languages on the live site only once published (OV-a2b)', () => {
    const languages = {
      zu: { status: 'published' as const, reviewed_by: 'Thandi' },
      xh: { status: 'in_review' as const, reviewed_by: null }
    };
    expect(shownLangs({ languages }, false)).toEqual(['en', 'zu']);
    expect(shownLangs({ languages }, true)).toEqual(['en', 'xh', 'zu']);
    expect(shownLangs({}, false)).toEqual(['en']);
  });

  it('lists caption languages English first', () => {
    expect(captionLangs(['captions.zu.vtt', 'captions.en.vtt', 'video.webm'])).toEqual([
      'en',
      'zu'
    ]);
  });

  it('describes the size in whole minutes and MB', () => {
    expect(videoSize(75, 3_145_728)).toEqual({ minutes: '1', mb: '3.0' });
    expect(videoSize(20, 1_048_576)).toEqual({ minutes: '1', mb: '1.0' });
  });
});
