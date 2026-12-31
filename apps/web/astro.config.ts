import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import { serviceWorker } from './src/sw/integration';
import { capsReference } from './src/caps/integration';
import { staffHello } from './src/hello/integration';
import { lockedPages } from './src/access/locked-build';
import languageList from '../../content/i18n/languages.json';
import withdrawnList from '../../content/site/withdrawn.json';
import siteSettings from '../../content/site/settings.json';
import { buildSettings } from '../../packages/settings/src/site';
import { liveLanguages, type LanguageList } from '../../packages/settings/src/languages';
import { buildWithdrawn, isWithdrawn } from '../../packages/settings/src/withdrawn';

// Languages this build serves (more content spec §2.5): English at /, others at /<code>/,
// built from the English pages with each language's words (missing words fall back to English).
const showDrafts = process.env['SHOW_DRAFTS'] !== 'false';
// Junior stories voices on the Access-protected previews only (owner, 2026-11-29): reviewers can
// record without signing in, to test the voices. Never set for production or the test build.
const previewVoices = process.env['PREVIEW_VOICES'] === 'true' && showDrafts;
const languages = liveLanguages(
  languageList as LanguageList,
  (code) => isWithdrawn(buildWithdrawn(withdrawnList), 'language', code),
  showDrafts
).map((l) => l.code);

