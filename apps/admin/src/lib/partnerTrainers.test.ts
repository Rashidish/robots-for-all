import { describe, expect, it } from 'vitest';
import { materialOffer, offersInWords, trainerState, type TrainerRow } from './partnerTrainers';

const row = (over: Partial<TrainerRow>): TrainerRow => ({
  user_id: 'u',
  display_name: 'Naledi',
  partner: 'Lookout Training',
  offers: ['talks'],
  added_at: '2026-12-25T10:00:00Z',
  verified_at: null,
  revoked_at: null,
  ready: false,
  verified: false,
  ...over
});

describe('partner trainers (OP-a3)', () => {
  it('says where a trainer stands', () => {
    expect(trainerState(row({}))).toBe('waiting');
    expect(trainerState(row({ ready: true }))).toBe('ready');
    expect(trainerState(row({ verified_at: 'x', verified: true }))).toBe('verified');
    expect(trainerState(row({ verified_at: 'x' }))).toBe('lapsed');
    expect(trainerState(row({ verified: true, revoked_at: 'x' }))).toBe('stopped');
  });

  it('names what they deliver and the training rows', () => {
    expect(offersInWords(['training_days', 'talks'])).toBe('Teacher training days, Talks');
    expect(materialOffer('material:talks')).toBe('talks');
    expect(materialOffer('identity')).toBeNull();
  });
});
