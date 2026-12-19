<script lang="ts">
  // Competitions CPT-4d part 2 (spec CP-28): a role's screen opens once the volunteer has finished
  // that role's training. Organisers aren't asked to train. Offline, the screen opens (the
  // database still refuses untrained work when it arrives).
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { gate, type Role, type RoleState } from '../competitions/training';
  import VolunteerTraining from './VolunteerTraining.svelte';

  interface Props {
    id: string;
    roles: Role[];
    labels: Record<string, string>;
    children: Snippet;
  }
  let { id, roles, labels, children }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  let states = $state<RoleState[] | null>(null);
  // Event builder EV-36: where the pass unlocks roles, a volunteer scans in at the desk first.
  let pass = $state<{ unlock: boolean; here: boolean } | null>(null);
  let loaded = $state(false);
  const result = $derived(gate(states, roles));

  async function load() {
    try {
      const r = await client.rpc<RoleState[] | null>('my_volunteer_roles', { p_id: id });
      states = Array.isArray(r) ? r : null;
      pass = await client
        .rpc<{ unlock: boolean; here: boolean } | null>('my_pass_state', { p_id: id })
        .catch(() => null);
    } catch {
      states = null;
    }
    loaded = true;
  }
  // Another gate on the same page (interviews and scoring) opens too once training is passed.
  onMount(() => {
    void load();
    const again = () => void load();
    window.addEventListener('rfa-volunteer-trained', again);
    return () => window.removeEventListener('rfa-volunteer-trained', again);
  });
  function passed() {
    window.dispatchEvent(new Event('rfa-volunteer-trained'));
  }
</script>

{#if !loaded}
  <p class="muted">{t('comp_loading')}</p>
{:else if result.open}
  {@render children()}
{:else if result.train}
  <VolunteerTraining role={result.train} {labels} onpassed={passed} />
{:else if pass?.unlock && !pass.here}
  <p data-testid="role-scan-first">
    {t('comp_pass_scan_first')} <a href="../passes/">{t('comp_pass_link')}</a>
  </p>
{:else}
  <p class="muted">{t('comp_train_no_role')}</p>
{/if}
