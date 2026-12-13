"use strict";

const SUPABASE_URL = "https://uczpjqyibjhirediwlqz.supabase.co";
const SUPABASE_KEY = "sb_publishable_ypa8IWvTNI2u6ALhCZ-L5A_jvwm1Uzt";
const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = id => document.getElementById(id);
const CARD_DEFAULTS = {
  "リーチ":2,"役牌":2,"ヤミテン":2,"副露":2,"ピンフ":1,"タンヤオ":1,
  "奇数飜":1,"偶数飜":1,"ツモ":1,"ロン":1,"跳満":1,"倍満":1
};
const CARD_NAMES = Object.keys(CARD_DEFAULTS);
const CHANCE_CARDS = [
  ["追い風","次の和了点数が1.5倍！","中当たり","🌬️","1.5倍"],
  ["倍プッシュ","次の和了点数が2倍！","大当たり","💰","2倍"],
  ["祝儀袋","次の和了に＋2,000点！","小当たり","🎁","+2,000点"],
  ["下剋上","最下位なら＋6,000点、それ以外は＋3,000点！","大当たり","⚔️","+3,000〜6,000点"],
  ["親の威光","親の和了点数が2倍！","中当たり","👑","親2倍"],
  ["門前清","鳴かずに和了すると＋3,000点！","小当たり","🀄","+3,000点"],
  ["ツモ神","ツモ和了点数が2倍！","中当たり","⚡","ツモ2倍"],
  ["鉄壁","次のNG和了ペナルティを半減！","中当たり","🛡️","ペナルティ半減"],
  ["全員祝福","全員の次の和了点数が1.5倍！","小当たり","🌈","全員1.5倍"],
  ["大荒れ","全員の和了点数が1.5倍、NGペナルティが2倍！","ハズレ","🔥","全員に影響"],
  ["超大当たり","引いた本人＋8,000点／他プレイヤーは各−3,000点！","超大当たり","🌟","本人＋8,000／他−3,000"],
  ["大当たり","引いた本人＋5,000点／他プレイヤーは各＋2,000点！","大当たり","👼","本人＋5,000／他＋2,000"],
  ["ハズレ","引いた本人−4,000点／他プレイヤーは各＋2,000点！","ハズレ","😈","本人−4,000／他＋2,000"],
  ["道連れ","引いた本人−8,000点／他プレイヤーも各−4,000点！","大外れ","🔗","本人−8,000／他−4,000"]
];
const CHANCE_DEFAULTS = Object.fromEntries(CHANCE_CARDS.map(([n])=>[n,true]));
const CHANCE_CARD_DISPLAY_NAMES={"超大当たり":"独り勝ち","大当たり":"全員福招き","ハズレ":"貧乏くじ"};
function chanceCardDisplayName(cardName){return CHANCE_CARD_DISPLAY_NAMES[cardName]||cardName;}
const GLOBAL_CHANCE_CARDS=new Set(["全員祝福","大荒れ"]);
function countEligibleChanceCards(settings,globalEnabled){
  return CHANCE_CARDS.filter(([name])=>settings[name]===true&&(globalEnabled||!GLOBAL_CHANCE_CARDS.has(name))).length;
}

