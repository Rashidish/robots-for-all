// Partners and funders register FR-b2c1 (docs/specs/funders-register.md §12a): the weekly read on
// its own. Monday 03:00 SAST the admin Worker's cron trigger runs the same work as *Read now* on
// Funder feeds and pages (sources not read in six days, at most ten, then the funding inbox's
// waiting mail) as the database role fr_collector, whose token is FUNDERS_RUN_KEY. That role can
// only run the fr_run_ wrappers (migration 0528): it adds cards to check and nothing else. Nothing
// is sent and no AI is called (FR-19, FR-27). Private class (the back office).
import {
  runCollectors,
  runInbox,
  type Fetch,
  type InboxMail,
  type Plan,
  type Rpc,
  type RunResult
} from './funder-collect';
import { todaySA } from './funders';

export interface WeeklyEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  FUNDERS_RUN_KEY?: string;
}

/** The collectors' functions and the weekly read's wrapper for each (migration 0528). */
export const WRAPPERS: Record<string, string> = {
  fr_collect_plan: 'fr_run_plan',
  fr_unseen: 'fr_run_unseen',
  fr_mark_seen: 'fr_run_mark_seen',
  fr_collect_card: 'fr_run_collect_card',
  fr_collect_low: 'fr_run_collect_low',
  fr_collector_checked: 'fr_run_collector_checked',
  fr_inbox_waiting: 'fr_run_inbox_waiting',
  fr_inbox_taken: 'fr_run_inbox_taken',
  fr_run_finished: 'fr_run_finished'
};
/** The wrappers that choose their own limits, so they take no arguments. */
const NO_ARGS = new Set(['fr_run_plan', 'fr_run_inbox_waiting']);

/**
 * Calls the database as fr_collector, through Supabase's API: only the wrappers, never another
 * function (an unknown name is refused here as well as in the database).
 */
export function runRpc(env: Required<WeeklyEnv>, fetcher: Fetch): Rpc {
  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  return async (fn, args) => {
    const name = WRAPPERS[fn];
    if (!name) throw new Error(`the weekly read can't call ${fn}`);
    const r = await fetcher(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.FUNDERS_RUN_KEY}`,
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
 * One weekly read: the feeds and pages due, then the funding inbox, then the heartbeat and audit
 * row. Returns null, doing nothing, while the key or Supabase's address is unset.
 */
export async function weeklyRead(
  env: WeeklyEnv,
  fetcher: Fetch,
  now = new Date()
): Promise<RunResult | null> {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, FUNDERS_RUN_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !FUNDERS_RUN_KEY) return null;
  const rpc = runRpc({ SUPABASE_URL, SUPABASE_ANON_KEY, FUNDERS_RUN_KEY }, fetcher);
  const today = todaySA(now);
  const plan = (await rpc('fr_collect_plan', {})) as Plan;
  const web = await runCollectors(plan, rpc, fetcher, today);
  const mails = ((await rpc('fr_inbox_waiting', {})) as InboxMail[] | null) ?? [];
  const mail = await runInbox(mails, plan, rpc, today);
  const result: RunResult = {
    checked: web.checked + mail.checked,
    cards: web.cards + mail.cards,
    low: web.low + mail.low,
    problems: [...web.problems, ...mail.problems]
  };
  await rpc('fr_run_finished', {
    p: {
      checked: result.checked,
      cards: result.cards,
      low: result.low,
      problems: result.problems.length
    }
  });
  return result;
}
