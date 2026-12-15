<script lang="ts">
  // Drive it with code (machines spec TI-16): a Try it machine beside the on-screen micro:bit,
  // its input turned by the program's motor. Forwards turns it, reverse turns it backwards, stop
  // stops it; the speed in percent sets how fast (100% is DRIVE_MAX_RPM turns a minute).
  import { onMount } from 'svelte';
  import type { Machine } from '../../../../packages/sim/src/tryit';
  import { driveRpm, frameAfterTurns } from '../../../../packages/sim/src/tryit-drive';
  import { frameBox, gearPath, machineKey, meshOffsets } from '../tryit/view';

  interface Props {
    labels: Record<string, string>;
    machine: Machine;
    /** The motor's speed in percent, −100 (full reverse) to 100. */
    percent: number;
  }
  let { labels, machine, percent }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const values = Object.fromEntries(machine.sliders.map((s) => [s.id, s.value]));
  const box = frameBox(machine, values);
  let turns = $state(0);
  const frame = $derived(frameAfterTurns(machine.kind, values, turns));
  const rpm = $derived(driveRpm(percent));
  const mesh = (() => {
    const gears = frameAfterTurns(machine.kind, values, 0).shapes.filter((x) => x.type === 'gear');
    const offs = meshOffsets(gears.map((g) => (g.type === 'gear' ? g.teeth : 1)));
    return Object.fromEntries(gears.map((g, i) => [g.id, offs[i] ?? 0])) as Record<string, number>;
  })();
  const name = t(machineKey(machine.kind));
  const state = $derived(
    rpm === 0
      ? t('sim_machine_stopped')
      : t(rpm > 0 ? 'sim_machine_forwards' : 'sim_machine_backwards').replace(
          '{n}',
          String(Math.round(Math.abs(rpm)))
        )
  );

  onMount(() => {
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (rpm !== 0) turns += (rpm / 60) * dt;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
</script>

<section class="driven" aria-label={t('sim_machine_title')}>
  <p class="tag">{t('sim_machine_title')}: {name}</p>
  <svg
    class="machine"
    viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
    role="img"
    aria-label={t('sim_machine_picture').replace('{n}', name)}
  >
    {#each frame.shapes as s (s.id)}
      {#if s.type === 'gear'}
        <g transform={`translate(${s.x} ${s.y}) rotate(${s.angle + (mesh[s.id] ?? 0)})`}>
          <path class="gear" d={gearPath(s.r, s.teeth)} />
          <line class="spoke" x1="0" y1="0" x2={s.r - 3} y2="0" />
        </g>
      {:else if s.type === 'disc' && s.id === 'ring'}
        <circle class="ring" cx={s.x} cy={s.y} r={s.r} />
      {:else if s.type === 'disc' || s.type === 'slotted'}
        <g transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`}>
          <circle class="disc" r={s.r} />
          <line class="spoke" x1="0" y1="0" x2={s.r} y2="0" />
        </g>
      {:else if s.type === 'bar'}
        <line
          class="bar"
          class:ground={s.id === 'ground'}
          x1={s.x1}
          y1={s.y1}
          x2={s.x2}
          y2={s.y2}
        />
      {:else if s.type === 'block'}
        <rect class="block" x={s.x} y={s.y} width={s.w} height={s.h} />
      {:else if s.type === 'joint'}
        <circle class="joint" class:fixed={s.fixed} cx={s.x} cy={s.y} r="3" />
      {/if}
    {/each}
  </svg>
  <p class="state">{state}</p>
</section>

<style>
  .driven {
    margin-top: 0.5rem;
  }
  .tag {
    margin: 0 0 0.25rem;
    font-weight: 600;
  }
  .machine {
    display: block;
    width: 100%;
    max-height: 40vh;
    background: var(--color-bg);
    border-radius: var(--radius, 4px);
  }
  .ring {
    fill: none;
    stroke: var(--color-text);
    stroke-width: 3;
    stroke-dasharray: 2 2;
  }
  .gear,
  .disc {
    fill: var(--color-soft);
    stroke: var(--color-text);
    stroke-width: 0.8;
  }
  .spoke {
    stroke: var(--color-text);
    stroke-width: 1.5;
  }
  .bar {
    stroke: var(--color-accent);
    stroke-width: 5;
    stroke-linecap: round;
  }
  .bar.ground {
    stroke: var(--color-control);
    stroke-width: 2;
    stroke-dasharray: 4 3;
  }
  .block {
    fill: var(--color-gold);
    stroke: var(--color-on-gold);
    stroke-width: 1;
  }
  .joint {
    fill: var(--color-surface);
    stroke: var(--color-text);
    stroke-width: 1;
  }
  .joint.fixed {
    fill: var(--color-text);
  }
  .state {
    margin: 0.25rem 0 0;
  }
</style>
