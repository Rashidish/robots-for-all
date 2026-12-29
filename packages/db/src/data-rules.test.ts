// Resilience and security RS-17 (docs/specs/resilience-security.md; RS-b1): the data rules for
// the whole database, checked on every table and function, so a new migration can't quietly open
// one. Each feature's own tests check its rules in detail (who can and can't read and write);
// these check that nothing escapes them:
//   1. every table has row-level security on;
//   2. nobody writes a table directly: every change goes through a checked function;
//   3. every table a signed-in person may read has a rule saying which rows;
//   4. every function that runs with the owner's rights fixes its search path;
//   5. signed out, only the module register's three tables can be read, and only the functions
//      listed below can be called; each, called with nothing, gives nothing back or refuses;
//   6. a signed-in stranger sees no row of anyone else's in any table.
import { beforeAll, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

/** The published module register (MOD-a, migration 0178): public on purpose. */
const ANON_TABLES = ['module_limits', 'module_subs', 'modules'];

/**
 * Functions that run with the owner's rights and that a signed-out visitor may call: public
 * reads (certificates, the library, competitions, the newsletter, the kit list), one-time links,
 * counters, and checks used by the row-level rules. The rest refuse inside unless the caller is
 * signed in. Adding one here is a decision: say in the PR why a stranger may call it.
 */
const ANON_FUNCTIONS = [
  'accept_staff_invitation',
  // AI-h1: whether the camera trainer is open, so the page can say "sign in" (migration 0321).
  'ai_camera_check',
  // AI-g1: whether the sound trainer is open, so the page can say "sign in" (migration 0318).
  'ai_sound_check',
  'add_staff',
  'assign_programme',
  'board_month_code',
  'build_together_on',
  'check_record',
  'children_voice_notice',
  'children_voice_on',
  'competition_bracket',
  'competition_branding_of',
  'competition_display',
  'competition_event_results',
  'competition_gallery_public',
  'competition_leaderboard',
  'competition_running',
  'competition_sponsor',
  'competitions_list',
  'confirm_enrolment',
  'count_ai_models',
  'count_boards',
  'count_competition_view',
  'cancel_ticket_order',
  'event_impact_public',
  // EV-FO-a: whether an event can be followed, and its stream link, for anyone who can see it
  // (the Follow page and the event cards; migration 0356).
  'event_follow',
  'events_with_follow',
  // EV-FO-b1: one anonymous opening of the Follow page, like the other view counters (0357).
  'count_event_follow',
  'event_now_next',
  'event_programme',
  'event_sponsor_packages',
  'event_tickets',
  // EV-VA-a: the event's voice call-out settings, for a signed-out big screen (0459).
  'event_voice',
  'events_with_exhibition',
  'events_with_impact',
  'events_with_programme',
  'events_with_sponsor_packages',
  'event_hosts',
  'my_waitlist_place',
  'ticket_order_by_link',
  // EV-i4a: a refund or transfer by the order's link, and a transferred ticket's link.
  'request_ticket_refund',
  'ticket_transfer_view',
  'transfer_ticket',
  'count_guide_events',
  // Staff kit SK-1 (migration 0570): a staff Hello page's visits, totals only, and what one page
  // needs to show (a leaver's page only the first name).
  'count_staff_page_view',
  'staff_page',
  // IR-8a: devices, lesson and tool use and learning actions, counted from signed-out phones.
  'count_use',
  'count_home_view',
  'count_prints',
  'count_voice_plays',
  'create_class',
  'create_staff_invitation',
  'current_learner',
  'delete_learner',
  'district_decide',
  'district_view',
  'end_class',
  'exhibition',
  'face_blur_on',
  'formal_active',
  'foundation_brand',
  'foundation_exit_by_token',
  'has_certificate_name',
  // EV-SF-f: an event's judging times, like the exhibition (0441).
  'hall_closures',
  'has_consent',
  'has_role',
  'is_admin',
  'is_class_staff',
  'is_guardian',
  'is_org_staff',
  'is_principal',
  'is_smt',
  'keep_foundation_exit_by_token',
  'legal_switch_on',
  'library_boards',
  'library_public_list',
  'library_public_project',
  'library_public_words',
  'library_reactions_of',
  'link_child',
  'link_moderation_mark',
  'link_sign_moderation',
  'live_cam_claim',
  'moderation_pack',
  'module_on',
  'module_stopped_by',
  'newsletter_archive',
  'newsletter_confirm',
  // NL-f: STEM Brief flipbook opens and PDF downloads, anonymous counters (migration 0380).
  'newsletter_flipbook_count',
  'newsletter_resend',
  'newsletter_stop_alerts',
  'newsletter_subscribe',
  'newsletter_subscribe_whatsapp',
  'newsletter_unsubscribe',
  // OD-a1: why the open designs library is closed here (switches, paying partners; 0485).
  'open_designs_stopped',
  // AP-b6a: an evaluation pass's private link; nothing for a wrong secret (migration 0408).
  'open_evaluation_pass',
  'open_kit_requests',
  'organisation_staff_list',
  'prizes_for',
  'record_taught',
  'register_organisation',
  'remove_foundation_programme',
  'remove_from_class',
  'remove_staff',
  'rename_learner',
  'reset_learner_pin',
  'revoke_badge',
  'revoke_staff_invitation',
  'save_foundation_programme',
  'sees_submission',
  'set_programme_lessons',
  'shared_parent_badge',
  'staff_sees_learner',
  'store_kits',
  // FP-1: the foundation page's enquiry form, open to signed-out visitors (migration 0315).
  'submit_partner_enquiry',
  // PILOT-1: the Be a 2027 pilot form, while its legal switch is on (migration 0428).
  'submit_pilot_interest',
  // EV-SF-e: an event's table plan, like the exhibition (0440).
  'table_plan',
  'touch_adult',
  'tryit_round_challenges',
  'unassign_programme',
  'verify_certificate',
  'verify_organisation',
  'withdraw_consent'
];

/** Tables every signed-in person may read in full, set by us with no personal data in them: the
 * published event templates organisers choose from (EV-b, migration 0105). */
const SIGNED_IN_TABLES = ['event_templates'];
/** Tables holding a row of the stranger's own, by the column that names its owner. */
const OWN: Record<string, string> = { adults: 'user_id' };

const STRANGER = '00000000-0000-4000-8000-0000000000e1';
const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const PARENT = '00000000-0000-4000-8000-000000000036';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

beforeAll(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  // Someone else's data: an organisation with a centre, a class and an enrolled child.
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  const org = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
           null, 'NPO-987-654', true) as id`,
        [],
        { mfa: true }
      )
    )
  ).id;
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date - 30, 'v1.0', current_date - 30, null)`,
    [org]
  );
  const centre = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_foundation_centre($1, null, 'Soweto Centre', 'Gauteng', 'township') as id`,
        [org],
        { mfa: true }
      )
    )
  ).id;
  const cls = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
        [centre],
        { mfa: true }
      )
    )
  ).id;
  const { enrol_token } = await one(
    t.owner<{ enrol_token: string }>(`select enrol_token from public.classes where id = $1`, [cls])
  );
  await t.as(
    PARENT,
    `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female')`,
    [enrol_token]
  );
}, 120_000);

