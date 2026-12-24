import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_INSPECTION, LIBRARY, missionSheet } from './blocks';
import { checkTemplate } from './template';
import { dryRun, playsEveryBlock, roundRobin, seedOrder } from './dryrun';

const ROOT = join(import.meta.dirname, '../../../content/events');
const read = (id: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(ROOT, id, 'template.json'), 'utf8')) as Record<string, unknown>;
// Only template folders: content/events/starters holds the services cart starters (EV-j4).
const ids = readdirSync(ROOT).filter((id) => existsSync(join(ROOT, id, 'template.json')));

describe('dry run (EV-4)', () => {
  it('plays every block in the library', () => {
    expect(playsEveryBlock(LIBRARY.map((b) => b.id))).toBe(true);
  });

  it.each(ids)('plays %s with no problems', (id) => {
    const r = dryRun(read(id), { seed: 7 });
    expect(r.problems).toEqual([]);
    expect(r.teams).toHaveLength(24);
    expect(r.ranking.length).toBeGreaterThan(0);
    expect(r.exports.team_list.split('\n')).toHaveLength(25);
    expect(r.exports.results.split('\n')[0]).toBe('bracket,place,team,score');
  });

  it('is the same event for the same seed, and another for another', () => {
    const t = read('robot-matches');
    expect(dryRun(t, { seed: 3 })).toEqual(dryRun(t, { seed: 3 }));
    expect(dryRun(t, { seed: 3 }).ranking).not.toEqual(dryRun(t, { seed: 4 }).ranking);
  });

  it('ranks timed runs by time, did-not-finish last, absent and failed teams out', () => {
    const r = dryRun(read('timed-run'), { seed: 11 });
    const playing = r.teams.filter((t) => !t.absent && t.inspection !== 'failed');
    expect(r.ranking).toHaveLength(playing.length);
    const dnf = r.ranking.findIndex((x) => x.score === 'did not finish');
    if (dnf >= 0)
      expect(r.ranking.slice(dnf).every((x) => x.score === 'did not finish')).toBe(true);
    expect(r.certificates).toBeGreaterThan(playing.length);
  });

  it('plays groups then a knockout with a third-place match', () => {
    const t = read('robot-matches');
    const blocks = t['blocks'] as { block: string; settings: Record<string, unknown> }[];
    const m = blocks.find((b) => b.block === 'match_play');
    if (!m) throw new Error('no match_play');
    m.settings['groups'] = 4;
    const r = dryRun(t, { seed: 5 });
    expect(r.problems).toEqual([]);
    expect(r.matches.some((x) => x.stage === 'Group 4')).toBe(true);
    expect(r.matches.filter((x) => x.stage === 'Final')).toHaveLength(1);
    expect(r.matches.filter((x) => x.stage === 'Third place')).toHaveLength(1);
    const places = r.ranking.map((x) => x.place);
    expect(places).toEqual(places.map((_, i) => i + 1));
  });

  it('lists the rules it could not apply', () => {
    const t = read('robot-matches');
    const blocks = t['blocks'] as { block: string; settings: Record<string, unknown> }[];
    const m = blocks.find((b) => b.block === 'match_play');
    if (!m) throw new Error('no match_play');
    m.settings['groups'] = 16;
    expect(dryRun(t, { seed: 1 }).problems.join('\n')).toMatch(/can't fill 16 groups/);
    m.settings['groups'] = 6;
    m.settings['advance'] = 8;
    expect(dryRun(t, { seed: 1 }).problems.join('\n')).toMatch(/8 go through from a group of only/);
    expect(dryRun({ id: 'Bad' }).problems.length).toBeGreaterThan(0);
  });
});

describe('pairing helpers', () => {
  it('seeds a knockout with the top seeds apart', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
  it('plays everyone once in a round robin', () => {
    const rounds = roundRobin(['a', 'b', 'c', 'd', 'e']);
    const pairs = rounds.flat().map((p) => [...p].sort().join(''));
    expect(new Set(pairs).size).toBe(10);
    expect(pairs).toHaveLength(10);
  });
});

describe('dry run with categories and consents (EV-c)', () => {
  const outside = () => {
    const t = read('timed-run');
    const blocks = t['blocks'] as {
      block: string;
      version: number;
      settings: unknown;
      organiser: string[];
    }[];
    blocks[0] = {
      block: 'registration',
      version: 2,
      settings: {
        platform_teams: false,
        guest_teams: true,
        team_min: 2,
        team_max: 8,
        fields: ['team_name', 'member_names', 'birth_year', 'coach_name', 'coach_email'],
        coach_min_age: 18,
        deadline_days: 7,
        max_teams: 40,
        approval: true
      },
      organiser: ['max_teams']
    };
    blocks.splice(
      1,
      0,
      {
        block: 'categories',
        version: 1,
        settings: {
          by: 'birth_year',
          ranges: [
            { id: 'junior', from: 2011, to: 2016 },
            { id: 'senior', from: 2007, to: 2010 }
          ]
        },
        organiser: ['ranges']
      },
      {
        block: 'consents',
        version: 1,
        settings: {
          kinds: ['take_part', 'media_outside_body'],
          wording_version: 1,
          parent_for_children: true
        },
        organiser: []
      }
    );
    return t;
  };

  it('ranks each category apart, oldest member deciding, and holds back teams without consents', () => {
    const r = dryRun(outside(), { seed: 9 });
    expect(r.problems).toEqual([]);
    expect(new Set(r.ranking.map((x) => x.bracket))).toEqual(new Set(['junior', 'senior']));
    for (const team of r.teams) {
      const oldest = Math.min(...team.birthYears);
      expect(team.bracket).toBe(oldest >= 2011 ? 'junior' : 'senior');
      expect(team.members).toBe(team.birthYears.length);
    }
    const waiting = r.teams.filter((x) => !x.consented).map((x) => x.name);
    expect(r.ranking.some((x) => waiting.includes(x.team))).toBe(false);
    expect(r.exports.team_list.split('\n')[0]).toBe(
      'team,bracket,members,consents,arrived,inspection'
    );
  });

  it('plays a mission score sheet with a round timer and field draw (EV-17, EV-18, EV-23)', () => {
    const t = read('showcase');
    const blocks = t['blocks'] as Record<string, unknown>[];
    const at = blocks.findIndex((b) => b['block'] === 'rubric');
    blocks.splice(
      at,
      1,
      {
        block: 'round_timer',
        version: 1,
        settings: {
          seconds: 150,
          direction: 'down',
          start: 'timer_first',
          reset: 'keep_time_and_penalties',
          early_stop: true
        },
        organiser: []
      },
      {
        block: 'field_draw',
        version: 1,
        settings: {
          positions: 6,
          pieces: [{ id: 'red', label: 'Red', count: 2 }],
          when: 'each_round',
          mirrored: true
        },
        organiser: []
      },
      {
        block: 'mission_sheet',
        version: 1,
        settings: { sheets: missionSheet.examples?.['sheets'] },
        organiser: []
      }
    );
    const r = dryRun(t, { seed: 2 });
    expect(r.problems).toEqual([]);
    expect(r.schedule.some((l) => l.startsWith('Round timer: 2:30 counting down'))).toBe(true);
    expect(r.schedule.filter((l) => l.startsWith('Field set-up round'))).toHaveLength(2);
    expect(r.ranking.length).toBeGreaterThan(0);
    expect(r.ranking[0]?.score).toMatch(/^\d+ points \(rounds \d+, \d+\)$/);
  });

  it('runs an event day: badges, practice, boards, qualifying and a crossed knockout (EV-e)', () => {
    const t = read('mission-day');
    const blocks = t['blocks'] as Record<string, unknown>[];
    const at = blocks.findIndex((b) => b['block'] === 'inspection');
    blocks.splice(at, 1, {
      block: 'inspection',
      version: 2,
      settings: { items: DEFAULT_INSPECTION, attempts: 2 },
      organiser: []
    });
    blocks.push(
      {
        block: 'accreditation',
        version: 1,
        settings: { roles: ['participant', 'coach', 'referee'], per_page: 6, show_team: true },
        organiser: []
      },
      {
        block: 'practice',
        version: 1,
        settings: { boards: 2, slot_minutes: 5, slots_per_team: 1 },
        organiser: []
      },
      {
        block: 'boards',
        version: 1,
        settings: { boards: 4, per_board: 2, pairing: 'random_balanced', rotate: true },
        organiser: []
      },
      {
        block: 'qualifying',
        version: 1,
        settings: {
          rounds: 3,
          rank_by: 'best',
          best_n: 1,
          tiebreak: ['highest_round', 'total', 'lot']
        },
        organiser: []
      },
      {
        block: 'knockout_score',
        version: 1,
        settings: { advance: 8, third_place: true },
        organiser: []
      }
    );
    const r = dryRun(t, { seed: 4 });
    expect(r.problems).toEqual([]);
    expect(r.schedule.some((l) => l.startsWith('Badges:'))).toBe(true);
    expect(r.schedule.some((l) => l.startsWith('Practice:'))).toBe(true);
    expect(r.schedule.filter((l) => / round \d: \d+ heats on 4 boards/.test(l))).toHaveLength(3);
    expect(r.matches.filter((m) => m.stage.endsWith('Quarter-final'))).toHaveLength(4);
    expect(r.matches.filter((m) => m.stage.endsWith('Third place'))).toHaveLength(1);
    expect(r.ranking.slice(0, 4).map((x) => x.place)).toEqual([1, 2, 3, 4]);
    expect(r.ranking.slice(0, 4).every((x) => x.score === 'knockout')).toBe(true);
  });

  it('brands an event, names its places, limits awards a team and can leave certificates to the outside body (EV-f)', () => {
    const t = read('mission-day');
    const blocks = t['blocks'] as Record<string, unknown>[];
    const swap = (id: string, b: Record<string, unknown>) =>
      blocks.splice(
        blocks.findIndex((x) => x['block'] === id),
        1,
        b
      );
    swap('awards', {
      block: 'awards',
      version: 2,
      settings: {
        place_names: ['Winner', 'First runner-up'],
        kinds: ['teamwork', 'design', 'code'],
        limit_per_team: 1
      },
      organiser: []
    });
    swap('certificates', {
      block: 'certificates',
      version: 2,
      settings: { design: 'branding', taking_part: true, places: true, awards: false },
      organiser: []
    });
    blocks.push({
      block: 'branding',
      version: 1,
      settings: { on: ['event_page', 'badges'], runs_on: true },
      organiser: []
    });
    expect(checkTemplate(t)).toEqual([
      "certificates in the branding pack's design need the branding block on certificates"
    ]);
    (blocks.at(-1) as { settings: { on: string[] } }).settings.on.push('certificates');
    let r = dryRun(t, { seed: 2 });
    expect(r.problems).toEqual([]);
    const winners = r.awards.map((a) => a.team);
    expect(new Set(winners).size).toBe(winners.length);
    expect(r.certificates).toBeGreaterThan(0);

    swap('certificates', {
      block: 'certificates',
      version: 2,
      settings: { design: 'off', taking_part: false, places: false, awards: false },
      organiser: []
    });
    r = dryRun(t, { seed: 2 });
    expect(r.problems).toEqual([]);
    expect(r.certificates).toBe(0);
    expect(r.schedule).toContain('Certificates: issued by the outside body');
  });

  it("fills the outside body's report headings, holding back small counts of people (EV-27)", () => {
    const t = read('mission-day');
    (t['blocks'] as Record<string, unknown>[]).push({
      block: 'exports',
      version: 1,
      settings: {
        files: ['team_list', 'winners', 'participation'],
        report: [
          { heading: 'Teams registered', fill: 'teams' },
          { heading: 'Girls', fill: 'female' },
          { heading: 'Categories', fill: 'categories' }
        ]
      },
      organiser: []
    });
    expect(checkTemplate(t)).toEqual([]);
    let r = dryRun(t, { seed: 5 });
    expect(r.problems).toEqual([]);
    expect(r.exports.report.map((x) => x.heading)).toEqual([
      'Teams registered',
      'Girls',
      'Categories'
    ]);
    expect(r.exports.report[0]?.value).toBe('24');
    expect(r.exports.winners.split('\n')[0]).toBe('bracket,place,award,team');
    expect(r.schedule).toContain('Exports: team_list, winners, participation');
    r = dryRun(t, { seed: 5, teams: 2 });
    expect(r.exports.report[1]?.value).toBe('fewer than 10');
  });
});

describe('dry run of the Science fair (EV-SF-g1)', () => {
  it('scores projects on the weighted rubric with their medal bands', () => {
    const r = dryRun(read('science-fair'), { seed: 5 });
    expect(r.problems).toEqual([]);
    expect(r.ranking.length).toBeGreaterThan(0);
    for (const x of r.ranking)
      expect(x.score).toMatch(/^\d+(\.\d+)?%( \((gold|silver|bronze|commended)\))?$/);
    expect(r.schedule.join('\n')).toMatch(/two judges each on 6 weighted criteria/);
  });
});
