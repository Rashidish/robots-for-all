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
    // Only the renderer's own tags, in any letter case.
    const tags = [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => (m[1] ?? '').toLowerCase());
    expect(tags.every((t) => ['h2', 'p', 'code'].includes(t))).toBe(true);
    expect(html).not.toMatch(/href=/i);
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

  it("shows a lesson's own pictures only, from its own links (FO-c4a)", () => {
    const md =
      '![A turtle with a crank](picture:turtle.webp)\n\n![Gone](picture:gone.jpg)\n\n![x](picture:evil.webp)';
    const html = renderMarkdown(md, {
      'turtle.webp': '/lesson-store/picture/o/f-abcde12345/turtle.webp?e=1&s=ab',
      'evil.webp': 'https://example.com/x.webp'
    });
    expect(html).toContain(
      '<figure><img src="/lesson-store/picture/o/f-abcde12345/turtle.webp?e=1&amp;s=ab" alt="A turtle with a crank" loading="lazy"></figure>'
    );
    expect(html).toContain('<p>Gone</p>');
    expect(html).not.toContain('example.com');
    expect(
      renderMarkdown('![x](picture:a.webp)', { 'a.webp': 'data:image/webp;base64,UklGRg==' })
    ).toContain('src="data:image/webp;base64,UklGRg=="');
  });
});
