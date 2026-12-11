const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

const game = fs.readFileSync("game.js", "utf8");
const css = fs.readFileSync("style.css", "utf8");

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

function makeSoundHarness(){
  const nodes=[];
  const node=()=>({
    gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}},
    frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){},value:0},
    detune:{setValueAtTime(){}},Q:{value:0},
    connect(){},start(){},stop(){},type:""
  });
  const context={currentTime:1,sampleRate:8000,state:"running",destination:{},
    createGain(){nodes.push("gain");return node();},
    createOscillator(){nodes.push("oscillator");return node();},
    createBiquadFilter(){nodes.push("filter");return node();},
    createBuffer(_channels,length){return {getChannelData(){return new Float32Array(length);}};},
    createBufferSource(){nodes.push("bufferSource");return node();}
  };
  const sandbox={chanceAudioContext:context,chanceAudioUnlocked:true,chanceAudioOutput:ctx=>ctx.destination,
    CHANCE_CARDS:[["追い風","","中当たり"],["門前清","","小当たり"],["大荒れ","","ハズレ"]],
    queueChanceAudioUntilGesture(){},playWhenChanceAudioReady(){},Math};
  return {context,nodes,sandbox};
}

function makeHarness() {
  const timers = [];
  const overlay = {
    hidden: true,
    className: "chance-reveal",
    innerHTML: "",
    setAttribute() {},
    classList: {
      add(...names) { const all = new Set(overlay.className.split(/\s+/).filter(Boolean)); names.forEach(n => all.add(n)); overlay.className = [...all].join(" "); },
      remove(...names) { const all = new Set(overlay.className.split(/\s+/).filter(Boolean)); names.forEach(n => all.delete(n)); overlay.className = [...all].join(" "); },
      contains(name) { return overlay.className.split(/\s+/).includes(name); }
    }
  };
  const sandbox = {
    CHANCE_CARD_DISPLAY_NAMES: { "超大当たり":"独り勝ち", "大当たり":"全員福招き", "ハズレ":"貧乏くじ", "道連れ":"道連れ" },
    CHANCE_CARDS: [["超大当たり"],["大当たり"],["ハズレ"],["道連れ"]],
    chanceChannel: { unsubscribe: true },
    chanceRealtimeReady: true,
    chanceRevealQueue: [],
    chanceRevealPlaying: false,
    chanceRevealTimers: [],
    chanceRevealRunId: 0,
    chanceRevealSoundMaster: null,
    chanceAudioContext: null,
    chanceUseRevealTimer: null,
    chanceUseRevealStartTimer: null,
    gameLifecycleTimer: null,
    gameLifecycleStartTimer: null,
    chanceUseRevealOverlay: {hidden:true,innerHTML:"",setAttribute(){},classList:{remove(){}}},
    gameLifecycleRevealOverlay: {hidden:true,innerHTML:"",setAttribute(){},classList:{remove(){}}},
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
    extractFunction("chanceCardArtMarkup"),
    extractFunction("clearChanceRevealTimers"),
    extractFunction("stopChanceRevealAudio"),
    extractFunction("closeChanceChannel"),
    extractFunction("showChanceReveal"),
    extractFunction("playChanceRevealQueue")
  ].join("\n");
  vm.runInNewContext(code, sandbox);
  return { sandbox, overlay, timers };
}

function finishCurrent(h) {
  const pending = h.timers.filter(t => !t.cleared && !t.executed);
  assert.ok(pending.length === 4 || pending.length === 5);
  pending.sort((a,b)=>a.delay-b.delay);
  const start=pending[0],tease=pending[1],finish=pending[pending.length-1];
  start.callback();
  tease.callback();
  assert.equal(h.overlay.classList.contains("tease"), true);
  pending.slice(2,-1).forEach(timer=>timer.callback());
  assert.equal(h.overlay.classList.contains("revealed"), true);
  finish.callback();
}


