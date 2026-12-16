// Voice VO-d2b on a 360 px phone: Listen on the weekly question in the parent's inbox. With no
// reviewed recording of the question yet, the phone's own voice reads it (a stand-in here, as
// headless browsers have no voices); a school that switched voice off hides it. /db/ is faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const QUESTION = "What did the crank do to make the rhino's head nod?";

const fakeVoice = () => {
  const said: { text: string; lang: string }[] = [];
  let speaking = false;
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      get speaking() {
        return speaking;
      },
      pending: false,
      speak(u: { text: string; lang: string; onend?: () => void }) {
        said.push({ text: u.text, lang: u.lang });
        speaking = true;
        // Talks for a while, so Stop can be pressed.
        window.setTimeout(() => {
          speaking = false;
          u.onend?.();
        }, 3000);
      },
      cancel() {
        speaking = false;
      },
      getVoices: () => []
    }
  });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    configurable: true,
    value: class {
      lang = '';
      onend: unknown = null;
      onerror: unknown = null;
      constructor(public text: string) {}
    }
  });
  (window as unknown as { said: typeof said }).said = said;
};

const fakeDb = async (page: import('@playwright/test').Page, modules: unknown[] = []) =>
  page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_modules':
        return ok(modules);
      case '/db/rest/v1/rpc/my_parent_settings':
        return ok({
          is_parent: true,
          saved: false,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        });
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          {
            id: 'm1',
            kind: 'question',
            nickname: null,
            lesson_id: 'p1-crank-01',
            body: QUESTION,
            language: 'en',
            created_at: '2027-01-16T08:00:00Z',
            reply: null,
            teacher_told: false,
            can_reply: true,
            can_tell_teacher: false
          }
        ]);
    }
    if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
    return route.fulfill({ status: 404, body: '{}' });
  });

test.describe('weekly question voice note (VO-d2b)', () => {
  test('a parent listens to the weekly question, then stops it', async ({ page }) => {
    await page.addInitScript(fakeVoice);
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await fakeDb(page);
    await page.goto('/account/');
    const inbox = page.getByRole('region', { name: 'Messages' });
    await inbox.getByRole('button', { name: /Listen/ }).click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { said: { text: string }[] }).said.at(-1))
      )
      .toEqual({ text: QUESTION, lang: 'en' });
    const stop = inbox.getByRole('button', { name: /Stop/ });
    await expect(stop).toHaveAttribute('aria-pressed', 'true');
    // No recording yet: nothing says it was made with AI.
    await expect(inbox.getByText('Voice made with AI')).toHaveCount(0);
    await stop.click();
    await expect(inbox.getByRole('button', { name: /Listen/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a parent whose school switched voice off sees no Listen (VO-11)', async ({ page }) => {
    await page.addInitScript(fakeVoice);
    await page.addInitScript((s) => {
      localStorage.setItem('rfa-session', s);
      localStorage.setItem(
        'rfa-modules:u1',
        JSON.stringify([
          {
            organisation_id: 'o1',
            organisation: 'A school',
            module: 'voice',
            stopped_by: 'organisation'
          }
        ])
      );
    }, SESSION);
    await fakeDb(page, [
      {
        organisation_id: 'o1',
        organisation: 'A school',
        module: 'voice',
        stopped_by: 'organisation'
      }
    ]);
    await page.goto('/account/');
    const inbox = page.getByRole('region', { name: 'Messages' });
    await expect(inbox.getByText(QUESTION)).toBeVisible();
    await expect(inbox.getByRole('button', { name: /Listen/ })).toHaveCount(0);
  });
});
