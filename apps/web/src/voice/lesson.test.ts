import { describe, expect, it } from 'vitest';
import { voiceTextHash } from './hash';
import { lessonVoiceText } from './lesson';

describe('a lesson’s Read to me text (VO-d1)', () => {
  it('reads the safety notes first, then the body', () => {
    const text = lessonVoiceText(
      ['Ask an adult to cut.', 'Never use coin cells.'],
      '## Predict\n\nWhat will turn?'
    );
    expect(text.indexOf('Ask an adult')).toBeLessThan(text.indexOf('## Predict'));
    expect(text.indexOf('coin cells')).toBeLessThan(text.indexOf('## Predict'));
  });

  it('changes its hash when a safety note is edited, so the recording goes back to review (VO-5)', () => {
    const body = '## Predict\n\nWhat will turn?';
    expect(voiceTextHash(lessonVoiceText(['Ask an adult to cut.'], body))).not.toBe(
      voiceTextHash(lessonVoiceText(['Ask an adult to cut the card.'], body))
    );
  });
});
