<script lang="ts">
  // Moderation by people at school (assessment ASM-6c1; FR-Q2 without AI, FR-Q4; §4.5 H-1, H-2),
  // for a DH or the principal who doesn't teach the class: choose a sample of marked learners, see
  // each one's work and the teacher's mark, record your own mark and a note (a separate layer: the
  // teacher's marks never change here), then sign a report with an outcome. Nicknames and Learner
  // IDs only. Needs a connection.
  import type { AccountClient } from '../account/client';
  import { badgeSwitchOn } from '../account/badge-switches';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
    onchange: () => void;
  }
  let { client, labels, allocationId, onchange }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  // Moderation by people is a sub-switch of formal assessment (MOD-g4ai, site switch
  // school_moderation): off, no new moderation starts; an open one can still be marked and signed.
  const startOn = badgeSwitchOn('school-moderation');
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Candidate {
    learner_id: string;
    nickname: string;
    learner_code: string;
    status: string;
    percent: number | null;
  }
  interface Sampled extends Candidate {
    feedback: string | null;
    hand_in_id: string | null;
    moderated: number | null;
    note: string | null;
  }
  interface Mod {
    id: string;
    layer: string;
    outcome: string | null;
    report: string | null;
    staff_code: string | null;
    signed_at: string | null;
    teacher_done_at: string | null;
    sample: Sampled[];
  }
  interface Item {
    type: string;
    body: string | null;
    sheet_code: string | null;
    runs: boolean | null;
    object_key: string | null;
    description: string | null;
  }

  let mods = $state<Mod[] | null>(null);
  let candidates = $state<Candidate[]>([]);
  let chosen = $state<string[]>([]);
  let entered = $state<Record<string, { percent: string; note: string }>>({});
  let work = $state<Record<string, { items: Item[]; photos: Record<string, string> } | null>>({});
  let outcome = $state('accept');
  let report = $state('');
  let typed = $state('');
  let busy = $state(false);
  let message = $state('');

  // This panel is the school's own moderation; reports from outside show in the markbook.
  const open = $derived(mods?.find((m) => m.layer === 'school' && !m.signed_at) ?? null);
  const last = $derived(mods?.find((m) => m.layer === 'school' && m.signed_at) ?? null);
  const suggested = $derived(Math.max(3, Math.ceil(candidates.length / 10)));

  const said = (err: unknown) =>
    err instanceof Error && err.message === 'recent sign-in needed'
      ? t('task_signoff_recent')
      : err instanceof Error && err.message
        ? err.message
        : t('account_error');
  const value = (status: string | null, percent: number | null) =>
    status === 'marked'
      ? `${Math.round(percent ?? 0)}%`
      : status
        ? t(`task_mark_status_${status}`)
        : '–';

  async function load() {
    try {
      const [m, c] = await Promise.all([
        client.rpc<Mod[] | null>('task_moderations', { p_allocation: allocationId }),
        client.rpc<Candidate[] | null>('moderation_candidates', { p_allocation: allocationId })
      ]);
      mods = m ?? [];
      candidates = c ?? [];
      for (const s of mods.find((x) => x.layer === 'school' && !x.signed_at)?.sample ?? []) {
        entered[s.learner_id] ??= {
          percent: s.moderated === null ? '' : String(s.moderated),
          note: s.note ?? ''
        };
      }
    } catch (err) {
      message = said(err);
    }
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await fn();
      message = done;
      await load();
      onchange();
    } catch (err) {
      message = said(err);
    } finally {
      busy = false;
    }
  }

  async function seeWork(s: Sampled) {
    if (!s.hand_in_id) return;
    work[s.learner_id] = null;
    try {
      const [sub] = await client.select<{ submission_items: Item[] }>(
        'submissions',
        'submission_items(type,body,sheet_code,runs,object_key,description)',
        `id=eq.${s.hand_in_id}`
      );
      const items = sub?.submission_items ?? [];
      const keys = items.flatMap((i) => (i.type === 'photo' && i.object_key ? [i.object_key] : []));
      work[s.learner_id] = { items, photos: keys.length ? await client.fileLinks(keys) : {} };
    } catch {
      message = t('task_mark_evidence_online');
    }
  }

  const saveMark = (m: Mod, s: Sampled) => {
    const e = entered[s.learner_id];
    const p = Number(e?.percent);
    if (!e || e.percent === '' || !Number.isFinite(p) || p < 0 || p > 100) {
      message = t('task_moderation_percent_bad');
      return;
    }
    void act(
      () =>
        client.rpc('save_moderation_mark', {
          p_moderation: m.id,
          p_learner: s.learner_id,
          p_percent: p,
          p_note: e.note
        }),
      t('task_moderation_saved')
    );
  };
</script>

<details
  class="moderation"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !mods && load()}
