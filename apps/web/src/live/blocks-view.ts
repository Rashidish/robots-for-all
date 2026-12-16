// The coach's program as blocks on a learner's page (live sessions FR-11, LS-6b): a read-only
// Blockly workspace with our block set. Loaded only when the learner taps Blocks, so the live
// page stays small for everyone who only listens or reads the Python.
import * as Blockly from 'blockly/core';
import * as BlocklyEnglish from 'blockly/msg/en';
import { BLOCK_DEFINITIONS, toBlockly, type Program } from '../../../../packages/blocks/src/index';

let defined = false;

export interface BlocksView {
  show(program: Program): void;
  dispose(): void;
}

/** Shows `program` in `host`; `labels` are the block words (keys as messageKeys(), any case). */
export function blocksView(
  host: HTMLElement,
  program: Program,
  labels: Record<string, string>
): BlocksView {
  if (!defined) {
    Blockly.setLocale(BlocklyEnglish as unknown as Record<string, string>);
    for (const [key, value] of Object.entries(labels)) Blockly.Msg[key.toUpperCase()] = value;
    Blockly.common.defineBlocksWithJsonArray(BLOCK_DEFINITIONS as unknown as object[]);
    defined = true;
  }
  const workspace = Blockly.inject(host, {
    readOnly: true,
    renderer: 'zelos',
    media: '/blockly-media/',
    sounds: false,
    comments: false,
    trashcan: false,
    zoom: { controls: true, startScale: 0.6 },
    move: { scrollbars: true, drag: true, wheel: false }
  });
  const show = (p: Program) => {
    Blockly.serialization.workspaces.load(toBlockly(p) as Record<string, unknown>, workspace);
    workspace.scrollCenter();
  };
  show(program);
  return { show, dispose: () => workspace.dispose() };
}
