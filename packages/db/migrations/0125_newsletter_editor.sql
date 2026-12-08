-- Newsletter NL-b1 (spec docs/specs/newsletter.md NL-4, NL-7): writing and publishing issues in
-- the back office. The owner or communications write an issue (adult and child editions, one
-- language at a time); someone else approves it, now or for a later time, and it appears on the
-- News page. Whoever saved it last is its writer and can't approve it. Every step is audited.
-- Sending by email and WhatsApp comes with the subscriptions (NL-a2) and NL-b2.

/** Saves one language of an issue (a new draft when p_id is null). Saving takes it back to draft. */
create function public.newsletter_issue_save(
  p_id uuid, p_month text, p_special int, p_lang text, p_adult jsonb, p_child jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  v_id uuid;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  if p_lang !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.newsletter_issues (month, special, adult, child, writer)
    values (p_month, coalesce(p_special, 0),
            jsonb_build_object(p_lang, p_adult), jsonb_build_object(p_lang, p_child), auth.uid())
    returning * into v;
  else
    select * into v from public.newsletter_issues where id = p_id for update;
    if v.id is null then
      raise exception 'no such issue' using errcode = '22023';
    end if;
    update public.newsletter_issues
       set month = p_month, special = coalesce(p_special, 0),
           adult = adult || jsonb_build_object(p_lang, p_adult),
           child = child || jsonb_build_object(p_lang, p_child),
           status = 'draft', approver = null, published_at = null, writer = auth.uid()
     where id = p_id
     returning * into v;
  end if;
  v_id := v.id;
  perform public.write_audit('newsletter.save', v_id::text, null,
    jsonb_build_object('month', v.month, 'special', v.special, 'language', p_lang), null);
  return v_id;
end
$$;

/** Someone other than the writer approves an issue; it shows on News from p_at (now if null). */
create function public.newsletter_issue_publish(p_id uuid, p_at timestamptz default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications publish the newsletter' using errcode = '42501';
  end if;
  select * into v from public.newsletter_issues where id = p_id for update;
  if v.id is null or v.status = 'published' then
    raise exception 'only an unpublished issue can be approved' using errcode = '22023';
  end if;
  if v.writer = auth.uid() then
    raise exception 'someone else approves an issue' using errcode = '42501';
  end if;
  if not (v.adult ? 'en' and v.child ? 'en') then
    raise exception 'an issue needs both editions in English' using errcode = '22023';
  end if;
  if p_at is not null and p_at < now() - interval '1 minute' then
    raise exception 'the time to publish has passed' using errcode = '22023';
  end if;
  update public.newsletter_issues
     set status = 'published', approver = auth.uid(), published_at = coalesce(p_at, now()),
         ai_drafted = false
   where id = p_id;
  perform public.write_audit('newsletter.publish', p_id::text, null,
    jsonb_build_object('month', v.month, 'special', v.special,
                       'at', coalesce(p_at, now())), null);
end
$$;

/** Takes a published (or scheduled) issue off News, back to draft. */
create function public.newsletter_issue_withdraw(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why it is withdrawn' using errcode = '22023';
  end if;
  update public.newsletter_issues
     set status = 'draft', approver = null, published_at = null
   where id = p_id and status = 'published';
  if not found then
    raise exception 'only a published issue can be withdrawn' using errcode = '22023';
  end if;
  perform public.write_audit('newsletter.withdraw', p_id::text, null, null, btrim(p_reason));
end
$$;

/** Deletes a draft that was never published. */
create function public.newsletter_issue_delete(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  delete from public.newsletter_issues where id = p_id and status <> 'published';
  if not found then
    raise exception 'only a draft can be deleted' using errcode = '22023';
  end if;
  perform public.write_audit('newsletter.delete', p_id::text, null, null, null);
end
$$;

/** The issues for the back office, newest month first, with whether the caller wrote each. */
create function public.newsletter_issues_read()
returns table (id uuid, month text, special smallint, status text, adult jsonb, child jsonb,
               ai_drafted boolean, mine boolean, published_at timestamptz, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query
    select i.id, i.month, i.special, i.status, i.adult, i.child, i.ai_drafted,
           coalesce(i.writer = auth.uid(), false), i.published_at, i.created_at
      from public.newsletter_issues i
     order by i.month desc, i.special desc
     limit 36;
end
$$;

revoke all on function public.newsletter_issue_save(uuid, text, int, text, jsonb, jsonb),
  public.newsletter_issue_publish(uuid, timestamptz), public.newsletter_issue_withdraw(uuid, text),
  public.newsletter_issue_delete(uuid), public.newsletter_issues_read() from public, anon;
grant execute on function public.newsletter_issue_save(uuid, text, int, text, jsonb, jsonb),
  public.newsletter_issue_publish(uuid, timestamptz), public.newsletter_issue_withdraw(uuid, text),
  public.newsletter_issue_delete(uuid), public.newsletter_issues_read() to authenticated;
