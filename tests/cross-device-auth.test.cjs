const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");

function extractFunction(name) {
  const start = game.indexOf("async function " + name + "(");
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

const sandbox = {};
vm.runInNewContext(extractFunction("getOrCreateAuthSession"), sandbox);

test("reuses a valid session on the current device", async () => {
  let signups = 0;
  const session = { access_token: "valid-token", user: { id: "user-a" } };
  const auth = {
    async getSession() { return { data: { session }, error: null }; },
    async signInAnonymously() { signups++; return { data: { session: null }, error: null }; }
  };
  const result = await sandbox.getOrCreateAuthSession(auth);
  assert.equal(result.access_token, "valid-token");
  assert.equal(signups, 0);
});

test("creates a fresh anonymous session when another browser has no session", async () => {
  let signups = 0;
  const fresh = { access_token: "new-device-token", user: { id: "user-b" } };
  const auth = {
    async getSession() { return { data: { session: null }, error: null }; },
    async signInAnonymously() { signups++; return { data: { session: fresh }, error: null }; }
  };
  const result = await sandbox.getOrCreateAuthSession(auth);
  assert.equal(result.access_token, "new-device-token");
  assert.equal(result.user.id, "user-b");
  assert.equal(signups, 1);
});

test("recovers from a stale saved session by creating a new anonymous session", async () => {
  let signups = 0;
  const fresh = { access_token: "recovered-token", user: { id: "user-c" } };
  const auth = {
    async getSession() { return { data: { session: null }, error: new Error("refresh token missing") }; },
    async signInAnonymously() { signups++; return { data: { session: fresh }, error: null }; }
  };
  const result = await sandbox.getOrCreateAuthSession(auth);
  assert.equal(result.user.id, "user-c");
  assert.equal(signups, 1);
});

test("reports anonymous login failures instead of sending unauthenticated RPCs", async () => {
  const auth = {
    async getSession() { return { data: { session: null }, error: null }; },
    async signInAnonymously() { return { data: { session: null }, error: { message: "signup disabled" } }; }
  };
  await assert.rejects(
    sandbox.getOrCreateAuthSession(auth),
    /匿名ログインに失敗しました：signup disabled/
  );
});

const html = require("node:fs").readFileSync("index.html", "utf8");

test("main app initialization is actually started after handlers are registered", () => {
  assert.match(game, /\/\/ Start the app after all DOM elements and event handlers are ready\.\s*initialize\(\);\s*$/);
});

test("authentication and RPC waits fail with bounded timeouts instead of hanging forever", () => {
  assert.match(game, /function withConnectionTimeout\(promise,milliseconds,messageText\)/);
  assert.match(game, /ensureAuthenticatedSession\(\),12000/);
  assert.match(game, /client\["rpc"\]\(functionName,args\),15000/);
  assert.match(game, /ログイン接続がタイムアウトしました/);
});

test("Supabase CDN has bounded fallback, startup watchdog, and runtime error reporting", () => {
  assert.match(html, /cdn\.jsdelivr\.net\/npm\/\@supabase\/supabase-js\@2/);
  assert.match(html, /unpkg\.com\/\@supabase\/supabase-js\@2/);
  assert.match(html, /typeof window\.supabase\.createClient==="function"/);
  assert.match(html, /game\.js\?v=20261213-chance-effects-expire-by-round-v1/);
  assert.match(html, /通信ライブラリの読込失敗/);
  assert.match(html, /retryConnectionButton/);
  assert.match(html, /document\.addEventListener\("DOMContentLoaded",startLoader/);
  assert.match(html, /setTimeout\(\(\)=>\{/);
  assert.match(html, /window\.addEventListener\("error"/);
  assert.match(game, /window\.__mahjongAppBooted=true/);
  assert.match(game, /clearTimeout\(window\.__mahjongAppBootTimer\)/);
});

test("chance card panel remains visible in an enabled waiting room but draw stays locked until deal", () => {
  const helperStart = game.indexOf("function isChanceDrawPanelAvailable(room)");
  const helperEnd = game.indexOf("\nfunction renderChanceDraw()", helperStart);
  const sandbox = {};
  vm.runInNewContext(game.slice(helperStart, helperEnd), sandbox);
  assert.equal(sandbox.isChanceDrawPanelAvailable({ chance_enabled: true, half_finished: false }), true);
  assert.equal(sandbox.isChanceDrawPanelAvailable({ chance_enabled: false, half_finished: false }), false);
  assert.equal(sandbox.isChanceDrawPanelAvailable({ chance_enabled: true, half_finished: true }), false);
  const renderStart = game.indexOf("function renderChanceDraw()");
  const renderEnd = game.indexOf("\nasync function drawChanceCard", renderStart);
  const render = game.slice(renderStart, renderEnd);
  assert.match(render, /disabled=busy\|\|!isDealt\(\)/);
  assert.match(render, /対局開始後に予約できます/);
  assert.match(render, /chanceDrawRequested/);
  assert.match(render, /抽選結果は次局開始時に公開されます/);
  assert.doesNotMatch(render, /ご自身の使用設定は次局へ進むまで変更できます/);
  assert.doesNotMatch(render, /data-chance-use=/);
  assert.doesNotMatch(render, /使用選択は非公開/);
});

test("all fourteen chance card definitions remain in the application", () => {
  const start = game.indexOf("const CHANCE_CARDS = [");
  const end = game.indexOf("];", start) + 2;
  const block = game.slice(start, end);
  assert.equal((block.match(/^\s*\[/gm) || []).length, 14);
});
