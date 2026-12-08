
/* =========================================
   インディアン麻雀
   ゲーム処理 前半
========================================= */

const SUPABASE_URL =
  "https://uczpjqyibjhirediwlqz.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_ypa8IWvTNI2u6ALhCZ-L5A_jvwm1Uzt";

const client = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const $ = id => document.getElementById(id);

const CARD_DEFAULTS = {
  "リーチ": 2,
  "役牌": 2,
  "ヤミテン": 2,
  "副露": 2,
  "ピンフ": 1,
  "タンヤオ": 1,
  "奇数飜": 1,
  "偶数飜": 1,
  "ツモ": 1,
  "ロン": 1,
  "跳満": 1,
  "倍満": 1
};

const CARD_NAMES = Object.keys(CARD_DEFAULTS);

let currentUser = null;
let currentCode = null;
let currentRoom = null;
let players = [];
let cards = [];
let refreshTimer = null;
let busy = false;
let refreshing = false;

let editingSettings = {...CARD_DEFAULTS};
let settingsDirty = false;
let lastRenderedSettings = "";

let toastTimer = null;

function notify(text) {
  const toast = $("toast");
  toast.textContent = text;
  toast.hidden = false;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

function message(text) {
  $("status").textContent = text;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function isHost() {
  return players.length > 0 &&
    players[0].user_id === currentUser?.id;
}

function isDealt() {
  return !!currentRoom &&
    Number(currentRoom.round_no) > 0;
}

function isRevealed() {
  return !!currentRoom?.revealed;
}

function getMinimumCards() {
  return Number(currentRoom?.capacity || 3);
}

function getSavedSettings() {
  const saved = currentRoom?.ng_card_settings;

  if (!saved || typeof saved !== "object") {
    return {...CARD_DEFAULTS};
  }

  const result = {};

  CARD_NAMES.forEach(name => {
    const value = Number(saved[name]);

    result[name] =
      Number.isInteger(value) && value >= 0 && value <= 2
        ? value
        : CARD_DEFAULTS[name];
  });

  return result;
}

function countCards(settings) {
  return Object.values(settings).reduce(
    (total, value) => total + Number(value || 0),
    0
  );
}

function getMyPlayer() {
  return players.find(
    p => p.user_id === currentUser?.id
  );
}

function getMyCard() {
  const me = getMyPlayer();

  if (!me) return null;

  return cards.find(c => c.player_id === me.id) || null;
}

function getRoundLabel() {
  const round = Number(currentRoom?.round_no || 0);

  if (round === 0) return "配布待ち";

  return "第" + round + "局";
}

// =========================================
// ログイン
// =========================================

async function initialize() {
  try {
    let result = await client.auth.getSession();

    if (result.error) throw result.error;

    if (!result.data.session) {
      result = await client.auth.signInAnonymously();

      if (result.error) throw result.error;
    }

    const sessionResult = await client.auth.getSession();

    if (sessionResult.error) throw sessionResult.error;

    currentUser = sessionResult.data.session?.user;

    if (!currentUser) {
      throw new Error("ログイン情報を取得できませんでした");
    }

    $("connectionBadge").textContent = "接続準備完了";
    $("connectionBadge").style.color = "#a9e5b5";

    if ($("status")) {
      message("接続準備完了！対局を始められます。");
    }

  } catch (error) {
    console.error(error);
    if ($("status")) {
      message("ログインエラー：" + error.message);
    }
    notify("ログインできませんでした");
  }
}

async function waitForLogin() {
  if (!currentUser) {
    await initialize();
  }

  if (!currentUser) {
    throw new Error(
      "ログインできません。ページを再読み込みしてください。"
    );
  }
}

function getName() {
  const name = $("name").value.trim();

  if (!name) {
    notify("プレイヤー名を入力してください");
    return null;
  }

  return name;
}

// =========================================
// 部屋作成
// =========================================

async function createRoom() {
  if (busy) return;

  const name = getName();
  if (!name) return;

  busy = true;
  $("createButton").disabled = true;

  try {
    await waitForLogin();

    const {data, error} = await client.rpc(
      "create_game_room",
      {
        p_capacity: Number($("capacity").value),
        p_name: name
      }
    );

    if (error) throw error;

    await enterRoom(data);

    notify("対局ルームを作成しました！");

  } catch (error) {
    console.error(error);
    notify("部屋を作れませんでした：" + error.message);

  } finally {
    busy = false;
    $("createButton").disabled = false;
  }
}

// =========================================
// 部屋参加
// =========================================

async function joinRoom() {
  if (busy) return;

  const name = getName();
  if (!name) return;

  const code = $("joinCode").value.trim();

  if (!/^\d{6}$/.test(code)) {
    notify("6桁のルーム番号を入力してください");
    return;
  }

  busy = true;
  $("joinButton").disabled = true;

  try {
    await waitForLogin();

    const {error} = await client.rpc(
      "join_game_room",
      {
        p_code: code,
        p_name: name
      }
    );

    if (error) throw error;

    await enterRoom(code);

    notify("ルームに参加しました！");

  } catch (error) {
    console.error(error);
    notify("参加できませんでした：" + error.message);

  } finally {
    busy = false;
    $("joinButton").disabled = false;
  }
}

// =========================================
// ルーム入室
// =========================================

async function enterRoom(code) {
  currentCode = String(code);

  settingsDirty = false;
  lastRenderedSettings = "";

  $("loginPanel").hidden = true;
  $("gamePanel").hidden = false;

  $("roomCode").textContent = currentCode;

  await refreshRoom();

  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  refreshTimer = setInterval(refreshRoom, 2500);
}

// =========================================
// ルーム情報更新
// =========================================

async function refreshRoom() {
  if (!currentCode || refreshing) return;

  refreshing = true;

  try {
    const roomResult = await client
      .from("rooms")
      .select("*")
      .eq("room_code", currentCode)
      .single();

    if (roomResult.error) throw roomResult.error;

    currentRoom = roomResult.data;

    const playerResult = await client
      .from("players")
      .select("id,user_id,display_name,seat,exchange_used")
      .eq("room_id", currentRoom.id)
      .order("seat");

    if (playerResult.error) throw playerResult.error;

    players = playerResult.data;

    const cardResult = await client
      .from("private_cards")
      .select("player_id,card_name")
      .eq("room_id", currentRoom.id);

    if (cardResult.error) throw cardResult.error;

    cards = cardResult.data;

    render();

    $("connectionBadge").textContent = "オンライン";
    $("connectionBadge").style.color = "#a9e5b5";

  } catch (error) {
    console.error(error);
    message("情報更新エラー：" + error.message);

    $("connectionBadge").textContent = "接続確認中";
    $("connectionBadge").style.color = "#ffc080";

  } finally {
    refreshing = false;
  }
}

// =========================================
// 半荘設定
// =========================================

function renderHalfSettings() {
  const host = isHost();
  const dealt = isDealt();
  const revealed = isRevealed();

  const canEdit = host && (!dealt || revealed);

  $("hostLabel").hidden = !host;

  $("maxRounds").value = String(
    currentRoom.max_rounds || 4
  );

  $("exchangeEnabled").checked =
    currentRoom.exchange_enabled !== false;

  $("maxRounds").disabled = !canEdit;
  $("exchangeEnabled").disabled = !canEdit;

  $("saveHalfSettingsButton").hidden = !host;
  $("saveHalfSettingsButton").disabled = !canEdit;

  if (!host) {
    $("halfSettingMessage").textContent =
      "半荘設定を変更できるのはホストです。";
  } else if (!canEdit) {
    $("halfSettingMessage").textContent =
      "対局中は設定を変更できません。";
  } else {
    $("halfSettingMessage").textContent =
      "半荘の局数と交換機能を設定できます。";
  }
}

async function saveHalfSettings() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ設定できます");
    return;
  }

  const maxRounds = Number($("maxRounds").value);
  const exchangeEnabled = $("exchangeEnabled").checked;

  if (!Number.isInteger(maxRounds) ||
      maxRounds < 1 || maxRounds > 16) {
    notify("局数は1～16局にしてください");
    return;
  }

  busy = true;
  $("saveHalfSettingsButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "set_game_half_settings",
      {
        p_code: currentCode,
        p_max_rounds: maxRounds,
        p_exchange_enabled: exchangeEnabled
      }
    );

    if (error) throw error;

    notify("半荘設定を保存しました！");
    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("設定を保存できませんでした：" + error.message);

  } finally {
    busy = false;
    renderHalfSettings();
  }
}

