// Starts the event day page on /competitions/event/, the big screen on /competitions/screen/ and
// the badges to print on /competitions/badges/ and the organiser's exports on
// /competitions/exports/ and the adult's event passes on /competitions/passes/ and the organiser's
// tickets on /competitions/tickets/, a buyer's ticket order on /competitions/ticket/ and the door
// phone on /competitions/door/ and the organiser's event services on /competitions/services/
// and an event's programme on /competitions/programme/, its exhibition on
// /competitions/exhibition/, its table plan and judging times on /competitions/table-plan/, its volunteer shifts on /competitions/shifts/, its feedback survey
// on /competitions/feedback/, its impact report on /competitions/impact/, its hackathon on
// /competitions/hackathon/, its merchandise and donations on /competitions/sales/ and its
// sponsor packages on /competitions/sponsors/ and its request to show children's names on
// /competitions/names/ and its rounds on /competitions/next-round/ (loaded on demand).
import { mount } from 'svelte';
import Badges from '../components/Badges.svelte';
import DoorSales from '../components/DoorSales.svelte';
import BigScreen from '../components/BigScreen.svelte';
import EventDay from '../components/EventDay.svelte';
import EventExports from '../components/EventExports.svelte';
import EventNames from '../components/EventNames.svelte';
import EventPasses from '../components/EventPasses.svelte';
import EventServices from '../components/EventServices.svelte';
import Exhibition from '../components/Exhibition.svelte';
import Feedback from '../components/Feedback.svelte';
import Hackathon from '../components/Hackathon.svelte';
import NextRound from '../components/NextRound.svelte';
import ImpactReport from '../components/ImpactReport.svelte';
import Programme from '../components/Programme.svelte';
import Sales from '../components/Sales.svelte';
import Shifts from '../components/Shifts.svelte';
import TablePlan from '../components/TablePlan.svelte';
import SponsorPackages from '../components/SponsorPackages.svelte';
import CoHosts from '../components/CoHosts.svelte';
import TicketPage from '../components/TicketPage.svelte';
import TicketSetup from '../components/TicketSetup.svelte';
import type { ScreenVoice } from './callouts';
import type { StarterCard } from './services';
import type { Sample } from '../../../../packages/events/src/preview';

export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  page:
    | 'event'
    | 'screen'
    | 'badges'
    | 'exports'
    | 'passes'
    | 'tickets'
    | 'ticket'
    | 'door'
    | 'services'
    | 'programme'
    | 'exhibition'
    | 'table-plan'
    | 'shifts'
    | 'feedback'
    | 'impact'
    | 'hackathon'
    | 'sales'
    | 'sponsors'
    | 'cohosts'
    | 'names'
    | 'next_round',
  voice: ScreenVoice | null = null,
  starters: unknown[] = [],
  samples: Record<string, unknown> = {}
): void {
  target.replaceChildren();
  if (page === 'event') mount(EventDay, { target, props: { labels } });
  else if (page === 'badges') mount(Badges, { target, props: { labels } });
  else if (page === 'exports') mount(EventExports, { target, props: { labels } });
  else if (page === 'passes') mount(EventPasses, { target, props: { labels, voice } });
  else if (page === 'tickets') mount(TicketSetup, { target, props: { labels } });
  else if (page === 'ticket') mount(TicketPage, { target, props: { labels } });
  else if (page === 'door') mount(DoorSales, { target, props: { labels } });
  else if (page === 'programme') mount(Programme, { target, props: { labels } });
  else if (page === 'exhibition') mount(Exhibition, { target, props: { labels } });
  else if (page === 'table-plan') mount(TablePlan, { target, props: { labels } });
  else if (page === 'shifts') mount(Shifts, { target, props: { labels } });
  else if (page === 'feedback') mount(Feedback, { target, props: { labels } });
  else if (page === 'impact') mount(ImpactReport, { target, props: { labels } });
  else if (page === 'hackathon') mount(Hackathon, { target, props: { labels } });
  else if (page === 'sales') mount(Sales, { target, props: { labels } });
  else if (page === 'sponsors') mount(SponsorPackages, { target, props: { labels } });
  else if (page === 'cohosts') mount(CoHosts, { target, props: { labels } });
  else if (page === 'names') mount(EventNames, { target, props: { labels } });
  else if (page === 'next_round') mount(NextRound, { target, props: { labels } });
  else if (page === 'services')
    mount(EventServices, {
      target,
      props: {
        labels,
        starters: starters as StarterCard[],
        samples: samples as Record<string, Sample>
      }
    });
  else mount(BigScreen, { target, props: { labels, voice } });
}
