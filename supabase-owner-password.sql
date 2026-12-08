begin;

alter table public.invoice_owner
  add column password_ready boolean not null default false;

grant select (password_ready), update (password_ready) on public.invoice_owner to authenticated;

alter policy "Owner can verify their access" on public.invoice_owner
  using ((select auth.uid()) = user_id and (
    ((select auth.jwt()) -> 'amr') @> '[{"method":"otp"}]'::jsonb or
    (password_ready and ((select auth.jwt()) -> 'amr') @> '[{"method":"password"}]'::jsonb)
  ));

create policy "Owner can finish password setup"
  on public.invoice_owner for update to authenticated
  using ((select auth.uid()) = user_id and not password_ready
    and ((select auth.jwt()) -> 'amr') @> '[{"method":"otp"}]'::jsonb)
  with check ((select auth.uid()) = user_id and password_ready
    and ((select auth.jwt()) -> 'amr') @> '[{"method":"otp"}]'::jsonb);

alter policy "Read own workspace" on public.invoice_workspace
  using ((select auth.uid()) = user_id and user_id in (
    select owner.user_id from public.invoice_owner owner where owner.password_ready
  ));

alter policy "Create own workspace" on public.invoice_workspace
  with check ((select auth.uid()) = user_id and user_id in (
    select owner.user_id from public.invoice_owner owner where owner.password_ready
  ));

alter policy "Update own workspace" on public.invoice_workspace
  using ((select auth.uid()) = user_id and user_id in (
    select owner.user_id from public.invoice_owner owner where owner.password_ready
  ))
  with check ((select auth.uid()) = user_id and user_id in (
    select owner.user_id from public.invoice_owner owner where owner.password_ready
  ));

commit;