test("pluton sound synthesizes an original pressure-drop, relay impacts, and rising fanfare", () => {
  const audio=makeSoundHarness(),sandbox=audio.sandbox;
  vm.runInNewContext(["arcadeTone","arcadeImpact","arcadeNoise","arcadeSoundReady","playPlutonSound"].map(extractFunction).join("\n"),sandbox);
  sandbox.playPlutonSound();
  assert.ok(audio.nodes.filter(n=>n==="oscillator").length>=7);
  assert.equal(audio.nodes.filter(n=>n==="bufferSource").length,4);
  assert.ok(audio.nodes.filter(n=>n==="filter").length>=7);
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
    ["超大当たり", "heaven", "pluton", "👼", 3000, 13200],
    ["大当たり", "heaven", "regular", "👼", 1120, 5700],
    ["ハズレ", "hell", "regular", "😈", 1120, 5700],
    ["道連れ", "hell", "regular", "😈", 1480, 5300]
  ];
  for (const [name, side, mode, icon, revealDelay, duration] of cases) {
    const h = makeHarness();
    h.sandbox.showChanceReveal({ id: name, card_name: name, player_name: "テスト", emoji: icon, effect_text: "効果テスト" });
    assert.equal(h.overlay.hidden, false, name + " overlay should show");
    assert.ok(h.overlay.className.includes(side), name + " angel/devil class");
    assert.ok(h.overlay.className.includes(mode), name + " pluton/regular class");
    assert.ok(h.overlay.innerHTML.includes(({超大当たり:"独り勝ち",大当たり:"全員福招き",ハズレ:"貧乏くじ",道連れ:"道連れ"})[name]), name + " display title");
    assert.ok(h.overlay.innerHTML.includes("プチュン"), name + " has pluton stage element");
    assert.ok(h.overlay.innerHTML.includes("効果テスト"), name + " effect text");
    assert.ok(h.timers.some(t => t.delay === 0), name + " synchronized start timing");
    assert.ok(h.timers.some(t => t.delay === (mode==="pluton"?560:name==="道連れ"?700:420)), name + " anticipation timing");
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
  assert.equal(h.timers.length, 5);
});

