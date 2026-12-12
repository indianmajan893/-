const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  const requested = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => requested.push(request.url()));

  // Force the primary CDN to fail and verify that the fallback still boots the app.
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2", route => route.abort());
  const supabaseStub = [
    "window.supabase = {",
    "  createClient: () => ({",
    "    auth: {",
    "      getSession: async () => ({ data: { session: { access_token: 'browser-smoke-token', user: { id: 'browser-smoke-user' } } }, error: null }),",
    "      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })",
    "    },",
    "    rpc: async (name, args) => {",
    "      window.__browserSmokeRpcCalls = [...(window.__browserSmokeRpcCalls || []), { name, args }];",
    "      if (name === 'create_game_room') {",
    "        return window.__browserSmokeCreateShouldSucceed",
    "          ? { data: '123456', error: null }",
    "          : { data: null, error: { message: 'browser smoke intentional RPC rejection' } };",
    "      }",
    "      if (name === 'get_game_state') return { data: null, error: { message: 'browser smoke intentional state rejection' } };",
    "      return { data: null, error: null };",
    "    },",
    "    from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null, error: null }) })",
    "  })",
    "};"
  ].join("\n");
  await page.route("https://unpkg.com/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: supabaseStub
  }));

  // Reproduce an existing saved preset created before 大外れ was renamed 道連れ.
  // Its odds already total 100; migration must not append another default percent.
  await page.addInitScript(() => {
    const ngSettings = {
      リーチ: 2, 役牌: 2, ヤミテン: 2, 副露: 2, ピンフ: 1, タンヤオ: 1,
      奇数飜: 1, 偶数飜: 1, ツモ: 1, ロン: 1, 跳満: 1, 倍満: 1
    };
    const chanceCards = Object.fromEntries([
      "追い風", "倍プッシュ", "祝儀袋", "下剋上", "親の威光", "門前清", "ツモ神",
      "鉄壁", "全員祝福", "大荒れ", "超大当たり", "大当たり", "ハズレ", "道連れ"
    ].map(name => [name, true]));
    localStorage.setItem("indianMahjongLastRoomRules", JSON.stringify({
      capacity: 3,
      gameMode: "tonpu",
      exchangeEnabled: true,
      ngSettings,
      chanceEnabled: false,
      chanceGlobalEnabled: false,
      chanceCards,
      chanceProbabilities: {
        超大当たり: 80, 大当たり: 2, 中当たり: 8,
        小当たり: 8, ハズレ: 2, 大外れ: 0
      }
    }));
  });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() =>
    document.getElementById("connectionStatus")?.textContent === "オンライン",
    null,
    { timeout: 15000 }
  );

  const state = await page.evaluate(() => ({
    status: document.getElementById("connectionStatus")?.textContent,
    booted: window.__mahjongAppBooted === true,
    ready: window.__mahjongAppReady === true,
    chanceCardCount: document.querySelectorAll("#homeChanceEditor input[data-home-chance]").length,
    retryHidden: document.getElementById("retryConnectionButton")?.hidden
  }));

  assert.equal(state.status, "オンライン");
  assert.equal(state.booted, true);
  assert.equal(state.ready, true);
  assert.equal(state.chanceCardCount, 14);
  assert.equal(state.retryHidden, true);
  assert.ok(requested.some(url => url.includes("cdn.jsdelivr.net/npm/@supabase/supabase-js@2")));
  assert.ok(requested.some(url => url.includes("unpkg.com/@supabase/supabase-js@2")));
  // Exercise the actual create-room button through the browser event path.
  // The RPC is deliberately rejected by the stub: this verifies that the click
  // reaches the server boundary and that failures are surfaced to the player,
  // without pretending that production room creation succeeded.
  await page.locator("#name").fill("ブラウザ検証");
  await page.locator("#createButton").click();
  await page.waitForFunction(() =>
    document.getElementById("toast")?.textContent?.includes("ルーム作成エラー"),
    null,
    { timeout: 8000 }
  );

  let createRpcCalls = await page.evaluate(() => (window.__browserSmokeRpcCalls || []).filter(call => call.name === "create_game_room"));
  assert.equal(createRpcCalls.length, 1, "create button must call create_game_room exactly once on failure");
  assert.equal(createRpcCalls[0].args.p_name, "ブラウザ検証");

  // Retry with a successful create RPC and verify the returned room code is saved
  // and the room panel opens, even if the following state read fails.
  await page.evaluate(() => { window.__browserSmokeCreateShouldSucceed = true; });
  await page.locator("#createButton").click();
  await page.waitForFunction(() =>
    document.getElementById("toast")?.textContent?.includes("ルームを作成しました"),
    null,
    { timeout: 8000 }
  );
  const successState = await page.evaluate(() => ({
    gamePanelHidden: document.getElementById("gamePanel")?.hidden,
    roomCode: document.getElementById("roomCode")?.textContent,
    savedRoomCode: sessionStorage.getItem("indianMahjongRoom")
  }));
  assert.equal(successState.gamePanelHidden, false);
  assert.equal(successState.roomCode, "123456");
  assert.equal(successState.savedRoomCode, "123456");
  createRpcCalls = await page.evaluate(() => (window.__browserSmokeRpcCalls || []).filter(call => call.name === "create_game_room"));
  assert.equal(createRpcCalls.length, 2);
  assert.deepEqual(pageErrors, []);

  console.log("MAHJONG_APP_BROWSER_SMOKE_OK", JSON.stringify({ ...state, createButtonClicked: true, createRpcCalls: createRpcCalls.length, rpcFailureSurfaced: true, createSuccessOpenedRoom: true, successState }));
  await browser.close();
})().catch(error => {
  console.error(error);
  process.exit(1);
});
