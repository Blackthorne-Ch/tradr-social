import { submitPlan } from '../../../../../server/service';
import { body,checkOrigin,json,planSchema,quota,requireUser,route } from '../../../../../server/http';
export const dynamic='force-dynamic';
export async function POST(request:Request,context:{params:Promise<{id:string}>}) {return route(async()=>{
  checkOrigin(request); const user=await requireUser(request);await quota(request,user.id,'plan');
  const input=planSchema.parse(await body(request));const {id}=await context.params;
  return json(await submitPlan(id,user.id,input),201);
});}
