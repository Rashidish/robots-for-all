// Lesson diagrams carry no words (translate-templates-and-programs spec §2.5): only numbered
// callouts, explained in the lesson text (which is translated), and markings printed on real
// parts, which are the same in every language.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagramWords } from './diagram-words';

const lessons = join(import.meta.dirname, '../../../../content/lessons');
// Machines topic pictures follow the same rule (machines spec FR-11).
const machines = join(import.meta.dirname, '../../../../content/machines');
// So do Electronics topic pictures (electronics spec EL-14); the maps are checked with E-3.
const electronics = join(import.meta.dirname, '../../../../content/electronics');
// And robot recipe pictures (robot-parts-next spec §4.1).
const recipes = join(import.meta.dirname, '../../../../content/recipes');

const files = [
  ...readdirSync(lessons).flatMap((lesson) => {
    try {
      return readdirSync(join(lessons, lesson, 'images'))
        .filter((f) => f.endsWith('.svg'))
        .map((f) => join(lessons, lesson, 'images', f));
    } catch {
      return [];
    }
  }),
  ...readdirSync(machines).map((topic) => join(machines, topic, 'picture.svg')),
  ...readdirSync(electronics)
    .filter((topic) => topic !== 'maps')
    .map((topic) => join(electronics, topic, 'picture.svg')),
  ...readdirSync(recipes).map((recipe) => join(recipes, recipe, 'picture.svg'))
];

describe('lesson diagrams carry no words, only callouts and printed markings', () => {
  it('finds diagrams to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('includes the Machines pictures', () => {
    expect(files.some((f) => f.includes('content/machines/'))).toBe(true);
  });

  it('includes the Electronics pictures', () => {
    expect(files.some((f) => f.includes('content/electronics/'))).toBe(true);
  });

  it.each(files)('%s', (file) => {
    expect(diagramWords(readFileSync(file, 'utf8'))).toEqual([]);
  });

  it('catches a word', () => {
    expect(
      diagramWords(
        '<text x="1">P0</text><text>MOTOR DRIVER</text><text>3 V</text><text>finish</text>'
      )
    ).toEqual(['MOTOR DRIVER', 'finish']);
  });
});
