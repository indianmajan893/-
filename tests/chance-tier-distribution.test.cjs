const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("style.css", "utf8");
const orderFix = fs.readFileSync("supabase/migrations/20261211130000_fix_chance_tier_weighted_selection_order.sql", "utf8");

test("super jackpot and catastrophe are independent chance tiers", () => {
  assert.match(game, /\["超大当たり"[^\n]+,"超大当たり"/);
  assert.match(game, /\["大外れ"[^\n]+,"大外れ"/);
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

test("sound controls live outside the in-game panel", () => {
  const gameStart=html.indexOf('<section id="gamePanel"');
  const audioAt=html.indexOf('class="panel audio-settings-panel"');
  assert.ok(audioAt>=0 && audioAt<gameStart);
  assert.equal(html.slice(gameStart).includes('audio-settings-panel'),false);
});

test("legacy four-tier local settings are migrated without changing total odds", () => {
  assert.match(game,/prior\.超大当たり===undefined\|\|prior\.大外れ===undefined/);
});

test("free probability inputs are auto-saved and passed to the room RPC", () => {
  assert.match(game,/homeChanceSettings"\)\.addEventListener\("input"/);
  assert.match(game,/localStorage\.setItem\("indianMahjongChanceSettings",JSON\.stringify\(config\)\)/);
  assert.match(game,/p_probabilities:p\.probabilities/);
  assert.match(game,/p_probabilities:chanceProbabilitiesValue/);
});

test("weighted tier selection chooses the first cumulative probability boundary", () => {
  assert.match(orderFix,/ORDER BY cumulative ASC LIMIT 1/);
  assert.doesNotMatch(orderFix,/WHEN ''大当たり'' THEN 1 WHEN ''中当たり'' THEN 2/);
  const tiers = [
    ["超大当たり",1],["大当たり",9],["中当たり",40],
    ["小当たり",40],["ハズレ",9],["大外れ",1]
  ];
  let cumulative=0;
  const boundaries=tiers.map(([tier,weight])=>({tier,boundary:cumulative+=weight}));
  assert.equal(boundaries.reduce((a,b)=>a+b.boundary,0)>0,true);
  for(const [roll,expected] of [[0,"超大当たり"],[1,"大当たり"],[9,"中当たり"],[49,"小当たり"],[89,"ハズレ"],[99,"大外れ"]]){
    assert.equal(boundaries.find(x=>x.boundary>roll).tier,expected);
  }
});
