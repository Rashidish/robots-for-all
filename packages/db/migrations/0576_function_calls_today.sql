-- Access tiers AP-a3b3 (ADR-0032, owner 2026-12-31: built on the free plan, with the day's figure
-- and an alert at 80%): the library check is a Pages Function, and Cloudflare's free plan allows
-- 100,000 Workers and Pages Function calls a day for the whole account, counted from midnight UTC.
-- The telemetry job (apps/notify/src/cloudflare.ts) records the calls since midnight every five
-- minutes; at 80% the owners get the usual warning, at 100% the critical alert (Function calls
-- past the limit fail, so the library pages stop opening). The alert clears when the count starts
-- again at midnight UTC. Owners can change the quota on Capacity (for Workers Paid: 10 million a
-- month, so about 330,000 a day). Counts only, nothing about a person.

insert into public.telemetry_metrics (id, source, unit, about, quota) values
  ('cloudflare.function_calls', 'cloudflare', 'count',
   'Workers and Pages Function calls since midnight UTC (free plan: 100,000 a day)', 100000);
