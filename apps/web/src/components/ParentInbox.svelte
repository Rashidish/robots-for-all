<script lang="ts">
  // The parent's in-app inbox (parent engagement PE-7): the weekly question with *We did it*,
  // *Not yet* and *Help*, badge news and notices. One-way from Robots For All; no typing. *Help*
  // opens the guide and offers to tell the teacher with one tap. The last inbox is kept on the
  // phone, so it still shows with no signal. Voice VO-d2b: *Listen* reads the weekly question aloud,
  // from a reviewed recording of exactly its words when there is one, else the phone's own voice.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { moduleNotice, myModules } from '../account/modules';
  import type { ParentMessage, Reply } from '../account/parent';
  import { venueDay, venueTime } from '../competitions/eventday';
  import { followHref, parseTeamNote, teamNoteText } from '../competitions/follow-team';
  import { parseSlotNote, slotHref, slotNoteText } from '../competitions/slot-notice';
  import RoomVoiceAsks from './RoomVoiceAsks.svelte';
  import type { Speaker } from '../junior/one-voice';
  import { voiceOffForMe } from '../voice/module';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { hasClip, weeklySpeaker, type WeeklyVoice } from '../voice/weekly-voice';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    lang: string;
    /** The weekly question's voice note (voice module, home sub-switch), or null when off. */
    voice?: WeeklyVoice | null;
  }
  let { client, labels, lang, voice = null }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const KEY = 'rfa-parent-inbox';
  const REPLIES: Reply[] = ['did_it', 'not_yet', 'help'];
  const prefix = lang === 'en' ? '' : `/${lang}`;
  // MOD-g4j: Try at home is a sub-switch of parent engagement; off, the link goes.
  const tryAtHome = badgeSwitchOn('try-at-home');

  let messages = $state<ParentMessage[] | null>(null);
  let offline = $state(false);
  let busy = $state(false);
  let error = $state('');

  const keep = (list: ParentMessage[]) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // Private mode: nothing kept.
    }
  };
  async function load() {
    try {
      messages = await client.rpc<ParentMessage[]>('my_parent_messages');
      offline = false;
      keep(messages);
    } catch {
      try {
        messages = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ParentMessage[];
      } catch {
        messages = [];
      }
      offline = true;
    }
  }
  // Modules MOD-16: a school that switched parent engagement off says so, kept for offline.
  let moduleOff = $state('');
  async function checkModule() {
    try {
      const session = await client.session();
      if (!session) return;
      const list = await myModules(fetch, session.accessToken, localStorage);
      const notice = list ? moduleNotice(list, 'parent_engagement') : null;
      if (notice)
        moduleOff = t(
          notice.kind === 'platform'
            ? 'parent_module_off_platform'
            : notice.kind === 'organisation'
              ? 'parent_module_off_org'
              : 'parent_module_not_included'
        ).replace('{n}', notice.organisation);
    } catch {
      // Private mode or signed out: no notice.
    }
  }
  // Voice: hidden when the parent's organisation switched the voice module off (VO-11).
  let voiceOff = $state(false);
  let speaking = $state<string | null>(null);
  let speaker: Speaker | null = null;
  function listen(msg: ParentMessage) {
    if (!voice) return;
    speaker?.cancel();
    if (speaking === msg.id) {
      speaking = null;
      return;
    }
    speaker = weeklySpeaker(voice, msg.language || lang);
    speaking = msg.id;
    speaker.speak(msg.body, () => {
      if (speaking === msg.id) speaking = null;
    });
  }
  onMount(() => {
    void load();
    void checkModule();
    if (voice) {
      try {
        voiceOffForMe(localStorage, sessionStorage, fetch, (off) => (voiceOff = off));
      } catch {
        // Private mode: voice stays.
      }
    }
    return () => speaker?.cancel();
  });

  async function act(fn: string, args: Record<string, unknown>) {
    busy = true;
    error = '';
    try {
      await client.rpc(fn, args);
      await load();
    } catch {
      error = t('parent_error');
    } finally {
      busy = false;
    }
  }
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === 'en' ? 'en-ZA' : lang, {
      day: 'numeric',
      month: 'long'
    });
