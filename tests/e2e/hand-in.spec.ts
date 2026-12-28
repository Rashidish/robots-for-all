// Handing in a lesson's work (submissions SUB-1b, spec §4.1): the program opened from the lesson
// keeps its versions and run check; Hand in in the editor leads to the hand-in screen; work saved
// offline is sent with the learner's own session when back online: text to the database, the
// program to the files service. /db/ and /files/ are faked.
import { expect, test, openMore, runProgram } from './fixtures';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'learner.token.sig';

test('a learner hands in their program and notes offline; sent when back online', async ({
  page,
  context
}) => {
  const sent: { url: string; auth: string | null; body: string; upload?: string }[] = [];
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const req = route.request();
    sent.push({
      url: new URL(req.url()).pathname,
      auth: req.headers()['authorization'] ?? null,
      body: req.postData() ?? ''
    });
    const body = req.url().endsWith('/my_storage')
      ? [{ used_bytes: 1048576, limit_bytes: 52428800, warn: false, full_now: false }]
      : 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/files/upload', async (route) => {
    const req = route.request();
    sent.push({
      url: '/files/upload',
      auth: req.headers()['authorization'] ?? null,
      body: req.postData() ?? '',
      upload: req.headers()['x-rfa-upload'] ?? ''
    });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });

  // A learner signed in on this phone (as /class/ leaves it).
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
            nickname: 'Thandi R',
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

  await page.goto('/lessons/p2-display-01/');
  await expect(page.getByRole('link', { name: 'Hand in your work' })).toBeVisible();
  await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
  await runProgram(page);
  await expect(
    page.frameLocator('iframe[title="On-screen micro:bit"]').locator('#ButtonA')
  ).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(4000); // the run check: 3 s without an error
  await (await openMore(page)).getByRole('button', { name: 'Hand in' }).click();

  await expect(page).toHaveURL(/\/lessons\/p2-display-01\/hand-in\/$/);
  await expect(page.getByText('Handing in as Thandi R')).toBeVisible();
  await expect(page.getByText(/runs ✔/)).toBeVisible();
  await expect(page.getByText('Storage used: 1 MB of 50 MB')).toBeVisible();

  await context.setOffline(true);
  await page.getByLabel('What did you make?').fill('My name is Thandi and it blinks');
  await expect(
    page.getByText('This looks like it has a name in it.', { exact: false })
  ).toBeVisible();
  await page.getByLabel('What did you make?').fill('A heart that blinks forever');
  await page.getByLabel(/The code on your answer sheet/).fill('hello');
  await expect(page.getByRole('button', { name: 'Hand in' })).toBeDisabled();
  await page.getByLabel(/The code on your answer sheet/).fill('');
  await (await openMore(page)).getByRole('button', { name: 'Hand in' }).click();
  await expect(page.getByText('Saved on this phone.', { exact: false })).toBeVisible();
  await expect(page.getByText('1 waiting to be sent')).toBeVisible();
  // Nothing handed in while offline.
  expect(sent.filter((x) => x.url.endsWith('/hand_in') || x.url === '/files/upload')).toEqual([]);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Handed in.')).toBeVisible({ timeout: 10_000 });
  const handIn = sent.find((s) => s.url.endsWith('/rpc/hand_in'));
  expect(handIn?.auth).toBe(`Bearer ${TOKEN}`);
  expect(JSON.parse(handIn?.body ?? '{}')).toMatchObject({
    p_lesson: 'p2-display-01',
    p_files: 1,
    p_items: [{ type: 'notes', prompt: 'made', body: 'A heart that blinks forever' }]
  });
  const file = sent.find((s) => s.url === '/files/upload');
  expect(file?.auth).toBe(`Bearer ${TOKEN}`);
  expect(JSON.parse(file?.upload ?? '{}')).toMatchObject({
    type: 'code',
    position: 8,
    meta: { runs: true, source: 'editor' }
  });
  const code = JSON.parse(file?.body ?? '{}') as { lesson: string; history: unknown[] };
  expect(code.lesson).toBe('p2-display-01');
  expect(code.history.length).toBeGreaterThanOrEqual(1);
  expect(code).not.toHaveProperty('nickname');

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a learner hands in the circuit from a lab lesson (electronics lab EL-d3, EL-e2)', async ({
  page
}) => {
  const uploads: { auth: string | null; body: string; upload: string }[] = [];
  let handIn = '';
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const req = route.request();
    if (req.url().endsWith('/hand_in')) handIn = req.postData() ?? '';
    const body = req.url().endsWith('/my_storage')
      ? [{ used_bytes: 0, limit_bytes: 52428800, warn: false, full_now: false }]
      : 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/files/upload', async (route) => {
    const req = route.request();
    uploads.push({
      auth: req.headers()['authorization'] ?? null,
      body: req.postData() ?? '',
      upload: req.headers()['x-rfa-upload'] ?? ''
    });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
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
            nickname: 'Thandi R',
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

  // The learner works on the lesson's lab: one wire out, so the circuit is kept on the phone.
  await page.goto('/lessons/p2-lab-01/');
  const section = page.getByRole('region', { name: 'Try it in the lab' });
  await section.getByRole('button', { name: 'Open the lab here' }).click();
  await section
    .getByRole('list')
    .getByRole('button', { name: /^wire from \+t6/ })
    .click();
  await section.getByRole('button', { name: 'Remove' }).click();
  await expect(section).not.toContainText('Too much current');

  // The lab's last serial log stays on the phone (EL-29); the learner may add it (EL-i3c).
  const csv = 'Seconds,Line,1\n0.5,light:42,42\n';
  await page.evaluate((log) => localStorage.setItem('rfa-lab-serial', log), csv);

  await page.getByRole('link', { name: 'Hand in your work' }).click();
  await expect(page).toHaveURL(/\/lessons\/p2-lab-01\/hand-in\/$/);
  await expect(page.getByLabel('Circuit to hand in')).toHaveValue('lesson');
  await expect(page.getByText(/2 parts\. Only the parts and wires are handed in/)).toBeVisible();
  // Needed, so there is no "No circuit" to choose.
  await expect(page.getByRole('option', { name: 'No circuit' })).toHaveCount(0);
  const serial = page.getByLabel('Add the last serial log too (what the program printed)');
  await expect(serial).not.toBeChecked();
  await serial.check();
  await (await openMore(page)).getByRole('button', { name: 'Hand in' }).click();
  await expect(page.getByText('Handed in.')).toBeVisible({ timeout: 10_000 });

  expect(JSON.parse(handIn || '{}')).toMatchObject({ p_lesson: 'p2-lab-01', p_files: 2 });
  expect(uploads).toHaveLength(2);
  expect(uploads[0]?.auth).toBe(`Bearer ${TOKEN}`);
  const at = (position: number) =>
    uploads.find((u) => (JSON.parse(u.upload) as { position: number }).position === position);
  expect(JSON.parse(at(14)?.upload ?? '{}')).toMatchObject({ type: 'file', position: 14 });
  expect(JSON.parse(at(18)?.upload ?? '{}')).toMatchObject({ type: 'file', position: 18 });
  expect(JSON.parse(at(18)?.body ?? '{}')).toEqual({
    format: 'robot-for-all-serial',
    version: 1,
    csv
  });
  const file = JSON.parse(at(14)?.body ?? '{}') as {
    format: string;
    circuit: { parts: unknown[]; wires: unknown[] };
  };
  expect(file.format).toBe('robot-for-all-circuit');
  expect(file.circuit.parts).toHaveLength(2);
  expect(file.circuit.wires).toHaveLength(1);
  expect(file).not.toHaveProperty('name');
});

