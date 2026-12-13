const fs=require("node:fs");
const test=require("node:test");
const assert=require("node:assert/strict");
const game=fs.readFileSync("game.js","utf8");
const migration=fs.readFileSync("supabase/migrations/20261213024218_defer_chance_card_draw_until_next_hand.sql","utf8");
const lockMigration=fs.readFileSync("supabase/migrations/20261211100819_lock_chance_card_use_at_round_transition.sql","utf8");
const hardening=fs.readFileSync("supabase/migrations/20261211101500_prevent_duplicate_round_transition.sql","utf8");

function functionBlock(source, signature) {
  const start=source.indexOf(signature);
  assert.notEqual(start,-1,"missing SQL function "+signature);
  const next=source.indexOf("$function$;",start);
  assert.notEqual(next,-1,"unterminated SQL function "+signature);
  return source.slice(start,next+"$function$;".length);
}

test("round advance writes the immutable lock before processing reservations",()=>{
  assert.ok(lockMigration.includes("'chance_card_use_locked'"));
  assert.match(lockMigration,/jsonb_build_object\('round_no',v_room\.round_no/);
  const advance=migration.slice(migration.indexOf("do $migration$"));
  assert.ok(advance.indexOf("'chance_card_use_locked'")<advance.indexOf("for v_request in"));
  assert.match(advance,/v_active_cards := '\[\]'/);
});

test("draw button RPC stores a reservation without writing a chance_card_drawn event",()=>{
  const reserve=functionBlock(migration,"create or replace function private.draw_chance_card(p_code text)");
  assert.match(reserve,/from public\.rooms where room_code=p_code for update/);
  assert.match(reserve,/insert into private\.chance_card_use_choices/);
  assert.match(reserve,/values\(v_room\.id,v_room\.half_no,v_room\.round_no,v_player\.id,true,now\(\)\)/);
  assert.match(reserve,/return jsonb_build_object\('reserved',true/);
  assert.doesNotMatch(reserve,/chance_card_drawn/);
  assert.doesNotMatch(reserve,/insert into public\.game_events/);
});

test("the private helper performs the weighted draw from the next-round transition",()=>{
  const helper=functionBlock(migration,"create or replace function private.draw_chance_card_for_player");
  const advance=migration.slice(migration.indexOf("do $migration$"));
  assert.match(helper,/chance_card_use_choices/);
  assert.match(helper,/chance_card_settings/);
  assert.match(helper,/chance_probabilities/);
  assert.match(helper,/chance_global_effects_enabled/);
  assert.match(helper,/used\.payload->>'card_name'=d\.card_name/);
  assert.match(helper,/sum\(weight\) over \(order by case tier/);
  assert.match(helper,/insert into public\.game_events/);
  assert.match(advance,/private\.draw_chance_card_for_player\(p_code,v_request\.player_id\)/);
  assert.match(advance,/v_active_cards := v_active_cards \|\| jsonb_build_array\(v_draw_result\)/);
});

test("each player can reserve only once per game, and a retry in the same round is idempotent",()=>{
  const reserve=functionBlock(migration,"create or replace function private.draw_chance_card(p_code text)");
  assert.match(reserve,/from private\.chance_card_use_choices[\s\S]*?use_card=true/);
  assert.match(reserve,/if v_reserved_round=v_room\.round_no then[\s\S]*?return jsonb_build_object\('reserved',true/);
  assert.match(reserve,/既にチャンスカードの使用を予約しています/);
  assert.match(reserve,/このゲームでは既にチャンスカードを抽選しています/);
});

test("transition remains safe against duplicate round advance and reservation races",()=>{
  const reserve=functionBlock(migration,"create or replace function private.draw_chance_card(p_code text)");
  assert.match(reserve,/for update/);
  assert.match(reserve,/chance_card_use_locked/);
  assert.ok(hardening.includes("event_type='chance_card_use_locked'"));
  assert.ok(hardening.includes("次局への進行は既に確定しています"));
  assert.match(game,/const transitionAlreadyLocked=chanceUseLockedRounds\.has\(transitionKey\)/);
  assert.ok(game.includes('if(!transitionAlreadyLocked){const {error}=await rpcWithAuth("advance_game_round"'));
  assert.ok(game.includes('rpcWithAuth("deal_game_cards"'));
});

test("no client-side card identity is available between reservation and activation",()=>{
  assert.doesNotMatch(game,/chanceUseSelections/);
  assert.doesNotMatch(game,/setChanceCardUse/);
  assert.doesNotMatch(game,/data-chance-use/);
  assert.doesNotMatch(game,/set_chance_card_use/);
  assert.match(game,/chanceDrawRequested=!ownChoice\.error&&ownChoice\.data\?\.selected===true/);
  assert.match(game,/chanceDrawResults"\)\.innerHTML=chanceDraws\.length/);
  const draw=game.slice(game.indexOf("async function drawChanceCard(){"),game.indexOf("function announceEvents(){"));
  assert.doesNotMatch(draw,/chanceDraws/);
  assert.doesNotMatch(draw,/showChanceReveal/);
});

test("all requested card reveals stay synchronized with the actual activated hand",()=>{
  assert.match(game,/showChanceUseReveal\(row\.payload,chanceActivationKey\(row\.payload,row\.half_no\),row\.created_at\)/);
  assert.match(game,/NEXT HAND ACTIVATION/);
  assert.match(game,/payload\?\.to_wind&&payload\?\.to_hand_no/);
  assert.match(game,/playActivatedChanceCardReveals\(cards,key\)/);
});
