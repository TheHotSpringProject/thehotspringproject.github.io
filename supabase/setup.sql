-- The Hot Spring Project: comments and photos from visitors.
-- Paste this whole file into Supabase → SQL Editor → New query, and click Run. It is safe to run again.
--
-- How it works
--   * Anyone can send a comment or photo. It is saved as 'pending' and nobody can see it yet.
--   * Photos go into the private 'pending' bucket. When you approve a post on moderate.html, the photo is copied
--     to the public 'photos' bucket and the post becomes 'approved', so the app shows it.
--   * Anyone can report an approved post. Reports show on moderate.html.
--   * Only accounts listed in public.admins can read pending posts, approve, hide or delete.

create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  spring_key  text not null check (length(spring_key) <= 40),          -- "lat,lon" of the spring (5 decimals)
  spring_name text check (length(spring_name) <= 120),
  spring_i    int,
  name        text not null check (length(btrim(name)) between 1 and 40),
  body        text check (length(body) <= 1000),
  photo       text check (photo ~ '^[A-Za-z0-9_./-]{1,200}$'),          -- storage path, e.g. 44.12345_-115.12345/uuid.jpg
  poster      text not null check (length(poster) between 8 and 40),  -- random id kept on the poster's device (for "hide this person")
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  reviewed_at timestamptz,
  check (length(coalesce(btrim(body), '')) > 0 or photo is not null)
);
create index if not exists posts_spring_approved on public.posts (spring_key) where status = 'approved';
create index if not exists posts_pending on public.posts (created_at) where status = 'pending';

create table if not exists public.reports (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  reason     text check (length(reason) <= 300)
);

create table if not exists public.admins (user_id uuid primary key references auth.users (id) on delete cascade);

create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

alter table public.posts   enable row level security;
alter table public.reports enable row level security;
alter table public.admins  enable row level security;

drop policy if exists "send a post for review" on public.posts;
create policy "send a post for review" on public.posts for insert to anon, authenticated
  with check (status = 'pending' and reviewed_at is null);
drop policy if exists "approved posts are public" on public.posts;
create policy "approved posts are public" on public.posts for select to anon, authenticated
  using (status = 'approved' or public.is_admin());
drop policy if exists "admins review posts" on public.posts;
create policy "admins review posts" on public.posts for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete posts" on public.posts;
create policy "admins delete posts" on public.posts for delete to authenticated using (public.is_admin());

drop policy if exists "report an approved post" on public.reports;
create policy "report an approved post" on public.reports for insert to anon, authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.status = 'approved'));
drop policy if exists "admins read reports" on public.reports;
create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
drop policy if exists "admins clear reports" on public.reports;
create policy "admins clear reports" on public.reports for delete to authenticated using (public.is_admin());

drop policy if exists "admins see admins" on public.admins;
create policy "admins see admins" on public.admins for select to authenticated using (user_id = auth.uid());

-- Newer Supabase projects don't give the API roles access to new tables automatically; row level security above still decides which rows.
grant usage on schema public to anon, authenticated;
grant select, insert on public.posts to anon, authenticated;
grant update, delete on public.posts to authenticated;
grant insert on public.reports to anon, authenticated;
grant select, delete on public.reports to authenticated;
grant select on public.admins to authenticated;
grant usage on all sequences in schema public to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Photo storage: 'pending' is private (only admins can look), 'photos' is public (approved photos only). 6 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('pending', 'pending', false, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('photos',  'photos',  true,  6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "send a photo for review" on storage.objects;
create policy "send a photo for review" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'pending');
drop policy if exists "admins read pending photos" on storage.objects;
create policy "admins read pending photos" on storage.objects for select to authenticated
  using (bucket_id = 'pending' and public.is_admin());
drop policy if exists "admins publish photos" on storage.objects;
create policy "admins publish photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_admin());
drop policy if exists "admins delete photos" on storage.objects;
create policy "admins delete photos" on storage.objects for delete to authenticated
  using (bucket_id in ('pending', 'photos') and public.is_admin());

-- Make yourself the moderator: first add your user in Authentication → Users → Add user (email + password),
-- then put that email below and run just this line.
-- insert into public.admins (user_id) select id from auth.users where email = 'thehotspringproject@gmail.com' on conflict do nothing;
