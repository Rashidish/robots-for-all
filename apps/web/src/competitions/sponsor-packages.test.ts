import { describe, expect, it } from 'vitest';
import {
  emptyPackageForm,
  formFromPackage,
  freeSponsors,
  packagePayload,
  packageProblems,
  placesLeft,
  type SponsorPackage,
  type SponsorPackages
} from './sponsor-packages';

const gold: SponsorPackage = {
  id: 'p1',
  name: 'Gold',
  benefits: ['Logo on the big screen', 'A stand'],
  rank: 1,
  places: 2,
  price_cents: 500000,
  sponsors: [{ id: 's1', name: 'Acme Motors', message: null, link: null, logo: null }]
};

describe('sponsor package helpers', () => {
  it('checks and round-trips the form', () => {
    expect(packageProblems(emptyPackageForm())).toEqual(['comp_spk_name_bad']);
    const f = formFromPackage(gold);
    expect(f).toMatchObject({
      price: '5000.00',
      places: '2',
      benefits: 'Logo on the big screen\nA stand'
    });
    expect(packageProblems(f)).toEqual([]);
    expect(packagePayload(f)).toEqual({
      name: 'Gold',
      benefits: ['Logo on the big screen', 'A stand'],
      places: 2,
      price_cents: 500000,
      rank: 1
    });
    expect(packagePayload({ ...f, price: '' }).price_cents).toBeNull();
    expect(packageProblems({ ...f, places: '0', rank: '11', price: 'lots' })).toEqual([
      'comp_spk_places_bad',
      'comp_spk_price_bad',
      'comp_spk_rank_bad'
    ]);
    expect(packageProblems({ ...f, benefits: 'a\nb\nc\nd\ne\nf\ng' })).toEqual([
      'comp_spk_benefits_bad'
    ]);
  });

  it('counts places and the sponsors still free', () => {
    expect(placesLeft(gold)).toBe(1);
    const data: SponsorPackages = {
      id: 'c',
      name: 'Rhino Run',
      can_edit: true,
      packages: [gold],
      sponsors: [
        { id: 's1', name: 'Acme Motors' },
        { id: 's2', name: 'Bolt Labs' }
      ]
    };
    expect(freeSponsors(data)).toEqual([{ id: 's2', name: 'Bolt Labs' }]);
  });
});
