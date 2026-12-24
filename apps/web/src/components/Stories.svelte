<script lang="ts">
  // Junior stories (spec docs/specs/junior-stories.md S-1 to S-3): a scene, up to four characters,
  // a row of picture cards for each, and ▶ to play every row at the same time. Retell: a given
  // story with a picture strip, checked in order, with stars. Make your own: free play. No words
  // for the child: every picture has a spoken name. Saving (step 3) and voices (step 4) come later;
  // until then "speak" plays the character's ready-made sound with a speech bubble.
  import JuniorTryPanel from './JuniorTryPanel.svelte';
  import { addGrownWays, gateLocks } from '../access/gate-start';
  import { storyPastTries } from '../access/tiers';
  import type { JuniorGateSetup } from '../access/junior-gate';
  import {
    type Actor,
    type Card,
    CARDS,
    type CharacterId,
    MAX_CAST,
    MAX_ROW,
    type SceneId,
    STAGE,
    startSquare,
    propsGone,
    retell,
    type RetellStory,
    type StripStep,
    stripFlags,
    stripMetBy,
    type Tick,
    timeline
  } from '../../../../packages/sim/src/stories';
  import type { Character, Prop, Scene } from '../junior/story-looks';
  import {
    FREE_PLAY,
    MAX_SAVED,
    removeStory,
    type Saved,
    savedStories,
    saveStory
  } from '../junior/saved-stories';
  import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
  import {
    browserLines,
    cartoon,
    encodeWav,
    type Line,
    MAX_MS,
    playLine,
    record,
    type Recording
  } from '../junior/voices';
  import { type Voice, VOICES } from '../../../../packages/sim/src/stories';
  import { HAIR, HAIR_COLOUR, SKIN } from '../junior/story-looks';
  import { browserClock, browserLog, browserSpeaker, oneVoice } from '../junior/one-voice';
  import { clipSpeaker, type PageVoice } from '../voice/clip-speaker';
  import { voiceOffForMe } from '../voice/module';
  import { canPlayOpus } from '../voice/opus';
  import {
    BLOCK_ICON,
    BIG_ICON,
    CLEAR_ICON,
    NEW_ICON,
    SAVE_ICON,
    PLAY_ICON,
    START_ICON,
    STORY_CARD_ICON,
    UNDO_ICON
  } from '../junior/icons';

  interface Props {
    labels: Record<string, string>;
    scenes: Scene[];
    characters: Character[];
    stories: RetellStory[];
    props: Prop[];
    language: string;
    /** Voice VO-c2: the voice switch and the reviewed phrases for the helper's messages. */
    voice?: PageVoice;
    /** Access tiers (AP-a2b2): the Junior picture gate's set-up, or null when it can't run. */
    tryGate?: JuniorGateSetup | null;
    /** Modules MOD-g4ab: recorded voices (site switch junior_voices); off, no microphone. */
    recordOn?: boolean;
  }
  let {
    labels,
    scenes,
    characters,
    stories,
    props,
    language,
    tryGate = null,
    recordOn = true,
    voice: voiceSetup = { on: true, phrases: null }
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const STEP_MS = 700;
  const REPEAT_WORD = ['', '', 'two', 'three', 'four', 'five'];

  const byId = $derived(new Map(characters.map((c) => [c.id, c])));
  let scene = $state<SceneId>('bush');
  let cast = $state<Actor[]>([]);
  let selected = $state(0);
  let picking = $state(false);
  let running = $state(false);
  let tick = $state<Tick | null>(null);
  let announce = $state('');

  // Retell (S-3) or Make your own. Make your own keeps its scene and characters while the child
  // retells a story, until they go back.
  const STARS_KEY = 'rfa-stories-stars';
  let mode = $state<'retell' | 'make'>('retell');
  let storyIndex = $state(0);
  let stars = $state<Record<string, number>>({});
  /** After ▶ in Retell: how many strip pictures happened in order. */
  let met = $state<number | null>(null);
  /** While ▶ plays a Retell story: strip pictures met so far, so flags turn green as they're reached. */
  let live = $state<number | null>(null);
  let gone = $state(new Set<number>());
  let made: { scene: SceneId; cast: Actor[] } = { scene: 'bush', cast: [] };

  // Make your own, saved on this phone (S-4): each signed-in learner has their own 10; free play
  // (no one signed in) has its own too. A story is named by its picture.
  const store = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const owner = (() => {
    try {
      return currentLearner(window.sessionStorage, Date.now()) ?? FREE_PLAY;
    } catch {
      return FREE_PLAY;
    }
  })();
  let shelf = $state<Saved[]>(savedStories(store, owner));

  // Voices (step 4, spec §5): a signed-in learner whose parent ticked "voices", or a signed-in
  // adult, can record a line for a character. Only the cartoon voice is kept, on this phone.
  const lines = browserLines();
  const VOICE_PICTURE: Record<Voice, string> = {
    giant: '🦏',
    mouse: '🐭',
    robot: '🤖',
    bee: '🐝',
    boy: '👦',
    girl: '👧'
  };
  const hasAdult = (() => {
    try {
      return !!localStorage.getItem('rfa-session');
    } catch {
      return false;
    }
  })();
  /**
   * On the Access-protected previews only, reviewers can record without signing in, as a grown-up
   * (owner, 2026-11-29). The live site never does this.
   */
  const previewVoices = __RFA_PREVIEW_VOICES__ && owner === FREE_PLAY && !hasAdult;
  /** Whose lines these are on this phone: the learner, an adult, or no one (free play). */
  const lineOwner = owner !== FREE_PLAY ? owner : hasAdult || previewVoices ? 'adult' : null;
  let voicesOk = $state(false);
  let rec = $state<'idle' | 'recording' | 'choosing'>('idle');
  let recording: Recording | null = null;
  /** The natural recording: in memory only, never stored, gone once the child decides. */
  let raw: AudioBuffer | null = null;
  let previews: Partial<Record<Voice, Float32Array>> = {};
  let chosenVoice = $state<Voice | null>(null);

  // Big screen (S-8): a projector layout, full screen where the browser allows it (as Junior).
  let big = $state(false);
  let root: HTMLDivElement | undefined = $state();
  async function toggleBig() {
    big = !big;
    try {
      if (big && root?.requestFullscreen && !document.fullscreenElement)
        await root.requestFullscreen();
      else if (!big && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Full screen not allowed here: the big layout is enough.
    }
  }

  const voiceOkKey = (id: string) => `rfa-voices-ok-${id}`;
  // Sets (step 5, S-5): stories a teacher or parent set for this learner's classes, shown first.
  const setsKey = (id: string) => `rfa-story-sets-${id}`;
  let sets = $state<Record<string, string | null>>({});
  /** Opens on the first set story, unless the child has already started on one. */
  function openFirstSet() {
    const first = stories.findIndex((x) => x.id in sets);
    if (first >= 0 && mode === 'retell' && !running && !cast.some((a) => a.row.length)) {
      chooseStory(first);
    }
  }
  const order = $derived([
    ...stories.map((_, i) => i).filter((i) => (stories[i]?.id ?? '') in sets),
    ...stories.map((_, i) => i).filter((i) => !((stories[i]?.id ?? '') in sets))
  ]);
  $effect(() => {
    void (async () => {
      if (lineOwner === 'adult') {
        voicesOk = true;
      } else if (lineOwner) {
        try {
          voicesOk = localStorage.getItem(voiceOkKey(lineOwner)) === '1';
        } catch {
          voicesOk = false;
        }
        const session = (await liveSessions(browserStore(), Date.now() / 1000)).find(
          (x) => x.learnerId === lineOwner
        );
        try {
          sets = JSON.parse(localStorage.getItem(setsKey(lineOwner)) ?? '{}') as typeof sets;
        } catch {
          sets = {};
        }
        openFirstSet();
        if (session && navigator.onLine) {
          try {
            const res = await fetch('/db/rest/v1/rpc/my_story_sets', {
              method: 'POST',
              headers: {
                authorization: `Bearer ${session.token}`,
                'content-type': 'application/json'
              },
              body: '{}'
            });
            if (res.ok) {
              const rows = (await res.json()) as { story_id: string; scene: string | null }[];
              sets = Object.fromEntries(rows.map((r) => [r.story_id, r.scene]));
              localStorage.setItem(setsKey(lineOwner), JSON.stringify(sets));
              openFirstSet();
            }
          } catch {
            // Offline: the last sets stand.
          }
          try {
            const res = await fetch('/db/rest/v1/rpc/my_voices', {
              method: 'POST',
              headers: {
                authorization: `Bearer ${session.token}`,
                'content-type': 'application/json'
              },
              body: '{}'
            });
            if (res.ok) {
              voicesOk = (await res.json()) === true;
              localStorage.setItem(voiceOkKey(lineOwner), voicesOk ? '1' : '0');
            }
          } catch {
            // Offline: the last answer stands.
          }
        }
        // Switched off by the parent: this child's lines go from this phone.
        if (!voicesOk) await forget(lineOwner);
      }
      // Lines of anyone no longer signed in on this phone (or an adult who signed out) go too.
      const live = new Set(
        (await liveSessions(browserStore(), Date.now() / 1000)).map((x) => x.learnerId)
      );
      for (const o of await lines.owners()) {
        if (o === 'adult' ? !(hasAdult || previewVoices) : !live.has(o)) await lines.removeOwner(o);
      }
    })();
  });

  async function forget(who: string) {
    await lines.removeOwner(who);
    cast = cast.map((a) => {
      const copy = { ...a };
      delete copy.line;
      return copy;
    });
  }

  async function startRecording() {
    if (running || rec !== 'idle' || !recordOn) return;
    if (!lineOwner || !voicesOk) {
      say(t('stories_voices_off'));
      return;
    }
    try {
      recording = await record(MAX_MS);
    } catch {
      say(t('stories_no_mic'));
      return;
    }
    rec = 'recording';
    try {
      raw = await recording.done;
      previews = {};
      chosenVoice = null;
      rec = 'choosing';
      say(t('stories_voice_choose'));
    } catch {
      rec = 'idle';
      say(t('stories_no_mic'));
    } finally {
      recording = null;
    }
  }

  const takenVoices = $derived(
    new Set(cast.filter((a, k) => k !== selected && a.line).map((a) => a.line?.voice))
  );

  async function tryVoice(v: Voice) {
    if (!raw || takenVoices.has(v)) {
      if (takenVoices.has(v)) say(t('stories_voice_taken'));
      return;
    }
    chosenVoice = v;
    previews[v] ??= await cartoon(raw, v);
    const samples = previews[v];
    if (samples) {
      const end = voice.character();
      try {
        await voice.ready();
        await playLine({ id: '', owner: '', voice: v, wav: encodeWav(samples), savedAt: 0 });
      } catch {
        // No sound on this phone.
      } finally {
        end();
      }
    }
  }

  async function keepVoice() {
    const v = chosenVoice;
    if (!v || !raw || !lineOwner) return;
    // The voice may still be rendering if Keep is tapped quickly.
    previews[v] ??= await cartoon(raw, v);
    const samples = previews[v];
    if (!samples) return;
    const old = actor?.line?.id;
    const line: Line = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      owner: lineOwner,
      voice: v,
      wav: encodeWav(samples),
      savedAt: Date.now()
    };
    await lines.put(line);
    if (old) await lines.remove(old);
    edit((a) => ({ ...a, line: { id: line.id, voice: v } }));
    dropRaw();
    say(t('stories_voice_kept'));
  }

  function dropRaw() {
    raw = null;
    previews = {};
    chosenVoice = null;
    rec = 'idle';
  }

  /**
   * A character speaks: its turn is reserved before its line is read from the phone (S-10 b), so
   * no helper message can start while the line loads. Resolves when the sound has ended.
   */
  async function speakLine(a: Actor): Promise<void> {
    const end = voice.character();
    try {
      const line = a.line ? await lines.get(a.line.id) : undefined;
      if (line) {
        await voice.ready();
        await playLine(line);
      } else await sound(byId.get(a.character)?.voice ?? 'ding');
    } catch {
      // No sound on this phone.
    } finally {
      end();
    }
  }
  /** The saved story being changed, if one was opened. */
  let openId = $state<string | null>(null);

  function save() {
    if (running) return;
    if (cast.length === 0) {
      say(t('stories_empty'));
      return;
    }
    const r = saveStory(store, owner, { scene, cast }, Date.now(), openId ?? undefined);
    if (r === 'full') say(t('stories_full').replace('{n}', String(MAX_SAVED)));
    else if (r === 'blocked') say(t('stories_not_saved'));
    else {
      openId = r.id;
      shelf = savedStories(store, owner);
      say(t('stories_saved'));
    }
  }

  function open(saved: Saved) {
    if (running) return;
    scene = saved.story.scene;
    cast = saved.story.cast.map((a) => ({ ...a, at: [a.at[0], a.at[1]], row: [...a.row] }));
    selected = 0;
    openId = saved.id;
    say(t('stories_opened'));
  }

  function newStory() {
    if (running) return;
    cast = [];
    openId = null;
    picking = false;
    say(t('stories_new'));
  }

  function remove(saved: Saved, n: number) {
    if (running || !confirm(t('stories_remove_saved_confirm'))) return;
    removeStory(store, owner, saved.id);
    shelf = savedStories(store, owner);
    if (openId === saved.id) openId = null;
    say(t('stories_removed_saved').replace('{n}', String(n)));
  }
  const story = $derived(mode === 'retell' ? stories[storyIndex] : undefined);
  // Access tiers (AP-1, AP-4, AP-a2b2): signed out, the first stories of the list are tries (and
  // Say no, tell a grown-up is always open); past them, the picture gate takes the story's place
  // until someone is registered on this phone. Make your own stays open (a tool, in try mode).
  let gated = $state(false);
  const storyIds = $derived(stories.map((x) => x.id));
  const storyLocked = $derived(
    gated && tryGate !== null && !!story && storyPastTries(story.id, storyIds, tryGate.limit)
  );
  $effect(() => {
    if (!tryGate) return;
    const setup = tryGate;
    void gateLocks(setup.switchOn, setup.drafts).then((locks) => {
      if (!locks) return;
      gated = true;
      addGrownWays(setup.ways);
    });
  });
  const propById = $derived(new Map(props.map((p) => [p.id, p])));
  const storyName = (s: RetellStory) => t(`stories_story_${s.id.replace(/-/g, '_')}`);

  function chooseStory(i: number) {
    const s = stories[i];
    if (!s || running) return;
    storyIndex = i;
    const setScene = sets[s.id];
    scene =
      setScene && s.scenes.includes(setScene as SceneId)
        ? (setScene as SceneId)
        : (s.scenes[0] ?? 'bush');
    cast = s.cast.map((a) => ({ ...a, at: [a.at[0], a.at[1]], row: [] }));
    selected = 0;
    met = null;
    gone = new Set();
  }

  function chooseMode(m: 'retell' | 'make') {
    if (running || m === mode) return;
    if (m === 'make') {
      mode = 'make';
      scene = made.scene;
      cast = made.cast;
      selected = 0;
    } else {
      made = { scene, cast };
      mode = 'retell';
      chooseStory(storyIndex);
    }
    met = null;
    say(t(m === 'make' ? 'stories_make' : 'stories_retell'));
  }

  $effect.pre(() => {
    if (mode === 'retell' && cast.length === 0 && stories.length) chooseStory(0);
  });

  $effect(() => {
    try {
      stars = JSON.parse(localStorage.getItem(STARS_KEY) ?? '{}') as Record<string, number>;
    } catch {
      stars = {};
    }
  });

  function saveStars(id: string, n: number) {
    stars = { ...stars, [id]: Math.max(stars[id] ?? 0, n) };
    try {
      localStorage.setItem(STARS_KEY, JSON.stringify(stars));
    } catch {
      // No storage: the stars last for this visit.
    }
  }

  /** What a strip picture shows, for its spoken name. */
  function stepText(step: StripStep, s: RetellStory) {
    const who = s.cast[step.who];
    const whoName = who ? name(who.character) : '';
    if (step.card) return `${whoName}: ${cardName(step.card)}`;
    if (step.place) return `${whoName}: ${t(`stories_place_${step.place.replace(/-/g, '_')}`)}`;
    const prop = s.props.find(
      (p) => step.reach && p.at[0] === step.reach[0] && p.at[1] === step.reach[1]
    );
    const target = s.cast.findIndex(
      (a, k) =>
        k !== step.who &&
        step.reach &&
        Math.abs(a.at[0] - step.reach[0]) + Math.abs(a.at[1] - step.reach[1]) <= 1
    );
    if (prop)
      return `${whoName}: ${t('stories_go_to').replace('{what}', t(`stories_prop_${prop.prop}`))}`;
    const other = s.cast[target];
    if (other) return `${whoName}: ${t('stories_go_to').replace('{what}', name(other.character))}`;
    return `${whoName}: ${t('stories_go_there')}`;
  }

  const sceneOf = $derived(scenes.find((s) => s.id === scene) ?? scenes[0]);
  const actor = $derived(cast[selected]);
  const name = (id: CharacterId) => t(`stories_character_${id}`);
  const cardName = (c: Card) =>
    ['north', 'east', 'south', 'west', 'jump', 'wait'].includes(c)
      ? t(`junior_block_${c}`)
      : t(`stories_card_${c}`);
  const shown = $derived(
    tick ?? cast.map((a) => ({ at: a.at, size: 0, visible: true, acting: null, card: null }))
  );

  // One voice at a time (S-10): helper messages wait for the story and every character sound.
  // A reviewed recording of the helper's words plays when there is one (VO-c2); with voice off
  // for the site or the learner's school, helper messages are shown, not spoken. Characters'
  // own voices are part of the story and stay.
  const voice = oneVoice(
    clipSpeaker(
      browserSpeaker(language === 'zu' ? 'zu-ZA' : 'en-ZA'),
      voiceSetup.phrases,
      canPlayOpus()
    ),
    browserClock,
    browserLog
  );
  let helperVoice = voiceSetup.on;
  $effect(() => {
    if (!voiceSetup.on) return;
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        helperVoice = !off;
      });
    } catch {
      // Storage blocked: nothing is kept about the learner, so the voice stays.
    }
  });
  // Leaving the story drops any waiting helper message.
  $effect(() => {
    const leave = () => voice.clear();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  });
  /** A helper message: shown at once for screen readers, spoken when no character is sounding. */
  function say(text: string, kind = 'other') {
    announce = text;
    if (helperVoice) voice.helper(text, kind);
  }

  function fill(f: string, a: Actor) {
    if (f === 'skin') return SKIN[a.skin ?? 0] ?? SKIN[0];
    if (f === 'hair') return HAIR_COLOUR;
    return f;
  }

  function chooseScene(id: SceneId) {
    if (running) return;
    scene = id;
    say(t(`stories_scene_${id}`));
  }

  function addCharacter(id: CharacterId) {
    if (cast.length >= MAX_CAST) return;
    const c = byId.get(id);
    cast = [
      ...cast,
      { character: id, at: startSquare(cast), row: [], ...(c?.looks ? { skin: 0, hair: 0 } : {}) }
    ];
    selected = cast.length - 1;
    picking = false;
    say(name(id));
  }

  function removeCharacter(i: number) {
    const who = cast[i];
    cast = cast.filter((_, k) => k !== i);
    selected = Math.max(0, Math.min(selected, cast.length - 1));
    if (who) say(`${name(who.character)}: ${t('stories_removed')}`);
  }

  function edit(change: (a: Actor) => Actor) {
    cast = cast.map((a, k) => (k === selected ? change(a) : a));
  }

  function addCard(card: Card) {
    if (!actor || actor.row.length >= MAX_ROW) return;
    edit((a) => ({ ...a, row: [...a.row, { card }] }));
    say(cardName(card));
  }

  /** A repeat number goes under the last card (as in Junior). */
  function repeat(times: number) {
    const last = actor?.row.at(-1);
    if (!actor || !last) return;
    edit((a) => ({ ...a, row: [...a.row.slice(0, -1), { card: last.card, times }] }));
    say(`${cardName(last.card)}, ${t(`junior_block_${REPEAT_WORD[times]}`)}`);
  }

  const removeCard = (j: number) => edit((a) => ({ ...a, row: a.row.filter((_, k) => k !== j) }));

  // Ready-made sounds (until step 4): one short tune per voice, made by the browser.
  const VOICE_SOUND: Record<string, [number, number, 'sawtooth' | 'triangle' | 'square' | 'sine']> =
    {
      giant: [110, 90, 'sawtooth'],
      mouse: [1800, 2400, 'triangle'],
      robot: [440, 440, 'square'],
      bee: [220, 260, 'sawtooth'],
      boy: [300, 360, 'triangle'],
      girl: [420, 520, 'triangle'],
      ding: [880, 880, 'sine']
    };
  let audio: AudioContext | null = null;
  /** A ready-made sound: waits for the helper to be silent (S-10 e); resolves when it ends. */
  async function sound(kind: string): Promise<void> {
    const [from, to, type] = VOICE_SOUND[kind] ?? [880, 880, 'sine'];
    const end = voice.character();
    await voice.ready();
    try {
      audio ??= new AudioContext();
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(from, audio.currentTime);
      o.frequency.linearRampToValueAtTime(to, audio.currentTime + 0.3);
      g.gain.value = 0.12;
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.35);
    } catch {
      // No sound on this phone.
    }
    await wait(400);
    end();
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function play() {
    if (running) return;
    if (!cast.some((a) => a.row.length)) {
      say(t('stories_empty'));
      return;
    }
    running = true;
    met = null;
    voice.clear();
    // ▶ never speaks (S-10 a): "Playing" is shown and announced to screen readers only.
    announce = t('stories_playing');
    voice.setPlaying(true);
    // Every character sound started while playing: the story ends when the last one has (S-10 c).
    const sounding: Promise<void>[] = [];
    const result = story
      ? retell(
          story,
          scene,
          cast.map((a) => a.row),
          sceneOf?.places ?? {}
        )
      : null;
    const ticks = result?.ticks ?? timeline({ scene, cast });
    const goneBy = story ? propsGone(story, ticks) : [];
    const metBy = story ? stripMetBy(ticks, story.strip, sceneOf?.places ?? {}) : [];
    for (const [i, now] of ticks.entries()) {
      tick = now;
      live = metBy[i] ?? null;
      gone = goneBy[i] ?? new Set();
      now.forEach((s, k) => {
        const who = cast[k];
        if (!who) return;
        if (s.acting === 'speak') sounding.push(speakLine(who));
        if (s.acting === 'sound') sounding.push(sound('ding'));
      });
      await wait(STEP_MS);
    }
    await Promise.all(sounding);
    voice.setPlaying(false);
    live = null;
    if (story && result) {
      met = result.met;
      if (result.done) {
        saveStars(story.id, result.stars);
        say(t(result.stars === 2 ? 'stories_best' : 'stories_well_done'), 'result');
      } else {
        say(t('stories_try_again').replace('{n}', String(result.met + 1)), 'result');
      }
    } else {
      say(t('stories_the_end'), 'result');
    }
    await wait(STEP_MS * 2);
    tick = null;
    gone = new Set();
    running = false;
  }

  const SIZE = { [-1]: 0.7, 0: 1, 1: 1.4 } as Record<number, number>;
  const place = (at: [number, number], size: number, jumping: boolean) =>
    `transform: translate(${at[0] * STAGE.cell}px, ${at[1] * STAGE.cell - (jumping ? 14 : 0)}px)` +
    ` translate(20px, 40px) scale(${SIZE[size] ?? 1}) translate(-20px, -40px)`;
  // Numbered flags on the stage where the strip says to go (S-11); Retell only. A flag is green
  // once its picture has happened in order: while playing, and after the run.
  const flags = $derived(story ? stripFlags(story.strip, sceneOf?.places ?? {}) : []);
  const reached = (n: number) => n <= (live ?? met ?? 0);
  const flagText = (f: (typeof flags)[number]) => {
    const who = story?.cast[f.who];
    const label = t('stories_flag')
      .replace('{n}', String(f.n))
      .replace('{who}', who ? name(who.character) : '');
    return reached(f.n) ? `${label} ${t('stories_flag_reached')}` : label;
  };
  const stageText = $derived(
    `${t('stories_stage')}: ${t(`stories_scene_${scene}`)}. ${cast.map((a) => name(a.character)).join(', ')}` +
      flags.map((f) => `. ${flagText(f).replace(/\.$/, '')}`).join('')
  );
  /** Where a place sits on the stage, as a viewBox: the strip shows the place's own picture. */
  const placeView = (place: string) => {
    const [c, r] = sceneOf?.places?.[place] ?? [0, 0];
    return `${c * STAGE.cell - 4} ${r * STAGE.cell - 4} ${STAGE.cell + 8} ${STAGE.cell + 8}`;
  };
