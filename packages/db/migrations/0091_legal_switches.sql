-- Legal switches (owner rule, 2026-12-06; CLAUDE.md §7): anything that waits for the lawyer is
-- built behind a switch the back office manages. Each switch starts off. It can be switched on
-- only once the owner has recorded that the lawyer signed off the item in
-- docs/legal/lawyer-review.md it names, and it can always be switched off. Every change goes in
-- the audit log. The server checks the switch, so switching off stops the feature even for pages
-- already open. "Owner" includes super admins, who hold every role (migration 0001).

create table public.legal_switches (
  key text primary key check (key ~ '^[a-z][a-z_]{2,39}$'),
  /** What the switch opens, for the back office. */
  about text not null check (char_length(about) between 10 and 300),
  /** The row in docs/legal/lawyer-review.md it waits for. */
  review_ref text not null check (char_length(review_ref) between 2 and 80),
  is_on boolean not null default false,
  lawyer_signed_off_at timestamptz,
  lawyer_signed_off_by uuid references auth.users (id) on delete set null,
  lawyer_note text check (char_length(lawyer_note) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (not is_on or lawyer_signed_off_at is not null)
);
alter table public.legal_switches enable row level security;
revoke all on public.legal_switches from public, anon, authenticated;

insert into public.legal_switches (key, about, review_ref) values
  ('named_records',
   'Formal assessment: learners'' full names (and admission numbers) printed on the record sheet and the SA-SAMS capture sheet by the certificate service (assessment ASM-6b).',
   'Names on formal records (assessment §4.6)');

/** Is a legal switch on? False for an unknown key. Read by the database and the services. */
create function public.legal_switch_on(p_key text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select is_on from public.legal_switches where key = p_key), false)
$$;
revoke all on function public.legal_switch_on(text) from public;
grant execute on function public.legal_switch_on(text) to anon, authenticated, service_role;

/** Every legal switch, as the back office shows it (owners and super admins). */
create function public.legal_switches_view()
returns table (key text, about text, review_ref text, is_on boolean, updated_at timestamptz,
  lawyer_signed_off_at timestamptz, lawyer_note text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner or super admin sees the legal switches' using errcode = '42501';
  end if;
  return query select s.key, s.about, s.review_ref, s.is_on, s.updated_at,
      s.lawyer_signed_off_at, s.lawyer_note
    from public.legal_switches s order by s.key;
end
$$;
revoke all on function public.legal_switches_view() from public, anon;
grant execute on function public.legal_switches_view() to authenticated;

/**
 * The owner records the lawyer's sign-off for a switch, or withdraws it with null. Withdrawing it
 * also switches the feature off.
 */
create function public.record_legal_signoff(p_key text, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before public.legal_switches;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner records the lawyer''s sign-off' using errcode = '42501';
  end if;
  select * into v_before from public.legal_switches where key = p_key for update;
  if v_before.key is null then raise exception 'no such switch' using errcode = '22023'; end if;
  if p_note is not null and char_length(btrim(p_note)) < 10 then
    raise exception 'say what the lawyer signed off, and when (at least 10 characters)'
      using errcode = '22023';
  end if;
  update public.legal_switches
     set lawyer_signed_off_at = case when p_note is null then null else now() end,
         lawyer_signed_off_by = case when p_note is null then null else auth.uid() end,
         lawyer_note = nullif(btrim(p_note), ''),
         is_on = case when p_note is null then false else is_on end,
         updated_at = now(), updated_by = auth.uid()
   where key = p_key;
  perform public.write_audit('legal.signoff', 'legal_switches:' || p_key,
    jsonb_build_object('signed_off', v_before.lawyer_signed_off_at is not null, 'on', v_before.is_on),
    jsonb_build_object('signed_off', p_note is not null, 'note', p_note), null);
end
$$;
revoke all on function public.record_legal_signoff(text, text) from public, anon;
grant execute on function public.record_legal_signoff(text, text) to authenticated;

/** The owner switches a feature on (only after the lawyer's sign-off) or off (always). */
create function public.set_legal_switch(p_key text, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before public.legal_switches;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner changes a legal switch' using errcode = '42501';
  end if;
  select * into v_before from public.legal_switches where key = p_key for update;
  if v_before.key is null then raise exception 'no such switch' using errcode = '22023'; end if;
  if p_on and v_before.lawyer_signed_off_at is null then
    raise exception 'record the lawyer''s sign-off first' using errcode = '22023';
  end if;
  update public.legal_switches set is_on = p_on, updated_at = now(), updated_by = auth.uid()
   where key = p_key;
  perform public.write_audit('legal.switch', 'legal_switches:' || p_key,
    jsonb_build_object('on', v_before.is_on), jsonb_build_object('on', p_on), null);
end
$$;
revoke all on function public.set_legal_switch(text, boolean) from public, anon;
grant execute on function public.set_legal_switch(text, boolean) to authenticated;
