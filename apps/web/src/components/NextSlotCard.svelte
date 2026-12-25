<script lang="ts">
  // Event builder EV-80, EV-83 (EV-ME-a): the learner's next slot, counted in teams before them
  // (never a countdown: slots move on the day). The planned time is labelled planned. Shown on My
  // event, pinned on the Follow page while watching another event, and on the learner's home.
  // Read aloud (EV-96, EV-VA-c) where the page hands it a voice: the team's name only when it has
  // passed its check (a waiting name never reaches the phone).
  import { venueTime } from '../competitions/eventday';
  import { type NextSlot, standing } from '../competitions/my-event';
  import { readWords, sentences, type EventVoice } from '../competitions/read-aloud';
  import GuideSpeak from './GuideSpeak.svelte';

  interface Props {
    labels: Record<string, string>;
    name: string;
    venue: string | null;
    team: string | null;
    next: NextSlot | null;
    onDeck: number;
    /** When the copy was kept, if it is not live (EV-84). */
    asAt?: number | null;
    href?: string | null;
    linkLabel?: string | null;
    voice?: EventVoice | null;
  }
  let {
    labels,
    name,
    venue,
    team,
    next,
    onDeck,
    asAt = null,
    href = null,
    linkLabel = null,
    voice = null
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));

  const where = $derived(standing(next, onDeck));
  const headline = $derived(
    where === 'turn'
      ? t('learner_my_event_turn')
      : where === 'next'
        ? t('learner_my_event_next')
        : where === 'on_deck'
          ? fill('learner_my_event_on_deck', { n: next?.before ?? 0 })
          : where === 'later'
            ? fill('learner_my_event_later', { n: next?.before ?? 0 })
            : t('learner_my_event_done')
  );
  const slotLine = $derived(
    next ? fill('learner_my_event_slot', { table: next.arena, run: next.run }) : null
  );
  const spoken = $derived(sentences([name, team, headline, slotLine]));
</script>

<section
  class="slot"
  class:soon={where === 'turn' || where === 'next'}
  class:deck={where === 'on_deck'}
  aria-label={t('learner_my_event_title')}
  data-testid="next-slot"
>
  <p class="event">
    <strong>{name}</strong>{#if venue}<span class="muted"> · {venue}</span>{/if}
  </p>
  <p class="team">{team ?? t('learner_my_event_name_waits')}</p>
  <p class="headline" data-testid="next-slot-standing">{headline}</p>
  {#if voice}<GuideSpeak text={spoken} {voice} words={readWords(t)} />{/if}
  {#if next}
    <p>
      {slotLine}
      <span class="muted">
        · {fill('learner_my_event_planned', { time: venueTime(next.planned) })}
      </span>
    </p>
  {/if}
  {#if asAt}
    <p class="chip gold" role="status">
      {fill('learner_my_event_as_at', { time: venueTime(new Date(asAt).toISOString()) })}
    </p>
  {/if}
  {#if href && linkLabel}<p><a {href}>{linkLabel}</a></p>{/if}
</section>

<style>
  .slot {
    border: 2px solid var(--color-border);
    border-radius: var(--radius-card);
    padding: var(--space-2) var(--space-3);
    display: grid;
    gap: var(--space-1);
  }
  .slot p {
    margin: 0;
  }
  .soon {
    border-color: var(--color-accent);
  }
  .deck {
    border-color: var(--color-gold);
  }
  .headline {
    font-size: 1.25rem;
    font-weight: 700;
  }
  .muted {
    color: var(--color-muted);
  }
  .chip {
    justify-self: start;
    border-radius: 999px;
    padding: 0.1rem 0.6rem;
  }
  .gold {
    background: var(--color-gold);
    color: var(--color-on-gold);
  }
</style>
