import {recordedEnergy,type DailyEnergy} from '../../src/domain/health-import.mjs';

type Weight = {id:string; measured_at:string; weight_kg:number};
const value = (n:number|null) => n === null ? '—' : n.toLocaleString('pt-BR',{maximumFractionDigits:1});

export function HealthHistory({weights,energy,unavailable,timezone}:{
  weights:Weight[]; energy:DailyEnergy[]; unavailable:boolean; timezone:string;
}) {
  const weightDate = new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:timezone});
  return <>
    {unavailable && <p role="alert">Parte do histórico está temporariamente indisponível.</p>}
    <section className="panel">
      <h2>Histórico de peso</h2>
      {weights.length ? <div className="data-table"><table>
        <thead><tr><th scope="col">Pesagem ({timezone})</th><th scope="col">Peso (kg)</th></tr></thead>
        <tbody>{weights.map(row=><tr key={row.id}><td>{weightDate.format(new Date(row.measured_at))}</td><td>{value(row.weight_kg)}</td></tr>)}</tbody>
      </table></div> : <p>Nenhuma pesagem sincronizada.</p>}
    </section>
    <section className="panel">
      <h2>Energia registrada</h2>
      {energy.length ? <div className="data-table"><table>
        <thead><tr><th scope="col">Data</th><th scope="col">Ativa (kcal)</th><th scope="col">Repouso (kcal)</th>
          <th scope="col">Total (kcal)</th><th scope="col">Cobertura</th></tr></thead>
        <tbody>{energy.map(row=><tr key={row.local_date+row.timezone}>
          <td>{row.local_date.split('-').reverse().join('/')}<br /><small>{row.timezone}</small></td>
          <td>{value(row.active_kcal)}</td><td>{value(row.resting_kcal)}</td><td>{value(recordedEnergy(row))}</td>
          <td>{{unknown:'Desconhecida',partial:'Parcial',reported_full_day:'Dia completo informado'}[row.coverage]}</td>
        </tr>)}</tbody>
      </table></div> : <p>Nenhum registro de energia sincronizado.</p>}
    </section>
  </>;
}
