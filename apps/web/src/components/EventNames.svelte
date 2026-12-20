<script lang="ts">
  // Children's names at events, EN-a (docs/specs/event-names.md EN-1 to EN-3; migration 0319):
  // /competitions/names/?c=<id>, for the event's organiser only. While the legal switch
  // child_names_at_events is on, the organiser asks to show children's names with a
  // justification, where they will show, the least name level and for how long; Robots For All
  // approves or refuses with a reason. Nicknames stay until then, and for every child whose
  // parent has not said Yes (EN-b). The database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { bodyNamesCsv } from '../competitions/event-names';

  interface Request {
    id: string;
    status: 'asked' | 'approved' | 'refused' | 'withdrawn' | 'expired';
    justification: string;
    places: string[];
    name_level: string;
    days: number;
    other_bodies: string | null;
    outside_sa: boolean;
    /** EN-c (migration 0322): the lawyer's check of sending names outside South Africa. */
    transfer_check?: { reference: string; recorded_at: string } | null;
    /** EN-a2 (migration 0324): a link to the rules that need names. */
    rules_link?: string | null;
    decision_reason: string | null;
    names_until: string | null;
  }
  interface View {
    name: string;
    switch_on: boolean;
    live: boolean;
    request: Request | null;
    /** EN-b: children taking part, and the nicknames of those whose parent said Yes. */
    children?: number;
    consented?: string[];
  }
  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  const PLACES = ['results', 'big_screen', 'certificates', 'sheets', 'other_body'] as const;
  const LEVELS = ['first', 'first_initial', 'full'] as const;

  let id = $state('');
  let data = $state<View | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let why = $state('');
  let places = $state<string[]>(['results']);
  let level = $state<string>('first');
  let days = $state(90);
  let bodies = $state('');
  let outside = $state(false);
  let rulesLink = $state('');

  const open = $derived(
    data?.request && (data.request.status === 'asked' || data.request.status === 'approved')
      ? data.request
      : null
  );
  const placeList = (list: readonly string[]) =>
    list.map((p) => t(`comp_names_place_${p}`)).join(', ');
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg' });

  async function load() {
    try {
      if ((await client.session().catch(() => null)) === null) {
        error = t('comp_names_sign_in');
        return;
      }
      data = await client.rpc<View | null>('event_names_request', { p_comp: id });
      if (!data) error = t('comp_names_not_organiser');
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  function ask(e: SubmitEvent) {
    e.preventDefault();
    void run(
      () =>
        client.rpc('ask_event_names', {
          p_comp: id,
          p: {
            justification: why,
            places,
            name_level: level,
            days,
            other_bodies: places.includes('other_body') ? bodies : null,
            outside_sa: places.includes('other_body') && outside,
            rules_link: rulesLink.trim() || null
          }
        }),
      t('comp_names_asked')
    );
  }

  // EN-c2: the names file for the body the approval names, through the certificate service,
  // which checks it and logs each download. Built in memory and handed to the organiser.
  async function downloadNames() {
    busy = true;
    error = '';
    message = '';
    try {
      const r = await client.cert<{ bodies: string; names: { nickname: string; name: string }[] }>(
        'event-names',
        { competition: id, place: 'other_body' }
      );
      const text = bodyNamesCsv(r.names, [
        t('comp_names_file_name'),
        t('comp_names_file_nickname')
      ]);
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'names-for-other-body.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message = t('comp_names_file_done').replace('{n}', String(r.names.length));
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const withdraw = () => {
    if (!confirm(t('comp_names_withdraw_confirm'))) return;
    void run(() => client.rpc('withdraw_event_names', { p_comp: id }), t('comp_names_withdrawn'));
  };

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="names">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if data}
    <h2>{data.name}</h2>
    {#if !data.switch_on}
      <p class="muted" data-testid="names-closed">{t('comp_names_closed')}</p>
    {/if}
    {#if data.request}
      <section class="card" aria-labelledby="names-request-title" data-testid="names-request">
        <h3 id="names-request-title">{t('comp_names_your_request')}</h3>
        <p><strong>{t(`comp_names_status_${data.request.status}`)}</strong></p>
        {#if data.request.status === 'asked' && data.request.outside_sa && !data.request.transfer_check}
          <p data-testid="names-wait-transfer">{t('comp_names_wait_transfer')}</p>
        {/if}
        {#if data.request.status === 'approved' && data.request.names_until}
          <p>
            {(data.live ? t('comp_names_live') : t('comp_names_not_live')).replace(
              '{date}',
              day(data.request.names_until)
            )}
          </p>
        {/if}
        <dl>
          <dt>{t('comp_names_why')}</dt>
          <dd>{data.request.justification}</dd>
          <dt>{t('comp_names_where')}</dt>
          <dd>{placeList(data.request.places)}</dd>
          {#if data.request.other_bodies}
            <dt>{t('comp_names_bodies')}</dt>
            <dd>
              {data.request.other_bodies}{data.request.outside_sa
                ? ` (${t('comp_names_outside')})`
                : ''}
            </dd>
          {/if}
          {#if data.request.rules_link}
            <dt>{t('comp_names_rules')}</dt>
            <dd>
              <a href={data.request.rules_link} rel="noopener noreferrer nofollow" target="_blank">
                {data.request.rules_link}
              </a>
            </dd>
          {/if}
          <dt>{t('comp_names_level')}</dt>
          <dd>{t(`comp_names_level_${data.request.name_level}`)}</dd>
          <dt>{t('comp_names_days')}</dt>
          <dd>{data.request.days}</dd>
          {#if data.request.decision_reason}
            <dt>{t('comp_names_reason')}</dt>
            <dd>{data.request.decision_reason}</dd>
          {/if}
        </dl>
        {#if data.request.status === 'approved'}
          <p data-testid="names-consented">
            {t('comp_names_consented')
              .replace('{n}', String(data.consented?.length ?? 0))
              .replace('{all}', String(data.children ?? 0))}
          </p>
          {#if data.consented?.length}
            <p>{data.consented.join(', ')}</p>
          {/if}
          <p class="muted">{t('comp_names_consented_about')}</p>
          {#if data.live && data.request.places.includes('other_body') && data.request.other_bodies}
            <div data-testid="names-file">
              <p>{t('comp_names_file_about').replace('{body}', data.request.other_bodies)}</p>
              <button class="button" type="button" disabled={busy} onclick={downloadNames}>
                {t('comp_names_file_download')}
              </button>
            </div>
          {/if}
        {/if}
        {#if open}
          <button class="button secondary" type="button" disabled={busy} onclick={withdraw}>
            {t('comp_names_withdraw')}
          </button>
        {/if}
      </section>
    {/if}
    {#if data.switch_on && !open}
      <form onsubmit={ask} data-testid="names-ask">
        <h3>{t('comp_names_ask_title')}</h3>
        <p class="muted">{t('comp_names_ask_about')}</p>
        <label class="field">
          {t('comp_names_why')}
          <textarea
            bind:value={why}
            required
            minlength="20"
            maxlength="1000"
            rows="4"
            aria-describedby="names-why-hint"></textarea>
        </label>
        <p class="muted" id="names-why-hint">{t('comp_names_why_hint')}</p>
        <fieldset>
          <legend>{t('comp_names_where')}</legend>
          {#each PLACES as p (p)}
            <label class="check">
              <input type="checkbox" value={p} bind:group={places} />
              {t(`comp_names_place_${p}`)}
            </label>
          {/each}
        </fieldset>
        {#if places.includes('other_body')}
          <label class="field">
            {t('comp_names_bodies')}
            <input bind:value={bodies} required minlength="2" maxlength="300" />
          </label>
          <label class="check">
            <input type="checkbox" bind:checked={outside} />
            {t('comp_names_outside_ask')}
          </label>
        {/if}
        <fieldset>
          <legend>{t('comp_names_level')}</legend>
          {#each LEVELS as l (l)}
            <label class="check">
              <input type="radio" name="names-level" value={l} bind:group={level} />
              {t(`comp_names_level_${l}`)}
            </label>
          {/each}
          <p class="muted">{t('comp_names_level_hint')}</p>
        </fieldset>
        <label class="field">
          {t('comp_names_days')}
          <input
            type="number"
            min="1"
            max="365"
            bind:value={days}
            required
            aria-describedby="names-days-hint"
          />
        </label>
        <p class="muted" id="names-days-hint">{t('comp_names_days_hint')}</p>
        <label class="field">
          {t('comp_names_rules')}
          <input
            type="url"
            bind:value={rulesLink}
            maxlength="500"
            pattern="https://.+"
            placeholder="https://"
            aria-describedby="names-rules-hint"
          />
        </label>
        <p class="muted" id="names-rules-hint">{t('comp_names_rules_hint')}</p>
        <button class="button" type="submit" disabled={busy || places.length === 0}>
          {t('comp_names_send')}
        </button>
      </form>
    {/if}
  {/if}
</div>

<style>
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  fieldset {
    margin-block: var(--space-2);
  }
  dd {
    margin-inline-start: 0;
    margin-block-end: var(--space-2);
    overflow-wrap: anywhere;
  }
  dt {
    font-weight: 700;
  }
  input,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input:not([type='checkbox']):not([type='radio']),
  textarea {
    width: 100%;
  }
</style>
