<script lang="ts">
  // The parent's part of their account (parent engagement PE-b): project shares waiting for their
  // yes (project library PL-2), whether their child shows on the top makers boards (PL-16), the
  // in-app inbox, badges (PE-f) and how to get the weekly question.
  // Shown only to parents and guardians; at enrolment, only the choices. An adult who follows a
  // team at an event (EV-FO-b2) and isn't a parent sees the inbox alone; so does a teacher or
  // coach who has had an event notice for a team (EV-82), with the switch to turn those off.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import type { ParentSettings } from '../account/parent';
  import EventSlotNotices from './EventSlotNotices.svelte';
  import ParentBadges from './ParentBadges.svelte';
  import ParentBoards from './ParentBoards.svelte';
  import ParentChannels from './ParentChannels.svelte';
  import ParentInbox from './ParentInbox.svelte';
  import ParentLiveReminders from './ParentLiveReminders.svelte';
  import ParentProjects from './ParentProjects.svelte';
  import type { WeeklyVoice } from '../voice/weekly-voice';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** Show the inbox too (Your account); at enrolment only the choices. */
    inbox?: boolean;
    /** The choice of WhatsApp, SMS or email (site switch "parent_channels"). */
    channels?: boolean;
    /** Live help sessions are on: reminders by WhatsApp (LS-7c2). */
    live?: boolean;
    /** Listen to the weekly question (voice VO-d2b), or null when off. */
    weeklyVoice?: WeeklyVoice | null;
  }
  let {
    client,
    labels,
    inbox = true,
    channels = false,
    live = false,
    weeklyVoice = null
  }: Props = $props();
  let settings = $state<ParentSettings | null>(null);
  // EV-FO-b2: an adult who follows a team at an event gets its notes in the inbox, parent or not.
  let follows = $state(0);
  // EV-82: whether event notices are on for this adult, and whether any came.
  let slots = $state<{ on: boolean; notes: number } | null>(null);
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';

  onMount(async () => {
    try {
      settings = await client.rpc<ParentSettings>('my_parent_settings');
    } catch {
      // Older database or offline: the inbox still shows what this phone kept.
      settings = null;
    }
    try {
      follows = (await client.rpc<number>('my_event_team_follows')) ?? 0;
    } catch {
      follows = 0;
    }
    try {
      slots = await client.rpc<{ on: boolean; notes: number } | null>('my_event_slot_notices');
    } catch {
      slots = null;
    }
  });
</script>

{#if settings?.is_parent}
  {#if inbox}
    <ParentProjects {client} {labels} />
    <ParentBoards {client} {labels} />
    <ParentInbox {client} {labels} {lang} voice={weeklyVoice} />
    <ParentBadges {client} {labels} {lang} />
    {#if slots}<EventSlotNotices {client} {labels} initial={slots.on} />{/if}
  {/if}
  {#if channels}<ParentChannels {client} {labels} initial={settings} />{/if}
  {#if channels && live && inbox}
    <ParentLiveReminders {client} {labels} whatsapp={settings.channels.includes('whatsapp')} />
  {/if}
{:else if inbox && (follows > 0 || (slots?.notes ?? 0) > 0)}
  <ParentInbox {client} {labels} {lang} />
  {#if slots && slots.notes > 0}<EventSlotNotices {client} {labels} initial={slots.on} />{/if}
{/if}
