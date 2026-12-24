<script lang="ts">
  // The end of a course (teacher PD spec PD-3, PD-7, PD-8, TPD-2): the practice task reflection,
  // the certificate and the optional SACE number. The reflection is marked done on this phone and,
  // for a signed-in adult, queued and sent like every other step; its text is not kept here. The
  // certificate comes from the certificate service once the account has every step; the name is
  // typed for each printing and never stored. The SACE number goes straight to the certificate
  // service, which locks it; this page never shows it again.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { saveFile } from '../account/download';
  import { sendObservations } from '../junior/observations';
  import {
    certificateNeeds,
    courseOutbox,
    type CourseEvent,
    eventCall,
    eventId,
    MAX_REFLECTION_WORDS,
    followUpDue,
    readCourse,
    readRecord,
    saveFollowUp,
    savePractice,
    withShared,
    wordCount
  } from '../courses/progress';

  interface Props {
    labels: Record<string, string>;
    course: string;
    modules: string[];
    practice: string;
    language: string;
    /** Course certificates, a sub-switch of teacher courses (MOD-g4m, site switch course_certificates). */
    certificates?: boolean;
    /** SACE PD points, a sub-switch of teacher courses (MOD-g4r, site switch sace_points). */
    sacePoints?: boolean;
  }
  let {
    labels,
    course,
    modules,
    practice,
    language,
    certificates = true,
    sacePoints = true
  }: Props = $props();
  const t = (key: string, holes: Record<string, string | number> = {}) =>
    Object.entries(holes).reduce(
      (text, [k, v]) => text.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const client = browserClient();
  const outbox = courseOutbox(storage);
  const today = () => new Date().toISOString().slice(0, 10);
  const NAME = /^[\p{L}\p{M}][\p{L}\p{M} '’.-]{1,79}$/u;

  let signedIn = $state(false);
  let state = $state(readCourse(null, course));
  let reflection = $state('');
  let practiceStatus = $state('');
  let name = $state('');
  let certStatus = $state('');
  let busy = $state(false);
  let sace = $state('');
  let consent = $state(false);
  let saceSaved = $state(false);
  let saceStatus = $state('');

  const words = $derived(wordCount(reflection));
  // Shared modules passed in another course count (PD-11).
  const needs = $derived(
    certificateNeeds(modules, withShared(state, course, modules, readRecord(storage)))
  );
  const followUp = $derived(followUpDue(state, today()));
  let followUpStatus = $state('');

  async function flush(): Promise<number> {
    if (!signedIn) return outbox.pending().length;
    const r = await sendObservations(outbox, async (e: CourseEvent) => {
      const { fn, args } = eventCall(e);
      try {
        await client.rpc(fn, args);
        return 'sent';
      } catch (err) {
        if (err instanceof AccountError) return err.status === 401 ? 'signed-out' : 'refused';
        return 'offline';
      }
    });
    return r.left;
  }

  function savePracticeTask() {
    const text = reflection.trim();
    if (text === '') {
      practiceStatus = t('course_practice_empty');
      return;
    }
    if (words > MAX_REFLECTION_WORDS) {
      practiceStatus = t('course_practice_too_long');
      return;
    }
    const on = today();
    const kind = followUp ? 'follow_up' : 'practice';
    state =
      kind === 'follow_up' ? saveFollowUp(storage, course, on) : savePractice(storage, course, on);
    if (signedIn) {
      outbox.add({ id: eventId(), kind: 'reflection', reflection: kind, course, text, on });
      void flush();
    }
    reflection = '';
    if (kind === 'follow_up') followUpStatus = t('course_followup_saved', { date: on });
    else practiceStatus = t('course_practice_saved', { date: on });
  }

  async function getCertificate() {
    const n = name.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (!NAME.test(n)) {
      certStatus = t('course_cert_name_bad');
      return;
    }
    busy = true;
    certStatus = '';
    try {
      if ((await flush()) > 0) throw new AccountError('waiting', 409);
      const pdf = await client.certPdf('course', { course, name: n, language });
      saveFile(pdf, `certificate-${course}.pdf`);
      certStatus = t('course_cert_ready');
    } catch (err) {
      certStatus =
        err instanceof AccountError && err.status === 409
          ? t('course_cert_not_yet')
          : err instanceof AccountError && err.status === 422
            ? t('course_cert_name_bad')
            : t('course_cert_failed');
    } finally {
      busy = false;
    }
  }

  async function saveSace() {
    const number = sace.replace(/\s+/g, '');
    if (!/^[0-9]{4,12}$/.test(number)) {
      saceStatus = t('course_sace_bad');
      return;
    }
    if (!consent) {
      saceStatus = t('course_sace_need_consent');
      return;
    }
    busy = true;
    try {
      await client.cert('sace', { number, consent: true });
      sace = '';
      consent = false;
      saceSaved = true;
      saceStatus = t('course_sace_saved');
    } catch {
      saceStatus = t('course_sace_failed');
    } finally {
      busy = false;
    }
  }

  async function removeSace() {
    busy = true;
    try {
      await client.cert('sace', { remove: true });
      saceSaved = false;
      saceStatus = t('course_sace_removed');
    } catch {
      saceStatus = t('course_sace_failed');
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    state = readCourse(storage, course);
    if (state.practice) practiceStatus = t('course_practice_saved', { date: state.practice });
    if (state.followUp) followUpStatus = t('course_followup_saved', { date: state.followUp });
    void (async () => {
      try {
        signedIn = (await client.session()) !== null;
        if (signedIn) {
          await flush();
          saceSaved = await client.rpc<boolean>('my_sace_saved');
        }
      } catch {
        // Offline: the certificate and SACE parts wait for a connection.
      }
    })();
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

<section aria-labelledby="practice-title">
  <h2 id="practice-title">{t('course_practice_title')}</h2>
  <p>{practice}</p>
  <p role="status">{practiceStatus}</p>
  {#if state.practice && (followUp || state.followUp)}
    <h3>{t('course_followup_title')}</h3>
    <p>{t('course_followup_about')}</p>
    <p role="status">{followUpStatus}</p>
  {/if}
  {#if !state.practice || followUp}
    <form onsubmit={(e) => (e.preventDefault(), savePracticeTask())}>
      <label for="reflection">{t('course_practice_label')}</label>
      <p class="warning" id="reflection-warning">{t('course_practice_warning')}</p>
      <textarea
        id="reflection"
        rows="8"
        aria-describedby="reflection-warning reflection-count"
        bind:value={reflection}></textarea>
      <p id="reflection-count" class="muted" class:over={words > MAX_REFLECTION_WORDS}>
        {t('course_practice_words', { n: words })}
      </p>
      <button type="submit" class="button">{t('course_practice_save')}</button>
    </form>
  {/if}
</section>

<section aria-labelledby="cert-title">
  <h2 id="cert-title">{t('course_cert_heading')}</h2>
  {#if !certificates}
    <p data-testid="course-cert-off">{t('course_cert_off')}</p>
  {:else if needs.length > 0}
    <p>{t('course_cert_needs')}</p>
    <ul>
      {#each needs as need (need)}
        <li>{t(`course_cert_need_${need}`)}</li>
      {/each}
    </ul>
  {/if}
  {#if !certificates}
    <!-- Off: no certificate is made; the SACE number below stays the teacher's to keep or remove. -->
  {:else if !signedIn}
    <p>{t('course_cert_sign_in')}</p>
  {:else if needs.length === 0}
    <form onsubmit={(e) => (e.preventDefault(), void getCertificate())}>
      <label for="cert-name">{t('course_cert_name_label')}</label>
      <p class="muted" id="cert-name-note">{t('course_cert_name_note')}</p>
      <input
        id="cert-name"
        autocomplete="name"
        maxlength="80"
        aria-describedby="cert-name-note"
        bind:value={name}
      />
      <button type="submit" class="button" disabled={busy}>{t('course_cert_get')}</button>
    </form>
  {/if}
  <p role="status">{certStatus}</p>

  {#if signedIn}
    <h3>{t('course_sace_heading')}</h3>
    <p>{t('course_sace_about')}</p>
    {#if !sacePoints}
      <p data-testid="course-sace-off">{t('course_sace_off')}</p>
    {/if}
    {#if saceSaved}
      <button type="button" class="button secondary" disabled={busy} onclick={removeSace}>
        {t('course_sace_remove')}
      </button>
    {:else if sacePoints}
      <form onsubmit={(e) => (e.preventDefault(), void saveSace())}>
        <label for="sace">{t('course_sace_label')}</label>
        <input id="sace" inputmode="numeric" autocomplete="off" maxlength="16" bind:value={sace} />
        <label class="consent">
          <input type="checkbox" bind:checked={consent} />
          {t('course_sace_consent')}
        </label>
        <button type="submit" class="button" disabled={busy}>{t('course_sace_save')}</button>
      </form>
    {/if}
    <p role="status">{saceStatus}</p>
  {/if}
</section>

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  textarea,
  input:not([type='checkbox']) {
    font: inherit;
    padding: 0.6rem;
    min-height: 48px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
    max-width: 100%;
    box-sizing: border-box;
  }
  .warning {
    font-weight: 600;
  }
  .over {
    color: var(--color-error);
    font-weight: 700;
  }
  .consent {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
  .consent input {
    min-width: 24px;
    min-height: 24px;
  }
  .button {
    justify-self: start;
  }
</style>
