// The lesson editor's fields become our lesson front matter and back (foundations FO-c2).
import { describe, expect, it } from 'vitest';
import {
  bodyTemplate,
  emptyForm,
  englishWords,
  formFrom,
  frontFrom,
  partFrom,
  translationFormFrom,
  wordsFrom
} from './lesson-form';

describe('lesson form', () => {
  it('turns the fields into front matter', () => {
    const front = frontFrom({
      ...emptyForm(),
      title: ' Wind-up turtle ',
      grades: '4, 5',
      mechanism: 'crank',
      parts: '2 x cardboard A4 | cereal-box card\nstraw\n',
      outcomes: 'Explain a crank\nBuild a turtle',
      concepts: 'crank, axle',
      adultHelp: true,
      safety: 'An adult uses the skewer.',
      assessment: 'I can turn a crank\nI can name an axle\nI can fix a wheel',
      caps: 'R.5',
      homeQuestion: ''
    });
    expect(front).toMatchObject({
      title: 'Wind-up turtle',
      phase: 1,
      grades: [4, 5],
      parts: [
        { item: 'cardboard A4', qty: 2, substitute: 'cereal-box card' },
        { item: 'straw', qty: 1 }
      ],
      concepts: ['crank', 'axle'],
      safety: { adult_help: true, notes: ['An adult uses the skewer.'] },
      caps: ['R.5'],
      next: null
    });
    expect(front).not.toHaveProperty('home_question');
  });

  it('reads Grade R and parts written in different ways', () => {
    expect(frontFrom({ ...emptyForm(), grades: 'R, 1, two' })['grades']).toEqual([0, 1, 'two']);
    expect(partFrom('3× rubber band')).toEqual({ item: 'rubber band', qty: 3 });
    expect(partFrom('10 straws')).toEqual({ item: 'straws', qty: 10 });
  });

  it('comes back the same after a round trip', () => {
    const form = {
      ...emptyForm(),
      title: 'Wind-up turtle',
      phase: 0,
      grades: 'R, 1',
      parts: '2 x cardboard A4 | cereal-box card',
      outcomes: 'One\nTwo',
      homeQuestion: 'What moved?',
      next: 'j-robot-01'
    };
    expect(formFrom(frontFrom(form))).toEqual(form);
  });

  it('starts a lesson with the steps of its phase', () => {
    expect(bodyTemplate(1)).toBe(
      '## Predict\n\n## Run\n\n## Investigate\n\n## Modify\n\n## Make\n\n'
    );
    expect(bodyTemplate(0)).toBe('## Predict\n\n## Run\n\n## Try\n\n## Make\n\n');
  });
});

describe('translation form (FO-c4b)', () => {
  it('turns fields into words and back, without the facts', () => {
    const form = {
      title: 'Ufudu',
      history: '',
      outcomes: 'Chaza\nYakha',
      concepts: 'i-crank, i-axle',
      parts: 'ikhadibhodi | ibhokisi',
      safety: 'Umuntu omdala usiza.',
      assessment: 'Ngiyakwazi',
      homeQuestion: ''
    };
    const words = wordsFrom(form);
    expect(words).toEqual({
      title: 'Ufudu',
      outcomes: ['Chaza', 'Yakha'],
      concepts: ['i-crank', 'i-axle'],
      parts: [{ item: 'ikhadibhodi', substitute: 'ibhokisi' }],
      safety_notes: ['Umuntu omdala usiza.'],
      assessment: ['Ngiyakwazi']
    });
    expect(translationFormFrom(words)).toEqual(form);
    expect(
      englishWords({ parts: [{ item: 'straw', qty: 3 }], safety: { notes: ['Careful'] } })
    ).toMatchObject({ parts: 'straw', safety: 'Careful' });
  });
});
