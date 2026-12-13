const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("style.css", "utf8");
const orderFix = fs.readFileSync("supabase/migrations/20261211130000_fix_chance_tier_weighted_selection_order.sql", "utf8");
const renamedTierFix = fs.readFileSync("supabase/migrations/20261212061836_fix_renamed_bust_chance_tier_validation.sql", "utf8");
const renamedTierDrawFix = fs.readFileSync("supabase/migrations/20261212062053_align_draw_and_saved_chance_tier_to_douremi.sql", "utf8");
const restoredBustTier = fs.readFileSync("supabase/migrations/20261212164404_restore_big_miss_chance_tier.sql", "utf8");

test("super jackpot and catastrophe are independent chance tiers", () => {
  assert.match(game, /\["超大当たり"[^\n]+,"超大当たり"/);
  assert.match(game, /\["道連れ"[^\n]+,"大外れ"/);
  assert.match(game, /超大当たり:1,大当たり:9,中当たり:40,小当たり:40,ハズレ:9,大外れ:1/);
});

test("every chance mode allocates all six tiers to exactly 100 percent", () => {
  const modes = game.match(/const CHANCE_MODES=\{([\s\S]*?)\n\};/);
  assert.ok(modes);
  const sandbox = {};
  const values = Function("return (" + "{" + modes[1] + "}" + ")")();
  const expected = ["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"];
  for (const mode of Object.values(values)) {
    assert.deepEqual(Object.keys(mode).sort(), expected.slice().sort());
    assert.equal(Object.values(mode).reduce((a,b)=>a+b,0),100);
  }
});

test("home and host settings expose both premium probability controls", () => {
  for (const id of ["homeProbSuper","homeProbBust","probSuper","probBust"]) assert.match(html,new RegExp('id="' + id + '"'));
  assert.match(game,/CHANCE_PROBABILITY_KEYS=\["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"\]/);
});

test("global effects toggle no longer hides the four special outcome cards", () => {
  assert.match(game,/GLOBAL_CHANCE_CARDS=new Set\(\["全員祝福","大荒れ"\]\)/);
});

test("pluton word is animated during tease and overlay has an explicit blackout phase", () => {
  assert.match(css,/\.chance-reveal\.pluton\.tease \.chance-pluton-word\{animation:chance-pluton/);
  assert.match(css,/\.chance-reveal\.pluton\.active \.chance-reveal-backdrop\{opacity:1;background:#000/);
});

test("sound controls are a single speaker toggle in the site header", () => {
  const headerEnd=html.indexOf("</header>");
  const speakerAt=html.indexOf('id="audioToggleButton"');
  assert.ok(speakerAt>=0 && speakerAt<headerEnd);
  assert.match(html,/audio-icon-on/);
  assert.match(html,/audio-icon-off/);
  assert.doesNotMatch(html,/audio-settings-panel|chanceAudioVolume|chanceAudioTest/);
  assert.match(game,/\$\("audioToggleButton"\)\.addEventListener\("click"/);
  assert.match(game,/button\.setAttribute\("aria-pressed",String\(chanceAudioMuted\)\)/);
});

function loadChanceProbabilityMigrator() {
  const modeStart = game.indexOf("const CHANCE_MODES={") + "const CHANCE_MODES=".length;
  const modeEnd = game.indexOf("\n};", modeStart) + 2;
  const modes = Function("return (" + game.slice(modeStart, modeEnd) + ")")();
  const helperStart = game.indexOf("function migrateChanceProbabilities(prior){");
  const helperEnd = game.indexOf("\nfunction probabilityMode", helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const helper = game.slice(helperStart, helperEnd);
  return Function("CHANCE_MODES", "CHANCE_PROBABILITY_KEYS", helper + "; return migrateChanceProbabilities;")(
    modes, ["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"]
  );
}

test("legacy four-tier probabilities migrate while preserving the 100 percent total", () => {
  const migrate = loadChanceProbabilityMigrator();
  const migrated = migrate({大当たり:10,中当たり:40,小当たり:40,ハズレ:10});
  assert.deepEqual({...migrated},{超大当たり:1,大当たり:9,中当たり:40,小当たり:40,ハズレ:9,大外れ:1});
  assert.equal(Object.values(migrated).reduce((sum,value)=>sum+value,0),100);
});

test("legacy 道連れ probability data is migrated into the 大外れ tier without changing its value", () => {
  const migrate = loadChanceProbabilityMigrator();
  const migrated = migrate({超大当たり:80,大当たり:2,中当たり:8,小当たり:8,ハズレ:2,道連れ:0});
  assert.deepEqual({...migrated},{超大当たり:80,大当たり:2,中当たり:8,小当たり:8,ハズレ:2,大外れ:0});
  assert.equal(Object.values(migrated).reduce((sum,value)=>sum+value,0),100);
  const withExistingTierKey = migrate({超大当たり:80,大当たり:2,中当たり:8,小当たり:8,ハズレ:2,大外れ:0});
  assert.equal(withExistingTierKey.大外れ,0);
  const withMissingTail = migrate({超大当たり:80,大当たり:2,中当たり:8,小当たり:8,ハズレ:2});
  assert.equal(withMissingTail.大外れ,0);
  assert.equal(Object.values(withMissingTail).reduce((sum,value)=>sum+value,0),100);
  assert.match(game,/const p=migrateChanceProbabilities\(rules\.chanceProbabilities\|\|CHANCE_MODES\.normal\)/);
});

test("free probability inputs are auto-saved and passed to the room RPC", () => {
  assert.match(game,/homeChanceSettings"\)\.addEventListener\("input"/);
  assert.match(game,/localStorage\.setItem\("indianMahjongChanceSettings",JSON\.stringify\(config\)\)/);
  assert.match(game,/p_probabilities:p\.probabilities/);
  assert.match(game,/p_probabilities:chanceProbabilitiesValue/);
});

test("weighted tier selection chooses the first cumulative probability boundary", () => {
  assert.match(orderFix,/ORDER BY cumulative ASC LIMIT 1/);
  assert.match(orderFix,/ORDER BY cumulative ASC LIMIT 1/);
  const tiers = [
    ["超大当たり",1],["大当たり",9],["中当たり",40],
    ["小当たり",40],["ハズレ",9],["大外れ",1]
  ];
  let cumulative=0;
  const boundaries=tiers.map(([tier,weight])=>({tier,boundary:cumulative+=weight}));
  assert.equal(boundaries.reduce((a,b)=>a+b.boundary,0)>0,true);
  for(const [roll,expected] of [[0,"超大当たり"],[1,"大当たり"],[10,"中当たり"],[50,"小当たり"],[90,"ハズレ"],[99,"大外れ"]]){
    assert.equal(boundaries.find(x=>x.boundary>roll).tier,expected);
  }
});

test("editing a percentage preserves that exact probability and redistributes the remainder", () => {
  const helper = game.match(/function rebalanceChanceProbabilities\(previous,editedKey,rawValue\)\{[\s\S]*?\n\}/);
  assert.ok(helper);
  const rebalance = Function("CHANCE_PROBABILITY_KEYS", helper[0] + "; return rebalanceChanceProbabilities;")(["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"]);
  const base = {超大当たり:1,大当たり:9,中当たり:40,小当たり:40,ハズレ:9,大外れ:1};
  for (const value of [50,80,100,0]) {
    const result = rebalance(base,"超大当たり",String(value));
    assert.equal(result.超大当たり,value);
    assert.equal(Object.values(result).reduce((a,b)=>a+b,0),100);
    assert.ok(Object.values(result).every(x=>Number.isInteger(x)&&x>=0&&x<=100));
  }
  assert.equal(rebalance(base,"超大当たり",""),null);
});

test("home and in-room probability controls rebalance only after a committed change", () => {
  assert.match(game,/applyChanceProbabilityInput\("prob",i,chanceProbabilitiesValue\)/);
  assert.match(game,/applyChanceProbabilityInput\("homeProb",index,homeChanceConfig\(\)\.probabilities\)/);
  assert.match(game,/addEventListener\("change",\(\)=>\{const next=applyChanceProbabilityInput/);
  assert.match(game,/if\(e\.target\.id\.startsWith\("homeProb"\)\)return;/);
});

test("道連れ remains the stable card identifier while 大外れ is the rarity/probability tier", () => {
  assert.match(game, /\["道連れ"[^\n]+,"大外れ"/);
  assert.match(game,/CHANCE_PROBABILITY_KEYS=\["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"\]/);
  assert.ok(game.includes('"道連れ":{self:-8000,others:-4000}'));
  assert.match(html, /<label>大外れ <input id="probBust"/);
  assert.doesNotMatch(html, /<label>道連れ <input id="probBust"/);
  assert.ok(renamedTierDrawFix.includes("道連れ") && renamedTierDrawFix.includes("大外れ"));
  assert.ok(restoredBustTier.includes("private.draw_chance_card"));
  assert.ok(restoredBustTier.includes("private.set_game_chance_settings"));
  assert.ok(restoredBustTier.includes("chance_card_settings"));
});



test("all fourteen original manga chance-card illustrations are used without emoji substitution", () => {
  assert.match(game, /function chanceCardArtMarkup\(cardName\)/);
  assert.match(game, /assets\/chance-card-\"\+String\(index\+1\)\.padStart\(2,\"0\"\)\+\"\.webp\?v=20261213-chance-card-redesign-v4/);
  assert.doesNotMatch(game, /chance-card-art-symbol/);
  const art = fs.readFileSync("assets/chance-art.svg", "utf8");
  for (let i = 1; i <= 14; i++) {
    const symbol = "art-" + String(i).padStart(2, "0");
    assert.ok(art.includes('id="' + symbol + '"'), "missing original manga artwork " + symbol);
    assert.ok(fs.existsSync("assets/chance-card-" + String(i).padStart(2, "0") + ".webp"));
  }
  assert.match(css, /\.chance-card-option \.chance-card-art\{[^}]*height:112px/s);
  assert.match(html, /style\.css\?v=20261213-chance-card-impact-v1/);
  assert.match(html, /game\.js\?v=20261213-chance-effects-expire-by-round-v1/);
});
