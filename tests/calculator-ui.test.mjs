import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../calculator.html", import.meta.url), "utf8");
const js = await readFile(new URL("../calculator.js", import.meta.url), "utf8");
const css = await readFile(new URL("../calculator.css", import.meta.url), "utf8");
const moduleText = await readFile(new URL("../mahjong-analysis.js", import.meta.url), "utf8");

const settings = html.match(/<div class="calc-settings-grid">([\s\S]*?)<\/div>/)?.[1] ?? "";
assert.ok(settings.includes('id="players"'), "3-player / 4-player selector must exist");
assert.ok(settings.includes('id="seat"'), "self wind selector must exist");
for (const [value, label] of [["east","東家"],["south","南家"],["west","西家"],["north","北家"]]) {
  assert.match(settings, new RegExp('value="' + value + '">' + label));
}
assert.match(settings, /id="selfRole"/);
assert.match(settings, /value="parent">親/);
assert.match(settings, /value="child">子/);
assert.ok(!settings.includes("卓上位置"), "settings must not ask for physical table positions");
assert.ok(!html.includes('id="dealerPosition"'), "obsolete dealer position input must be removed");

const honba = settings.match(/<select id="honba">([\s\S]*?)<\/select>/)?.[1] ?? "";
const honbaValues = [...honba.matchAll(/<option value="(\d+)"/g)].map(x => Number(x[1]));
assert.deepEqual(honbaValues, Array.from({length:100}, (_,i)=>i), "honba choices must cover 0 to 99");
assert.match(settings, /id="roundWrap"/, "round wind should remain a normal select");
assert.match(css, /#roundWrap select[\s\S]*?color:#000!important/);
assert.match(css, /#honba[\s\S]*?color:#000!important/);

for (const mode of ["tenpai","value","balanced"]) {
  assert.ok(html.includes('data-discard-strategy="' + mode + '"'), mode + " strategy control missing");
}
assert.ok(js.includes("compareDiscardCandidates(a,b,state.strategy)"), "selected strategy must affect ranking");
assert.ok(js.includes("sortTilesForDisplay"), "hand and drawn-tile view must share the tested tile sorter");
assert.match(js, /state\.hand=sortTilesForDisplay\(state\.hand\)/, "hand tiles must be re-sorted immediately after every tile selection");
assert.match(js, /chiOption\.disabled=three/, "Chi must be unavailable in three-player mode");
assert.match(js, /三麻では二萬〜八萬・赤五萬を使用できません/, "three-player palette/input must reject removed manzu");
assert.ok(js.includes("和了形（役なし）"), "complete no-yaku hand must not be mislabeled as incomplete");
assert.ok(js.includes("tsumoAnalysis.handInterpretations[0]"), "tsumo scoring must use the engine's canonical best interpretation");
const { sortTilesForDisplay } = await import("../mahjong-analysis.js");
assert.deepEqual(sortTilesForDisplay(["7z","5p","0m","3s","5m","1m","1z","9p","2s"]),
  ["1m","5m","0m","5p","9p","2s","3s","1z","7z"]);
assert.deepEqual(sortTilesForDisplay(["1m","1m","0p","5p"]), ["1m","1m","5p","0p"],
  "sorting must preserve duplicates and keep red five distinct but adjacent");
assert.deepEqual(sortTilesForDisplay([
  {tile:"7z",isDrawn:false},{tile:"5p",isDrawn:false},{tile:"0m",isDrawn:false},
  {tile:"5m",isDrawn:false},{tile:"1m",isDrawn:false},{tile:"1z",isDrawn:true}
]).map(x=>x.tile), ["1m","5m","0m","5p","1z","7z"],
  "sorting tagged draw tiles must preserve their metadata and order by tile identity");
assert.ok(moduleText.includes('if (strategy === "tenpai")'));
assert.ok(moduleText.includes('if (strategy === "value")'));
assert.ok(moduleText.includes('const rank = c => -c.sh * 100'), "balanced strategy must use its own composite score");

assert.ok(js.includes('redDora:countAkaDora(scoreTiles)'), "red dora in melds must be included in projected value");
assert.ok(js.includes("countIndicatorDora(scoreTiles,dora,players)"), "visible dora must be included");
assert.ok(js.includes('state.melds.every(m=>m.type==="ankan")?countIndicatorDora(scoreTiles,ura,players):0'),
  "ura dora should only be estimated for a closed hand");
assert.ok(js.includes("./assets/mahjong-tiles.svg?v=20261212-real-riichi-set#tile-"), "each selected tile must render from the complete original riichi tile artwork");
assert.ok(js.includes('const HONOR_TILE_CODES = { 1:"Ton", 2:"Nan", 3:"Shaa", 4:"Pei", 5:"Haku", 6:"Hatsu", 7:"Chun" }'), "honors must map to the standard riichi tile faces");
assert.match(js, /rank===0\?5:rank/, "aka-dora must use the original red-five design");
assert.match(js, /viewBox="0 0 300 400"/, "tile artwork must retain the original proportions");
assert.match(css, /\.tile-button,\s*\.tile-button\[data-tile\^="0"\],[\s\S]*?background: transparent !important/);
assert.match(css, /\.tile-button::before,\s*\.chosen-tile::before\s*\{[\s\S]*?content: none !important/);
assert.match(css, /\.discard-tile,\s*\.discard-wait\s*\{[\s\S]*?background: transparent !important/,
  "discard and wait tile containers must not draw a duplicate tile shell");

assert.ok(!js.includes("if(pairs>=2)hints.push"), "old blanket Toitoi heuristic must be absent");

console.log("Calculator UI integration tests passed.");
