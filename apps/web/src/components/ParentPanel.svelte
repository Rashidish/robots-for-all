<script lang="ts">
  // The parent's part of their account (parent engagement PE-b): project shares waiting for their
  // yes (project library PL-2), whether their child shows on the top makers boards (PL-16), the
  // in-app inbox, badges (PE-f) and how to get the weekly question.
  // Shown only to parents and guardians; at enrolment, only the choices. An adult who follows a
  // team at an event (EV-FO-b2) and isn't a parent sees the inbox alone, as does a teacher or
  // coach who gets a team's slot notices (EV-ME-c1), with the switch to turn those off.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import type { ParentSettings } from '../account/parent';
  import ParentBadges from './ParentBadges.svelte';
  import ParentBoards from './ParentBoards.svelte';
  import ParentNuggetsWall from './ParentNuggetsWall.svelte';
  import { nuggetsShown, nuggetsWallShown } from '../site';
  import ParentChannels from './ParentChannels.svelte';
  import EventSlotNotices from './EventSlotNotices.svelte';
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
  // EV-ME-c1: a team's slot notices to its teachers, coaches and parents.
  let slot = $state<{ off: boolean; email: boolean; count: number; teams: boolean } | null>(null);
  // The wall of fame (NG-37, NG-e2b): each child's wall name and the parent's switch.
  const wallOn = nuggetsShown() && nuggetsWallShown();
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
      slot = await client.rpc<{
        off: boolean;
        email: boolean;
        count: number;
        teams: boolean;
      } | null>('my_event_slot_notices');
    } catch {
      slot = null;
    }
  });
</script>

{#if settings?.is_parent}
  {#if inbox}
    <ParentProjects {client} {labels} />
    <ParentBoards {client} {labels} />
    {#if wallOn}<ParentNuggetsWall {client} {labels} />{/if}
    <ParentInbox {client} {labels} {lang} voice={weeklyVoice} />
    {#if slot && (slot.teams || slot.count > 0)}
      <EventSlotNotices {client} {labels} off={slot.off} email={slot.email} />
    {/if}
    <ParentBadges {client} {labels} {lang} />
  {/if}
  {#if channels}<ParentChannels {client} {labels} initial={settings} />{/if}
  {#if channels && live && inbox}
    <ParentLiveReminders {client} {labels} whatsapp={settings.channels.includes('whatsapp')} />
  {/if}
{:else if inbox && (follows > 0 || (slot && (slot.teams || slot.count > 0)))}
  <ParentInbox {client} {labels} {lang} />
  {#if slot && (slot.teams || slot.count > 0)}
    <EventSlotNotices {client} {labels} off={slot.off} email={slot.email} />
  {/if}
{/if}
