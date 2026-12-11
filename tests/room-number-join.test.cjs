const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

function extractFunction(name) {
  const asyncStart = game.indexOf("async function " + name + "(");
  const start = asyncStart >= 0 ? asyncStart : game.indexOf("function " + name + "(");
  assert.notEqual(start, -1, "missing function " + name);
  const brace = game.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < game.length; i++) {
    if (game[i] === "{") depth++;
    if (game[i] === "}") {
      depth--;
      if (depth === 0) return game.slice(start, i + 1);
    }
  }
  throw new Error("unterminated function " + name);
}

function makeHarness(code) {
  const calls = [];
  const messages = [];
  const elements = {
    joinCode: { value: code, focus() {} },
    joinButton: { disabled: false }
  };
  const sandbox = {
    busy: false,
    $: id => elements[id],
    getName: () => "テスト参加者",
    notify: message => messages.push(message),
    waitLogin: async () => {},
    rpcWithAuth: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    },
    enterRoom: async roomCode => { calls.push({ entered: roomCode }); },
    console: { error() {} }
  };
  vm.runInNewContext(extractFunction("normalizeRoomCode") + "\n" + extractFunction("joinRoom"), sandbox);
  return { sandbox, elements, calls, messages };
}

test("room number entry joins successfully without an invitation URL", async () => {
  const h = makeHarness("012345");
  await h.sandbox.joinRoom();
  assert.equal(h.calls[0].name, "join_game_room");
  assert.equal(h.calls[0].args.p_code, "012345");
  assert.equal(h.calls[0].args.p_name, "テスト参加者");
  assert.equal(h.calls[1].entered, "012345");
  assert.ok(h.messages.includes("ルームに参加しました"));
  assert.equal(h.elements.joinButton.disabled, false);
});

test("room number input strips non-digits and rejects anything other than six digits before RPC", async () => {
  const h = makeHarness("12-34a");
  await h.sandbox.joinRoom();
  assert.equal(h.elements.joinCode.value, "1234");
  assert.equal(h.calls.length, 0);
  assert.ok(h.messages.includes("ルーム番号は数字6桁で入力してください"));
  assert.equal(h.elements.joinButton.disabled, false);
});

test("quick join is visible immediately after player name and before room setup", () => {
  const nameAt = html.indexOf('id="name"');
  const quickJoinAt = html.indexOf('class="quick-join-panel"');
  const setupAt = html.indexOf('class="rule-choice-panel"');
  assert.ok(nameAt >= 0 && quickJoinAt > nameAt && setupAt > quickJoinAt);
  assert.equal((html.match(/id="joinCode"/g) || []).length, 1);
  assert.equal((html.match(/id="joinButton"/g) || []).length, 1);
});
