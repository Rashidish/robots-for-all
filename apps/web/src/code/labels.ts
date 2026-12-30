// Every editor, block and category message, passed to the editor as data (no inline script):
// the code editor page and the lab's code panel (electronics lab EL-27) send the same words.
export function editorLabels(messages: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(messages)
      .filter(([key]) =>
        /^(code|block|category|sim|gesture|colour|math|game|world|mission|season|comp_enter|rooms|tryit_machine|controller|board_use|try_gate|register_only|phone_only)_|^needs_/.test(
          key
        )
      )
      // Words with a number in them keep "{n}" (or "{count}"), filled in by the editor.
      .map(([key, message]) => [
        key,
        (message as (i: { n: string; count: string }) => string)({ n: '{n}', count: '{count}' })
      ])
  );
}
