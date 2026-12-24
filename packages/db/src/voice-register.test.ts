// Voice VO-a1 (migration 0249; docs/specs/voice.md VO-2, VO-6, VO-10): the voice register and the
// pronunciation list. A voice makes files only with a recorded licence that allows commercial
// redistribution; Piper, XTTS, F5-TTS, MMS and VoiceStudio can't (0430); never a child's voice; owners change the
// register, content editors the pronunciations; admins only read; every change is audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const STRANGER = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const KOKORO = {
  id: 'kokoro-heart',
  name: 'Kokoro Heart',
  provider: 'kokoro',
  kind: 'ai',
  languages: ['en'],
  licence_name: 'Apache 2.0',
  licence_url: 'https://www.apache.org/licenses/LICENSE-2.0',
  commercial_ok: true
};
const save = (who: string, voice: Record<string, unknown>, reason = 'adding our English voice') =>
  t.as(who, `select public.voice_save($1::jsonb, $2)`, [JSON.stringify(voice), reason]);
const usable = async (id: string) =>
  (await t.as<{ ok: boolean }>(ROOT, `select public.voice_usable($1) as ok`, [id]))[0]?.ok;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [EDITOR]: 'editor@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('the voice register (VO-2, VO-10)', () => {
  it('makes a voice usable only with a recorded licence that allows commercial use', async () => {
    await save(ROOT, KOKORO);
    expect(await usable('kokoro-heart')).toBe(true);
    await save(ROOT, { ...KOKORO, commercial_ok: false }, 'licence under review again');
    expect(await usable('kokoro-heart')).toBe(false);
    await expect(
      save(ROOT, { ...KOKORO, id: 'no-licence', licence_name: '', licence_url: '' })
    ).rejects.toThrow(/record the licence/);
    expect(await usable('nobody')).toBe(false);
  });

  it('refuses Piper, XTTS, F5-TTS, MMS and VoiceStudio as usable voices (0430)', async () => {
    for (const provider of ['piper', 'xtts', 'f5-tts', 'mms', 'voicestudio']) {
      await expect(save(ROOT, { ...KOKORO, id: `try-${provider}`, provider })).rejects.toThrow(
        /licences allow commercial use/
      );
    }
    // Kept in the register for later, not usable.
    await save(ROOT, { ...KOKORO, id: 'piper-later', provider: 'piper', commercial_ok: false });
    expect(await usable('piper-later')).toBe(false);
  });

  it('never takes a child’s voice: recordings and clones need an adult, clones consent', async () => {
    const person = { ...KOKORO, id: 'reader', provider: 'studio', kind: 'recorded' };
    await expect(save(ROOT, person)).rejects.toThrow();
    await save(ROOT, { ...person, adult_confirmed: true });
    const clone = { ...KOKORO, id: 'owner-clone', owner_clone: true, adult_confirmed: true };
    await expect(save(ROOT, clone)).rejects.toThrow();
    await save(ROOT, { ...clone, clone_consent_on: '2026-12-16' });
    expect(await usable('owner-clone')).toBe(true);
  });

  it('lets only owners change it, with a reason, and audits each change', async () => {
    await expect(save(EDITOR, KOKORO)).rejects.toThrow(/only an owner/);
    await expect(save(ROOT, KOKORO, 'short')).rejects.toThrow(/reason/);
    await save(ROOT, KOKORO);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'voice.register_saved'`
    );
    expect(audit[0]?.n).toBe(1);
  });
});

describe('the pronunciation list (VO-6)', () => {
  it('keeps one way to say each word per language, changed by content editors', async () => {
    await t.as(EDITOR, `select public.voice_pronunciation_save('en', 'micro:bit', 'micro bit')`);
    await t.as(EDITOR, `select public.voice_pronunciation_save('en', 'Micro:bit', 'my-crow bit')`);
    await t.as(EDITOR, `select public.voice_pronunciation_save('zu', 'micro:bit', 'mayikhro bit')`);
    const [view] = await t.as<{ v: { pronunciations: { language: string; say_as: string }[] } }>(
      EDITOR,
      `select public.voice_overview() as v`
    );
    expect(view?.v.pronunciations.map((p) => `${p.language}:${p.say_as}`)).toEqual([
      'en:my-crow bit',
      'zu:mayikhro bit'
    ]);
    const [row] = await t.owner<{ id: string }>(
      `select id from public.voice_pronunciations where language = 'zu'`
    );
    await t.as(EDITOR, `select public.voice_pronunciation_delete($1)`, [row?.id]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'voice.pronunciation%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'voice.pronunciation_saved',
      'voice.pronunciation_saved',
      'voice.pronunciation_saved',
      'voice.pronunciation_deleted'
    ]);
  });

  it('is closed to anyone without a back-office role', async () => {
    await save(ROOT, KOKORO);
    await expect(
      t.as(STRANGER, `select public.voice_pronunciation_save('en', 'rand', 'rand')`)
    ).rejects.toThrow(/owner or content editor/);
    await expect(t.as(STRANGER, `select public.voice_overview()`)).rejects.toThrow(/admins/);
    const rows = await t.as(STRANGER, `select * from public.voice_register`);
    expect(rows).toEqual([]);
  });
});
