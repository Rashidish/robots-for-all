// The words the course check needs in the browser, with their {holes} kept for it to fill in.
import { m } from '../i18n';
import { registerAskLabels } from '../access/register-labels';

const holes = {
  n: '{n}',
  score: '{score}',
  total: '{total}',
  hours: '{hours}',
  done: '{done}',
  grades: '{grades}',
  count: '{count}',
  date: '{date}',
  points: '{points}',
  course: '{course}'
};

export const checkLabels = (): Record<string, string> => ({
  // The register ask's words for signed-out visitors (access and profile AP-a2c).
  ...registerAskLabels(),
  ...Object.fromEntries(
    Object.entries(m)
      .filter(([key]) => /^course_|^check_(mark|answer_all|score)$/.test(key))
      .map(([key, message]) => [key, (message as (h: typeof holes) => string)(holes)])
  )
});