</script>

<div class="stories light-only" class:big bind:this={root}>
  <div class="modes" role="group" aria-label={t('stories_title_short')}>
    <button
      type="button"
      aria-pressed={mode === 'retell'}
      disabled={running}
      onclick={() => chooseMode('retell')}
    >
      {t('stories_retell')}
    </button>
    <button
      type="button"
      aria-pressed={mode === 'make'}
      disabled={running}
      onclick={() => chooseMode('make')}
    >
      {t('stories_make')}
    </button>
  </div>

  {#if story}
    <div class="picker" role="group" aria-label={t('stories_choose')}>
      {#each order as i (stories[i]?.id)}
        {@const s = stories[i] as RetellStory}
        {@const first = byId.get(s.cast[0]?.character ?? 'rhino')}
        {@const isSet = s.id in sets}
        <button
          type="button"
          class="who story"
          aria-pressed={i === storyIndex}
          class:set={isSet}
          aria-label={`${isSet ? `${t('stories_set_for_you')}: ` : ''}${i + 1}. ${storyName(s)}${stars[s.id] ? `, ${t('stories_stars').replace('{n}', String(stars[s.id]))}` : ''}`}
          disabled={running}
          onclick={() => {
            chooseStory(i);
            say(storyLocked && tryGate ? tryGate.words.say : storyName(s));
          }}
        >
          <svg viewBox="0 0 40 40" aria-hidden="true">
            {#each first?.shapes ?? [] as p, k (k)}<path
                d={p.d}
                fill={p.fill === 'skin'
                  ? SKIN[s.cast[0]?.skin ?? 0]
                  : p.fill === 'hair'
                    ? HAIR_COLOUR
                    : p.fill}
              />{/each}
            {#if first?.looks}<path d={HAIR[s.cast[0]?.hair ?? 0]} fill={HAIR_COLOUR} />{/if}
          </svg>
          <span class="num" aria-hidden="true">{i + 1}{isSet ? ' ★' : ''}</span>
          {#if stars[s.id]}<span class="got" aria-hidden="true">
              {'★'.repeat(stars[s.id] ?? 0)}
            </span>{/if}
        </button>
      {/each}
    </div>

    {#if storyLocked && tryGate}
      <JuniorTryPanel setup={tryGate} onsay={(words) => say(words)} />
    {:else}
      <p class="label">{t('stories_strip')}</p>
      <ol class="strip" aria-label={t('stories_strip')}>
        {#each story.strip as step, i (i)}
          {@const who = story.cast[step.who]}
          {@const c = who ? byId.get(who.character) : undefined}
          {@const prop = story.props.find(
            (p) => step.reach && p.at[0] === step.reach[0] && p.at[1] === step.reach[1]
          )}
          {@const pic = prop ? propById.get(prop.prop) : undefined}
          <li
            class:done={met !== null && i < met}
            class:next={met !== null && i === met}
            aria-label={`${i + 1}. ${stepText(step, story)}`}
          >
            <span class="num" aria-hidden="true">{i + 1}</span>
            <svg viewBox="0 0 80 40" aria-hidden="true">
              {#each c?.shapes ?? [] as p, k (k)}<path
                  d={p.d}
                  fill={who ? fill(p.fill, { ...who, row: [] }) : p.fill}
                />{/each}
              {#if c?.looks && who}<path d={HAIR[who.hair ?? 0]} fill={HAIR_COLOUR} />{/if}
              <g transform="translate(40 0)">
                {#if step.card}
                  <rect
                    x="6"
                    y="6"
                    width="28"
                    height="28"
                    rx="6"
                    class={`strip-card ${step.card}`}
                  />
                  <path
                    d={STORY_CARD_ICON[step.card] ??
                      BLOCK_ICON[step.card as keyof typeof BLOCK_ICON]}
                    transform="translate(8 8) scale(1)"
                    class="strip-icon"
                  />
                {:else if pic}
                  {#each pic.shapes as p, k (k)}<path d={p.d} fill={p.fill} />{/each}
                {:else if step.place && sceneOf}
                  <svg x="0" y="0" width="40" height="40" viewBox={placeView(step.place)}>
                    {#each sceneOf.shapes as p, k (k)}<path d={p.d} fill={p.fill} />{/each}
                  </svg>
                {:else}
                  <path
                    d={START_ICON}
                    transform="translate(8 8)"
                    class="strip-flag"
                    class:reached={reached(i + 1)}
                  />
                {/if}
              </g>
            </svg>
          </li>
        {/each}
      </ol>
    {/if}
  {/if}

  {#if !storyLocked}
    {#if !story || story.scenes.length > 1}
      <div class="scenes" role="group" aria-label={t('stories_scene')}>
        {#each scenes.filter((x) => !story || story.scenes.includes(x.id)) as s (s.id)}
          <button
            type="button"
            class="scene"
            aria-pressed={scene === s.id}
            aria-label={t(`stories_scene_${s.id}`)}
            disabled={running}
            onclick={() => chooseScene(s.id)}
          >
            <svg viewBox="0 0 320 200" aria-hidden="true">
              {#each s.shapes as p, i (i)}<path d={p.d} fill={p.fill} />{/each}
            </svg>
          </button>
        {/each}
      </div>
    {/if}

    <svg class="stage" viewBox="0 0 320 200" role="img" aria-label={stageText}>
      {#if sceneOf}
        {#each sceneOf.shapes as p, i (i)}<path d={p.d} fill={p.fill} />{/each}
      {/if}
      {#each flags as f, i (f.n)}
        {@const twin = flags.slice(0, i).filter((g) => g.at[0] === f.at[0] && g.at[1] === f.at[1])}
        <g
          class="flag"
          class:reached={reached(f.n)}
          data-flag={f.n}
          transform={`translate(${f.at[0] * STAGE.cell + twin.length * 18} ${f.at[1] * STAGE.cell})`}
        >
          <path class="pole" d="M4 2h3v36H4z" />
          <path class="cloth" d="M7 2h28l-6 8 6 8H7z" />
          <circle cx="17" cy="10" r="7" class="badge" />
          <text x="17" y="14" text-anchor="middle" class="flag-num">{f.n}</text>
        </g>
      {/each}
      {#if story}
        {#each story.props as q, i (i)}
          {@const pic = propById.get(q.prop)}
          {#if pic && !gone.has(i)}
            <g transform={`translate(${q.at[0] * STAGE.cell} ${q.at[1] * STAGE.cell})`}>
              {#each pic.shapes as p, k (k)}<path d={p.d} fill={p.fill} />{/each}
            </g>
          {/if}
        {/each}
      {/if}
      {#each cast as a, k (k)}
        {@const s = shown[k]}
        {@const c = byId.get(a.character)}
        {#if s && c}
          <g
            class="actor"
            class:gone={!s.visible}
            class:chosen={!running && k === selected}
            style={place(s.at, s.size, s.acting === 'jump')}
          >
            {#each c.shapes as p, i (i)}<path d={p.d} fill={fill(p.fill, a)} />{/each}
            {#if c.looks}<path d={HAIR[a.hair ?? 0]} fill={HAIR_COLOUR} />{/if}
            {#if s.acting === 'speak' || s.acting === 'sound'}
              <path
                class="bubble"
                d={STORY_CARD_ICON[s.acting]}
                transform="translate(26 -14) scale(0.75)"
              />
            {/if}
          </g>
        {/if}
      {/each}
    </svg>

    <!-- The control bar sits right under the stage, so ▶ and the story are on screen together (step 6e). -->
    <div class="controls">
      {#if !story}
        <button
          type="button"
          class="tool"
          aria-label={t('stories_new')}
          disabled={running}
          onclick={newStory}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={NEW_ICON} /></svg>
        </button>
        <button
          type="button"
          class="tool save"
          aria-label={t('stories_save')}
          disabled={running}
          onclick={save}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SAVE_ICON} /></svg>
        </button>
      {/if}
      {#if actor}
        <button
          type="button"
          class="tool"
          aria-label={t('stories_undo')}
          disabled={running || !actor.row.length}
          onclick={() => removeCard(actor.row.length - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={UNDO_ICON} /></svg>
        </button>
        {#if !story}
          <button
            type="button"
            class="tool"
            aria-label={t('stories_remove')}
            disabled={running}
            onclick={() => removeCharacter(selected)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CLEAR_ICON} /></svg>
          </button>
        {/if}
      {/if}
      <button
        type="button"
        class="tool"
        aria-label={t('junior_big')}
        aria-pressed={big}
        onclick={toggleBig}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={BIG_ICON} /></svg>
      </button>
      <button
        type="button"
        class="tool go"
        data-real-colour
        aria-label={t('stories_play')}
        disabled={running}
        onclick={play}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PLAY_ICON} /></svg>
      </button>
    </div>

    <p class="label">{t('stories_cast')}</p>
    <div class="cast" role="group" aria-label={t('stories_cast')}>
      {#each cast as a, k (k)}
        {@const c = byId.get(a.character)}
        <button
          type="button"
          class="who"
          aria-pressed={k === selected}
          aria-label={name(a.character)}
          disabled={running}
          onclick={() => {
            selected = k;
            say(name(a.character));
          }}
        >
          <svg viewBox="0 0 40 40" aria-hidden="true">
            {#each c?.shapes ?? [] as p, i (i)}<path d={p.d} fill={fill(p.fill, a)} />{/each}
            {#if c?.looks}<path d={HAIR[a.hair ?? 0]} fill={HAIR_COLOUR} />{/if}
          </svg>
        </button>
      {/each}
      {#if !story && cast.length < MAX_CAST}
        <button
          type="button"
          class="who add"
          aria-expanded={picking}
          aria-label={t('stories_add')}
          disabled={running}
          onclick={() => (picking = !picking)}
        >
          +
        </button>
      {/if}
    </div>

    {#if picking}
      <div class="pick" role="group" aria-label={t('stories_add')}>
        {#each characters as c (c.id)}
          <button
            type="button"
            class="who"
            aria-label={name(c.id)}
            onclick={() => addCharacter(c.id)}
          >
            <svg viewBox="0 0 40 40" aria-hidden="true">
              {#each c.shapes as p, i (i)}<path
                  d={p.d}
                  fill={p.fill === 'skin' ? SKIN[0] : p.fill === 'hair' ? HAIR_COLOUR : p.fill}
                />{/each}
              {#if c.looks}<path d={HAIR[0]} fill={HAIR_COLOUR} />{/if}
            </svg>
          </button>
        {/each}
      </div>
    {/if}

    {#if actor}
      {@const c = byId.get(actor.character)}
      {#if c?.looks}
        <div class="looks">
          <div role="group" aria-label={t('stories_skin')}>
            {#each SKIN as colour, i (colour)}
              <button
                type="button"
                class="swatch"
                style={`--c:${colour}`}
                aria-pressed={(actor.skin ?? 0) === i}
                aria-label={`${t('stories_skin')} ${i + 1}`}
                disabled={running}
                onclick={() => edit((a) => ({ ...a, skin: i }))}
              ></button>
            {/each}
          </div>
          <div role="group" aria-label={t('stories_hair')}>
            {#each HAIR as d, i (d)}
              <button
                type="button"
                class="swatch hair"
                aria-pressed={(actor.hair ?? 0) === i}
                aria-label={`${t('stories_hair')} ${i + 1}`}
                disabled={running}
                onclick={() => edit((a) => ({ ...a, hair: i }))}
              >
                <svg viewBox="10 0 20 20" aria-hidden="true"><path {d} fill={HAIR_COLOUR} /></svg>
              </button>
            {/each}
          </div>
        </div>
      {/if}

      <p class="label">{t('stories_row').replace('{name}', name(actor.character))}</p>
      <!-- The cards keep their own colours (brand §2.6, Junior cards v1.7). -->
      <ol
        class="row"
        aria-label={t('stories_row').replace('{name}', name(actor.character))}
        data-real-colour
      >
        <li>
          <span class="card start" role="img" aria-label={t('junior_start')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={START_ICON} /></svg>
          </span>
        </li>
        {#each actor.row as rc, j (j)}
          <li>
            <button
              type="button"
              class={`card ${rc.card}`}
              class:lit={running && tick?.[selected]?.card === j}
              aria-label={`${cardName(rc.card)}${rc.times ? `, ${t(`junior_block_${REPEAT_WORD[rc.times]}`)}` : ''}. ${t('junior_take_out')}`}
              disabled={running}
              onclick={() => removeCard(j)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d={STORY_CARD_ICON[rc.card] ?? BLOCK_ICON[rc.card as keyof typeof BLOCK_ICON]}
                />
              </svg>
              {#if rc.times}<span class="under" aria-hidden="true">{rc.times}</span>{/if}
            </button>
          </li>
        {/each}
      </ol>

      <div class="palette" role="group" aria-label={t('junior_blocks')} data-real-colour>
        {#each CARDS as card (card)}
          <button
            type="button"
            class={`card big ${card}`}
            aria-label={cardName(card)}
            disabled={running}
            onclick={() => addCard(card)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={STORY_CARD_ICON[card] ?? BLOCK_ICON[card as keyof typeof BLOCK_ICON]} />
            </svg>
          </button>
        {/each}
        {#each [2, 3, 4, 5] as n (n)}
          <button
            type="button"
            class="card big repeat"
            aria-label={`×${n} ${t(`junior_block_${REPEAT_WORD[n]}`)}`}
            disabled={running || !actor.row.length}
            onclick={() => repeat(n)}
          >
            <span aria-hidden="true">×{n}</span>
          </button>
        {/each}
      </div>
      <!-- The microphone sits below the cards, under ×5 (owner, 2026-12-03). -->
      <div class="voice">
        {#if !recordOn}
          <p class="muted" data-testid="stories-record-off">
            <span aria-hidden="true">🎤🔒</span>
            {t('stories_record_off')}
          </p>
        {:else if rec === 'idle'}
          <button
            type="button"
            class="tool mic"
            data-real-colour
            class:has={!!actor.line}
            aria-label={actor.line
              ? `${t('stories_record')}: ${t(`stories_voice_${actor.line.voice}`)}`
              : t('stories_record')}
            disabled={running}
            onclick={startRecording}
          >
            <span aria-hidden="true">🎤</span>
          </button>
          {#if previewVoices}
            <p class="muted">{t('stories_preview_voices')}</p>
          {/if}
          {#if !voicesOk}
            <p class="muted"><span aria-hidden="true">🎤🔒</span> {t('stories_voices_off')}</p>
          {/if}
        {:else if rec === 'recording'}
          <button
            type="button"
            class="tool stop"
            aria-label={t('stories_recording')}
            onclick={() => recording?.stop()}
          >
            <span aria-hidden="true">⏹</span>
          </button>
          <span class="bar" aria-hidden="true">
            <span style={`animation-duration:${MAX_MS}ms`}></span>
          </span>
        {:else}
          <div class="voices" role="group" aria-label={t('stories_voice_choose')}>
            {#each VOICES as v (v)}
              <button
                type="button"
                class="who"
                aria-pressed={chosenVoice === v}
                aria-label={t(`stories_voice_${v}`)}
                disabled={takenVoices.has(v)}
                onclick={() => tryVoice(v)}
              >
                <span aria-hidden="true">{VOICE_PICTURE[v]}</span>
              </button>
            {/each}
          </div>
          <div class="controls">
            <button type="button" class="tool" aria-label={t('stories_discard')} onclick={dropRaw}>
              <span aria-hidden="true">✗</span>
            </button>
            <button
              type="button"
              class="tool go"
              data-real-colour
              aria-label={t('stories_keep')}
              disabled={!chosenVoice}
              onclick={keepVoice}
            >
              <span aria-hidden="true">✓</span>
            </button>
          </div>
        {/if}
      </div>
    {:else}
      <p class="muted">{t('stories_empty')}</p>
    {/if}
  {/if}

  {#snippet thumb(st: { scene: SceneId; cast: Actor[] })}
    {@const sc = scenes.find((x) => x.id === st.scene)}
    <svg viewBox="0 0 320 200" aria-hidden="true">
      {#each sc?.shapes ?? [] as p, i (i)}<path d={p.d} fill={p.fill} />{/each}
      {#each st.cast as a, k (k)}
        {@const c = byId.get(a.character)}
        <g transform={`translate(${a.at[0] * STAGE.cell} ${a.at[1] * STAGE.cell})`}>
          {#each c?.shapes ?? [] as p, i (i)}<path d={p.d} fill={fill(p.fill, a)} />{/each}
          {#if c?.looks}<path d={HAIR[a.hair ?? 0]} fill={HAIR_COLOUR} />{/if}
        </g>
      {/each}
    </svg>
  {/snippet}

  {#if !story}
    <p class="label">{t('stories_mine')}</p>
    {#if shelf.length === 0}
      <p class="muted">{t('stories_mine_none')}</p>
    {:else}
      <ul class="shelf" aria-label={t('stories_mine')}>
        {#each shelf as saved, i (saved.id)}
          <li>
            <button
              type="button"
              class="thumb"
              aria-pressed={openId === saved.id}
              aria-label={t('stories_mine_one').replace('{n}', String(i + 1))}
              disabled={running}
              onclick={() => open(saved)}
            >
              {@render thumb(saved.story)}
              <span class="num" aria-hidden="true">{i + 1}</span>
            </button>
            <button
              type="button"
              class="drop"
              aria-label={t('stories_remove_saved').replace('{n}', String(i + 1))}
              disabled={running}
              onclick={() => remove(saved, i + 1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CLEAR_ICON} /></svg>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  <p class="visually-hidden" role="status" aria-live="polite">{announce}</p>
</div>

<style>
  .stories {
    display: grid;
    gap: var(--space-3);
    /* Light only, like the code editor: a white panel in dark mode too. */
    border-radius: var(--radius-card);
    background: var(--color-bg);
    color: var(--color-text);
  }
  /* Big screen: everything bigger; on a wide projector the stage sits beside the cards. */
  .stories.big {
    max-width: none;
    overflow-y: auto;
    max-height: 100vh;
    background: var(--color-bg);
    padding: var(--space-4);
  }
  .stories.big .card {
    width: 64px;
    height: 64px;
  }
  .stories.big .card.big {
    width: 76px;
    height: 76px;
  }
  .stories.big .card svg {
    width: 42px;
    height: 42px;
  }
  .stories.big .strip li {
    font-size: 1.25rem;
  }
  @media (min-width: 60rem) {
    .stories.big {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      align-items: start;
      column-gap: var(--space-5);
    }
    .stories.big > * {
      grid-column: 2;
    }
    .stories.big > .stage {
      grid-column: 1;
      grid-row: 1 / span 12;
      position: sticky;
      top: 0;
    }
  }
  /* Children who find movement hard: characters jump to their square instead of sliding. */
  @media (prefers-reduced-motion: reduce) {
    .actor {
      transition: none;
    }
  }
  .modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .modes button {
    min-height: 48px;
    border: 3px solid var(--color-soft-2);
    border-radius: 12px;
    background: var(--color-surface);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .modes button[aria-pressed='true'] {
    border-color: var(--color-accent);
    background: var(--color-gold-tint);
  }
  .picker {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
  }
  .who.story.set {
    border-color: var(--color-accent);
    background: var(--color-gold-tint);
  }
  .who.story {
    position: relative;
    width: auto;
    height: 64px;
  }
  .who.story svg {
    height: 44px;
  }
  .who .num,
  .strip .num {
    position: absolute;
    top: 2px;
    left: 4px;
    font-size: 0.8rem;
    font-weight: 700;
  }
  .who .got {
    position: absolute;
    bottom: 0;
    right: 4px;
    color: var(--color-link);
    font-size: 0.8rem;
  }
  .strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .strip li {
    position: relative;
    padding: 4px;
    border: 3px solid var(--color-soft-2);
    border-radius: 12px;
    background: var(--color-surface);
  }
  .strip li.done {
    border-color: var(--color-accent);
  }
  .strip li.next {
    border-color: #c62828; /* real colour */
    border-style: dashed;
  }
  .strip svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .strip-card {
    fill: #6a35b0; /* real colour */
  }
  .strip-card.speak,
  .strip-card.sound {
    fill: #ad1457; /* real colour */
  }
  .strip-card.jump {
    fill: #1c5fb8; /* real colour */
  }
  .strip-icon,
  .strip-flag {
    fill: #fff; /* real colour */
    fill-rule: evenodd;
  }
  .strip-flag {
    fill: #c62828; /* real colour */
  }
  .strip-flag.reached {
    fill: #2e7d32; /* real colour */
  }
  .flag .pole {
    fill: #5d4037; /* real colour */
  }
  .flag .cloth {
    fill: #c62828; /* real colour */
    stroke: #fff; /* real colour */
    stroke-width: 1;
  }
  .flag.reached .cloth {
    fill: #2e7d32; /* real colour */
  }
  .flag .badge {
    fill: #fff; /* real colour */
  }
  .flag-num {
    font:
      700 11px system-ui,
      sans-serif;
    fill: #1a1a1a; /* real colour */
  }
  @media print {
    /* The printed sheet (S-11): the strip and the stage with its numbered flags, nothing to tap. */
    .stories :global(button),
    .stories .modes,
    .stories .scenes {
      display: none;
    }
    .stories .stage {
      max-width: 16cm;
    }
  }
  .scenes {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
  }
  .scene {
    padding: 0;
    border: 3px solid transparent;
    border-radius: 8px;
    background: none;
    min-height: 44px;
    cursor: pointer;
  }
  .scene[aria-pressed='true'] {
    border-color: var(--color-accent);
  }
  .scene svg {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 5px;
  }
  .stage {
    width: 100%;
    height: auto;
    border-radius: 12px;
    border: 2px solid var(--color-soft-2);
    overflow: hidden;
  }
  .actor {
    transition:
      transform 0.5s ease,
      opacity 0.3s;
  }
  .actor.gone {
    opacity: 0;
  }
  .actor.chosen {
    filter: drop-shadow(0 0 2px #fff) drop-shadow(0 0 3px var(--color-accent)); /* real colour */
  }
  .bubble {
    fill: #fff; /* real colour */
    stroke: #333; /* real colour */
    stroke-width: 1.2;
  }
  .label {
    margin: 0;
    font-weight: 700;
  }
  .cast,
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .who {
    width: 56px;
    height: 56px;
    padding: 4px;
    border: 3px solid var(--color-soft-2);
    border-radius: 12px;
    background: var(--color-surface);
    font-size: 2rem;
    line-height: 1;
    cursor: pointer;
  }
  .who[aria-pressed='true'] {
    border-color: var(--color-accent);
  }
  .who svg {
    width: 100%;
    height: 100%;
  }
  .looks {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .looks > div {
    display: flex;
    gap: 6px;
  }
  .swatch {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 3px solid var(--color-soft-2);
    background: var(--c, #fff); /* real colour */
    cursor: pointer;
    padding: 4px;
  }
  .swatch[aria-pressed='true'] {
    border-color: var(--color-accent);
  }
  .swatch.hair svg {
    width: 100%;
    height: 100%;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    min-height: 52px;
  }
  .card {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border: 0;
    border-radius: 10px;
    background: var(--card, #1c5fb8); /* real colour */
    color: var(--card-on, #fff); /* real colour */
    cursor: pointer;
    font: inherit;
    font-weight: 700;
    font-size: 1.2rem;
  }
  .card svg {
    width: 30px;
    height: 30px;
    fill: #fff; /* real colour */
    fill-rule: evenodd;
  }
  .card.big {
    width: 56px;
    height: 56px;
  }
  .card.start {
    background: #2e7d32; /* real colour */
  }
  .card.jump,
  .card.wait {
    --card: #1c5fb8; /* real colour */
  }
  .card.grow,
  .card.shrink,
  .card.hide,
  .card.show {
    --card: #6a35b0; /* real colour */
  }
  .card.wait {
    --card: #5d6b75; /* real colour */
  }
  .card.sound,
  .card.speak {
    --card: #ad1457; /* real colour */
  }
  .card.repeat {
    --card: var(--color-gold);
    --card-on: var(--color-on-gold);
  }
  .card.lit {
    outline: 4px solid var(--color-accent);
    outline-offset: 2px;
  }
  .card:disabled {
    cursor: default;
  }
  .under {
    position: absolute;
    bottom: -10px;
    right: -6px;
    min-width: 22px;
    border-radius: 11px;
    background: var(--color-gold);
    color: var(--color-on-gold);
    border: 2px solid var(--color-bg);
    font-size: 0.9rem;
    line-height: 18px;
  }
  .palette {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    justify-content: flex-end;
  }
  .tool {
    display: inline-grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border: 0;
    border-radius: 50%;
    background: var(--color-control);
    cursor: pointer;
  }
  .tool svg {
    width: 28px;
    height: 28px;
    fill: var(--color-bg);
  }
  .voice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .voice .muted {
    margin: 0;
    flex: 1;
  }
  .tool.mic,
  .tool.stop {
    font-size: 1.6rem;
    color: #fff; /* real colour */
  }
  .tool.mic {
    background: #ad1457; /* real colour */
  }
  .tool.mic.has {
    outline: 4px solid var(--color-accent);
  }
  .tool.stop {
    background: #c62828; /* real colour */
  }
  .bar {
    flex: 1;
    height: 12px;
    border-radius: 6px;
    background: var(--color-border);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: #c62828; /* real colour */
    animation-name: fill;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
    width: 0;
  }
  @keyframes fill {
    to {
      width: 100%;
    }
  }
  .voices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .tool.save {
    background: var(--color-accent);
  }
  .shelf {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .shelf li {
    position: relative;
  }
  .thumb {
    position: relative;
    display: block;
    width: 100%;
    padding: 0;
    border: 3px solid var(--color-soft-2);
    border-radius: 12px;
    background: none;
    overflow: hidden;
    cursor: pointer;
  }
  .thumb[aria-pressed='true'] {
    border-color: var(--color-accent);
  }
  .thumb svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .thumb .num {
    position: absolute;
    top: 4px;
    left: 6px;
    padding: 0 6px;
    border-radius: 8px;
    background: var(--color-surface);
    font-weight: 700;
  }
  .drop {
    position: absolute;
    top: 4px;
    right: 4px;
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 50%;
    background: var(--color-control);
    cursor: pointer;
  }
  .drop svg {
    width: 22px;
    height: 22px;
    fill: var(--color-bg);
  }
  .tool.go {
    background: #2e7d32; /* real colour */
    width: 64px;
    height: 64px;
  }
  .tool:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
