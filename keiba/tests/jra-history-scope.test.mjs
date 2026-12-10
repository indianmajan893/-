import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const app=await readFile(new URL("../app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const importer=await readFile(new URL("../supabase/functions/jra-horse-profile-pedigree-import/index.ts",import.meta.url),"utf8");
const analysis=await readFile(new URL("../jra-analysis-engine.js",import.meta.url),"utf8");
const conditionEngine=await readFile(new URL("../app.js",import.meta.url),"utf8");
const requestSource=await readFile(new URL("../supabase/functions/jra-horse-history-request/index.ts",import.meta.url),"utf8");

test("routine horse-form display retrieves no more than five verified prior starts per horse",()=>{
  assert.match(app,/\.eq\("horse_id",horseId\)\.lt\("race_date",race\.race_date\)[\s\S]*?\.limit\(5\)/);
  assert.match(app,/\.eq\("horse_id",horseId\)\.lt\("race_date",day\)[\s\S]*?\.limit\(5\)/);
});

test("all stored career rows can be displayed on demand",()=>{
  assert.match(analysis,/data-load-full-history/);
  assert.match(app,/onLoadAllHistory:async horseId/);
  assert.match(app,/\.range\(offset,offset\+999\)/);
  assert.match(analysis,/JRA公式プロフィール上の全走履歴を確認済み/);
  assert.match(analysis,/data-request-full-history/);
  assert.match(app,/onRequestFullHistory:async horseId/);
});

test("routine profile imports store five recent starts; explicit requests store all parsable rows",()=>{
  assert.ok(importer.includes("function parseOfficialCareerRows("));
  assert.ok(importer.includes("return {rows:storedRows,availableRows,expectedStarts,tableFound:true}"));
  assert.ok(importer.includes('historyMode:"recent5"|"full"'));
  assert.ok(importer.includes('const storedRows=historyMode==="full"?rows:rows.slice(0,5)'));
  assert.ok(importer.includes('const historyMode: "recent5"|"full" = payload.history_mode==="full"?"full":"recent5"'));
  assert.ok(importer.includes('historyScope=careerComplete?"full":historyMode==="full"?"full_attempt_incomplete":"recent5"'));
  assert.ok(importer.includes(".upsert(career.rows"));
  assert.ok(importer.includes('select("race_key",{count:"exact",head:true}).eq("horse_id",horseId)'));
  assert.ok(importer.includes("jra_career_history_complete:careerComplete"));
  assert.ok(importer.includes("stored_records:storedRecordCount"));
  assert.ok(importer.includes("previousComplete=oldProfile.jra_career_history_complete===true"));
  assert.ok(app.includes(".limit(5)"));
});

test("a single JRA race date drives both the race list and daily-bias analysis",()=>{
  assert.match(app,/const day=\$\("race-date"\)\?\.value\|\|jstDate\(\)/);
  assert.doesNotMatch(app,/daily-bias-date/);
  assert.doesNotMatch(html,/daily-bias-date/);
});

test("position evidence appears when at least two comparable verified starts exist",()=>{
  assert.match(app,/x\.positionEvidenceCount\?/);
});

test("daily-bias condition signals pass the baseline rate expected by the matcher",()=>{
  assert.match(conditionEngine,/top3Rate,baseline,baselineRate:baseline,delta:top3Rate-baseline/);
});

test("position tendency signals retain the corner index needed for horse-specific comparison",()=>{
  assert.match(app,/const cornerNo=type==="position"&&Array\.isArray\(h\.corner_positions\?\.positions\)\?h\.corner_positions\.positions\.length:null/);
  assert.match(app,/cornerNo:g\.cornerNo\?\?null/);
});

test("a failed full-history import can be retried after the cooldown; only pending is already queued",()=>{
  assert.match(requestSource,/const stillQueued=String\(existing\.data\?\.parse_status\|\|""\)==="pending"&&oldPayload\.history_mode==="full"/);
});
