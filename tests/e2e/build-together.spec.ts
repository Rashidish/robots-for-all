// Build together BT-A2 (docs/specs/build-together.md §3.1, BT-6 to BT-10, BT-12): two phones in
// one room. The room is the real room code (apps/rooms/src/room.ts) running in the test, behind
// a mocked WebSocket; the database and ticket calls are mocked too.
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { Room } from '../../apps/rooms/src/room';
import { openMore } from './fixtures';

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

/** What the test's rooms service answers a voice ask with (BT-B2), and the reports it got. */
const voice = { answer: null as null | ((to: string) => object[]), asks: [] as string[] };

function server() {
  const sockets = new Map<string, WebSocketRoute>();
  const room = new Room(
    {
      send: (to, message) => sockets.get(to)?.send(JSON.stringify(message)),
      close: (to, reason) => void sockets.get(to)?.close({ code: 4000, reason }),
      voice: (event, from) => {
        voice.asks.push(`${event}:${from.id}`);
        if (event === 'report') {
          for (const ws of sockets.values())
            ws.send(JSON.stringify({ t: 'voice_off', why: 'reported' }));
          return;
        }
        for (const m of voice.answer?.(from.id) ?? []) {
          const out = m as { to?: string };
          if (out.to === '*') {
            for (const ws of sockets.values()) ws.send(JSON.stringify({ ...out, to: undefined }));
          } else sockets.get(from.id)?.send(JSON.stringify(m));
        }
      }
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
  await (await openMore(page)).getByRole('button', { name: 'Build together' }).click();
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
  await (await openMore(thandi)).getByRole('button', { name: 'My programs' }).click();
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

test('voice: push to talk asks the rooms service; its answer and Report show on both phones (BT-B3)', async ({
  browser
}) => {
  test.setTimeout(60_000);
  voice.asks = [];
  const s = server();
  const thandi = await phone(browser, 'thandi', s);
  const panelT = thandi.getByRole('region', { name: 'Build together' });
  await panelT.getByRole('button', { name: 'Start' }).click();
  const sipho = await phone(browser, 'sipho', s);
  const panelS = sipho.getByRole('region', { name: 'Build together' });
  await panelS.getByRole('button', { name: 'Join' }).click();
  await expect(panelS.getByText('Thandi is driving.')).toBeVisible();

  // A room where children may not talk: in plain words.
  voice.answer = () => [{ t: 'voice_off', why: 'children' }];
  await expect(panelT.getByText('Push to talk: hold the button while you speak.')).toBeVisible();
  await panelT.getByRole('button', { name: 'Ask to talk' }).click();
  await expect(panelT.getByText("Voice isn't available for children in this room.")).toBeVisible();
  expect(voice.asks).toEqual(['ask:thandi']);

  // Allowed: everyone hears voice is on; the media server here can't be reached, so this phone
  // says voice isn't available and keeps building.
  voice.answer = (to) => [
    { to: '*', t: 'voice_on', minutesLeft: 30, identities: { [to]: 'vabc' } },
    { t: 'voice_token', url: 'ws://127.0.0.1:9', token: 'x.y.z', identity: 'vabc', minutesLeft: 30 }
  ];
  // The room takes one voice ask a second.
  await thandi.waitForTimeout(1100);
  await panelT.getByRole('button', { name: 'Ask to talk' }).click();
  await expect(panelS.getByText('Voice is on in this room. Join to hear and talk.')).toBeVisible();
  await expect(panelS.getByText('30 minutes of voice left in this room.')).toBeVisible();
  // Adults only: no listen-in sign.
  await expect(panelS.getByTestId('voice-listen')).toHaveCount(0);
  await expect(panelT.getByText("Voice isn't available right now.")).toBeVisible({
    timeout: 20_000
  });

  // Report ends voice for the room on every phone (BT-16).
  await panelS.getByRole('button', { name: 'Report a problem' }).click();
  await expect(
    panelT.getByText('Someone reported a problem, so voice has ended in this room.')
  ).toBeVisible();
  expect(voice.asks).toContain('report:sipho');

  // Children talking (BT-D3): the ask goes to the child's own parent; the phone says where it stands.
  voice.answer = () => [{ t: 'voice_wait', state: 'waiting' }];
  await thandi.waitForTimeout(1100);
  await panelT.getByRole('button', { name: 'Ask to talk' }).click();
  await expect(panelT.getByText(/We've asked your parent/)).toBeVisible();
  voice.answer = () => [{ t: 'voice_wait', state: 'no' }];
  await thandi.waitForTimeout(1100);
  await panelT.getByRole('button', { name: 'Ask to talk' }).click();
  await expect(
    panelT.getByText('Your parent said no this time. Carry on with picture messages.')
  ).toBeVisible();
  // Yes: the 🔴 sign on every phone, and "A parent is listening" while one is (BT-25).
  voice.answer = (to) => [
    { to: '*', t: 'voice_on', minutesLeft: 12, identities: { [to]: 'vabc' }, children: true },
    { to: '*', t: 'listening', on: true }
  ];
  await thandi.waitForTimeout(1100);
  await panelT.getByRole('button', { name: 'Ask to talk' }).click();
  await expect(panelS.getByTestId('voice-listen')).toContainText(
    'Children are talking by voice. Nothing is recorded.'
  );
  await expect(panelS.getByTestId('parent-listening')).toContainText('A parent is listening.');
  await expect(panelT.getByTestId('parent-listening')).toBeVisible();
  await expect(
    panelT.getByText('You are driving: your changes go to everyone.').first()
  ).toBeVisible();
});
