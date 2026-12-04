import { describe, expect, it } from 'vitest';
import { hasHome, homeSection, readingText } from './home';
import { checkHome, translationSchema } from './schema';

const BODY = '## Predict\nx\n## Run\nx\n## Investigate\nx\n## Modify\nx\n## Make\nx\n';

describe('Try at home section (PE-1)', () => {
  it('needs a question exactly when the section is there', () => {
    expect(checkHome(`${BODY}## Try at home\nx\n`, 1, 'What did you build?')).toEqual([]);
    expect(checkHome(`${BODY}## Try at home\nx\n`, 1)).toEqual([
      '"## Try at home" needs a home_question for parents to ask'
    ]);
    expect(checkHome(BODY, 1, 'What did you build?')).toEqual([
      'home_question needs a "## Try at home" section'
    ]);
    expect(checkHome(BODY, 1)).toEqual([]);
  });

  it('comes after the steps, once, before or after Teacher notes', () => {
    expect(checkHome(`${BODY}## Try at home\nx\n## Teacher notes\nx\n`, 1, 'Why?')).toEqual([]);
    expect(checkHome(`${BODY}## Teacher notes\nx\n## Try at home\nx\n`, 1, 'Why?')).toEqual([]);
    expect(
      checkHome('## Predict\nx\n## Try at home\nx\n## Run\nx\n## Make\nx\n', 1, 'Why?')
    ).toEqual(['"## Try at home" comes after "## Make"']);
    expect(checkHome(`${BODY}## Try at home\nx\n## Try at home\nx\n`, 1, 'Why?')).toEqual([
      'Only one "## Try at home" section'
    ]);
    const junior = '## Predict\nx\n## Run\nx\n## Try\nx\n## Make\nx\n## Try at home\nx\n';
    expect(checkHome(junior, 0, 'Which way did it go?')).toEqual([]);
  });

  it('keeps the question to one short question', () => {
    const q = (home_question: string) =>
      translationSchema.shape.home_question.safeParse(home_question).success;
    expect(q('What made the rhino nod?')).toBe(true);
    expect(q('Tell me about it.')).toBe(false);
    expect(q(`${'Why '.repeat(50)}?`)).toBe(false);
  });

  it('finds the section by position, so translated headings work', () => {
    const steps = ['Predict', 'Run', 'Investigate', 'Modify', 'Make', 'Try at home'];
    const html =
      '<h2>Bikezela</h2><p>a</p><h2>Qalisa</h2><h2>Phenya</h2><h2>Shintsha</h2><h2>Yenza</h2>' +
      '<h2>Zama ekhaya</h2><ol><li>Thatha i-skewer.</li></ol>';
    expect(hasHome(steps)).toBe(true);
    expect(homeSection(html, steps)).toEqual({
      heading: 'Zama ekhaya',
      html: '<ol><li>Thatha i-skewer.</li></ol>'
    });
    expect(homeSection(html, steps.slice(0, 5))).toBeNull();
    expect(hasHome(steps.slice(0, 5))).toBe(false);
  });

  it('reads the question and the steps aloud as plain text', () => {
    expect(
      readingText(
        'What made it nod?',
        '<p>Use a <strong>bottle lid</strong> &amp; a straw.</p><ol><li>Push.</li><li>Turn it</li></ol>'
      )
    ).toBe('What made it nod? Use a bottle lid & a straw. Push. Turn it.');
    // Each entity is decoded once: "&amp;lt;" is the text "&lt;", not "<".
    expect(readingText('Q?', '<p>Type &amp;lt;b&amp;gt; &quot;hi&quot;</p>')).toBe(
      'Q? Type &lt;b&gt; "hi".'
    );
  });
});