let currentUser=null,currentCode=null,currentRoom=null,players=[],cards=[],latestResult=null,events=[];
let chanceChannel=null,chanceRealtimeReady=false,chanceDraws=[],chanceRevealQueue=[],chanceRevealPlaying=false;
let chanceRevealTimers=[],chanceRevealRunId=0,chanceRevealSoundMaster=null;
function clearChanceRevealTimers(){
  chanceRevealRunId++;
  chanceRevealTimers.forEach(timer=>clearTimeout(timer));
  chanceRevealTimers=[];
}
const shownChanceEventIds=new Set(),shownChanceActivationKeys=new Set();
let chanceDrawRequested=false,chanceUsedPlayerIds=new Set(),chanceUseLockedRounds=new Set(),chanceUseTransitionPending=false;
let chanceActiveCards=[],chanceActiveRoundNo=0,chanceActiveHalfNo=0;
let chanceUseRevealTimer=null,chanceUsePendingCardReveal=null;
const shownChanceActivationCardRevealKeys=new Set();
let chanceAudioContext=null,chanceAudioUnlocked=false,chanceAudioMasterGain=null;
let chanceAudioResumePromise=null,chanceAudioResumeStartedAt=0,chanceAudioResumeAttempt=0,chanceAudioPending=[];
let chanceAudioHiddenClock=null,chanceAudioForegroundCheck=null,chanceAudioForegroundClockBaseline=null,chanceAudioStateListener=null,chanceAudioAwaitingGesture=false;
let chanceAudioVolume=0.72,chanceAudioMuted=false;
try{const saved=JSON.parse(localStorage.getItem("indianMahjongAudioSettings")||"null");if(saved)chanceAudioMuted=saved.muted===true;}catch{}
let shownGameLifecycleEventIds=new Set(),gameLifecycleTimer=null,gameLifecycleStartTimer=null;
let chanceUseRevealStartTimer=null;
function sharedEventStartDelay(createdAt,leadMs=900){
  const stamp=Date.parse(createdAt||"");
  if(!Number.isFinite(stamp))return 0;
  // A common database timestamp gives every device the same target wall-clock start.
  // Clamp late arrivals so reconnecting clients never wait on an already missed cue.
  return Math.max(0,Math.min(1800,stamp+leadMs-Date.now()));
}
function chanceAudioOutput(ctx){
  if(!chanceAudioMasterGain||chanceAudioMasterGain.context!==ctx){
    chanceAudioMasterGain=ctx.createGain();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-12;limiter.knee.value=8;limiter.ratio.value=10;limiter.attack.value=.003;limiter.release.value=.16;
    chanceAudioMasterGain.connect(limiter);limiter.connect(ctx.destination);
  }
  chanceAudioMasterGain.gain.setTargetAtTime(chanceAudioMuted?0:chanceAudioVolume,ctx.currentTime,.025);
  return chanceAudioMasterGain;
}
function saveChanceAudioSettings(){
  try{localStorage.setItem("indianMahjongAudioSettings",JSON.stringify({muted:chanceAudioMuted}));}catch{}
  if(chanceAudioContext&&chanceAudioContext.state==="running")chanceAudioOutput(chanceAudioContext);
  const button=$("audioToggleButton");
  if(button){
    button.classList.toggle("is-muted",chanceAudioMuted);
    button.setAttribute("aria-pressed",String(chanceAudioMuted));
    button.setAttribute("aria-label",chanceAudioMuted?"音声をONにする":"音声をOFFにする");
    button.title=chanceAudioMuted?"音声OFF":"音声ON";
  }
}
function flushChanceAudioQueue(){
  if(!chanceAudioContext||chanceAudioContext.state!=="running"||!chanceAudioUnlocked)return;
  const pending=chanceAudioPending.splice(0);
  pending.forEach(play=>{try{play();}catch(error){console.warn("効果音の再生に失敗しました",error);}});
}
function queueChanceAudioUntilGesture(callback){
  if(!chanceAudioAwaitingGesture)return false;
  chanceAudioPending.push(callback);
  return true;
}
function resumeChanceAudio(){
  const ctx=chanceAudioContext;
  if(!ctx||ctx.state==="closed")return Promise.resolve(false);
  if(ctx.state==="running"){
    if(chanceAudioForegroundCheck)return Promise.resolve(false);
    chanceAudioUnlocked=true;flushChanceAudioQueue();return Promise.resolve(true);
  }
  if(chanceAudioResumePromise&&Date.now()-chanceAudioResumeStartedAt<1200)return chanceAudioResumePromise;
  chanceAudioResumePromise=null;
  const attempt=++chanceAudioResumeAttempt;
  chanceAudioResumeStartedAt=Date.now();
  try{
    // Invoke resume synchronously: iOS requires the call itself to remain
    // inside the trusted touch/pointer/key gesture.
    const resumeResult=ctx.resume();
    const resume=Promise.resolve(resumeResult);
    const timeout=new Promise(resolve=>setTimeout(()=>resolve(false),1400));
    chanceAudioResumePromise=Promise.race([resume.then(()=>ctx.state==="running").catch(()=>false),timeout]).then(running=>{
      if(running&&ctx===chanceAudioContext){chanceAudioUnlocked=true;chanceAudioAwaitingGesture=false;chanceAudioMasterGain=null;flushChanceAudioQueue();}
      return running;
    }).finally(()=>{if(attempt===chanceAudioResumeAttempt)chanceAudioResumePromise=null;});
  }catch{chanceAudioResumePromise=Promise.resolve(false);}
  return chanceAudioResumePromise;
}
function discardChanceAudioContext(){
  const old=chanceAudioContext;
  if(old)chanceAudioAwaitingGesture=true;
  chanceAudioContext=null;chanceAudioUnlocked=false;chanceAudioMasterGain=null;
  chanceAudioResumePromise=null;chanceAudioResumeAttempt++;chanceAudioStateListener=null;
  if(old&&old.state!=="closed"){try{const closing=old.close?.();if(closing?.catch)closing.catch(()=>{});}catch{}}
}
function handleChanceAudioPageHide(){
  if(chanceAudioForegroundCheck){clearTimeout(chanceAudioForegroundCheck);chanceAudioForegroundCheck=null;}
  chanceAudioHiddenClock=chanceAudioContext?.currentTime??null;
  chanceAudioUnlocked=false;
}
function handleChanceAudioPageShow(){
  if(chanceAudioForegroundCheck&&chanceAudioHiddenClock===null)return;
  const ctx=chanceAudioContext;
  if(!ctx)return;
  if(ctx.state!=="running"){discardChanceAudioContext();return;}
  const clockBefore=chanceAudioHiddenClock;
  chanceAudioHiddenClock=null;chanceAudioForegroundClockBaseline=clockBefore;
  // iOS Safari/PWA can report "running" while its audio clock/output is frozen.
  // Check that the clock really advances after foregrounding; rebuild on the next
  // trusted gesture if WebKit left the old audio unit stuck.
  chanceAudioUnlocked=false;
  if(chanceAudioForegroundCheck)clearTimeout(chanceAudioForegroundCheck);
  chanceAudioForegroundCheck=setTimeout(()=>{
    chanceAudioForegroundCheck=null;
    if(chanceAudioContext!==ctx)return;
    if(clockBefore!==null&&ctx.currentTime<=clockBefore+.015)discardChanceAudioContext();
    else if(ctx.state==="running"){chanceAudioForegroundClockBaseline=null;chanceAudioUnlocked=true;flushChanceAudioQueue();}
    else discardChanceAudioContext();
  },350);
}
function playWhenChanceAudioReady(callback){
  if(!chanceAudioContext)return false;
  if(chanceAudioContext.state==="running"&&chanceAudioUnlocked)return true;
  chanceAudioPending.push(callback);
  resumeChanceAudio();
  return false;
}
async function playAudioTest(){
  unlockChanceAudio();
  const ready=await resumeChanceAudio();
  if(ready)playChanceOutcomeSound("超大当たり");
  else notify("音声を有効化できませんでした。画面をタップしてもう一度お試しください。");
}
function unlockChanceAudio(){
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  if(!AudioCtx)return false;
  try{
    // A real touch can recover the output immediately if WebKit's clock stayed frozen.
    if(chanceAudioContext?.state==="running"&&chanceAudioForegroundCheck){
      const stalled=chanceAudioForegroundClockBaseline!==null&&chanceAudioContext.currentTime<=chanceAudioForegroundClockBaseline+.015;
      clearTimeout(chanceAudioForegroundCheck);chanceAudioForegroundCheck=null;chanceAudioForegroundClockBaseline=null;
      if(stalled)discardChanceAudioContext();
    }
    // WebKit may leave an interrupted or long-stalled context unusable after
    // Safari/PWA backgrounding. Recreate it while this trusted gesture is active.
    if(chanceAudioContext&&(chanceAudioContext.state==="closed"||chanceAudioContext.state==="interrupted"||
      (chanceAudioContext.state!=="running"&&chanceAudioResumeStartedAt&&Date.now()-chanceAudioResumeStartedAt>1200))){
      discardChanceAudioContext();
    }
    if(!chanceAudioContext)chanceAudioContext=new AudioCtx();
    const ctx=chanceAudioContext;
    if(ctx.state==="running"){
      chanceAudioUnlocked=true;chanceAudioAwaitingGesture=false;chanceAudioMasterGain=null;flushChanceAudioQueue();return true;
    }
    // iOS Safari/PWA: synchronously start a near-silent source in the actual
    // touch/pointer/key event, then request resume without waiting for a promise.
    const oscillator=ctx.createOscillator(),silentGain=ctx.createGain();
    silentGain.gain.value=0.00001;
    oscillator.connect(silentGain);silentGain.connect(chanceAudioOutput(ctx));
    oscillator.start();oscillator.stop(ctx.currentTime+0.012);
    if(ctx.addEventListener&&!chanceAudioStateListener){
      chanceAudioStateListener=()=>{
        if(ctx!==chanceAudioContext)return;
        if(ctx.state==="running"){chanceAudioUnlocked=true;chanceAudioAwaitingGesture=false;chanceAudioMasterGain=null;flushChanceAudioQueue();}
        else if(ctx.state==="interrupted"||ctx.state==="closed")chanceAudioUnlocked=false;
      };
      ctx.addEventListener("statechange",chanceAudioStateListener);
    }
    resumeChanceAudio();
    return true;
  }catch(error){
    console.warn("音声の初期化に失敗しました",error);
    discardChanceAudioContext();
    return false;
  }
}
function arcadeTone(ctx,out,frequency,endFrequency,at,duration,peak=.12,wave="sawtooth",filterType="lowpass",filterStart=6200,filterEnd=1800,detune=0){
  const osc=ctx.createOscillator(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  osc.type=wave;osc.frequency.setValueAtTime(Math.max(1,frequency),ctx.currentTime+at);
  if(endFrequency!==frequency)osc.frequency.exponentialRampToValueAtTime(Math.max(1,endFrequency),ctx.currentTime+at+duration);
  osc.detune.setValueAtTime(detune,ctx.currentTime+at);
  filter.type=filterType;filter.frequency.setValueAtTime(filterStart,ctx.currentTime+at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40,filterEnd),ctx.currentTime+at+duration);
  gain.gain.setValueAtTime(.0001,ctx.currentTime+at);
  gain.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),ctx.currentTime+at+.009);
  gain.gain.setValueAtTime(Math.max(.0002,peak*.72),ctx.currentTime+at+Math.min(.045,duration*.22));
  gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+at+duration);
  osc.connect(filter);filter.connect(gain);gain.connect(out);
  osc.start(ctx.currentTime+at);osc.stop(ctx.currentTime+at+duration+.025);
}
function arcadeImpact(ctx,out,at=0,peak=.3,frequency=125,duration=.42){
  arcadeTone(ctx,out,frequency,Math.max(28,frequency*.28),at,duration,peak,"sine","lowpass",520,95);
  arcadeTone(ctx,out,Math.min(1800,frequency*7),Math.max(70,frequency*1.2),at,.12,peak*.38,"triangle","highpass",5200,900);
}
function arcadeNoise(ctx,out,at=0,duration=.3,peak=.12,filterType="bandpass",startHz=1800,endHz=400){
  const length=Math.max(1,Math.floor(ctx.sampleRate*duration)),buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
  for(let i=0;i<length;i++){const fade=1-i/length;data[i]=(Math.random()*2-1)*fade*fade;}
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=buffer;filter.type=filterType;filter.frequency.setValueAtTime(startHz,ctx.currentTime+at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40,endHz),ctx.currentTime+at+duration);
  filter.Q.value=filterType==="bandpass"?1.2:.7;
  gain.gain.setValueAtTime(.0001,ctx.currentTime+at);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),ctx.currentTime+at+.008);
  gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+at+duration);
  source.connect(filter);filter.connect(gain);gain.connect(out);source.start(ctx.currentTime+at);source.stop(ctx.currentTime+at+duration+.02);
}
function arcadeSoundReady(callback){
  if(!chanceAudioContext){queueChanceAudioUntilGesture(callback);return false;}
  if(!chanceAudioUnlocked||chanceAudioContext.state!=="running"){playWhenChanceAudioReady(callback);return false;}
  return true;
}
function playChanceAnticipationSound(grade){
  if(!arcadeSoundReady(()=>playChanceAnticipationSound(grade)))return;
  const ctx=chanceAudioContext,now=ctx.currentTime,out=chanceAudioOutput(ctx),premium=grade==="premium",hot=grade==="hot";
  const master=ctx.createGain();master.gain.value=premium?1:hot?.9:.78;master.connect(out);
  // Pachinko-style spin-up: accelerating lock pulses, a rising siren and a tightening low-end heartbeat.
  const count=premium?13:hot?10:7;
  for(let i=0;i<count;i++){
    const at=(i/count)*(premium?1.12:.92),step=i/count;
    arcadeTone(ctx,master,180+step*720,250+step*1100,at,.115,premium?.17:hot?.14:.105,i%3===0?"square":"sawtooth","lowpass",900+step*5200,3600+step*1200);
    arcadeImpact(ctx,master,at,premium?.14:hot?.105:.075,72+step*22,.16);
  }
  arcadeTone(ctx,master,240,grade==="premium"?2400:hot?1800:1100,.04,1.28,premium?.18:.12,"sawtooth","bandpass",420,5200);
  arcadeNoise(ctx,master,.38,grade==="premium"?1.05:.8,premium?.16:.1,"highpass",500,7200);
  [0,.34,.64,.88].forEach((at,i)=>arcadeImpact(ctx,master,at,premium?.25:.17,58, .22));
}
function playPlutonSound(){
  if(!arcadeSoundReady(playPlutonSound))return;
  const ctx=chanceAudioContext,now=ctx.currentTime,out=chanceAudioOutput(ctx),master=ctx.createGain();
  master.gain.setValueAtTime(.0001,now);
  master.gain.exponentialRampToValueAtTime(.88,now+.025);
  master.gain.setValueAtTime(.72,now+.16);
  master.gain.exponentialRampToValueAtTime(.0001,now+1.72);
  master.connect(out);
  // Original high-voltage jackpot sting: pressure collapse, relay strikes, then a bright rising fanfare.
  arcadeNoise(ctx,master,0,.42,.2,"lowpass",5200,90);
  arcadeTone(ctx,master,310,34,.012,.48,.28,"sine","lowpass",980,48);
  arcadeTone(ctx,master,760,58,.02,.52,.19,"triangle","bandpass",3600,160);
  [0,.16,.34].forEach((at,i)=>{
    arcadeImpact(ctx,master,.48+at,.32-i*.035,178+i*34,.2);
    arcadeNoise(ctx,master,.49+at,.11,.12,"highpass",4600+i*500,1800);
  });
  const notes=[587.33,739.99,932.33,1174.66,1396.91,1760];
  notes.forEach((f,i)=>arcadeTone(ctx,master,f,f*1.006,.92+i*.075,.62,.13+i*.008,.16,i%2?"triangle":"sawtooth","highpass",8200,3100));
  [880,1108.73,1396.91,1760].forEach((f,i)=>arcadeTone(ctx,master,f,f,1.38+i*.035,.42,.105,"triangle","lowpass",5600,2300,i*2));
}
function playChanceActivationSound(){
  if(!arcadeSoundReady(playChanceActivationSound))return;
  const ctx=chanceAudioContext,now=ctx.currentTime,out=chanceAudioOutput(ctx),master=ctx.createGain();master.gain.value=.92;master.connect(out);
  // Reel lock, coin shower, then the next-hand jackpot stinger.
  [392,523.25,659.25,880,1174.66,1567.98].forEach((f,i)=>arcadeTone(ctx,master,f,f*1.025,i*.075,.22,.13,i%2?"triangle":"square","highpass",7600,2500));
  [0,.12,.24,.36,.48].forEach((at,i)=>arcadeTone(ctx,master,2100+i*260,900+i*120,at,.09,.065,"sine","highpass",9000,4200));
  arcadeImpact(ctx,master,.47,.34,112,.36);
  [523.25,659.25,783.99,1046.5].forEach((f,i)=>arcadeTone(ctx,master,f,f,.54+i*.035,.62,.095,"sawtooth","lowpass",4200,1800,i*4));
}
function playChanceOutcomeSound(cardName){
  if(!arcadeSoundReady(()=>playChanceOutcomeSound(cardName)))return;
  const ctx=chanceAudioContext,now=ctx.currentTime,out=chanceAudioOutput(ctx),master=ctx.createGain();
  master.gain.value=1;master.connect(out);
  const meta=CHANCE_CARDS.find(card=>card[0]===cardName),tier=meta?.[2]||"中当たり";
  if(cardName==="超大当たり"){
    // Original, deliberately over-the-top 10-second jackpot fanfare.
    // Dense layered oscillators, rising sirens, metallic flashes and a huge held finale.
    chanceRevealSoundMaster=master;
    master.gain.setValueAtTime(.0001,now);
    master.gain.exponentialRampToValueAtTime(.92,now+.12);
    master.gain.setValueAtTime(.88,now+8.65);
    master.gain.exponentialRampToValueAtTime(.0001,now+10.55);

    // Blackout release: sub impact, electrical crack and a sharp upward sweep.
    arcadeImpact(ctx,master,0,.68,88,.9);
    arcadeImpact(ctx,master,.16,.32,176,.52);
    arcadeNoise(ctx,master,.025,1.35,.27,"bandpass",380,8200);
    arcadeNoise(ctx,master,.22,.92,.15,"highpass",2200,9800);
    arcadeTone(ctx,master,82,1760,.08,1.62,.25,"sawtooth","bandpass",150,6200);
    arcadeTone(ctx,master,164,3520,.1,1.48,.14,"sawtooth","highpass",800,8600,7);
    arcadeTone(ctx,master,440,1760,.28,1.12,.12,"triangle","highpass",1800,9200,-9);

    // Bright alternating octave siren, stacked and slightly detuned.
    const siren=[659.25,783.99,932.33,1108.73,1318.51,1567.98,1864.66,2217.46];
    siren.forEach((f,i)=>{
      const at=.68+i*.115;
      arcadeTone(ctx,master,f,f*1.012,at,.82,.17,"sawtooth","highpass",4200,10400,i%2?8:-8);
      arcadeTone(ctx,master,f*2,f*1.98,at+.018,.76,.075,"square","highpass",6500,11200,i%2?-5:5);
      arcadeTone(ctx,master,f/2,f/2,at,.78,.09,"triangle","bandpass",900,5200);
    });

    // Machine-gun flash rhythm accelerates and thickens through the first half.
    for(let i=0;i<38;i++){
      const step=i/37,at=1.72+i*(.112-step*.026);
      const f=1680+step*1680;
      arcadeTone(ctx,master,f,f*.82,at,.105,.075+step*.035,"square","highpass",6800,11800,i%2?11:-11);
      arcadeTone(ctx,master,f*.5,f*.56,at+.012,.12,.055+step*.025,"sawtooth","bandpass",3200,8200);
      if(i%2===0)arcadeNoise(ctx,master,at,.09,.055+step*.035,"highpass",7800+step*2200,4200);
      if(i%3===0)arcadeImpact(ctx,master,at,.07+step*.04,92+step*55,.12);
    }

    // Rapid ascending three-octave arpeggio with a powerful low octave underneath.
    const climb=[523.25,659.25,783.99,987.77,1174.66,1396.91,1567.98,1975.53,2349.32,2637.02,3135.96];
    for(let pass=0;pass<4;pass++)climb.forEach((f,i)=>{
      const at=5.48+pass*.56+i*.061;
      const freq=f*(1+pass*.19);
      arcadeTone(ctx,master,freq,freq*1.002,at,.43,.105+pass*.012,"sawtooth","lowpass",9200,3600,i%2?8:-8);
      arcadeTone(ctx,master,freq*2,freq*2,at+.012,.36,.045,"sine","highpass",11200,7200);
      if(i%2===0)arcadeTone(ctx,master,freq/2,freq/2,at,.4,.055,"triangle","lowpass",3800,1800);
    });

    // Final jackpot chord: layered fifths/octaves, repeated impact accents and shimmer.
    [783.99,987.77,1174.66,1567.98,1975.53,2349.32,2637.02].forEach((f,i)=>{
      arcadeTone(ctx,master,f,f,7.82+i*.025,2.55,.14,"sawtooth","lowpass",9800,4300,i*2-6);
      arcadeTone(ctx,master,f*2,f*2,7.86+i*.025,2.42,.065,"sine","highpass",11800,6800);
      arcadeTone(ctx,master,f*.5,f*.5,7.82+i*.025,2.5,.075,"triangle","lowpass",5200,2400);
    });
    [0,.18,.36,.54,.72].forEach((at,i)=>arcadeImpact(ctx,master,8.58+at,.24-i*.025,118+i*24,.34));
    arcadeNoise(ctx,master,8.62,.88,.19,"highpass",9800,3800);
    arcadeTone(ctx,master,1760,1760,8.78,1.58,.19,"triangle","highpass",9000,5400);
    arcadeTone(ctx,master,2217.46,2217.46,8.82,1.54,.17,"sawtooth","highpass",10400,6200);
  }else if(cardName==="大当たり"){
    arcadeImpact(ctx,master,0,.38,112,.48);
    [392,523.25,659.25,783.99,1046.5,1318.51].forEach((f,i)=>arcadeTone(ctx,master,f,f*1.008,.09+i*.105,.38,.17,.155,i%2?"triangle":"sawtooth","lowpass",6200,2100));
    [783.99,987.77,1174.66].forEach((f,i)=>arcadeTone(ctx,master,f,f,.82+i*.025,.88,.105,"triangle","lowpass",6200,2200,i*4));
    arcadeNoise(ctx,master,.72,.42,.13,"highpass",8200,3200);
  }else if(cardName==="ハズレ"){
    [659.25,523.25,392,311.13,233.08,174.61].forEach((f,i)=>arcadeTone(ctx,master,f,f*.985,.035+i*.105,.28,.14,.145,"square","lowpass",2600,520));
    arcadeTone(ctx,master,190,58,.38,.78,.2,"sawtooth","lowpass",1800,90);
    arcadeImpact(ctx,master,.68,.2,72,.38);
  }else if(cardName==="道連れ"){
    arcadeNoise(ctx,master,0,.72,.25,"lowpass",5200,45);arcadeImpact(ctx,master,0,.72,148,.82);
    [440,329.63,246.94,164.81,110].forEach((f,i)=>arcadeTone(ctx,master,f,Math.max(31,f*.19),.035+i*.105,.92,.18,.19,i%2?"square":"sawtooth","lowpass",2400,65));
    arcadeTone(ctx,master,116.54,28,.3,1.1,.24,"sine","lowpass",620,48);
    arcadeNoise(ctx,master,.52,.34,.22,"bandpass",3200,140);
  }else if(tier==="大当たり枠"||tier==="大当たり"||tier==="中当たり"||tier==="小当たり"){
    const level=tier==="大当たり枠"?1:tier==="大当たり"?.86:tier==="中当たり"?.66:.48;
    arcadeImpact(ctx,master,0,.18+level*.17,90+level*35,.34);
    const notes=tier==="大当たり枠"?[523.25,659.25,783.99,1046.5,1318.51]:tier==="大当たり"?[440,554.37,659.25,880]:tier==="中当たり"?[392,493.88,587.33,783.99]:[349.23,440];
    notes.forEach((f,i)=>arcadeTone(ctx,master,f,f*1.006,.07+i*.12,.38,.14,.09+level*.055,"triangle","lowpass",5600,1800));
    arcadeNoise(ctx,master,.25,.38,.045+level*.06,"highpass",7600,3400);
  }else{
    arcadeImpact(ctx,master,0,.28,118,.48);
    [493.88,392,311.13,233.08].forEach((f,i)=>arcadeTone(ctx,master,f,Math.max(42,f*.7),.05+i*.13,.42,.16,.14,"sawtooth","lowpass",2500,160));
    arcadeNoise(ctx,master,.16,.36,.12,"lowpass",1800,100);
  }
}
function playGameLifecycleSound(eventType){
  if(!arcadeSoundReady(()=>playGameLifecycleSound(eventType)))return;
  const ctx=chanceAudioContext,now=ctx.currentTime,out=chanceAudioOutput(ctx),master=ctx.createGain();
  master.gain.value=.86;master.connect(out);
  const start=eventType==="game_started";
  if(start){
    // Machine power-up, reel spin, hard lock and a bright game-on fanfare.
    arcadeNoise(ctx,master,0,.82,.16,"bandpass",260,4200);
    arcadeTone(ctx,master,90,780,.02,.92,.22,"sawtooth","lowpass",520,4200);
    [0,.16,.32,.48,.64].forEach((at,i)=>arcadeImpact(ctx,master,at,.13+i*.025,64+i*7,.2));
    [392,523.25,659.25,783.99,1046.5,1318.51].forEach((f,i)=>arcadeTone(ctx,master,f,f,.82+i*.105,.52,.12,"triangle","lowpass",5600,1800));
    arcadeImpact(ctx,master,1.28,.34,108,.46);
  }else{
    // End-of-game reel deceleration, low mechanical stop and final resolved chord.
    arcadeTone(ctx,master,1480,82,0,1.08,.24,"sawtooth","lowpass",4800,90);
    arcadeNoise(ctx,master,.02,.72,.18,"lowpass",3800,100);
    [0,.48].forEach((at,i)=>arcadeImpact(ctx,master,at,.25-i*.06,112-i*20,.36));
    [783.99,659.25,523.25,392,261.63].forEach((f,i)=>arcadeTone(ctx,master,f,f*.985,.78+i*.13,.46,.115,"triangle","lowpass",4200,1200));
  }
}
function stopChanceRevealAudio(){
  if(!chanceRevealSoundMaster)return;
  const gain=chanceRevealSoundMaster.gain,now=chanceAudioContext?.currentTime||0;
  try{gain.cancelScheduledValues(now);gain.setTargetAtTime(.0001,now,.025);}catch{}
  chanceRevealSoundMaster=null;
}
function dismissChanceReveal(){
  const overlay=$("chanceReveal");
  if(!overlay||overlay.hidden)return;
  clearChanceRevealTimers();
  stopChanceRevealAudio();
  overlay.classList.remove("active","tease","revealed");
  overlay.hidden=true;
  chanceRevealPlaying=false;
  playChanceRevealQueue();
}
function dismissChanceUseReveal(){
  const overlay=$("chanceUseReveal");
  if(!overlay||overlay.hidden)return;
  if(chanceUseRevealTimer){clearTimeout(chanceUseRevealTimer);chanceUseRevealTimer=null;}
  if(chanceUseRevealStartTimer){clearTimeout(chanceUseRevealStartTimer);chanceUseRevealStartTimer=null;}
  overlay.classList.remove("active");
  overlay.hidden=true;
  if(chanceUsePendingCardReveal){
    const pending=chanceUsePendingCardReveal;
    playActivatedChanceCardReveals(pending.cards,pending.key);
  }
}
function dismissGameLifecycleReveal(){
  const overlay=$("gameLifecycleReveal");
  if(!overlay||overlay.hidden)return;
  if(gameLifecycleTimer){clearTimeout(gameLifecycleTimer);gameLifecycleTimer=null;}
  if(gameLifecycleStartTimer){clearTimeout(gameLifecycleStartTimer);gameLifecycleStartTimer=null;}
  overlay.classList.remove("active");
  overlay.hidden=true;
}
function showGameLifecycleReveal(row){
  if(!row?.id||shownGameLifecycleEventIds.has(row.id))return;
  if(row.event_type!=="game_started"&&row.event_type!=="game_finished")return;
  const overlay=$("gameLifecycleReveal");if(!overlay)return;
  shownGameLifecycleEventIds.add(row.id);
  if(gameLifecycleTimer)clearTimeout(gameLifecycleTimer);
  if(gameLifecycleStartTimer)clearTimeout(gameLifecycleStartTimer);
  const payload=row.payload||{},started=row.event_type==="game_started";
  const round=payload.wind&&payload.hand_no?payload.wind+payload.hand_no+"局":payload.final_round_label||"全局";
  const people=Array.isArray(payload.players)?payload.players.map(p=>esc(p.display_name||p.name||"プレイヤー")).join(" ・ "):"全員集合！";
  const recap=started?"":'<p class="game-lifecycle-recap">チャンスカード抽選：'+chanceDraws.length+'回 ・ 使用：'+chanceUsedPlayerIds.size+'枚</p>';
  overlay.className="game-lifecycle-reveal "+(started?"is-start":"is-finish");
  overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissGameLifecycleReveal();};
  overlay.setAttribute("aria-label","タップまたはクリックで閉じる");
  overlay.innerHTML='<div class="game-lifecycle-backdrop"></div><div class="game-lifecycle-content"><span class="eyebrow">'+(started?"INDIAN MAHJONG · GAME ON":"INDIAN MAHJONG · GAME CLEAR")+'</span><div class="game-lifecycle-symbol" aria-hidden="true">'+(started?"🀄":"🏆")+'</div><h2>'+(started?"ゲームスタート！":"ゲーム終了！")+'</h2><p class="game-lifecycle-round">'+(started?round+"から対局開始":"最終局："+round)+'</p><p class="game-lifecycle-players">'+people+'</p><p class="game-lifecycle-footer">'+(started?"最高の勝負を楽しもう！":"対局お疲れさまでした！")+'</p>'+recap+'</div>';
  overlay.hidden=false;
  const startDelay=sharedEventStartDelay(row.created_at);
  gameLifecycleStartTimer=setTimeout(()=>{
    gameLifecycleStartTimer=null;
    requestAnimationFrame(()=>overlay.classList.add("active"));
    playGameLifecycleSound(row.event_type);
  },startDelay);
  gameLifecycleTimer=setTimeout(()=>{overlay.classList.remove("active");overlay.hidden=true;},startDelay+(started?5200:6200));
}
function chanceActivationKey(payload,halfNo=currentRoom?.half_no){
  const ids=(Array.isArray(payload?.cards)?payload.cards:[]).map(c=>c.player_id+":"+c.card_name).join("|");
  return String(halfNo)+":"+String(payload?.from_round)+":"+String(payload?.to_round)+":"+ids;
}
const CHANCE_POINT_EFFECTS={
  "超大当たり":{self:8000,others:-3000},
  "大当たり":{self:5000,others:2000},
  "ハズレ":{self:-4000,others:2000},
  "道連れ":{self:-8000,others:-4000}
};
const CHANCE_WIN_MULTIPLIERS={"追い風":1.5,"倍プッシュ":2};
const CHANCE_GLOBAL_WIN_MULTIPLIERS={"全員祝福":1.5,"大荒れ":1.5};
function calculateChanceUseImpact(cards,roster,nextDealerSeat=null){
  const activeCards=Array.isArray(cards)?cards:[];
  const participants=Array.isArray(roster)?roster:[];
  const parsedDealerSeat=nextDealerSeat===null||nextDealerSeat===undefined?null:Number(nextDealerSeat);
  const hasNextDealerSeat=Number.isInteger(parsedDealerSeat)&&parsedDealerSeat>0;
  const byId=new Map();
  const makePlayer=(id,name,seat=null)=>({
    player_id:id,player_name:name||"プレイヤー",seat:seat===null||seat===undefined?null:Number(seat),
    delta:0,deltaSources:[],winBonus:0,
    winMultiplier:1,winMultiplierSources:[],dealerMultiplier:1,dealerSources:[],
    tsumoMultiplier:1,tsumoSources:[],ngPenaltyMultiplier:1,ngPenaltySources:[],
    conditionalBonuses:[],ownedCards:[],globalCards:[],
    isNextDealer:hasNextDealerSeat?Number(seat)===parsedDealerSeat:null,
    dealerMultiplierApplies:false,effectiveDealerMultiplier:1,
    scenarioMultipliers:{normal:1,dealer:1,tsumo:1,dealerTsumo:1}
  });
  participants.forEach(p=>{
    if(p?.id)byId.set(p.id,makePlayer(p.id,p.display_name||p.player_name,p.seat));
  });
  activeCards.forEach(card=>{
    if(card?.player_id&&!byId.has(card.player_id))
      byId.set(card.player_id,makePlayer(card.player_id,card.player_name,card.seat));
  });
  const players=[...byId.values()];
  const addMultiplier=(player,key,factor,source)=>{
    player[key]*=factor;
    const sourceKey={
      winMultiplier:"winMultiplierSources",
      dealerMultiplier:"dealerSources",
      tsumoMultiplier:"tsumoSources",
      ngPenaltyMultiplier:"ngPenaltySources"
    }[key];
    player[sourceKey].push({card_name:source,factor});
  };

  // Personal cards only affect their holder unless the card is explicitly global.
  activeCards.forEach(card=>{
    const owner=byId.get(card?.player_id);
    const name=card?.card_name;
    const pointEffect=CHANCE_POINT_EFFECTS[name];
    if(pointEffect){
      players.forEach(player=>{
        const delta=player.player_id===card.player_id?pointEffect.self:pointEffect.others;
        player.delta+=delta;
        player.deltaSources.push({card_name:name,delta});
      });
    }
    if(!owner)return;
    owner.ownedCards.push(name);
    if(CHANCE_WIN_MULTIPLIERS[name])addMultiplier(owner,"winMultiplier",CHANCE_WIN_MULTIPLIERS[name],name);
    if(name==="親の威光")addMultiplier(owner,"dealerMultiplier",2,name);
    if(name==="ツモ神")addMultiplier(owner,"tsumoMultiplier",2,name);
    if(name==="祝儀袋")owner.winBonus+=2000;
    if(name==="下剋上")owner.conditionalBonuses.push({
      card_name:name,low:6000,normal:3000,
      condition:"最下位なら＋6,000点、それ以外は＋3,000点"
    });
    if(name==="門前清")owner.conditionalBonuses.push({
      card_name:name,amount:3000,
      condition:"門前（鳴きなし）で和了すると＋3,000点"
    });
    if(name==="鉄壁")addMultiplier(owner,"ngPenaltyMultiplier",.5,name);
  });

  // 全員祝福 and 大荒れ apply to every player, including players without a card.
  activeCards.forEach(card=>{
    const name=card?.card_name;
    if(!CHANCE_GLOBAL_WIN_MULTIPLIERS[name])return;
    players.forEach(player=>{
      player.globalCards.push(name);
      addMultiplier(player,"winMultiplier",CHANCE_GLOBAL_WIN_MULTIPLIERS[name],name);
      if(name==="大荒れ")addMultiplier(player,"ngPenaltyMultiplier",2,name);
    });
  });

  // 親の威光 is conditional on its holder being the dealer in the hand that starts now.
  players.forEach(player=>{
    player.dealerMultiplierApplies=player.dealerSources.length>0&&
      (hasNextDealerSeat?player.isNextDealer:true);
    player.effectiveDealerMultiplier=player.dealerMultiplierApplies?player.dealerMultiplier:1;
    player.scenarioMultipliers={
      normal:player.winMultiplier,
      dealer:player.winMultiplier*player.effectiveDealerMultiplier,
      tsumo:player.winMultiplier*player.tsumoMultiplier,
      dealerTsumo:player.winMultiplier*player.effectiveDealerMultiplier*player.tsumoMultiplier
    };
  });

  const nextDealer=hasNextDealerSeat?players.find(player=>player.seat===parsedDealerSeat)||null:null;
  return {
    players,cardCount:activeCards.length,
    nextDealerSeat:hasNextDealerSeat?parsedDealerSeat:null,
    nextDealerName:nextDealer?.player_name||""
  };
}
function chanceMultiplierText(value){
  return "×"+(Math.round(value*100)/100).toLocaleString("ja-JP",{maximumFractionDigits:2});
}
function chanceSourceText(sources){
  return sources.map(s=>chanceCardDisplayName(s.card_name)+" "+chanceMultiplierText(s.factor)).join(" × ");
}
function chanceUseImpactMarkup(cards,roster,nextDealerSeat=null){
  const impact=calculateChanceUseImpact(cards,roster,nextDealerSeat);
  if(!impact.players.length)return "";
  const nextDealerLine=impact.nextDealerName
    ?`<p class="chance-impact-next-dealer">次局の親：<strong>${esc(impact.nextDealerName)}</strong></p>`
    :"";
  const rows=impact.players.map(p=>{
    const value=p.delta>0?"+"+p.delta.toLocaleString("ja-JP"):p.delta.toLocaleString("ja-JP");
    const tone=p.delta>0?"positive":p.delta<0?"negative":"zero";
    const winSources=p.winMultiplierSources.length?chanceSourceText(p.winMultiplierSources):"倍率カードなし";
    const deltaBreakdown=p.deltaSources.length
      ?p.deltaSources.map(s=>chanceCardDisplayName(s.card_name)+" "+(s.delta>0?"+":"")+s.delta.toLocaleString("ja-JP")).join(" ／ ")
      :"固定点数カードなし";
    const personal=p.ownedCards.length?p.ownedCards.map(chanceCardDisplayName).join("・"):"なし";
    const global=p.globalCards.length?p.globalCards.map(chanceCardDisplayName).join("・"):"なし";
    const scenarios=[
      ["通常和了",p.scenarioMultipliers.normal],
      ["親の和了",p.scenarioMultipliers.dealer],
      ["ツモ和了",p.scenarioMultipliers.tsumo],
      ["親ツモ",p.scenarioMultipliers.dealerTsumo]
    ].map(([label,multiplier])=>`<div class="chance-impact-scenario"><span>${label}</span><strong>${chanceMultiplierText(multiplier)}</strong></div>`).join("");
    const dealerNote=p.dealerSources.length
      ?p.dealerMultiplierApplies
        ?`<p class="chance-impact-condition">親の威光：次局は本人が親のため、親で和了すると追加で${chanceMultiplierText(p.dealerMultiplier)}。</p>`
        :impact.nextDealerName
          ?`<p class="chance-impact-condition">親の威光：次局の親は${esc(impact.nextDealerName)}。本人は親ではないため、この局は適用対象外です。</p>`
          :`<p class="chance-impact-condition">親の威光：本人が親として和了した場合に${chanceMultiplierText(p.dealerMultiplier)}。</p>`
      :"";
    const tsumo=p.tsumoSources.length
      ?`<p class="chance-impact-condition">ツモ神：本人のツモ和了に${chanceMultiplierText(p.tsumoMultiplier)}。</p>`
      :"";
    const penalty=p.ngPenaltySources.length
      ?`<p>NGペナルティ：<strong>${chanceMultiplierText(p.ngPenaltyMultiplier)}</strong>（${esc(chanceSourceText(p.ngPenaltySources))}）</p>`
      :`<p>NGペナルティ：変更なし（${chanceMultiplierText(p.ngPenaltyMultiplier)}）</p>`;
    const bonus=p.winBonus
      ?`<p>祝儀袋：次の和了倍率を適用した後に<strong>+${p.winBonus.toLocaleString("ja-JP")}点</strong>。</p>`
      :"";
    const conditional=p.conditionalBonuses.map(b=>{
      const label=b.card_name==="下剋上"
        ?`下剋上：最下位なら<strong>+${b.low.toLocaleString("ja-JP")}点</strong>、それ以外なら<strong>+${b.normal.toLocaleString("ja-JP")}点</strong>。`
        :`門前清：門前（鳴きなし）で和了した場合に<strong>+${b.amount.toLocaleString("ja-JP")}点</strong>。`;
      return `<p class="chance-impact-condition">${label}</p>`;
    }).join("");
    return `<article class="chance-impact-player">
      <div class="chance-impact-row"><strong>${esc(p.player_name)}</strong><b class="${tone}">固定点数変動 ${value}点</b></div>
      <div class="chance-impact-details">
        <p>本人が引いたカード：${esc(personal)} ／ 全員に作用するカード：${esc(global)}</p>
        <p>固定点数の内訳：${esc(deltaBreakdown)}</p>
        <p>和了時の合算倍率（各効果を乗算）</p>
        <div class="chance-impact-scenarios">${scenarios}</div>
        <p>通常和了倍率の内訳：${esc(winSources)}</p>
        ${dealerNote}${tsumo}${bonus}${conditional}${penalty}
      </div>
    </article>`;
  }).join("");
  return `<section class="chance-use-impact">
    <h3>同時発動したカードの組み合わせ・各プレイヤーへの影響</h3>
    <p>固定点数は全カード分を合算。和了倍率は加算せず乗算し、条件付き効果とNGペナルティは別に計算しています。</p>
    ${nextDealerLine}
    <div class="chance-impact-rows">${rows}</div>
    <div class="chance-impact-note"><small>通常和了・親の和了・ツモ和了・親ツモの倍率を個別表示しています。祝儀袋は倍率適用後に加算。下剋上と門前清は条件成立時のみ加算。NGペナルティ倍率はNG和了時だけ適用します。アプリでは現在の持ち点順位を記録していないため、下剋上の最下位判定は卓上の順位で確認してください。</small></div>
  </section>`;
}
function playActivatedChanceCardReveals(cards,key){
  if(!key||shownChanceActivationCardRevealKeys.has(key))return;
  shownChanceActivationCardRevealKeys.add(key);
  chanceUsePendingCardReveal=null;
  cards.forEach((card,index)=>showChanceReveal({...card,id:String(key)+":"+String(card.player_id||index)}));
}
function showChanceUseReveal(payload,key=chanceActivationKey(payload),createdAt=null){
  const overlay=$("chanceUseReveal");
  const cards=Array.isArray(payload?.cards)?payload.cards:[];
  if(!cards.length)return;
  cards.forEach(card=>{if(card.player_id)chanceUsedPlayerIds.add(card.player_id);});
  renderChanceDraw();
  if(!overlay||shownChanceActivationKeys.has(key))return;
  shownChanceActivationKeys.add(key);
  if(chanceUseRevealTimer)clearTimeout(chanceUseRevealTimer);
  if(chanceUseRevealStartTimer)clearTimeout(chanceUseRevealStartTimer);
  const names=cards.map(c=>`<div class="chance-use-card"><span class="chance-use-card-icon">${esc(c.emoji||"🃏")}</span><div><strong>${esc(c.player_name||"プレイヤー")} が使用！</strong><b>${esc(chanceCardDisplayName(c.card_name||"チャンスカード"))}</b><small>${esc(c.effect_text||"")}</small></div></div>`).join("");
  const nextLabel=payload?.to_wind&&payload?.to_hand_no?esc(payload.to_wind+payload.to_hand_no+"局"):"次局";
  const impact=chanceUseImpactMarkup(cards,players,payload?.to_dealer_seat??null);
  overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissChanceUseReveal();};
  overlay.setAttribute("aria-label","タップまたはクリックで閉じる");
  overlay.innerHTML=`<div class="chance-use-backdrop"></div><div class="chance-use-content"><span class="eyebrow">NEXT HAND ACTIVATION</span><h2>🎴 チャンスカード発動！</h2><p class="chance-use-subtitle">${nextLabel}から効果スタート！</p><div class="chance-use-list">${names}</div>${impact}<p class="chance-use-footer">卓のみんなで効果を確認しよう！</p></div>`;
  overlay.hidden=false;
  chanceUsePendingCardReveal={cards,key};
  const startDelay=sharedEventStartDelay(createdAt);
  chanceUseRevealStartTimer=setTimeout(()=>{
    chanceUseRevealStartTimer=null;
    requestAnimationFrame(()=>overlay.classList.add("active"));
    playChanceActivationSound();
  },startDelay);
  chanceUseRevealTimer=setTimeout(()=>{
    chanceUseRevealTimer=null;
    overlay.classList.remove("active");overlay.hidden=true;
    // The card-specific reveal is deliberately delayed until the host has advanced the round.
    playActivatedChanceCardReveals(cards,key);
  },startDelay+6500);
}
let refreshTimer=null,busy=false,refreshing=false,refreshPromise=null,editingSettings={...CARD_DEFAULTS},settingsDirty=false,lastSettingsKey="";
let editingChance={...CHANCE_DEFAULTS},chanceDirty=false,lastChanceKey="";
let lastEventId=null,lastRoomRules=null,rulePresetWriteKey="";
let chanceEnabledValue=false,chanceGlobalEnabledValue=false;
let chanceProbabilitiesValue={超大当たり:1,大当たり:9,中当たり:40,小当たり:40,ハズレ:9,大外れ:1};

