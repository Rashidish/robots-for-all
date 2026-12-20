// Event builder EV-58 (EV-k3h; migration 0303): an official event's sponsor packages on
// /competitions/sponsors/?c=<id>. The database checks every change; these helpers shape the
// organiser's form and what the page shows.
import { centsFrom } from './tickets';

export interface PackageSponsor {
  id: string | null;
  name: string;
  message: string | null;
  link: string | null;
  logo: string | null;
}

export interface SponsorPackage {
  id: string;
  name: string;
  benefits: string[];
  rank: number;
  places: number | null;
  price_cents: number | null;
  sponsors: PackageSponsor[];
}

export interface SponsorPackages {
  id: string;
  name: string;
  can_edit: boolean;
  packages: SponsorPackage[];
  sponsors: { id: string; name: string }[] | null;
}

export interface PackageForm {
  id: string | null;
  name: string;
  benefits: string;
  places: string;
  price: string;
  rank: string;
}

export const emptyPackageForm = (): PackageForm => ({
  id: null,
  name: '',
  benefits: '',
  places: '1',
  price: '',
  rank: '1'
});

export const formFromPackage = (p: SponsorPackage): PackageForm => ({
  id: p.id,
  name: p.name,
  benefits: p.benefits.join('\n'),
  places: String(p.places ?? 1),
  price: p.price_cents === null ? '' : (p.price_cents / 100).toFixed(2),
  rank: String(p.rank)
});

const lines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

const whole = (text: string, lo: number, hi: number) =>
  /^\d+$/.test(text.trim()) && Number(text) >= lo && Number(text) <= hi;

/** Problems with the package form: label keys. */
export function packageProblems(f: PackageForm): string[] {
  const out: string[] = [];
  const name = f.name.trim();
  if (name.length < 2 || name.length > 40) out.push('comp_spk_name_bad');
  const b = lines(f.benefits);
  if (b.length > 6 || b.some((x) => x.length > 80)) out.push('comp_spk_benefits_bad');
  if (!whole(f.places, 1, 20)) out.push('comp_spk_places_bad');
  if (f.price.trim()) {
    const c = centsFrom(f.price);
    if (c === null || c > 100_000_000) out.push('comp_spk_price_bad');
  }
  if (!whole(f.rank, 1, 10)) out.push('comp_spk_rank_bad');
  return out;
}

/** The form in the database's shape. */
export const packagePayload = (f: PackageForm) => ({
  name: f.name.trim(),
  benefits: lines(f.benefits),
  places: Number(f.places.trim()),
  price_cents: f.price.trim() ? centsFrom(f.price) : null,
  rank: Number(f.rank.trim())
});

/** Places left in a package (the organiser's view). */
export const placesLeft = (p: SponsorPackage): number =>
  Math.max(0, (p.places ?? 0) - p.sponsors.length);

/** Sponsors the organiser can still put in a package: not in any of the event's packages. */
export function freeSponsors(data: SponsorPackages): { id: string; name: string }[] {
  const taken = new Set(data.packages.flatMap((p) => p.sponsors.map((s) => s.id)));
  return (data.sponsors ?? []).filter((s) => !taken.has(s.id));
}
