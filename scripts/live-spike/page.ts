// The spike's test page (LS-1): a coach publishing cameras and learners receiving them, through
// a real LiveKit server, with the switches from packages/live deciding what is sent. Bundled and
// driven by run.ts in headless Chromium; never part of the site.
import {
  AudioPresets,
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPreset,
  VideoQuality,
  type RemoteTrackPublication
} from 'livekit-client';
import {
  LAYERS,
  learnerPlan,
  publishLayers,
  type LearnerChoice,
  type LiveSettings,
  type Quality
} from '../../packages/live/src/policy';

// Every peer connection on the page, to count the bytes it really sent and received.
const pcs: RTCPeerConnection[] = [];
const Native = window.RTCPeerConnection;
window.RTCPeerConnection = class extends Native {
  constructor(config?: RTCConfiguration) {
    super(config);
    pcs.push(this);
  }
} as typeof RTCPeerConnection;

/** A moving test picture, about as hard to compress as a desk camera with hands moving. */
function camera(width: number, height: number, fps: number, hue: number): MediaStreamTrack {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no canvas');
  let t = 0;
  setInterval(() => {
    t++;
    g.fillStyle = `hsl(${hue}, 30%, 70%)`;
    g.fillRect(0, 0, width, height);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `hsl(${(hue + i * 40) % 360}, 60%, 45%)`;
      const x = (Math.sin(t / 20 + i) * 0.4 + 0.5) * width;
      const y = (Math.cos(t / 27 + i * 2) * 0.4 + 0.5) * height;
      g.beginPath();
      g.arc(x, y, height / 8, 0, Math.PI * 2);
      g.fill();
    }
    // A noisy patch, like fabric or cardboard texture in a real picture.
    const w = Math.floor(width / 4);
    const h = Math.floor(height / 4);
    const img = g.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 100 + Math.random() * 60;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, width / 2, height / 2);
  }, 1000 / fps);
  const track = canvas.captureStream(fps).getVideoTracks()[0];
  if (!track) throw new Error('no track');
  return track;
}

function tone(): MediaStreamTrack {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const out = ctx.createMediaStreamDestination();
  osc.frequency.value = 220;
  osc.connect(out);
  osc.start();
  const track = out.stream.getAudioTracks()[0];
  if (!track) throw new Error('no audio');
  return track;
}

const preset = (q: Quality) =>
  new VideoPreset(LAYERS[q].width, LAYERS[q].height, LAYERS[q].maxBitrate, LAYERS[q].maxFramerate);

async function coach(o: { url: string; token: string; settings: LiveSettings; cameras: string[] }) {
  const room = new Room({ dynacast: o.settings.adaptive, adaptiveStream: false });
  await room.connect(o.url, o.token);
  const layers = publishLayers(o.settings);
  const top = layers[layers.length - 1];
  if (!top) throw new Error('no layers');
  for (const [i, name] of o.cameras.entries()) {
    const track = new LocalVideoTrack(camera(top.width, top.height, top.maxFramerate, i * 120));
    await room.localParticipant.publishTrack(track, {
      name,
      source: Track.Source.Camera,
      simulcast: layers.length > 1,
      videoCodec: 'vp8',
      videoEncoding: { maxBitrate: top.maxBitrate, maxFramerate: top.maxFramerate },
      videoSimulcastLayers: layers.slice(0, -1).map((l) => preset(l.quality))
    });
  }
  await room.localParticipant.publishTrack(new LocalAudioTrack(tone()), {
    name: 'voice',
    source: Track.Source.Microphone,
    audioPreset: AudioPresets.speech,
    dtx: true
  });
  return 'ok';
}

async function learner(o: {
  url: string;
  token: string;
  settings: LiveSettings;
  cameras: string[];
  coachMain: string;
  choice: LearnerChoice;
}) {
  const room = new Room({ adaptiveStream: false, dynacast: false });
  const plan = learnerPlan(o.settings, { cameras: o.cameras, coachMain: o.coachMain }, o.choice);
  const levels = publishLayers(o.settings).map((l) => l.quality);
  const quality = (q: Quality) =>
    levels.length === 1
      ? VideoQuality.HIGH
      : [VideoQuality.LOW, VideoQuality.MEDIUM, VideoQuality.HIGH][levels.indexOf(q)];
  const stills: RemoteTrackPublication[] = [];
  const apply = (pub: RemoteTrackPublication) => {
    if (pub.kind === Track.Kind.Audio) return pub.setSubscribed(true);
    const p = plan.find((s) => s.camera === pub.trackName);
    pub.setSubscribed(Boolean(p));
    if (!p) return;
    pub.setVideoQuality(quality(p.quality) ?? VideoQuality.LOW);
    if (p.stills) stills.push(pub);
  };
  room.on(RoomEvent.TrackPublished, (pub) => apply(pub));
  await room.connect(o.url, o.token, { autoSubscribe: false });
  for (const p of room.remoteParticipants.values())
    for (const pub of p.trackPublications.values()) apply(pub);
  // Data saver's extra view: a still frame every 5 seconds (1 second of video, then paused).
  let tick = 0;
  setInterval(() => {
    tick++;
    for (const pub of stills) pub.setEnabled(tick % 5 === 0);
  }, 1000);
  return plan;
}

async function bytes() {
  let sent = 0;
  let received = 0;
  for (const pc of pcs) {
    if (pc.connectionState === 'closed') continue;
    const stats = await pc.getStats();
    stats.forEach((s: { type: string; bytesSent?: number; bytesReceived?: number }) => {
      if (s.type !== 'transport') return;
      sent += s.bytesSent ?? 0;
      received += s.bytesReceived ?? 0;
    });
  }
  return { sent, received };
}

(window as unknown as { spike: unknown }).spike = { coach, learner, bytes };