const CHANCE_MODES={
  heaven:{超大当たり:5,大当たり:20,中当たり:35,小当たり:30,ハズレ:8,大外れ:2},
  normal:{超大当たり:1,大当たり:9,中当たり:40,小当たり:40,ハズレ:9,大外れ:1},
  hell:{超大当たり:1,大当たり:4,中当たり:25,小当たり:40,ハズレ:25,大外れ:5}
};
const CHANCE_PROBABILITY_KEYS=["超大当たり","大当たり","中当たり","小当たり","ハズレ","大外れ"];
function migrateChanceProbabilities(prior){
  const source=prior&&typeof prior==="object"?prior:{};
  const legacyFourTier=source.超大当たり===undefined&&source.大外れ===undefined&&source.道連れ===undefined;
  let next;
  if(legacyFourTier){
    const oldBig=Number(source.大当たり??10),oldLose=Number(source.ハズレ??10);
    next={
      超大当たり:Math.min(1,oldBig),
      大当たり:Math.max(0,oldBig-Math.min(1,oldBig)),
      中当たり:Number(source.中当たり??40),
      小当たり:Number(source.小当たり??40),
      ハズレ:Math.max(0,oldLose-Math.min(1,oldLose)),
      大外れ:Math.min(1,oldLose)
    };
  }else{
    next={
      超大当たり:Number(source.超大当たり??0),
      大当たり:Number(source.大当たり??CHANCE_MODES.normal.大当たり),
      中当たり:Number(source.中当たり??CHANCE_MODES.normal.中当たり),
      小当たり:Number(source.小当たり??CHANCE_MODES.normal.小当たり),
      ハズレ:Number(source.ハズレ??CHANCE_MODES.normal.ハズレ),
      大外れ:Number(source.道連れ??source.大外れ??0)
    };
  }
  if(!CHANCE_PROBABILITY_KEYS.every(key=>Number.isFinite(next[key])&&Number.isInteger(next[key])&&next[key]>=0&&next[key]<=100)){
    return {...CHANCE_MODES.normal};
  }
  const total=CHANCE_PROBABILITY_KEYS.reduce((sum,key)=>sum+next[key],0);
  if(total===0)return {...CHANCE_MODES.normal};
  if(total<100){
    next.大外れ+=100-total;
  }else if(total>100){
    const exact=CHANCE_PROBABILITY_KEYS.map(key=>100*next[key]/total);
    const allocated=exact.map(Math.floor);
    let left=100-allocated.reduce((sum,value)=>sum+value,0);
    const order=exact.map((value,index)=>({index,fraction:value-allocated[index]})).sort((a,b)=>b.fraction-a.fraction||a.index-b.index);
    for(let i=0;i<left;i++)allocated[order[i].index]++;
    CHANCE_PROBABILITY_KEYS.forEach((key,index)=>{next[key]=allocated[index];});
  }
  return next;
}
function probabilityMode(p){for(const [name,values] of Object.entries(CHANCE_MODES)){if(CHANCE_PROBABILITY_KEYS.every(k=>Number(p?.[k])===values[k]))return name;}return "custom";}
function rebalanceChanceProbabilities(previous,editedKey,rawValue){
  if(rawValue===""||rawValue===null||rawValue===undefined)return null;
  const selected=Number(rawValue);
  if(!Number.isInteger(selected)||selected<0||selected>100)return null;
  const restKeys=CHANCE_PROBABILITY_KEYS.filter(k=>k!==editedKey);
  const oldWeights=restKeys.map(k=>Math.max(0,Number(previous[k])||0));
  const oldTotal=oldWeights.reduce((a,b)=>a+b,0);
  const remaining=100-selected;
  const exact=oldWeights.map(w=>oldTotal>0?remaining*w/oldTotal:remaining/restKeys.length);
  const allocated=exact.map(Math.floor);
  let left=remaining-allocated.reduce((a,b)=>a+b,0);
  const order=exact.map((v,i)=>({i,fraction:v-allocated[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
  for(let i=0;i<left;i++)allocated[order[i].i]++;
  const next={[editedKey]:selected};
  restKeys.forEach((k,i)=>next[k]=allocated[i]);
  return next;
}
function applyChanceProbabilityInput(prefix,index,previous){
  const key=CHANCE_PROBABILITY_KEYS[index],input=$(prefix+["Super","Big","Medium","Small","Lose","Bust"][index]);
  const next=rebalanceChanceProbabilities(previous,key,input?.value);
  if(!next){setProbabilityInputs(prefix,previous);return null;}
  setProbabilityInputs(prefix,next);
  return next;
}
function setProbabilityInputs(prefix,p){const ids=["Super","Big","Medium","Small","Lose","Bust"];CHANCE_PROBABILITY_KEYS.forEach((key,i)=>{const el=$(prefix+ids[i]);if(el)el.value=Number(p?.[key]??CHANCE_MODES.normal[key]);});}
function chanceCardArtMarkup(cardName){
  const index=CHANCE_CARDS.findIndex(card=>card[0]===cardName);
  if(index<0)return "";
  const asset="assets/chance-card-"+String(index+1).padStart(2,"0")+".webp?v=20261213-chance-card-redesign-v4";
  return `<img class="chance-card-art" src="${asset}" width="320" height="248" alt="${esc(cardName)}のイラスト" decoding="async" loading="eager">`;
}
function chanceCardMarkup(card,checkboxName,checked,disabled=false){const [name,desc,rarity,,effect]=card;return `<label class="chance-option chance-card-option"><input type="checkbox" data-${checkboxName}="${esc(name)}" ${checked?"checked":""} ${disabled?"disabled":""}><span class="chance-card-visual"><span class="chance-card-rarity">${esc(rarity)}</span>${chanceCardArtMarkup(name)}<strong class="chance-card-name">${esc(chanceCardDisplayName(name))}</strong><b class="chance-card-effect">${esc(effect)}</b><small>${esc(desc)}</small></span></label>`;}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function notify(v){const e=$("toast");e.textContent=v;e.hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>e.hidden=true,2800);}
function message(v){$("status").textContent=v;}
function isHost(){return !!players.find(p=>p.user_id===currentUser?.id && Number(p.seat)===1);}
function me(){return players.find(p=>p.user_id===currentUser?.id)||null;}
function isDealt(){return Number(currentRoom?.round_no||0)>0;}
function isRevealed(){return currentRoom?.revealed===true;}
function countCards(o){return Object.values(o).reduce((a,v)=>a+Number(v||0),0);}
function savedCards(){const s=currentRoom?.ng_card_settings||{};return Object.fromEntries(CARD_NAMES.map(n=>{const v=Number(s[n]);return[n,Number.isInteger(v)&&v>=0&&v<=2?v:CARD_DEFAULTS[n]];}));}
function savedChance(){const s=currentRoom?.chance_card_settings||{};return Object.fromEntries(CHANCE_CARDS.map(([n])=>[n,s[n]===undefined?true:s[n]===true]));}
function roundLabel(){return (currentRoom?.wind||"東")+Number(currentRoom?.hand_no||1)+"局";}
function dealer(){return players.find(p=>Number(p.seat)===Number(currentRoom?.dealer_seat));}

function readLastRoomRules(){
  try{return JSON.parse(localStorage.getItem("indianMahjongLastRoomRules")||"null");}catch{return null;}
}
function applyRuleSnapshotToHome(rules){
  if(!rules)return;
  if(rules.capacity)$("capacity").value=String(rules.capacity);
  if(rules.gameMode)$("gameMode").value=rules.gameMode;
  if(typeof rules.exchangeEnabled==="boolean")$("exchangeEnabled").checked=rules.exchangeEnabled;
  if(rules.ngSettings){
    CARD_NAMES.forEach(n=>{const el=$("homeNgEditor").querySelector(`select[data-home-ng="${CSS.escape(n)}"]`);if(el)el.value=String(rules.ngSettings[n]??CARD_DEFAULTS[n]);});
    localStorage.setItem("indianMahjongNgSettings",JSON.stringify(rules.ngSettings));
  }
  if(rules.chanceCards){
    $("homeChanceEnabled").checked=!!rules.chanceEnabled;
    $("homeChanceGlobalEnabled").checked=!!rules.chanceGlobalEnabled;
    $("homeChanceEditor").innerHTML=CHANCE_CARDS.map(card=>chanceCardMarkup(card,"home-chance",rules.chanceCards[card[0]]!==false)).join("");
    const p=migrateChanceProbabilities(rules.chanceProbabilities||CHANCE_MODES.normal);
    setProbabilityInputs("homeProb",p);$("homeChanceMode").value=probabilityMode(p);
    const config={mode:probabilityMode(p),enabled:!!rules.chanceEnabled,globalEnabled:!!rules.chanceGlobalEnabled,cards:rules.chanceCards,probabilities:p};
    localStorage.setItem("indianMahjongChanceSettings",JSON.stringify(config));
  }
  $("homeNgMessage").textContent="前回ルームのNGカード設定を読み込みました。";
}
function initialiseRuleChoice(){
  lastRoomRules=readLastRoomRules();
  const available=!!lastRoomRules;
  $("ruleChoiceReuse").disabled=!available;
  $("ruleChoiceReuse").checked=available;
  $("ruleChoiceCustom").checked=!available;
  if(available){
    const p=lastRoomRules.chanceProbabilities||{};
    $("lastRulesSummary").textContent=`${Number(lastRoomRules.capacity)||3}人・${lastRoomRules.gameMode==="hanchan"?"半荘戦":"東風戦"}・チャンスカード${lastRoomRules.chanceEnabled?"ON":"OFF"}`;
    applyRuleSnapshotToHome(lastRoomRules);
  }
  setRuleChoiceMode();
  document.querySelectorAll('input[name="ruleChoice"]').forEach(el=>el.addEventListener("change",setRuleChoiceMode));
}
function refreshRuleChoiceFromSaved(selectReuse=false){
  lastRoomRules=readLastRoomRules();
  const available=!!lastRoomRules;
  $("ruleChoiceReuse").disabled=!available;
  if(available){
    $("lastRulesSummary").textContent=`${Number(lastRoomRules.capacity)||3}人・${lastRoomRules.gameMode==="hanchan"?"半荘戦":"東風戦"}・チャンスカード${lastRoomRules.chanceEnabled?"ON":"OFF"}`;
    if(selectReuse){$("ruleChoiceReuse").checked=true;$("ruleChoiceCustom").checked=false;applyRuleSnapshotToHome(lastRoomRules);}
  }else if(selectReuse){$("ruleChoiceReuse").checked=false;$("ruleChoiceCustom").checked=true;}
  setRuleChoiceMode();
}
function setRuleChoiceMode(){
  const reuse=$("ruleChoiceReuse").checked&&!!lastRoomRules;
  $("homeRuleFields").disabled=reuse;
  $("homeRuleFields").classList.toggle("rules-locked",reuse);
}
function initialiseHomeNgSettings(){
  let settings={...CARD_DEFAULTS};
  const saved=readLastRoomRules()?.ngSettings;
  try{const local=JSON.parse(localStorage.getItem("indianMahjongNgSettings")||"null");settings={...settings,...(saved||local||{})};}catch{}
  $("homeNgEditor").innerHTML=CARD_NAMES.map(n=>`<label class="home-ng-item"><span>${esc(n)}</span><select data-home-ng="${esc(n)}"><option value="0">0枚</option><option value="1">1枚</option><option value="2">2枚</option></select></label>`).join("");
  CARD_NAMES.forEach(n=>{const el=$("homeNgEditor").querySelector(`select[data-home-ng="${CSS.escape(n)}"]`);el.value=String(settings[n]??CARD_DEFAULTS[n]);});
  $("homeNgEditor").addEventListener("change",saveHomeNgSettings);
  $("capacity").addEventListener("change",saveHomeNgSettings);
  saveHomeNgSettings();
}
function saveHomeNgSettings(){
  const settings=Object.fromEntries(CARD_NAMES.map(n=>[n,Number($("homeNgEditor").querySelector(`select[data-home-ng="${CSS.escape(n)}"]`)?.value??0)]));
  const total=countCards(settings),minimum=Number($("capacity").value);
  $("homeNgMessage").textContent=`設定合計：${total}枚（${minimum}人対戦には最低${minimum}枚必要）`;
  $("homeNgMessage").style.color=total>=minimum?"var(--muted)":"#ff8880";
  localStorage.setItem("indianMahjongNgSettings",JSON.stringify(settings));
  return total>=minimum;
}
function snapshotRoomRules(room){
  return {
    capacity:Number(room.capacity),gameMode:room.game_mode||"tonpu",exchangeEnabled:room.exchange_enabled===true,
    ngSettings:room.ng_card_settings||{...CARD_DEFAULTS},
    chanceEnabled:room.chance_enabled===true,
    chanceGlobalEnabled:room.chance_global_effects_enabled===true,
    chanceCards:room.chance_card_settings||{...CHANCE_DEFAULTS},
    chanceProbabilities:migrateChanceProbabilities(room.chance_probabilities||CHANCE_MODES.normal)
  };
}
async function persistRoomRulesSnapshot(room){
  if(!currentUser||!room)return;
  const rules=snapshotRoomRules(room),key=JSON.stringify(rules);
  if(localStorage.getItem("indianMahjongLastRoomRules")!==key)localStorage.setItem("indianMahjongLastRoomRules",key);
  if(rulePresetWriteKey===key)return;
  localStorage.setItem("indianMahjongNgSettings",JSON.stringify(rules.ngSettings));
  localStorage.setItem("indianMahjongChanceSettings",JSON.stringify({mode:probabilityMode(rules.chanceProbabilities),enabled:rules.chanceEnabled,globalEnabled:rules.chanceGlobalEnabled,cards:rules.chanceCards,probabilities:rules.chanceProbabilities}));
  lastRoomRules=rules;
  try{
    if(rulePresetWriteKey===key)return;
    rulePresetWriteKey=key;
    const {error}=await client.from("player_rule_presets").upsert({user_id:currentUser.id,rules,updated_at:new Date().toISOString()},{onConflict:"user_id"});
    if(error)throw error;
  }catch(e){console.warn("ルール保存エラー（端末内には保存済み）",e);}
}
async function loadPlayerRulePreset(){
  try{
    const {data,error}=await withConnectionTimeout(client.from("player_rule_presets").select("rules").eq("user_id",currentUser.id).maybeSingle(),8000,"共有ルール設定の読み込みがタイムアウトしました");
    if(error)throw error;
    if(data?.rules){lastRoomRules=data.rules;const key=JSON.stringify(data.rules);localStorage.setItem("indianMahjongLastRoomRules",key);rulePresetWriteKey=key;}
  }catch(e){console.warn("共有ルール設定を読み込めません。端末内の保存内容を使用します。",e);lastRoomRules=readLastRoomRules();}
}

function homeChanceConfig(){
  const probabilities={超大当たり:Number($("homeProbSuper").value),大当たり:Number($("homeProbBig").value),中当たり:Number($("homeProbMedium").value),小当たり:Number($("homeProbSmall").value),ハズレ:Number($("homeProbLose").value),大外れ:Number($("homeProbBust").value)};
  return {mode:$("homeChanceMode").value,enabled:$("homeChanceEnabled").checked,globalEnabled:$("homeChanceGlobalEnabled").checked,cards:Object.fromEntries(CHANCE_CARDS.map(([n])=>[n,!!$("homeChanceEditor").querySelector(`input[data-home-chance="${CSS.escape(n)}"]`)?.checked])),probabilities};
}
function saveHomeChanceConfig(){
  const config=homeChanceConfig(),values=Object.values(config.probabilities);
  const valid=values.every(v=>Number.isInteger(v)&&v>=0&&v<=100)&&values.reduce((a,b)=>a+b,0)===100;
  const count=countEligibleChanceCards(config.cards,config.globalEnabled);
  if(!valid){$("homeChanceMessage").textContent=`抽選対象：${count}/14種類。抽選確率の合計を100%にしてください。`;return false;}
  if(config.enabled&&count<6){$("homeChanceMessage").textContent=`抽選対象：${count}/14種類。チャンスカードONの場合は最低6種類必要です。全体効果カードを使う場合は全体効果をONにしてください。`;return false;}
  localStorage.setItem("indianMahjongChanceSettings",JSON.stringify(config));
  $("homeChanceMessage").textContent=`抽選対象：${count}/14種類。設定を保存しました。次に作成するルームへ引き継がれます。`;
  return true;
}
function initializeHomeChanceSettings(){
  let config={enabled:false,globalEnabled:false,cards:{...CHANCE_DEFAULTS},probabilities:{...CHANCE_MODES.normal},mode:"normal"};
  try{
    const saved=JSON.parse(localStorage.getItem("indianMahjongChanceSettings")||"null");
    if(saved){
      const migrated=migrateChanceProbabilities(saved.probabilities||{});
      config={...config,...saved,cards:{...config.cards,...(saved.cards||{})},probabilities:migrated};
    }
  }catch(e){console.warn("チャンスカード設定を読み込めません",e);}
  $("homeChanceEnabled").checked=!!config.enabled;
  $("homeChanceGlobalEnabled").checked=!!config.globalEnabled;
  $("homeChanceEditor").innerHTML=CHANCE_CARDS.map(card=>chanceCardMarkup(card,"home-chance",config.cards[card[0]]!==false)).join("");
  if(!config.mode||config.mode==="normal"&&probabilityMode(config.probabilities)==="custom")config.mode=probabilityMode(config.probabilities);
  $("homeChanceMode").value=config.mode||probabilityMode(config.probabilities);
  setProbabilityInputs("homeProb",config.probabilities);
  $("homeChanceMode").addEventListener("change",()=>{const p=CHANCE_MODES[$("homeChanceMode").value];if(p)setProbabilityInputs("homeProb",p);saveHomeChanceConfig();});
  $("homeChanceSettings").addEventListener("change",e=>{
    if(e.target.id.startsWith("homeProb")){
      const index=["homeProbSuper","homeProbBig","homeProbMedium","homeProbSmall","homeProbLose","homeProbBust"].indexOf(e.target.id);
      if(index>=0){const next=applyChanceProbabilityInput("homeProb",index,homeChanceConfig().probabilities);if(!next)return;}
      $("homeChanceMode").value=probabilityMode(homeChanceConfig().probabilities);
    }
    saveHomeChanceConfig();
  });
  $("homeChanceSettings").addEventListener("input",e=>{
    if(e.target.id.startsWith("homeProb"))return;
    saveHomeChanceConfig();
  });
  saveHomeChanceConfig();
}
async function initialize(){
  window.__mahjongAppBooted=true;
  if(window.__mahjongAppBootTimer){clearTimeout(window.__mahjongAppBootTimer);window.__mahjongAppBootTimer=null;}
  try{
    $("connectionStatus").textContent="接続中…";
    await withConnectionTimeout(ensureAuthenticatedSession(),12000,"ログイン接続がタイムアウトしました。通信状態を確認して再試行してください");
    $("connectionStatus").textContent="認証済み・設定読込中…";
    const savedName=localStorage.getItem("indianMahjongName");if(savedName)$("name").value=savedName;
    const savedCapacity=localStorage.getItem("indianMahjongCapacity");if(savedCapacity)$("capacity").value=savedCapacity;
    const savedMode=localStorage.getItem("indianMahjongMode");if(savedMode)$("gameMode").value=savedMode;
    const savedExchange=localStorage.getItem("indianMahjongExchange");if(savedExchange!==null)$("exchangeEnabled").checked=savedExchange==="true";
    await loadPlayerRulePreset();
    initializeHomeChanceSettings();
    initialiseHomeNgSettings();
    initialiseRuleChoice();
    const inviteCode=readInviteRoomCode(window.location.search);if(inviteCode){$("joinCode").value=inviteCode;notify("招待リンクからルーム番号を読み込みました。名前を入力して参加してください");}const savedCode=sessionStorage.getItem("indianMahjongRoom");if(savedCode)showResumeOption(savedCode);
    $("connectionStatus").textContent="オンライン";window.__mahjongAppReady=true;if($("retryConnectionButton"))$("retryConnectionButton").hidden=true;message("接続準備完了");
  }catch(e){console.error(e);window.__mahjongAppReady=false;$("connectionStatus").textContent="接続エラー";if($("retryConnectionButton"))$("retryConnectionButton").hidden=false;message("ログインエラー："+e.message);}
}
function showResumeOption(code){
  $("resumeRoomCode").textContent=code;
  $("resumePanel").hidden=false;
}
async function resumeRoom(){
  const code=sessionStorage.getItem("indianMahjongRoom");
  if(!code){$("resumePanel").hidden=true;notify("戻れるルームがありません");return;}
  if(busy)return;busy=true;$("resumeButton").disabled=true;
  try{await waitLogin();await enterRoom(code,true);}
  catch(e){console.error(e);notify("ルームに戻れません："+e.message);}
  finally{busy=false;$("resumeButton").disabled=false;}
}
function returnToHome(event){
  event?.preventDefault();
  const code=currentCode||sessionStorage.getItem("indianMahjongRoom");
  if(refreshTimer)clearInterval(refreshTimer);refreshTimer=null;closeChanceChannel();chanceDraws=[];chanceActiveCards=[];chanceActiveRoundNo=0;chanceActiveHalfNo=0;
  currentCode=null;currentRoom=null;players=[];cards=[];latestResult=null;events=[];chanceDrawRequested=false;chanceUsedPlayerIds=new Set();
  $("gamePanel").hidden=true;$("loginPanel").hidden=false;
  if(code)showResumeOption(code);
  refreshRuleChoiceFromSaved(true);
  window.scrollTo({top:0,behavior:"smooth"});
}
async function getOrCreateAuthSession(auth){
  let session=null;
  try{
    const result=await auth.getSession();
    if(!result.error)session=result.data?.session||null;
  }catch(e){console.warn("保存済みログイン状態を確認できません。新規ログインを試します",e);}
  if(!session?.access_token||!session?.user?.id){
    const result=await auth.signInAnonymously();
    if(result.error)throw new Error("この端末の匿名ログインに失敗しました："+result.error.message);
    session=result.data?.session||null;
  }
  if(!session?.access_token||!session?.user?.id)throw new Error("ログイン情報を作成できませんでした。ブラウザのサイトデータ保存を許可して再読み込みしてください");
  return session;
}
let authSessionPromise=null;
function withConnectionTimeout(promise,milliseconds,messageText){
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(messageText)),milliseconds);})
  ]).finally(()=>clearTimeout(timer));
}
async function ensureAuthenticatedSession(){
  if(authSessionPromise)return authSessionPromise;
  authSessionPromise=(async()=>{
    const session=await getOrCreateAuthSession(client.auth);
    currentUser=session.user;
    return session;
  })();
  try{return await authSessionPromise;}
  finally{authSessionPromise=null;}
}
client.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;});
async function rpcWithAuth(functionName,args){
  await withConnectionTimeout(ensureAuthenticatedSession(),12000,"ログイン接続がタイムアウトしました。通信状態を確認して再試行してください");
  let result=await withConnectionTimeout(client["rpc"](functionName,args),15000,"サーバー応答がタイムアウトしました。通信状態を確認して再試行してください");
  const status=Number(result.error?.status||0);
  if(result.error&&(status===401||result.error.code==="PGRST301")){
    console.warn("認証切れを検出したため匿名ログインを更新します",result.error);
    await withConnectionTimeout(client.auth.signOut({scope:"local"}),8000,"ログイン情報の更新がタイムアウトしました");
    await withConnectionTimeout(ensureAuthenticatedSession(),12000,"ログイン情報の再取得がタイムアウトしました");
    result=await withConnectionTimeout(client["rpc"](functionName,args),15000,"サーバー応答がタイムアウトしました。通信状態を確認して再試行してください");
  }
  return result;
}
async function waitLogin(){await withConnectionTimeout(ensureAuthenticatedSession(),12000,"ログイン接続がタイムアウトしました。通信状態を確認して再試行してください");}
function getName(){const n=$("name").value.trim();if(!n){notify("プレイヤー名を入力してください");return null;}localStorage.setItem("indianMahjongName",n);return n;}

