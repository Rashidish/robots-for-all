// Cloudflare Worker entry for the AI helper (route robotsforall.org.za/helper/*), its daily job
// and, every five minutes, the community project library's AI judge (project library PL-a2) and
// the back office's CAPS code suggestions (caps-reference CR-5) and foundations' AI lesson
// drafts (foundations FO-26 to FO-29), AI checks of hand-ins (submissions SUB-4a), the AI's first
// score of remote builds (SUB-4d3) and AI first moderation of formal tasks and marking
// (assessment ASM-8a, ASM-8b), and AI drafts of adapted open designs (open designs OD-14).
import { CAPS_SCHEMA, runCapsSuggest } from './caps.ts';
import { CHECK_SCHEMA, runChecks } from './checks.ts';
import { type DailyEnv, runDaily } from './daily.ts';
import { DRAFT_SCHEMA, runFoundationDrafts } from './draft.ts';
import { handle } from './handler.ts';
import { MARK_REVIEW_SCHEMA, runMarkReviews } from './markReview.ts';
import { runOpenDesignDrafts } from './od-draft.ts';
import { BUILD_SCHEMA, runRemoteBuilds } from './remote-builds.ts';
import { CHECKLIST_SCHEMA, type JudgeEnv, runJudge } from './judge.ts';
import { anthropicJudge } from './providers/anthropic.ts';
import { TASK_REVIEW_SCHEMA, runTaskReviews } from './taskReview.ts';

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
      const drafter = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, DRAFT_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runFoundationDrafts(env, {
          fetch,
          now: Date.now,
          ...(drafter ? { judge: drafter } : {})
        })
      );
      ctx.waitUntil(
        runOpenDesignDrafts(env, {
          fetch,
          now: Date.now,
          ...(drafter ? { judge: drafter } : {})
        })
      );
      const checker = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, CHECK_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runChecks(env, { fetch, now: Date.now, ...(checker ? { judge: checker } : {}) })
      );
      const scorer = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, BUILD_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runRemoteBuilds(env, { fetch, now: Date.now, ...(scorer ? { judge: scorer } : {}) })
      );
      const moderator = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, TASK_REVIEW_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runTaskReviews(env, { fetch, now: Date.now, ...(moderator ? { judge: moderator } : {}) })
      );
      const marker = env.ANTHROPIC_API_KEY
        ? anthropicJudge(env.ANTHROPIC_API_KEY, MARK_REVIEW_SCHEMA)
        : undefined;
      ctx.waitUntil(
        runMarkReviews(env, { fetch, now: Date.now, ...(marker ? { judge: marker } : {}) })
      );
      return;
    }
    ctx.waitUntil(runDaily(env, { fetch, now: Date.now }));
  }
};
