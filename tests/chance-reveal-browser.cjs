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
    await page.setContent('<style>' + css + '</style><div id="chanceReveal" class="chance-reveal" role="alert" aria-live="assertive" hidden></div><div id="chanceUseReveal" class="chance-use-reveal" role="alert" aria-live="assertive" hidden></div>');
    const script = [
      'let chanceRevealQueue=[],chanceRevealPlaying=false,chanceRevealTimers=[],chanceRevealRunId=0;',
      'const shownChanceEventIds=new Set(),shownChanceActivationKeys=new Set();let chanceUseRevealTimer=null,chanceUsedPlayerIds=new Set();',
      'function chanceActivationKey(){return "test-activation"} function renderChanceDraw(){}',
      'function playPlutonSound(){} function playChanceActivationSound(){}',
      'function $(id){return document.getElementById(id)}',
      'function esc(v){return String(v??"").replace(/[&<>"\\x27]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;", "\\x27":"&#39;"}[c]))}',
      extractFunction("clearChanceRevealTimers"),
      extractFunction("showChanceReveal"),
      extractFunction("playChanceRevealQueue"),
      extractFunction("showChanceUseReveal")
    ].join("\n");
    await page.addScriptTag({ content: script });

    const cases = [
      { name: "超大当たり", side: "heaven", mode: "pluton", delay: 1050 },
      { name: "大当たり", side: "heaven", mode: "regular", delay: 180 },
      { name: "ハズレ", side: "hell", mode: "regular", delay: 180 },
      { name: "大外れ", side: "hell", mode: "pluton", delay: 1050 }
    ];

    for (const item of cases) {
      await page.evaluate(name => showChanceReveal({
        id: "browser-" + name,
        card_name: name,
        player_name: "実機確認",
        emoji: name === "超大当たり" || name === "大当たり" ? "👼" : "😈",
        effect_text: "演出表示テスト"
      }), item.name);

      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
      const initial = await page.evaluate(() => {
        const root = $("chanceReveal");
        const word = root.querySelector(".chance-pluton-word");
        return {
          visible: !root.hidden && getComputedStyle(root).display !== "none",
          active: root.classList.contains("active"),
          className: root.className,
          plutonAnimation: word ? getComputedStyle(word).animationName : "missing",
          hasTitle: root.textContent.includes(root.querySelector("h2")?.textContent || "__missing__")
        };
      });
      if (!initial.visible || !initial.active || !initial.className.includes(item.side) || !initial.className.includes(item.mode)) {
        throw new Error(item.name + " initial render mismatch: " + JSON.stringify(initial));
      }
      if (item.mode === "pluton" && initial.plutonAnimation !== "chance-pluton") {
        throw new Error(item.name + " missing pluton CSS animation: " + JSON.stringify(initial));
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
      if (!revealed.revealed || revealed.contentOpacity < 0.9 || revealed.backdropOpacity < 0.9 || revealed.title !== item.name || revealed.effect !== "演出表示テスト") {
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
      {player_name:"東",card_name:"超大当たり",emoji:"🌟",effect_text:"本人＋8,000点／他−3,000点"},
      {player_name:"南",card_name:"大外れ",emoji:"💀",effect_text:"本人−8,000点／他−4,000点"}
    ]}));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
    const activation=await page.evaluate(()=>({
      visible:!$("chanceUseReveal").hidden,
      active:$("chanceUseReveal").classList.contains("active"),
      hasHeadline:$("chanceUseReveal").textContent.includes("チャンスカード発動"),
      hasFirst:$("chanceUseReveal").textContent.includes("超大当たり"),
      hasSecond:$("chanceUseReveal").textContent.includes("大外れ"),
      hasEffect:$("chanceUseReveal").textContent.includes("本人＋8,000点／他−3,000点")
    }));
    if(!activation.visible||!activation.active||!activation.hasHeadline||!activation.hasFirst||!activation.hasSecond||!activation.hasEffect)
      throw new Error("card-use announcement mismatch: "+JSON.stringify(activation));
    process.stdout.write("PASS: Chromium rendered four draw effects and the multi-card use announcement.\\n");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
