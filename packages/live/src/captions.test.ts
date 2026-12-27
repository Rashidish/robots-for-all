import { describe, expect, it } from 'vitest';
import {
  CAPTIONS_MAX_CHARS,
  captionsFile,
  cleanCaptions,
  parseCaptions,
  plainWords,
  problemWords,
  vttStamp,
  vttTime
} from './captions';

const FILE = `WEBVTT
Kind: captions
Language: en

NOTE made while watching

STYLE
::cue { color: red }

1
00:00.500 --> 00:02.000 align:start position:10%
<v Coach>Today we build a <b>gear</b> train.</v>

00:01:05.000 --> 00:01:07.250
Count the teeth &amp; turn
the handle.
`;

describe('reading captions (FR-33)', () => {
  it('keeps times and plain words only', () => {
    const { cues, problems } = parseCaptions(FILE);
    expect(problems).toEqual([]);
    expect(cues).toEqual([
      { startMs: 500, endMs: 2000, text: 'Today we build a gear train.' },
      { startMs: 65000, endMs: 67250, text: 'Count the teeth & turn\nthe handle.' }
    ]);
  });

  it('writes a clean file back: no styles, notes, settings or markup', () => {
    const out = captionsFile(parseCaptions(FILE).cues);
    expect(out).toBe(
      'WEBVTT\n\n00:00:00.500 --> 00:00:02.000\nToday we build a gear train.\n' +
        '\n00:01:05.000 --> 00:01:07.250\nCount the teeth &amp; turn\nthe handle.\n'
    );
    expect(parseCaptions(out).cues).toEqual(parseCaptions(FILE).cues);
    expect(out).not.toMatch(/STYLE|NOTE|align|<v|<b/);
  });

  it('markup never survives, even written as entities', () => {
    const { cues } = parseCaptions(
      'WEBVTT\n\n00:00.000 --> 00:01.000\n<script>x</script>&lt;img onerror&gt; --> hi'
    );
    const out = captionsFile(cues);
    expect(out).not.toContain('<');
    expect(out.split('-->').length).toBe(2);
    expect(parseCaptions(out).cues[0]?.text).toBe('x<img onerror> --> hi');
  });

  it('says what is wrong', () => {
    const first = (t: string) => {
      const p = parseCaptions(t).problems[0];
      return p ? problemWords(p) : '';
    };
    expect(first('Hello')).toMatch(/first line is WEBVTT/);
    expect(first('WEBVTT\n')).toMatch(/no cues/);
    expect(first('WEBVTT\n\n00:02.000 --> 00:01.000\nBack')).toBe(
      'A cue that ends before it starts, at 00:02.000'
    );
    expect(first('WEBVTT\n\n2 seconds --> 3\nHi')).toMatch(/can't read/);
    expect(first('WEBVTT\n\nid\nmore\n00:00.000 --> 00:01.000\nHi')).toMatch(/one line before/);
    expect(parseCaptions('WEBVTT\n\n00:00.000 --> 00:01.000\nA\n\nstray words').problems).toEqual([
      { code: 'no_times', at: 'stray words' }
    ]);
    expect(first(`WEBVTT\n${'x'.repeat(CAPTIONS_MAX_CHARS)}`)).toMatch(/too long/);
    expect(first(`WEBVTT\n\n00:00.000 --> 00:01.000\n${'a'.repeat(501)}`)).toMatch(/more than 500/);
    const many = Array.from(
      { length: 6001 },
      (_, i) => `\n${vttStamp(i * 10)} --> ${vttStamp(i * 10 + 5)}\nx\n`
    );
    expect(first(`WEBVTT\n${many.join('')}`)).toMatch(/More than 6000/);
  });

  it('cleans for saving or refuses', () => {
    const ok = cleanCaptions(FILE);
    expect(ok.ok && ok.cues).toBe(2);
    expect(cleanCaptions('nope').ok).toBe(false);
  });

  it('times both ways', () => {
    expect(vttTime('01:02:03.004')).toBe(3723004);
    expect(vttTime('02:03.004')).toBe(123004);
    expect(vttTime('2:3.4')).toBeNull();
    expect(vttStamp(3723004)).toBe('01:02:03.004');
    expect(plainWords('a\u0007b  &nbsp;c')).toBe('ab c');
  });
});
