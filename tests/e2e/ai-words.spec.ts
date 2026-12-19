// AI Lab word trainer and scam detector (AI-9): example messages in, a new message sorted, nothing sent.
import { expect, test } from '@playwright/test';

const scam = [
  'You won a prize',
  'Urgent: your bank',
  'Free airtime',
  'Send me the code',
  'Easy job'
];
const safe = [
  'See you at robotics',
  'Can you bring',
  'Our robot won',
  'Dinner is at six',
  'The library'
];

test('a learner teaches the AI scam and safe messages and it sorts a new one', async ({ page }) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Teach it words: a scam detector' }).click();
  await expect(page.getByRole('link', { name: 'How to spot a scam (Cyber)' })).toBeVisible();
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('scam');
  await trainer.getByRole('button', { name: 'Next' }).click();

  for (const [group, list] of [
    ['scam', scam],
    ['safe', safe]
  ] as const) {
    await trainer.getByRole('radio', { name: new RegExp(`\\b${group}\\b`) }).check();
    for (const start of list) {
      await trainer.getByText('Example messages to pick').click();
      await trainer.getByRole('button', { name: new RegExp(`^${start}`) }).click();
      await trainer.getByRole('button', { name: `Add to ${group}` }).click();
      await expect(trainer.getByTestId('ai-word-text')).toHaveValue('');
    }
  }
  await trainer.getByRole('button', { name: 'Train', exact: true }).click();
  await expect(trainer.getByRole('heading', { name: '3. Test it' })).toBeVisible();

  const box = trainer.getByTestId('ai-word-text');
  await box.fill('Click this link now to claim your free prize money');
  await expect(page.getByTestId('ai-guess')).toContainText('scam');
  await box.fill('See you after school at the robotics club');
  await expect(page.getByTestId('ai-guess')).toContainText('safe');
  expect(sent).toEqual([]);

  // A word AI needs the phone: the editor says so.
  await trainer.getByRole('button', { name: 'Use it in code' }).click();
  await expect(page).toHaveURL(/\/code\/$/);
  await expect(page.getByTestId('ai-phone-only')).toBeVisible();
});
