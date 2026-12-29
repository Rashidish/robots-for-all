// The build ticket's words for a lesson (app pages revamp v1.1, docs/design/revamp A3): the kind,
// the journey (or the level in capitals), LEVEL / TIME, the art, what you need, the PRIMM steps
// and the draft note. Shared by For School, For You and the lesson page.
import { m, pageLang } from '../i18n';
import type { LessonEntry } from './load';
import { lessonLevel } from './levels';
import { needLine, ticketArt, ticketJourney } from './ticket';
import { levelName, primmSteps } from './ticket-words';

export function lessonTicket(
  data: LessonEntry['data'],
  /** The parts' words in the page's language, when a translation gives them. */
  partItems: readonly string[] = data.parts.map((p) => p.item)
) {
  const level = levelName(lessonLevel(data));
  return {
    kind: m.lesson_ticket_label({ level }),
    journey: ticketJourney(data.journey, level),
    facts: [
      { label: m.lesson_ticket_level(), value: level },
      {
        label: m.lesson_ticket_time(),
        value: m.lesson_ticket_minutes({ minutes: data.duration_minutes })
      }
    ],
    art: ticketArt(data),
    need: needLine(partItems, pageLang()),
    steps: primmSteps(),
    stepsLabel: m.primm_label(),
    draft: data.status !== 'published' ? m.lesson_ticket_draft() : undefined
  };
}
