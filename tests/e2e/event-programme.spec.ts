// Event builder EV-58 (EV-k2a; migration 0294): an event's programme and stream link. Signed out,
// anyone who can see the event reads the agenda by day; the organiser adds a session and a room
// and sets the stream link. The database checks every change (packages/db event-programme tests).
// EV-k2b (migration 0295): a ticket holder books a seat, and the big screen shows Now and next.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';

function mock(page: Page, canEdit: boolean, extra: (fn: string) => unknown = () => null) {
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
              },
              {
                id: 's3',
                title: 'Robot clinic',
                about: null,
                starts_at: '2027-03-07T10:00:00Z',
                ends_at: '2027-03-07T11:00:00Z',
                room_id: null,
                room: null,
                own_capacity: 2,
                capacity: 2,
                booked: 1,
                speakers: []
              }
            ]
          }
        : fn === 'save_event_session' || fn === 'save_event_room'
          ? 'new-id'
          : extra(fn);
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
  const sunday = page.getByRole('region', { name: /^Sunday/ });
  await expect(sunday.getByTestId('seats')).toContainText('Seats: 2 · Still free: 1');
  await expect(sunday.getByText('Sign in with the account your tickets are on')).toBeVisible();
  expect(calls.map((c) => c.fn)).toContain('event_programme');
  await check(page);
});

test('the organiser adds a session and a room and sets the stream link', async ({ page }) => {
  await signIn(page);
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

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

test('a ticket holder books a seat, one per ticket', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, false, (fn) =>
    fn === 'my_session_bookings'
      ? { passes: [{ pass: 'p1', ticket: 'Spectator' }], bookings: [] }
      : null
  );
  await page.goto(`/competitions/programme/?c=${ID}`);
  const book = page
    .getByRole('region', { name: /^Sunday/ })
    .getByRole('button', { name: 'Book a seat (Spectator)' });
  await expect(book).toBeVisible();
  await check(page);
  await book.click();
  await expect(page.getByText('Seat booked.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'book_event_session')?.body).toEqual({
    p_session: 's3',
    p_pass: 'p1'
  });
});

test('the big screen shows Now and next from the programme', async ({ page }) => {
  const start = Date.parse('2027-03-06T08:10:00Z');
  await page.clock.install({ time: start });
  const at = (min: number) => new Date(start + min * 60_000).toISOString();
  await page.route('**/db/**', async (route: Route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) => route.fulfill({ json: body });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Day',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: false,
        slots: []
      });
    if (fn === 'competition_leaderboard') return reply([]);
    if (fn === 'event_now_next')
      return reply([
        { id: 'a', title: 'Opening', room: 'Main hall', starts_at: at(-10), ends_at: at(20) },
        { id: 'b', title: 'Robot clinic', room: null, starts_at: at(30), ends_at: at(60) }
      ]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Day' })).toBeVisible();
  await page.clock.fastForward(15_000);
  const box = page.getByTestId('screen-programme');
  await expect(box.getByRole('region', { name: 'On now' })).toContainText('Opening · Main hall');
  await expect(box.getByRole('region', { name: 'Next' })).toContainText(
    '10:40–11:10 · Robot clinic'
  );
});

test('the organiser makes interview slots and the public viewing in one go (EV-93)', async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page, true, (fn) => (fn === 'make_event_slots' ? 7 : null));
  await page.goto(`/competitions/programme/?c=${ID}`);
  const form = page.getByRole('form', { name: 'Slots in one go' });
  await expect(form).toBeVisible();
  await expect(form.getByLabel('What each slot is (a number is added)')).toHaveValue('Interview');
  await expect(form.getByLabel('Minutes per slot')).toHaveValue('10');
  await expect(form.getByLabel('Seats per slot')).toHaveValue('1');

  await form.getByLabel('Day of the slots').fill('2027-03-06');
  await form.getByLabel('First slot starts').fill('09:00');
  await form.getByLabel('Last slot ends by').fill('10:00');
  await expect(form.getByTestId('slots-fit')).toHaveText('Slots that fit: 6');
  await form.getByRole('combobox', { name: "Slots' room" }).selectOption({ label: 'Main hall' });
  await form.getByRole('button', { name: 'Make the slots' }).click();
  await expect(form.getByText('Choose when the viewing starts and ends.')).toBeVisible();
  expect(calls.some((c) => c.fn === 'make_event_slots')).toBe(false);
  await check(page);

  await form.getByLabel('Viewing starts').fill('12:00');
  await form.getByLabel('Viewing ends').fill('14:00');
  await form.getByRole('button', { name: 'Make the slots' }).click();
  await expect(page.getByText('Slots made.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'make_event_slots')?.body).toEqual({
    p_comp: ID,
    p: {
      title: 'Interview',
      starts_at: '2027-03-06T09:00:00+02:00',
      ends_at: '2027-03-06T10:00:00+02:00',
      minutes: 10,
      gap: 0,
      seats: 1,
      room: 'r1',
      viewing: {
        title: 'Public viewing',
        starts_at: '2027-03-06T12:00:00+02:00',
        ends_at: '2027-03-06T14:00:00+02:00',
        room: null
      }
    }
  });
});
