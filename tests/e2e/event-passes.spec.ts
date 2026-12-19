// Event builder EV-33 to EV-37 (migration 0281): a teacher shows the team pass, whose QR code
// changes; the check-in desk scans a genuine code, ticks the members present and sends the scan
// (also after being offline); a photo of an old code and a forged code are refused on the desk;
// the desk shows the self check-in code. The camera and QR reader are faked: the page reads the
// codes the test puts in front of it. The database checks every code again (packages/db tests).
import { createHmac } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const BOLTS = '44444444-4444-4444-8444-444444444444';
const PASS = '66666666-6666-4666-8666-666666666666';
const KID = '77777777-7777-4777-8777-777777777777';
const KID2 = '88888888-8888-4888-8888-888888888888';
const SECRET = Buffer.alloc(32, 9);
const secret = SECRET.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
const mac = (text: string) =>
  createHmac('sha256', SECRET).update(text).digest().subarray(0, 12).toString('base64url');
const code = (ms = Date.now()) => {
  const w = String(Math.floor(ms / 10_000));
  return `rfa-pass:${PASS}.${w}.${mac(`${PASS}.${w}`)}`;
};
const teamPass = {
  pass: PASS,
  competition: ID,
  kind: 'team',
  team: BOLTS,
  team_name: 'Bolts',
  roles: null,
  secret,
  title: 'Robot Race'
};

const signedIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

/** A camera and QR reader that read whatever the test sets as window.__qr. */
const fakeCamera = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __qr: string; BarcodeDetector: unknown };
    w.__qr = '';
    w.BarcodeDetector = class {
      detect() {
        return Promise.resolve(w.__qr ? [{ rawValue: w.__qr }] : []);
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: () => {
          const c = document.createElement('canvas');
          c.width = 32;
          c.height = 24;
          return Promise.resolve(c.captureStream());
        }
      }
    });
    HTMLMediaElement.prototype.play = () => Promise.resolve();
  });

