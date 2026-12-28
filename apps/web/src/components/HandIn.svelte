<script lang="ts">
  // Hand in a lesson's work (submissions spec §4.1, SUB-1b): the evidence checklist, the program
  // from the code editor (with its versions and run check), notes and an answer-sheet code.
  // Saved in this learner's outbox on the phone and sent with their own session when online.
  // Photos (SUB-1c1): each one is shrunk, its faces blurred and its metadata removed on the phone
  // before it is kept; the face check loads only when the first photo is added.
  // Kept small: no Blockly, no simulator, no face check up front (§9: under 60 KB).
  // A school task (SUB-3b2, /me/task/#a=<allocation>): the evidence its brief asks for, photos
  // from the camera only, the program from the task's lesson draft, and hand_in_task.
  import { onMount } from 'svelte';
  import { browserStore, currentLearner } from '../learner/sessions';
  import ModuleNotice from './ModuleNotice.svelte';
  import RegisterWays from './RegisterWays.svelte';
  import { codeFile, type Draft, readDraft } from '../submit/program';
  import {
    browserHandIns,
    type FileItem,
    handInId,
    type HandIn,
    type NoteItem,
    onMobileData,
    sendHandIns,
    type SheetItem
  } from '../submit/outbox';
  import { nameWarning, SHEET_CODE } from '../submit/checks';
  import { allocationFrom, readTasks, saveTasks, type TaskCopy, taskState } from '../submit/tasks';
  import { circuitChoices, circuitFile, type CircuitChoice } from '../lab/evidence';
  import { lastSerial, serialFile } from '../lab/serial';
  import { browserSnapshots, type Snapshot } from '../lab/snapshot';
  import { LAB_VIEWS } from '../lab/view';
  import VideoClip, { type Clip } from './VideoClip.svelte';
  import { capPhotos, photoLimitFrom } from '../submit/photo-cap';

  type Need = 'required' | 'optional' | 'off';
  interface Shot {
    id: string;
    label: string;
  }
  interface Asked {
    code: Need;
    notes: Need;
    answer_sheet: 'optional' | 'off';
    /** The guided shots come first; up to max photos in all. */
    photos: { min: number; max: number; shots: Shot[] } | null;
    /** A circuit from the electronics lab (EL-d3); lessons only. */
    circuit?: Need;
  }
  interface Props {
    labels: Record<string, string>;
    /** The lesson; empty for a school task (it comes with the task). */
    lesson: string;
    evidence: Asked;
    editorHref: string;
    signInHref: string;
    /** Where an adult registers free (AP-a2c1); the account page by default. */
    accountHref?: string;
    /** A school task's hand-in screen (SUB-3b2). */
    task?: boolean;
    /** The editor link per lesson with a starter program, for a school task's program. */
    editorLinks?: Record<string, string>;
    /** Where the lesson's own lab circuit is kept on the phone (EL-d3). */
    labKey?: string;
    /** The lab's own link, for making the circuit. */
    labHref?: string;
    /** My projects (PL-a3): share a handed-in lesson build to the project library. */
    shareHref?: string;
    /** A remote build challenge's team hand-in screen (SUB-4d2, /remote-build/#t=<team>). */
    team?: boolean;
    /**
     * Photos in a learner's own hand-ins are switched off (MOD-g4aj): a lesson's page already
     * asks for none and sets this when the lesson had photos; a school task drops its own.
     */
    photosOff?: boolean;
  }
  let {
    labels,
    lesson: lessonProp,
    evidence: lessonEvidence,
    editorHref: lessonEditor,
    signInHref,
    accountHref = '/account/',
    task = false,
    editorLinks = {},
    labKey,
    labHref = '/electronics/lab/',
    shareHref,
    team = false,
    photosOff = false
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  /** Photos per hand-in (MOD-g4bj): the school's tighter value for a lesson, once known. */
  let photoLimit = $state<number | null>(null);
  /** The school task, from the copy the learner's page keeps, then from the database. */
  let current = $state<TaskCopy | null>(null);
  let allocation = $state<string | null>(null);
  /** Why the database refused this task's hand-in waiting on the phone. */
  let refused = $state('');
  /** Remote build challenges (SUB-4d2): the learner's teams, and the one chosen by the link. */
  interface Build {
    team_id: string;
    team: string;
    competition: string;
    closes_at: string;
    handed_in: number;
  }
  let builds = $state<Build[]>([]);
  let teamId = $state<string | null>(null);
  const build = $derived(builds.find((b) => b.team_id === teamId) ?? null);
  const teamFrom = (hash: string) => {
    const id = new URLSearchParams(hash.replace(/^#/, '')).get('t') ?? '';
    return /^[0-9a-f-]{36}$/.test(id) ? id : null;
  };
  const lesson = $derived(task ? (current?.lesson_id ?? '') : lessonProp);
  const editorHref = $derived(
    task ? (lesson && editorLinks[lesson]) || editorLinks[''] || '/code/' : lessonEditor
  );
  const evidence = $derived<Asked>(
    task && current
      ? {
          code: current.evidence.code,
          notes: current.evidence.notes,
          answer_sheet: current.evidence.answer_sheet,
          photos:
            !photosOff && current.evidence.photos && current.evidence.photos.max > 0
              ? {
                  min: current.evidence.photos.min,
                  max: current.evidence.photos.max,
                  shots: (current.evidence.photos.shots ?? []).map((id) => ({
                    id,
                    label: t(`submit_shot_${id}`)
                  }))
                }
              : null
        }
      : { ...lessonEvidence, photos: capPhotos(lessonEvidence.photos, photoLimit) }
  );
  /** The photos this hand-in would have asked for, had they not been switched off (MOD-g4aj). */
  const photosDropped = $derived(
    photosOff && (task ? (current?.evidence.photos?.max ?? 0) > 0 : !team)
  );
  const stateNow = $derived(current ? taskState(current, Date.now()) : null);
  const closed = $derived(task && (stateNow === 'checked' || stateNow === 'closed'));
  const PROMPTS = ['made', 'tested', 'improved'] as const;

  let learner = $state<{ id: string; nickname: string; token: string } | null>(null);
  let others = $state<string[]>([]);
  let draft = $state<Draft | null>(null);
  /** Circuits to choose from (EL-d3) and the chosen one's id. */
  let circuits = $state<CircuitChoice[]>([]);
  let circuitId = $state('');
  const needCircuit = $derived<Need>(task ? 'off' : (evidence.circuit ?? 'off'));
  const chosenCircuit = $derived(circuits.find((c) => c.id === circuitId) ?? null);
  /**
   * Snapshots from the lab (EL-31): a snapshot is offered as a circuit; handing it in also sends
   * its three pictures, each through the same face check and shrinking as a photo.
   */
  let snapshots = $state<Snapshot[]>([]);
  const chosenSnapshot = $derived(
    circuitId.startsWith('snap:')
      ? (snapshots.find((s) => `snap:${s.id}` === circuitId) ?? null)
      : null
  );
  const circuitText = $derived(chosenCircuit ? circuitFile(chosenCircuit) : null);
  /**
   * The last serial log (EL-i3c): a snapshot's own, else the one the lab keeps on this phone.
   * Only sent when the learner ticks it, with a circuit.
   */
  let phoneSerial = $state<string | null>(null);
  let withSerial = $state(false);
  const serialText = $derived(
    chosenCircuit ? (chosenSnapshot ? (chosenSnapshot.serial ?? null) : phoneSerial) : null
  );
  let notes = $state<Record<string, string>>({ made: '', tested: '', improved: '' });
  let sheet = $state('');
  /** The back-office face blur switch (SUB-1c2): on unless the database says it is off. */
  let faceBlur = $state(true);
  let storage = $state<{ used_bytes: number; limit_bytes: number; warn: boolean } | null>(null);
  /** Earlier hand-ins of this lesson and the teacher's latest feedback on each (§4.1 step 5). */
  let earlier = $state<
    {
      id: string;
      version: number;
      handed_in_at: string;
      late: boolean;
      status: string;
      feedback: string | null;
      comment: string | null;
    }[]
  >([]);
  /** AI checks of those hand-ins (submissions SUB-4a2), by hand-in id: fixed values only. */
  let aiChecks = $state<
    Record<
      string,
      {
        version: number;
        verdict: string;
        code_tip: string;
        notes_tip: string;
        photo_tip?: string;
        appealed?: boolean;
        answered?: boolean;
      }
    >
  >({});
  /** Send an AI check to a person (submissions SUB-4c): the teacher sees the request. */
  async function appeal(id: string) {
    if (!learner) return;
    try {
      const res = await fetch('/db/rest/v1/rpc/appeal_ai_check', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_submission: id })
      });
      if (res.ok && (await res.json()) === true) {
        const c = aiChecks[id];
        if (c) aiChecks[id] = { ...c, appealed: true };
      }
    } catch {
      // Offline: the button stays, to try again.
    }
  }
  interface Taken {
    key: number;
    shot: string | null;
    label: string;
    bytes: Uint8Array;
    type: string;
    faceCheck: 'passed' | 'blurred' | 'off';
    faces: number;
    source: 'camera' | 'gallery';
    at: string;
    url: string;
  }
  let photos = $state<Taken[]>([]);
  /** A short video (SUB-6b2a), when video is allowed here. */
  let clip = $state<Clip | null>(null);
  /** The slot being checked, and a problem with the last photo. */
  let checking = $state<number | null>(null);
  let photoError = $state('');
  let nextKey = 0;
  let message = $state('');
  let waiting = $state(0);
  let busy = $state(false);
  let ready = $state(false);

  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const code = $derived(draft && evidence.code !== 'off' ? codeFile(draft) : null);
  const codeBytes = $derived(code ? new TextEncoder().encode(code).length : 0);
  const kb = (n: number) => Math.max(1, Math.round(n / 1024));
  const maxPhotos = $derived(evidence.photos?.max ?? 0);
  /** One slot per guided shot, then "another photo" slots up to the maximum. */
  const slots = $derived(
    Array.from({ length: maxPhotos }, (_, i): Shot | null => evidence.photos?.shots[i] ?? null)
  );
  const photoBytes = $derived(photos.reduce((n, p) => n + p.bytes.length, 0));
  /** Which photo is in each slot. */
  let slotKeys = $state<(number | null)[]>([]);
  const photoIn = (i: number) => photos.find((p) => p.key === slotKeys[i]);

  /** The thumbnail: a data: URL (the site's security policy allows no blob: images). */
  const dataUrl = (bytes: Uint8Array, type: string) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('no thumbnail'));
      r.readAsDataURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    });

  async function addPhoto(i: number, input: HTMLInputElement, source: 'camera' | 'gallery') {
    const file = input.files?.[0];
    input.value = '';
    if (!file || checking !== null) return;
    checking = i;
    photoError = '';
    try {
      // The face check and the photo code load here, the first time only (then cached).
      const { preparePhoto } = await import('../submit/photo');
      let find = null;
      if (faceBlur) {
        try {
          find = await (await import('../submit/faces')).loadFaceFinder();
        } catch {
          photoError = t('submit_photo_offline');
          return;
        }
      }
      const made = await preparePhoto(file, find);
      const shot = slots[i] ?? null;
      const old = photoIn(i);
      const key = nextKey++;
      const taken: Taken = {
        key,
        shot: shot?.id ?? null,
        label: shot?.label ?? t('submit_photo_other'),
        bytes: made.bytes,
        type: made.type,
        faceCheck: made.faceCheck,
        faces: made.faces,
        source,
        at: new Date().toISOString(),
        url: await dataUrl(made.bytes, made.type)
      };
      photos = [...photos.filter((p) => p.key !== old?.key), taken];
      const keys = [...slotKeys];
      keys[i] = key;
      slotKeys = keys;
    } catch {
      photoError = t('submit_photo_failed');
    } finally {
      checking = null;
    }
  }

  function removePhoto(i: number) {
    const old = photoIn(i);
    if (!old) return;
    photos = photos.filter((p) => p.key !== old.key);
    const keys = [...slotKeys];
    keys[i] = null;
    slotKeys = keys;
  }
  const warnings = $derived(
    PROMPTS.flatMap((p) => (nameWarning(notes[p] ?? '', others) ? [p] : []))
  );
  const sheetOk = $derived(sheet.trim() === '' || SHEET_CODE.test(sheet.trim().toLowerCase()));
  const missing = $derived(
    [
      evidence.code === 'required' && !draft ? t('submit_need_code') : '',
      needCircuit === 'required' && !chosenCircuit ? t('submit_need_circuit') : '',
      evidence.notes === 'required' && PROMPTS.every((p) => !(notes[p] ?? '').trim())
        ? t('submit_need_notes')
        : '',
      evidence.photos && photos.length < evidence.photos.min
        ? t('submit_need_photos').replace('{n}', String(evidence.photos.min))
        : ''
    ].filter(Boolean)
  );

  async function refresh() {
    if (!learner) return;
    const box = browserHandIns();
    waiting = (await box.pending(learner.id)).length;
    if (waiting > 0 && navigator.onLine) {
      const r = await sendHandIns(box, learner.id, learner.token, fetch, onMobileData());
      waiting = r.left;
      if (r.signedOut) message = t('submit_sign_in_again');
      else if (r.full)
        message = t(r.full === 'school' ? 'submit_school_storage_full' : 'submit_storage_full');
      else if (r.sent > 0) message = t('submit_sent');
    }
    if (task) {
      const mine = (await box.pending(learner.id)).filter((h) => h.allocation === allocation);
      refused = mine.find((h) => h.refused)?.refused ?? '';
      await loadTask();
    }
    if (team) {
      const mine = (await box.pending(learner.id)).filter((h) => h.team && h.team === teamId);
      refused = mine.find((h) => h.refused)?.refused ?? '';
      await loadBuilds();
    }
    try {
      const blur = await fetch('/db/rest/v1/rpc/face_blur_on', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      // Only an explicit "false" switches the face check off.
      if (blur.ok) faceBlur = (await blur.json()) !== false;
    } catch {
      // Offline: faces are blurred.
    }
    try {
      const res = await fetch('/db/rest/v1/rpc/my_storage', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (res.ok) storage = ((await res.json()) as (typeof storage)[]).at(0) ?? null;
      if (task || team) return;
      const rules = await fetch('/db/rest/v1/rpc/my_photo_rules', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (rules.ok) photoLimit = photoLimitFrom(await rules.json());
      const mine = await fetch('/db/rest/v1/rpc/my_hand_ins', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_lesson: lesson })
      });
      const list: unknown = mine.ok ? await mine.json() : [];
      if (Array.isArray(list)) earlier = list as typeof earlier;
      const checks = await fetch('/db/rest/v1/rpc/my_hand_in_checks', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_lesson: lesson })
      });
      const found: unknown = checks.ok ? await checks.json() : [];
      if (Array.isArray(found))
        aiChecks = Object.fromEntries(
          (found as ({ id: string } & (typeof aiChecks)[string])[]).map((c) => [c.id, c])
        );
    } catch {
      // Offline: storage shows next time.
    }
  }

  /** The learner's remote build teams, kept on the phone for when there is no connection. */
  async function loadBuilds() {
    if (!learner) return;
    const key = `rfa-remote-builds-${learner.id}`;
    try {
      builds = JSON.parse(local()?.getItem(key) ?? '[]') as Build[];
    } catch {
      builds = [];
    }
    if (!navigator.onLine) return;
    try {
      const res = await fetch('/db/rest/v1/rpc/my_remote_builds', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (!res.ok) return;
      const list: unknown = await res.json();
      if (!Array.isArray(list)) return;
      builds = list as Build[];
      local()?.setItem(key, JSON.stringify(builds));
    } catch {
      // Offline: the phone's copy.
    }
  }

  /** The school task: the phone's copy first, then the database's (kept for next time). */
  async function loadTask() {
    if (!learner || !allocation) return;
    if (!current)
      current = readTasks(local(), learner.id).find((x) => x.allocation_id === allocation) ?? null;
    if (current) draft = lesson ? readDraft(local(), lesson) : null;
    if (!navigator.onLine) return;
    try {
      const res = await fetch('/db/rest/v1/rpc/my_formal_tasks', {
        method: 'POST',
        headers: { authorization: `Bearer ${learner.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (!res.ok) return;
      const list: unknown = await res.json();
      if (!Array.isArray(list)) return;
      saveTasks(local(), learner.id, list as TaskCopy[]);
      current = (list as TaskCopy[]).find((x) => x.allocation_id === allocation) ?? null;
      draft = lesson ? readDraft(local(), lesson) : null;
    } catch {
      // Offline: the phone's copy.
    }
  }

  const when = (at: number) =>
    new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  async function loadSnapshots() {
    try {
      snapshots = (await browserSnapshots().list()).filter((s) => s.circuit.parts.length);
    } catch {
      return; // No IndexedDB: circuits only.
    }
    circuits = [
      ...circuits,
      ...snapshots.map((s) => ({
        id: `snap:${s.id}`,
        name: t('submit_circuit_snapshot').replace('{n}', when(s.at)),
        circuit: s.circuit
      }))
    ];
    if (!circuitId && needCircuit === 'required') circuitId = circuits[0]?.id ?? '';
  }

  /** A snapshot's pictures made ready like photos: shrunk, faces checked, no metadata. */
  async function snapshotPictures(s: Snapshot): Promise<FileItem[]> {
    const { preparePhoto } = await import('../submit/photo');
    const find = faceBlur ? await (await import('../submit/faces')).loadFaceFinder() : null;
    const out: FileItem[] = [];
    for (const [i, v] of LAB_VIEWS.entries()) {
      // Not fetch(): the site's security policy allows no data: requests.
      const bin = atob(s.pictures[v].slice(s.pictures[v].indexOf(',') + 1));
      const blob = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: 'image/png' });
      const made = await preparePhoto(blob, find);
      out.push({
        type: 'photo',
        position: 15 + i,
        bytes: made.bytes,
        meta: {
          source: 'editor',
          face_check: made.faceCheck,
          shot: `lab-${v}`,
          description: t(`submit_snapshot_${v}`),
          captured_at: new Date(s.at).toISOString()
        }
      });
    }
    return out;
  }

  onMount(() => {
    if (task) allocation = allocationFrom(window.location.hash);
    else if (team) teamId = teamFrom(window.location.hash);
    else {
      draft = readDraft(local(), lesson);
      if (needCircuit !== 'off') {
        circuits = circuitChoices(local(), labKey, t('submit_circuit_lesson'));
        circuitId = circuits[0]?.id ?? '';
        phoneSerial = lastSerial(local());
        void loadSnapshots();
      }
    }
    void (async () => {
      try {
        const id = currentLearner(window.sessionStorage, Date.now());
        const all = await browserStore().all();
        others = all.map((s) => s.nickname);
        const s = all.find((x) => x.learnerId === id);
        if (s && s.expiresAt * 1000 > Date.now())
          learner = { id: s.learnerId, nickname: s.nickname, token: s.token };
      } catch {
        learner = null;
      }
      ready = true;
      await refresh();
    })();
    const online = () => void refresh();
    const moved = () => {
      if (team) teamId = teamFrom(window.location.hash);
    };
    window.addEventListener('online', online);
    window.addEventListener('hashchange', moved);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('hashchange', moved);
    };
  });

  async function handIn() {
    if (!learner || busy || missing.length > 0 || !sheetOk || closed) return;
    if (task && (!current || !allocation)) return;
    if (team && (!build || !teamId)) return;
    busy = true;
    const at = new Date().toISOString();
    const items: (NoteItem | SheetItem)[] = [
      ...PROMPTS.filter((p) => evidence.notes !== 'off' && (notes[p] ?? '').trim()).map(
        (p): NoteItem => ({ type: 'notes', prompt: p, body: (notes[p] ?? '').trim().slice(0, 500) })
      ),
      ...(evidence.answer_sheet !== 'off' && sheet.trim()
        ? [{ type: 'answer_sheet' as const, sheet_code: sheet.trim().toLowerCase() }]
        : [])
    ];
    const files: FileItem[] =
      code && draft
        ? [
            {
              type: 'code',
              position: 8,
              text: code,
              meta: {
                source: 'editor',
                ...(draft.ran ? { runs: draft.ran.ok } : {}),
                captured_at: new Date(draft.savedAt).toISOString()
              }
            }
          ]
        : [];
    // The circuit (EL-d3) at position 14: a small JSON file, like a program.
    if (circuitText && chosenCircuit && needCircuit !== 'off')
      files.push({
        type: 'file',
        position: 14,
        text: circuitText,
        meta: { source: 'editor', description: t('submit_circuit') }
      });
    // A snapshot's three pictures (EL-31) at positions 15 to 17, after the circuit.
    if (chosenSnapshot && needCircuit !== 'off') {
      try {
        files.push(...(await snapshotPictures(chosenSnapshot)));
      } catch {
        message = t('submit_snapshot_failed');
        busy = false;
        return;
      }
    }
    // The last serial log (EL-i3c) at position 18, after the snapshot's pictures.
    if (serialText && withSerial && needCircuit !== 'off')
      files.push({
        type: 'file',
        position: 18,
        text: serialFile(serialText),
        meta: { source: 'editor', description: t('submit_serial') }
      });
    // Photos at positions 9 to 13, in slot order, each with its face check (SUB-1c1).
    slots.forEach((_, i) => {
      const p = photoIn(i);
      if (!p) return;
      files.push({
        type: 'photo',
        position: 9 + i,
        bytes: p.bytes,
        meta: {
          source: p.source,
          face_check: p.faceCheck,
          ...(p.shot ? { shot: p.shot } : {}),
          description: p.label.slice(0, 120),
          captured_at: p.at
        }
      });
    });
    // A short video (SUB-6b2a) at position 19: sent to /files/video, never to AI.
    if (clip)
      files.push({
        type: 'video',
        position: 19,
        bytes: clip.bytes,
        meta: {
          source: 'camera',
          face_check: 'passed',
          duration_s: clip.duration,
          has_audio: clip.hasAudio,
          mobile_data: clip.mobileData,
          captured_at: clip.at
        }
      });
    if (items.length + files.length === 0) {
      busy = false;
      return;
    }
    const h: HandIn = {
      id: await handInId(
        learner.id,
        task ? `task:${allocation}` : team ? `team:${teamId}` : lesson,
        at
      ),
      learner_id: learner.id,
      ...(task && allocation ? { allocation } : {}),
      ...(team && teamId ? { team: teamId } : {}),
      lesson,
      recorded_at: at,
      items,
      files,
      textSent: false,
      filesSent: []
    };
    await browserHandIns().put(h);
    message = t('submit_saved');
    notes = { made: '', tested: '', improved: '' };
    sheet = '';
    photos = [];
    slotKeys = [];
    clip = null;
    busy = false;
    await refresh();
  }
</script>

<div class="hand-in">
  {#if !ready}
    <p>{t('submit_loading')}</p>
  {:else if !learner}
    <RegisterWays
      reason={t('submit_sign_in')}
      {labels}
      learnerHref={signInHref}
      adultHref={accountHref}
    />
  {:else if task && !current}
    <p>{allocation ? t('submit_task_not_here') : t('submit_task_none')}</p>
    <p><a href="/me/">{t('submit_task_back')}</a></p>
  {:else if team && !build}
    <p class="who">{t('submit_as').replace('{name}', learner.nickname)}</p>
    {#if builds.length === 0}
      <p>{t('submit_build_none')}</p>
    {:else}
      {#if teamId}<p role="note">{t('submit_build_not_here')}</p>{/if}
      <h2>{t('submit_build_choose')}</h2>
      <ul class="builds">
        {#each builds as b (b.team_id)}
          <li>
            <a href={`#t=${b.team_id}`}>{b.competition}</a> · {b.team} · {t(
              'submit_task_due'
            ).replace('{date}', new Date(b.closes_at).toLocaleDateString())}
            {#if b.handed_in > 0}
              · {t('submit_version').replace('{n}', String(b.handed_in))}{/if}
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p class="who">{t('submit_as').replace('{name}', learner.nickname)}</p>
    {#if !task}
      <ModuleNotice module="submissions" token={async () => learner?.token ?? null} {labels} />
    {/if}
    {#if team && build}
      <h2>{build.competition}</h2>
      <p class="note">
        {build.team} · {t('submit_task_due').replace(
          '{date}',
          new Date(build.closes_at).toLocaleDateString()
        )}
      </p>
      {#if build.handed_in > 0}
        <p class="status">
          {t('submit_build_handed_in').replace('{n}', String(build.handed_in))}
        </p>
      {/if}
      {#if refused}
        <p class="warn" role="alert">{t('submit_task_refused').replace('{why}', refused)}</p>
      {/if}
      <p class="note">{t('submit_build_team')}</p>
      <p><a href="#">{t('submit_build_other')}</a></p>
    {/if}
    {#if task && current}
      <h2>{current.title}</h2>
      <p class="note">
        {current.school} · {t('submit_task_due').replace(
          '{date}',
          new Date(current.due_at).toLocaleDateString()
        )}
      </p>
      {#if current.handed_in_version !== null}
        <p class="status">
          {current.late ? t('submit_task_handed_in_late') : t('submit_task_handed_in')}
          {current.locked && stateNow === 'checked' ? ` · ${t('submit_task_checked')}` : ''}
        </p>
      {/if}
      {#if stateNow === 'checked'}
        <p role="note">{t('submit_task_checked_note')}</p>
      {:else if stateNow === 'closed'}
        <p role="note">{t('submit_task_closed')}</p>
      {:else if stateNow === 'late'}
        <p class="warn" role="note">{t('submit_task_late')}</p>
      {/if}
      {#if refused}
        <p class="warn" role="alert">{t('submit_task_refused').replace('{why}', refused)}</p>
      {/if}
      <p class="note">{t('submit_task_camera')}</p>
    {/if}

    <h2>{t('submit_checklist')}</h2>
    <ul class="checklist">
      {#if evidence.code !== 'off'}
        <li>{t('submit_code')} · {t(`submit_${evidence.code}`)}</li>
      {/if}
      {#if needCircuit !== 'off'}
        <li>{t('submit_circuit')} · {t(`submit_${needCircuit}`)}</li>
      {/if}
      {#if evidence.photos}
        <li>
          {t('submit_photos')} · {evidence.photos.min > 0
            ? t('submit_need_photos').replace('{n}', String(evidence.photos.min))
            : t('submit_optional')}
        </li>
      {/if}
      {#if photosDropped}
        <li>{t('submit_photos_off')}</li>
      {/if}
      {#if evidence.notes !== 'off'}
        <li>{t('submit_notes')} · {t(`submit_${evidence.notes}`)}</li>
      {/if}
      {#if evidence.answer_sheet !== 'off'}
        <li>{t('submit_sheet')} · {t('submit_optional')}</li>
      {/if}
    </ul>

    {#if evidence.code !== 'off'}
      <section>
        <h2>{t('submit_code')}</h2>
        {#if draft}
          <p class="program">
            <strong>{draft.name}</strong> ·
            {draft.ran === null
              ? t('submit_not_run')
              : draft.ran.ok
                ? `${t('submit_runs')} ✔`
                : t('submit_does_not_run')}
            · {t('submit_versions').replace('{n}', String(draft.history.length))}
          </p>
          <p class="note">{t('submit_size').replace('{n}', String(kb(codeBytes)))}</p>
        {:else}
          <p>{t('submit_no_program')}</p>
        {/if}
        <p><a href={editorHref}>{t('submit_open_editor')}</a></p>
      </section>
    {/if}

    {#if needCircuit !== 'off'}
      <section>
        <h2>{t('submit_circuit')}</h2>
        {#if circuits.length}
          <label>
            {t('submit_circuit_choose')}
            <select bind:value={circuitId}>
              {#if needCircuit === 'optional'}
                <option value="">{t('submit_circuit_none')}</option>
              {/if}
              {#each circuits as c (c.id)}
                <option value={c.id}>{c.name}</option>
              {/each}
            </select>
          </label>
          {#if chosenCircuit}
            <p class="note">
              {t('submit_circuit_parts').replace('{n}', String(chosenCircuit.circuit.parts.length))}
            </p>
          {/if}
          {#if chosenSnapshot}
            <p class="note">{t('submit_snapshot_note')}</p>
            <div class="snap-pics">
              {#each LAB_VIEWS as v (v)}
                <img src={chosenSnapshot.pictures[v]} alt={t(`submit_snapshot_${v}`)} />
              {/each}
            </div>
          {/if}
          {#if serialText}
            <label class="choice">
              <input type="checkbox" bind:checked={withSerial} />
              {t('submit_serial_add')}
            </label>
          {/if}
        {:else}
          <p>{t('submit_no_circuit')}</p>
        {/if}
        <p><a href={labHref}>{t('submit_open_lab')}</a></p>
      </section>
    {/if}

    {#if evidence.photos && maxPhotos > 0}
      <section>
        <h2>{t('submit_photos')}</h2>
        <p class="reminder" role="note">{t('submit_photos_reminder')}</p>
        <ol class="shots">
          {#each slots as shot, i (i)}
            {@const p = photoIn(i)}
            <li>
              <p class="shot">{shot?.label ?? t('submit_photo_other')}</p>
              {#if p}
                <img
                  src={p.url}
                  alt={t('submit_photo_alt').replace('{shot}', p.label)}
                  width="160"
                  height="120"
                />
                <p class="note">
                  {p.faceCheck === 'off'
                    ? t('submit_photo_not_checked')
                    : p.faces > 0
                      ? t('submit_photo_blurred').replace('{n}', String(p.faces))
                      : t('submit_photo_no_faces')} · {kb(p.bytes.length)} KB
                </p>
              {/if}
              {#if checking === i}
                <p role="status">{t('submit_photo_checking')}</p>
              {:else}
                <div class="photo-buttons">
                  <label class="button">
                    {t('submit_photo_take')}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      class="visually-hidden"
                      disabled={checking !== null}
                      onchange={(e) => addPhoto(i, e.currentTarget, 'camera')}
                    />
                  </label>
                  {#if !task}<label class="button">
                      {t('submit_photo_pick')}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        class="visually-hidden"
                        disabled={checking !== null}
                        onchange={(e) => addPhoto(i, e.currentTarget, 'gallery')}
                      />
                    </label>{/if}
                  {#if p}
                    <button type="button" onclick={() => removePhoto(i)}>
                      {t('submit_photo_remove')}
                    </button>
                  {/if}
                </div>
              {/if}
            </li>
          {/each}
        </ol>
        {#if photoError}
          <p class="warn" role="alert">{photoError}</p>
        {/if}
        {#if photos.length > 0}
          <p class="note">{t('submit_size').replace('{n}', String(kb(photoBytes + codeBytes)))}</p>
        {/if}
      </section>
    {/if}

    {#if learner && !team && (evidence.photos || task)}
      <VideoClip {labels} token={learner.token} allocation={task ? allocation : null} bind:clip />
    {/if}

    {#if evidence.notes !== 'off'}
      <section>
        <h2>{t('submit_notes')}</h2>
        {#each PROMPTS as p (p)}
          <label class="prompt">
            <span>{t(`submit_prompt_${p}`)}</span>
            <textarea bind:value={notes[p]} maxlength="500" rows="3"></textarea>
          </label>
          {#if warnings.includes(p)}
            <p class="warn" role="note">{t('submit_name_warning')}</p>
          {/if}
        {/each}
        <p class="note">{t('submit_voice_typing')}</p>
      </section>
    {/if}

    {#if evidence.answer_sheet !== 'off'}
      <section>
        <label class="prompt">
          <span>{t('submit_sheet_code')}</span>
          <input type="text" bind:value={sheet} maxlength="24" autocomplete="off" />
        </label>
        {#if !sheetOk}
          <p class="warn" role="alert">{t('submit_sheet_bad')}</p>
        {/if}
      </section>
    {/if}

    {#if missing.length > 0}
      <ul class="missing">
        {#each missing as m (m)}
          <li>{m}</li>
        {/each}
      </ul>
    {/if}
    {#if !closed}
      <button
        type="button"
        class="primary"
        onclick={handIn}
        disabled={busy || checking !== null || missing.length > 0 || !sheetOk}
      >
        {t('submit_hand_in')}
      </button>
    {/if}

    {#if message}
      <p class="status" role="status">{message}</p>
    {/if}
    {#if waiting > 0}
      <p class="note">{t('submit_waiting').replace('{n}', String(waiting))}</p>
    {/if}
    {#if earlier.length > 0}
      <section class="part">
        <h2>{t('submit_history')}</h2>
        <ul class="earlier">
          {#each earlier as e (e.id)}
            <li>
              {t('submit_version').replace('{n}', String(e.version))} · {new Date(
                e.handed_in_at
              ).toLocaleDateString()} · {t(`submit_status_${e.status}`)}
              {#if aiChecks[e.id]?.version === e.version}
                {@const c = aiChecks[e.id]}
                <br /><span data-testid="ai-checked">
                  {t('submit_ai_checked').replace('{verdict}', t(`submit_ai_${c?.verdict}`))}
                </span>
                {#each [c?.code_tip, c?.notes_tip, c?.photo_tip].filter((x) => x && x !== 'none') as tip (tip)}
                  <br />{t(`submit_ai_tip_${tip}`)}
                {/each}
                <br /><small class="muted">{t('submit_ai_note')}</small>
                {#if c?.answered}
                  <br />{t('submit_ai_answered')}
                {:else if c?.appealed}
                  <br /><span role="status">{t('submit_ai_appealed')}</span>
                {:else}
                  <br /><button type="button" class="button secondary" onclick={() => appeal(e.id)}>
                    {t('submit_ai_appeal')}
                  </button>
                {/if}
              {/if}
              {#if e.feedback}
                <br />{t('submit_feedback').replace(
                  '{fb}',
                  t(`submit_fb_${e.feedback}`) + (e.comment ? `: ${e.comment}` : '')
                )}
              {/if}
            </li>
          {/each}
        </ul>
        {#if shareHref && !task}
          <p><a href={shareHref}>{t('submit_share_project')}</a></p>
        {/if}
      </section>
    {/if}
    {#if storage}
      <p class:warn={storage.warn} class="note">
        {t('submit_storage')
          .replace('{used}', String(Math.round(storage.used_bytes / 1048576)))
          .replace('{limit}', String(Math.round(storage.limit_bytes / 1048576)))}
      </p>
    {/if}
  {/if}
</div>

<style>
  .snap-pics {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
  }
  .snap-pics img {
    width: 100%;
    height: 4rem;
    object-fit: contain;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }
  .choice {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
    margin-top: var(--space-2);
  }
  .hand-in {
    display: grid;
    gap: var(--space-3);
    max-inline-size: 40rem;
  }
  h2 {
    font-size: 1.125rem;
    margin: var(--space-3) 0 var(--space-1);
  }
  .checklist,
  .missing {
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .prompt {
    display: grid;
    gap: var(--space-1);
    margin-block: var(--space-2);
  }
  textarea,
  input {
    font: inherit;
    inline-size: 100%;
    min-block-size: 2.75rem;
  }
  .note {
    font-size: 0.875rem;
    margin: 0;
  }
  .warn {
    padding: 0.25rem 0.5rem;
    border-radius: 0.5rem;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
  }
  button {
    min-block-size: 2.75rem;
    justify-self: start;
  }
  .reminder {
    font-weight: 600;
    margin: 0;
  }
  .shots {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding-inline-start: 1.25rem;
  }
  .shot {
    margin: 0 0 var(--space-1);
    font-weight: 600;
  }
  .shots img {
    display: block;
    inline-size: 10rem;
    block-size: auto;
    border-radius: 0.25rem;
  }
  .photo-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block-start: var(--space-1);
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-block-size: 2.75rem;
    padding-inline: var(--space-2);
    border: 2px solid currentColor;
    border-radius: 0.25rem;
    cursor: pointer;
  }
  .button:focus-within {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .earlier {
    padding-inline-start: 1.2rem;
    overflow-wrap: anywhere;
  }
</style>
