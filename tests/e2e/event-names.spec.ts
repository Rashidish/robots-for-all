// Children's names at events, EN-a (migration 0319; docs/specs/event-names.md EN-1 to EN-3): the
// organiser asks to show names with a justification, where, the name level and for how long,
// only while the legal switch is on, and sees our decision with its reason. The database checks
// every rule (packages/db event-names tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777777';

function mock(page: Page, view: { switch_on: boolean; live: boolean; request: unknown }) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let current = view;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'ask_event_names') {
      const p = body['p'] as Record<string, unknown>;
      current = {
        ...current,
        request: { id: 'r1', status: 'asked', decision_reason: null, names_until: null, ...p }
      };
    }
    const reply =
      fn === 'event_names_request'
        ? { id: ID, name: 'Club Championship', ...current }
        : fn === 'ask_event_names'
          ? 'r1'
          : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}
const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  })
);

test('with the legal switch off, the organiser cannot ask', async ({ page }) => {
  mock(page, { switch_on: false, live: false, request: null });
  await page.goto(`/competitions/names/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Club Championship' })).toBeVisible();
  await expect(page.getByTestId('names-closed')).toBeVisible();
  await expect(page.getByTestId('names-ask')).toHaveCount(0);
  await check(page);
});

test('the organiser asks with a justification and sees it waiting', async ({ page }) => {
  const calls = mock(page, { switch_on: true, live: false, request: null });
  await page.goto(`/competitions/names/?c=${ID}`);
  const form = page.getByTestId('names-ask');
  await expect(form).toBeVisible();
  await check(page);
  await form
    .getByLabel('Why names are needed')
    .fill('Prize-giving at the club championship: certificates carry first names.');
  await form.getByLabel('Certificates').check();
  await form.getByLabel('Sent to another body').check();
  await form.getByLabel('Which body the names are sent to').fill('The district robotics league');
  await form.getByLabel('First name and surname initial').check();
  await form.getByLabel('Days after the event the names show').fill('60');
  await form
    .getByLabel('Link to the rules (optional)')
    .fill('https://league.example.org/rules-2027.pdf');
  await form.getByRole('button', { name: 'Send the request' }).click();
  await expect(page.getByRole('status')).toHaveText("Sent. We'll check it and let you know.");
  expect(calls.find((c) => c.fn === 'ask_event_names')?.body).toEqual({
    p_comp: ID,
    p: {
      justification: 'Prize-giving at the club championship: certificates carry first names.',
      places: ['results', 'certificates', 'other_body'],
      name_level: 'first_initial',
      days: 60,
      other_bodies: 'The district robotics league',
      outside_sa: false,
      rules_link: 'https://league.example.org/rules-2027.pdf'
    }
  });
  const req = page.getByTestId('names-request');
  await expect(req).toContainText('Waiting for Robots For All to check it');
  await expect(
    req.getByRole('link', { name: 'https://league.example.org/rules-2027.pdf' })
  ).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  await expect(req).toContainText('The district robotics league');
  await expect(page.getByTestId('names-ask')).toHaveCount(0);
  page.once('dialog', (d) => void d.accept());
  await req.getByRole('button', { name: 'Withdraw the request' }).click();
  await expect.poll(() => calls.some((c) => c.fn === 'withdraw_event_names')).toBe(true);
});

test('an approved request shows the reason and until when names can show', async ({ page }) => {
  mock(page, {
    switch_on: true,
    live: true,
    request: {
      id: 'r1',
      status: 'approved',
      justification: 'Prize-giving at the club championship: certificates carry first names.',
      places: ['results'],
      name_level: 'first',
      days: 30,
      other_bodies: null,
      outside_sa: false,
      decision_reason: 'First names are enough for the results',
      names_until: '2027-02-01T10:00:00Z'
    }
  });
  await page.goto(`/competitions/names/?c=${ID}`);
  const req = page.getByTestId('names-request');
  await expect(req).toContainText('Approved');
  await expect(req).toContainText('only for children whose parent said Yes');
  await expect(req).toContainText('First names are enough for the results');
  await expect(req).toContainText('First name only');
  await check(page);
});

test('names sent outside South Africa wait for the lawyer’s transfer check (EN-7)', async ({
  page
}) => {
  const asked = {
    id: 'r1',
    status: 'asked',
    justification: 'Our winners go to an international final that registers first names.',
    places: ['results', 'other_body'],
    name_level: 'first',
    days: 90,
    other_bodies: 'An international robotics final',
    outside_sa: true,
    decision_reason: null,
    names_until: null,
    transfer_check: null
  };
  mock(page, { switch_on: true, live: false, request: asked });
  await page.goto(`/competitions/names/?c=${ID}`);
  const req = page.getByTestId('names-request');
  await expect(req).toContainText('An international robotics final (outside South Africa)');
  await expect(page.getByTestId('names-wait-transfer')).toContainText('lawyer');
  await check(page);
});

test('the organiser downloads the names file for the other body (EN-c2)', async ({ page }) => {
  mock(page, {
    switch_on: true,
    live: true,
    request: {
      id: 'r1',
      status: 'approved',
      justification: 'Our winners go on to the district final, which registers first names.',
      places: ['results', 'other_body'],
      name_level: 'first',
      days: 90,
      other_bodies: 'The district robotics league',
      outside_sa: false,
      decision_reason: 'District final',
      names_until: '2027-02-01T10:00:00Z',
      transfer_check: null
    }
  });
  const asked: unknown[] = [];
  await page.route('**/cert/event-names', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        bodies: 'The district robotics league',
        outside_sa: false,
        names: [{ nickname: 'Rocket', name: 'Thandi' }]
      }
    });
  });
  await page.goto(`/competitions/names/?c=${ID}`);
  const file = page.getByTestId('names-file');
  await expect(file).toContainText('The district robotics league');
  await check(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    file.getByRole('button', { name: 'Download the names file' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('names-for-other-body.csv');
  const text = await new Promise<string>((resolve, reject) => {
    void download.createReadStream().then((s) => {
      let out = '';
      s.on('data', (c: Buffer) => (out += c.toString()));
      s.on('end', () => resolve(out));
      s.on('error', reject);
    });
  });
  expect(text).toBe('Name,Nickname\r\nThandi,Rocket');
  await expect(page.getByRole('status')).toContainText('Downloaded: 1 names');
  expect(asked).toEqual([{ competition: ID, place: 'other_body' }]);
});
