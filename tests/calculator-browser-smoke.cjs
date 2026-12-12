const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  const tileAssetResponses = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.pathname.includes("/assets/riichi-tiles/Regular/")) {
      tileAssetResponses.push({path:url.pathname,status:response.status()});
    }
  });
  await page.goto("http://127.0.0.1:4173/calculator.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#tilePalette [data-tile]");

  await page.locator("#players").selectOption("4");
  await page.waitForFunction(() => {
    const tiles = [...document.querySelectorAll("#tilePalette .tile-art")];
    if (tiles.length !== 37) return false;
    return tiles.every(tile => {
      const images=[...tile.querySelectorAll("img.tile-layer")];
      return images.length===2 && images.every(img=>img.complete && img.naturalWidth===300 && img.naturalHeight===400);
    });
  });
  const requiredTileAssets = [
    "Front.svg",
    ...Array.from({length:9},(_,i)=>`Man${i+1}.svg`), "Man5-Dora.svg",
    ...Array.from({length:9},(_,i)=>`Pin${i+1}.svg`), "Pin5-Dora.svg",
    ...Array.from({length:9},(_,i)=>`Sou${i+1}.svg`), "Sou5-Dora.svg",
    "Ton.svg","Nan.svg","Shaa.svg","Pei.svg","Haku.svg","Hatsu.svg","Chun.svg"
  ];
  await page.waitForFunction(files => {
    const loaded = new Set(performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname));
    return files.every(file => loaded.has("/assets/riichi-tiles/Regular/" + file));
  }, requiredTileAssets);
  const tileButtons = await page.locator("#tilePalette .tile-button").evaluateAll(buttons => buttons.map(button => {
    const style=getComputedStyle(button);
    return {
      background:style.backgroundImage,
      border:style.borderTopWidth,
      shadow:style.boxShadow,
      pseudo:getComputedStyle(button,"::before").content,
      layerCount:button.querySelectorAll(".tile-art img.tile-layer").length,
      imageSources:[...button.querySelectorAll(".tile-art img.tile-layer")].map(img=>new URL(img.src).pathname)
    };
  }));
  assert.equal(tileButtons.length,37,"four-player mode must show all 37 original tile designs including red fives");
  assert.ok(tileButtons.every(tile => tile.background==="none" && tile.border==="0px" && tile.shadow==="none" && tile.pseudo==="none"),
    "tile buttons must not draw a second tile behind the original artwork");
  assert.ok(tileButtons.every(tile => tile.layerCount===2 && tile.imageSources.every(path=>path.includes("/assets/riichi-tiles/Regular/"))),
    "each icon must layer the original tile front and face SVG assets directly");
  assert.ok(requiredTileAssets.every(file => tileAssetResponses.some(item => item.path.endsWith("/"+file) && item.status===200)),
    "all original tile artwork resources must load successfully: " + JSON.stringify(tileAssetResponses));
  // Mobile layout matrix: check compact phones through larger phones, including tap target size and overflow.
  let mobileTileReport=[];
  for (const width of [320,360,390,430,560]) {
    await page.setViewportSize({width,height:844});
    await page.waitForFunction(() => {
      const images=[...document.querySelectorAll("#tilePalette .tile-art img.tile-layer")];
      return images.length===74 && images.every(img=>img.complete && img.naturalWidth===300 && img.naturalHeight===400);
    });
    const report=await page.evaluate(()=>({
      viewport:window.innerWidth,
      document:document.documentElement.scrollWidth,
      tiles:[...document.querySelectorAll("#tilePalette .tile-button")].map(button=>{
        const b=button.getBoundingClientRect(),art=button.querySelector(".tile-art").getBoundingClientRect();
        const imgs=[...button.querySelectorAll(".tile-art img")];
        return {width:b.width,height:b.height,artWidth:art.width,artHeight:art.height,
          artInside:art.left>=b.left-1&&art.right<=b.right+1,
          loaded:imgs.length===2&&imgs.every(img=>img.complete&&img.naturalWidth===300&&img.naturalHeight===400)};
      }),
      controls:[...document.querySelectorAll(".calc-back,.calc-settings-grid select,.bonus-entry select,.bonus-entry button,.meld-input-grid select,.calc-action-row button,.discard-strategy button")]
        .filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height};})
    }));
    assert.ok(report.document<=report.viewport+1,"mobile calculator must not overflow horizontally at "+width+"px: "+JSON.stringify(report));
    assert.equal(report.tiles.length,37,"mobile four-player palette must render all original tiles at "+width+"px");
    assert.ok(report.tiles.every(tile=>tile.width>=44&&tile.height>=44&&tile.artWidth>0&&tile.artHeight>0&&tile.artInside&&tile.loaded),
      "all tile targets must remain finger-sized with fully visible original SVG artwork at "+width+"px: "+JSON.stringify(report.tiles));
    assert.ok(report.controls.every(control=>control.left>=-1&&control.right<=report.viewport+1),
      "calculator controls must remain inside the viewport at "+width+"px");
    assert.ok(report.controls.every(control=>control.height>=39),
      "mobile controls must retain comfortable vertical tap area at "+width+"px");
    if(width===390) mobileTileReport=report.tiles;
  }
  assert.equal(mobileTileReport.length,37,"390px mobile mode must retain all original tile images");
  assert.equal(await page.locator("#tilePalette .tile-art use").count(),0,
    "tile rendering must not depend on external SVG use on mobile browsers");

  // Integrated meld entry: chi creates the selected three consecutive suited tiles.
  await page.locator("#meldType").selectOption("run");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("3");
  assert.deepEqual(await page.locator("#meldPreview .meld-preview-tile small").allTextContents(), ["三筒","四筒","五筒"],
    "chi preview must clearly show three consecutive pinzu tiles");
  await page.locator("#meldRed").check();
  assert.deepEqual(await page.locator("#meldPreview .meld-preview-tile small").allTextContents(), ["三筒","四筒","赤五筒"],
    "red chi preview must replace the included five with exactly one red five");
  await page.locator("#addMeld").click();
  assert.match(await page.locator("#meldList").innerText(), /チー：三筒・四筒・赤五筒/,
    "red chi must remain marked red after it is added");
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#meldRed").uncheck();
  await page.locator("#addMeld").click();
  assert.match(await page.locator("#meldList").innerText(), /チー：三筒・四筒・五筒/,
    "chi must still add normal fives when the red checkbox is off");
  assert.equal(await page.locator("#handCount").innerText(), "0 / 10枚",
    "integrated meld entry must update the concealed hand size");
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#meldType").selectOption("triplet");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("5");
  await page.locator("#meldRed").check();
  assert.deepEqual((await page.locator("#meldPreview .meld-preview-tile small").allTextContents()).sort(), ["五筒","五筒","赤五筒"].sort(),
    "red pon preview must contain one red five and two normal fives");
  await page.locator("#addMeld").click();
  assert.match(await page.locator("#meldList").innerText(), /ポン：赤五筒・五筒・五筒/,
    "red pon must remain marked red after it is added");
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#meldRed").uncheck();
  await page.locator("#meldSuit").selectOption("z");
  await page.locator("#meldRank").selectOption("5");
  assert.equal(await page.locator("#meldPreview .meld-preview-tile").count(), 3,
    "pon preview must contain three identical honor tiles");
  await page.locator("#addMeld").click();
  assert.match(await page.locator("#meldList").innerText(), /ポン：白・白・白/,
    "honor pon must be generated from the rank selector");
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#meldType").selectOption("ankan");
  await page.locator("#meldSuit").selectOption("s");
  await page.locator("#meldRank").selectOption("1");
  assert.equal(await page.locator("#meldPreview .meld-preview-tile").count(), 4,
    "kan preview must contain four identical tiles");
  assert.equal(await page.locator("#meldFromWrap").isHidden(), true,
    "concealed kan must not request a called-from opponent");
  await page.locator("#addMeld").click();
  assert.match(await page.locator("#meldList").innerText(), /暗槓：一索・一索・一索・一索/,
    "concealed kan must be added with four generated tiles");
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#seat").selectOption("east");
  await page.locator("#doraSuit").selectOption("z");
  await page.locator("#doraRank").selectOption("5");
  await page.locator("#doraAdd").click();
  assert.match(await page.locator("#doraTiles").innerText(), /白/, "direct dora input must display the selected honor tile itself");
  await page.locator("#uraSuit").selectOption("z");
  await page.locator("#uraRank").selectOption("5");
  await page.locator("#uraAdd").click();
  assert.match(await page.locator("#uraTiles").innerText(), /白/, "direct ura dora input must display the selected honor tile itself");
  await page.locator("#targetHand").click();
  for (const tile of ["1m","2m","3m","4m","5m","6m","7p","8p","9p","2s","3s","4s","5z"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="5z"]').click();
  await page.locator("#analyzeDiscards").click();
  const status = page.locator("#discardResult .discard-current-status");
  await status.waitFor();
  const statusText = await status.innerText();
  assert.match(statusText, /ツモ和了成立/, "complete closed tsumo hand must be recognized");
  assert.match(statusText, /門前清自摸和/, "menzen tsumo yaku must be shown");
  assert.match(statusText, /3翻 30符/, "two White dragons marked as actual dora must add two han");
  assert.ok(statusText.includes("ドラ 2翻"), "actual dora tile selection must be reflected in yaku detail");
  assert.match(statusText, /6,000点/, "two actual dora must flow through the dealer tsumo score");
  assert.equal(await page.locator("#discardResult .discard-current-tiles").locator("small").count(), 1,
    "exactly one tile must be marked as the drawn tile");
  assert.equal(await page.locator("#discardResult .discard-current-tiles > .discard-current-tile").count(), 14,
    "all fourteen tiles must be rendered in the current hand");
  await page.locator("#riichi").check();
  await page.locator("#calculate").click();
  const directScore = await page.locator("#calcResult").innerText();
  assert.match(directScore, /6翻 30符/, "direct score calculation must include actual omote and ura dora tiles when riichi is declared");
  assert.ok(directScore.includes("裏ドラ") && directScore.includes("2翻"), "actual ura dora must be counted in direct score calculation: " + directScore);
  assert.match(directScore, /18,000点/, "actual omote and ura dora must flow through final payment calculation");
  const analysisTileSurfaces = await page.locator("#discardResult .discard-tile, #discardResult .discard-wait").evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node);
    return {background:style.backgroundImage,border:style.borderTopWidth,shadow:style.boxShadow};
  }));
  assert.ok(analysisTileSurfaces.length > 0, "discard analysis must render cut and wait tile surfaces");
  assert.ok(analysisTileSurfaces.every(tile => tile.background === "none" && tile.border === "0px" && tile.shadow === "none"),
    "discard and wait tiles must not have a second CSS tile shell behind the original artwork");
  const waitRects = await page.locator("#discardResult .discard-wait").evaluateAll(nodes => nodes.map(node => {
    const r=node.getBoundingClientRect(),tile=node.querySelector(".tile-art")?.getBoundingClientRect();
    return {x:r.x,y:r.y,width:r.width,height:r.height,tileX:tile?.x,tileY:tile?.y,tileWidth:tile?.width,tileHeight:tile?.height};
  }));
  assert.ok(waitRects.length>0,"wait tile row must render actual wait tiles");
  assert.ok(waitRects.every(r=>r.tileWidth>0&&r.tileHeight>0&&Math.abs((r.x+r.width/2)-(r.tileX+r.tileWidth/2))<2),
    "wait tile artwork must be horizontally centered within each wait tile slot");



  await page.reload({ waitUntil: "networkidle" });
  await page.locator("#tilePalette [data-tile]").first().waitFor();
  await page.locator("#players").selectOption("4");
  await page.locator("#targetHand").click();
  for (const tile of ["1m","2m","3m","4m","5m","6m","7p","8p","9p","2s","3s","4s","5z"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="1z"]').click();
  await page.locator("#analyzeDiscards").click();
  const tenpaiText = await page.locator("#discardResult .discard-current-status").innerText();
  assert.match(tenpaiText, /ツモ前の13枚は聴牌/, "tenpai before a non-winning draw must be identified");
  assert.doesNotMatch(tenpaiText, /ツモ和了成立/, "a non-winning draw must not be called agari");

  // End-to-end: a red five in a called chi is scored as one aka-dora.
  await page.locator("#clearHand").click();
  await page.locator("#targetHand").click();
  await page.locator("#meldType").selectOption("run");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("3");
  await page.locator("#meldRed").check();
  await page.locator("#meldFrom").selectOption("north");
  await page.locator("#addMeld").click();
  for (const tile of ["1m","2m","3m","1s","2s","3s","5z","5z","4p","4p"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="5z"]').click();
  await page.locator("#calculate").click();
  assert.equal(await page.locator("#calcError").isVisible(), false,
    "red chi score calculation must succeed: " + await page.locator("#calcError").innerText());
  const redChiScore = await page.locator("#calcResult").innerText();
  assert.match(redChiScore, /赤ドラ[\s\S]*1翻/,
    "one red five in a called chi must add one red-dora han: " + redChiScore);
  assert.match(redChiScore, /2翻/,
    "open white-dragon yaku plus the red chi must total two han: " + redChiScore);

  // End-to-end: a red five in a called pon follows the same scoring path.
  await page.locator("#clearHand").click();
  await page.locator("#targetHand").click();
  await page.locator("#meldList [data-meld-remove]").click();
  await page.locator("#meldType").selectOption("triplet");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("5");
  await page.locator("#meldRed").check();
  assert.deepEqual((await page.locator("#meldPreview .meld-preview-tile small").allTextContents()).sort(), ["五筒","五筒","赤五筒"].sort());
  await page.locator("#addMeld").click();
  for (const tile of ["1m","2m","3m","1s","2s","3s","5z","5z","4p","4p"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="5z"]').click();
  await page.locator("#calculate").click();
  assert.equal(await page.locator("#calcError").isVisible(), false,
    "red pon score calculation must succeed: " + await page.locator("#calcError").innerText());
  const redPonScore = await page.locator("#calcResult").innerText();
  assert.match(redPonScore, /赤ドラ[\s\S]*1翻/,
    "one red five in a called pon must add one red-dora han: " + redPonScore);
  assert.match(redPonScore, /2翻/,
    "open white-dragon yaku plus the red pon must total two han: " + redPonScore);
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("#players").selectOption("3");
  assert.equal(await page.locator('#tilePalette [data-tile="2m"]').count(), 0, "sanma palette must omit 2m");
  assert.equal(await page.locator('#tilePalette [data-tile="9m"]').count(), 1, "sanma palette must retain 9m");
  assert.equal(await page.locator('#tilePalette [data-tile="0m"]').count(), 0, "sanma palette must omit red manzu five");
  assert.equal(await page.locator('#meldType option[value="run"]').isDisabled(), true, "Chi must be disabled in sanma");
  await page.locator("#players").selectOption("4");
  assert.equal(await page.locator('#meldType option[value="run"]').isDisabled(), false,
    "chi must become available again when switching back to four-player mode");
  assert.equal(await page.locator("#meldRank option").count(), 9,
    "four-player meld selector must restore all nine suited ranks for pon/kan");
  await page.locator("#players").selectOption("3");
  assert.equal(await page.locator('#meldType option[value="run"]').isDisabled(), true,
    "chi must be disabled again after switching back to sanma");
  for (const tile of ["9p","1m","3s","2p","7z","1p","8s","5p"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  const orderedCodes = await page.locator("#handTiles .tile-art").evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
  assert.deepEqual(orderedCodes, ["1m","1p","2p","5p","9p","3s","8s","7z"],
    "hand must auto-sort by manzu, pinzu, souzu, honors and rank as tiles are selected");

  await page.locator("#clearHand").click();
  await page.locator("#seat").selectOption("south");
  for (const tile of ["1p","2p","3p","4p","5p","6p","2s","3s","4s","7s","8s","9s","5z"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="5z"]').click();
  await page.locator("#calculate").click();
  assert.equal(await page.locator("#calcError").isVisible(), false,
    "sanma score calculation must not raise an input or engine error: " + await page.locator("#calcError").innerText());
  const sanmaResult = await page.locator("#calcResult").innerText();
  assert.match(sanmaResult, /門前清自摸和/, "sanma tsumo must calculate a valid yaku");
  assert.match(sanmaResult, /1翻 30符/, "sanma child tsumo example should be 1 han 30 fu");
  assert.match(sanmaResult, /1,000/, "sanma no-tsumo-loss child payment should total 1,000 points");
  assert.match(sanmaResult, /東家の支払い[\s\S]*600点/, "sanma dealer share should be 600 points");
  assert.match(sanmaResult, /西家の支払い[\s\S]*400点/, "sanma remaining-child share should be 400 points");

  await page.locator("#kita").fill("1");
  await page.locator("#calculate").click();
  const kitaResult = await page.locator("#calcResult").innerText();
  assert.match(kitaResult, /抜きドラ（北）/, "one extracted North must be counted as a bonus han");
  assert.match(kitaResult, /2翻 30符/, "one kita must add exactly one han");
  assert.match(kitaResult, /2,000/, "kita bonus must flow through sanma no-tsumo-loss payments");

  await page.locator("#clearHand").click();
  await page.locator("#targetHand").click();
  for (const tile of ["1m","1m","1m","9m","9m","9m","1p","1p","1p","9p","9p","9p","5z"]) {
    await page.locator('[data-tile="' + tile + '"]').click();
  }
  await page.locator("#targetWin").click();
  await page.locator('[data-tile="5z"]').click();
  await page.locator("#analyzeDiscards").click();
  await page.locator("#discardResult .discard-option").first().waitFor();
  const sanmaDiscardHtml = await page.locator("#discardResult").innerHTML();
  for (const unavailable of ["2m","3m","4m","5m","6m","7m","8m"]) {
    assert.equal(sanmaDiscardHtml.includes('aria-label="' + unavailable + '"'), false,
      "sanma discard analysis must never show removed manzu as ukeire: " + unavailable);
  }
  await page.setViewportSize({width:390,height:844});
  await page.reload({waitUntil:"networkidle"});
  await page.locator("#players").selectOption("4");
  await page.waitForFunction(() => {
    const tiles=[...document.querySelectorAll("#tilePalette .tile-art")];
    return tiles.length===37 && tiles.every(tile => {
      const images=[...tile.querySelectorAll("img.tile-layer")];
      return images.length===2 && images.every(img=>img.complete&&img.naturalWidth===300&&img.naturalHeight===400);
    });
  });
  // Verify the red-dora inclusion control remains reachable in the 390px mobile layout.
  await page.locator("#meldType").selectOption("run");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("3");
  await page.locator("#meldRedWrap").waitFor({state:"visible"});
  let redControlRect=await page.locator("#meldRedWrap").boundingBox();
  assert.ok(redControlRect && redControlRect.width>0 && redControlRect.x>=0 && redControlRect.x+redControlRect.width<=390,
    "red-five checkbox for chi must fit inside the mobile viewport: "+JSON.stringify(redControlRect));
  await page.locator("#meldRed").check();
  await page.locator("#meldType").selectOption("triplet");
  await page.locator("#meldSuit").selectOption("p");
  await page.locator("#meldRank").selectOption("5");
  await page.locator("#meldRedWrap").waitFor({state:"visible"});
  redControlRect=await page.locator("#meldRedWrap").boundingBox();
  assert.ok(redControlRect && redControlRect.width>0 && redControlRect.x>=0 && redControlRect.x+redControlRect.width<=390,
    "red-five checkbox for pon must fit inside the mobile viewport: "+JSON.stringify(redControlRect));
  await page.locator("#meldRed").uncheck();
  const mobileLayout=await page.evaluate(()=>({
    viewport:window.innerWidth,
    document:document.documentElement.scrollWidth,
    tiles:[...document.querySelectorAll("#tilePalette .tile-art")].map(tile=>{
      const r=tile.getBoundingClientRect();return {width:r.width,height:r.height};
    })
  }));
  assert.ok(mobileLayout.document<=mobileLayout.viewport+1,"mobile calculator must not overflow horizontally");
  assert.equal(mobileLayout.tiles.length,37,"mobile mode must show every original tile image");
  assert.ok(mobileLayout.tiles.every(tile=>tile.width>0&&tile.height>0),"every full tile must remain visible on mobile");
  // Main app header: calculator shortcut and audio toggle must share one row on phones.
  await page.goto("http://127.0.0.1:4173/index.html", {waitUntil:"domcontentloaded"});
  await page.waitForSelector(".header-tools .calculator-link");
  await page.waitForSelector(".header-tools .audio-toggle-button");
  for (const width of [320,360,390,430]) {
    await page.setViewportSize({width,height:844});
    const header=await page.evaluate(()=>{
      const link=document.querySelector(".header-tools .calculator-link").getBoundingClientRect();
      const audio=document.querySelector(".header-tools .audio-toggle-button").getBoundingClientRect();
      return {viewport:window.innerWidth,document:document.documentElement.scrollWidth,
        link:{left:link.left,right:link.right,top:link.top,bottom:link.bottom,width:link.width},
        audio:{left:audio.left,right:audio.right,top:audio.top,bottom:audio.bottom,width:audio.width}};
    });
    assert.ok(header.document<=header.viewport+1,"main app header must not overflow at "+width+"px: "+JSON.stringify(header));
    assert.ok(header.link.width>0&&header.audio.width>=40,"both header controls must remain visible at "+width+"px");
    assert.ok(Math.abs(header.link.top-header.audio.top)<=2,
      "calculator and audio buttons must be on the same horizontal row at "+width+"px: "+JSON.stringify(header));
    assert.ok(header.link.right<=header.audio.left+1,
      "calculator button must sit immediately to the left of audio toggle at "+width+"px");
    assert.ok(header.audio.right<=header.viewport+1,"audio toggle must remain inside the viewport at "+width+"px");
  }
  assert.equal(pageErrors.length,0,"browser must not emit uncaught page errors: "+pageErrors.join(" | "));
  await browser.close();
  console.log("Calculator browser smoke passed: red-dora chi/pon scoring, mobile red-five controls, four-player tsumo/tenpai, tile sorting, and sanma restrictions.");
})().catch(error => {
  console.error(error);
  process.exit(1);
});
