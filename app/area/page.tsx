import {Assessment, type Evaluation} from './assessment';
import {requireAthlete} from '../../src/auth/server';
import {logout} from './actions';
import Dashboard from './dashboard';
import {Profile, type ProfileValues} from './profile';

export const dynamic = 'force-dynamic';

export default async function PrivateArea({searchParams}:{searchParams: Promise<{session?: string}>}) {
  const {client,user} = await requireAthlete();
  const {session} = await searchParams;
  const [profile, weights, history] = await Promise.all([
    client.from('profiles').select('height_cm,birth_date,equation_sex,timezone').eq('user_id',user.id).maybeSingle<ProfileValues>(),
    client.from('weight_readings').select('id,measured_at,weight_kg').eq('user_id',user.id)
      .eq('source','health_export_kit').order('measured_at',{ascending:false}).limit(100),
    client.from('anthropometry').select('id,measured_at,protocol_version,weight_kg,other_measurements')
      .eq('user_id',user.id).order('measured_at',{ascending:false}).limit(100).returns<Evaluation[]>(),
  ]);
  return <Dashboard assessment={<Assessment weights={weights.data ?? []} history={history.data ?? []} available={!weights.error && !history.error} />} account={
    <>
      {profile.error ? <p role="alert">O perfil está temporariamente indisponível.</p> : <Profile profile={profile.data} />}
      <section className="panel">
        <h2>Sessão</h2>
        {session === 'error' && <p role="alert">Não foi possível encerrar a sessão. Tente novamente.</p>}
        <form action={logout}><button className="secondary">Sair da conta</button></form>
      </section>
    </>
  } />;
}
