// Awarding badges automatically (M5 FR-19a, step 7b). The rules live in packages/badges; the
// live badges, lessons and sheet totals come from the site's /badges.json, so only what the site
// shows is awarded. Each award gets a verification code. A badge is awarded once (award_badge ignores repeats; a revoked one stays
// revoked), and each parent is emailed "<nickname> earned <badge>", never the certificate name.
import {
  type BadgeRecord,
  type ChallengeFacts,
  earns,
  type LessonFacts,
  lessonResults,
  type Rule
} from '../../../packages/badges/src/badge';
import { type Deps, type Env, rpc } from './handler';
import { type Mailer, words } from './mail';

interface BadgeIndex {
  badges: { id: string; rule: Rule }[];
  lessons: LessonFacts[];
  boxes: Record<string, number>;
  /** Try it challenges on the site (TI-14); missing from an older site. */
  challenges?: ChallengeFacts[];
}

let cached: { at: number; index: BadgeIndex } | null = null;

/** The site's badge index, kept for 10 minutes. */
export async function badgeIndex(env: Env, deps: Deps): Promise<BadgeIndex | null> {
  if (cached && deps.now() - cached.at < 10 * 60_000) return cached.index;
  try {
    const res = await deps.fetch(`${env.SITE_URL ?? 'https://robotsforall.org.za'}/badges.json`);
    if (!res.ok) return null;
    cached = { at: deps.now(), index: (await res.json()) as BadgeIndex };
    return cached.index;
  } catch {
    return null;
  }
}
export const forgetBadgeIndex = () => {
  cached = null;
};

export { lessonResults };

const ruleVersion = async (rule: Rule) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rule)))
    ).slice(0, 4),
    (b) => b.toString(16).padStart(2, '0')
  ).join('');

/** Awards every badge this learner has newly earned; emails their parents. Returns the new ones. */
export async function checkLearner(
  learner: string,
  env: Env,
  deps: Deps,
  mailer: Mailer | null
): Promise<string[]> {
  const index = await badgeIndex(env, deps);
  if (!index) return [];
  const records = await rpc<BadgeRecord[]>(env, deps, 'badge_records', { p_learner: learner });
  if (!records.ok) return [];
  const results = lessonResults(records.body, index.boxes);
  // Solved Try it challenges (migration 0209), only when a badge counts them.
  const challenges = index.challenges ?? [];
  let solved: string[] = [];
  if (index.badges.some((b) => b.rule.kind === 'challenges_solved')) {
    const got = await rpc<{ challenge_id: string }[]>(env, deps, 'badge_challenges', {
      p_learner: learner
    });
    solved = got.ok && Array.isArray(got.body) ? got.body.map((r) => r.challenge_id) : [];
  }
  const awarded: string[] = [];
  for (const badge of index.badges) {
    if (!earns(badge.rule, results, index.lessons, challenges, solved)) continue;
    const made = await rpc<string | null>(env, deps, 'award_badge', {
      p_learner: learner,
      p_badge: badge.id,
      p_rule_version: await ruleVersion(badge.rule)
    });
    if (made.ok && made.body) {
      awarded.push(badge.id);
      // Its verification code (FR-29), naming the school or club (or Robots For All).
      const label = await rpc<string>(env, deps, 'certificate_label', { p_learner: learner });
      await rpc(env, deps, 'issue_certificate_code', {
        p_award: made.body,
        p_label: label.ok && label.body ? label.body : 'Robots For All'
      });
    }
  }
  if (awarded.length > 0 && mailer) {
    const parents = await rpc<{ email: string; nickname: string; language: string }[]>(
      env,
      deps,
      'learner_guardian_emails',
      { p_learner: learner }
    );
    for (const p of parents.ok ? parents.body : []) {
      const names = awarded
        .map((id) => words(p.language, `badge_${id.replace(/-/g, '_')}_name`, {}))
        .join(', ');
      const values = {
        nickname: p.nickname,
        badges: names,
        link: `${env.SITE_URL ?? 'https://robotsforall.org.za'}/account/`
      };
      await mailer
        .send(
          p.email,
          words(p.language, 'email_badge_subject', values),
          words(p.language, 'email_badge_body', values)
        )
        .catch(() => false);
    }
  }
  return awarded;
}
