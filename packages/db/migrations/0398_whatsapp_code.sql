-- Access and profile AP-b4a (docs/specs/access-and-profile.md AP-6): adults may register and sign
-- in with a one-time code sent by WhatsApp to their phone number, as well as by email.
--   * Supabase Auth makes and checks the code; its Send SMS hook calls the parent messaging
--     service (/notify/auth/code), which sends the code as Meta's approved authentication template.
--     The phone number lives only in Supabase Auth, like the email.
--   * The page offers it only while the site switch whatsapp_code is on (a sub-switch of the
--     accounts module, off). On the server nothing can be sent until the owner switches phone
--     sign-in on in Supabase and sets the approved template in the service; the service also asks
--     whatsapp_code_may_send first, which refuses while the accounts module or its sub-switch
--     accounts.whatsapp_code is off (like the other sub-switches, on unless switched off).
--   * At most 5 codes an hour and 10 a day to one number (against message pumping, which costs
--     money for every code): only a one-way hash of the number and the time are kept, for a day.
-- Public class.

insert into public.module_subs (id, module, feature) values
  ('accounts.whatsapp_code', 'accounts', 'whatsapp_code');

/** One row per code sent: a hash of the number, never the number, kept for a day. */
create table public.whatsapp_code_sends (
  phone_hash text not null,
  sent_at timestamptz not null default now()
);
create index whatsapp_code_sends_phone on public.whatsapp_code_sends (phone_hash, sent_at);
alter table public.whatsapp_code_sends enable row level security;
revoke all on public.whatsapp_code_sends from public, anon, authenticated;

/**
 * For the parent messaging service only (service role): may a code go to this number now? False
 * while the sub-switch is off or the number has had 5 codes this hour or 10 today; otherwise the
 * send is counted and true. Old rows (over a day) are cleared on the way.
 */
create function public.whatsapp_code_may_send(p_phone text) returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_hash text;
begin
  if not public.module_sub_on('accounts.whatsapp_code') then return false; end if;
  if length(v_digits) not between 8 and 15 then return false; end if;
  v_hash := encode(sha256(convert_to(v_digits, 'UTF8')), 'hex');
  delete from public.whatsapp_code_sends where sent_at < now() - interval '1 day';
  if (select count(*) from public.whatsapp_code_sends
       where phone_hash = v_hash and sent_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.whatsapp_code_sends where phone_hash = v_hash) >= 10 then
    return false;
  end if;
  insert into public.whatsapp_code_sends (phone_hash) values (v_hash);
  return true;
end
$$;
revoke all on function public.whatsapp_code_may_send(text) from public, anon, authenticated;
grant execute on function public.whatsapp_code_may_send(text) to service_role;
