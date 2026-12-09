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

test('NL-a2b: an adult subscribes on WhatsApp', async ({ page }) => {
  let body: unknown = null;
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'newsletter_subscribe_whatsapp') body = route.request().postDataJSON();
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto('/newsletter/');
  await page.getByLabel('On WhatsApp').check();
  await page.getByLabel('Your WhatsApp number').fill('12345');
  await page.getByLabel('Parents and families').check();
  await page.getByLabel('I am 18 or older').check();
  await expect(page.getByText('reply STOP at any time')).toBeVisible();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('Enter your WhatsApp number')).toBeVisible();
  await page.getByLabel('Your WhatsApp number').fill('082 123 4567');
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('Check WhatsApp: we sent you a message.')).toBeVisible();
  expect(body).toEqual({
    p_phone: '082 123 4567',
    p_sections: ['parents'],
    p_language: 'en',
    p_adult: true,
    p_wording: '0.1'
  });
});
