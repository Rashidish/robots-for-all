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
    if (fn === 'newsletter_subscribe' || fn === 'newsletter_resend')
      return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ json: true });
  });
  await page.goto('/newsletter/');
  // The Build TB-k2: nothing ticked at first; sections only with the monthly issue.
  await expect(page.getByRole('checkbox', { name: /^Send me The Build/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Alerts/ })).not.toBeChecked();
  await expect(page.getByLabel('Teaching and coaching')).toHaveCount(0);
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('confirm you are 18 or older')).toBeVisible();
  expect(calls).toEqual([]);

  await page.getByLabel('Your email address').fill('Teacher@Example.org');
  await page.getByRole('checkbox', { name: /^Send me The Build/ }).check();
  await page.getByRole('checkbox', { name: /^Alerts/ }).check();
  await page.getByLabel('Teaching and coaching').check();
  await page.getByLabel('I am 18 or older').check();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText('We sent it to Teacher@Example.org.')).toBeVisible();
  expect(calls).toEqual([
    {
      fn: 'newsletter_subscribe',
      body: {
        p_email: 'Teacher@Example.org',
        p_sections: ['teachers'],
        p_language: 'en',
        p_adult: true,
        p_wording: '0.2',
        p_monthly: true,
        p_alerts: true
      },
      auth: undefined
    }
  ]);
  await page.getByRole('button', { name: 'Send it again' }).click();
  await expect(page.getByText('we sent the link again')).toBeVisible();
  expect(calls.at(-1)).toMatchObject({
    fn: 'newsletter_resend',
    body: { p_email: 'Teacher@Example.org' }
  });

  await page.goto(`/newsletter/#confirm=${CONFIRM}`);
  await expect(page.getByText('your newsletter is confirmed')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  expect(calls.at(-1)).toMatchObject({
    fn: 'newsletter_confirm',
    body: { p_token: CONFIRM }
  });

  // The Build TB-k3: the Stop alerts link in an alert email.
  await page.goto(`/newsletter/#stopalerts=${LEAVE}`);
  await expect(page.getByText('Alerts are off.')).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ fn: 'newsletter_stop_alerts', body: { p_token: LEAVE } });

  await page.goto(`/newsletter/#unsubscribe=${LEAVE}`);
  await expect(page.getByText("You're unsubscribed.")).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ fn: 'newsletter_unsubscribe' });
  await expect(page.getByText('only on our do-not-send list')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose sections instead' }).click();
  await expect(page.getByRole('checkbox', { name: /^Send me The Build/ })).toBeChecked();
  await expect(page.getByLabel('Teaching and coaching')).toBeVisible();
  await expect(page.getByText('only on our do-not-send list')).toHaveCount(0);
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
  await page.getByRole('checkbox', { name: /^Send me The Build/ }).check();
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
    p_wording: '0.2',
    p_monthly: true,
    p_alerts: false
  });
});

test('NL-d1: anyone reads a month in the archive, and again with no signal', async ({
  page,
  context
}) => {
  let asked: unknown = null;
  await page.route('**/db/rest/v1/rpc/newsletter_archive', async (route) => {
    asked = route.request().postDataJSON();
    return route.fulfill({
      json: {
        month: '2026-12',
        issues: [
          {
            special: 0,
            title: 'Robots For All news: December 2026',
            published_at: '2026-12-01T08:00:00Z',
            blocks: [
              { type: 'sponsor', text: 'A made-up sponsor', href: 'https://sponsor.example/' },
              { type: 'headline', text: 'New lessons' },
              {
                type: 'items',
                items: [{ title: 'Crank rhino', text: 'Grades 3–4', href: '/lessons/p1-crank-01/' }]
              },
              { type: 'button', text: 'Off the site', href: 'javascript:alert(1)' }
            ]
          }
        ],
        months: ['2026-12', '2026-11']
      }
    });
  });
  await page.goto('/newsletter-issue/?m=2026-12');
  await expect(
    page.getByRole('heading', { name: 'Robots For All news: December 2026' })
  ).toBeVisible();
  expect(asked).toEqual({ p_month: '2026-12', p_lang: 'en' });
  await expect(page.getByRole('link', { name: 'Crank rhino' })).toHaveAttribute(
    'href',
    '/lessons/p1-crank-01/'
  );
  await expect(page.getByRole('link', { name: 'Off the site' })).toHaveCount(0);
  // The sponsor block (The Build TB-22) comes after the content, labelled, with no referrer.
  const sponsor = page.getByRole('complementary', { name: 'This issue is supported by' });
  await expect(sponsor.getByRole('link', { name: 'A made-up sponsor' })).toHaveAttribute(
    'rel',
    'noreferrer'
  );
  expect(
    await sponsor.evaluate(
      (el) =>
        !!(
          document.querySelector('h3')?.compareDocumentPosition(el) &
          Node.DOCUMENT_POSITION_FOLLOWING
        )
    )
  ).toBe(true);
  await expect(page.getByRole('link', { name: 'November 2026' })).toHaveAttribute(
    'href',
    '/newsletter/2026-11/'
  );

  await page.unroute('**/db/rest/v1/rpc/newsletter_archive');
  await page.route('**/db/rest/v1/rpc/newsletter_archive', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('this is the copy last opened on this phone')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crank rhino' })).toBeVisible();
  await context.clearCookies();
});
