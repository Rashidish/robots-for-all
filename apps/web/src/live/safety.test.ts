import { describe, expect, it } from 'vitest';
import { coachStage, report, reportError, type CoachCheck } from './safety';

describe('safeguarding on the site (LS-7c1)', () => {
  it('sends a report with the words trimmed and cut, or none', async () => {
    const sent: unknown[] = [];
    const f = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response('7', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await report(f, 't', 's1', 'safety', '  Help  ')).toEqual({ ok: true, value: 7 });
    await report(f, 't', 's1', 'other', '   ');
    await report(f, 't', 's1', 'other', 'x'.repeat(600));
    expect(sent[0]).toEqual({ p_session: 's1', p_kind: 'safety', p_body: 'Help' });
    expect((sent[1] as { p_body: unknown }).p_body).toBeNull();
    expect((sent[2] as { p_body: string }).p_body).toHaveLength(500);
  });

  it('says why a report did not go', () => {
    expect(reportError('offline')).toBe('live_offline');
    expect(reportError('live sessions: you have reported this session three times')).toBe(
      'live_report_limit'
    );
    expect(reportError('42501')).toBe('live_report_failed');
  });

  it('knows where a would-be coach stands', () => {
    const row = (over: Partial<CoachCheck>): CoachCheck => ({
      applied_at: 'x',
      verified: false,
      revoked: false,
      kind: 'identity',
      about: '',
      required: true,
      done: false,
      ...over
    });
    expect(coachStage([])).toBe('new');
    expect(coachStage([row({})])).toBe('checking');
    expect(coachStage([row({ verified: true })])).toBe('verified');
    expect(coachStage([row({ revoked: true })])).toBe('stopped');
    expect(coachStage([row({ applied_at: null })])).toBe('new');
  });
});
