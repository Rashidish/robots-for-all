import { describe, expect, it } from 'vitest';
import { voiceTextHash } from './hash';
import { homeMarkdown, homeVoiceText, markdownSections } from './home';

const BODY =
  '## Predict\n\nWhat turns?\n\n## Run\n\nTurn it.\n\n## Try at home\n\n1. Find a lid.\n2. Spin it.\n';
const STEPS = ['Predict', 'Run', 'Try at home'];

describe('the Try at home Read to me text (VO-d2a)', () => {
  it('finds the section by position, so a translated heading works', () => {
    expect(markdownSections(BODY)).toHaveLength(3);
    expect(homeMarkdown(BODY, STEPS, 'Try at home')).toBe(
      '## Try at home\n\n1. Find a lid.\n2. Spin it.'
    );
    const zu = BODY.replace('## Try at home', '## Zama ekhaya');
    expect(homeMarkdown(zu, STEPS, 'Try at home')).toMatch(/^## Zama ekhaya/);
    expect(homeMarkdown(BODY, ['Predict', 'Run'], 'Try at home')).toBeNull();
  });

  it('reads the question first, then the steps', () => {
    const text = homeVoiceText('What did the crank do?', '## Try at home\n\n1. Find a lid.');
    expect(text.indexOf('What did the crank do?')).toBeLessThan(text.indexOf('## Try at home'));
  });

  it('changes its hash when the question is edited, so the recording goes back to review (VO-5)', () => {
    const section = '## Try at home\n\n1. Find a lid.';
    expect(voiceTextHash(homeVoiceText('What did it do?', section))).not.toBe(
      voiceTextHash(homeVoiceText('What did the crank do?', section))
    );
  });
});
