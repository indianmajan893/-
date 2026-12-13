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
  assert.match(html, /同時発動したカードの組み合わせ・各プレイヤーへの影響/);
  assert.match(html, /固定点数変動/);
  assert.match(html, /和了時の合算倍率/);
  assert.match(html, /親ツモ/);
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
  assert.match(dealerMigration, /''to_dealer_seat'',v_target_dealer_seat/);
  assert.match(game, /chanceUseImpactMarkup\(cards,players,payload\?\.to_dealer_seat\?\?null\)/);
});


test("next-hand dealer is applied to 親の威光 only when its holder is the next dealer", () => {
  const cards = [
    { player_id: "a", player_name: "Alice", card_name: "親の威光" },
    { player_id: "b", player_name: "Bob", card_name: "追い風" },
    { player_id: "c", player_name: "Carol", card_name: "大荒れ" }
  ];
  const seatRoster = [
    { id: "a", display_name: "Alice", seat: 1 },
    { id: "b", display_name: "Bob", seat: 2 },
    { id: "c", display_name: "Carol", seat: 3 }
  ];
  const whenBobIsDealer = calculate(cards, seatRoster, 2);
  const alice = whenBobIsDealer.players.find(p => p.player_id === "a");
  assert.equal(whenBobIsDealer.nextDealerName, "Bob");
  assert.equal(alice.dealerMultiplier, 2);
  assert.equal(alice.dealerMultiplierApplies, false);
  assert.deepEqual(
    [alice.scenarioMultipliers.normal, alice.scenarioMultipliers.dealer, alice.scenarioMultipliers.tsumo, alice.scenarioMultipliers.dealerTsumo],
    [1.5, 1.5, 1.5, 1.5]
  );

  const whenAliceIsDealer = calculate(cards, seatRoster, 1);
  const aliceAsDealer = whenAliceIsDealer.players.find(p => p.player_id === "a");
  assert.equal(aliceAsDealer.isNextDealer, true);
  assert.equal(aliceAsDealer.dealerMultiplierApplies, true);
  assert.deepEqual(
    [aliceAsDealer.scenarioMultipliers.normal, aliceAsDealer.scenarioMultipliers.dealer, aliceAsDealer.scenarioMultipliers.tsumo, aliceAsDealer.scenarioMultipliers.dealerTsumo],
    [1.5, 3, 1.5, 3]
  );
});

test("activation impact display identifies the next dealer and all four final win scenarios", () => {
  const cards = [
    { player_id: "a", player_name: "Alice", card_name: "親の威光" },
    { player_id: "b", player_name: "Bob", card_name: "倍プッシュ" },
    { player_id: "c", player_name: "Carol", card_name: "大荒れ" }
  ];
  const seatRoster = [
    { id: "a", display_name: "Alice", seat: 1 },
    { id: "b", display_name: "Bob", seat: 2 },
    { id: "c", display_name: "Carol", seat: 3 }
  ];
  const html = markup(cards, seatRoster, 2);
  assert.match(html, /次局の親：<strong>Bob<\/strong>/);
  assert.match(html, /本人は親ではないため、この局は適用対象外です/);
  assert.match(html, /通常和了/);
  assert.match(html, /親の和了/);
  assert.match(html, /ツモ和了/);
  assert.match(html, /親ツモ/);
  assert.match(html, /本人が引いたカード：親の威光/);
  assert.match(html, /全員に作用するカード：大荒れ/);
});

