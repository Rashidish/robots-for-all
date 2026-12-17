// The helper points at a guide (guides GD-c3) on a 360 px phone: an answer that names a lab guide
// shows "Show me", which starts that guide in the lesson's lab. /helper/ and /db/ are faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'adult.token.sig',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test('an answer with a guide offers Show me, which starts the guide in the lab', async ({
  page
}) => {
  await page.addInitScript((s) => {
    localStorage.setItem('rfa-session', s);
    localStorage.setItem('rfa-lab-everything', '1');
    localStorage.setItem('rfa-lab-view', 'board');
    localStorage.setItem('rfa-guide-tour:lab', '1');
  }, SESSION);
  await page.route('**/db/**', (route) =>
    route.fulfill(json(new URL(route.request().url()).pathname.includes('/rpc/') ? null : []))
  );
  await page.route('**/helper/faq/**', (route) => route.fulfill(json({ items: [] })));
  await page.route('**/helper/ask', (route) =>
    route.fulfill(
      json({
        status: 'ok',
        answer: 'Tap Wire, then tap two holes.',
        guide: { tool: 'lab', id: 'connect-wire' }
      })
    )
  );

  await page.goto('/lessons/p2-lab-02/');
  await page.getByRole('button', { name: 'Ask the helper about this lesson' }).click();
  await page.getByLabel('Your question').fill('how do i add a wire');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('Tap Wire, then tap two holes.')).toBeVisible();
  await page.getByTestId('helper-show-me').click();
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('Step 1 of');
});
