// The community project library's share screens (PL-a3) on a 360 px phone: a learner sees why a
// share came back, shares a new project from a hand-in (sent to their parent); an adult shares
// directly and is asked for a name to show; a parent says yes on Your account. /db/ is faked.
import { expect, test } from './fixtures';

const LEARNER = '00000000-0000-4000-8000-0000000000b2';
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const PHOTO = '00000000-0000-4000-8000-0000000000a1';
const CODE = '00000000-0000-4000-8000-0000000000c1';
const back = {
  id: '1'.repeat(32),
  title: 'Nodding rhino',
  status: 'changes_requested',
  version: 1,
  reasons: ['face'],
  shared_at: '2026-12-08T10:00:00Z',
  published_at: null,
  appeal_used: false
};

test('a learner sees why a share came back and shares a new one from a hand-in', async ({
  page
}) => {
  const shared: Record<string, unknown>[] = [];
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: true, paused_until: null }]);
    if (path.endsWith('/rpc/my_library_projects')) return ok([back]);
    if (path.endsWith('/rpc/my_library_handins'))
      return ok([
        {
          id: 'a'.repeat(64),
          lesson: 'p1-crank-01',
          handed_in_at: '2026-12-07T10:00:00Z',
          photos: [{ id: PHOTO, description: 'The rhino from the side', shot: null }],
          code_item: CODE
        }
      ]);
    if (path.endsWith('/rpc/library_share')) {
      shared.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok('awaiting_parent');
    }
    return ok([]);
  });
  await page.route('**/cert/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
  );
  await page.goto('/class/');
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({
          learnerId: id,
          nickname: 'Thandi R',
          avatar: 'rocket',
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);

  await page.goto('/projects/mine/');
  await expect(page.getByRole('heading', { name: 'Nodding rhino' })).toBeVisible();
  await expect(page.getByText('Please change something')).toBeVisible();
  await expect(
    page.getByText('A face can be seen in a photo. Choose another photo.')
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask for another look' })).toBeVisible();
  await page.screenshot({ path: 'test-results/projects-mine-360.png', fullPage: true });

  await page.getByRole('button', { name: 'Share a project' }).click();
  await expect(page.getByLabel('The rhino from the side')).toBeChecked();
  await page.getByRole('button', { name: 'Send to my parent' }).click();
  await expect(page.getByText('Give it a name (3 to 60 letters).')).toBeVisible();

  await page.getByLabel('Name of your project').fill('Waving rhino');
  await page.getByLabel('What does it do?').fill('A cardboard rhino that waves when you turn it.');
  await page.getByLabel('Choose a part').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByLabel('Safety notes 1').fill('Ask an adult to cut the slots.');
  await page.getByLabel('Step 1').fill('Cut out the rhino parts.');
  await page.getByLabel('I made this and I agree').check();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'test-results/projects-share-360.png', fullPage: true });
  await page.getByRole('button', { name: 'Send to my parent' }).click();
  await expect(page.getByText('Sent! Your parent will look at it and say yes.')).toBeVisible();

  const sent = shared[0] as { p_submission: string; p_project: Record<string, unknown> };
  expect(sent.p_submission).toBe('a'.repeat(64));
  expect(sent.p_project).toMatchObject({
    title: 'Waving rhino',
    phase: 1,
    photo_items: [PHOTO],
    code_item: CODE,
    steps: [{ body: 'Cut out the rhino parts.', photo_item: null }]
  });
  expect(sent.p_project).not.toHaveProperty('credit_name');
});

