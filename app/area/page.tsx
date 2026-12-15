import {MyWeek,DayBrief,type Week,type Update,type PlanningRow,type DocumentState,type StrengthReview,type AdaptationRequest} from './my-week';
import {newestWeeks,scheduleWeek} from '../../src/domain/schedule';
import {StrengthBasePanel} from './strength-base-panel';
import {Overview} from './overview';
import {Evolution} from './evolution';
import {PushSettings} from './push';
import {Performance, Recovery, type RecoveryEntry} from './sports';
import type {SportsRow} from '../../src/domain/sports-summary.mjs';
import {shiftedDay} from '../../src/domain/sports-summary.mjs';
import {strengthReviewContext} from '../../src/domain/strength-review-context';
import type {BaseVersion,RoutineRevision} from '../../src/domain/strength-base';
import {Calendar, Nutrition, type CalendarEvent, type Plan} from './planning';
import {Reports, type Report} from './reports';
import {type DailyEnergy} from '../../src/domain/health-import.mjs';
import {Assessment, type Evaluation} from './assessment';
import {requireAthlete} from '../../src/auth/server';
import {InstallDiagnosis,InstallInstructions} from '../install';
import {logout} from './actions';
import Dashboard from './dashboard';
import {Profile, type ProfileValues} from './profile';
import SyncCoverage from './sync-coverage';

export const dynamic = 'force-dynamic';

