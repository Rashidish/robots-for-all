-- Newsletter NL-47a (docs/specs/newsletter.md NL-47, NL-48), private part: the claims check
-- (growth engine GE-5, migration 0476) treats the STEM Brief's two cover lines as approved. The
-- owner set them, so a draft that quotes them is never flagged for them: they are taken out of
-- the text (in every language the settings keep) before the check reads it. The check itself is
-- unchanged, kept as ge_check_text.

alter function public.ge_check(text, uuid, jsonb) rename to ge_check_text;

/** As in 0476, with the STEM Brief cover lines taken as approved (NL-47). */
create function public.ge_check(p_text text, p_org uuid, p_sources jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_text text := coalesce(p_text, '');
  v_line text;
begin
  for v_line in
    select btrim(c.value ->> k.key)
      from public.newsletter_settings s,
           jsonb_each(s.brief_cover) c,
           (values ('supporting'), ('line')) k(key)
     where s.id = 1 and coalesce(btrim(c.value ->> k.key), '') <> ''
  loop
    v_text := replace(v_text, v_line, ' ');
  end loop;
  return public.ge_check_text(v_text, p_org, p_sources);
end
$$;

revoke all on function public.ge_check(text, uuid, jsonb), public.ge_check_text(text, uuid, jsonb)
  from public, anon, authenticated;
