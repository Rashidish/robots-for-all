import { describe, expect, it } from 'vitest';
import { checkPrimm } from '../../../web/src/lessons/schema';
import {
  draftBranch,
  lessonFromProject,
  lessonIdProblem,
  projectIdFrom,
  type PublicProject,
  suggestId,
  waitingDrafts
} from './project-lesson';

const project: PublicProject = {
  id: 'a'.repeat(32),
  title: 'Nodding "giraffe": crank',
  description: 'A giraffe whose neck nods when you turn the handle.\nMade from a cereal box.',
  difficulty: 2,
  phase: 1,
  grades: [0, 4, 5],
  machines: ['crank', 'bushing'],
  electronics: [],
  parts: [
    { part: 'cardboard-thin', qty: 2 },
    { part: 'wooden-skewer', qty: 1 },
    { part: 'not-in-catalogue', qty: 3 }
  ],
  safety_notes: ['An adult cuts the skewer point off'],
  adult_help: true,
  credit_name: 'Zola',
  credit_org: 'Sizwe Primary',
  steps: [{ body: '## Cut out <b>the</b> neck' }, { body: 'Push the [skewer](x) through' }]
};
const names = { part_cardboard_thin_name: 'Thin cardboard (A4)' };
const catalogue = [
  { id: 'cardboard-thin', zar: [0, 5] as [number, number] },
  { id: 'wooden-skewer', zar: [1, 2] as [number, number] }
];

describe('lesson draft from a project (PL-10)', () => {
  const text = lessonFromProject(project, 'p1-crank-02', names, catalogue);
  const front = text.split('\n---\n')[0] ?? '';
  const body = text.slice(text.indexOf('\n---\n') + 5);

  it('is a draft with the five PRIMM steps and no AI flag', () => {
    expect(front).toContain('\nstatus: draft');
    expect(front).toContain('\nai_generated: false');
    expect(front).toContain('\nreviewed_by: null');
    expect(front).toContain('\nbuild_tested_by: null');
    expect(checkPrimm(body, 1)).toEqual([]);
  });

  it('takes the project’s facts and quotes its words safely', () => {
    expect(front).toContain('title: "Nodding \\"giraffe\\": crank"');
    expect(front).toContain('\ngrades: [4, 5]');
    expect(front).toContain('\nmechanism: crank');
    expect(front).toContain('\nmachines: [crank, bushing]');
    expect(front).toContain('\nduration_minutes: 60');
    // The top of each catalogue range: 2 × R5 + 1 × R2; unknown parts are left out.
    expect(front).toContain('\ncost_estimate_zar: 12');
    expect(front).toContain('{ item: "Thin cardboard (A4)", qty: 2, part: cardboard-thin }');
    expect(front).toContain('{ item: "wooden skewer", qty: 1, part: wooden-skewer }');
    expect(front).not.toContain('not-in-catalogue');
    expect(front).toContain('adult_help: true');
    expect(front).toContain('- "An adult cuts the skewer point off"');
  });

  it('marks what a person writes and keeps the assessment form', () => {
    expect(front).toMatch(/history: "To write: /);
    const checks = front.split('assessment:\n')[1]?.split('\nprerequisites')[0] ?? '';
    expect(checks.split('\n')).toHaveLength(3);
    for (const line of checks.split('\n')) expect(line).toMatch(/^ {2}- "I can /);
  });

  it('lists the maker’s steps without headings, HTML or links', () => {
    expect(body).toContain('2. Push the \\[skewer\\](x) through');
    expect(body).not.toMatch(/<b>|\n## Cut/);
    expect(body).toContain('1. Cut out &lt;b&gt;the&lt;/b&gt; neck');
    expect(body).toContain('A giraffe whose neck nods when you turn the handle. Made from');
  });

  it('credits the maker in the Teacher notes', () => {
    const notes = body.split('## Teacher notes')[1] ?? '';
    expect(notes).toContain('by Zola (Sizwe Primary)');
    expect(notes).toContain(`/projects/${'a'.repeat(32)}/`);
    // Community projects stay open (owner, 2026-12-13): the lesson keeps their licence.
    expect(notes).toContain('stays under CC BY-SA 4.0');
  });

  it('fills in placeholders when the project has no parts or safety notes', () => {
    const bare = lessonFromProject(
      { ...project, parts: [], safety_notes: [], grades: [0], credit_org: null },
      'p1-crank-02',
      names,
      catalogue
    );
    expect(bare).toContain('{ item: "To write: the parts", qty: 1 }');
    expect(bare).toContain('- "To write: at least one safety note"');
    expect(bare).toContain('\ngrades: [4]');
    expect(bare).toContain('\ncost_estimate_zar: 0');
    expect(bare).toContain('by Zola: /projects/');
  });
});

describe('lesson ids', () => {
  const taken = new Set(['p1-crank-01']);
  it('checks the form, the phase and that the id is free', () => {
    expect(lessonIdProblem('p1-crank-02', 1, taken)).toBeNull();
    expect(lessonIdProblem('p1-crank-01', 1, taken)).toMatch(/already exists/);
    expect(lessonIdProblem('p2-crank-02', 1, taken)).toMatch(/phase 1/);
    expect(lessonIdProblem('crank', 1, taken)).toMatch(/look like/);
    expect(lessonIdProblem('j-crank-01', 0, taken)).toMatch(/Junior/);
  });
  it('suggests the first free id', () => {
    expect(suggestId(project, taken)).toBe('p1-crank-02');
    expect(suggestId({ ...project, machines: [], electronics: ['led'] }, taken)).toBe('p1-led-01');
  });
  it('finds drafts waiting in pull requests', () => {
    const branch = draftBranch('p1-crank-02', new Date('2026-12-10T08:09:10Z'));
    expect(branch).toBe('admin/project-lesson-p1-crank-02-20261210-080910');
    expect(waitingDrafts([branch, 'admin/lesson-p1-cam-01-20261210-080910'])).toEqual(
      new Set(['p1-crank-02'])
    );
  });
  it('reads a project id from a link', () => {
    expect(projectIdFrom(` https://robotsforall.org.za/projects/${'B'.repeat(32)}/ `)).toBe(
      'b'.repeat(32)
    );
    expect(projectIdFrom('nothing')).toBeNull();
  });
});
