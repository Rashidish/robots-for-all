// Open designs OD-4, OD-5: may this person open the library here? The database answers
// (open_designs_stopped): both switches must be on, and nobody acting inside an organisation on a
// paid tier or add-on (or learning in one) may open it. A person's own account asks with
// p_org null. Offline, the last answer kept on the phone is used (it holds no personal data).

export type GateAnswer = 'open' | 'paying' | 'off' | 'offline';
export const GATE_STORE = 'rfa-open-designs';

export async function askGate(
  doFetch: typeof fetch,
  token: string | null,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
): Promise<GateAnswer> {
  let why: string | null;
  try {
    const res = await doFetch('/db/rest/v1/rpc/open_designs_stopped', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      credentials: 'omit',
      body: JSON.stringify({ p_org: null })
    });
    if (!res.ok) throw new Error(String(res.status));
    why = (await res.json()) as string | null;
  } catch {
    const kept = storage?.getItem(GATE_STORE);
    return kept === 'open' || kept === 'paying' || kept === 'off' ? kept : 'offline';
  }
  const answer: GateAnswer = why === null ? 'open' : why === 'paying' ? 'paying' : 'off';
  try {
    storage?.setItem(GATE_STORE, answer);
  } catch {
    // Private mode: nothing kept.
  }
  return answer;
}
