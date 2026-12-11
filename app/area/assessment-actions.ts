'use server';

import {revalidatePath} from 'next/cache';
import {requireAthlete} from '../../src/auth/server';
import {calculateAnthropometry} from '../../src/domain/anthropometry.mjs';
import {bilateralFields, coreFields, extraFields} from '../../src/anthropometry/fields';

function measurement(form: FormData, name: string, min: number, max: number) {
  const value = form.get(name);
  if (value === '' || value === null) return null;
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return NaN;
  const number = Number(value);
  if (number < min || number > max || (name === 'age_years' && !Number.isInteger(number))) return NaN;
  return number;
}

export async function saveAssessment(_state: string, form: FormData) {
  const {client, user} = await requireAthlete(true);
  const instant = form.get('measured_at');
  const local = form.get('local_date_time');
  const sex = form.get('equation_sex');
  const weightId = form.get('weight_id');
  const invalid = 'Revise a data e os valores da avaliação.';
  if (typeof instant !== 'string' || typeof local !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ||
      new Date(instant).toJSON() !== instant || Date.parse(instant) > Date.now() ||
      (sex !== '' && sex !== 'male' && sex !== 'female') || typeof weightId !== 'string') return invalid;
  const offset = (Date.parse(local + 'Z') - Date.parse(instant)) / 60000;
  if (!Number.isInteger(offset) || offset < -840 || offset > 840 ||
      new Date(local + 'Z').toISOString().slice(0,16) !== local) return invalid;

  const core = Object.fromEntries(coreFields.map(([key,,,,min,max]) => [key,measurement(form,key,min,max)]));
  const extra = Object.fromEntries([
    ...extraFields.map(([key,,,,min,max]) => [key,measurement(form,key,min,max)]),
    ...bilateralFields.map(([key,min,max]) => [key,measurement(form,key,min,max)]),
  ]);
  const measures = [...Object.values(core), ...Object.values(extra)];
  if (measures.some(Number.isNaN) || (!weightId && measures.every(value => value === null))) return invalid;

  let weight: number | null = null;
  if (weightId) {
    if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(weightId)) return invalid;
    const {data,error} = await client.from('weight_readings').select('weight_kg')
      .eq('id',weightId).eq('user_id',user.id).eq('source','health_export_kit').maybeSingle();
    if (error || !data) return 'A pesagem sincronizada selecionada está indisponível.';
    weight = data.weight_kg;
  }

  const result = calculateAnthropometry({...core,weight_kg:weight,equation_sex:sex || null});
  const {error} = await client.from('anthropometry').insert({
    ...core,
    user_id: user.id,
    measured_at: instant,
    equation_sex: sex || null,
    weight_kg: weight,
    protocol_version: '1.0',
    other_measurements: {
      ...extra, local_date_time: local, utc_offset_minutes: offset, weight_reading_id: weightId || null,
      result,
    },
  });
  if (error?.code === '23505') return 'Já existe uma avaliação neste horário.';
  if (error) return 'Não foi possível salvar a avaliação.';
  revalidatePath('/area');
  return 'Avaliação salva.';
}
