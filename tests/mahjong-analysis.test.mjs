import assert from "node:assert/strict";
import {
  analyzeYakuTargets,
  countAkaDora,
  countIndicatorDora,
  doraSuccessor,
  rankDiscardCandidates,
  shantenOf,
  tileIndex
} from "../mahjong-analysis.js";

const chiitoi = [
  "1m","1m","2m","2m","3m","3m",
  "4p","4p","5p","5p","6s","6s","7s"
];
assert.equal(shantenOf(chiitoi, 0), 0, "seven-pairs 13-tile hand must be tenpai");

assert.equal(tileIndex("0p"), tileIndex("5p"), "aka-dora and normal five share the same tile identity");
assert.equal(countAkaDora(["0m","5m","0p","3s"]), 2,
  "aka-dora count includes every red five in the concealed tiles or melds");
assert.equal(doraSuccessor("9p", 4), "1p", "suit dora cycles from nine to one");
assert.equal(doraSuccessor("4z", 4), "1z", "wind dora cycles from north to east");
assert.equal(doraSuccessor("7z", 4), "5z", "dragon dora cycles from red to white");
assert.equal(doraSuccessor("1m", 3), "9m", "sanma manzu dora cycles between one and nine");
assert.equal(doraSuccessor("9m", 3), "1m", "sanma manzu dora cycles back from nine to one");
assert.equal(countIndicatorDora(["0p","5p","6p"], ["4p"], 4), 2,
  "normal five and aka-five both count as dora when five is the dora tile");
assert.equal(countIndicatorDora(["1m","9m"], ["1m"], 3), 1,
  "sanma dora count respects the one-nine manzu cycle");
const chiitoiTargets = analyzeYakuTargets(chiitoi);
assert.ok(chiitoiTargets.some(x => x.name === "七対子"), "pair-heavy closed hand should show Chiitoitsu");
assert.ok(!chiitoiTargets.some(x => x.name === "対々和"), "pairs without a triplet must not be labeled Toitoi");

const toitoi = [
  "1m","1m","1m","2p","2p","2p","3s","3s","3s",
  "4z","4z","4z","5z"
];
const toitoiTargets = analyzeYakuTargets(toitoi);
assert.ok(toitoiTargets.some(x => x.name === "対々和"), "four triplet-heavy groups should show Toitoi");
assert.ok(!toitoiTargets.some(x => x.name === "七対子"), "triplets must not be counted as Chiitoitsu pairs");

const sequenceRichTripletHand = [
  "1m","1m","1m","2m","3m","3m","4m","4m","5m",
  "6p","7p","7s","8s"
];
assert.ok(!analyzeYakuTargets(sequenceRichTripletHand).some(x => x.name === "対々和"),
  "a single triplet inside a strongly connected sequence hand must not force a Toitoi route");

const ryanpeikou = [
  "1m","1m","2m","2m","3m","3m",
  "4p","4p","5p","5p","6p","6p","7s"
];
assert.ok(analyzeYakuTargets(ryanpeikou).some(x => x.name === "二盃口"),
  "two pairs of identical sequences should identify Ryanpeikou");

const honitsu = [
  "1m","2m","3m","4m","5m","6m","7m","8m","9m",
  "1z","1z","2z","2z"
];
const honitsuTargets = analyzeYakuTargets(honitsu);
assert.ok(honitsuTargets.some(x => x.name === "混一色"), "one suit plus honors should show Honitsu");
assert.ok(!honitsuTargets.some(x => x.name === "清一色"), "Honitsu with honors must not be called Chinitsu");

const tanyao = [
  "2m","3m","4m","3m","4m","5m","4p","5p","6p",
  "6s","7s","8s","2s"
];
assert.ok(analyzeYakuTargets(tanyao).some(x => x.name === "断么九"), "simple-only hand should show Tanyao");

const lockedTerminalRun = analyzeYakuTargets(
  ["2m","3m","4m","3m","4m","5m","4p","5p","6p","6s"],
  [{type:"run",tiles:["1m","2m","3m"]}]
);
assert.ok(!lockedTerminalRun.some(x => x.name === "断么九"), "a fixed terminal-containing chi must block Tanyao");

const lockedOffSuitRun = analyzeYakuTargets(
  ["1m","2m","3m","4m","5m","6m","7m","8m","1z","1z"],
  [{type:"run",tiles:["1p","2p","3p"]}]
);
assert.ok(!lockedOffSuitRun.some(x => x.name === "混一色" || x.name === "清一色"), "a fixed chi in another suit must block a flush route");

