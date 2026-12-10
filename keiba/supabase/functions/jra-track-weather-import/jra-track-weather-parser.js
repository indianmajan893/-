/* Pure parsing helpers for JRA's official track-information pages. */
const VENUE_NAMES = ["札幌","函館","福島","新潟","東京","中山","中京","京都","阪神","小倉"];
const GOINGS = ["不良","稍重","良","重"];

export function normalizeJraText(value) {
  return String(value ?? "").normalize("NFKC").replace(/[　\t\r\n]+/g," ").replace(/\s+/g," ").trim();
}

function firstMatch(text, regex) {
  const m = String(text ?? "").match(regex);
  return m ? m[1] : null;
}
function asNumber(value) {
  const m = String(value ?? "").replace(/,/g,"").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}
function dateParts(text, regex) {
  const m = String(text ?? "").match(regex);
  return m ? {year:Number(m[1]),month:Number(m[2]),day:Number(m[3])} : null;
}
function dateIso(parts) {
  if(!parts)return null;
  return String(parts.year).padStart(4,"0")+"-"+String(parts.month).padStart(2,"0")+"-"+String(parts.day).padStart(2,"0");
}
function addDays(iso, days) {
  const d = new Date(iso+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function getVenue(text) {
  const s=String(text ?? "");
  return VENUE_NAMES.find(name => new RegExp(name+"競馬場").test(s)) ??
    VENUE_NAMES.find(name => s.includes(name+"競馬")) ?? null;
}
function getMeetingDate(text) {
  const s=String(text ?? "");
  return dateIso(
    dateParts(s,/第\s*\d+回[^\n]{0,40}?競馬第\s*\d+日[（(]\s*(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日/) ??
    dateParts(s,/(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日/)
  );
}
function sectionBetween(text,startLabel,endLabel) {
  const s=String(text ?? "");
  const start=s.indexOf(startLabel);
  if(start<0)return "";
  const end=endLabel ? s.indexOf(endLabel,start+startLabel.length) : -1;
  return s.slice(start,end>start ? end : Math.min(s.length,start+1800));
}
function getGoingAndWeather(statusText) {
  const s=normalizeJraText(statusText);
  return {
    weather:firstMatch(s,/天候\s*[:：]\s*([^\s]+)/),
    turfGoing:firstMatch(s,/芝\s*(不良|稍重|重|良)/),
    dirtGoing:firstMatch(s,/ダート\s*(不良|稍重|重|良)/)
  };
}
function parseMoisture(tables) {
  const table=(tables ?? []).find(rows => {
    const all=normalizeJraText((rows ?? []).flat().join(" "));
    return all.includes("ゴール前") && all.includes("4コーナー");
  });
  if(!table)return {turf:null,dirt:null,tableFound:false};
  const readRow=(label)=>{
    const row=table.find(cells => normalizeJraText(cells?.[0])===label ||
      normalizeJraText(cells?.join(" ")).startsWith(label+" "));
    if(!row)return null;
    const values=row.slice(1).map(asNumber).filter(x=>x!==null);
    if(values.length<2)return null;
    return {finishLine:values[0],fourthCorner:values[1]};
  };
  return {turf:readRow("芝"),dirt:readRow("ダート"),tableFound:true};
}
function parseWeeklyRange(text, meetingDate) {
  const s=normalizeJraText(text);
  const m=s.match(/(\d{1,2})月(\d{1,2})日[（(][^）)]*[）)]\s*から\s*(\d{1,2})月(\d{1,2})日/);
  if(!m || !meetingDate)return null;
  const year=Number(meetingDate.slice(0,4)), eventMonth=Number(meetingDate.slice(5,7));
  const startMonth=Number(m[1]),startDay=Number(m[2]),endMonth=Number(m[3]),endDay=Number(m[4]);
  let startYear=year;
  if(startMonth>endMonth && eventMonth===endMonth)startYear=year-1;
  if(startMonth<endMonth && eventMonth<endMonth)startYear=year-1;
  const start=dateIso({year:startYear,month:startMonth,day:startDay});
  const endYear=(endMonth<startMonth)?startYear+1:startYear;
  const end=dateIso({year:endYear,month:endMonth,day:endDay});
  return {start,end};
}
function parseWeeklyCutoff(text, meetingDate) {
  const s=normalizeJraText(text);
  const m=s.match(/(\d{1,2})月(\d{1,2})日[（(][^）)]*[）)]\s*(\d{1,2})時現在/);
  if(!m || !meetingDate)return null;
  const eventYear=Number(meetingDate.slice(0,4)),eventMonth=Number(meetingDate.slice(5,7));
  const month=Number(m[1]),day=Number(m[2]);
  const year=(month>eventMonth && eventMonth<=2)?eventYear-1:eventYear;
  const hour=Number(m[3]);
  return {date:dateIso({year,month,day}),timeLabel:hour+"時現在",
    timestamp:new Date(dateIso({year,month,day})+"T"+String(hour).padStart(2,"0")+":00:00+09:00").toISOString()};
}
function parseWeeklyWeather(tables,text,meetingDate) {
  const range=parseWeeklyRange(text,meetingDate);
  const cutoff=parseWeeklyCutoff(text,meetingDate);
  if(!range || !cutoff)return {rows:[],range,cutoff};
  const table=(tables ?? []).find(rows => {
    const all=normalizeJraText((rows ?? []).flat().join(" "));
    return all.includes("天候") && all.includes("雨量");
  });
  if(!table)return {rows:[],range,cutoff};
  const header=table.reduce((best,row)=> {
    const days=(row ?? []).filter(x=>/\d{1,2}日/.test(normalizeJraText(x))).length;
    const current=(best ?? []).filter(x=>/\d{1,2}日/.test(normalizeJraText(x))).length;
    return days>current ? row : best;
  },[]);
  const headerDates=(header ?? []).map(cell=>firstMatch(normalizeJraText(cell),/(\d{1,2})日/));
  const dayNumbers=headerDates.filter(Boolean).map(Number);
  if(dayNumbers.length<3)return {rows:[],range,cutoff};
  const rowByLabel=(pattern)=>(table ?? []).find(row=>pattern.test(normalizeJraText(row?.[0])));
  const weatherRow=rowByLabel(/^天候/),rainRow=rowByLabel(/^雨量/),waterRow=rowByLabel(/^芝コースの散水/);
  const weekStart=new Date(range.start+"T00:00:00Z");
  let cursor=range.start;
  const mapped=[];
  for(let i=0;i<headerDates.length;i++){
    const dayNo=headerDates[i] ? Number(headerDates[i]) : null;
    if(dayNo===null)continue;
    let guard=0;
    while(new Date(cursor+"T00:00:00Z").getUTCDate()!==dayNo && guard<35){cursor=addDays(cursor,1);guard++;}
    if(guard>=35)continue;
    const index=i;
    const weather=weatherRow ? normalizeJraText(weatherRow[index] ?? "") : "";
    const rainfall=rainRow ? asNumber(rainRow[index]) : null;
    const sprinkling=waterRow ? normalizeJraText(waterRow[index] ?? "") : "";
    const observationKind=cursor<=cutoff.date ? "observed" : "forecast";
    mapped.push({date:cursor,weather:weather || null,rainfallMm:rainfall,
      sprinkling:sprinkling || null,observationKind});
    cursor=addDays(cursor,1);
  }
  return {rows:mapped,range,cutoff};
}
function parseMeasurementTime(selects,kind) {
  const list=(selects ?? []).filter(x=>{
    const context=normalizeJraText([x.label,x.nearbyHeading,x.id,x.name].join(" "));
    return kind==="cushion" ? /クッション値/.test(context) : /含水率/.test(context);
  });
  for(const item of list){
    const candidates=[item.selectedText,item.value,...(item.options ?? [])].filter(Boolean);
    for(const candidate of candidates){
      const m=normalizeJraText(candidate).match(/(\d{1,2})時(?:\s*(\d{1,2})分)?/);
      if(m)return String(Number(m[1])).padStart(2,"0")+":"+(m[2]??"00").padStart(2,"0");
      const t=normalizeJraText(candidate).match(/(\d{1,2}):(\d{2})/);
      if(t)return t[1].padStart(2,"0")+":"+t[2];
    }
  }
  return null;
}
function timeToIso(date,hhmm) {
  if(!date || !hhmm)return null;
  return new Date(date+"T"+hhmm+":00+09:00").toISOString();
}
function parseCushionValue(section,svgTexts,scripts) {
  const sources=[section,...(svgTexts??[]),...(scripts??[])].map(normalizeJraText);
  for(const s of sources){
    const m=s.match(/(?:クッション値|測定値)\s*[:：=]?\s*(\d{1,2}\.\d{1,2})/);
    if(m){
      const n=Number(m[1]);
      if(n>=5 && n<=20)return n;
    }
  }
  return null;
}
export function parseJraTrackPage(input) {
  const bodyText=normalizeJraText(input.bodyText);
  const meetingDate=getMeetingDate(bodyText);
  const venue=getVenue(input.title+" "+bodyText.slice(0,1200));
  const statusText=sectionBetween(bodyText,"馬場状態","芝のクッション値");
  const status=getGoingAndWeather(statusText);
  const moisture=parseMoisture(input.tables);
  const cushionSection=sectionBetween(bodyText,"芝のクッション値","含水率");
  const cushionValue=parseCushionValue(cushionSection,input.svgTexts,input.scriptSnippets);
  const cushionTime=parseMeasurementTime(input.selects,"cushion");
  const moistureTime=parseMeasurementTime(input.selects,"moisture");
  const weekly=parseWeeklyWeather(input.tables,bodyText,meetingDate);
  return {
    venue,meetingDate,weather:status.weather,turfGoing:status.turfGoing,dirtGoing:status.dirtGoing,
    cushionValue,cushionSection,cushionTime,cushionMeasuredAt:timeToIso(meetingDate,cushionTime),
    moisture,moistureTime,moistureMeasuredAt:timeToIso(meetingDate,moistureTime),
    statusSection:statusText,weeklyRows:weekly.rows,weeklyRange:weekly.range,weeklyCutoff:weekly.cutoff
  };
}


export function parseJraMeasurementDateTime(label,referenceDate) {
  const s=normalizeJraText(label);
  const m=s.match(/(\d{1,2})月(\d{1,2})日.*?(\d{1,2})時(\d{1,2})分/);
  if(!m || !/^\d{4}-\d{2}-\d{2}$/.test(String(referenceDate||"")))return null;
  const refYear=Number(referenceDate.slice(0,4)),refMonth=Number(referenceDate.slice(5,7));
  const month=Number(m[1]),day=Number(m[2]),hour=Number(m[3]),minute=Number(m[4]);
  let year=refYear;
  if(month-refMonth>=6)year--;
  else if(refMonth-month>=6)year++;
  const isoDate=dateIso({year,month,day});
  const hh=String(hour).padStart(2,"0"),mm=String(minute).padStart(2,"0");
  const timestamp=new Date(isoDate+"T"+hh+":"+mm+":00+09:00").toISOString();
  return {date:isoDate,time:hh+":"+mm,timeLabel:s,timestamp};
}

function finiteMeasurement(value) {
  if(value===null || value===undefined || value==="")return null;
  const n=Number(String(value).replace(/,/g,""));
  return Number.isFinite(n)?n:null;
}

export function parseJraMeasurementRecords(input) {
  const courseCode=String(input?.courseCode||"").trim().toUpperCase();
  const venue=String(input?.venue||"").trim();
  const referenceDate=String(input?.meetingDate||"").trim();
  if(!/^[A-Z]$/.test(courseCode))return {records:[],errors:["JRA official current-course code is missing or invalid; measurement group was not guessed."]};
  if(!venue || !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate))
    return {records:[],errors:["Official venue or meeting date is missing."]};
  const records=[],errors=[];
  for(const item of input?.cushionUnits||[]){
    const parsedTime=parseJraMeasurementDateTime(item.timeLabel,referenceDate);
    const value=finiteMeasurement(item.value);
    if(!parsedTime || value===null){
      errors.push("Skipped unparsed cushion row: "+normalizeJraText(item.timeLabel));
      continue;
    }
    records.push({
      recordType:"cushion_measurement",courseCode,venue,surface:"turf",
      date:parsedTime.date,measurementAt:parsedTime.timestamp,
      time:parsedTime.time,timeLabel:parsedTime.timeLabel,cushionValue:value,
      sourceUrl:input.cushionSourceUrl||null
    });
  }
  for(const item of input?.moistureUnits||[]){
    const parsedTime=parseJraMeasurementDateTime(item.timeLabel,referenceDate);
    if(!parsedTime){
      errors.push("Skipped unparsed moisture row: "+normalizeJraText(item.timeLabel));
      continue;
    }
    for(const surface of ["turf","dirt"]){
      const raw=surface==="turf"?item.turf:item.dirt;
      const finishLine=finiteMeasurement(raw?.finishLine);
      const fourthCorner=finiteMeasurement(raw?.fourthCorner);
      if(finishLine===null && fourthCorner===null){
        errors.push("Skipped empty "+surface+" moisture row at "+parsedTime.timeLabel);
        continue;
      }
      records.push({
        recordType:"moisture_measurement",courseCode,venue,surface,
        date:parsedTime.date,measurementAt:parsedTime.timestamp,
        time:parsedTime.time,timeLabel:parsedTime.timeLabel,
        moistureFinishLine:finishLine,moistureFourthCorner:fourthCorner,
        finishLineCondition:raw?.finishLineCondition||null,
        fourthCornerCondition:raw?.fourthCornerCondition||null,
        note:normalizeJraText(item.note)||null,
        sourceUrl:input.moistureSourceUrl||null
      });
    }
  }
  records.sort((a,b)=>a.measurementAt.localeCompare(b.measurementAt)||
    a.recordType.localeCompare(b.recordType)||a.surface.localeCompare(b.surface));
  return {records,errors};
}

export function parseJraTrackConditionTimestamp(statusText,meetingDate) {
  const s=normalizeJraText(statusText);
  const m=s.match(/馬場状態\s*[（(](\d{1,2})月(\d{1,2})日[\s\S]{0,40}?(正午|午前|午後)(?:\s*\d{1,2}時)?現在/);
  if(!m)return null;
  const refYear=Number(String(meetingDate).slice(0,4)),refMonth=Number(String(meetingDate).slice(5,7));
  if(!Number.isFinite(refYear)||!Number.isFinite(refMonth))return null;
  const month=Number(m[1]),day=Number(m[2]);
  let year=refYear;
  if(month-refMonth>=6)year--;
  else if(refMonth-month>=6)year++;
  if(m[3]!=="正午")return {date:dateIso({year,month,day}),timestamp:null,exactTime:false};
  const date=dateIso({year,month,day});
  return {date,timestamp:new Date(date+"T12:00:00+09:00").toISOString(),exactTime:true};
}

function parseJraMeasurementLabel(value, meetingDate) {
  const s=normalizeJraText(value);
  const match=s.match(/(\d{1,2})月(\d{1,2})日(?:[（(][^）)]*[）)])?\s*(\d{1,2})時(\d{2})分/);
  if(!match || !meetingDate)return null;
  const eventYear=Number(meetingDate.slice(0,4)),eventMonth=Number(meetingDate.slice(5,7));
  const month=Number(match[1]),day=Number(match[2]),hour=Number(match[3]),minute=Number(match[4]);
  let year=eventYear;
  if(month-eventMonth>6)year--;
  else if(eventMonth-month>6)year++;
  const date=String(year).padStart(4,"0")+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
  return {date,iso:new Date(date+"T"+String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0")+":00+09:00").toISOString(),label:s};
}
function numericPair(value) {
  const matches=String(value??"").match(/-?\d+(?:\.\d+)?/g)||[];
  return matches.length>=2 ? {finishLine:Number(matches[0]),fourthCorner:Number(matches[1])} : null;
}
export function combineJraDynamicMeasurements(cushionUnits, moistureUnits, meetingDate) {
  const rows=new Map();
  const ensure=(variant,date)=>{
    const key=variant+"|"+date;
    if(!rows.has(key))rows.set(key,{courseVariant:variant,date,cushionValue:null,cushionMeasuredAt:null,moistureMeasuredAt:null,turfMoisture:null,dirtMoisture:null,turfNote:null,dirtNote:null,sourceLabels:{cushion:null,moisture:null}});
    return rows.get(key);
  };
  for(const unit of cushionUnits||[]){
    const variant=String(unit.parentId||"").replace(/^rc/i,"").toUpperCase();
    if(!["A","B","C"].includes(variant))continue;
    const dateTime=parseJraMeasurementLabel(unit.values?.time,meetingDate);
    const value=Number(String(unit.values?.cushion??"").trim());
    if(!dateTime||!Number.isFinite(value)||value<5||value>20)continue;
    const row=ensure(variant,dateTime.date);
    if(!row.cushionMeasuredAt||dateTime.iso>row.cushionMeasuredAt){
      row.cushionValue=value;row.cushionMeasuredAt=dateTime.iso;row.sourceLabels.cushion=dateTime.label;
    }
  }
  for(const unit of moistureUnits||[]){
    const variant=String(unit.parentId||"").replace(/^rc/i,"").toUpperCase();
    if(!["A","B","C"].includes(variant))continue;
    const dateTime=parseJraMeasurementLabel(unit.values?.time,meetingDate);
    if(!dateTime)continue;
    const turf=numericPair(unit.values?.turf),dirt=numericPair(unit.values?.dirt);
    if(!turf&&!dirt)continue;
    const row=ensure(variant,dateTime.date);
    if(!row.moistureMeasuredAt||dateTime.iso>row.moistureMeasuredAt){
      row.turfMoisture=turf;row.dirtMoisture=dirt;row.moistureMeasuredAt=dateTime.iso;
      row.sourceLabels.moisture=dateTime.label;
      row.turfNote=String(unit.values?.turfNote||"").trim()||null;
      row.dirtNote=String(unit.values?.dirtNote||"").trim()||null;
    }
  }
  return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.courseVariant.localeCompare(b.courseVariant));
}
