<script lang="ts">
  // Build together for one class (build together spec BT-5): the rooms open now (who opened each
  // and how long ago) with a way to join from the code editor, and the class's on/off switch. Off
  // works at once: nobody can join, and the rooms service ends open rooms within 20 seconds.
  // Permission first (BT-D1, BT-23): every class starts off until its teacher or coach switches it
  // on. In a family group the same switch lets the children start rooms; a parent always can.
  // Voice for children is between each child and their own parent (BT-D2, BT-24): the teacher has
  // no voice switch here and doesn't listen in.
  import type { AccountClient } from '../account/client';
  import { featureOn } from '../site';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface OpenRoom {
    room: string;
    circle_kind: 'class' | 'team' | 'staff';
    opened_by: string;
    opened_at: string;
  }
  let rooms = $state<OpenRoom[] | null>(null);
  let classOn = $state(false);
  let family = $state(false);
  // MOD-g4w: rooms in family groups, a sub-switch (the site switch, then the family's own value).
  let familyRooms = $state(featureOn('family_rooms') || __RFA_SHOW_DRAFTS__);
  let platformOn = $state(true);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    try {
      const [list, cls, on] = await Promise.all([
        client.rpc<OpenRoom[] | null>('class_rooms', { p_class: classId }),
        client.rpc<{ on: boolean; family: boolean; family_rooms?: boolean } | null>(
          'class_build_together',
          {
            p_class: classId
          }
        ),
        client.rpc<boolean | null>('build_together_on', {})
      ]);
      rooms = list ?? [];
      classOn = cls?.on === true;
      family = cls?.family === true;
      if (cls?.family_rooms === false) familyRooms = false;
      platformOn = on !== false;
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

  async function setOn(on: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_build_together_off', { p_kind: 'class', p_id: classId, p_off: !on });
      classOn = on;
      message = on ? t('account_rooms_turned_on') : t('account_rooms_turned_off');
      if (!on && !family) rooms = [];
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  const minutes = (at: string) =>
    t('account_rooms_minutes').replace(
      '{n}',
      String(Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000)))
    );
</script>

<details class="class-rooms" ontoggle={toggle} data-guide="class-rooms">
  <summary>{t('account_rooms_title')}</summary>
  <p class="muted">{t('account_rooms_about')}</p>
  {#if !platformOn}
    <p>{t('account_rooms_platform_off')}</p>
  {:else if family && !familyRooms}
    <p data-testid="family-rooms-off">{t('account_rooms_family_off')}</p>
  {/if}
  <label class="check">
    <input
      type="checkbox"
      checked={classOn}
      disabled={busy || rooms === null}
      onchange={(e) => setOn((e.currentTarget as HTMLInputElement).checked)}
    />
    {family ? t('account_rooms_family_on') : t('account_rooms_class_on')}
  </label>
  <p class="muted">{family ? t('account_rooms_family_about') : t('account_rooms_starts_off')}</p>
  {#if rooms !== null}
    <h4>{t('account_rooms_open')}</h4>
    {#if rooms.length === 0}
      <p class="muted">{t('account_rooms_none')}</p>
    {:else}
      <ul>
        {#each rooms as r (r.room)}
          <li>
            {r.circle_kind === 'team' ? t('account_rooms_team') : t('account_rooms_class')}:
            <strong>{r.opened_by}</strong> · {minutes(r.opened_at)}
          </li>
        {/each}
      </ul>
      <p><a href="/code/?together">{t('account_rooms_join')}</a></p>
    {/if}
  {/if}
  <p role="status">{message}</p>
</details>
