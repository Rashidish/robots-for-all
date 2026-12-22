// Competitions CPT-6 (spec §4.5): labels for a competition's statistics in the back office
// (competition_statistics, migration 0059). The database counts and hides small groups (null).

export const STAT_LABELS: Record<string, { title: string; rows: Record<string, string> }> = {
  participation: {
    title: 'Who took part',
    rows: {
      learners: 'Learners',
      adults: 'Adults entering in their own name',
      teams: 'Teams',
      classes: 'Classes',
      schools: 'Schools and clubs',
      teachers: 'Teachers who entered teams',
      first_time: 'First competition',
      returning: 'Came back from an earlier competition'
    }
  },
  activity: {
    title: 'Activity',
    rows: {
      attempts: 'Simulator attempts',
      finished: 'Attempts that finished',
      runs: 'Robot runs judged',
      runs_finished: 'Robot runs that finished',
      offline: 'Sent after being offline',
      first_entry_hours: 'Hours from opening to the first entry'
    }
  },
  judging: {
    title: 'Judging',
    rows: {
      judges: 'Judges and volunteers',
      scores: 'Scores saved',
      appeals: 'Appeals',
      upheld: 'Appeals upheld',
      results_hours: 'Hours from closing to confirmed results'
    }
  },
  views: {
    title: 'Views (anonymous)',
    rows: {
      competition: 'Competition link',
      leaderboard: 'Leaderboard',
      results: 'Results',
      signed_in: 'By someone signed in',
      follow: 'Follow page openings'
    }
  },
  outcomes: {
    title: 'Afterwards',
    rows: {
      certificates: 'Certificates printed',
      learning_after: 'Learners who started a new lesson within 60 days'
    }
  }
};

/** A number as shown: a hidden group as "fewer than 10", nothing yet as a dash. */
export const statValue = (v: number | null | undefined, minGroup: number): string =>
  v === undefined ? '–' : v === null ? `fewer than ${minGroup}` : String(v);
