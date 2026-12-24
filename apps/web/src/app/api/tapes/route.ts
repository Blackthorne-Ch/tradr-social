import { metric,tapes } from '../../../server/service';
import { json,route,sessionUser } from '../../../server/http';
export const dynamic='force-dynamic';
export async function GET(request:Request){return route(async()=>{
  const user=await sessionUser(request),query=new URL(request.url).searchParams;
  const following=query.get('following')==='1';const id=query.get('id')??undefined;
  const rows=await tapes(user?.id,following,id);
  if(id&&rows[0]&&user&&rows[0].user.id!==user.id) await metric('others_tapes_opened');
  return json({tapes:rows,following});
});}
