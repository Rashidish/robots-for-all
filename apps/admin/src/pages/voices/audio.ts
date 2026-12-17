// Configuration → Voices → Read to me files (voice VO-a2b2): one recording on main, for a reviewer
// to listen to in the back office. Only narration recordings; nothing else in the repository.
import type { APIRoute } from 'astro';
import { GitHubError } from '../../lib/github';
import { githubFromEnv } from '../../lib/github-env';
import { AUDIO_TYPES, NARRATION_AUDIO } from '../../lib/narration';
import { canSeeNarrations } from '../../lib/roles';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canSeeNarrations(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const path = url.searchParams.get('path') ?? '';
  const m = NARRATION_AUDIO.exec(path);
  if (!m) return new Response('Not a recording.', { status: 400 });
  const gh = githubFromEnv();
  if (!gh) return new Response('GitHub is not set up.', { status: 503 });
  try {
    const bytes = await gh.readBytes(path);
    const ext = path.slice(path.lastIndexOf('.') + 1);
    return new Response(bytes, {
      headers: { 'content-type': AUDIO_TYPES[ext] ?? 'application/octet-stream' }
    });
  } catch (err) {
    const status = err instanceof GitHubError && err.status === 404 ? 404 : 502;
    return new Response('Could not read the recording.', { status });
  }
};
