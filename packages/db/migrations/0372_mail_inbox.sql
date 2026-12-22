-- Mail inboxes (funders register FR-b2b, FR-13; public class): a named mailbox on the alerts
-- subdomain (for example funding@alerts.robotsforall.org.za) whose mail Cloudflare Email Routing
-- hands to the notify Worker's email handler. The Worker checks size, DKIM and SPF; this keeps a
-- mail only when its sender's domain is listed for that mailbox, so no one else's mail is stored.
-- A mail is data: its sender's domain, a cleaned subject and its text (or HTML, never shown as a
-- page), kept until whatever reads the mailbox has taken it, and at most 30 days. Who reads a
-- mailbox and who lists its senders is up to that feature's own functions (the funders register
-- reads "funding", migration 0373).

/** The sender domains a mailbox accepts (a sender's subdomain counts too). */
create table public.mail_inbox_senders (
  mailbox text not null check (mailbox ~ '^[a-z][a-z0-9-]{1,30}$'),
  domain text not null check (domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' and char_length(domain) <= 100),
  primary key (mailbox, domain)
);
alter table public.mail_inbox_senders enable row level security;
revoke all on public.mail_inbox_senders from public, anon, authenticated;

/** One mail kept for a mailbox, until it is taken (its body is then cleared) or 30 days pass. */
create table public.mail_inbox (
  id uuid primary key default gen_random_uuid(),
  mailbox text not null check (mailbox ~ '^[a-z][a-z0-9-]{1,30}$'),
  sender_domain text not null check (sender_domain ~ '^[a-z0-9.-]{3,100}$'),
  subject text not null check (char_length(subject) between 1 and 200),
  body_type text not null check (body_type in ('text', 'html')),
  body text not null check (char_length(body) <= 300000),
  received_at timestamptz not null default now(),
  taken_at timestamptz
);
create index mail_inbox_waiting on public.mail_inbox (mailbox, received_at) where taken_at is null;
alter table public.mail_inbox enable row level security;
revoke all on public.mail_inbox from public, anon, authenticated;

/**
 * One mail from the notify Worker, already checked there (size, DKIM and SPF for the sender's
 * domain). Kept only when the sender's domain, or a parent of it, is listed for the mailbox.
 * Clears mail older than 30 days. Service only. Returns 'kept' or 'not listed'.
 */
create function public.mail_inbox_receive(p_mailbox text, p_sender_domain text, p_subject text,
                                          p_body_type text, p_body text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_domain text := lower(btrim(coalesce(p_sender_domain, '')));
  v_subject text := left(btrim(regexp_replace(coalesce(p_subject, ''),
    '[[:cntrl:][:space:]]+', ' ', 'g')), 200);
begin
  delete from public.mail_inbox where received_at < now() - interval '30 days';
  if not exists (select 1 from public.mail_inbox_senders s where s.mailbox = p_mailbox
      and (v_domain = s.domain or v_domain like '%.' || s.domain)) then
    return 'not listed';
  end if;
  if v_subject = '' then v_subject := '(no subject)'; end if;
  insert into public.mail_inbox (mailbox, sender_domain, subject, body_type, body)
    values (p_mailbox, v_domain, v_subject,
      case when p_body_type = 'html' then 'html' else 'text' end,
      left(coalesce(p_body, ''), 300000));
  return 'kept';
end
$$;
revoke all on function public.mail_inbox_receive(text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.mail_inbox_receive(text, text, text, text, text) to service_role;
