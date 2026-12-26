-- Newsletter NL-47 and NL-48 (growth engine GE-5): the claims check treats the STEM Brief cover's
-- fixed lines (migration 0491) as approved wording, so a draft that quotes them is never flagged
-- for them. As in 0476 otherwise. Private, like the growth engine's drafting.

create or replace function public.ge_check(p_text text, p_org uuid, p_sources jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_flags jsonb := '[]'::jsonb;
  v_known text[];
  v_n text;
  c record;
  s text;
  o record;
  v_line text;
begin
  -- NL-47, NL-48: the STEM Brief cover's fixed lines are approved wording, never flagged.
  for v_line in select e.value from public.stem_brief_cover k,
                  jsonb_each_text(k.supporting_line) e
                union all
                select e.value from public.stem_brief_cover k, jsonb_each_text(k.cover_line) e loop
    p_text := replace(coalesce(p_text, ''), v_line, ' ');
  end loop;
  -- Claims not yet built, in a sentence that doesn't say so.
  for c in select g.name, g.status from public.ge_claims g where g.status <> 'built' loop
    foreach s in array regexp_split_to_array(coalesce(p_text, ''), '[.!?\n]+') loop
      if position(lower(c.name) in lower(s)) > 0 and lower(s) !~
         '(planned|in development|coming|will |soon|from 20[0-9]{2}|pilot|later)' then
        v_flags := v_flags || jsonb_build_object('kind', 'claim', 'text',
          format('"%s" is %s: say so, or take it out', c.name,
            replace(c.status, '_', ' ')));
        exit;
      end if;
    end loop;
  end loop;
  -- Numbers we can't source.
  v_known := public.ge_numbers(concat_ws(' ',
    (select string_agg(a.value, ' ') from public.ge_story_approved() a),
    (select string_agg(f.value, ' ') from public.fr_facts f),
    (select string_agg(e.value #>> '{}', ' ') from jsonb_each(public.ge_live_counts()) e),
    (select string_agg(x #>> '{}', ' ') from jsonb_array_elements(
      case when jsonb_typeof(p_sources) = 'array' then p_sources else '[]'::jsonb end) x)));
  foreach v_n in array public.ge_numbers(p_text) loop
    if v_n ~ '^[0-9]+$' and (v_n::numeric <= 12 or v_n::numeric between 1900 and 2099) then
      continue;
    end if;
    if not v_n = any (v_known) then
      v_flags := v_flags || jsonb_build_object('kind', 'number', 'text',
        format('%s is not from impact reporting or a source: add its source or take it out', v_n));
    end if;
  end loop;
  -- Partners and funders named without permission.
  for o in select r.name from public.fr_organisations r
            where r.card = 'kept' and not r.may_name and r.id is distinct from p_org
              and char_length(r.name) >= 4 loop
    if coalesce(p_text, '') ~* ('\m' || regexp_replace(o.name, '([.^$*+?()\[\]{}|\\])', '\\\1',
        'g') || '\M') then
      v_flags := v_flags || jsonb_build_object('kind', 'name', 'text',
        format('%s is named without their permission', o.name));
    end if;
  end loop;
  return v_flags;
end
$$;
