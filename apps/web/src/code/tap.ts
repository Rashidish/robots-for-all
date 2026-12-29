// Tap to add (code editor redesign CE-11): on a phone, tapping a block in the drawer adds it
// straight after the selected block, and a long press on a block opens a small menu (Duplicate,
// Delete, Move up, Move down). Dragging still works. Every change is one step for Undo.
//
// Where a tapped block goes, after the selected block:
// - a hat (on start, forever, a button…): at the end of the blocks inside it;
// - an empty loop or `if`: inside it; a loop or `if` that already holds blocks: after it;
// - any other statement block: straight after it (the blocks below move down);
// - a value block (a number, a sensor…) goes into the selected block's first free slot.
// With nothing selected, the block goes at the end of the top stack (usually on start), so a
// learner who only taps never makes a loose block that doesn't run.
import * as Blockly from 'blockly/core';

/** The block a tap stands for: a shadow (the number in "repeat 4") stands for its parent. */
export function realBlock(block: Blockly.Block | null | undefined): Blockly.Block | null {
  let b = block ?? null;
  while (b?.isShadow()) b = b.getParent();
  return b;
}

const isStatement = (c: Blockly.Connection | null | undefined) =>
  c?.type === Blockly.ConnectionType.NEXT_STATEMENT;
const isValueInput = (c: Blockly.Connection | null | undefined) =>
  c?.type === Blockly.ConnectionType.INPUT_VALUE;

/** The first statement input (the inside of a hat, a loop or an `if`), or null. */
function inside(block: Blockly.Block): Blockly.Connection | null {
  return block.inputList.find((i) => isStatement(i.connection))?.connection ?? null;
}

/** The last block of the stack that starts with this block. */
function lastOf(block: Blockly.Block): Blockly.Block {
  let b = block;
  for (let next = b.getNextBlock(); next; next = b.getNextBlock()) b = next;
  return b;
}

const fits = (a: Blockly.Connection, b: Blockly.Connection) =>
  a.getSourceBlock().workspace.connectionChecker.canConnect(a, b, false);

/** Puts `added` after `selected` (see the top of this file); false when it can't go there. */
export function placeAfter(added: Blockly.Block, selected: Blockly.Block | null): boolean {
  let sel = realBlock(selected);
  if (!sel || sel === added || sel.workspace !== added.workspace) return false;
  const top = added.previousConnection;
  if (top) {
    // A value block is selected: the statement block it sits in.
    while (sel.outputConnection && sel.getParent()) sel = sel.getParent() as Blockly.Block;
    const room = inside(sel);
    if (room && (!room.targetBlock() || !sel.nextConnection)) {
      const first = room.targetBlock();
      const at = first ? lastOf(first).nextConnection : room;
      if (at && fits(at, top)) {
        at.connect(top);
        return true;
      }
    }
    if (sel.nextConnection && fits(sel.nextConnection, top)) {
      sel.nextConnection.connect(top);
      return true;
    }
    return false;
  }
  const out = added.outputConnection;
  if (out) {
    for (const input of sel.inputList) {
      const c = input.connection;
      if (!c || !isValueInput(c)) continue;
      const there = c.targetBlock();
      if ((!there || there.isShadow()) && fits(c, out)) {
        c.connect(out);
        return true;
      }
    }
  }
  return false;
}

/** The block to add after when nothing is selected: the top stack's top block. */
export function defaultTarget(ws: Blockly.Workspace, added: Blockly.Block): Blockly.Block | null {
  if (!added.previousConnection) return null;
  return ws.getTopBlocks(true).find((b) => b !== added && (inside(b) || b.nextConnection)) ?? null;
}

/** Moves a loose block under everything else, so it never lands on top of the program. */
function putBelow(ws: Blockly.Workspace, added: Blockly.Block) {
  let bottom = 0;
  let left = Number.POSITIVE_INFINITY;
  for (const b of ws.getTopBlocks(false)) {
    if (b === added) continue;
    const box = (b as unknown as Partial<Blockly.BlockSvg>).getBoundingRectangle?.();
    if (!box) continue;
    bottom = Math.max(bottom, box.bottom);
    left = Math.min(left, box.left);
  }
  const at = added.getRelativeToSurfaceXY();
  added.moveBy((Number.isFinite(left) ? left : 16) - at.x, bottom + 32 - at.y);
}

