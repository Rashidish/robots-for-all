/// <reference types="astro/client" />

/** True in the drafts preview and pull-request builds; false in production (SHOW_DRAFTS=false). */
declare const __RFA_SHOW_DRAFTS__: boolean;
/** True only on the Access-protected previews (PREVIEW_VOICES=true): record voices without sign-in. */
declare const __RFA_PREVIEW_VOICES__: boolean;
/** Signed out, the first this many of each library (access tiers AP-a3a, site settings `tries`). */
declare const __RFA_TRY_LIMIT__: number;
