-- Event builder EV-SF-g2a (docs/specs/event-builder.md EV-93): the table plan offers the event's
-- project categories. A template's table plan block records its categories with the template's
-- scoring (`table_plan.categories`, apps/admin organiserRecord), and table_plan(id) now returns
-- them as `categories` ([] when the event's template has none: the page then offers the 13
-- categories every table plan starts with, packages/events PROJECT_CATEGORIES). The organiser
-- still sets any 2-to-5-letter code (set_project_category, migration 0440 is unchanged).
-- Threat notes: categories are the template's reviewed words (code, name, sub-categories), no
-- personal data; anyone who may see the event sees them, as they see project IDs.

create or replace function public.table_plan(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_edit boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_on := public.table_plan_on(p_comp);
  v_edit := v_on and public.confirms_results(p_comp);
  return jsonb_build_object(
    'id', p_comp,
    'on', v_on,
    'can_edit', v_edit,
    'categories', case when v_on then coalesce(
                    public.competition_scoring_of(p_comp) -> 'table_plan' -> 'categories', '[]')
                  else '[]'::jsonb end,
    'halls', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', h.id, 'name', h.name,
               'rows', (select coalesce(jsonb_agg(jsonb_build_object(
                          'label', r.row_label, 'tables', r.tables, 'width_cm', r.width_cm,
                          'depth_cm', r.depth_cm)
                          order by length(r.row_label), r.row_label), '[]')
                          from (select x.row_label, count(*)::int as tables,
                                       max(x.width_cm) as width_cm, max(x.depth_cm) as depth_cm
                                  from public.event_tables x where x.hall_id = h.id
                                 group by x.row_label) r),
               'tables', (select coalesce(jsonb_agg(jsonb_build_object(
                            'id', x.id, 'row', x.row_label, 'number', x.number,
                            'width_cm', x.width_cm, 'depth_cm', x.depth_cm)
                            order by length(x.row_label), x.row_label, x.number), '[]')
                            from public.event_tables x where x.hall_id = h.id))
               order by h.position, h.created_at), '[]')
               from public.event_halls h where h.competition_id = p_comp)
             else '[]'::jsonb end,
    'projects', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'stand_id', s.id, 'name', s.name,
                  'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                  'category', p.category,
                  'code', case when p.stand_id is not null
                               then public.project_code(p.category, p.seq) end,
                  'table_id', p.table_id,
                  'table', case when p.table_id is not null
                                then public.project_table_json(p.table_id) end)
                  order by p.category nulls last, p.seq, lower(s.name)), '[]')
                  from public.event_stands s
                  left join public.event_project_places p on p.stand_id = s.id
                 where s.competition_id = p_comp and (p.stand_id is not null or v_edit))
                else '[]'::jsonb end);
end
$$;
