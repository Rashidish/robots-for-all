// The organiser's device reruns entries waiting for one (competitions CP-5b): the same check as
// the competition service (packages/rerun), in a Web Worker so the page stays responsive. The
// firmware comes from our own domain, as the on-screen micro:bit's does.
import simulatorBuild from '../../simulator.json';
import { checkInputs } from '../../../../packages/rerun/src/inputs';
import { type EntryCheck, unpackCalls } from '../../../../packages/rerun/src/check';
import { MAX_RUN_MS } from '../../../../packages/rerun/src/rerun';

/** One row of reruns_waiting (migration 0071). */
export interface WaitingRerun {
  id: string;
  world_id: string;
  maze_number: number;
  maze_size: number;
  program: string;
  calls: unknown;
  inputs: unknown;
  random_seed: number;
  end_ms: number | null;
  share: number | string;
  ms: number;
}

/** What the Web Worker is sent for one entry. */
export interface RerunJob {
  id: string;
  worldId: string;
  maze: { number: number; size: number };
  program: string;
  calls: NonNullable<ReturnType<typeof unpackCalls>>;
  inputs: NonNullable<ReturnType<typeof checkInputs>>;
  seed: number;
  endMs?: number;
  tolerance: { share: number; ms: number };
}

export interface RerunMessage {
  firmware: { module: string; wasm: string };
  job: RerunJob;
}
/** A result to keep, or `retry` when this device couldn't load what a rerun needs (not kept). */
export type RerunReply = { id: string; retry?: boolean } & EntryCheck;

export const FIRMWARE = {
  module: `/simulator/${simulatorBuild.upstream}-${simulatorBuild.build}/build/firmware.mjs`,
  wasm: `/simulator/${simulatorBuild.upstream}-${simulatorBuild.build}/build/firmware.wasm`
};

/** A waiting row as a job, or a result straight away when the row can't be read. */
export function toJob(w: WaitingRerun): RerunJob | RerunReply {
  const calls = unpackCalls(w.calls);
  const inputs = checkInputs(w.inputs, MAX_RUN_MS);
  if (!calls || !inputs) {
    return { id: w.id, result: 'not_rerun', detail: { why: 'error', error: 'unreadable entry' } };
  }
  return {
    id: w.id,
    worldId: w.world_id,
    maze: { number: w.maze_number, size: w.maze_size },
    program: w.program,
    calls,
    inputs,
    seed: Number(w.random_seed),
    ...(w.end_ms === null ? {} : { endMs: w.end_ms }),
    tolerance: { share: Number(w.share), ms: w.ms }
  };
}

/** Reruns one job in a fresh Web Worker (a stuck program can always be stopped). */
export function rerunInWorker(job: RerunJob, signal: AbortSignal): Promise<RerunReply> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./rerun-worker.ts', import.meta.url), { type: 'module' });
    const stop = () => {
      worker.terminate();
      reject(new DOMException('stopped', 'AbortError'));
    };
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = (e: MessageEvent<RerunReply>) => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = () => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
      resolve({ id: job.id, retry: true, result: 'not_rerun', detail: { why: 'error' } });
    };
    worker.postMessage({ firmware: FIRMWARE, job } satisfies RerunMessage);
  });
}
