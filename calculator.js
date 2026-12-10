import { calculate, createGameState, createMeld } from "https://esm.sh/riichi-score@3.0.0";

const $ = (id) => document.getElementById(id);
const state = { hand: [], win: null, target: "hand", melds: [], strategy: "balanced" };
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
const tileFace = code => {
 const rank=Number(code[0]),s=code[1];
 const group=s==="z"?"honors":({m:"manzu",s:"souzu",p:"pinzu"})[s];
 const honorId=({1:"east",2:"south",3:"west",4:"north",5:"white",6:"green",7:"red"})[rank];
 const tileId=s==="z"?honorId:code;
 if(!group||!tileId)return '<span class="tile-art tile-art-fallback">?</span>';
 return `<svg class="tile-art" viewBox="0 0 33 47" role="img" aria-label="${code}"><use href="./assets/tiles/${group}.svg#tile-${tileId}"></use></svg>`;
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
 const normal=tile[0]==="0"?"5"+tile[1]:tile;
 const all=[...state.hand,...(state.win?[state.win]:[]),...state.melds.flatMap(m=>m.tiles)];
 const same=all.filter(t=>(t[0]==="0"?"5"+t[1]:t)===normal).length;
 if(same>=4){showError("同じ種類の牌は合計4枚までです。");return;}
 if(state.target==="hand"){
  const limit=13-state.melds.length*3;
  if(state.hand.length>=limit){showError(`手牌は現在${limit}枚までです。鳴いた面子の数を確認してください。`);return;}
  state.hand.push(tile);
 }else{
  if(state.win){state.win=null;}
  state.win=tile;
 }
 renderTiles();clearError();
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
  if(state.melds.length>=4)throw new Error("鳴き面子・槓は合計4組までです。");
  const type=$("meldType").value,tiles=parseTileList($("meldTiles").value);
  const expected=type==="daiminkan"||type==="shouminkan"||type==="ankan"?4:3;
  if(tiles.length!==expected)throw new Error(`${type.includes("kan")?"槓":"面子"}は${expected}枚入力してください。`);
  const players=Number($("players").value);
  if(players===3&&type==="run")throw new Error("三麻ではチーできません。");
  if(players===3&&tiles.some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬を使用できません。");
  if(players===3&&tiles.includes("0m"))throw new Error("三麻では赤五萬を使用できません。");
  const all=[...state.hand,...(state.win?[state.win]:[]),...state.melds.flatMap(m=>m.tiles),...tiles];
  const counts={};
  all.forEach(t=>{const key=t[0]==="0"?"5"+t[1]:t;counts[key]=(counts[key]||0)+1;});
  if(Object.values(counts).some(n=>n>4))throw new Error("同じ種類の牌は合計4枚までです。");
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
  const all=[...state.hand,state.win,...state.melds.flatMap(m=>m.tiles)];
  const count={};all.forEach(t=>{const k=t[0]==="0"?"5"+t[1]:t;count[k]=(count[k]||0)+1;});
  if(Object.values(count).some(n=>n>4))throw new Error("同じ牌は合計4枚までです。");
  const dora=parseTileList($("dora").value||""),ura=parseTileList($("ura").value||"");
  if(players===3&&[...dora,...ura].some(t=>t[1]==="m"&&Number(t[0])>=2&&Number(t[0])<=8))throw new Error("三麻では二萬〜八萬をドラ表示牌にできません。");
  const honba=Number($("honba").value);
  if(!Number.isInteger(honba)||honba<0||honba>99)throw new Error("本場は0〜99から選択してください。");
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
function yakuDirectionHints(tiles){
 const all=[...tiles,...state.melds.flatMap(m=>m.tiles)],suited=all.filter(t=>t[1]!=="z"),suitSet=[...new Set(suited.map(t=>t[1]))],hasHonor=all.some(t=>t[1]==="z");
 const allSimple=all.every(t=>t[1]!=="z"&&Number(t[0])>=2&&Number(t[0])<=8),allTerminalHonor=all.every(t=>t[1]==="z"||Number(t[0])===1||Number(t[0])===9);
 const counts=Array(34).fill(0);all.forEach(t=>counts[tileIndex(t)]++);const pairs=counts.filter(n=>n>=2).length,hints=[];
 const open=state.melds.some(m=>m.type!=="ankan");
 if(allSimple)hints.push({name:"断么九",desc:"2〜8の数牌だけに寄せる方向",han:1,fu:30});
 if(suitSet.length===1&&hasHonor)hints.push({name:"混一色",desc:"一種類の数牌＋字牌にまとめる方向",han:open?2:3,fu:30});
 if(suitSet.length===1&&!hasHonor)hints.push({name:"清一色",desc:"一種類の数牌だけにまとめる方向",han:open?5:6,fu:30});
 if(state.melds.length===0&&pairs>=3)hints.push({name:"七対子",desc:"対子を増やして7組を目指す方向",han:2,fu:25});
 if(pairs>=2)hints.push({name:"対々和",desc:"刻子を中心に組み立てる方向",han:2,fu:40});
 const winds=[$("round").value,selectedSeatWind()].map(v=>({east:1,south:2,west:3,north:4})[v]),yakuhai=[5,6,7,...winds].filter((v,i,a)=>a.indexOf(v)===i);
 yakuhai.forEach(rank=>{if(counts[26+rank]>=2)hints.push({name:({5:"白",6:"發",7:"中"})[rank]||"役牌",desc:"字牌の対子を刻子にする方向",han:1,fu:30});});
 if(allTerminalHonor)hints.push({name:"混老頭",desc:"么九牌と字牌に寄せ、対々和または七対子と複合",han:2,fu:40,extraHan:2});
 if(state.melds.length===0&&allTerminalHonor)hints.push({name:"国士無双",desc:"么九牌13種類を集める特殊形",han:13,fu:0,limit:"yakuman"});
 if(!hints.length)hints.push({name:"役はまだ絞れません",desc:"手牌の伸び方とテンパイ形で候補が変わります",han:0,fu:0});
 return [...new Map(hints.map(x=>[x.name,x])).values()];
}
function estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks){
 if(!h.han)return null;
 const han=h.han+(h.extraHan||0)+kita,base=h.limit?8000:basePoints(han,h.fu,h.limit);
 const payments=calcPayments(base,seat,isTsumo,players,from,honba,han,h.fu,h.limit);
 return {han,fu:h.fu,limit:h.limit,payments,total:payments.reduce((sum,p)=>sum+p.amount,0)+sticks};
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
function scoreDiscardWait(after,wait,players,seat,from,isTsumo,dora,kita,honba,sticks){
 const openMelds=state.melds.map(({type,tiles,from:meldFrom})=>type==="ankan"?createMeld({type,tiles}):createMeld({type,tiles,from:meldFrom})),closed=state.melds.every(m=>m.type==="ankan");
 let best=null;
 for(const riichi of [false,...(closed?[true]:[])]){
  try{
   const gs=createGameState({roundWind:$("round").value,seatWind:seat,doraIndicators:dora,uradoraIndicators:[],isRiichi:riichi,isDoubleRiichi:false,isIppatsu:false,isHaitei:false,isHoutei:false,isRinshan:false,isChankan:false,isTenhou:false,isChiihou:false,honbaCount:honba,ruleset:{akaDora:{manzu:players===4?1:0,pinzu:1,souzu:1},openTanyao:true,doubleWindPairFu:4,kiriageMangan:false,kazoeYakuman:true}});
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
 const known=[...analysisTiles,...meldTiles],visible=Array(34).fill(0);known.forEach(t=>visible[tileIndex(t)]++);
 if(visible.some(n=>n>4)){result.innerHTML='<p class="calc-error">同じ種類の牌は合計4枚までです。手牌と鳴き面子を確認してください。</p>';return;}
 let dora=[],kita=players===3?Number($("kita").value||0):0;
 try{dora=parseTileList($("dora").value||"");}catch(e){result.innerHTML='<p class="calc-error">'+esc(e.message)+'</p>';return;}
 const honba=Number($("honba").value||0),sticks=Number($("sticks").value||0)*1000,legal=Array.from({length:34},(_,i)=>i).filter(i=>!(players===3&&i>=1&&i<=7));
 const candidates=[...new Set(analysisTiles)].map(discard=>{
  const after=analysisTiles.slice();after.splice(after.indexOf(discard),1);
  const sh=shantenOf(after,state.melds.length,players),ukeire=[];let outs=0;
  for(const i of legal){const remain=4-visible[i];if(remain<=0)continue;const nextSh=shantenOf(after.concat(indexCode(i)),state.melds.length,players);if(nextSh<sh){ukeire.push({code:indexCode(i),remain,shanten:nextSh});outs+=remain;}}
  const scored=sh===0?ukeire.map(w=>({...w,shapes:waitShapeTypes(after,w.code,state.melds.length),score:scoreDiscardWait(after,w.code,players,seat,from,isTsumo,dora,kita,honba,sticks)})):[];
  const bestScore=scored.reduce((best,w)=>w.score&&(!best||w.score.total>best.total)?w.score:best,null);
  return {discard,sh,outs,ukeire,scored,bestScore,hints:sh>0?yakuDirectionHints(after):[]};
 }).map(c=>{
  const estimates=c.hints.map(h=>estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks)).filter(Boolean);
  c.estimatedValue=Math.max(c.bestScore?.total||0,...estimates.map(e=>e.total));
  return c;
 }).sort((a,b)=>{
  const tie=tileSortKey(a.discard)-tileSortKey(b.discard);
  if(state.strategy==="tenpai")return a.sh-b.sh||b.outs-a.outs||b.estimatedValue-a.estimatedValue||tie;
  if(state.strategy==="value")return b.estimatedValue-a.estimatedValue||a.sh-b.sh||b.outs-a.outs||tie;
  const rank=c=>-(c.sh*10000)+Math.log1p(c.outs)*250+Math.log1p(c.estimatedValue)*85;
  return rank(b)-rank(a)||a.sh-b.sh||b.outs-a.outs||tie;
 });
 const bestSh=candidates[0]?.sh,bestOuts=candidates[0]?.outs,fmtPoints=n=>Number(n||0).toLocaleString()+"点";
 const strategyNames={tenpai:"聴牌重視",value:"打点重視",balanced:"バランス型"};
 const strategyDescriptions={tenpai:"シャンテン数を最優先し、同じ距離なら受け入れ枚数が多い候補を上位にします。",value:"成立可能な役・翻数・点数の推定を優先します。遠い高打点候補も上位になる場合があります。",balanced:"シャンテン数・受け入れ枚数・完成時の打点目安を合わせて評価します。"};
 const strategyTop=candidates[0];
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
   target='<div class="discard-yaku-target"><strong>目指せる役と完成時の点数目安</strong><div class="discard-hints">'+c.hints.map(h=>{const e=estimateYakuHint(h,players,seat,from,isTsumo,kita,honba,sticks);return '<span><b>'+esc(h.name)+'</b><small>'+esc(h.desc)+'</small>'+(e?'<em>'+ (h.limit?"役満":e.han+"翻 "+e.fu+"符")+' · '+fmtPoints(e.total)+'</em>':'')+'</span>';}).join("")+'</div><p class="discard-score-note">'+c.sh+'シャンテン時点の仮目標です。役の方向性を成立させるために必要な複合役を含む概算です。完成形の符・追加役・ドラ・待ち牌により実際の点数は変わります。</p></div>';
  }
  return '<article class="discard-option '+(c.sh===bestSh&&c.outs===bestOuts?"discard-best":"")+'"><div class="discard-option-head"><div class="discard-tile-wrap"><span>切る牌</span><strong class="discard-tile">'+tileFace(c.discard)+'</strong></div><div class="discard-stats"><strong>'+(c.sh===0?"テンパイ":c.sh+"シャンテン")+'</strong><span>受け入れ '+c.outs+'枚</span>'+(c.bestScore?'<em>最高 '+fmtPoints(c.bestScore.total)+'</em>':"")+'</div></div><div class="discard-waits"><span>'+(c.sh===0?"待ち牌":"受け入れ牌")+'</span><div>'+waits+'</div></div>'+target+'</article>';
 }).join("");
 result.innerHTML='<div class="discard-summary"><strong>'+strategyNames[state.strategy]+'</strong>の推奨：<strong>'+tileFace(strategyTop.discard)+'</strong>を切る · '+(strategyTop.sh===0?"テンパイ":strategyTop.sh+"シャンテン")+' · 受け入れ '+strategyTop.outs+'枚 · 打点目安 '+(strategyTop.estimatedValue?fmtPoints(strategyTop.estimatedValue):"未算出")+'</div><p class="discard-score-note">'+strategyDescriptions[state.strategy]+'</p><div class="discard-list">'+cards+'</div><p class="help-text">※テンパイ候補は和了牌ごとに役・翻・符・支払いを計算。1シャンテン以上の役・打点は現在の牌姿からの方向性推定で、確定した完成予測ではありません。裏ドラ・一発・海底など未確定要素は含みません。三麻は設定済みのツモ損なし支払いを使用します。</p>';
}
function setup(){
 buildPalette();renderTiles();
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
 $("meldType").addEventListener("change",updatePlayerOptions);
 $("doubleRiichi").addEventListener("change",()=>{if($("doubleRiichi").checked)$("riichi").checked=true;});
 $("riichi").addEventListener("change",()=>{if(!$("riichi").checked)$("doubleRiichi").checked=false;});
 updatePlayerOptions();
}
setup();
