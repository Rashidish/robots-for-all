// Learner sign-in on a shared phone (M5 step 5a, ADR-0013). /signin/ is faked here.
import { expect, test } from './fixtures';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test.describe('learner sign-in (M5)', () => {
  test('a Junior learner lands on the Junior home after signing in (JT-c3a)', async ({ page }) => {
    let asked = '';
    await page.route('**/signin/roster', (route) =>
      route.fulfill(
        json({ learners: [{ learner_id: LEARNER, nickname: 'Sipho', avatar: 'rocket' }] })
      )
    );
    await page.route('**/signin/pin', (route) =>
      route.fulfill(
        json({
          token: 'header.payload.sig',
          expires_at: Math.floor(Date.now() / 1000) + 86400 * 30,
          learner: { id: LEARNER, nickname: 'Sipho', avatar: 'rocket' }
        })
      )
    );
    await page.route('**/db/rest/v1/rpc/my_landing', (route) => {
      asked = route.request().headers()['authorization'] ?? '';
      return route.fulfill(json('junior'));
    });
    await page.goto('/class/');
    await page.getByLabel(/Class code/).fill('bcd fgh');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Sipho/ }).click();
    for (const n of ['Sun', 'Moon', 'Star', 'Tree'])
      await page.getByRole('button', { name: n, exact: true }).click();
    await expect(page).toHaveURL(/\/junior\/$/);
    expect(asked).toBe('Bearer header.payload.sig');
  });

  test('first time: class code, name, choose secret pictures; then “who’s using this phone?”', async ({
    page
  }) => {
    let pinSet: number[] | null = null;
    const sent: Record<string, unknown>[] = [];
    await page.route('**/signin/roster', (route) =>
      route.fulfill(
        json({ learners: [{ learner_id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }] })
      )
    );
    await page.route('**/signin/pin', async (route) => {
      const body = route.request().postDataJSON() as { pin: number[]; choose?: boolean };
      sent.push(body);
      if (!pinSet && !body.choose) return route.fulfill(json({ message: 'choose a pin' }, 409));
      if (body.choose) pinSet = body.pin;
      if (body.pin.join() !== pinSet?.join())
        return route.fulfill(json({ message: 'wrong pin' }, 401));
      return route.fulfill(
        json({
          token: 'header.payload.sig',
          expires_at: Math.floor(Date.now() / 1000) + 86400 * 30,
          learner: { id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }
        })
      );
    });

    await page.goto('/class/');
    await expect(page.locator('h1')).toHaveText('Sign in to your class');
    await page.getByLabel(/Class code/).fill('bcd fgh');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Thandi R/ }).click();

    const tapAll = async (names: string[]) => {
      for (const n of names) await page.getByRole('button', { name: n, exact: true }).click();
    };
    // First try: no PIN yet, so the learner chooses one and repeats it.
    await tapAll(['Sun', 'Moon', 'Star', 'Tree']);
    await expect(page.getByRole('status')).toContainText('First time here');
    await tapAll(['Cat', 'Fish', 'Cat', 'Apple']);
    await expect(page.getByRole('status')).toContainText('same 4 pictures');
    await tapAll(['Cat', 'Fish', 'Cat', 'Apple']);

    await expect(page).toHaveURL(/\/me\/$/);
    await expect(page.getByRole('heading', { name: /Hello, Thandi R/ })).toBeVisible();
    expect(sent.at(-1)).toEqual({
      class_code: 'BCDFGH',
      learner: LEARNER,
      pin: [5, 4, 5, 8],
      choose: true,
      // The phone's random device id (AP-c3a), the same on every call.
      device: expect.stringMatching(/^[0-9a-f]{32}$/)
    });
    expect(new Set(sent.map((b) => b['device'])).size).toBe(1);
    // The session is in IndexedDB, never in localStorage or cookies.
    expect(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie)).not.toContain(
      'header.payload.sig'
    );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);

    // Done: next time this phone offers Thandi without the PIN.
    await page.getByRole('button', { name: 'I’m done' }).click();
    await expect(page.getByRole('heading', { name: 'Who’s using this phone?' })).toBeVisible();
    await page.getByRole('button', { name: /Thandi R/ }).click();
    await expect(page.getByRole('heading', { name: /Hello, Thandi R/ })).toBeVisible();

    // Removed from the phone: gone from the list.
    await page.getByRole('button', { name: 'Remove me from this phone' }).click();
    await expect(page.getByLabel(/Class code/)).toBeVisible();
  });

  test('a wrong PIN says so; too many tries says to wait', async ({ page }) => {
    let tries = 0;
    await page.route('**/signin/roster', (route) =>
      route.fulfill(
        json({ learners: [{ learner_id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }] })
      )
    );
    await page.route('**/signin/pin', (route) =>
      route.fulfill(
        tries++ < 1 ? json({ message: 'wrong pin' }, 401) : json({ message: 'locked' }, 423)
      )
    );
    await page.goto('/class/');
    await page.getByLabel(/Class code/).fill('BCDFGH');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Thandi R/ }).click();
    for (const k of ['1', '2', '3', '4']) await page.keyboard.press(k);
    await expect(page.getByRole('status')).toHaveText('Not quite. Try again.');
    for (const k of ['1', '2', '3', '4']) await page.keyboard.press(k);
    await expect(page.getByText(/Too many tries/)).toBeVisible();
  });

  test('a wrong class code says so', async ({ page }) => {
    await page.goto('/class/');
    await page.getByLabel(/Class code/).fill('AEIOU1');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('status')).toContainText('didn’t work');
  });

  test('a class with no names to show points to the robot name and pictures (MOD-g4ak)', async ({
    page
  }) => {
    // A wrong code and a class whose names are switched off get the same answer.
    await page.route('**/signin/roster', (route) => route.fulfill(json({ learners: [] })));
    await page.goto('/class/');
    await page.getByLabel(/Class code/).fill('bcd fgh');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('status')).toContainText('No names came up');
    await page.getByRole('button', { name: 'Sign in with my robot name' }).click();
    await expect(page.getByLabel(/robot name/i).first()).toBeVisible();
  });

  test('signs in with a robot name and the pictures; the first time goes to the class code (AP-c1)', async ({
    page
  }) => {
    let hasPin = false;
    const sent: { robot_name: string; pin: number[] }[] = [];
    await page.route('**/signin/robot', (route) => {
      const body = route.request().postDataJSON() as { robot_name: string; pin: number[] };
      sent.push(body);
      if (!hasPin) return route.fulfill(json({ message: 'choose a pin with your class' }, 409));
      if (body.pin.join() !== '0,1,2,3')
        return route.fulfill(json({ message: 'wrong name or pin' }, 401));
      return route.fulfill(
        json({
          token: 'header.payload.sig',
          expires_at: Math.floor(Date.now() / 1000) + 86400 * 30,
          learner: { id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }
        })
      );
    });
    await page.route('**/db/rest/v1/rpc/my_landing', (route) => route.fulfill(json('me')));
    await page.goto('/class/');
    await page.getByRole('button', { name: 'Sign in with my robot name' }).click();
    await page.getByLabel('Your robot name').fill('Rhino 4721');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('status')).toContainText('a word, a dash and four numbers');
    await page.getByLabel('Your robot name').fill(' Rhino-4721 ');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: /Rhino-4721/ })).toBeVisible();
    const tapAll = async (names: string[]) => {
      for (const n of names) await page.getByRole('button', { name: n, exact: true }).click();
    };
    // No pictures chosen yet: back to the class code, with the reason.
    await tapAll(['Sun', 'Moon', 'Star', 'Tree']);
    await expect(page.getByRole('status')).toContainText('sign in with your class code');
    await expect(page.getByLabel(/Class code/)).toBeVisible();
    hasPin = true;
    await page.getByRole('button', { name: 'Sign in with my robot name' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await tapAll(['Moon', 'Sun', 'Star', 'Tree']);
    await expect(page.getByRole('status')).toContainText('pictures don');
    await tapAll(['Sun', 'Moon', 'Star', 'Tree']);
    await expect(page).toHaveURL(/\/me\/$/);
    expect(sent.at(-1)).toEqual({
      robot_name: 'Rhino-4721',
      pin: [0, 1, 2, 3],
      device: expect.stringMatching(/^[0-9a-f]{32}$/)
    });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a Junior learner signs in by tapping their picture name, then their pictures (AP-c2)', async ({
    page
  }) => {
    const sent: { picture_name: string; pin: number[] }[] = [];
    await page.route('**/signin/pictures', (route) => {
      const body = route.request().postDataJSON() as { picture_name: string; pin: number[] };
      sent.push(body);
      if (body.picture_name !== 'owl-frog-0042' || body.pin.join() !== '0,1,2,3')
        return route.fulfill(json({ message: 'wrong name or pin' }, 401));
      return route.fulfill(
        json({
          token: 'header.payload.sig',
          expires_at: Math.floor(Date.now() / 1000) + 86400 * 30,
          learner: { id: LEARNER, nickname: 'Sipho', avatar: 'rocket' }
        })
      );
    });
    await page.route('**/db/rest/v1/rpc/my_landing', (route) => route.fulfill(json('junior')));
    await page.goto('/class/');
    await page.getByRole('button', { name: 'Sign in with my pictures' }).click();
    const tap = async (names: string[]) => {
      for (const n of names) await page.getByRole('button', { name: n, exact: true }).click();
    };
    // A wrong number first: the same answer as a wrong PIN, then back to the picture name.
    await tap(['Owl', 'Frog', '0', '0', '4', '1']);
    await expect(page.getByRole('heading', { name: /0041/ })).toBeVisible();
    await tap(['Sun', 'Moon', 'Star', 'Tree']);
    await expect(page.getByRole('status')).toContainText('pictures and numbers don');
    await page.getByRole('button', { name: 'Not me' }).click();
    await tap(['Owl', 'Frog', '0', '0', '4', '2', 'Sun', 'Moon', 'Star', 'Tree']);
    await expect(page).toHaveURL(/\/junior\/$/);
    expect(sent.map((b) => b.picture_name)).toEqual(['owl-frog-0041', 'owl-frog-0042']);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('I forgot my pictures tells the grown-ups, from the PIN step and when locked (AP-c4)', async ({
    page
  }) => {
    const asked: Record<string, unknown>[] = [];
    await page.route('**/signin/roster', (route) =>
      route.fulfill(
        json({ learners: [{ learner_id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }] })
      )
    );
    await page.route('**/signin/pin', (route) => route.fulfill(json({ message: 'locked' }, 423)));
    await page.route('**/signin/forgot', (route) => {
      asked.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill(json({ message: 'told' }, 202));
    });
    await page.goto('/class/');
    await page.getByLabel(/Class code/).fill('BCDFGH');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Thandi R/ }).click();
    await page.getByRole('button', { name: 'I forgot my pictures' }).click();
    await expect(page.getByRole('status')).toContainText('We told your grown-up and your teacher');
    expect(asked[0]).toEqual({
      class_code: 'BCDFGH',
      learner: LEARNER,
      device: expect.stringMatching(/^[0-9a-f]{32}$/)
    });
    for (const k of ['1', '2', '3', '4']) await page.keyboard.press(k);
    await expect(page.getByText(/Too many tries/)).toBeVisible();
    await page.getByRole('button', { name: 'I forgot my pictures' }).click();
    await expect.poll(() => asked.length).toBe(2);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });
});
