-- 1) updated_at ustawiany przez serwer przy każdej zmianie wiersza
--    (kursor synchronizacji opiera się na czasie serwera, nie telefonu).
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2) Realtime: powiadamiaj urządzenia o zmianach (RLS nadal obowiązuje).
do $$
declare
  t text;
begin
  foreach t in array array['categories', 'transactions', 'budgets', 'rules', 'accounts']
  loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format(
      'create trigger touch_updated_at before insert or update on public.%I
         for each row execute function public.touch_updated_at()', t);

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
