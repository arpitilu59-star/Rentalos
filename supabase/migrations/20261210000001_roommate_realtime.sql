-- Existing participant SELECT policies also apply to realtime subscriptions.
do $$
declare rel text;
begin
  if exists (select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach rel in array array['roommate_threads','roommate_messages'] loop
      if not exists (select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=rel) then
        execute format('alter publication supabase_realtime add table public.%I',rel);
      end if;
    end loop;
  end if;
end $$;
