-- The Outbox OB-a1 and OB-a2a (docs/specs/outbox.md OB-1 to OB-5, OB-5b, OB-6, OB-7; private): one
-- back-office list of every email the platform drafts to an adult (designer notes, permission
-- requests, proposals, event follow-ups), which only a person sends.
--   * Items (OB-1): kind, recipient, subject, body, what it is about (a register entry, a funding
--     call, an event, an open design), who or what drafted it (the platform, AI, a person) and its
--     status: draft, queued (a person pressed Send), sent, discarded. Oldest drafts first.
--   * A person decides (OB-2): only ob_send queues an item, it needs a send role for the kind and
--     the recipient's address typed back as the confirmation, and nothing else (no rule, schedule
--     or switch) ever queues one. The messaging service sends only what is queued.
--   * Sent from the platform (OB-3): through apps/notify, from the address the owner chose for the
--     kind (on robotsforall.org.za), plain text, with no tracking pixels or tracked links (refused
--     here and again in the Worker). The audit log names who pressed Send and when it went.
--   * Adults only (OB-4): never to an address of a parent or guardian on the platform; addresses
--     are kept only with their item, and a discarded item is deleted after 30 days.
--   * Claims check (OB-6): every AI-drafted email passes the growth engine's check (GE-5) before it
--     can be sent; proposals and event follow-ups never mention open designs.
--   * Roles (OB-7): who may send each kind is set by the owner (owners by default).
--   * Sending switch: off until the owner has set up the sending domain (SPF, DKIM, DMARC).
--   * Replies and unmatched mail (OB-5, OB-5b; OB-a2a, below): each item's own reply token in its
--     Reply-To files a reply against it; mail answering nothing is Unmatched, for a person to
--     attach or archive. The staff inbox alerts (OB-5a) wait for the planning chat.

-- --- Kinds and their senders (OB-3, OB-7) ------------------------------------------------------

create table public.ob_kinds (
  kind text primary key check (kind ~ '^[a-z_]{3,30}$'),
  label text not null check (char_length(label) between 3 and 60),
  -- The address it is sent from, chosen by the owner; nothing of this kind goes until it is set.
  from_address text check (from_address is null or
    (from_address ~* '^[a-z0-9._-]+@robotsforall\.org\.za$' and char_length(from_address) <= 80)),
  from_name text not null default 'Robots For All' check (char_length(from_name) between 2 and 60),
  send_roles public.admin_role[] not null default '{owner}',
  daily_limit int not null default 20 check (daily_limit between 1 and 200),
  -- Proposals and marketing emails never mention open designs (OB-6).
  marketing boolean not null default false,
  sort int not null default 0
);
alter table public.ob_kinds enable row level security;
revoke all on public.ob_kinds from public, anon, authenticated;
insert into public.ob_kinds (kind, label, marketing, sort) values
  ('designer_note', 'Designer note', false, 1),
  ('permission_request', 'Permission request', false, 2),
  ('proposal', 'Proposal', true, 3),
  ('event_followup', 'Event follow-up', true, 4);

