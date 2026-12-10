import test from "node:test";
import assert from "node:assert/strict";
import "../jra-analysis-engine.js";

test("summarize uses only supplied pre-race history and reports condition sample sizes", async () => {
  const engine = globalThis.JRAAnalysisEngine;
  const race = {race_date:"2026-12-10",surface:"dirt",venue_name:"中山",distance_m:1800};
  const history = [
    {race_date:"2026-11-01",finish_status:"finished",finish_position:2,field_size:10,surface:"dirt",venue_name:"中山",distance_m:1800},
    {race_date:"2026-10-01",finish_status:"finished",finish_position:5,field_size:10,surface:"turf",venue_name:"東京",distance_m:1600},
    {race_date:"2026-12-11",finish_status:"finished",finish_position:1,field_size:10,surface:"dirt",venue_name:"中山",distance_m:1800}
  ];
  const s=engine.summarize(history,race);
  assert.equal(s.starts,2);
  assert.equal(s.sameSurfaceStarts,1);
  assert.equal(s.nearCourseStarts,1);
  assert.equal(s.sameVenueSurfaceStarts,1);
  assert.equal(s.top3,0.5);
});
