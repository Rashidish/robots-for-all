// Guards the security headers in public/_headers (M1 spec §8) against accidental weakening.
import { describe, expect, it } from 'vitest';
import headersFile from '../../public/_headers?raw';

function block(path: string): Record<string, string> {
  const lines = headersFile.split('\n');
  const start = lines.findIndex((l) => l.trim() === path);
  const out: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    if (!/^\s+\S/.test(line)) break;
    const [name, ...rest] = line.trim().split(':');
    out[(name ?? '').toLowerCase()] = rest.join(':').trim();
  }
  return out;
}

const all = block('/*');
const csp = Object.fromEntries(
  (all['content-security-policy'] ?? '')
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .map(([name, ...values]) => [name, values])
) as Record<string, string[]>;

describe('security headers', () => {
  it('sets the full header set on every page', () => {
    for (const name of [
      'content-security-policy',
      'strict-transport-security',
      'x-content-type-options',
      'x-frame-options',
      'referrer-policy',
      'permissions-policy',
      'cross-origin-opener-policy'
    ]) {
      expect(all[name], name).toBeTruthy();
    }
  });

  it('only allows code and styles from our own site', () => {
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['style-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
  });

  it('never allows unsafe-inline, unsafe-eval or wildcards', () => {
    const policy = all['content-security-policy'] ?? '';
    expect(policy).not.toMatch(/unsafe-inline|unsafe-eval|\*|https?:/);
  });

  it('turns off camera, microphone and location', () => {
    const perms = all['permissions-policy'] ?? '';
    for (const feature of ['camera=()', 'microphone=()', 'geolocation=()']) {
      expect(perms).toContain(feature);
    }
  });

  it('never caches the service worker, and caches hashed assets for a year', () => {
    expect(block('/sw.js')['cache-control']).toBe('no-cache');
    expect(block('/_astro/*')['cache-control']).toContain('immutable');
  });

  describe('code editor (/code/*)', () => {
    const code = block('/code/*');
    const policy = code['content-security-policy'] ?? '';
    const directives = Object.fromEntries(
      policy
        .split(';')
        .map((d) => d.trim().split(/\s+/))
        .map(([name, ...values]) => [name, values])
    ) as Record<string, string[]>;

    it('replaces the site-wide policy instead of adding a second one', () => {
      expect(headersFile).toMatch(
        /\/code\/\*\n\s+! Content-Security-Policy\n\s+! Permissions-Policy/
      );
    });

    it('keeps the same policy as every other page, apart from style hashes', () => {
      const strip = (p: string) => p.replace(/ 'sha256-[A-Za-z0-9+/=]+'/g, '');
      expect(strip(policy)).toBe(all['content-security-policy']);
      expect(policy).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|\*|https?:/);
      for (const value of directives['style-src'] ?? []) {
        expect(value).toMatch(/^'self'$|^'sha256-[A-Za-z0-9+/=]+'$/);
      }
    });

    it('allows WebUSB for our own site only, and nothing else new', () => {
      const perms = code['permissions-policy'] ?? '';
      expect(perms).toContain('usb=(self)');
      expect(perms.replace('usb=(self)', 'usb=()')).toBe(all['permissions-policy']);
    });
  });

  describe('Junior stories (/junior/stories/*)', () => {
    it('allows the microphone for our own site there only, and nothing else new', () => {
      for (const path of ['/junior/stories/*', '/:lang/junior/stories/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms).toContain('microphone=(self)');
        expect(perms.replace('microphone=(self)', 'microphone=()')).toBe(all['permissions-policy']);
      }
    });
  });

  describe('AI Lab (/ai/*)', () => {
    it('allows WebUSB for our own site, and the microphone on the sound trainer only', () => {
      for (const path of ['/ai/*', '/:lang/ai/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms.replace('usb=(self)', 'usb=()')).toBe(all['permissions-policy']);
      }
      for (const path of ['/ai/sound/*', '/:lang/ai/sound/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(
          perms.replace('usb=(self)', 'usb=()').replace('microphone=(self)', 'microphone=()')
        ).toBe(all['permissions-policy']);
        expect(perms).toContain('microphone=(self)');
      }
    });

    it('allows the camera and the face check (WebAssembly) on the camera trainer only', () => {
      for (const path of ['/ai/camera/*', '/:lang/ai/camera/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms.replace('usb=(self)', 'usb=()').replace('camera=(self)', 'camera=()')).toBe(
          all['permissions-policy']
        );
        expect(perms).toContain('camera=(self)');
        expect(perms).toContain('microphone=()');
        expect(block(path)['content-security-policy']).toBe(
          (all['content-security-policy'] ?? '').replace(
            "script-src 'self'",
            "script-src 'self' 'wasm-unsafe-eval'"
          )
        );
      }
    });
  });

  describe('on-screen micro:bit (/simulator/*)', () => {
    const sim = block('/simulator/*');
    const policy = sim['content-security-policy'] ?? '';

    it('differs from the site policy only to run WebAssembly and be shown in our own pages', () => {
      const expected = (all['content-security-policy'] ?? '')
        .replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
        .replace("frame-ancestors 'none'", "frame-ancestors 'self'");
      expect(policy).toBe(expected);
      expect(policy).not.toMatch(/unsafe-inline|'unsafe-eval'|\*|https?:/);
      expect(sim['x-frame-options']).toBe('SAMEORIGIN');
    });
  });

  describe('hand-in screens (/lessons/:id/hand-in/*, /school-task/*, /remote-build/*)', () => {
    const paths = [
      '/lessons/:id/hand-in/*',
      '/:lang/lessons/:id/hand-in/*',
      '/school-task/*',
      '/:lang/school-task/*',
      '/remote-build/*',
      '/:lang/remote-build/*'
    ];
    it('differ from the site policy only for the face check and playing back a video', () => {
      for (const path of paths) {
        const policy = block(path)['content-security-policy'] ?? '';
        expect(policy).toBe(
          (all['content-security-policy'] ?? '')
            .replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
            .replace("img-src 'self' data:;", "img-src 'self' data:; media-src 'self' blob:;")
        );
        expect(policy).not.toMatch(/unsafe-inline|'unsafe-eval'|\*|https?:/);
      }
    });
    it('allow the camera and microphone for our own site there only (SUB-6b2a)', () => {
      for (const path of paths) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(
          perms.replace('camera=(self)', 'camera=()').replace('microphone=(self)', 'microphone=()')
        ).toBe(all['permissions-policy']);
        expect(perms).toContain('camera=(self)');
      }
    });
  });

  describe('live help sessions (/live/*)', () => {
    it("differ from the code editor's policy only to reach our own media server", () => {
      // The code editor's style hashes are there for the read-only blocks view (LS-6b).
      for (const path of ['/live/*', '/:lang/live/*']) {
        const policy = block(path)['content-security-policy'] ?? '';
        expect(policy).toBe(
          (block('/code/*')['content-security-policy'] ?? '').replace(
            "connect-src 'self';",
            "connect-src 'self' https://live.robotsforall.org.za wss://live.robotsforall.org.za;"
          )
        );
        expect(policy).not.toMatch(/unsafe|\*/);
      }
    });

    it('allow the mic for a learner the coach lets talk, never the camera (LS-4b2)', () => {
      for (const path of ['/live/*', '/:lang/live/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms).toContain('camera=()');
        expect(perms).toContain('microphone=(self)');
        expect(perms).toContain('usb=()');
      }
    });

    it('allow cameras and the mic in the coach studio only', () => {
      for (const path of ['/live/studio/*', '/:lang/live/studio/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms).toContain('camera=(self)');
        expect(perms).toContain('microphone=(self)');
        expect(block(path)['content-security-policy']).toBe(
          block('/live/*')['content-security-policy']
        );
      }
    });

    it("allow a phone camera's page the camera but never the mic (LS-5b)", () => {
      for (const path of ['/live/cam/*', '/:lang/live/cam/*']) {
        const perms = block(path)['permissions-policy'] ?? '';
        expect(perms).toContain('camera=(self)');
        expect(perms).toContain('microphone=()');
        expect(block(path)['content-security-policy']).toBe(
          block('/live/*')['content-security-policy']
        );
      }
    });
  });
});

// Event builder EV-75 (EV-PAY-e1): card payments are only ever on the provider's own page, by
// redirect (SAQ A). Every policy in the file, not only the site-wide one, keeps scripts to our
// own site and never lets another site show our pages or be shown inside them.
describe('no third-party scripts on any page (EV-75)', () => {
  const policies = headersFile
    .split('\n')
    .filter((l) => l.trim().startsWith('Content-Security-Policy:'))
    .map(
      (l) =>
        Object.fromEntries(
          l
            .trim()
            .slice('Content-Security-Policy:'.length)
            .split(';')
            .map((d) => d.trim().split(/\s+/))
            .map(([name, ...values]) => [name, values])
        ) as Record<string, string[]>
    );

  it('finds every policy', () => {
    expect(policies.length).toBeGreaterThan(10);
  });

  it('runs scripts from our own site only, never inline or from another site', () => {
    for (const p of policies) {
      expect(p['script-src']?.[0]).toBe("'self'");
      for (const v of p['script-src'] ?? []) expect(["'self'", "'wasm-unsafe-eval'"]).toContain(v);
    }
  });

  it('never frames another site or lets one frame us, and sends forms to us only', () => {
    for (const p of policies) {
      expect(p['frame-src'] ?? p['child-src']).toBeUndefined();
      expect(p['default-src']).toEqual(["'self'"]);
      expect([["'none'"], ["'self'"]]).toContainEqual(p['frame-ancestors']);
      expect(p['form-action']).toEqual(["'self'"]);
    }
  });

  it('reaches no other site than our own', () => {
    for (const p of policies) {
      for (const values of Object.values(p)) {
        for (const v of values) {
          if (/^https?:/.test(v))
            expect(v).toMatch(/^https:\/\/[a-z0-9-]+\.robotsforall\.org\.za$/);
          expect(v).not.toBe('*');
          expect(v).not.toMatch(/unsafe-inline|'unsafe-eval'/);
        }
      }
    }
  });
});
