import { describe, expect, it } from 'vitest';
import {
  makeVideoLanguageKind,
  splitVideoLanguageId,
  uploadProblems,
  withLanguageDraft,
  withLanguageStatus
} from './video-languages';

const video = `{
  "id": "lab-tour",
  "status": "published",
  "reviewed_by": "Ayanda",
  "place": "lab",
  "file": "video.webm",
  "bytes": 3000000,
  "seconds": 75
}
`;

describe('video languages (OV-a2b)', () => {
  it('splits "<video>/<language>" and refuses English', () => {
    expect(splitVideoLanguageId('lab-tour/zu')).toEqual({ video: 'lab-tour', lang: 'zu' });
    expect(() => splitVideoLanguageId('lab-tour/en')).toThrow();
    expect(() => splitVideoLanguageId('lab-tour')).toThrow();
  });

  it('adds a language as a draft, and a decision changes only its status lines', () => {
    const added = withLanguageDraft(video, 'zu');
    const kind = makeVideoLanguageKind('zu');
    expect(kind.summarise('lab-tour/zu', added)).toMatchObject({
      status: 'draft',
      reviewedBy: null,
      title: 'Video for the electronics lab in zu'
    });
    const sent = kind.withStatus(
      added,
      kind.after(kind.summarise('lab-tour/zu', added), 'sent_for_review', null)
    );
    const approved = kind.withStatus(sent, { status: 'published', reviewedBy: 'Thandi' });
    expect(JSON.parse(approved)).toMatchObject({
      status: 'published',
      reviewed_by: 'Ayanda',
      languages: { zu: { status: 'published', reviewed_by: 'Thandi' } }
    });
    expect(kind.onlyStatusChanged(added, approved)).toBe(true);
  });

  it('keeps the other languages and puts replaced words back to draft', () => {
    const two = withLanguageDraft(withLanguageDraft(video, 'zu'), 'xh');
    const zuDone = withLanguageStatus(two, 'zu', { status: 'published', reviewedBy: 'Thandi' });
    const xhDone = withLanguageStatus(zuDone, 'xh', { status: 'in_review' });
    expect(JSON.parse(xhDone).languages).toEqual({
      xh: { status: 'in_review', reviewed_by: null },
      zu: { status: 'published', reviewed_by: 'Thandi' }
    });
    expect(JSON.parse(withLanguageDraft(xhDone, 'zu')).languages.zu).toEqual({
      status: 'draft',
      reviewed_by: null
    });
    expect(() => withLanguageDraft(video, 'en')).toThrow();
  });

  it('checks the uploaded captions and transcript', () => {
    const vtt = 'WEBVTT\n\n00:00.000 --> 00:03.000\nSawubona\n';
    expect(uploadProblems(vtt, 'Sawubona.\n')).toEqual([]);
    expect(uploadProblems('Sawubona', '')).toEqual([
      'The captions file must be WebVTT: its first line is WEBVTT.',
      'Choose the transcript file (.md).'
    ]);
    expect(uploadProblems('WEBVTT\n\nno times\n', 'x')).toEqual([
      'The captions file has no timed captions (00:00.000 --> …).'
    ]);
    expect(uploadProblems(vtt, '<script>alert(1)</script>')).toContain(
      'The files may hold words only: no scripts or links to code.'
    );
  });
});
