import { follow } from '../../../../../server/service';
import { checkOrigin,json,quota,requireUser,route } from '../../../../../server/http';
export const dynamic='force-dynamic';
async function change(request:Request,context:{params:Promise<{handle:string}>},enabled:boolean){return route(async()=>{
  checkOrigin(request);const user=await requireUser(request);await quota(request,user.id,'follow');
  return json(await follow((await context.params).handle,user.id,enabled));
});}
export async function POST(request:Request,context:{params:Promise<{handle:string}>}){return change(request,context,true);}
export async function DELETE(request:Request,context:{params:Promise<{handle:string}>}){return change(request,context,false);}
