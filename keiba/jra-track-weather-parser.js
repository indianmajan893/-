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
      if(n>=5 && n<=20 && ![7,8,10,12].includes(n))return n;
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
