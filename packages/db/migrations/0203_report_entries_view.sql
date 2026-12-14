-- The learner's and parent's view of subject entries (assessment ASM-7b, FR-R4): once a DH signs a
-- class's term off (ASM-7a, migration 0202), each learner sees their own entries for that term
-- and each parent their children's, on /report/ in the class's language (the LoLT). Parents get
-- an inbox message (kind 'report', in the class's language) that carries only the school and term
-- and links to /report/; the entry itself is never in a message. Nicknames only.

alter type public.parent_message_kind add value if not exists 'report';

/** Signed-off entries for the learner on this phone, or for the signed-in adult's children. */
create function public.my_subject_entries()
returns table (learner_id uuid, nickname text, school text, class_name text, language text,
  year int, term int, percent double precision, code int, comment text, signed_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select public.current_learner() as id where public.current_learner() is not null
    union
    select g.learner_id from public.learner_guardians g where g.user_id = public.current_adult()
  )
  select e.learner_id, l.nickname, o.name, c.name, c.language, e.year, e.term,
         e.percent::double precision, e.code, e.comment, s.signed_at
    from public.subject_entries e
    join mine on mine.id = e.learner_id
    join public.term_signoffs s on s.class_id = e.class_id and s.year = e.year and s.term = e.term
    join public.learners l on l.id = e.learner_id
    join public.classes c on c.id = e.class_id
    join public.organisations o on o.id = c.organisation_id
   order by l.nickname, e.year desc, e.term desc, c.name
$$;
revoke all on function public.my_subject_entries() from public, anon;
grant execute on function public.my_subject_entries() to authenticated;

/** On a term's sign-off, each parent of a learner in the class gets a message with a link. */
create function public.tell_parents_of_report() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.parent_messages (user_id, kind, learner_id, body, language)
  select g.user_id, 'report'::public.parent_message_kind, g.learner_id,
      left(o.name || ' · ' || new.term || ' · ' || new.year, 300), c.language
    from public.classes c
    join public.organisations o on o.id = c.organisation_id
    join public.class_learners cl on cl.class_id = c.id
    join public.learner_guardians g on g.learner_id = cl.learner_id
   where c.id = new.class_id
     and exists (select 1 from public.subject_entries e
                  where e.class_id = new.class_id and e.learner_id = cl.learner_id
                    and e.year = new.year and e.term = new.term);
  return new;
end;
$$;
revoke all on function public.tell_parents_of_report() from public, anon, authenticated;
create trigger term_signoffs_tell_parents after insert on public.term_signoffs
  for each row execute function public.tell_parents_of_report();
