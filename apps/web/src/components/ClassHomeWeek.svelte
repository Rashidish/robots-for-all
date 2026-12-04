<script lang="ts">
  // The weekly question for parents, for one class (parent engagement PE-6): what this week's
  // question will be before it goes, swap it for another lesson's or switch the week off (exam
  // week), anonymous counts of the replies (from three questions sent), and the parents who
  // tapped Help and asked us to tell the teacher (the child's nickname and the lesson only).
  import type { AccountClient } from '../account/client';
  import { planned, type HomeLessons, type WeekPlan } from '../account/home-week';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    language: string;
  }
  let { client, labels, classId, language }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let plan = $state<WeekPlan | null>(null);
  let lessons = $state<HomeLessons>({});
  let choice = $state('');
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    try {
      const [p, words] = await Promise.all([
        client.rpc<WeekPlan>('class_home_week', { p_class: classId }),
        fetch('/home-questions.json').then((r) => r.json() as Promise<{ lessons: HomeLessons }>)
      ]);
      plan = p;
      lessons = words.lessons;
      choice = p.off ? 'off' : (p.lesson ?? '');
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

  async function save() {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_home_week', {
        p_class: classId,
        p_lesson: choice && choice !== 'off' ? choice : null,
        p_off: choice === 'off'
      });
      await load();
      message = t('parent_week_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  const now = $derived(plan ? planned(plan, lessons, language) : null);
</script>

<details class="home-week" ontoggle={toggle}>
  <summary>{t('parent_week_title')}</summary>
  <p class="muted">{t('parent_week_about')}</p>
  {#if plan && now}
    {#if plan.school_off}
      <p>{t('parent_week_school_off')}</p>
    {:else if plan.off}
      <p>{t('parent_week_off')}</p>
    {:else if now.lesson}
      <p>
        {t('parent_week_from')} <strong>{lessons[now.lesson]?.title ?? now.lesson}</strong>
      </p>
      <blockquote>{now.question}</blockquote>
    {:else}
      <p>{t('parent_week_national')}</p>
    {/if}
    <label>
      {t('parent_week_change')}
      <select bind:value={choice}>
        <option value="">{t('parent_week_usual')}</option>
        <option value="off">{t('parent_week_switch_off')}</option>
        {#each Object.entries(lessons) as [id, l] (id)}<option value={id}>{l.title}</option>{/each}
      </select>
    </label>
    <button class="button" type="button" disabled={busy} onclick={save}>{t('account_save')}</button>
    <h4>{t('parent_week_replies')}</h4>
    {#if plan.replies}
      <ul class="counts">
        <li>{t('parent_reply_did_it')}: {plan.replies.did_it}</li>
        <li>{t('parent_reply_not_yet')}: {plan.replies.not_yet}</li>
        <li>{t('parent_reply_help')}: {plan.replies.help}</li>
      </ul>
    {:else}
      <p class="muted">{t('parent_week_few')}</p>
    {/if}
    {#if plan.help.length}
      <h4>{t('parent_week_help_title')}</h4>
      <ul>
        {#each plan.help as h, i (i)}
          <li>{h.nickname} · {lessons[h.lesson ?? '']?.title ?? h.lesson ?? ''}</li>
        {/each}
      </ul>
    {/if}
  {/if}
  <p role="status">{message}</p>
</details>

<style>
  blockquote {
    margin: 0.5rem 0;
    padding-left: 0.75rem;
    border-left: 4px solid var(--color-accent, currentColor);
  }
  .counts {
    padding-left: 1.25rem;
  }
  select {
    max-width: 100%;
  }
</style>
