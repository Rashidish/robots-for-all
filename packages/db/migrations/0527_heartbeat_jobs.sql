-- Scheduled jobs' heartbeats (RS-25): any job may report, not only the three from 0197 and 0198,
-- so a new scheduled job (the funders register's weekly read, FR-b2c1, and later the open designs
-- finder's run, OD-b3) needs no change here. Capacity says how long each may go quiet.
-- Public class (telemetry, docs/split-classes.json).

alter table public.telemetry_heartbeats drop constraint telemetry_heartbeats_job_check;
alter table public.telemetry_heartbeats
  add constraint telemetry_heartbeats_job_check
  check (job ~ '^[a-z]+(_[a-z]+)*$' and char_length(job) <= 40);
