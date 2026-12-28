import {convertFromProvider,parseCurrencyEstimateRequest} from "../../../lib/region/currency-estimate";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const providerUrl="https://open.er-api.com/v6/latest/GHS";
const unavailable=()=>Response.json({message:"Currency estimate temporarily unavailable."},{status:503,headers:{"Cache-Control":"no-store"}});
/** Only return the converted requested amounts, never redistribute a rate table.
 * Upstream data is shared/cached by Next; the open provider refreshes daily. */
export async function GET(request:Request){
 const input=parseCurrencyEstimateRequest(new URL(request.url).searchParams);
 if(!input)return Response.json({message:"Invalid currency estimate request."},{status:400,headers:{"Cache-Control":"no-store"}});
 try{
  const response=await fetch(providerUrl,{next:{revalidate:3600},headers:{Accept:"application/json"},signal:AbortSignal.timeout(7000)});
  if(!response.ok)return unavailable();
  const result=convertFromProvider(await response.json(),input);
  if(!result)return unavailable();
  return Response.json(result,{headers:{"Cache-Control":"public, s-maxage=900, stale-while-revalidate=900"}});
 }catch{return unavailable();}
}
