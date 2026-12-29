// Loads and starts the editor. Imported on demand by /code/ after the page has loaded, so the
// heading and instructions appear straight away on slow phones while Blockly loads.
import { mount } from 'svelte';
import type { ToolHelp } from '../guides/page';
import CodeEditor from '../components/CodeEditor.svelte';

/** `help`: the simulator's and the editor's guides (guides GD-d1, GD-d2), from /code/ only. */
export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  help: { sim: ToolHelp; code: ToolHelp } | null = null,
  /** The page's own help for the More sheet (CE-1); `inLab` inside the lab's code panel (EL-27). */
  place: { helpExtra?: HTMLElement | null; inLab?: boolean; weekly?: string[] } = {}
): void {
  target.replaceChildren();
  mount(CodeEditor, {
    target,
    props: {
      labels: labels as never,
      simHelp: help?.sim ?? null,
      codeHelp: help?.code ?? null,
      helpExtra: place.helpExtra ?? null,
      inLab: place.inLab ?? false,
      weeklyIds: place.weekly ?? []
    }
  });
}
