import { expect, test } from './fixtures';

test.describe('Cyber on a 360 px phone (cyber spec CY-a1)', () => {
  test('the Cyber library lists online-safety topics by family', async ({ page }) => {
    await page.goto('/cyber/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cyber library');
    await expect(page.getByRole('heading', { level: 2 })).toContainText([
      'Lock your accounts',
      'Spot the scam',
      'Kind and private'
    ]);
    // The safety rules for every activity (CY-5) and the note that we never ask for codes (§6).
    await expect(page.getByText('Practise with made-up codes and passwords only.')).toBeVisible();
    await expect(page.getByText(/never ask you for a code/)).toBeVisible();
    // No robot recipes in a library without robots.
    await expect(page.getByRole('heading', { name: /Robots and how/ })).toHaveCount(0);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a topic has the Lookout Check sections and points to the bank safely (CY-1, CY-5)', async ({
    page
  }) => {
    await page.goto('/cyber/');
    await page.getByRole('link', { name: 'One-time codes', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('One-time codes');
    for (const name of ['How it works', 'Red flags', 'Do this instead', 'If it already happened'])
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    // No stand-ins or real part: those are for Machines and Electronics.
    await expect(page.getByRole('heading', { name: /stand-in/i })).toHaveCount(0);
    await expect(page.getByText('the number on your card or in your app').first()).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'From history' })).toContainText('1882');
  });

  test('Grade R shows as R (Book 1 starts at Grade R)', async ({ page }) => {
    await page.goto('/cyber/passwords-and-code-words/');
    await expect(page.getByText('Grades R–12')).toBeVisible();
    // The menu links to the Cyber library.
    await expect(page.locator('nav.bottom a[href="/cyber/"]')).toHaveCount(1);
  });
});
