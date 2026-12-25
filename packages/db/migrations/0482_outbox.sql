-- The Outbox OB-a1 (docs/specs/outbox.md OB-1 to OB-4, OB-6, OB-7; private): one back-office list
-- of every email the platform drafts to an adult (designer notes, permission requests, proposals,
-- event follow-ups), where a person reviews, edits, sends or discards each one.
--   * Nothing is sent automatically (OB-2): only ob_send queues an email, it needs a signed-in
--     person with the send role for the kind and an explicit confirmation, and no job, schedule or
--     switch calls it. The notify service sends only what a person queued (ob_mail_due).
--   * Sent from the platform (OB-3): from the address the owner chose for the kind, on our own
--     domain; plain text, with no tracking pixels or tracked or redirecting links (ob_tracking).
--     Sending stays off (ob_settings.sending_on) until the owner has set up the domain's sender
--     checks; a daily limit keeps the domain's reputation.
--   * Adults only (OB-4): never a learner's guardian's address; the address is kept only on its
--     item and deleted with it (discarding clears it; deleting the register entry, call or event
--     deletes the item).
--   * Claims check (OB-6): every AI-drafted email passes the growth engine's check (GE-5) when it is
--     saved and again when it is sent; proposals and event follow-ups never mention open designs.
--   * Roles (OB-7): who may send each kind is set by the owner (owners by default).
-- Replies and unmatched mail (OB-5, OB-5a, OB-5b) are OB-a2.

-- --- Kinds, senders and roles (OB-3, OB-7) ----------------------------------------------------

