import {NextResponse} from "next/server";
import {REGION_COUNTRIES} from "../../../lib/region/west-africa";

export const runtime="nodejs";
const limits=new Map<string,{n:number;until:number}>();
const fail=(status:number)=>NextResponse.json({ok:false},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request){
 // No school accounts, subscription mutations, cookies or student records.
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return fail(403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return fail(415);
 const secret=process.env.ELEEVEON_INTEREST_RESEND_API_KEY,from=process.env.ELEEVEON_INTEREST_FROM;
 if(!secret||!from)return fail(503);
 const ip=(request.headers.get("x-forwarded-for")||"unknown").split(",")[0].trim();
 const now=Date.now();
 if(limits.size>=5000)for(const [k,v] of limits)if(v.until<now)limits.delete(k);
 if(limits.size>=5000&&!limits.has(ip))return fail(429);
 const prev=limits.get(ip);if(prev&&prev.until>now&&prev.n>=5)return fail(429);
 limits.set(ip,prev&&prev.until>now?{...prev,n:prev.n+1}:{n:1,until:now+600000});
 let raw:unknown;
 try{const body=await request.text();if(body.length>12000)return fail(413);raw=JSON.parse(body);}catch{return fail(400);}
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400);
 const d=raw as Record<string,unknown>;
 const string=(key:string,max:number,required=true)=>typeof d[key]==="string"&&String(d[key]).trim().length<=max&&(!required||String(d[key]).trim().length>0)?String(d[key]).trim():null;
 const name=string("name",100),school=string("school",150,false),email=string("email",200),phone=string("phone",40),message=string("message",1500),locale=string("locale",2),country=string("country",2);
 if(!name||school===null||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!phone||!message||!locale||!["fr","pt","ar"].includes(locale)||!country||!(REGION_COUNTRIES as readonly string[]).includes(country)||d.consent!==true)return fail(400);
 const text=["Language edition interest", "Country: "+country,"Language: "+locale,"Name: "+name,"School: "+school,"Email: "+email,"Phone: "+phone,"Consent to contact: yes","",message].join("\n");
 try{
  const result=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({from,to:["schools@eleeveon.com"],reply_to:email,subject:"Eleeveon Schools — language edition interest",text}),signal:AbortSignal.timeout(10000)});
  if(!result.ok)return fail(502);
  return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
 }catch{return fail(502);}
}
