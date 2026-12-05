// Parent engagement PE-20: Try at home pages opened, counted anonymously. Opening a page adds one
// view, once per tab, sent signed out to /db/ on our own domain: the lesson and the page's
// language, never a session, cookie or account id. Offline views aren't counted.

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const tabStore = (): Store | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** Adds one view unless this tab already counted it. Returns true when it was sent. */
export async function countHomeView(
  lesson: string,
  language: string,
  post: typeof fetch = fetch,
  session: Store | null = tabStore()
): Promise<boolean> {
  const key = `rfa-home-viewed-${lesson}-${language}`;
  try {
    if (session?.getItem(key)) return false;
  } catch {
    // Blocked storage: count it.
  }
  try {
    const r = await post('/db/rest/v1/rpc/count_home_view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ p_lesson: lesson, p_language: language })
    });
    if (!r.ok) return false;
  } catch {
    return false;
  }
  try {
    session?.setItem(key, '1');
  } catch {
    // Not kept: a reload may count again.
  }
  return true;
}
