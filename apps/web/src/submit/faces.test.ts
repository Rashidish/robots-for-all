// The face check's arithmetic (SUB-1c1): anchors in the model's order, decoding, overlaps, the
// regions a photo is scanned in, and blur areas that cover a whole head.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  anchors,
  blurArea,
  decode,
  dropOverlaps,
  fit,
  INPUT,
  MIN_SCORE,
  place,
  regions
} from './faces-core';
import { EDITOR_ASSET, precacheList } from '../sw/precache';
import { WASM_DIR } from './faces';

const logit = (p: number) => Math.log(p / (1 - p));

describe('BlazeFace decoding', () => {
  it('has 896 anchors: 512 on a 16 × 16 grid, then 384 on an 8 × 8 grid', () => {
    const a = anchors();
    expect(a).toHaveLength(896);
    expect(a[0]).toEqual([0.5 / 16, 0.5 / 16]);
    expect(a[1]).toEqual([0.5 / 16, 0.5 / 16]);
    expect(a[2]).toEqual([1.5 / 16, 0.5 / 16]);
    expect(a[512]).toEqual([0.5 / 8, 0.5 / 8]);
    expect(a[895]).toEqual([7.5 / 8, 7.5 / 8]);
  });

  it('turns an anchor with a high score into a box around its centre', () => {
    const scores = new Float32Array(896).fill(-10);
    const boxes = new Float32Array(896 * 16);
    const i = 512 + (3 * 8 + 4) * 6; // the 8 × 8 grid, cell (4, 3)
    scores[i] = logit(0.9);
    boxes.set([12.8, -6.4, 64, 96], i * 16); // input pixels (256 × 256)
    const [b, ...rest] = decode(scores, boxes);
    expect(rest).toEqual([]);
    expect(b?.score).toBeCloseTo(0.9);
    // Centre (4.5/8 + 12.8/256, 3.5/8 - 6.4/256) = (0.6125, 0.4125); 0.25 × 0.375 of the input.
    expect(b?.x).toBeCloseTo(0.6125 - 0.125);
    expect(b?.y).toBeCloseTo(0.4125 - 0.1875);
    expect(b?.w).toBeCloseTo(0.25);
    expect(b?.h).toBeCloseTo(0.375);
  });

  it('keeps unsure faces (score 0.5 and up), not lower ones', () => {
    const scores = new Float32Array(896).fill(-10);
    const boxes = new Float32Array(896 * 16);
    scores[10] = logit(MIN_SCORE + 0.01);
    scores[20] = logit(MIN_SCORE - 0.05);
    boxes.set([0, 0, 10, 10], 10 * 16);
    boxes.set([0, 0, 10, 10], 20 * 16);
    expect(decode(scores, boxes)).toHaveLength(1);
  });

  it('keeps the best of overlapping boxes and every separate one', () => {
    const kept = dropOverlaps([
      { x: 0, y: 0, w: 10, h: 10, score: 0.7 },
      { x: 1, y: 1, w: 10, h: 10, score: 0.9 },
      { x: 50, y: 50, w: 10, h: 10, score: 0.6 }
    ]);
    expect(kept.map((b) => b.score)).toEqual([0.9, 0.6]);
  });
});

describe('scanning a photo', () => {
  it('a small photo is scanned once, as a padded square', () => {
    expect(regions(200, 150)).toEqual([{ x: 0, y: -25, size: 200 }]);
  });

  it('a 1280 × 960 photo is also scanned in overlapping squares half its width', () => {
    const r = regions(1280, 960);
    expect(r[0]).toEqual({ x: 0, y: -160, size: 1280 });
    const tiles = r.slice(1);
    expect(tiles.every((t) => t.size === 640)).toBe(true);
    // Every point of the photo is inside some tile.
    for (const [x, y] of [
      [0, 0],
      [1279, 959],
      [640, 480],
      [1000, 100]
    ] as const)
      expect(tiles.some((t) => x >= t.x && x < t.x + t.size && y >= t.y && y < t.y + t.size)).toBe(
        true
      );
    expect(tiles.length).toBeLessThanOrEqual(9);
  });

  it('places a box found in a region on the photo', () => {
    const b = place({ x: 0.5, y: 0.25, w: 0.1, h: 0.2, score: 0.8 }, { x: 640, y: 320, size: 640 });
    expect(b).toEqual({ x: 960, y: 480, w: 64, h: 128, score: 0.8 });
  });

  it('blurs well beyond the eyes-to-mouth box, inside the photo', () => {
    expect(blurArea({ x: 100, y: 100, w: 40, h: 40, score: 1 }, 1280, 960)).toEqual({
      x: 80,
      y: 76,
      w: 80,
      h: 84
    });
    expect(blurArea({ x: 0, y: 0, w: 40, h: 40, score: 1 }, 50, 50)).toEqual({
      x: 0,
      y: 0,
      w: 50,
      h: 50
    });
  });

  it('shrinks photos to a long edge of 1280 px and never enlarges them', () => {
    expect(fit(4000, 3000)).toEqual({ w: 1280, h: 960 });
    expect(fit(3000, 4000)).toEqual({ w: 960, h: 1280 });
    expect(fit(800, 600)).toEqual({ w: 800, h: 600 });
  });

  it('the model input is 256 × 256 (the back-camera model)', () => expect(INPUT).toBe(256));
});

describe('the model and the offline cache', () => {
  it('the model on our domain has the four outputs the decoder reads', () => {
    const m = JSON.parse(
      readFileSync(
        new URL('../../public/models/blazeface-back-1/model.json', import.meta.url),
        'utf8'
      )
    ) as {
      userDefinedMetadata: { signature: { outputs: Record<string, unknown> } };
      weightsManifest: { paths: string[] }[];
    };
    expect(Object.keys(m.userDefinedMetadata.signature.outputs).sort()).toEqual([
      'Identity:0',
      'Identity_1:0',
      'Identity_2:0',
      'Identity_3:0'
    ]);
    expect(m.weightsManifest.flatMap((w) => w.paths)).toEqual(['blazeface-back.bin']);
  });

  it('the WebAssembly files match the installed package, in a folder named for its version', () => {
    const pkg = new URL('../../../../node_modules/@tensorflow/tfjs-backend-wasm/', import.meta.url);
    const { version } = JSON.parse(readFileSync(new URL('package.json', pkg), 'utf8')) as {
      version: string;
    };
    expect(WASM_DIR).toBe(`/models/tfjs-wasm-${version}/`);
    for (const f of ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm'])
      expect(
        readFileSync(new URL(`../../public${WASM_DIR}${f}`, import.meta.url)).equals(
          readFileSync(new URL(`dist/${f}`, pkg))
        )
      ).toBe(true);
  });

  it('the face check is never part of the install download', () => {
    expect(EDITOR_ASSET.test('_astro/facecheck.AbC123.js')).toBe(true);
    expect(
      precacheList(['_astro/facecheck.AbC123.js', 'models/blazeface-back-1/model.json'])
    ).not.toContain('/_astro/facecheck.AbC123.js');
  });
});