export default async function PrivateArea({searchParams}:{searchParams: Promise<{session?: string}>}) {
  const {client,user} = await requireAthlete();
  const {session} = await searchParams;
  const recentStart=shiftedDay(new Date().toISOString().slice(0,10),-42);
  const [profile, weights, history, energy, reports, reads, plans, approvals, events, observations, diary, receipts, weeks, weekUpdates, weekMessages, weekDocuments, strengthReviews, bases, routine, adaptations] = await Promise.all([
    client.from('profiles').select('height_cm,birth_date,equation_sex,timezone').eq('user_id',user.id).maybeSingle<ProfileValues>(),
    client.from('weight_readings').select('id,measured_at,weight_kg').eq('user_id',user.id)
      .eq('source','health_export_kit').order('measured_at',{ascending:false}).limit(100),
    client.from('anthropometry').select('id,measured_at,protocol_version,weight_kg,height_cm,waist_natural_cm,hip_cm,neck_cm,other_measurements')
      .eq('user_id',user.id).order('measured_at',{ascending:false}).limit(100).returns<Evaluation[]>(),
    client.from('daily_energy').select('local_date,timezone,active_kcal,resting_kcal,coverage,exported_at')
      .eq('user_id',user.id).order('local_date',{ascending:false}).limit(90).returns<DailyEnergy[]>(),
    client.from('reports').select('id,external_id,kind,period_start,period_end,revision,generated_at,title,body,indicators,provenance,details')
      .eq('user_id',user.id).order('period_end',{ascending:false}).order('revision',{ascending:false}).limit(30).returns<Report[]>(),
    client.from('report_reads').select('report_id').eq('user_id',user.id),
    client.from('nutrition_plans').select('id,month_start,revision,content').eq('user_id',user.id)
      .order('month_start',{ascending:false}).order('revision',{ascending:false}).limit(100).returns<Plan[]>(),
    client.from('nutrition_approvals').select('plan_id,approved_at').eq('user_id',user.id),
    client.from('calendar_events').select('id,event_date,title,objective,completed,result,kind').eq('user_id',user.id)
      .order('event_date').order('id').limit(250).returns<CalendarEvent[]>(),
    client.from('sports_observations').select('source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data')
      .eq('user_id',user.id).gte('local_date',recentStart).neq('kind','hrv_sample').order('local_date',{ascending:false}).limit(750).returns<SportsRow[]>(),
    client.from('recovery_entries').select('local_date,fatigue,exertion,discomfort').eq('user_id',user.id)
      .order('local_date',{ascending:false}).limit(90).returns<RecoveryEntry[]>(),
    client.from('import_receipts').select('source,external_id,received_at').eq('user_id',user.id)
      .order('received_at',{ascending:false}).limit(100),
    client.from('sisrun_weeks').select('id,starts_on,ends_on,revision,sessions').eq('user_id',user.id)
      .order('starts_on',{ascending:false}).order('revision',{ascending:false}).limit(24).returns<Week[]>(),
    client.from('weekly_session_updates').select('id,week_id,session_index,state,workout_id,workout_source').eq('user_id',user.id)
      .order('id',{ascending:false}).limit(250).returns<Update[]>(),
    client.from('weekly_planning_messages').select('id,week_id,document').eq('user_id',user.id)
      .order('received_at',{ascending:false}).limit(60).returns<PlanningRow[]>(),
    client.from('sisrun_documents').select('imported_at,status,reasons,week_id').eq('user_id',user.id)
      .order('imported_at',{ascending:false}).limit(12).returns<DocumentState[]>(),
    client.from('weekly_strength_reviews').select('plan_id,session_id,decision').eq('user_id',user.id)
      .order('id',{ascending:false}).limit(1000).returns<StrengthReview[]>(),
    client.from('strength_base_versions').select('id,base_id,revision,source,document,effective_on').eq('user_id',user.id)
      .order('revision',{ascending:false}).limit(500).returns<BaseVersion[]>(),
    client.from('strength_routine_revisions').select('weekday,base_id,effective_on').eq('user_id',user.id)
      .order('effective_on',{ascending:false}).order('id',{ascending:false}).limit(250).returns<RoutineRevision[]>(),
    client.from('strength_adaptation_requests').select('id,week_id,session_index,session_date,base_version_id,reason').eq('user_id',user.id)
      .order('request_number',{ascending:false}).order('requested_at',{ascending:false}).limit(100).returns<AdaptationRequest[]>(),
  ]);
  let timezone = profile.data?.timezone ?? 'America/Fortaleza';
  try { new Intl.DateTimeFormat('pt-BR',{timeZone:timezone}); } catch { timezone = 'America/Fortaleza'; }
  const parts = new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
  const today = ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value).join('-');
  const historyRevision=receipts.data?.[0]?.received_at??'';
  const goals=(events.data??[]).filter(event=>event.kind==='goal'||event.kind==='competition');
  const agendaRevision=[historyRevision,weekUpdates.data?.[0]?.id,strengthReviews.data?.[0]?.decision,
    strengthReviews.data?.length,adaptations.data?.[0]?.id].join('|');
  const performance=<Performance today={today} revision={historyRevision} events={goals} unavailable={Boolean(events.error)}/>;
  const recovery=<Recovery today={today} revision={historyRevision}/>;
  const unread=reads.error||reports.error?null:(reports.data??[]).filter(report=>!reads.data?.some(row=>row.report_id===report.id)).length;
  const dateLabel=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'full'}).format(new Date());
  const upcoming=(events.data??[]).filter(event=>event.event_date>=today&&!event.completed);
  const schedule={weeks:weeks.data??[],updates:weekUpdates.data??[],messages:weekMessages.data??[],workouts:observations.data??[],
    reviews:strengthReviews.data??[],baseVersions:bases.data??[],routine:routine.data??[],adaptationRequests:adaptations.data??[]};
  const latest=newestWeeks(schedule.weeks).find(week=>week.starts_on<=today&&week.ends_on>=today);
  const upcomingWeek=newestWeeks(schedule.weeks).find(week=>week.starts_on>today);
  const spotlight=latest??upcomingWeek;
  const sessions=spotlight?scheduleWeek(spotlight,schedule,today):[];
  const meals=[...new Set(sessions.filter(item=>item.item.date===today).flatMap(item=>
    item.item.kind==='coach'?['running' as const]:item.item.kind==='strength_placeholder'?['strength' as const]:item.item.kind==='rest'?['rest' as const]:[]))];
  const nutrition=<Nutrition plans={plans.data??[]} approved={approvals.data??[]} today={today}
    dayTopics={meals} unavailable={Boolean(plans.error||approvals.error)}/>;
  const reportDates=new Map((receipts.data??[]).filter(row=>row.source==='chatgpt_report').map(row=>[row.external_id,row.received_at]));
  const reportList=(reports.data??[]).map(row=>({...row,received_at:row.external_id?reportDates.get(row.external_id+':'+row.revision):undefined}));
  const strengthContext=observations.error||diary.error?null:strengthReviewContext(today,observations.data??[],diary.data??[]);
  const views = {
    week:<MyWeek data={schedule} revision={agendaRevision}
      exceptions={weekDocuments.data?.filter(item=>item.status==='review')??[]} today={today}
      reviewUnavailable={Boolean(strengthReviews.error)}
      basesUnavailable={Boolean(bases.error||routine.error||adaptations.error)}
      strengthContext={strengthContext}
      competitions={events.data?.filter(event=>event.kind==='competition')??[]}
      unavailable={Boolean(weeks.error||weekUpdates.error||weekMessages.error||weekDocuments.error||observations.error)}/>,
    bases:<div className="module-stack"><a href="#week">Voltar a Minha Semana</a>
      <StrengthBasePanel versions={schedule.baseVersions} routine={schedule.routine} today={today} unavailable={Boolean(bases.error||routine.error)}/></div>,
    home:<div className="module-stack"><Overview training={<DayBrief sessions={sessions} today={today}/>} weights={weights.data??[]} energy={energy.data??[]}
      rows={observations.data??[]} reports={reportList} events={upcoming} today={today}
      attention={sessions.filter(row=>row.item.date&&row.item.date>=today&&row.adaptation?.proposal&&!row.adaptation.approved).length}
      recommendations={strengthContext?.recommendations??[]} unavailable={Boolean(weights.error||energy.error||observations.error||reports.error)}/></div>,
    evolution:<Evolution today={today} timezone={timezone} revision={historyRevision}/>,
    sports:performance,recovery,nutrition,calendar:<Calendar today={today} revision={agendaRevision} goals={goals.filter(event=>event.kind==='goal')}/>,
    reports:<Reports reports={reportList} read={reads.data?.map(row=>row.report_id)??[]} unavailable={Boolean(reports.error||reads.error)}/>,
    body:<Assessment weights={weights.data??[]} history={history.data??[]} available={!weights.error&&!history.error}/>,
    sync:      <section className="panel">
        <h2>Central de sincronização</h2>
        <SyncCoverage today={today} timezone={timezone} revision={historyRevision}/>
        <div className="sync-row"><strong>SisRUN</strong><span>{weekDocuments.data?.[0]?
          new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short',timeStyle:'short'}).format(new Date(weekDocuments.data[0].imported_at))+
          (weekDocuments.data[0].status==='review'?' · Revisão necessária':' · Recebido'):'Aguardando importação'}</span></div>
        {latest&&<p>Semana de {latest.starts_on.split('-').reverse().join('/')} · Revisão {latest.revision}</p>}
        <p>O recibo indica a última entrega confirmada pelo ATHLOS.</p>
        <a href="/area/context" download>Baixar contexto privado para revisar antes do envio ao Drive</a>
        <InstallDiagnosis/>
      </section>,
    settings:<div className="module-stack">
      <details className="panel report" open><summary>Perfil do atleta</summary>
        {profile.error ? <p role="alert">O perfil está temporariamente indisponível.</p> : <Profile profile={profile.data} />}
      </details>
      <details className="panel report"><summary>Notificações</summary>
        <PushSettings publicKey={process.env.ATHLOS_VAPID_PRIVATE_KEY && process.env.ATHLOS_VAPID_SUBJECT ? process.env.ATHLOS_VAPID_PUBLIC_KEY ?? null : null} />
      </details>
      <section className="panel">
        <h2>Segurança da sessão</h2>
        {process.env.ATHLOS_EMAIL_RECOVERY_ENABLED==='true'&&<p><a href="/login/recovery">Recuperar acesso</a></p>}
        {session === 'error' && <p role="alert">Não foi possível encerrar a sessão. Tente novamente.</p>}
        <form action={logout}><button className="secondary">Sair da conta</button></form>
      </section>
      <section className="panel"><h2>Sobre o ATHLOS</h2><p>A ciência da evolução. · v{process.env.npm_package_version ?? '0.3.0'}</p>
        <a href="#sync">Ver conexões e sincronização</a>
        <InstallInstructions/>
      </section>
    </div>,
  };
  return <Dashboard views={views} today={dateLabel} unread={unread}/>;
}
