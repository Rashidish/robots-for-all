// The small icons in the revamp kit's markup (docs/design/revamp/reference.html), with the kit's
// paths and stroke widths. Drawn by RevampIcon.astro in the current text colour (the kit's
// stroke="#3B2E05" and fill="#fff" become currentColor with that colour set in CSS).
export interface RevampIconDef {
  /** 'stroke': lines; 'fill': solid shapes. */
  mode: 'stroke' | 'fill';
  width?: number;
  /** The kit's viewBox when it is not 0 0 24 24. */
  viewBox?: string;
  inner: string;
}

export const REVAMP_ICONS = {
  // The gold arrow tile's arrow, the gold buttons' arrow (stroke-width 2.5).
  arrow: { mode: 'stroke', width: 2.5, inner: '<path d="M5 12h14M13 6l6 6-6 6"/>' },
  // The video's pause, and play once paused.
  pause: {
    mode: 'fill',
    inner:
      '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
  },
  play: {
    mode: 'fill',
    inner: '<path d="M7 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 7 5.5z"/>'
  },
  search: {
    mode: 'stroke',
    width: 2,
    inner: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'
  },
  // The four explainers (stroke-width 1.8).
  phone: {
    mode: 'stroke',
    width: 1.8,
    inner: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'
  },
  offline: {
    mode: 'stroke',
    width: 1.8,
    inner:
      '<path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.5 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 3.4-2M16 11a10 10 0 0 1 3 1.9M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>'
  },
  data: { mode: 'stroke', width: 1.8, inner: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>' },
  caps: {
    mode: 'stroke',
    width: 1.8,
    inner: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M9 12l2 2 4-4"/>'
  },
  // The doors.
  learner: {
    mode: 'stroke',
    width: 1.8,
    inner: '<circle cx="12" cy="6" r="3"/><path d="M6 21v-5a6 6 0 0 1 12 0v5"/>'
  },
  // The staircase's gold line along the tops of the bars (drawn in with pathLength).
  'stairs-line': {
    mode: 'stroke',
    width: 2.5,
    viewBox: '0 0 350 226',
    inner:
      '<path d="M0.0 183 L65.2 183 L68.2 183 L68.2 157 L136.4 157 L139.4 157 L139.4 131 L207.6 131 L210.6 131 L210.6 105 L278.8 105 L281.8 105 L281.8 79 L350.0 79" pathLength="1"/>'
  },
  // The staircase's star.
  star: {
    mode: 'fill',
    inner: '<path d="M12 2l2.9 6.6 7.1.7-5.4 4.8 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.3l7.1-.7z"/>'
  }
} satisfies Record<string, RevampIconDef>;

export type RevampIconName = keyof typeof REVAMP_ICONS;
