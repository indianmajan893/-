
"use strict";

// ============================================
// インディアン麻雀
// オンライン対戦ゲーム
// ============================================

// Supabase接続情報
const SUPABASE_URL =
  "https://uczpjqyibjhirediwlqz.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_ypa8IWvTNI2u6ALhCZ-L5A_jvwm1Uzt";

const client = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// ============================================
// ゲーム状態
// ============================================

let currentUser = null;
let currentCode = null;
let currentRoom = null;

let players = [];
let cards = [];

let refreshTimer = null;
let busy = false;
let refreshing = false;

const $ = id => document.getElementById(id);

// NGカードの初期設定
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

let editingSettings = {...CARD_DEFAULTS};
let settingsDirty = false;
let lastRenderedSettings = "";

// ============================================
// 共通処理
// ============================================

function message(value) {
  $("status").textContent = value;
}

function notify(value) {
  const toast = $("toast");

  toast.textContent = value;
  toast.hidden = false;

  clearTimeout(notify.timer);

  notify.timer = setTimeout(() => {
    toast.hidden = true;
  }, 2600);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function isHost() {
  return players.length > 0 &&
    players[0].user_id === currentUser?.id;
}

function getMyPlayer() {
  return players.find(
    player => player.user_id === currentUser?.id
  ) || null;
}

function getMyCard() {
  const me = getMyPlayer();

  if (!me) return null;

  return cards.find(
    card => card.player_id === me.id
  ) || null;
}

function isDealt() {
  return Number(currentRoom?.round_no || 0) > 0;
}

function isRevealed() {
  return currentRoom?.revealed === true;
}

function getCapacity() {
  return Number(currentRoom?.capacity || 3);
}

function getFinalHand() {
  return getCapacity() === 3 ? 3 : 4;
}

function getRoundLabel() {
  if (!currentRoom) return "東1局";

  const wind = currentRoom.wind || "東";
  const hand = Number(currentRoom.hand_no || 1);

  return wind + hand + "局";
}

function getMinimumCards() {
  return getCapacity();
}

function countCards(settings) {
  return Object.values(settings).reduce(
    (total, value) => total + Number(value || 0),
    0
  );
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

// ============================================
// ログイン
// ============================================

async function initialize() {
  try {
    $("connectionStatus").textContent = "接続中...";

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

    $("connectionStatus").textContent = "オンライン";

    message("接続準備完了");

  } catch (error) {
    console.error(error);

    $("connectionStatus").textContent = "接続エラー";

    message("ログインエラー：" + error.message);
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

// ============================================
// 入力確認
// ============================================

function getName() {
  const name = $("name").value.trim();

  if (!name) {
    notify("プレイヤー名を入力してください");
    return null;
  }

  return name;
}

// ============================================
// 部屋作成
// ============================================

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
        p_name: name,
        p_exchange_enabled: $("exchangeEnabled").checked
      }
    );

    if (error) throw error;

    await enterRoom(data);

  } catch (error) {
    console.error(error);

    notify("部屋を作れませんでした：" + error.message);

  } finally {
    busy = false;
    $("createButton").disabled = false;
  }
}

// ============================================
// 部屋参加
// ============================================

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

  } catch (error) {
    console.error(error);

    notify("参加できませんでした：" + error.message);

  } finally {
    busy = false;
    $("joinButton").disabled = false;
  }
}

// ============================================
// ルーム入室
// ============================================

async function enterRoom(code) {
  currentCode = String(code);

  settingsDirty = false;
  lastRenderedSettings = "";

  editingSettings = {...CARD_DEFAULTS};

  $("loginPanel").hidden = true;
  $("gamePanel").hidden = false;

  $("roomCode").textContent = currentCode;

  await refreshRoom();

  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  refreshTimer = setInterval(refreshRoom, 2500);

  notify("ルームに参加しました");
}

// ============================================
// ルーム情報更新
// ============================================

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
      .select("*")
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

  } catch (error) {
    console.error(error);

    message("更新エラー：" + error.message);

  } finally {
    refreshing = false;
  }
}

// ============================================
// NGカード設定の表示
// ============================================

