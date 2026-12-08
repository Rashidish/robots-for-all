// Build together (BT-A2; spec §4.2 BT-6, BT-8, BT-12): one program on every phone in a room.
// The driver's phone is the source of truth: its Blockly changes go to the room in small batches,
// and it sends the whole program when someone joins or asks. Everyone else's workspace is
// read-only and follows; if a change can't be applied, that phone asks for the whole program.
import * as Blockly from 'blockly/core';
import type { FromRoom, RoomConnection } from './connection';

/** Changes are sent at most this often (BT-6: on every screen within about a second). */
export const BATCH_MS = 300;
/**
 * The changes that edit a program. Others (loading finished, UI) can't be replayed by Blockly's
 * Events.fromJson, and change nothing in the program.
 */
const EDITS = new Set([
  'create',
  'delete',
  'change',
  'move',
  'var_create',
  'var_delete',
  'var_rename'
]);

/** A pointed-at block glows for this long (BT-8). */
export const POINT_MS = 3000;

export interface Sync {
  /** The room said who drives now. */
  setDriving(driving: boolean): void;
  /** A message from the room about the program. */
  onMessage(message: FromRoom): void;
  /** The block to point at: the selected one, if any. */
  selectedBlock(): string | null;
  detach(): void;
}

export function attachSync(
  workspace: Blockly.WorkspaceSvg,
  connection: Pick<RoomConnection, 'send'>,
  /** The program changed from the room: who changed it, or null for a whole new copy. */
  onChanged: (by: string | null) => void
): Sync {
  // Unknown until the room says who drives; nobody edits before that.
  let driving: boolean | null = null;
  workspace.setIsReadOnly(true);
  let applying = false;
  let queue: unknown[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const glowing = new Map<string, ReturnType<typeof setTimeout>>();

  const flush = () => {
    timer = null;
    if (!driving || queue.length === 0) return;
    // At most 200 changes a message (the room's limit); a bigger burst sends the whole program.
    if (queue.length > 200) sendSnapshot();
    else connection.send({ t: 'ops', ops: queue });
    queue = [];
  };

  const sendSnapshot = () => {
    connection.send({ t: 'snapshot', program: Blockly.serialization.workspaces.save(workspace) });
  };

  const listener = (event: Blockly.Events.Abstract) => {
    if (!driving || applying || event.isUiEvent || !EDITS.has(event.type)) return;
    queue.push(event.toJson());
    timer ??= setTimeout(flush, BATCH_MS);
  };
  workspace.addChangeListener(listener);

  const quietly = (fn: () => void) => {
    applying = true;
    Blockly.Events.disable();
    try {
      fn();
    } finally {
      Blockly.Events.enable();
      applying = false;
    }
  };

  const apply = (ops: unknown[]): boolean => {
    try {
      quietly(() => {
        for (const json of ops) {
          const event = Blockly.Events.fromJson(
            json as Blockly.Events.AbstractEventJson,
            workspace
          );
          event.run(true);
        }
      });
      return true;
    } catch {
      return false;
    }
  };

  return {
    setDriving(next) {
      if (next === driving) return;
      if (!next && driving) flush();
      driving = next;
      workspace.setIsReadOnly(!next);
      // The new driver sends the program as they have it, so every copy starts the same.
      if (next) sendSnapshot();
    },
    onMessage(message) {
      switch (message.t) {
        case 'ops':
          if (driving) return;
          if (apply(message.ops)) onChanged(message.by);
          else connection.send({ t: 'resync' });
          return;
        case 'snapshot':
          if (driving || typeof message.program !== 'object' || message.program === null) return;
          try {
            quietly(() => {
              workspace.clear();
              Blockly.serialization.workspaces.load(
                message.program as Record<string, unknown>,
                workspace
              );
            });
            onChanged(null);
          } catch {
            // A program this phone can't show: wait for the next copy.
          }
          return;
        case 'need_snapshot':
          if (driving) {
            flush();
            sendSnapshot();
          }
          return;
        case 'point': {
          const block = workspace.getBlockById(message.block) as Blockly.BlockSvg | null;
          if (!block) return;
          clearTimeout(glowing.get(message.block));
          workspace.highlightBlock(message.block, true);
          glowing.set(
            message.block,
            setTimeout(() => {
              glowing.delete(message.block);
              workspace.highlightBlock(message.block, false);
            }, POINT_MS)
          );
          return;
        }
        default:
          return;
      }
    },
    selectedBlock() {
      const selected = Blockly.common.getSelected();
      return selected instanceof Blockly.BlockSvg ? selected.id : null;
    },
    detach() {
      flush();
      if (timer) clearTimeout(timer);
      for (const t of glowing.values()) clearTimeout(t);
      workspace.removeChangeListener(listener);
      workspace.setIsReadOnly(false);
    }
  };
}
