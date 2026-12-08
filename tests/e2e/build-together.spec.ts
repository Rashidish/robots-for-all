// Build together BT-A2 (docs/specs/build-together.md §3.1, BT-6 to BT-10, BT-12): two phones in
// one room. The room is the real room code (apps/rooms/src/room.ts) running in the test, behind
// a mocked WebSocket; the database and ticket calls are mocked too.
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { Room } from '../../apps/rooms/src/room';

const ROOM = '11111111-1111-4111-8111-111111111111';
const CLASS = '22222222-2222-4222-8222-222222222222';
const heartFile = JSON.stringify({
  format: 'robot-for-all-program',
  version: 1,
  name: 'Heart test',
  program: {
    version: 1,
    handlers: [{ type: 'forever', body: [{ type: 'show_icon', icon: 'HEART' }] }]
  }
});

const people = {
  thandi: {
    id: 'thandi',
    kind: 'learner' as const,
    name: 'Thandi',
    avatar: 'robot',
    guardianOf: []
  },
  sipho: { id: 'sipho', kind: 'learner' as const, name: 'Sipho', avatar: 'robot', guardianOf: [] }
};
type Who = keyof typeof people;

function server() {
  const sockets = new Map<string, WebSocketRoute>();
  const room = new Room(
    {
      send: (to, message) => sockets.get(to)?.send(JSON.stringify(message)),
      close: (to, reason) => void sockets.get(to)?.close({ code: 4000, reason })
    },
    () => Date.now(),
    'class'
  );
  return { room, sockets };
}

/** Times a phone asked for the whole program because a change didn't apply. */
let resyncs = 0;

async function phone(browser: Browser, who: Who, s: ReturnType<typeof server>): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', (route) => {
    const url = route.request().url();
    const body = url.endsWith('/rpc/room_circles')
      ? [{ kind: 'class', id: CLASS, name: 'Grade 5' }]
      : url.endsWith('/rpc/my_rooms') && who === 'sipho'
        ? [
            {
              room: ROOM,
              circle_kind: 'class',
              circle_id: CLASS,
              opened_by: 'Thandi',
              opened_at: new Date().toISOString(),
              invited: true
            }
          ]
        : url.endsWith('/rpc/room_circle_members')
          ? [{ id: 'sipho', kind: 'learner', name: 'Sipho' }]
          : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/rooms/ticket', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ room: ROOM, kind: 'class', circle: CLASS, ticket: who })
    })
  );
  await page.routeWebSocket('**/rooms/ws/**', (ws) => {
    const id = new URL(ws.url()).searchParams.get('ticket') as Who;
    s.sockets.set(id, ws);
    ws.onMessage((m) => {
      if (String(m).includes('"resync"')) resyncs += 1;
      s.room.message(id, String(m));
    });
    ws.onClose(() => {
      if (s.sockets.get(id) === ws) {
        s.sockets.delete(id);
        s.room.leave(id);
      }
    });
    // Joined once the line is open, as the Durable Object does.
    setTimeout(() => s.room.join(people[id]), 0);
  });
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  await page.getByRole('button', { name: 'Build together' }).click();
  return page;
}

test('two phones build one program: the driver’s blocks appear on the other, then control passes', async ({
  browser
}) => {
  test.setTimeout(60_000);
  const s = server();
  const thandi = await phone(browser, 'thandi', s);
  const panelT = thandi.getByRole('region', { name: 'Build together' });
  await panelT.getByRole('button', { name: 'Start' }).click();
  await expect(
    panelT.getByText('You are driving: your changes go to everyone.').first()
  ).toBeVisible();

  const sipho = await phone(browser, 'sipho', s);
  const panelS = sipho.getByRole('region', { name: 'Build together' });
  await expect(panelS.getByText('Thandi · Grade 5')).toBeVisible();
  await panelS.getByRole('button', { name: 'Join' }).click();
  await expect(panelS.getByText('Thandi is driving.')).toBeVisible();
  await expect(panelS.getByRole('listitem').filter({ hasText: 'Sipho (you)' })).toBeVisible();
  // The joiner gets a new program of their own, so their earlier work is kept.
  await expect(sipho.getByLabel('Program name')).toHaveValue('Built together');

  // Thandi opens a program file: Sipho's copy follows (BT-6).
  await thandi.getByRole('button', { name: 'My programs' }).click();
  await thandi.getByLabel('Open a file').setInputFiles({
    name: 'heart.rfa.json',
    mimeType: 'application/json',
    buffer: Buffer.from(heartFile)
  });
  await sipho.getByRole('tab', { name: 'Python' }).click();
  await expect(sipho.locator('#panel-python code')).toContainText('display.show(Image.HEART)', {
    timeout: 10_000
  });
  // The changes applied one by one: nobody needed the whole program again.
  expect(resyncs).toBe(0);

  // A picture message (BT-9) reaches the other phone and is read out politely.
  await panelS.getByRole('button', { name: 'Look here' }).click();
  await expect(panelT.getByText('Sipho says: Look here')).toBeVisible();

  // Ask for control (BT-7): Thandi passes the controls.
  await panelS.getByRole('button', { name: 'Ask for control' }).click();
  await expect(panelT.getByRole('alert')).toContainText('Sipho wants to drive.');
  await panelT.getByRole('alert').getByRole('button', { name: 'Pass the controls' }).click();
  await expect(
    panelS.getByText('You are driving: your changes go to everyone.').first()
  ).toBeVisible();
  await expect(panelT.getByText('Sipho is driving.').first()).toBeVisible();

  // Leaving keeps the copy on the phone (BT-4).
  // The list of rooms reloads after leaving; the message stays.
  const reloaded = sipho.waitForResponse('**/rpc/room_circles');
  await panelS.getByRole('button', { name: 'Leave the room' }).click();
  await reloaded;
  await expect(
    panelS.getByText('You left the room. Your copy of the program is kept on this phone.')
  ).toBeVisible();
  await expect(
    panelT.getByText('You are driving: your changes go to everyone.').first()
  ).toBeVisible();
});