const tables = () =>
  t.owner<{ name: string; rls: boolean }>(
    `select c.relname as name, c.relrowsecurity as rls from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`
  );
const grants = (role: string) =>
  t.owner<{ name: string; privilege: string }>(
    `select table_name as name, privilege_type as privilege
       from information_schema.role_table_grants
      where table_schema = 'public' and grantee = $1 order by 1, 2`,
    [role]
  );

describe('the data rules for every table and function (RS-17)', () => {
  it('has row-level security on every table', async () => {
    const all = await tables();
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter((x) => !x.rls).map((x) => x.name)).toEqual([]);
  });

  it('lets nobody write a table directly', async () => {
    for (const role of ['anon', 'authenticated']) {
      const writes = (await grants(role)).filter((g) => g.privilege !== 'SELECT');
      expect(writes, role).toEqual([]);
    }
  });

  it('has a rule for which rows on every table a signed-in person may read', async () => {
    const missing = await t.owner<{ name: string }>(
      `select distinct g.table_name as name from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.grantee = 'authenticated'
          and g.privilege_type = 'SELECT'
          and exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                       where n.nspname = 'public' and c.relname = g.table_name
                         and c.relkind in ('r', 'p'))
          and not exists (select 1 from pg_policies p
                           where p.schemaname = 'public' and p.tablename = g.table_name
                             and p.cmd in ('SELECT', 'ALL'))`
    );
    expect(missing).toEqual([]);
  });

  it("fixes the search path of every function that runs with the owner's rights", async () => {
    const loose = await t.owner<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c
                           where c like 'search_path=%')`
    );
    expect(loose).toEqual([]);
  });

  it('lets a signed-out visitor read only the module register', async () => {
    expect([...new Set((await grants('anon')).map((g) => g.name))]).toEqual(ANON_TABLES);
    for (const g of await grants('anon')) expect(g.privilege).toBe('SELECT');
  });

  it('lets a signed-out visitor call only the listed functions, and gives nothing for nothing', async () => {
    const fns = await t.owner<{ name: string; types: string[] }>(
      `select p.proname as name,
              array(select format_type(x, null) from unnest(p.proargtypes::oid[]) x) as types
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
          and has_function_privilege('anon', p.oid, 'EXECUTE')
        order by 1`
    );
    expect([...new Set(fns.map((f) => f.name))]).toEqual([...ANON_FUNCTIONS].sort());
    // Called with no arguments, each refuses or returns nothing (no row, null, false, 0 or {}),
    // apart from the public switches that say whether a feature is on (and the children's voice
    // consent notice, public wording; BT-C, migration 0259).
    const SWITCHES = new Set([
      'ai_camera_check',
      'ai_sound_check',
      'children_voice_notice',
      'children_voice_on',
      'face_blur_on',
      'module_stopped_by',
      'open_designs_stopped'
    ]);
    const empty = (v: unknown) =>
      v === null ||
      v === false ||
      v === 0 ||
      (typeof v === 'object' && Object.keys(v).length === 0);
    for (const f of fns) {
      const args = f.types.map((ty) => `null::${ty}`).join(', ');
      let rows: Record<string, unknown>[];
      try {
        rows = await t.anon(`select * from public.${f.name}(${args})`);
      } catch {
        continue;
      }
      if (SWITCHES.has(f.name)) continue;
      for (const row of rows)
        for (const v of Object.values(row)) expect(empty(v), f.name).toBe(true);
    }
  });

  it("shows a signed-in stranger no row of anyone else's in any table", async () => {
    const readable = [
      ...new Set(
        (await grants('authenticated')).filter((g) => g.privilege === 'SELECT').map((g) => g.name)
      )
    ].filter((n) => !SIGNED_IN_TABLES.includes(n) && !ANON_TABLES.includes(n));
    expect(readable.length).toBeGreaterThan(5);
    const seen: string[] = [];
    for (const name of readable) {
      const own = OWN[name];
      const [row] = await t.as<{ n: number }>(
        STRANGER,
        `select count(*)::int as n from public.${name}` +
          (own ? ` where ${own} is distinct from public.current_adult()` : '')
      );
      const [all] = await t.owner<{ n: number }>(`select count(*)::int as n from public.${name}`);
      if ((row?.n ?? 0) > 0) seen.push(`${name}: ${String(row?.n)} of ${String(all?.n)}`);
    }
    expect(seen).toEqual([]);
  });
});
