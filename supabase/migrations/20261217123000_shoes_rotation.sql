-- Migration: 20261217123000_shoes_rotation.sql
-- Escopo: rodizio de tenis, vinculo por sessao e resumo de quilometragem/joelho lateral.
-- Nota: nao altera tabelas existentes (sports_observations, anthropometry, etc.).

BEGIN;

CREATE OR REPLACE FUNCTION public.athlos_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.athlos_touch_updated_at() FROM PUBLIC, anon;

CREATE TABLE IF NOT EXISTS public.shoes_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug text NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  status text NOT NULL
    CHECK (status IN ('active', 'race_only_preserve', 'reserve', 'retired')),
  role text NOT NULL
    CHECK (role IN (
      'daily_trainer',
      'super_trainer_versatile',
      'carbon_speed_trainer',
      'race_super_shoe',
      'recovery_cushion',
      'trail',
      'strength_only'
    )),
  midsole_foam text,
  plate text NOT NULL DEFAULT 'none',
  drop_mm numeric(4,1) CHECK (drop_mm IS NULL OR (drop_mm >= 0 AND drop_mm <= 20)),
  stack_heel_mm numeric(4,1) CHECK (stack_heel_mm IS NULL OR (stack_heel_mm >= 10 AND stack_heel_mm <= 60)),
  stack_forefoot_mm numeric(4,1) CHECK (stack_forefoot_mm IS NULL OR (stack_forefoot_mm >= 5 AND stack_forefoot_mm <= 55)),
  stack_note text,
  weight_g_ref integer CHECK (weight_g_ref IS NULL OR (weight_g_ref >= 100 AND weight_g_ref <= 600)),
  outsole text,
  wet_grip text CHECK (wet_grip IS NULL OR wet_grip IN ('low', 'medium', 'high', 'very_high')),
  breathability text CHECK (breathability IS NULL OR breathability IN ('low', 'medium', 'medium_high', 'high', 'very_high')),
  stability_profile text,
  baseline_km numeric(8,2) NOT NULL DEFAULT 0 CHECK (baseline_km >= 0),
  km_as_of date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Fortaleza')::date),
  km_is_estimate boolean NOT NULL DEFAULT false,
  optimal_km_min numeric(8,2) CHECK (optimal_km_min IS NULL OR optimal_km_min >= 0),
  optimal_km_max numeric(8,2) CHECK (optimal_km_max IS NULL OR optimal_km_max >= 0),
  training_usable_km_max numeric(8,2) CHECK (training_usable_km_max IS NULL OR training_usable_km_max >= 0),
  preferred_sessions text[] NOT NULL DEFAULT '{}'::text[],
  avoid_conditions text[] NOT NULL DEFAULT '{}'::text[],
  notes text,
  retired_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shoes_inventory_user_slug_key UNIQUE (user_id, slug),
  CONSTRAINT shoes_inventory_optimal_range_chk
    CHECK (optimal_km_min IS NULL OR optimal_km_max IS NULL OR optimal_km_min <= optimal_km_max)
);

CREATE INDEX IF NOT EXISTS shoes_inventory_user_status_idx
  ON public.shoes_inventory (user_id, status);

DROP TRIGGER IF EXISTS trg_shoes_inventory_updated_at ON public.shoes_inventory;
CREATE TRIGGER trg_shoes_inventory_updated_at
  BEFORE UPDATE ON public.shoes_inventory
  FOR EACH ROW EXECUTE FUNCTION public.athlos_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.shoe_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shoe_id uuid NOT NULL REFERENCES public.shoes_inventory(id) ON DELETE RESTRICT,
  -- Referencia logica opcional para sports_observations sem FK rigida (evita dependencia de PK/revisao).
  observation_id uuid,
  -- Chave deterministica sugerida: '<source>:<local_date>:<started_at_iso>'
  external_workout_key text,
  local_date date NOT NULL,
  workout_kind text NOT NULL DEFAULT 'running'
    CHECK (workout_kind IN ('running', 'race', 'strength', 'treadmill', 'trail', 'other')),
  session_category text,
  distance_km numeric(7,3) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  -- true = corrida ja embutida em shoes_inventory.baseline_km (nao soma novamente).
  counted_in_baseline boolean NOT NULL DEFAULT false,
  surface text CHECK (surface IS NULL OR surface IN (
    'road_dry', 'road_wet', 'track', 'treadmill', 'dirt_gravel', 'mixed'
  )),
  comfort_score smallint CHECK (comfort_score IS NULL OR comfort_score BETWEEN 1 AND 10),
  lateral_knee_pain smallint CHECK (lateral_knee_pain IS NULL OR lateral_knee_pain BETWEEN 0 AND 10),
  feel_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS shoe_assignments_user_ext_key_uidx
  ON public.shoe_assignments (user_id, external_workout_key)
  WHERE external_workout_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS shoe_assignments_user_date_idx
  ON public.shoe_assignments (user_id, local_date DESC);

CREATE INDEX IF NOT EXISTS shoe_assignments_shoe_date_idx
  ON public.shoe_assignments (shoe_id, local_date DESC);

