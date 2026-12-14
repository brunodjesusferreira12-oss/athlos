import {createClient} from '@supabase/supabase-js';
import {writeFile} from 'node:fs/promises';

const destination=process.argv[2];
const endpoint='https://prkfodvlybonnjphhepm.supabase.co';
const key=process.env.HYPERTRO_PUBLISHABLE_KEY;
const token=process.env.HYPERTRO_ATHLETE_ACCESS_TOKEN;
if(!destination||!key||!token){
  console.error('Informe o caminho de saída e vincule a chave pública do Hypertro e o token da sessão do atleta ao executor.');
  process.exit(1);
}

try {
  const client=createClient(endpoint,key,{
    auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
    global:{headers:{Authorization:'Bearer '+token}},
  });
  const identity=await client.auth.getUser(token);
  if(identity.error||!identity.data.user||identity.data.user.is_anonymous) throw Error('session');
  const result=await client.from('workouts')
    .select('id,name,objective,notes,estimated_duration_minutes,days_of_week,workout_exercises(position,exercise_id,sets,target_reps_min,target_reps_max,target_weight_kg,rest_seconds,notes,exercises(name))')
    .eq('user_id',identity.data.user.id).order('id').limit(41);
  if(result.error||!result.data.length||result.data.length>40) throw Error('result');
  const workouts=result.data.map(row=>({
    id:row.id,weekdays:row.days_of_week,
    prescription:{name:row.name,objective:row.objective,notes:row.notes,duration_minutes:row.estimated_duration_minutes,
      exercises:[...row.workout_exercises].sort((a,b)=>a.position-b.position).map(exercise=>({
        name:exercise.exercises?.name,exercise_id:exercise.exercise_id,sets:exercise.sets,
        reps_min:exercise.target_reps_min,reps_max:exercise.target_reps_max,weight_kg:exercise.target_weight_kg,
        rest_seconds:exercise.rest_seconds,notes:exercise.notes,
      })),
    },
  }));
  if(workouts.some(row=>!row.prescription.exercises.length||row.prescription.exercises.some(exercise=>!exercise.name))) throw Error('catalogue');
  await writeFile(destination,JSON.stringify({schema_version:1,source:'hypertro_workouts',workouts},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log('Fichas base exportadas com acesso de leitura.');
} catch {
  console.error('A exportação não foi gravada. Confira a sessão, o catálogo e o caminho de saída.');
  process.exitCode=1;
}
