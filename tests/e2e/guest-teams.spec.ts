// Event builder EV-c (docs/specs/event-builder.md EV-10 to EV-12): a coach opens the organiser's
// registration link, registers a guest team with exactly the fields the event asks (names go to
// the certificate service, never to /db/), and records a parent's consent for a child. The drafts
// preview shows the page; live, the accounts and guest_teams switches decide, and the server
// checks the guest_teams legal switch. /db/ and /cert/ are faked here; the database rules are
// tested in packages/db (guest-teams) and the encryption in apps/cert (guests).
import { expect, test } from './fixtures';

const CODE = 'ABCDEFGH23';
const EVENT = {
  id: '77777777-7777-4777-8777-777777777777',
  name: 'Robot Games 2027',
  closes_at: '2027-06-30T17:00:00Z',
  event_year: 2027,
  settings: {
    registration: {
      platform_teams: false,
      guest_teams: true,
      team_min: 2,
      team_max: 3,
      fields: ['team_name', 'member_names', 'birth_year', 'province', 'coach_name', 'coach_email'],
      coach_min_age: 18,
      deadline_days: 0,
      max_teams: 40,
      approval: true
    },
    categories: {
      by: 'birth_year',
      ranges: [
        { id: 'junior', from: 2013, to: 2016 },
        { id: 'senior', from: 2008, to: 2012 }
      ]
    },
    consents: { kinds: ['take_part', 'media_organiser'], wording_version: 1 }
  },
  teams: 3,
  max_teams: 40
};
const TEAM = '88888888-8888-4888-8888-888888888888';

test('a coach registers a guest team and records a parent’s consent', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const sent: Record<string, unknown>[] = [];
  const dbBodies: string[] = [];
  const consents: unknown[] = [];
  const accepted: unknown[] = [];
  let registered = false;
  await page.route('**/cert/guest-team', async (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    registered = true;
    await route.fulfill({ status: 200, contentType: 'application/json', body: `{"id":"${TEAM}"}` });
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    dbBodies.push(route.request().postData() ?? '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'guest_event') return reply([EVENT]);
    // Event terms (EV-f part 3d): a published version and the organiser's extra terms.
    if (fn === 'event_terms_for')
      return reply({
        version: 3,
        body: 'Teams play fairly and follow the referees.',
        extra: 'Photos may be shared by the outside body.',
        extra_version: 1,
        accepted: registered
      });
    if (fn === 'accept_event_terms') {
      accepted.push(route.request().postDataJSON());
      return reply(null);
    }
    if (fn === 'my_guest_teams')
      return reply(
        registered
          ? [
              {
                id: TEAM,
                competition_id: EVENT.id,
                competition: EVENT.name,
                name: 'Bolt Rhinos',
                category: 'junior',
                status: 'waiting',
                refused_reason: null,
                members: 2,
                consents_missing: 4 - consents.length,
                delete_after: '2028-06-30'
              }
            ]
          : []
      );
    if (fn === 'guest_team_members')
      return reply([
        {
          id: 'm1',
          seat: 1,
          birth_year: 2013,
          child: true,
          consents: consents.length > 0 ? ['take_part'] : [],
          needed: ['take_part', 'media_organiser']
        },
        {
          id: 'm2',
          seat: 2,
          birth_year: 2014,
          child: true,
          consents: [],
          needed: ['take_part', 'media_organiser']
        }
      ]);
    if (fn === 'record_guest_consent') {
      consents.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply([]);
  });

  await page.goto(`/events/register/#${CODE}`);
  await expect(page.getByRole('heading', { name: 'Robot Games 2027' })).toBeVisible();
  await expect(page.getByText('Junior: 2013–2016')).toBeVisible();
  // Only the fields this event asks: no school or robot name.
  await expect(page.getByLabel('School or club')).toHaveCount(0);
  await expect(page.getByLabel("Robot's name")).toHaveCount(0);

  await page.getByLabel('Team name').fill('Bolt Rhinos');
  await page.getByLabel('Province').selectOption('GP');
  await page.getByLabel("Coach's full name").fill('Thandi Mokoena');
  const names = page.getByLabel("Member's full name");
  const years = page.getByLabel('Year of birth');
  await names.nth(0).fill('Sipho Dlamini');
  await years.nth(0).fill('2013');
  await names.nth(1).fill('Ayesha Patel');
  await years.nth(1).fill('2014');
  // Gender is always asked, female or male (EV-f part 3).
  await page.getByLabel('Male', { exact: true }).nth(0).check();
  await page.getByLabel('Female', { exact: true }).nth(1).check();
  const button = page.getByRole('button', { name: 'Register the team' });
  await expect(button).toBeDisabled();
  await page.getByLabel("I am the team's coach and I am 18 or older.").check();
  await expect(page.getByText('Teams play fairly and follow the referees.')).toBeVisible();
  await expect(page.getByText('Photos may be shared by the outside body.')).toBeVisible();
  await page.getByLabel('I have read these terms and accept them for the team I register.').check();
  await button.click();
  await expect(page.getByRole('status')).toContainText('The team is registered');

  expect(accepted).toEqual([{ p_id: EVENT.id, p_version: 3, p_extra: 1 }]);
  expect(sent).toEqual([
    {
      code: CODE,
      adult: true,
      team: { name: 'Bolt Rhinos', province: 'GP' },
      coach_name: 'Thandi Mokoena',
      members: [
        { name: 'Sipho Dlamini', birth_year: 2013, gender: 'male' },
        { name: 'Ayesha Patel', birth_year: 2014, gender: 'female' }
      ]
    }
  ]);
  // Names never go to the database directly, and the form is emptied once sent.
  expect(dbBodies.join(' ')).not.toContain('Sipho');
  await expect(page.getByLabel('Team name')).toHaveValue('');

  await page.getByRole('button', { name: 'Record consents' }).click();
  await expect(page.getByText('a parent consents').first()).toBeVisible();
  await page.getByRole('button', { name: 'Takes part in the event' }).first().click();
  await expect
    .poll(() => consents)
    .toEqual([{ p_member: 'm1', p_kind: 'take_part', p_given_by: 'parent' }]);
});
