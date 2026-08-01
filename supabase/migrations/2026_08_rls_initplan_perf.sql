-- Performance: stop re-evaluating auth.*() once per row in RLS policies.
--
-- Supabase's linter (auth_rls_initplan) flagged orders_select_own and
-- loyalty_points_select_own. Called bare, auth.uid() / auth.jwt() are treated as
-- volatile and re-run for every candidate row; wrapping them in a scalar
-- subquery lets Postgres evaluate them once per statement as an InitPlan. Same
-- semantics, materially cheaper as the tables grow.
--
-- Policy logic is unchanged from 2026_07_orders_select_own_policy.sql and
-- 2026_07_loyalty_points.sql — only the auth call sites are wrapped.
-- Safe to run multiple times.

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or lower(email) = lower((select auth.jwt() ->> 'email'))
  );

drop policy if exists loyalty_points_select_own on public.loyalty_points;
create policy loyalty_points_select_own on public.loyalty_points
  for select using ((select auth.uid()) = user_id);
