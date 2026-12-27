-- EMAIL-CERT (owner, 2026-12-27; docs/deploy.md §7): the certificate service's emails (parents'
-- enrolment confirmations and reminders, the dormancy and deletion warnings, badge notices and the
-- weekly privacy notice) go through the messaging service's mailbox, so one place holds the SMTP
-- password and the hourly limit. The certificate service seals each email (address, subject and
-- words) with MAIL_QUEUE_KEY, a secret only it and the messaging service hold, and adds it here;
-- the messaging service opens and sends it on its next run and deletes it once the mailbox host
-- accepted it. The database never holds a parent's address or an enrolment link it can read.
-- An email not sent in 14 days is deleted (the enrolment link it carries has expired by then).
-- Service role only: no person reads, adds or deletes a row.
-- Public class (the certificate and messaging services, docs/split-classes.json).

create table public.service_mail_queue (
  id uuid primary key default gen_random_uuid(),
  sealed bytea not null check (octet_length(sealed) between 29 and 65536),
  queued_at timestamptz not null default now()
);
alter table public.service_mail_queue enable row level security;
revoke all on public.service_mail_queue from public, anon, authenticated;
create index service_mail_queue_queued on public.service_mail_queue (queued_at);

/** The certificate service adds one sealed email; refused while 5,000 are already waiting. */
create function public.service_mail_add(p_sealed bytea) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select count(*) from public.service_mail_queue) >= 5000 then
    raise exception 'too many emails waiting';
  end if;
  insert into public.service_mail_queue (sealed) values (p_sealed) returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.service_mail_add(bytea) from public, anon, authenticated;
grant execute on function public.service_mail_add(bytea) to service_role;

/** The messaging service's next emails, oldest first; anything older than 14 days is deleted. */
create function public.service_mail_due(p_limit integer default 25)
returns table (id uuid, sealed bytea)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.service_mail_queue q where q.queued_at < now() - interval '14 days';
  return query
    select q.id, q.sealed from public.service_mail_queue q
    order by q.queued_at, q.id
    limit greatest(1, least(coalesce(p_limit, 25), 100));
end
$$;
revoke all on function public.service_mail_due(integer) from public, anon, authenticated;
grant execute on function public.service_mail_due(integer) to service_role;

/** Sent (or never readable): deleted. */
create function public.service_mail_sent(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  delete from public.service_mail_queue q where q.id = p_id;
$$;
revoke all on function public.service_mail_sent(uuid) from public, anon, authenticated;
grant execute on function public.service_mail_sent(uuid) to service_role;
