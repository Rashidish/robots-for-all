// Event builder EV-96 (EV-VA-c; migration 0462): Read aloud on event passes, My event and Follow.
// The phone's voice is faked so the test hears what is said; nothing is said until the button is
// tapped. A pass says its team's name only once the name has passed its check; My event and
// Follow never get a waiting name, so they say the card as shown. While reading, the voice is
// labelled as made with AI (it is not a human recording). /db/ is faked.
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';
const start = Date.parse('2027-03-06T08:00:00Z');
const at = (min: number) => new Date(start + min * 60_000).toISOString();

/** The phone's voice, faked: what it is asked to say goes into window.said. */
const fakeVoice = (page: Page) =>
  page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speaking: false,
        pending: false,
        speak: (u: { text: string }) => said.push(u.text),
        cancel: () => {},
        getVoices: () => []
      }
    });
  });
const said = (page: Page) =>
  page.evaluate(() => (window as unknown as { said: string[] }).said.join(' '));

const pass = (id: string, team: string, checked: boolean) => ({
  pass: id,
  competition: ID,
  kind: 'team',
  team: `t-${id}`,
  team_name: team,
  team_checked: checked,
  roles: null,
  secret: 'c2VjcmV0',
  title: 'Robot Race'
});

test('a pass is read aloud; a team name waiting for its check is not said', async ({ page }) => {
  await fakeVoice(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/my_event_passes')
        ? [
            pass('66666666-6666-4666-8666-666666666661', 'Bolts', true),
            pass('66666666-6666-4666-8666-666666666662', 'Rude Name', false)
          ]
        : null
    })
  );
  await page.goto('/competitions/passes/');
  const items = page.getByTestId('passes').getByRole('listitem');
  await expect(items).toHaveCount(2);
  expect(await said(page)).toBe('');
  await items.nth(0).getByRole('button', { name: 'Read aloud' }).click();
  await expect.poll(() => said(page)).toContain('Robot Race. Team pass: Bolts.');
  await items.nth(1).getByRole('button', { name: 'Read aloud' }).click();
  await expect.poll(() => said(page)).toContain('Team pass.');
  expect(await said(page)).not.toContain('Rude Name');
  const box = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(box).toBeLessThanOrEqual(360);
});

test('My event reads the next slot aloud, labelled as a voice made with AI', async ({ page }) => {
  await fakeVoice(page);
  await page.route('**/db/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    if (fn === 'my_event')
      return route.fulfill({
        json: {
          id: ID,
          name: 'Robot Day',
          venue: 'Hall A',
          day_name: null,
          on_deck: 3,
          confirmed: false,
          team: { id: 't1', name: 'Ants', category: '4-6' },
          next: { arena: 2, slot: 3, run: 1, planned: at(15), before: 0, runs_left: 2 },
          programme: false,
          slots: [],
          watch: []
        }
      });
    return route.fulfill({ json: url.pathname.includes('/rpc/') ? null : [] });
  });
  await page.goto('/class/');
  await page.evaluate(
    async ({ id, token }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Sipho',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    },
    { id: LEARNER, token: TOKEN }
  );
  await page.goto(`/competitions/my-event/?c=${ID}`);
  const card = page.getByTestId('next-slot');
  await expect(card).toContainText('Ants');
  // A slow voice, so the label shows while it reads.
  await page.evaluate(() => {
    const s = window.speechSynthesis as unknown as { speaking: boolean };
    s.speaking = true;
  });
  await card.getByRole('button', { name: 'Read aloud' }).click();
  await expect(card.getByText('Phone’s voice, made with AI')).toBeVisible();
  await expect.poll(() => said(page)).toContain('Robot Day. Ants.');
  await card.getByRole('button', { name: 'Stop reading' }).click();
});

test('Follow reads the event, now and next and the latest announcement', async ({ page }) => {
  await page.clock.install({ time: start });
  await fakeVoice(page);
  await page.route('**/db/**', async (route: Route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) => route.fulfill({ json: body });
    if (fn === 'event_follow')
      return reply({
        id: ID,
        name: 'Robot Day',
        on: true,
        stream_url: null,
        announcements: [{ id: 'a1', body: 'Table 1 starts 10 minutes late', at: at(-2) }],
        can_post: false,
        ticket: false,
        may_follow: true
      });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Day',
        venue: 'Hall B',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: false,
        slots: [
          { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Rhino Rangers' },
          { arena: 1, slot: 2, starts_at: at(1), kind: 'run', run: 1, team: null }
        ]
      });
    if (fn === 'count_event_follow') return reply(true);
    return reply(fn === 'competition_leaderboard' ? [] : null);
  });
  await page.goto(`/competitions/follow/?c=${ID}`);
  await expect(page.getByTestId('follow-tables')).toContainText('Rhino Rangers');
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await expect.poll(() => said(page)).toContain('Robot Day.');
  const words = await said(page);
  expect(words).toContain('Rhino Rangers');
  expect(words).toContain('Table 1 starts 10 minutes late');
});
