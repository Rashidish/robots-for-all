// Event builder EV-58 (EV-k3b; migration 0297): an event's volunteer shifts. A staff member sees
// the shifts with their free places (never the others' names), takes one and sees why another
// can't be taken; the organiser sees the roster, puts a staff member on a shift and adds a shift.
// The database checks every change (packages/db event-shifts tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '66666666-6666-4666-8666-666666666666';
const later = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

function mock(page: Page, edit: boolean) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const anna = { user: 'u-anna', name: 'Anna' };
  const ben = { user: 'u-ben', name: 'Ben' };
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_shifts'
        ? {
            id: ID,
            name: 'Robot Day',
            on: true,
            can_edit: edit,
            on_staff: !edit,
            shifts: [
              {
                id: 'sh1',
                name: 'Help desk',
                place: 'Main hall',
                starts_at: later(48),
                ends_at: later(50),
                needed: 2,
                taken: 1,
                mine: !edit,
                people: edit ? [anna] : null
              },
              {
                id: 'sh2',
                name: 'Door',
                place: null,
                starts_at: later(49),
                ends_at: later(51),
                needed: 2,
                taken: 0,
                mine: false,
                people: edit ? [] : null
              },
              {
                id: 'sh3',
                name: 'Pack up',
                place: null,
                starts_at: later(54),
                ends_at: later(55),
                needed: 3,
                taken: 0,
                mine: false,
                people: edit ? [] : null
              }
            ],
            staff: edit ? [anna, ben] : []
          }
        : fn === 'save_event_shift'
          ? 'new-id'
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

test('a staff member sees free places, takes a shift and sees why another is closed', async ({
  page
}) => {
  const calls = mock(page, false);
  await page.goto(`/competitions/shifts/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Day' })).toBeVisible();
  await expect(page.getByTestId('my-shifts')).toContainText('Help desk');
  await expect(page.getByTestId('places').first()).toHaveText('People needed: 2 · Places free: 1');
  await expect(page.getByText('You have another shift at this time.')).toBeVisible();
  await expect(page.getByText('Anna')).toHaveCount(0);
  await check(page);

  await page.getByRole('button', { name: 'Take this shift (Pack up)' }).click();
  await expect(page.getByRole('status')).toHaveText('You are on the shift.');
  expect(calls.find((c) => c.fn === 'take_shift')?.body).toEqual({ p_shift: 'sh3' });
  await page.getByRole('button', { name: 'Give up this shift (Help desk)' }).click();
  expect(calls.find((c) => c.fn === 'give_up_shift')?.body).toEqual({ p_shift: 'sh1' });
});

test('the organiser sees the roster, puts staff on a shift and adds a shift', async ({ page }) => {
  const calls = mock(page, true);
  await page.goto(`/competitions/shifts/?c=${ID}`);
  await expect(page.getByRole('button', { name: 'Take off (Anna)' })).toBeVisible();
  await expect(page.getByTestId('my-shifts')).toHaveCount(0);
  // Anna is on the help desk, which overlaps the door: only Ben is offered there.
  const door = page.getByLabel('Put on this shift (Door)');
  await expect(door.locator('option')).toHaveText(['—', 'Ben']);
  await check(page);
  await door.selectOption('u-ben');
  await page.getByRole('button', { name: 'Put on', exact: true }).nth(1).click();
  await expect(page.getByRole('status')).toHaveText('Put on the shift.');
  expect(calls.find((c) => c.fn === 'set_shift_person')?.body).toEqual({
    p_shift: 'sh2',
    p_user: 'u-ben',
    p_on: true
  });

  await page.getByLabel('Job').fill('Lunch');
  await page.getByLabel('Day').fill('2027-03-06');
  await page.getByLabel('Starts').fill('12:00');
  await page.getByLabel('Ends').fill('11:00');
  await page.getByRole('button', { name: 'Save the shift' }).click();
  await expect(page.getByRole('alert')).toContainText('ends after');
  await page.getByLabel('Ends').fill('13:00');
  await page.getByLabel('People needed').fill('4');
  await page.getByRole('button', { name: 'Save the shift' }).click();
  await expect(page.getByRole('status')).toHaveText('Shift saved.');
  expect(calls.find((c) => c.fn === 'save_event_shift')?.body).toEqual({
    p_comp: ID,
    p_id: null,
    p: {
      name: 'Lunch',
      place: '',
      starts_at: '2027-03-06T12:00:00+02:00',
      ends_at: '2027-03-06T13:00:00+02:00',
      needed: 4
    }
  });
});
