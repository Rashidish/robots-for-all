-- The Build TB-k1 (docs/specs/the-build.md TB-22, newsletter NL-11): the sponsor slot as one
-- bordered block after an adult edition's content, with a label, a logo of at most 120 x 40 and
-- an untracked link. A language carries at most one sponsor block; its words fit one line; its
-- logo is a file on our own site under /sponsors/ (added by a reviewed pull request), never a
-- picture from elsewhere. The child edition still carries none (migration 0124).

create or replace function public.newsletter_edition_ok(p_edition jsonb, p_child boolean)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  lang text;
  body jsonb;
  b jsonb;
  item jsonb;
  sponsors int;
  kinds text[] := case when p_child then array['headline', 'text', 'items', 'button']
                       else array['headline', 'text', 'items', 'button', 'sponsor'] end;
begin
  if jsonb_typeof(p_edition) <> 'object' then return false; end if;
  for lang, body in select * from jsonb_each(p_edition) loop
    if lang !~ '^[a-z]{2,3}$' or jsonb_typeof(body) <> 'object'
       or jsonb_typeof(body -> 'title') <> 'string'
       or jsonb_typeof(body -> 'blocks') <> 'array' then
      return false;
    end if;
    sponsors := 0;
    for b in select * from jsonb_array_elements(body -> 'blocks') loop
      if not (b ->> 'type') = any (kinds) then return false; end if;
      if not public.newsletter_link_ok(b ->> 'href', p_child) then return false; end if;
      if b ? 'items' then
        if jsonb_typeof(b -> 'items') <> 'array' then return false; end if;
        for item in select * from jsonb_array_elements(b -> 'items') loop
          if not public.newsletter_link_ok(item ->> 'href', p_child) then return false; end if;
        end loop;
      end if;
      if b ->> 'type' = 'sponsor' then
        sponsors := sponsors + 1;
        if sponsors > 1 or length(coalesce(b ->> 'text', '')) > 120 then return false; end if;
        if b ? 'logo' and (b ->> 'logo') !~ '^/sponsors/[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|svg)$' then
          return false;
        end if;
      elsif b ? 'logo' then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;
