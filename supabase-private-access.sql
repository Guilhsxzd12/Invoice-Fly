begin;

create table public.invoice_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);

alter table public.invoice_owner enable row level security;
revoke all on public.invoice_owner from public, anon, authenticated;
grant select (user_id) on public.invoice_owner to authenticated;

create policy "Owner can verify their access" on public.invoice_owner
  for select to authenticated using ((select auth.uid()) = user_id);

-- An existing Supabase Auth account must be explicitly authorized by an admin.
-- With no authorized owner, the application is locked.

alter policy "Read own workspace" on public.invoice_workspace
  using ((select auth.uid()) = user_id and user_id in (select owner.user_id from public.invoice_owner owner));

alter policy "Create own workspace" on public.invoice_workspace
  with check ((select auth.uid()) = user_id and user_id in (select owner.user_id from public.invoice_owner owner));

alter policy "Update own workspace" on public.invoice_workspace
  using ((select auth.uid()) = user_id and user_id in (select owner.user_id from public.invoice_owner owner))
  with check ((select auth.uid()) = user_id and user_id in (select owner.user_id from public.invoice_owner owner));

commit;