test("all possible valid three-player and four-player card assignments calculate every player's combined effects", () => {
  const names = [
    "追い風", "倍プッシュ", "祝儀袋", "下剋上", "親の威光", "門前清", "ツモ神",
    "鉄壁", "全員祝福", "大荒れ", "超大当たり", "大当たり", "ハズレ", "道連れ"
  ];
  const fixed = {
    "超大当たり": { self: 8000, others: -3000 },
    "大当たり": { self: 5000, others: 2000 },
    "ハズレ": { self: -4000, others: 2000 },
    "道連れ": { self: -8000, others: -4000 }
  };
  let testedAssignments = 0;

  for (const playerCount of [3, 4]) {
    const rosterForCount = Array.from({ length: playerCount }, (_, i) => ({
      id: "p" + i,
      display_name: "Player " + i,
      seat: i + 1
    }));

    function verify(prefix) {
      if (prefix.length > 0) {
        for (let dealerSeat = 1; dealerSeat <= playerCount; dealerSeat++) {
          const cards = prefix.map((cardName, index) => ({
            player_id: rosterForCount[index].id,
            player_name: rosterForCount[index].display_name,
            card_name: cardName
          }));
          const result = calculate(cards, rosterForCount, dealerSeat);
          assert.equal(result.cardCount, prefix.length);
          assert.equal(result.nextDealerSeat, dealerSeat);
          assert.equal(result.nextDealerName, rosterForCount[dealerSeat - 1].display_name);

          result.players.forEach((player, playerIndex) => {
            const ownCard = prefix[playerIndex] || null;
            let expectedDelta = 0;
            let expectedWin = 1;
            let expectedNgPenalty = 1;
            let expectedBonus = 0;
            let expectedConditionalCount = 0;

            prefix.forEach((cardName, cardOwnerIndex) => {
              if (fixed[cardName]) {
                expectedDelta += cardOwnerIndex === playerIndex
                  ? fixed[cardName].self
                  : fixed[cardName].others;
              }
              if (cardOwnerIndex === playerIndex) {
                if (cardName === "追い風") expectedWin *= 1.5;
                if (cardName === "倍プッシュ") expectedWin *= 2;
                if (cardName === "祝儀袋") expectedBonus += 2000;
                if (cardName === "鉄壁") expectedNgPenalty *= 0.5;
                if (cardName === "下剋上" || cardName === "門前清") expectedConditionalCount++;
              }
              if (cardName === "全員祝福" || cardName === "大荒れ") expectedWin *= 1.5;
              if (cardName === "大荒れ") expectedNgPenalty *= 2;
            });

            const expectedDealerApplies = ownCard === "親の威光" && player.seat === dealerSeat;
            const expectedTsumo = ownCard === "ツモ神" ? 2 : 1;
            const expectedDealer = expectedDealerApplies ? 2 : 1;
            assert.equal(player.delta, expectedDelta, "fixed-point net: " + prefix.join(",") + " / " + player.player_id);
            assert.equal(player.winMultiplier, expectedWin, "win multiplier: " + prefix.join(",") + " / " + player.player_id);
            assert.equal(player.dealerMultiplier, ownCard === "親の威光" ? 2 : 1);
            assert.equal(player.dealerMultiplierApplies, expectedDealerApplies);
            assert.equal(player.tsumoMultiplier, expectedTsumo);
            assert.equal(player.effectiveDealerMultiplier, expectedDealer);
            assert.equal(player.winBonus, expectedBonus);
            assert.equal(player.conditionalBonuses.length, expectedConditionalCount);
            assert.equal(player.ngPenaltyMultiplier, expectedNgPenalty);
            assert.deepEqual(
              [
                player.scenarioMultipliers.normal,
                player.scenarioMultipliers.dealer,
                player.scenarioMultipliers.tsumo,
                player.scenarioMultipliers.dealerTsumo
              ],
              [
                expectedWin,
                expectedWin * expectedDealer,
                expectedWin * expectedTsumo,
                expectedWin * expectedDealer * expectedTsumo
              ]
            );
          });
          testedAssignments++;
        }
      }
      if (prefix.length >= playerCount) return;
      for (const name of names) {
        if (prefix.includes(name)) continue;
        verify([...prefix, name]);
      }
    }
    verify([]);
  }
  assert.equal(testedAssignments, 3 * 14 + 3 * 14 * 13 + 3 * 14 * 13 * 12 +
    4 * 14 + 4 * 14 * 13 + 4 * 14 * 13 * 12 + 4 * 14 * 13 * 12 * 11);
});
