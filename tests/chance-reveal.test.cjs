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
    CHANCE_CARD_DISPLAY_NAMES: { "超大当たり":"独り勝ち", "大当たり":"全員福招き", "ハズレ":"貧乏くじ", "大外れ":"共倒れ" },
    chanceChannel: { unsubscribe: true },
    chanceRealtimeReady: true,
    chanceRevealQueue: [],
    chanceRevealPlaying: false,
    chanceRevealTimers: [],
    chanceRevealRunId: 0,
    chanceUseRevealTimer: null,
    chanceUseRevealStartTimer: null,
    gameLifecycleTimer: null,
    gameLifecycleStartTimer: null,
    chanceUseRevealOverlay: {hidden:true,innerHTML:"",classList:{remove(){}}},
    gameLifecycleRevealOverlay: {hidden:true,innerHTML:"",classList:{remove(){}}},
    shownChanceEventIds: new Set(),
    shownGameLifecycleEventIds: new Set(),
    client: { removeChannel() {} },
    $: id => id === "chanceReveal" ? overlay : id === "chanceUseReveal" ? sandbox.chanceUseRevealOverlay : id === "gameLifecycleReveal" ? sandbox.gameLifecycleRevealOverlay : null,
    esc: value => String(value ?? ""),
    playPlutonSound() {},
    playChanceAnticipationSound() {},
    playChanceOutcomeSound() {},
    chanceAudioOutput: ctx => ctx.destination,
    sharedEventStartDelay: () => 0,
    requestAnimationFrame: callback => callback(),
    setTimeout: (callback, delay) => {
      const timer = { callback: () => { timer.executed = true; callback(); }, delay, cleared: false, executed: false };
      timers.push(timer);
      return timer;
    },
    clearTimeout: timer => { timer.cleared = true; }
  };
  const code = [
    extractFunction("chanceCardDisplayName"),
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
  assert.equal(pending.length, 4);
  pending.sort((a,b)=>a.delay-b.delay);
  const [start,tease,reveal,finish]=pending;
  start.callback();
  tease.callback();
  assert.equal(h.overlay.classList.contains("tease"), true);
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
  const sandbox={chanceAudioContext:context,chanceAudioUnlocked:true,chanceAudioOutput:ctx=>ctx.destination,Math};
  vm.runInNewContext(extractFunction("playPlutonSound"),sandbox);
  sandbox.playPlutonSound();
  assert.equal(nodes.filter(n=>n==="oscillator").length,4); // bass, impact, suction, and rising electronic sweep
  assert.equal(nodes.filter(n=>n==="bufferSource").length,1);
  assert.equal(nodes.filter(n=>n==="filter").length,1);
  assert.ok(nodes.filter(n=>n==="gain").length>=3);
});

test("audio unlock is wired to first iOS gestures and lifecycle recovery", () => {
  assert.ok(game.includes('document.addEventListener("pointerdown",unlockChanceAudio'));
  assert.ok(game.includes('document.addEventListener("touchstart",unlockChanceAudio'));
  assert.ok(game.includes('document.addEventListener("keydown",unlockChanceAudio'));
  assert.ok(game.includes("oscillator.start();oscillator.stop(ctx.currentTime+0.012)"));
  assert.ok(game.includes("function resumeChanceAudio()"));
  assert.ok(game.includes("function playWhenChanceAudioReady(callback)"));
  assert.ok(game.includes("chanceAudioResumeStartedAt=Date.now()"));
  assert.ok(game.includes("Date.now()-chanceAudioResumeStartedAt<1200"));
  assert.ok(game.includes('document.addEventListener("visibilitychange"'));
  assert.ok(game.includes('window.addEventListener("pageshow"'));
});

