import {requireAthlete} from '../../../src/auth/server';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};

export async function GET(){
  const {client}=await requireAthlete();
  const result=await client.rpc('athlos_history_coverage');
  if(result.error) return Response.json({error:'coverage_unavailable'},{status:503,headers});
  return Response.json(result.data,{headers});
}
