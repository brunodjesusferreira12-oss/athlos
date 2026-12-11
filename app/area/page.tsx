import {PushSettings} from './push';
import {Performance, Recovery, type RecoveryEntry} from './sports';
import type {SportsRow} from '../../src/domain/sports-summary.mjs';
import {Calendar, Nutrition, type CalendarEvent, type Plan} from './planning';
import {Reports, type Report} from './reports';
import {HealthHistory} from './health';
import {recordedEnergy,type DailyEnergy} from '../../src/domain/health-import.mjs';
import {Assessment, type Evaluation} from './assessment';
import {requireAthlete} from '../../src/auth/server';
import {logout} from './actions';
import Dashboard from './dashboard';
import {Profile, type ProfileValues} from './profile';

export const dynamic = 'force-dynamic';

export default async function PrivateArea({searchParams}:{searchParams: Promise<{session?: string}>}) {
  const {client,user} = await requireAthlete();
  const {session} = await searchParams;
  const [profile, weights, history, energy, reports, reads, plans, approvals, events, observations, diary, receipts] = await Promise.all([
    client.from('profiles').select('height_cm,birth_date,equation_sex,timezone').eq('user_id',user.id).maybeSingle<ProfileValues>(),
    client.from('weight_readings').select('id,measured_at,weight_kg').eq('user_id',user.id)
      .eq('source','health_export_kit').order('measured_at',{ascending:false}).limit(100),
    client.from('anthropometry').select('id,measured_at,protocol_version,weight_kg,other_measurements')
      .eq('user_id',user.id).order('measured_at',{ascending:false}).limit(100).returns<Evaluation[]>(),
    client.from('daily_energy').select('local_date,timezone,active_kcal,resting_kcal,coverage,exported_at')
      .eq('user_id',user.id).order('local_date',{ascending:false}).limit(90).returns<DailyEnergy[]>(),
    client.from('reports').select('id,kind,period_start,period_end,revision,title,body,indicators,provenance,details')
      .eq('user_id',user.id).order('period_end',{ascending:false}).order('revision',{ascending:false}).limit(30).returns<Report[]>(),
    client.from('report_reads').select('report_id').eq('user_id',user.id),
    client.from('nutrition_plans').select('id,month_start,revision,content').eq('user_id',user.id)
      .order('month_start',{ascending:false}).order('revision',{ascending:false}).limit(100).returns<Plan[]>(),
    client.from('nutrition_approvals').select('plan_id,approved_at').eq('user_id',user.id),
    client.from('calendar_events').select('id,event_date,title,objective,completed,result,kind').eq('user_id',user.id)
      .order('event_date').order('id').limit(250).returns<CalendarEvent[]>(),
    client.from('sports_observations').select('source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data')
      .eq('user_id',user.id).neq('kind','hrv_sample').order('local_date',{ascending:false}).limit(750).returns<SportsRow[]>(),
    client.from('recovery_entries').select('local_date,fatigue,exertion,discomfort').eq('user_id',user.id)
      .order('local_date',{ascending:false}).limit(90).returns<RecoveryEntry[]>(),
    client.from('import_receipts').select('source,received_at').eq('user_id',user.id)
      .order('received_at',{ascending:false}).limit(100),
  ]);
  let timezone = profile.data?.timezone ?? 'America/Fortaleza';
  try { new Intl.DateTimeFormat('pt-BR',{timeZone:timezone}); } catch { timezone = 'America/Fortaleza'; }
  const health = <HealthHistory weights={weights.data ?? []} energy={energy.data ?? []} unavailable={Boolean(weights.error || energy.error)} timezone={timezone} />;
  const parts = new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
  const today = ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value).join('-');
  const nutrition = <Nutrition plans={plans.data ?? []} approved={approvals.data ?? []} today={today} unavailable={Boolean(plans.error || approvals.error)} />;
  const calendar = <Calendar events={events.data ?? []} today={today} unavailable={Boolean(events.error)} />;
  const goals = (events.data ?? []).filter(event=>['goal','competition'].includes(event.kind)&&event.event_date>=today).slice(0,10);
  const performance = <Performance rows={observations.data ?? []} today={today} events={goals} unavailable={Boolean(observations.error || events.error || observations.data?.length===750)} />;
  const recovery = <Recovery rows={observations.data ?? []} entries={diary.data ?? []} today={today} unavailable={Boolean(observations.error || diary.error || observations.data?.length===750)} />;
  const latestWeight = weights.data?.[0];
  const latestEnergy = energy.data?.[0];
  const latestHrv = observations.data?.find(row=>row.kind==='hrv');
  const latestResting = observations.data?.find(row=>row.kind==='resting_hr');
  const timestamp = new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short',timeStyle:'short'});
  const metrics = [
    {label:'Peso corporal',value:latestWeight?.weight_kg,unit:'kg',
      date:latestWeight?.measured_at ? timestamp.format(new Date(latestWeight.measured_at)) : null,error:weights.error},
    {label:'Energia registrada',value:latestEnergy ? recordedEnergy(latestEnergy) : null,unit:'kcal',
      date:latestEnergy?.local_date,error:energy.error},
    {label:'HRV diária',value:latestHrv?.data.value,unit:'ms',date:latestHrv?.local_date,error:observations.error},
    {label:'FC de repouso',value:latestResting?.data.value,unit:'bpm',date:latestResting?.local_date,error:observations.error},
  ];
  const overview = <div className="grid">{metrics.map(metric=><section className="panel metric" key={metric.label}>
    <span>{metric.label}</span>
    <strong>{typeof metric.value==='number' ? metric.value.toLocaleString('pt-BR',{maximumFractionDigits:1})+' '+metric.unit : '—'}</strong>
    <small>{metric.error ? 'Indisponível agora' : typeof metric.value==='number' ? metric.date :
      metric.date ? 'Registro incompleto · '+metric.date : 'Nenhum dado sincronizado'}</small>
  </section>)}</div>;
  return <Dashboard overview={overview} performance={performance} recovery={recovery} nutrition={nutrition} calendar={calendar} reports={<Reports reports={reports.data ?? []} read={reads.data?.map(row=>row.report_id) ?? []} unavailable={Boolean(reports.error || reads.error)} />} health={health} assessment={<Assessment weights={weights.data ?? []} history={history.data ?? []} available={!weights.error && !history.error} />} account={
    <>
      <section className="panel">
        <h2>Central de sincronização</h2>
        {receipts.error ? <p role="alert">Recibos temporariamente indisponíveis.</p> : <dl>
          {[['health_export_kit','Apple Saúde'],['hypertro','Hypertro'],['chatgpt_report','Relatórios do ChatGPT'],['chatgpt_nutrition','Propostas nutricionais']].map(([source,label])=>{
            const latest = receipts.data.find(row=>row.source===source);
            return <div key={source}><dt>{label}</dt><dd>{latest ? new Intl.DateTimeFormat('pt-BR',{
              timeZone:timezone,dateStyle:'short',timeStyle:'short',
            }).format(new Date(latest.received_at)) : 'Nenhum recibo no histórico recente'}</dd></div>;
          })}
        </dl>}
        <p>O recibo indica a última entrega confirmada pelo ATHLOS.</p>
        <a href="/area/context" download>Baixar contexto privado para revisar antes do envio ao Drive</a>
      </section>
      <PushSettings publicKey={process.env.ATHLOS_VAPID_PRIVATE_KEY && process.env.ATHLOS_VAPID_SUBJECT ? process.env.ATHLOS_VAPID_PUBLIC_KEY ?? null : null} />
      {profile.error ? <p role="alert">O perfil está temporariamente indisponível.</p> : <Profile profile={profile.data} />}
      <section className="panel">
        <h2>Sessão</h2>
        {session === 'error' && <p role="alert">Não foi possível encerrar a sessão. Tente novamente.</p>}
        <form action={logout}><button className="secondary">Sair da conta</button></form>
      </section>
    </>
  } />;
}