// =========================================
// NGカード設定
// =========================================

function renderNgSettings() {
  const host = isHost();
  const dealt = isDealt();
  const revealed = isRevealed();

  const canEdit = host && (!dealt || revealed);

  $("ngSettings").hidden = !host;

  if (!host) {
    renderNgDisplay(getSavedSettings());
    return;
  }

  const savedSettings = getSavedSettings();
  const savedKey = JSON.stringify(savedSettings);

  if (!settingsDirty && savedKey !== lastRenderedSettings) {
    editingSettings = {...savedSettings};
    lastRenderedSettings = savedKey;

    $("ngEditor").innerHTML = CARD_NAMES.map(name => `
      <div class="ng-item">
        ${escapeHtml(name)}
        <select data-card="${escapeHtml(name)}">
          <option value="0" ${editingSettings[name] === 0 ? "selected" : ""}>0枚</option>
          <option value="1" ${editingSettings[name] === 1 ? "selected" : ""}>1枚</option>
          <option value="2" ${editingSettings[name] === 2 ? "selected" : ""}>2枚</option>
        </select>
      </div>
    `).join("");

    $("ngEditor").querySelectorAll("select").forEach(select => {
      select.addEventListener("change", () => {
        changeCardCount(select);
      });
    });
  }

  $("ngEditor").querySelectorAll("select").forEach(select => {
    select.disabled = !canEdit;
  });

  $("saveSettingsButton").hidden = !canEdit;

  $("settingMessage").textContent = !canEdit
    ? "対局中は設定を変更できません。"
    : settingsDirty
      ? "変更内容が保存されていません。"
      : "設定は保存されています。";

  updateSettingsTotal();

  renderNgDisplay(
    settingsDirty ? editingSettings : savedSettings
  );
}

