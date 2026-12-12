import { calculate, createGameState, createMeld } from "https://esm.sh/riichi-score@3.0.0";
import { analyzeYakuTargets, compareDiscardCandidates, countAkaDora, countIndicatorDora, doraIndicatorFromTile, indexCode, shantenOf, sortTilesForDisplay, tileIndex } from "./mahjong-analysis.js?v=20261262";

const $ = (id) => document.getElementById(id);
const state = { hand: [], win: null, target: "hand", melds: [], strategy: "balanced", dora: [], ura: [] };
const WIND_ORDER = ["east", "south", "west", "north"];
const WIND_NAMES = { east:"東家", south:"南家", west:"西家", north:"北家" };
function selectedSeatWind() {
 return $("seat").value;
}
const suits = [
  { suffix:"m", names:["一萬","二萬","三萬","四萬","五萬","六萬","七萬","八萬","九萬"] },
  { suffix:"p", names:["一筒","二筒","三筒","四筒","五筒","六筒","七筒","八筒","九筒"] },
  { suffix:"s", names:["一索","二索","三索","四索","五索","六索","七索","八索","九索"] },
  { suffix:"z", names:["東","南","西","北","白","發","中"] }
];
const yakuNames = {
 "chiitoitsu":"七対子","kokushi-musou":"国士無双","menzen-tsumo":"門前清自摸和","pinfu":"平和",
 "riichi":"立直","double-riichi":"ダブル立直","ippatsu":"一発","haitei":"海底摸月","houtei":"河底撈魚",
 "rinshan-kaihou":"嶺上開花","chankan":"槍槓","tanyao":"断么九","iipeiko":"一盃口","ryanpeikou":"二盃口",
 "sanankou":"三暗刻","suuankou":"四暗刻","toitoi":"対々和","honitsu":"混一色","chinitsu":"清一色",
 "chanta":"混全帯么九","junchan":"純全帯么九","honroutou":"混老頭","sanshoku":"三色同順",
 "sanshoku-doukou":"三色同刻","ittsuu":"一気通貫","shousangen":"小三元","sankantsu":"三槓子",
 "daisangen":"大三元","shousuushii":"小四喜","daisuushii":"大四喜","tsuuiisou":"字一色",
 "chinroutou":"清老頭","ryuuiisou":"緑一色","chuuren-poutou":"九蓮宝燈","suukantsu":"四槓子",
 "tenhou":"天和","chiihou":"地和","round-wind":"場風牌","seat-wind":"自風牌","haku":"白","hatsu":"發","chun":"中"
};
const HONOR_TILE_CODES = { 1:"Ton", 2:"Nan", 3:"Shaa", 4:"Pei", 5:"Haku", 6:"Hatsu", 7:"Chun" };
const tileFace = code => {
 const rank=Number(code[0]),suit=code[1];
 const asset=suit==="z"?HONOR_TILE_CODES[rank]:({m:"Man",p:"Pin",s:"Sou"})[suit]+(rank===0?5:rank)+(rank===0?"-Dora":"");
 if(!asset)return '<span class="tile-art tile-art-fallback">?</span>';
 const base="./assets/riichi-tiles/Regular/Front.svg";
 const face="./assets/riichi-tiles/Regular/"+asset+".svg";
 return '<span class="tile-art" role="img" aria-label="'+code+'"><img class="tile-layer tile-base" src="'+base+'" alt="" draggable="false"><img class="tile-layer tile-face" src="'+face+'" alt="" draggable="false"></span>';
};
const tileName = code => {
 const rank=Number(code[0]),s=code[1];
 if(s==="m")return rank===0?"赤五萬":suits[0].names[rank-1];
 if(s==="p")return rank===0?"赤五筒":suits[1].names[rank-1];
 if(s==="s")return rank===0?"赤五索":suits[2].names[rank-1];
 return suits[3].names[rank-1];
};
function doraIndicators(players){return state.dora.map(t=>doraIndicatorFromTile(t,players));}
function uraIndicators(players){return state.ura.map(t=>doraIndicatorFromTile(t,players));}
function doraInputOptions(type){
 const suit=$(type+"Suit").value;
 const ranks=suit==="z"?["東","南","西","北","白","發","中"]:["1","2","3","4","5","6","7","8","9"];
 const rankSelect=$(type+"Rank"),previous=rankSelect.value;
 rankSelect.innerHTML=ranks.map((label,i)=>'<option value="'+(i+1)+'">'+label+'</option>').join("");
 if([...rankSelect.options].some(o=>o.value===previous))rankSelect.value=previous;
}
function renderDoraTiles(type){
 $(type+"Tiles").innerHTML=state[type].map((tile,index)=>'<span class="bonus-tile-chip">'+tileFace(tile)+'<span>'+tileName(tile)+'</span><button type="button" data-remove-bonus="'+type+':'+index+'" aria-label="'+tileName(tile)+'を削除">×</button></span>').join("");
 $(type+"Tiles").querySelectorAll("[data-remove-bonus]").forEach(button=>button.addEventListener("click",()=>{
  const parts=button.dataset.removeBonus.split(":");
  state[parts[0]].splice(Number(parts[1]),1);renderDoraTiles(parts[0]);refreshAnalysisIfVisible();
 }));
}
function addDoraTile(type){
 const suit=$(type+"Suit").value,rank=Number($(type+"Rank").value),tile=rank+suit;
 if(suit==="m"&&Number($("players").value)===3&&rank>=2&&rank<=8){showError("三麻では二萬〜八萬をドラに指定できません。");return;}
 if(state[type].length>=5){showError("ドラは最大5枚まで入力できます。");return;}
 state[type].push(tile);renderDoraTiles(type);clearError();refreshAnalysisIfVisible();
}
function refreshAnalysisIfVisible(){
 if($("discardResult")&&!$("discardResult").hidden)analyzeDiscards();
}
function buildPalette(){
 const three=$("players").value==="3";
 const groups=[
  {suffix:"m",title:"萬子",sub:"MANZU"},
  {suffix:"p",title:"筒子",sub:"PINZU"},
  {suffix:"s",title:"索子",sub:"SOUZU"},
  {suffix:"z",title:"字牌",sub:"HONORS"}
 ];
 $("tilePalette").innerHTML=groups.map(group=>{
  const suit=suits.find(x=>x.suffix===group.suffix);
  const tiles=[];
  [...new Map(suit.names.slice(0,group.suffix==="z"?7:9).map((name,i)=>[`${i+1}${group.suffix}`,{name,rank:i+1}])).values()].forEach(({name,rank})=>{
   if(three&&group.suffix==="m"&&rank>=2&&rank<=8)return;
   tiles.push({code:rank+group.suffix,name});
   if(rank===5&&(group.suffix==="p"||group.suffix==="s"||(group.suffix==="m"&&!three)))tiles.push({code:"0"+group.suffix,name:"赤五"+({m:"萬",p:"筒",s:"索"})[group.suffix]});
  });
  return `<div class="tile-suit-row suit-row-${group.suffix}">
   <div class="tile-suit-heading"><strong>${group.title}</strong><span>${group.sub}</span></div>
   <div class="tile-suit-tiles">${tiles.map(t=>`<button type="button" class="tile-button ${group.suffix==="z"?"honor-tile":""} ${t.code[0]==="0"?"red-tile":""}" data-tile="${t.code}" aria-label="${t.name}" title="${t.name}">${tileFace(t.code)}</button>`).join("")}</div>
  </div>`;
 }).join("");
 $("tilePalette").querySelectorAll("[data-tile]").forEach(b=>b.addEventListener("click",()=>addTile(b.dataset.tile)));
}
function addTile(tile){
 const players=Number($("players").value);
 if(players===3&&((tile[1]==="m"&&Number(tile[0])>=2&&Number(tile[0])<=8)||tile==="0m")){
  showError("三麻では二萬〜八萬・赤五萬を使用できません。");return;
 }
 const normal=tile[0]==="0"?"5"+tile[1]:tile;
 const all=[...state.hand,...(state.win?[state.win]:[]),...state.melds.flatMap(m=>m.tiles)];
 const same=all.filter(t=>(t[0]==="0"?"5"+t[1]:t)===normal).length;
 if(same>=4){showError("同じ種類の牌は合計4枚までです。");return;}
 if(state.target==="hand"){
  const limit=13-state.melds.length*3;
  if(state.hand.length>=limit){showError(`手牌は現在${limit}枚までです。鳴いた面子の数を確認してください。`);return;}
  state.hand.push(tile);
  state.hand=sortTilesForDisplay(state.hand);
 }else{
  if(state.win){state.win=null;}
  state.win=tile;
 }
 renderTiles();clearError();
}
function removeHand(i){state.hand.splice(i,1);renderTiles();}
function renderTiles(){
 // 理牌：萬子→筒子→索子→字牌、各種類は数字順。赤五は通常の五の直後に置く。
 state.hand=sortTilesForDisplay(state.hand);
 $("handCount").textContent=`${state.hand.length} / ${13-state.melds.length*3}枚`;
 $("handTiles").innerHTML=state.hand.map((t,i)=>`<button class="chosen-tile ${t[1]==="z"?"honor-tile":""} ${t[0]==="0"?"red-tile":""}" data-remove="${i}" aria-label="${tileName(t)}を削除" title="${tileName(t)}（タップして削除）">${tileFace(t)}<span class="tile-remove">×</span></button>`).join("");
 $("handTiles").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>removeHand(Number(b.dataset.remove))));
 $("winningTile").innerHTML=state.win?`<button class="chosen-tile win-chosen ${state.win[1]==="z"?"honor-tile":""} ${state.win[0]==="0"?"red-tile":""}" id="removeWin" aria-label="${tileName(state.win)}を削除" title="${tileName(state.win)}（タップして削除）">${tileFace(state.win)}<span class="tile-remove">×</span></button>`:"";
 $("winTileLabel").textContent=state.win?tileName(state.win):"未選択";
 $("removeWin")?.addEventListener("click",()=>{state.win=null;renderTiles();});
 $("meldList").innerHTML=state.melds.map((m,i)=>`<div class="meld-row"><span>${m.label}：${m.tiles.map(tileName).join("・")}</span><button class="small-button" data-meld-remove="${i}">削除</button></div>`).join("");
 $("meldList").querySelectorAll("[data-meld-remove]").forEach(b=>b.addEventListener("click",()=>{state.melds.splice(Number(b.dataset.meldRemove),1);renderTiles();}));
}
function showError(s){$("calcError").textContent=s;$("calcError").hidden=false;$("calcResult").hidden=true;}
function clearError(){$("calcError").hidden=true;}
function meldInputOptions(){
 const type=$("meldType").value,suit=$("meldSuit").value,chi=type==="run";
 $("meldRankLabel").textContent=chi?"順子の開始数字":"数字・字牌";
 $("meldSuit").querySelector('option[value="z"]').disabled=chi;
 if(chi&&suit==="z")$("meldSuit").value="m";
 const actualSuit=$("meldSuit").value,max=chi?7:(actualSuit==="z"?7:9);
 const labels=actualSuit==="z"?["東","南","西","北","白","發","中"]:Array.from({length:max},(_,i)=>String(i+1));
 const select=$("meldRank"),prev=select.value;
 select.innerHTML=labels.map((label,i)=>'<option value="'+(i+1)+'">'+label+'</option>').join("");
 if([...select.options].some(o=>o.value===prev))select.value=prev;
 const rank=Number(select.value),allowRed=actualSuit!=="z"&&(chi?rank<=5&&rank+2>=5:rank===5);
 $("meldRedWrap").hidden=!allowRed;if(!allowRed)$("meldRed").checked=false;
 $("meldFromWrap").hidden=type==="ankan";
 const three=$("players").value==="3",chiOption=$("meldType").querySelector('option[value="run"]');
 chiOption.disabled=three;chiOption.hidden=three;
 if(three&&type==="run")$("meldType").value="triplet";
 renderMeldPreview();
}
function selectedMeldTiles(){
 const type=$("meldType").value,suit=$("meldSuit").value,rank=Number($("meldRank").value);
 if(!rank)return [];
 if(type==="run"){
  if(suit==="z")throw new Error("チーは萬子・筒子・索子のみです。");
  const tiles=[rank,rank+1,rank+2].map(n=>n+suit);
  if($("meldRed").checked){const i=tiles.indexOf("5"+suit);if(i>=0)tiles[i]="0"+suit;}
  return tiles;
 }
 const count=["daiminkan","shouminkan","ankan"].includes(type)?4:3;
 const tiles=Array(count).fill(rank+suit);
 if($("meldRed").checked&&rank===5&&suit!=="z")tiles[0]="0"+suit;
 return tiles;
}
function renderMeldPreview(){
 const preview=$("meldPreview");if(!preview)return;
 try{const tiles=selectedMeldTiles();preview.innerHTML='<span class="meld-preview-label">追加される牌</span><div>'+tiles.map(t=>'<span class="meld-preview-tile">'+tileFace(t)+'<small>'+tileName(t)+'</small></span>').join("")+'</div>';}
 catch(e){preview.textContent=e.message;}
}
function addMeld(){
 try{
  if(state.melds.length>=4)throw new Error("鳴き面子・槓は合計4組までです。");
  const type=$("meldType").value,tiles=selectedMeldTiles(),expected=["daiminkan","shouminkan","ankan"].includes(type)?4:3;
  if(tiles.length!==expected)throw new Error("面子・槓の牌数が正しくありません。");
  const players=Number($("players").value);
  if(players===3&&type==="run")throw new Error("三麻ではチーできません。");
  if(players===3&&tiles.some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬を使用できません。");
  if(players===3&&tiles.includes("0m"))throw new Error("三麻では赤五萬を使用できません。");
  const all=[...state.hand,...(state.win?[state.win]:[]),...state.melds.flatMap(m=>m.tiles),...tiles],counts={};
  all.forEach(t=>{const key=t[0]==="0"?"5"+t[1]:t;counts[key]=(counts[key]||0)+1;});
  if(Object.values(counts).some(n=>n>4))throw new Error("同じ種類の牌は合計4枚までです。");
  const from=$("meldFrom").value,meld=type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from});
  state.melds.push({...meld,label:({run:"チー",triplet:"ポン",daiminkan:"明槓",shouminkan:"加槓",ankan:"暗槓"})[type]});
  renderTiles();meldInputOptions();clearError();refreshAnalysisIfVisible();
 }catch(e){showError(e.message);}
}
function ceil100(v){return Math.ceil(v/100)*100;}
function basePoints(han,fu,limit){
 if(limit){return 8000*({"yakuman":1,"double-yakuman":2,"triple-yakuman":3,"quadruple-yakuman":4}[limit]||1);}
 if(han>=13)return 8000;
 if(han>=11)return 6000;
 if(han>=8)return 4000;
 if(han>=6)return 3000;
 if(han>=5)return 2000;
 return Math.min(2000,fu*Math.pow(2,han+2));
}
function calcPayments(base,seat,isTsumo,players,from,honba,han,fu,limit){
 const payments=[];
 if(!isTsumo){
  payments.push({seat:from,amount:ceil100(base*(seat==="east"?6:4))+300*honba});
  return payments;
 }
 if(players===3){
  const mangan = !!limit || han>=5 || (han===4&&fu>=40) || (han===3&&fu>=70);
  const limitMultiplier = limit ? ({"yakuman":1,"double-yakuman":2,"triple-yakuman":3,"quadruple-yakuman":4}[limit] || 1) : 1;
  const tier = limit ? 5 : han>=13?5 : han>=11?4 : han>=8?3 : han>=6?2 : mangan?1 : 0;
  const sanmaChildPayments = [
   null,
   [5000,3000],
   [8000,4000],
   [10000,6000],
   [16000,8000],
   [20000,12000]
  ];
  if(seat==="east"){
   const dealerTsumo = [
    null,
    6000,
    9000,
    12000,
    16000,
    24000
   ];
   if(tier>0){
    for(const s of ["south","west"])payments.push({seat:s,amount:dealerTsumo[tier]*limitMultiplier+100*honba});
   }else{
    for(const s of ["south","west"])payments.push({seat:s,amount:ceil100(base*3)+100*honba});
   }
  }else{
   const other=["east","south","west"].find(s=>s!==seat&&s!=="east");
   if(tier>0){
    payments.push({seat:"east",amount:sanmaChildPayments[tier][0]*limitMultiplier+100*honba});
    payments.push({seat:other,amount:sanmaChildPayments[tier][1]*limitMultiplier+100*honba});
   }else{
    payments.push({seat:"east",amount:ceil100(base*2.5)+100*honba});
    payments.push({seat:other,amount:ceil100(base*1.5)+100*honba});
   }
  }
  return payments;
 }
 for(const s of ["east","south","west","north"]){
  if(s===seat)continue;
  const multiplier=seat==="east"?2:(s==="east"?2:1);
  payments.push({seat:s,amount:ceil100(base*multiplier)+100*honba});
 }
 return payments;
}
function windLabel(w){return ({east:"東家",south:"南家",west:"西家",north:"北家"})[w]||w;}
function calculateHand(){
 clearError();
 try{
  const players=Number($("players").value),seat=selectedSeatWind(),round=$("round").value;
  const isTsumo=$("winType").value==="tsumo",from=$("from").value;
  if(players===3&&["north"].includes(seat))throw new Error("三麻に北家はありません。");
  if(players===3&&from==="north"&&!isTsumo)throw new Error("三麻に北家はありません。");
  if(players===3&&[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)].filter(Boolean).some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬を使用できません。");
  if(players===3&&[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)].filter(Boolean).includes("0m"))throw new Error("三麻では赤五萬を使用できません。");
  if(!isTsumo&&from===seat)throw new Error("ロンした相手は自分以外の席を選択してください。");
  const expected=13-state.melds.length*3;
  if(state.hand.length!==expected)throw new Error(`手牌が${expected}枚必要です（現在${state.hand.length}枚）。`);
  if(!state.win)throw new Error("和了牌を選択してください。");
  if(players===3&&[...state.dora,...state.ura].some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬をドラに指定できません。");
  const dora=doraIndicators(players),ura=uraIndicators(players);
  const honba=Number($("honba").value);
  if(!Number.isInteger(honba)||honba<0||honba>99)throw new Error("本場は0〜99から選択してください。");
  const kita=players===3?Number($("kita").value||0):0;
  if(kita<0||kita>4||!Number.isInteger(kita))throw new Error("北抜き枚数は0〜4枚で入力してください。");
  const all=[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles),...Array(kita).fill("4z")];
  const count={};all.forEach(t=>{const k=t[0]==="0"?"5"+t[1]:t;count[k]=(count[k]||0)+1;});
  if(Object.values(count).some(n=>n>4))throw new Error("同じ牌は合計4枚までです。");
  const openMelds=state.melds.map(({type,tiles,from})=>type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from}));
  if(players===3&&openMelds.some(m=>m.type==="run"))throw new Error("三麻ではチーできません。");
  const red={manzu:players===4?1:0,pinzu:1,souzu:1};
  const isRiichi=$("riichi").checked||$("doubleRiichi").checked;
  if(isRiichi&&openMelds.some(m=>m.type!=="ankan"))throw new Error("鳴いている手牌ではリーチできません（暗槓は除く）。");
  if($("ippatsu").checked&&!isRiichi)throw new Error("一発はリーチまたはダブルリーチと同時に指定してください。");
  if($("tenhou").checked&&$("chiihou").checked)throw new Error("天和と地和は同時に成立しません。");
  const gs=createGameState({
   roundWind:round,seatWind:seat,doraIndicators:dora,uradoraIndicators:ura,
   isRiichi,isDoubleRiichi:$("doubleRiichi").checked,isIppatsu:$("ippatsu").checked,
   isHaitei:isTsumo&&$("lastTile").checked,isHoutei:!isTsumo&&$("lastTile").checked,
   isRinshan:$("rinshan").checked,isChankan:$("chankan").checked,
   isTenhou:$("tenhou").checked,isChiihou:$("chiihou").checked,
   honbaCount:honba,
   ruleset:{akaDora:red,openTanyao:true,doubleWindPairFu:4,kiriageMangan:false,kazoeYakuman:true}
  });
  const winningTile=isTsumo?{tile:state.win,isTsumo:true}:{tile:state.win,from};
  const analysis=calculate({closedTiles:state.hand,openMelds,winningTile,gameState:gs});
  if(!analysis.valid)throw new Error(analysis.errors.join(" / "));
  const score=analysis.handInterpretations[0];
  const extraKita=kita;
  const han=score.han+extraKita;
  const base=score.limit?score.basicPoints:basePoints(han,score.fu,score.limit);
  const payments=calcPayments(base,seat,isTsumo,players,from,honba,han,score.fu,score.limit);
  const sticks=Number($("sticks").value||0)*1000;
  const total=payments.reduce((a,p)=>a+p.amount,0)+sticks;
  renderResult({score,han,base,payments,total,players,seat,isTsumo,sticks,kita:extraKita});
 }catch(e){showError(e.message||"計算できませんでした。入力内容を確認してください。");}
}
function renderResult(r){
 const yaku=r.score.yaku.map(y=>({name:yakuNames[y.name]||y.name,han:y.limit?"役満":`${y.han}翻`})).concat(
  r.score.dora?[{name:"ドラ",han:`${r.score.dora}翻`}]:[],
  r.score.akadora?[{name:"赤ドラ",han:`${r.score.akadora}翻`}]:[],
  r.score.uradora?[{name:"裏ドラ",han:`${r.score.uradora}翻`}]:[],
  r.kita?[{name:"抜きドラ（北）",han:`${r.kita}翻`}]:[]
 );
 const limit=r.score.limit?({yakuman:"役満", "double-yakuman":"二倍役満","triple-yakuman":"三倍役満","quadruple-yakuman":"四倍役満"})[r.score.limit]:"";
 const points=r.payments.map(p=>`<div class="payment-row"><span>${windLabel(p.seat)}の支払い</span><strong>${p.amount.toLocaleString()}点</strong></div>`).join("");
 $("calcResult").innerHTML=`
  <div class="score-hero"><span>合計受取点</span><strong>${r.total.toLocaleString()}<small>点</small></strong><div>${limit||`${r.han}翻 ${r.score.fu}符`}</div></div>
  <div class="score-facts"><div><span>翻数</span><strong>${r.han}翻</strong></div><div><span>符</span><strong>${r.score.fu}符</strong></div><div><span>基本点</span><strong>${r.base.toLocaleString()}</strong></div></div>
  <h3 class="subheading">成立役</h3><div class="yaku-list">${yaku.map(y=>`<div><span>${y.name}</span><strong>${y.han}</strong></div>`).join("")}</div>
  <h3 class="subheading">支払い内訳</h3><div class="payment-list">${points}</div>
  ${r.sticks?`<p class="help-text">供託リーチ棒：${r.sticks.toLocaleString()}点を加算</p>`:""}
  <p class="help-text">※100点単位で切り上げ。本場分を加算済みです。</p>`;
 $("calcResult").hidden=false;
}
function setTarget(target){
 state.target=target;
 $("targetHand").classList.toggle("active-target",target==="hand");
 $("targetWin").classList.toggle("active-target",target==="win");
}
function updateOpponentOptions(select, selfWind, three) {
 const options = WIND_ORDER.slice(1, three ? 3 : 4).map((_, i) => {
  const wind = WIND_ORDER[(WIND_ORDER.indexOf(selfWind) + i + 1) % (three ? 3 : 4)];
  return { value: wind, label: WIND_NAMES[wind] };
 });
 const previous = select.value;
 select.innerHTML = options.map(o => `<option value="${o.value}">${o.label}</option>`).join("");
 if (options.some(o => o.value === previous)) select.value = previous;
}
function updatePlayerOptions(source="settings"){
 const three=$("players").value==="3";
 const seat=$("seat"),role=$("selfRole");
 [...seat.options].forEach(o=>o.hidden=three&&o.value==="north");
 const chiOption=[...$("meldType").options].find(o=>o.value==="run");
 if(chiOption){chiOption.disabled=three;chiOption.hidden=three;if(three&&$("meldType").value==="run")$("meldType").value="triplet";}
 if(three&&seat.value==="north")seat.value="west";
 if(source==="role"){
  if(role.value==="parent")seat.value="east";
  else if(seat.value==="east")seat.value="south";
 }else{
  role.value=seat.value==="east"?"parent":"child";
 }
 if(role.value==="parent")seat.value="east";
 else if(seat.value==="east")seat.value="south";
 const selfWind=selectedSeatWind();
 $("seatWindStatus").textContent=`自分：${WIND_NAMES[selfWind]}（${role.value==="parent"?"親":"子"}）`;
 updateOpponentOptions($("from"),selfWind,three);
 updateOpponentOptions($("meldFrom"),selfWind,three);
 $("fromWrap").hidden=$("winType").value==="tsumo";
 $("kitaWrap").hidden=!three;
 $("meldFromWrap").hidden=$("meldType").value==="ankan";
 buildPalette();
 renderTiles();
 meldInputOptions();
}

