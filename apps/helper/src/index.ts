// Cloudflare Worker entry for the AI helper (route robotsforall.org.za/helper/*), its daily job
// and, every five minutes, the community project library's AI judge (project library PL-a2) and
// the back office's CAPS code suggestions (caps-reference CR-5).
import { CAPS_SCHEMA, runCapsSuggest } from './caps.ts';
import { type DailyEnv, runDaily } from './daily.ts';
import { handle } from './handler.ts';
import { CHECKLIST_SCHEMA, type JudgeEnv, runJudge } from './judge.ts';
import { anthropicJudge } from './providers/anthropic.ts';

export const JUDGE_CRON = '*/5 * * * *';

export default {
  fetch: (request: Request, env: DailyEnv) => handle(request, env, { fetch, now: Date.now }),
  scheduled: (
    event: { cron: string },
    env: DailyEnv & JudgeEnv,
    ctx: { waitUntil(p: Promise<unknown>): void }
  ) => {
    if (event.cron === JUDGE_CRON) {
      const judge = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, CHECKLIST_SCHEMA)
        : undefined;
      ctx.waitUntil(runJudge(env, { fetch, now: Date.now, ...(judge ? { judge } : {}) }));
      const caps = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, CAPS_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runCapsSuggest(env, { fetch, now: Date.now, ...(caps ? { judge: caps } : {}) })
      );
      return;
    }
    ctx.waitUntil(runDaily(env, { fetch, now: Date.now }));
  }
};
