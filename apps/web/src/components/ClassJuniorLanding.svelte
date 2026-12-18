<script lang="ts">
  // Junior landing for one class (junior tab spec JT-7, step JT-c3a): the teacher sets the class to
  // land on the Junior home after sign-in. Learners in Grades R–2 land there anyway.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let on = $state<boolean | null>(null);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    try {
      const [cls] = await client.select<{ junior_landing: boolean }>(
        'classes',
        'junior_landing',
        `id=eq.${classId}`
      );
      on = cls?.junior_landing ?? false;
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

  async function set(next: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_junior_landing', { p_kind: 'class', p_id: classId, p_on: next });
      on = next;
      message = next ? t('account_junior_landing_on_done') : t('account_junior_landing_off_done');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details
  class="class-junior"
  ontoggle={toggle}
  data-testid="class-junior-landing"
  data-guide="class-junior"
>
  <summary>{t('account_junior_landing_title')}</summary>
  <p class="muted">{t('account_junior_landing_about')}</p>
  <label class="check">
    <input
      type="checkbox"
      checked={on === true}
      disabled={busy || on === null}
      onchange={(e) => set((e.currentTarget as HTMLInputElement).checked)}
    />
    {t('account_junior_landing_on')}
  </label>
  <p role="status">{message}</p>
</details>
