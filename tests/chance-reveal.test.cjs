const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");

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

function makeHarness() {
  const timers = [];
  const overlay = {
    hidden: true,
    className: "chance-reveal",
    innerHTML: "",
    classList: {
      add(...names) { const all = new Set(overlay.className.split(/\s+/).filter(Boolean)); names.forEach(n => all.add(n)); overlay.className = [...all].join(" "); },
      remove(...names) { const all = new Set(overlay.className.split(/\s+/).filter(Boolean)); names.forEach(n => all.delete(n)); overlay.className = [...all].join(" "); },
      contains(name) { return overlay.className.split(/\s+/).includes(name); }
    }
  };
  const sandbox = {
    chanceChannel: { unsubscribe: true },
    chanceRealtimeReady: true,
    chanceRevealQueue: [],
    chanceRevealPlaying: false,
    chanceRevealTimers: [],
    chanceRevealRunId: 0,
    chanceUseRevealTimer: null,
    chanceUseRevealOverlay: {hidden:true,innerHTML:"",classList:{remove(){}}},
    shownChanceEventIds: new Set(),
    client: { removeChannel() {} },
    $: id => id === "chanceReveal" ? overlay : id === "chanceUseReveal" ? sandbox.chanceUseRevealOverlay : null,
    esc: value => String(value ?? ""),
    playPlutonSound() {},
    requestAnimationFrame: callback => callback(),
    setTimeout: (callback, delay) => {
      const timer = { callback: () => { timer.executed = true; callback(); }, delay, cleared: false, executed: false };
      timers.push(timer);
      return timer;
    },
    clearTimeout: timer => { timer.cleared = true; }
  };
  const code = [
    extractFunction("clearChanceRevealTimers"),
    extractFunction("closeChanceChannel"),
    extractFunction("showChanceReveal"),
    extractFunction("playChanceRevealQueue")
  ].join("\n");
  vm.runInNewContext(code, sandbox);
  return { sandbox, overlay, timers };
}

function finishCurrent(h) {
  const pending = h.timers.filter(t => !t.cleared && !t.executed);
  assert.equal(pending.length, 2);
  const reveal = pending.reduce((a, b) => a.delay < b.delay ? a : b);
  const finish = pending.reduce((a, b) => a.delay > b.delay ? a : b);
  reveal.callback();
  assert.equal(h.overlay.classList.contains("revealed"), true);
  finish.callback();
}


test("pluton sound synthesizes a bass drop, sharp impact, and filtered noise", () => {
  const nodes = [];
  const gain = () => ({ gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},start(){},stop(){},type:"" });
  const context = {
    currentTime: 1, sampleRate: 8000, state:"running", destination:{},
    createGain(){const n=gain();nodes.push("gain");return n;},
    createOscillator(){const n=gain();nodes.push("oscillator");return n;},
    createBuffer(channels,length){return {getChannelData(){return new Float32Array(length)}};},
    createBufferSource(){const n=gain();nodes.push("bufferSource");return n;},
    createBiquadFilter(){const n=gain();nodes.push("filter");return n;}
  };
  const sandbox={chanceAudioContext:context,chanceAudioUnlocked:true,Math};
  vm.runInNewContext(extractFunction("playPlutonSound"),sandbox);
  sandbox.playPlutonSound();
  assert.equal(nodes.filter(n=>n==="oscillator").length,2);
  assert.equal(nodes.filter(n=>n==="bufferSource").length,1);
  assert.equal(nodes.filter(n=>n==="filter").length,1);
  assert.ok(nodes.filter(n=>n==="gain").length>=3);
});

test("audio unlock is wired to the first user gesture", () => {
  assert.match(game,/document\.addEventListener\\(["']pointerdown["'],\\s*unlockChanceAudio/);
  assert.match(game,/document\.addEventListener\\(["']keydown["'],\\s*unlockChanceAudio/);
  assert.match(game,/function playPlutonSound\(\)/);
});

test("all four rare cards select the correct angel/devil and pluton states", () => {
  const cases = [
    ["超大当たり", "heaven", "pluton", "👼", 1050, 5900],
    ["大当たり", "heaven", "regular", "👼", 180, 4400],
    ["ハズレ", "hell", "regular", "😈", 180, 4400],
    ["大外れ", "hell", "pluton", "😈", 1050, 5900]
  ];
  for (const [name, side, mode, icon, revealDelay, duration] of cases) {
    const h = makeHarness();
    h.sandbox.showChanceReveal({ id: name, card_name: name, player_name: "テスト", emoji: icon, effect_text: "効果テスト" });
    assert.equal(h.overlay.hidden, false, name + " overlay should show");
    assert.ok(h.overlay.className.includes(side), name + " angel/devil class");
    assert.ok(h.overlay.className.includes(mode), name + " pluton/regular class");
    assert.ok(h.overlay.innerHTML.includes(name), name + " card title");
    assert.ok(h.overlay.innerHTML.includes("プチュン"), name + " has pluton stage element");
    assert.ok(h.overlay.innerHTML.includes("効果テスト"), name + " effect text");
    assert.ok(h.timers.some(t => t.delay === revealDelay), name + " reveal timing");
    assert.ok(h.timers.some(t => t.delay === duration), name + " duration");
    finishCurrent(h);
    assert.equal(h.overlay.hidden, true, name + " overlay should close");
    assert.equal(h.sandbox.chanceRevealPlaying, false);
  }
});

test("duplicate realtime delivery cannot replay the same card", () => {
  const h = makeHarness();
  const draw = { id: "same-event", card_name: "超大当たり" };
  h.sandbox.showChanceReveal(draw);
  h.sandbox.showChanceReveal(draw);
  assert.equal(h.sandbox.chanceRevealQueue.length, 0);
  assert.equal(h.timers.length, 2);
});

test("queued reveals play sequentially without overwriting each other", () => {
  const h = makeHarness();
  h.sandbox.showChanceReveal({ id: "first", card_name: "超大当たり" });
  h.sandbox.showChanceReveal({ id: "second", card_name: "大外れ" });
  assert.equal(h.sandbox.chanceRevealQueue.length, 1);
  finishCurrent(h);
  assert.equal(h.sandbox.chanceRevealPlaying, true);
  assert.equal(h.overlay.className.includes("hell"), true);
  assert.equal(h.timers.filter(t => !t.cleared && !t.executed).length, 2);
});

test("leaving a room cancels pending animation timers and clears the overlay", () => {
  const h = makeHarness();
  h.sandbox.showChanceReveal({ id: "leaving", card_name: "超大当たり" });
  h.sandbox.closeChanceChannel();
  assert.equal(h.overlay.hidden, true);
  assert.equal(h.sandbox.chanceRevealPlaying, false);
  assert.equal(h.sandbox.chanceRevealQueue.length, 0);
  assert.ok(h.timers.every(t => t.cleared));
  assert.equal(h.sandbox.chanceRevealTimers.length, 0);
});
