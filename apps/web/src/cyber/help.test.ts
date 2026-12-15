import { describe, expect, it } from 'vitest';
import { headingsOf, helpSection } from './help';

const BODY =
  '## How it works\nA\n\n## Red flags\nB\n\n## Do this instead\nC\n\n## If it already happened\nD';
const HTML =
  '<h2 id="a">How it works</h2><p>A</p><h2 id="b">Red flags</h2><p>B</p>' +
  '<h2 id="c">Do this instead</h2><p>C</p><h2 id="d">Ukuthi sekwenzekile</h2><ol><li>D</li></ol>';

describe('the Cyber help page', () => {
  it('reads the English headings of a topic', () => {
    expect(headingsOf(BODY)).toEqual([
      'How it works',
      'Red flags',
      'Do this instead',
      'If it already happened'
    ]);
  });

  it('takes the "If it already happened" section by position, in the shown language', () => {
    expect(helpSection(HTML, headingsOf(BODY))).toEqual({
      heading: 'Ukuthi sekwenzekile',
      html: '<ol><li>D</li></ol>'
    });
  });

  it('gives nothing for a topic without the section', () => {
    expect(helpSection('<h2>How it works</h2><p>A</p>', ['How it works'])).toBeNull();
  });
});
