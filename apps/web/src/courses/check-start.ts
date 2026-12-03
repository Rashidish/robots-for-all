// Starts a course check (TPD-1) where a page has [data-course-check], loaded on demand.
import { mount } from 'svelte';
import CourseCheck from '../components/CourseCheck.svelte';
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
