<script lang="ts">
  // Modules MOD-16, MOD-17: tells the person in plain words why a module is off for them (their
  // school switched it off, it isn't included yet, or it is off for everyone), from their module
  // list kept on the phone (apps/web/src/account/modules.ts). Shows nothing while it is on.
  import { onMount } from 'svelte';
  import { moduleNotice, myModules } from '../account/modules';

  interface Props {
    /** The module's id in the register, e.g. 'submissions'. */
    module: string;
    /** The person's session token, or a way to get it. */
    token: () => Promise<string | null>;
    /** The page's words: module_<id>_off_org, module_<id>_not_included, module_<id>_off_platform. */
    labels: Record<string, string>;
    /** Told whether the module is off, so the page can hide what it would do. */
    onoff?: (off: boolean) => void;
  }
  let { module, token, labels, onoff }: Props = $props();
  let words = $state('');

  onMount(async () => {
    try {
      const session = await token();
      if (!session) return;
      const list = await myModules(fetch, session, window.localStorage);
      const notice = list ? moduleNotice(list, module) : null;
      if (!notice) return;
      const kind =
        notice.kind === 'organisation'
          ? 'off_org'
          : notice.kind === 'platform'
            ? 'off_platform'
            : 'not_included';
      const key = `module_${module}_${kind}`;
      words = (labels[key] ?? '').replace('{n}', notice.organisation);
      onoff?.(true);
    } catch {
      // Private mode or signed out: no notice; the server still refuses.
    }
  });
</script>

{#if words}<p class="module-notice" role="status">{words}</p>{/if}

<style>
  .module-notice {
    border-left: 4px solid var(--color-accent);
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
  }
</style>
