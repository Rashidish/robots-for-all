<script lang="ts">
  // A lost or broken device (access AP-14, AP-d1, migration 0579): the learner's parents, teachers
  // and coaches see each phone or computer the learner signed in on (numbered, with when it was
  // first and last used) and sign one out in one tap. Nothing is lost: the learner signs in on the
  // new device. Only devices the sign-in service recorded are listed; "sign out everywhere" ends
  // the rest.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    learner: string;
    nickname: string;
  }
  let { client, labels, learner, nickname }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Device {
    device: number;
    first_seen_on: string;
    last_seen_on: string;
    signed_out: boolean;
  }
  let devices = $state<Device[] | null>(null);
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  async function run(work: () => Promise<void>) {
    busy = true;
    message = '';
    error = '';
    try {
      await work();
    } catch (err) {
      error = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  const load = () =>
    run(async () => {
      devices =
        (await client.rpc<Device[] | null>('learner_device_list', { p_learner: learner })) ?? [];
    });

  const signOut = (d: Device, n: number) =>
    run(async () => {
      await client.rpc('sign_out_learner_device', { p_learner: learner, p_device: d.device });
      devices = (devices ?? []).map((x) =>
        x.device === d.device ? { ...x, signed_out: true } : x
      );
      message = t('signin_devices_done').replace('{n}', String(n)).replace('{name}', nickname);
    });
</script>

<details class="devices" ontoggle={(e) => e.currentTarget.open && devices === null && load()}>
  <summary>{t('signin_devices_title')}</summary>
  <p class="muted">{t('signin_devices_about')}</p>
  {#if devices !== null && devices.length === 0}
    <p class="muted">{t('signin_devices_none')}</p>
  {:else if devices}
    <ul>
      {#each devices as d, i (d.device)}
        <li>
          <span>
            {t('signin_devices_one').replace('{n}', String(i + 1))}
            <small class="muted">
              {t('signin_devices_used')
                .replace('{date}', day(d.first_seen_on))
                .replace('{at}', day(d.last_seen_on))}
            </small>
          </span>
          {#if d.signed_out}
            <span class="state">{t('signin_devices_signed_out')}</span>
          {:else}
            <button type="button" class="plain" disabled={busy} onclick={() => signOut(d, i + 1)}>
              {t('signin_devices_sign_out')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <p aria-live="polite">{message}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</details>

<style>
  summary {
    min-height: 44px;
    padding-block: 0.6rem;
    cursor: pointer;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-block: 0.4rem;
  }
  li small {
    display: block;
  }
  .state {
    color: var(--color-muted);
  }
  button {
    min-height: 44px;
  }
  .error {
    color: var(--color-error);
  }
</style>
