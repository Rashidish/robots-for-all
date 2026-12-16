<script lang="ts">
  // The phone camera (live sessions spec FR-6, LS-5b): an old phone on a stand joins the coach's
  // session as one more camera, with no install and no sign-in. It takes the code from the
  // address once, asks the session service for a token that can only send video, and sends its
  // back camera in the quality levels the session allows. No mic (no echo), nothing received.
  import { onDestroy, onMount } from 'svelte';
  import type { LocalVideoTrack, Room } from 'livekit-client';
  import { LAYERS } from '../../../../packages/live/src/policy';
  import { encodingFor } from '../live/layout';
  import { settingsFor } from '../live/learner';
  import { camError, claim, codeFrom } from '../live/cam';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Phase = 'nocode' | 'ready' | 'starting' | 'live' | 'stopped';
  let phase = $state<Phase>('ready');
  let message = $state('');
  let name = $state('');
  let code: string | null = null;
  let room: Room | null = null;
  let track: LocalVideoTrack | null = null;
  let video = $state<HTMLVideoElement | null>(null);

  onMount(() => {
    code = codeFrom(location.hash);
    // The code is not kept in the address, the history or anywhere else.
    history.replaceState(null, '', location.pathname);
    if (!code) phase = 'nocode';
  });

  async function start() {
    if (!code || phase !== 'ready') return;
    phase = 'starting';
    message = '';
    const got = await claim(fetch, code);
    code = null;
    if (!got.ok) {
      message = t(camError(got.error));
      phase = 'stopped';
      return;
    }
    name = got.value.name;
    const lk = await import('livekit-client');
    const enc = encodingFor(settingsFor(got.value));
    const r = new lk.Room({ dynacast: true });
    r.on(lk.RoomEvent.Disconnected, (reason) => {
      track?.stop();
      track = null;
      room = null;
      phase = 'stopped';
      message =
        reason === lk.DisconnectReason.PARTICIPANT_REMOVED
          ? t('live_cam_removed')
          : reason === lk.DisconnectReason.ROOM_DELETED
            ? t('live_ended')
            : t('live_cam_lost');
    });
    try {
      await r.connect(got.value.url, got.value.token);
      track = await lk.createLocalVideoTrack({
        facingMode: 'environment',
        resolution: {
          width: enc.top.width,
          height: enc.top.height,
          frameRate: enc.top.maxFramerate
        }
      });
      await r.localParticipant.publishTrack(track, {
        name: got.value.name,
        source: lk.Track.Source.Camera,
        simulcast: enc.simulcast,
        videoCodec: 'vp8',
        videoEncoding: { maxBitrate: enc.top.maxBitrate, maxFramerate: enc.top.maxFramerate },
        videoSimulcastLayers: enc.lower.map(
          (q) =>
            new lk.VideoPreset(
              LAYERS[q].width,
              LAYERS[q].height,
              LAYERS[q].maxBitrate,
              LAYERS[q].maxFramerate
            )
        )
      });
      room = r;
      phase = 'live';
      if (video) track.attach(video);
    } catch {
      track?.stop();
      await r.disconnect();
      message = t('live_cam_blocked');
      phase = 'stopped';
    }
  }

  async function stop() {
    await room?.disconnect();
  }

  $effect(() => {
    if (video && track) track.attach(video);
  });

  onDestroy(() => {
    track?.stop();
    void room?.disconnect();
  });
</script>

<section class="cam" aria-live="polite">
  {#if phase === 'nocode'}
    <p>{t('live_cam_no_code')}</p>
  {:else if phase === 'ready' || phase === 'starting'}
    <p>{t('live_cam_intro')}</p>
    <button
      class="button"
      type="button"
      disabled={phase === 'starting'}
      onclick={() => void start()}
    >
      {t('live_cam_start')}
    </button>
  {:else if phase === 'live'}
    <p><strong>{t('live_cam_sending').replace('{name}', name)}</strong></p>
    <video bind:this={video} muted playsinline autoplay></video>
    <p class="hint">{t('live_cam_keep_open')}</p>
    <button class="button secondary" type="button" onclick={() => void stop()}>
      {t('live_cam_stop')}
    </button>
  {:else}
    <p>{message || t('live_cam_stopped')}</p>
    <p class="hint">{t('live_cam_new_code')}</p>
  {/if}
</section>

<style>
  .cam {
    margin: var(--space-3) 0;
  }

  video {
    display: block;
    width: 100%;
    max-height: 60vh;
    background: var(--color-text);
    border-radius: var(--radius-card);
  }

  .hint {
    font-size: 0.9rem;
  }
</style>
