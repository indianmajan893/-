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
    "    from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null, error: null }) })",
    "  })",
    "};"
  ].join("\n");
  await page.route("https://unpkg.com/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: supabaseStub
  }));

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
  assert.deepEqual(pageErrors, []);

  console.log("MAHJONG_APP_BROWSER_SMOKE_OK", JSON.stringify(state));
  await browser.close();
})().catch(error => {
  console.error(error);
  process.exit(1);
});
