import test from "node:test";
import assert from "node:assert/strict";
import "../jra-time-evaluation-engine.js";

const engine=globalThis.JRATimeEvaluation;

test("time grades use transparent same-condition percentile bands",()=>{
  assert.equal(engine.grade(99,8,120),"S");
  assert.equal(engine.grade(96,8,120),"A+");
  assert.equal(engine.grade(92,8,120),"A");
  assert.equal(engine.grade(84,8,120),"A-");
  assert.equal(engine.grade(70,8,120),"B+");
  assert.equal(engine.grade(52,8,120),"B");
  assert.equal(engine.grade(25,8,120),"B-");
  assert.equal(engine.grade(10,8,120),"C");
});

test("insufficient race or runner samples never receive an S-C rank",()=>{
  assert.equal(engine.grade(99,4,120),null);
  assert.equal(engine.grade(99,10,49),null);
  assert.equal(engine.grade(null,10,120),null);
});

test("the grade treats a higher faster-time percentile as better, without calling it a probability",()=>{
  const low=engine.grade(39.9,5,50),high=engine.grade(40.0,5,50);
  assert.equal(low,"B-");
  assert.equal(high,"B");
  assert.notEqual(high,low);
});

test("same-condition comparison requires exact venue, surface, distance, going and course variant",()=>{
  const target={venue_name:"中山",surface:"turf",distance_m:1200,going:"良",course_variant:"outer"};
  assert.equal(engine.exactSameCondition({...target},target),true);
  assert.equal(engine.exactSameCondition({...target,course_variant:null},target),false);
  assert.equal(engine.exactSameCondition({...target,going:"稍重"},target),false);
  assert.equal(engine.exactSameCondition({...target,venue_name:"東京"},target),false);
  assert.equal(engine.exactSameCondition({...target,distance_m:1600},target),false);
});

test("last-five summary is based on a median, requires three qualified starts, and keeps one-run grades visible",()=>{
  const target={race_date:"2026-12-13",venue_name:"中山",surface:"turf",distance_m:1200,going:"良",course_variant:"outer"};
  const base={time_peer_races:7,time_peer_runners:90,final_3f_peer_races:7,final_3f_peer_runners:90};
  const rows=[
    {...base,race_date:"2026-11-01",finish_time_ms:70000,time_percentile:99,final_3f_ms:34000,final_3f_percentile:95,...target, race_date:"2026-11-01"},
    {...base,race_date:"2026-10-01",finish_time_ms:71000,time_percentile:80,final_3f_ms:35000,final_3f_percentile:70,...target, race_date:"2026-10-01"},
    {...base,race_date:"2026-09-01",finish_time_ms:72000,time_percentile:60,final_3f_ms:null,final_3f_percentile:null,...target, race_date:"2026-09-01"},
    {...base,race_date:"2026-08-01",finish_time_ms:73000,time_percentile:null,final_3f_ms:null,final_3f_percentile:null,...target, race_date:"2026-08-01"},
    {...base,race_date:"2026-12-13",finish_time_ms:65000,time_percentile:100,...target}
  ];
  const summary=engine.summarize(rows,target);
  assert.equal(summary.rows.length,4);
  assert.equal(summary.qualifiedStarts,3);
  assert.equal(summary.medianPercentile,80);
  assert.equal(summary.medianGrade,"A-");
  assert.equal(summary.bestRelative.timeGrade,"S");
  assert.equal(summary.sameConditionStarts,4);
  assert.equal(summary.bestSameCondition.finish_time_ms,70000);
});

test("two qualified starts are shown but the combined five-start grade remains withheld",()=>{
  const target={race_date:"2026-12-13",venue_name:"札幌",surface:"turf",distance_m:1800,going:"良",course_variant:null};
  const rows=[90,70].map((p,i)=>({
    ...target,race_date:i===0?"2026-11-01":"2026-10-01",
    finish_time_ms:108000+i*1000,time_percentile:p,time_peer_races:6,time_peer_runners:70
  }));
  const summary=engine.summarize(rows,target);
  assert.equal(summary.qualifiedStarts,2);
  assert.equal(summary.medianGrade,null);
  assert.equal(summary.bestRelative.timeGrade,"A");
});

test("comparison clock formatting handles minutes and sub-minute races",()=>{
  assert.equal(engine.formatClock(123450),"2:03.5");
  assert.equal(engine.formatClock(67700),"1:07.7");
  assert.equal(engine.formatClock(null),"—");
});

test("only a same-condition past run can be labelled as a same-condition best clock",()=>{
  const target={race_date:"2026-12-13",venue_name:"中山",surface:"turf",distance_m:1200,going:"良",course_variant:"outer"};
  const rows=[
    {...target,race_date:"2026-11-01",finish_time_ms:68000,time_percentile:80,time_peer_races:5,time_peer_runners:50},
    {...target,race_date:"2026-10-01",finish_time_ms:67000,time_percentile:80,time_peer_races:5,time_peer_runners:50,course_variant:null}
  ];
  const s=engine.summarize(rows,target);
  assert.equal(s.sameConditionStarts,1);
  assert.equal(s.bestSameCondition.finish_time_ms,68000);
});