function yakuDirectionHints(tiles){
 return analyzeYakuTargets(tiles,state.melds,$("round").value,selectedSeatWind());
}
function estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks,redDora=0,doraCount=0,uraCount=0){
 if(!h.han)return null;
 const bonusHan=h.limit?0:kita+redDora+doraCount+uraCount;
 const han=h.han+(h.extraHan||0)+bonusHan,base=h.limit?basePoints(13,0,h.limit):basePoints(han,h.fu,h.limit);
 const payments=calcPayments(base,seat,isTsumo,players,from,honba,han,h.fu,h.limit);
 return {han,fu:h.fu,limit:h.limit,payments,total:payments.reduce((sum,p)=>sum+p.amount,0)+sticks,redDora:h.limit?0:redDora,doraCount:h.limit?0:doraCount,uraCount:h.limit?0:uraCount};
}
function waitShapeTypes(tiles,wait,openCount){
 const counts=Array(34).fill(0);tiles.forEach(t=>counts[tileIndex(t)]++);const wi=tileIndex(wait);counts[wi]++;const found=new Set(),need=4-openCount;
 function groups(left,melds,usedWait,shape){
  if(melds===need){if(left.every(n=>n===0)&&usedWait)found.add(shape);return;}
  const i=left.findIndex(n=>n>0);if(i<0)return;
  if(left[i]>=3){left[i]-=3;groups(left,melds+1,usedWait||i===wi,i===wi?"シャンポン待ち":shape);left[i]+=3;}
  if(i<27&&i%9<=6&&left[i+1]>0&&left[i+2]>0){
   left[i]--;left[i+1]--;left[i+2]--;let next=shape;
   if(i<=wi&&wi<=i+2){const r=wi%9;next=r===i%9+1?"カンチャン待ち":((i%9===0&&r===2)||(i%9===6&&r===6))?"ペンチャン待ち":"リャンメン待ち";}
   groups(left,melds+1,usedWait||(i<=wi&&wi<=i+2),next);left[i]++;left[i+1]++;left[i+2]++;
  }
 }
 for(let p=0;p<34;p++)if(counts[p]>=2){counts[p]-=2;groups(counts.slice(),0,p===wi,p===wi?"単騎待ち":"");counts[p]+=2;}
 return [...found];
}
function scoreDiscardWait(after,wait,players,seat,from,isTsumo,dora,ura,kita,honba,sticks){
 const openMelds=state.melds.map(({type,tiles,from:meldFrom})=>type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from:meldFrom})),closed=state.melds.every(m=>m.type==="ankan");
 let best=null;
 for(const riichi of [false,...(closed?[true]:[])]){
  try{
   const gs=createGameState({roundWind:$("round").value,seatWind:seat,doraIndicators:dora,uradoraIndicators:ura,isRiichi:riichi,isDoubleRiichi:false,isIppatsu:false,isHaitei:false,isHoutei:false,isRinshan:false,isChankan:false,isTenhou:false,isChiihou:false,honbaCount:honba,ruleset:{akaDora:{manzu:players===4?1:0,pinzu:1,souzu:1},openTanyao:true,doubleWindPairFu:4,kiriageMangan:false,kazoeYakuman:true}});
   const winningTile=isTsumo?{tile:wait,isTsumo:true}:{tile:wait,from},analysis=calculate({closedTiles:after,openMelds,winningTile,gameState:gs});
   if(!analysis.valid||!analysis.handInterpretations?.length)continue;
   const score=[...analysis.handInterpretations].sort((a,b)=>(b.basicPoints||0)-(a.basicPoints||0)||b.han-a.han)[0],han=score.han+kita,base=score.limit?score.basicPoints:basePoints(han,score.fu,score.limit);
   const payments=calcPayments(base,seat,isTsumo,players,from,honba,han,score.fu,score.limit),total=payments.reduce((sum,p)=>sum+p.amount,0)+sticks;
   const yaku=score.yaku.map(y=>({name:yakuNames[y.name]||y.name,han:y.limit?"役満":String(y.han)+"翻"}));
   if(score.dora)yaku.push({name:"ドラ",han:String(score.dora)+"翻"});if(score.akadora)yaku.push({name:"赤ドラ",han:String(score.akadora)+"翻"});if(kita)yaku.push({name:"抜きドラ（北）",han:String(kita)+"翻"});
   const item={han,fu:score.fu,limit:score.limit,yaku,payments,total,riichi};if(!best||item.total>best.total)best=item;
  }catch(e){/* 不成立の和了形は候補から除外 */}
 }
 return best;
}
function esc(value){
 return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function analyzeDiscards(){
 const result=$("discardResult");result.hidden=false;
 const players=Number($("players").value),seat=selectedSeatWind(),from=$("from").value,isTsumo=$("winType").value==="tsumo";
 if(state.hand.length!==13-state.melds.length*3||!state.win){result.innerHTML='<p class="calc-error">何切る分析には、手牌13枚（鳴き面子がある場合は必要枚数）と、ツモ牌1枚を入力してください。ツモ牌は「和了牌」欄に選択してください。</p>';return;}
 if(players===3&&(seat==="north"||(!isTsumo&&from==="north"))){result.innerHTML='<p class="calc-error">三麻に北家はありません。席とロン相手を確認してください。</p>';return;}
 const analysisTiles=[...state.hand,state.win],meldTiles=state.melds.flatMap(m=>m.tiles);
 if([...analysisTiles,...meldTiles].some(t=>players===3&&t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8)){result.innerHTML='<p class="calc-error">三麻で使用できない二萬〜八萬が含まれています。</p>';return;}
 if(players===3&&[...analysisTiles,...meldTiles].includes("0m")){result.innerHTML='<p class="calc-error">三麻では赤五萬を使用できません。</p>';return;}
 if(players===3&&[...state.dora,...state.ura].some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8)){result.innerHTML='<p class="calc-error">三麻では二萬〜八萬をドラに指定できません。</p>';return;}
 const dora=doraIndicators(players),ura=uraIndicators(players);let kita=players===3?Number($("kita").value||0):0;
 if(!Number.isInteger(kita)||kita<0||kita>4){result.innerHTML='<p class="calc-error">北抜き枚数は0〜4枚で指定してください。</p>';return;}
 
 const known=[...analysisTiles,...meldTiles,...Array(kita).fill("4z")],visible=Array(34).fill(0);known.forEach(t=>visible[tileIndex(t)]++);
 if(visible.some(n=>n>4)){result.innerHTML='<p class="calc-error">手牌・鳴き面子・北抜き牌を含め、同じ種類の牌は4枚までです。</p>';return;}
 const honba=Number($("honba").value||0),sticks=Number($("sticks").value||0)*1000,legal=Array.from({length:34},(_,i)=>i).filter(i=>!(players===3&&i>=1&&i<=7));
 const candidates=[...new Set(analysisTiles)].map(discard=>{
  const after=analysisTiles.slice();after.splice(after.indexOf(discard),1);
  const sh=shantenOf(after,state.melds.length),ukeire=[];let outs=0;
  for(const i of legal){const remain=4-visible[i];if(remain<=0)continue;const nextSh=shantenOf(after.concat(indexCode(i)),state.melds.length);if(nextSh<sh){ukeire.push({code:indexCode(i),remain,shanten:nextSh});outs+=remain;}}
  const scored=sh===0?ukeire.map(w=>({...w,shapes:waitShapeTypes(after,w.code,state.melds.length),score:scoreDiscardWait(after,w.code,players,seat,from,isTsumo,dora,ura,kita,honba,sticks)})):[];
  const bestScore=scored.reduce((best,w)=>w.score&&(!best||w.score.total>best.total)?w.score:best,null);
  const scoreTiles=[...after,...meldTiles];return {discard,sh,outs,ukeire,scored,bestScore,redDora:countAkaDora(scoreTiles),doraCount:countIndicatorDora(scoreTiles,dora,players),uraCount:state.melds.every(m=>m.type==="ankan")?countIndicatorDora(scoreTiles,ura,players):0,hints:sh>0?yakuDirectionHints(after):[]};
 }).map(c=>{
  const estimates=c.hints.map(h=>estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks,c.redDora,c.doraCount,c.uraCount)).filter(Boolean);
  c.estimatedValue=Math.max(c.bestScore?.total||0,...estimates.map(e=>e.total));
  const handValue=c.bestScore?Math.min(100,c.bestScore.total/400):0;
  const routeValues=c.hints.map(h=>h.potential*(0.5+Math.min(6,h.han+(h.extraHan||0))*0.08));
  c.goalValue=Math.max(handValue,...routeValues,0);
  return c;
 }).sort((a,b)=>compareDiscardCandidates(a,b,state.strategy));
