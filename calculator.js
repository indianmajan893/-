import { calculate, createGameState, createMeld } from "https://esm.sh/riichi-score@3.0.0";

const $ = (id) => document.getElementById(id);
const state = { hand: [], win: null, target: "hand", melds: [] };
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
const tileFace = code => {
 const rank=Number(code[0]),s=code[1];
 if(s==="z"){
  const honor=suits[3].names[rank-1];
  if(rank===5) return `<span class="honor-glyph dragon-white"><i></i></span>`;
  return `<span class="honor-glyph ${rank<=4?"wind":rank===6?"dragon-green":"dragon-red"}">${honor}</span>`;
 }
 const n=rank===0?5:rank;
 if(s==="m") return `<span class="manzu-face"><b>${["","一","二","三","四","五","六","七","八","九"][n]}</b><i>萬</i></span>`;
 if(s==="p"){
  const positions={
   1:[[2,2]],2:[[0,0],[4,4]],3:[[0,0],[2,2],[4,4]],
   4:[[0,0],[0,4],[4,0],[4,4]],5:[[0,0],[0,4],[2,2],[4,0],[4,4]],
   6:[[0,0],[0,2],[0,4],[4,0],[4,2],[4,4]],
   7:[[0,0],[0,2],[0,4],[2,2],[4,0],[4,2],[4,4]],
   8:[[0,0],[0,2],[0,4],[2,0],[2,4],[4,0],[4,2],[4,4]],
   9:[[0,0],[0,2],[0,4],[2,0],[2,2],[2,4],[4,0],[4,2],[4,4]]
  };
  return `<span class="pinzu-face">${positions[n].map(([r,col])=>`<i style="grid-row:${r+1};grid-column:${col+1}"></i>`).join("")}</span>`;
 }
 const bambooLayouts={
  1:[[2,2]],2:[[0,0],[4,4]],3:[[0,0],[2,2],[4,4]],
  4:[[0,0],[0,4],[4,0],[4,4]],5:[[0,0],[0,4],[2,2],[4,0],[4,4]],
  6:[[0,0],[0,2],[0,4],[4,0],[4,2],[4,4]],
  7:[[0,0],[0,2],[0,4],[2,2],[4,0],[4,2],[4,4]],
  8:[[0,0],[0,2],[0,4],[2,0],[2,4],[4,0],[4,2],[4,4]],
  9:[[0,0],[0,2],[0,4],[2,0],[2,2],[2,4],[4,0],[4,2],[4,4]]
 };
 return `<span class="souzu-face">${bambooLayouts[n].map(([r,col],i)=>`<i class="bamboo-${i%3}" style="grid-row:${r+1};grid-column:${col+1}"></i>`).join("")}</span>`;
};
const tileName = code => {
 const rank=Number(code[0]),s=code[1];
 if(s==="m")return rank===0?"赤五萬":suits[0].names[rank-1];
 if(s==="p")return rank===0?"赤五筒":suits[1].names[rank-1];
 if(s==="s")return rank===0?"赤五索":suits[2].names[rank-1];
 return suits[3].names[rank-1];
};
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
  suit.names.forEach((name,i)=>{
   const rank=i+1;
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
 if(state.target==="hand"){
  const limit=13-state.melds.length*3;
  if(state.hand.length>=limit){showError(`手牌は現在${limit}枚までです。鳴いた面子の数を確認してください。`);return;}
  state.hand.push(tile);
 }else{
  if(state.win){state.win=null;}
  state.win=tile;
 }
 renderTiles();
}
function removeHand(i){state.hand.splice(i,1);renderTiles();}
function renderTiles(){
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
function validTileCode(s){return /^(?:[1-9][mps]|[1-7]z|0[mps])$/.test(s);}
function parseTileList(value){
 const items=value.split(/[\s,、]+/).filter(Boolean);
 if(items.some(x=>!validTileCode(x)))throw new Error("牌の入力形式が正しくありません。例：1m,2m,3m / 1p / 5z");
 return items;
}
function addMeld(){
 try{
  const type=$("meldType").value,tiles=parseTileList($("meldTiles").value);
  const expected=type==="daiminkan"||type==="shouminkan"||type==="ankan"?4:3;
  if(tiles.length!==expected)throw new Error(`${type.includes("kan")?"槓":"面子"}は${expected}枚入力してください。`);
  const from=$("meldFrom").value;
  const meld=type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from});
  state.melds.push({...meld,label:({run:"チー",triplet:"ポン",daiminkan:"明槓",shouminkan:"加槓",ankan:"暗槓"})[type]});
  $("meldTiles").value="";renderTiles();clearError();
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
    for(const s of ["south","west"])payments.push({seat:s,amount:dealerTsumo[tier]+100*honba});
   }else{
    for(const s of ["south","west"])payments.push({seat:s,amount:ceil100(base*3)+100*honba});
   }
  }else{
   const other=["east","south","west"].find(s=>s!==seat&&s!=="east");
   if(tier>0){
    payments.push({seat:"east",amount:sanmaChildPayments[tier][0]+100*honba});
    payments.push({seat:other,amount:sanmaChildPayments[tier][1]+100*honba});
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
  const players=Number($("players").value),seat=$("seat").value,round=$("round").value;
  const isTsumo=$("winType").value==="tsumo",from=$("from").value;
  if(players===3&&["north"].includes(seat))throw new Error("三麻に北家はありません。");
  if(players===3&&from==="north"&&!isTsumo)throw new Error("三麻に北家はありません。");
  if(players===3&&[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)].filter(Boolean).some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬を使用できません。");
  if(players===3&&[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)].filter(Boolean).includes("0m"))throw new Error("三麻では赤五萬を使用できません。");
  if(!isTsumo&&from===seat)throw new Error("ロンした相手は自分以外の席を選択してください。");
  const expected=13-state.melds.length*3;
  if(state.hand.length!==expected)throw new Error(`手牌が${expected}枚必要です（現在${state.hand.length}枚）。`);
  if(!state.win)throw new Error("和了牌を選択してください。");
  const all=[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)];
  const count={};all.forEach(t=>{const k=t[0]==="0"?"5"+t[1]:t;count[k]=(count[k]||0)+1;});
  if(Object.values(count).some(n=>n>4))throw new Error("同じ牌は合計4枚までです。");
  const dora=parseTileList($("dora").value||""),ura=parseTileList($("ura").value||"");
  if(players===3&&[...dora,...ura].some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬をドラ表示牌にできません。");
  const kita=players===3?Number($("kita").value||0):0;
  if(kita<0||kita>4||!Number.isInteger(kita))throw new Error("北抜き枚数は0〜4枚で入力してください。");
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
   honbaCount:Number($("honba").value||0),
   ruleset:{akaDora:red,openTanyao:true,doubleWindPairFu:4,kiriageMangan:false,kazoeYakuman:true}
  });
  const winningTile=isTsumo?{tile:state.win,isTsumo:true}:{tile:state.win,from};
  const analysis=calculate({closedTiles:state.hand,openMelds,winningTile,gameState:gs});
  if(!analysis.valid)throw new Error(analysis.errors.join(" / "));
  const score=analysis.handInterpretations[0];
  const extraKita=kita;
  const han=score.han+extraKita;
  const base=score.limit?score.basicPoints:basePoints(han,score.fu,score.limit);
  const payments=calcPayments(base,seat,isTsumo,players,from,Number($("honba").value||0),han,score.fu,score.limit);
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
function updatePlayerOptions(){
 const three=$("players").value==="3";
 const seat=$("seat"),from=$("from"),meldFrom=$("meldFrom");
 [...seat.options].forEach(o=>o.hidden=three&&o.value==="north");
 [...from.options].forEach(o=>o.hidden=three&&o.value==="north");
 [...meldFrom.options].forEach(o=>o.hidden=three&&o.value==="north");
 if(three&&seat.value==="north")seat.value="east";
 if(three&&from.value==="north")from.value="south";
 $("fromWrap").hidden=$("winType").value==="tsumo";
 $("kitaWrap").hidden=!three;
 $("meldFromWrap").hidden=$("meldType").value==="ankan";
 buildPalette();
 renderTiles();
}

