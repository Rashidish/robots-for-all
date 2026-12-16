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

test('a signed-in adult reacts like on WhatsApp: one emoji, changed or removed, counts only', async ({
  page
}) => {
  const SESSION = JSON.stringify({
    accessToken: 'a1',
    refreshToken: 'r1',
    expiresAt: 4102444800,
    userId: 'u1'
  });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG })
  );
  let mine: string | null = null;
  const others = { wow: 2 };
  const state = () => ({
    counts: mine
      ? { ...others, [mine]: ((others as Record<string, number>)[mine] ?? 0) + 1 }
      : others,
    mine,
    can_react: true,
    own: false
  });
  const sent: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project')) return route.fulfill({ json: car });
    if (path.endsWith('/library_reactions_of')) return route.fulfill({ json: state() });
    if (path.endsWith('/library_react')) {
      const body = route.request().postDataJSON() as { p_kind: string | null };
      sent.push(body);
      mine = body.p_kind === mine ? null : body.p_kind;
      return route.fulfill({ json: state() });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByRole('button', { name: '2 reactions: see each' })).toBeVisible();

  await page.getByRole('button', { name: 'React', exact: true }).click();
  await page.getByRole('button', { name: 'I built this' }).click();
  await expect(page.getByRole('button', { name: '3 reactions: see each' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your reaction: 🛠️. Change it' })).toBeVisible();

  // Tapping the same one again removes it.
  await page.getByRole('button', { name: 'Your reaction: 🛠️. Change it' }).click();
  await page.getByRole('button', { name: 'I built this' }).click();
  await expect(page.getByRole('button', { name: '2 reactions: see each' })).toBeVisible();
  expect(sent).toEqual([
    { p_project: CAR, p_kind: 'built' },
    { p_project: CAR, p_kind: 'built' }
  ]);

  // The bubble shows counts per emoji, never names.
  await page.getByRole('button', { name: '2 reactions: see each' }).click();
  await expect(page.getByText('Wow: 2')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('signed out, reacting asks you to sign in', async ({ page }) => {
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG })
  );
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project')) return route.fulfill({ json: car });
    return route.fulfill({ json: { counts: {}, mine: null, can_react: false, own: false } });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await page.getByRole('button', { name: 'React', exact: true }).click();
  await expect(page.getByText('Sign in to react.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Like' })).toHaveCount(0);
});

test('a signed-in adult reports a project: hidden at once, never who', async ({ page }) => {
  await page.addInitScript(
    (s) => localStorage.setItem('rfa-session', s),
    JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
  );
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG })
  );
  const reported: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project')) return route.fulfill({ json: car });
    if (path.endsWith('/library_report')) {
      reported.push(route.request().postDataJSON());
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ json: { counts: {}, mine: null, can_react: true, own: false } });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await page.getByRole('button', { name: 'Report this project' }).click();
  await expect(page.getByRole('button', { name: 'Report it' })).toBeDisabled();
  await page.getByRole('radio', { name: /isn't safe/ }).check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button', { name: 'Report it' }).click();
  await expect(page.getByText('The project is hidden while it is checked again.')).toBeVisible();
  expect(reported).toEqual([{ p_project: CAR, p_reason: 'unsafe' }]);
  // No longer kept on this phone.
  expect(await page.evaluate((id) => localStorage.getItem(`rfa-project-v1:${id}`), CAR)).toBeNull();
});

test('signed out, the report asks for an adult to sign in', async ({ page }) => {
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG })
  );
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project')) return route.fulfill({ json: car });
    return route.fulfill({ json: { counts: {}, mine: null, can_react: false, own: false } });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByText('Sign in as a parent, teacher or other adult')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Report this project' })).toHaveCount(0);
});

test('Make my own version: the program copied as your own, and remixes linked both ways', async ({
  page,
  context
}) => {
  const ORIGINAL = 'c'.repeat(32);
  const REMIX = 'd'.repeat(32);
  await context.route('**/files/library/**', (route) =>
    route.request().url().endsWith(CODE)
      ? route.fulfill({ contentType: 'application/json', body: PROGRAM })
      : route.fulfill({ contentType: 'image/png', body: PNG })
  );
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project'))
      return route.fulfill({
        json: {
          ...car,
          remix_of: { id: ORIGINAL, title: 'First car', credit_name: 'Sipho' },
          remixes: [{ id: REMIX, title: 'Racing car', credit_name: 'Lebo' }]
        }
      });
    return route.fulfill({ json: { counts: {}, mine: null, can_react: false, own: false } });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByRole('link', { name: 'First car' })).toHaveAttribute(
    'href',
    `/project/${ORIGINAL}/`
  );
  await expect(page.getByText('Shared by Sipho')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Remixes of this project' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Racing car' })).toHaveAttribute(
    'href',
    `/project/${REMIX}/`
  );
  await expect(page.getByRole('link', { name: 'Share my version' })).toHaveAttribute(
    'href',
    `/projects/mine/?remix=${CAR}`
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole('button', { name: 'Copy the program to change' }).click();
  await expect(page).toHaveURL(/\/code\/#open=/);
  const open = new URL(page.url()).hash.slice('#open='.length);
  const bytes = Buffer.from(open.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  expect(JSON.parse(bytes.toString('utf8'))).toMatchObject({
    format: 'robot-for-all-program',
    name: 'My version of Motor car'
  });
});

test('the featured shelf comes first, in its order, and the project page says when', async ({
  page
}) => {
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG })
  );
  const shelf = [
    { ...list[0], featured: 2 },
    { ...list[1], featured: 1 }
  ];
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_list')) return route.fulfill({ json: shelf });
    if (path.endsWith('/library_public_project'))
      return route.fulfill({
        json: { ...car, featured: '2026-12-01', maker: { level: 2, title: 1 } }
      });
    return route.fulfill({ json: { counts: {}, mine: null, can_react: false, own: false } });
  });
  await page.goto('/projects/');
  const featured = page.getByRole('region', { name: 'Featured this month' });
  await expect(featured.getByRole('heading', { level: 3 })).toHaveText([
    'Motor car',
    'Nodding rhino'
  ]);
  await expect(page.getByRole('heading', { name: 'All projects' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByText('Featured in December 2026')).toBeVisible();
  await expect(page.getByText('Builder · Trailblazer')).toBeVisible();
});

