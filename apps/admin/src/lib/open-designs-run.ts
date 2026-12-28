// Open designs OD-b3 (open designs spec OD-15; the owner chose option 1 for scheduled back-office
// jobs, funders register §12a): the finder on its own. Every day at 02:00 UTC (04:00 SAST) the
// admin Worker's cron asks the database whether a run is due (the legal switch
// open_designs_finder on, and no run in the last 30 days); if so it runs the same work as *Run the
// finder* on Open designs: finder, as the database role od_finder, whose token is
// OPEN_DESIGNS_RUN_KEY. That role can only run the od_run_ wrappers (migration 0533): it adds
// candidate cards and recheck results and nothing else. No AI calls. Private class (the back
// office).
import type { Fetch } from './funder-collect';
import { todaySA } from './funders';
import { GitHub } from './github';
import {
  designFromSource,
  type FinderPlan,
  type FinderResult,
  type FinderSource,
  type LibraryDesign,
  normaliseUrl,
  runFinder
} from './open-design-finder';
import { OPEN_DESIGN } from './review';

export interface FinderRunEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  OPEN_DESIGNS_RUN_KEY?: string;
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_INSTALLATION_ID?: string;
  GITHUB_REPO?: string;
}

/** The finder's functions and the run's wrapper for each (migration 0533). */
export const WRAPPERS: Record<string, string> = {
  od_run_start: 'od_run_start',
  od_finder_caps: 'od_run_caps',
  od_sources: 'od_run_sources',
  od_finder_source_read: 'od_run_source_read',
  od_finder_known: 'od_run_known',
  od_finder_save: 'od_run_save',
  od_recheck_save: 'od_run_recheck_save',
  od_finder_finish: 'od_run_finish'
};
/** The wrappers that take no arguments. */
const NO_ARGS = new Set(['od_run_start', 'od_run_caps', 'od_run_sources']);

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/**
 * Calls the database as od_finder, through Supabase's API: only the wrappers, never another
 * function (an unknown name is refused here as well as in the database).
 */
export function finderRpc(
  env: { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; OPEN_DESIGNS_RUN_KEY: string },
  fetcher: Fetch
): Rpc {
  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  return async (fn, args) => {
    const name = WRAPPERS[fn];
    if (!name) throw new Error(`the finder's run can't call ${fn}`);
    const r = await fetcher(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.OPEN_DESIGNS_RUN_KEY}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(NO_ARGS.has(name) ? {} : args)
    });
    if (!r.ok) throw new Error(`${name} failed (${r.status})`);
    const text = await r.text();
    return text ? (JSON.parse(text) as unknown) : null;
  };
}

/**
 * The library's designs from the repository: their source links, so the finder never brings one
 * back, and each design's link and licence for the recheck (OD-20). None while GitHub is unset.
 */
export async function libraryDesigns(gh: GitHub | null): Promise<LibraryDesign[]> {
  if (!gh) return [];
  const designs: LibraryDesign[] = [];
  for (const id of await gh.listDirs(OPEN_DESIGN.list.folder)) {
    const d = designFromSource(id, (await gh.readFile(OPEN_DESIGN.path(id))).text);
    if (d) designs.push(d);
  }
  return designs;
}

/** The GitHub App from the Worker's own env (the cron has no Astro context), or null. */
export function githubFrom(env: FinderRunEnv): GitHub | null {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY || !env.GITHUB_INSTALLATION_ID) return null;
  return new GitHub({
    appId: env.GITHUB_APP_ID,
    privateKey: env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, '\n'),
    installationId: env.GITHUB_INSTALLATION_ID,
    repo: env.GITHUB_REPO || 'Rashidish/robots-for-all'
  });
}

interface Caps {
  sources_per_run: number;
  pages_per_run: number;
}

/**
 * The daily check and, when one is due, one finder run. Returns null, doing nothing, while the
 * key or Supabase's address is unset, or when no run is due.
 */
export async function scheduledFinder(
  env: FinderRunEnv,
  fetcher: Fetch,
  designs: () => Promise<LibraryDesign[]> = () => libraryDesigns(githubFrom(env)),
  now = new Date()
): Promise<FinderResult | null> {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, OPEN_DESIGNS_RUN_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !OPEN_DESIGNS_RUN_KEY) return null;
  const rpc = finderRpc({ SUPABASE_URL, SUPABASE_ANON_KEY, OPEN_DESIGNS_RUN_KEY }, fetcher);
  const run = (await rpc('od_run_start', {})) as string | null;
  if (!run) return null;
  const caps = (await rpc('od_finder_caps', {})) as Caps | null;
  const sources = ((await rpc('od_sources', {})) as FinderSource[] | null) ?? [];
  const library = await designs();
  const plan: FinderPlan = {
    run,
    sources: sources.slice(0, caps?.sources_per_run ?? 10),
    library: library.flatMap((d) => normaliseUrl(d.url) ?? []),
    designs: library,
    pagesPerRun: caps?.pages_per_run ?? 60
  };
  return runFinder(plan, rpc, fetcher, todaySA(now));
}
