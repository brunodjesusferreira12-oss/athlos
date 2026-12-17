-- Migration: 20261217123500_body_composition_and_nutrition_daily.sql
-- Escopo: avaliacoes de composicao corporal (% gordura com faixa/confianca) e registro nutricional diario.
-- Nota: nao altera anthropometry, weight_readings, daily_energy, nutrition_plans nem nutrition_approvals.

BEGIN;

CREATE TABLE IF NOT EXISTS public.body_composition_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  measured_at timestamptz,
  method text NOT NULL
    CHECK (method IN ('us_navy', 'pollock_3', 'pollock_7', 'bia', 'dexa', 'bod_pod', 'visual_estimate')),
  weight_kg numeric(5,2) CHECK (weight_kg IS NULL OR (weight_kg > 20 AND weight_kg < 300)),
  height_cm numeric(5,2) CHECK (height_cm IS NULL OR (height_cm > 100 AND height_cm < 250)),
  neck_cm numeric(5,2) CHECK (neck_cm IS NULL OR (neck_cm > 20 AND neck_cm < 70)),
  waist_cm numeric(5,2) CHECK (waist_cm IS NULL OR (waist_cm > 40 AND waist_cm < 200)),
  hip_cm numeric(5,2) CHECK (hip_cm IS NULL OR (hip_cm > 50 AND hip_cm < 220)),
  -- Guarda dobras (mm), % agua BIA, nome do avaliador, condicao de jejum, equipamento, etc.
  raw_inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  bf_pct_estimate numeric(4,2) CHECK (bf_pct_estimate IS NULL OR bf_pct_estimate BETWEEN 2 AND 70),
  bf_range_low numeric(4,2) CHECK (bf_range_low IS NULL OR bf_range_low BETWEEN 2 AND 70),
  bf_range_high numeric(4,2) CHECK (bf_range_high IS NULL OR bf_range_high BETWEEN 2 AND 70),
  lean_mass_estimate_kg numeric(5,2) CHECK (lean_mass_estimate_kg IS NULL OR lean_mass_estimate_kg > 15),
  waist_to_height_ratio numeric(4,3) GENERATED ALWAYS AS (
    CASE
      WHEN waist_cm IS NOT NULL AND height_cm IS NOT NULL AND height_cm > 0
        THEN round(waist_cm / height_cm, 3)
      ELSE NULL
    END
  ) STORED,
  confidence text NOT NULL DEFAULT 'medium' CHECK (confidence IN ('low', 'medium', 'high')),
  standardization_ok boolean,
  source_label text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT body_comp_bf_range_chk
    CHECK (bf_range_low IS NULL OR bf_range_high IS NULL OR bf_range_low <= bf_range_high)
);

CREATE INDEX IF NOT EXISTS body_comp_user_date_idx
  ON public.body_composition_assessments (user_id, local_date DESC);

CREATE INDEX IF NOT EXISTS body_comp_user_method_date_idx
  ON public.body_composition_assessments (user_id, method, local_date DESC);

DROP TRIGGER IF EXISTS trg_body_comp_updated_at ON public.body_composition_assessments;
CREATE TRIGGER trg_body_comp_updated_at
  BEFORE UPDATE ON public.body_composition_assessments
  FOR EACH ROW EXECUTE FUNCTION public.athlos_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.nutrition_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  log_level text NOT NULL
    CHECK (log_level IN ('checklist', 'estimated_text_photo', 'macro_app_import', 'weighed_full')),
  is_estimated boolean NOT NULL DEFAULT true,
  confidence text NOT NULL DEFAULT 'low' CHECK (confidence IN ('low', 'medium', 'high')),
  calories_kcal numeric(7,1) CHECK (calories_kcal IS NULL OR (calories_kcal >= 0 AND calories_kcal <= 15000)),
  protein_g numeric(6,1) CHECK (protein_g IS NULL OR (protein_g >= 0 AND protein_g <= 1000)),
  carbs_g numeric(6,1) CHECK (carbs_g IS NULL OR (carbs_g >= 0 AND carbs_g <= 2000)),
  fat_g numeric(6,1) CHECK (fat_g IS NULL OR (fat_g >= 0 AND fat_g <= 500)),
  fiber_g numeric(5,1) CHECK (fiber_g IS NULL OR (fiber_g >= 0 AND fiber_g <= 250)),
  water_ml integer CHECK (water_ml IS NULL OR (water_ml >= 0 AND water_ml <= 20000)),
  sodium_mg integer CHECK (sodium_mg IS NULL OR (sodium_mg >= 0 AND sodium_mg <= 30000)),
  -- Campos de baixo atrito (check-in diario)
  check_protein_ok boolean,
  check_pre_post_carb_ok boolean,
  check_hydration_ok boolean,
  -- Combustivel intra-treino e hidratacao em calor/umidade
  intra_workout_carbs_g numeric(5,1) CHECK (intra_workout_carbs_g IS NULL OR intra_workout_carbs_g >= 0),
  sweat_loss_l numeric(4,2) CHECK (sweat_loss_l IS NULL OR sweat_loss_l >= 0),
  source_app text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_daily_user_date_key UNIQUE (user_id, local_date)
);

CREATE INDEX IF NOT EXISTS nutrition_daily_user_date_idx
  ON public.nutrition_daily (user_id, local_date DESC);

DROP TRIGGER IF EXISTS trg_nutrition_daily_updated_at ON public.nutrition_daily;
CREATE TRIGGER trg_nutrition_daily_updated_at
  BEFORE UPDATE ON public.nutrition_daily
  FOR EACH ROW EXECUTE FUNCTION public.athlos_touch_updated_at();

-- RLS
ALTER TABLE public.body_composition_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS body_comp_select_own ON public.body_composition_assessments;
CREATE POLICY body_comp_select_own
  ON public.body_composition_assessments FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS body_comp_insert_own ON public.body_composition_assessments;
CREATE POLICY body_comp_insert_own
  ON public.body_composition_assessments FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS body_comp_update_own ON public.body_composition_assessments;
CREATE POLICY body_comp_update_own
  ON public.body_composition_assessments FOR UPDATE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS nutrition_daily_select_own ON public.nutrition_daily;
CREATE POLICY nutrition_daily_select_own
  ON public.nutrition_daily FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS nutrition_daily_insert_own ON public.nutrition_daily;
CREATE POLICY nutrition_daily_insert_own
  ON public.nutrition_daily FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

DROP POLICY IF EXISTS nutrition_daily_update_own ON public.nutrition_daily;
CREATE POLICY nutrition_daily_update_own
  ON public.nutrition_daily FOR UPDATE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
  );

-- Grants explicitos (sem acesso para anon/PUBLIC)
REVOKE ALL ON TABLE public.body_composition_assessments FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.nutrition_daily FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON TABLE public.body_composition_assessments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.nutrition_daily TO authenticated;

GRANT ALL ON TABLE public.body_composition_assessments TO service_role;
GRANT ALL ON TABLE public.nutrition_daily TO service_role;

COMMIT;
