// "Board care first" (board-care spec BC-3): coding, lab and hardware lessons open only after Board
// care (p2-care-01). Done on this device (a flag, no personal data: try mode, or an adult who passed
// the three-question check), or on the signed-in learner's profile (their own "I've finished", a
// finished answer sheet, or their teacher's mark for the class; migration 0270).
export const CARE_LESSON = 'p2-care-01';
export const CARE_FLAG = 'rfa-board-care-done';
/** Questions in the adults' "I've done this before" check. */
export const CARE_TEST_SIZE = 3;

/** Is this lesson behind the gate? Phase 2 and up with hardware, a starter program or a lab. */
export const needsBoardCare = (lesson: {
  id: string;
  phase: number;
  hardware: string;
  starter_program: string | null;
  lab?: string | null | undefined;
}): boolean =>
  lesson.id !== CARE_LESSON &&
  lesson.phase >= 2 &&
  (lesson.hardware !== 'none' || lesson.starter_program !== null || Boolean(lesson.lab));

/** Has this device marked Board care done? Blocked storage counts as not done. */
export function careDone(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(CARE_FLAG) === '1';
  } catch {
    return false;
  }
}

export function markCareDone(storage: Pick<Storage, 'setItem'> | null): boolean {
  try {
    storage?.setItem(CARE_FLAG, '1');
    return storage !== null;
  } catch {
    return false;
  }
}

/** The adults' check passes only when every question is answered right. */
export const carePasses = (
  answers: readonly (number | null)[],
  right: readonly number[]
): boolean =>
  right.length > 0 && right.length === answers.length && right.every((a, i) => answers[i] === a);

interface Deps {
  learnerId: string | null;
  token: (learnerId: string) => Promise<string | null>;
  fetch: typeof fetch;
}

async function call(deps: Deps, fn: string): Promise<Response | null> {
  if (!deps.learnerId) return null;
  try {
    const token = await deps.token(deps.learnerId);
    if (!token) return null;
    return await deps.fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}'
    });
  } catch {
    return null;
  }
}

/** For a learner signed in on this tab: is Board care done on their profile? Offline: false. */
export async function learnerCareDone(deps: Deps): Promise<boolean> {
  const res = await call(deps, 'my_board_care_done');
  if (!res?.ok) return false;
  try {
    return (await res.json()) === true;
  } catch {
    return false;
  }
}

/** For a learner signed in on this tab: records "I've finished Board care" on their profile. */
export async function recordCare(deps: Deps): Promise<boolean> {
  return Boolean((await call(deps, 'record_my_board_care'))?.ok);
}
