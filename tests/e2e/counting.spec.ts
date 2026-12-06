// Impact reporting IR-2 (spec §4.2, §9): the anonymous print counter and "I taught this".
import { expect, test } from './fixtures';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test.describe('counting (IR-2)', () => {
  test('a print is counted without any account, and waits when offline', async ({
    page,
    context
  }) => {
    const sent: { body: unknown; auth: string | undefined }[] = [];
    await page.route('**/db/rest/v1/rpc/count_prints', async (route) => {
      sent.push({
        body: route.request().postDataJSON(),
        auth: route.request().headers()['authorization']
      });
      return route.fulfill(json(1));
    });
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.goto('/lessons/p1-crank-01/');
    // The counter loads after the page; a person prints long after that.
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.auth).toBeUndefined();
    expect(sent[0]?.body).toMatchObject({
      p_events: [{ item: 'p1-crank-01', kind: 'handbook', language: 'en', grades: [3, 4] }],
      p_who: 'adult'
    });
    expect(JSON.stringify(sent[0]?.body)).not.toMatch(/u1|a1/);
    // Paper use PU-1: a handbook's sheets are estimated from its text (several pages).
    const handbook = (sent[0]?.body as { p_events: { sheets: number }[] }).p_events[0];
    expect(handbook?.sheets).toBeGreaterThan(1);

    // Offline: kept on the phone, sent when back online.
    await page.goto('/lessons/p1-crank-01/answer-sheet/');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('rfa-print-queue')))
      .toContain('answer_sheet');
    expect(sent).toHaveLength(1);
    await context.setOffline(false);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]?.body).toMatchObject({ p_events: [{ kind: 'answer_sheet', sheets: 1 }] });
    expect(await page.evaluate(() => localStorage.getItem('rfa-print-queue'))).toBeNull();
  });

  test('a signed-out teacher counts a lesson with the class’s girls and boys', async ({ page }) => {
    let body: Record<string, unknown> | null = null;
    let auth: string | undefined;
    await page.route('**/db/rest/v1/rpc/record_taught', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      auth = route.request().headers()['authorization'];
      return route.fulfill(json(true));
    });
    await page.goto('/lessons/p1-crank-01/');
    const box = page.locator('details.taught');
    await box.locator('summary').click();
    await box.getByLabel('Number of learners').fill('26');
    await box.getByLabel('Grade (optional)').selectOption('4');
    await box.getByLabel('Province (optional)').selectOption('Limpopo');
    await box.getByLabel('Girls', { exact: true }).fill('20');
    await box.getByLabel('Boys', { exact: true }).fill('12');
    await box.getByRole('button', { name: 'Count it' }).click();
    await expect(box.getByRole('status')).toContainText('add up to more');
    await box.getByLabel('Girls', { exact: true }).fill('14');
    await box.getByRole('button', { name: 'Count it' }).click();
    await expect(box.getByRole('status')).toHaveText('Counted. Thank you.');
    expect(body).toMatchObject({
      p_lesson: 'p1-crank-01',
      p_learners: 26,
      p_grade: 4,
      p_province: 'Limpopo',
      p_girls: 14,
      p_boys: 12
    });
    expect(auth).toBeUndefined();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('signed in, it is the teacher’s own record, without class counts', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    let body: Record<string, unknown> | null = null;
    let auth: string | undefined;
    await page.route('**/db/rest/v1/rpc/record_taught', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      auth = route.request().headers()['authorization'];
      return route.fulfill(json(true));
    });
    await page.goto('/lessons/p1-crank-01/');
    const box = page.locator('details.taught');
    await box.locator('summary').click();
    await expect(box.getByLabel('Girls', { exact: true })).toHaveCount(0);
    await box.getByLabel('Number of learners').fill('30');
    await box.getByRole('button', { name: 'Count it' }).click();
    await expect(box.getByRole('status')).toHaveText('Counted. Thank you.');
    expect(body).toMatchObject({ p_learners: 30, p_girls: null, p_boys: null });
    expect(auth).toBe('Bearer a1');
  });

  test('a learner signed in on the phone doesn’t see it', async ({ page }) => {
    await page.addInitScript(() =>
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'l1', at: Date.now() }))
    );
    await page.goto('/lessons/p1-crank-01/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('details.taught')).toBeHidden();
  });
});