async function createRoom(){
  if(busy){notify("別の処理が完了するまでお待ちください");return;}
  const name=getName();if(!name)return;
  if($("ruleChoiceReuse").checked&&lastRoomRules)applyRuleSnapshotToHome(lastRoomRules);
  if(!saveHomeChanceConfig()){
    $("homeChanceSettings").open=true;
    notify("チャンスカード設定を確認してください。抽選確率の合計は100%必要です");
    return;
  }
  if(!saveHomeNgSettings()){
    $("homeNgSettings").open=true;
    const total=countCards(Object.fromEntries(CARD_NAMES.map(n=>[n,Number($("homeNgEditor").querySelector(`select[data-home-ng="${CSS.escape(n)}"]`)?.value??0)])));
    notify(`NGカードが不足しています（現在${total}枚／必要${Number($("capacity").value)}枚以上）`);
    return;
  }
  const creationNg=localStorage.getItem("indianMahjongNgSettings");
  const creationChance=localStorage.getItem("indianMahjongChanceSettings");
  let createdRoomCode=null;
  busy=true;$("createButton").disabled=true;
  notify("ルームを作成しています…");
  try{
    await waitLogin();
    const {data,error}=await rpcWithAuth("create_game_room",{
      p_capacity:Number($("capacity").value),
      p_name:name,
      p_exchange_enabled:$("exchangeEnabled").checked,
      p_game_mode:$("gameMode").value
    });
    if(error)throw error;
    createdRoomCode=String(data??"").trim();
    if(!/^\d{6}$/.test(createdRoomCode))throw new Error("サーバーから有効な6桁のルーム番号が返されませんでした");
    localStorage.setItem("indianMahjongCapacity",$("capacity").value);
    localStorage.setItem("indianMahjongMode",$("gameMode").value);
    localStorage.setItem("indianMahjongExchange",String($("exchangeEnabled").checked));
    sessionStorage.setItem("indianMahjongRoom",createdRoomCode);
    await enterRoom(createdRoomCode);
    if(creationNg)localStorage.setItem("indianMahjongNgSettings",creationNg);
    if(creationChance)localStorage.setItem("indianMahjongChanceSettings",creationChance);
    await applySavedHostSettings();
    notify("ルームを作成しました");
  }catch(e){
    console.error(e);
    if(createdRoomCode){
      sessionStorage.setItem("indianMahjongRoom",createdRoomCode);
      showResumeOption(createdRoomCode);
      notify(`ルーム番号${createdRoomCode}は作成済みです。入室処理に失敗しました：${e.message}`);
    }else{
      notify("ルーム作成エラー："+(e?.message||String(e)));
    }
  }finally{
    busy=false;$("createButton").disabled=false;
  }
}
async function applySavedHostSettings(){
  const ngRaw=localStorage.getItem("indianMahjongNgSettings");
  if(ngRaw){
    try{
      const ng=JSON.parse(ngRaw);
      if(CARD_NAMES.every(n=>Number.isInteger(ng[n])&&ng[n]>=0&&ng[n]<=2)&&countCards(ng)>=Number(currentRoom.capacity)){
        const {error}=await rpcWithAuth("set_game_card_settings",{p_code:currentCode,p_settings:ng});
        if(error)throw error;
      }
    }catch(e){console.warn("前回のNG設定を引き継げませんでした",e);}
  }
  const chanceRaw=localStorage.getItem("indianMahjongChanceSettings");
  if(chanceRaw){
    try{
      const p=JSON.parse(chanceRaw);
      const {error}=await rpcWithAuth("set_game_chance_settings",{p_code:currentCode,p_enabled:!!p.enabled,p_global_enabled:!!p.globalEnabled,p_cards:p.cards,p_probabilities:p.probabilities});
      if(error)throw error;
    }catch(e){console.warn("前回のチャンスカード設定を引き継げませんでした",e);}
  }
  await refreshRoom();
}
function normalizeRoomCode(value){return String(value??"").replace(/\D/g,"").slice(0,6);}
async function joinRoom(){
  if(busy)return;
  const name=getName();if(!name)return;
  const code=normalizeRoomCode($("joinCode").value);
  $("joinCode").value=code;
  if(!/^\d{6}$/.test(code)){notify("ルーム番号は数字6桁で入力してください");$("joinCode").focus();return;}
  busy=true;$("joinButton").disabled=true;
  try{
    await waitLogin();
    const {error}=await rpcWithAuth("join_game_room",{p_code:code,p_name:name});
    if(error)throw error;
    await enterRoom(code);
    notify("ルームに参加しました");
  }catch(e){console.error(e);notify("参加できません："+e.message);}
  finally{busy=false;$("joinButton").disabled=false;}
}
async function enterRoom(code,reconnect=false){
  closeChanceChannel();
  currentCode=String(code);sessionStorage.setItem("indianMahjongRoom",currentCode);
  chanceDraws=[];chanceUsedPlayerIds=new Set();chanceActiveCards=[];chanceActiveRoundNo=0;chanceActiveHalfNo=0;
  settingsDirty=false;chanceDirty=false;lastSettingsKey="";lastChanceKey="";chanceDrawRequested=false;
  $("loginPanel").hidden=true;$("gamePanel").hidden=false;$("roomCode").textContent=currentCode;
  await refreshRoom();
  subscribeChanceChannel();
  if(refreshTimer)clearInterval(refreshTimer);
  refreshTimer=setInterval(refreshRoom,2500);
  if(reconnect)notify("前回のルームに再接続しました");
}
function refreshRoom(force=false){
  if(refreshPromise){
    if(!force)return refreshPromise;
    const queued=refreshPromise.catch(()=>{}).then(()=>performRoomRefresh());
    refreshPromise=queued;
    return queued.finally(()=>{if(refreshPromise===queued)refreshPromise=null;});
  }
  const task=performRoomRefresh();
  refreshPromise=task;
  return task.finally(()=>{if(refreshPromise===task)refreshPromise=null;});
}
async function performRoomRefresh(){
  if(!currentCode)return;
  const requestedCode=currentCode;
  refreshing=true;
  try{
    const {data,error}=await rpcWithAuth("get_game_state",{p_code:requestedCode});if(error)throw error;
    if(currentCode!==requestedCode)return;
    if(!data?.room)throw new Error("ルームが見つかりません");
    currentRoom=data.room;players=data.players||[];cards=data.cards||[];latestResult=data.latest_result||null;events=data.events||[];
    const roomId=currentRoom.id,halfNo=currentRoom.half_no;
    chanceActiveCards=[];
    chanceActiveRoundNo=Number(currentRoom.round_no);
    chanceActiveHalfNo=Number(halfNo);
    const {data:chanceRows,error:chanceRowsError}=await withConnectionTimeout(client.from("game_events")
      .select("id,player_id,half_no,event_type,payload,created_at")
      .eq("room_id",roomId).eq("half_no",halfNo)
      .in("event_type",["chance_card_drawn","chance_card_use_locked","chance_cards_activated","game_started","game_finished"])
      .order("created_at",{ascending:true}),8000,"チャンスカード履歴の読み込みがタイムアウトしました");
    if(currentCode!==requestedCode)return;
    if(!chanceRowsError){
      chanceActiveCards=chanceCardsActiveForRound(chanceRows,halfNo,currentRoom.round_no);
      const fresh=(chanceRows||[]).filter(x=>x.event_type==="chance_card_drawn").map(chanceDrawFromRow);
      const ids=new Set(fresh.map(x=>x.id));
      chanceDraws=[...fresh,...chanceDraws.filter(x=>x.half_no===halfNo&&!ids.has(x.id))];
      chanceUsedPlayerIds=new Set();
      (chanceRows||[]).filter(x=>x.event_type==="chance_card_use_locked").forEach(x=>{
        const roundNo=Number(x.payload?.round_no);
        if(Number.isInteger(roundNo)&&roundNo>0)chanceUseLockedRounds.add(String(roomId)+":"+String(x.half_no)+":"+roundNo);
      });
      try{
        const ownChoice=await rpcWithAuth("get_chance_card_use_choice",{p_code:requestedCode});
        if(currentCode!==requestedCode)return;
        chanceDrawRequested=!ownChoice.error&&ownChoice.data?.selected===true;
      }catch(choiceError){
        console.warn("チャンスカード予約状態の同期に失敗しました。ゲーム結果の更新は続行します",choiceError);
      }
      (chanceRows||[]).filter(x=>x.event_type==="chance_cards_activated").forEach(x=>
        (Array.isArray(x.payload?.cards)?x.payload.cards:[]).forEach(card=>{if(card.player_id)chanceUsedPlayerIds.add(card.player_id);})
      );
      const replayWindowMs=120000;
      (chanceRows||[]).forEach(x=>{
        const age=Date.now()-Date.parse(x.created_at||"");
        if(!Number.isFinite(age)||age<0||age>replayWindowMs)return;
        if(x.event_type==="chance_cards_activated"){
          showChanceUseReveal(x.payload,chanceActivationKey(x.payload,x.half_no),x.created_at);
        }else if(x.event_type==="game_started"||x.event_type==="game_finished"){
          showGameLifecycleReveal(x);
        }
      });
    }
    else console.warn("チャンスカード履歴を取得できません",chanceRowsError);
    persistRoomRulesSnapshot(currentRoom);
    if(currentCode!==requestedCode)return;
    if(!players.some(p=>p.user_id===currentUser.id)){leaveLocal("ルームから退出しています");return;}
    render();announceEvents();
  }catch(e){
    console.error(e);
    if(/ルームが見つかりません|ルーム参加者ではありません/.test(e.message||"")){
      leaveLocal(/参加者ではありません/.test(e.message)?"ルームから退出しています":"ホストがルームを解散しました");
      return;
    }
    message("通信エラー："+e.message);$("connectionStatus").textContent="再接続中…";
  }
  finally{refreshing=false;}
}
function chanceCardsActiveForRound(rows,halfNo,roundNo){
  return (rows||[])
    .filter(row=>row?.event_type==="chance_cards_activated"&&
      Number(row.half_no)===Number(halfNo)&&
      Number(row.payload?.to_round)===Number(roundNo))
    .sort((a,b)=>Date.parse(a.created_at||"")-Date.parse(b.created_at||""))
    .flatMap(row=>Array.isArray(row.payload?.cards)?row.payload.cards:[]);
}
function chanceDrawFromRow(row){
  const p=row?.payload||{};
  return {id:row.id,player_id:row.player_id,half_no:row.half_no,created_at:row.created_at,
    card_name:p.card_name,tier:p.tier,effect_text:p.effect_text,emoji:p.emoji,player_name:p.player_name};
}
function closeChanceChannel(){
  if(chanceChannel){client.removeChannel(chanceChannel);chanceChannel=null;}
  chanceRealtimeReady=false;
  chanceRevealQueue=[];chanceRevealPlaying=false;
  clearChanceRevealTimers();
  if(chanceUseRevealTimer){clearTimeout(chanceUseRevealTimer);chanceUseRevealTimer=null;}
  if(chanceUseRevealStartTimer){clearTimeout(chanceUseRevealStartTimer);chanceUseRevealStartTimer=null;}
  chanceUsePendingCardReveal=null;
  if(gameLifecycleStartTimer){clearTimeout(gameLifecycleStartTimer);gameLifecycleStartTimer=null;}
  if(gameLifecycleTimer){clearTimeout(gameLifecycleTimer);gameLifecycleTimer=null;}
  const lifecycleOverlay=$("gameLifecycleReveal");if(lifecycleOverlay){lifecycleOverlay.classList.remove("active");lifecycleOverlay.hidden=true;lifecycleOverlay.innerHTML="";}
  const useOverlay=$("chanceUseReveal");if(useOverlay){useOverlay.classList.remove("active");useOverlay.hidden=true;useOverlay.innerHTML="";}
  const overlay=$("chanceReveal");
  if(overlay){overlay.classList.remove("active","revealed");overlay.hidden=true;overlay.innerHTML="";}
}
function subscribeChanceChannel(){
  if(chanceChannel){client.removeChannel(chanceChannel);chanceChannel=null;}
  chanceRealtimeReady=false;
  if(!currentRoom?.id)return;
  chanceChannel=client.channel("chance-draws-"+currentRoom.id)
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"game_events",filter:"room_id=eq."+currentRoom.id},payload=>{
      const row=payload.new;
      if(Number(row?.half_no)!==Number(currentRoom?.half_no))return;
      if(row.event_type==="chance_card_drawn"){
        const draw=chanceDrawFromRow(row);
        if(!chanceDraws.some(x=>x.id===draw.id))chanceDraws=[...chanceDraws,draw];
        renderChanceDraw();
      }else if(row.event_type==="chance_card_use_locked"){
        const roundNo=Number(row.payload?.round_no);
        if(Number.isInteger(roundNo)&&roundNo>0)chanceUseLockedRounds.add(String(currentRoom.id)+":"+String(row.half_no)+":"+roundNo);
        renderChanceDraw();
      }else if(row.event_type==="chance_cards_activated"){
        showChanceUseReveal(row.payload,chanceActivationKey(row.payload,row.half_no),row.created_at);
      }else if(row.event_type==="game_started"||row.event_type==="game_finished"){
        showGameLifecycleReveal(row);
      }
    }).subscribe(status=>{
      chanceRealtimeReady=status==="SUBSCRIBED";
      renderChanceDraw();
    });
}
function showChanceReveal(draw){
  if(!draw?.id||shownChanceEventIds.has(draw.id))return;
  shownChanceEventIds.add(draw.id);
  chanceRevealQueue.push(draw);
  playChanceRevealQueue();
}
function playChanceRevealQueue(){
  if(chanceRevealPlaying||!chanceRevealQueue.length)return;
  const draw=chanceRevealQueue.shift();
  const overlay=$("chanceReveal");
  if(!overlay){chanceRevealQueue=[];return;}
  const name=draw.card_name||"";
  const legendary=["超大当たり","道連れ"].includes(name);
  const jackpot=["大当たり","ハズレ"].includes(name);
  const meta=typeof CHANCE_CARDS!=="undefined"?CHANCE_CARDS.find(card=>card[0]===name):null;
  const rarity=meta?.[2]||"中当たり";
  const positive=["超大当たり","大当たり"].includes(name)||["大当たり","中当たり","小当たり"].includes(rarity);
  const theme=legendary?(name==="超大当たり"?"legendary-win":"legendary-loss"):jackpot?(name==="大当たり"?"jackpot-win":"jackpot-loss"):positive?"fortune":"misfortune";
  const pluton=name==="超大当たり";
  chanceRevealPlaying=true;
  const runId=chanceRevealRunId;
  const legacySide=["超大当たり","大当たり"].includes(name)?"heaven":["ハズレ","道連れ"].includes(name)?"hell":"";
  const grade=legendary?"premium":jackpot?"hot":positive?"chance":"normal";
  overlay.className="chance-reveal "+theme+" "+grade+(legacySide?" "+legacySide:"")+(pluton?" pluton":" regular");
  overlay.onclick=event=>{event.preventDefault();event.stopPropagation();dismissChanceReveal();};
  overlay.setAttribute("aria-label","タップまたはクリックで閉じる");
  overlay.innerHTML=`<div class="chance-reveal-backdrop"></div>
    <div class="chance-scanline" aria-hidden="true"></div>
    <div class="chance-hold-indicator" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="chance-reveal-embers" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="chance-pluton-word" aria-hidden="true">プチュン</div>
    <div class="chance-reveal-content">
      <div class="chance-reveal-kicker">${legendary?"PREMIUM CHANCE":jackpot?"FEVER CHANCE":positive?"CHANCE UP":"LAST CHANCE"}</div>
      <div class="chance-reveal-player">${esc(draw.player_name||"プレイヤー")} が引いた！</div>
      <div class="chance-signal" aria-hidden="true"><span></span><b></b><i></i></div>
      <div class="chance-aura" aria-hidden="true">${positive?"✦　✧　✦":"◆　✧　◆"}</div>
      <div class="chance-card-frame"><span class="chance-card-corner top-left">✦</span><span class="chance-card-corner top-right">✦</span>${chanceCardArtMarkup(name)}<span class="chance-card-corner bottom-left">✦</span><span class="chance-card-corner bottom-right">✦</span></div>
      <h2>${esc(chanceCardDisplayName(name||"チャンスカード"))}</h2>
      <p class="chance-reveal-effect">${esc(draw.effect_text||"")}</p>
      <div class="chance-reveal-seal">${legendary?"運命が動く":jackpot?"FEVER!!":positive?"チャンス到来":"まさかの展開"}</div>
    </div>`;
  overlay.hidden=false;
  const startDelay=sharedEventStartDelay(draw.created_at);
  const phase=(className)=>{if(runId===chanceRevealRunId)overlay.classList.add(className);};
  chanceRevealTimers.push(setTimeout(()=>{
    if(runId!==chanceRevealRunId)return;
    requestAnimationFrame(()=>overlay.classList.add("active"));
    if(!pluton)playChanceAnticipationSound(grade);
  },startDelay));
  const teaseDelay=startDelay+(pluton?560:grade==="hot"?420:700);
  chanceRevealTimers.push(setTimeout(()=>{
    if(runId!==chanceRevealRunId)return;
    phase("tease");
    if(pluton)playPlutonSound();
  },teaseDelay));
  // Ultra jackpot sequence: blackout/pluton sting first, then the seven-flash-style
  // jackpot fanfare starts on its own; reveal the card only after that sound is underway.
  const sevenFlashDelay=startDelay+2350;
  const revealDelay=startDelay+(pluton?3000:grade==="hot"?1120:1480);
  const duration=startDelay+(pluton?13200:grade==="hot"?5700:5300);
  if(pluton){
    chanceRevealTimers.push(setTimeout(()=>{
      if(runId!==chanceRevealRunId)return;
      playChanceOutcomeSound(name);
    },sevenFlashDelay));
  }
  chanceRevealTimers.push(setTimeout(()=>{
    if(runId!==chanceRevealRunId)return;
    overlay.classList.add("revealed");
    if(!pluton)playChanceOutcomeSound(name);
  },revealDelay));
  chanceRevealTimers.push(setTimeout(()=>{
    if(runId!==chanceRevealRunId)return;
    stopChanceRevealAudio();
    overlay.classList.remove("active","tease","revealed");
    overlay.hidden=true;
    chanceRevealPlaying=false;
    chanceRevealTimers=[];
    playChanceRevealQueue();
  },duration));
}
function isChanceDrawPanelAvailable(room){return room?.chance_enabled===true&&!room?.half_finished;}
function renderChanceDraw(){
  const panel=$("chanceDrawPanel");
  if(!panel||!currentRoom)return;
  const available=isChanceDrawPanelAvailable(currentRoom);
  panel.hidden=!available;
  if(!available)return;

  const revealed=isRevealed();
  const own=chanceDraws.find(d=>d.player_id===me()?.id);
  const maxHands=players.length===3?3:4;
  const finalHandWithoutGuaranteedRepeat=Number(currentRoom.hand_no)>=maxHands&&
    (currentRoom.game_mode==="tonpu"||currentRoom.wind==="南");

  const canReserve=!revealed&&!own&&!chanceDrawRequested&&!finalHandWithoutGuaranteedRepeat;
  $("drawChanceButton").hidden=!canReserve;
  $("drawChanceButton").disabled=busy||!isDealt()||!chanceRealtimeReady;
  $("drawChanceButton").textContent=!isDealt()?"対局開始後に予約できます":
    chanceRealtimeReady?"チャンスカードを引く":"同期接続中…";

  $("chanceDrawHint").textContent=own
    ?"このゲームのチャンスカードは抽選済みです。効果は発動した局で適用されます。"
    :chanceDrawRequested
      ?"抽選を予約しました。次局開始時にカードが抽選・公開され、その局で効果が必ず発動します。"
      :finalHandWithoutGuaranteedRepeat
        ?"最終局では次局がないため予約できません。"
        :!isDealt()
          ?"チャンスカードは対局開始後に各プレイヤー1回だけ予約できます。"
          :revealed
            ?"次局への進行をお待ちください。"
            :chanceRealtimeReady
              ?"ボタンを押すと次局の抽選を予約します。カードの抽選・公開・効果発動は次局開始時です。"
              :"全員への演出同期接続を確認しています。";

  $("chanceDrawResults").innerHTML=chanceDraws.length
    ?chanceDraws.map(d=>{
      const used=chanceUsedPlayerIds.has(d.player_id);
      const status=used
        ?'<em class="chance-use-status selected">このゲームで発動済み</em>'
        :'<em class="chance-use-status">次局で発動</em>';
      return `<div class="chance-draw-result"><strong>${esc(d.player_name||"プレイヤー")}</strong><span>${esc(chanceCardDisplayName(d.card_name||""))}</span><small>${esc(d.effect_text||"")}</small>${status}</div>`;
    }).join("")
    :"<p class=\"help-text\">抽選結果は次局開始時に公開されます。</p>";
}

