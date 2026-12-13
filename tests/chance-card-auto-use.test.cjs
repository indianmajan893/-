const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const style = fs.readFileSync("style.css", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261213024218_defer_chance_card_draw_until_next_hand.sql", "utf8");
const privateChoiceMigration = fs.readFileSync("supabase/migrations/20261212084408_private_chance_card_use_choices.sql", "utf8");

function extractFunction(source, name) {
  const start = source.indexOf("async function " + name + "(");
  assert.notEqual(start, -1, "missing function " + name);
  const brace = source.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("unterminated function " + name);
}

test("the chance-card panel describes reservation and next-hand activation, without a manual use button", () => {
  assert.match(html, /次局開始時に予約したプレイヤー分を抽選します/);
  assert.match(html, /その局で効果が必ず発動します/);
  assert.doesNotMatch(game, /次局で使用する/);
  assert.doesNotMatch(game, /data-chance-use/);
  assert.doesNotMatch(game, /chance-use-choice/);
  assert.doesNotMatch(game, /setChanceCardUse/);
  assert.doesNotMatch(game, /set_chance_card_use/);
  assert.doesNotMatch(game, /chanceUseSelections/);
});

test("pressing draw reserves only; it does not append or reveal a card immediately", async () => {
  const notices = [];
  const rpcCalls = [];
  const existingDraws = [{ id: "previous", card_name: "旧カード" }];
  const sandbox = {
    busy: false,
    currentCode: "123456",
    chanceRealtimeReady: true,
    chanceDrawRequested: false,
    chanceDraws: existingDraws,
    rpcWithAuth: async (name, args) => {
      rpcCalls.push({ name, args });
      return { data: { reserved: true, round_no: 1 }, error: null };
    },
    refreshRoom: async () => { sandbox.refreshed = true; },
    renderChanceDraw: () => {},
    notify: message => notices.push(message),
    $: id => ({ disabled: false, id })
  };
  const fn = extractFunction(game, "drawChanceCard");
  await vm.runInNewContext(fn + "\n drawChanceCard();", sandbox);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, "draw_chance_card");
  assert.equal(rpcCalls[0].args.p_code, "123456");
  assert.equal(sandbox.chanceDrawRequested, true);
  assert.equal(sandbox.refreshed, true);
  assert.equal(existingDraws.length, 1, "reservation must not append a revealed card");
  assert.equal(notices.at(-1), "次局開始時にチャンスカードを抽選し、その局で効果を発動します。");
  assert.doesNotMatch(fn, /chanceDraws/);
  assert.doesNotMatch(fn, /showChanceReveal/);
});