function changeCardCount(select) {
  if (!isHost()) return;
  if (isDealt() && !isRevealed()) return;

  const name = select.dataset.card;
  const value = Number(select.value);

  if (!CARD_NAMES.includes(name)) return;
  if (!Number.isInteger(value) || value < 0 || value > 2) return;

  editingSettings[name] = value;
  settingsDirty = true;

  updateSettingsTotal();
  renderNgDisplay(editingSettings);
}

function updateSettingsTotal() {
  const total = countCards(editingSettings);
  const minimum = getMinimumCards();
  const valid = total >= minimum;

  $("totalCount").textContent = "合計：" + total + "枚";

  $("totalCount").className =
    "total-count " + (valid ? "total-valid" : "total-invalid");

  $("minimumCount").textContent =
    "最低" + minimum + "枚必要です。" +
    (valid ? "" : " あと" + (minimum - total) + "枚増やしてください。");

  $("saveSettingsButton").disabled =
    !valid || !settingsDirty ||
    !isHost() ||
    (isDealt() && !isRevealed());
}

function renderNgDisplay(settings) {
  const total = countCards(settings);

  $("ngDisplay").innerHTML = CARD_NAMES
    .filter(name => Number(settings[name]) > 0)
    .map(name => `
      <div class="ng-item">
        ${escapeHtml(name)} ×${Number(settings[name])}
      </div>
    `).join("");

  if (total === 0) {
    $("ngDisplay").innerHTML =
      '<div class="ng-item">カードが設定されていません</div>';
  }

  $("ngNote").textContent =
    "合計" + total +
    "枚から参加人数分をランダムに配布します。";
}

