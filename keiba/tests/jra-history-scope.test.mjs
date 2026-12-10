import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const app=await readFile(new URL("../app.js",import.meta.url),"utf8");
const importer=await readFile(new URL("../supabase/functions/jra-horse-profile-pedigree-import/index.ts",import.meta.url),"utf8");
const request=await readFile(new URL("../supabase/functions/jra-horse-history-request/index.ts",import.meta.url),"utf8");
const analysis=await readFile(new URL("../jra-analysis-engine.js",import.meta.url),"utf8");

test("routine horse analysis fetches no more than five verified prior starts per horse",()=>{
  assert.match(app,/\.eq\("horse_id",horseId\)\.lt\("race_date",race\.race_date\)[\s\S]*?\.limit\(5\)/);
  assert.match(app,/\.eq\("horse_id",horseId\)\.lt\("race_date",day\)[\s\S]*?\.limit\(5\)/);
});

test("full history is loaded only after an explicit user action and paginated",()=>{
  assert.match(analysis,/data-load-full-history/);
  assert.match(app,/onLoadAllHistory:async horseId/);
  assert.match(app,/\.range\(offset,offset\+999\)/);
});

test("profile importer defaults to five rows and has a separate full mode",()=>{
  assert.match(importer,/historyMode:"recent5"\|"full"/);
  assert.match(importer,/historyMode==="full"\?rows:rows\.slice\(0,5\)/);
  assert.match(importer,/payload\.history_mode==="full"/);
  assert.match(importer,/fullA=a\.payload\?\.history_mode==="full"/);
});

test("full-history requests require verified identity and are rate-limited",()=>{
  assert.match(request,/horse_id_identity_verified!==true/);
  assert.match(request,/Daily full-history request limit reached/);
  assert.match(request,/history_mode:"full"/);
});