const lockedMiddleRun = analyzeYakuTargets(
  ["1m","9m","1s","9s","1p","9p","1z","1z","2z","2z"],
  [{type:"run",tiles:["2p","3p","4p"]}]
);
assert.ok(!lockedMiddleRun.some(x => x.name === "混全帯么九" || x.name === "純全帯么九" || x.name === "混老頭"),
  "a fixed middle chi must block Chanta/Junchan/Honroutou routes");

const daisangen = ["5z","5z","5z","6z","6z","6z","7z","7z","7z","1m","9m","1p","9p"];
assert.ok(analyzeYakuTargets(daisangen).some(x => x.name === "大三元"), "three dragon triplets should identify Daisangen");

const shousangen = ["5z","5z","5z","6z","6z","6z","7z","7z","2m","3m","4m","5m","6m"];
assert.ok(analyzeYakuTargets(shousangen).some(x => x.name === "小三元"), "two dragon triplets and the third dragon pair should identify Shousangen");

const tsuuiisou = ["1z","1z","1z","2z","2z","2z","3z","3z","3z","4z","4z","4z","5z"];
assert.ok(analyzeYakuTargets(tsuuiisou).some(x => x.name === "字一色"), "honor-only hand should identify Tsuuiisou");

const chinroutou = ["1m","1m","1m","9m","9m","9m","1p","1p","1p","9p","9p","9p","1s"];
assert.ok(analyzeYakuTargets(chinroutou).some(x => x.name === "清老頭"), "terminal-only suited hand should identify Chinroutou");

const shousuushii = ["1z","1z","1z","2z","2z","2z","3z","3z","3z","4z","4z","5z","6z"];
assert.ok(analyzeYakuTargets(shousuushii).some(x => x.name === "小四喜"), "three wind triplets and the fourth wind pair should identify Shousuushii");

const threeKans = ["1m","1m","1m","1m","2p","2p","2p","2p","3s","3s","3s","3s","5m"];
const kans = [
  {type:"ankan",tiles:["1m","1m","1m","1m"]},
  {type:"daiminkan",tiles:["2p","2p","2p","2p"]},
  {type:"ankan",tiles:["3s","3s","3s","3s"]}
];
assert.ok(analyzeYakuTargets(["5m"],kans).some(x => x.name === "三槓子"), "three kans should identify Sankantsu");

const regularTenpai = [
  "1m","2m","3m","4m","5m","6m","7p","8p","9p","2s","3s","4s","5z"
];
assert.equal(shantenOf(regularTenpai, 0), 0, "four melds plus a single tile should be tenpai");

const standardAgari = [...regularTenpai, "5z"];
assert.equal(shantenOf(standardAgari, 0), -1, "complete standard hand must have agari shanten -1");

const openTenpai = ["1m","1m","2m","3m"];
assert.equal(shantenOf(openTenpai, 3), 0, "three fixed melds plus one pair and one taatsu must be tenpai");

const kokushi = ["1m","9m","1p","9p","1s","9s","1z","2z","3z","4z","5z","6z","7z"];
assert.equal(shantenOf(kokushi, 0), 0, "13 unique kokushi terminals/honors should be tenpai");

const candidates = [
  {discard:"1m",sh:0,outs:10,goalValue:10,estimatedValue:1000},
  {discard:"2m",sh:1,outs:5,goalValue:95,estimatedValue:40000},
  {discard:"3m",sh:0,outs:3,goalValue:75,estimatedValue:18000}
];
assert.equal(rankDiscardCandidates(candidates,"tenpai")[0].discard,"1m","tenpai mode should favor lowest shanten and highest ukeire");
assert.equal(rankDiscardCandidates(candidates,"value")[0].discard,"2m","value mode should favor high-value yaku potential");
assert.equal(rankDiscardCandidates(candidates,"balanced")[0].discard,"3m","balanced mode should combine distance, ukeire and yaku potential");

const akaTie = [
  {discard:"0p",sh:1,outs:8,goalValue:60,estimatedValue:12000},
  {discard:"5p",sh:1,outs:8,goalValue:60,estimatedValue:12000}
];
assert.equal(rankDiscardCandidates(akaTie,"value")[0].discard,"5p",
  "when every metric ties, retain aka-dora and discard the ordinary five");

console.log("Mahjong analysis tests passed: shanten, Chiitoitsu/Toitoi separation, Honitsu/Chinitsu, Tanyao, Kokushi and all three strategies.");
