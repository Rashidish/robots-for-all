// A small client for accounts (M5): one-time sign-in codes, the session, and database calls,
// all through /db/ on our own domain (ADR-0017). A few lines instead of supabase-js (~50 KB).

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Seconds since 1970 when the access token expires. */
  expiresAt: number;
  userId: string;
}

export interface Deps {
  fetch: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  now: () => number;
}

const KEY = 'rfa-session';
const BASE = '/db';

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function call<T>(deps: Deps, path: string, init: RequestInit, base = BASE): Promise<T> {
  const res = await deps.fetch(`${base}/${path}`, init);
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const b = (body ?? {}) as Record<string, unknown>;
    const message = String(b['message'] ?? b['msg'] ?? b['error_description'] ?? res.statusText);
    throw new AccountError(message, res.status);
  }
  return body as T;
}

const json = (body: unknown, token?: string): RequestInit => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {})
  },
  body: JSON.stringify(body)
});

interface TokenReply {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string };
}

/** A set-up or finished authenticator app (Supabase MFA, TOTP). */
export interface Factor {
  id: string;
  status: 'verified' | 'unverified';
  factor_type: string;
}

/** A new authenticator app to scan: the QR code (an SVG data URL) and the key to type instead. */
export interface Enrolment {
  id: string;
  qr: string;
  secret: string;
}

/** The session's sign-in level from its token: "aal2" once an authenticator code was checked. */
/**
 * Who is signed in on this phone, read from the kept session without a request (it may have
 * expired): for pages that only show what this person already keeps on the phone.
 */
export function storedUserId(storage: Pick<Storage, 'getItem'> | null): string | null {
  try {
    const raw = storage?.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    return typeof s?.userId === 'string' && s.userId ? s.userId : null;
  } catch {
    return null;
  }
}

