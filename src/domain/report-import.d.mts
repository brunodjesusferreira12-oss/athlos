export type ReportPresentation = {version:1;summary?:string;series:{title:string;unit:string;style:'line'|'bars';points:{date:string;value:number|null}[]}[]};
export type ChatGPTReport = {
  schema_version: 1;
  report_id: string;
  revision: number;
  kind: 'daily' | 'weekly' | 'monthly';
  period_start: string;
  period_end: string;
  generated_at: string;
  title: string;
  body: string;
  indicators: Record<string,{value:number|null;unit:string}>;
  gaps: string[];
  recommendations: string[];
  provenance: {source:string;scope:string}[];
  presentation?: ReportPresentation;
};
export function parseChatGPTReport(input: unknown): ChatGPTReport;
export function parseReportPresentation(input: unknown): ReportPresentation;
