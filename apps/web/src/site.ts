// Site settings (back-office spec §6.7): content/site/settings.json, built into the static site.
// A bad file fails the build. Changed from the back office through a pull request.
import raw from '../../../content/site/settings.json';
import { buildSettings, type Feature } from '../../../packages/settings/src/site';
import { moduleOn, sitePlatform } from '../../../packages/modules/src/modules';

export const site = buildSettings(raw);

/** Is this part of the public site switched on? */
export const featureOn = (f: Feature): boolean => site.features[f];
/**
 * Is a module's platform level on for the site's pages (modules MOD-2)? Its site switch and the
 * site switches of the modules it needs; the server checks every other level.
 */
export const moduleShown = (id: string): boolean =>
  moduleOn(id, { platform: sitePlatform(site.features) });
/** Competitions need accounts and their own switch (CPT-8); the drafts preview shows them. */
export const competitionsShown = (): boolean => moduleShown('competitions') || __RFA_SHOW_DRAFTS__;
/** AI Lab (AI-1, AI-3): its tab, tile and links follow its switch; the drafts preview shows them. */
export const aiLabShown = (): boolean => moduleShown('ai_lab') || __RFA_SHOW_DRAFTS__;
/** Nuggets (NG-50): their pages and the editor's three goals follow the switch; drafts show them. */
export const nuggetsShown = (): boolean => moduleShown('nuggets') || __RFA_SHOW_DRAFTS__;
/** The wall of fame's class boards (NG-39) follow Nuggets on the site; the server checks the class. */
export const nuggetsWallShown = (): boolean => moduleShown('nuggets_wall') || __RFA_SHOW_DRAFTS__;
/** The Nugget builder (NG-7): the class console's builder and the class's own Nuggets. */
export const nuggetsBuilderShown = (): boolean =>
  moduleShown('nuggets_builder') || __RFA_SHOW_DRAFTS__;
