<script lang="ts">
  // Your children (M5 step 4c, spec FR-9, FR-10): a parent sees each child they enrolled, the
  // classes the child is in, takes the child out of a class (withdraws that class's consent),
  // saves a copy of everything kept, or deletes the child's profile and records for good.
  // Shown only to adults who have children; the database checks every action.
  import PictureName from './PictureName.svelte';
  import LearnerDevices from './LearnerDevices.svelte';
  import { onMount } from 'svelte';
  import ParentBadgeWall from './ParentBadgeWall.svelte';
  import ChildWall from './ChildWall.svelte';
  import { readWallName } from '../nuggets/wall';
  import { nuggetsWallShown } from '../site';
  import { certBand, certTitle } from '../competitions/awards';
  import type { AccountClient } from '../account/client';
  import ModuleNotice from './ModuleNotice.svelte';
  import {
    type Child,
    type ChildClass,
    type Consent,
    type LearnerRow,
    portfolio,
    portfolioFileName,
    withClasses
  } from '../account/children';
  import { AccountError } from '../account/client';
  import { saveFile } from '../account/download';
  import { badgeSwitchOn } from '../account/badge-switches';
  import { learnAs } from '../learner/learn-as';
  import GenderField from './GenderField.svelte';
  import AgeBandField from './AgeBandField.svelte';
  import { type Gender, isGender } from '../account/who';
  import { AVATARS, NOTICE_VERSION, VOICES_NOTICE } from '../account/enrol';
  import { lessonTitle, type ProgressRecord, progressGrid } from '../account/progress';
  import type { SheetSummary } from '../lessons/answers';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    /** The AI helper is on: show control (e), "Let my child ask the AI helper" (M6 FR-6). */
    helper?: boolean;
  }
  let { client, labels, helper = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  // NG-e2b: the Nugget wall of fame control, with the Nuggets pages.
  const wallOn = nuggetsWallShown();
  const emoji = (id: string) => AVATARS.find((a) => a.id === id)?.emoji ?? '🤖';

  let children = $state<Child[]>([]);
  let classes = $state<ChildClass[]>([]);
  let confirming = $state<string | null>(null);
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  const view = $derived(withClasses(children, classes));
  // Each child's progress (FR-16): their lessons, what is "Not yet", what a teacher checked.
  let progress = $state<Record<string, ProgressRecord[]>>({});
  let sheets = $state<Record<string, SheetSummary>>({});
  let childBadges = $state<Record<string, { id: string; badge_id: string; awarded_at: string }[]>>(
    {}
  );
  // Competition certificates (competitions CPT-5, CP-12), once results are confirmed.
  interface CompAward {
    id: string;
    learner_id: string;
    competition: string;
    place: number | null;
    award_kind: string | null;
    award_name: string | null;
    medal_band?: string | null;
  }
  let compAwards = $state<CompAward[] | null>(null);
  const downloadCompetition = (award: string) =>
    run(async () => {
      const pdf = await client.certPdf('competition', { award });
      saveFile(pdf, 'competition-certificate.pdf');
      message = t('children_cert_saved');
    });
  const downloadCertificate = (award: string, kind: 'certificate' | 'card') =>
    run(async () => {
      const pdf = await client.certPdf('certificate', { award, kind });
      saveFile(pdf, kind === 'card' ? 'badge-card.pdf' : 'certificate.pdf');
      message = t('children_cert_saved');
    });
  /** The badge wall poster with the certificate name (BW-b2): a PDF from the certificate service. */
  const downloadPoster = (awards: string[]) =>
    run(async () => {
      const pdf = await client.certPdf('badge-poster', { awards });
      saveFile(pdf, 'badge-poster.pdf');
      message = t('badge_wall_poster_named_saved');
    });
  const badgeName = (id: string) => t(`badge_${id.replace(/-/g, '_')}_name`);
  async function loadProgress(child: Child) {
    if (progress[child.id]) return;
    if (Object.keys(sheets).length === 0) {
      try {
        const res = await fetch('/sheets.json');
        if (res.ok) sheets = ((await res.json()) as { sheets: typeof sheets }).sheets;
      } catch {
        sheets = {};
      }
    }
    compAwards ??= await client.rpc<CompAward[]>('my_children_competition_awards', {});
    childBadges[child.id] = await client.select<{
      id: string;
      badge_id: string;
      awarded_at: string;
    }>('badge_awards', 'id,badge_id,awarded_at', `learner_id=eq.${child.id}&revoked_at=is.null`);
    progress[child.id] = await client.select<ProgressRecord>(
      'sheet_records',
      'id,learner_id,lesson_id,sheet_code,steps_done,i_can,built_working,team_sheet,recorded_at,checked_at,revoked_at',
      `learner_id=eq.${child.id}`
    );
  }
  const cellsFor = (child: Child) =>
    [...(progressGrid(progress[child.id] ?? [], sheets).get(child.id) ?? new Map()).entries()].sort(
      ([a], [b]) => a.localeCompare(b)
    );
  // The certificate name (FR-20 to FR-22): typed here, sent only to the certificate service,
  // never read back. We only learn whether one is stored.
  let hasName = $state<Record<string, boolean>>({});
  // MOD-g4ad: names on certificates are a sub-switch (site switch cert_names); off, prints carry
  // a blank name line and this says so; the name can still be added, replaced or removed.
  const namesOn = badgeSwitchOn('cert-names');
  let nameDraft = $state<Record<string, string>>({});
  let nameConsent = $state<Record<string, boolean>>({});
  // Consent control (e), the AI helper (M6 FR-6): off by default; on only with this notice.
  const HELPER_NOTICE = '1.1';
  // Junior stories voices (junior-stories spec §5): ticked at enrolment, changed here.
  let voicesOn = $state<Record<string, boolean>>({});
  let helperOn = $state<Record<string, boolean>>({});
  let helperConsent = $state<Record<string, boolean>>({});
  // AI checks of hand-ins (submissions SUB-4a2): the parent's own consent, shown only while the
  // `ai_checks` legal switch is on (the database refuses otherwise anyway).
  const CHECKS_NOTICE = '1.0';
  let checksSwitch = $state(false);
  let checksOn = $state<Record<string, boolean>>({});
  let checksConsent = $state<Record<string, boolean>>({});
  // Video hand-ins (submissions SUB-6b2b): the parent's own consent, with the wording of lawyer
  // review §2.2a, shown only while the `video` legal switch is on (the database checks it too).
  const VIDEO_NOTICE = '1.0';
  let videoSwitch = $state(false);
  let videoOn = $state<Record<string, boolean>>({});
  let videoConsent = $state<Record<string, boolean>>({});
  // The remote build gallery (submissions SUB-4d4b): the parent's own consent, shown only while
  // the `remote_build_gallery` legal switch is on (the database checks it on every read too).
  const GALLERY_NOTICE = '1.0';
  // Voice for children in Build together (BT-C3a): the parent's consent, shown only while the
  // `children_voice` legal switch is on. The wording's version comes from the database, because a
  // new wording turns the switch off and old consents stop counting (BT-18).
  let buildVoiceSwitch = $state(false);
  let buildVoiceNotice = $state<string | null>(null);
  let buildVoiceOn = $state<Record<string, boolean>>({});
  let buildVoiceConsent = $state<Record<string, boolean>>({});
  // AI-g1/g2: the AI Lab sound trainer, while its legal switch is on (migration 0318).
  let soundSwitch = $state(false);
  let soundNotice = $state<string | null>(null);
  let soundOn = $state<Record<string, boolean>>({});
  let soundConsent = $state<Record<string, boolean>>({});
  // AI-h1/h2: the AI Lab camera trainer, while its legal switch is on (migration 0321).
  let cameraSwitch = $state(false);
  let cameraNotice = $state<string | null>(null);
  let cameraOn = $state<Record<string, boolean>>({});
  // Each child's robot name, for signing in on any phone (access AP-12, AP-c1).
  let robotNames = $state<Record<string, string>>({});
  // Junior children's picture names (AP-c2).
  let pictureNames = $state<Record<string, string>>({});
  let cameraConsent = $state<Record<string, boolean>>({});
  // EN-b: events approved to show children's names, per child; the parent says Yes or No.
  interface NameOffer {
    request: string;
    learner: string;
    event: string;
    organiser: string;
    places: string[];
    name_level: string;
    names_until: string;
    other_bodies: string | null;
    outside_sa?: boolean;
    yes: boolean | null;
  }
  let nameOffers = $state<NameOffer[]>([]);
  /** The Build TB-f1: this parent's answer per child (null: none), and whether every parent said yes. */
  let buildNames = $state<Record<string, { yes: boolean | null; named: boolean }>>({});
  let gallerySwitch = $state(false);
  let galleryOn = $state<Record<string, boolean>>({});
  let galleryConsent = $state<Record<string, boolean>>({});

  // Foundations FO-45 (migration 0194): the foundation's agreement has ended; the family chooses
  // to keep the profile with us or delete it (the portfolio is offered first).
  interface FoundationExit {
    learner_id: string;
    nickname: string;
    foundation_name: string;
    decide_by: string;
  }
  let exits = $state<FoundationExit[]>([]);
  let exitDelete = $state<string | null>(null);
  const exitOf = (child: Child) => exits.find((x) => x.learner_id === child.id);
  const answerExit = (child: Child, choice: 'keep' | 'delete') =>
    run(async () => {
      await client.rpc('answer_foundation_exit', { p_learner: child.id, p_choice: choice });
      exitDelete = null;
      await load();
      message = choice === 'keep' ? t('children_exit_kept') : t('children_deleted');
    });

  async function load() {
    exits =
      (await client.rpc<FoundationExit[] | null>('my_foundation_exits').catch(() => null)) ?? [];
    const [kids, rows] = await Promise.all([
      client.select<Child>(
        'learners',
        'id,nickname,grade,avatar,language,created_at,leaderboard_hidden,build_together_off,junior_landing,wall_adjective,wall_animal,wall_number,nuggets_wall_hidden'
      ),
      client.rpc<ChildClass[] | null>('my_children_classes')
    ]);
    const self = await client.rpc<string | null>('my_personal_learner').catch(() => null);
    children = (kids ?? []).filter((k) => k.id !== self);
    classes = rows ?? [];
    const flags = await Promise.all(
      children.map((c) => client.rpc<boolean | null>('has_certificate_name', { p_learner: c.id }))
    );
    hasName = Object.fromEntries(children.map((c, i) => [c.id, flags[i] === true]));
    const voiceRows =
      (await client
        .rpc<{ learner_id: string; voices_on: boolean }[] | null>('my_children_voices')
        .catch(() => null)) ?? [];
    voicesOn = Object.fromEntries(voiceRows.map((r) => [r.learner_id, r.voices_on]));
    if (helper) {
      const rows =
        (await client
          .rpc<{ learner_id: string; helper_on: boolean }[] | null>('my_children_helper')
          .catch(() => null)) ?? [];
      helperOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.helper_on]));
    }
    checksSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'ai_checks' })
        .catch(() => null)) === true;
    if (checksSwitch) {
      const rows =
        (await client
          .rpc<{ learner_id: string; ai_checks_on: boolean }[] | null>('my_children_ai_checks')
          .catch(() => null)) ?? [];
      checksOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.ai_checks_on]));
    }
    videoSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'video' })
        .catch(() => null)) === true;
    if (videoSwitch) {
      const rows =
        (await client
          .rpc<{ learner_id: string; video: boolean }[] | null>('my_children_video')
          .catch(() => null)) ?? [];
      videoOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.video]));
    }
    gallerySwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'remote_build_gallery' })
        .catch(() => null)) === true;
    if (gallerySwitch) {
      const rows =
        (await client
          .rpc<{ learner_id: string; gallery_on: boolean }[] | null>('my_children_build_gallery')
          .catch(() => null)) ?? [];
      galleryOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.gallery_on]));
    }
    buildVoiceSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'children_voice' })
        .catch(() => null)) === true;
    if (buildVoiceSwitch) {
      buildVoiceNotice =
        (await client.rpc<string | null>('children_voice_notice').catch(() => null)) ?? null;
      const rows =
        (await client
          .rpc<{ learner_id: string; voice_on: boolean }[] | null>('my_children_build_voice')
          .catch(() => null)) ?? [];
      buildVoiceOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.voice_on]));
    }
    soundSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'ai_lab_sound' })
        .catch(() => null)) === true;
    if (soundSwitch) {
      soundNotice = (await client.rpc<string | null>('ai_sound_notice').catch(() => null)) ?? null;
      const rows =
        (await client
          .rpc<{ learner_id: string; sound_on: boolean }[] | null>('my_children_ai_sound')
          .catch(() => null)) ?? [];
      soundOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.sound_on]));
    }
    cameraSwitch =
      (await client
        .rpc<boolean | null>('legal_switch_on', { p_key: 'ai_lab_camera' })
        .catch(() => null)) === true;
    if (cameraSwitch) {
      cameraNotice =
        (await client.rpc<string | null>('ai_camera_notice').catch(() => null)) ?? null;
      const rows =
        (await client
          .rpc<{ learner_id: string; camera_on: boolean }[] | null>('my_children_ai_camera')
          .catch(() => null)) ?? [];
      cameraOn = Object.fromEntries(rows.map((r) => [r.learner_id, r.camera_on]));
    }
    robotNames = Object.fromEntries(
      (
        (await client
          .rpc<{ learner_id: string; robot_name: string }[] | null>('my_children_robot_names')
          .catch(() => null)) ?? []
      ).map((r) => [r.learner_id, r.robot_name])
    );
    pictureNames = Object.fromEntries(
      (
        (await client
          .rpc<{ learner_id: string; picture_name: string }[] | null>('my_children_picture_names')
          .catch(() => null)) ?? []
      ).map((r) => [r.learner_id, r.picture_name])
    );
    nameOffers =
      (await client.rpc<NameOffer[] | null>('my_children_event_names').catch(() => null)) ?? [];
    const build =
      (await client
        .rpc<{ learner_id: string; yes: boolean | null; named: boolean }[] | null>(
          'my_children_newsletter_names'
        )
        .catch(() => null)) ?? [];
    buildNames = Object.fromEntries(
      build.map((r) => [r.learner_id, { yes: r.yes, named: r.named }])
    );
  }

  const setBuildVoice = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_build_voice_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? buildVoiceNotice : null
      });
      buildVoiceOn[child.id] = on;
      buildVoiceConsent[child.id] = false;
      message = on ? t('children_build_voice_turned_on') : t('children_build_voice_turned_off');
    });

  const answerNames = (offer: NameOffer, yes: boolean) =>
    run(async () => {
      await client.rpc('answer_event_names', {
        p_request: offer.request,
        p_learner: offer.learner,
        p_yes: yes
      });
      offer.yes = yes;
      message = yes ? t('children_event_names_said_yes') : t('children_event_names_said_no');
    });
  const answerBuildNames = (child: Child, yes: boolean) =>
    run(async () => {
      await client.rpc('answer_newsletter_names', { p_learner: child.id, p_yes: yes });
      const rows =
        (await client
          .rpc<{ learner_id: string; yes: boolean | null; named: boolean }[] | null>(
            'my_children_newsletter_names'
          )
          .catch(() => null)) ?? [];
      const row = rows.find((r) => r.learner_id === child.id);
      buildNames[child.id] = { yes, named: row?.named ?? false };
      message = yes ? t('children_build_names_said_yes') : t('children_build_names_said_no');
    });
  const nameDay = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg' });

  const setSound = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_ai_sound_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? soundNotice : null
      });
      soundOn[child.id] = on;
      soundConsent[child.id] = false;
      message = on ? t('children_ai_sound_turned_on') : t('children_ai_sound_turned_off');
    });

  const setCamera = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_ai_camera_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? cameraNotice : null
      });
      cameraOn[child.id] = on;
      cameraConsent[child.id] = false;
      message = on ? t('children_ai_camera_turned_on') : t('children_ai_camera_turned_off');
    });

  const setGallery = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_build_gallery_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? GALLERY_NOTICE : null
      });
      galleryOn[child.id] = on;
      galleryConsent[child.id] = false;
      message = on ? t('children_gallery_turned_on') : t('children_gallery_turned_off');
    });

  const setVideo = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_video_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? VIDEO_NOTICE : null
      });
      videoOn[child.id] = on;
      videoConsent[child.id] = false;
      message = on ? t('children_video_turned_on') : t('children_video_turned_off');
    });

  const setChecks = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_ai_checks_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? CHECKS_NOTICE : null
      });
      checksOn[child.id] = on;
      checksConsent[child.id] = false;
      message = on ? t('children_checks_turned_on') : t('children_checks_turned_off');
    });

  const setHelper = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_helper_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? HELPER_NOTICE : null
      });
      helperOn[child.id] = on;
      helperConsent[child.id] = false;
      message = on ? t('children_helper_turned_on') : t('children_helper_turned_off');
    });

  // Competitions CPT-3 (spec §3): hide the nickname on leaderboards everyone can see.
  const setBoardHidden = (child: Child, hidden: boolean) =>
    run(async () => {
      await client.rpc('set_leaderboard_hidden', { p_learner: child.id, p_hidden: hidden });
      children = children.map((c) =>
        c.id === child.id ? { ...c, leaderboard_hidden: hidden } : c
      );
      message = hidden ? t('children_board_hidden_done') : t('children_board_shown_done');
    });

  // Build together (BT-5): a parent switches it off for their child; open rooms let them go.
  const setTogether = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_build_together_off', {
        p_kind: 'learner',
        p_id: child.id,
        p_off: !on
      });
      children = children.map((c) => (c.id === child.id ? { ...c, build_together_off: !on } : c));
      message = on ? t('account_rooms_child_turned_on') : t('account_rooms_child_turned_off');
    });

  // Junior landing (JT-c3a): a parent sets their child to land on the Junior home after sign-in.
  const setJunior = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_junior_landing', { p_kind: 'learner', p_id: child.id, p_on: on });
      children = children.map((c) => (c.id === child.id ? { ...c, junior_landing: on } : c));
      message = on ? t('children_junior_on_done') : t('children_junior_off_done');
    });

  const setVoices = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_voices_consent', {
        p_learner: child.id,
        p_on: on,
        p_notice: on ? VOICES_NOTICE : null
      });
      voicesOn[child.id] = on;
      message = on ? t('children_voices_turned_on') : t('children_voices_turned_off');
    });

  const saveName = (e: SubmitEvent, child: Child) => {
    e.preventDefault();
    return run(async () => {
      try {
        await client.cert('name', {
          learner: child.id,
          name: nameDraft[child.id] ?? '',
          notice: NOTICE_VERSION
        });
      } catch (err) {
        if (err instanceof AccountError && err.status === 422) {
          throw new Error(t('children_name_invalid'), { cause: err });
        }
        throw err;
      }
      nameDraft[child.id] = '';
      nameConsent[child.id] = false;
      hasName[child.id] = true;
      message = t('children_name_saved');
    });
  };

  const removeName = (child: Child) =>
    run(async () => {
      await client.rpc('withdraw_consent', { p_learner: child.id, p_control: 'name' });
      hasName[child.id] = false;
      message = t('children_name_removed');
    });

  onMount(() => {
    load().catch(() => {
      error = t('account_error');
    });
  });

  // The parent can see and change their child's answers (impact reporting §5.2), never shown elsewhere.
  let who = $state<Record<string, { gender: Gender | null; age_band: string }>>({});
  async function loadWho(child: Child) {
    if (who[child.id]) return;
    const [row] = await client.rpc<{ gender: string | null; age_band: string | null }[]>(
      'learner_who',
      { p_learner: child.id }
    );
    who[child.id] = {
      gender: isGender(row?.gender) ? row.gender : null,
      age_band: row?.age_band ?? ''
    };
  }
  const saveWho = (e: SubmitEvent, child: Child) => {
    e.preventDefault();
    const w = who[child.id];
    if (!w?.gender) {
      error = t('who_gender_missing');
      return;
    }
    return run(async () => {
      await client.rpc('set_learner_who', {
        p_learner: child.id,
        p_gender: w.gender,
        p_age_band: w.age_band || null
      });
      message = t('who_saved');
    });
  };

  async function run(work: () => Promise<void>) {
    if (!navigator.onLine) {
      error = t('account_offline');
      return;
    }
    busy = true;
    error = '';
    message = '';
    try {
      await work();
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  const leaveClass = (child: Child, c: ChildClass) =>
    run(async () => {
      await client.rpc('withdraw_consent', {
        p_learner: child.id,
        p_control: 'class',
        p_class: c.class_id
      });
      await load();
      message = t('children_left_class');
    });

  const remove = (child: Child) =>
    run(async () => {
      await client.rpc('delete_learner', { p_learner: child.id });
      confirming = null;
      await load();
      message = t('children_deleted');
    });

  const download = (child: Child) =>
    run(async () => {
      const filter = `learner_id=eq.${child.id}`;
      const [consents, records, badges] = await Promise.all([
        client.select<Consent>(
          'consents',
          'learner_id,control,class_id,notice_version,given_at,withdrawn_at',
          filter
        ),
        client.select<LearnerRow>(
          'sheet_records',
          'learner_id,lesson_id,steps_done,i_can,built_working,team_sheet,recorded_at,checked_at',
          filter
        ),
        client.select<LearnerRow>(
          'badge_awards',
          'learner_id,badge_id,awarded_at,revoked_at',
          filter
        )
      ]);
      const file = portfolio(child, { classes, consents, records, badges });
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = portfolioFileName(child.nickname);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
</script>

{#if view.length > 0}
  <section class="children" aria-labelledby="children-title">
    <h2 id="children-title" class="space-head families">{t('children_title')}</h2>
    {#each view as child (child.id)}
      <article aria-labelledby={`child-${child.id}`}>
        <h3 id={`child-${child.id}`}>
          <span aria-hidden="true">{emoji(child.avatar)}</span>
          {child.nickname}
          <small>· {t('enrol_grade')} {child.grade === 0 ? 'R' : child.grade}</small>
        </h3>
        {#if pictureNames[child.id] && !robotNames[child.id]}
          <PictureName {client} {labels} learner={child.id} name={pictureNames[child.id] ?? ''} />
        {/if}
        {#if robotNames[child.id]}
          <p class="muted">
            {t('children_robot_name').replace('{name}', robotNames[child.id] ?? '')}
          </p>
        {/if}
        <LearnerDevices {client} {labels} learner={child.id} nickname={child.nickname} />
        {#if exitOf(child)}
          {@const x = exitOf(child)}
          <div class="exit" role="group" aria-labelledby={`exit-${child.id}`}>
            <p id={`exit-${child.id}`}>
              <strong>
                {t('children_exit_title').replace('{n}', x?.foundation_name ?? '')}
              </strong>
            </p>
            <p>
              {t('children_exit_body').replace(
                '{date}',
                new Date(x?.decide_by ?? '').toLocaleDateString()
              )}
            </p>
            <button
              class="button"
              type="button"
              disabled={busy}
              onclick={() => answerExit(child, 'keep')}
            >
              {t('children_exit_keep')}
            </button>
            {#if exitDelete === child.id}
              <p>{t('children_exit_portfolio_first')}</p>
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => download(child)}
              >
                {t('children_download')}
              </button>
              <p>{t('children_delete_warning')}</p>
              <button
                class="button danger"
                type="button"
                disabled={busy}
                onclick={() => answerExit(child, 'delete')}
              >
                {t('children_delete_confirm')}
              </button>
              <button class="button secondary" type="button" onclick={() => (exitDelete = null)}>
                {t('module_list_done')}
              </button>
            {:else}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => (exitDelete = child.id)}
              >
                {t('children_exit_delete')}
              </button>
            {/if}
          </div>
        {/if}
        {#if child.classes.length === 0}
          <p class="muted">{t('children_no_class')}</p>
        {:else}
          <ul>
            {#each child.classes as c (c.class_id)}
              <li>
                {c.class_name} · {c.organisation_name}
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => leaveClass(child, c)}
                >
                  {t('children_leave_class')}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        <details
          class="name"
          ontoggle={(e) =>
            (e.currentTarget as HTMLDetailsElement).open && run(() => loadProgress(child))}
        >
          <summary>{t('progress_child_title')}</summary>
          <ParentBadgeWall
            {labels}
            nickname={child.nickname}
            awards={childBadges[child.id] ?? []}
            onnamedposter={downloadPoster}
          />
          {#if (childBadges[child.id] ?? []).length > 0}
            <ModuleNotice
              module="certificates"
              token={async () => (await client.session())?.accessToken ?? null}
              {labels}
            />
            <ul class="child-badges" aria-label={t('badge_mine')}>
              {#each childBadges[child.id] ?? [] as b (b.id)}
                <li>
                  <img src={`/badges/${b.badge_id}.svg`} alt="" width="48" height="58" />
                  {badgeName(b.badge_id)}
                  <button
                    type="button"
                    class="plain"
                    disabled={busy}
                    onclick={() => downloadCertificate(b.id, 'certificate')}
                  >
                    {t('children_certificate')}
                  </button>
                  <button
                    type="button"
                    class="plain"
                    disabled={busy}
                    onclick={() => downloadCertificate(b.id, 'card')}
                  >
                    {t('children_badge_card')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if (compAwards ?? []).some((a) => a.learner_id === child.id)}
            <ul class="child-badges" aria-label={t('children_competitions')}>
              {#each (compAwards ?? []).filter((a) => a.learner_id === child.id) as a (a.id)}
                <li>
                  {a.competition}:
                  {certTitle(t, a)}{#if certBand(t, a.medal_band)}
                    · {certBand(t, a.medal_band)}{/if}
                  <button
                    type="button"
                    class="plain"
                    disabled={busy}
                    onclick={() => downloadCompetition(a.id)}
                  >
                    {t('children_certificate')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if progress[child.id] && cellsFor(child).length === 0}
            <p class="muted">{t('progress_child_none')}</p>
          {:else if progress[child.id]}
            <ul class="lessons">
              {#each cellsFor(child) as [lesson, c] (lesson)}
                <li>
                  <strong>{lessonTitle(lesson, sheets, child.language)}</strong>:
                  {c.done ? t('progress_done') : c.notYet.length ? '' : t('progress_started')}
                  {#if c.notYet.length}{t('progress_not_yet_items')} {c.notYet.join('; ')}{/if}
                  {#if c.checked}· {t('progress_checked')}{/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p>{t('account_loading')}</p>
          {/if}
        </details>
        <details class="name">
          <summary>
            {t('children_name_title')}:
            <strong>
              {hasName[child.id] ? t('children_name_added') : t('children_name_none')}
            </strong>
          </summary>
          <p class="muted">{t('children_name_about')}</p>
          {#if !namesOn}
            <p class="muted" data-testid="children-name-off">{t('children_name_off')}</p>
          {/if}
          <form onsubmit={(e) => saveName(e, child)}>
            <label for={`name-${child.id}`}>
              {hasName[child.id] ? t('children_name_replace') : t('children_name_label')}
            </label>
            <input
              id={`name-${child.id}`}
              autocomplete="off"
              spellcheck="false"
              required
              minlength="2"
              maxlength="80"
              bind:value={nameDraft[child.id]}
            />
            <label class="check">
              <input type="checkbox" required bind:checked={nameConsent[child.id]} />
              {t('children_name_consent')}
            </label>
            <button class="button" type="submit" disabled={busy || !nameConsent[child.id]}>
              {t('children_name_save')}
            </button>
          </form>
          {#if hasName[child.id]}
            <button
              class="button secondary"
              type="button"
              disabled={busy}
              onclick={() => removeName(child)}
            >
              {t('children_name_remove')}
            </button>
          {/if}
        </details>
        <details
          class="who"
          ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && void loadWho(child)}
        >
          <summary>{t('who_child_title')}</summary>
          {#if who[child.id]}
            {@const w = who[child.id]}
            {#if w}
              <form onsubmit={(e) => saveWho(e, child)}>
                <GenderField {t} bind:value={w.gender} name={`who-child-${child.id}`} />
                <AgeBandField
                  {t}
                  bind:value={w.age_band}
                  id={`who-child-age-${child.id}`}
                  required={false}
                />
                <button class="button" type="submit" disabled={busy}>{t('who_save')}</button>
              </form>
            {/if}
          {/if}
        </details>
        <details class="helper-control">
          <summary>
            {t('children_board_title')}:
            <strong>
              {child.leaderboard_hidden ? t('children_board_hidden') : t('children_board_shown')}
            </strong>
          </summary>
          <p class="muted">{t('children_board_about')}</p>
          <label class="check">
            <input
              type="checkbox"
              checked={child.leaderboard_hidden ?? false}
              disabled={busy}
              onchange={(e) => setBoardHidden(child, e.currentTarget.checked)}
            />
            {t('children_board_hide')}
          </label>
        </details>
        {#if wallOn}
          <ChildWall
            {client}
            {labels}
            learner={child.id}
            name={readWallName(child.wall_adjective, child.wall_animal, child.wall_number)}
            hidden={child.nuggets_wall_hidden ?? false}
          />
        {/if}
        <details class="helper-control">
          <summary>
            {t('account_rooms_child_title')}:
            <strong>
              {child.build_together_off ? t('children_helper_off') : t('children_helper_on')}
            </strong>
          </summary>
          <p class="muted">{t('account_rooms_child_about')}</p>
          <label class="check">
            <input
              type="checkbox"
              checked={!(child.build_together_off ?? false)}
              disabled={busy}
              onchange={(e) => setTogether(child, e.currentTarget.checked)}
            />
            {t('account_rooms_child_on')}
          </label>
        </details>
        <details class="helper-control" data-testid="child-junior">
          <summary>
            {t('children_junior_title')}:
            <strong>
              {child.grade <= 2 || child.junior_landing
                ? t('children_helper_on')
                : t('children_helper_off')}
            </strong>
          </summary>
          <p class="muted">{t('children_junior_about')}</p>
          <label class="check">
            <input
              type="checkbox"
              checked={child.grade <= 2 || (child.junior_landing ?? false)}
              disabled={busy || child.grade <= 2}
              onchange={(e) => setJunior(child, e.currentTarget.checked)}
            />
            {t('children_junior_on')}
          </label>
        </details>
        <details class="helper-control">
          <summary>
            {t('children_voices_title')}:
            <strong>
              {voicesOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
            </strong>
          </summary>
          <p class="muted">{t('enrol_notice_voices')}</p>
          <label class="check">
            <input
              type="checkbox"
              checked={voicesOn[child.id] ?? false}
              disabled={busy}
              onchange={(e) => setVoices(child, e.currentTarget.checked)}
            />
            {t('children_voices_consent')}
          </label>
        </details>
        {#if checksSwitch}
          <details class="helper-control" data-testid="ai-checks-control">
            <summary>
              {t('children_checks_title')}:
              <strong>
                {checksOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_checks_about')}</p>
            {#if checksOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setChecks(child, false)}
              >
                {t('children_checks_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={checksConsent[child.id]} />
                {t('children_checks_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !checksConsent[child.id]}
                onclick={() => setChecks(child, true)}
              >
                {t('children_checks_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#if buildVoiceSwitch && buildVoiceNotice}
          <details class="helper-control" data-testid="build-voice-control">
            <summary>
              {t('children_build_voice_title')}:
              <strong>
                {buildVoiceOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_build_voice_about')}</p>
            {#if buildVoiceOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setBuildVoice(child, false)}
              >
                {t('children_build_voice_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={buildVoiceConsent[child.id]} />
                {t('children_build_voice_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !buildVoiceConsent[child.id]}
                onclick={() => setBuildVoice(child, true)}
              >
                {t('children_build_voice_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#each nameOffers.filter((o) => o.learner === child.id) as offer (offer.request)}
          <details
            class="helper-control"
            data-testid="event-names-control"
            open={offer.yes === null}
          >
            <summary>
              {t('children_event_names_title')}
              {offer.event}:
              <strong>
                {offer.yes ? t('children_event_names_yes') : t('children_event_names_no')}
              </strong>
            </summary>
            <p>
              {t('children_event_names_about')
                .replace('{organiser}', offer.organiser)
                .replace('{level}', t(`comp_names_level_${offer.name_level}`))
                .replace('{places}', offer.places.map((p) => t(`comp_names_place_${p}`)).join(', '))
                .replace('{date}', nameDay(offer.names_until))}
            </p>
            {#if offer.other_bodies}
              <p>
                {t('children_event_names_bodies')}
                {offer.other_bodies}{offer.outside_sa ? ` (${t('comp_names_outside')})` : ''}
              </p>
            {/if}
            <p class="muted">{t('children_event_names_safe')}</p>
            {#if offer.yes}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => answerNames(offer, false)}
              >
                {t('children_event_names_withdraw')}
              </button>
            {:else}
              <button
                class="button"
                type="button"
                disabled={busy}
                onclick={() => answerNames(offer, true)}
              >
                {t('children_event_names_allow')}
              </button>
              {#if offer.yes === null}
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => answerNames(offer, false)}
                >
                  {t('children_event_names_refuse')}
                </button>
              {/if}
            {/if}
          </details>
        {/each}
        {#if buildNames[child.id]}
          <details
            class="helper-control"
            data-testid="build-names-control"
            open={buildNames[child.id]?.yes === null}
          >
            <summary>
              {t('children_build_names_title')}:
              <strong>
                {buildNames[child.id]?.yes
                  ? t('children_event_names_yes')
                  : t('children_event_names_no')}
              </strong>
            </summary>
            <p>{t('children_build_names_about')}</p>
            {#if buildNames[child.id]?.yes && !buildNames[child.id]?.named}
              <p>{t('children_build_names_waiting')}</p>
            {/if}
            <p class="muted">{t('children_build_names_safe')}</p>
            {#if buildNames[child.id]?.yes}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => answerBuildNames(child, false)}
              >
                {t('children_build_names_withdraw')}
              </button>
            {:else}
              <button
                class="button"
                type="button"
                disabled={busy}
                onclick={() => answerBuildNames(child, true)}
              >
                {t('children_build_names_allow')}
              </button>
              {#if buildNames[child.id]?.yes === null}
                <button
                  class="button secondary"
                  type="button"
                  disabled={busy}
                  onclick={() => answerBuildNames(child, false)}
                >
                  {t('children_build_names_refuse')}
                </button>
              {/if}
            {/if}
          </details>
        {/if}
        {#if soundSwitch && soundNotice}
          <details class="helper-control" data-testid="ai-sound-control">
            <summary>
              {t('children_ai_sound_title')}:
              <strong>
                {soundOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_ai_sound_about')}</p>
            {#if soundOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setSound(child, false)}
              >
                {t('children_ai_sound_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={soundConsent[child.id]} />
                {t('children_ai_sound_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !soundConsent[child.id]}
                onclick={() => setSound(child, true)}
              >
                {t('children_ai_sound_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#if cameraSwitch && cameraNotice}
          <details class="helper-control" data-testid="ai-camera-control">
            <summary>
              {t('children_ai_camera_title')}:
              <strong>
                {cameraOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_ai_camera_about')}</p>
            {#if cameraOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setCamera(child, false)}
              >
                {t('children_ai_camera_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={cameraConsent[child.id]} />
                {t('children_ai_camera_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !cameraConsent[child.id]}
                onclick={() => setCamera(child, true)}
              >
                {t('children_ai_camera_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#if gallerySwitch}
          <details class="helper-control" data-testid="gallery-control">
            <summary>
              {t('children_gallery_title')}:
              <strong>
                {galleryOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_gallery_about')}</p>
            {#if galleryOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setGallery(child, false)}
              >
                {t('children_gallery_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={galleryConsent[child.id]} />
                {t('children_gallery_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !galleryConsent[child.id]}
                onclick={() => setGallery(child, true)}
              >
                {t('children_gallery_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#if videoSwitch}
          <details class="helper-control" data-testid="video-control">
            <summary>
              {t('children_video_title')}:
              <strong>
                {videoOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            <p class="muted">{t('children_video_about')}</p>
            {#if videoOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setVideo(child, false)}
              >
                {t('children_video_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={videoConsent[child.id]} />
                {t('children_video_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !videoConsent[child.id]}
                onclick={() => setVideo(child, true)}
              >
                {t('children_video_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        {#if helper}
          <details class="helper-control">
            <summary>
              {t('children_helper_title')}:
              <strong>
                {helperOn[child.id] ? t('children_helper_on') : t('children_helper_off')}
              </strong>
            </summary>
            {#each ['about', 'wrong', 'sent', 'kept', 'safety', 'charge'] as part (part)}
              <p class="muted">
                <strong>{t(`children_helper_${part}_title`)}</strong>
                {t(`children_helper_${part}`)}
              </p>
            {/each}
            {#if helperOn[child.id]}
              <button
                class="button secondary"
                type="button"
                disabled={busy}
                onclick={() => setHelper(child, false)}
              >
                {t('children_helper_turn_off')}
              </button>
            {:else}
              <label class="check">
                <input type="checkbox" bind:checked={helperConsent[child.id]} />
                {t('children_helper_consent')}
              </label>
              <button
                class="button"
                type="button"
                disabled={busy || !helperConsent[child.id]}
                onclick={() => setHelper(child, true)}
              >
                {t('children_helper_turn_on')}
              </button>
            {/if}
          </details>
        {/if}
        <p>
          <button
            type="button"
            class="button"
            disabled={busy}
            onclick={() =>
              run(async () => {
                if (!(await learnAs(client, child.id))) error = t('account_error');
              })}
          >
            {t('family_learn_as')}
            {child.nickname}
          </button>
        </p>
        <div class="actions">
          <button
            class="button secondary"
            type="button"
            disabled={busy}
            onclick={() => download(child)}
          >
            {t('children_download')}
          </button>
          {#if confirming === child.id}
            <p role="alert">{t('children_delete_warning')}</p>
            <button
              class="button danger"
              type="button"
              disabled={busy}
              onclick={() => remove(child)}
            >
              {t('children_delete_confirm')}
            </button>
            <button class="button secondary" type="button" onclick={() => (confirming = null)}>
              {t('children_cancel')}
            </button>
          {:else}
            <button class="button secondary" type="button" onclick={() => (confirming = child.id)}>
              {t('children_delete')}
            </button>
          {/if}
        </div>
      </article>
    {/each}
    <p class="muted">{t('children_more')}</p>
  </section>
{/if}
{#if message}<p role="status">{message}</p>{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  .exit {
    border-left: 4px solid var(--color-accent);
    padding: 0.5rem 0.75rem;
    margin: 0.5rem 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .exit p {
    flex-basis: 100%;
    margin: 0;
  }
  .children article {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-4);
    margin-block: var(--space-4);
  }
  .children ul {
    padding-left: 1.2rem;
  }
  .children li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .child-badges {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
  }
  .child-badges li {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-weight: 600;
  }
  .name form {
    display: grid;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .name input:not([type='checkbox']) {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  .name summary {
    min-height: 44px;
    padding-block: 0.6rem;
    cursor: pointer;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: flex-start;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .actions p {
    flex-basis: 100%;
    margin: 0;
  }
  .button {
    border: 0;
    font: inherit;
    font-weight: 600;
    min-height: 44px;
    cursor: pointer;
  }
  .button.secondary {
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
  }
  .button.danger {
    background: var(--color-error);
    color: var(--color-bg);
  }
  .button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .error {
    color: var(--color-error);
  }
</style>
