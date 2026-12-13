<script lang="ts">
  // Formal assessment enrolment for a school (assessment spec §5.11, FR-E1–E3, E5, E7; ASM-3a).
  // The principal reads the compliance statement and accepts it, which turns formal assessment on,
  // and chooses whether to store admission numbers. Every change is in the opt-in record (Staff
  // IDs). AI first moderation and scanned scripts need the district's agreement (ASM-3b): off here.
  import type { AccountClient } from '../account/client';
  import ModuleNotice from './ModuleNotice.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    verified: boolean;
  }
  let { client, labels, orgId, verified }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
  const day = (iso: string | null) => (iso ?? '').slice(0, 10);

  interface Status {
    active: boolean;
    formal: boolean;
    statement_version: string | null;
    current_version: string;
    needs_acceptance: boolean;
    accepted_at: string | null;
    accepted_by_code: string | null;
    admission_numbers: boolean;
    ai_moderation: boolean;
    scans: boolean;
    withdrawn_at: string | null;
    i_am_principal: boolean;
  }
  interface LogRow {
    at: string;
    staff_code: string | null;
    change: string;
    statement_version: string | null;
  }

  interface District {
    email: string;
    scans: boolean;
    created_at: string;
    expires_at: string;
    mailed: boolean;
    decision: 'agreed' | 'declined' | null;
    decided_at: string | null;
    decided_name: string | null;
    ended_at: string | null;
    ended_by: string | null;
  }

  let status = $state<Status | null>(null);
  let district = $state<District | null>(null);
  let email = $state('');
  let askScans = $state(false);
  let told = $state(false);
  let log = $state<LogRow[]>([]);
  let read = $state(false);
  let admission = $state(false);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    try {
      const [rows, entries, asked] = await Promise.all([
        client.rpc<Status[]>('formal_status', { p_org: orgId }),
        client.rpc<LogRow[]>('formal_log', { p_org: orgId }),
        client.rpc<District[]>('district_status', { p_org: orgId })
      ]);
      status = rows[0] ?? null;
      log = entries ?? [];
      district = asked?.[0] ?? null;
      admission = status?.admission_numbers ?? false;
    } catch {
      message = t('account_error');
    }
  }

  function toggle(e: Event) {
    if ((e.currentTarget as HTMLDetailsElement).open && !loaded) {
      loaded = true;
      void load();
    }
  }

  async function act(fn: string, args: Record<string, unknown>) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, { p_org: orgId, ...args });
      read = false;
      await load();
      message = t('formal_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  function accept(e: SubmitEvent) {
    e.preventDefault();
    if (!status || !read) return;
    void act('accept_formal', {
      p_version: status.current_version,
      p_admission_numbers: admission
    });
  }

  /** An open request: asked, not answered, not ended, not expired. */
  const waiting = $derived(
    district !== null &&
      district.decision === null &&
      district.ended_at === null &&
      district.expires_at > new Date().toISOString()
  );

  function askDistrict(e: SubmitEvent) {
    e.preventDefault();
    void act('request_district_agreement', {
      p_email: email.trim(),
      p_scans: askScans,
      p_parents_told: told
    }).then(() => (email = ''));
  }

  function aiOff() {
    if (confirm(t('formal_ai_off_confirm')))
      void act('set_ai_options', { p_ai: false, p_scans: false, p_parents_told: false });
  }

  function districtLine(d: District): string {
    if (d.decision === 'agreed' && !d.ended_at)
      return fill(t('formal_district_agreed'), {
        date: day(d.decided_at),
        name: d.decided_name ?? ''
      });
    if (d.decision === 'declined')
      return fill(t('formal_district_declined'), { date: day(d.decided_at) });
    if (d.ended_at) return fill(t('formal_district_ended'), { date: day(d.ended_at) });
    return fill(t('formal_district_waiting'), {
      email: d.email,
      date: day(d.created_at),
      expires: day(d.expires_at)
    });
  }

  function withdraw() {
    if (confirm(t('formal_withdraw_confirm'))) void act('withdraw_formal', {});
  }
</script>

