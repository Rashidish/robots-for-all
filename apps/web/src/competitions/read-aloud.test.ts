import { describe, expect, it } from 'vitest';
import type { EventPass } from './passes';
import { passSpoken, readWords, sentences, spokenTeam } from './read-aloud';

const t = (key: string) =>
  ({
    comp_pass_team: 'Team pass',
    comp_pass_ticket: 'Ticket',
    comp_pass_staff: 'Staff pass',
    comp_pass_role_judge: 'judge',
    comp_read_aloud: 'Read aloud'
  })[key] ?? key;

const pass = (over: Partial<EventPass>): EventPass => ({
  pass: 'p1',
  competition: 'c1',
  kind: 'team',
  team: 'tm',
  team_name: 'Rhino Rangers',
  team_checked: true,
  roles: null,
  secret: 's',
  title: 'Robot Race',
  ...over
});

describe('event read aloud (EV-VA-c)', () => {
  it('joins the parts with words into sentences', () => {
    expect(sentences(['Robot Race', null, '', ' Team pass: ', 'Done!'])).toBe(
      'Robot Race. Team pass. Done!'
    );
    expect(sentences(['  ·  ', 'Hall B'])).toBe('Hall B.');
  });

  it('says a team name only once it has passed its check', () => {
    expect(spokenTeam(pass({}))).toBe('Rhino Rangers');
    expect(spokenTeam(pass({ team_checked: false }))).toBeNull();
    // A pass kept on the phone before migration 0462 has no answer: nothing is said.
    expect(spokenTeam({ team_name: 'Rhino Rangers' })).toBeNull();
  });

  it("reads a pass's event, kind and tables", () => {
    expect(passSpoken(pass({}), t, [{ code: 'ENG-001', place: 'Hall B · A3' }])).toBe(
      'Robot Race. Team pass: Rhino Rangers. ENG-001: Hall B, A3.'
    );
    expect(passSpoken(pass({ team_checked: false }), t)).toBe('Robot Race. Team pass.');
    expect(passSpoken(pass({ kind: 'staff', roles: ['judge'] }), t)).toBe(
      'Robot Race. Staff pass: judge.'
    );
  });

  it('labels the words for the shared button', () => {
    expect(readWords(t)['guide_read_aloud']).toBe('Read aloud');
  });
});