async function drawChanceCard(){
  if(busy||!currentCode||chanceDrawRequested)return;
  if(!chanceRealtimeReady){notify("全員への演出同期接続を確認中です。少し待ってから予約してください");return;}
  busy=true;
  $("drawChanceButton").disabled=true;
  try{
    const {error}=await rpcWithAuth("draw_chance_card",{p_code:currentCode});
    if(error)throw error;
    chanceDrawRequested=true;
    await refreshRoom();
    renderChanceDraw();
    notify("次局開始時にチャンスカードを抽選し、その局で効果を発動します。");
  }catch(e){
    notify("チャンスカード抽選予約エラー："+e.message);
    await refreshRoom();
  }finally{
    busy=false;
    renderChanceDraw();
  }
}
function announceEvents(){
  const e=events[0];
  events.filter(x=>x.event_type==="chance_cards_activated").forEach(x=>
    showChanceUseReveal(x.payload,chanceActivationKey(x.payload,currentRoom?.half_no))
  );
  if(!e)return;
  const stamp=e.event_type+":"+e.created_at;
  if(lastEventId&&lastEventId!==stamp&&e.event_type==="host_transferred")notify("ホストが"+(e.payload?.new_host||"別のプレイヤー")+"に移譲されました");
  if(lastEventId&&lastEventId!==stamp&&e.event_type==="ng_card_exchanged")notify((e.payload?.player_name||"プレイヤー")+"がNGカードを交換しました");
  lastEventId=stamp;
}

