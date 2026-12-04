-- Migration 120: storage growth for Grafana's Application Usage dashboard.
--
-- The Postgres dashboard shows one number, total database size. The things that actually grow are
-- uploaded files (attachments, recordings, feedback audio, scans, essays) and a few large jsonb
-- tables, and nothing showed which. Same rules as 092: SECURITY DEFINER, pinned search_path,
-- pg_monitor only, counts and sizes only (never object names, paths or owners).

-- Current footprint per storage bucket. Object size lives in metadata->>'size'.
create or replace function monitoring.app_storage_usage()
returns table (bucket text, objects bigint, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id,
         count(*),
         coalesce(sum(case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end), 0)::bigint
  from storage.objects o
  group by o.bucket_id
$$;

-- Bytes uploaded per UTC day and bucket, so growth has a slope and a spike has a date.
create or replace function monitoring.app_storage_daily(range_start timestamptz, range_end timestamptz)
returns table (day timestamptz, bucket text, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select date_bin(interval '1 day', o.created_at, timestamptz '2000-01-01 00:00:00+00'),
         o.bucket_id,
         coalesce(sum(case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end), 0)::bigint
  from storage.objects o
  where o.created_at between range_start and range_end
  group by 1, 2
  order by 1, 2
$$;

-- Largest tables in the public schema, indexes and TOAST included.
create or replace function monitoring.app_table_sizes(max_rows int default 15)
returns table (table_name text, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text, pg_total_relation_size(c.oid)::bigint
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
  order by 2 desc
  limit least(greatest(max_rows, 0), 50)
$$;

revoke all on function monitoring.app_storage_usage() from public;
revoke all on function monitoring.app_storage_daily(timestamptz, timestamptz) from public;
revoke all on function monitoring.app_table_sizes(int) from public;

grant execute on function monitoring.app_storage_usage() to pg_monitor;
grant execute on function monitoring.app_storage_daily(timestamptz, timestamptz) to pg_monitor;
grant execute on function monitoring.app_table_sizes(int) to pg_monitor;
