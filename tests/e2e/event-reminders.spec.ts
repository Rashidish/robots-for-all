// Event builder EV-81 (EV-ME-b; migration 0394): reminders to the learner in the app only, on a
// 360 px phone. Once Me notes that the learner has an event on, any page asks for reminders and
// shows the newest as a banner (On deck, You're next) that opens My event; Me lists them in the
// learner's inbox. Signed out or with no event on, other pages ask nothing. /db/ is faked.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';
const ID = '55555555-5555-4555-8555-555555555555';
const reminder = (id: number, kind: 'on_deck' | 'next') => ({
  id,
  event: ID,
  name: 'Robot Day',
  kind,
  arena: 2,
  run: 1,
  at: new Date().toISOString()
});

function serve(page: Page, fresh: unknown[]) {
  const calls: string[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    calls.push(fn);
    const reply = (body: unknown) => route.fulfill({ json: body });
    if (fn === 'my_event_reminders') {
      expect(route.request().headers()['authorization']).toBe(`Bearer ${TOKEN}`);
      const next = fresh.splice(0);
      return reply({ on: true, new: next });
    }
    if (fn === 'my_event_notices')
      return reply([
        { ...reminder(2, 'next'), read: false },
        { ...reminder(1, 'on_deck'), read: true }
      ]);
    if (fn === 'my_events')
      return reply([
        {
          id: ID,
          name: 'Robot Day',
          venue: 'Hall A',
          on_deck: 3,
          team: 'Ants',
          next: {
            arena: 2,
            slot: 3,
            run: 1,
            planned: new Date().toISOString(),
            before: 1,
            runs_left: 1
          }
        }
      ]);
    if (url.pathname.includes('/learners')) return reply([{ grade: 5 }]);
    return reply(url.pathname.includes('/rpc/') ? null : []);
  });
  return calls;
}

async function signIn(page: Page) {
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
}

test.describe('Reminders to the learner (EV-ME-b)', () => {
  test("Me notes the event; another page shows You're next as a banner", async ({ page }) => {
    const fresh: unknown[] = [];
    const calls = serve(page, fresh);
    await signIn(page);
    await page.goto('/me/');
    const inbox = page.getByRole('region', { name: /Event messages/ });
    await expect(inbox).toContainText("Robot Day: you're next! Go to table 2 for run 1.");
    await expect(inbox).toContainText('1 new');
    await expect.poll(() => calls.includes('read_my_event_notices')).toBe(true);
    // Me heard the event is on: other pages now ask for reminders.
    await expect(page.getByTestId('next-slot')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('rfa-events-on-v1') ?? ''))
      .toContain('2222');

    fresh.push(reminder(2, 'next'));
    await page.goto('/lessons/');
    const banner = page.getByTestId('event-reminder');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Robot Day: you're next! Go to table 2 for run 1.");
    await expect(banner.getByRole('link', { name: 'Open My event' })).toHaveAttribute(
      'href',
      `/competitions/my-event/?c=${ID}`
    );
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);
    await banner.getByRole('button', { name: 'Sound off' }).click();
    await expect(banner.getByRole('button', { name: 'Sound on' })).toBeVisible();
    await banner.getByRole('button', { name: 'OK' }).click();
    await expect(banner).toBeHidden();
  });

  test('with no event noted, other pages ask nothing', async ({ page }) => {
    const calls = serve(page, [reminder(1, 'on_deck')]);
    await signIn(page);
    await page.goto('/lessons/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(500);
    expect(calls).not.toContain('my_event_reminders');
    await expect(page.getByTestId('event-reminder')).toBeHidden();
  });
});
