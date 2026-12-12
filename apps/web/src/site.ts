// Site settings (back-office spec §6.7): content/site/settings.json, built into the static site.
// A bad file fails the build. Changed from the back office through a pull request.
import raw from '../../../content/site/settings.json';
import { buildSettings, type Feature } from '../../../packages/settings/src/site';

export const site = buildSettings(raw);

/** Is this part of the public site switched on? */
export const featureOn = (f: Feature): boolean => site.features[f];
/** Competitions need accounts and their own switch (CPT-8); the drafts preview shows them. */
export const competitionsShown = (): boolean =>
  (featureOn('accounts') && featureOn('competitions')) || __RFA_SHOW_DRAFTS__;
