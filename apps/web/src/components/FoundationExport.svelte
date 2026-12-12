<script lang="ts">
  // The foundation's export and data terms (foundations FO-36, FO-37), for its admin. One zip with
  // its lessons in our lesson format (translations and pictures too), its programmes and its
  // monthly reports, at any time, also after the agreement ends; each export is in the audit log.
  // No learner's data is in it. Above it, who is responsible for learners' data under POPIA, as
  // recorded from the data-processing agreement.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import {
    type ExportLesson,
    type ExportPicture,
    type ExportTranslation,
    exportFiles
  } from '../account/foundation-export';
  import { zip } from '../account/zip';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    foundation: string;
  }
  let { client, labels, org, foundation }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

  interface Terms {
    dpa_signed_on: string | null;
    dpa_version: string | null;
    responsible_party: string | null;
  }
  let terms = $state<Terms | null>(null);
  let busy = $state(false);
  let message = $state('');
  let done = $state('');

  const errorText = (err: unknown) =>
    err instanceof AccountError && err.status < 500 && err.message
      ? err.message
      : t('account_error');

  onMount(async () => {
    try {
      const [l] = await client.select<Terms>(
        'foundation_licences',
        'dpa_signed_on,dpa_version,responsible_party',
        `organisation_id=eq.${org}`
      );
      terms = l ?? null;
    } catch {
      terms = null;
    }
  });

  const termsText = $derived(
    terms?.responsible_party
      ? fill(
          t(
            terms.responsible_party === 'foundation'
              ? 'foundation_data_foundation'
              : 'foundation_data_robots_for_all'
          ),
          {
            name: foundation,
            version: terms.dpa_version ?? '',
            date: terms.dpa_signed_on ?? ''
          }
        )
      : t('foundation_data_none')
  );

  async function run() {
    busy = true;
    message = '';
    done = '';
    try {
      const lessons = await client.select<ExportLesson>(
        'foundation_lessons',
        'id,title,status,front,body,ai_generated',
        `organisation_id=eq.${org}&order=title`
      );
      const ids = lessons.map((l) => l.id).join(',');
      const translations = ids
        ? await client.select<ExportTranslation>(
            'foundation_lesson_translations',
            'lesson_id,lang,words,body,status,ai_generated,translated_from',
            `lesson_id=in.(${ids})&order=lang`
          )
        : [];
      const pictures: ExportPicture[] = [];
      const missing: { lesson: string; name: string }[] = [];
      for (const l of lessons) {
        const names = [...l.body.matchAll(/\]\(picture:([a-z0-9-]+\.(?:webp|jpg))\)/g)].map(
          (m) => m[1] ?? ''
        );
        if (!names.length) continue;
        let links: { name: string; url: string }[] = [];
        try {
          links = await client.lessonPictures(l.id);
        } catch {
          links = [];
        }
        for (const name of names) {
          const link = links.find((p) => p.name === name);
          const res = link ? await fetch(link.url).catch(() => null) : null;
          if (res?.ok)
            pictures.push({ lesson: l.id, name, bytes: new Uint8Array(await res.arrayBuffer()) });
          else missing.push({ lesson: l.id, name });
        }
      }
      const programmes = await client.select<{
        id: string;
        name: string;
        grade_band: string;
        pacing: string;
        length: number;
      }>(
        'foundation_programmes',
        'id,name,grade_band,pacing,length',
        `organisation_id=eq.${org}&order=name`
      );
      const pids = programmes.map((p) => p.id).join(',');
      const planned = pids
        ? await client.select<{
            programme_id: string;
            position: number;
            lesson_id: string;
            slot: number | null;
            note: string | null;
          }>(
            'foundation_programme_lessons',
            'programme_id,position,lesson_id,slot,note',
            `programme_id=in.(${pids})&order=position`
          )
        : [];
      const given = pids
        ? await client.select<{
            programme_id: string;
            centre_id: string | null;
            class_id: string | null;
          }>(
            'foundation_programme_assignments',
            'programme_id,centre_id,class_id',
            `programme_id=in.(${pids})`
          )
        : [];
      const centres = await client.select<{ id: string; name: string }>(
        'foundation_centres',
        'id,name',
        `organisation_id=eq.${org}`
      );
      const centreName = (id: string | null) => centres.find((c) => c.id === id)?.name ?? '';
      const reports =
        (await client.rpc<{ month: string; report: unknown }[] | null>(
          'my_foundation_monthly_reports',
          { p_org: org }
        )) ?? [];
      await client.rpc('record_foundation_export', {
        p_org: org,
        p_lessons: lessons.length,
        p_programmes: programmes.length,
        p_reports: reports.length
      });
      const made = new Date();
      const files = exportFiles({
        foundation,
        made,
        lessons,
        translations,
        pictures,
        missing,
        programmes: programmes.map((p) => ({
          name: p.name,
          grade_band: p.grade_band,
          pacing: p.pacing,
          length: p.length,
          lessons: planned
            .filter((x) => x.programme_id === p.id)
            .map((x) => ({
              position: x.position,
              lesson: x.lesson_id,
              slot: x.slot,
              note: x.note
            })),
          centres: given
            .filter((g) => g.programme_id === p.id && g.centre_id)
            .map((g) => centreName(g.centre_id)),
          classes: given.filter((g) => g.programme_id === p.id && g.class_id).length
        })),
        reports,
        readme: fill(t('foundation_export_readme'), {
          name: foundation,
          date: made.toISOString().slice(0, 10)
        })
      });
      const bytes = zip(files, made);
      saveFile(
        new Blob([bytes.slice()], { type: 'application/zip' }),
        `foundation-export-${made.toISOString().slice(0, 10)}.zip`
      );
      done = fill(t('foundation_export_done'), {
        lessons: String(lessons.length),
        programmes: String(programmes.length),
        reports: String(reports.length)
      });
      if (missing.length)
        done += ` ${fill(t('foundation_export_missing'), { n: String(missing.length) })}`;
    } catch (err) {
      message = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<section aria-labelledby="fo-export" class="fexport" id="export">
  <h2 id="fo-export">{t('foundation_export')}</h2>
  <h3>{t('foundation_data')}</h3>
  <p>{termsText}</p>
  <p>{t('foundation_export_about')}</p>
  <button type="button" class="button" onclick={run} disabled={busy}>
    {busy ? t('foundation_export_busy') : t('foundation_export_run')}
  </button>
  {#if done}<p role="status">{done}</p>{/if}
  {#if message}<p role="alert">{message}</p>{/if}
</section>

<style>
  .fexport button {
    min-height: 44px;
    max-width: 100%;
  }
</style>
