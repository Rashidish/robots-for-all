// The Build TB-f2 (docs/specs/the-build.md §6; migration 0336): while an issue is read online, a
// story shows the first names the certificate service opens (every parent's yes); the copy kept
// on the device for offline reading never holds them. /db/ and /cert/ are faked.
import { expect, test } from './fixtures';
import { SAMPLE } from '../../packages/thebuild/src/sample';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const A = '66666666-6666-4666-8666-666666666666';
const ISSUE = {
  month: '2027-02',
  special: 0,
  number: 1,
  lang: 'en',
  learners: {
    ...SAMPLE,
    did: {
      ...SAMPLE.did,
      items: SAMPLE.did.items.map((d, i) => (i === 0 ? { ...d, learners: [A] } : d))
    }
  },
  pictures: {}
};

test('a story shows a first name while read online, and the kept copy has none', async ({
  page
}) => {
  const asked: unknown[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/build_issue')) return ok(ISSUE);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.route('**/cert/build-names', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'cache-control': 'no-store' },
      body: JSON.stringify({ names: { [A]: 'Thandi' } })
    });
  });
  await page.goto('/build-issue/?month=2027-02&view=text');
  await expect(page.getByText('Learners: Thandi')).toHaveCount(1);
  expect(asked).toEqual([{ month: '2027-02', special: 0, lang: 'en' }]);
  const kept = await page.evaluate(async () => {
    const store = await caches.open('rfa-build-issues');
    const all = await Promise.all(
      (await store.keys()).map(async (k) => (await store.match(k))?.text())
    );
    return all.join('\n');
  });
  expect(kept).toContain(A);
  expect(kept).not.toContain('Thandi');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Thandi');
});

test('when the certificate service is down, the story names only the team and school', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/build_issue')) return ok(ISSUE);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.route('**/cert/build-names', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/build-issue/?month=2027-02&view=text');
  await expect(page.getByText(SAMPLE.did.items[0]?.headline ?? 'x').first()).toBeVisible();
  await expect(page.getByText(/^Learners:/)).toHaveCount(0);
});
