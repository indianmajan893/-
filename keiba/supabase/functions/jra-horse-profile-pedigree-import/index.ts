import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { load } from "npm:cheerio@1.0.0";

import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
const jwks=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));
async function authorized(req:Request){const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");if(!token)return false;try{const {payload}=await jwtVerify(token,jwks,{issuer:"https://token.actions.githubusercontent.com",audience:"jra-keiba-profile"});const workflowRef=String(payload.workflow_ref||"");const allowedWorkflow=workflowRef.endsWith("/.github/workflows/jra-horse-profile-pedigree-import.yml@refs/heads/main")||workflowRef.endsWith("/.github/workflows/jra-data-orchestrator.yml@refs/heads/main");return payload.repository==="indianmajan893/-"&&payload.ref==="refs/heads/main"&&allowedWorkflow&&["push","schedule","workflow_dispatch"].includes(String(payload.event_name||""));}catch{return false;}}


declare const EdgeRuntime:{waitUntil(promise:Promise<unknown>):void};

const BASE="https://www.jra.go.jp";
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const VERSION="jra-horse-profile-pedigree-1.9.0-five-start-default-full-on-request";
const UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const norm=(s:string)=>s.normalize("NFKC").replace(/[　\t\r\n]+/g," ").replace(/\s+/g," ").trim();
const parseProfileTime=(s:string)=>{const m=s.match(/^(?:(\d+):)?(\d{1,2})\.(\d)$/);return m?(Number(m[1]||0)*60+Number(m[2]))*1000+Number(m[3])*100:null;};
const parseProfileInt=(s:string)=>{const m=s.replace(/,/g,"").match(/-?\d+/);return m?Number(m[0]):null;};
function parseOfficialCareerRows($:any,profileUrl:string,horseId:string,birthYear:number|null,capturedAt:string,historyMode:"recent5"|"full"){
 const historyTable=$("table").toArray().find((t:any)=>{const h=$(t).find("tr").first().find("th,td").map((_:any,x:any)=>norm($(x).text())).get();return h.includes("年月日")&&h.includes("レース名")&&h.includes("着順")&&h.includes("タイム");});
 const rows:any[]=[];
 if(!historyTable)return {rows,availableRows:0,expectedStarts:null,tableFound:false};
 for(const tr of $(historyTable).find("tr").toArray().slice(1)){
  const cells=$(tr).find("th,td").map((_:any,x:any)=>norm($(x).text())).get();
  if(cells.length<14)continue;
  const href=$(tr).find('a[href*="accessS.html"]').first().attr("href")||"";
  const raceCname=href?new URL(href,BASE).searchParams.get("CNAME"):null;
  if(!raceCname)continue;
  const id=raceCname.match(/pw01sde\d{2}(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})(\d{8})\/([A-F0-9]{2})/);
  if(!id)continue;
  const venueCode=id[1],raceDate=id[6].slice(0,4)+"-"+id[6].slice(4,6)+"-"+id[6].slice(6,8);
  const dateMatch=cells[0].match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  const rowDate=dateMatch?dateMatch[1]+"-"+String(Number(dateMatch[2])).padStart(2,"0")+"-"+String(Number(dateMatch[3])).padStart(2,"0"):raceDate;
  if(rowDate!==raceDate)continue;
  const distanceText=cells[3],surface=/障害/.test(distanceText)?"jump":/ダート|ダ/.test(distanceText)?"dirt":/芝/.test(distanceText)?"turf":"unknown";
  const distanceMatch=distanceText.match(/(\d{3,4})/),finishPosition=parseProfileInt(cells[7]);
  const status=finishPosition!==null?"finished":/取消/.test(cells[7])?"scratched":/除外/.test(cells[7])?"excluded":/中止/.test(cells[7])?"stopped":/失格/.test(cells[7])?"disqualified":"unknown";
  const raceKey="jra_"+raceDate.replace(/-/g,"")+"_"+venueCode+"_"+String(Number(id[3])).padStart(2,"0")+"_"+String(Number(id[4])).padStart(2,"0")+"_"+String(Number(id[5])).padStart(2,"0");
  const weight=Number(cells[9].replace(/[^0-9.]/g,"")),carriedWeight=Number.isFinite(weight)&&weight>0?weight:null;
  rows.push({horse_id:horseId,race_key:raceKey,race_date:raceDate,race_no:Number(id[5]),race_name:cells[2]||null,venue_code:venueCode,venue_name:cells[1]||null,surface,distance_m:distanceMatch?Number(distanceMatch[1]):null,going:cells[4]||null,field_size:parseProfileInt(cells[5]),popularity:parseProfileInt(cells[6]),finish_position:finishPosition,finish_status:status,age:birthYear?Number(raceDate.slice(0,4))-birthYear:null,jockey_name:cells[8]||null,carried_weight:carriedWeight,body_weight:parseProfileInt(cells[10]),finish_time_ms:parseProfileTime(cells[11]),opponent_name:(cells[13]||"").replace(/[()（）]/g,"").trim()||null,official_profile_cname:raceCname,source_id:"jra_official_horse_profile",source_url:profileUrl,race_url:new URL(href,BASE).toString(),captured_at:capturedAt,raw_payload:{cells,race_cname:raceCname,race_url:new URL(href,BASE).toString(),parser:VERSION}});
 }
 const statsTable=$("table").toArray().find((t:any)=>{const h=$(t).find("tr").first().find("th,td").map((_:any,x:any)=>norm($(x).text())).get();return h.includes("出走回数")&&h.includes("勝率");});
 let expectedStarts:number|null=null;
 if(statsTable){const h=$(statsTable).find("tr").first().find("th,td").map((_:any,x:any)=>norm($(x).text())).get(),ix=h.indexOf("出走回数"),v=$(statsTable).find("tr").eq(1).find("th,td").eq(ix).text();expectedStarts=parseProfileInt(norm(v));}
 const availableRows=rows.length;
 const storedRows=historyMode==="full"?rows:rows.slice(0,5);
 return {rows:storedRows,availableRows,expectedStarts,tableFound:true};
}

