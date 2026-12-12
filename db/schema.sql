begin;
create table if not exists public.cs_scans (
  id text primary key, owner_id uuid not null, data jsonb not null, created_at timestamptz default now() not null
);
create index if not exists cs_scans_owner_time on public.cs_scans (owner_id, created_at desc);

create table if not exists public.cs_flags (
  id text primary key, owner_id uuid not null, scan_id text not null references public.cs_scans (id),
  data jsonb not null, snapshot jsonb not null, created_at timestamptz default now() not null,
  unique (owner_id, scan_id)
);
create index if not exists cs_flags_owner_time on public.cs_flags (owner_id, created_at desc);

create table if not exists public.cs_limits (
  bucket text primary key, began_at timestamptz not null, request_count integer not null
);
alter table public.cs_scans enable row level security;
alter table public.cs_flags enable row level security;
alter table public.cs_limits enable row level security;
revoke all on public.cs_scans, public.cs_flags, public.cs_limits from public, anon, authenticated;
grant select, insert, update on public.cs_scans, public.cs_flags, public.cs_limits to service_role;

create or replace function public.cs_allow_request(p_bucket text, p_max integer, p_seconds integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare total integer;
begin
  insert into public.cs_limits as limits (bucket, began_at, request_count) values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    request_count = case when now() >= limits.began_at + make_interval(secs => p_seconds) then 1 else least(limits.request_count + 1, p_max + 1) end,
    began_at = case when now() >= limits.began_at + make_interval(secs => p_seconds) then now() else limits.began_at end
  returning request_count into total;
  return total <= p_max;
end;
$$;
revoke all on function public.cs_allow_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.cs_allow_request(text, integer, integer) to service_role;
commit;
