const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

function extractFunction(name) {
  let start = game.indexOf("async function " + name + "(");
  if (start < 0) start = game.indexOf("function " + name + "(");
  assert.notEqual(start, -1, "missing function " + name);
  const brace = game.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < game.length; i++) {
    if (game[i] === "{") depth++;
    if (game[i] === "}" && --depth === 0) return game.slice(start, i + 1);
  }
  throw new Error("unterminated function " + name);
}

test("speaker-only sound toggle is saved per device without volume or preview controls", () => {
  assert.ok(html.includes('id="audioToggleButton"'));
  assert.ok(html.includes('class="audio-icon audio-icon-on"'));
  assert.ok(html.includes('class="audio-icon audio-icon-off"'));
  assert.ok(!/chanceAudioVolume|chanceAudioMuted|chanceAudioTest/.test(html));
  assert.ok(!/試聴室|音声テスト/.test(html));
  assert.ok(game.includes('localStorage.setItem("indianMahjongAudioSettings"'));
  assert.ok(game.includes("chanceAudioMuted?0:chanceAudioVolume"));
  assert.ok(game.includes("chanceAudioMuted=!chanceAudioMuted;saveChanceAudioSettings();"));
  assert.ok(game.includes('button.setAttribute("aria-pressed",String(chanceAudioMuted))'));
});

test("all chance-card and lifecycle sounds pass through the local master gain", () => {
  const directDestinations = [...game.matchAll(/\.connect\(ctx\.destination\)/g)];
  assert.equal(directDestinations.length, 1, "only the master gain may connect directly to destination");
  assert.match(game, /function chanceAudioOutput\(ctx\)/);
  assert.match(game, /master\.connect\(out\)/);
  assert.match(game, /gain\.connect\(out\)/);
  assert.match(game, /chanceAudioOutput\(ctx\)/);
});

test("master gain applies saved volume and mute through a peak limiter", () => {
  const calls = [];
  const destination = { name: "destination" };
  const limiter = {threshold:{value:0},knee:{value:0},ratio:{value:0},attack:{value:0},release:{value:0},connect:node=>calls.push(["limiter-connect",node])};
  const gainNode = {
    context: null,
    gain: { setTargetAtTime: (...args) => calls.push(args) },
    connect: node => calls.push(["gain-connect", node])
  };
  const ctx = { currentTime: 3, destination, createGain: () => gainNode, createDynamicsCompressor: () => limiter };
  gainNode.context = ctx;
  const sandbox = { chanceAudioMasterGain: null, chanceAudioVolume: 0.35, chanceAudioMuted: false };
  vm.runInNewContext(extractFunction("chanceAudioOutput"), sandbox);
  const output = sandbox.chanceAudioOutput(ctx);
  assert.equal(output, gainNode);
  assert.deepEqual(calls[0], ["gain-connect", limiter]);
  assert.deepEqual(calls[1], ["limiter-connect", destination]);
  assert.equal(calls[2][0], 0.35);
  assert.equal(limiter.ratio.value, 10);
  sandbox.chanceAudioMuted = true;
  sandbox.chanceAudioOutput(ctx);
  assert.equal(calls[3][0], 0);
});

test("shared event cue targets the same timestamp and clamps late arrivals", () => {
  const sandbox = { Date: { parse: Date.parse, now: () => 10000, }, Math };
  vm.runInNewContext(extractFunction("sharedEventStartDelay"), sandbox);
  assert.equal(sandbox.sharedEventStartDelay(new Date(10000 - 200).toISOString()), 700);
  assert.equal(sandbox.sharedEventStartDelay(new Date(10000 - 1500).toISOString()), 0);
  assert.equal(sandbox.sharedEventStartDelay(new Date(10000 + 10000).toISOString()), 1800);
  assert.equal(sandbox.sharedEventStartDelay("invalid"), 0);
});

test("recent missed activation and lifecycle events are replayed after reconnect", () => {
  assert.match(game, /const replayWindowMs=120000/);
  assert.match(game, /showChanceUseReveal\(x\.payload,chanceActivationKey\(x\.payload,x\.half_no\),x\.created_at\)/);
  assert.match(game, /showGameLifecycleReveal\(x\)/);
});

test("iOS Safari and installed PWA recover audio after interruption or frozen clock", () => {
  assert.match(game, /chanceAudioContext\.state==="interrupted"/);
  assert.match(game, /function discardChanceAudioContext\(\)/);
  assert.match(game, /function handleChanceAudioPageHide\(\)/);
  assert.match(game, /function handleChanceAudioPageShow\(\)/);
  assert.match(game, /ctx\.currentTime<=clockBefore\+\.015/);
  assert.match(game, /window\.addEventListener\("pagehide",handleChanceAudioPageHide\)/);
  assert.match(game, /window\.addEventListener\("pageshow",handleChanceAudioPageShow\)/);
  assert.match(game, /document\.addEventListener\("touchstart",unlockChanceAudio/);
});

test("iOS resume hangs are bounded and retried from a fresh user gesture", () => {
  assert.match(game, /Promise\.race\(\[resume\.then/);
  assert.match(game, /setTimeout\(\(\)=>resolve\(false\),1400\)/);
  assert.match(game, /Date\.now\(\)-chanceAudioResumeStartedAt>1200/);
  assert.match(game, /chanceAudioStateListener=null/);
});


test("room dissolve and leave controls are wired to their handlers", () => {
  assert.match(game, /\$\("dissolveButton"\)\.addEventListener\("click",dissolveRoom\)/);
  assert.match(game, /\$\("leaveButton"\)\.addEventListener\("click",leaveRoom\)/);
  assert.match(game, /rpcWithAuth\("dissolve_game_room",\{p_code:code\}\)/);
  assert.match(game, /if\(busy\|\|!currentCode\|\|!isHost\(\)\)return/);
});

test("chance-card and game lifecycle sounds use the rebuilt arcade sound engine", () => {
  for (const name of ["arcadeTone","arcadeImpact","arcadeNoise","arcadeSoundReady"]) {
    assert.ok(game.includes("function " + name + "("), "missing function " + name);
  }
  for (const name of ["playChanceAnticipationSound","playPlutonSound","playChanceActivationSound","playChanceOutcomeSound","playGameLifecycleSound"]) {
    assert.ok(game.includes("function " + name + "("), "missing function " + name);
  }
  for (const name of ["超大当たり","大当たり","ハズレ","大外れ"]) {
    assert.ok(game.includes('cardName==="' + name + '"'));
  }
  assert.match(game, /tier==="大当たり枠"/);
  assert.match(game, /eventType==="game_started"/);
});

test("the chance-card panel does not advertise sound-effect features", () => {
  assert.doesNotMatch(html, /効果音付き/);
  assert.doesNotMatch(html, /音声を有効にするため/);
});

test("host room dissolve calls the server RPC and exits locally only after success", async () => {
  const calls=[];
  const button={disabled:false};
  const sandbox={
    busy:false,currentCode:"123456",
    isHost:()=>true,confirm:()=>true,
    rpcWithAuth:async(name,args)=>{calls.push([name,args]);return {error:null};},
    leaveLocal:message=>calls.push(["leaveLocal",message]),
    $:id=>id==="dissolveButton"?button:null,
    console
  };
  vm.runInNewContext(extractFunction("dissolveRoom"),sandbox);
  await sandbox.dissolveRoom();
  assert.equal(JSON.stringify(calls),JSON.stringify([
    ["dissolve_game_room",{p_code:"123456"}],
    ["leaveLocal","ルームを解散しました"]
  ]));
  assert.equal(button.disabled,false);
});