const json=(x:any,status=200)=>new Response(JSON.stringify(x),{status,headers:CORS});

async function processBatch(db:any,runId:number,maxProfiles:number){
 const started=Date.now(),capturedAt=new Date().toISOString(),failures:string[]=[],reports:any[]=[];
 let pages=0,updatedRows=0,verifiedProfiles=0,conflicts=0,missing=0;
 try{
  const queueRows:any[]=[];
  for(let offset=0;offset<5000;offset+=1000){
   const page=await db.from("source_records").select("id,entity_key,payload,parse_status").eq("source_id","jra_official_horse_profile").eq("entity_type","jra_horse_profile").in("parse_status",["pending","failed"]).order("id",{ascending:true}).range(offset,offset+999);
   if(page.error)throw page.error;
   queueRows.push(...(page.data||[]));
   if((page.data||[]).length<1000)break;
  }
  const now=new Date(),upper=new Date(now.getTime()+7*86400000).toISOString();
  const upcoming=await db.from("races").select("race_key,start_at").in("status",["scheduled","open","closed"]).gt("start_at",now.toISOString()).lte("start_at",upper).order("start_at",{ascending:true}).limit(100);
  if(upcoming.error)throw upcoming.error;
  const upcomingKeys=(upcoming.data||[]).map((x:any)=>x.race_key);
  const raceTimeByKey=new Map<string,string>((upcoming.data||[]).map((x:any)=>[String(x.race_key),String(x.start_at)] as [string,string]));
  const upcomingEntries:any[]=[];
  if(upcomingKeys.length){
   for(let offset=0;offset<5000;offset+=1000){
    const page=await db.from("entries").select("race_key,horse_profile_cname").in("race_key",upcomingKeys).not("horse_profile_cname","is",null).range(offset,offset+999);
    if(page.error)throw page.error;
    upcomingEntries.push(...(page.data||[]));
    if((page.data||[]).length<1000)break;
   }
  }
  const upcomingTimeByCname=new Map<string,string>();
  for(const row of upcomingEntries){
    const cname=row.horse_profile_cname,time=raceTimeByKey.get(row.race_key);
    if(cname&&time&&(!upcomingTimeByCname.has(cname)||time<upcomingTimeByCname.get(cname)!))upcomingTimeByCname.set(cname,time);
  }
  // After upcoming runners, enrich all imported JRA finished-race CNAMEs.
// This expands chronological walk-forward history beyond the previous 45-day window.
  const recentRaces=await db.from("races").select("race_key").eq("status","finished").lt("start_at",now.toISOString()).order("race_date",{ascending:false}).order("start_at",{ascending:false}).limit(2000);
  if(recentRaces.error)throw recentRaces.error;
  const recentKeys=(recentRaces.data||[]).map((x:any)=>x.race_key);
  const recentResultRows:any[]=[];
  if(recentKeys.length){
   for(let offset=0;offset<5000;offset+=1000){
    const page=await db.from("race_horse_results").select("raw_payload").in("race_key",recentKeys).eq("finish_status","finished").not("finish_position","is",null).range(offset,offset+999);
    if(page.error)throw page.error;
    recentResultRows.push(...(page.data||[]));
    if((page.data||[]).length<1000)break;
   }
  }
  const recentCnames=new Set(recentResultRows.map((x:any)=>x.raw_payload?.official_horse_profile_cname).filter((x:any)=>/^pw01dud/.test(String(x||""))));
  const selectedQueue=queueRows.sort((a:any,b:any)=>{
    const fullA=a.payload?.history_mode==="full"?1:0,fullB=b.payload?.history_mode==="full"?1:0;
    if(fullA!==fullB)return fullB-fullA;
    const atA=upcomingTimeByCname.get(a.entity_key),atB=upcomingTimeByCname.get(b.entity_key);
    if(atA&&atB)return atA.localeCompare(atB)||Number(a.id)-Number(b.id);
    if(atA)return -1;
    if(atB)return 1;
    const ap=recentCnames.has(a.entity_key)?1:0,bp=recentCnames.has(b.entity_key)?1:0;
    return bp-ap||Number(a.id)-Number(b.id);
  }).slice(0,maxProfiles);
  for(const item of selectedQueue){
   if(pages>0)await new Promise(r=>setTimeout(r,10000));
   const payload=item.payload||{},cname=item.entity_key,horseId=payload.horse_id,url=payload.profile_url||BASE+"/JRADB/accessU.html?CNAME="+encodeURIComponent(cname),attempts=Number(payload.attempts||0)+1;
   try{
    if(!cname||!/^pw01dud/.test(cname)||!horseId)throw new Error("Missing official profile CNAME or horse_id");
    const master=await db.from("horses").select("horse_id,birth_year,profile,sire_name,dam_name,damsire_name").eq("horse_id",horseId).maybeSingle();
    if(master.error)throw master.error;
    if(!master.data)throw new Error("Horse master missing for "+horseId);
    const oldProfile=master.data.profile||{},oldCname=oldProfile.official_horse_profile_cname;
    if(oldCname&&oldCname!==cname){
     conflicts++;
     await db.from("source_records").update({parse_status:"identity_conflict",error_message:"Existing horse master is linked to a different official profile CNAME.",captured_at:capturedAt,payload:{...payload,existing_profile_cname:oldCname,attempts,parser:VERSION}}).eq("id",item.id);
     reports.push({cname,horse_id:horseId,status:"identity_conflict"});continue;
    }
    const related=await db.from("race_horse_results").select("race_key,horse_number,raw_payload").eq("horse_id",horseId).limit(500);
    if(related.error)throw related.error;
    const relatedCnames:string[]=[...new Set<string>((related.data||[]).map((r:any)=>r.raw_payload?.official_horse_profile_cname).filter((x:any):x is string=>typeof x==="string"&&x.length>0))];
    if(relatedCnames.some(x=>x!==cname)){
     conflicts++;
     await db.from("source_records").update({parse_status:"identity_conflict",error_message:"One horse_id is linked to multiple official JRA profile CNAMEs.",captured_at:capturedAt,payload:{...payload,conflicting_profile_cnames:relatedCnames,attempts,parser:VERSION}}).eq("id",item.id);
     reports.push({cname,horse_id:horseId,status:"identity_conflict"});continue;
    }
    const response=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{"User-Agent":UA,"Accept":"text/html","Accept-Language":"ja-JP,ja;q=0.9","Referer":BASE+"/"}});
    pages++;
    if(!response.ok)throw new Error("JRA profile HTTP "+response.status);
    const html=new TextDecoder("shift_jis").decode(await response.arrayBuffer()),$=load(html),body=norm($("body").text());
    const historyMode: "recent5"|"full" = payload.history_mode==="full"?"full":"recent5";
    const career=parseOfficialCareerRows($,url,horseId,master.data.birth_year??null,capturedAt,historyMode);
    const previousComplete=oldProfile.jra_career_history_complete===true;
    const careerComplete=previousComplete||(career.tableFound&&career.expectedStarts!==null&&career.availableRows===career.expectedStarts&&career.rows.length===career.availableRows);
    const historyScope=careerComplete?"full":historyMode==="full"?"full_attempt_incomplete":"recent5";
    if(career.rows.length){
      const careerWrite=await db.from("jra_horse_career_records").upsert(career.rows,{onConflict:"horse_id,race_key"});
      if(careerWrite.error)throw careerWrite.error;
      const careerRaceKeys=[...new Set(career.rows.map((cr:any)=>cr.race_key).filter(Boolean))];
      const identityUpdate=await db.rpc("mark_jra_horse_history_identity",{p_horse_id:horseId,p_cname:cname,p_profile_url:url,p_race_keys:careerRaceKeys,p_captured_at:capturedAt});
      if(identityUpdate.error)throw identityUpdate.error;
    }
    const historyCount=await db.from("jra_horse_career_records").select("race_key",{count:"exact",head:true}).eq("horse_id",horseId);
    if(historyCount.error)throw historyCount.error;
    const storedRecordCount=Number(historyCount.count??career.rows.length);
    const careerProfile={...oldProfile,official_horse_profile_cname:cname,horse_id_identity_verified:true,
      jra_career_history_complete:careerComplete,jra_career_history_scope:historyScope,
      jra_career_history_record_count:storedRecordCount,jra_career_history_page_record_count:career.availableRows,
      jra_career_history_expected_starts:career.expectedStarts,jra_career_history_source_url:url,
      jra_career_history_verified_at:capturedAt};
    const careerProfileUpdate=await db.from("horses").update({profile:careerProfile,updated_at:capturedAt}).eq("horse_id",horseId);
    if(careerProfileUpdate.error)throw careerProfileUpdate.error;
    const profileTables=$("table").map((i,el)=>({index:i,className:$(el).attr("class")||"",headers:$(el).find("tr").first().find("th,td").map((_,x)=>norm($(x).text())).get(),rowCount:$(el).find("tr").length,firstRows:$(el).find("tr").slice(0,4).map((_,tr)=>$(tr).find("th,td").map((__,td)=>norm($(td).text())).get()).get()})).get();
    const historyHeading=body.indexOf("出走レース"),historyEnd=historyHeading>=0?body.indexOf("レーティング",historyHeading):-1,historySection=historyHeading>=0?body.slice(historyHeading,historyEnd>historyHeading?historyEnd:Math.min(body.length,historyHeading+5000)):"";
    const historyLinks=$("a[href]").map((_,a)=>({text:norm($(a).text()),href:$(a).attr("href")||""})).get().filter(x=>/accessS|accessD|accessU|CNAME/i.test(x.href)).slice(0,100);
    const start=body.indexOf("プロフィール"),end=start>=0?body.indexOf("出走レース",start):-1,section=start>=0?body.slice(start,end>start?end:Math.min(body.length,start+1800)):body;
    const sire=section.match(/プロフィール\s*父\s*[:：]?\s*(.+?)\s*性別/)?.[1]?.trim()||null;
    const dam=section.match(/母\s*[:：]?\s*(.+?)産駒/)?.[1]?.trim()||null;
    const damsire=section.match(/母の父\s*[:：]?\s*(.+?)\s*生年月日/)?.[1]?.trim()||null;
    if(!sire||!dam||!damsire){
     missing++;
     await db.from("source_records").update({parse_status:"missing_fields",error_message:"Official profile page did not expose all three pedigree labels.",captured_at:capturedAt,payload:{...payload,sire_name:sire,dam_name:dam,damsire_name:damsire,profile_text:section.slice(0,1800),attempts,parser:VERSION}}).eq("id",item.id);
     reports.push({cname,horse_id:horseId,status:"missing_fields"});continue;
    }
    const raceUpdates=(related.data||[]).filter((r:any)=>r.raw_payload?.official_horse_profile_cname===cname&&!r.raw_payload?.pedigree_verified);
    for(const row of raceUpdates){
     const rawPayload={...(row.raw_payload||{}),pedigree_verified:true,pedigree_source:"JRA official horse profile",pedigree_source_url:url,pedigree_profile_url:url,official_horse_profile_cname:cname,horse_id_identity_verified:true,pedigree_verified_at:capturedAt,pedigree_parser:VERSION};
     const update=await db.from("race_horse_results").update({sire_name:sire,dam_name:dam,damsire_name:damsire,raw_payload:rawPayload}).eq("race_key",row.race_key).eq("horse_number",row.horse_number).eq("horse_id",horseId);
     if(update.error)throw update.error;
     updatedRows++;
    }
    const alreadyRacecard=oldProfile.pedigree_verified===true&&String(oldProfile.pedigree_source||"").includes("JRA official racecard");
    if(!alreadyRacecard){
     const profile={...oldProfile,official_horse_profile_cname:cname,horse_id_identity_verified:true,pedigree_verified:true,pedigree_source:"JRA official horse profile",pedigree_source_url:url,pedigree_verified_at:capturedAt,pedigree_parser:VERSION,jra_career_history_complete:careerComplete,jra_career_history_scope:historyScope,jra_career_history_record_count:storedRecordCount,jra_career_history_page_record_count:career.availableRows,jra_career_history_expected_starts:career.expectedStarts,jra_career_history_source_url:url,jra_career_history_verified_at:capturedAt};
     const masterUpdate=await db.from("horses").update({sire_name:sire,dam_name:dam,damsire_name:damsire,profile,source_updated_at:capturedAt,updated_at:capturedAt}).eq("horse_id",horseId);
     if(masterUpdate.error)throw masterUpdate.error;
    }else{
     const profile={...oldProfile,official_horse_profile_cname:cname,horse_id_identity_verified:true,jra_career_history_complete:careerComplete,jra_career_history_scope:historyScope,jra_career_history_record_count:storedRecordCount,jra_career_history_page_record_count:career.availableRows,jra_career_history_expected_starts:career.expectedStarts,jra_career_history_source_url:url,jra_career_history_verified_at:capturedAt};
     const masterUpdate=await db.from("horses").update({profile,updated_at:capturedAt}).eq("horse_id",horseId);
     if(masterUpdate.error)throw masterUpdate.error;
    }
    const entryUpdate=await db.from("entries").update({horse_id_identity_verified:true,pedigree_verified:true,sire_name:sire,dam_name:dam,damsire_name:damsire}).eq("horse_id",horseId).eq("horse_profile_cname",cname);
    if(entryUpdate.error)throw entryUpdate.error;
    const featuredUpdate=await db.from("jra_featured_horse_notes").update({sire_name:sire,dam_name:dam,damsire_name:damsire,pedigree_verified:true,horse_id_identity_verified:true}).eq("horse_id",horseId);
    if(featuredUpdate.error)throw featuredUpdate.error;
    await db.from("source_records").update({parse_status:"parsed",error_message:null,captured_at:capturedAt,payload:{...payload,sire_name:sire,dam_name:dam,damsire_name:damsire,horse_id_identity_verified:true,pedigree_verified:true,verified_rows:raceUpdates.length,career_history:{table_found:career.tableFound,scope:historyScope,stored_records:storedRecordCount,rows_on_profile_page:career.rows.length,expected_starts:career.expectedStarts,complete:careerComplete},career_history_probe:{heading_found:historyHeading>=0,section_text:historySection.slice(0,5000),tables:profileTables,links:historyLinks},attempts,parser:VERSION}}).eq("id",item.id);
    verifiedProfiles++;reports.push({cname,horse_id:horseId,status:"verified",sire,dam,damsire,rows_updated:raceUpdates.length,career_records:career.rows.length,career_expected:career.expectedStarts,career_complete:careerComplete});
   }catch(e){
    const message=(()=>{try{return JSON.stringify(e,Object.getOwnPropertyNames(e)).slice(0,800);}catch{return String(e).slice(0,800);}})(),status=attempts>=3?"unavailable":"failed";
    failures.push(cname+": "+message);
    await db.from("source_records").update({parse_status:status,error_message:message,captured_at:capturedAt,payload:{...payload,attempts,parser:VERSION}}).eq("id",item.id);
    reports.push({cname,horse_id:horseId,status,error:message});
   }
  }
  const status=failures.length&&verifiedProfiles===0?"failed":"success";
  await db.from("source_sync_runs").update({status,finished_at:new Date().toISOString(),pages_scanned:pages,links_discovered:updatedRows,error_message:failures.length?failures.slice(0,12).join("; "):null}).eq("id",runId);
  return {status,run_id:runId,profiles_scanned:pages,profiles_verified:verifiedProfiles,rows_updated:updatedRows,identity_conflicts:conflicts,missing_fields:missing,failures,reports,elapsed_ms:Date.now()-started};
 }catch(e){
  const message=String(e).slice(0,800);
  await db.from("source_sync_runs").update({status:"failed",finished_at:new Date().toISOString(),error_message:message}).eq("id",runId);
  return {status:"failed",run_id:runId,error:message,elapsed_ms:Date.now()-started};
 }
}

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return json({error:"POST only"},405);
 if(!await authorized(req))return json({error:"GitHub Actions OIDC authorization required"},401);
 const url=new URL(req.url),body=await req.json().catch(()=>({}));
 const maxProfiles=Math.max(1,Math.min(10,Number(body.max_profiles||url.searchParams.get("max_profiles")||10)));
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const since=new Date(Date.now()-24*60*60*1000).toISOString();
 const daily=await db.from("source_sync_runs").select("id",{count:"exact",head:true}).eq("source_id","jra_horse_profile_pedigree").gte("started_at",since);
 if((daily.count||0)>=120)return json({error:"Daily horse-profile import limit reached."},429);
 const active=await db.from("source_sync_runs").select("id,started_at").eq("source_id","jra_horse_profile_pedigree").eq("status","running").order("started_at",{ascending:false}).limit(1);
 if(active.error)return json({error:active.error.message},500);
 if(active.data?.[0]){
  const ageMs=Date.now()-new Date(active.data[0].started_at).getTime();
  if(ageMs<10*60*1000)return json({error:"A horse-profile import batch is already running; avoid overlapping JRA requests.",active_run_id:active.data[0].id},429);
  await db.from("source_sync_runs").update({status:"failed",finished_at:new Date().toISOString(),error_message:"Stale import lease expired after 10 minutes; pending profiles remain retryable."}).eq("id",active.data[0].id).eq("status","running");
 }
 const run=await db.from("source_sync_runs").insert({source_id:"jra_horse_profile_pedigree",status:"running",started_at:new Date().toISOString()}).select("id").single();
 if(run.error)return json({error:run.error.message},500);
 EdgeRuntime.waitUntil(processBatch(db,run.data.id,maxProfiles));
 return json({status:"started",run_id:run.data.id,max_profiles:maxProfiles});
});