test("queued reveals play sequentially without overwriting each other", () => {
  const h = makeHarness();
  h.sandbox.showChanceReveal({ id: "first", card_name: "超大当たり" });
  h.sandbox.showChanceReveal({ id: "second", card_name: "道連れ" });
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


test("each jackpot and miss outcome has a distinct arcade sound sequence", () => {
  const signatures={};
  for(const name of ["超大当たり","大当たり","ハズレ","道連れ","追い風","門前清","大荒れ"]){
    const audio=makeSoundHarness(),sandbox=audio.sandbox;
    vm.runInNewContext(["arcadeTone","arcadeImpact","arcadeNoise","arcadeSoundReady","playChanceOutcomeSound"].map(extractFunction).join("\n"),sandbox);
    sandbox.playChanceOutcomeSound(name);
    signatures[name]=audio.nodes.filter(n=>n==="oscillator").length+":"+audio.nodes.filter(n=>n==="bufferSource").length;
    assert.ok(audio.nodes.includes("oscillator"),name+" must produce sound");
  }
  assert.notEqual(signatures["超大当たり"],signatures["大当たり"]);
  assert.notEqual(signatures["ハズレ"],signatures["道連れ"]);
  assert.notEqual(signatures["追い風"],signatures["門前清"]);
  assert.notEqual(signatures["大荒れ"],signatures["超大当たり"]);
});

test("game start and finish sounds are distinct and generated with Web Audio", () => {
  const signatures=[];
  for(const type of ["game_started","game_finished"]){
    const audio=makeSoundHarness(),sandbox=audio.sandbox;
    vm.runInNewContext(["arcadeTone","arcadeImpact","arcadeNoise","arcadeSoundReady","playGameLifecycleSound"].map(extractFunction).join("\n"),sandbox);
    sandbox.playGameLifecycleSound(type);
    signatures.push(audio.nodes.filter(n=>n==="oscillator").length+":"+audio.nodes.filter(n=>n==="bufferSource").length);
  }
  assert.notEqual(signatures[0],signatures[1]);
});

test("game lifecycle announcements show correct round, players and completion copy", () => {
  const makeOverlay=()=>({
    hidden:true,className:"game-lifecycle-reveal",innerHTML:"",setAttribute(){},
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
  const sandbox = { CHANCE_CARD_DISPLAY_NAMES: { "超大当たり":"独り勝ち", "大当たり":"全員福招き", "ハズレ":"貧乏くじ", "道連れ":"道連れ" }, CHANCE_CARDS: [["超大当たり"],["大当たり"],["ハズレ"],["道連れ"]], esc: value => String(value ?? "") };
  vm.runInNewContext(extractFunction("chanceCardDisplayName") + "\n" + extractFunction("chanceCardArtMarkup") + "\n" + extractFunction("chanceCardMarkup"), sandbox);
  const expected = {
    "超大当たり": "独り勝ち",
    "大当たり": "全員福招き",
    "ハズレ": "貧乏くじ",
    "道連れ": "道連れ"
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
    ["道連れ", "引いた本人−8,000点／他プレイヤーも各−4,000点！"]
  ];
  for (const [stableName, effect] of expected) {
    assert.ok(game.includes('["' + stableName + '","' + effect + '"'), stableName + " score effect remains unchanged");
  }
});

test("simultaneous fixed-point cards are summed correctly for every player", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"道連れ":{self:-8000,others:-4000}},CHANCE_WIN_MULTIPLIERS:{"追い風":1.5,"倍プッシュ":2},CHANCE_GLOBAL_WIN_MULTIPLIERS:{"全員祝福":1.5,"大荒れ":1.5}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const roster = [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"},{id:"c",display_name:"西家"}];
  const cards = [
    {player_id:"a",player_name:"東家",card_name:"超大当たり"},
    {player_id:"b",player_name:"南家",card_name:"道連れ"}
  ];
  const result = sandbox.calculateChanceUseImpact(cards, roster);
  assert.deepEqual(Array.from(result.players, p => [p.player_id,p.player_name,p.delta]), [
    ["a","東家",4000],["b","南家",-11000],["c","西家",-7000]
  ]);
  assert.equal(result.players.length, 3);
});

test("single card totals include all opponents and players without a card", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"道連れ":{self:-8000,others:-4000}},CHANCE_WIN_MULTIPLIERS:{"追い風":1.5,"倍プッシュ":2},CHANCE_GLOBAL_WIN_MULTIPLIERS:{"全員祝福":1.5,"大荒れ":1.5}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const result = sandbox.calculateChanceUseImpact(
    [{player_id:"a",player_name:"東家",card_name:"大当たり"}],
    [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"},{id:"c",display_name:"西家"}]
  );
  assert.deepEqual(Array.from(result.players, p => p.delta), [5000,2000,2000]);
});

test("win multiplier cards are included in the combined effect calculation", () => {
  const sandbox = {CHANCE_POINT_EFFECTS:{"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"道連れ":{self:-8000,others:-4000}},CHANCE_WIN_MULTIPLIERS:{"追い風":1.5,"倍プッシュ":2},CHANCE_GLOBAL_WIN_MULTIPLIERS:{"全員祝福":1.5,"大荒れ":1.5}};
  vm.runInNewContext(extractFunction("calculateChanceUseImpact"), sandbox);
  const result = sandbox.calculateChanceUseImpact(
    [{player_id:"a",player_name:"東家",card_name:"追い風",effect_text:"次の和了点数が1.5倍！"}],
    [{id:"a",display_name:"東家"},{id:"b",display_name:"南家"}]
  );
  assert.deepEqual(Array.from(result.players, p => p.delta), [0,0]);
  assert.equal(result.players[0].winMultiplier,1.5);
  assert.deepEqual(Array.from(result.players[0].conditionalBonuses), []);
});

test("iOS gesture unlock calls resume synchronously and starts a source immediately", () => {
  assert.ok(game.includes("oscillator.start();oscillator.stop(ctx.currentTime+0.012)"));
  assert.ok(game.includes("const resumeResult=ctx.resume()"));
  assert.ok(game.includes('document.addEventListener("pointerdown",unlockChanceAudio'));
  assert.ok(game.includes('document.addEventListener("touchstart",unlockChanceAudio'));
  assert.ok(game.includes('document.addEventListener("keydown",unlockChanceAudio'));
});

test("audio cues are retained while iOS Safari/PWA rebuilds an interrupted context", () => {
  assert.ok(game.includes("function queueChanceAudioUntilGesture(callback)"));
  assert.ok(game.includes("chanceAudioPending.push(callback)"));
  assert.ok(game.includes("function discardChanceAudioContext()"));
  assert.ok(game.includes('ctx.state==="interrupted"'));
  assert.ok(game.includes("Promise.race([resume.then"));
  assert.ok(game.includes('window.addEventListener("pagehide",handleChanceAudioPageHide)'));
  assert.ok(game.includes('window.addEventListener("pageshow",handleChanceAudioPageShow)'));
});

test("ultra jackpot plays the seven-flash cue before revealing its card",()=>{
  const reveal=game.slice(game.indexOf("function playChanceRevealQueue()"),game.indexOf("function isChanceDrawPanelAvailable"));
  assert.ok(reveal.includes('const pluton=name==="超大当たり";'));
  assert.ok(reveal.includes("const sevenFlashDelay=startDelay+2350;"));
  assert.ok(reveal.includes("pluton?3000:grade==="));
  assert.ok(reveal.indexOf("playChanceOutcomeSound(name);")<reveal.indexOf("overlay.classList.add(\"revealed\")"));
  assert.ok(reveal.includes("if(!pluton)playChanceOutcomeSound(name);"));
  assert.ok(!reveal.includes("const pluton=legendary;"));
});

test("ultra jackpot has a ten-second original fanfare and tap-to-skip audio cutoff",()=>{
  const fn=game.slice(game.indexOf("function playChanceOutcomeSound"),game.indexOf("function playGameLifecycleSound"));
  const sound=fn.slice(fn.indexOf('if(cardName==="超大当たり"){'),fn.indexOf('}else if(cardName==="大当たり"){'));
  assert.ok(sound.includes("chanceRevealSoundMaster=master;"));
  assert.ok(sound.includes("now+10.55"));
  assert.ok(sound.includes("for(let i=0;i<38;i++)"));
  assert.ok(sound.includes("const climb="));
  assert.ok(game.includes("function stopChanceRevealAudio()"));
  assert.ok(game.includes("stopChanceRevealAudio();"));
  assert.ok(game.includes("pluton?13200:"));
  assert.ok(game.includes("gain.setTargetAtTime(.0001,now,.025)"));
});

test("all full-screen announcements are dismissible and cancel their timers",()=>{
  assert.ok(game.includes("function dismissChanceReveal()"));
  assert.ok(game.includes("function dismissChanceUseReveal()"));
  assert.ok(game.includes("function dismissGameLifecycleReveal()"));
  assert.ok(game.includes("overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissChanceReveal();}"));
  assert.ok(game.includes("overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissChanceUseReveal();}"));
  assert.ok(game.includes("overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissGameLifecycleReveal();}"));
  assert.ok(game.includes("chanceRevealTimers.forEach(timer=>clearTimeout(timer))"));
  assert.ok(css.includes("pointer-events:auto"));
});


test("all fourteen chance cards render their dedicated original artwork", () => {
  const art = fs.readFileSync("assets/chance-art.svg", "utf8");
  assert.equal((art.match(/<symbol id="art-/g) || []).length, 14);
  for (let i = 1; i <= 14; i++) {
    assert.ok(art.includes('id="art-' + String(i).padStart(2, "0") + '"'));
  }
  assert.ok(game.includes('function chanceCardArtMarkup(cardName)'));
  assert.ok(game.includes('${chanceCardArtMarkup(name)}'));
  assert.ok(game.includes('${chanceCardArtMarkup(name)}<strong class="chance-card-name"'));
  assert.ok(game.includes('assets/chance-art.svg?v=20261212-doujiri-card-art#${symbol}'));
  assert.ok((art.match(/<path d="M61 75Q90 54 119 75/g) || []).length >= 10);
  assert.ok(art.includes("chainMetal") && art.includes("Q40 130 51 147"));
  assert.ok(art.includes('fill="#ffd7b7"') && art.includes('stroke-width="5"'));
});


test("the former 大外れ card is now 道連れ with a paired-fall illustration", () => {
  assert.ok(game.includes('["道連れ","引いた本人−8,000点／他プレイヤーも各−4,000点！"'));
  assert.ok(game.includes('"道連れ":"道連れ"') || game.includes("function chanceCardDisplayName"));
  assert.ok(!game.includes('"大外れ"'));
  const art=fs.readFileSync("assets/chance-art.svg","utf8");
  const start=art.indexOf('<symbol id="art-14"');
  const end=art.indexOf('</symbol>',start);
  const finalArt=art.slice(start,end);
  assert.ok((finalArt.match(/<g transform="rotate/g)||[]).length>=2);
  assert.ok(finalArt.includes("chainMetal"));
  assert.ok(finalArt.includes("Q40 130 51 147"));
});
