// Collect mode's Learner IDs (SUB-2b): typed or scanned IDs are tidied and checked; a QR with
// anything else is ignored.
import { describe, expect, it, vi } from 'vitest';
import { checkChar } from '../account/ids';
import { normaliseLearnerId, readLearnerIdFrom } from './collect';

const body = '7K3M9Q2X';
const ID = `RFA-7K3M-9Q2X-${checkChar(body)}`;

describe('Learner IDs in Collect mode', () => {
  it('accepts typed IDs with spaces, lower case and no dashes; refuses others', () => {
    expect(normaliseLearnerId(` rfa 7k3m 9q2x ${checkChar(body).toLowerCase()} `)).toBe(ID);
    expect(normaliseLearnerId(ID.slice(0, -1) + (ID.endsWith('0') ? '1' : '0'))).toBeNull();
    expect(normaliseLearnerId(`RFS-7K3M-9Q2X-${checkChar(body)}`)).toBeNull();
    expect(normaliseLearnerId('Thandi')).toBeNull();
  });

  it('reads the first Learner ID from the phone’s barcode reader, ignoring other codes', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ close: () => undefined }));
    class Fake {
      detect = async () => [{ rawValue: 'https://example.org' }, { rawValue: ID }];
    }
    expect(await readLearnerIdFrom(new Blob(), Fake)).toBe(ID);
    class None {
      detect = async () => [];
    }
    expect(await readLearnerIdFrom(new Blob(), None)).toBeNull();
    expect(await readLearnerIdFrom(new Blob(), undefined)).toBeNull();
    vi.unstubAllGlobals();
  });
});