// Static output only (ADR-0001, ADR-0002). Everything is served from one hostname.
export default defineConfig({
  output: 'static',
  // Code in lessons (Python pathway) stays plain <pre><code>: highlighting writes inline styles,
  // which our CSP blocks.
  markdown: { syntaxHighlight: false },
  i18n: {
    locales: languages,
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: false, fallbackType: 'rewrite' },
    // Every other language falls back to the English page (rewritten with that language's words).
    // Astro types fallback from literal locale names; ours come from content/i18n/languages.json.
    fallback: Object.fromEntries(
      languages.filter((c) => c !== 'en').map((c) => [c, 'en'])
    ) as Record<string, never>
  },
  trailingSlash: 'always',
  integrations: [
    svelte(),
    serviceWorker(),
    capsReference(process.env['CAPS_GO_LIVE'] === 'true'),
    staffHello(),
    // The server's check on pages past the tries (ADR-0032): its list and _routes.json.
    lockedPages(languages.filter((c) => c !== 'en'))
  ],
  // No prefetching of other pages: it spends learners' data on pages they may never open.
  prefetch: false,
  build: {
    // Never inline CSS or JS: our Content-Security-Policy only allows files from our own site
    // (no 'unsafe-inline'). CI checks this with scripts/check-no-inline.mjs.
    inlineStylesheets: 'never'
  },
  vite: {
    // Production (SHOW_DRAFTS=false) leaves out drafts and withdrawn items; other builds show them.
    define: {
      __RFA_SHOW_DRAFTS__: JSON.stringify(showDrafts),
      __RFA_PREVIEW_VOICES__: JSON.stringify(previewVoices),
      // Access tiers AP-a3a: how many of each library a signed-out visitor may try, set from the
      // back office (content/site/settings.json, checked here like every page's settings).
      __RFA_TRY_LIMIT__: JSON.stringify(buildSettings(siteSettings).tries)
    },
    build: {
      assetsInlineLimit: 0,
      rollupOptions: {
        output: {
          // Named chunks (rolldown code splitting; higher priority wins when a module would fit
          // two groups, since a group also takes its modules' dependencies):
          //  - micro:bit file and USB code: loads only on Download or Send;
          //  - the Svelte runtime and Vite's preload helper, shared by every island, in a small
          //    chunk of their own, so "Ask the helper" on a lesson page doesn't pull in the editor;
          //  - the code editor's libraries: the service worker leaves them out of the install
          //    download, so only learners who open /code/ pay for them.
          codeSplitting: {
            groups: [
              {
                // The on-device face check (submissions SUB-1c1): loaded only when a learner adds
                // a photo, never precached.
                name: 'facecheck',
                priority: 40,
                test: (id: string) =>
                  /[\\/]node_modules[\\/](@tensorflow|long|seedrandom)[\\/]/.test(id) ||
                  /[\\/]src[\\/]submit[\\/](faces|photo)\.ts$/.test(id)
              },
              {
                name: 'microbit',
                priority: 30,
                test: (id: string) =>
                  /[\\/]node_modules[\\/](@microbit|nrf-intel-hex)[\\/]/.test(id) ||
                  /[\\/]src[\\/]code[\\/]hex\.ts$/.test(id)
              },
              {
                name: 'svelte',
                priority: 20,
                test: (id: string) =>
                  /[\\/]node_modules[\\/](svelte|esm-env|clsx)[\\/]/.test(id) ||
                  id.includes('preload-helper')
              },
              {
                // The withdrawn list (more content spec §2.4): shared by the editor, the lab's board
                // list and the simulator, kept out of the editor's bundle so the lab stays small.
                name: 'withdrawn',
                priority: 15,
                test: (id: string) =>
                  /[\\/]apps[\\/]web[\\/]src[\\/]withdrawn\.ts$/.test(id) ||
                  /[\\/]packages[\\/]settings[\\/]src[\\/](withdrawn|json)\.ts$/.test(id) ||
                  /[\\/]content[\\/]site[\\/]withdrawn\.json$/.test(id)
              },
              {
                // The Try it engine and its drawing (machines TI-4): shared by the Machines pages
                // and the code editor's driven machine (TI-16), kept out of the editor's bundle so
                // the Machines pages never load the editor.
                name: 'tryit',
                priority: 15,
                test: (id: string) =>
                  /[\\/]packages[\\/]sim[\\/]src[\\/]tryit\.ts$/.test(id) ||
                  /[\\/]src[\\/]tryit[\\/]view\.ts$/.test(id)
              },
              {
                // The program core (no Blockly): Python from a saved program and the robot
                // profile. The electronics lab runs programs with it and stays small (EL-12).
                name: 'program-core',
                priority: 15,
                test: (id: string) =>
                  /[\\/]packages[\\/]blocks[\\/]src[\\/](python|program|extra|modules|icons|colours|blockly[\\/]serialization)\.ts$/.test(
                    id
                  ) ||
                  /[\\/]src[\\/]code[\\/](robot|storage)\.ts$/.test(id) ||
                  // The micro:bit's sensor controls, shared by the editor and the lab (EL-28).
                  /[\\/]src[\\/](sim-sensors\.ts|components[\\/]SimSensors\.svelte)$/.test(id) ||
                  /[\\/]apps[\\/]web[\\/]simulator\.json$/.test(id)
              },
              {
                // Blockly on its own (PERF-1): /code/ evaluates it as one step and the editor's own
                // code as the next, so neither is one long block of work on a cheap phone.
                name: 'blockly',
                priority: 12,
                test: (id: string) => /[\\/]node_modules[\\/]blockly[\\/]/.test(id)
              },
              {
                // Shared by the editor and the lab: the site's switches and the withdrawn list,
                // and the controller profiles. Their own chunks, so the lab never imports the
                // editor's chunk (which would bring Blockly and Build together with it).
                name: 'site-switches',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/](site|withdrawn)\.ts$/.test(id)
              },
              {
                // The use counts (impact reporting IR-8b), shared by the editor, the simulator,
                // the lab and the AI Lab: their own chunk, for the same reason.
                name: 'use-counts',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/]impact[\\/](use|actions|boards)\.ts$/.test(id)
              },
              {
                // Who is signed in on this phone and the Nugget results (nuggets NG-d1): shared by
                // the editor, Try it, Me, the event reminders and the Nugget pages. Their own
                // chunks, so no page outside the editor pulls the editor's chunk in with them.
                name: 'learner-sessions',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/]learner[\\/]sessions\.ts$/.test(id)
              },
              {
                // Who is registered on this phone (access tiers, AP-a2c3): shared by the try gate
                // on every library page, the Junior gate, and the editor's and lab's phone-only
                // note. Their own chunk, so the gate never pulls the editor's chunk in with it.
                name: 'phone-access',
                priority: 14,
                test: (id: string) =>
                  /[\\/]src[\\/]access[\\/](tiers|kept-here)\.ts$/.test(id) ||
                  /[\\/]src[\\/]learner[\\/]session-count\.ts$/.test(id)
              },
              {
                // The phone-only note itself, shared by the editor and the lab only.
                name: 'phone-note',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/]components[\\/]PhoneOnlyNote\.svelte$/.test(id)
              },
              {
                name: 'nugget-results',
                priority: 14,
                test: (id: string) =>
                  /[\\/]src[\\/]nuggets[\\/](progress|sync|account)\.ts$/.test(id)
              },
              {
                // The Mpho and Bona entrance (CHAR-ENT): shared by content pages and the code
                // editor's tips, so its own small chunk rather than inside editor-vendor.
                name: 'character',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/]character[\\/]/.test(id)
              },
              {
                name: 'controllers',
                priority: 14,
                test: (id: string) => /[\\/]src[\\/]lab[\\/](controllers|profiles)\.ts$/.test(id)
              },
              {
                // The places table and province outlines for the Foundation console's map
                // (IR-7b2b2b2): fetched only when an admin taps Show on the map; never precached
                // (sw/precache.ts) and outside the page budgets, with its own (ci.yml).
                name: 'zaplaces',
                priority: 16,
                test: (id: string) =>
                  /[\\/]packages[\\/]places[\\/]/.test(id) ||
                  /[\\/]src[\\/]foundation[\\/]place-map\.ts$/.test(id)
              },
              {
                // esptool-js (EL-j2d): one chunk, fetched only when someone sets up an ESP32 from
                // this phone; never precached (sw/precache.ts) and outside the page budgets.
                name: 'esptool',
                priority: 16,
                test: (id: string) => /[\\/]node_modules[\\/](esptool-js|atob-lite)[\\/]/.test(id)
              },
              {
                name: 'editor-vendor',
                priority: 10,
                test: (id: string) =>
                  /[\\/]src[\\/](code[\\/]|components[\\/]CodeEditor\.svelte)/.test(id) ||
                  /[\\/]packages[\\/]blocks[\\/]/.test(id)
              }
            ]
          }
        }
      }
    }
  }
});
