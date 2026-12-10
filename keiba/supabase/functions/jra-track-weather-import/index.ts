import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { load } from "npm:cheerio@1.0.0";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { parseJraTrackPage, normalizeJraText, parseJraMeasurementRecords, parseJraTrackConditionTimestamp } from "./jra-track-weather-parser.js";

declare const EdgeRuntime:{waitUntil(promise:Promise<unknown>):void};
const BASE="https://www.jra.go.jp";
const ROOT=BASE+"/keiba/baba/";
const VERSION="jra-track-weather-1.0.0-official-page-observer";
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const VENUE_RE=/(札幌|函館|福島|新潟|東京|中山|中京|京都|阪神|小倉)競馬場/;
const jwks=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));
const json=(x:any,status=200)=>new Response(JSON.stringify(x),{status,headers:CORS});
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const capturedNow=()=>new Date().toISOString();
function cellText($:any,cell:any){
  const text=normalizeJraText($(cell).text());
  if(text)return text;
  return normalizeJraText($(cell).find("img").map((_:any,img:any)=>$(img).attr("alt")||$(img).attr("title")||"").get().join(" "));
}
async function fetchJraPage(url:string,referer=ROOT){
  const parsed=new URL(url);
  if(parsed.hostname!=="www.jra.go.jp"||!parsed.pathname.startsWith("/keiba/baba/"))throw new Error("Blocked non-JRA track URL: "+url);
  const response=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{"User-Agent":UA,"Accept":"text/html,application/xhtml+xml","Accept-Language":"ja-JP,ja;q=0.9","Referer":referer}});
  if(!response.ok)throw new Error("JRA track page HTTP "+response.status+" for "+url);
  const html=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
  return {html,url:response.url||url};
}
function canonicalTrackUrl(value:string){
  const url=new URL(value);
  url.hash="";
  url.search="";
  if(url.pathname==="/keiba/baba/" || url.pathname==="/keiba/baba/index.html")
    url.pathname="/keiba/baba/";
  return url.toString();
}
async function discoverTrackPages(){
  const rootPage=await fetchJraPage(ROOT,BASE+"/");
  const $=load(rootPage.html);
  const urls=new Map<string,string>();
  const add=(value:string)=>{
    const canonical=canonicalTrackUrl(value);
    if(!urls.has(canonical))urls.set(canonical,value);
  };
  add(rootPage.url);
  $("a[href]").each((_:number,a:any)=>{
    const href=$(a).attr("href")||"";
    try{
      const u=new URL(href,rootPage.url);
      if(u.hostname==="www.jra.go.jp"&&/^\/keiba\/baba\/index(?:\d+)?\.html$/.test(u.pathname))
        add(u.toString());
    }catch{}
  });
  return [...urls.values()].slice(0,10);
}
function htmlDiagnostics(html:string,url:string):any{
  const $=load(html);
  const bodyText=normalizeJraText($("body").text());
  const title=normalizeJraText($("title").text());
  const babaNode=$("#baba").first();
  const currentCourse=babaNode.attr("data-current-course")||null;
  const tables=$("table").toArray().map((table:any)=>$(table).find("tr").toArray()
    .map((tr:any)=>$(tr).find("th,td").toArray().map((cell:any)=>cellText($,cell)))
    .filter((cells:string[])=>cells.some(Boolean))).filter((rows:string[][])=>rows.length);
  const allElements=$("*").toArray();
  const headings=allElements.filter((el:any)=>/^H[1-6]$/.test(String(el.tagName||"").toUpperCase()));
  const selects=$("select").toArray().map((sel:any)=>{
    const index=allElements.indexOf(sel);
    let heading=null;
    for(const h of headings){
      const hi=allElements.indexOf(h);
      if(hi>=0&&hi<index)heading=normalizeJraText($(h).text());
    }
    const options=$(sel).find("option").toArray().map((o:any)=>({
      text:normalizeJraText($(o).text()),value:$(o).attr("value")||null,
      selected:$(o).attr("selected")!==undefined
    }));
    const selected=$(sel).find("option:selected").first();
    const fallback=options.find((x:any)=>x.selected)||options[0]||null;
    return {id:$(sel).attr("id")||null,name:$(sel).attr("name")||null,
      value:$(sel).val()??null,nearbyHeading:heading,
      selectedText:selected.length?normalizeJraText(selected.text()):fallback?.text||null,
      options:options.slice(0,30)};
  });
  const svgTexts=$("svg").toArray().map((svg:any)=>normalizeJraText($(svg).text())).filter(Boolean).slice(0,40);
  const images=$("img").toArray().map((img:any)=>({
    alt:$(img).attr("alt")||null,src:$(img).attr("src")||null,title:$(img).attr("title")||null
  })).filter((x:any)=>/クッション|含水|馬場|芝|ダート|cushion|moisture/i.test([x.alt,x.src,x.title].join(" "))).slice(0,60);
  const scriptSources=$("script[src]").toArray().map((s:any)=>({
    src:$(s).attr("src")||"",type:$(s).attr("type")||null
  })).slice(0,100);
  const scriptSnippets=$("script").toArray().map((s:any)=>$(s).html()||"")
    .filter((s:string)=>/クッション値|含水率|cushion|moisture|baba|cushion_list|moist_list/i.test(s))
    .slice(0,40).map((s:string)=>{
      const matches=[...s.matchAll(/クッション値|含水率|cushion|moisture|baba|cushion_list|moist_list/ig)].slice(0,10);
      return matches.map((m:any)=>s.slice(Math.max(0,m.index-260),Math.min(s.length,m.index+520))).join("\n---\n").slice(0,3600);
    });
  const selectDetails=$("select").toArray().map((sel:any)=>({
    html:$(sel).parent().parent().html()?.slice(0,2500)||"",
    attrs:sel.attribs||{},
    options:$(sel).find("option").toArray().map((o:any)=>({
      value:$(o).attr("value")||null,text:normalizeJraText($(o).text())
    })).slice(0,50)
  }));
  const dataAttrs=$("*").toArray().map((el:any)=>el.attribs||{}).filter((attrs:any)=>
    Object.keys(attrs).some(k=>/data-(url|src|json|api|cushion|moist|date)/i.test(k)))
    .slice(0,80);
  const externalScripts=$("script[src]").toArray().map((s:any)=>({
    src:$(s).attr("src")||null,type:$(s).attr("type")||null,async:$(s).attr("async")!==undefined,
    defer:$(s).attr("defer")!==undefined
  })).filter((x:any)=>x.src).slice(0,100).map((x:any)=>({...x,src:new URL(x.src,url).toString()}));
  const selectorDiagnostics=$("select").toArray().map((s:any)=>({
    id:$(s).attr("id")||null,name:$(s).attr("name")||null,
    className:$(s).attr("class")||null,outerHtml:$.html(s).slice(0,1200),
    parentHtml:$(s).parent().html()?.slice(0,2400)||null
  }));
  const page=parseJraTrackPage({url,title,bodyText,tables,selects,svgTexts,scriptSnippets});
  const statusAt=bodyText.search(/馬場状態\s*[（(]/);
  const cushionAt=bodyText.indexOf("芝のクッション値");
  const moistureAt=bodyText.indexOf("含水率",Math.max(0,cushionAt));
  const weeklyAt=bodyText.indexOf("週間情報");
  const nextSection=bodyText.indexOf("芝丈・使用コース",weeklyAt);
  const tableDiagnostics=tables.filter(rows=>normalizeJraText(rows.flat().join(" ")).match(/ゴール前|4コーナー|雨量|散水|天候/))
    .slice(0,8);
  return {
    url,title,venue:page.venue,meetingDate:page.meetingDate,currentCourse,
    parsed:{weather:page.weather,turfGoing:page.turfGoing,dirtGoing:page.dirtGoing,
      cushionValue:page.cushionValue,cushionTime:page.cushionTime,
      moisture:page.moisture,moistureTime:page.moistureTime,
      weeklyRange:page.weeklyRange,weeklyCutoff:page.weeklyCutoff,weeklyRows:page.weeklyRows},
    sections:{
      status:statusAt>=0?bodyText.slice(statusAt,Math.min(bodyText.length,(cushionAt>statusAt?cushionAt:statusAt+700))).slice(0,900):"",
      cushion:cushionAt>=0?bodyText.slice(cushionAt,moistureAt>cushionAt?moistureAt:cushionAt+1200).slice(0,1300):"",
      moisture:moistureAt>=0?bodyText.slice(moistureAt,moistureAt+900):"",
      weekly:weeklyAt>=0?bodyText.slice(weeklyAt,nextSection>weeklyAt?nextSection:weeklyAt+2500).slice(0,3000):""
    },
    selects,externalScripts,selectorDiagnostics,svgTexts,images,scriptSnippets,tableDiagnostics
  };
}
function parseJstDateTime(date:string,time:string|null){
  if(!date||!time)return null;
  return new Date(date+"T"+time+":00+09:00").toISOString();
}
async function snapshotKey(value:any){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function maintenanceNotes(text:string){
  return String(text||"").split(/(?=\d{1,2}月\d{1,2}日)/)
    .map(x=>normalizeJraText(x)).filter(x=>/芝コース|ダートコース|散水|芝刈|肥料|砂厚|クッション砂|整備/.test(x)).slice(0,30);
}
function trackWeatherForDate(page:any, date:string) {
  const row=(page.parsed.weeklyRows||[]).find((x:any)=>x.date===date);
  return row||null;
}
async function pageRows(page:any,captureAt:string,dynamicRecords:any[]) {
  const rows:any[]=[];
  const meetingDate=page.meetingDate,venue=page.venue;
  if(!meetingDate||!venue)return rows;
  const weeklyCutoff=page.parsed.weeklyCutoff?.timestamp||null;
  const weeklyCutoffDate=page.parsed.weeklyCutoff?.date||null;
  const notes=maintenanceNotes(page.sections.weekly||"");
  const statusTime=parseJraTrackConditionTimestamp(page.sections.status,meetingDate);
  const trackBase={
    event_race_date:meetingDate,venue_page_url:page.url,venue_page_title:page.title,
    page_capture_at:captureAt,weekly_cutoff_at:weeklyCutoff,
    weekly_cutoff_date:weeklyCutoffDate,maintenance_notes:notes,
    official_course_code:page.currentCourse||null,parser:VERSION
  };
  for(const record of dynamicRecords||[]){
    const daily=trackWeatherForDate(page,record.date);
    const appliesStatus=!!statusTime&&statusTime.date===record.date;
    const statusMeasuredAt=appliesStatus&&statusTime?statusTime.timestamp:null;
    const going=appliesStatus?(record.surface==="turf"?page.parsed.turfGoing:page.parsed.dirtGoing):null;
    const values:any={
      race_date:record.date,
      venue_name:venue,
      surface:record.surface,
      course_variant:record.courseCode,
      observed_at:record.measurementAt,
      observation_kind:record.recordType,
      cushion_value:record.recordType==="cushion_measurement"?record.cushionValue:null,
      moisture_finish_line_turf:record.surface==="turf"&&record.recordType==="moisture_measurement"?record.moistureFinishLine:null,
      moisture_fourth_corner_turf:record.surface==="turf"&&record.recordType==="moisture_measurement"?record.moistureFourthCorner:null,
      moisture_finish_line_dirt:record.surface==="dirt"&&record.recordType==="moisture_measurement"?record.moistureFinishLine:null,
      moisture_fourth_corner_dirt:record.surface==="dirt"&&record.recordType==="moisture_measurement"?record.moistureFourthCorner:null,
      cushion_measured_at:record.recordType==="cushion_measurement"?record.measurementAt:null,
      moisture_measured_at:record.recordType==="moisture_measurement"?record.measurementAt:null,
      track_condition_measured_at:statusMeasuredAt,
      going,
      rainfall_mm:daily?.rainfallMm??null,
      weather_condition:daily?.weather??null,
      sprinkling_status:record.surface==="turf"?(daily?.sprinkling??null):null,
      report_cutoff_at:weeklyCutoff,
      maintenance_notes:notes,
      source_id:"jra_official_track_info",
      source_url:record.sourceUrl||page.url,
      raw_payload:{
        ...trackBase,record_type:record.recordType,
        measurement_date:record.date,measurement_time:record.time,
        measurement_time_label:record.timeLabel,
        official_source_url:record.sourceUrl||null,
        official_course_code:record.courseCode,
        cushion_value:record.cushionValue??null,
        moisture_finish_line:record.moistureFinishLine??null,
        moisture_fourth_corner:record.moistureFourthCorner??null,
        finish_line_condition:record.finishLineCondition??null,
        fourth_corner_condition:record.fourthCornerCondition??null,
        measurement_note:record.note??null,
        weekly_weather:daily,
        track_condition:{date:appliesStatus?statusTime.date:null,
          measured_at:statusMeasuredAt,going},
        measurement_parser:VERSION
      }
    };
    values.snapshot_key=await snapshotKey({
      record_type:record.recordType,source:record.sourceUrl||page.url,
      date:record.date,venue,surface:record.surface,
      measurementAt:record.measurementAt,courseCode:record.courseCode
    });
    rows.push(values);
  }
  for(const w of page.parsed.weeklyRows||[]){
    if(!w.date)continue;
    for(const surface of ["turf","dirt"]){
      const values:any={
        race_date:w.date,venue_name:venue,surface,course_variant:"ALL",
        observed_at:weeklyCutoff||captureAt,
        observation_kind:w.observationKind,
        rainfall_mm:w.rainfallMm,
        weather_condition:w.weather,
        sprinkling_status:surface==="turf"?w.sprinkling:null,
        report_cutoff_at:weeklyCutoff,
        maintenance_notes:notes,
        source_id:"jra_official_track_info",source_url:page.url,
        raw_payload:{
          ...trackBase,record_type:"weekly_weather",weather_date:w.date,
          weather:w.weather,rainfall_mm:w.rainfallMm,
          turf_sprinkling:w.sprinkling,
          daily_observation_kind:w.observationKind
        }
      };
      values.snapshot_key=await snapshotKey({
        record_type:"weekly_weather",url:page.url,date:w.date,venue,surface,course_variant:"ALL",
        observationKind:w.observationKind,weather:w.weather,
        rainfall:w.rainfallMm,sprinkling:surface==="turf"?w.sprinkling:null,
        cutoff:weeklyCutoff
      });
      rows.push(values);
    }
  }
  return rows;
}
async function readJraHtml(url:string,referer:string){
  const parsed=new URL(url);
  if(parsed.hostname!=="www.jra.go.jp")throw new Error("Blocked non-JRA dynamic data URL: "+url);
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{
    "User-Agent":UA,"Accept":"text/html,application/xhtml+xml","Accept-Language":"ja-JP,ja;q=0.9","Referer":referer
  }});
  if(!response.ok)throw new Error("JRA dynamic file HTTP "+response.status+" for "+url);
  const text=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
  return {text,status:response.status,url:response.url||url};
}
async function loadDynamicMeasurementRecords(page:any) {
  const courseCode=String(page.currentCourse||"").trim().toUpperCase();
  const venue=String(page.venue||"").trim();
  const meetingDate=String(page.meetingDate||"").trim();
  if(!/^[ABC]$/.test(courseCode))return {
    courseCode,records:[],errors:["JRA current-course key is missing or invalid; measurement group was not selected."]
  };
  const cushionUrl=new URL("_data_cushion.html",page.url).toString();
  const moistureUrl=new URL("_data_moist.html",page.url).toString();
  const [cushionPage,moisturePage]=await Promise.all([
    readJraHtml(cushionUrl,page.url),readJraHtml(moistureUrl,page.url)
  ]);
  const $c=load(cushionPage.text),$m=load(moisturePage.text);
  const groupId="rc"+courseCode;
  const cushionGroup=$c("#"+groupId);
  const moistureGroup=$m("#"+groupId);
  if(!cushionGroup.length || !moistureGroup.length)throw new Error(
    "JRA official measurement group #"+groupId+" missing in cushion or moisture source."
  );
  const cushionUnits=cushionGroup.children(".unit").toArray().map((unit:any)=>({
    timeLabel:normalizeJraText($c(unit).children(".time").first().text()),
    value:normalizeJraText($c(unit).children(".cushion").first().text())
  }));
  const moistureUnits=moistureGroup.children(".unit").toArray().map((unit:any)=>{
    const $u=$m(unit);
    const readSurface=(name:string)=>{
      const $surface=$u.children("."+name).first();
      const $finish=$surface.children(".mg").first();
      const $fourth=$surface.children(".m4c").first();
      return {
        finishLine:normalizeJraText($finish.text()),
        fourthCorner:normalizeJraText($fourth.text()),
        finishLineCondition:$finish.attr("data-condition")||null,
        fourthCornerCondition:$fourth.attr("data-condition")||null
      };
    };
    return {
      timeLabel:normalizeJraText($u.children(".time").first().text()),
      turf:readSurface("turf"),dirt:readSurface("dirt"),
      note:normalizeJraText($u.children(".moist_caution").text())
    };
  });
  const parsed=parseJraMeasurementRecords({
    courseCode,venue,meetingDate,cushionUnits,moistureUnits,
    cushionSourceUrl:cushionUrl,moistureSourceUrl:moistureUrl
  });
  return {
    courseCode,cushionSourceUrl:cushionUrl,moistureSourceUrl:moistureUrl,
    cushionSourceCount:cushionUnits.length,moistureSourceCount:moistureUnits.length,
    records:parsed.records,errors:parsed.errors
  };
}
function inspectDataHtml(html:string){
  const $=load(html);
  const units=$(".unit").toArray().map((unit:any)=>{
    const $u=$(unit);
    const values:any={};
    for(const name of ["time","cushion","turf","dirt","g","4c","img","rain"]){
      const child=$u.children("."+name).first();
      if(child.length)values[name]=normalizeJraText(child.text()).slice(0,200);
    }
    const parent=$u.parent();
    return {parentId:parent.attr("id")||parent.attr("class")||null,values,text:normalizeJraText($u.text()).slice(0,500)};
  }).slice(0,80);
  const ids=$("[id]").toArray().map((el:any)=>$(el).attr("id")).filter(Boolean).slice(0,120);
  return {title:normalizeJraText($("title").text()),length:html.length,unitCount:$(".unit").length,ids,units};
}
async function inspectJraAjax(cname:string,referer:string){
  const url=BASE+"/JRADB/accessJ.html";
  const response=await fetch(url,{method:"POST",signal:AbortSignal.timeout(15000),headers:{
    "User-Agent":UA,"Accept":"application/json, text/javascript, */*; q=0.01",
    "Content-Type":"application/x-www-form-urlencoded; charset=UTF-8",
    "X-Requested-With":"XMLHttpRequest","Origin":BASE,"Referer":referer
  },body:"CNAME="+encodeURIComponent(cname)});
  const textBody=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
  let parsed:any=null;
  try{parsed=JSON.parse(textBody);}catch{}
  return {url,status:response.status,contentType:response.headers.get("content-type"),raw:textBody.slice(0,5000),json:parsed};
}
async function inspectPages(){
  const urls=await discoverTrackPages();
  const previews:any[]=[];
  for(const url of urls){
    const fetched=await fetchJraPage(url,ROOT);
    const info:any=htmlDiagnostics(fetched.html,fetched.url);
    let measurements:any;
    try{measurements=await loadDynamicMeasurementRecords(info);}
    catch(e){measurements={courseCode:info.currentCourse||null,records:[],errors:[String(e).slice(0,500)]};}
    previews.push({
      url:fetched.url,venue:info.venue,meetingDate:info.meetingDate,
      currentCourse:info.currentCourse||null,
      going:{turf:info.parsed.turfGoing,dirt:info.parsed.dirtGoing,
        weather:info.parsed.weather,status:info.sections.status},
      weeklyRange:info.parsed.weeklyRange,weeklyCutoff:info.parsed.weeklyCutoff,
      weeklyRows:info.parsed.weeklyRows,
      dynamicMeasurements:{
        courseCode:measurements.courseCode||null,
        cushionSourceUrl:measurements.cushionSourceUrl||null,
        moistureSourceUrl:measurements.moistureSourceUrl||null,
        cushionRows:measurements.cushionSourceCount??null,
        moistureRows:measurements.moistureSourceCount??null,
        records:measurements.records||[],errors:measurements.errors||[]
      }
    });
    await sleep(250);
  }
  return {status:"preview",version:VERSION,source:ROOT,page_count:previews.length,pages:previews};
}
function errorSummary(error:any){
  if(error instanceof Error)return error.message;
  if(error&&typeof error==="object"){
    const fields=["message","code","details","hint","status","statusCode"];
    const selected:any={};
    for(const key of fields)if(error[key]!==undefined&&error[key]!==null)selected[key]=error[key];
    if(Object.keys(selected).length)return JSON.stringify(selected);
    try{return JSON.stringify(error);}catch{}
  }
  return String(error??"Unknown error");
}
async function processBatch(db:any,runId:number){
  const capturedAt=capturedNow(),failures:string[]=[],pageReports:any[]=[];
  let pagesScanned=0,rowsWritten=0,rowsPrepared=0,stage="discover";
  try{
    const urls=await discoverTrackPages();
    const rows:any[]=[];
    console.info(JSON.stringify({event:"jra_track_batch_started",runId,urls:urls.length,parser:VERSION}));
    for(const url of urls){
      try{
        stage="fetch official page "+url;
        const fetched=await fetchJraPage(url,ROOT);
        pagesScanned++;
        const info=htmlDiagnostics(fetched.html,fetched.url);
        if(!info.meetingDate||!info.venue)throw new Error("Meeting date or venue could not be verified.");
        stage="parse official measurements "+info.venue+" "+String(info.currentCourse||"unknown");
        const measurements=await loadDynamicMeasurementRecords(info);
        const pageRowsData=await pageRows(info,capturedAt,measurements.records||[]);
        if(!pageRowsData.length)throw new Error("No official dynamic measurements or weekly observations were parsed.");
        rows.push(...pageRowsData);
        if(!(measurements.records||[]).length){
          failures.push(info.venue+": no JRA official cushion/moisture measurements matched the selected course "+String(info.currentCourse||"unknown"));
        }
        if((measurements.errors||[]).length)failures.push(info.venue+": "+measurements.errors.join("; "));
        const report={url:fetched.url,venue:info.venue,meeting_date:info.meetingDate,
          course_code:measurements.courseCode||null,observation_rows:pageRowsData.length,
          cushion_records:(measurements.records||[]).filter((x:any)=>x.recordType==="cushion_measurement").length,
          moisture_records:(measurements.records||[]).filter((x:any)=>x.recordType==="moisture_measurement").length,
          measurement_errors:measurements.errors||[],weekly_rows:(info.parsed.weeklyRows||[]).length};
        pageReports.push(report);
        console.info(JSON.stringify({event:"jra_track_page_parsed",runId,...report}));
      }catch(e){
        const message=errorSummary(e);
        failures.push(url+": "+message.slice(0,700));
        console.error(JSON.stringify({event:"jra_track_page_failed",runId,url,error:message}));
      }
      await sleep(350);
    }
    rowsPrepared=rows.length;
    for(let i=0;i<rows.length;i+=250){
      const batch=rows.slice(i,i+250);
      stage="upsert observations batch "+(Math.floor(i/250)+1);
      const write=await db.from("track_weather_observations").upsert(batch,{onConflict:"snapshot_key"});
      if(write.error)throw new Error("track_weather_observations upsert failed: "+errorSummary(write.error));
      rowsWritten+=batch.length;
      console.info(JSON.stringify({event:"jra_track_batch_written",runId,batchRows:batch.length,totalRowsWritten:rowsWritten}));
    }
    const status=failures.length?(rowsWritten?"partial":"failed"):"success";
    const audit=await db.from("source_sync_runs").update({
      finished_at:capturedNow(),status,pages_scanned:pagesScanned,links_discovered:rowsWritten,
      error_message:failures.length?failures.join("\\n").slice(0,4000):null
    }).eq("id",runId);
    if(audit.error)console.error(JSON.stringify({event:"jra_track_audit_update_failed",runId,error:errorSummary(audit.error)}));
    const result={status,run_id:runId,pages_scanned:pagesScanned,rows_prepared:rowsPrepared,
      observation_rows_upserted:rowsWritten,pages:pageReports,failures};
    console.info(JSON.stringify({event:"jra_track_batch_finished",...result}));
    return result;
  }catch(e){
    const message="Stage "+stage+": "+errorSummary(e);
    console.error(JSON.stringify({event:"jra_track_batch_failed",runId,stage,pagesScanned,rowsPrepared,rowsWritten,error:message}));
    const audit=await db.from("source_sync_runs").update({
      finished_at:capturedNow(),status:"failed",pages_scanned:pagesScanned,
      links_discovered:rowsWritten,error_message:message.slice(0,4000)
    }).eq("id",runId);
    if(audit.error)console.error(JSON.stringify({event:"jra_track_failure_audit_failed",runId,error:errorSummary(audit.error)}));
    return {status:"failed",run_id:runId,error:message,pages_scanned:pagesScanned,
      rows_prepared:rowsPrepared,rows_written:rowsWritten};
  }
}
async function authorized(req:Request){
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)return false;
  try{
    const {payload}=await jwtVerify(token,jwks,{issuer:"https://token.actions.githubusercontent.com",audience:"jra-keiba-track-weather"});
    const workflowRef=String(payload.workflow_ref||"");
    const allowed=workflowRef.endsWith("/.github/workflows/jra-track-weather-import.yml@refs/heads/main");
    return payload.repository==="indianmajan893/-"&&payload.ref==="refs/heads/main"&&allowed&&
      ["push","schedule","workflow_dispatch"].includes(String(payload.event_name||""));
  }catch{return false;}
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
  const url=new URL(req.url);
  if(req.method==="GET"&&url.searchParams.get("preview")==="1"){
    try{return json(await inspectPages());}
    catch(e){return json({status:"preview_failed",error:String(e).slice(0,1000)},502);}
  }
  if(req.method!=="POST")return json({error:"POST for import; GET ?preview=1 for read-only diagnostics"},405);
  if(!await authorized(req))return json({error:"GitHub Actions OIDC authorization required"},401);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const since=new Date(Date.now()-86400000).toISOString();
  const daily=await db.from("source_sync_runs").select("id",{count:"exact",head:true})
    .eq("source_id","jra_track_weather").gte("started_at",since);
  if(daily.error)return json({error:daily.error.message},500);
  if((daily.count||0)>=48)return json({error:"Daily JRA track-weather import limit reached"},429);
  const recent=await db.from("source_sync_runs").select("id",{count:"exact",head:true})
    .eq("source_id","jra_track_weather").gte("started_at",new Date(Date.now()-20*60000).toISOString());
  if(recent.error)return json({error:recent.error.message},500);
  if((recent.count||0)>0)return json({status:"throttled"},200);
  const active=await db.from("source_sync_runs").select("id,started_at")
    .eq("source_id","jra_track_weather").eq("status","running")
    .order("started_at",{ascending:false}).limit(1);
  if(active.error)return json({error:active.error.message},500);
  if(active.data?.[0]){
    const age=Date.now()-new Date(active.data[0].started_at).getTime();
    if(age<10*60000)return json({status:"throttled",active_run_id:active.data[0].id},200);
    await db.from("source_sync_runs").update({status:"failed",finished_at:capturedNow(),
      error_message:"Stale track-weather lease expired after 10 minutes."})
      .eq("id",active.data[0].id).eq("status","running");
  }
  const run=await db.from("source_sync_runs").insert({source_id:"jra_track_weather",status:"running",started_at:capturedNow()})
    .select("id").single();
  if(run.error)return json({error:run.error.message},500);
  EdgeRuntime.waitUntil(processBatch(db,Number(run.data.id)));
  return json({status:"started",run_id:run.data.id});
});
