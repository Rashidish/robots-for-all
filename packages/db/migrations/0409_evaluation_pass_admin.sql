-- Access and profile AP-10 (AP-b6a), the back office's part: owners issue, list and revoke
-- evaluation passes (migration 0408). Issuing returns the link's secret once; only its SHA-256 is
-- kept. Every issue and revoke is written to the audit log. Passes that ended more than a year ago
-- are deleted with their opening log whenever a pass is issued or the list is read.

create function public.issue_evaluation_pass(
  p_holder text, p_organisation text, p_days int default 30
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  -- Two random UUIDs without dashes: 64 hex characters, about 244 random bits.
  v_token text := public.random_token() || public.random_token();
  v_id uuid;
  v_ends timestamptz;
begin
  if not (public.is_admin() and public.has_role('owner')) then
    raise exception 'only owners issue evaluation passes' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'a pass lasts 1 to 90 days' using errcode = '22023';
  end if;
  delete from public.evaluation_passes
   where coalesce(revoked_at, expires_at) < now() - interval '365 days';
  v_ends := now() + make_interval(days => p_days);
  insert into public.evaluation_passes (holder, organisation, token_hash, issued_by, expires_at)
    values (btrim(p_holder), btrim(p_organisation),
            encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid(), v_ends)
    returning id into v_id;
  perform public.write_audit('evaluation.pass_issued', v_id::text, null,
    jsonb_build_object('holder', btrim(p_holder), 'organisation', btrim(p_organisation),
                       'expires_at', v_ends), null);
  return v_token;
end
$$;

create function public.revoke_evaluation_pass(p_id uuid, p_reason text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (public.is_admin() and public.has_role('owner')) then
    raise exception 'only owners revoke evaluation passes' using errcode = '42501';
  end if;
  update public.evaluation_passes
     set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = left(v_reason, 300)
   where id = p_id and revoked_at is null;
  if not found then
    raise exception 'no such pass, or already revoked' using errcode = 'P0002';
  end if;
  perform public.write_audit('evaluation.pass_revoked', p_id::text, null,
    jsonb_build_object('reason', left(v_reason, 300)), null);
end
$$;

/** Every pass with its state and opening log, newest first. Owners only. */
create function public.evaluation_passes_view()
returns table (
  id uuid, holder text, organisation text, issued_at timestamptz, expires_at timestamptz,
  revoked_at timestamptz, revoke_reason text, days_opened int, opens int, last_opened date
)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() and public.has_role('owner')) then
    raise exception 'only owners see evaluation passes' using errcode = '42501';
  end if;
  delete from public.evaluation_passes d
   where coalesce(d.revoked_at, d.expires_at) < now() - interval '365 days';
  return query
    select p.id, p.holder, p.organisation, p.issued_at, p.expires_at, p.revoked_at,
           p.revoke_reason, count(o.day)::int, coalesce(sum(o.opens), 0)::int, max(o.day)
      from public.evaluation_passes p
      left join public.evaluation_pass_opens o on o.pass_id = p.id
     group by p.id
     order by p.issued_at desc;
end
$$;

revoke all on function public.issue_evaluation_pass(text, text, int) from public, anon;
revoke all on function public.revoke_evaluation_pass(uuid, text) from public, anon;
revoke all on function public.evaluation_passes_view() from public, anon;
grant execute on function public.issue_evaluation_pass(text, text, int) to authenticated;
grant execute on function public.revoke_evaluation_pass(uuid, text) to authenticated;
grant execute on function public.evaluation_passes_view() to authenticated;
