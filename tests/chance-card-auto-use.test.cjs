const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const style = fs.readFileSync("style.css", "utf8");
const autoUseMigration = fs.readFileSync("supabase/migrations/20261211125049_automatic_chance_card_use_on_next_hand.sql", "utf8");
const finalHandMigration = fs.readFileSync("supabase/migrations/20261211125108_prevent_chance_draw_without_next_hand.sql", "utf8");
const noTimingMigration = fs.readFileSync("supabase/migrations/20261211125200_disable_manual_chance_card_timing.sql", "utf8");

test("drawn cards are automatically queued for the next hand without a timing choice", () => {
  assert.match(autoUseMigration, /event_type='chance_card_drawn'/);
  assert.match(autoUseMigration, /event_type='chance_cards_activated'/);
  assert.match(autoUseMigration, /used_card->>'player_id'=d\.player_id::text/);
  assert.doesNotMatch(game, /data-chance-use/);
  assert.doesNotMatch(game, /function setChanceCardUse/);
  assert.match(noTimingMigration, /使用時期の指定・取り消しはできません/);
  assert.match(game, /次局開始時に自動で使用されます/);
  assert.match(game, /次局開始時に自動使用/);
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