test('an adult shares directly and gives a name to show', async ({ page }) => {
  const shared: Record<string, unknown>[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: false, paused_until: null }]);
    if (path.endsWith('/rpc/library_share')) {
      shared.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok('judging');
    }
    return ok([]);
  });
  await page.goto('/projects/mine/');
  await expect(page.getByText("You haven't shared a project yet.")).toBeVisible();
  await page.getByRole('button', { name: 'Share a project' }).click();
  await expect(page.getByText('Which hand-in?')).toHaveCount(0);
  await page.getByLabel('Name of your project').fill('Crank fan');
  await page.getByLabel('What does it do?').fill('A paper fan that spins when you turn a crank.');
  await page.getByRole('group', { name: 'Grades' }).getByLabel('5', { exact: true }).check();
  await page.getByLabel('Choose a part').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByLabel('Safety notes 1').fill('Keep fingers clear of the blades.');
  await page.getByLabel('Step 1').fill('Fold the paper fan.');
  await page.getByLabel('I made this and I agree').check();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText('Give a name to show.')).toBeVisible();
  await page.getByLabel('Name to show (a first name or a nickname)').fill('Mr Dube');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText("Sent! We're checking it now.")).toBeVisible();
  const sent = shared[0] as { p_submission: unknown; p_project: Record<string, unknown> };
  expect(sent.p_submission).toBeNull();
  expect(sent.p_project).toMatchObject({ credit_name: 'Mr Dube', grades: [5], photo_items: [] });
});

test('an adult shares a remix: the original’s parts come along and the credit is saved', async ({
  page
}) => {
  const ORIGINAL = 'c'.repeat(32);
  const shared: Record<string, unknown>[] = [];
  const marked: Record<string, unknown>[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: false, paused_until: null }]);
    if (path.endsWith('/rpc/library_public_project'))
      return ok({
        id: ORIGINAL,
        title: 'Motor car',
        credit_name: 'Thandi',
        parts: [{ part: 'wooden-skewer', qty: 2 }]
      });
    if (path.endsWith('/rpc/library_share')) {
      shared.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok('judging');
    }
    if (path.endsWith('/rpc/library_mark_remix')) {
      marked.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 204, body: '' });
    }
    return ok([]);
  });
  await page.goto(`/projects/mine/?remix=${ORIGINAL}`);
  await expect(
    page.getByText('Your project will say it is a remix of Motor car by Thandi.')
  ).toBeVisible();
  await page.getByLabel('Name of your project').fill('Racing car');
  await page.getByLabel('What does it do?').fill('A faster car with bigger wheels and a crank.');
  await page.getByRole('group', { name: 'Grades' }).getByLabel('6', { exact: true }).check();
  await page.getByLabel('Safety notes 1').fill('Keep fingers clear of the wheels.');
  await page.getByLabel('Step 1').fill('Swap the wheels for bigger ones.');
  await page.getByLabel('Name to show (a first name or a nickname)').fill('Lebo');
  await page.getByLabel('I made this and I agree').check();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText("Sent! We're checking it now.")).toBeVisible();
  const sent = shared[0] as { p_id: string; p_project: Record<string, unknown> };
  expect(sent.p_project).toMatchObject({ parts: [{ part: 'wooden-skewer', qty: 2 }] });
  expect(marked).toEqual([{ p_id: sent.p_id, p_original: ORIGINAL }]);
  await expect(page).toHaveURL(/\/projects\/mine\/$/);
});

