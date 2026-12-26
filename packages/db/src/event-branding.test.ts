// Event builder EV-f part 1 (migration 0110; spec EV-26): an event's branding pack. The
// organiser sets its logos and colour when the template has the branding block; the colour must
// read on white (WCAG AA); anyone who may see the event gets the pack.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const REF = '00000000-0000-4000-8000-000000000013';
const REF2 = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [REF]: 'ref@example.org',
    [REF2]: 'ref2@example.org'
  });
  // Volunteers have done their training (CPT-4d part 2).
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, REF, REF2]) await t.as(u, `select public.touch_adult()`);
  const { id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  );
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  for (const u of [TEACHER, REF, REF2])
    await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, u]);
  await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  );
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Mission Day', 'Robot missions.',
         'robot_missions'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF]);
  await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, REF2]);
  await t.owner(
    `update public.event_templates set scoring = coalesce(scoring, '{}') || $1::jsonb
      where id = 'mission-day'`,
    [JSON.stringify({ branding: { on: ['event_page', 'certificates'], runs_on: true } })]
  );
});

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const set = (who: string, colour: string | null, name: string | null = 'Robotics for Good') =>
  t.as(who, `select public.set_competition_branding($1, $2, $3, $4, $5)`, [
    comp,
    PNG,
    name,
    null,
    colour
  ]);
const pack = async (who: string) =>
  (
    await one(
      t.as<{ b: Record<string, unknown> | null }>(
        who,
        `select public.competition_branding_of($1) as b`,
        [comp]
      )
    )
  ).b;

describe('the branding pack (EV-26, migration 0110)', () => {
  it('checks colours for contrast on white as WCAG does', async () => {
    const ok = async (c: string) =>
      (await one(t.owner<{ ok: boolean }>(`select public.readable_on_white($1) as ok`, [c]))).ok;
    expect(await ok('#00594f')).toBe(true); // dark petrol
    expect(await ok('#767676')).toBe(true); // 4.54:1, just enough
    expect(await ok('#777777')).toBe(false); // 4.48:1
    expect(await ok('#ffd700')).toBe(false);
    expect(await ok('red')).toBe(false);
  });

  it('lets the organiser brand the event, and shows the pack to anyone who may see it', async () => {
    await expect(set(LEAD, '#FFD700')).rejects.toThrow(/too light/);
    await expect(set(TEACHER, '#00594f')).rejects.toThrow(/only the event's organiser/);
    await set(LEAD, '#00594F');
    const b = await pack(TEACHER);
    expect(b).toMatchObject({
      on: ['event_page', 'certificates'],
      runs_on: true,
      organiser: 'Sunrise Primary',
      organiser_logo: PNG,
      outside_name: 'Robotics for Good',
      outside_logo: null,
      colour: '#00594f',
      can_edit: false
    });
    expect((await pack(LEAD))?.['can_edit']).toBe(true);
    const audit = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'competitions.branding'`
    );
    expect(audit).toEqual([
      {
        after: {
          organiser_logo: true,
          outside_name: 'Robotics for Good',
          outside_logo: false,
          colour: '#00594f'
        }
      }
    ]);
  });

  it('refuses branding for a template without the block, and gives none', async () => {
    await t.owner(
      `update public.event_templates set scoring = scoring - 'branding' where id = 'mission-day'`
    );
    await expect(set(LEAD, null)).rejects.toThrow(/no branding/);
    expect(await pack(TEACHER)).toBeNull();
  });
});

describe('how certificates print (EV-25, migration 0111)', () => {
  let learner: string;
  beforeEach(async () => {
    ({ id: learner } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Ant', 'robot', 5)
         returning id`
      )
    ));
  });
  const design = async (certificates: unknown) => {
    await t.owner(
      `update public.event_templates set scoring = scoring - 'certificates' || $1::jsonb
        where id = 'mission-day'`,
      [JSON.stringify(certificates === undefined ? {} : { certificates })]
    );
    await t.owner(`delete from public.competition_awards where competition_id = $1`, [comp]);
    const { id: award } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_awards (competition_id, learner_id, place, bracket)
         values ($1, $2, 1, '4-6') returning id`,
        [comp, learner]
      )
    );
    return (
      await one(
        t.service<{ d: Record<string, unknown> }>(
          `select public.competition_certificate_design($1) as d`,
          [award]
        )
      )
    ).d;
  };

  it('keeps our design and every kind when the template says nothing', async () => {
    expect(await design(undefined)).toEqual({
      design: 'ours',
      taking_part: true,
      places: true,
      awards: true,
      branding: null
    });
  });

  it('gives the pack with the pack’s design, and only the kinds the template prints', async () => {
    await set(LEAD, '#00594f');
    expect(
      await design({ design: 'branding', taking_part: false, places: true, awards: false })
    ).toEqual({
      design: 'branding',
      taking_part: false,
      places: true,
      awards: false,
      branding: {
        organiser: 'Sunrise Primary',
        organiser_logo: PNG,
        outside_name: 'Robotics for Good',
        outside_logo: null,
        colour: '#00594f',
        runs_on: true
      }
    });
  });

  it('falls back to our design when the pack is not on certificates, and says when they are off', async () => {
    await t.owner(
      `update public.event_templates
          set scoring = jsonb_set(scoring, '{branding,on}', '["event_page"]')
        where id = 'mission-day'`
    );
    expect((await design({ design: 'branding' }))['design']).toBe('ours');
    expect((await design({ design: 'off' }))['design']).toBe('off');
  });

  it('is for the certificate service only', async () => {
    await expect(
      t.as(LEAD, `select public.competition_certificate_design(gen_random_uuid())`)
    ).rejects.toThrow(/permission denied/);
  });
});

describe('the branding sub-switch (MOD-g4as, migration 0508)', () => {
  const off = (level: 'platform' | 'organisation') =>
    t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       select 'competitions.branding', $1,
              case when $1 = 'organisation' then c.organisation_id end, false,
              'Testing the branding switch'
         from public.competitions c where c.id = $2`,
      [level, comp]
    );

  it('shows the event as ours while off, keeps the pack, and shows it again once on', async () => {
    await set(LEAD, '#00594f');
    await off('platform');
    expect(await pack(TEACHER)).toBeNull();
    expect(await pack(LEAD)).toBeNull();
    await expect(set(LEAD, '#00594f')).rejects.toThrow(/switched off/);
    await t.owner(`delete from public.module_sub_values where sub = 'competitions.branding'`);
    expect(await pack(LEAD)).toMatchObject({ outside_name: 'Robotics for Good', can_edit: true });
  });

  it("is read for the event's organiser", async () => {
    await set(LEAD, '#00594f');
    await off('organisation');
    expect(await pack(TEACHER)).toBeNull();
    await expect(set(LEAD, null)).rejects.toThrow(/switched off/);
  });

  it('prints certificates in our design while off', async () => {
    await set(LEAD, '#00594f');
    await t.owner(
      `update public.event_templates set scoring = scoring || '{"certificates":{"design":"branding"}}'
        where id = 'mission-day'`
    );
    const { id: learner } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Bee', 'robot', 5)
         returning id`
      )
    );
    const { id: award } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_awards (competition_id, learner_id, place, bracket)
         values ($1, $2, 1, '4-6') returning id`,
        [comp, learner]
      )
    );
    const design = async () =>
      (
        await one(
          t.service<{ d: { design: string; branding: unknown } }>(
            `select public.competition_certificate_design($1) as d`,
            [award]
          )
        )
      ).d;
    expect((await design()).design).toBe('branding');
    await off('platform');
    expect(await design()).toMatchObject({ design: 'ours', branding: null });
  });
});
