// Live sessions spike (LS-1, spec docs/specs/live-sessions.md §10.1, §4a): runs a real LiveKit
// server, one coach publishing two cameras and a voice, and six learners with different choices,
// through tests A–D (the two streaming switches off and on), and measures the bytes each really
// sent and received. The results go into ADR-0022.
//
//   LIVEKIT_BIN=/path/to/livekit-server npm run live-spike            (60 s per test)
//   SPIKE_SECONDS=300 LIVEKIT_BIN=... npm run live-spike              (longer, steadier)
//   CHROMIUM_PATH=...                    (a Chromium other than Playwright's own)
//
// Get the server with `go install github.com/livekit/livekit-server/cmd/server@v1.8.4` or the
// livekit/livekit-server container image. Nothing here runs in CI.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { build } from 'esbuild';
import { chromium, type Page } from 'playwright';
import {
  PLATFORM_DEFAULTS,
  sessionSettings,
  type LearnerChoice,
  type LiveSettings
} from '../../packages/live/src/policy.ts';
import { joinToken, type LiveRole } from '../../packages/live/src/token.ts';

const BIN = process.env['LIVEKIT_BIN'] ?? 'livekit-server';
const SECONDS = Number(process.env['SPIKE_SECONDS'] ?? 60);
const WARM_UP = 15;
// The server's --dev keys; a real server's keys live in the session service's secrets.
const KEY = 'devkey';
const SECRET = 'secret';
const LIVEKIT = 'ws://127.0.0.1:7880';
const CAMERAS = ['desk', 'face'];
const COACH_MAIN = 'desk';

const TESTS: Record<string, { label: string; settings: LiveSettings }> = {
  A: {
    label: 'View choice off, adaptive off',
    settings: sessionSettings(PLATFORM_DEFAULTS, { viewChoice: false, adaptive: false })
  },
  B: {
    label: 'View choice on, adaptive off',
    settings: sessionSettings(PLATFORM_DEFAULTS, { adaptive: false })
  },
  C: {
    label: 'View choice off, adaptive on',
    settings: sessionSettings(PLATFORM_DEFAULTS, { viewChoice: false })
  },
  D: { label: 'Both on', settings: sessionSettings(PLATFORM_DEFAULTS) }
};