test('a teacher shows the team pass; its code changes and holds no names', async ({ page }) => {
  await signedIn(page);
  await page.route('**/db/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(route.request().url().endsWith('/my_event_passes') ? [teamPass] : null)
    })
  );
  await page.goto('/competitions/passes/');
  await expect(page.getByRole('heading', { name: 'My event passes' })).toBeVisible();
  const item = page.getByTestId('passes').getByRole('listitem');
  await expect(item).toContainText('Team pass: Bolts');
  await item.getByRole('button', { name: 'Show pass' }).click();
  const img = page.getByRole('img', { name: 'Event pass QR code' });
  await expect(img).toBeVisible();
  const first = await img.getAttribute('src');
  expect(first).toMatch(/^data:image\/gif;base64,/);
  // Ten seconds on, the code is a different one.
  await expect.poll(() => img.getAttribute('src'), { timeout: 20_000 }).not.toBe(first);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('the desk scans a team pass, ticks who came and sends the scan', async ({ page }) => {
  await signedIn(page);
  await fakeCamera(page);
  const sent: unknown[] = [];
  let online = false;
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Robot Race',
        format: 'robot_timed',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: [],
        teams: [
          {
            id: BOLTS,
            name: 'Bolts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Amo', 'Zee'],
            checked_in: null,
            inspection: null,
            checks: null,
            reason: null
          }
        ],
        schedule: []
      });
    if (fn === 'event_pass_keys')
      return reply([
        {
          ...teamPass,
          arrived: false,
          members: [
            { id: KID, nickname: 'Amo' },
            { id: KID2, nickname: 'Zee' }
          ],
          guest_size: 0
        }
      ]);
    if (fn === 'record_pass_scans') {
      if (!online) return route.abort('internetdisconnected');
      const body = route.request().postDataJSON() as { p_scans: unknown[] };
      sent.push(...body.p_scans);
      return reply(body.p_scans.map(() => ({ ok: true, pass: PASS, flagged: false })));
    }
    if (fn === 'event_desk_key') return reply(secret);
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  const desk = page.getByTestId('pass-desk');
  await expect(desk.getByTestId('pass-keys')).toContainText('Passes on this phone: 1');
  await desk.getByRole('button', { name: 'Scan passes' }).click();

  // A photo of a code from five minutes ago, and a forged code: refused on the desk.
  await page.evaluate(
    (c) => ((window as unknown as { __qr: string }).__qr = c),
    code(Date.now() - 300_000)
  );
  await expect(desk.getByTestId('pass-result')).toContainText('too old');
  const genuine = code();
  const forged = genuine.slice(0, -1) + (genuine.endsWith('A') ? 'B' : 'A');
  await page.evaluate((c) => ((window as unknown as { __qr: string }).__qr = c), forged);
  await expect(desk.getByTestId('pass-result')).toContainText("isn't genuine");

  // The genuine code: the team's members to tick. Zee didn't come.
  await page.evaluate((c) => ((window as unknown as { __qr: string }).__qr = c), code());
  const team = desk.getByTestId('pass-team');
  await expect(team).toContainText('Bolts: tick who came');
  await team.getByRole('checkbox', { name: 'Zee' }).uncheck();
  await team.getByRole('button', { name: 'Check the team in' }).click();
  await expect(desk.getByTestId('pass-result')).toContainText('Bolts: welcome!');
  // No connection: the scan waits on the phone, then goes when the connection returns.
  await expect(desk.getByTestId('pass-queue')).toContainText('1 scans waiting to be sent');
  online = true;
  await expect(desk.getByTestId('pass-queue')).toHaveText('All scans sent.', { timeout: 10_000 });
  expect(sent).toEqual([
    expect.objectContaining({
      direction: 'in',
      present: [KID],
      code: expect.stringMatching(/^rfa-pass:/)
    })
  ]);
  // The same pass again today: the desk says so.
  await page.evaluate((c) => ((window as unknown as { __qr: string }).__qr = c), code() + ' ');
  await expect(desk.getByTestId('pass-result')).toContainText('already used today');

  // The self check-in code for the desk screen.
  await desk.getByRole('button', { name: 'Stop the camera' }).click();
  await desk.getByRole('button', { name: 'Show the self check-in code' }).click();
  await expect(desk.getByRole('img', { name: 'Self check-in QR code' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('the organiser sees attendance and shares the public page; a volunteer scans in first', async ({
  page
}) => {
  await signedIn(page);
  let unlock = false;
  let organiser = true;
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Rhino Patrol Challenge',
        format: 'robot_timed',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser,
        items: ['size'],
        teams: [],
        schedule: []
      });
    if (fn === 'event_attendance')
      return reply({
        groups: [
          { group: 'judge', passes: 2, here: 1, arrived: 1, not_yet: 1 },
          { group: 'team', passes: 6, here: 4, arrived: 5, not_yet: 1 }
        ],
        hours: [
          { hour: 8, n: 4 },
          { hour: 9, n: 2 }
        ],
        flagged: 1,
        unlock
      });
    if (fn === 'set_passes_unlock') {
      unlock = (route.request().postDataJSON() as { p_on: boolean }).p_on;
      return reply(null);
    }
    if (fn === 'my_volunteer_roles')
      return reply(organiser ? null : [{ role: 'inspector', allowed: false, trained: true }]);
    if (fn === 'my_pass_state') return reply({ unlock: true, here: false });
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  const share = page.getByTestId('event-share');
  await expect(share.getByRole('link', { name: 'Public page' })).toHaveAttribute(
    'href',
    `/competitions/?c=${ID}`
  );
  await expect(share.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=Rhino%20Patrol%20Challenge/
  );
  const attendance = page.getByTestId('attendance');
  await expect(attendance.getByRole('row', { name: /teams/ })).toContainText('4');
  await expect(attendance).toContainText('08:00 4 · 09:00 2');
  await expect(attendance.getByTestId('attend-flagged')).toContainText('1');
  await attendance.getByRole('checkbox', { name: 'The pass unlocks roles for the day' }).check();
  await expect.poll(() => unlock).toBe(true);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(axe.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // A trained inspector who hasn't scanned in yet today.
  organiser = false;
  await page.reload();
  await page.getByRole('button', { name: 'Inspection' }).click();
  await expect(page.getByTestId('role-scan-first')).toContainText(
    'Scan your event pass at the check-in desk'
  );
});
