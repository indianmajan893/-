const fs=require("node:fs");
const test=require("node:test");
const assert=require("node:assert/strict");
const game=fs.readFileSync("game.js","utf8");
const g=game;
const migration=fs.readFileSync("supabase/migrations/20261211100819_lock_chance_card_use_at_round_transition.sql","utf8");
const hardening=fs.readFileSync("supabase/migrations/20261211101500_prevent_duplicate_round_transition.sql","utf8");

test("round advance writes an immutable chance-use lock even when nobody selected a card",()=>{
  assert.ok(migration.includes("'chance_card_use_locked'"),"round transition writes lock event");
  assert.match(migration,/jsonb_build_object\('round_no',v_room\.round_no/);
  assert.match(migration,/if not v_finish then[\s\S]*?chance_card_use_locked[\s\S]*?jsonb_agg/);
});

test("database rejects selection or cancellation after round transition begins",()=>{
  assert.ok(migration.includes("event_type='chance_card_use_locked'"),"server checks lock event");
  assert.ok(migration.includes("payload->>'round_no'"),"server checks exact round");
  assert.ok(migration.includes("次局への進行が始まっているため"),"server returns a clear rejection");
});

test("database rejects duplicate next-round transitions, including dealer repeats",()=>{
  assert.ok(hardening.includes("event_type='chance_card_use_locked'"));
  assert.ok(hardening.includes("次局への進行は既に確定しています"));
  assert.match(hardening,/if exists\([\s\S]*?chance_card_use_locked[\s\S]*?select count\(\*\) into v_player_count/);
});

test("realtime lock event uses the same room/half/round key as refresh and UI",()=>{
  assert.match(game,/row\.event_type==="chance_card_use_locked"[\s\S]*?String\(currentRoom\.id\)\+":"\+String\(row\.half_no\)\+":"\+roundNo/);
  assert.match(game,/String\(currentRoom\.id\)\+":"\+String\(currentRoom\.half_no\)\+":"\+String\(currentRoom\.round_no\)/);
});

test("UI hides reservation controls and explains the deadline after the lock event",()=>{
  assert.match(game,/chance_card_use_locked/);
  assert.match(game,/!used&&!useLocked/);
  assert.match(game,/局が始まると変更・取り消しはできません/);
});

test("retry after a committed transition skips the advance RPC and retries only the deal",()=>{
  assert.match(g, /const transitionAlreadyLocked=chanceUseLockedRounds\\.has\\(transitionKey\\);[\\s\\S]*?if\\(!transitionAlreadyLocked\\)\\{const \\{error\\}=await rpcWithAuth\\("advance_game_round"/);
  assert.match(g, /rpcWithAuth\\("deal_game_cards"/);
});

test("attempts to change a locked reservation are rejected client-side too",()=>{
  assert.match(game,/async function setChanceCardUse\(use\)[\s\S]*?chanceUseTransitionPending[\s\S]*?カード使用の予約・変更はできません/);
  assert.match(game,/chanceUseTransitionPending=true;renderChanceDraw\(\)/);
});