export function signInLevel(accessToken: string): 'aal1' | 'aal2' {
  try {
    const part = accessToken.split('.')[1] ?? '';
    const text = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return (JSON.parse(text) as { aal?: string }).aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

export function accountClient(deps: Deps) {
  const save = (s: Session | null) => {
    try {
      if (s) deps.storage?.setItem(KEY, JSON.stringify(s));
      else deps.storage?.removeItem(KEY);
    } catch {
      // Storage blocked (private mode): the session lasts for this page only.
    }
    return s;
  };
  const fromReply = (r: TokenReply): Session => ({
    accessToken: r.access_token,
    refreshToken: r.refresh_token,
    expiresAt: Math.floor(deps.now() / 1000) + r.expires_in,
    userId: r.user.id
  });
  let current: Session | null = (() => {
    try {
      const raw = deps.storage?.getItem(KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  })();

  /** The session, refreshed when it has less than a minute left; null if signed out. */
  async function session(): Promise<Session | null> {
    if (!current) return null;
    if (current.expiresAt - 60 > deps.now() / 1000) return current;
    try {
      const r = await call<TokenReply>(
        deps,
        'auth/v1/token?grant_type=refresh_token',
        json({ refresh_token: current.refreshToken })
      );
      current = save(fromReply(r));
    } catch (err) {
      if (err instanceof AccountError && err.status < 500) current = save(null);
      else throw err;
    }
    return current;
  }

  async function token(): Promise<string> {
    const s = await session();
    if (!s) throw new AccountError('Please sign in again.', 401);
    return s.accessToken;
  }

  return {
    session,
    /** Sends a one-time code to this email (a new account is made the first time). */
    requestCode: (email: string) =>
      call<unknown>(deps, 'auth/v1/otp', json({ email: email.trim(), create_user: true })),
    /** Checks the code; signs in. */
    async verifyCode(email: string, code: string): Promise<Session> {
      const r = await call<TokenReply>(
        deps,
        'auth/v1/verify',
        json({ type: 'email', email: email.trim(), token: code.replace(/\s/g, '') })
      );
      const s = fromReply(r);
      current = save(s);
      return s;
    },
    /**
     * Access and profile AP-b4a: a one-time code by WhatsApp to this number (+27…, as
     * normalisePhone gives it). Supabase sends it through its Send SMS hook, which the parent
     * messaging service answers with WhatsApp; a new account is made the first time.
     */
    requestPhoneCode: (phone: string) =>
      call<unknown>(deps, 'auth/v1/otp', json({ phone, create_user: true })),
    /** Checks the WhatsApp code; signs in. */
    async verifyPhoneCode(phone: string, code: string): Promise<Session> {
      const r = await call<TokenReply>(
        deps,
        'auth/v1/verify',
        json({ type: 'sms', phone, token: code.replace(/\s/g, '') })
      );
      const s = fromReply(r);
      current = save(s);
      return s;
    },
    /**
     * Authenticator app (foundations FO-a2): admins, content editors and checkers sign in with a
     * code from an app as well as their email code. All through /db/ (proxy allow-list).
     */
    mfa: {
      async factors(): Promise<Factor[]> {
        const user = await call<{ factors?: Factor[] | null }>(deps, 'auth/v1/user', {
          method: 'GET',
          headers: { authorization: `Bearer ${await token()}`, accept: 'application/json' }
        });
        return (user.factors ?? []).filter((f) => f.factor_type === 'totp');
      },
      async enrol(name: string): Promise<Enrolment> {
        const r = await call<{ id: string; totp: { qr_code: string; secret: string } }>(
          deps,
          'auth/v1/factors',
          json({ factor_type: 'totp', friendly_name: name }, await token())
        );
        return { id: r.id, qr: r.totp.qr_code, secret: r.totp.secret };
      },
      async remove(id: string): Promise<void> {
        await call(deps, `auth/v1/factors/${id}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${await token()}` }
        });
      },
      /** Asks for a challenge and checks the code; the new session has level aal2. */
      async verify(id: string, code: string): Promise<Session> {
        const t = await token();
        const c = await call<{ id: string }>(deps, `auth/v1/factors/${id}/challenge`, json({}, t));
        const r = await call<TokenReply>(
          deps,
          `auth/v1/factors/${id}/verify`,
          json({ challenge_id: c.id, code: code.replace(/\s/g, '') }, t)
        );
        const s = fromReply(r);
        current = save(s);
        return s;
      },
      /** The current session's level, or null when signed out. */
      async level(): Promise<'aal1' | 'aal2' | null> {
        const s = await session();
        return s ? signInLevel(s.accessToken) : null;
      }
    },
    async signOut(): Promise<void> {
      const s = current;
      current = save(null);
      if (s) await call(deps, 'auth/v1/logout', json({}, s.accessToken)).catch(() => undefined);
    },
    /** Calls a database function (migration 0010); its own checks decide. */
    async rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
      return call<T>(deps, `rest/v1/rpc/${fn}`, json(args, await token()));
    },
    /** Reads rows (row-level security decides which), e.g. select('classes', 'id,name'). */
    async select<T>(table: string, columns: string, filter = ''): Promise<T[]> {
      const q = `select=${encodeURIComponent(columns)}${filter ? `&${filter}` : ''}`;
      return call<T[]>(deps, `rest/v1/${table}?${q}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${await token()}`, accept: 'application/json' }
      });
    },
    /**
     * Signed, 10-minute links to handed-in files the caller may see (files service, ADR-0023).
     */
    async fileLinks(keys: string[]): Promise<Record<string, string>> {
      const r = await call<{ links: Record<string, string> }>(
        deps,
        'links',
        json({ keys }, await token()),
        '/files'
      );
      return r.links;
    },
    /** A certificate or badge-card PDF from the certificate service; never stored by this client. */
    async certPdf(
      path:
        | 'certificate'
        | 'certificates'
        | 'badge-poster'
        | 'course'
        | 'competition'
        | 'parent-badge'
        | 'record-sheet'
        | 'sa-sams',
      body: Record<string, unknown>
    ): Promise<Blob> {
      const res = await deps.fetch(`/cert/${path}`, json(body, await token()));
      if (!res.ok) {
        const text = await res.text();
        const b = (text ? JSON.parse(text) : {}) as { message?: string };
        throw new AccountError(b.message ?? res.statusText, res.status);
      }
      return res.blob();
    },
    /**
     * The lesson store (/lesson-store/, ADR-0028): checks or saves a foundation lesson. A lesson
     * that fails our checks comes back with its problems (not an error).
     */
    async lessonStore(
      path: 'check' | 'save' | 'translate',
      body: Record<string, unknown>
    ): Promise<{ problems: string[]; hash?: string; id?: string }> {
      const res = await deps.fetch(`/lesson-store/${path}`, json(body, await token()));
      const text = await res.text();
      const b = (text ? JSON.parse(text) : {}) as {
        problems?: string[];
        message?: string;
        hash?: string;
        id?: string;
      };
      if (res.status === 422) return { problems: b.problems ?? [] };
      if (!res.ok) throw new AccountError(b.message ?? res.statusText, res.status);
      return { problems: [], ...(b.hash ? { hash: b.hash } : {}), ...(b.id ? { id: b.id } : {}) };
    },
    /** The lesson's pictures, with signed links (FO-c4a); staff see a draft's too. */
    async lessonPictures(lesson: string): Promise<{ name: string; url: string }[]> {
      const res = await deps.fetch(`/lesson-store/pictures/${lesson}`, {
        headers: { authorization: `Bearer ${await token()}`, accept: 'application/json' }
      });
      if (!res.ok) throw new AccountError(res.statusText, res.status);
      return (await res.json()) as { name: string; url: string }[];
    },
    /**
     * Adds or replaces a picture, already made safe on the phone (faces blurred, saved again).
     * Returns the lesson store's problems with the file, if any.
     */
    async putLessonPicture(
      org: string,
      lesson: string,
      name: string,
      picture: { bytes: Uint8Array; type: string; faceCheck: 'passed' | 'blurred' }
    ): Promise<string[]> {
      const res = await deps.fetch(
        `/lesson-store/picture/${lesson}/${name}?org=${encodeURIComponent(org)}`,
        {
          method: 'PUT',
          headers: {
            authorization: `Bearer ${await token()}`,
            'content-type': picture.type,
            'x-face-check': picture.faceCheck
          },
          body: new Blob([picture.bytes as Uint8Array<ArrayBuffer>], { type: picture.type })
        }
      );
      const text = await res.text();
      const b = (text ? JSON.parse(text) : {}) as { problems?: string[]; message?: string };
      if (res.status === 422) return b.problems ?? [];
      if (!res.ok) throw new AccountError(b.message ?? res.statusText, res.status);
      return [];
    },
    async removeLessonPicture(lesson: string, name: string): Promise<void> {
      const res = await deps.fetch(`/lesson-store/picture/${lesson}/${name}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${await token()}` }
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        throw new AccountError(b.message ?? res.statusText, res.status);
      }
    },
    /**
     * Calls the certificate service (/cert/, ADR-0015), the only place names are encrypted or
     * decrypted. What it returns is never stored by this client.
     */
    async cert<T = unknown>(
      path:
        | 'name'
        | 'show-names'
        | 'enrol'
        | 'pending'
        | 'confirm'
        | 'sace'
        | 'admission'
        | 'guest-team'
        | 'guest-names'
        | 'event-names',
      body: Record<string, unknown>
    ): Promise<T> {
      return call<T>(deps, path, json(body, await token()), '/cert');
    }
  };
}

export type AccountClient = ReturnType<typeof accountClient>;

/** The client for this browser. */
export function browserClient(): AccountClient {
  const storage = ((): Deps['storage'] => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  return accountClient({ fetch: (...a) => fetch(...a), storage, now: () => Date.now() });
}
