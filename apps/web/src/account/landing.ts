/**
 * Where a learner lands after signing in (junior tab spec JT-7, step JT-c3a): the Junior home for
 * Grades R–2, a class set to Junior, or a child their parent set to Junior; otherwise their own
 * home page. Offline, or if the answer can't be read, they land on their own home page.
 */
export async function landingPath(deps: { token: string; fetch: typeof fetch }): Promise<string> {
  // Called unbound: the browser's fetch throws "Illegal invocation" when called as deps.fetch().
  const doFetch = deps.fetch;
  try {
    const res = await doFetch('/db/rest/v1/rpc/my_landing', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: '{}'
    });
    return res.ok && (await res.json()) === 'junior' ? '/junior/' : '/me/';
  } catch {
    return '/me/';
  }
}
