import test from "node:test";
import assert from "node:assert/strict";
import "../jra-track-condition-engine.js";

const engine=globalThis.JRATrackConditionEngine;
const common={
  source_id:"jra_official_track_info",venue_name:"中山",surface:"turf",course_variant:"A",
  going:"良",weather_condition:"晴",rainfall_mm:0,sprinkling_status:"なし",
  source_url:"https://www.jra.go.jp/keiba/baba/"
};

test("aggregates separately timed official cushion and moisture rows without mixing course variants",()=>{
  const rows=engine.aggregate([
    {...common,race_date:"2026-12-06",observation_kind:"cushion_measurement",cushion_value:10.1,cushion_measured_at:"2026-12-05T22:00:00.000Z"},
    {...common,race_date:"2026-12-06",observation_kind:"moisture_measurement",moisture_finish_line_turf:9.5,moisture_fourth_corner_turf:11.1,moisture_measured_at:"2026-12-05T21:00:00.000Z"},
    {...common,race_date:"2026-12-05",observation_kind:"cushion_measurement",cushion_value:9.9,cushion_measured_at:"2026-12-04T22:00:00.000Z"},
    {...common,race_date:"2026-12-05",observation_kind:"moisture_measurement",moisture_finish_line_turf:9.6,moisture_fourth_corner_turf:10.8,moisture_measured_at:"2026-12-04T20:30:00.000Z"},
    {...common,race_date:"2026-12-06",course_variant:"B",observation_kind:"cushion_measurement",cushion_value:7.8,cushion_measured_at:"2026-12-05T22:00:00.000Z"}
  ]);
  assert.equal(rows.length,3);
  const sunday=rows.find(x=>x.race_date==="2026-12-06"&&x.course_variant==="A");
  assert.equal(sunday.cushion_value,10.1);
  assert.equal(sunday.moisture_finish_line,9.5);
  assert.equal(sunday.moisture_fourth_corner,11.1);
  assert.equal(sunday.cushion_measured_at,"2026-12-05T22:00:00.000Z");
  assert.equal(sunday.moisture_measured_at,"2026-12-05T21:00:00.000Z");
});

test("Saturday data carries into Sunday only when official measurements and conditions remain comparable",()=>{
  const sunday={...common,surface:"turf",course_variant:"A",cushion_value:10.1,moisture_finish_line:9.5,moisture_fourth_corner:11.1};
  const saturday={...sunday,race_date:"2026-12-05",cushion_value:9.9,moisture_finish_line:9.6,moisture_fourth_corner:10.8};
  assert.equal(engine.sameWeekendCondition(sunday,saturday),true);
  assert.equal(engine.sameWeekendCondition(sunday,{...saturday,course_variant:"B"}),false);
  assert.equal(engine.sameWeekendCondition(sunday,{...saturday,weather_condition:"曇"}),false);
  assert.equal(engine.sameWeekendCondition(sunday,{...saturday,cushion_value:null}),false);
  assert.equal(engine.sameWeekendCondition(sunday,{...saturday,sprinkling_status:"あり"}),false);
});

test("dirt comparison uses dirt moisture and does not require a turf cushion value",()=>{
  const sunday={...common,surface:"dirt",course_variant:"B",cushion_value:null,moisture_finish_line:11.2,moisture_fourth_corner:12.6,sprinkling_status:null};
  const saturday={...sunday,race_date:"2026-12-05",moisture_finish_line:11.4,moisture_fourth_corner:12.4};
  assert.equal(engine.sameWeekendCondition(sunday,saturday),true);
});
