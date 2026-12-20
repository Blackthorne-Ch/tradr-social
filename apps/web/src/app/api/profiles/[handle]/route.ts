import { profile } from '../../../../server/service';
import { json,route,sessionUser } from '../../../../server/http';
export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{handle:string}>}) {return route(async()=>json(await profile((await context.params).handle,(await sessionUser(request))?.id)));}
