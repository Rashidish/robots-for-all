// Starts the account panel on /account/ (loaded on demand, like the code editor).
import { mount } from 'svelte';
import Account from '../components/Account.svelte';
import type { WeeklyVoice } from '../voice/weekly-voice';
import type { ToolHelp } from '../guides/page';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  languages: { code: string; native: string }[],
  helper = false,
  channels = false,
  formal = false,
  guests = false,
  live = false,
  weeklyVoice: WeeklyVoice | null = null,
  classHelp: ToolHelp | null = null,
  whatsapp = false,
  weekly: string | null = null
): void {
  target.replaceChildren();
  mount(Account, {
    target,
    props: {
      labels,
      languages,
      helper,
      channels,
      formal,
      guests,
      live,
      weeklyVoice,
      classHelp,
      whatsapp,
      weekly
    }
  });
}
