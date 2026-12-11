-- The API enforces the same provenance as the private form.
create policy synchronized_weight_only on public.anthropometry
  as restrictive for insert to authenticated
  with check (
    (weight_kg is null and other_measurements->>'weight_reading_id' is null)
    or exists (
      select 1 from public.weight_readings as reading
      where reading.id::text = anthropometry.other_measurements->>'weight_reading_id'
        and reading.user_id = anthropometry.user_id
        and reading.source = 'health_export_kit'
        and reading.weight_kg = anthropometry.weight_kg
    )
  );