function renderNgSettings() {
  const host = isHost();
  const dealt = isDealt();
  const revealed = isRevealed();

  const canEdit = host && (!dealt || revealed);

  $("ngSettings").hidden = !host;
  $("hostLabel").hidden = !host;

  if (!host) {
    renderNgDisplay(getSavedSettings());
    return;
  }

  const saved = getSavedSettings();
  const savedKey = JSON.stringify(saved);

  if (!settingsDirty && savedKey !== lastRenderedSettings) {
    editingSettings = {...saved};
    lastRenderedSettings = savedKey;

    $("ngEditor").innerHTML = CARD_NAMES.map(name => `
      <div class="ng-item">
        ${escapeHtml(name)}
        <select
          data-card="${escapeHtml(name)}"
          class="card-count-select"
          ${canEdit ? "" : "disabled"}
        >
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
  } else {
    $("ngEditor").querySelectorAll("select").forEach(select => {
      select.disabled = !canEdit;
    });
  }

  $("saveSettingsButton").hidden = !canEdit;

  $("saveSettingsButton").disabled =
    !canEdit ||
    !settingsDirty ||
    countCards(editingSettings) < getMinimumCards();

  $("settingMessage").textContent = !canEdit
    ? "対局中は設定を変更できません"
    : settingsDirty
      ? "変更内容が保存されていません"
      : "設定は保存されています";

  updateSettingsTotal();

  renderNgDisplay(
    settingsDirty ? editingSettings : saved
  );
}

// ============================================
// NGカード枚数変更
// ============================================

function changeCardCount(select) {
  if (!isHost()) return;

  if (isDealt() && !isRevealed()) return;

  const name = select.dataset.card;
  const value = Number(select.value);

  if (!CARD_NAMES.includes(name)) return;

  if (!Number.isInteger(value) || value < 0 || value > 2) {
    return;
  }

  editingSettings[name] = value;

  settingsDirty = true;

  updateSettingsTotal();

  renderNgDisplay(editingSettings);
}

// ============================================
// 設定合計表示
// ============================================

function updateSettingsTotal() {
  const total = countCards(editingSettings);
  const minimum = getMinimumCards();
  const valid = total >= minimum;

  $("totalCount").textContent = total + "枚";

  $("totalCount").style.color =
    valid ? "#e9c878" : "#ff8880";

  $("minimumCount").textContent =
    minimum + "人対戦のため最低" + minimum +
    "枚必要です。" +
    (valid ? "" : " あと" + (minimum - total) + "枚必要です。");

  $("saveSettingsButton").disabled =
    !valid ||
    !settingsDirty ||
    !isHost() ||
    (isDealt() && !isRevealed());
}

// ============================================
// NGカード一覧表示
// ============================================

function renderNgDisplay(settings) {
  const entries = CARD_NAMES.filter(
    name => Number(settings[name]) > 0
  );

  $("ngDisplay").innerHTML = entries.length
    ? entries.map(name => `
        <div class="ng-item">
          ${escapeHtml(name)} ×${Number(settings[name])}
        </div>
      `).join("")
    : '<div class="ng-item">カードが設定されていません</div>';

  $("ngNote").textContent =
    "合計" + countCards(settings) +
    "枚から参加人数分をランダムに配布します。";
}

// ============================================
// プレイヤー選択欄
// ============================================

function renderWinnerSelect() {
  const select = $("winnerSelect");
  const previous = select.value;

  select.innerHTML =
    '<option value="">選択してください</option>' +
    players.map(player => `
      <option value="${escapeHtml(player.id)}">
        ${escapeHtml(player.display_name)}
      </option>
    `).join("");

  if (players.some(p => p.id === previous)) {
    select.value = previous;
  }
}

// ============================================
// 結果入力画面
// ============================================

function renderResultForm() {
  const show = isHost() && isDealt() && !isRevealed();

  $("resultPanel").hidden = !show;

  if (!show) return;

  renderWinnerSelect();

  const type = $("resultType").value;

  $("winnerGroup").hidden = type === "draw";
  $("tenpaiGroup").hidden = type !== "draw";

  if (type === "ng") {
    $("resultPreview").textContent =
      "NG和了：和了は成立しますが、親・局・本場は維持されます。";
  } else if (type === "normal") {
    $("resultPreview").textContent =
      "通常和了：親子に応じて連荘または親交代を行います。";
  } else {
    $("resultPreview").textContent =
      "流局：親のテンパイ状況によって連荘・親交代を判定します。";
  }
}

// ============================================
// NGカード設定保存
// ============================================

async function saveCardSettings() {
  if (busy || !isHost()) return;

  if (isDealt() && !isRevealed()) {
    notify("対局中は設定を変更できません");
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

    notify("NGカード設定を保存しました");

    await refreshRoom();

  } catch (error) {
    console.error(error);
    notify("保存エラー：" + error.message);

  } finally {
    busy = false;
    renderNgSettings();
  }
}

// ============================================
// NGカード配布
// ============================================

async function dealCards() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ配布できます");
    return;
  }

  if (players.length !== getCapacity()) {
    notify("全員の参加を待ってください");
    return;
  }

  if (settingsDirty) {
    notify("先にNGカード設定を保存してください");
    return;
  }

  if (currentRoom.half_finished) {
    notify("半荘が終了しています");
    return;
  }

  busy = true;
  $("dealButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "deal_game_cards",
      {
        p_code: currentCode
      }
    );

    if (error) throw error;

    await refreshRoom();

    notify("NGカードを配布しました");

  } catch (error) {
    console.error(error);
    notify("配布エラー：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// ============================================
// NGカード交換
// ============================================

async function exchangeCard() {
  if (busy) return;

  const me = getMyPlayer();

  if (!me) return;

  if (!currentRoom.exchange_enabled) {
    notify("この半荘では交換できません");
    return;
  }

  if (!isDealt() || isRevealed()) {
    notify("対局中のみ交換できます");
    return;
  }

  if (me.exchange_used) {
    notify("この半荘の交換権は使用済みです");
    return;
  }

  const ok = confirm(
    "NGカードを交換しますか？\n\n" +
    "未使用カードからランダムに交換されます。\n" +
    "交換は1半荘につき1回です。"
  );

  if (!ok) return;

  busy = true;
  $("exchangeButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "exchange_game_card",
      {
        p_code: currentCode
      }
    );

    if (error) throw error;

    await refreshRoom();

    notify("NGカードを交換しました");

  } catch (error) {
    console.error(error);
    notify("交換できませんでした：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// ============================================
// 結果入力欄の変更
// ============================================

function onResultTypeChange() {
  renderResultForm();
}

// ============================================
// 局の結果確定
// ============================================

async function submitResult() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ結果を登録できます");
    return;
  }

  if (!isDealt() || isRevealed()) {
    notify("現在の局は結果を登録できません");
    return;
  }

  const type = $("resultType").value;

  let winnerId = null;
  let dealerTenpai = null;

  if (type === "normal" || type === "ng") {
    winnerId = $("winnerSelect").value;

    if (!winnerId) {
      notify("和了者を選択してください");
      return;
    }

    if (!players.some(p => p.id === winnerId)) {
      notify("和了者が正しくありません");
      return;
    }
  }

  if (type === "draw") {
    dealerTenpai = $("dealerTenpai").value === "true";
  }

  const descriptions = {
    normal: "通常和了",
    ng: "NG和了（2倍払い）",
    draw: "流局"
  };

  const ok = confirm(
    descriptions[type] + "で結果を確定しますか？"
  );

  if (!ok) return;

  busy = true;
  $("submitResultButton").disabled = true;

  try {
    const {error} = await client.rpc(
      "record_game_result",
      {
        p_code: currentCode,
        p_result_type: type,
        p_winner_id: winnerId,
        p_dealer_tenpai: dealerTenpai
      }
    );

    if (error) throw error;

    await refreshRoom();

    if (type === "ng") {
      notify(
        "NG和了！親・局・本場を維持します"
      );
    } else {
      notify("局の結果を登録しました");
    }

  } catch (error) {
    console.error(error);
    notify("結果登録エラー：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// ============================================
// 半荘終了・次の半荘
// ============================================

async function finishHalf() {
  if (busy) return;

  if (!isHost()) {
    notify("ホストのみ操作できます");
    return;
  }

  if (!currentRoom.half_finished) {
    notify("まだ半荘は終了していません");
    return;
  }

  const ok = confirm(
    "現在の半荘を終了します。\n\n" +
    "次の半荘は東1局から開始します。\n" +
    "NGカード交換権もリセットされます。\n\n" +
    "次の半荘へ進みますか？"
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
    lastRenderedSettings = "";

    await refreshRoom();

    notify("次の半荘を開始できます");

  } catch (error) {
    console.error(error);
    notify("半荘終了エラー：" + error.message);

  } finally {
    busy = false;
    await refreshRoom();
  }
}

// ============================================
// 自分のカード表示
// ============================================

function renderMyCard() {
  const card = getMyCard();

  const element = $("myCard");
  const name = $("myCardName");
  const description = $("myCardDescription");

  if (!isDealt()) {
    element.classList.add("hidden-card");
    name.textContent = "？？？";
    description.textContent = "カード配布待ち";
    return;
  }

  if (!isRevealed()) {
    element.classList.add("hidden-card");
    name.textContent = "？？？";
    description.textContent = "自分のNGカードは非公開です";
    return;
  }

  element.classList.remove("hidden-card");

  name.textContent = card
    ? card.card_name
    : "カード情報なし";

  description.textContent = "公開されたNGカード";
}

// ============================================
// NGカード交換画面
// ============================================

function renderExchange() {
  const me = getMyPlayer();

  const enabled =
    currentRoom.exchange_enabled === true;

  const show =
    enabled &&
    isDealt() &&
    !isRevealed();

  $("exchangeArea").hidden = !show;

  if (!show) return;

  $("exchangeButton").hidden = !!me?.exchange_used;

  $("exchangeButton").disabled =
    busy || !me || !!me.exchange_used;

  if (me?.exchange_used) {
    $("exchangeMessage").textContent =
      "この半荘の交換権は使用済みです";
  } else {
    $("exchangeMessage").textContent =
      "この半荘で1回だけ未使用カードと交換できます";
  }
}

// ============================================
// プレイヤー表示
// ============================================

function renderPlayers() {
  $("players").innerHTML = players.map(player => {
    const own =
      player.user_id === currentUser.id;

    const dealer =
      Number(currentRoom.dealer_seat) ===
      Number(player.seat);

    const card = cards.find(
      c => c.player_id === player.id
    );

    let cardText = "配布待ち";
    let hidden = false;

    if (isDealt() && !isRevealed()) {
      if (own) {
        cardText = "？？？";
        hidden = true;
      } else {
        cardText = card
          ? escapeHtml(card.card_name)
          : "非公開";
      }
    } else if (isDealt() && isRevealed()) {
      cardText = card
        ? escapeHtml(card.card_name)
        : "カード情報なし";
    }

    return `
      <div class="player-card">
        <div class="player-name">
          ${escapeHtml(player.display_name)}
        </div>

        <div class="player-role">
          ${own ? "あなた" : ""}
          ${dealer ? "　親" : ""}
          ${player.seat === 1 ? "　ホスト" : ""}
        </div>

        <div class="card-value ${hidden ? "hidden-card" : ""}">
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

// ============================================
// 対局状況表示
// ============================================

function renderRound() {
  const wind = currentRoom.wind || "東";
  const hand = Number(currentRoom.hand_no || 1);

  $("round").textContent =
    wind + hand + "局";

  $("honba").textContent =
    Number(currentRoom.honba || 0) + "本場";

  $("bakaze").textContent = wind + "場";

  const dealer = players.find(
    p => Number(p.seat) === Number(currentRoom.dealer_seat)
  );

  $("dealerName").textContent =
    dealer?.display_name || "未設定";

  $("roundProgress").textContent =
    wind + "場";

  $("halfNumber").textContent =
    "第" + Number(currentRoom.half_no || 1) + "半荘";

  $("exchangeStatus").textContent =
    currentRoom.exchange_enabled ? "ON" : "OFF";

  $("gameState").textContent =
    currentRoom.half_finished
      ? "半荘終了"
      : isRevealed()
        ? "結果確認"
        : isDealt()
          ? "対局中"
          : "配布待ち";
}

// ============================================
// 操作ボタン表示
// ============================================

function renderActions() {
  const host = isHost();

  const full =
    players.length === getCapacity();

  const halfFinished =
    currentRoom.half_finished === true;

  const canDeal =
    host &&
    full &&
    !halfFinished &&
    (!isDealt() || isRevealed());

  $("dealButton").hidden = !canDeal;

  // 結果登録がカード公開を兼ねる
  $("revealButton").hidden = true;

  $("hostDealPanel").hidden =
    !host || (!canDeal && !isDealt());

  $("halfFinishArea").hidden =
    !host || !halfFinished;

  $("finishHalfButton").disabled = busy;
  $("dealButton").disabled = busy;

  if (halfFinished) {
    message("半荘終了！ホストが次の半荘へ進めます。");
  } else if (!full) {
    message(
      "あと" + (getCapacity() - players.length) +
      "人の参加を待っています"
    );
  } else if (!isDealt()) {
    message("全員集合！ホストがNGカードを配布できます。");
  } else if (isRevealed()) {
    message(
      "結果公開済み。ホストは次の局のカードを配布できます。"
    );
  } else {
    message("対局中！自分のNG役に注意しましょう。");
  }
}

// ============================================
// 全画面描画
// ============================================

function render() {
  if (!currentRoom || !currentUser) return;

  $("playerCount").textContent =
    players.length + " / " + getCapacity() + "人";

  renderRound();
  renderNgSettings();
  renderMyCard();
  renderExchange();
  renderPlayers();
  renderResultForm();
  renderActions();
}

// ============================================
// ルーム番号コピー
// ============================================

async function copyCode() {
  if (!currentCode) return;

  try {
    await navigator.clipboard.writeText(currentCode);
    notify("ルーム番号をコピーしました");
  } catch (error) {
    notify("ルーム番号：" + currentCode);
  }
}

// ============================================
// トップ画面に戻る
// ============================================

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

  message("トップ画面");

  notify("トップ画面に戻りました");
}

// ============================================
// イベント設定
// ============================================

$("createButton").addEventListener(
  "click", createRoom
);

$("joinButton").addEventListener(
  "click", joinRoom
);

$("copyButton").addEventListener(
  "click", copyCode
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

$("resultType").addEventListener(
  "change", onResultTypeChange
);

$("submitResultButton").addEventListener(
  "click", submitResult
);

$("finishHalfButton").addEventListener(
  "click", finishHalf
);

$("leaveButton").addEventListener(
  "click", leaveRoom
);

// ============================================
// 初期化
// ============================================

initialize();