<details class="class" ontoggle={toggle}>
  <summary>{t('formal_title')}</summary>
  <p>{t('formal_about')}</p>
  <ModuleNotice
    module="formal_assessment"
    token={async () => (await client.session())?.accessToken ?? null}
    {labels}
  />
  <p><a href="/school-statement/">{t('formal_read_statement')}</a></p>
  {#if !verified}
    <p>{t('formal_verified_only')}</p>
  {:else if status}
    {#if status.active}
      <p>
        {fill(t('formal_status_on'), {
          version: status.statement_version ?? '',
          date: day(status.accepted_at),
          staff: status.accepted_by_code ?? ''
        })}
      </p>
      <p>{status.admission_numbers ? t('formal_admission_on') : t('formal_admission_off')}</p>
    {:else if status.needs_acceptance}
      <p>{t('formal_status_renew')}</p>
    {:else}
      <p>{t('formal_status_off')}</p>
      {#if status.withdrawn_at}
        <p>{fill(t('formal_status_withdrawn'), { date: day(status.withdrawn_at) })}</p>
      {/if}
    {/if}
    {#if status.active}
      <h4>{t('formal_district_title')}</h4>
      {#if status.ai_moderation}
        <p>{t('formal_ai_on')}</p>
        {#if status.scans}<p>{t('formal_scans_on')}</p>{/if}
      {/if}
      {#if district}<p>{districtLine(district)}</p>{/if}
      {#if district && waiting && !district.mailed}
        <p class="muted">{t('formal_district_not_mailed')}</p>
      {/if}
      {#if status.i_am_principal && status.ai_moderation}
        <p class="field">
          <input id={`formal-told-${orgId}`} type="checkbox" bind:checked={told} />
          <label for={`formal-told-${orgId}`}>{t('formal_district_told')}</label>
        </p>
        <p class="actions">
          <button
            type="button"
            class="button"
            disabled={busy || (!status.scans && !told)}
            onclick={() =>
              act('set_ai_options', { p_ai: true, p_scans: !status?.scans, p_parents_told: told })}
          >
            {status.scans ? t('formal_scans_turn_off') : t('formal_scans_turn_on')}
          </button>
          <button type="button" class="plain danger" disabled={busy} onclick={aiOff}>
            {t('formal_ai_turn_off')}
          </button>
        </p>
      {:else if status.i_am_principal}
        <p>{t('formal_district_about')}</p>
        <form onsubmit={askDistrict}>
          <label for={`formal-email-${orgId}`}>{t('formal_district_email')}</label>
          <input
            id={`formal-email-${orgId}`}
            type="email"
            required
            maxlength="200"
            autocomplete="off"
            bind:value={email}
          />
          <p class="field">
            <input id={`formal-scans-${orgId}`} type="checkbox" bind:checked={askScans} />
            <label for={`formal-scans-${orgId}`}>{t('formal_district_scans')}</label>
          </p>
          {#if askScans}
            <p class="field">
              <input id={`formal-told-${orgId}`} type="checkbox" bind:checked={told} />
              <label for={`formal-told-${orgId}`}>{t('formal_district_told')}</label>
            </p>
          {/if}
          <button class="button" type="submit" disabled={busy || (askScans && !told)}>
            {t('formal_district_send')}
          </button>
        </form>
      {/if}
    {:else}
      <p class="muted">{t('formal_ai_later')}</p>
    {/if}

    {#if status.i_am_principal}
      {#if status.active}
        <p class="field">
          <input id={`formal-adm-${orgId}`} type="checkbox" bind:checked={admission} />
          <label for={`formal-adm-${orgId}`}>{t('formal_accept_admission')}</label>
        </p>
        <p class="actions">
          <button
            type="button"
            class="button"
            disabled={busy || admission === status.admission_numbers}
            onclick={() => act('set_admission_numbers', { p_on: admission })}
          >
            {t('formal_set_admission')}
          </button>
          <button type="button" class="plain danger" disabled={busy} onclick={withdraw}>
            {t('formal_withdraw')}
          </button>
        </p>
      {:else}
        <form onsubmit={accept}>
          <p class="field">
            <input id={`formal-read-${orgId}`} type="checkbox" required bind:checked={read} />
            <label for={`formal-read-${orgId}`}>
              {fill(t('formal_accept_read'), { version: status.current_version })}
            </label>
          </p>
          <p class="field">
            <input id={`formal-adm-${orgId}`} type="checkbox" bind:checked={admission} />
            <label for={`formal-adm-${orgId}`}>{t('formal_accept_admission')}</label>
          </p>
          <button class="button" type="submit" disabled={busy || !read}>
            {t('formal_accept')}
          </button>
        </form>
      {/if}
    {:else}
      <p class="muted">{t('formal_principal_only')}</p>
    {/if}

    {#if log.length}
      <h4>{t('formal_record_title')}</h4>
      <ul>
        {#each log as row, i (i)}
          <li>
            {day(row.at)} · {row.staff_code ?? ''} ·
            {row.change === 'accepted'
              ? fill(t('formal_record_accepted'), { version: row.statement_version ?? '' })
              : t(`formal_record_${row.change}`)}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .field {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
  }
  .field input {
    margin-block-start: 0.3rem;
  }
</style>