test("the owner's reservation is restored privately after refresh", () => {
  assert.match(game, /rpcWithAuth\("get_chance_card_use_choice",\{p_code:requestedCode\}\)/);
  assert.match(game, /chanceDrawRequested=!ownChoice\.error&&ownChoice\.data\?\.selected===true/);
  assert.match(game, /抽選を予約しました。次局開始時にカードが抽選・公開され/);
  assert.match(game, /drawChanceButton"\)\.hidden=!canReserve/);
  assert.match(game, /const canReserve=!revealed&&!own&&!chanceDrawRequested/);
});

test("database reservation has no card identity; card drawing happens in the next-round transaction", () => {
  const reserveStart = migration.indexOf("create or replace function private.draw_chance_card(p_code text)");
  const reserveEnd = migration.indexOf("$function$;", reserveStart) + "$function$;".length;
  assert.ok(reserveStart >= 0 && reserveEnd > reserveStart);
  const reserveFn = migration.slice(reserveStart, reserveEnd);
  assert.match(reserveFn, /insert into private\.chance_card_use_choices/);
  assert.match(reserveFn, /use_card=true/);
  assert.match(reserveFn, /'reserved',true/);
  assert.doesNotMatch(reserveFn, /insert into public\.game_events/);

  assert.match(migration, /create or replace function private\.draw_chance_card_for_player/);
  assert.match(migration, /private\.draw_chance_card_for_player\(p_code,v_request\.player_id\)/);
  assert.match(migration, /'chance_card_drawn'/);
  assert.match(migration, /'chance_cards_activated'/);
});

test("the actual reveal animation remains driven by the next-hand activation event", () => {
  assert.match(game, /showChanceUseReveal\(row\.payload,chanceActivationKey\(row\.payload,row\.half_no\),row\.created_at\)/);
  assert.match(game, /NEXT HAND ACTIVATION/);
  assert.match(game, /playActivatedChanceCardReveals\(cards,key\)/);
  assert.match(game, /function playActivatedChanceCardReveals/);
  assert.match(game, /chanceCardDisplayName\(c\.card_name/);
  assert.match(game, /esc\(c\.effect_text\|\|""\)/);
});

test("draw reservation remains private until activation and the old secure table rules remain", () => {
  assert.match(privateChoiceMigration, /private\.chance_card_use_choices/);
  assert.match(privateChoiceMigration, /enable row level security/);
  assert.match(privateChoiceMigration, /revoke all on table private\.chance_card_use_choices from public, anon, authenticated/);
  assert.match(migration, /revoke all on function private\.draw_chance_card_for_player\(text,uuid\) from public, anon, authenticated/);
  assert.match(migration, /create or replace function private\.set_chance_card_use/);
  assert.match(migration, /個別選択はできません/);
});

test("player display shows only the effect activated for the current round", () => {
  assert.match(game, /const chance=inTargetHand\?chanceActiveCards\.find/);
  assert.match(game, /chance\.effect_text/);
  assert.match(style, /\.player-chance-effect/);
});

test("a chance-card effect is active in its target hand only and clears on the following hand", () => {
  const rows = [
    {
      event_type: "chance_cards_activated",
      half_no: 2,
      created_at: "2026-12-13T01:00:00.000Z",
      payload: { to_round: 5, cards: [{ player_id: "p1", card_name: "追い風" }] }
    },
    {
      event_type: "chance_cards_activated",
      half_no: 2,
      created_at: "2026-12-13T00:00:00.000Z",
      payload: { to_round: 4, cards: [{ player_id: "p2", card_name: "倍プッシュ" }] }
    },
    {
      event_type: "chance_cards_activated",
      half_no: 1,
      created_at: "2026-12-13T02:00:00.000Z",
      payload: { to_round: 5, cards: [{ player_id: "p3", card_name: "ハズレ" }] }
    }
  ];
  const start = game.indexOf("function chanceCardsActiveForRound(");
  assert.notEqual(start, -1);
  const brace = game.indexOf("{", start);
  let depth = 0, end = -1;
  for (let i = brace; i < game.length; i++) {
    if (game[i] === "{") depth++;
    if (game[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  assert.ok(end > start);
  const sandbox = {};
  vm.runInNewContext(game.slice(start, end) + "\nthis.pick=chanceCardsActiveForRound;", sandbox);

  const targetHand = sandbox.pick(rows, 2, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(targetHand)), [
    { player_id: "p1", card_name: "追い風" }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.pick(rows, 2, 6))), []);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.pick(rows, 1, 5))), [
    { player_id: "p3", card_name: "ハズレ" }
  ]);
});

test("final hand without a guaranteed next hand cannot reserve a card", () => {
  assert.match(migration, /最終局では次局がないためチャンスカードを予約できません/);
  assert.match(game, /finalHandWithoutGuaranteedRepeat/);
  assert.match(game, /最終局では次局がないため予約できません/);
});

test("existing chance probability controls, NG-card settings, and room entry remain present", () => {
  for (const id of ["homeProbSuper", "homeProbBust", "probSuper", "probBust", "ngDisplay", "ngEditor", "joinCode", "joinButton", "dissolveButton", "leaveButton"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing existing UI id: " + id);
  }
  assert.match(game, /function rebalanceChanceProbabilities/);
  assert.match(game, /function joinRoom/);
  assert.match(game, /function dissolveRoom/);
  assert.match(game, /function nextRound/);
});