</script>

<section class="inbox" aria-labelledby="inbox-title">
  <h2 id="inbox-title">{t('parent_inbox_title')}</h2>
  {#if offline}<p class="muted">{t('parent_inbox_offline')}</p>{/if}
  {#if moduleOff}<p class="muted">{moduleOff}</p>{/if}
  <!-- BT-D3: a child's Ask to talk in Build together, answered here (Yes or No, this room only). -->
  <RoomVoiceAsks {client} {labels} />
  {#if messages === null}
    <p>{t('account_loading')}</p>
  {:else if messages.length === 0}
    <p class="muted">{t('parent_inbox_empty')}</p>
  {:else}
    {#each messages as msg (msg.id)}
      <article class="message">
        <p class="muted">
          {msg.nickname ? `${date(msg.created_at)} · ${msg.nickname}` : date(msg.created_at)}
        </p>
        {#if msg.kind === 'badge'}
          <!-- PE-18: the body is the badge's id; its name comes from the parent's language. A child's
               maker badge (project library PL-e3a) says so. -->
          <p class="body badge">
            <img src={`/badges/${msg.body}.svg`} alt="" width="40" height="48" />
            {t(
              /^(level|title)-[a-z]+$|^featured-maker$/.test(msg.body)
                ? 'parent_child_badge_message'
                : 'parent_badge_message'
            )}
            {t(`badge_${msg.body.replace(/-/g, '_')}_name`)}
          </p>
        {:else if msg.kind === 'plan'}
          <!-- ASM-4a: the body is the school's name and the year. -->
          <p class="body">{t('parent_plan_message')} {msg.body}</p>
          <p><a href={`${prefix}/plan/`}>{t('parent_plan_link')}</a></p>
        {:else if msg.kind === 'report'}
          <!-- ASM-7b: the body is the school, the term and the year; the entries are on /report/. -->
          <p class="body">{t('parent_report_message')} {msg.body}</p>
          <p><a href={`${prefix}/report/`}>{t('parent_report_link')}</a></p>
        {:else if msg.kind === 'event_names'}
          <!-- EN-b: an event was approved to show children's names; the parent answers on the Children page. -->
          <p class="body">{t('parent_event_names_message')} {msg.body}</p>
          <p><a href={`${prefix}/account/`}>{t('parent_event_names_link')}</a></p>
        {:else if msg.kind === 'room_voice'}
          <!-- BT-D3: the request itself is answered above while the room is open. -->
          <p class="body">{t('parent_room_voice_message')}</p>
        {:else if msg.kind === 'room_report'}
          <!-- BT-27: a voice report in a room the child was in; our safeguarding team is told too. -->
          <p class="body">{t('parent_room_report_message')}</p>
        {:else if msg.kind === 'library_share'}
          <!-- PL-a3b: the body is the project's title; the parent says yes or not yet on the account page. -->
          <p class="body">{t('parent_library_share_message')} {msg.body}</p>
          <p><a href={`${prefix}/account/`}>{t('parent_library_share_link')}</a></p>
        {:else if msg.kind === 'event_team'}
          <!-- EV-FO-b2: a team this adult follows; the body is the note, nicknames only. -->
          {@const note = parseTeamNote(msg.body)}
          {#if note}
            <p class="body">{teamNoteText(note, t, fill, venueTime)}</p>
            <p><a href={followHref(note, prefix)}>{t('parent_team_link')}</a></p>
          {:else}
            <p class="body">{t('parent_team_unknown')}</p>
          {/if}
        {:else if msg.kind === 'event_slot'}
          <!-- EV-ME-c1: a team's slot, for its teachers, coaches and parents; nicknames only. -->
          {@const note = parseSlotNote(msg.body)}
          {#if note}
            {#if msg.nickname && !note.staff}<p class="muted">{msg.nickname}</p>{/if}
            {#each slotNoteText(note, t, fill, venueTime, venueDay) as line, i (i)}
              <p class="body">{line}</p>
            {/each}
            <p>
              <a href={slotHref(note, prefix)}>
                {t(
                  note.staff && note.n === 'day_before'
                    ? 'parent_slot_pass_link'
                    : 'parent_team_link'
                )}
              </a>
            </p>
          {:else}
            <p class="body">{t('parent_slot_unknown')}</p>
          {/if}
        {:else if msg.kind === 'pin_forgotten'}
          <!-- AP-c4: the child tapped I forgot; one tap resets while the ask is open. -->
          <p class="body">
            {fill('parent_pin_forgotten_message', { nickname: msg.nickname ?? '' })}
          </p>
          {#if msg.pin_ask !== null && msg.pin_ask !== undefined}
            <button
              type="button"
              class="button"
              disabled={busy || offline}
              onclick={() => act('reset_pin_for_ask', { p_ask: msg.pin_ask })}
            >
              {t('parent_pin_forgotten_reset')}
            </button>
            <p class="muted">{t('parent_pin_forgotten_after')}</p>
          {:else}
            <p class="muted">{t('parent_pin_forgotten_done')}</p>
          {/if}
        {:else if msg.kind === 'live'}
          <!-- LS-7c2: the body is only the start time (South African time); nothing else. -->
          <p class="body">{t('parent_live_message')} {msg.body}</p>
          <p><a href={`${prefix}/live/`}>{t('parent_live_link')}</a></p>
        {:else}
          <p class="body" lang={msg.language === lang ? undefined : msg.language}>{msg.body}</p>
          {#if msg.kind === 'question' && voice && !voiceOff}
            <p class="listen">
              <button
                type="button"
                class="button"
                aria-pressed={speaking === msg.id}
                onclick={() => listen(msg)}
              >
                {speaking === msg.id ? `⏹ ${t('parent_listen_stop')}` : `🔊 ${t('parent_listen')}`}
              </button>
              {#if voice.ai && hasClip(voice, msg.body)}
                <span class="muted">{t('parent_voice_ai')}</span>
              {/if}
            </p>
          {/if}
        {/if}
        {#if msg.lesson_id && tryAtHome}
          <p><a href={`${prefix}/home/${msg.lesson_id}/`}>{t('parent_try_link')}</a></p>
        {/if}
        {#if msg.kind === 'question'}
          <div class="replies" role="group" aria-label={t('parent_reply_label')}>
            {#each REPLIES as r (r)}
              <button
                type="button"
                class="reply"
                aria-pressed={msg.reply === r}
                disabled={busy || offline || !msg.can_reply}
                onclick={() => act('reply_parent_message', { p_id: msg.id, p_reply: r })}
              >
                {t(`parent_reply_${r}`)}
              </button>
            {/each}
          </div>
          {#if msg.reply === 'help'}
            <p><a href={`${prefix}/help-at-home/`}>{t('parent_help_guide')}</a></p>
            {#if msg.teacher_told}
              <p>{t('parent_teacher_told')}</p>
            {:else if msg.can_tell_teacher}
              <button
                type="button"
                class="button"
                disabled={busy || offline}
                onclick={() => act('tell_teacher_help', { p_id: msg.id })}
              >
                {t('parent_tell_teacher')}
              </button>
            {/if}
          {/if}
        {/if}
      </article>
    {/each}
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .message {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
  }
  .body {
    font-size: 1.125rem;
    font-weight: 600;
  }
  .badge {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .listen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .listen .button {
    min-height: 48px;
  }
  .replies {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .reply {
    font: inherit;
    min-height: 48px;
    padding: 0.5rem 1rem;
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .reply[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .reply:disabled {
    cursor: not-allowed;
  }
  .reply:disabled:not([aria-pressed='true']) {
    opacity: 0.6;
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
  }
  .error {
    color: var(--color-error);
  }
</style>
