<script lang="ts">
  // The school assessment plan (assessment spec §5.2, FR-P4; ASM-4a): the published programmes of
  // the schools the signed-in person belongs to. A learner on this phone sees theirs; otherwise
  // the adult's account (a parent sees their children's schools, staff their own).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { byTerm, type PlanSlot } from '../account/programme';
  import { browserStore, currentLearner } from '../learner/sessions';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Plan {
    school: string;
    year: number;
    grade: number;
    slots: PlanSlot[];
    published_at: string;
    ai_moderation?: boolean;
    scans?: boolean;
  }
  let plans = $state<Plan[] | null>(null);
  let message = $state('');

  async function asLearner(): Promise<Plan[] | null> {
    const id = currentLearner(sessionStorage, Date.now());
    if (!id) return null;
    const me = (await browserStore().all()).find((s) => s.learnerId === id);
    if (!me) return null;
    const res = await fetch('/db/rest/v1/rpc/my_assessment_plans', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${me.token}`,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: '{}'
    });
    return res.ok ? ((await res.json()) as Plan[]) : null;
  }

  onMount(async () => {
    try {
      plans = (await asLearner()) ?? (await browserClient().rpc<Plan[]>('my_assessment_plans'));
    } catch {
      message = t('plan_sign_in');
    }
  });

  const gradeName = (g: number) =>
    g === 0 ? t('programme_grade_r') : fill(t('programme_grade'), { grade: g });
</script>

{#if message}
  <p>{message}</p>
  <p><a href="/account/">{t('plan_account')}</a> · <a href="/class/">{t('plan_learner')}</a></p>
{:else if plans === null}
  <p>{t('plan_loading')}</p>
{:else if plans.length === 0}
  <p>{t('plan_none')}</p>
{:else}
  {#each plans as p, i (i)}
    <section>
      <h2>{p.school} · {p.year} · {gradeName(p.grade)}</h2>
      <p class="muted">{fill(t('plan_published'), { date: p.published_at.slice(0, 10) })}</p>
      <!-- FR-E6: parents are told whether AI first moderation and scans are used. -->
      <p>{p.ai_moderation ? t('plan_notice_ai') : t('plan_notice_none')}</p>
      {#if p.scans}<p>{t('plan_notice_scans')}</p>{/if}
      {#each byTerm(p.slots) as [term, list] (term)}
        <h3>{fill(t('programme_term'), { term })}</h3>
        <ul>
          {#each list as s (s.id)}
            <li>
              {fill(t('programme_week_n'), { week: s.week })} · {t(`programme_type_${s.type}`)}:
              {s.title}
            </li>
          {/each}
        </ul>
      {/each}
    </section>
  {/each}
{/if}
