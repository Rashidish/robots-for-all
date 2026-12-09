// Newsletter NL-a2a: subscribing by email with double opt-in, and the confirm and unsubscribe
// links. The database is mocked; the page is on the drafts preview while the feature is off.
import { expect, test } from './fixtures';

// Made-up link tokens (32 characters, like the database's).
const CONFIRM = 'c'.repeat(32);
const LEAVE = 'u'.repeat(32);

test('NL-a2a: an adult subscribes, confirms and unsubscribes', async ({ page }) => {
  const calls: { fn: string; body: unknown; auth: string | undefined }[] = [];
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    calls.push({
      fn,
      body: route.request().postDataJSON(),
      auth: route.request().headers()['authorization']
    });
    if (fn === 'newsletter_subscribe') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ json: true });
  });
  await page.goto('/newsletter/');
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('confirm you are 18 or older')).toBeVisible();
  expect(calls).toEqual([]);

  await page.getByLabel('Your email address').fill('Teacher@Example.org');
  await page.getByLabel('Teaching and coaching').check();
  await page.getByLabel('I am 18 or older').check();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('Check your email: we sent a link to confirm.')).toBeVisible();
  expect(calls).toEqual([
    {
      fn: 'newsletter_subscribe',
      body: {
        p_email: 'Teacher@Example.org',
        p_sections: ['teachers'],
        p_language: 'en',
        p_adult: true,
        p_wording: '0.1'
      },
      auth: undefined
    }
  ]);

  await page.goto(`/newsletter/#confirm=${CONFIRM}`);
  await expect(page.getByText('your newsletter is confirmed')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  expect(calls.at(-1)).toMatchObject({
    fn: 'newsletter_confirm',
    body: { p_token: CONFIRM }
  });

  await page.goto(`/newsletter/#unsubscribe=${LEAVE}`);
  await expect(page.getByText("You're unsubscribed.")).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ fn: 'newsletter_unsubscribe' });
});
