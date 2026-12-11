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
