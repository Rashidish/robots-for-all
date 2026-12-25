-- Event builder EV-VA-c (docs/specs/event-builder.md EV-96; voice VO-8, VO-9): Read aloud on event
-- passes, My event and Follow speaks only moderated nicknames. My event and Follow already leave
-- out a team name that waits for its check (migrations 0379, 0392, 0317); a pass shows its own
-- team's name to the adults who hold it, so the pass keeps the name and says whether it has passed
-- its check: the phone reads the name aloud only when team_checked is true.
-- Threat notes: nothing new is shared; team_checked tells the pass's holders (the team's own
-- teachers or guest coach) what they already see on the teams page.

create or replace function public.pass_json(p public.event_passes) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'pass', p.id, 'competition', p.competition_id, 'kind', p.kind,
    'team', p.team_id,
    'team_name', (select t.name from public.competition_teams t where t.id = p.team_id),
    'team_checked', (select not t.needs_check from public.competition_teams t
                      where t.id = p.team_id),
    'roles', case when p.kind = 'staff' then
      coalesce((select to_jsonb(j.roles) from public.competition_judges j
                 where j.competition_id = p.competition_id and j.user_id = p.user_id),
               '["organiser"]'::jsonb) end,
    'ticket', (select y.name from public.tickets k
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where k.pass_id = p.id),
    'follow', coalesce((select y.follow from public.tickets k
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where k.pass_id = p.id), false),
    'secret', translate(encode(p.secret, 'base64'), '+/', '-_'))
$$;