DROP TRIGGER IF EXISTS trg_shoe_assignments_updated_at ON public.shoe_assignments;
CREATE TRIGGER trg_shoe_assignments_updated_at
  BEFORE UPDATE ON public.shoe_assignments
  FOR EACH ROW EXECUTE FUNCTION public.athlos_touch_updated_at();

-- RLS (mesmo padrao do ATHLOS: auth.uid() = user_id, bloqueando sessao anonima)
ALTER TABLE public.shoes_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shoe_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shoes_inventory_select_own ON public.shoes_inventory;
CREATE POLICY shoes_inventory_select_own
  ON public.shoes_inventory FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS shoes_inventory_insert_own ON public.shoes_inventory;
CREATE POLICY shoes_inventory_insert_own
  ON public.shoes_inventory FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS shoes_inventory_update_own ON public.shoes_inventory;
CREATE POLICY shoes_inventory_update_own
  ON public.shoes_inventory FOR UPDATE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS shoe_assignments_select_own ON public.shoe_assignments;
CREATE POLICY shoe_assignments_select_own
  ON public.shoe_assignments FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS shoe_assignments_insert_own ON public.shoe_assignments;
CREATE POLICY shoe_assignments_insert_own
  ON public.shoe_assignments FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    AND EXISTS (
      SELECT 1 FROM public.shoes_inventory si
      WHERE si.id = shoe_id AND si.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS shoe_assignments_update_own ON public.shoe_assignments;
CREATE POLICY shoe_assignments_update_own
  ON public.shoe_assignments FOR UPDATE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    AND EXISTS (
      SELECT 1 FROM public.shoes_inventory si
      WHERE si.id = shoe_id AND si.user_id = (SELECT auth.uid())
    )
  );

-- Grants explicitos (sem acesso para anon/PUBLIC)
REVOKE ALL ON TABLE public.shoes_inventory FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.shoe_assignments FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON TABLE public.shoes_inventory TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.shoe_assignments TO authenticated;

GRANT ALL ON TABLE public.shoes_inventory TO service_role;
GRANT ALL ON TABLE public.shoe_assignments TO service_role;

-- View consolidada com security_invoker para respeitar RLS automaticamente (Postgres 15+)
CREATE OR REPLACE VIEW public.v_shoes_mileage_summary
WITH (security_invoker = true) AS
WITH agg AS (
  SELECT
    si.id,
    si.user_id,
    si.slug,
    si.brand,
    si.model,
    si.status,
    si.role,
    si.midsole_foam,
    si.plate,
    si.drop_mm,
    si.stack_heel_mm,
    si.stack_forefoot_mm,
    si.weight_g_ref,
    si.wet_grip,
    si.breathability,
    si.stability_profile,
    si.baseline_km,
    si.km_as_of,
    si.km_is_estimate,
    si.optimal_km_min,
    si.optimal_km_max,
    si.training_usable_km_max,
    si.preferred_sessions,
    si.avoid_conditions,
    si.retired_at,
    coalesce(sum(sa.distance_km) FILTER (WHERE NOT sa.counted_in_baseline), 0)::numeric(8,2) AS tracked_km_after_baseline,
    (si.baseline_km + coalesce(sum(sa.distance_km) FILTER (WHERE NOT sa.counted_in_baseline), 0))::numeric(8,2) AS total_km,
    max(sa.local_date) AS last_used_date,
    count(sa.id) FILTER (WHERE NOT sa.counted_in_baseline) AS logged_runs_after_baseline,
    round(avg(sa.comfort_score), 1) AS avg_comfort,
    max(sa.lateral_knee_pain) FILTER (
      WHERE sa.local_date >= ((now() AT TIME ZONE 'America/Fortaleza')::date - 29)
    ) AS max_lateral_knee_pain_30d
  FROM public.shoes_inventory si
  LEFT JOIN public.shoe_assignments sa
    ON sa.shoe_id = si.id AND sa.user_id = si.user_id
  GROUP BY si.id
)
SELECT
  a.*,
  CASE
    WHEN a.optimal_km_max IS NOT NULL AND a.optimal_km_max > 0
      THEN round((a.total_km / a.optimal_km_max) * 100, 1)
    ELSE NULL
  END AS pct_of_optimal_max,
  CASE
    WHEN a.status = 'retired' THEN 'retired'
    WHEN a.role = 'strength_only' THEN 'strength_only'
    WHEN a.status = 'race_only_preserve' AND a.optimal_km_min IS NOT NULL AND a.total_km >= a.optimal_km_min
      THEN 'preserve_near_peak_limit'
    WHEN a.status = 'race_only_preserve' THEN 'preserve_race_only'
    WHEN a.optimal_km_max IS NOT NULL AND a.total_km >= a.optimal_km_max THEN 'past_optimal'
    WHEN a.optimal_km_max IS NOT NULL AND a.total_km >= a.optimal_km_max * 0.85 THEN 'approaching_limit'
    ELSE 'ok'
  END AS alert_status
FROM agg a;

REVOKE ALL ON TABLE public.v_shoes_mileage_summary FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.v_shoes_mileage_summary TO authenticated, service_role;

COMMIT;
