import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const app=await readFile(new URL("../app.js",import.meta.url),"utf8");
const engine=await readFile(new URL("../jra-analysis-engine.js",import.meta.url),"utf8");

test("one race-date picker drives race schedule and daily-bias panels",()=>{
  assert.match(html,/id="race-date"/);
  assert.doesNotMatch(html,/id="daily-bias-date"/);
  assert.doesNotMatch(app,/daily-bias-date/);
  assert.match(app,/const day=\$\("race-date"\)\?\.value\|\|jstDate\(\)/);
});

test("zero qualifying daily-bias matches are not replaced by a forced pick",()=>{
  assert.match(app,/if\(!ranked\.length\)[\s\S]*?該当馬を無理におすすめへ掲載していません/);
  assert.match(app,/全馬の馬柱は各レース詳細から確認できます/);
});

test("ordinary horse form remains available for all entries, with explicit five-start default and separate full history action",()=>{
  assert.match(engine,/rows\.map\(\(\{e,s,p\}\)/);
  assert.match(engine,/馬柱・過去5走/);
  assert.match(engine,/data-load-full-history/);
  assert.match(engine,/DB内全走を表示/);
});

test("race detail is evidence-first and does not request or render prediction or betting recommendations",()=>{
  const start=app.indexOf("async function loadRace(key)");
  const end=app.indexOf("function loadDailyMainPickPerformance",start);
  const detail=app.slice(start,end);
  assert.doesNotMatch(detail,/from\("recommendations"\)|from\("bet_recommendation_ledger"\)|from\("race_pace_scenarios"\)|from\("horse_route_assessments"\)|from\("live_top3_evaluations"\)/);
  assert.doesNotMatch(detail,/リアルタイム3着以内評価ランキング|展開・ペース予測|ゴールデンルート適性|推奨買い目|期待値分析/);
  assert.doesNotMatch(detail,/top3Res|top3Predictions|recsRes|ledgerRes|paces|routes/);
  assert.match(detail,/公式出走表、過去走、調教、血統照合、ラップ、オッズ、確定結果/);
  assert.match(engine,/data-load-full-history/);
  assert.match(engine,/DB内全走を表示/);
});


test("same-condition time and historical opposition metrics come from the official JRA pre-start RPC",()=>{
  assert.match(app,/db\.rpc\("jra_horse_time_evidence"/);
  assert.match(app,/p_before_at:race\.start_at/);
  assert.match(app,/timeEvidence:timeEvidenceRows/);
  assert.match(engine,/timeDetail\(clock\)/);
  assert.match(engine,/相手の事前時計水準中央値/);
  assert.match(engine,/official_class_label/);
});
