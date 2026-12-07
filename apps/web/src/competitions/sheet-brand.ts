// Event builder EV-26: the outside organisation's branding at the top of every printed score
// sheet, when the sheet is opened for an event (/competitions/sheet/<template>/?c=<id>) and its
// template puts the pack on sheets. Without ?c the page stays static, with no script loaded.
import { mount } from 'svelte';
import EventBrand from '../components/EventBrand.svelte';
import { browserClient } from '../account/client';
import { type Branding, loadBranding, shows } from './branding';

export async function brandSheets(
  id: string,
  slots: HTMLElement[],
  labels: Record<string, string>
): Promise<void> {
  let store: Storage | undefined;
  try {
    store = window.localStorage;
  } catch {
    store = undefined;
  }
  const client = browserClient();
  const branding = await loadBranding(
    () => client.rpc<Branding | null>('competition_branding_of', { p_id: id }),
    store,
    id
  );
  if (!shows(branding, 'sheets')) return;
  for (const target of slots) mount(EventBrand, { target, props: { branding, labels } });
}
