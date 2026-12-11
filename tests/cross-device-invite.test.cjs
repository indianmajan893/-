const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
// Exercise the exact URL helpers used by the deployed client.

function extractFunction(name) {
  const start = game.indexOf("function " + name + "(");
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

const sandbox = { URL, URLSearchParams };
vm.runInNewContext(
  [extractFunction("readInviteRoomCode"), extractFunction("roomInviteUrl")].join("\n"),
  sandbox
);

test("valid six-digit room code is read from a shared invitation URL", () => {
  assert.equal(sandbox.readInviteRoomCode("?room=042817"), "042817");
});

test("invalid or missing room codes are ignored", () => {
  assert.equal(sandbox.readInviteRoomCode(""), "");
  assert.equal(sandbox.readInviteRoomCode("?room=12345"), "");
  assert.equal(sandbox.readInviteRoomCode("?room=12ab56"), "");
});

test("invitation URL preserves the deployed path and adds the room code", () => {
  const result = sandbox.roomInviteUrl(
    { href: "https://indianmajan893.github.io/-/" },
    "042817"
  );
  const parsed = new URL(result);
  assert.equal(parsed.origin, "https://indianmajan893.github.io");
  assert.equal(parsed.pathname, "/-/");
  assert.equal(parsed.searchParams.get("room"), "042817");
});
