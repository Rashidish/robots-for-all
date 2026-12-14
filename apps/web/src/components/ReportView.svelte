<script lang="ts">
  // Report entries (assessment spec §5.8, FR-R4; ASM-7b): each learner's subject entries for the
  // terms a DH has signed off (ASM-7a): the term %, the national code with its description, and
  // the teacher's comment. A learner on this phone sees their own; otherwise the adult's account
  // (a parent sees their children's). Parents reach it from the link in their inbox message,
  // which never carries the entry itself. Nicknames only.
  import { onMount } from 'svelte';
  import { levelKey } from '../../../../packages/assess/src/calc';
  import { browserClient } from '../account/client';
  import { browserStore, currentLearner } from '../learner/sessions';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Entry {
    learner_id: string;
    nickname: string;
    school: string;
    class_name: string;
    language: string;
    year: number;
    term: number;
    percent: number;
    code: number;
    comment: string | null;
    signed_at: string;
  }
  let entries = $state<Entry[] | null>(null);
  let message = $state('');

  async function asLearner(): Promise<Entry[] | null> {
    const id = currentLearner(sessionStorage, Date.now());
    if (!id) return null;
    const me = (await browserStore().all()).find((s) => s.learnerId === id);
    if (!me) return null;
    const res = await fetch('/db/rest/v1/rpc/my_subject_entries', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${me.token}`,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: '{}'
    });
    return res.ok ? ((await res.json()) as Entry[]) : null;
  }

  onMount(async () => {
    try {
      entries =
        (await asLearner()) ?? (await browserClient().rpc<Entry[]>('my_subject_entries')) ?? [];
    } catch {
      message = t('report_sign_in');
    }
  });

  // One section per learner, in the order the server gives (nickname, newest term first).
  const learners = $derived(
    (entries ?? []).reduce<{ id: string; nickname: string; rows: Entry[] }[]>((acc, e) => {
      const last = acc[acc.length - 1];
      if (last && last.id === e.learner_id) last.rows.push(e);
      else acc.push({ id: e.learner_id, nickname: e.nickname, rows: [e] });
      return acc;
    }, [])
  );
</script>

{#if message}
  <p>{message}</p>
  <p><a href="/account/">{t('report_account')}</a> · <a href="/class/">{t('report_learner')}</a></p>
{:else if entries === null}
  <p>{t('report_loading')}</p>
{:else if entries.length === 0}
  <p>{t('report_none')}</p>
{:else}
  {#each learners as l (l.id)}
    <section>
      <h2>{l.nickname}</h2>
      <ul class="rows">
        {#each l.rows as e (`${e.class_name}:${e.year}:${e.term}`)}
          <li>
            <p>
              <strong>
                {fill(t('report_term_line'), { name: e.school, term: e.term, year: e.year })}
              </strong><br />
              {e.class_name}
            </p>
            <p>
              {fill(t('report_mark'), { percent: e.percent, code: e.code })} · {t(levelKey(e.code))}
            </p>
            {#if e.comment}<p class="comment" lang={e.language}>{e.comment}</p>{/if}
            <p class="muted">{fill(t('report_signed'), { date: e.signed_at.slice(0, 10) })}</p>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  .rows p {
    margin-block: 0.25rem;
    overflow-wrap: anywhere;
  }
  .comment {
    white-space: pre-line;
  }
</style>
