// Loads and starts the editor. Imported on demand by /code/ after the page has loaded, so the
// heading and instructions appear straight away on slow phones while Blockly loads.
import { mount } from 'svelte';
import type { ToolHelp } from '../guides/page';
import CodeEditor from '../components/CodeEditor.svelte';

/** `simHelp`: the simulator's guides (guides GD-d1), from the /code/ page only. */
export function start(
  target: HTMLElement,
  labels: Record<string, string>,
  simHelp: ToolHelp | null = null
): void {
  target.replaceChildren();
  mount(CodeEditor, { target, props: { labels: labels as never, simHelp } });
}