test("all four rare cards select the correct angel/devil and pluton states", () => {
  const cases = [
    ["超大当たり", "heaven", "pluton", "👼", 1680, 6500],
    ["大当たり", "heaven", "regular", "👼", 1120, 5700],
    ["ハズレ", "hell", "regular", "😈", 1120, 5700],
    ["大外れ", "hell", "pluton", "😈", 1680, 6500]
  ];
  for (const [name, side, mode, icon, revealDelay, duration] of cases) {
    const h = makeHarness();
    h.sandbox.showChanceReveal({ id: name, card_name: name, player_name: "テスト", emoji: icon, effect_text: "効果テスト" });
    assert.equal(h.overlay.hidden, false, name + " overlay should show");
    assert.ok(h.overlay.className.includes(side), name + " angel/devil class");
    assert.ok(h.overlay.className.includes(mode), name + " pluton/regular class");
    assert.ok(h.overlay.innerHTML.includes(({超大当たり:"独り勝ち",大当たり:"全員福招き",ハズレ:"貧乏くじ",大外れ:"共倒れ"})[name]), name + " display title");
    assert.ok(h.overlay.innerHTML.includes("プチュン"), name + " has pluton stage element");
    assert.ok(h.overlay.innerHTML.includes("効果テスト"), name + " effect text");
    assert.ok(h.timers.some(t => t.delay === 0), name + " synchronized start timing");
    assert.ok(h.timers.some(t => t.delay === (mode==="pluton"?620:420)), name + " anticipation timing");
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
  assert.equal(h.timers.length, 4);
});

test("queued reveals play sequentially without overwriting each other", () => {
  const h = makeHarness();
  h.sandbox.showChanceReveal({ id: "first", card_name: "超大当たり" });
  h.sandbox.showChanceReveal({ id: "second", card_name: "大外れ" });
  assert.equal(h.sandbox.chanceRevealQueue.length, 1);
  finishCurrent(h);
  assert.equal(h.sandbox.chanceRevealPlaying, true);
  assert.equal(h.overlay.className.includes("hell"), true);
  assert.equal(h.timers.filter(t => !t.cleared && !t.executed).length, 4);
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


test("each jackpot and miss outcome has its own pachinko-style sound sequence", () => {
  const makeAudio=()=> {
    const nodes=[];
    const node=()=>({
      gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
      frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},detune:{setValueAtTime(){}},
      connect(){},start(){},stop(){},type:""
    });
    const context={currentTime:1,state:"running",destination:{},
      sampleRate:1000,
      createGain(){nodes.push("gain");return node();},
      createOscillator(){nodes.push("oscillator");return node();},
      createBiquadFilter(){nodes.push("filter");return node();},
      createBuffer(_channels,length){return {getChannelData(){return new Float32Array(length);}};},
      createBufferSource(){nodes.push("bufferSource");return node();}
    };
    return {context,nodes};
  };
  const expected={"超大当たり":9,"大当たり":9,"ハズレ":7,"大外れ":5};
  for(const [name,count] of Object.entries(expected)){
    const audio=makeAudio();
    const sandbox={chanceAudioContext:audio.context,chanceAudioUnlocked:true,chanceAudioOutput:ctx=>ctx.destination};
    vm.runInNewContext(extractFunction("playChanceOutcomeSound"),sandbox);
    sandbox.playChanceOutcomeSound(name);
    assert.equal(audio.nodes.filter(n=>n==="oscillator").length,count,name+" unique sound sequence");
  }
});

test("game start and finish sounds are distinct and generated with Web Audio", () => {
  const makeAudio=()=> {
    const nodes=[];
    const node=()=>({
      gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
      frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
      connect(){},start(){},stop(){},type:""
    });
    return {nodes,context:{currentTime:1,state:"running",destination:{},
      createGain(){nodes.push("gain");return node();},
      createOscillator(){nodes.push("oscillator");return node();}
    }};
  };
  for(const type of ["game_started","game_finished"]){
    const audio=makeAudio(),sandbox={chanceAudioContext:audio.context,chanceAudioUnlocked:true,chanceAudioOutput:ctx=>ctx.destination};
    vm.runInNewContext(extractFunction("playGameLifecycleSound"),sandbox);
    sandbox.playGameLifecycleSound(type);
    assert.equal(audio.nodes.filter(n=>n==="oscillator").length,6,type);
  }
});

test("game lifecycle announcements show correct round, players and completion copy", () => {
  const makeOverlay=()=>({
    hidden:true,className:"game-lifecycle-reveal",innerHTML:"",
    classList:{add(name){overlay.className+=" "+name;},remove(name){overlay.className=overlay.className.replace(name,"");}}
  });
  const overlay=makeOverlay(),timers=[];
  const sandbox={
    shownGameLifecycleEventIds:new Set(),gameLifecycleTimer:null,gameLifecycleStartTimer:null,
    chanceDraws:[],chanceUsedPlayerIds:new Set(),sharedEventStartDelay:()=>0,
    $:id=>id==="gameLifecycleReveal"?overlay:null,
    esc:v=>String(v),
    requestAnimationFrame:fn=>fn(),
    playGameLifecycleSound:type=>{sandbox.lastSound=type;},
    setTimeout:(fn,delay)=>{const t={fn,delay};timers.push(t);return t;},
    clearTimeout(){},
  };
  vm.runInNewContext(extractFunction("showGameLifecycleReveal"),sandbox);
  sandbox.showGameLifecycleReveal({id:"start-1",event_type:"game_started",payload:{wind:"東",hand_no:1,players:[{display_name:"東家"},{display_name:"南家"}]}});
  assert.equal(overlay.hidden,false);
  assert.ok(overlay.className.includes("is-start"));
  assert.ok(overlay.innerHTML.includes("ゲームスタート！"));
  assert.ok(overlay.innerHTML.includes("東1局"));
  assert.ok(overlay.innerHTML.includes("東家 ・ 南家"));
  assert.equal(timers[0].delay,0);
  assert.equal(timers[1].delay,5200);
  timers[0].fn();
  assert.equal(sandbox.lastSound,"game_started");
  sandbox.showGameLifecycleReveal({id:"end-1",event_type:"game_finished",payload:{wind:"南",hand_no:4}});
  assert.ok(overlay.className.includes("is-finish"));
  assert.ok(overlay.innerHTML.includes("ゲーム終了！"));
  assert.ok(overlay.innerHTML.includes("最終局：南4局"));
  assert.equal(timers[2].delay,0);
  assert.equal(timers[3].delay,6200);
  timers[2].fn();
  assert.equal(sandbox.lastSound,"game_finished");
  assert.ok(overlay.innerHTML.includes("チャンスカード抽選"));
  sandbox.showGameLifecycleReveal({id:"end-1",event_type:"game_finished",payload:{wind:"南",hand_no:4}});
  assert.equal(timers.length,4,"duplicate event must not replay");
});


test("room reconnect clears stale overlays before replaying current lifecycle events", () => {
  const enter=game.slice(game.indexOf("async function enterRoom("),game.indexOf("async function refreshRoom("));
  const subscribe=game.slice(game.indexOf("function subscribeChanceChannel("),game.indexOf("function showChanceReveal("));
  assert.ok(enter.indexOf("closeChanceChannel();")<enter.indexOf("await refreshRoom();"));
  assert.ok(enter.indexOf("await refreshRoom();")<enter.indexOf("subscribeChanceChannel();"));
  assert.ok(!subscribe.includes("closeChanceChannel();"));
  assert.ok(game.includes('showGameLifecycleReveal(x)'));
});


test("game lifecycle events are replayed from room history and delivered over realtime", () => {
  const refresh=extractFunction("refreshRoom");
  const subscribe=extractFunction("subscribeChanceChannel");
  assert.ok(refresh.includes('"game_started","game_finished"'));
  assert.ok(refresh.includes('x.event_type==="game_started"'));
  assert.ok(refresh.includes('x.event_type==="game_finished"'));
  assert.ok(subscribe.includes('row.event_type==="game_started"||row.event_type==="game_finished"'));
  assert.ok(subscribe.includes("showGameLifecycleReveal(row)"));
  assert.ok(game.includes('table:"game_events"'));
});

test("rare card labels are renamed without changing stable card identifiers", () => {
  const sandbox = { CHANCE_CARD_DISPLAY_NAMES: { "超大当たり":"独り勝ち", "大当たり":"全員福招き", "ハズレ":"貧乏くじ", "大外れ":"共倒れ" }, esc: value => String(value ?? "") };
  vm.runInNewContext(extractFunction("chanceCardDisplayName") + "\n" + extractFunction("chanceCardMarkup"), sandbox);
  const expected = {
    "超大当たり": "独り勝ち",
    "大当たり": "全員福招き",
    "ハズレ": "貧乏くじ",
    "大外れ": "共倒れ"
  };
  for (const [stableName, displayName] of Object.entries(expected)) {
    assert.equal(sandbox.chanceCardDisplayName(stableName), displayName);
    const markup = sandbox.chanceCardMarkup([stableName, "効果説明", "レア", "🎴", "効果"], "chance", true);
    assert.ok(markup.includes('data-chance="' + stableName + '"'), "preserve stable settings key " + stableName);
    assert.ok(markup.includes('class="chance-card-name">' + displayName), "show renamed label " + displayName);
  }
  assert.equal(sandbox.chanceCardDisplayName("追い風"), "追い風");
});

test("renamed rare-card descriptions retain the exact point effects", () => {
  const expected = [
    ["超大当たり", "引いた本人＋8,000点／他プレイヤーは各−3,000点！"],
    ["大当たり", "引いた本人＋5,000点／他プレイヤーは各＋2,000点！"],
    ["ハズレ", "引いた本人−4,000点／他プレイヤーは各＋2,000点！"],
    ["大外れ", "引いた本人−8,000点／他プレイヤーも各−4,000点！"]
  ];
  for (const [stableName, effect] of expected) {
    assert.ok(game.includes('["' + stableName + '","' + effect + '"'), stableName + " score effect remains unchanged");
  }
});

test("simultaneous fixed-point cards are summed correctly for every player", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"大外れ":{self:-8000,others:-4000}}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const roster = [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"},{id:"c",display_name:"西家"}];
  const cards = [
    {player_id:"a",player_name:"東家",card_name:"超大当たり"},
    {player_id:"b",player_name:"南家",card_name:"大外れ"}
  ];
  const result = sandbox.calculateChanceUseImpact(cards, roster);
  assert.deepEqual(Array.from(result.players, p => [p.player_id,p.player_name,p.delta]), [
    ["a","東家",4000],["b","南家",-11000],["c","西家",-7000]
  ]);
  assert.deepEqual(Array.from(result.conditionalCards), []);
});

test("single card totals include all opponents and players without a card", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"大外れ":{self:-8000,others:-4000}}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const result = sandbox.calculateChanceUseImpact(
    [{player_id:"a",player_name:"東家",card_name:"大当たり"}],
    [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"},{id:"c",display_name:"西家"}]
  );
  assert.deepEqual(Array.from(result.players, p => p.delta), [5000,2000,2000]);
});

