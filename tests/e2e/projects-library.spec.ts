// The public community project library (PL-b2) on a 360 px phone: anyone finds projects with the
// shared filter bar ("parts I have" kept on the phone and shared with the lessons list), opens a
// project page with its parts, steps and licence, reads it again with no signal, and opens its
// program in the code editor. /db/ and the files service are faked.
import { expect, test } from './fixtures';

const RHINO = 'a'.repeat(32);
const CAR = 'b'.repeat(32);
const PHOTO = '00000000-0000-4000-8000-0000000000a1';
const CODE = '00000000-0000-4000-8000-0000000000c1';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64'
);
const card = {
  title: 'Nodding rhino',
  description: 'A cardboard rhino that nods when you turn the crank.',
  difficulty: 1,
  phase: 1,
  grades: [3, 4],
  machines: [],
  electronics: [],
  parts: [{ part: 'wooden-skewer', qty: 2 }],
  adult_help: true,
  photo: PHOTO,
  has_program: false,
  credit_name: 'Thandi',
  credit_org: 'Soweto Robotics Club',
  published_at: '2026-12-09T10:00:00Z'
};
const list = [
  { ...card, id: RHINO },
  {
    ...card,
    id: CAR,
    title: 'Motor car',
    grades: [6],
    parts: [{ part: 'hobby-motor', qty: 1 }],
    has_program: true,
    credit_org: null
  }
];
const car = {
  ...list[1],
  photos: [PHOTO],
  program: CODE,
  safety_notes: ['Keep fingers away from the wheels.'],
  version: 1,
  steps: [
    { body: 'Glue the motor to the card.', photo: PHOTO },
    { body: 'Push the wheels onto the axle.', photo: null }
  ]
};
const PROGRAM = JSON.stringify({
  format: 'robot-for-all-program',
  version: 1,
  name: 'Motor car',
  program: { blocks: [] }
});

test('anyone finds a project with the shared filter bar and opens it, also with no signal', async ({
  page,
  context
}) => {
  // On the context, so the service worker's requests for files are faked too.
  await context.route('**/files/library/**', (route) =>
    route.request().url().endsWith(CODE)
      ? route.fulfill({ contentType: 'application/json', body: PROGRAM })
      : route.fulfill({ contentType: 'image/png', body: PNG })
  );
  await page.route('**/db/rest/v1/rpc/library_public_list', (route) =>
    route.fulfill({ json: list })
  );
  let asked: unknown = null;
  await page.route('**/db/rest/v1/rpc/library_public_project', (route) => {
    asked = route.request().postDataJSON();
    return route.fulfill({ json: car });
  });

  await page.goto('/projects/');
  await expect(page.getByRole('link', { name: 'Nodding rhino' })).toBeVisible();
  await expect(page.getByText('Shared by Thandi · Soweto Robotics Club').first()).toBeVisible();

  // Parts I have: only what can be built with the ticked parts shows, and the address says so.
  await page.getByText('Parts I have').click();
  await page.getByRole('checkbox', { name: /skewer/i }).check();
  await expect(page.getByRole('link', { name: 'Nodding rhino' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Motor car' })).toHaveCount(0);
  await expect(page).toHaveURL(/have=wooden-skewer/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // The ticks are kept on this phone, and the lessons list starts from them.
  await page.goto('/lessons/');
  await expect(page.getByRole('checkbox', { name: /skewer/i })).toBeChecked();

  await page.goto('/projects/');
  await page.getByRole('checkbox', { name: /skewer/i }).uncheck();
  await page.getByRole('link', { name: 'Motor car' }).click();
  await expect(page).toHaveURL(new RegExp(`/project/${CAR}/$`));

  // The preview server has no rewrites: open the page shell as Cloudflare Pages would serve it.
  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByRole('heading', { name: 'Motor car' })).toBeVisible();
  expect(asked).toEqual({ p_id: CAR });
  await expect(page.getByText('Ask an adult to help with this one.')).toBeVisible();
  await expect(page.getByText('Keep fingers away from the wheels.')).toBeVisible();
  await expect(page.getByText('Push the wheels onto the axle.')).toBeVisible();
  await expect(page.getByText(/steps are under CC BY-SA 4\.0/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo 1 of Motor car' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // No signal: the copy kept on this phone.
  await page.unroute('**/db/rest/v1/rpc/library_public_project');
  await page.route('**/db/rest/v1/rpc/library_public_project', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('this is the copy kept on this phone')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Motor car' })).toBeVisible();

  await page.getByRole('button', { name: 'Open in the code editor' }).click();
  await expect(page).toHaveURL(/\/code\/#open=/);
});

test('a project that is not published says so', async ({ page }) => {
  await page.route('**/db/rest/v1/rpc/library_public_project', (route) =>
    route.fulfill({ json: null })
  );
  await page.goto(`/project-page/?id=${RHINO}`);
  await expect(page.getByText('Its maker may have taken it down.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'All community projects' })).toBeVisible();
});
