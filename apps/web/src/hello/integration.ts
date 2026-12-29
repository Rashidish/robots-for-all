// Astro integration (staff kit SK-1): after the build, adds each staff page's headers to
// dist/_headers: noindex for the page, and text/vcard as a download for /<slug>.vcf. Cloudflare
// Pages' _headers has no "ends in .vcf" rule, so each address is written out.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { staffHeaders, staffPages } from './pages';
import { vcardHeaders } from './vcard';

export function staffHello(): AstroIntegration {
  return {
    name: 'robot-for-all:staff-hello',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const pages = staffPages();
        appendFileSync(join(fileURLToPath(dir), '_headers'), staffHeaders(pages, vcardHeaders));
        logger.info(`_headers: ${String(pages.length)} staff Hello page(s)`);
      }
    }
  };
}
