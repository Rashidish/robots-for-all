import { expect, test } from '@playwright/test';

// The pilot interest page (pilot interest PI-1 to PI-6): /pilot/ is always on; the form won't send
// without the consent tick, says it isn't taking details while the pilot_interest legal switch is
// off, and thanks the sender once it is on. A country is asked only from outside South Africa.
// The database is faked; migration 0428's tests cover its rules.
test('a visitor sends the pilot form once it is open', async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  let open = false;
  await page.route('**/db/rest/v1/rpc/submit_pilot_interest', async (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    if (open) await route.fulfill({ status: 204, body: '' });
    else
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: '42501', message: 'pilot interest is not open' })
      });
  });

  await page.goto('/pilot/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Be a 2027 pilot');
  // SL-1: the supporting line at the top of the page, in the banner under the heading.
  await expect(page.locator('.pilot-banner .supporting-line')).toHaveText(
    'Engineers start with cardboard'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByLabel('Your name').fill('Thandi');
  await page.getByLabel('Organisation', { exact: true }).fill('Sizwe Primary');
  await page.getByLabel('Your role').fill('Deputy principal');
  await page.getByLabel('Email').fill('thandi@example.org');
  await page.getByLabel('Kind of organisation').selectOption('school');
  await page.getByLabel("What you'd pilot").selectOption('both');
  await page.getByLabel('Province or country').selectOption('outside');
  await expect(page.getByLabel('Country', { exact: true })).toBeVisible();
  await page.getByLabel('Country', { exact: true }).fill('Kenya');
  await page.getByLabel(/How did you hear about us/).selectOption('talk');

  // Without the tick, nothing is sent.
  await page.getByRole('button', { name: 'Send' }).click();
  expect(sent).toHaveLength(0);

  await page.getByRole('checkbox', { name: /may contact me/ }).check();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('alert')).toHaveText(/not taking pilot details/);

  open = true;
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('status')).toHaveText(/Thank you/);
  expect(sent[1]).toMatchObject({
    p_name: 'Thandi',
    p_kind: 'school',
    p_pilot: 'both',
    p_province: 'outside',
    p_country: 'Kenya',
    p_consent_version: '1.0',
    p_website: '',
    p_heard: 'talk'
  });
});