async function saveCardSettings() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ設定できます");
    return;
  }

  if (isDealt() && !isRevealed()) {
    notify("対局中は設定できません");
    return;
  }

  const total = countCards(editingSettings);

  if (total < getMinimumCards()) {
    notify("NGカードの枚数が不足しています");
    return;
  }

  busy = true;
  $("saveSettingsButton").disabled = true;

  try {
    const settings = {};

    CARD_NAMES.forEach(name => {
      settings[name] = Number(editingSettings[name]);
    });

    const {error} = await client.rpc(
      "set_game_card_settings",
      {
        p_code: currentCode,
        p_settings: settings
      }
    );

    if (error) throw error;

    settingsDirty = false;
    lastRenderedSettings = JSON.stringify(settings);

    notify("NGカード設定を保存しました！");
    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("保存できませんでした：" + error.message);

  } finally {
    busy = false;
    renderNgSettings();
  }
}

// =========================================
// NGカード配布
// =========================================

async function dealCards() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ配布できます");
    return;
  }

  if (players.length !== Number(currentRoom.capacity)) {
    notify("全員が参加してから配布してください");
    return;
  }

  if (settingsDirty) {
    notify("先にNGカード設定を保存してください");
    return;
  }

  if (countCards(getSavedSettings()) < getMinimumCards()) {
    notify("NGカードが不足しています");
    return;
  }

  busy = true;
  $("dealButton").disabled = true;
  $("nextButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "deal_game_cards",
      {p_code: currentCode}
    );

    if (error) throw error;

    notify("NGカードを配布しました！");
    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("配布できませんでした：" + error.message);

  } finally {
    busy = false;
    render();
  }
}

// =========================================
// NGカード交換
// =========================================

function renderExchange() {
  const me = getMyPlayer();
  const myCard = getMyCard();

  const enabled = currentRoom.exchange_enabled === true;
  const available =
    enabled &&
    isDealt() &&
    !isRevealed() &&
    !!myCard &&
    !!me &&
    !me.exchange_used;

  $("exchangeArea").hidden = !enabled || !isDealt() || isRevealed();

  $("exchangeButton").hidden = !available;
  $("exchangeButton").disabled = busy;

  if (!enabled) {
    $("exchangeMessage").textContent =
      "この半荘ではNGカード交換が無効です。";
  } else if (me?.exchange_used) {
    $("exchangeMessage").textContent =
      "この半荘の交換権は使用済みです。";
  } else {
    $("exchangeMessage").textContent =
      "この半荘で1回だけ交換できます。";
  }
}

