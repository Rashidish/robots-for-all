// The words the course check needs in the browser, with their {holes} kept for it to fill in.
import { m } from '../i18n';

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

export const checkLabels = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(m)
      .filter(([key]) => /^course_|^check_(mark|answer_all|score)$/.test(key))
      .map(([key, message]) => [key, (message as (h: typeof holes) => string)(holes)])
  );