const fmtPoints=n=>Number(n||0).toLocaleString()+"点";
 const strategyNames={tenpai:"聴牌重視",value:"打点重視",balanced:"バランス型"};
 const strategyDescriptions={tenpai:"最小シャンテン数を最優先し、同じシャンテンなら実際に残る受け入れ枚数で比較します。",value:"対子・刻子・順子・色のまとまりから、現実的に狙える役の構成適合度と翻数を優先します。",balanced:"シャンテン数を軸に、受け入れ枚数と狙える役の現実性・打点を合わせて評価します。"};
 const strategyTop=candidates[0];
 // 13枚の手牌とツモ牌を合わせた14枚を理牌順で表示し、ツモ和了を判定する。
 const sortedCurrent=sortTilesForDisplay([
  ...state.hand.map((tile,index)=>({tile,isDrawn:false,index})),
  {tile:state.win,isDrawn:true,index:-1}
]);
 const preDrawShanten=shantenOf(state.hand,state.melds.length);
 let currentTsumoScore=null;
 try{
  const openMelds=state.melds.map(({type,tiles,from:meldFrom})=>type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from:meldFrom}));
  const isRiichi=$("riichi").checked||$("doubleRiichi").checked;
  const gs=createGameState({roundWind:$("round").value,seatWind:seat,doraIndicators:dora,uradoraIndicators:ura,isRiichi,isDoubleRiichi:$("doubleRiichi").checked,isIppatsu:$("ippatsu").checked,isHaitei:$("lastTile").checked,isHoutei:false,isRinshan:$("rinshan").checked,isChankan:false,isTenhou:$("tenhou").checked,isChiihou:$("chiihou").checked,honbaCount:honba,ruleset:{akaDora:{manzu:players===4?1:0,pinzu:1,souzu:1},openTanyao:true,doubleWindPairFu:4,kiriageMangan:false,kazoeYakuman:true}});
  const tsumoAnalysis=calculate({closedTiles:state.hand,openMelds,winningTile:{tile:state.win,isTsumo:true},gameState:gs});
  if(tsumoAnalysis.valid&&tsumoAnalysis.handInterpretations?.length){
   const score=tsumoAnalysis.handInterpretations[0];
   const han=score.han+kita,base=score.limit?score.basicPoints:basePoints(han,score.fu,score.limit);
   const payments=calcPayments(base,seat,true,players,from,honba,han,score.fu,score.limit);
   const yaku=score.yaku.map(y=>({name:yakuNames[y.name]||y.name,han:y.limit?"役満":y.han+"翻"}));
   if(score.dora)yaku.push({name:"ドラ",han:score.dora+"翻"});if(score.akadora)yaku.push({name:"赤ドラ",han:score.akadora+"翻"});if(score.uradora)yaku.push({name:"裏ドラ",han:score.uradora+"翻"});if(kita)yaku.push({name:"抜きドラ（北）",han:kita+"翻"});
   currentTsumoScore={han,fu:score.fu,limit:score.limit,yaku,payments,total:payments.reduce((sum,p)=>sum+p.amount,0)+sticks,riichi:isRiichi};
  }
 }catch(e){console.warn("現在のツモ和了判定",e);}
 const renderScore=s=>{
  if(!s)return '<p class="discard-no-score">この和了方法・条件では役が成立しません。別の待ちやリーチの有無で変わります。</p>';
  const limit=s.limit?({yakuman:"役満","double-yakuman":"二倍役満","triple-yakuman":"三倍役満","quadruple-yakuman":"四倍役満"})[s.limit]||"役満":s.han+"翻 "+s.fu+"符";
  return '<div class="discard-score"><div class="discard-score-head"><strong>'+limit+'</strong><b>'+fmtPoints(s.total)+'</b></div><div class="discard-yaku-list">'+s.yaku.map(y=>'<span>'+esc(y.name)+' <small>'+esc(y.han)+'</small></span>').join("")+'</div><small>'+(s.riichi?"門前リーチをかけた想定 · ":"")+s.payments.map(p=>windLabel(p.seat)+" "+fmtPoints(p.amount)).join(" / ")+'</small></div>';
 };
 const bestTotal=candidates.find(c=>c.bestScore)?.bestScore?.total;
 const cards=candidates.map(c=>{
  const waits=c.ukeire.length?c.ukeire.map(w=>'<span class="discard-wait">'+tileFace(w.code)+'<small>'+w.remain+'枚</small></span>').join(""):"<small>改善牌なし</small>";
  let target="";
  if(c.sh===0){
   target='<div class="discard-yaku-target"><strong>目指せる役・点数（待ち牌別）</strong>'+c.scored.map(w=>'<div class="discard-wait-score"><div>'+tileFace(w.code)+'<span>残り'+w.remain+'枚</span><span>'+(w.shapes.join("・")||"待ち形判定中")+'</span></div>'+renderScore(w.score)+'</div>').join("")+'</div>';
  }else{
   target='<div class="discard-yaku-target"><strong>目指せる役と完成時の点数目安</strong><div class="discard-hints">'+c.hints.slice(0,4).map(h=>{
   const e=estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks,c.redDora,c.doraCount,c.uraCount);
   const bonus=e?[e.doraCount?"ドラ"+e.doraCount+"枚":"",e.uraCount?"裏ドラ"+e.uraCount+"枚":"",e.redDora?"赤ドラ"+e.redDora+"枚":""].filter(Boolean).join(" · "):"";
   return '<span><b>'+esc(h.name)+'</b><small>'+esc(h.desc)+'</small><small>構成適合度の目安 '+Math.round(h.potential)+'/100</small>'+(e?'<em>'+(h.limit?"役満":e.han+"翻 "+e.fu+"符")+(bonus?" · "+esc(bonus):"")+' · '+fmtPoints(e.total)+'</em>':'')+'</span>';
 }).join("")+'</div><p class="discard-score-note">'+c.sh+'シャンテン時点の仮目標です。役の方向性を成立させるために必要な複合役を含む概算です。完成形の符・追加役・ドラ・待ち牌により実際の点数は変わります。</p></div>';
  }
  return '<article class="discard-option '+(c===strategyTop?"discard-best":"")+'"><div class="discard-option-head"><div class="discard-tile-wrap"><span>切る牌</span><strong class="discard-tile">'+tileFace(c.discard)+'</strong></div><div class="discard-stats"><strong>'+(c.sh===0?"テンパイ":c.sh+"シャンテン")+'</strong><span>受け入れ '+c.outs+'枚</span>'+(c.bestScore?'<em>最高 '+fmtPoints(c.bestScore.total)+'</em>':"")+'</div></div><div class="discard-waits"><span>'+(c.sh===0?"待ち牌":"受け入れ牌")+'</span><div>'+waits+'</div></div>'+target+'</article>';
 }).join("");
   const topYaku=strategyTop.hints?.[0]?.name||strategyTop.bestScore?.yaku?.[0]?.name||"役の方向性は未確定";
 const currentHandHtml='<section class="discard-current-hand"><strong>現在の手牌（理牌済み・ツモ牌を含む14枚）</strong><div class="discard-current-tiles">'+sortedCurrent.map(({tile,isDrawn})=>'<span class="discard-current-tile">'+tileFace(tile)+(isDrawn?'<small>ツモ牌</small>':'')+'</span>').join("")+'</div>'+
  (currentTsumoScore?'<div class="discard-current-status"><strong>ツモ和了成立</strong>'+renderScore(currentTsumoScore)+'</div>':
   (shantenOf(analysisTiles,state.melds.length)===-1?
    '<div class="discard-current-status"><strong>和了形（役なし）</strong><p>14枚の形は完成していますが、現在の設定では成立する役がありません。ドラだけでは和了できません。</p></div>':
    '<div class="discard-current-status"><strong>'+(preDrawShanten===0?'ツモ前の13枚は聴牌':'ツモ前の13枚は'+preDrawShanten+'シャンテン')+'</strong><p>'+(preDrawShanten===0?'今回のツモ牌では和了していません。下の打牌候補から切った後の待ちを確認してください。':'今回の14枚ではツモ和了の形になっていません。下の打牌候補で最善の一打を確認してください。')+'</p></div>'))+'</section>';
  result.innerHTML=currentHandHtml+'<div class="discard-summary"><strong>'+strategyNames[state.strategy]+'</strong>の推奨：<strong>'+tileFace(strategyTop.discard)+'</strong>を切る · '+(strategyTop.sh===0?"テンパイ":strategyTop.sh+"シャンテン")+' · 受け入れ '+strategyTop.outs+'枚 · 目標役 '+esc(topYaku)+' · 打点目安 '+(strategyTop.estimatedValue?fmtPoints(strategyTop.estimatedValue):"未算出")+'</div><p class="discard-score-note">'+strategyDescriptions[state.strategy]+'</p><div class="discard-list">'+cards+'</div><p class="help-text">※テンパイ時は和了牌ごとに役・翻・符・支払いを計算します。シャンテン時の役候補・構成適合度は牌姿からの方向性評価です。入力済みのドラ・裏ドラ・赤ドラ・北抜きは概算に反映します。相手の捨て牌など未入力の公開情報は受け入れ枚数に反映されません。</p>';
}
function setup(){
 buildPalette();renderTiles();
 ["dora","ura"].forEach(type=>{
  $(type+"Suit").addEventListener("change",()=>doraInputOptions(type));
  $(type+"Add").addEventListener("click",()=>addDoraTile(type));
  doraInputOptions(type);renderDoraTiles(type);
 });
 $("targetHand").addEventListener("click",()=>setTarget("hand"));
 $("targetWin").addEventListener("click",()=>setTarget("win"));
 $("clearHand").addEventListener("click",()=>{state.hand=[];state.win=null;renderTiles();clearError();});
 $("addMeld").addEventListener("click",addMeld);
 $("calculate").addEventListener("click",calculateHand);
 document.querySelectorAll("[data-discard-strategy]").forEach(button=>button.addEventListener("click",()=>{
  state.strategy=button.dataset.discardStrategy;
  document.querySelectorAll("[data-discard-strategy]").forEach(b=>{b.classList.toggle("active",b===button);b.setAttribute("aria-pressed",String(b===button));});
  if(!$("discardResult").hidden)analyzeDiscards();
 }));
 $("analyzeDiscards").onclick=()=>{
  const output=$("discardResult");
  output.hidden=false;
  output.innerHTML='<p class="help-text">分析しています…</p>';
  try{
   analyzeDiscards();
  }catch(error){
   console.error("何切る分析エラー",error);
   output.hidden=false;
   output.innerHTML='<p class="calc-error">分析中にエラーが発生しました：'+esc(error?.message||error)+'。牌の入力を確認して、もう一度お試しください。</p>';
  }
 };
 $("players").addEventListener("change",()=>updatePlayerOptions("players"));
 $("seat").addEventListener("change",()=>updatePlayerOptions("seat"));
 $("selfRole").addEventListener("change",()=>updatePlayerOptions("role"));
 $("winType").addEventListener("change",updatePlayerOptions);
 $("meldType").addEventListener("change",()=>{meldInputOptions();updatePlayerOptions();});
 $("meldSuit").addEventListener("change",meldInputOptions);
 $("meldRank").addEventListener("change",renderMeldPreview);
 $("meldRed").addEventListener("change",renderMeldPreview);
 $("doubleRiichi").addEventListener("change",()=>{if($("doubleRiichi").checked)$("riichi").checked=true;});
 $("riichi").addEventListener("change",()=>{if(!$("riichi").checked)$("doubleRiichi").checked=false;});
 updatePlayerOptions();
}
setup();