async function exchangeCard() {
  if (busy) return;

  const me = getMyPlayer();

  if (!me || !getMyCard()) {
    notify("交換できるカードがありません");
    return;
  }

  if (me.exchange_used) {
    notify("この半荘では交換済みです");
    return;
  }

  if (!currentRoom.exchange_enabled) {
    notify("交換機能が無効です");
    return;
  }

  if (!isDealt() || isRevealed()) {
    notify("対局中のみ交換できます");
    return;
  }

  const ok = confirm(
    "NGカードを交換しますか？\n\n" +
    "交換すると、今のカードには戻せません。\n" +
    "交換は1半荘につき1回です。"
  );

  if (!ok) return;

  busy = true;
  $("exchangeButton").disabled = true;

  try {
    const {data, error} = await client.rpc(
      "exchange_game_card",
      {
        p_code: currentCode
      }
    );

    if (error) throw error;

    await refreshRoom();

    notify("NGカードを交換しました！");

  } catch (error) {
    console.error(error);
    notify("交換できませんでした：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// =========================================
// 全員のカードを公開
// =========================================

async function revealCards() {
  if (busy) return;

  if (!isDealt() || isRevealed()) return;

  const ok = confirm(
    "全員のNGカードを公開しますか？"
  );

  if (!ok) return;

  busy = true;
  $("revealButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "reveal_game_cards",
      {
        p_code: currentCode
      }
    );

    if (error) throw error;

    notify("全員のNGカードが公開されました！");
    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("公開できませんでした：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// =========================================
// 次の局
// =========================================

async function nextRound() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ次の局へ進めます");
    return;
  }

  if (!currentRoom.revealed) {
    notify("先に全員のカードを公開してください");
    return;
  }

  if (Number(currentRoom.round_no) >= Number(currentRoom.max_rounds)) {
    notify("設定局数が終了しました。半荘を終了してください");
    return;
  }

  if (settingsDirty) {
    notify("先にNGカード設定を保存してください");
    return;
  }

  const ok = confirm(
    "次の局を開始しますか？\n" +
    "現在のNGカード設定で再配布します。"
  );

  if (ok) {
    await dealCards();
  }
}

// =========================================
// 半荘終了
// =========================================

async function finishHalf() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ半荘を終了できます");
    return;
  }

  if (!currentRoom.revealed) {
    notify("先に全員のカードを公開してください");
    return;
  }

  if (
    Number(currentRoom.round_no) <
    Number(currentRoom.max_rounds)
  ) {
    notify("設定された局数がまだ終了していません");
    return;
  }

  if (settingsDirty) {
    notify("先にNGカード設定を保存してください");
    return;
  }

  const ok = confirm(
    "現在の半荘を終了しますか？\n\n" +
    "次の半荘に移行します。\n" +
    "交換使用回数もリセットされます。"
  );

  if (!ok) return;

  busy = true;
  $("finishHalfButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "finish_game_half",
      {
        p_code: currentCode
      }
    );

    if (error) throw error;

    settingsDirty = false;

    notify("半荘を終了しました！次の半荘です。");

    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("半荘を終了できませんでした：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// =========================================
// プレイヤー表示
// =========================================

function renderPlayers() {
  $("players").innerHTML = players.map(player => {
    const own = player.user_id === currentUser.id;

    const card = cards.find(
      c => c.player_id === player.id
    );

    let cardText = "配布待ち";
    let hidden = false;

    if (isDealt() && !isRevealed()) {
      if (own) {
        cardText = "あなたのNGカード";
        hidden = true;
      } else if (card) {
        cardText = escapeHtml(card.card_name);
      } else {
        cardText = "非公開";
        hidden = true;
      }
    } else if (isDealt() && card) {
      cardText = escapeHtml(card.card_name);
    } else if (isDealt() && isRevealed()) {
      cardText = "カード情報なし";
    }

    return `
      <div class="player-card ${hidden ? "card-hidden" : ""}">
        <div class="player-name">
          ${escapeHtml(player.display_name)}
          ${own ? '<span class="player-role">（あなた）</span>' : ""}
          ${player.seat === 1 ? '<span class="player-role">（ホスト）</span>' : ""}
        </div>

        <div class="card-value">
          ${cardText}
        </div>

        ${
          currentRoom.exchange_enabled && isDealt()
            ? `<div class="player-role">
                ${player.exchange_used ? "交換済み" : "交換権あり"}
              </div>`
            : ""
        }
      </div>
    `;
  }).join("");
}

// =========================================
// 自分のカード表示
// =========================================

function renderMyCard() {
  const card = getMyCard();

  const cardElement = $("myCard");
  const cardName = $("myCardName");

  if (!isDealt()) {
    cardElement.classList.add("hidden-card");
    cardName.textContent = "？？？";
    return;
  }

  if (!isRevealed()) {
    cardElement.classList.add("hidden-card");
    cardName.textContent = "？？？";
    return;
  }

  cardElement.classList.remove("hidden-card");

  cardName.textContent = card
    ? card.card_name
    : "カード情報なし";
}

// =========================================
// 操作ボタン表示
// =========================================

function renderActions() {
  const host = isHost();
  const count = players.length;
  const capacity = Number(currentRoom.capacity);
  const dealt = isDealt();
  const revealed = isRevealed();
  const round = Number(currentRoom.round_no);
  const maxRounds = Number(currentRoom.max_rounds);

  const canDeal =
    host &&
    count === capacity &&
    !dealt;

  const canNext =
    host &&
    dealt &&
    revealed &&
    round < maxRounds;

  const canFinish =
    host &&
    dealt &&
    revealed &&
    round >= maxRounds;

  $("dealButton").hidden = !canDeal;
  $("revealButton").hidden = !dealt || revealed;
  $("nextButton").hidden = !canNext;

  $("halfFinishArea").hidden = !canFinish;

  $("dealButton").disabled = busy;
  $("revealButton").disabled = busy;
  $("nextButton").disabled = busy;
  $("finishHalfButton").disabled = busy;

  if (count < capacity) {
    message(
      "あと" + (capacity - count) +
      "人の参加を待っています..."
    );
  } else if (!dealt) {
    message(
      "全員集合！ホストがNGカードを配布できます。"
    );
  } else if (revealed && round >= maxRounds) {
    message(
      "設定された局数が終了しました！\n" +
      "ホストが半荘を終了できます。"
    );
  } else if (revealed) {
    message(
      "全員のNGカードが公開されました！\n" +
      "次の局へ進めます。"
    );
  } else {
    message(
      "対局中！自分のNG役に注意しましょう！"
    );
  }
}

// =========================================
// 画面全体の描画
// =========================================

function render() {
  if (!currentRoom || !currentUser) return;

  const round = Number(currentRoom.round_no || 0);

  $("halfNumber").textContent =
    "第" + currentRoom.half_no + "半荘";

  $("round").textContent = getRoundLabel();

  $("playerCount").textContent =
    players.length + " / " +
    currentRoom.capacity + "人";

  $("exchangeStatus").textContent =
    currentRoom.exchange_enabled ? "ON" : "OFF";

  renderHalfSettings();
  renderNgSettings();
  renderPlayers();
  renderMyCard();
  renderExchange();
  renderActions();
}

// =========================================
// ルーム番号コピー
// =========================================

async function copyCode() {
  if (!currentCode) return;

  try {
    await navigator.clipboard.writeText(currentCode);
    notify("ルーム番号をコピーしました！");
  } catch (error) {
    notify("ルーム番号：" + currentCode);
  }
}

// =========================================
// トップ画面に戻る
// =========================================

function leaveRoom() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }

  currentCode = null;
  currentRoom = null;
  players = [];
  cards = [];

  editingSettings = {...CARD_DEFAULTS};
  settingsDirty = false;
  lastRenderedSettings = "";

  $("gamePanel").hidden = true;
  $("loginPanel").hidden = false;

  $("players").innerHTML = "";
  $("ngEditor").innerHTML = "";
  $("ngDisplay").innerHTML = "";

  $("status").textContent = "トップ画面";

  notify("トップ画面に戻りました");
}

// =========================================
// ボタンイベント設定
// =========================================

$("createButton").addEventListener(
  "click", createRoom
);

$("joinButton").addEventListener(
  "click", joinRoom
);

$("copyButton").addEventListener(
  "click", copyCode
);

$("saveHalfSettingsButton").addEventListener(
  "click", saveHalfSettings
);

$("saveSettingsButton").addEventListener(
  "click", saveCardSettings
);

$("dealButton").addEventListener(
  "click", dealCards
);

$("exchangeButton").addEventListener(
  "click", exchangeCard
);

$("revealButton").addEventListener(
  "click", revealCards
);

$("nextButton").addEventListener(
  "click", nextRound
);

$("finishHalfButton").addEventListener(
  "click", finishHalf
);

$("leaveButton").addEventListener(
  "click", leaveRoom
);

// =========================================
// 初期化
// =========================================

initialize();