>
  <summary>{t('task_moderation_title')}</summary>
  <p class="muted">{t('task_moderation_about')}</p>
  {#if last}
    <p>
      {fill(t('task_moderation_last'), {
        date: (last.signed_at ?? '').slice(0, 10),
        staff: last.staff_code ?? ''
      })}
      · {t(`task_moderation_outcome_${last.outcome}`)}
      {#if last.outcome !== 'accept'}
        · {last.teacher_done_at ? t('task_moderation_teacher_done') : t('task_moderation_waiting')}
      {/if}
    </p>
    <p class="report">{last.report}</p>
  {/if}
  {#if mods && !open && !startOn}
    <p>{t('task_moderation_off')}</p>
  {:else if mods && !open}
    {#if candidates.length === 0}
      <p>{t('task_moderation_none_marked')}</p>
    {:else}
      <fieldset>
        <legend>{fill(t('task_moderation_choose'), { n: suggested })}</legend>
        {#each candidates as c (c.learner_id)}
          <label class="pick">
            <input type="checkbox" value={c.learner_id} bind:group={chosen} />
            {c.nickname} · {c.learner_code} · {value(c.status, c.percent)}
          </label>
        {/each}
      </fieldset>
      <button
        type="button"
        class="button"
        disabled={busy || chosen.length === 0}
        onclick={() =>
          act(
            () => client.rpc('start_moderation', { p_allocation: allocationId, p_sample: chosen }),
            t('task_moderation_started')
          )}
      >
        {t('task_moderation_start')}
      </button>
    {/if}
  {/if}
  {#if open}
    {@const m = open}
    <ul class="rows">
      {#each m.sample as s (s.learner_id)}
        {@const e = entered[s.learner_id]}
        <li>
          <p>
            <strong>{s.nickname}</strong> · {s.learner_code} ·
            {fill(t('task_moderation_teacher_mark'), { mark: value(s.status, s.percent) })}
          </p>
          {#if s.feedback}<p class="report">{s.feedback}</p>{/if}
          {#if s.hand_in_id}
            {#if work[s.learner_id] === undefined}
              <button type="button" class="plain" onclick={() => seeWork(s)}>
                {t('task_moderation_see_work')}
              </button>
            {:else if work[s.learner_id]}
              {@const w = work[s.learner_id]}
              <section class="evidence" aria-label={t('task_mark_evidence')}>
                {#each w?.items ?? [] as i, n (n)}
                  {#if i.type === 'notes'}
                    <p class="report">{i.body}</p>
                  {:else if i.type === 'answer_sheet'}
                    <p>{t('task_mark_sheet')} <code>{i.sheet_code}</code></p>
                  {:else if i.type === 'code'}
                    <p>{i.runs ? t('task_mark_runs') : t('task_mark_program')}</p>
                  {:else if i.type === 'photo' && i.object_key && w?.photos[i.object_key]}
                    <img
                      src={w.photos[i.object_key]}
                      alt={i.description ?? ''}
                      width="160"
                      height="120"
                    />
                  {/if}
                {/each}
              </section>
            {/if}
          {:else}
            <p class="muted">{t('task_mark_no_hand_in')}</p>
          {/if}
          {#if e}<form
              onsubmit={(ev) => {
                ev.preventDefault();
                saveMark(m, s);
              }}
            >
              <label for={`mp-${s.learner_id}`}>{t('task_moderation_your_mark')}</label>
              <input
                id={`mp-${s.learner_id}`}
                type="number"
                inputmode="decimal"
                min="0"
                max="100"
                step="0.5"
                bind:value={e.percent}
              />
              <label for={`mn-${s.learner_id}`}>{t('task_moderation_note')}</label>
              <input id={`mn-${s.learner_id}`} maxlength="500" bind:value={e.note} />
              <button type="submit" class="plain" disabled={busy}>
                {t('task_moderation_save')}
              </button>
              {#if s.moderated !== null}
                <span class="muted">
                  {fill(t('task_moderation_saved_mark'), { mark: `${s.moderated}%` })}
                </span>
              {/if}
            </form>{/if}
        </li>
      {/each}
    </ul>
    <form
      class="sign"
      onsubmit={(ev) => {
        ev.preventDefault();
        void act(
          () =>
            client.rpc('sign_moderation', {
              p_moderation: m.id,
              p_outcome: outcome,
              p_report: report,
              p_typed_name: typed
            }),
          t('task_moderation_signed')
        );
      }}
    >
      <fieldset>
        <legend>{t('task_moderation_outcome')}</legend>
        {#each ['accept', 'adjust', 'remark'] as o (o)}
          <label class="pick">
            <input type="radio" name={`out-${m.id}`} value={o} bind:group={outcome} />
            {t(`task_moderation_outcome_${o}`)}
          </label>
        {/each}
      </fieldset>
      <label for={`rep-${m.id}`}>{t('task_moderation_report')}</label>
      <textarea
        id={`rep-${m.id}`}
        required
        minlength="10"
        maxlength="3000"
        rows="4"
        bind:value={report}></textarea>
      <p class="muted">{t('task_signoff_confirm')}</p>
      <label for={`mname-${m.id}`}>{t('task_signoff_name')}</label>
      <input
        id={`mname-${m.id}`}
        required
        minlength="2"
        maxlength="60"
        autocomplete="name"
        bind:value={typed}
      />
      <button class="button" type="submit" disabled={busy}>{t('task_moderation_sign')}</button>
    </form>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
  }
  .rows p,
  .report {
    overflow-wrap: anywhere;
  }
  .report {
    white-space: pre-line;
  }
  .pick {
    display: block;
  }
  input:not([type='checkbox'], [type='radio']),
  textarea {
    inline-size: 100%;
    font: inherit;
  }
  .evidence img {
    max-inline-size: 100%;
    block-size: auto;
  }
</style>
