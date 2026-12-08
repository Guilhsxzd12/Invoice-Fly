begin;

alter policy "Owner can verify their access" on public.invoice_owner
  using ((select auth.uid()) = user_id and password_ready
    and ((select auth.jwt()) -> 'amr') @> '[{"method":"password"}]'::jsonb);

drop policy "Owner can finish password setup" on public.invoice_owner;
revoke update (password_ready) on public.invoice_owner from authenticated;

commit;
