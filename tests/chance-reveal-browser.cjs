const fs = require("node:fs");
const { chromium } = require("playwright");

const game = fs.readFileSync("game.js", "utf8");
const css = fs.readFileSync("style.css", "utf8");

function extractFunction(name) {
  const start = game.indexOf("function " + name + "(");
  if (start < 0) throw new Error("Missing function " + name);
  const brace = game.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < game.length; i++) {
    if (game[i] === "{") depth++;
    if (game[i] === "}" && --depth === 0) return game.slice(start, i + 1);
  }
  throw new Error("Unclosed function " + name);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await page.setContent('<style>' + css + '</style><div id="chanceReveal" class="chance-reveal" role="alert" aria-live="assertive" hidden></div><div id="chanceUseReveal" class="chance-use-reveal" role="alert" aria-live="assertive" hidden></div><div id="gameLifecycleReveal" class="game-lifecycle-reveal" role="alert" aria-live="assertive" hidden></div>');
    const script = [
      'const CHANCE_CARD_DISPLAY_NAMES={"超大当たり":"独り勝ち","大当たり":"全員福招き","ハズレ":"貧乏くじ","道連れ":"道連れ"};',
      'const CHANCE_CARDS=[["超大当たり"],["大当たり"],["ハズレ"],["道連れ"]];',
      'let chanceRevealQueue=[],chanceRevealPlaying=false,chanceRevealTimers=[],chanceRevealRunId=0;',
      'const shownChanceEventIds=new Set(),shownChanceActivationKeys=new Set(),shownGameLifecycleEventIds=new Set();let chanceUseRevealTimer=null,chanceUseRevealStartTimer=null,chanceUsedPlayerIds=new Set(),chanceDraws=[],gameLifecycleTimer=null,gameLifecycleStartTimer=null,players=[{id:"a",display_name:"東家"},{id:"b",display_name:"南家"},{id:"c",display_name:"西家"}];',
      'function chanceActivationKey(){return "test-activation"} function renderChanceDraw(){} function sharedEventStartDelay(){return 0;}',
      'function playPlutonSound(){} function playChanceAnticipationSound(){} function playChanceActivationSound(){} function playChanceOutcomeSound(){} function playGameLifecycleSound(){}',
      'function $(id){return document.getElementById(id)}',
      'function esc(v){return String(v??"").replace(/[&<>"\\x27]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;", "\\x27":"&#39;"}[c]))}',
      extractFunction("chanceCardDisplayName"),
      extractFunction("chanceCardArtMarkup"),
      'const CHANCE_POINT_EFFECTS={"超大当たり":{self:8000,others:-3000},"大当たり":{self:5000,others:2000},"ハズレ":{self:-4000,others:2000},"道連れ":{self:-8000,others:-4000}};',
      'const CHANCE_WIN_MULTIPLIERS={"追い風":1.5,"倍プッシュ":2};',
      'const CHANCE_GLOBAL_WIN_MULTIPLIERS={"全員祝福":1.5,"大荒れ":1.5};',
      extractFunction("calculateChanceUseImpact"),
      extractFunction("chanceMultiplierText"),
      extractFunction("chanceSourceText"),
      extractFunction("chanceUseImpactMarkup"),
      extractFunction("clearChanceRevealTimers"),
      extractFunction("showChanceReveal"),
      extractFunction("playChanceRevealQueue"),
      extractFunction("showChanceUseReveal"),
      extractFunction("showGameLifecycleReveal")
    ].join("\n");
    await page.addScriptTag({ content: script });

    const cases = [
      { name: "超大当たり", display: "独り勝ち", side: "heaven", mode: "pluton", delay: 3000 },
      { name: "大当たり", display: "全員福招き", side: "heaven", mode: "regular", delay: 500 },
      { name: "ハズレ", display: "貧乏くじ", side: "hell", mode: "regular", delay: 500 },
      { name: "道連れ", display: "道連れ", side: "hell", mode: "regular", delay: 1480 }
    ];

    for (const item of cases) {
      await page.evaluate(name => showChanceReveal({
        id: "browser-" + name,
        card_name: name,
        player_name: "実機確認",
        emoji: name === "超大当たり" || name === "大当たり" ? "👼" : "😈",
        effect_text: "演出表示テスト"
      }), item.name);

      await page.waitForTimeout(30);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
      const initial = await page.evaluate(() => {
        const root = $("chanceReveal");
        const word = root.querySelector(".chance-pluton-word");
        return {
          visible: !root.hidden && getComputedStyle(root).display !== "none",
          active: root.classList.contains("active"),
          className: root.className,
          plutonAnimation: word ? getComputedStyle(word).animationName : "missing",
          tease: root.classList.contains("tease"),
          hasTitle: root.textContent.includes(root.querySelector("h2")?.textContent || "__missing__")
        };
      });
      if (!initial.visible || !initial.active || !initial.className.includes(item.side) || !initial.className.includes(item.mode)) {
        throw new Error(item.name + " initial render mismatch: " + JSON.stringify(initial));
      }
      if (item.mode === "pluton" && initial.plutonAnimation !== "none") {
        throw new Error(item.name + " pluton animation started before the tease phase: " + JSON.stringify(initial));
      }
      if (item.mode === "pluton") {
        await page.waitForTimeout(650);
        const tease = await page.evaluate(() => {
          const root = $("chanceReveal");
          const word = root.querySelector(".chance-pluton-word");
          return { active: root.classList.contains("active"), tease: root.classList.contains("tease"), animation: word ? getComputedStyle(word).animationName : "missing" };
        });
        if (!tease.active || !tease.tease || tease.animation !== "chance-pluton") {
          throw new Error(item.name + " pluton sound/visual tease phase mismatch: " + JSON.stringify(tease));
        }
      }

      await page.waitForTimeout(item.delay + 750);
      const revealed = await page.evaluate(() => {
        const root = $("chanceReveal");
        const content = root.querySelector(".chance-reveal-content");
        const backdrop = root.querySelector(".chance-reveal-backdrop");
        return {
          revealed: root.classList.contains("revealed"),
          contentOpacity: Number(getComputedStyle(content).opacity),
          backdropOpacity: Number(getComputedStyle(backdrop).opacity),
          title: root.querySelector("h2")?.textContent,
          effect: root.querySelector(".chance-reveal-effect")?.textContent
        };
      });
      if (!revealed.revealed || revealed.contentOpacity < 0.9 || revealed.backdropOpacity < 0.9 || revealed.title !== item.display || revealed.effect !== "演出表示テスト") {
        throw new Error(item.name + " reveal stage mismatch: " + JSON.stringify(revealed));
      }

      await page.evaluate(() => {
        clearChanceRevealTimers();
        chanceRevealQueue = [];
        chanceRevealPlaying = false;
        $("chanceReveal").hidden = true;
        $("chanceReveal").className = "chance-reveal";
        $("chanceReveal").innerHTML = "";
      });
    }
    await page.evaluate(() => showChanceUseReveal({cards:[
      {player_id:"a",player_name:"東家",card_name:"超大当たり",emoji:"🌟",effect_text:"本人＋8,000点／他−3,000点"},
      {player_id:"b",player_name:"南家",card_name:"道連れ",emoji:"💀",effect_text:"本人−8,000点／他−4,000点"}
    ]}));
    await page.waitForTimeout(30);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
    const activation=await page.evaluate(()=>({
      visible:!$("chanceUseReveal").hidden,
      active:$("chanceUseReveal").classList.contains("active"),
      hasHeadline:$("chanceUseReveal").textContent.includes("チャンスカード発動"),
      hasFirst:$("chanceUseReveal").textContent.includes("独り勝ち"),
      hasSecond:$("chanceUseReveal").textContent.includes("道連れ"),
      hasEffect:$("chanceUseReveal").textContent.includes("本人＋8,000点／他−3,000点"),
      hasTotals:$("chanceUseReveal").textContent.includes("東家")&&$("chanceUseReveal").textContent.includes("固定点数変動 +4,000点")&&$("chanceUseReveal").textContent.includes("固定点数変動 -11,000点")&&$("chanceUseReveal").textContent.includes("固定点数変動 -7,000点")
    }));
    if(!activation.visible||!activation.active||!activation.hasHeadline||!activation.hasFirst||!activation.hasSecond||!activation.hasEffect||!activation.hasTotals)
      throw new Error("card-use announcement mismatch: "+JSON.stringify(activation));

    for (const item of [
      {id:"browser-start",type:"game_started",className:"is-start",headline:"ゲームスタート！",round:"東1局から対局開始"},
      {id:"browser-finish",type:"game_finished",className:"is-finish",headline:"ゲーム終了！",round:"最終局：東4局"}
    ]) {
      await page.evaluate(item => showGameLifecycleReveal({
        id:item.id,event_type:item.type,
        payload:item.type==="game_started"
          ? {wind:"東",hand_no:1,players:[{display_name:"親"},{display_name:"子"},{display_name:"南家"}]}
          : {wind:"東",hand_no:4}
      }),item);
      await page.waitForTimeout(30);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
      const lifecycle=await page.evaluate(()=>({
        visible:!$("gameLifecycleReveal").hidden,
        active:$("gameLifecycleReveal").classList.contains("active"),
        headline:$("gameLifecycleReveal").querySelector("h2")?.textContent,
        round:$("gameLifecycleReveal").querySelector(".game-lifecycle-round")?.textContent,
        players:$("gameLifecycleReveal").querySelector(".game-lifecycle-players")?.textContent,
        recap:$("gameLifecycleReveal").querySelector(".game-lifecycle-recap")?.textContent
      }));
      if(!lifecycle.visible||!lifecycle.active||lifecycle.headline!==item.headline||lifecycle.round!==item.round)
        throw new Error(item.type+" lifecycle announcement mismatch: "+JSON.stringify(lifecycle));
      if(item.type==="game_started"&&!lifecycle.players.includes("親"))
        throw new Error("game start announcement is missing player names");
      if(item.type==="game_finished"&&!lifecycle.recap?.includes("チャンスカード抽選"))
        throw new Error("game finish announcement is missing the card activity recap");
      await page.evaluate(()=>{$("gameLifecycleReveal").hidden=true;$("gameLifecycleReveal").className="game-lifecycle-reveal";});
    }
    process.stdout.write("PASS: Chromium rendered four draw effects, card-use and game lifecycle announcements.\\n");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
