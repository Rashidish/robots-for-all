-- Parent engagement PE-e part 2 (spec PE-15 to PE-17): message templates and notices to parents.
-- Templates: the wording of each message kind per language, written by the owner or the
-- communications role and reviewed by someone else (owner, communications or reviewer) before it
-- is used, like content. For WhatsApp the wording lives at Meta: the template holds its Meta name
-- and approval status, and only an approved one is sent. Notices: a short message from Robots For
-- All to a chosen group of parents (all, a province, or one school's parents once that school has
-- agreed), approved by a second person, then written to each parent's inbox and sent within the
-- caps like any message. Every change and every notice sent is in the audit log.

create type public.template_status as enum ('in_review', 'published');
create type public.meta_status as enum ('not_submitted', 'pending', 'approved', 'rejected');

create table public.message_templates (
  kind public.parent_message_kind not null,
  language text not null check (language ~ '^[a-z]{2,3}$'),
  -- The wording for email and SMS; {question} and {link} are filled in when sending.
  body text not null check (length(btrim(body)) between 10 and 600),
  whatsapp_name text check (whatsapp_name is null or (whatsapp_name ~ '^[a-z0-9_]+$' and length(whatsapp_name) <= 512)),
  meta_status public.meta_status not null default 'not_submitted',
  status public.template_status not null default 'in_review',
  written_by uuid references auth.users (id) on delete set null,
  written_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  primary key (kind, language),
  check ((status = 'published') = (reviewed_by is not null))
);

-- A school's admin agrees that Robots For All may send notices to its parents (PE-16).
alter table public.organisations add column parent_notices_ok boolean not null default false;

create type public.notice_audience as enum ('all', 'province', 'school');
create type public.notice_status as enum ('draft', 'approved', 'sent', 'cancelled');

create table public.parent_notices (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(btrim(body)) between 10 and 300),
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  audience public.notice_audience not null,
  province text check (province is null or length(province) <= 40),
  organisation_id uuid references public.organisations (id) on delete cascade,
  status public.notice_status not null default 'draft',
  written_by uuid references auth.users (id) on delete set null,
  written_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  sent_at timestamptz,
  recipients int,
  check ((audience = 'province') = (province is not null)),
  check ((audience = 'school') = (organisation_id is not null))
);

alter table public.message_templates enable row level security;
alter table public.parent_notices enable row level security;
revoke all on public.message_templates, public.parent_notices from public, anon, authenticated;

create function public.can_communicate() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('owner') or public.has_role('communications')
$$;

