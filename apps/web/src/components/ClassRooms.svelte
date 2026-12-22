<script lang="ts">
  // Build together for one class (build together spec BT-5): the rooms open now (who opened each
  // and how long ago) with a way to join from the code editor, and the class's on/off switch. Off
  // works at once: nobody can join, and the rooms service ends open rooms within 20 seconds.
  // Permission first (BT-D1, BT-23): every class starts off until its teacher or coach switches it
  // on. In a family group the same switch lets the children start rooms; a parent always can.
  // Voice for children (BT-C3b): while the `children_voice` legal switch is on, the teacher turns
  // voice on or off for each open class or team room; the database checks it's their class.
  import type { AccountClient } from '../account/client';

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
  let platformOn = $state(true);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;
  let voiceSwitch = $state(false);
  let roomVoice = $state<Record<string, boolean>>({});

  async function load() {
    try {
      const [list, cls, on] = await Promise.all([
        client.rpc<OpenRoom[] | null>('class_rooms', { p_class: classId }),
        client.rpc<{ on: boolean; family: boolean } | null>('class_build_together', {
          p_class: classId
        }),
        client.rpc<boolean | null>('build_together_on', {})
      ]);
      rooms = list ?? [];
      classOn = cls?.on === true;
      family = cls?.family === true;
      platformOn = on !== false;
      voiceSwitch =
        (await client
          .rpc<boolean | null>('legal_switch_on', { p_key: 'children_voice' })
          .catch(() => null)) === true;
      if (voiceSwitch) {
        const rows =
          (await client.rpc<{ room: string; voice_children_on: boolean }[] | null>(
            'class_room_voice',
            { p_class: classId }
          )) ?? [];
        roomVoice = Object.fromEntries(rows.map((v) => [v.room, v.voice_children_on]));
      }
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

  async function setVoice(room: string, on: boolean) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_room_voice', { p_room: room, p_on: on });
      roomVoice[room] = on;
      message = on ? t('account_rooms_voice_turned_on') : t('account_rooms_voice_turned_off');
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
            {#if voiceSwitch && r.circle_kind !== 'staff'}
              <label class="check" data-testid="room-voice">
                <input
                  type="checkbox"
                  checked={roomVoice[r.room] === true}
                  disabled={busy}
                  onchange={(e) => setVoice(r.room, (e.currentTarget as HTMLInputElement).checked)}
                />
                {t('account_rooms_voice')}
              </label>
            {/if}
          </li>
        {/each}
      </ul>
      {#if voiceSwitch}
        <p class="muted">{t('account_rooms_voice_about')}</p>
      {/if}
      <p><a href="/code/?together">{t('account_rooms_join')}</a></p>
    {/if}
  {/if}
  <p role="status">{message}</p>
</details>
