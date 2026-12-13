const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const dealerMigration = fs.readFileSync("supabase/migrations/20261213030219_include_next_dealer_in_chance_activation.sql", "utf8");
const start = game.indexOf("const CHANCE_POINT_EFFECTS=");
const end = game.indexOf("\nfunction showChanceUseReveal", start);
assert.ok(start >= 0 && end > start, "combined impact calculation block must exist");
const source = game.slice(start, end) + "\nglobalThis.calculateChanceUseImpact = calculateChanceUseImpact; globalThis.chanceUseImpactMarkup = chanceUseImpactMarkup;";
const sandbox = {
  esc: value => String(value ?? ""),
  chanceCardDisplayName: value => value
};
vm.runInNewContext(source, sandbox);
const calculate = sandbox.calculateChanceUseImpact;
const markup = sandbox.chanceUseImpactMarkup;

const roster = [
  { id: "a", display_name: "Alice" },
  { id: "b", display_name: "Bob" },
  { id: "c", display_name: "Carol" }
];

test("same-player and global win multipliers multiply instead of add", () => {
  const result = calculate([
    { player_id: "a", card_name: "追い風" },
    { player_id: "b", card_name: "倍プッシュ" },
    { player_id: "c", card_name: "全員祝福" },
    { player_id: "c", card_name: "大荒れ" }
  ], roster);
  const byId = Object.fromEntries(result.players.map(p => [p.player_id, p]));
  assert.equal(byId.a.winMultiplier, 3.375);
  assert.equal(byId.b.winMultiplier, 4.5);
  assert.equal(byId.c.winMultiplier, 2.25);
  assert.equal(byId.a.ngPenaltyMultiplier, 2);
  assert.equal(byId.b.ngPenaltyMultiplier, 2);
  assert.equal(byId.c.ngPenaltyMultiplier, 2);
});

test("positive and negative fixed point effects net across every player", () => {
  const result = calculate([
    { player_id: "a", card_name: "超大当たり" },
    { player_id: "b", card_name: "ハズレ" },
    { player_id: "c", card_name: "道連れ" }
  ], roster);
  const byId = Object.fromEntries(result.players.map(p => [p.player_id, p]));
  assert.equal(byId.a.delta, 8000 + 2000 - 4000);
  assert.equal(byId.b.delta, -3000 - 4000 - 4000);
  assert.equal(byId.c.delta, -3000 + 2000 - 8000);
});

test("dealer, tsumo, bonuses and NG protection stack on top of global effects", () => {
  const result = calculate([
    { player_id: "a", card_name: "追い風" },
    { player_id: "a", card_name: "親の威光" },
    { player_id: "a", card_name: "ツモ神" },
    { player_id: "a", card_name: "祝儀袋" },
    { player_id: "a", card_name: "下剋上" },
    { player_id: "a", card_name: "門前清" },
    { player_id: "a", card_name: "鉄壁" },
    { player_id: "b", card_name: "大荒れ" }
  ], roster);
  const alice = result.players.find(p => p.player_id === "a");
  assert.equal(alice.winMultiplier, 1.5 * 1.5);
  assert.equal(alice.dealerMultiplier, 2);
  assert.equal(alice.tsumoMultiplier, 2);
  assert.equal(alice.winMultiplier * alice.dealerMultiplier * alice.tsumoMultiplier, 9);
  assert.equal(alice.winBonus, 2000);
  assert.equal(alice.conditionalBonuses.length, 2);
  assert.equal(alice.ngPenaltyMultiplier, 0.5 * 2);
});

test("activation reveal explains the combined multiplier and net effect to every player", () => {
  const cards = [
    { player_id: "a", player_name: "Alice", card_name: "追い風" },
    { player_id: "a", player_name: "Alice", card_name: "親の威光" },
    { player_id: "a", player_name: "Alice", card_name: "ツモ神" },
    { player_id: "b", player_name: "Bob", card_name: "倍プッシュ" },
    { player_id: "c", player_name: "Carol", card_name: "全員祝福" },
    { player_id: "c", player_name: "Carol", card_name: "超大当たり" },
    { player_id: "c", player_name: "Carol", card_name: "大荒れ" }
  ];
  const html = markup(cards, roster);
  assert.match(html, /同時使用の相乗効果・合算結果/);
  assert.match(html, /固定点数変動/);
  assert.match(html, /次の和了倍率/);
  assert.match(html, /親かつツモで和了した場合の総合倍率/);
  assert.match(html, /NGペナルティ/);
  assert.match(html, /Alice/);
  assert.match(html, /Bob/);
  assert.match(html, /Carol/);
});


test("four-player one-card-per-player combination keeps fixed points and multipliers separate", () => {
  const result = calculate([
    { player_id: "a", card_name: "超大当たり" },
    { player_id: "b", card_name: "大当たり" },
    { player_id: "c", card_name: "追い風" },
    { player_id: "d", card_name: "大荒れ" }
  ], [
    ...roster,
    { id: "d", display_name: "Dave" }
  ]);
  const byId = Object.fromEntries(result.players.map(p => [p.player_id, p]));
  assert.equal(result.cardCount, 4);
  assert.deepEqual(
    ["a", "b", "c", "d"].map(id => byId[id].delta),
    [10000, 2000, -1000, -1000]
  );
  assert.deepEqual(
    ["a", "b", "c", "d"].map(id => byId[id].winMultiplier),
    [1.5, 1.5, 2.25, 1.5]
  );
  assert.deepEqual(
    ["a", "b", "c", "d"].map(id => byId[id].ngPenaltyMultiplier),
    [2, 2, 2, 2]
  );
  assert.equal(byId.c.winMultiplier * byId.c.dealerMultiplier * byId.c.tsumoMultiplier, 2.25);
});


test("round-transition activation payload records the actual next dealer seat for client-side effect targeting", () => {
  assert.match(dealerMigration, /v_target_dealer_seat:=v_room\.dealer_seat/);
  assert.match(dealerMigration, /v_target_dealer_seat:=v_next_seat/);
  assert.match(dealerMigration, /'to_dealer_seat',v_target_dealer_seat/);
  assert.match(game, /chanceUseImpactMarkup\(cards,players,payload\?\.to_dealer_seat\?\?null\)/);
});
