import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const json=(data:any,status=200)=>new Response(JSON.stringify(data),{status,headers:CORS});
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
  if(req.method!=="POST")return json({error:"POST only"},405);
  const body=await req.json().catch(()=>({}));
  const horseId=String(body.horse_id||"").trim();
  if(!horseId||horseId.length>128)return json({error:"horse_id is required"},400);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const master=await db.from("horses").select("horse_id,profile").eq("horse_id",horseId).maybeSingle();
  if(master.error)return json({error:master.error.message},500);
  if(!master.data)return json({error:"Horse master not found"},404);
  const profile=master.data.profile||{};
  const cname=String(profile.official_horse_profile_cname||"");
  if(profile.horse_id_identity_verified!==true||!/^pw01dud/.test(cname))
    return json({error:"Official JRA horse identity has not been verified; full-history request is blocked"},409);
  if(profile.jra_career_history_complete===true)
    return json({status:"already_complete",horse_id:horseId,record_count:profile.jra_career_history_record_count||null});
  const now=new Date(),nowIso=now.toISOString(),since=new Date(now.getTime()-24*60*60*1000).toISOString();
  const existing=await db.from("source_records").select("id,parse_status,payload")
    .eq("source_id","jra_official_horse_profile").eq("entity_type","jra_horse_profile")
    .eq("entity_key",cname).order("captured_at",{ascending:false}).limit(1).maybeSingle();
  if(existing.error)return json({error:existing.error.message},500);
  const oldPayload=existing.data?.payload||{};
  const lastRequest=oldPayload.full_history_requested_at?Date.parse(oldPayload.full_history_requested_at):NaN;
  const stillQueued=["pending","failed"].includes(String(existing.data?.parse_status||""))&&oldPayload.history_mode==="full";
  if(stillQueued)return json({status:"already_queued",horse_id:horseId});
  if(Number.isFinite(lastRequest)&&now.getTime()-lastRequest<6*60*60*1000)
    return json({status:"already_queued",horse_id:horseId,requested_at:oldPayload.full_history_requested_at});
  const daily=await db.from("source_sync_runs").select("id",{count:"exact",head:true})
    .eq("source_id","jra_horse_full_history_request").gte("started_at",since);
  if(daily.error)return json({error:daily.error.message},500);
  if((daily.count||0)>=30)return json({error:"Daily full-history request limit reached; try again later"},429);
  const payload={...oldPayload,horse_id:horseId,profile_cname:cname,
    profile_url:profile.jra_career_history_source_url||"https://www.jra.go.jp/JRADB/accessU.html?CNAME="+encodeURIComponent(cname),
    horse_id_identity_verified:true,history_mode:"full",full_history_requested_at:nowIso,attempts:0,
    requested_by:"keiba-edge-on-demand"};
  let write;
  if(existing.data?.id){
    write=await db.from("source_records").update({parse_status:"pending",error_message:null,captured_at:nowIso,payload}).eq("id",existing.data.id);
  }else{
    write=await db.from("source_records").insert({source_id:"jra_official_horse_profile",entity_type:"jra_horse_profile",
      entity_key:cname,parse_status:"pending",error_message:null,captured_at:nowIso,payload});
  }
  if(write.error)return json({error:write.error.message},500);
  const audit=await db.from("source_sync_runs").insert({source_id:"jra_horse_full_history_request",status:"queued",
    started_at:nowIso,finished_at:nowIso,links_discovered:1,error_message:null});
  if(audit.error)return json({error:audit.error.message},500);
  return json({status:"queued",horse_id:horseId,message:"JRA公式プロフィールの全走履歴を次回の低頻度取込キューに追加しました。"},202);
});