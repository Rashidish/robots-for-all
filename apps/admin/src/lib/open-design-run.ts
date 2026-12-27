// Open designs OD-b3 (docs/specs/open-designs.md OD-15; funders register §12a, option 1): the
// finder's run on its own, every 30 days. The admin Worker's cron asks every day at 02:30 SAST;
// the database starts a run only when one is due (the legal switch open_designs_finder on, the
// last run 30 days ago or more), and the run does the same work as *Run the finder* on Open
// designs: finder, as the database role od_finder, whose token is OPEN_DESIGNS_RUN_KEY. That role
// can only run the od_run_ wrappers (migration 0529): it adds candidates and rechecks for a person
// to review, and nothing else. No AI is called and nothing is sent (acceptance 6).
// Private class (the back office).
import type { Fetch } from './funder-collect';
import { todaySA } from './funders';
import { GitHub } from './github';
import {
  designFromSource,
  type FinderResult,
  type FinderSource,
  type LibraryDesign,
  normaliseUrl,
  type Rpc,
  runFinder
} from './open-design-finder';
import { OPEN_DESIGN } from './withdraw';

export interface FinderRunEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  OPEN_DESIGNS_RUN_KEY?: string;
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_INSTALLATION_ID?: string;
  GITHUB_REPO?: string;
}

/** The finder's functions and the run's wrapper for each (migration 0529). */
export const FINDER_WRAPPERS: Record<string, string> = {
  od_run_start: 'od_run_start',
  od_finder_source_read: 'od_run_source_read',
  od_finder_known: 'od_run_known',
  od_finder_save: 'od_run_save',
  od_recheck_save: 'od_run_recheck_save',
  od_finder_finish: 'od_run_finish'
};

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
    const name = FINDER_WRAPPERS[fn];
    if (!name) throw new Error(`the finder's run can't call ${fn}`);
    const r = await fetcher(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.OPEN_DESIGNS_RUN_KEY}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(args)
    });
    if (!r.ok) throw new Error(`${name} failed (${r.status})`);
    const text = await r.text();
    return text ? (JSON.parse(text) as unknown) : null;
  };
}

/** What od_run_start gives back when a run is due. */
interface Started {
  run: string;
  pages_per_run: number;
  sources: FinderSource[];
}

/** Reads the library's designs from the repository, as the finder page does. */
export type LibraryReader = () => Promise<LibraryDesign[]>;

/** The library from the GitHub App in the Worker's secrets, or none while it isn't set up. */
export function libraryFromEnv(env: FinderRunEnv): LibraryReader {
  return async () => {
    const { GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_INSTALLATION_ID, GITHUB_REPO } = env;
    if (!GITHUB_APP_ID || !GITHUB_APP_PRIVATE_KEY || !GITHUB_INSTALLATION_ID) return [];
    const gh = new GitHub({
      appId: GITHUB_APP_ID,
      privateKey: GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, '\n'),
      installationId: GITHUB_INSTALLATION_ID,
      repo: GITHUB_REPO ?? 'Rashidish/robots-for-all'
    });
    const designs: LibraryDesign[] = [];
    for (const id of await gh.listDirs(OPEN_DESIGN.list.folder)) {
      const d = designFromSource(id, (await gh.readFile(OPEN_DESIGN.path(id))).text);
      if (d) designs.push(d);
    }
    return designs;
  };
}

/**
 * The daily ask: a finder run when one is due. Returns null, doing nothing, while the key or
 * Supabase's address is unset, or when the database says no run is due.
 */
export async function finderRun(
  env: FinderRunEnv,
  fetcher: Fetch,
  library: LibraryReader,
  now = new Date()
): Promise<FinderResult | null> {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, OPEN_DESIGNS_RUN_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !OPEN_DESIGNS_RUN_KEY) return null;
  const rpc = finderRpc({ SUPABASE_URL, SUPABASE_ANON_KEY, OPEN_DESIGNS_RUN_KEY }, fetcher);
  const started = (await rpc('od_run_start', {})) as Started | null;
  if (!started?.run) return null;
  // Without the library the run still reads; the register's own duplicate check stays.
  const designs = await library().catch(() => [] as LibraryDesign[]);
  return runFinder(
    {
      run: started.run,
      sources: started.sources,
      library: designs.flatMap((d) => normaliseUrl(d.url) ?? []),
      designs,
      pagesPerRun: started.pages_per_run
    },
    rpc,
    fetcher,
    todaySA(now)
  );
}
