<script lang="ts">
  // Sign-off for the school's DH or principal (assessment ASM-6a; FR-Q2's sign-off, FR-R2,
  // FR-M5): every task given to a class with how far its marking is; a task whose learners are all
  // marked, excused or missing is signed off with a recent sign-in, the name typed as on the
  // account, and the Staff ID. Changes teachers ask for after sign-off wait here, with the old and
  // new values and why; someone other than the one who asked approves or declines them.
  // Moderation by people (ASM-6c1) opens under each task for a DH or principal who doesn't
  // teach the class. Nicknames only.
  import type { AccountClient } from '../account/client';
  import Moderation from './Moderation.svelte';
  import ModeratorLinks from './ModeratorLinks.svelte';
  import Irregularities from './Irregularities.svelte';
  import PaperOnline from './PaperOnline.svelte';
  import FormalArchive from './FormalArchive.svelte';
  import TermSignOffs from './TermSignOffs.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Task {
    allocation_id: string;
    class_name: string;
    title: string;
    given: number;
    marked: number;
    signed_at: string | null;
    signed_staff: string | null;
    moderation: 'open' | 'waiting' | 'done' | null;
    may_moderate: boolean;
  }
  interface Change {
    id: string;
    class_name: string;
    title: string;
    nickname: string;
    old_status: string;
    old_percent: number | null;
    status: string;
    percent: number | null;
    why: string;
    requested_staff: string;
    requested_at: string;
    mine: boolean;
  }

  let tasks = $state<Task[] | null>(null);
  let changes = $state<Change[]>([]);
  let signing = $state<string | null>(null);
  let typed = $state('');
  let busy = $state(false);
  let message = $state('');

  const said = (err: unknown) =>
    err instanceof Error && err.message === 'recent sign-in needed'
      ? t('task_signoff_recent')
      : err instanceof Error && err.message
        ? err.message
        : t('account_error');

  async function load() {
    try {
      const [a, b] = await Promise.all([
        client.rpc<Task[] | null>('school_signoffs', { p_org: orgId }),
        client.rpc<Change[] | null>('school_mark_changes', { p_org: orgId })
      ]);
      tasks = a ?? [];
      changes = b ?? [];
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
      signing = null;
      typed = '';
      await load();
    } catch (err) {
      message = said(err);
    } finally {
      busy = false;
    }
  }

  const value = (status: string, percent: number | null) =>
    status === 'marked' ? `${Math.round(percent ?? 0)}%` : t(`task_mark_status_${status}`);
</script>

<details
  class="signoffs"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !tasks && load()}
>
  <summary>{t('task_signoff_title')}</summary>
  <p class="muted">{t('task_signoff_about')}</p>
  {#if changes.length > 0}
    <h4>{t('task_signoff_changes')}</h4>
    <ul class="rows">
      {#each changes as c (c.id)}
        <li>
          <p>
            <strong>{c.class_name} · {c.title} · {c.nickname}</strong><br />
            {fill(t('task_signoff_change_line'), {
              was: value(c.old_status, c.old_percent),
              now: value(c.status, c.percent),
              staff: c.requested_staff
            })}
          </p>
          <p class="why">{c.why}</p>
          {#if c.mine}
            <p class="muted">{t('task_signoff_not_yours')}</p>
          {:else}
            <p class="actions">
              <button
                type="button"
                class="button"
                disabled={busy}
                onclick={() =>
                  act(
                    () => client.rpc('decide_mark_change', { p_change: c.id, p_approve: true }),
                    t('task_signoff_approved')
                  )}
              >
                {t('task_signoff_approve')}
              </button>
              <button
                type="button"
                class="plain"
                disabled={busy}
                onclick={() =>
                  act(
                    () => client.rpc('decide_mark_change', { p_change: c.id, p_approve: false }),
                    t('task_signoff_declined')
                  )}
              >
                {t('task_signoff_decline')}
              </button>
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if tasks && tasks.length === 0}<p>{t('task_signoff_empty')}</p>{/if}
  <ul class="rows">
    {#each tasks ?? [] as x (x.allocation_id)}
      <li>
        <p>
          <strong>{x.class_name} · {x.title}</strong><br />
          {x.signed_at
            ? fill(t('task_signoff_done'), {
                date: x.signed_at.slice(0, 10),
                staff: x.signed_staff ?? ''
              })
            : fill(t('task_signoff_progress'), { n: x.marked, of: x.given })}
          {#if x.moderation}<br />{t(`task_moderation_state_${x.moderation}`)}{/if}
        </p>
        {#if x.may_moderate && !x.signed_at && x.marked > 0}
          <Moderation {client} {labels} allocationId={x.allocation_id} onchange={load} />
        {/if}
        {#if !x.signed_at && x.given > 0 && x.marked >= x.given}
          {#if signing !== x.allocation_id}
            <button type="button" class="plain" onclick={() => (signing = x.allocation_id)}>
              {t('task_signoff_sign')}
            </button>
          {:else}
            <form
              onsubmit={(e) => {
                e.preventDefault();
                void act(
                  () =>
                    client.rpc('sign_off_marks', {
                      p_allocation: x.allocation_id,
                      p_typed_name: typed
                    }),
                  t('task_signoff_signed')
                );
              }}
            >
              <p class="muted">{t('task_signoff_confirm')}</p>
              <label for={`sign-${x.allocation_id}`}>{t('task_signoff_name')}</label>
              <input
                id={`sign-${x.allocation_id}`}
                required
                minlength="2"
                maxlength="60"
                autocomplete="name"
                bind:value={typed}
              />
              <p class="actions">
                <button class="button" type="submit" disabled={busy}>
                  {t('task_signoff_sign')}
                </button>
                <button type="button" class="plain" onclick={() => (signing = null)}>
                  {t('task_cancel')}
                </button>
              </p>
            </form>
          {/if}
        {/if}
      </li>
    {/each}
  </ul>
  {#if tasks}<TermSignOffs {client} {labels} {orgId} />{/if}
  {#if tasks}<ModeratorLinks {client} {labels} {orgId} {tasks} />{/if}
  <Irregularities {client} {labels} {orgId} />
  <PaperOnline {client} {labels} {orgId} />
  <FormalArchive {client} {labels} {orgId} />
  {#if message}<p role="status">{message}</p>{/if}
</details>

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
    overflow-wrap: anywhere;
  }
  .why {
    white-space: pre-line;
  }
  input {
    inline-size: 100%;
    font: inherit;
  }
</style>