test('a learner hands in a lab snapshot: the circuit and its three pictures (electronics lab EL-31)', async ({
  page
}) => {
  const uploads: { auth: string | null; body: string; upload: string }[] = [];
  let handIn = '';
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const req = route.request();
    if (req.url().endsWith('/hand_in')) handIn = req.postData() ?? '';
    const body = req.url().endsWith('/my_storage')
      ? [{ used_bytes: 0, limit_bytes: 52428800, warn: false, full_now: false }]
      : 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/files/upload', async (route) => {
    const req = route.request();
    uploads.push({
      auth: req.headers()['authorization'] ?? null,
      body: req.postData() ?? '',
      upload: req.headers()['x-rfa-upload'] ?? ''
    });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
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
            nickname: 'Thandi R',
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

  // The learner works on the lesson's lab: one wire out, so the circuit is kept on the phone.
  await page.goto('/lessons/p2-lab-01/');
  const section = page.getByRole('region', { name: 'Try it in the lab' });
  await section.getByRole('button', { name: 'Open the lab here' }).click();
  await section
    .getByRole('list')
    .getByRole('button', { name: /^wire from \+t6/ })
    .click();
  await section.getByRole('button', { name: 'Remove' }).click();
  await expect(section).not.toContainText('Too much current');

  await section.getByRole('button', { name: 'Snapshot', exact: true }).click();
  await expect(section.getByText('Snapshot kept on this phone')).toBeVisible();

  await page.getByRole('link', { name: 'Hand in your work' }).click();
  await expect(page).toHaveURL(/\/lessons\/p2-lab-01\/hand-in\/$/);
  const choose = page.getByLabel('Circuit to hand in');
  const snapshot = choose.getByRole('option', {
    name: /^Snapshot from .* \(with three pictures\)$/
  });
  await expect(snapshot).toHaveCount(1);
  await choose.selectOption({ label: (await snapshot.textContent()) ?? '' });
  for (const name of ['breakout', 'breadboard', 'circuit diagram'])
    await expect(page.getByRole('img', { name: `Snapshot: ${name}` })).toBeVisible();
  await (await openMore(page)).getByRole('button', { name: 'Hand in' }).click();
  await expect(page.getByText('Handed in.')).toBeVisible({ timeout: 20_000 });

  expect(JSON.parse(handIn || '{}')).toMatchObject({ p_lesson: 'p2-lab-01', p_files: 4 });
  expect(uploads).toHaveLength(4);
  const sent = uploads.map(
    (u) => JSON.parse(u.upload) as { type: string; position: number; meta: Record<string, unknown> }
  );
  expect(sent.map((u) => [u.type, u.position]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual(
    [
      ['file', 14],
      ['photo', 15],
      ['photo', 16],
      ['photo', 17]
    ]
  );
  for (const u of sent.filter((x) => x.type === 'photo')) {
    // Checked like any photo: the check may mistake a part for a face and blur it (B345), but
    // it is never skipped while the face blur switch is on.
    expect(u.meta['source']).toBe('editor');
    expect(['passed', 'blurred']).toContain(u.meta['face_check']);
    expect(String(u.meta['shot'])).toMatch(/^lab-(breakout|board|diagram)$/);
  }
  const file = JSON.parse(uploads.find((u) => u.upload.includes('"file"'))?.body ?? '{}') as {
    format: string;
    circuit: { parts: unknown[] };
  };
  expect(file.format).toBe('robot-for-all-circuit');
  expect(file.circuit.parts).toHaveLength(2);
});

test('signed out, the hand-in screen asks the learner to sign in', async ({ page }) => {
  await page.goto('/lessons/p2-display-01/hand-in/');
  await expect(page.getByText('Sign in with your class code to hand in your work.')).toBeVisible();
  // The same words as Register free to keep going (AP-a2c1), with both ways in.
  const ways = page.getByTestId('register-ways');
  await expect(ways.getByText('Register free to use this')).toBeVisible();
  await expect(ways.getByRole('link', { name: "I'm registered: sign in" })).toHaveAttribute(
    'href',
    '/class/'
  );
  await expect(ways.getByRole('link', { name: 'Register free' })).toHaveAttribute(
    'href',
    '/account/'
  );
  // Nothing wider than a 360 px phone.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
});
