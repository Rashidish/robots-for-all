import { beforeAll, describe, expect, it } from 'vitest';
import * as Blockly from 'blockly/core';
import en from '../../../../content/i18n/en.json';
import { BLOCK_DEFINITIONS, toBlockly, NEW_PROGRAM } from '../../../../packages/blocks/src/index';
import { addBlock, duplicate, menuFor, moveDown, moveUp, remove } from './tap';

beforeAll(() => {
  for (const [k, v] of Object.entries(en)) Blockly.Msg[k.toUpperCase()] = String(v);
  Blockly.common.defineBlocksWithJsonArray(BLOCK_DEFINITIONS as unknown as object[]);
});

function newWorkspace() {
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(
    toBlockly(NEW_PROGRAM) as unknown as Record<string, unknown>,
    ws
  );
  return ws;
}

const onStart = (ws: Blockly.Workspace) =>
  ws.getTopBlocks(true).find((b) => b.type === 'rfa_on_start') as Blockly.Block;
/** The types of the blocks inside a block's first statement input, in order. */
const insideOf = (b: Blockly.Block) => {
  const out: string[] = [];
  let at = b.getInputTargetBlock(
    b.inputList.find((i) => i.connection?.type === Blockly.ConnectionType.NEXT_STATEMENT)?.name ??
      ''
  );
  for (; at; at = at.getNextBlock()) out.push(at.type);
  return out;
};
const motor = (action: string) => ({ type: 'rfa_motor', fields: { ACTION: action } });
const pause = {
  type: 'rfa_pause',
  inputs: { MS: { shadow: { type: 'rfa_number', fields: { NUM: 500 } } } }
};
const repeat = {
  type: 'rfa_repeat',
  inputs: { TIMES: { shadow: { type: 'rfa_number', fields: { NUM: 4 } } } }
};

describe('tap to add (CE-11)', () => {
  it('builds the square program with five taps, each after the last block added', () => {
    const ws = newWorkspace();
    let selected: Blockly.Block | null = onStart(ws);
    const loop = addBlock(ws, repeat, selected);
    selected = loop;
    for (const state of [motor('forward'), pause, motor('stop'), pause]) {
      selected = addBlock(ws, state, selected);
    }
    expect(insideOf(onStart(ws))).toEqual(['rfa_repeat']);
    expect(insideOf(loop)).toEqual(['rfa_motor', 'rfa_pause', 'rfa_motor', 'rfa_pause']);
    // Nothing loose: on start and forever only.
    expect(ws.getTopBlocks(false)).toHaveLength(2);
  });

  it('adds after a loop that already holds blocks, and inside an empty one', () => {
    const ws = newWorkspace();
    const loop = addBlock(ws, repeat, onStart(ws));
    addBlock(ws, motor('forward'), loop);
    const after = addBlock(ws, motor('stop'), loop);
    expect(insideOf(loop)).toEqual(['rfa_motor']);
    expect(after.getPreviousBlock()).toBe(loop);
  });

  it('inserts straight after the selected block; the blocks below move down', () => {
    const ws = newWorkspace();
    const first = addBlock(ws, motor('forward'), onStart(ws));
    addBlock(ws, motor('stop'), first);
    const middle = addBlock(ws, pause, first);
    expect(middle.getPreviousBlock()).toBe(first);
    expect(middle.getNextBlock()?.getFieldValue('ACTION')).toBe('stop');
  });

  it('with nothing selected, adds to the end of the top stack, never loose', () => {
    const ws = newWorkspace();
    addBlock(ws, motor('forward'), null);
    addBlock(ws, motor('stop'), null);
    expect(insideOf(onStart(ws))).toEqual(['rfa_motor', 'rfa_motor']);
    expect(ws.getTopBlocks(false)).toHaveLength(2);
  });

  it('a tapped shadow stands for its block; a value block goes into a free slot', () => {
    const ws = newWorkspace();
    const p = addBlock(ws, pause, onStart(ws));
    const shadow = p.getInputTargetBlock('MS') as Blockly.Block;
    expect(shadow.isShadow()).toBe(true);
    const next = addBlock(ws, motor('stop'), shadow);
    expect(next.getPreviousBlock()).toBe(p);
    const light = addBlock(ws, { type: 'rfa_light_level' }, p);
    expect(p.getInputTargetBlock('MS')).toBe(light);
  });

  it('a new hat goes on its own under the program', () => {
    const ws = newWorkspace();
    addBlock(ws, { type: 'rfa_on_button', fields: { BUTTON: 'A' } }, onStart(ws));
    expect(ws.getTopBlocks(false)).toHaveLength(3);
  });
});

describe('the long-press menu (CE-11)', () => {
  function threeInARow() {
    const ws = newWorkspace();
    const a = addBlock(ws, motor('forward'), onStart(ws));
    const b = addBlock(ws, pause, a);
    const c = addBlock(ws, motor('stop'), b);
    return { ws, a, b, c };
  }
  const order = (ws: Blockly.Workspace) => {
    const out: string[] = [];
    const first =
      onStart(ws)
        .getChildren(true)
        .find((c) => !c.outputConnection) ?? null;
    for (let at: Blockly.Block | null = first; at; at = at.getNextBlock())
      out.push(at.type === 'rfa_motor' ? String(at.getFieldValue('ACTION')) : at.type);
    return out;
  };

  it('offers Move up and Move down only where the block can move', () => {
    const { ws, a, c } = threeInARow();
    expect(menuFor(a)).toMatchObject({ duplicate: true, delete: true, up: false, down: true });
    expect(menuFor(c)).toMatchObject({ up: true, down: false });
    expect(menuFor(onStart(ws))).toMatchObject({ up: false, down: false });
  });

  it('moves a block up and down in its stack', () => {
    const { ws, b } = threeInARow();
    expect(order(ws)).toEqual(['forward', 'rfa_pause', 'stop']);
    moveUp(b);
    expect(order(ws)).toEqual(['rfa_pause', 'forward', 'stop']);
    moveDown(b);
    moveDown(b);
    expect(order(ws)).toEqual(['forward', 'stop', 'rfa_pause']);
  });

  it('duplicates a block straight after it, and deletes one closing the gap', () => {
    const { ws, a, b } = threeInARow();
    const copy = duplicate(a);
    expect(copy.getPreviousBlock()).toBe(a);
    expect(order(ws)).toEqual(['forward', 'forward', 'rfa_pause', 'stop']);
    remove(b);
    expect(order(ws)).toEqual(['forward', 'forward', 'stop']);
  });
});
