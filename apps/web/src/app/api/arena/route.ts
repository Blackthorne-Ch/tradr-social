import { arena } from '../../../server/service';
import { json,route,sessionUser } from '../../../server/http';
export const dynamic='force-dynamic';
export async function GET(request:Request){return route(async()=>json(await arena(await sessionUser(request))));}