create table public.ob_settings (
  one boolean primary key default true check (one),
  sending_on boolean not null default false,
  -- The domain replies go to (Email Routing to the notify Worker), e.g. alerts.robotsforall.org.za.
  reply_domain text check (reply_domain is null or
    (reply_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.robotsforall\.org\.za$')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.ob_settings enable row level security;
revoke all on public.ob_settings from public, anon, authenticated;
insert into public.ob_settings (one) values (true);

-- --- Items (OB-1) ------------------------------------------------------------------------------

create table public.ob_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null references public.ob_kinds (kind),
  recipient text not null check (recipient ~* '^[a-z0-9._%+''-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    and char_length(recipient) <= 120),
  recipient_name text not null default '' check (char_length(recipient_name) <= 120),
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null check (char_length(body) between 1 and 30000),
  about_type text not null default 'none'
    check (about_type in ('organisation', 'opportunity', 'event', 'open_design', 'none')),
  about_id uuid,
  about_label text not null default '' check (char_length(about_label) <= 200),
  drafted_by text not null check (drafted_by in ('platform', 'ai', 'person')),
  draft_id uuid references public.ge_drafts (id) on delete set null,
  -- The organisation it is written to, which the claims check lets it name.
  organisation_id uuid references public.fr_organisations (id) on delete set null,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'queued', 'sent', 'discarded')),
  reply_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_by uuid references auth.users (id) on delete set null,
  sent_by uuid references auth.users (id) on delete set null,
  queued_at timestamptz,
  sent_at timestamptz,
  provider_id text check (char_length(provider_id) <= 120),
  discarded_by uuid references auth.users (id) on delete set null,
  discarded_at timestamptz,
  check ((status in ('queued', 'sent')) = (queued_at is not null)),
  check ((status = 'sent') = (sent_at is not null)),
  check ((status = 'discarded') = (discarded_at is not null))
);
create index ob_items_status on public.ob_items (status, created_at);
create unique index ob_items_one_per_draft on public.ob_items (draft_id, lower(recipient))
  where draft_id is not null and status <> 'discarded';
alter table public.ob_items enable row level security;
revoke all on public.ob_items from public, anon, authenticated;

-- --- Who may do what (OB-7) --------------------------------------------------------------------

/** May the caller send (and edit or discard) this kind: owners, or a role the owner chose. */
create function public.ob_can_send(p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('owner') or exists (
    select 1 from public.ob_kinds k, unnest(k.send_roles) r
     where k.kind = p_kind and public.has_role(r))
$$;
revoke all on function public.ob_can_send(text) from public, anon;

/** Who reads the Outbox: owners, fundraising, communications and anyone with a send role. */
create function public.ob_can_read() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('owner') or public.has_role('fundraising')
    or public.has_role('communications')
    or exists (select 1 from public.ob_kinds k where public.ob_can_send(k.kind))
$$;
revoke all on function public.ob_can_read() from public, anon;

create function public.ob_require_read() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.ob_can_read() then
    raise exception 'the Outbox needs the owner, fundraising or communications role'
      using errcode = '42501';
  end if;
end
$$;
revoke all on function public.ob_require_read() from public, anon;

-- --- Checks (OB-3, OB-4, OB-6) -----------------------------------------------------------------

/** Not an address of a parent or guardian on the platform (OB-4): these kinds are for adults' work. */
create function public.ob_recipient_ok(p_email text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not exists (
    select 1 from auth.users u join public.learner_guardians g on g.user_id = u.id
     where lower(u.email) = lower(btrim(coalesce(p_email, ''))))
$$;
revoke all on function public.ob_recipient_ok(text) from public, anon, authenticated;

/**
 * Tracking in a body (OB-3): an image or any HTML, a link with tracking parameters (utm_, click
 * ids, mailing-list ids) or one that redirects elsewhere (a url=, redirect= or similar parameter, or
 * a link shortener). Returns one flag per kind found.
 */
create function public.ob_tracking_flags(p_body text) returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  v_flags jsonb := '[]'::jsonb;
  v text := coalesce(p_body, '');
begin
  if v ~* '<\s*(img|a|html|body|div|table|iframe|link|script)\M' then
    v_flags := v_flags || jsonb_build_object('kind', 'tracking', 'text',
      'HTML or an image in the text: the Outbox sends plain text only');
  end if;
  if v ~* 'https?://[^\s]*[?&](utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|trk|ref_id)=' then
    v_flags := v_flags || jsonb_build_object('kind', 'tracking', 'text',
      'A link with tracking parameters: take them out');
  end if;
  if v ~* 'https?://[^\s]*[?&](url|redirect|redirect_uri|redir|goto|target|dest|destination|next|link|u|q)=https?'
     or v ~* 'https?://(www\.)?(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|buff\.ly|is\.gd|lnkd\.in|rebrand\.ly|cutt\.ly|shorturl\.at|tiny\.cc|rb\.gy)(/|\M)'
     or v ~* 'https?://[^\s/]*(click|track|links?)\.[^\s/]+/' then
    v_flags := v_flags || jsonb_build_object('kind', 'tracking', 'text',
      'A link that redirects or is tracked: link to the page itself');
  end if;
  return v_flags;
end
$$;
revoke all on function public.ob_tracking_flags(text) from public, anon, authenticated;

/** The flags for an item: tracking, open designs in a marketing email, and AI's claims check. */
create function public.ob_flags(p_kind text, p_body text, p_ai boolean, p_org uuid,
                                p_sources jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_flags jsonb := public.ob_tracking_flags(p_body);
begin
  if (select k.marketing from public.ob_kinds k where k.kind = p_kind)
     and coalesce(p_body, '') ~* 'open[- ]?designs?' then
    v_flags := v_flags || jsonb_build_object('kind', 'open_designs', 'text',
      'Proposals and marketing emails never mention open designs: take it out');
  end if;
  if coalesce(p_ai, false) then
    v_flags := v_flags || public.ge_check(p_body, p_org, public.ge_source_texts(p_sources));
  end if;
  return v_flags;
end
$$;
revoke all on function public.ob_flags(text, text, boolean, uuid, jsonb)
  from public, anon, authenticated;

-- --- Adding items (the platform drafts) --------------------------------------------------------

/**
 * One drafted email into the Outbox, as a draft (never queued). For the platform's own features
 * (they call it from their own checked functions) and the service. Refuses a parent's address.
 */
create function public.ob_item_add(
  p_kind text, p_recipient text, p_recipient_name text, p_subject text, p_body text,
  p_about_type text, p_about_id uuid, p_about_label text, p_drafted_by text, p_draft uuid,
  p_org uuid, p_sources jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_to text := lower(btrim(coalesce(p_recipient, '')));
  v_sources jsonb := coalesce(p_sources, '[]'::jsonb);
begin
  if not public.ob_recipient_ok(v_to) then
    raise exception 'the Outbox writes to adults'' business contacts, never to a parent'
      using errcode = '22023';
  end if;
  insert into public.ob_items (kind, recipient, recipient_name, subject, body, about_type,
    about_id, about_label, drafted_by, draft_id, organisation_id, sources, flags)
  values (p_kind, v_to, btrim(coalesce(p_recipient_name, '')), btrim(p_subject), p_body,
    coalesce(p_about_type, 'none'), p_about_id, left(btrim(coalesce(p_about_label, '')), 200),
    p_drafted_by, p_draft, p_org, v_sources,
    public.ob_flags(p_kind, p_body, p_drafted_by = 'ai', p_org, v_sources))
  returning id into v_id;
  perform public.write_audit('outbox.drafted', 'ob_item:' || v_id, null,
    jsonb_build_object('kind', p_kind, 'drafted_by', p_drafted_by), null);
  return v_id;
end
$$;
revoke all on function public.ob_item_add(text, text, text, text, text, text, uuid, text, text,
  uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ob_item_add(text, text, text, text, text, text, uuid, text, text,
  uuid, uuid, jsonb) to service_role;

/**
 * An approved proposal, letter or event follow-up from the growth engine (GE-4) into the Outbox,
 * to the address a person gives. The draft keeps its "AI draft" origin; the Outbox runs the claims
 * check again before it can be sent.
 */
create function public.ob_from_draft(p_draft uuid, p_recipient text, p_recipient_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.ge_drafts;
  v_kind text;
  v_event uuid;
  v_about text := 'none';
  v_about_id uuid;
  v_label text := '';
begin
  select * into d from public.ge_drafts g where g.id = p_draft;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(d.kind);
  if d.status <> 'approved' then
    raise exception 'a person approves a draft before it goes to the Outbox' using errcode = '22023';
  end if;
  v_kind := case when d.kind in ('proposal', 'letter') then 'proposal'
                 when d.kind = 'event_followup' then 'event_followup' end;
  if v_kind is null then
    raise exception 'only proposals, letters and event follow-ups are emailed'
      using errcode = '22023';
  end if;
  -- The event a follow-up is about (growth engine GE-b), when the draft has one.
  v_event := nullif(to_jsonb(d) ->> 'competition_id', '')::uuid;
  if v_event is not null then
    v_about := 'event';
    v_about_id := v_event;
    v_label := coalesce((select c.name from public.competitions c where c.id = v_event), '');
  elsif d.organisation_id is not null then
    v_about := 'organisation';
    v_about_id := d.organisation_id;
    v_label := coalesce((select o.name from public.fr_organisations o
                          where o.id = d.organisation_id), '');
  end if;
  return public.ob_item_add(v_kind, p_recipient, p_recipient_name, d.title, d.body, v_about,
    v_about_id, v_label, case when d.ai then 'ai' else 'platform' end, d.id, d.organisation_id,
    d.sources);
end
$$;
revoke all on function public.ob_from_draft(uuid, text, text) from public, anon;
grant execute on function public.ob_from_draft(uuid, text, text) to authenticated;

-- --- Reading (OB-1) ----------------------------------------------------------------------------

create function public.ob_item_json(i public.ob_items) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'kind', i.kind,
    'kind_label', (select k.label from public.ob_kinds k where k.kind = i.kind),
    'recipient', i.recipient, 'recipient_name', i.recipient_name, 'subject', i.subject,
    'body', i.body, 'about_type', i.about_type, 'about_id', i.about_id,
    'about_label', i.about_label, 'drafted_by', i.drafted_by,
    'label', case when i.drafted_by = 'ai' and i.status = 'draft' then 'AI draft' end,
    'draft_id', i.draft_id, 'flags', i.flags, 'status', i.status, 'created_at', i.created_at,
    'updated_at', i.updated_at, 'queued_at', i.queued_at, 'sent_at', i.sent_at,
    'discarded_at', i.discarded_at, 'can_send', public.ob_can_send(i.kind),
    'sent_by', (select u.email from auth.users u where u.id = i.sent_by))
$$;
revoke all on function public.ob_item_json(public.ob_items) from public, anon, authenticated;

/** The Outbox: filtered by kind and status (null for all); drafts first, oldest first. */
create function public.ob_list(p_kind text, p_status text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ob_require_read();
  return coalesce((select jsonb_agg((public.ob_item_json(i) - 'body') || jsonb_build_object(
        'replies', (select count(*) from public.ob_messages m where m.item_id = i.id))
      order by (i.status = 'draft') desc, (i.status = 'queued') desc,
        case when i.status = 'draft' then i.created_at end asc,
        coalesce(i.sent_at, i.discarded_at, i.queued_at) desc)
    from public.ob_items i
   where (p_kind is null or i.kind = p_kind) and (p_status is null or i.status = p_status)),
    '[]'::jsonb);
end
$$;
revoke all on function public.ob_list(text, text) from public, anon;
grant execute on function public.ob_list(text, text) to authenticated;


-- --- A person decides (OB-2) -------------------------------------------------------------------

/** The item for a change by the caller: their send role for its kind, and still a draft. */
create function public.ob_item_for_change(p_id uuid) returns public.ob_items
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ob_items;
begin
  select * into v from public.ob_items i where i.id = p_id for update;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  if not public.ob_can_send(v.kind) then
    raise exception 'your role can''t send this kind of email' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'this email is no longer a draft' using errcode = '22023';
  end if;
  return v;
end
$$;
revoke all on function public.ob_item_for_change(uuid) from public, anon, authenticated;

/** A person edits a draft: checked again. An AI draft keeps its origin. */
create function public.ob_item_save(p_id uuid, p_recipient text, p_recipient_name text,
                                    p_subject text, p_body text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ob_items := public.ob_item_for_change(p_id);
  v_to text := lower(btrim(coalesce(p_recipient, '')));
begin
  if not public.ob_recipient_ok(v_to) then
    raise exception 'the Outbox writes to adults'' business contacts, never to a parent'
      using errcode = '22023';
  end if;
  update public.ob_items i set recipient = v_to,
    recipient_name = btrim(coalesce(p_recipient_name, '')), subject = btrim(p_subject),
    body = p_body, flags = public.ob_flags(v.kind, p_body, v.drafted_by = 'ai',
      v.organisation_id, v.sources), edited_by = auth.uid(), updated_at = now()
   where i.id = p_id;
  perform public.write_audit('outbox.edited', 'ob_item:' || p_id, null, null, null);
end
$$;
revoke all on function public.ob_item_save(uuid, text, text, text, text) from public, anon;
grant execute on function public.ob_item_save(uuid, text, text, text, text) to authenticated;

/** A person discards a draft; it is deleted, address and all, after 30 days (OB-4). */
create function public.ob_discard(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ob_item_for_change(p_id);
  update public.ob_items i set status = 'discarded', discarded_by = auth.uid(),
    discarded_at = now(), updated_at = now() where i.id = p_id;
  perform public.write_audit('outbox.discarded', 'ob_item:' || p_id, null, null, null);
end
$$;
revoke all on function public.ob_discard(uuid) from public, anon;
grant execute on function public.ob_discard(uuid) to authenticated;

/**
 * A person presses Send and confirms by typing back the recipient's address (OB-2). The only way
 * an item is queued. Refused while sending is switched off, the kind has no sending address, the
 * checks flag anything, the address is a parent's or the kind's daily limit is reached. The audit
 * log names the sender (OB-3).
 */
create function public.ob_send(p_id uuid, p_confirm text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ob_items := public.ob_item_for_change(p_id);
  k public.ob_kinds;
  v_flags jsonb;
begin
  if lower(btrim(coalesce(p_confirm, ''))) <> v.recipient then
    raise exception 'type the recipient''s address to confirm' using errcode = '22023';
  end if;
  if not coalesce((select s.sending_on from public.ob_settings s), false) then
    raise exception 'sending is switched off until the owner sets up the sending domain'
      using errcode = '22023';
  end if;
  select * into k from public.ob_kinds where kind = v.kind;
  if k.from_address is null then
    raise exception 'the owner hasn''t chosen the address this kind is sent from'
      using errcode = '22023';
  end if;
  if not public.ob_recipient_ok(v.recipient) then
    raise exception 'the Outbox writes to adults'' business contacts, never to a parent'
      using errcode = '22023';
  end if;
  -- Checked again now: the claims list, facts or permissions may have changed since the save.
  v_flags := public.ob_flags(v.kind, v.body, v.drafted_by = 'ai', v.organisation_id, v.sources);
  update public.ob_items i set flags = v_flags where i.id = p_id;
  if jsonb_array_length(v_flags) > 0 then
    raise exception 'the checks flagged this email: edit it first' using errcode = '22023';
  end if;
  if (select count(*) from public.ob_items i where i.kind = v.kind
        and i.queued_at > now() - interval '1 day') >= k.daily_limit then
    raise exception 'this kind''s daily limit is reached: send it tomorrow' using errcode = '22023';
  end if;
  update public.ob_items i set status = 'queued', sent_by = auth.uid(), queued_at = now(),
    updated_at = now() where i.id = p_id;
  perform public.write_audit('outbox.send', 'ob_item:' || p_id, null,
    jsonb_build_object('kind', v.kind, 'to_domain', split_part(v.recipient, '@', 2),
      'drafted_by', v.drafted_by), null);
end
$$;
revoke all on function public.ob_send(uuid, text) from public, anon;
grant execute on function public.ob_send(uuid, text) to authenticated;

-- --- The owner's settings (OB-3, OB-7) ---------------------------------------------------------

create function public.ob_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ob_require_read();
  return jsonb_build_object(
    'sending_on', (select s.sending_on from public.ob_settings s),
    'reply_domain', (select s.reply_domain from public.ob_settings s),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'label', k.label,
        'from_address', k.from_address, 'from_name', k.from_name, 'send_roles', k.send_roles,
        'daily_limit', k.daily_limit, 'can_send', public.ob_can_send(k.kind)) order by k.sort)
      from public.ob_kinds k), '[]'::jsonb));
end
$$;
revoke all on function public.ob_settings_read() from public, anon;
grant execute on function public.ob_settings_read() to authenticated;

create function public.ob_require_owner() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner changes the Outbox''s settings' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.ob_require_owner() from public, anon, authenticated;

/** The owner switches sending on (once the domain's sender checks are set up) or off. */
create function public.ob_sending_set(p_on boolean, p_reply_domain text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ob_require_owner();
  update public.ob_settings s set sending_on = coalesce(p_on, false),
    reply_domain = nullif(lower(btrim(coalesce(p_reply_domain, ''))), ''), updated_at = now(),
    updated_by = auth.uid();
  perform public.write_audit('outbox.sending', 'ob_settings', null,
    jsonb_build_object('on', coalesce(p_on, false), 'reply_domain', p_reply_domain), null);
end
$$;
revoke all on function public.ob_sending_set(boolean, text) from public, anon;
grant execute on function public.ob_sending_set(boolean, text) to authenticated;

/** The owner sets a kind's sending address, name, daily limit and send roles (OB-7). */
create function public.ob_kind_set(p_kind text, p_from_address text, p_from_name text,
                                   p_daily_limit int, p_roles public.admin_role[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ob_require_owner();
  update public.ob_kinds k set
    from_address = nullif(lower(btrim(coalesce(p_from_address, ''))), ''),
    from_name = coalesce(nullif(btrim(coalesce(p_from_name, '')), ''), 'Robots For All'),
    daily_limit = coalesce(p_daily_limit, k.daily_limit),
    send_roles = (select coalesce(array_agg(distinct r), '{}')
                    from unnest(coalesce(p_roles, '{}'::public.admin_role[]) || '{owner}') r)
   where k.kind = p_kind;
  if not found then
    raise exception 'no such kind' using errcode = 'P0002';
  end if;
  perform public.write_audit('outbox.kind', 'ob_kind:' || p_kind, null,
    jsonb_build_object('from', p_from_address, 'limit', p_daily_limit, 'roles', p_roles), null);
end
$$;
revoke all on function public.ob_kind_set(text, text, text, int, public.admin_role[])
  from public, anon;
grant execute on function public.ob_kind_set(text, text, text, int, public.admin_role[])
  to authenticated;

-- --- The messaging service (OB-3) --------------------------------------------------------------

/**
 * The emails a person sent, for the notify Worker's run: only queued items, only while sending is
 * on. Also deletes items discarded more than 30 days ago. Service only.
 */
create function public.ob_mail_due() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.ob_settings;
begin
  delete from public.ob_items i
   where i.status = 'discarded' and i.discarded_at < now() - interval '30 days';
  select * into s from public.ob_settings;
  if not coalesce(s.sending_on, false) then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'to', i.recipient,
      'subject', i.subject, 'text', i.body, 'from', k.from_address, 'from_name', k.from_name,
      'reply_to', case when s.reply_domain is not null
        then 'outbox+' || i.reply_token || '@' || s.reply_domain end) order by i.queued_at)
    from public.ob_items i join public.ob_kinds k on k.kind = i.kind
   where i.status = 'queued' and k.from_address is not null
     and jsonb_array_length(public.ob_tracking_flags(i.body)) = 0), '[]'::jsonb);
end
$$;
revoke all on function public.ob_mail_due() from public, anon, authenticated;
grant execute on function public.ob_mail_due() to service_role;

/** One queued email went: sent, with the server's id; the audit names who pressed Send. */
create function public.ob_mail_sent(p_id uuid, p_provider_id text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ob_items;
begin
  update public.ob_items i set status = 'sent', sent_at = now(),
    provider_id = left(p_provider_id, 120), updated_at = now()
   where i.id = p_id and i.status = 'queued' returning * into v;
  if found then
    perform public.write_audit('outbox.sent', 'ob_item:' || p_id, null,
      jsonb_build_object('kind', v.kind, 'sent_by', v.sent_by, 'queued_at', v.queued_at), null);
  end if;
end
$$;
revoke all on function public.ob_mail_sent(uuid, text) from public, anon, authenticated;
grant execute on function public.ob_mail_sent(uuid, text) to service_role;

-- --- Replies and unmatched mail (OB-5, OB-5b; OB-a2a) -------------------------------------------
-- Each sent email's Reply-To is outbox+<its token>@<the reply domain>, which Email Routing hands to
-- the notify Worker. A reply that passed DKIM and SPF is kept as plain text against its item and
-- shown in the item's thread. Mail to the outbox address that answers no sent email is Unmatched:
-- a person attaches it to an item or archives it, and archived unmatched mail is deleted after 90
-- days. The alerts in the staff inbox (OB-5a) wait for the planning chat (docs/next.md).

create table public.ob_messages (
  id uuid primary key default gen_random_uuid(),
  -- The email it answers; null while unmatched.
  item_id uuid references public.ob_items (id) on delete cascade,
  from_address text not null check (from_address ~* '^[^@\s<>]+@[a-z0-9.-]+\.[a-z]{2,}$'
    and char_length(from_address) <= 200),
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null check (char_length(body) <= 100000),
  received_at timestamptz not null default now(),
  attached_by uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  archived_by uuid references auth.users (id) on delete set null
);
create index ob_messages_item on public.ob_messages (item_id, received_at);
create index ob_messages_unmatched on public.ob_messages (received_at) where item_id is null;
alter table public.ob_messages enable row level security;
revoke all on public.ob_messages from public, anon, authenticated;

/** At most this many unmatched mails are kept a day, so a flood can't fill the Outbox. */
create function public.ob_unmatched_daily_cap() returns int
language sql immutable
set search_path = ''
as $$ select 100 $$;

/**
 * One mail to the outbox address, from the notify Worker (already checked there: size, DKIM and
 * SPF, plain text only). Filed against the sent email whose token it carries, else Unmatched.
 * Service only. Returns 'filed', 'unmatched' or 'not kept' (over the day's cap).
 */
create function public.ob_reply_receive(p_token text, p_from text, p_subject text, p_body text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item uuid;
  v_from text := lower(btrim(coalesce(p_from, '')));
  v_subject text := left(btrim(regexp_replace(coalesce(p_subject, ''),
    '[[:cntrl:][:space:]]+', ' ', 'g')), 200);
begin
  delete from public.ob_messages m
   where m.item_id is null and m.archived_at < now() - interval '90 days';
  if v_subject = '' then v_subject := '(no subject)'; end if;
  select i.id into v_item from public.ob_items i
   where p_token ~ '^[0-9a-f]{32}$' and i.reply_token = p_token
     and i.status in ('queued', 'sent');
  if v_item is null and (select count(*) from public.ob_messages m where m.item_id is null
        and m.received_at > now() - interval '1 day') >= public.ob_unmatched_daily_cap() then
    return 'not kept';
  end if;
  insert into public.ob_messages (item_id, from_address, subject, body)
    values (v_item, v_from, v_subject, left(coalesce(p_body, ''), 100000));
  if v_item is not null then
    perform public.write_audit('outbox.reply', 'ob_item:' || v_item, null, null, null);
    return 'filed';
  end if;
  return 'unmatched';
end
$$;
revoke all on function public.ob_reply_receive(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ob_reply_receive(text, text, text, text) to service_role;

/** An email's thread: the replies filed against it, oldest first. */
create function public.ob_thread(p_item uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'from', m.from_address,
      'subject', m.subject, 'body', m.body, 'received_at', m.received_at) order by m.received_at),
    '[]'::jsonb)
    from public.ob_messages m where m.item_id = p_item
$$;
revoke all on function public.ob_thread(uuid) from public, anon, authenticated;

/** Unmatched mail waiting for a person (not archived), oldest first. */
create function public.ob_unmatched() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ob_require_read();
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from', m.from_address,
      'subject', m.subject, 'body', m.body, 'received_at', m.received_at) order by m.received_at)
    from public.ob_messages m where m.item_id is null and m.archived_at is null), '[]'::jsonb);
end
$$;
revoke all on function public.ob_unmatched() from public, anon;
grant execute on function public.ob_unmatched() to authenticated;

create function public.ob_unmatched_for_change(p_message uuid) returns public.ob_messages
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ob_messages;
begin
  if not exists (select 1 from public.ob_kinds k where public.ob_can_send(k.kind)) then
    raise exception 'your role can''t send Outbox emails' using errcode = '42501';
  end if;
  select * into v from public.ob_messages m where m.id = p_message for update;
  if not found or v.item_id is not null or v.archived_at is not null then
    raise exception 'no such unmatched mail' using errcode = 'P0002';
  end if;
  return v;
end
$$;
revoke all on function public.ob_unmatched_for_change(uuid) from public, anon, authenticated;

/** A person attaches an unmatched mail to a sent email (their send role for its kind). */
create function public.ob_message_attach(p_message uuid, p_item uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  perform public.ob_unmatched_for_change(p_message);
  select i.kind into v_kind from public.ob_items i
   where i.id = p_item and i.status in ('queued', 'sent');
  if v_kind is null then
    raise exception 'attach it to an email that was sent' using errcode = '22023';
  end if;
  if not public.ob_can_send(v_kind) then
    raise exception 'your role can''t send this kind of email' using errcode = '42501';
  end if;
  update public.ob_messages m set item_id = p_item, attached_by = auth.uid()
   where m.id = p_message;
  perform public.write_audit('outbox.attached', 'ob_item:' || p_item, null,
    jsonb_build_object('message', p_message), null);
end
$$;
revoke all on function public.ob_message_attach(uuid, uuid) from public, anon;
grant execute on function public.ob_message_attach(uuid, uuid) to authenticated;

/** A person archives an unmatched mail: deleted after 90 days (OB-5b). */
create function public.ob_message_archive(p_message uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ob_unmatched_for_change(p_message);
  update public.ob_messages m set archived_at = now(), archived_by = auth.uid()
   where m.id = p_message;
  perform public.write_audit('outbox.archived', 'ob_message:' || p_message, null, null, null);
end
$$;
revoke all on function public.ob_message_archive(uuid) from public, anon;
grant execute on function public.ob_message_archive(uuid) to authenticated;

/** One email with its thread of replies. */
create function public.ob_item(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.ob_items;
begin
  perform public.ob_require_read();
  select * into v from public.ob_items i where i.id = p_id;
  if not found then
    raise exception 'no such email' using errcode = 'P0002';
  end if;
  return public.ob_item_json(v) || jsonb_build_object('thread', public.ob_thread(v.id));
end
$$;
revoke all on function public.ob_item(uuid) from public, anon;
grant execute on function public.ob_item(uuid) to authenticated;
