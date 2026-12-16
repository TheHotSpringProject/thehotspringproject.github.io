-- The Hot Spring Project: email the moderator when a new comment/photo or a report comes in.
-- Sends through Resend (resend.com, free plan) straight from the database with pg_net.
--
-- One-time setup
--   1. Sign up at resend.com WITH THE MODERATOR ADDRESS (thehotspringproject@gmail.com). Without a verified
--      domain, Resend only delivers to the address the account was made with.
--   2. In Resend: API Keys > Create API key, permission "Sending access". Copy the key (starts with re_).
--   3. In Supabase: Project Settings > Vault (or Integrations > Vault) > Add new secret.
--      Name: resend_api_key   Secret: the re_... key.
--   4. Paste this whole file into Supabase > SQL Editor > New query, and click Run. It is safe to run again.
--   5. Post a test comment in the app. The email should arrive within a minute (check Spam the first time).
--
-- Sending fails quietly (posting is never blocked). To see what happened, run:
--   select id, status_code, content::text, created from net._http_response order by created desc limit 5;
-- To turn emails off: drop trigger posts_notify on public.posts; drop trigger reports_notify on public.reports;

create extension if not exists pg_net;

create or replace function public.notify_moderator(subject text, body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text;
  recent int;
begin
  select decrypted_secret into key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if key is null then return; end if;

  -- Flood guard: at most 30 emails an hour (Resend's free plan allows 100 a day).
  select count(*) into recent from net.http_request_queue where url = 'https://api.resend.com/emails';
  select recent + count(*) into recent from net._http_response r
    where r.created > now() - interval '1 hour';
  if recent >= 30 then return; end if;

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'The Hot Spring Project <onboarding@resend.dev>',
      'to', jsonb_build_array('thehotspringproject@gmail.com'),
      'subject', subject,
      'text', body
    )
  );
exception when others then
  return;  -- never block a post because of email
end;
$$;

revoke all on function public.notify_moderator(text, text) from public, anon, authenticated;

create or replace function public.posts_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_moderator(
    'New ' || case when new.photo is not null then 'photo' else 'comment' end
      || ' to review: ' || coalesce(new.spring_name, new.spring_key),
    coalesce(new.spring_name, new.spring_key) || E'\n'
      || 'From: ' || new.name || E'\n'
      || case when new.photo is not null then E'Includes a photo.\n' else '' end
      || E'\n' || coalesce(new.body, '') || E'\n\n'
      || 'Review it: https://thehotspringproject.github.io/moderate.html'
  );
  return new;
end;
$$;

create or replace function public.reports_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  select name, body, spring_name, spring_key into p from public.posts where id = new.post_id;
  perform public.notify_moderator(
    'Post reported: ' || coalesce(p.spring_name, p.spring_key, 'a spring'),
    'A post was reported. Apple expects reports to be handled within 24 hours.' || E'\n\n'
      || 'Spring: ' || coalesce(p.spring_name, p.spring_key, '?') || E'\n'
      || 'Posted by: ' || coalesce(p.name, '?') || E'\n'
      || 'Post: ' || coalesce(p.body, '(photo only)') || E'\n'
      || 'Reason given: ' || coalesce(nullif(btrim(new.reason), ''), '(none)') || E'\n\n'
      || 'Review it: https://thehotspringproject.github.io/moderate.html'
  );
  return new;
end;
$$;

revoke all on function public.posts_notify() from public, anon, authenticated;
revoke all on function public.reports_notify() from public, anon, authenticated;

drop trigger if exists posts_notify on public.posts;
create trigger posts_notify after insert on public.posts
  for each row execute function public.posts_notify();

drop trigger if exists reports_notify on public.reports;
create trigger reports_notify after insert on public.reports
  for each row execute function public.reports_notify();
