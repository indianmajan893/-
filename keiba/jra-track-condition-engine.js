/* JRA official track snapshots; combine measured rows only when course and sample evidence align. */
(function(root){
  "use strict";
  const finite=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
  const within=(a,b,tolerance)=>finite(a)&&finite(b)&&Math.abs(Number(a)-Number(b))<=tolerance;
  function aggregate(rows){
    const grouped=new Map();
    for(const row of rows||[]){
      if(row.source_id!=="jra_official_track_info")continue;
      if(row.observation_kind!=="cushion_measurement"&&row.observation_kind!=="moisture_measurement")continue;
      const variant=String(row.course_variant||row.raw_payload?.official_course_code||"").trim().toUpperCase();
      if(!["A","B","C"].includes(variant))continue;
      const key=[row.race_date,row.venue_name,row.surface,variant].join("|");
      if(!grouped.has(key))grouped.set(key,{
        race_date:row.race_date,venue_name:row.venue_name,surface:row.surface,course_variant:variant,
        going:null,cushion_value:null,cushion_measured_at:null,moisture_finish_line:null,
        moisture_fourth_corner:null,moisture_measured_at:null,rainfall_mm:null,weather_condition:null,
        sprinkling_status:null,report_cutoff_at:null,track_condition_measured_at:null,
        maintenance_notes:[],source_urls:[]
      });
      const item=grouped.get(key);
      if(row.going)item.going=row.going;
      if(row.observation_kind==="cushion_measurement"&&finite(row.cushion_value)){
        const at=String(row.cushion_measured_at||row.observed_at||"");
        if(!item.cushion_measured_at||at>String(item.cushion_measured_at)){
          item.cushion_value=Number(row.cushion_value);item.cushion_measured_at=at||null;
        }
      }
      if(row.observation_kind==="moisture_measurement"){
        const finish=row.surface==="turf"?row.moisture_finish_line_turf:row.moisture_finish_line_dirt;
        const fourth=row.surface==="turf"?row.moisture_fourth_corner_turf:row.moisture_fourth_corner_dirt;
        const at=String(row.moisture_measured_at||row.observed_at||"");
        if(!item.moisture_measured_at||at>String(item.moisture_measured_at)){
          item.moisture_finish_line=finite(finish)?Number(finish):null;
          item.moisture_fourth_corner=finite(fourth)?Number(fourth):null;
          item.moisture_measured_at=at||null;
        }
      }
      if(row.track_condition_measured_at)item.track_condition_measured_at=row.track_condition_measured_at;
      if(finite(row.rainfall_mm))item.rainfall_mm=Number(row.rainfall_mm);
      if(row.weather_condition)item.weather_condition=row.weather_condition;
      if(row.sprinkling_status!==null&&row.sprinkling_status!==undefined)item.sprinkling_status=row.sprinkling_status;
      if(row.report_cutoff_at)item.report_cutoff_at=row.report_cutoff_at;
      if(Array.isArray(row.maintenance_notes))item.maintenance_notes=[...new Set([...item.maintenance_notes,...row.maintenance_notes])];
      if(row.source_url&&!item.source_urls.includes(row.source_url))item.source_urls.push(row.source_url);
    }
    return [...grouped.values()].sort((a,b)=>a.race_date.localeCompare(b.race_date)||
      a.venue_name.localeCompare(b.venue_name,"ja")||a.surface.localeCompare(b.surface)||a.course_variant.localeCompare(b.course_variant));
  }
  function sameWeekendCondition(sunday,saturday){
    if(!sunday||!saturday||sunday.course_variant!==saturday.course_variant||!sunday.course_variant)return false;
    if(!sunday.going||!saturday.going||sunday.going!==saturday.going)return false;
    if(!sunday.weather_condition||!saturday.weather_condition||sunday.weather_condition!==saturday.weather_condition)return false;
    if(!within(sunday.rainfall_mm,saturday.rainfall_mm,1))return false;
    if(sunday.surface==="turf"){
      if(!within(sunday.cushion_value,saturday.cushion_value,0.5))return false;
      if(!within(sunday.moisture_finish_line,saturday.moisture_finish_line,1)||
         !within(sunday.moisture_fourth_corner,saturday.moisture_fourth_corner,1))return false;
      if(sunday.sprinkling_status===null||sunday.sprinkling_status===undefined||
         saturday.sprinkling_status===null||saturday.sprinkling_status===undefined||
         sunday.sprinkling_status!==saturday.sprinkling_status)return false;
    }else if(sunday.surface==="dirt"){
      if(!within(sunday.moisture_finish_line,saturday.moisture_finish_line,1)||
         !within(sunday.moisture_fourth_corner,saturday.moisture_fourth_corner,1))return false;
    }else return false;
    return true;
  }
  root.JRATrackConditionEngine={aggregate,sameWeekendCondition};
})(globalThis);
