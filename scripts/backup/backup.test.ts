// Backups and the restore drill (resilience and security RS-8, RS-9). The guards always run; the
// full round trip (a real Postgres, encrypted dump, restore into a scratch database) runs wherever
// Postgres's server and age are installed, and is skipped otherwise.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const here = import.meta.dirname;
const backup = join(here, 'backup.sh');
const drill = join(here, 'restore-drill.sh');
const run = (script: string, env: Record<string, string>) =>
  spawnSync('bash', [script], {
    env: { PATH: process.env['PATH'] ?? '', ...env },
    encoding: 'utf8'
  });

describe('backup scripts: guards', () => {
  it('backup needs a database, keys and a destination', () => {
    expect(run(backup, {}).status).not.toBe(0);
    expect(run(backup, { BACKUP_DB_URL: 'x', BACKUP_AGE_RECIPIENTS: 'y' }).status).toBe(2);
  });

  it('the drill refuses without the scratch confirmation, or against the live database', () => {
    const base = {
      RESTORE_FROM: '/nowhere',
      AGE_IDENTITY: '/nowhere',
      RESTORE_DB_URL: 'postgres://a/b'
    };
    const r1 = run(drill, base);
    expect(r1.status).toBe(3);
    expect(r1.stderr).toMatch(/RESTORE_CONFIRM=scratch/);
    const r2 = run(drill, { ...base, RESTORE_CONFIRM: 'scratch', BACKUP_DB_URL: 'postgres://a/b' });
    expect(r2.status).toBe(3);
    expect(r2.stderr).toMatch(/live database/);
  });

  it('the nightly workflow is off until its secrets exist and never runs for pull requests', () => {
    const wf = readFileSync(join(here, '../../.github/workflows/backup.yml'), 'utf8');
    expect(wf).toMatch(/schedule:/);
    expect(wf).not.toMatch(/pull_request/);
    expect(wf).toMatch(/BACKUP_DB_URL != ''/);
    expect(wf).toMatch(/permissions:\s*\n\s*contents: read/);
    // The private key never goes to the platform: only public keys (recipients) are configured.
    expect(wf).not.toMatch(/AGE_IDENTITY|AGE-SECRET-KEY/);
  });
});

// Find a Postgres server and age; as root, Postgres runs as the postgres user.
const bin = [
  '/usr/lib/postgresql/17/bin',
  '/usr/lib/postgresql/16/bin',
  '/usr/lib/postgresql/15/bin'
].find((d) => existsSync(join(d, 'initdb')));
const has = (cmd: string) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;
const root = process.getuid?.() === 0;
const canRun =
  bin !== undefined && has('age') && has('pg_dump') && has('psql') && (!root || has('runuser'));
const asPg = (cmd: string, args: string[]) =>
  root ? execFileSync('runuser', ['-u', 'postgres', '--', cmd, ...args]) : execFileSync(cmd, args);

describe.skipIf(!canRun)('backup scripts: a real round trip', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rfa-backup-'));
  const port = String(56000 + Math.floor(Math.random() * 900));
  const url = (db: string) => `postgresql://postgres@/${db}?host=${dir}&port=${port}`;
  const psql = (db: string, sql: string) =>
    execFileSync(
      'psql',
      [url(db), '--no-psqlrc', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql],
      {
        encoding: 'utf8'
      }
    );

  beforeAll(() => {
    chmodSync(dir, 0o777);
    asPg(join(bin ?? '', 'initdb'), ['-D', join(dir, 'data'), '-A', 'trust', '-U', 'postgres']);
    asPg(join(bin ?? '', 'pg_ctl'), [
      '-D',
      join(dir, 'data'),
      '-w',
      '-l',
      join(dir, 'log'),
      '-o',
      `-k ${dir} -p ${port} -c listen_addresses=''`,
      'start'
    ]);
    psql('postgres', 'create database live');
    psql('postgres', 'create database scratch');
    psql(
      'live',
      `create schema auth; create table auth.users(id int primary key); insert into auth.users values (1),(2);
       create table public.learners(id int primary key, user_id int references auth.users, nickname text);
       insert into public.learners values (1, 1, 'PLAINTEXTNICK'), (2, 2, 'Kea');`
    );
    execFileSync('age-keygen', ['-o', join(dir, 'key.txt')], { stdio: 'ignore' });
  }, 60_000);

  afterAll(() => {
    try {
      asPg(join(bin ?? '', 'pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('copies encrypted, restores into scratch and matches the counts; a changed file is refused', () => {
    const pub = execFileSync('age-keygen', ['-y', join(dir, 'key.txt')], {
      encoding: 'utf8'
    }).trim();
    const b = run(backup, {
      BACKUP_DB_URL: url('live'),
      BACKUP_AGE_RECIPIENTS: pub,
      BACKUP_DIR: join(dir, 'out')
    });
    expect(b.stderr).toBe('');
    expect(b.status).toBe(0);
    const night = join(dir, 'out', readdirSync(join(dir, 'out'))[0] ?? '');
    const manifest = JSON.parse(readFileSync(join(night, 'manifest.json'), 'utf8')) as {
      rows: Record<string, number>;
    };
    expect(manifest.rows).toEqual({ 'auth.users': 2, 'public.learners': 2 });
    // Encrypted: the nickname is not in the file.
    expect(readFileSync(join(night, 'db.dump.age')).includes('PLAINTEXTNICK')).toBe(false);

    const env = {
      RESTORE_FROM: night,
      AGE_IDENTITY: join(dir, 'key.txt'),
      RESTORE_DB_URL: url('scratch'),
      RESTORE_CONFIRM: 'scratch'
    };
    const d = run(drill, env);
    expect(d.status).toBe(0);
    expect(d.stdout).toMatch(/Tables: 2, missing 0, counts differ 0/);
    expect(d.stdout).toMatch(/\| passed \|/);
    expect(psql('scratch', 'select nickname from public.learners order by id')).toBe(
      'PLAINTEXTNICK\nKea\n'
    );
    // Running it again on the same scratch database works too (it is emptied first).
    expect(run(drill, env).status).toBe(0);

    writeFileSync(join(night, 'db.dump.age'), 'changed');
    const bad = run(drill, env);
    expect(bad.status).toBe(4);
    expect(bad.stderr).toMatch(/Checksum differs/);
  }, 120_000);
});
