<script lang="ts">
  // The on-screen micro:bit's sensor controls (M3 spec step 4; electronics lab EL-28): a slider
  // or list for each sensor the simulator has, gesture buttons, and (where the phone has one)
  // tilting the phone itself for the accelerometer. Shared by the code editor and the lab.
  import { onDestroy } from 'svelte';
  import { clampTo, GESTURES, SENSORS, type Sensor, tiltValues } from '../sim-sensors';

  interface Props {
    labels: Record<string, string>;
    sensors: Sensor[];
    onset: (id: string, value: number | string) => void;
    /** Gesture buttons (shake and the rest); left out where the page has its own. */
    ongesture?: (name: string) => void;
    /** Offer "Tilt the phone" for the accelerometer. */
    tilt?: boolean;
    /** Open the list at first. */
    open?: boolean;
  }
  let { labels, sensors, onset, ongesture, tilt = false, open = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const label = (key: string) => t(SENSORS.find(([id]) => id === key)?.[1] ?? key);

  /** Tilting the phone (EL-28): the accelerometer follows it, at most 10 times a second. */
  const canTilt = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  let tilting = $state(false);
  let tiltProblem = $state(false);
  let lastTilt = 0;

  function onOrientation(event: DeviceOrientationEvent) {
    if (event.beta === null || event.gamma === null) return;
    const now = performance.now();
    if (now - lastTilt < 100) return;
    lastTilt = now;
    const values = tiltValues(event.beta, event.gamma);
    for (const [id, v] of Object.entries(values)) {
      const s = sensors.find((x) => x.id === id);
      if (s?.type === 'range') onset(id, clampTo(s, v));
    }
  }

  async function setTilting(on: boolean) {
    tiltProblem = false;
    if (!on) {
      window.removeEventListener('deviceorientation', onOrientation);
      tilting = false;
      return;
    }
    // Some phones ask the person first (iOS); the answer comes from a tap, which this is.
    const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission;
    if (ask) {
      try {
        if ((await ask()) !== 'granted') {
          tiltProblem = true;
          return;
        }
      } catch {
        tiltProblem = true;
        return;
      }
    }
    window.addEventListener('deviceorientation', onOrientation);
    tilting = true;
  }

  onDestroy(() => {
    if (typeof window !== 'undefined')
      window.removeEventListener('deviceorientation', onOrientation);
  });
</script>

<details class="sensors" {open} data-guide="sim-sensors">
  <summary>{t('sim_sensors')}</summary>
  {#if ongesture}
    <div class="gestures" role="group" aria-label={t('sim_gesture')}>
      <button type="button" class="shake" onclick={() => ongesture('shake')}>
        {t('gesture_shake')}
      </button>
      <select
        aria-label={t('sim_more_gestures')}
        onchange={(e) => {
          if (e.currentTarget.value) ongesture(e.currentTarget.value);
          e.currentTarget.value = '';
        }}
      >
        <option value="">{t('sim_more_gestures')}</option>
        {#each GESTURES.slice(1) as [value, key] (value)}
          <option {value}>{t(key)}</option>
        {/each}
      </select>
    </div>
  {/if}
  {#if tilt && canTilt}
    <label class="check">
      <input
        type="checkbox"
        checked={tilting}
        onchange={(e) => void setTilting(e.currentTarget.checked)}
      />
      <span>{t('sim_tilt_phone')}</span>
    </label>
    {#if tiltProblem}
      <p class="problem" role="status">{t('sim_tilt_phone_no')}</p>
    {/if}
  {/if}
  {#each sensors as sensor (sensor.id)}
    <label>
      <span>{label(sensor.id)}</span>
      {#if sensor.type === 'range'}
        <input
          type="range"
          min={sensor.min}
          max={sensor.max}
          value={sensor.value}
          disabled={tilting && sensor.id.startsWith('accelerometer')}
          oninput={(e) => onset(sensor.id, Number(e.currentTarget.value))}
        />
        <output>{sensor.value}{sensor.unit ? ` ${sensor.unit}` : ''}</output>
      {:else}
        <select value={sensor.value} onchange={(e) => onset(sensor.id, e.currentTarget.value)}>
          {#each sensor.choices as choice (choice)}
            <option value={choice}>{choice}</option>
          {/each}
        </select>
      {/if}
    </label>
  {/each}
</details>

<style>
  .sensors summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.875rem;
    min-block-size: 32px;
  }
  .sensors label {
    display: grid;
    grid-template-columns: minmax(0, 7rem) minmax(0, 1fr) 4.5rem;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .sensors label.check {
    grid-template-columns: auto minmax(0, 1fr);
    min-height: 2.75rem; /* touch target */
  }
  .gestures {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-block: 0.25rem;
  }
  .gestures button,
  .gestures select {
    min-block-size: 40px;
    border-radius: 6px;
    font: inherit;
    font-size: 0.875rem;
  }
  .shake {
    padding-inline: 1rem;
    border: none;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-weight: 600;
    cursor: pointer;
  }
  .gestures select {
    border: 1px solid var(--color-control);
    background: var(--color-surface);
    padding-inline: 0.25rem;
  }
  .problem {
    color: var(--color-error);
    font-size: 0.8rem;
    margin: 0;
  }
</style>
