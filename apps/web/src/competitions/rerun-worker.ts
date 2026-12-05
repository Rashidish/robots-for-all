// The Web Worker that reruns one entry on the organiser's device (CP-5b). It loads the simulator
// firmware from our own domain, builds the course with the competition's maze, and runs the same
// check as the competition service.
import { checkEntry, type Firmware } from '../../../../packages/rerun/src/index';
import { buildWorld } from '../../../../packages/sim/src/index';
import { specsById } from '../code/world-link';
import type { RerunMessage, RerunReply } from './reruns';

const files = import.meta.glob<unknown>('../../../../content/worlds/*.json', {
  eager: true,
  import: 'default'
});
const specs = specsById(files);

self.onmessage = async (e: MessageEvent<RerunMessage>) => {
  const { firmware, job } = e.data;
  let fw: Firmware;
  const spec = specs[job.worldId];
  try {
    if (!spec) throw new Error('unknown course');
    const mod = (await import(/* @vite-ignore */ firmware.module)) as {
      default: Firmware['createModule'];
    };
    fw = {
      createModule: mod.default,
      wasm: await WebAssembly.compile(await (await fetch(firmware.wasm)).arrayBuffer())
    };
  } catch (err) {
    // No connection, or an older page: nothing is kept, and the entry waits for the next try.
    postMessage({
      id: job.id,
      retry: true,
      result: 'not_rerun',
      detail: { why: 'error', error: String(err).slice(0, 200) }
    });
    return;
  }
  let reply: RerunReply;
  try {
    const world = buildWorld(spec, { seed: job.maze.number, mazeSize: job.maze.size });
    const check = await checkEntry(fw, {
      world,
      program: job.program,
      calls: job.calls,
      inputs: job.inputs,
      seed: job.seed,
      ...(job.endMs === undefined ? {} : { endMs: job.endMs }),
      tolerance: job.tolerance
    });
    reply = { id: job.id, ...check };
  } catch (err) {
    reply = {
      id: job.id,
      result: 'not_rerun',
      detail: { why: 'error', error: String(err).slice(0, 200) }
    };
  }
  postMessage(reply);
};
