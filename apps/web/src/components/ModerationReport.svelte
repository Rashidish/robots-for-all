<script lang="ts">
  // The school moderation's report for the class's teacher (assessment ASM-6c1, FR-Q4): the
  // outcome, the developmental feedback, the moderator's mark beside the teacher's for each learner
  // in the sample, and, when the report asks for changes, a button to say they are made (sign-off
  // waits for it). Only the teacher changes their marks (H-1). Needs a connection.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
  }
  let { client, labels, allocationId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Mod {
    id: string;
    layer: string;
    signer: string | null;
    outcome: string | null;
    report: string | null;
    staff_code: string | null;
    signed_at: string | null;
    teacher_done_at: string | null;
    sample: {
      learner_id: string;
      nickname: string;
      status: string | null;
      percent: number | null;
      moderated: number | null;
      note: string | null;
    }[];
  }
  let mod = $state<Mod | null>(null);
  /** Reports from moderators outside the school (cluster, district, province). */
  let outside = $state<Mod[]>([]);
  let busy = $state(false);
  let message = $state('');

  async function load() {
    try {
      const rows = await client.rpc<Mod[] | null>('task_moderations', {
        p_allocation: allocationId
      });
      mod = rows?.find((m) => m.layer === 'school' && m.signed_at) ?? null;
      outside = (rows ?? []).filter((m) => m.layer !== 'school' && m.signed_at);
    } catch {
      // Offline or nothing to show.
    }
  }
  load();

  async function done(id: string) {
    busy = true;
    message = '';
    try {
      await client.rpc('moderation_done', { p_moderation: id });
      message = t('task_moderation_done_saved');
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
  const value = (status: string | null, percent: number | null) =>
    status === 'marked'
      ? `${Math.round(percent ?? 0)}%`
      : status
        ? t(`task_mark_status_${status}`)
        : '–';
</script>

{#if mod || outside.length > 0}
  <section class="moderated" aria-label={t('task_moderation_title')}>
    <h5>{t('task_moderation_title')}</h5>
    {#if mod}<p>
        {fill(t('task_moderation_last'), {
          date: (mod.signed_at ?? '').slice(0, 10),
          staff: mod.staff_code ?? ''
        })}
        · {t(`task_moderation_outcome_${mod.outcome}`)}
      </p>
      <p class="report">{mod.report}</p>
      <ul>
        {#each mod.sample as s (s.learner_id)}
          <li>
            {s.nickname} · {fill(t('task_moderation_side_by_side'), {
              was: value(s.status, s.percent),
              now: s.moderated === null ? '–' : `${Math.round(s.moderated)}%`
            })}
            {#if s.note}<br /><span class="muted">{s.note}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if mod.outcome !== 'accept'}
        {#if mod.teacher_done_at}
          <p class="muted">{t('task_moderation_teacher_done')}</p>
        {:else}
          {@const id = mod.id}
          <p class="muted">{t(`task_moderation_asks_${mod.outcome}`)}</p>
          <button type="button" class="button" disabled={busy} onclick={() => done(id)}>
            {t('task_moderation_done')}
          </button>
        {/if}
      {/if}{/if}
    {#each outside as o (o.id)}
      <p>
        {fill(t('task_moderation_outside'), {
          layer: t(`modlink_layer_${o.layer}`),
          date: (o.signed_at ?? '').slice(0, 10),
          name: o.signer ?? ''
        })}
        · {t(`task_moderation_outcome_${o.outcome}`)}
      </p>
      <p class="report">{o.report}</p>
    {/each}
    {#if message}<p role="status">{message}</p>{/if}
  </section>
{/if}

<style>
  .report {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  ul {
    padding-inline-start: 1.2rem;
  }
</style>