test('the top makers boards show each grade band and no-fee schools, also with no signal', async ({
  page
}) => {
  const asked: Record<string, unknown>[] = [];
  const row = (name: string, points: number, level = 1, title = 1, org: string | null = null) => ({
    name,
    org,
    points,
    level,
    title
  });
  await page.route('**/db/rest/v1/rpc/library_boards', (route) => {
    asked.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      json: {
        '4-6': [row('Thandi', 120, 1, 1, 'Soweto Robotics Club'), row('Sipho', 40, 0, 0)],
        adults: [row('Mr Maker', 400, 2, 2)],
        no_fee: [row('Sipho', 40, 0, 0)]
      }
    });
  });
  await page.goto('/projects/makers/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Grades 4–6',
    'Adults',
    'No-fee schools'
  ]);
  const band = page.getByRole('region', { name: 'Grades 4–6' });
  await expect(band.getByRole('listitem')).toHaveCount(2);
  await expect(band.getByRole('listitem').first()).toContainText('Thandi');
  await expect(band.getByRole('listitem').first()).toContainText('Soweto Robotics Club');
  await expect(band.getByRole('listitem').first()).toContainText('Tinkerer · Trailblazer');
  await expect(band.getByRole('listitem').first()).toContainText('120 points');
  await expect(band.getByRole('listitem').nth(1)).toContainText('Spark');
  const dates = asked[0] ?? {};
  expect(String(dates['p_from'])).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(String(dates['p_to']) >= String(dates['p_from'])).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.unroute('**/db/rest/v1/rpc/library_boards');
  await page.route('**/db/rest/v1/rpc/library_boards', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('No signal: this is the copy kept on this phone.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Adults' })).toContainText('Mr Maker');
});

test('with nobody on the boards yet, the page says so', async ({ page }) => {
  await page.route('**/db/rest/v1/rpc/library_boards', (route) => route.fulfill({ json: {} }));
  await page.goto('/projects/makers/');
  await expect(
    page.getByText('Nobody has points yet this season. Share a project to be the first!')
  ).toBeVisible();
});

test('Get the parts as a kit: shown when a kit holds every part, and opens the store on it', async ({
  page
}) => {
  const kit = (id: string, parts: { part: string; qty: number }[], price = 25000) => ({
    id,
    kind: 'robot',
    name: id,
    about: null,
    source: null,
    groups: null,
    status: 'available',
    price_cents: price,
    vat_cents: 0,
    delivery_cents: 0,
    parts
  });
  await page.route('**/files/library/**', (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' })
  );
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const rpc = new URL(route.request().url()).pathname.split('/').pop();
    if (rpc === 'library_public_project') return route.fulfill({ json: car });
    if (rpc === 'store_kits')
      return route.fulfill({
        json: [kit('car-kit', [{ part: 'hobby-motor', qty: 2 }]), kit('other', [])]
      });
    return route.fulfill({ json: null });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  const link = page.getByRole('link', { name: 'Get the parts as a kit' });
  await expect(link).toHaveAttribute('href', '/store/#kits=car-kit');
});

test('Open the circuit in the lab (electronics lab EL-i3a): the maker’s circuit opens live', async ({
  page,
  context
}) => {
  const CIRCUIT = '00000000-0000-4000-8000-0000000000e1';
  const file = JSON.stringify({
    format: 'robot-for-all-circuit',
    version: 1,
    circuit: {
      parts: [{ id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } }],
      wires: []
    }
  });
  await context.route('**/files/library/**', (route) =>
    route.request().url().endsWith(CIRCUIT)
      ? route.fulfill({ contentType: 'application/json', body: file })
      : route.fulfill({ contentType: 'image/png', body: PNG })
  );
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/library_public_project'))
      return route.fulfill({ json: { ...car, program: null, circuit: CIRCUIT } });
    return route.fulfill({ json: { counts: {}, mine: null, can_react: false, own: false } });
  });
  await page.goto(`/project-page/?id=${CAR}`);
  await expect(page.getByRole('button', { name: 'Open in the code editor' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open the circuit in the lab' }).click();
  await expect(page).toHaveURL(/\/electronics\/lab\/#open=/);
  const open = new URL(page.url()).hash.slice('#open='.length);
  const bytes = Buffer.from(open.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  expect(JSON.parse(bytes.toString('utf8'))).toMatchObject({ format: 'robot-for-all-circuit' });
});
