<script lang="ts">
  // Set Try it challenges for a class or family group (machines spec TI-14, TI-c2c1): the
  // challenges its learners see first in Try it, marked "Set for you", each with one target for
  // the whole class or each learner's own. Stored on the class only (migration 0210), never on a
  // child.
  import type { AccountClient } from '../account/client';
  import { setChoices, type SetTopic } from '../tryit/sets';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let topics = $state<SetTopic[]>([]);
  let picked = $state<Record<string, boolean>>({});
  /** '' for each learner's own target, else the target as text. */
  let target = $state<Record<string, string>>({});
  let loaded = false;
  let busy = $state(false);
  let message = $state('');

  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const res = await fetch('/tryit-challenges.json');
      if (res.ok) topics = ((await res.json()) as { topics: SetTopic[] }).topics;
      const rows = await client.select<{ challenge_id: string; target: number | null }>(
        'class_challenge_sets',
        'challenge_id,target',
        `class_id=eq.${classId}`
      );
      picked = Object.fromEntries(rows.map((r) => [r.challenge_id, true]));
      target = Object.fromEntries(
        rows.map((r) => [r.challenge_id, r.target === null ? '' : String(r.target)])
      );
    } catch {
      loaded = false;
      message = t('account_error');
    }
  }

  async function save() {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_challenges', {
        p_class: classId,
        p_list: setChoices(topics, picked, target)
      });
      message = t('tryit_set_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
  const shown = (n: number, percent: boolean) =>
    String(Math.round((percent ? n * 100 : n) * 100) / 100);
</script>

<details
  class="challenge-sets"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('tryit_set_title')}</summary>
  <p class="muted">{t('tryit_set_about')}</p>
  {#each topics as topic (topic.topic)}
    <fieldset>
      <legend>{topic.title}</legend>
      <ul>
        {#each topic.challenges as c (c.id)}
          <li>
            <label class="check">
              <input type="checkbox" bind:checked={picked[c.id]} />
              {t(`tryit_ch_${c.id}_name`)}
            </label>
            {#if picked[c.id] && c.targets.length > 1}
              <label class="target">
                {t('tryit_set_target')}
                <select bind:value={target[c.id]}>
                  <option value="">{t('tryit_set_own')}</option>
                  {#each c.targets as n (n)}
                    <option value={String(n)}>{shown(n, c.percent)}</option>
                  {/each}
                </select>
              </label>
            {/if}
          </li>
        {/each}
      </ul>
    </fieldset>
  {/each}
  <button class="button" type="button" disabled={busy || topics.length === 0} onclick={save}>
    {t('tryit_set_save')}
  </button>
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0 0 var(--space-3);
  }
  legend {
    font-weight: 700;
  }
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .check,
  .target {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .target {
    margin-left: var(--space-5);
  }
  select {
    min-height: 44px;
  }
</style>
