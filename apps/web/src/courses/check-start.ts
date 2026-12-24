// Starts a course check (TPD-1) where a page has [data-course-check], and the end of a course
// (TPD-2: practice task, certificate, SACE number) where it has [data-course-finish]; loaded on
// demand.
import { mount } from 'svelte';
import CourseCheck from '../components/CourseCheck.svelte';
import CourseFinish from '../components/CourseFinish.svelte';
import TrainingRecord from '../components/TrainingRecord.svelte';
import type { Question } from './schema';

export function start(target: HTMLElement): void {
  const d = target.dataset;
  const props = {
    labels: JSON.parse(d['labels'] ?? '{}') as Record<string, string>,
    course: d['course'] ?? '',
    module: d['module'] || null,
    questions: JSON.parse(d['questions'] ?? '[]') as Question[],
    count: Number(d['count'] ?? '0'),
    next: d['next'] ?? '',
    nextLabel: d['nextLabel'] ?? ''
  };
  target.replaceChildren();
  mount(CourseCheck, { target, props });
}

export function startFinish(target: HTMLElement): void {
  const d = target.dataset;
  const props = {
    labels: JSON.parse(d['labels'] ?? '{}') as Record<string, string>,
    course: d['course'] ?? '',
    modules: JSON.parse(d['modules'] ?? '[]') as string[],
    practice: d['practice'] ?? '',
    language: d['language'] ?? 'en',
    certificates: d['certificates'] !== 'off',
    sacePoints: d['sace'] !== 'off'
  };
  target.replaceChildren();
  mount(CourseFinish, { target, props });
}

export function startRecord(target: HTMLElement): void {
  const d = target.dataset;
  const props = {
    labels: JSON.parse(d['labels'] ?? '{}') as Record<string, string>,
    courses: JSON.parse(d['courses'] ?? '{}') as Record<string, string>,
    modules: JSON.parse(d['modules'] ?? '{}') as Record<string, string>
  };
  target.replaceChildren();
  mount(TrainingRecord, { target, props });
}
