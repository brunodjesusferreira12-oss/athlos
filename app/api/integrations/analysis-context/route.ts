import { NextRequest, NextResponse } from 'next/server';
import { hash, hasToken, reply } from '../../../../src/integrations/server';
import { loadAnalysisContext } from '../../../../src/server/load-analysis-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (process.env.ATHLOS_ANALYSIS_CONTEXT_ENABLED !== 'true') {
    return reply(503, { error: 'analysis_context_disabled' });
  }

  const expectedToken = process.env.ATHLOS_ANALYSIS_CONTEXT_TOKEN ?? '';
  const ownerId = process.env.ATHLOS_ANALYSIS_CONTEXT_OWNER_ID ?? '';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const serverKey = process.env.ATHLOS_SUPABASE_SERVER_KEY ?? '';

  if (
    expectedToken.length < 32 ||
    expectedToken !== expectedToken.trim() ||
    !ownerId ||
    !supabaseUrl ||
    !serverKey
  ) {
    return reply(500, { error: 'server_misconfigured' });
  }

  if (!hasToken(req, expectedToken)) {
    return reply(401, { error: 'unauthorized' });
  }

  const rawDays = Number(req.nextUrl.searchParams.get('days') ?? '365');
  const windowDays = Number.isFinite(rawDays) ? Math.min(730, Math.max(7, Math.trunc(rawDays))) : 365;

  const { payload } = await loadAnalysisContext({
    ownerId,
    windowDays,
    now: new Date(),
  });

  const body = JSON.stringify(payload, null, 2);
  const sha256 = hash(body).toString('hex');

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Athlos-Sha256': sha256,
      'X-Athlos-Schema': payload.schema_version,
    },
  });
}
