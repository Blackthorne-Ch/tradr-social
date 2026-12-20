import { readiness } from '../../../../server/health';
export const dynamic='force-dynamic';
export async function GET() {
  const ready=await readiness();
  return Response.json({status:ready?'ready':'unavailable'},{status:ready?200:503,headers:{'Cache-Control':'no-store'}});
}
