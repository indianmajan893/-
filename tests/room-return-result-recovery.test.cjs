const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261213061339_allow_leaving_players_in_result_history.sql",
  "utf8"
);

function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, "missing " + signature);
  const brace = source.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("unterminated " + signature);
}

test("result submit reaches the RPC, forces a fresh state read, and reports the saved result", async () => {
  const calls = [];
  const notices = [];
  const button = { disabled: false, textContent: "結果を確定する" };
  const sandbox = {
    busy: false,
    currentCode: "123456",
    currentRoom: { revealed: false },
    players: [{ id: "winner-uuid" }, { id: "other-uuid" }],
    isHost: () => true,
    selectedResultType: () => "normal",
    document: {
      querySelector: selector => selector.includes("winnerId") ? { value: "winner-uuid" } : null
    },
    confirm: () => true,
    $: id => id === "submitResultButton" ? button : null,
    rpcWithAuth: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    },
    refreshRoom: async force => {
      calls.push({ refresh: force });
      if (force) sandbox.currentRoom.revealed = true;
    },
    isRevealed: () => sandbox.currentRoom.revealed,
    notify: message => notices.push(message),
    render() {}
  };

  const fn = extractFunction(game, "async function submitResult()");
  await vm.runInNewContext(fn + "\nsubmitResult();", sandbox);

  const rpc = calls.find(call => call.name === "record_game_result");
  assert.ok(rpc, "record_game_result must be called");
  assert.equal(rpc.args.p_code, "123456");
  assert.equal(rpc.args.p_result_type, "normal");
  assert.equal(rpc.args.p_winner_id, "winner-uuid");
  assert.equal(rpc.args.p_dealer_tenpai, null);
  assert.ok(calls.some(call => call.refresh === true), "force-refresh after save");
  assert.equal(sandbox.currentRoom.revealed, true);
  assert.ok(notices.includes("結果を保存しました。全員で確認してください。"));
  assert.equal(sandbox.busy, false);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, "結果を確定する");
});

test("a delayed RPC response is reconciled with server state before showing an error", async () => {
  const notices = [];
  const sandbox = {
    busy: false,
    currentCode: "123456",
    currentRoom: { revealed: false },
    players: [{ id: "winner-uuid" }],
    isHost: () => true,
    selectedResultType: () => "normal",
    document: { querySelector: () => ({ value: "winner-uuid" }) },
    confirm: () => true,
    $: () => ({ disabled: false, textContent: "" }),
    rpcWithAuth: async () => ({ error: { message: "response timeout after commit" } }),
    refreshRoom: async force => {
      assert.equal(force, true);
      sandbox.currentRoom.revealed = true;
    },
    isRevealed: () => sandbox.currentRoom.revealed,
    notify: message => notices.push(message),
    render() {}
  };

  const fn = extractFunction(game, "async function submitResult()");
  await vm.runInNewContext(fn + "\nsubmitResult();", sandbox);

  assert.ok(notices.includes("結果は既に登録されています。全員で確認してください。"));
  assert.equal(sandbox.busy, false);
});

test("non-host result attempts are visible and do not call the RPC", async () => {
  const notices = [];
  let called = false;
  const sandbox = {
    busy: false,
    currentCode: "123456",
    currentRoom: {},
    isHost: () => false,
    selectedResultType: () => "normal",
    notify: message => notices.push(message),
    rpcWithAuth: async () => { called = true; return { error: null }; }
  };
  const fn = extractFunction(game, "async function submitResult()");
  await vm.runInNewContext(fn + "\nsubmitResult();", sandbox);

  assert.equal(called, false);
  assert.ok(notices.includes("結果を確定できるのはホストのみです"));
});

test("forced refresh waits for an in-flight timer refresh and then starts a fresh read", async () => {
  let finishFirst;
  let reads = 0;
  const first = new Promise(resolve => { finishFirst = resolve; });
  const sandbox = {
    refreshPromise: first,
    performRoomRefresh: async () => { reads++; return "fresh"; }
  };
  const fn = extractFunction(game, "function refreshRoom(force=false)");
  const run = vm.runInNewContext(fn + "\nrefreshRoom(true);", sandbox);
  assert.equal(reads, 0);
  finishFirst("old read");
  assert.equal(await run, "fresh");
  assert.equal(reads, 1);
  assert.equal(sandbox.refreshPromise, null);
});

test("leave button waits for leave RPC and resets the room only after success", async () => {
  const calls = [];
  const button = { disabled: false };
  const sandbox = {
    busy: false,
    currentCode: "123456",
    confirm: () => true,
    $: id => id === "leaveButton" ? button : null,
    rpcWithAuth: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    },
    leaveLocal: message => {
      sandbox.currentCode = null;
      sandbox.leaveMessage = message;
    },
    notify() {},
    console
  };
  const fn = extractFunction(game, "async function leaveRoom()");
  await vm.runInNewContext(fn + "\nleaveRoom();", sandbox);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "leave_game_room");
  assert.equal(calls[0].args.p_code, "123456");
  assert.equal(sandbox.currentCode, null);
  assert.equal(sandbox.leaveMessage, "ルームから退出しました");
  assert.equal(sandbox.busy, false);
  assert.equal(button.disabled, false);
});

test("result history permits an absent winner only for historical rows after player deletion", () => {
  assert.match(migration, /alter table public\.game_results\s+drop constraint if exists game_results_check/);
  assert.match(migration, /result_type in \('normal','ng'\)\s+and dealer_tenpai is null/);
  assert.doesNotMatch(migration, /and winner_player_id is not null/);
  assert.doesNotMatch(migration, /create or replace function private\.record_game_result/);
});
