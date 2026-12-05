// Cloudflare Worker entry for the competition service (route robotsforall.org.za/compete/*).
// The simulator firmware is copied in at deploy (scripts/compete-firmware.mjs) for reruns on the
// service (CP-5b); wrangler bundles the .wasm as a compiled module.
import createModule from '../firmware/firmware.mjs';
import wasm from '../firmware/firmware.wasm';
import type { Firmware } from '../../../packages/rerun/src/index';
import { type Env, handle } from './handler';

const firmware: Firmware = { createModule: createModule as Firmware['createModule'], wasm };

export default {
  fetch: (request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) =>
    handle(request, env, {
      fetch,
      waitUntil: (p) => ctx.waitUntil(p),
      firmware: () => Promise.resolve(firmware)
    })
};
