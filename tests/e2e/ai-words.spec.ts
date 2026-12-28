// AI Lab word trainer and scam detector (AI-9): example messages in, a new message sorted. No words
// are sent: only the anonymous count that a words model was trained (AI-26).
import { expect, test } from '@playwright/test';
import { openMore } from './fixtures';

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
  const counts: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Teach it words: a scam detector' }).click();
  await expect(page.getByRole('link', { name: 'How to spot a scam (Cyber)' })).toBeVisible();
  page.on('request', (r) => {
    if (r.method() === 'GET') return;
    if (r.url().endsWith('/db/rest/v1/rpc/count_ai_models')) counts.push(r.postData() ?? '');
    else sent.push(r.url());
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
  // The count names only the kind of model: no messages, no group names.
  await expect.poll(() => counts.length).toBeGreaterThan(0);
  for (const body of counts) {
    const { p_events } = JSON.parse(body) as { p_events: Record<string, string>[] };
    for (const e of p_events) {
      expect(Object.keys(e).sort()).toEqual(['day', 'item', 'kind', 'language']);
      expect(e).toMatchObject({ item: 'words', kind: 'trained' });
    }
    expect(body).not.toMatch(/prize|scam|safe|robotics/);
  }

  // A word AI needs the phone: the editor says so.
  await trainer.getByRole('button', { name: 'Use it in code' }).click();
  await expect(page).toHaveURL(/\/code\/$/);
  await expect((await openMore(page)).getByTestId('ai-phone-only')).toBeVisible();
});
