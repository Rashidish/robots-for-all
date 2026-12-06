import { describe, expect, it } from 'vitest';
import { choicesFor, choiceValue, parseChoice } from './event-templates';

const all = [
  { id: 'showcase', version: 1, title: 'Showcase', format: 'robot_showcase' },
  { id: 'league-run', version: 2, title: 'League run', format: 'robot_timed' },
  { id: 'timed-run', version: 1, title: 'Timed run', format: 'robot_timed' },
  { id: 'a-run', version: 1, title: 'A run', format: 'robot_timed' }
];

describe('templates an organiser can choose (EV-30)', () => {
  it('lists a format’s templates with the built-in one first', () => {
    expect(choicesFor(all, 'robot_timed', 'timed-run').map((t) => t.id)).toEqual([
      'timed-run',
      'a-run',
      'league-run'
    ]);
    expect(choicesFor(all, 'robot_match', 'robot-matches')).toEqual([]);
  });
  it('round-trips a choice and refuses anything else', () => {
    expect(parseChoice(choiceValue({ id: 'league-run', version: 2 }))).toEqual({
      id: 'league-run',
      version: 2
    });
    expect(parseChoice('League@1')).toBeNull();
    expect(parseChoice('x@0')).toBeNull();
  });
});
