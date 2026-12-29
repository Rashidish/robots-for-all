import { expect, test } from '@playwright/test';

// The foundation page (foundation page v1.0): the home page's Foundations link opens it; it shows
// the six reasons, three steps and the band; Talk to us jumps to the form, which says it isn't
// taking enquiries while the partner_enquiries legal switch is off, and thanks the sender once it
// is on. The database is faked; migration 0315's tests cover its rules.
test('the Foundations link opens the foundation page and its form', async ({ page }) => {
  await page.goto('/');
  // The Foundation card on Home (all pages revamp APR-11), one of the five doors.
  await page
    .getByRole('region', { name: 'Who are you?' })
    .getByRole('link', { name: /I am a foundation/ })
    .click();
  await expect(page).toHaveURL(/\/for-foundations\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'One coach. Many centres. Learners across the country.'
  );
  const why = page.getByRole('region', { name: 'Why foundations choose Robots For All' });
  for (const name of [
    'One coach, many learners',
    'Bring your own lessons',
    'Run your events',
    'Hold competitions',
    'Ready for schools',
    'Proof for your funders'
  ]) {
    await expect(why.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'No child left out' })).toBeVisible();
  // No sideways scroll at 360 px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  const sent: unknown[] = [];
  let open = false;
  await page.route('**/db/rest/v1/rpc/submit_partner_enquiry', async (route) => {
    sent.push(route.request().postDataJSON());
    if (open) await route.fulfill({ status: 204, body: '' });
    else
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: '42501', message: 'enquiries are not open' })
      });
  });

  await page.getByRole('link', { name: 'Talk to us' }).first().click();
  await expect(page).toHaveURL(/#talk$/);
  await page.getByLabel('Organisation').fill('Hope Robotics Trust');
  await page.getByLabel('Contact person').fill('Thandi');
  await page.getByLabel('Work email or phone').fill('thandi@example.org');
  await page.getByLabel('Province').selectOption('KZN');
  await page.getByLabel('Number of centres').fill('6');
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('alert')).toHaveText(/not taking enquiries/);

  open = true;
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('status')).toHaveText(/Thank you/);
  expect(sent[1]).toMatchObject({
    p_organisation: 'Hope Robotics Trust',
    p_province: 'KZN',
    p_centres: 6,
    p_consent_version: '1.0'
  });
});
