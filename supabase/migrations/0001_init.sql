-- Wydatki: tabele synchronizacji + Row Level Security.
-- Każda tabela: (user_id, id) = klucz główny, dane rekordu w kolumnie jsonb.
-- Dzięki temu zmiany pól w aplikacji nie wymagają zmiany schematu bazy.

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'transactions', 'budgets', 'rules', 'accounts']
  loop
    execute format($f$
      create table if not exists public.%1$I (
        user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
        id         text        not null,
        data       jsonb       not null,
        updated_at timestamptz not null default now(),
        deleted    boolean     not null default false,
        primary key (user_id, id)
      )
    $f$, t);

    -- RLS: bez polityk nikt nic nie widzi; poniżej dajemy dostęp tylko do własnych wierszy.
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format($f$
      create policy "own rows" on public.%1$I
        for all to authenticated
        using (user_id = (select auth.uid()))
        with check (user_id = (select auth.uid()))
    $f$, t);

    -- Dostęp do API tylko dla zalogowanych (anon = niezalogowany: brak dostępu).
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('create index if not exists %I on public.%I (user_id, updated_at)', t || '_sync_idx', t);
  end loop;
end $$;
