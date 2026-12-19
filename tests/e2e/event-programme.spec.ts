// Event builder EV-58 (EV-k2a; migration 0294): an event's programme and stream link. Signed out,
// anyone who can see the event reads the agenda by day; the organiser adds a session and a room
// and sets the stream link. The database checks every change (packages/db event-programme tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';

function mock(page: Page, canEdit: boolean) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_programme'
        ? {
            id: ID,
            name: 'Robot Day',
            can_edit: canEdit,
            programme_on: true,
            stream_on: true,
            stream_url: 'https://stream.example.org/live',
            rooms: [{ id: 'r1', name: 'Main hall', capacity: 120 }],
            sessions: [
              {
                id: 's1',
                title: 'Opening',
                about: 'Welcome and the rules.',
                starts_at: '2027-03-06T06:00:00Z',
                ends_at: '2027-03-06T06:30:00Z',
                room_id: 'r1',
                room: 'Main hall',
                capacity: 120,
                speakers: ['Ms Dlamini']
              },
              {
                id: 's2',
                title: 'Finals',
                about: null,
                starts_at: '2027-03-07T08:00:00Z',
                ends_at: '2027-03-07T09:00:00Z',
                room_id: null,
                room: null,
                capacity: null,
                speakers: []
              }
            ]
          }
        : fn === 'save_event_session' || fn === 'save_event_room'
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

test('anyone reads the agenda by day and the stream link, signed out', async ({ page }) => {
  const calls = mock(page, false);
  await page.goto(`/competitions/programme/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Day' })).toBeVisible();
  const agendas = page.getByTestId('agenda');
  await expect(agendas).toHaveCount(2);
  await expect(agendas.first()).toContainText('08:00–08:30 Opening');
  await expect(agendas.first()).toContainText('Main hall');
  await expect(agendas.first()).toContainText('Ms Dlamini');
  await expect(page.getByRole('link', { name: 'Watch the live stream' })).toHaveAttribute(
    'href',
    'https://stream.example.org/live'
  );
  await expect(page.getByRole('button', { name: 'Save the session' })).toHaveCount(0);
  expect(calls.map((c) => c.fn)).toContain('event_programme');
  await check(page);
});

test('the organiser adds a session and a room and sets the stream link', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = mock(page, true);
  await page.goto(`/competitions/programme/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Add a session' })).toBeVisible();
  await check(page);

  // Checked on the phone first.
  await page.getByLabel('What it is').fill('Robot clinic');
  await page.getByLabel('Day', { exact: true }).fill('2027-03-06');
  await page.getByLabel('Starts', { exact: true }).fill('10:00');
  await page.getByLabel('Ends', { exact: true }).fill('09:00');
  await page.getByRole('button', { name: 'Save the session' }).click();
  await expect(page.getByText('A session ends after it starts.')).toBeVisible();
  await page.getByLabel('Ends', { exact: true }).fill('11:00');
  await page.getByRole('combobox', { name: /^Room/ }).selectOption({ label: 'Main hall' });
  await page.getByLabel('Speakers', { exact: true }).fill('Mr Naidoo, Team Rhino Rangers');
  await page.getByRole('button', { name: 'Save the session' }).click();
  await expect(page.getByText('Session saved.')).toBeVisible();
  const saved = calls.find((c) => c.fn === 'save_event_session');
  expect(saved?.body).toMatchObject({
    p_comp: ID,
    p_id: null,
    p: {
      title: 'Robot clinic',
      starts_at: '2027-03-06T10:00:00+02:00',
      ends_at: '2027-03-06T11:00:00+02:00',
      room: 'r1',
      speakers: ['Mr Naidoo', 'Team Rhino Rangers']
    }
  });

  await page.getByLabel("Room's name").fill('Lab 2');
  await page.getByRole('button', { name: 'Add the room' }).click();
  await expect(page.getByText('Room added.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_event_room')?.body).toMatchObject({ p_name: 'Lab 2' });

  await page.getByLabel('Stream address (starts with https://)').fill('http://not-secure.example');
  await page.getByRole('button', { name: 'Save the stream link' }).click();
  await expect(page.getByText("The stream's address starts with https://")).toBeVisible();
  expect(calls.some((c) => c.fn === 'set_event_stream')).toBe(false);
  await page.getByLabel('Stream address (starts with https://)').fill('https://live.example.org/x');
  await page.getByRole('button', { name: 'Save the stream link' }).click();
  await expect(page.getByText('Stream link saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_event_stream')?.body).toMatchObject({
    p_url: 'https://live.example.org/x'
  });
});
