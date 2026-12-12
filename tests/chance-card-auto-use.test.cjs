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
const privateChoiceMigration = fs.readFileSync("supabase/migrations/20261212084000_private_chance_card_use_choices.sql", "utf8");
const secureWrapperMigration = fs.readFileSync("supabase/migrations/20261212084300_secure_chance_choice_rpc_wrappers.sql", "utf8");
const invokerWrapperMigration = fs.readFileSync("supabase/migrations/20261212084600_use_invoker_for_private_choice_wrappers.sql", "utf8");

test("player choices stay private and are only revealed as activated cards after round advance", () => {
  assert.match(privateChoiceMigration, /private\.chance_card_use_choices/);
  assert.match(privateChoiceMigration, /enable row level security/);
  assert.match(privateChoiceMigration, /revoke all on table private\.chance_card_use_choices from public, anon, authenticated/);
  assert.match(privateChoiceMigration, /get_chance_card_use_choice/);
  assert.match(privateChoiceMigration, /delete from public\.game_events[\s\S]*chance_card_use_selected/);
  assert.match(secureWrapperMigration, /security definer/);
  assert.match(invokerWrapperMigration, /security invoker/);
  assert.match(invokerWrapperMigration, /grant execute on function private\.set_chance_card_use/);
  assert.match(game, /rpcWithAuth\("get_chance_card_use_choice"/);
  assert.match(game, /使用選択は非公開/);
  assert.doesNotMatch(game, /chance_card_use_selected/);
  assert.doesNotMatch(game, /chance_card_use_cancelled/);
  assert.doesNotMatch(game, /reservedCount/);
  assert.match(game, /結果を確認しました。次局へ進みますか？/);
  assert.doesNotMatch(game, /使用予定のチャンスカード/);
  assert.match(privateChoiceMigration, /c\.round_no=v_room\.round_no and c\.use_card=true/);
  assert.match(game, /showChanceUseReveal\(row\.payload/);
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
