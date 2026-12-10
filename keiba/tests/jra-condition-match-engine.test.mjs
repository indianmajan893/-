import test from "node:test";
import assert from "node:assert/strict";
import "../jra-condition-match-engine.js";

const engine=globalThis.JRAConditionMatchEngine;
const race={race_key:"R1",venue_name:"中山",surface:"turf",distance_m:1600};
const signal=(matchType,matchValue,extra={})=>({
  matchType,matchValue,venue_name:"中山",surface:"turf",distance_m:1600,
  cornerNo:4,runners:20,sampleRaces:4,top3Rate:0.4,baselineRate:0.2,delta:20,
  category:matchType,condition:String(matchValue),...extra
});

test("rank counts independent condition groups and returns the agreed stars",()=>{
  const entries=[{
    race_key:"R1",horse_id:"H1",horse_number:1,horse_name:"馬A",
    pedigree_verified:true,sire_name:"父A",damsire_name:"母父A",
    running_style:"先行",gate_number:2
  }];
  const signals=new Map([["R1",[
    signal("sire","父A"),signal("damsire","母父A"),
    signal("style","先行"),signal("gate","内")
  ]]]);
  const history=new Map([["H1",[
    {race_date:"2026-11-30",surface:"turf",distance_m:1600,running_style:"先行"},
    {race_date:"2026-11-23",surface:"turf",distance_m:1800,running_style:"先行"}
  ]]]);
  const result=engine.rank(entries,new Map([["R1",race]]),signals,history);
  assert.equal(result.length,1);
  assert.equal(result[0].count,3); // sire + damsire count once as bloodline
  assert.equal(result[0].rank,"◎");
});

test("cold, under-sampled, and zero-match conditions never become recommendations",()=>{
  const entries=[{race_key:"R1",horse_id:"H2",horse_number:2,pedigree_verified:true,sire_name:"父B"}];
  const signals=new Map([["R1",[
    signal("sire","父B",{delta:-10}),
    signal("style","逃げ",{sampleRaces:2}),
    signal("gate","外",{runners:10})
  ]]]);
  assert.deepEqual(engine.rank(entries,new Map([["R1",race]]),signals,new Map()),[]);
});

test("position matching uses only comparable verified recent history and requires two observations",()=>{
  const entry={race_key:"R1",horse_id:"H3",horse_number:3,horse_name:"馬C"};
  const positionSignal=signal("position","前方（前20〜40%）");
  const history=new Map([["H3",[
    {race_date:"2026-11-30",venue_name:"中山",surface:"turf",distance_m:1600,field_size:10,corner_positions:{positions:[2,3,3,4]}},
    {race_date:"2026-11-23",venue_name:"中山",surface:"turf",distance_m:1800,field_size:12,corner_positions:{positions:[3,3,4,4]}}
  ]]]);
  const result=engine.rank([entry],new Map([["R1",race]]),new Map([["R1",[positionSignal]]]),history);
  assert.equal(result.length,1);
  assert.equal(result[0].details[0].criterion,"位置取り");
  assert.equal(result[0].rank,"▲");
  assert.equal(result[0].positionEvidenceCount,2);
});

test("one observation is insufficient to match course position",()=>{
  const entry={race_key:"R1",horse_id:"H4",horse_number:4};
  const history=new Map([["H4",[
    {race_date:"2026-11-30",venue_name:"中山",surface:"turf",distance_m:1600,field_size:10,corner_positions:{positions:[1,2,2,2]}}
  ]]]);
  assert.deepEqual(engine.rank([entry],new Map([["R1",race]]),
    new Map([["R1",[signal("position","前方（前20〜40%）")]]]),history),[]);
});

test("all four independent criteria produce the top ★ rank; bloodline still counts once",()=>{
  const entry={race_key:"R1",horse_id:"H5",horse_number:5,pedigree_verified:true,
    sire_name:"父A",damsire_name:"母父A",gate_number:2};
  const history=new Map([["H5",[
    {race_date:"2026-11-30",venue_name:"中山",surface:"turf",distance_m:1600,field_size:10,running_style:"先行",corner_positions:{positions:[2,3,3,4]}},
    {race_date:"2026-11-23",venue_name:"中山",surface:"turf",distance_m:1800,field_size:12,running_style:"先行",corner_positions:{positions:[3,3,4,4]}}
  ]]]);
  const signals=new Map([["R1",[
    signal("sire","父A"),signal("damsire","母父A"),
    signal("style","先行"),signal("gate","内"),
    signal("position","前方（前20〜40%）")
  ]]]);
  const result=engine.rank([entry],new Map([["R1",race]]),signals,history);
  assert.equal(result.length,1);
  assert.equal(result[0].count,4);
  assert.equal(result[0].rank,"★");
  assert.equal(result[0].details.find(x=>x.criterion==="脚質").styleEvidenceCount,2);
});

test("two independent positive criteria produce 〇",()=>{
  const entry={race_key:"R1",horse_id:"H6",horse_number:6,pedigree_verified:true,sire_name:"父A",gate_number:2};
  const signals=new Map([["R1",[signal("sire","父A"),signal("gate","内")]]]);
  const result=engine.rank([entry],new Map([["R1",race]]),signals,new Map());
  assert.equal(result[0].count,2);
  assert.equal(result[0].rank,"〇");
});
