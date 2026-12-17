// Try at home (parent engagement PE-1, PE-3) on a 360 px phone: the family page for a lesson,
// linked from the lesson, read aloud by the phone, in the parent's language, offline once opened.
import { expect, LESSON, test, waitForServiceWorker } from './fixtures';

const HOME = '/home/p1-crank-01/';

test.describe('Try at home', () => {
  test('the lesson links to its Try at home page, which has the question and steps', async ({
    page
  }) => {
    await page.goto(LESSON);
    // The lesson handbook keeps the section too, for teachers to print and send home.
    await expect(page.getByRole('heading', { level: 2, name: 'Try at home' })).toBeVisible();
    await page.getByRole('link', { name: 'Try at home (for families)' }).click();
    await expect(page).toHaveURL(new RegExp(`${HOME}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Try at home');
    await expect(page.getByRole('heading', { name: 'Ask your child' })).toBeVisible();
    await expect(
      page.getByText("What did the crank do to make the rhino's head nod?")
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Try at home' }).getByRole('listitem')
    ).toHaveCount(5);
    await expect(page.getByRole('note')).toContainText('Do it together');
    // The site's back button (src/back.ts) shows here too, at the top and the bottom.
    await expect(
      page.getByRole('link', { name: /Crank-powered waving rhino/ }).first()
    ).toHaveAttribute('href', LESSON);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('shows the page in isiZulu', async ({ page }) => {
    await page.goto(`/zu${HOME}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zama ekhaya');
    await expect(page.getByRole('heading', { name: 'Buza ingane yakho' })).toBeVisible();
    // The lesson's isiZulu draft shows on the drafts preview (this build).
    await expect(
      page.getByText('Yini i-crank eyenze ikhanda likabhejane linqekuzise?')
    ).toBeVisible();
  });

  test('a visited Try at home page opens with no signal', async ({ page, context }) => {
    await page.goto('/');
    await waitForServiceWorker(page);
    await page.goto(HOME);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Try at home');
    await context.setOffline(true);
    await page.goto('/');
    await page.goto(HOME);
    await expect(page.getByRole('heading', { name: 'Ask your child' })).toBeVisible();
  });

  test('opening the page counts one anonymous view: the lesson and the language (PE-20)', async ({
    page
  }) => {
    const sent: { body: unknown; auth: string | undefined; cookie: string | undefined }[] = [];
    await page.route('**/db/rest/v1/rpc/count_home_view', async (route) => {
      const r = route.request();
      sent.push({
        body: r.postDataJSON(),
        auth: r.headers()['authorization'],
        cookie: r.headers()['cookie']
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
    });
    await page.goto(HOME);
    await expect.poll(() => sent.length).toBe(1);
    // The tab notes the view once the answer arrives; reloading before that would count again.
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('rfa-home-viewed-p1-crank-01-en')))
      .toBe('1');
    // Once per tab: a reload doesn't count again.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ask your child' })).toBeVisible();
    expect(sent).toEqual([
      { body: { p_lesson: 'p1-crank-01', p_language: 'en' }, auth: undefined, cookie: undefined }
    ]);
  });
});
