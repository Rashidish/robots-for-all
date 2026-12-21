import { describe, expect, it } from 'vitest';
import { pictureDataUrl } from './thebuild';

describe('pictures for The Build (TB-9)', () => {
  it('takes JPEG, PNG and WebP by their bytes, under 600 KB', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
    expect(pictureDataUrl(jpeg)).toEqual({ url: 'data:image/jpeg;base64,/9j/4AEC' });
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
    expect('url' in pictureDataUrl(webp)).toBe(true);
    expect(pictureDataUrl(new TextEncoder().encode('<svg onload=x>'))).toEqual({
      problem: 'The picture must be a JPEG, PNG or WebP file.'
    });
    const big = new Uint8Array(600_001);
    big.set([0xff, 0xd8, 0xff]);
    expect('problem' in pictureDataUrl(big)).toBe(true);
    expect(pictureDataUrl(new Uint8Array())).toEqual({ problem: 'Choose a picture file.' });
  });
});
