alter policy "Owner can verify their access" on public.invoice_owner
  using ((select auth.uid()) = user_id
    and ((select auth.jwt()) -> 'amr') @> '[{"method":"otp"}]'::jsonb);