test('a featured project shows its Featured Maker badge on My projects', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: false, paused_until: null }]);
    if (path.endsWith('/rpc/my_library_badges'))
      return ok([
        {
          badge: 'featured-maker',
          project_id: '1'.repeat(32),
          title: 'Crank fan',
          month: '2026-12-01'
        }
      ]);
    return ok([]);
  });
  await page.goto('/projects/mine/');
  await expect(page.getByRole('heading', { name: 'Your badges' })).toBeVisible();
  await expect(
    page.getByText('Featured Maker: Crank fan was on the featured shelf in December 2026.')
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'All badges and how to earn them' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto('/badges/');
  await expect(page.getByRole('heading', { name: 'Badges for makers' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Featured Maker' })).toBeVisible();
});

test('the maker card shows the level, title, points and what comes next', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: false, paused_until: null }]);
    if (path.endsWith('/rpc/my_maker_card'))
      return ok({
        published: 3,
        level: 1,
        next_level_at: 7,
        bonus: 50,
        reaction_points: 5,
        remixes: 1,
        remix_points: 8,
        points: 63,
        title: 0,
        next_title_at: 100
      });
    if (path.endsWith('/rpc/my_library_badges'))
      return ok([{ badge: 'level-tinkerer', project_id: null, title: null, month: null }]);
    return ok([]);
  });
  await page.goto('/projects/mine/');
  const card = page.getByRole('region', { name: 'Your maker card' });
  await expect(card.getByRole('paragraph').first()).toHaveText('Tinkerer · Spark');
  await expect(card.getByText('63 maker points')).toBeVisible();
  await expect(card.getByText('4 more published projects to Builder.')).toBeVisible();
  await expect(card.getByText('37 more points to Trailblazer.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Tinkerer' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a parent says yes to their child’s share on Your account', async ({ page }) => {
  const decided: Record<string, unknown>[] = [];
  let waiting = true;
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/my_parent_settings'))
      return ok({
        is_parent: true,
        saved: true,
        channels: ['inbox'],
        send_day: 6,
        show_nickname: false,
        phone: null,
        consents: {}
      });
    if (path.endsWith('/rpc/library_awaiting_approval'))
      return ok(
        waiting
          ? [
              {
                id: '3'.repeat(32),
                learner_id: LEARNER,
                nickname: 'Bee',
                title: 'Waving rhino',
                description: 'A cardboard rhino that waves.',
                steps: ['Cut out the parts.'],
                shared_at: '2026-12-09T08:00:00Z'
              }
            ]
          : []
      );
    if (path.endsWith('/rpc/library_parent_decide')) {
      decided.push(route.request().postDataJSON() as Record<string, unknown>);
      waiting = false;
      return ok('judging');
    }
    if (path.endsWith('/adults')) return ok([{ display_name: 'Ma Dube' }]);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.goto('/account/');
  const box = page.getByRole('region', { name: 'Projects to say yes to' });
  await expect(box.getByRole('heading', { name: 'Waving rhino' })).toBeVisible();
  await expect(box.getByText('Cut out the parts.')).toBeVisible();
  await box.getByRole('button', { name: 'Yes, share it' }).click();
  await expect(box.getByText("Thank you. It's being checked now.")).toBeVisible();
  expect(decided).toEqual([{ p_project: '3'.repeat(32), p_approve: true }]);
});

test('a parent keeps their child off the top makers boards, and shows them again', async ({
  page
}) => {
  const asked: Record<string, unknown>[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/my_parent_settings'))
      return ok({
        is_parent: true,
        saved: true,
        channels: ['inbox'],
        send_day: 6,
        show_nickname: false,
        phone: null,
        consents: {}
      });
    if (path.endsWith('/rpc/my_children_boards'))
      return ok([{ learner: LEARNER, nickname: 'Bee', hidden: false }]);
    if (path.endsWith('/rpc/library_board_hide')) {
      asked.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok(null);
    }
    if (path.endsWith('/adults')) return ok([{ display_name: 'Ma Dube' }]);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.goto('/account/');
  const box = page.getByRole('region', { name: 'Top makers boards' });
  const bee = box.getByRole('checkbox', { name: 'Bee' });
  await expect(bee).toBeChecked();
  await bee.uncheck();
  await expect(bee).not.toBeChecked();
  await bee.check();
  await expect
    .poll(() => asked)
    .toEqual([
      { p_learner: LEARNER, p_hidden: true },
      { p_learner: LEARNER, p_hidden: false }
    ]);
});

test('a new maker badge shows as news on My projects until it is closed', async ({ page }) => {
  let seen = 0;
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/library_can_share'))
      return ok([{ open: true, learner: false, paused_until: null }]);
    if (path.endsWith('/rpc/my_maker_news'))
      return ok(
        seen
          ? []
          : [
              { badge: 'title-trailblazer', reached_at: '2026-12-09T10:00:00Z' },
              { badge: 'level-tinkerer', reached_at: '2026-12-09T10:00:00Z' }
            ]
      );
    if (path.endsWith('/rpc/my_maker_news_seen')) {
      seen += 1;
      return ok(null);
    }
    return ok([]);
  });
  await page.goto('/projects/mine/');
  const news = page.getByRole('region', { name: 'New for you' });
  await expect(news.getByRole('listitem')).toHaveText([
    'You earned a badge: Trailblazer',
    'You earned a badge: Tinkerer'
  ]);
  await expect(news.getByText('print its certificate')).toHaveCount(0);
  await news.getByRole('button', { name: 'Got it' }).click();
  await expect(news).toHaveCount(0);
  expect(seen).toBe(1);
});