/** Writes or changes a template (owner, communications); it goes back to review. */
create function public.template_save(
  p_kind public.parent_message_kind, p_language text, p_body text, p_whatsapp_name text
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before jsonb;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications can write templates' using errcode = '42501';
  end if;
  select to_jsonb(t) into v_before from public.message_templates t
   where kind = p_kind and language = p_language;
  insert into public.message_templates (kind, language, body, whatsapp_name, written_by)
  values (p_kind, p_language, btrim(p_body), nullif(btrim(coalesce(p_whatsapp_name, '')), ''), auth.uid())
  on conflict (kind, language) do update set body = excluded.body,
    whatsapp_name = excluded.whatsapp_name,
    -- A new Meta name needs Meta's approval again.
    meta_status = case when message_templates.whatsapp_name is distinct from excluded.whatsapp_name
                       then 'not_submitted'::public.meta_status else message_templates.meta_status end,
    status = 'in_review', written_by = excluded.written_by, written_at = now(),
    reviewed_by = null, reviewed_at = null;
  perform public.write_audit('templates.save', p_kind::text || ':' || p_language, v_before,
    (select to_jsonb(t) from public.message_templates t where kind = p_kind and language = p_language),
    null);
end
$$;

/** A second person approves a template (owner, communications or reviewer; not its writer). */
create function public.template_review(p_kind public.parent_message_kind, p_language text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.message_templates;
begin
  if not (public.can_communicate() or public.has_role('reviewer')) then
    raise exception 'only the owner, communications or a reviewer' using errcode = '42501';
  end if;
  select * into v from public.message_templates where kind = p_kind and language = p_language for update;
  if v.kind is null or v.status <> 'in_review' then
    raise exception 'nothing to review' using errcode = '22023';
  end if;
  if v.written_by = auth.uid() then
    raise exception 'someone else reviews a template' using errcode = '42501';
  end if;
  update public.message_templates set status = 'published', reviewed_by = auth.uid(),
    reviewed_at = now() where kind = p_kind and language = p_language;
  perform public.write_audit('templates.review', p_kind::text || ':' || p_language, null,
    jsonb_build_object('status', 'published'), null);
end
$$;

/** Meta's answer for a WhatsApp template, entered from Meta's WhatsApp Manager. */
create function public.template_meta_status(
  p_kind public.parent_message_kind, p_language text, p_status public.meta_status
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before public.meta_status;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  select meta_status into v_before from public.message_templates
   where kind = p_kind and language = p_language and whatsapp_name is not null for update;
  if not found then
    raise exception 'no WhatsApp template name' using errcode = '22023';
  end if;
  update public.message_templates set meta_status = p_status
   where kind = p_kind and language = p_language;
  perform public.write_audit('templates.meta', p_kind::text || ':' || p_language,
    jsonb_build_object('meta_status', v_before), jsonb_build_object('meta_status', p_status), null);
end
$$;

create function public.templates_read() returns setof public.message_templates
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.can_communicate() or public.has_role('reviewer')) then
    raise exception 'only the owner, communications or a reviewer' using errcode = '42501';
  end if;
  return query select * from public.message_templates order by kind, language;
end
$$;

/** The templates the notify service may use (service role): published ones only. */
create function public.notify_templates()
returns table (kind public.parent_message_kind, language text, body text, whatsapp_name text,
               whatsapp_ok boolean)
language sql stable security definer
set search_path = ''
as $$
  select t.kind, t.language, t.body, t.whatsapp_name,
         t.whatsapp_name is not null and t.meta_status = 'approved'
    from public.message_templates t where t.status = 'published'
$$;

/** The parents a notice goes to: guardians of a child in the audience. */
create function public.notice_parents(p_notice uuid) returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct g.user_id
    from public.parent_notices n
    join public.learner_guardians g on true
   where n.id = p_notice
     and (n.audience = 'all'
       or exists (select 1 from public.class_learners cl
                    join public.classes c on c.id = cl.class_id
                    join public.organisations o on o.id = c.organisation_id
                   where cl.learner_id = g.learner_id
                     and ((n.audience = 'province' and o.province = n.province)
                       or (n.audience = 'school' and o.id = n.organisation_id
                           and o.parent_notices_ok))))
$$;

/** Drafts a notice (owner, communications). A school audience needs the school's agreement. */
create function public.notice_draft(
  p_body text, p_language text, p_audience public.notice_audience, p_province text, p_org uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications can write notices' using errcode = '42501';
  end if;
  if p_audience = 'school' and not exists (select 1 from public.organisations
                                            where id = p_org and parent_notices_ok) then
    raise exception 'this school has not agreed to notices for its parents' using errcode = '22023';
  end if;
  insert into public.parent_notices (body, language, audience, province, organisation_id, written_by)
  values (btrim(p_body), coalesce(p_language, 'en'), p_audience,
          case when p_audience = 'province' then p_province end,
          case when p_audience = 'school' then p_org end, auth.uid())
  returning id into v_id;
  perform public.write_audit('notices.draft', v_id::text, null,
    (select to_jsonb(n) - 'written_by' from public.parent_notices n where id = v_id), null);
  return v_id;
end
$$;

/** A second person approves a notice and it is sent: one inbox message per parent, queued on
 * their channels within the caps. Returns how many parents it went to. */
create function public.notice_approve_send(p_notice uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.parent_notices;
  n int;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications can approve notices' using errcode = '42501';
  end if;
  select * into v from public.parent_notices where id = p_notice for update;
  if v.id is null or v.status <> 'draft' then
    raise exception 'only a draft notice can be approved' using errcode = '22023';
  end if;
  if v.written_by = auth.uid() then
    raise exception 'someone else approves a notice' using errcode = '42501';
  end if;
  insert into public.parent_messages (user_id, kind, body, language)
  select u, 'notice', v.body, v.language from public.notice_parents(p_notice) u;
  get diagnostics n = row_count;
  update public.parent_notices set status = 'sent', approved_by = auth.uid(), approved_at = now(),
    sent_at = now(), recipients = n where id = p_notice;
  perform public.write_audit('notices.send', p_notice::text, null,
    jsonb_build_object('audience', v.audience, 'province', v.province,
                       'organisation_id', v.organisation_id, 'recipients', n), null);
  return n;
end
$$;

create function public.notice_cancel(p_notice uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  update public.parent_notices set status = 'cancelled' where id = p_notice and status = 'draft';
  if not found then
    raise exception 'only a draft notice can be cancelled' using errcode = '22023';
  end if;
  perform public.write_audit('notices.cancel', p_notice::text, null, null, null);
end
$$;

/** Notices with how many parents each would reach (drafts) or reached (sent). */
create function public.notices_read()
returns table (id uuid, body text, language text, audience public.notice_audience,
               province text, organisation text, status public.notice_status, mine boolean,
               written_at timestamptz, sent_at timestamptz, recipients int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query
    select n.id, n.body, n.language, n.audience, n.province, o.name, n.status,
           n.written_by = auth.uid(), n.written_at, n.sent_at,
           coalesce(n.recipients, (select count(*)::int from public.notice_parents(n.id)))
      from public.parent_notices n
      left join public.organisations o on o.id = n.organisation_id
     order by n.written_at desc
     limit 50;
end
$$;

/** Schools that agreed to notices for their parents (for the audience list). */
create function public.notice_schools() returns table (id uuid, name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select o.id, o.name from public.organisations o
                where o.parent_notices_ok order by o.name;
end
$$;

/** A school's admin agrees, or stops agreeing, to notices for its parents. */
create function public.set_parent_notices(p_org uuid, p_ok boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admins' using errcode = '42501';
  end if;
  update public.organisations set parent_notices_ok = coalesce(p_ok, false) where id = p_org;
end
$$;

revoke all on function public.can_communicate(), public.template_save(public.parent_message_kind, text, text, text),
  public.template_review(public.parent_message_kind, text),
  public.template_meta_status(public.parent_message_kind, text, public.meta_status),
  public.templates_read(), public.notify_templates(), public.notice_parents(uuid),
  public.notice_draft(text, text, public.notice_audience, text, uuid),
  public.notice_approve_send(uuid), public.notice_cancel(uuid), public.notices_read(),
  public.notice_schools(), public.set_parent_notices(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.template_save(public.parent_message_kind, text, text, text),
  public.template_review(public.parent_message_kind, text),
  public.template_meta_status(public.parent_message_kind, text, public.meta_status),
  public.templates_read(), public.notice_draft(text, text, public.notice_audience, text, uuid),
  public.notice_approve_send(uuid), public.notice_cancel(uuid), public.notices_read(),
  public.notice_schools(), public.set_parent_notices(uuid, boolean) to authenticated;
grant execute on function public.notify_templates() to service_role;
