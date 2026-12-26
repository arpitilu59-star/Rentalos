begin;

-- An owner submits a private clip. Only an explicit editorial decision can publish it.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('pg-owner-stories','pg-owner-stories',false,31457280,array['video/mp4','video/webm'])
 on conflict(id) do nothing;

create table if not exists public.pg_owner_stories (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 id uuid unique not null default gen_random_uuid(),
 display_name text not null check(char_length(trim(display_name)) between 2 and 50),
 clip text not null unique,
 consent_version text not null check(consent_version='2026-12-26'),
 consent_at timestamptz not null default now(),
 decision text not null default 'pending' check(decision in ('pending','published','declined','withdrawn')),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 withdrawn_at timestamptz,
 check(decision <> 'published' or (reviewed_at is not null and withdrawn_at is null))
);
alter table public.pg_owner_stories enable row level security;
revoke all on public.pg_owner_stories from public,anon,authenticated;
grant select,insert,update,delete on public.pg_owner_stories to service_role;

-- Only the service role writes shortcuts. Raw phrases and bill data are excluded.
alter table public.whatsapp_links add column if not exists read_shortcuts jsonb not null default '[]'::jsonb
 check (jsonb_typeof(read_shortcuts)='array' and jsonb_array_length(read_shortcuts)<=20);

commit;
