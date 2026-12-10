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