/** Runs a change as one step for Undo. */
function oneStep<T>(change: () => T): T {
  const group = Blockly.Events.getGroup();
  if (!group) Blockly.Events.setGroup(true);
  try {
    return change();
  } finally {
    if (!group) Blockly.Events.setGroup(false);
  }
}

/** Adds a block (as saved from the drawer) after the selected block; returns the new block. */
export function addBlock(
  ws: Blockly.Workspace,
  state: Blockly.serialization.blocks.State,
  selected: Blockly.Block | null
): Blockly.Block {
  return oneStep(() => {
    const plain = { ...state };
    delete plain.x;
    delete plain.y;
    const added = Blockly.serialization.blocks.append(plain, ws, { recordUndo: true });
    const target = realBlock(selected) ?? defaultTarget(ws, added);
    if (!placeAfter(added, target)) putBelow(ws, added);
    return added;
  });
}

/** What the long-press menu offers for this block (CE-11). */
export function menuFor(block: Blockly.Block) {
  return {
    duplicate: block.isDuplicatable() && !block.isShadow(),
    delete: block.isDeletable() && !block.isShadow(),
    up: siblingAbove(block) !== null,
    down: block.previousConnection !== null && block.getNextBlock() !== null
  };
}

/** The block just above in the same stack (not the loop or `if` it sits in), or null. */
function siblingAbove(block: Blockly.Block): Blockly.Block | null {
  const above = block.previousConnection?.targetBlock() ?? null;
  return above && above.getNextBlock() === block ? above : null;
}

/** A copy of the block (without the blocks under it), straight after it where it can go. */
export function duplicate(block: Blockly.Block): Blockly.Block {
  return oneStep(() => {
    const state = Blockly.serialization.blocks.save(block, {
      addCoordinates: false,
      addNextBlocks: false
    });
    if (!state) throw new Error('Nothing to copy');
    const ws = block.workspace;
    const copy = Blockly.serialization.blocks.append(state, ws, { recordUndo: true });
    if (block.nextConnection && copy.previousConnection && !block.outputConnection) {
      block.nextConnection.connect(copy.previousConnection);
    } else {
      const at = block.getRelativeToSurfaceXY();
      const now = copy.getRelativeToSurfaceXY();
      copy.moveBy(at.x + 24 - now.x, at.y + 24 - now.y);
    }
    return copy;
  });
}

/** Deletes the block; the blocks under it move up to close the gap. */
export function remove(block: Blockly.Block) {
  if (!block.isDeletable()) return;
  oneStep(() => block.dispose(true));
}

/** Swaps the block with the one above it in the same stack. */
export function moveUp(block: Blockly.Block): boolean {
  const above = siblingAbove(block);
  const top = block.previousConnection;
  if (!above || !top) return false;
  return oneStep(() => {
    const hangsOn = above.previousConnection?.targetConnection ?? null;
    const at = above.getRelativeToSurfaceXY();
    block.unplug(true);
    if (hangsOn) {
      // The block goes where `above` was; `above` follows it.
      hangsOn.connect(top);
    } else {
      // `above` was the top of a loose stack: the block becomes the top.
      const now = block.getRelativeToSurfaceXY();
      block.moveBy(at.x - now.x, at.y - now.y);
      const ownNext = block.nextConnection;
      const aboveTop = above.previousConnection;
      if (ownNext && aboveTop) ownNext.connect(aboveTop);
    }
    return true;
  });
}

/** Swaps the block with the one below it. */
export function moveDown(block: Blockly.Block): boolean {
  const below = block.getNextBlock();
  const top = block.previousConnection;
  if (!below || !top) return false;
  return oneStep(() => {
    block.unplug(true);
    const after = below.nextConnection;
    if (!after) return false;
    after.connect(top);
    return true;
  });
}