// Phones show the main view about 360 device pixels wide (FR-9 matches the level to it); one
// learner watches on a laptop.
const PHONE = 360;
const LEARNERS: { label: string; choice: LearnerChoice }[] = [
  { label: "Phone, coach's view", choice: { viewWidth: PHONE } },
  { label: 'Phone, swapped main view', choice: { viewWidth: PHONE, main: 'face' } },
  { label: 'Phone, two views', choice: { viewWidth: PHONE, extra: 'face' } },
  {
    label: 'Phone, data saver, two views',
    choice: { viewWidth: PHONE, dataSaver: true, extra: 'face' }
  },
  { label: "Laptop, coach's view", choice: { viewWidth: 1280 } },
  { label: 'Audio + code only', choice: { audioOnly: true } }
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForPort(port: number) {
  for (let i = 0; i < 100; i++) {
    const ok = await new Promise<boolean>((resolve) => {
      const s = connect(port, '127.0.0.1', () => {
        s.end();
        resolve(true);
      });
      s.on('error', () => resolve(false));
    });
    if (ok) return;
    await sleep(200);
  }
  throw new Error(`nothing listening on ${port}`);
}

async function main() {
  const server = spawn(BIN, ['--dev', '--bind', '127.0.0.1'], { stdio: 'ignore' });
  server.on('error', (e) => {
    console.error(`Could not start ${BIN}: ${e.message}. Set LIVEKIT_BIN.`);
    process.exit(1);
  });
  await waitForPort(7880);

  const bundle = await build({
    entryPoints: [new URL('./page.ts', import.meta.url).pathname],
    bundle: true,
    format: 'esm',
    write: false,
    minify: true
  });
  const js = bundle.outputFiles[0]?.text ?? '';
  const web = createServer((req, res) => {
    if (req.url === '/page.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(js);
    } else {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>spike</title><script type="module" src="/page.js"></script>');
    }
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  const address = web.address();
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

  const browser = await chromium.launch({
    ...(process.env['CHROMIUM_PATH'] ? { executablePath: process.env['CHROMIUM_PATH'] } : {}),
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream']
  });
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(origin);
    await page.waitForFunction(() => 'spike' in window);
    return page;
  };
  const token = (room: string, role: LiveRole, n: number) =>
    joinToken({
      apiKey: KEY,
      apiSecret: SECRET,
      identity: `${role}-${n}`,
      name: `${role} ${n}`,
      role,
      room
    });
  const bytes = (p: Page) =>
    p.evaluate(() =>
      (
        window as unknown as { spike: { bytes(): Promise<{ sent: number; received: number }> } }
      ).spike.bytes()
    );

  const results: Record<string, { coachMbps: number; learners: number[] }> = {};
  for (const [id, test] of Object.entries(TESTS)) {
    const room = `spike-${id}`;
    const coach = await open();
    await coach.evaluate(
      async (o) =>
        (window as unknown as { spike: { coach(o: unknown): Promise<unknown> } }).spike.coach(o),
      {
        url: LIVEKIT,
        token: await token(room, 'coach', 0),
        settings: test.settings,
        cameras: CAMERAS
      }
    );
    const learners: Page[] = [];
    for (const [n, l] of LEARNERS.entries()) {
      const page = await open();
      await page.evaluate(
        async (o) =>
          (window as unknown as { spike: { learner(o: unknown): Promise<unknown> } }).spike.learner(
            o
          ),
        {
          url: LIVEKIT,
          token: await token(room, 'learner', n),
          settings: test.settings,
          cameras: CAMERAS,
          coachMain: COACH_MAIN,
          choice: l.choice
        }
      );
      learners.push(page);
    }
    await sleep(WARM_UP * 1000);
    const before = await Promise.all([coach, ...learners].map(bytes));
    await sleep(SECONDS * 1000);
    const after = await Promise.all([coach, ...learners].map(bytes));
    const delta = after.map((a, i) => ({
      sent: a.sent - (before[i]?.sent ?? 0),
      received: a.received - (before[i]?.received ?? 0)
    }));
    results[id] = {
      coachMbps: ((delta[0]?.sent ?? 0) * 8) / SECONDS / 1_000_000,
      // Megabytes for a 30-minute session.
      learners: delta.slice(1).map((d) => (d.received * (1800 / SECONDS)) / 1_000_000)
    };
    console.error(`Test ${id} done`);
    for (const p of [coach, ...learners]) await p.context().close();
  }

  const ids = Object.keys(TESTS);
  const f = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));
  const lines = [
    `Measured over ${SECONDS} s per test on one machine (localhost), scaled to a 30-minute session.`,
    '',
    `| Learner (MB per 30 min) | ${ids.map((id) => `${id}: ${TESTS[id]?.label}`).join(' | ')} |`,
    `|---|${ids.map(() => '---:').join('|')}|`,
    ...LEARNERS.map(
      (l, i) => `| ${l.label} | ${ids.map((id) => f(results[id]?.learners[i] ?? 0)).join(' | ')} |`
    ),
    `| **Coach upload (Mbps)** | ${ids.map((id) => (results[id]?.coachMbps ?? 0).toFixed(2)).join(' | ')} |`,
    `| **Server traffic out, 50 learners like these (GB per 30 min)** | ${ids
      .map((id) => {
        const l = results[id]?.learners ?? [];
        return (((l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)) * 50) / 1000).toFixed(2);
      })
      .join(' | ')} |`
  ];
  console.log(lines.join('\n'));
  await browser.close();
  web.close();
  server.kill();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
