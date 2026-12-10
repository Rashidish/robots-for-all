import { describe, expect, it } from 'vitest';
import {
  calloutNumbers,
  recipeJobKey,
  recipeKey,
  recipeKeys,
  recipeProblems,
  recipesUsing,
  type RecipeKnown
} from './schema';

const recipe = {
  id: 'waving-rhino',
  phase: 1,
  grades: [3, 4],
  caps: ['RS.4.3'],
  parts: [
    { kind: 'machines', topic: 'crank', n: 1 },
    { kind: 'machines', topic: 'bushing', n: 2 }
  ],
  lessons: ['p1-crank-01'],
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};
const callout = (n: number) => `<circle r="13"/><text x="1" y="2">${n}</text>`;
const known: RecipeKnown = {
  folder: 'waving-rhino',
  machines: new Set(['crank', 'bushing']),
  electronics: new Set(['microcontroller']),
  lessons: new Set(['p1-crank-01']),
  maps: new Set(['two-wheel-car']),
  words: new Set(recipeKeys({ id: 'waving-rhino', parts: recipe.parts as never })),
  svg: `<svg>${callout(1)}${callout(2)}</svg>`
};

describe('robot recipes (robot-parts-next §4)', () => {
  it('accepts a good recipe', () => {
    expect(recipeProblems(recipe, known)).toEqual([]);
  });

  it('names its words as i18n keys', () => {
    expect(recipeKey('two-wheel-car', 'name')).toBe('recipe_two_wheel_car_name');
    expect(recipeJobKey('two-wheel-car', 'dc-motor')).toBe('recipe_two_wheel_car_job_dc_motor');
    expect(recipeKeys(recipe as never)).toHaveLength(6);
  });

  it('finds the callout numbers in a picture', () => {
    expect([...calloutNumbers(known.svg ?? '')]).toEqual([1, 2]);
  });

  it('fails on missing topics, lessons, maps and words', () => {
    expect(
      recipeProblems(
        {
          ...recipe,
          parts: [...recipe.parts, { kind: 'electronics', topic: 'crank', n: 3 }],
          lessons: ['p1-nope-01'],
          maps: ['moon-base']
        },
        { ...known, svg: `<svg>${callout(1)}${callout(2)}${callout(3)}</svg>` }
      )
    ).toEqual([
      'recipe "waving-rhino": topic "crank" not found in content/electronics/',
      'recipe "waving-rhino": topic "crank" listed twice',
      'recipe "waving-rhino": lesson "p1-nope-01" not found',
      'recipe "waving-rhino": map "moon-base" not found in content/electronics/maps/'
    ]);
    expect(recipeProblems(recipe, { ...known, words: new Set() })).toContain(
      'recipe "waving-rhino": add "recipe_waving_rhino_job_crank" to content/i18n/en.json'
    );
  });

  it('matches the callouts in the picture to the parts', () => {
    expect(
      recipeProblems(recipe, { ...known, svg: `<svg>${callout(1)}${callout(4)}</svg>` })
    ).toEqual([
      'recipe "waving-rhino": callout 2 is not in picture.svg',
      'recipe "waving-rhino": picture.svg shows callout 4, but no part has it'
    ]);
    expect(recipeProblems(recipe, { ...known, svg: undefined })).toEqual([
      'recipe "waving-rhino": picture.svg not found'
    ]);
    expect(
      recipeProblems({ ...recipe, parts: [recipe.parts[0], { ...recipe.parts[1], n: 1 }] }, known)
    ).toContain('recipe "waving-rhino": callout 1 used twice');
  });

  it('needs a reviewer to publish, a matching folder and CAPS codes that fit', () => {
    expect(recipeProblems({ ...recipe, status: 'published' }, known)).toEqual([
      'recipe "waving-rhino": a published recipe needs reviewed_by (a person must review it first)'
    ]);
    expect(recipeProblems(recipe, { ...known, folder: 'rhino' })).toEqual([
      'recipe "rhino": id "waving-rhino" must match the folder name'
    ]);
    // R.5 is a Foundation code in Grade 3; D.10 isn't taught in Grades R–3; RS.6.3 is Grade 6's.
    expect(recipeProblems({ ...recipe, caps: ['R.5', 'D.10', 'RS.6.3'] }, known)).toEqual([
      'recipe "waving-rhino": caps: D.10 isn\'t taught in Grade 3 (CAPS: N/A)',
      'recipe "waving-rhino": caps: RS.6.3 is a Grade 6 code: add Grade 6 or remove it'
    ]);
    expect(recipeProblems({ ...recipe, id: 'rhino-2' }, known)[0]).toContain('no numbers');
  });

  it('lists the recipes that use a topic', () => {
    const r = [
      { id: 'a', parts: [{ kind: 'machines' as const, topic: 'crank', n: 1, qty: 1 }] },
      { id: 'b', parts: [{ kind: 'electronics' as const, topic: 'crank', n: 1, qty: 1 }] }
    ];
    expect(recipesUsing('machines', 'crank', r).map((x) => x.id)).toEqual(['a']);
  });
});
