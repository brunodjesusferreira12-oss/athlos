const day = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.slice(0,10)===value;
const text = value => typeof value==='string' && value.trim().length>0 && value.length<=6000;

export function parseNutritionProposal(input) {
  if (!input || typeof input!=='object' || input.schema_version!==1 || typeof input.proposal_id!=='string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(input.proposal_id) || !Number.isSafeInteger(input.revision) ||
      input.revision<1 || input.revision>10000 || !day(input.month_start) || !input.month_start.endsWith('-01') ||
      !day(input.starts_on) || !day(input.ends_on) || input.starts_on.slice(0,7)!==input.month_start.slice(0,7) ||
      input.ends_on.slice(0,7)!==input.month_start.slice(0,7) || input.starts_on>input.ends_on ||
      !['goals','guidelines','strategy','hydration','context'].every(name=>text(input[name]))) {
    throw new Error('Invalid nutrition proposal');
  }
  return {schema_version:1,proposal_id:input.proposal_id,revision:input.revision,month_start:input.month_start,
    starts_on:input.starts_on,ends_on:input.ends_on,goals:input.goals,guidelines:input.guidelines,
    strategy:input.strategy,hydration:input.hydration,context:input.context};
}
