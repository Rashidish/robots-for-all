<script lang="ts">
  // AP-c4: *I forgot my pictures* on the PIN step tells the learner's parents and teachers.
  // Learner sign-in on a shared phone (M5 step 5a, ADR-0013): "Who's using this phone?" lists
  // learners already signed in here; anyone else types the class code, taps their nickname and
  // their four secret pictures. The first time (or after a reset) they choose the pictures and
  // repeat them. Nothing to type but the class code; no names, only nicknames. From Grade 3 a
  // learner may type their robot name instead (access AP-12), then the same pictures; a Junior
  // learner taps their picture name (two pictures and four number tiles, AP-c2) instead. Each call
  // carries the phone's random device id (AP-c3a). With nicknames shown to classmates switched off
  // (MOD-g4ak), the class code lists no names, so learners use their robot name or pictures.
  import { onMount } from 'svelte';
  import { landingPath } from '../account/landing';
  import { AVATARS } from '../account/enrol';
  import {
    browserStore,
    cleanCode,
    deviceId,
    type LearnerSession,
    liveSessions,
    NAME_PICTURES,
    PIN_PICTURES,
    setCurrentLearner,
    validCode
  } from '../learner/sessions';

  interface Props {
    labels: Record<string, string>;
    /** Nicknames shown to classmates are switched off for the platform (MOD-g4ak). */
    namesOff?: boolean;
  }
  let { labels, namesOff = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const emoji = (id: string) => AVATARS.find((a) => a.id === id)?.emoji ?? '🤖';

  type Step =
    | 'loading'
    | 'who'
    | 'code'
    | 'robot'
    | 'pictures'
    | 'pick'
    | 'pin'
    | 'choose'
    | 'confirm'
    | 'locked';
  let step = $state<Step>('loading');
  let saved = $state<LearnerSession[]>([]);
  let code = $state('');
  let robotName = $state('');
  /** Signing in with a robot name (AP-c1) or a picture name (AP-c2) rather than the class code. */
  let byName = $state<'' | 'robot' | 'pictures'>('');
  /** The picture name being tapped: two pictures, then four number tiles. */
  let namePics = $state<(typeof NAME_PICTURES)[number][]>([]);
  let nameDigits = $state<number[]>([]);
  const pictureName = () => `${namePics.map((p) => p.id).join('-')}-${nameDigits.join('')}`;
  const ROBOT = /^[A-Za-z]{3,12}-[0-9]{4}$/;
  let roster = $state<{ learner_id: string; nickname: string; avatar: string }[]>([]);
  let chosen = $state<{ learner_id: string; nickname: string; avatar: string } | null>(null);
  let pin = $state<number[]>([]);
  let firstChoice: number[] = [];
  let busy = $state(false);
  let message = $state('');
  const store = browserStore();

  onMount(async () => {
    // A scanned QR sign-in card (events): /class/#card=<secret>. The secret leaves the address
    // at once and is sent only to the sign-in service.
    const card = /^#card=([0-9a-f]{64})$/.exec(location.hash)?.[1];
    if (card) {
      history.replaceState(null, '', location.pathname);
      await run(async () => {
        const r = await call<SignedIn>('card', { secret: card });
        if (r.status === 200) await signedIn(r.body);
        else message = r.status === 429 ? t('learner_slow_down') : t('learner_card_invalid');
      });
    }
    saved = await liveSessions(store, Date.now() / 1000);
    step = saved.length ? 'who' : 'code';
  });

  interface SignedIn {
    token: string;
    expires_at: number;
    learner: { id: string; nickname: string; avatar: string };
  }
  async function signedIn(b: SignedIn) {
    await store.put({
      learnerId: b.learner.id,
      nickname: b.learner.nickname,
      avatar: b.learner.avatar,
      token: b.token,
      expiresAt: b.expires_at
    });
    await goToMe(b.learner.id, b.token);
  }

  // Grades R–2, or a class or parent that chose Junior, land on the Junior home (JT-c3a).
  const goToMe = async (id: string, token: string) => {
    setCurrentLearner(sessionStorage, id, Date.now());
    location.href = await landingPath({ token, fetch });
  };

  // Reading localStorage itself can throw where storage is blocked.
  const thisDevice = () => {
    try {
      return deviceId(localStorage);
    } catch {
      return null;
    }
  };

  async function call<T>(path: string, body: Record<string, unknown>) {
    const res = await fetch(`/signin/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // The phone's random id (AP-c3a): tries per phone, and a notice to parents on a new one.
      body: JSON.stringify({ ...body, device: thisDevice() ?? undefined })
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
  }

  async function run(work: () => Promise<void>) {
    if (!navigator.onLine) {
      message = t('learner_offline');
      return;
    }
    busy = true;
    message = '';
    try {
      await work();
    } catch {
      message = t('learner_error');
    } finally {
      busy = false;
    }
  }

  const findClass = (e: SubmitEvent) => {
    e.preventDefault();
    const c = cleanCode(code);
    if (!validCode(c)) {
      message = t('learner_code_wrong');
      return;
    }
    return run(async () => {
      const r = await call<{ learners: typeof roster }>('roster', { class_code: c });
      if (r.status === 429) message = t('learner_slow_down');
      else if (r.status !== 200) message = t('learner_code_wrong');
      // A wrong code, or a class whose names are switched off (MOD-g4ak): the same words for both.
      else if (r.body.learners.length === 0) message = t('learner_code_no_names');
      else {
        roster = r.body.learners;
        step = 'pick';
      }
    });
  };

  const findRobot = (e: SubmitEvent) => {
    e.preventDefault();
    if (!ROBOT.test(robotName.trim())) {
      message = t('learner_robot_wrong_shape');
      return;
    }
    message = '';
    byName = 'robot';
    chosen = null;
    pin = [];
    step = 'pin';
  };

  const startPictures = () => {
    message = '';
    namePics = [];
    nameDigits = [];
    step = 'pictures';
  };

  /** A picture or a number tile of the picture name; the PIN comes once all six are in. */
  const tapName = (kind: 'pic' | 'digit', i: number) => {
    if (kind === 'pic' && namePics.length < 2)
      namePics = [...namePics, NAME_PICTURES[i] ?? NAME_PICTURES[0]];
    else if (kind === 'digit' && namePics.length === 2 && nameDigits.length < 4)
      nameDigits = [...nameDigits, i];
    if (nameDigits.length < 4) return;
    byName = 'pictures';
    chosen = null;
    pin = [];
    step = 'pin';
  };

  async function sendName() {
    const r =
      byName === 'robot'
        ? await call<SignedIn>('robot', { robot_name: robotName.trim(), pin })
        : await call<SignedIn>('pictures', { picture_name: pictureName(), pin });
    pin = [];
    if (r.status === 200) await signedIn(r.body);
    else if (r.status === 409) {
      byName = '';
      step = 'code';
      message = t('learner_robot_first');
    } else if (r.status === 423) step = 'locked';
    else if (r.status === 401)
      message = t(byName === 'robot' ? 'learner_robot_wrong' : 'learner_pictures_wrong');
    else if (r.status === 429) message = t('learner_slow_down');
    else message = t('learner_error');
  }

  /** *I forgot* (AP-c4): the parents and teachers get a one-tap reset; the same answer for all. */
  const forgot = () =>
    run(async () => {
      const who =
        byName === 'robot'
          ? { robot_name: robotName.trim() }
          : byName === 'pictures'
            ? { picture_name: pictureName() }
            : { class_code: cleanCode(code), learner: chosen?.learner_id };
      const r = await call<unknown>('forgot', who);
      pin = [];
      message = t(
        r.status === 202
          ? 'learner_forgot_sent'
          : r.status === 429
            ? 'learner_slow_down'
            : 'learner_error'
      );
    });

  /** Back to choosing who: the nickname list, the robot name box or the picture name. */
  const back = () => {
    pin = [];
    if (byName === 'pictures') startPictures();
    else step = byName === 'robot' ? 'robot' : 'pick';
  };

  const pick = (l: (typeof roster)[number]) => {
    byName = '';
    chosen = l;
    pin = [];
    step = 'pin';
  };

  async function send(choose: boolean) {
    if (!chosen) return;
    const r = await call<SignedIn>('pin', {
      class_code: cleanCode(code),
      learner: chosen.learner_id,
      pin,
      choose
    });
    pin = [];
    if (r.status === 200) await signedIn(r.body);
    else if (r.status === 409) {
      step = 'choose';
      message = t('learner_choose_first');
    } else if (r.status === 423) step = 'locked';
    else if (r.status === 401) message = t('learner_pin_wrong');
    else if (r.status === 429) message = t('learner_slow_down');
    else message = t('learner_error');
  }

  const tap = (n: number) => {
    if (busy || pin.length >= 4) return;
    pin = [...pin, n];
    if (pin.length < 4) return;
    if (step === 'pin') return run(() => (byName ? sendName() : send(false)));
    if (step === 'choose') {
      firstChoice = pin;
      pin = [];
      step = 'confirm';
      message = t('learner_choose_again');
    } else if (step === 'confirm') {
      if (pin.join() === firstChoice.join()) return run(() => send(true));
      pin = [];
      firstChoice = [];
      step = 'choose';
      message = t('learner_choose_mismatch');
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (step === 'pictures') {
      const d = Number(e.key);
      if (e.key.length === 1 && Number.isInteger(d)) tapName('digit', d);
      return;
    }
    if (!['pin', 'choose', 'confirm'].includes(step)) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= 9) tap(n - 1);
    if (e.key === 'Backspace') pin = pin.slice(0, -1);
  };
</script>

<svelte:window onkeydown={onKey} />

<div class="learner" aria-live="polite">
  {#if step === 'loading'}
    <p>{t('learner_loading')}</p>
  {:else if step === 'who'}
    <h2>{t('learner_who')}</h2>
    <ul class="people">
      {#each saved as s (s.learnerId)}
        <li>
          <button type="button" class="person" onclick={() => goToMe(s.learnerId, s.token)}>
            <span aria-hidden="true">{emoji(s.avatar)}</span>
            {s.nickname}
          </button>
        </li>
      {/each}
    </ul>
    <button type="button" class="button" onclick={() => (step = 'code')}>
      {t('learner_someone_else')}
    </button>
  {:else if step === 'code'}
    {#if namesOff}
      <p>{t('learner_names_off')}</p>
    {:else}<form onsubmit={findClass}>
        <label for="class-code">{t('learner_code')}</label>
        <input
          id="class-code"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="9"
          required
          bind:value={code}
        />
        <button class="button" type="submit" disabled={busy}>{t('learner_next')}</button>
      </form>{/if}
    <button
      type="button"
      class="plain"
      onclick={() => {
        message = '';
        step = 'robot';
      }}
    >
      {t('learner_robot_instead')}
    </button>
    <button type="button" class="plain pictures-instead" onclick={startPictures}>
      <span aria-hidden="true">{NAME_PICTURES[0].emoji}{NAME_PICTURES[5].emoji}</span>
      {t('learner_pictures_instead')}
    </button>
  {:else if step === 'robot'}
    <form onsubmit={findRobot}>
      <label for="robot-name">{t('learner_robot_name')}</label>
      <p class="muted">{t('learner_robot_about')}</p>
      <input
        id="robot-name"
        autocomplete="off"
        autocapitalize="words"
        spellcheck="false"
        maxlength="17"
        required
        bind:value={robotName}
      />
      <button class="button" type="submit" disabled={busy}>{t('learner_next')}</button>
    </form>
    {#if !namesOff}
      <button
        type="button"
        class="plain"
        onclick={() => {
          message = '';
          byName = '';
          step = 'code';
        }}
      >
        {t('learner_code_instead')}
      </button>
    {/if}
  {:else if step === 'pictures'}
    <h2>{t('learner_pictures_title')}</h2>
    <p class="slots" aria-label={t('learner_pictures_so_far')}>
      {#each [0, 1] as i (i)}<span class="slot">
          {#if namePics[i]}<span role="img" aria-label={t(`learner_name_pic_${namePics[i]?.id}`)}>
              {namePics[i]?.emoji}
            </span>{/if}
        </span>{/each}
      {#each [0, 1, 2, 3] as i (i)}<span class="slot digit">{nameDigits[i] ?? ''}</span>{/each}
    </p>
    {#if namePics.length < 2}
      <div class="pad four" role="group" aria-label={t('learner_pictures_pick')}>
        {#each NAME_PICTURES as p, i (p.id)}
          <button
            type="button"
            class="pic"
            onclick={() => tapName('pic', i)}
            aria-label={t(`learner_name_pic_${p.id}`)}
          >
            <span aria-hidden="true">{p.emoji}</span>
          </button>
        {/each}
      </div>
    {:else}
      <div class="pad" role="group" aria-label={t('learner_pictures_numbers')}>
        {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as d (d)}
          <button type="button" class="pic number" onclick={() => tapName('digit', d)}>{d}</button>
        {/each}
      </div>
    {/if}
    <p class="actions">
      <button type="button" class="plain" onclick={startPictures}>
        {t('learner_start_again')}
      </button>
      {#if !namesOff}
        <button
          type="button"
          class="plain"
          onclick={() => {
            message = '';
            step = 'code';
          }}
        >
          {t('learner_code_instead')}
        </button>
      {/if}
    </p>
  {:else if step === 'pick'}
    <h2>{t('learner_pick')}</h2>
    <ul class="people">
      {#each roster as l (l.learner_id)}
        <li>
          <button type="button" class="person" onclick={() => pick(l)}>
            <span aria-hidden="true">{emoji(l.avatar)}</span>
            {l.nickname}
          </button>
        </li>
      {/each}
    </ul>
  {:else if step === 'locked'}
    <p>{t('learner_locked')}</p>
    <button type="button" class="button" onclick={back}>
      {t('learner_back')}
    </button>
    <button type="button" class="plain" disabled={busy} onclick={forgot}>
      {t('learner_forgot')}
    </button>
  {:else}
    <h2>
      {#if chosen}<span aria-hidden="true">{emoji(chosen.avatar)}</span>
        {chosen.nickname}:{:else if byName === 'robot'}{robotName.trim()}:{:else if byName === 'pictures'}<span
          role="img"
          aria-label={namePics.map((p) => t(`learner_name_pic_${p.id}`)).join(' ')}
        >
          {namePics.map((p) => p.emoji).join('')}
        </span>
        {nameDigits.join('')}:{/if}
      {step === 'pin'
        ? t('learner_pin')
        : step === 'choose'
          ? t('learner_choose')
          : t('learner_repeat')}
    </h2>
    <p class="dots" aria-label={`${pin.length} / 4`}>
      {#each [0, 1, 2, 3] as i (i)}<span class:on={i < pin.length}></span>{/each}
    </p>
    <div class="pad" role="group" aria-label={t('learner_pad')}>
      {#each PIN_PICTURES as p, i (p.id)}
        <button
          type="button"
          class="pic"
          disabled={busy}
          onclick={() => tap(i)}
          aria-label={t(`learner_pic_${p.id}`)}
        >
          <span aria-hidden="true">{p.emoji}</span>
        </button>
      {/each}
    </div>
    <p class="actions">
      <button type="button" class="plain" onclick={() => (pin = [])}>
        {t('learner_start_again')}
      </button>
      <button type="button" class="plain" onclick={back}>
        {t('learner_not_me')}
      </button>
      {#if step === 'pin'}
        <button type="button" class="plain" disabled={busy} onclick={forgot}>
          {t('learner_forgot')}
        </button>
      {/if}
    </p>
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
</div>

<style>
  .learner form {
    display: grid;
    /* One column that can shrink: the class code box is wide by default (CI-1c1, /class/ at 360 px). */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    max-width: 20rem;
  }
  .learner input {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    font: inherit;
    font-size: 1.5rem;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    padding: 0.6rem;
    min-height: 48px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 48px;
    cursor: pointer;
  }
  .people {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
  }
  .person {
    width: 100%;
    min-height: 56px;
    font: inherit;
    font-weight: 600;
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .person span {
    font-size: 1.6rem;
  }
  .pad {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
    max-width: 18rem;
  }
  .pic {
    aspect-ratio: 1;
    min-height: 72px;
    font-size: 2.2rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    cursor: pointer;
  }
  .pad.four {
    grid-template-columns: repeat(4, 1fr);
  }
  .number {
    font-weight: 700;
    color: var(--color-text);
  }
  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .slot {
    display: inline-grid;
    place-items: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    font-size: 1.6rem;
    font-weight: 700;
    border: 2px solid var(--color-border);
    border-radius: var(--radius);
  }
  .slot.digit {
    inline-size: 2rem;
  }
  .pictures-instead span {
    font-size: 1.4rem;
  }
  .dots {
    display: flex;
    gap: 0.6rem;
  }
  .dots span {
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    border: 2px solid var(--color-text);
  }
  .dots span.on {
    background: var(--color-text);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
</style>
