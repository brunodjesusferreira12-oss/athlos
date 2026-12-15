const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(value).toJSON()?.slice(0,10) === value;
const string = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const array = (value, max, valid) => Array.isArray(value) && value.length <= max && value.every(valid);
const object = value => typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseReportPresentation(value) {
  if (!object(value) || value.version !== 1 ||
      (value.summary !== undefined && !string(value.summary,8000)) ||
      !Array.isArray(value.series)) throw new Error('Invalid report presentation');
  for (const series of value.series) {
    if (!object(series) || !string(series.title,200) || !string(series.unit,24) ||
        !['line','bars'].includes(series.style) || !Array.isArray(series.points) || !series.points.length ||
        !series.points.every((point,index,points) => object(point) && day(point.date) &&
          (point.value === null || Number.isFinite(point.value)) && (!index || point.date>points[index-1].date))) {
      throw new Error('Invalid report series');
    }
  }
  const series=value.series.map(({title,unit,style,points})=>({title,unit,style,
    points:points.map(({date,value})=>({date,value}))}));
  return {version:1,...(value.summary === undefined ? {} : {summary:value.summary}),series};
}

export function parseChatGPTReport(input) {
  if (!object(input) || input.schema_version !== 1 ||
      typeof input.report_id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.report_id) ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 || input.revision > 10000 ||
      !['daily','weekly','monthly'].includes(input.kind) ||
      !day(input.period_start) || !day(input.period_end) || input.period_end < input.period_start ||
      typeof input.generated_at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(input.generated_at) ||
      !day(input.generated_at.slice(0,10)) || !Number.isFinite(Date.parse(input.generated_at)) ||
      !string(input.title,200) || !string(input.body,100000) ||
      !array(input.recommendations,50,item => string(item,2000)) ||
      !array(input.gaps,50,item => string(item,1000)) ||
      !array(input.provenance,50,item => object(item) && string(item.source,120) && string(item.scope,500)) ||
      !object(input.indicators) || Object.keys(input.indicators).length > 80) throw new Error('Invalid report');

  const indicators = Object.fromEntries(Object.entries(input.indicators).map(([key,item]) => {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(key) || !object(item) ||
        !(item.value === null || Number.isFinite(item.value)) || !string(item.unit,24)) throw new Error('Invalid indicator');
    return [key,{value:item.value,unit:item.unit}];
  }));
  return {
    schema_version:1, report_id:input.report_id, revision:input.revision, kind:input.kind,
    period_start:input.period_start, period_end:input.period_end, generated_at:new Date(input.generated_at).toISOString(),
    title:input.title, body:input.body, indicators, gaps:input.gaps, recommendations:input.recommendations,
    provenance:input.provenance.map(({source,scope})=>({source,scope})),
    ...(input.presentation === undefined ? {} : {presentation:parseReportPresentation(input.presentation)}),
  };
}
