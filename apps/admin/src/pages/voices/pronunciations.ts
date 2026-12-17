// Configuration → Voices → Download (voice VO-a2b, VO-6): one language's pronunciation list as the
// JSON `npm run voice-make -- --pronunciations <file>` reads, for making files on our own machine.
import type { APIRoute } from 'astro';
import { canEditPronunciations } from '../../lib/roles';
import { pronunciationExport, type VoiceOverview } from '../../lib/voice';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canEditPronunciations(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const language = (url.searchParams.get('language') ?? '').trim().toLowerCase();
  if (!/^[a-z]{2,3}$/.test(language)) {
    return new Response('Choose a language code, e.g. en.', { status: 400 });
  }
  const { data, error } = await locals.supabase.rpc('voice_overview');
  if (error) return new Response('Could not read the list.', { status: 502 });
  const list = pronunciationExport((data as VoiceOverview | null)?.pronunciations ?? [], language);
  return new Response(`${JSON.stringify(list, null, 2)}\n`, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="pronunciations-${language}.json"`,
      'cache-control': 'no-store'
    }
  });
};
