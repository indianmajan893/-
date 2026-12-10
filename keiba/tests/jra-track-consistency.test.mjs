import test from "node:test";
import assert from "node:assert/strict";
import "../jra-track-consistency.js";

const {buildTrackObservationSnapshots,sameDailyTrackCondition,TRACK_STABILITY_LIMITS}=globalThis.JRATrackConsistency;

test("track observations combine latest official measurements with weekly weather by date and surface",()=>{
  const rows=[
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",observed_at:"2026-12-05T23:00:00.000Z",observation_kind:"observed",rainfall_mm:0,weather_condition:"晴",sprinkling_status:"なし",source_url:"https://www.jra.go.jp/keiba/baba/"},
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",observed_at:"2026-12-05T22:00:00.000Z",observation_kind:"cushion_measurement",cushion_value:10.1,cushion_measured_at:"2026-12-05T22:00:00.000Z"},
    {race_date:"2026-12-06",venue_name:"中山",surface:"turf",observed_at:"2026-12-05T21:00:00.000Z",observation_kind:"moisture_measurement",moisture_finish_line_turf:9.5,moisture_fourth_corner_turf:11.1,moisture_measured_at:"2026-12-05T21:00:00.000Z"}
  ];
  const map=buildTrackObservationSnapshots(rows,[]);
  const snapshot=map.get("2026-12-06|中山|turf");
  assert.equal(snapshot.cushionValue,10.1);
  assert.equal(snapshot.moistureFinishLine,9.5);
  assert.equal(snapshot.moistureFourthCorner,11.1);
  assert.equal(snapshot.rainfallMm,0);
  assert.equal(snapshot.sprinkling,"なし");
});

test("Sunday includes Saturday turf evidence only when going, weather, sprinkling and measured values remain stable",()=>{
  const saturday={surface:"turf",going:"良",weather:"晴",rainfallMm:0,sprinkling:"なし",cushionValue:10.1,moistureFinishLine:9.5,moistureFourthCorner:11.1};
  const sunday={...saturday,cushionValue:10.4,moistureFinishLine:10.0,moistureFourthCorner:11.8};
  assert.equal(sameDailyTrackCondition(sunday,saturday),true);
  assert.equal(TRACK_STABILITY_LIMITS.cushionValue,0.5);
  assert.equal(TRACK_STABILITY_LIMITS.moisturePercentagePoints,1.0);
});

test("different going, rain, unknown measurements or larger changes block Saturday carry-over",()=>{
  const saturday={surface:"turf",going:"良",weather:"晴",rainfallMm:0,sprinkling:"なし",cushionValue:10.1,moistureFinishLine:9.5,moistureFourthCorner:11.1};
  assert.equal(sameDailyTrackCondition({...saturday,going:"稍重"},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,rainfallMm:0.1},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,cushionValue:10.8},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,moistureFinishLine:11.0},saturday),false);
  assert.equal(sameDailyTrackCondition({...saturday,moistureFourthCorner:null},saturday),false);
});

test("dirt conditions compare measured moisture and rainfall without turf cushion or sprinkling fields",()=>{
  const saturday={surface:"dirt",going:"稍重",weather:"晴",rainfallMm:0,moistureFinishLine:8.0,moistureFourthCorner:8.5};
  const sunday={...saturday,moistureFinishLine:8.8,moistureFourthCorner:9.2};
  assert.equal(sameDailyTrackCondition(sunday,saturday),true);
  assert.equal(sameDailyTrackCondition({...sunday,rainfallMm:1.0},saturday),false);
});
