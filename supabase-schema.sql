create table public.invoice_workspace (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object')
);

alter table public.invoice_workspace enable row level security;
revoke all on public.invoice_workspace from anon, authenticated;
grant select, insert, update on public.invoice_workspace to authenticated;

create policy "Read own workspace" on public.invoice_workspace
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own workspace" on public.invoice_workspace
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own workspace" on public.invoice_workspace
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
