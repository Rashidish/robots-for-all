import { describe, expect, it } from 'vitest';
import { blockWords, phoneVoice, voiceLang } from './say';

const fakeEngine = () => {
  const said: string[] = [];
  let cancels = 0;
  const e = {
    speaking: false,
    speak: (u: { text: string; lang: string }) => said.push(`${u.lang}:${u.text}`),
    cancel: () => {
      cancels += 1;
    }
  };
  return { e, said, cancels: () => cancels };
};
const utter = (text: string) => ({ text, lang: '' }) as unknown as SpeechSynthesisUtterance;

describe('the editor voice', () => {
  it('says words in the page language, stopping what came before', () => {
    const f = fakeEngine();
    const v = phoneVoice('zu', () => f.e as never, utter);
    expect(v.available).toBe(true);
    expect(v.say('Too close!')).toBe(true);
    expect(f.said).toEqual(['zu-ZA:Too close!']);
    expect(f.cancels()).toBe(1);
  });

  it("skips a program's phrase while the phone is still talking", () => {
    const f = fakeEngine();
    const v = phoneVoice('en', () => f.e as never, utter);
    f.e.speaking = true;
    expect(v.say('Oops!', true)).toBe(false);
    expect(v.say('forward', false)).toBe(true);
    expect(f.said).toEqual(['en-ZA:forward']);
  });

  it('does nothing on a phone with no voice, or with no words', () => {
    const v = phoneVoice('en', () => undefined, utter);
    expect(v.available).toBe(false);
    expect(v.say('Hello!')).toBe(false);
    const f = fakeEngine();
    expect(phoneVoice('en', () => f.e as never, utter).say('  ')).toBe(false);
  });

  it('reads a block without empty-socket marks', () => {
    expect(blockWords('say ? Too close!')).toBe('say Too close!');
    expect(voiceLang('English')).toBe('en-ZA');
  });
});
