<script lang="ts">
  // Term sign-off for the school's DH or principal (assessment ASM-7a, FR-R2): every class term
  // with entries for the report and how many learners have one; a term where every learner has an
  // entry is signed off with a recent sign-in, the name typed as on the account, and the Staff ID.
  // Its entries are then locked. Counts only here: the entries are on the class's marks panel.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
  }
  let { client, labels, orgId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Term {
    class_id: string;
    class_name: string;
    year: number;
    term: number;
    learners: number;
    entries: number;
    signed_at: string | null;
    signed_staff: string | null;
  }

  let terms = $state<Term[] | null>(null);
  let signing = $state<string | null>(null);
  let typed = $state('');
  let busy = $state(false);
  let message = $state('');

  const id = (x: Term) => `${x.class_id}:${x.year}:${x.term}`;
  const said = (err: unknown) =>
    err instanceof Error && err.message === 'recent sign-in needed'
      ? t('task_signoff_recent')
      : err instanceof Error && err.message
        ? err.message
        : t('account_error');

  async function load() {
    try {
      terms = (await client.rpc<Term[] | null>('school_term_entries', { p_org: orgId })) ?? [];
    } catch (err) {
      message = said(err);
    }
  }
  void load();

  async function sign(x: Term) {
    busy = true;
    message = '';
    try {
      await client.rpc('sign_off_term', {
        p_class: x.class_id,
        p_year: x.year,
        p_term: x.term,
        p_typed_name: typed
      });
      message = t('task_signoff_signed');
      signing = null;
      typed = '';
      await load();
    } catch (err) {
      message = said(err);
    } finally {
      busy = false;
    }
  }
</script>

{#if terms && terms.length > 0}
  <h4>{t('task_term_signoff_title')}</h4>
  <p class="muted">{t('task_term_signoff_about')}</p>
  <ul class="rows">
    {#each terms as x (id(x))}
      <li>
        <p>
          <strong>
            {fill(t('task_term_signoff_line'), { name: x.class_name, term: x.term, year: x.year })}
          </strong><br />
          {x.signed_at
            ? fill(t('task_signoff_done'), {
                date: x.signed_at.slice(0, 10),
                staff: x.signed_staff ?? ''
              })
            : fill(t('task_term_signoff_progress'), { n: x.entries, of: x.learners })}
        </p>
        {#if !x.signed_at && x.learners > 0 && x.entries >= x.learners}
          {#if signing !== id(x)}
            <button type="button" class="plain" onclick={() => (signing = id(x))}>
              {t('task_signoff_sign')}
            </button>
          {:else}
            <form
              onsubmit={(e) => {
                e.preventDefault();
                void sign(x);
              }}
            >
              <p class="muted">{t('task_term_signoff_confirm')}</p>
              <label for={`term-sign-${id(x)}`}>{t('task_signoff_name')}</label>
              <input
                id={`term-sign-${id(x)}`}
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
{/if}
{#if message}<p role="status">{message}</p>{/if}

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
  input {
    inline-size: 100%;
    font: inherit;
  }
</style>
