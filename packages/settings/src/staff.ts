// Staff Hello pages (staff kit SK-1, docs/specs/staff-kit.md §1, §2): the staff pages the public
// site builds, from content/site/staff.json. The back office makes that file from the database
// (migration 0570, private: staff_pages_for_site) and sends it as a pull request, like the status
// page and the withdrawn list; until the Add employee form (SK-2) exists, the first page is written
// by hand. One check for both: the public build fails on a bad file, and the back office refuses
// to send one.

/** One staff member's Hello page at robotsforall.org.za/<slug>. */
export interface StaffPage {
  /** The page address: lowercase a–z and hyphens, never a site route (RESERVED_SLUGS). */
  slug: string;
  first_name: string;
  surname: string;
  /** For example "Founder". */
  role: string;
  work_email: string;
  /** E.164, South African (+27…); null when not given. Only in the vCard and the tel: link. */
  work_phone: string | null;
  /** A leaver's page shows only "{First name} is no longer with Robots For All" (spec §1). */
  status: 'active' | 'left';
}

export interface StaffFile {
  pages: StaffPage[];
}

export const SLUG = /^[a-z]+(-[a-z]+)*$/;
export const SLUG_MAX = 40;
/** South African numbers in E.164: +27 and nine digits, not starting with 0. */
export const E164_ZA = /^\+27[1-9][0-9]{8}$/;
const EMAIL = /^[^\s@<>"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const NAME_MAX = 60;
const ROLE_MAX = 60;

/**
 * Addresses a staff page can never take: every top-level route of the site (pages, folders in
 * public/, rewrites), every service on our domain, every language prefix, and names kept for later
 * (welcome, brand, team). apps/web/src/hello/reserved.test.ts fails when a new route is not here,
 * and the database refuses these too (migration 0570).
 */
export const RESERVED_SLUGS: readonly string[] = [
  // Pages and folders in apps/web/src/pages.
  'about',
  'account',
  'ai',
  'assessment-packs',
  'badge',
  'badges',
  'build',
  'build-issue',
  'caps',
  'choose',
  'class',
  'code',
  'collect',
  'competitions',
  'courses',
  'cyber',
  'district',
  'electronics',
  'enrol',
  'evaluate',
  'events',
  'for-foundations',
  'foundation',
  'guides',
  'help-at-home',
  'helper-lessons',
  'home',
  'home-questions',
  'home-voice',
  'icons',
  'impact',
  'index',
  'inventory',
  'junior',
  'keep-going',
  'kit',
  'lessons',
  'live',
  'machines',
  'manifest',
  'me',
  'moderate',
  'news',
  'newsletter',
  'newsletter-issue',
  'newsletter-lessons',
  'newsletter-worlds',
  'nuggets',
  'nuggets-class',
  'nuggets-worlds',
  'offline',
  'open-designs',
  'paths',
  'pilot',
  'plan',
  'privacy',
  'programme-lessons',
  'project',
  'project-page',
  'projects',
  'recipes',
  'remote-build',
  'report',
  'school-statement',
  'school-task',
  'security',
  'sheets',
  'sponsor',
  'status',
  'stem-brief',
  'store',
  'templates',
  'tryit',
  'tryit-challenges',
  'verify',
  'what-we-offer',
  // Folders and files in apps/web/public, and build output.
  'blockly-media',
  'favicon',
  'firmware',
  'lab',
  'models',
  'thebuild',
  'video',
  'simulator',
  'sw',
  'astro',
  'robots',
  'sitemap',
  // Services on our own domain (Workers and the /db/ proxy).
  'db',
  'signin',
  'cert',
  'notify',
  'shop',
  'rooms',
  'files',
  'helper',
  'compete',
  'lesson-store',
  'lessonstore',
  'api',
  // Kept for the staff kit and the back office.
  'admin',
  'brand',
  'welcome',
  'team',
  'staff',
  'hello',
  'info',
  'contact',
  'mail',
  'www',
  'app',
  'login',
  'signup',
  'sign-in',
  'help',
  'support',
  'search',
  'terms',
  'legal',
  'jobs',
  'careers',
  // Language prefixes (/zu/…): every South African language, whether the site has it yet or not.
  'en',
  'af',
  'zu',
  'xh',
  'st',
  'tn',
  'nso',
  'ts',
  'ss',
  've',
  'nr',
  'nd',
  'fr',
  'pt'
];

const reserved = new Set(RESERVED_SLUGS);
export const isReservedSlug = (slug: string): boolean => reserved.has(slug);

export interface StaffProblem {
  at: string;
  problem: string;
}

/** Every problem in the staff file; an empty list means it can be built. */
export function checkStaffFile(file: unknown): StaffProblem[] {
  const out: StaffProblem[] = [];
  const f = file as Partial<StaffFile> | null;
  if (!f || typeof f !== 'object' || !Array.isArray(f.pages)) {
    return [{ at: 'staff.json', problem: 'needs a "pages" list' }];
  }
  const seen = new Set<string>();
  f.pages.forEach((p, i) => {
    const at = `pages[${String(i)}]`;
    const bad = (problem: string) => out.push({ at, problem });
    if (!p || typeof p !== 'object') return bad('is not a page');
    const allowed = ['slug', 'first_name', 'surname', 'role', 'work_email', 'work_phone', 'status'];
    for (const k of Object.keys(p)) if (!allowed.includes(k)) bad(`unknown field "${k}"`);
    const slug = typeof p.slug === 'string' ? p.slug : '';
    if (!SLUG.test(slug) || slug.length < 2 || slug.length > SLUG_MAX)
      bad('slug: lowercase a–z and hyphens, 2 to 40 letters');
    else if (isReservedSlug(slug)) bad(`slug "${slug}" is a site address`);
    else if (seen.has(slug)) bad(`slug "${slug}" is used twice`);
    seen.add(slug);
    for (const k of ['first_name', 'surname'] as const) {
      const v = p[k];
      if (typeof v !== 'string' || v.trim() !== v || v.length < 1 || v.length > NAME_MAX)
        bad(`${k}: 1 to ${String(NAME_MAX)} characters, no spaces around`);
    }
    if (typeof p.role !== 'string' || p.role.trim().length < 2 || p.role.length > ROLE_MAX)
      bad(`role: 2 to ${String(ROLE_MAX)} characters`);
    if (typeof p.work_email !== 'string' || !EMAIL.test(p.work_email))
      bad('work_email: an email address');
    if (p.work_phone !== null && !(typeof p.work_phone === 'string' && E164_ZA.test(p.work_phone)))
      bad('work_phone: null or +27 and nine digits (E.164)');
    if (p.status !== 'active' && p.status !== 'left') bad('status: active or left');
  });
  return out;
}

/** The initials circle (spec §0): the first letter of each name, the second small ("Ri"). */
export function initials(p: Pick<StaffPage, 'first_name' | 'surname'>): string {
  const first = [...p.first_name][0] ?? '';
  const last = [...p.surname][0] ?? '';
  return `${first.toLocaleUpperCase('en-ZA')}${last.toLocaleLowerCase('en-ZA')}`;
}