test("non-fixed conditional cards are listed separately, not guessed as points", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"大外れ":{self:-8000,others:-4000}}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const result = sandbox.calculateChanceUseImpact(
    [{player_id:"a",player_name:"東家",card_name:"追い風",effect_text:"次の和了点数が1.5倍！"}],
    [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"}]
  );
  assert.deepEqual(Array.from(result.players, p => p.delta), [0,0]);
  assert.equal(result.conditionalCards[0].card_name,"追い風");
  assert.equal(result.conditionalCards[0].effect_text,"次の和了点数が1.5倍！");
});

test("iOS-style first gesture starts a silent source synchronously and resumes audio", async () => {
  let started = 0, resumed = 0;
  const ctx = {
    state:"suspended",currentTime:0,destination:{},
    createOscillator(){return {connect(){},start(){started++;},stop(){}};},
    createGain(){return {gain:{value:1},connect(){}};},
    addEventListener(){},
    resume(){resumed++;this.state="running";return Promise.resolve();}
  };
  const sandbox = {
    window:{AudioContext:class {constructor(){return ctx;}}},
    chanceAudioContext:null,chanceAudioUnlocked:false,chanceAudioMasterGain:null,
    chanceAudioResumePromise:null,chanceAudioResumeStartedAt:0,chanceAudioResumeAttempt:0,chanceAudioPending:[],chanceAudioStateListener:null,chanceAudioAwaitingGesture:false,setTimeout
  };
  vm.runInNewContext([
    extractFunction("flushChanceAudioQueue"),
    extractFunction("resumeChanceAudio"),
    extractFunction("unlockChanceAudio")
  ].join("\n"),sandbox);
  assert.equal(sandbox.unlockChanceAudio(),true);
  assert.equal(started,1,"source node must start synchronously inside the gesture");
  assert.equal(resumed,1,"resume must be requested from the gesture");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sandbox.chanceAudioUnlocked,true);
});

test("sound cues queue and play after Safari resumes a suspended AudioContext", async () => {
  const played=[];
  const ctx={state:"suspended",resume(){this.state="running";return Promise.resolve();}};
  const sandbox={
    chanceAudioContext:ctx,chanceAudioUnlocked:true,chanceAudioResumePromise:null,chanceAudioResumeStartedAt:0,chanceAudioResumeAttempt:0,
    chanceAudioPending:[],chanceAudioMasterGain:null,chanceAudioStateListener:null,chanceAudioAwaitingGesture:false,setTimeout
  };
  vm.runInNewContext([
    extractFunction("flushChanceAudioQueue"),
    extractFunction("resumeChanceAudio"),
    extractFunction("playWhenChanceAudioReady")
  ].join("\n"),sandbox);
  assert.equal(sandbox.playWhenChanceAudioReady(()=>played.push("cue")),false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(played,["cue"]);
});
