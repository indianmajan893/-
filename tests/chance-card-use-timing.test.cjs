const fs=require("node:fs");
const test=require("node:test");
const assert=require("node:assert/strict");
const game=fs.readFileSync("game.js","utf8");
const migration=fs.readFileSync("supabase/migrations/20261211100819_lock_chance_card_use_at_round_transition.sql","utf8");
const hardening=fs.readFileSync("supabase/migrations/20261211101500_prevent_duplicate_round_transition.sql","utf8");

test("round advance writes an immutable chance-use lock even when nobody selected a card",()=>{
  assert.ok(migration.includes("'chance_card_use_locked'"));
  assert.match(migration,/jsonb_build_object\('round_no',v_room\.round_no/);
  assert.match(migration,/if not v_finish then[\s\S]*?chance_card_use_locked[\s\S]*?jsonb_agg/);
});

test("database rejects selection or cancellation after round transition begins",()=>{
  assert.ok(migration.includes("event_type='chance_card_use_locked'"));
  assert.ok(migration.includes("payload->>'round_no'"));
  assert.ok(migration.includes("次局への進行が始まっているため"));
});

test("database rejects duplicate next-round transitions, including dealer repeats",()=>{
  assert.ok(hardening.includes("event_type='chance_card_use_locked'"));
  assert.ok(hardening.includes("次局への進行は既に確定しています"));
  assert.match(hardening,/if exists\([\s\S]*?chance_card_use_locked[\s\S]*?select count\(\*\) into v_player_count/);
});

test("realtime lock event uses the same room/half/round key as refresh and UI",()=>{
  assert.ok(game.includes('row.event_type==="chance_card_use_locked"'));
  assert.ok(game.includes('chanceUseLockedRounds.add(String(currentRoom.id)+":"+String(row.half_no)+":"+roundNo)'));
  assert.ok(game.includes('String(currentRoom.id)+":"+String(currentRoom.half_no)+":"+String(currentRoom.round_no)'));
});

test("every participant can choose their own next-hand chance card use before the host locks the round",()=>{
  assert.match(game,/chance_card_use_locked/);
  assert.match(game,/data-chance-use=/);
  assert.ok(game.includes("function setChanceCardUse(use)"));
  assert.ok(game.includes('rpcWithAuth("set_chance_card_use"'));
  assert.ok(game.includes("chanceUseSelections[d.player_id]"));
  assert.match(game,/次局で使用する/);
  assert.match(game,/次局への進行が確定しました。選択は変更できません。/);
});
test("retry after a committed transition skips the advance RPC and retries only the deal",()=>{
  assert.ok(game.includes("const transitionAlreadyLocked=chanceUseLockedRounds.has(transitionKey);"));
  assert.ok(game.includes('if(!transitionAlreadyLocked){const {error}=await rpcWithAuth("advance_game_round"'));
  assert.ok(game.includes('rpcWithAuth("deal_game_cards"'));
});

test("manual selection RPC is re-enabled while the transition lock remains authoritative",()=>{
  const optIn = fs.readFileSync("supabase/migrations/20261212082712_participant_chance_card_opt_in.sql","utf8");
  assert.ok(optIn.includes("create or replace function private.set_chance_card_use"));
  assert.match(optIn,/chance_card_use_locked/);
  assert.match(optIn,/for update/);
  assert.doesNotMatch(optIn,/使用時期の指定・取り消しはできません/);
  assert.ok(game.includes("chanceUseTransitionPending=true;renderChanceDraw()"));
});
