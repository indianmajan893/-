import test from "node:test";
import assert from "node:assert/strict";
import "../jra-track-consistency.js";

const {buildTrackObservationSnapshots,sameDailyTrackCondition,TRACK_STABILITY_LIMITS}=globalThis.JRATrackConsistency;

test("track observations combine latest official measurements with weekly weather by date and surface",()=>{
  const rows=[
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",observed_at:"2026-12-05T23:00:00.000Z",observation_kind:"observed",rainfall_mm:0,weather_condition:"晴",sprinkling_status:"なし",source_url:"https://www.jra.go.jp/keiba/baba/"},
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",course_variant:"A",observed_at:"2026-12-05T22:00:00.000Z",observation_kind:"cushion_measurement",cushion_value:10.1,cushion_measured_at:"2026-12-05T22:00:00.000Z"},
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",course_variant:"A",observed_at:"2026-12-05T21:00:00.000Z",observation_kind:"moisture_measurement",moisture_finish_line_turf:9.5,moisture_fourth_corner_turf:11.1,moisture_measured_at:"2026-12-05T21:00:00.000Z"}
  ];
  const map=buildTrackObservationSnapshots(rows,[]);
  const snapshot=map.get("2026-12-06|中山|turf|A");
  assert.equal(snapshot.cushionValue,10.1);
  assert.equal(snapshot.moistureFinishLine,9.5);
  assert.equal(snapshot.moistureFourthCorner,11.1);
  assert.equal(snapshot.rainfallMm,0);
  assert.equal(snapshot.sprinkling,"なし");
  assert.equal(snapshot.weatherObservationKind,"observed");
});

test("Sunday includes Saturday turf evidence only when going, weather, sprinkling and measured values remain stable",()=>{
  const saturday={course_variant:"A",surface:"turf",going:"良",weather:"晴",weatherObservationKind:"observed",rainfallMm:0,sprinkling:"なし",cushionValue:10.1,moistureFinishLine:9.5,moistureFourthCorner:11.1};
  const sunday={...saturday,cushionValue:10.4,moistureFinishLine:10.0,moistureFourthCorner:11.8};
  assert.equal(sameDailyTrackCondition(sunday,saturday),true);
  assert.equal(TRACK_STABILITY_LIMITS.cushionValue,0.5);
  assert.equal(TRACK_STABILITY_LIMITS.moisturePercentagePoints,1.0);
});

test("different going, rain, unknown measurements or larger changes block Saturday carry-over",()=>{
  const saturday={course_variant:"A",surface:"turf",going:"良",weather:"晴",weatherObservationKind:"observed",rainfallMm:0,sprinkling:"なし",cushionValue:10.1,moistureFinishLine:9.5,moistureFourthCorner:11.1};
  assert.equal(sameDailyTrackCondition({...saturday,going:"稍重"},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,rainfallMm:0.1},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,cushionValue:10.8},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,moistureFinishLine:11.0},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,moistureFourthCorner:null},saturday),false);
});

test("dirt conditions compare measured moisture and rainfall without turf cushion or sprinkling fields",()=>{
  const saturday={course_variant:"B",surface:"dirt",going:"稍重",weather:"晴",weatherObservationKind:"observed",rainfallMm:0,moistureFinishLine:8.0,moistureFourthCorner:8.5};
  const sunday={...saturday,moistureFinishLine:8.8,moistureFourthCorner:9.2};
  assert.equal(sameDailyTrackCondition(sunday,saturday),true);
  assert.equal(sameDailyTrackCondition({...sunday,rainfallMm:1.0},saturday),false);
});

test("official A/B/C course observations never merge and weekend carry-over requires the same course code",()=>{
  const rows=[
    {race_date:"2026-12-06",venue_name:"阪神",surface:"turf",course_variant:"A",source_id:"jra_official_track_info",observation_kind:"cushion_measurement",cushion_value:10.1,cushion_measured_at:"2026-12-05T22:00:00.000Z",observed_at:"2026-12-05T22:00:00.000Z"},
    {race_date:"2026-12-06",venue_name:"阪神",surface:"turf",course_variant:"B",source_id:"jra_official_track_info",observation_kind:"cushion_measurement",cushion_value:7.8,cushion_measured_at:"2026-12-05T22:00:00.000Z",observed_at:"2026-12-05T22:00:00.000Z"},
    {race_date:"2026-12-05",venue_name:"阪神",surface:"turf",course_variant:"A",source_id:"jra_official_track_info",observation_kind:"cushion_measurement",cushion_value:10.0,cushion_measured_at:"2026-12-04T22:00:00.000Z",observed_at:"2026-12-04T22:00:00.000Z"}
  ];
  const map=buildTrackObservationSnapshots(rows,[]);
  assert.equal(map.size,3);
  assert.equal(map.get("2026-12-06|阪神|turf|A").cushionValue,10.1);
  assert.equal(map.get("2026-12-06|阪神|turf|B").cushionValue,7.8);
  const saturday={
    course_variant:"A",surface:"turf",going:"良",weather:"晴",weatherObservationKind:"observed",rainfallMm:0,
    sprinkling:"なし",cushionValue:10.0,moistureFinishLine:10,moistureFourthCorner:11
  };
  const sunday={...saturday,cushionValue:10.1};
  assert.equal(sameDailyTrackCondition(sunday,saturday),true);
  assert.equal(sameDailyTrackCondition({...sunday,course_variant:"B"},saturday),false);
});

test("unknown, ALL or missing course codes cannot be treated as the same JRA official course",()=>{
  const sample={surface:"turf",course_variant:"A",going:"良",weather:"晴",weatherObservationKind:"observed",rainfallMm:0,sprinkling:"なし",cushionValue:10,moistureFinishLine:9,moistureFourthCorner:10};
  assert.equal(sameDailyTrackCondition({...sample,course_variant:"ALL"},{...sample,course_variant:"ALL"}),false);
  assert.equal(sameDailyTrackCondition({...sample,course_variant:"UNKNOWN"},{...sample,course_variant:"UNKNOWN"}),false);
  assert.equal(sameDailyTrackCondition(sample,{...sample,course_variant:"A"}),false);
});

test("weekly forecasts are displayed as forecasts but never justify Saturday carry-over",()=>{
  const saturday={course_variant:"A",surface:"turf",going:"良",weather:"晴",weatherObservationKind:"observed",
    rainfallMm:0,sprinkling:"なし",cushionValue:10,moistureFinishLine:9,moistureFourthCorner:10};
  const sunday={...saturday,weatherObservationKind:"forecast"};
  assert.equal(sameDailyTrackCondition(sunday,saturday),false);
});
