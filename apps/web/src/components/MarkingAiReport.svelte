<script lang="ts">
  // AI first moderation of marking in the markbook (assessment ASM-8b2, §6.3): the class teacher
  // asks once every learner is marked; the report shows each learner's mark beside the rule flags
  // and the AI's view, the suggested sample for the DH, and the teacher's response per learner.
  // Shown only while the `ai_moderation` switch is on for the school (opt-in B). Advice only: the
  // teacher's marks don't change and the DH moderates. The SMT says whether they agree with each
  // view of the AI (ASM-8c2, §6.5): falling agreement turns the task type to advisory only or off.
  // Needs a connection.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
    /** Nicknames by learner id, from the markbook (the report itself carries no names). */
    names: Record<string, string>;
  }
  let { client, labels, allocationId, names }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface State {
    open: boolean;
    can_ask: boolean;
    requested_at: string | null;
    smt: boolean;
    mode: 'live' | 'advisory' | 'off';
  }
  interface Row {
    learner_id: string;
    status: string;
    percent: number | null;
    flags: string[];
    for_ai: boolean;
    view: 'agree' | 'higher' | 'lower' | 'unsure' | null;
    ai_percent: number | null;
    note: string | null;
    in_sample: boolean;
    response: string | null;
    agreed: boolean | null;
  }
  let state = $state<State | null>(null);
  let rows = $state<Row[]>([]);
  let drafts = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');

  async function load() {
    try {
      const [s] = (await client.rpc<State[] | null>('marking_ai_state', {
        p_allocation: allocationId
      })) ?? [null];
      state = s ?? null;
      if (state?.requested_at) {
        rows =
          (await client.rpc<Row[] | null>('marking_ai_report', { p_allocation: allocationId })) ??
          [];
        drafts = Object.fromEntries(rows.map((r) => [r.learner_id, r.response ?? '']));
      }
    } catch {
      // Offline, or not open for this school.
    }
  }
  load();

  async function run(fn: () => Promise<string>) {
    busy = true;
    message = '';
    try {
      message = await fn();
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
  const ask = () =>
    run(async () => {
      const n = await client.rpc<number>('request_ai_marking_review', {
        p_allocation: allocationId
      });
      return fill(t('task_aimark_asked'), { n });
    });
  const respond = (learner: string) =>
    run(async () => {
      await client.rpc('respond_ai_marking', {
        p_allocation: allocationId,
        p_learner: learner,
        p_response: drafts[learner] ?? ''
      });
      return t('task_aimark_saved');
    });
  const agree = (learner: string, yes: boolean) =>
    run(async () => {
      await client.rpc('agree_ai_mark', {
        p_allocation: allocationId,
        p_learner: learner,
        p_agree: yes
      });
      return t('task_aimark_agree_saved');
    });
  const mark = (r: Row) =>
    r.status === 'marked' ? `${Math.round(r.percent ?? 0)}%` : t(`task_mark_status_${r.status}`);
  const sampled = $derived(rows.filter((r) => r.in_sample).length);
</script>

{#if state?.open}
  <section class="aimark card" data-testid="marking-ai" aria-label={t('task_aimark_title')}>
    <h5>{t('task_aimark_title')}</h5>
    {#if !state.requested_at}
      <p class="muted">{t('task_aimark_about')}</p>
    {:else}
      <p class="muted">
        {fill(t('task_aimark_requested'), { date: state.requested_at.slice(0, 10) })}
        {t('task_aimark_note')}
      </p>
      {#if state.mode !== 'live'}
        <p class="mode" role="note">{t(`task_ai_mode_${state.mode}`)}</p>
      {/if}
      <p>{fill(t('task_aimark_count'), { n: sampled })}</p>
      <ul>
        {#each rows as r (r.learner_id)}
          <li class:sample={r.in_sample}>
            <p>
              <strong>{names[r.learner_id] ?? '–'}</strong>
              · {fill(t('task_aimark_mark'), { was: mark(r) })}
              {#if r.in_sample}<span class="chip">{t('task_aimark_sample')}</span>{/if}
            </p>
            {#if r.flags.length}
              <p class="flags">
                {#each r.flags as f (f)}<span class="flag">
                    {t(`task_aimark_flag_${f}`)}
                  </span>{/each}
              </p>
            {/if}
            <p>
              {#if r.view}
                {fill(t(`task_aimark_view_${r.view}`), {
                  now: `${Math.round(r.ai_percent ?? 0)}%`
                })}
                {#if r.note}<br /><span class="muted">{r.note}</span>{/if}
                {#if state.smt}
                  {@const id = r.learner_id}
                  <span class="agree" role="group" aria-label={t('task_aimark_agree_q')}>
                    {t('task_aimark_agree_q')}
                    <button
                      type="button"
                      class="plain"
                      aria-pressed={r.agreed === true}
                      disabled={busy}
                      onclick={() => agree(id, true)}
                    >
                      {t('task_ai_agree')}
                    </button>
                    <button
                      type="button"
                      class="plain"
                      aria-pressed={r.agreed === false}
                      disabled={busy}
                      onclick={() => agree(id, false)}
                    >
                      {t('task_ai_disagree')}
                    </button>
                  </span>
                {/if}
              {:else if r.for_ai}
                <span class="muted">{t('task_aimark_waiting')}</span>
              {:else}
                <span class="muted">{t('task_aimark_rules_only')}</span>
              {/if}
            </p>
            {#if state.can_ask && (r.in_sample || r.response)}
              {@const id = r.learner_id}
              <label>
                {t('task_aimark_response')}
                <textarea rows="2" maxlength="300" bind:value={drafts[id]}></textarea>
              </label>
              <button type="button" class="plain" disabled={busy} onclick={() => respond(id)}>
                {t('task_aimark_respond')}
              </button>
            {:else if r.response}
              <p class="response">{t('task_aimark_response')}: {r.response}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if state.can_ask}
      <p>
        <button type="button" class="button" disabled={busy} onclick={ask}>
          {t(state.requested_at ? 'task_aimark_ask_again' : 'task_aimark_ask')}
        </button>
      </p>
    {/if}
    {#if message}<p role="status">{message}</p>{/if}
  </section>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    padding-block: 0.5rem;
    border-block-start: 1px solid var(--color-border);
    overflow-wrap: anywhere;
  }
  li.sample {
    border-inline-start: 4px solid var(--color-gold);
    padding-inline-start: 0.5rem;
  }
  li p {
    margin: 0.25rem 0;
  }
  .chip,
  .flag {
    display: inline-block;
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .chip {
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
  }
  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .flag {
    border: 1px solid var(--color-border);
  }
  label {
    display: block;
  }
  textarea {
    display: block;
    inline-size: 100%;
    box-sizing: border-box;
  }
  .response {
    white-space: pre-line;
  }
  .agree {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    margin-block-start: 0.25rem;
  }
  .agree [aria-pressed='true'] {
    font-weight: 700;
    text-decoration: underline;
  }
  .mode {
    border-inline-start: 4px solid var(--color-accent);
    padding-inline-start: 0.5rem;
  }
</style>