create table public.ob_kinds (
  kind text primary key check (kind ~ '^[a-z_]{3,40}$'),
  label text not null check (char_length(label) between 2 and 60),
  -- The address it is sent from, on our own domain; nothing is sent while it is unset.
  from_address text check (from_address is null
    or from_address ~* '^[a-z0-9._+-]+@robotsforall\.org\.za$'),
  from_name text not null default 'Robots For All'
    check (char_length(from_name) between 2 and 60 and from_name !~ '[\r\n"<>]'),
  send_roles public.admin_role[] not null default array['owner']::public.admin_role[],
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.ob_kinds enable row level security;
revoke all on public.ob_kinds from public, anon, authenticated;

insert into public.ob_kinds (kind, label) values
  ('designer_note', 'Designer note'),
  ('permission_request', 'Permission request'),
  ('proposal', 'Proposal'),
  ('event_followup', 'Event follow-up');

create table public.ob_settings (
  id boolean primary key default true check (id),
  -- Off until the owner has set up the sending domain (SPF, DKIM, DMARC).
  sending_on boolean not null default false,
  daily_limit int not null default 20 check (daily_limit between 1 and 200),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.ob_settings default values;
alter table public.ob_settings enable row level security;
revoke all on public.ob_settings from public, anon, authenticated;

/** May the caller send this kind (OB-7)? A super admin has every role. */
create function public.ob_can_send(p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.ob_kinds k, unnest(k.send_roles) r
                  where k.kind = p_kind and public.has_role(r))
$$;
revoke all on function public.ob_can_send(text) from public, anon, authenticated;

/** May the caller see this kind: those who send it, and the growth writers for their kinds. */
create function public.ob_can_see(p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.ob_can_send(p_kind)
    or (p_kind = 'proposal' and public.ge_can('proposal'))
    or (p_kind = 'event_followup' and public.ge_can('event_followup'))
$$;
revoke all on function public.ob_can_see(text) from public, anon, authenticated;

create function public.ob_require_see(p_kind text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.ob_can_see(p_kind) then
    raise exception 'the Outbox for this kind needs its send role or the writer''s role'
      using errcode = '42501';
  end if;
end
$$;
revoke all on function public.ob_require_see(text) from public, anon, authenticated;

-- --- Items (OB-1) ------------------------------------------------------------------------------

create table public.ob_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null references public.ob_kinds (kind),
  -- An adult's business or public contact (OB-4); cleared when the item is discarded.
  recipient_email text check (recipient_email is null or (char_length(recipient_email) <= 254
    and recipient_email ~* '^[^\s@<>()",;:\\\[\]]+@[a-z0-9.-]+\.[a-z]{2,}$')),
  recipient_name text check (recipient_name is null
    or (char_length(recipient_name) between 1 and 120 and recipient_name !~ '[\r\n<>]')),
  subject text not null check (char_length(subject) between 2 and 200 and subject !~ '[\r\n]'),
  body text not null check (char_length(body) between 1 and 30000),
  -- What it is about; deleting that deletes the item and its address with it (OB-4).
  about_org uuid references public.fr_organisations (id) on delete cascade,
  about_call uuid references public.fr_opportunities (id) on delete cascade,
  about_event uuid references public.competitions (id) on delete cascade,
  -- An open design's id (designer notes, OD-19), once the library exists.
  about_design text check (about_design is null or about_design ~ '^[a-z0-9-]{2,80}$'),
  -- Who or what drafted it: a person, the platform (a template) or AI ("AI draft").
  drafted_by text not null default 'person' check (drafted_by in ('person', 'platform', 'ai')),
  ge_draft_id uuid references public.ge_drafts (id) on delete set null,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'queued', 'sent',
    'discarded')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The person who pressed Send and confirmed (OB-2); the sender in the audit log (OB-3).
  sent_by uuid references auth.users (id) on delete set null,
  queued_at timestamptz,
  sent_at timestamptz,
  check (status = 'discarded' or recipient_email is not null),
  check (status not in ('queued', 'sent') or queued_at is not null),
  check ((status = 'sent') = (sent_at is not null))
);
create index ob_items_status on public.ob_items (status, created_at);
alter table public.ob_items enable row level security;
revoke all on public.ob_items from public, anon, authenticated;

/**
 * Why a body can't be sent (OB-3), or null: no HTML images or links (plain text only), no links
 * with tracking parameters, and no redirecting links (a link inside a link, or a link shortener).
 */
create function public.ob_tracking(p_text text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  u text;
begin
  if coalesce(p_text, '') ~* '<\s*(img|a|iframe|script|link)\M|\msrc\s*=' then
    return 'plain text only: no images, HTML links or embedded content';
  end if;
  for u in select m[1] from regexp_matches(coalesce(p_text, ''), '(https?://[^\s<>"]+)', 'gi') m
  loop
    if u ~* '[?&#](utm_[a-z]+|mc_cid|mc_eid|fbclid|gclid|msclkid|_hsenc|_hsmi|mkt_tok|trk|ref)='
    then
      return format('a link with tracking in it: %s', u);
    end if;
    if u ~* '^https?://[^/]+/.*(https?(:|%3a)(//|%2f%2f))' or u ~* '^https?://(www\.)?(bit\.ly|t\.co|tinyurl\.com|ow\.ly|lnkd\.in|buff\.ly|goo\.gl|rebrand\.ly|is\.gd|cutt\.ly)/'
    then
      return format('a redirecting link: give the page''s own address instead of %s', u);
    end if;
  end loop;
  return null;
end
$$;

/** Is this address an account that is a learner's guardian (OB-4)? */
create function public.ob_is_guardian(p_email text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u join public.learner_guardians g on g.user_id = u.id
                  where lower(u.email::text) = lower(btrim(p_email)))
$$;
revoke all on function public.ob_is_guardian(text) from public, anon, authenticated;

/**
 * The flags on an item's text (OB-6): the growth engine's claims check on an AI draft, and any
 * mention of open designs in a proposal or event follow-up.
 */
create function public.ob_check(p_kind text, p_body text, p_ai boolean, p_org uuid,
  p_sources jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_flags jsonb := '[]'::jsonb;
begin
  if p_ai then
    v_flags := public.ge_check(p_body, p_org, public.ge_source_texts(p_sources));
  end if;
  if p_kind in ('proposal', 'event_followup') and coalesce(p_body, '') ~* 'open[ -]?designs?' then
    v_flags := v_flags || jsonb_build_object('kind', 'open_designs', 'text',
      'open designs are never mentioned in proposals or marketing emails: take it out');
  end if;
  return v_flags;
end
$$;
revoke all on function public.ob_check(text, text, boolean, uuid, jsonb)
  from public, anon, authenticated;

create function public.ob_check_recipient(p_email text, p_name text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_email is null or btrim(p_email) !~* '^[^\s@<>()",;:\\\[\]]+@[a-z0-9.-]+\.[a-z]{2,}$'
     or char_length(btrim(p_email)) > 254 then
    raise exception 'give the recipient''s email address' using errcode = '22023';
  end if;
  if public.ob_is_guardian(p_email) then
    raise exception 'the Outbox writes to adults'' business or public addresses, never a learner''s parent'
      using errcode = '22023';
  end if;
  if p_name is not null and p_name ~ '[\r\n<>]' then
    raise exception 'the recipient''s name is one line' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.ob_check_recipient(text, text) from public, anon, authenticated;

/**
 * A draft the platform writes itself (a template; or AI with p_ai), e.g. a designer note (OD-19).
 * Internal only: it always lands as a draft for a person; it can never send.
 */
create function public.ob_platform_draft(
  p_kind text, p_email text, p_name text, p_subject text, p_body text, p_ai boolean,
  p_about jsonb, p_sources jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_about jsonb := coalesce(p_about, '{}'::jsonb);
  v_sources jsonb := coalesce(p_sources, '[]'::jsonb);
begin
  perform public.ob_check_recipient(p_email, p_name);
  insert into public.ob_items (kind, recipient_email, recipient_name, subject, body, about_org,
    about_call, about_event, about_design, drafted_by, sources, flags)
  values (p_kind, btrim(p_email), nullif(btrim(p_name), ''), btrim(p_subject), p_body,
    (v_about ->> 'org')::uuid, (v_about ->> 'call')::uuid, (v_about ->> 'event')::uuid,
    v_about ->> 'design', case when p_ai then 'ai' else 'platform' end, v_sources,
    public.ob_check(p_kind, p_body, coalesce(p_ai, false), (v_about ->> 'org')::uuid,
      v_sources))
  returning id into v_id;
  perform public.write_audit('outbox.drafted', 'ob_item:' || v_id, null,
    jsonb_build_object('kind', p_kind, 'by', case when p_ai then 'ai' else 'platform' end), null);
  return v_id;
end
$$;
revoke all on function public.ob_platform_draft(text, text, text, text, text, boolean, jsonb,
  jsonb) from public, anon, authenticated;

/**
 * An approved growth engine draft (a proposal, letter or event follow-up) into the Outbox, to the
 * address a person gives. It keeps its "AI draft" origin, so the claims check runs again at send.
 */
create function public.ob_from_draft(p_draft uuid, p_email text, p_name text, p_subject text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.ge_drafts;
  v_kind text;
  v_id uuid;
  v_event uuid;
begin
  select * into d from public.ge_drafts x where x.id = p_draft;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(d.kind);
  v_kind := case d.kind when 'proposal' then 'proposal' when 'letter' then 'proposal'
                        when 'event_followup' then 'event_followup' end;
  if v_kind is null then
    raise exception 'only proposals, letters and event follow-ups are emailed from the Outbox'
      using errcode = '22023';
  end if;
  if d.status <> 'approved' then
    raise exception 'a person approves a draft before it goes to the Outbox' using errcode = '22023';
  end if;
  perform public.ob_check_recipient(p_email, p_name);
  -- The event a follow-up is about (GE-b adds the link; read it when it is there).
  v_event := (to_jsonb(d) ->> 'competition_id')::uuid;
  insert into public.ob_items (kind, recipient_email, recipient_name, subject, body, about_org,
    about_event, drafted_by, ge_draft_id, sources, flags, created_by)
  values (v_kind, btrim(p_email), nullif(btrim(p_name), ''),
    coalesce(nullif(btrim(p_subject), ''), d.title), d.body, d.organisation_id, v_event,
    case when d.ai then 'ai' else 'person' end, d.id, d.sources,
    public.ob_check(v_kind, d.body, d.ai, d.organisation_id, d.sources), auth.uid())
  returning id into v_id;
  perform public.write_audit('outbox.from_draft', 'ob_item:' || v_id, null,
    jsonb_build_object('kind', v_kind, 'draft', d.id, 'ai', d.ai), null);
  return v_id;
end
$$;
revoke all on function public.ob_from_draft(uuid, text, text, text) from public, anon;
grant execute on function public.ob_from_draft(uuid, text, text, text) to authenticated;

/** A person writes an email into the Outbox themselves (any kind they send). */
create function public.ob_create(p_kind text, p_email text, p_name text, p_subject text,
  p_body text, p_about jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_about jsonb := coalesce(p_about, '{}'::jsonb);
begin
  if not public.ob_can_send(p_kind) then
    raise exception 'writing this kind needs its send role' using errcode = '42501';
  end if;
  perform public.ob_check_recipient(p_email, p_name);
  insert into public.ob_items (kind, recipient_email, recipient_name, subject, body, about_org,
    about_call, about_event, about_design, flags, created_by)
  values (p_kind, btrim(p_email), nullif(btrim(p_name), ''), btrim(p_subject), p_body,
    (v_about ->> 'org')::uuid, (v_about ->> 'call')::uuid, (v_about ->> 'event')::uuid,
    v_about ->> 'design', public.ob_check(p_kind, p_body, false, (v_about ->> 'org')::uuid,
      '[]'::jsonb), auth.uid())
  returning id into v_id;
  perform public.write_audit('outbox.created', 'ob_item:' || v_id, null,
    jsonb_build_object('kind', p_kind), null);
  return v_id;
end
$$;
revoke all on function public.ob_create(text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.ob_create(text, text, text, text, text, jsonb) to authenticated;

create function public.ob_json(i public.ob_items) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'kind', i.kind,
    'kind_label', (select k.label from public.ob_kinds k where k.kind = i.kind),
    'recipient_email', i.recipient_email, 'recipient_name', i.recipient_name,
    'subject', i.subject, 'body', i.body,
    'about', case
      when i.about_call is not null then jsonb_build_object('type', 'call', 'id', i.about_call,
        'label', (select o.title from public.fr_opportunities o where o.id = i.about_call))
      when i.about_event is not null then jsonb_build_object('type', 'event', 'id', i.about_event,
        'label', (select c.name from public.competitions c where c.id = i.about_event))
      when i.about_org is not null then jsonb_build_object('type', 'organisation',
        'id', i.about_org,
        'label', (select o.name from public.fr_organisations o where o.id = i.about_org))
      when i.about_design is not null then jsonb_build_object('type', 'design',
        'id', i.about_design, 'label', i.about_design)
    end,
    'drafted_by', i.drafted_by, 'label', case when i.drafted_by = 'ai' then 'AI draft' end,
    'ge_draft_id', i.ge_draft_id, 'flags', i.flags, 'status', i.status,
    'created_at', i.created_at, 'updated_at', i.updated_at, 'queued_at', i.queued_at,
    'sent_at', i.sent_at,
    'sent_by', (select u.email::text from auth.users u where u.id = i.sent_by),
    'can_send', public.ob_can_send(i.kind))
$$;
revoke all on function public.ob_json(public.ob_items) from public, anon, authenticated;

/** The Outbox (OB-1): filtered by kind and status, the oldest first; only kinds the caller sees. */
create function public.ob_list(p_kind text, p_status text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.ob_kinds k where public.ob_can_see(k.kind)) then
    raise exception 'the Outbox needs a send role or the writer''s role' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(public.ob_json(i) - 'body' order by i.created_at, i.id)
    from public.ob_items i
   where public.ob_can_see(i.kind)
     and (p_kind is null or i.kind = p_kind)
     and (p_status is null or i.status = p_status)), '[]'::jsonb);
end
$$;
revoke all on function public.ob_list(text, text) from public, anon;
grant execute on function public.ob_list(text, text) to authenticated;

create function public.ob_item(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  i public.ob_items;
begin
  select * into i from public.ob_items x where x.id = p_id;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  perform public.ob_require_see(i.kind);
  return public.ob_json(i);
end
$$;
revoke all on function public.ob_item(uuid) from public, anon;
grant execute on function public.ob_item(uuid) to authenticated;

/** A person edits a draft (OB-2): the checks run again. */
create function public.ob_edit(p_id uuid, p_email text, p_name text, p_subject text,
  p_body text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.ob_items;
begin
  select * into i from public.ob_items x where x.id = p_id for update;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  if not public.ob_can_send(i.kind) then
    raise exception 'editing this kind needs its send role' using errcode = '42501';
  end if;
  if i.status <> 'draft' then
    raise exception 'only a draft can be edited' using errcode = '22023';
  end if;
  perform public.ob_check_recipient(p_email, p_name);
  update public.ob_items x set recipient_email = btrim(p_email),
    recipient_name = nullif(btrim(p_name), ''), subject = btrim(p_subject), body = p_body,
    flags = public.ob_check(i.kind, p_body, i.drafted_by = 'ai', i.about_org, i.sources),
    updated_at = now()
   where x.id = p_id;
  perform public.write_audit('outbox.edited', 'ob_item:' || p_id, null, null, null);
end
$$;
revoke all on function public.ob_edit(uuid, text, text, text, text) from public, anon;
grant execute on function public.ob_edit(uuid, text, text, text, text) to authenticated;

/**
 * A person sends (OB-2, OB-3): only with p_confirmed (the page asks once), the send role, sending
 * switched on, a sender address for the kind, under the daily limit, a plain body without
 * tracking, and no flags (checked again now). Queues it for the notify service; audited with the
 * sender. This is the only way an email leaves the Outbox.
 */
create function public.ob_send(p_id uuid, p_confirmed boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.ob_items;
  s public.ob_settings;
  v_from text;
  v_why text;
  v_flags jsonb;
begin
  if auth.uid() is null then
    raise exception 'a person sends each email' using errcode = '42501';
  end if;
  select * into i from public.ob_items x where x.id = p_id for update;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  if not public.ob_can_send(i.kind) then
    raise exception 'sending this kind needs its send role' using errcode = '42501';
  end if;
  if not coalesce(p_confirmed, false) then
    raise exception 'confirm the send first' using errcode = '22023';
  end if;
  if i.status <> 'draft' then
    raise exception 'this email is already %', i.status using errcode = '22023';
  end if;
  select * into s from public.ob_settings;
  if not s.sending_on then
    raise exception 'sending is off until the owner has set up the sending domain'
      using errcode = '22023';
  end if;
  select k.from_address into v_from from public.ob_kinds k where k.kind = i.kind;
  if v_from is null then
    raise exception 'the owner chooses the address this kind is sent from first'
      using errcode = '22023';
  end if;
  if (select count(*) from public.ob_items x
       where x.queued_at > now() - interval '24 hours') >= s.daily_limit then
    raise exception 'the daily sending limit (%) is reached: send it tomorrow', s.daily_limit
      using errcode = '22023';
  end if;
  v_why := public.ob_tracking(i.subject || E'\n' || i.body);
  if v_why is not null then
    raise exception '%', v_why using errcode = '22023';
  end if;
  perform public.ob_check_recipient(i.recipient_email, i.recipient_name);
  v_flags := public.ob_check(i.kind, i.body, i.drafted_by = 'ai', i.about_org, i.sources);
  update public.ob_items x set flags = v_flags where x.id = p_id;
  if jsonb_array_length(v_flags) > 0 then
    raise exception 'the claims check flagged this email: edit it first' using errcode = '22023';
  end if;
  update public.ob_items x set status = 'queued', sent_by = auth.uid(), queued_at = now(),
    updated_at = now() where x.id = p_id;
  perform public.write_audit('outbox.sent', 'ob_item:' || p_id, null,
    jsonb_build_object('kind', i.kind, 'from', v_from, 'drafted_by', i.drafted_by), null);
end
$$;
revoke all on function public.ob_send(uuid, boolean) from public, anon;
grant execute on function public.ob_send(uuid, boolean) to authenticated;

/** Takes a queued email back to a draft before the notify service sends it. */
create function public.ob_unqueue(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.ob_items;
begin
  select * into i from public.ob_items x where x.id = p_id for update;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  if not public.ob_can_send(i.kind) then
    raise exception 'this needs the kind''s send role' using errcode = '42501';
  end if;
  if i.status <> 'queued' then
    raise exception 'only an email waiting to go can be taken back' using errcode = '22023';
  end if;
  update public.ob_items x set status = 'draft', sent_by = null, queued_at = null,
    updated_at = now() where x.id = p_id;
  perform public.write_audit('outbox.taken_back', 'ob_item:' || p_id, null, null, null);
end
$$;
revoke all on function public.ob_unqueue(uuid) from public, anon;
grant execute on function public.ob_unqueue(uuid) to authenticated;

/** A person discards a draft: the address goes with it (OB-4). */
create function public.ob_discard(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.ob_items;
begin
  select * into i from public.ob_items x where x.id = p_id for update;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  if not public.ob_can_send(i.kind) then
    raise exception 'discarding this kind needs its send role' using errcode = '42501';
  end if;
  if i.status <> 'draft' then
    raise exception 'only a draft can be discarded' using errcode = '22023';
  end if;
  update public.ob_items x set status = 'discarded', recipient_email = null,
    recipient_name = null, updated_at = now() where x.id = p_id;
  perform public.write_audit('outbox.discarded', 'ob_item:' || p_id, null,
    jsonb_build_object('kind', i.kind), null);
end
$$;
revoke all on function public.ob_discard(uuid) from public, anon;
grant execute on function public.ob_discard(uuid) to authenticated;

-- --- Owner settings (OB-3, OB-7) ---------------------------------------------------------------

create function public.ob_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets the Outbox up' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sending_on', (select s.sending_on from public.ob_settings s),
    'daily_limit', (select s.daily_limit from public.ob_settings s),
    'kinds', (select jsonb_agg(jsonb_build_object('kind', k.kind, 'label', k.label,
        'from_address', k.from_address, 'from_name', k.from_name, 'send_roles', k.send_roles)
        order by k.kind) from public.ob_kinds k));
end
$$;
revoke all on function public.ob_settings_read() from public, anon;
grant execute on function public.ob_settings_read() to authenticated;

create function public.ob_settings_set(p_sending_on boolean, p_daily_limit int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets the Outbox up' using errcode = '42501';
  end if;
  update public.ob_settings s set sending_on = p_sending_on, daily_limit = p_daily_limit,
    updated_by = auth.uid(), updated_at = now();
  perform public.write_audit('outbox.settings', 'ob_settings', null,
    jsonb_build_object('sending_on', p_sending_on, 'daily_limit', p_daily_limit), null);
end
$$;
revoke all on function public.ob_settings_set(boolean, int) from public, anon;
grant execute on function public.ob_settings_set(boolean, int) to authenticated;

create function public.ob_kind_set(p_kind text, p_from text, p_from_name text,
  p_roles public.admin_role[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets the Outbox up' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_roles), 0) = 0 then
    raise exception 'at least one role sends each kind' using errcode = '22023';
  end if;
  update public.ob_kinds k set from_address = nullif(lower(btrim(p_from)), ''),
    from_name = coalesce(nullif(btrim(p_from_name), ''), 'Robots For All'),
    send_roles = p_roles, updated_by = auth.uid(), updated_at = now()
   where k.kind = p_kind;
  if not found then
    raise exception 'no such kind' using errcode = 'P0002';
  end if;
  perform public.write_audit('outbox.kind', 'ob_kind:' || p_kind, null,
    jsonb_build_object('from', p_from, 'roles', p_roles), null);
end
$$;
revoke all on function public.ob_kind_set(text, text, text, public.admin_role[])
  from public, anon;
grant execute on function public.ob_kind_set(text, text, text, public.admin_role[])
  to authenticated;

-- --- The notify service (OB-3) -----------------------------------------------------------------

/**
 * The emails a person sent, waiting to go: only queued items (a person pressed Send), only while
 * sending is on, from the kind's address. Service role only.
 */
create function public.ob_mail_due()
returns table (id uuid, recipient text, from_address text, from_name text, subject text,
  body text)
language sql stable security definer
set search_path = ''
as $$
  select i.id, i.recipient_email, k.from_address, k.from_name, i.subject, i.body
    from public.ob_items i join public.ob_kinds k on k.kind = i.kind
   where i.status = 'queued' and i.sent_by is not null and i.queued_at is not null
     and k.from_address is not null and i.recipient_email is not null
     and (select s.sending_on from public.ob_settings s)
   order by i.queued_at
   limit 25
$$;
revoke all on function public.ob_mail_due() from public, anon, authenticated;
grant execute on function public.ob_mail_due() to service_role;

/** The notify service reports an email sent. Service role only. */
create function public.ob_mail_sent(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.ob_items set status = 'sent', sent_at = now(), updated_at = now()
   where id = p_id and status = 'queued';
  if found then
    perform public.write_audit('outbox.delivered', 'ob_item:' || p_id, null, null, null);
  end if;
end
$$;
revoke all on function public.ob_mail_sent(uuid) from public, anon, authenticated;
grant execute on function public.ob_mail_sent(uuid) to service_role;
