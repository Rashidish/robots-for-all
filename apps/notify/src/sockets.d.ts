// The Workers runtime's TCP sockets (https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/),
// only the part the email adapter uses (email.ts). Bundled by wrangler; never imported by tests.
declare module 'cloudflare:sockets' {
  import type { Connect } from './email';
  export const connect: Connect;
}
