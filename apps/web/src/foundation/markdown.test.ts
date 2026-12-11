// Foundation lessons are rendered by our own small Markdown renderer (FO-c2, ADR-0028): what our
// lessons use, and never any HTML from the lesson itself.
import { describe, expect, it } from 'vitest';
import { splitSections } from '../lessons/slides';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders the Markdown our lessons use', () => {
    const html = renderMarkdown(
      '## Predict\nWhat will the **crank** do?\nGuess *first*.\n\n- Card\n- Straw\n\n1. Cut\n2. Fold\n\n> Ask an adult.\n\n### Hint\nSee [the gear topic](/machines/gear/) and `rfa_robot`.'
    );
    expect(html).toBe(
      [
        '<h2 id="predict">Predict</h2>',
        '<p>What will the <strong>crank</strong> do? Guess <em>first</em>.</p>',
        '<ul><li>Card</li><li>Straw</li></ul>',
        '<ol><li>Cut</li><li>Fold</li></ol>',
        '<blockquote><p>Ask an adult.</p></blockquote>',
        '<h3 id="hint">Hint</h3>',
        '<p>See <a href="/machines/gear/">the gear topic</a> and <code>rfa_robot</code>.</p>'
      ].join('\n')
    );
  });

  it('never lets HTML or other sites through', () => {
    const html = renderMarkdown(
      '## Run <img src=x onerror=alert(1)>\n<script>alert(1)</script>\n[click](javascript:alert(1)) [away](https://example.com) [far](//example.com)\n`<b>`'
    );
    expect(html).not.toMatch(/<script|<img|<b>|href="javascript|href="https|href="\/\//);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<a ');
    expect(html).toContain('away far');
    expect(html).toContain('<code>&lt;b&gt;</code>');
  });

  it('splits into slides at each ## heading, as our lessons do', () => {
    const sections = splitSections(renderMarkdown('## Predict\nOne\n\n## Run\nTwo'));
    expect(sections.map((s) => s.heading)).toEqual(['Predict', 'Run']);
    expect(sections[1]?.html).toBe('<p>Two</p>');
  });

  it('keeps snake_case words and lone stars as they are', () => {
    expect(renderMarkdown('use motor_left and 2 * 3 = 6')).toBe(
      '<p>use motor_left and 2 * 3 = 6</p>'
    );
  });
});
