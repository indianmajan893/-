const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const style = fs.readFileSync("style.css", "utf8");
const autoUseMigration = fs.readFileSync("supabase/migrations/20261211125049_automatic_chance_card_use_on_next_hand.sql", "utf8");
const finalHandMigration = fs.readFileSync("supabase/migrations/20261211125108_prevent_chance_draw_without_next_hand.sql", "utf8");
const noTimingMigration = fs.readFileSync("supabase/migrations/20261211125240_disable_manual_chance_card_timing.sql", "utf8");

const optInMigration = fs.readFileSync("supabase/migrations/20261212082712_participant_chance_card_opt_in.sql", "utf8");

test("each player explicitly opts in or out; only selected cards activate on next hand", () => {
  assert.match(optInMigration, /chance_card_use_selected/);
  assert.match(optInMigration, /chance_card_use_cancelled/);
  assert.ok(optInMigration.includes("where x.event_type='chance_card_use_selected'"));
  assert.match(optInMigration, /for update/);
  assert.ok(game.includes("function setChanceCardUse(use)"));
  assert.ok(game.includes('data-chance-use="'));
  assert.match(game, /次局で使用する/);
  assert.match(game, /次局では使用しない/);
  assert.match(noTimingMigration, /使用時期の指定・取り消しはできません/);
  const drawFlow = game.slice(game.indexOf("async function drawChanceCard()"), game.indexOf("function announceEvents()"));
  assert.doesNotMatch(drawFlow, /showChanceReveal\\(draw\\)/);
});

test("the next-hand activation event still carries each player's card and effect for synchronized reveal", () => {
  assert.match(game, /showChanceUseReveal\(row\.payload,chanceActivationKey\(row\.payload,row\.half_no\),row\.created_at\)/);
  assert.match(game, /NEXT HAND ACTIVATION/);
  assert.match(game, /chanceCardDisplayName\(c\.card_name/);
  assert.match(game, /esc\(c\.effect_text\|\|""\)/);
});

test("player NG-card area also shows that player's chance-card effect", () => {
  assert.match(game, /player-chance-effect/);
  assert.match(game, /chance\.effect_text/);
  assert.match(style, /\.player-chance-effect/);
});

test("players cannot draw a card on a final hand that has no guaranteed next hand", () => {
  assert.match(finalHandMigration, /最終局では次局がないためチャンスカードを引けません/);
  assert.match(game, /finalHandWithoutGuaranteedRepeat/);
  assert.match(game, /最終局では引けません/);
});

test("existing chance probability controls, NG-card settings, and room entry remain present", () => {
  for (const id of ["homeProbSuper", "homeProbBust", "probSuper", "probBust", "ngDisplay", "ngEditor", "joinCode", "joinButton", "dissolveButton", "leaveButton"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing existing UI id: " + id);
  }
  assert.match(game, /function rebalanceChanceProbabilities/);
  assert.match(game, /function joinRoom/);
  assert.match(game, /function dissolveRoom/);
});