function renderNgSettings(){
  const host=isHost(),canEdit=host&&!isDealt();
  $("ngSettings").hidden=!canEdit;
  if(!host){renderNgDisplay(savedCards());return;}
  const saved=savedCards(),key=JSON.stringify(saved);
  if(!settingsDirty&&key!==lastSettingsKey){
    editingSettings={...saved};lastSettingsKey=key;
    $("ngEditor").innerHTML=CARD_NAMES.map(n=>`<div class="ng-item">${esc(n)}<select data-card="${esc(n)}" class="card-count-select" ${canEdit?"":"disabled"}><option value="0" ${editingSettings[n]===0?"selected":""}>0枚</option><option value="1" ${editingSettings[n]===1?"selected":""}>1枚</option><option value="2" ${editingSettings[n]===2?"selected":""}>2枚</option></select></div>`).join("");
    $("ngEditor").querySelectorAll("select").forEach(s=>s.addEventListener("change",()=>{editingSettings[s.dataset.card]=Number(s.value);settingsDirty=true;updateSettingsTotal();renderNgDisplay(editingSettings);}));
  }else $("ngEditor").querySelectorAll("select").forEach(s=>s.disabled=!canEdit);
  $("saveSettingsButton").hidden=!canEdit;
  $("saveSettingsButton").disabled=!canEdit||!settingsDirty||countCards(editingSettings)<players.length;
  $("settingMessage").textContent=!canEdit?"対局中は設定を変更できません":settingsDirty?"未保存の変更があります":"設定は保存されています";
  updateSettingsTotal();renderNgDisplay(settingsDirty?editingSettings:saved);
}
function updateSettingsTotal(){
  const total=countCards(editingSettings),minimum=Number(currentRoom?.capacity||4),valid=total>=minimum;
  $("totalCount").textContent=total+"枚";$("totalCount").style.color=valid?"#e9c878":"#ff8880";
  $("minimumCount").textContent="最低"+minimum+"枚必要です。"+(valid?"":"あと"+(minimum-total)+"枚必要です。");
  $("saveSettingsButton").disabled=!valid||!settingsDirty||!isHost()||isDealt();
}
function renderNgDisplay(settings){
  $("ngDisplay").innerHTML=CARD_NAMES.map(n=>`<div class="ng-item">${esc(n)}<small class="ng-count">${Number(settings[n]||0)}枚</small></div>`).join("");
  $("ngNote").textContent="設定合計："+countCards(settings)+"枚。配布時は各プレイヤーに重複なしで1枚ずつ配ります。";
}
async function saveCardSettings(){
  if(busy||!isHost())return;if(isDealt()){notify("対局開始後は設定を変更できません");return;}
  if(countCards(editingSettings)<Number(currentRoom.capacity)){notify("NGカード枚数が不足しています");return;}
  busy=true;$("saveSettingsButton").disabled=true;
  try{const {error}=await rpcWithAuth("set_game_card_settings",{p_code:currentCode,p_settings:editingSettings});if(error)throw error;settingsDirty=false;lastSettingsKey=JSON.stringify(editingSettings);localStorage.setItem("indianMahjongNgSettings",JSON.stringify(editingSettings));await refreshRoom();notify("NGカード設定を保存しました");}
  catch(e){notify("設定保存エラー："+e.message);}finally{busy=false;render();}
}
function renderChanceSettings(){
  const host=isHost(),canEdit=host&&!isDealt();
  $("chanceSettings").hidden=!canEdit;
  const saved=savedChance(),key=JSON.stringify(saved);
  if(!chanceDirty&&key!==lastChanceKey){
    editingChance={...saved};lastChanceKey=key;
    $("chanceEditor").innerHTML=CHANCE_CARDS.map(card=>chanceCardMarkup(card,"chance",editingChance[card[0]],!canEdit)).join("");
    $("chanceEditor").querySelectorAll("input").forEach(i=>i.addEventListener("change",()=>{editingChance[i.dataset.chance]=i.checked;chanceDirty=true;updateChanceCount();}));
  }else $("chanceEditor").querySelectorAll("input").forEach(i=>i.disabled=!canEdit);
  if(!chanceDirty){
    chanceEnabledValue=currentRoom.chance_enabled===true;
    chanceGlobalEnabledValue=currentRoom.chance_global_effects_enabled===true;
    const p={...CHANCE_MODES.normal,...(currentRoom.chance_probabilities||{})};
    chanceProbabilitiesValue=Object.fromEntries(CHANCE_PROBABILITY_KEYS.map(k=>[k,Number(p[k]??CHANCE_MODES.normal[k])]));
  }
  $("chanceEnabled").checked=chanceEnabledValue;
  $("chanceGlobalEnabled").checked=chanceGlobalEnabledValue;
  $("chanceEnabled").disabled=!canEdit;$("chanceGlobalEnabled").disabled=!canEdit;
  setProbabilityInputs("prob",chanceProbabilitiesValue);
  $("chanceMode").value=probabilityMode(chanceProbabilitiesValue);
  ["probSuper","probBig","probMedium","probSmall","probLose","probBust"].forEach(id=>$(id).disabled=!canEdit);
  $("saveChanceButton").hidden=!canEdit;
  updateChanceCount();
}
function updateChanceCount(){
  const activeCards=isHost()?editingChance:savedChance();
  const n=countEligibleChanceCards(activeCards,chanceGlobalEnabledValue);
  const probs=Object.values(chanceProbabilitiesValue);
  const valid=probs.every(v=>Number.isInteger(v)&&v>=0&&v<=100)&&probs.reduce((a,b)=>a+b,0)===100;
  $("chanceCount").textContent=n+"/14種類";
  const enough=!chanceEnabledValue||n>=6;
  $("saveChanceButton").disabled=!enough||!valid||!chanceDirty||!isHost()||isDealt();
  $("chanceMinimum").textContent=!enough?"チャンスカードONの場合は最低6種類必要です":!valid?"抽選確率の合計を100%にしてください":"設定条件を満たしています";
}
async function saveChanceSettings(){
  if(busy||!isHost())return;
  if(isDealt()){notify("対局開始後は設定を変更できません");return;}
  if(chanceEnabledValue&&countEligibleChanceCards(editingChance,chanceGlobalEnabledValue)<6){notify("チャンスカードONの場合は抽選対象を最低6種類にしてください。全体効果カードを使う場合は全体効果をONにしてください");return;}
  if(Object.values(chanceProbabilitiesValue).reduce((a,b)=>a+b,0)!==100){notify("抽選確率の合計を100%にしてください");return;}
  busy=true;
  try{
    const {error}=await rpcWithAuth("set_game_chance_settings",{
      p_code:currentCode,p_enabled:chanceEnabledValue,p_global_enabled:chanceGlobalEnabledValue,
      p_cards:editingChance,p_probabilities:chanceProbabilitiesValue
    });
    if(error)throw error;
    chanceDirty=false;lastChanceKey=JSON.stringify(editingChance);
    localStorage.setItem("indianMahjongChanceSettings",JSON.stringify({enabled:chanceEnabledValue,globalEnabled:chanceGlobalEnabledValue,cards:editingChance,probabilities:chanceProbabilitiesValue}));
    await refreshRoom();notify("チャンスカード設定を保存しました");
  }catch(e){notify("チャンスカード設定エラー："+e.message);}
  finally{busy=false;render();}
}
function selectedResultType(){return document.querySelector('input[name="resultType"]:checked')?.value||"normal";}
function renderWinnerChoices(){
  const root=$("winnerOptions"),prev=root.querySelector('input[name="winnerId"]:checked')?.value;
  root.innerHTML=players.map(p=>`<label class="choice-option"><input type="radio" name="winnerId" value="${esc(p.id)}" ${p.id===prev?"checked":""}><span>${esc(p.display_name)}</span></label>`).join("");
}
function renderResultForm(){
  const show=isHost()&&isDealt()&&!isRevealed()&&!currentRoom.half_finished;
  $("resultPanel").hidden=!show;if(!show)return;renderWinnerChoices();
  const t=selectedResultType();$("winnerGroup").hidden=t==="draw";$("tenpaiGroup").hidden=t!=="draw";
  $("resultPreview").textContent=t==="ng"?"NG和了：支払い対象を確認します。親は交代せず、次局へ進みます。":t==="normal"?"通常和了：親の和了なら連荘、それ以外は親交代します。":"流局：親のテンパイなら連荘、ノーテンなら親交代します。";
}
async function dealCards(){
  if(busy||!isHost())return;if(players.length!==Number(currentRoom.capacity)){notify("全員の参加を待ってください");return;}
  if(settingsDirty||chanceDirty){notify("設定を保存してから開始してください");return;}
  if(currentRoom.half_finished){notify("このゲームは終了しています");return;}
  busy=true;$("dealButton").disabled=true;
  try{const {error}=await rpcWithAuth("deal_game_cards",{p_code:currentCode});if(error)throw error;await refreshRoom();notify("NGカードを配布しました");}
  catch(e){notify("配布エラー："+e.message);}finally{busy=false;await refreshRoom();}
}
async function exchangeCard(){
  const p=me();if(busy||!p)return;if(!currentRoom.exchange_enabled){notify("交換機能はOFFです");return;}
  if(!isDealt()||isRevealed()||currentRoom.half_finished){notify("現在は交換できません");return;}
  if(p.exchange_used){notify("交換権は使用済みです");return;}
  if(!confirm("NGカードを1枚交換しますか？\n交換後のカードもご本人には表示されません。\n交換は1ゲームにつき1回で、取り消せません。"))return;
  busy=true;$("exchangeButton").disabled=true;
  try{const {error}=await rpcWithAuth("exchange_game_card",{p_code:currentCode});if(error)throw error;await refreshRoom();notify("NGカードを交換しました");}
  catch(e){notify("交換できません："+e.message);}finally{busy=false;await refreshRoom();}
}
async function submitResult(){
  if(busy){notify("別の処理が完了するまでお待ちください");return;}
  if(!currentCode||!currentRoom){notify("ルーム情報を確認できません。再接続してください");return;}
  if(!isHost()){notify("結果を確定できるのはホストのみです");return;}

  const type=selectedResultType();
  let winner=null,tenpai=null;
  if(type==="normal"||type==="ng"){
    winner=document.querySelector('input[name="winnerId"]:checked')?.value||"";
    if(!winner||!players.some(player=>player.id===winner)){
      notify("和了者を選択してください");
      return;
    }
  }
  if(type==="draw"){
    const selected=document.querySelector('input[name="dealerTenpai"]:checked');
    if(!selected){notify("親のテンパイ状況を選択してください");return;}
    tenpai=selected.value==="true";
  }
  if(!confirm((type==="normal"?"通常和了":type==="ng"?"NG和了":"流局")+"で結果を確定しますか？"))return;

  const resultCode=currentCode;
  busy=true;
  $("submitResultButton").disabled=true;
  $("submitResultButton").textContent="結果を保存しています…";
  try{
    const {error}=await rpcWithAuth("record_game_result",{
      p_code:resultCode,p_result_type:type,p_winner_id:winner,p_dealer_tenpai:tenpai
    });
    if(error)throw error;

    // Force a fresh state read after the write. A timer refresh may already be
    // in flight; refreshRoom(true) queues a second read instead of returning early.
    await refreshRoom(true);
    if(currentCode===resultCode&&!isRevealed())await refreshRoom(true);

    if(currentCode!==resultCode){
      notify("結果は保存されました。ルーム状態を再確認してください。");
    }else if(isRevealed()){
      notify("結果を保存しました。全員で確認してください。");
    }else{
      notify("結果送信は完了しました。画面の同期を確認しています。数秒後に状態が更新されます。");
    }
  }catch(e){
    // A response timeout can happen after the database commit. Read back before
    // reporting failure so a successful result is never presented as unsaved.
    await refreshRoom(true);
    if(currentCode===resultCode&&isRevealed())
      notify("結果は既に登録されています。全員で確認してください。");
    else
      notify("結果登録エラー："+e.message);
  }finally{
    busy=false;
    $("submitResultButton").disabled=false;
    $("submitResultButton").textContent="結果を確定する";
    if(currentCode)render();
  }
}
async function nextRound(){
  if(busy||!isHost())return;if(!isRevealed()){notify("先に結果を確定してください");return;}
  if(!confirm("結果を確認しました。次局へ進みますか？"))return;
  chanceUseTransitionPending=true;renderChanceDraw();
  busy=true;$("nextRoundButton").disabled=true;
  try{
    const transitionKey=String(currentRoom.id)+":"+String(currentRoom.half_no)+":"+String(currentRoom.round_no);
    const transitionAlreadyLocked=chanceUseLockedRounds.has(transitionKey);
    if(!transitionAlreadyLocked){const {error}=await rpcWithAuth("advance_game_round",{p_code:currentCode});if(error)throw error;}
    const state=await rpcWithAuth("get_game_state",{p_code:currentCode});if(state.error)throw state.error;
    if(state.data.room.half_finished){await refreshRoom();notify("対局終了です。");}
    else{const d=await rpcWithAuth("deal_game_cards",{p_code:currentCode});if(d.error)throw d.error;await refreshRoom();notify("次局を開始しました");}
  }catch(e){notify("次局への進行エラー："+e.message);await refreshRoom();}
  finally{busy=false;chanceUseTransitionPending=false;await refreshRoom();}
}
async function finishHalf(){
  if(busy||!isHost()||!currentRoom.half_finished)return;
  if(!confirm("このゲームを終了します。次のゲームを始める準備をしますか？"))return;
  busy=true;
  try{const {error}=await rpcWithAuth("finish_game_half",{p_code:currentCode});if(error)throw error;settingsDirty=false;chanceDirty=false;lastSettingsKey="";lastChanceKey="";await refreshRoom();notify("次のゲームを開始できます");}
  catch(e){notify("終了処理エラー："+e.message);}finally{busy=false;await refreshRoom();}
}
function renderMyCard(){
  const el=$("myCard"),title=$("myCardName"),desc=$("myCardDescription");
  if(!isDealt()||!isRevealed()){el.classList.add("hidden-card");title.textContent="？？？";desc.textContent=isDealt()?"自分のNGカードは非公開です":"カード配布待ち";return;}
  el.classList.remove("hidden-card");const c=cards.find(c=>c.player_id===me()?.id);title.textContent=c?.card_name||"カード情報なし";desc.textContent="結果確認中：公開されたNGカード";
}
function renderPlayers(){
  $("players").innerHTML=players.map(p=>{
    const own=p.user_id===currentUser.id,dealerSeat=Number(p.seat)===Number(currentRoom.dealer_seat),card=cards.find(c=>c.player_id===p.id);
    const cardText=!isDealt()?"配布待ち":!isRevealed()?(own?"？？？":card?.card_name||"未配布"):card?.card_name||"カード情報なし";
    const inTargetHand=Number(chanceActiveRoundNo)===Number(currentRoom.round_no)&&Number(chanceActiveHalfNo)===Number(currentRoom.half_no);
    const chance=inTargetHand?chanceActiveCards.find(d=>d.player_id===p.id):null;
    const chanceEffect=chance?`<div class="player-chance-effect"><strong>チャンスカード効果 · この局で発動</strong><small>${esc(chance.effect_text||"")}</small></div>`:"";
    return `<div class="player-card"><div class="player-name">${esc(p.display_name)}</div><div class="player-role">${own?"あなた":""}${dealerSeat?"　親":""}${Number(p.seat)===1?"　ホスト":""}</div><div class="card-value ${own&&!isRevealed()?"hidden-card":""}">${esc(cardText)}</div>${chanceEffect}</div>`;
  }).join("");
}
function renderLatestResult(){
  const show=isDealt()&&isRevealed();$("resultSummary").hidden=!show;$("nextRoundArea").hidden=!show||currentRoom.half_finished;
  if(!show)return;
  const r=latestResult;if(!r){$("resultSummaryContent").textContent="結果情報を取得できません";return;}
  const winner=players.find(p=>p.id===r.winner_player_id);
  const type=r.result_type==="normal"?"通常和了":r.result_type==="ng"?"NG和了":"流局";
  const names=(r.ng_cards||[]).map(c=>{const p=players.find(x=>x.id===c.player_id);return (p?.display_name||"退室者")+"："+c.card_name;});
  $("resultSummaryContent").innerHTML=`<p><strong>${type}</strong>${winner?" — 和了者："+esc(winner.display_name):""}</p><p>NGカード答え合わせ</p><ul>${names.map(n=>"<li>"+esc(n)+"</li>").join("")}</ul><p class="help-text">支払い金額はチャンスカードの具体的な効果量が確定してから表示します。現段階ではアプリが通常の麻雀点数を計算することはありません。</p>`;
  $("nextRoundButton").disabled=busy||!isHost();
  $("nextRoundButton").textContent=isHost()?"確認完了・次局へ進む":"ホストの次局開始を待っています";
}
function render(){
  if(!currentRoom||!currentUser)return;
  $("playerCount").textContent=players.length+" / "+currentRoom.capacity+"人";
  $("hostLabel").textContent=players.find(p=>Number(p.seat)===1)?.display_name||"未設定";
  $("hostLabel").parentElement.hidden=false;
  $("round").textContent=roundLabel();$("honba").textContent=Number(currentRoom.honba||0)+"本場";
  $("dealerName").textContent=dealer()?.display_name||"未設定";
  $("halfNumber").textContent=(currentRoom.game_mode==="hanchan"?"半荘戦":"東風戦")+"・第"+currentRoom.half_no+"ゲーム";
  $("exchangeStatus").textContent=currentRoom.exchange_enabled?"ON":"OFF";
  $("gameState").textContent=currentRoom.half_finished?"ゲーム終了":isRevealed()?"結果確認":isDealt()?"対局中":"開始待ち";
  $("connectionStatus").textContent="オンライン";
  renderNgSettings();renderChanceSettings();renderChanceDraw();renderPlayers();renderResultForm();renderLatestResult();
  const host=isHost(),full=players.length===Number(currentRoom.capacity),finished=currentRoom.half_finished;
  $("dissolveButton").hidden=!host;
  $("dissolveButton").disabled=busy;
  const canDeal=host&&full&&!finished&&!isDealt();
  $("hostDealPanel").hidden=!host||(!canDeal&&!finished);
  $("dealButton").hidden=!canDeal;$("dealButton").disabled=busy;
  $("dealButton").textContent=isDealt()?"次局のNGカードを配布":"対局開始・NGカード配布";
  $("halfFinishArea").hidden=!host||!finished;
  $("finishHalfButton").disabled=busy;
  $("exchangeArea").hidden=!currentRoom.exchange_enabled||!isDealt()||isRevealed()||finished;
  const p=me();$("exchangeButton").hidden=!!p?.exchange_used;$("exchangeButton").disabled=busy||!p||!!p?.exchange_used;
  $("exchangeMessage").textContent=p?.exchange_used?"このゲームの交換権は使用済みです":"このゲームで1回、対局中いつでも交換できます";
  if(finished)message("このゲームは終了しました。ホストが次のゲームへ進めます。");
  else if(players.length<Number(currentRoom.capacity))message("あと"+(Number(currentRoom.capacity)-players.length)+"人の参加を待っています");
  else if(!isDealt())message("全員集合。ホストが対局開始できます。");
  else if(isRevealed())message("結果確認中。全員で確認後、ホストが次局へ進めます。");
  else message("対局中です。ご自身のNGカードは表示されません。");
}
function readInviteRoomCode(search){const code=new URLSearchParams(search||"").get("room");return /^\d{6}$/.test(code||"")?code:"";}
function roomInviteUrl(locationLike,code){const url=new URL(locationLike.href);url.searchParams.set("room",String(code));return url.toString();}
async function copyCode(){try{await navigator.clipboard.writeText(currentCode);notify("ルーム番号をコピーしました");}catch{notify("ルーム番号："+currentCode);}}
async function copyInviteLink(){if(!currentCode)return;const inviteUrl=roomInviteUrl(window.location,currentCode);try{await navigator.clipboard.writeText(inviteUrl);notify("招待リンクをコピーしました。別端末・別回線の相手に送ってください");}catch{notify("招待リンク："+inviteUrl);}}
async function dissolveRoom(){
  if(busy||!currentCode||!isHost())return;
  if(!confirm("このルームを解散しますか？\\n参加者全員がルームから退出し、前回のルームへの再接続情報も無効になります。\\nこの操作は取り消せません。"))return;
  const code=currentCode;busy=true;$("dissolveButton").disabled=true;
  try{
    const {error}=await rpcWithAuth("dissolve_game_room",{p_code:code});
    if(error)throw error;
    leaveLocal("ルームを解散しました");
  }catch(e){
    console.error(e);notify("ルーム解散エラー："+e.message);
  }finally{busy=false;$("dissolveButton").disabled=false;}
}
async function leaveRoom(){
  if(!currentCode)return;
  if(busy){notify("別の処理が完了するまでお待ちください");return;}
  if(!confirm("ルームから退出しますか？"))return;
  const code=currentCode;
  busy=true;
  $("leaveButton").disabled=true;
  try{
    const {error}=await rpcWithAuth("leave_game_room",{p_code:code});
    if(error)throw error;
    leaveLocal("ルームから退出しました");
  }catch(e){
    console.error(e);
    notify("退出エラー："+e.message);
  }finally{
    busy=false;
    $("leaveButton").disabled=false;
  }
}
function leaveLocal(msg){
  if(refreshTimer)clearInterval(refreshTimer);refreshTimer=null;closeChanceChannel();chanceDraws=[];chanceDrawRequested=false;chanceUsedPlayerIds=new Set();chanceActiveCards=[];chanceActiveRoundNo=0;chanceActiveHalfNo=0;sessionStorage.removeItem("indianMahjongRoom");
  currentCode=null;currentRoom=null;players=[];cards=[];latestResult=null;events=[];
  $("gamePanel").hidden=true;$("loginPanel").hidden=false;$("resumePanel").hidden=true;refreshRuleChoiceFromSaved(true);notify(msg);
}
$("audioToggleButton").addEventListener("click",()=>{chanceAudioMuted=!chanceAudioMuted;saveChanceAudioSettings();});
saveChanceAudioSettings();
$("homeLink").addEventListener("click",returnToHome);
$("resumeButton").addEventListener("click",resumeRoom);
$("createButton").addEventListener("click",createRoom);
$("joinCode").addEventListener("input",()=>{const normalized=normalizeRoomCode($("joinCode").value);if($("joinCode").value!==normalized)$("joinCode").value=normalized;});
$("joinCode").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();joinRoom();}});
$("joinButton").addEventListener("click",joinRoom);
$("copyButton").addEventListener("click",copyCode);
$("copyInviteButton").addEventListener("click",copyInviteLink);
$("saveSettingsButton").addEventListener("click",saveCardSettings);
$("saveChanceButton").addEventListener("click",saveChanceSettings);
$("chanceEnabled").addEventListener("change",()=>{chanceEnabledValue=$("chanceEnabled").checked;chanceDirty=true;updateChanceCount();});
$("chanceGlobalEnabled").addEventListener("change",()=>{chanceGlobalEnabledValue=$("chanceGlobalEnabled").checked;chanceDirty=true;updateChanceCount();});
["probSuper","probBig","probMedium","probSmall","probLose","probBust"].forEach((id,i)=>$(id).addEventListener("change",()=>{const next=applyChanceProbabilityInput("prob",i,chanceProbabilitiesValue);if(!next)return;chanceProbabilitiesValue=next;$("chanceMode").value=probabilityMode(chanceProbabilitiesValue);chanceDirty=true;updateChanceCount();}));
$("chanceMode").addEventListener("change",()=>{const p=CHANCE_MODES[$("chanceMode").value];if(!p)return;chanceProbabilitiesValue={...p};setProbabilityInputs("prob",p);chanceDirty=true;updateChanceCount();});
$("dealButton").addEventListener("click",dealCards);
$("drawChanceButton").addEventListener("click",drawChanceCard);
$("dissolveButton").addEventListener("click",dissolveRoom);
$("leaveButton").addEventListener("click",leaveRoom);
document.addEventListener("pointerdown",unlockChanceAudio,{passive:true,capture:true});
document.addEventListener("touchstart",unlockChanceAudio,{passive:true,capture:true});
document.addEventListener("keydown",unlockChanceAudio,true);
document.addEventListener("visibilitychange",()=>{
  if(document.hidden)handleChanceAudioPageHide();
  else handleChanceAudioPageShow();
});
window.addEventListener("pagehide",handleChanceAudioPageHide);
window.addEventListener("pageshow",handleChanceAudioPageShow);
$("exchangeButton").addEventListener("click",exchangeCard);
$("resultPanel").addEventListener("change",e=>{if(e.target.matches('input[name="resultType"]'))renderResultForm();});
$("submitResultButton").addEventListener("click",submitResult);
$("nextRoundButton").addEventListener("click",nextRound);
$("finishHalfButton").addEventListener("click",finishHalf);

// Start the app after all DOM elements and event handlers are ready.
initialize();