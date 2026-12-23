// The weekly questions' voice notes (voice VO-d2c), read only by the notify service when a parent
// taps *Listen* on WhatsApp: each site language's reviewed recordings, keyed by the question's
// words. Built from the same lists as the inbox's *Listen* (voice/weekly.ts).
import type { APIRoute } from 'astro';
import { featureOn } from '../site';
import { siteLanguages } from '../site-languages';
import { weeklyVoiceFor } from '../voice/weekly';
import { weeklyVoiceManifest } from '../voice/weekly-manifest';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      weeklyVoiceManifest(
        featureOn('voice') && featureOn('voice_home'),
        siteLanguages.map((l) => l.code),
        weeklyVoiceFor
      )
    ),
    { headers: { 'content-type': 'application/json' } }
  );
