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
const { sortTilesForDisplay, doraIndicatorFromTile, doraSuccessor } = await import("../mahjong-analysis.js");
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
assert.ok(js.includes('const base="./assets/riichi-tiles/Regular/Front.svg"') && js.includes('const face="./assets/riichi-tiles/Regular/"+asset+".svg"'),
  "each selected tile must load the unchanged original high-resolution riichi SVG assets directly");
assert.ok(js.includes('const HONOR_TILE_CODES = { 1:"Ton", 2:"Nan", 3:"Shaa", 4:"Pei", 5:"Haku", 6:"Hatsu", 7:"Chun" }'), "honors must map to the standard riichi tile faces");
assert.match(js, /rank===0\?5:rank/, "aka-dora must use the original red-five design");
assert.ok(css.includes("object-fit:fill"), "tile SVG image layers must preserve the original 3:4 artwork proportions");
assert.match(css, /\.tile-button,\s*\.tile-button\[data-tile\^="0"\],[\s\S]*?background: transparent !important/);
assert.match(css, /\.tile-button::before,\s*\.chosen-tile::before\s*\{[\s\S]*?content: none !important/);
assert.match(css, /\.discard-tile,\s*\.discard-wait\s*\{[\s\S]*?background: transparent !important/,
  "discard and wait tile containers must not draw a duplicate tile shell");

assert.ok(!js.includes("if(pairs>=2)hints.push"), "old blanket Toitoi heuristic must be absent");


assert.match(html, /class="bonus-input-area"/, "dora and kita controls must be integrated into the hand-entry panel");
assert.ok(!html.includes('id="dora"'), "old free-text dora-indicator field must be removed");
assert.ok(!html.includes('id="ura"'), "old free-text ura-indicator field must be removed");
for (const id of ["doraSuit","doraRank","doraAdd","doraTiles","uraSuit","uraRank","uraAdd","uraTiles","kita"]) {
  assert.ok(html.includes('id="' + id + '"'), id + " control must exist");
}
assert.ok(js.includes("state.dora.map(t=>doraIndicatorFromTile(t,players))"), "entered actual dora tiles must be converted to indicators for scoring");
assert.ok(js.includes("state.ura.map(t=>doraIndicatorFromTile(t,players))"), "entered actual ura dora tiles must be converted to indicators for scoring");
assert.ok(!js.includes('parseTileList($("dora"'), "actual dora input must not use the old text parser");
assert.ok(!js.includes('parseTileList($("ura"'), "actual ura input must not use the old text parser");
assert.ok(js.includes('const known=[...analysisTiles,...meldTiles,...Array(kita).fill("4z")]'), "dora target tiles must not be incorrectly subtracted from unseen tile availability");
assert.equal(doraIndicatorFromTile("1m",4), "9m");
assert.equal(doraIndicatorFromTile("9m",4), "8m");
assert.equal(doraIndicatorFromTile("1m",3), "9m");
assert.equal(doraIndicatorFromTile("9m",3), "1m");
assert.equal(doraIndicatorFromTile("5p",4), "4p");
assert.equal(doraIndicatorFromTile("0s",4), "4s");
assert.equal(doraIndicatorFromTile("1z",4), "4z");
assert.equal(doraIndicatorFromTile("4z",4), "3z");
assert.equal(doraIndicatorFromTile("5z",4), "7z");
assert.equal(doraIndicatorFromTile("6z",4), "5z");
assert.equal(doraIndicatorFromTile("7z",4), "6z");
for (const players of [3,4]) {
  for (const tile of ["1m","9m","1p","9p","1s","9s","1z","2z","3z","4z","5z","6z","7z"]) {
    assert.equal(doraSuccessor(doraIndicatorFromTile(tile,players),players),tile,
      "actual dora tile must round-trip to its correct indicator: " + players + "p " + tile);
  }
}


assert.ok(html.includes('class="meld-input-area"'), "meld and kan inputs must be integrated into the hand panel");
assert.ok(html.includes("赤五（赤ドラ）を1枚含める"), "meld entry must clearly identify the optional aka-dora inclusion");
assert.ok(js.includes('if($("meldRed").checked){const i=tiles.indexOf("5"+suit);if(i>=0)tiles[i]="0"+suit;}'),
  "chi must substitute exactly one included five with the red five");
assert.ok(js.includes('if($("meldRed").checked&&rank===5&&suit!=="z")tiles[0]="0"+suit;'),
  "pon/kan must substitute exactly one selected five with the red five");
assert.match(js, /meldRank"\)\.addEventListener\("change",meldInputOptions\)/, "changing the meld rank must refresh red-five eligibility and visibility");

assert.ok(!html.includes('id="meldTiles"'), "legacy free-text meld input must be removed");
for (const id of ["meldType","meldSuit","meldRank","meldRed","meldFrom","meldPreview","meldList","addMeld"]) {
  assert.ok(html.includes('id="' + id + '"'), "meld input control missing: " + id);
}
assert.ok(js.includes('img class="tile-layer tile-base"') && js.includes('img class="tile-layer tile-face"'), "tile renderer must use direct original SVG image layers for mobile compatibility");
assert.ok(css.includes(".tile-art .tile-layer{position:absolute"), "original tile SVG layers must overlay without changing their artwork");
assert.ok(js.includes("function selectedMeldTiles()"), "meld builder must generate tiles from selected suit and number");
assert.ok(js.includes('const tiles=[rank,rank+1,rank+2].map(n=>n+suit)'), "four-player chi must automatically build three consecutive suited tiles");
assert.ok(js.includes("Array(count).fill(rank+suit)"), "pon and kan must automatically repeat the selected tile");
assert.ok(js.includes('if(three&&type==="run")$("meldType").value="triplet"'), "chi must be unavailable in sanma");
assert.ok(js.includes("meldInputOptions();\n}"), "meld controls must refresh after changing player count");
assert.ok(css.includes(".discard-wait-score>div:first-child>.tile-art"), "wait score tile image must have a fixed aligned size");
assert.ok(css.includes(".discard-waits>div{align-items:flex-start"), "wait tile row must align tiles from a common top baseline");

console.log("Calculator UI integration tests passed.");