const tileIndex = code => {
 const rank=Number(code[0]),s=code[1];
 return (s==="m"?0:s==="p"?9:s==="s"?18:27)+(rank===0?4:rank-1);
};
const indexCode = i => i<27 ? `${i%9+1}${["m","p","s"][Math.floor(i/9)]}` : `${i-27+1}z`;
const tileSortKey = code => tileIndex(code)+(code[0]==="0"?0.1:0);
function shantenOf(tiles, openCount, players){
 const counts=Array(34).fill(0);
 for(const t of tiles)counts[tileIndex(t)]++;
 let best=8;
 const memo=new Set();
 function dfs(i,m,t,p){
  while(i<34&&counts[i]===0)i++;
  if(i>=34){
   const usable=Math.min(t,Math.max(0,4-openCount-m));
   best=Math.min(best,8-2*(openCount+m)-usable-p);
   return;
  }
  const key=counts.join("")+"|"+i+"|"+m+"|"+t+"|"+p;
  if(memo.has(key))return;
  memo.add(key);
  counts[i]--; dfs(i,m,t,p); counts[i]++;
  if(counts[i]>=3){counts[i]-=3;dfs(i,m+1,t,p);counts[i]+=3;}
  if(i<27&&i%9<=6&&counts[i+1]&&counts[i+2]){
   counts[i]--;counts[i+1]--;counts[i+2]--;dfs(i,m+1,t,p);counts[i]++;counts[i+1]++;counts[i+2]++;
  }
  if(counts[i]>=2){
   counts[i]-=2;dfs(i,m,t,p===0?1:p);counts[i]+=2;
   if(t<4){counts[i]-=2;dfs(i,m,t+1,p);counts[i]+=2;}
  }
  if(t<4&&i<27){
   if(i%9<=7&&counts[i+1]){counts[i]--;counts[i+1]--;dfs(i,m,t+1,p);counts[i]++;counts[i+1]++;}
   if(i%9<=6&&counts[i+2]){counts[i]--;counts[i+2]--;dfs(i,m,t+1,p);counts[i]++;counts[i+2]++;}
  }
 }
 dfs(0,0,0,0);
 if(openCount===0){
  const pairs=counts.reduce((n,c)=>n+(c>=2?1:0),0);
  const distinct=counts.reduce((n,c)=>n+(c>0?1:0),0);
  best=Math.min(best,6-pairs+Math.max(0,7-distinct));
  const terminals=[0,8,9,17,18,26,27,28,29,30,31,32,33];
  const unique=terminals.filter(i=>counts[i]>0).length;
  const hasPair=terminals.some(i=>counts[i]>=2);
  best=Math.min(best,13-unique-(hasPair?1:0));
 }
 return best;
}
function analyzeDiscards(){
 const result=$("discardResult");
 result.hidden=false;
 if(state.hand.length!==13-state.melds.length*3){
  result.innerHTML='<p class="calc-error">何切る分析には、和了牌を除く手牌を必要枚数入力してください。</p>';return;
 }
 const players=Number($("players").value);
 if(state.hand.some(t=>players===3&&t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8)){
  result.innerHTML='<p class="calc-error">三麻で使用できない二萬〜八萬が含まれています。</p>';return;
 }
 const known=[...state.hand,...state.melds.flatMap(m=>m.tiles)];
 const visible=Array(34).fill(0);
 known.forEach(t=>visible[tileIndex(t)]++);
 const legal=Array.from({length:34},(_,i)=>i).filter(i=>!(players===3&&i>=1&&i<=7));
 const candidates=[...new Set(state.hand)].map(discard=>{
  const after=state.hand.slice();after.splice(after.indexOf(discard),1);
  const sh=shantenOf(after,state.melds.length,players);
  const waits=[];
  let outs=0;
  for(const i of legal){
   const remain=4-visible[i];
   if(remain<=0)continue;
   const next=after.concat(indexCode(i));
   if(shantenOf(next,state.melds.length,players)<sh){
    waits.push({code:indexCode(i),remain});outs+=remain;
   }
  }
  return {discard,sh,outs,waits};
 }).sort((a,b)=>a.sh-b.sh||b.outs-a.outs||tileSortKey(a.discard)-tileSortKey(b.discard));
 const bestSh=candidates[0]?.sh;
 result.innerHTML=`
  <div class="discard-summary">最も良い候補：<strong>${bestSh===0?"テンパイ":bestSh+"シャンテン"}</strong> · 受け入れ枚数が多い順に比較</div>
  <div class="discard-list">${candidates.map((c,i)=>`
   <article class="discard-option ${c.sh===bestSh&&c.outs===candidates[0].outs?"discard-best":""}">
    <div class="discard-option-head"><div class="discard-tile-wrap"><span>切る牌</span><strong class="discard-tile">${tileFace(c.discard)}</strong></div>
     <div class="discard-stats"><strong>${c.sh===0?"テンパイ":c.sh+"シャンテン"}</strong><span>受け入れ ${c.outs}枚</span></div></div>
    <div class="discard-waits"><span>受け入れ牌</span><div>${c.waits.length?c.waits.map(w=>`<span class="discard-wait">${tileFace(w.code)}<small>${w.remain}</small></span>`).join(""):"<small>改善牌なし</small>"}</div></div>
   </article>`).join("")}</div>
  <p class="help-text">※受け入れ枚数は、入力した手牌と鳴き面子に見えている牌を除いた残り枚数です。赤牌は同じ数字の牌として数えます。</p>`;
}

function setup(){
 buildPalette();renderTiles();
 $("targetHand").addEventListener("click",()=>setTarget("hand"));
 $("targetWin").addEventListener("click",()=>setTarget("win"));
 $("clearHand").addEventListener("click",()=>{state.hand=[];state.win=null;renderTiles();clearError();});
 $("addMeld").addEventListener("click",addMeld);
 $("calculate").addEventListener("click",calculateHand);
 $("analyzeDiscards").addEventListener("click",analyzeDiscards);
 $("players").addEventListener("change",updatePlayerOptions);
 $("winType").addEventListener("change",updatePlayerOptions);
 $("meldType").addEventListener("change",updatePlayerOptions);
 $("doubleRiichi").addEventListener("change",()=>{if($("doubleRiichi").checked)$("riichi").checked=true;});
 $("riichi").addEventListener("change",()=>{if(!$("riichi").checked)$("doubleRiichi").checked=false;});
 updatePlayerOptions();
}
setup();
