create extension if not exists vector;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  role text not null default 'user' check (role in ('admin','user')),
  face_registered boolean not null default false,
  notify_voice boolean not null default true,
  notify_screen boolean not null default true,
  notify_email boolean not null default true,
  remind_3d boolean not null default true,
  remind_2d boolean not null default true,
  remind_due boolean not null default true,
  remind_time time not null default '08:00',
  created_at timestamptz not null default now()
);

create table if not exists public.face_encodings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pose text not null check (pose in ('front','left','right')),
  embedding vector(512) not null,
  created_at timestamptz not null default now(),
  unique (user_id, pose)
);

create index if not exists face_encodings_embedding_idx
  on public.face_encodings using ivfflat (embedding vector_cosine_ops) with (lists = 100);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  title text not null,
  description text not null default '',
  due_at timestamptz not null,
  priority text not null default 'mid' check (priority in ('high','mid','low')),
  status text not null default 'todo' check (status in ('todo','doing','done')),
  evidence_path text,
  close_note text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint done_needs_proof check (
    status <> 'done'
    or evidence_path is not null
    or nullif(btrim(close_note), '') is not null
  )
);

create index if not exists tasks_owner_status_due on public.tasks (owner_id, status, due_at);

create table if not exists public.devices (
  id text primary key,
  name text not null,
  last_seen timestamptz
);

insert into public.devices (id, name, last_seen)
values ('pi-01', 'จุดสแกนประตูหลัก (Raspberry Pi)', now())
on conflict (id) do nothing;

create table if not exists public.scan_logs (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  device_id text references public.devices(id) on delete set null,
  result text not null check (result in ('pending','clear','cooldown','unknown')),
  pending_count int not null default 0,
  similarity_score real,
  scanned_at timestamptz not null default now()
);

create index if not exists scan_logs_time on public.scan_logs (scanned_at desc);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.match_face(
  query_embedding vector(512),
  match_threshold float default 0.45
)
returns table (
  user_id uuid,
  pose text,
  similarity float
)
language sql stable security definer set search_path = public as $$
  select
    fe.user_id,
    fe.pose,
    1 - (fe.embedding <=> query_embedding) as similarity
  from public.face_encodings fe
  where 1 - (fe.embedding <=> query_embedding) >= match_threshold
  order by fe.embedding <=> query_embedding asc
  limit 5;
$$;

alter table public.profiles enable row level security;
alter table public.face_encodings enable row level security;
alter table public.tasks enable row level security;
alter table public.devices enable row level security;
alter table public.scan_logs enable row level security;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "faces_own" on public.face_encodings;
create policy "faces_own" on public.face_encodings for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "faces_admin" on public.face_encodings;
create policy "faces_admin" on public.face_encodings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "tasks_own_select" on public.tasks;
create policy "tasks_own_select" on public.tasks for select using (owner_id = auth.uid());

drop policy if exists "tasks_own_insert" on public.tasks for insert with check (owner_id = auth.uid());

drop policy if exists "tasks_own_update" on public.tasks for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "tasks_admin_all" on public.tasks;
create policy "tasks_admin_all" on public.tasks for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "devices_admin" on public.devices;
create policy "devices_admin" on public.devices for select using (public.is_admin());

drop policy if exists "scan_logs_admin" on public.scan_logs;
create policy "scan_logs_admin" on public.scan_logs for select using (public.is_admin());

insert into storage.buckets (id, name, public) values ('evidence', 'evidence', false) on conflict (id) do nothing;

drop policy if exists "evidence_own_rw" on storage.objects;
create policy "evidence_own_rw" on storage.objects for all
  using (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "evidence_admin_read" on storage.objects;
create policy "evidence_admin_read" on storage.objects for select
  using (bucket_id = 'evidence' and public.is_admin());

update public.profiles set role = 'admin' where email = 'kansinee.da@rmuti.ac.th';
