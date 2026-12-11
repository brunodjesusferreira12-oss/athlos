-- A Supabase anonymous sign-in also receives the authenticated database role.
do $$
declare
  target text;
begin
  foreach target in array array[
    'profiles', 'weight_readings', 'anthropometry', 'daily_energy', 'reports',
    'report_reads', 'nutrition_plans', 'nutrition_approvals', 'import_receipts'
  ] loop
    execute format(
      'create policy permanent_athlete on public.%I as restrictive for all to authenticated
       using ((select auth.jwt()->>''is_anonymous'') = ''false'')
       with check ((select auth.jwt()->>''is_anonymous'') = ''false'')',
      target
    );
  end loop;
end
$$;
