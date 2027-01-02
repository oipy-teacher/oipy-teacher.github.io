/*
 * ブレイブ・クロス・バトル v3.0 : メタ中核画面
 * （パック開封・超軽量バトルずかん316＆ボス10導線・デッキ5枠ボス枠対応・せっていv3・ミッション＆しょうごうv3）
 *
 * 公開先:
 *   window.BCB.MetaUI
 *     openPackScreen(containerEl, packConfigs, onComplete, opts) / openPackScreen(opts)
 *     renderZukanScreen(containerEl, onBack)
 *     renderDeckScreen(containerEl, onBack)
 *     openSettingsModal(onClose)
 *     openMissionModal(onClose)
 *     openTitleModal(onClose)
 *   window.BCB.MissionUI（既存のログインボーナスを保ちつつ v3.0 ミッション＆しょうごうへ更新）
 *
 * 連携先:
 *   BCB.Data / BCB.Save / BCB.Engine.openPack / BCB.Meta / BCB.Gacha / BCB_CARDS_V3_BOSS
 *   GameAudio（kira_up / reward / boss_first_get / resetSettings / setMuted 完全同期）
 *   GameVFX（重複Canvas廃止・playPackTearSpark / playPackExplosion / playLrBlackout / playTwoStageUpgrade / feedback 統合）
 *   BCB.UI（renderCardElement / showSetup）
 *
 * 通常の <script src> で読み込む（モジュール構文不使用・file:// 動作・SVG手描きゼロ）。
 */
window.BCB = window.BCB || {};
(function (BCB) {
  'use strict';

  /* ============================================================
   * 1. 定数とマスタ定義（v3.0 全316枚＋BOSSレアリティ対応）
   * ============================================================ */
  // 版番号は data.js が公開する共通定数を、表示する時点で読む
  function appVersion() { return window.BCB_APP_VERSION || 'v3.0.3'; }
  var RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS'];
  var RANK = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 };
  var RARITY_COLOR = {
    N: '#95a5a6',
    R: '#4da6ff',
    SR: '#b366ff',
    SSR: '#ffc83d',
    UR: '#ff66cc',
    LR: '#ff2e63',
    BOSS: '#ff1e56'
  };
  var RARITY_NAME = {
    N: 'ノーマル',
    R: 'レア',
    SR: 'スーパーレア',
    SSR: 'ダブルスーパーレア',
    UR: 'ウルトラレア',
    LR: 'レジェンドレア',
    BOSS: 'ボスレジェンド'
  };

  var STAR_COST = 5;
  var DECK_SIZE = 10;
  var SLOT_COUNT_V2 = 5;
  var MAX_KIRA = 5;
  var ZUKAN_PAGE_SIZE = 42;
  var KIRA_BONUS_DEFAULT = { 1: 0, 2: 20, 3: 40, 4: 70, 5: 100 };
  var BOSS_KIRA_BONUS_DEFAULT = [0, 40, 80, 120, 180];
  var SHARD_UNLOCK_DEFAULT = { N: 30, R: 80, SR: 200, SSR: 500, UR: 1200, LR: 2500, BOSS: 2000 };
  var SHARD_LB_DEFAULT = { N: 25, R: 60, SR: 150, SSR: 350, UR: 800, LR: 1500, BOSS: 1200 };

  var TRIBE_ORDER = ['robo', 'dragon', 'knight', 'dino', 'ninja', 'space', 'beast', 'mage', 'phantom', 'fusion'];
  var NORMAL_TRIBE_ORDER = ['robo', 'dragon', 'knight', 'dino', 'ninja', 'space', 'beast', 'mage', 'phantom'];
  var NEW_TRIBES = ['beast', 'mage', 'phantom'];
  var TRIBE = {
    robo:    { name: 'ロボ',           short: 'ロボ',         icon: '🤖', color: '#5b8def' },
    dragon:  { name: 'ドラゴン',       short: 'ドラゴン',     icon: '🐉', color: '#e0483e' },
    knight:  { name: 'ナイト',         short: 'ナイト',       icon: '🛡️', color: '#8fa3bf' },
    dino:    { name: 'きょうりゅう',   short: 'きょうりゅう', icon: '🦖', color: '#5fae3b' },
    ninja:   { name: 'にんじゃ',       short: 'にんじゃ',     icon: '🥷', color: '#7a5cc7' },
    space:   { name: 'うちゅうせんし', short: 'うちゅう',     icon: '🚀', color: '#22b8cf' },
    beast:   { name: 'けもの',         short: 'けもの',       icon: '🐺', color: '#e67e22' },
    mage:    { name: 'まほうつかい',   short: 'まほう',       icon: '🧙', color: '#9b59b6' },
    phantom: { name: 'げんじゅう',     short: 'げんじゅう',   icon: '👻', color: '#1abc9c' },
    fusion:  { name: 'クロスごうたい', short: 'ごうたい',     icon: '🌈', color: '#ff66cc' }
  };

  var ELEMENT_ORDER = ['fire', 'wind', 'thunder', 'water', 'light', 'dark'];
  var ELEMENT = {
    fire:    { name: 'ほのお',   icon: '🔥', color: '#ff4d2e' },
    wind:    { name: 'かぜ',     icon: '🍃', color: '#2ecc71' },
    thunder: { name: 'かみなり', icon: '⚡', color: '#f5c400' },
    water:   { name: 'みず',     icon: '💧', color: '#1e90ff' },
    light:   { name: 'ひかり',   icon: '✨', color: '#ffe066' },
    dark:    { name: 'やみ',     icon: '🌑', color: '#8e44ad' }
  };

  var AUTO_DECKS = [
    { id: 'boss_kings',      label: 'ボスいり さいきょう', icon: '👑', deckName: 'ボスさいきょうデッキ', highlight: 'boss' },
    { id: 'kids_easy',       label: '5さい おすすめ',      icon: '🦸', deckName: '5さいおすすめデッキ',  highlight: 'kids' },
    { id: 'balance',         label: 'バランス',            icon: '⭐', deckName: 'バランスデッキ' },
    { id: 'fusion_focus',    label: 'ごうたい',            icon: '✨', deckName: 'ごうたいデッキ' },
    { id: 'power_rush',      label: 'パワー',              icon: '💪', deckName: 'パワーデッキ' },
    { id: 'trick_guard',     label: 'まもり',              icon: '🛡️', deckName: 'まもりデッキ' },
    { id: 'new_tribes',      label: 'しんしゅぞく',        icon: '🐺', deckName: 'しんしゅぞくデッキ' },
    { id: 'tower_endurance', label: 'タワーむけ',          icon: '🗼', deckName: 'タワーデッキ' }
  ];

  var EXTRA_DECK_NAMES = [
    'ボスさいきょうデッキ',
    '5さいおすすめデッキ',
    'しんしゅぞくデッキ',
    'タワーデッキ',
    'けものデッキ',
    'まほうデッキ',
    'げんじゅうデッキ',
    'やみデッキ',
    'レジェンドデッキ',
    'ボスげきはデッキ'
  ];

  var BOSS_GIMMICKS = {
    heavy_attack: {
      icon: '⚠️',
      name: 'ひっさつ',
      desc: 'おおきな ダメージ（3ダメージ）！',
      tip: 'バリアの カードで ダメージを 0に できるよ！'
    },
    boss_barrier_half_damage: {
      icon: '🛡️',
      name: 'アイアン・バリア',
      desc: 'ボスへの ダメージが はんぶんに なる！',
      tip: '「バリアやぶり」の スキルで こわして こうげき！'
    },
    boss_drain_power: {
      icon: '🌑',
      name: 'やみドレイン',
      desc: 'みかた ふたりの ごうけいパワーが -400 される！',
      tip: '✨ひかり ぞくせいが 1まいでも いれば むこうか！'
    },
    boss_meteor_barrage: {
      icon: '☄️',
      name: 'メテオれんげき',
      desc: 'おしかえせないと ついか1ダメージ！ おしかえせば +600 はんげき！',
      tip: 'クロスごうたい や バーストで いっきに おしきろう！'
    },
    boss_energy_jam: {
      icon: '⚡',
      name: 'でんじジャミング',
      desc: 'おしかえせないと つぎのターン ふたりの パワーたまが -1！',
      tip: 'おしかえすか 「パワーたま+1」で そなえよう！'
    },
    boss_magma_burn: {
      icon: '🔥',
      name: 'マグマバーン',
      desc: 'おしかえせないと チームへ ついか1ダメージ！',
      tip: '💧みず ぞくせいや バリアで ほのおを ふせげるよ！'
    },
    boss_shadow_dodge: {
      icon: '🥷',
      name: 'かげぶんしん',
      desc: 'ひつようパワー+600 みまんだと ぶんしんで ダメージ はんぶん！',
      tip: 'クロスごうたい か 「バリアやぶり」で ひっちゅう！'
    },
    boss_frost_chill: {
      icon: '❄️',
      name: 'ぜったいれいど',
      desc: 'ほのお いがいの パワーが それぞれ-150！（ほのおは +200！）',
      tip: '🔥ほのお ぞくせいを だせば だいチャンス！'
    },
    boss_iron_counter: {
      icon: '⚔️',
      name: 'あんこくカウンター',
      desc: 'ボスの おこりちゅう（HPはんぶんいか）は 1ダメージ はんげき！',
      tip: 'バリアや 「きゅうしゅう」かいふくで かんぺきガード！'
    },
    boss_storm_gale: {
      icon: '🌪️',
      name: 'しっぷうガード',
      desc: 'ふつうの こうげきは -300！ ダブルクロスなら ぎゃくに +700！',
      tip: 'ふたりで おなじ ぞくせい か しゅぞくを そろえよう！'
    }
  };

  var PLAYER = {
    p1: { name: 'プレイヤー1', short: 'P1', icon: '🔵', color: '#2f8bff' },
    p2: { name: 'プレイヤー2', short: 'P2', icon: '🟠', color: '#ff8a1f' }
  };

  // 画像の場所。1ファイル版（src なし）では assets/ を使う。
  var ASSET_BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + '../assets/' : 'assets/';
  })();

  /* ---------- 小道具 ---------- */
  function h(tag, props) {
    var el = document.createElement(tag);
    var k;
    for (k in props || {}) {
      var v = props[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    if (tag === 'button' && !el.hasAttribute('type')) el.type = 'button';
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { append(el, x); });
    else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : (d || 0); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* 非対応端末 */ } }
  function button(label, cls, onclick, icon) {
    return h('button', { class: 'bm-btn ' + (cls || ''), onclick: onclick },
      icon ? h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: icon }) : null,
      h('span', { text: label }));
  }

  // 窓を閉じるボタン（ui.js の「戻る」ガードが data-modal-close を目印に探す）
  function closeButton(label, cls, close) {
    var b = button(label, cls, function () { sfx('tap'); close(); });
    b.setAttribute('data-modal-close', '1');
    return b;
  }

  // ひらがな・カタカナ・大文字小文字をそろえて検索しやすくする
  function normSearch(str) {
    if (!str) return '';
    return String(str)
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0x60); })
      .replace(/[\s・\-‐‑‒–—―ー_　]/g, '');
  }

  function bossDeckLimit() {
    if (BCB.Data && BCB.Data.RULES_V3 && BCB.Data.RULES_V3.BOSS_CARD_DECK_LIMIT) {
      return BCB.Data.RULES_V3.BOSS_CARD_DECK_LIMIT;
    }
    if (BCB.Save && BCB.Save.BOSS_CARD_DECK_LIMIT) return BCB.Save.BOSS_CARD_DECK_LIMIT;
    return 2;
  }

  function tribeInfo(id) {
    var d = BCB.Data && BCB.Data.TRIBES && BCB.Data.TRIBES[id];
    var f = TRIBE[id] || TRIBE.fusion;
    return {
      id: id,
      name: (d && d.name) || f.name,
      short: f.short || (d && d.name) || f.name,
      icon: (d && d.emoji) || f.icon,
      color: (d && d.color) || f.color
    };
  }
  function elementInfo(id) {
    var d = BCB.Data && BCB.Data.ELEMENTS && BCB.Data.ELEMENTS[id];
    var f = ELEMENT[id] || ELEMENT.light;
    return {
      id: id,
      name: (d && d.name) || f.name,
      icon: (d && d.emoji) || f.icon,
      color: (d && d.color) || f.color
    };
  }
  function rarityRank(r) {
    return RANK[r] !== undefined ? RANK[r] : 1;
  }
  function isBossCard(c) {
    return !!(c && (c.category === 'boss' || c.rarity === 'BOSS'));
  }
  function isFusion(c) {
    return !!(c && (c.category === 'fusion' || c.tribe === 'fusion'));
  }
  function isDeckable(c) {
    return !!(c && !isFusion(c) && (c.category === 'normal' || c.category === 'boss' || !c.category));
  }
  function kiraPowerBonus(lv, card) {
    var k = clamp(Math.floor(num(lv, 1)), 1, MAX_KIRA);
    if (card && isBossCard(card)) {
      var arr = (BCB.Data && BCB.Data.RULES_V3 && Array.isArray(BCB.Data.RULES_V3.BOSS_KIRA_POWER_BONUS))
        ? BCB.Data.RULES_V3.BOSS_KIRA_POWER_BONUS
        : BOSS_KIRA_BONUS_DEFAULT;
      return num(arr[k - 1], 0);
    }
    var map = (BCB.Meta && BCB.Meta.KIRA_POWER_BONUS) || KIRA_BONUS_DEFAULT;
    return num(map[k], 0);
  }
  function shardUnlockCost(rarity) {
    var rates = BCB.Gacha && BCB.Gacha.SHARD_RATES && BCB.Gacha.SHARD_RATES.unlock;
    return num(rates && rates[rarity], SHARD_UNLOCK_DEFAULT[rarity] || 80);
  }
  function shardLbCost(rarity) {
    var rates = BCB.Gacha && BCB.Gacha.SHARD_RATES && BCB.Gacha.SHARD_RATES.limit_break;
    return num(rates && rates[rarity], SHARD_LB_DEFAULT[rarity] || 60);
  }
  function cardNumberInt(c) {
    var n = parseInt(c && c.number, 10);
    return isFinite(n) ? n : 9999;
  }

  /* ============================================================
   * 2. ほかのファイルとのつなぎ込み
   * ============================================================ */
  function ready() { return !!(BCB.Data && BCB.Data.CARDS && BCB.Save); }
  var cachedCards = null;
  var cachedCardsLen = -1;
  var searchIndex = {};

  function allCards() {
    var src = (BCB.Data && BCB.Data.CARDS) || [];
    if (!cachedCards || cachedCardsLen !== src.length) {
      cachedCardsLen = src.length;
      cachedCards = src.slice().sort(function (a, b) {
        var na = cardNumberInt(a), nb = cardNumberInt(b);
        if (na !== nb) return na - nb;
        return (TRIBE_ORDER.indexOf(a.tribe) - TRIBE_ORDER.indexOf(b.tribe)) ||
          (rarityRank(a.rarity) - rarityRank(b.rarity)) ||
          (a.id < b.id ? -1 : 1);
      });
      searchIndex = {};
      cachedCards.forEach(function (c) {
        var t = tribeInfo(c.tribe), e = elementInfo(c.element), sk = c.skill || {};
        searchIndex[c.id] = normSearch([
          c.number, c.name, t.name, e.name, c.rarity,
          isBossCard(c) ? 'ぼす ボス boss' : '',
          sk.name, sk.short_text, c.boss_cry
        ].join(' '));
      });
    }
    return cachedCards;
  }
  function allBosses() { return (BCB.Data && BCB.Data.BOSSES) || []; }
  function cardById(id) {
    if (!id) return null;
    if (BCB.Data && BCB.Data.CARDS_BY_ID && BCB.Data.CARDS_BY_ID[id]) return BCB.Data.CARDS_BY_ID[id];
    var list = allCards();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function bossCardForBossId(bossId) {
    if (!bossId) return null;
    var map = (window.BCB_CARDS_V3_BOSS && window.BCB_CARDS_V3_BOSS.BOSS_TO_CARD_MAP) || null;
    if (map && map[bossId]) return cardById(map[bossId]);
    var list = allCards();
    for (var i = 0; i < list.length; i++) {
      if (list[i].source_boss_id === bossId) return list[i];
    }
    return null;
  }
  function bossDataForCard(card) {
    if (!card || !card.source_boss_id) return null;
    if (BCB.Data && BCB.Data.BOSSES_BY_ID && BCB.Data.BOSSES_BY_ID[card.source_boss_id]) {
      return BCB.Data.BOSSES_BY_ID[card.source_boss_id];
    }
    var list = allBosses();
    for (var i = 0; i < list.length; i++) if (list[i].id === card.source_boss_id) return list[i];
    return null;
  }
  function recipeOf(c) { return (c && c.fusion_recipe && c.fusion_recipe.required_tribes) ? c.fusion_recipe.required_tribes : []; }
  function normalCards() { return allCards().filter(function (c) { return !isFusion(c) && !isBossCard(c); }); }
  function deckableCards() { return allCards().filter(isDeckable); }
  function bossCardsList() { return allCards().filter(isBossCard); }
  function fusionCards() { return allCards().filter(isFusion); }
  function readState() { return BCB.Save.load(); }
  function owned(st, id) { return !!(st && st.collection && st.collection[id] && st.collection[id].owned); }
  function kiraOf(st, id) {
    if (!st || !st.collection || !st.collection[id]) return 1;
    return clamp(Math.floor(num(st.collection[id].kira_level, 1)), 1, MAX_KIRA);
  }
  function shardsOf(st) { return num(st && st.cross_shards, 0); }
  function starsOf(st) { return num(st && st.cross_stars, 0); }
  function favoriteCardIdOf(st) { return (st && st.settings && st.settings.favorite_card_id) || null; }

  function getOwnedDeckableIds() {
    if (BCB.Save && typeof BCB.Save.getOwnedDeckableIds === 'function') {
      return BCB.Save.getOwnedDeckableIds();
    }
    var st = readState();
    return deckableCards().filter(function (c) { return owned(st, c.id); }).map(function (c) { return c.id; });
  }

  function availableTribes() {
    var present = {};
    allCards().forEach(function (c) { present[c.tribe] = true; });
    return TRIBE_ORDER.filter(function (t) { return present[t]; });
  }
  function availableNormalTribes() {
    var present = {};
    deckableCards().forEach(function (c) { present[c.tribe] = true; });
    return NORMAL_TRIBE_ORDER.filter(function (t) { return present[t]; });
  }
  function availableElements() {
    var present = {};
    allCards().forEach(function (c) { present[c.element] = true; });
    return ELEMENT_ORDER.filter(function (e) { return present[e]; });
  }
  function availableRarities() {
    var present = {};
    allCards().forEach(function (c) { present[c.rarity] = true; });
    return RARITY_ORDER.filter(function (r) { return present[r]; });
  }

  // 音: kira_up・reward を含め audio.js 本体の本物SEをそのまま鳴らす（ローカル置換辞書は廃止）
  function sfx(name, opts) {
    var A = window.GameAudio;
    if (!A || !A.playSfx) return;
    if (Array.isArray(A.sfxNames) && A.sfxNames.indexOf(name) < 0) return;
    A.playSfx(name, opts);
  }
  function applySettings(s) {
    var A = window.GameAudio, V = window.GameVFX;
    if (A) {
      if (typeof A.setBgmVolume === 'function' && typeof s.bgm_volume === 'number') A.setBgmVolume(s.bgm_volume);
      if (typeof A.setSfxVolume === 'function' && typeof s.se_volume === 'number') A.setSfxVolume(s.se_volume);
      if (typeof A.setMuted === 'function' && typeof s.muted === 'boolean') A.setMuted(s.muted);
    }
    var calm = isReduced();
    if (document.body) document.body.classList.toggle('reduced-flash', calm);
    if (V && V.setOptions) V.setOptions({ calm: calm, reduced_flash: calm, shake: calm ? 0.35 : 1 });
    window.dispatchEvent(new CustomEvent('bcb:settings-changed', { detail: s }));
  }
  function isReduced() {
    var os = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return !!(os || (ready() && readState().settings && readState().settings.reduced_flash));
  }
  function notifyMetaEvent(type, payload) {
    if (BCB.Meta && typeof BCB.Meta.recordEvent === 'function') {
      try {
        var res = BCB.Meta.recordEvent(type, payload || {});
        if (res && Array.isArray(res.newlyCompletedMissions) && res.newlyCompletedMissions.length &&
            BCB.UI && typeof BCB.UI.showMissionPop === 'function') {
          BCB.UI.showMissionPop(res.newlyCompletedMissions);
        }
        return res;
      } catch (e) { return null; }
    }
    return null;
  }

  // お気に入り（ホームに かざる）切替
  function toggleFavoriteCard(card, hostRoot) {
    if (!card || !BCB.Save || typeof BCB.Save.updateSettings !== 'function') return false;
    var st = readState();
    var isFav = favoriteCardIdOf(st) === card.id;
    var nextId = isFav ? null : card.id;
    var nextSettings = BCB.Save.updateSettings({ favorite_card_id: nextId });
    applySettings(nextSettings);
    sfx(nextId ? 'select' : 'tap');
    vibrate(14);
    if (hostRoot) {
      toast(hostRoot, nextId ? ('⭐「' + card.name + '」を ホームに かざったよ！') : 'ホームの おきにいりを はずしたよ');
    }
    return !!nextId;
  }

  // GameVFX 呼び出し安全ラッパー（重複Canvas廃止・単一Canvas統合）
  function callVfx(method) {
    var V = window.GameVFX;
    if (!V || typeof V[method] !== 'function') return false;
    var args = Array.prototype.slice.call(arguments, 1);
    try {
      V[method].apply(V, args);
      return true;
    } catch (e) {
      return false;
    }
  }
  function vfxReady() {
    var cv = document.getElementById('vfx-canvas');
    return !!(window.GameVFX && typeof window.GameVFX.playPackExplosion === 'function' && cv && cv.width > 0);
  }
  function screenCenterOf(el) {
    if (!el || !el.getBoundingClientRect) return { x: window.innerWidth / 2, y: window.innerHeight * 0.5 };
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r };
  }

  /* ---------- カードの絵 ＆ artVariant 合成 ---------- */
  function resolveAssetUrl(path) {
    if (!path) return '';
    if (/^(https?:|data:|blob:|\/|\.\.?\/)/.test(path)) return path;
    return ASSET_BASE.replace(/assets\/$/, '') + path;
  }
  function bossFocusFor(card) {
    if (!card || !isBossCard(card)) return null;
    if (card.bossFocus) return card.bossFocus;
    var m = window.BCB_CARDS_V3_BOSS && window.BCB_CARDS_V3_BOSS.BOSS_FOCUS_MAP;
    return (m && card.source_boss_id && m[card.source_boss_id]) || { pos: '50% 32%', zoom: 1.06 };
  }
  function artImage(kind, id, alt, opts) {
    var o = opts || {};
    var item = kind === 'bosses' ? (BCB.Data && BCB.Data.BOSSES_BY_ID && BCB.Data.BOSSES_BY_ID[id]) : cardById(id);
    var av = item && item.artVariant;
    var spec = (av && av.baseImage) || (item && item.image);
    var urls = [ASSET_BASE + kind + '/' + id + '.jpg', ASSET_BASE + kind + '/' + id + '.png'];
    if (spec) urls.unshift(resolveAssetUrl(spec));
    var img = h('img', {
      class: 'bm-art',
      alt: alt || '',
      draggable: 'false',
      decoding: o.lazy ? 'async' : 'sync',
      loading: o.lazy ? 'lazy' : 'eager'
    });
    if (kind === 'cards' && item && isBossCard(item)) {
      var bf = bossFocusFor(item);
      if (bf && bf.pos) img.style.objectPosition = bf.pos;
    } else if (av && Array.isArray(av.focus) && av.focus.length >= 2) {
      img.style.objectPosition = av.focus[0] + '% ' + av.focus[1] + '%';
    }
    var n = 0;
    img.addEventListener('error', function () {
      n++;
      if (n < urls.length) img.src = urls[n];
      else img.classList.add('is-missing');
    });
    // loading 属性を設定し終えてから src を入れる（P1-13）
    img.src = urls[0];
    return img;
  }

  function applyArtVariantToBox(boxEl, card) {
    var av = card && card.artVariant;
    if (!av || !boxEl) return;
    var img = boxEl.querySelector('.bm-art, .bx-art');
    if (img && !img.dataset.avApplied) {
      img.dataset.avApplied = '1';
      if (av.baseImage) {
        var resolved = resolveAssetUrl(av.baseImage);
        if (img.getAttribute('src') !== resolved) img.src = resolved;
      }
      var filters = [];
      if (av.hueRotate) filters.push('hue-rotate(' + av.hueRotate + 'deg)');
      if (av.saturate && av.saturate !== 1) filters.push('saturate(' + av.saturate + ')');
      if (av.brightness && av.brightness !== 1) filters.push('brightness(' + av.brightness + ')');
      if (av.contrast && av.contrast !== 1) filters.push('contrast(' + av.contrast + ')');
      if (filters.length && !img.style.filter) img.style.filter = filters.join(' ');
      var trs = [];
      if (av.flipX) trs.push('scaleX(-1)');
      var bf = bossFocusFor(card);
      var zoom = (bf && bf.zoom) || av.zoom || 1;
      if (zoom !== 1) trs.push('scale(' + zoom + ')');
      if (trs.length && !img.style.transform) img.style.transform = trs.join(' ');
      if (bf && bf.pos) {
        img.style.objectPosition = bf.pos;
      } else if (Array.isArray(av.focus) && av.focus.length >= 2) {
        img.style.objectPosition = av.focus[0] + '% ' + av.focus[1] + '%';
      }
    }
    var host = boxEl.querySelector('.bx-card-face') || boxEl.querySelector('.bm-card') || boxEl;
    if (av.tint && av.tint.color && !host.querySelector('.bm-av-tint') && !host.querySelector('.bx-tint')) {
      host.appendChild(h('span', {
        class: 'bm-av-tint',
        'aria-hidden': 'true',
        style: 'background:' + av.tint.color + ';mix-blend-mode:' + (av.tint.blend || 'screen')
      }));
    }
    if (av.frameStyle) boxEl.setAttribute('data-frame', av.frameStyle);
    // P1-2: 読めない漢字紋章は表示しない
  }

  function fallbackCard(card, opts) {
    var el = elementInfo(card.element);
    var tr = tribeInfo(card.tribe);
    var boss = isBossCard(card);
    return h('div', { class: 'bm-card' + (boss ? ' is-boss-card' : ''), 'data-rarity': card.rarity },
      h('div', { class: 'bm-card-ph', style: 'background:' + el.color, 'aria-hidden': 'true', text: tr.icon }),
      artImage('cards', card.id, '', opts),
      boss ? h('span', { class: 'bm-card-boss-crest', 'aria-hidden': 'true', text: '👑 BOSS' }) : null,
      h('span', { class: 'bm-card-cost', text: isFusion(card) ? (card.fusion_cost || 4) : card.cost }),
      h('span', { class: 'bm-card-elem', style: 'background:' + el.color, text: el.icon }),
      h('div', { class: 'bm-card-foot' },
        h('span', { class: 'bm-card-rare', text: boss ? 'BOSS' : card.rarity }),
        h('span', { class: 'bm-card-power', text: card.power }),
        h('span', { class: 'bm-card-name', text: card.name })));
  }

  function cardBox(card, st, size, opts) {
    var o = opts || {};
    var info = (st && st.collection && st.collection[card.id]) || {};
    var kira = info.kira_level || 1;
    var node = null, U = BCB.UI;
    if (U && typeof U.renderCardElement === 'function') {
      try {
        node = U.renderCardElement(card, {
          size: size || 'md',
          kira: kira,
          tilt: o.tilt || 'lite',
          syncDecode: !o.lazy
        });
      } catch (e) { node = null; }
    }
    if (!(node instanceof Element)) {
      node = fallbackCard(card, o);
    } else if (o.lazy) {
      var imgs = node.querySelectorAll('img');
      for (var i = 0; i < imgs.length; i++) {
        imgs[i].loading = 'lazy';
        imgs[i].decoding = 'async';
      }
    }
    var wrap = h('div', {
      class: 'bm-cardbox' + (o.compact ? ' is-compact' : '') + (isBossCard(card) ? ' is-boss-box' : ''),
      'data-rarity': card.rarity,
      'data-kira': info.owned ? kira : 0
    }, node);
    applyArtVariantToBox(wrap, card);
    return wrap;
  }

  // P1-11 & P1-13: 重い7重フィルタ廃止。軽い明るさシルエット＋「？」は隅に小さく配置し形をくっきり見せる
  function silhouette(card, opts) {
    var boss = isBossCard(card);
    return h('div', { class: 'bm-cardbox is-secret' + (boss ? ' is-boss-secret' : ''), 'data-rarity': card.rarity },
      h('div', { class: 'bm-card', 'data-rarity': card.rarity },
        artImage('cards', card.id, '', opts),
        h('div', { class: 'bm-secret-veil', 'aria-hidden': 'true' }),
        h('span', { class: 'bm-secret-q', 'aria-hidden': 'true', text: '？' }),
        boss ? h('span', { class: 'bm-secret-boss-tag', text: '👑 BOSS' }) : null,
        h('span', { class: 'bm-secret-hint', text: hintOf(card, true) })));
  }

  function hintOf(card, short) {
    if (isBossCard(card)) {
      return short ? '👑 ボスカード' : 'きょうりょく ボスを たおすか、ボスガチャ・かけら 2000こで ゲット！';
    }
    if (isFusion(card)) {
      var names = recipeOf(card).map(function (t) { return tribeInfo(t).name; });
      return short ? '✨ ごうたい' : names.join(' と ') + ' が がったいすると…？';
    }
    var t = tribeInfo(card.tribe), e = elementInfo(card.element);
    return short ? t.icon + ' ' + t.short : e.name + ' の ' + t.name + ' だよ！ だれかな？';
  }

  function kiraText(n, card) {
    var lv = clamp(Math.floor(num(n, 1)), 1, MAX_KIRA);
    if (lv >= MAX_KIRA) return card && isBossCard(card) ? '👑 きわみ かくせい MAX' : '👑 Lv5 MAX';
    var out = '';
    for (var i = 0; i < MAX_KIRA; i++) out += i < lv ? '★' : '☆';
    return 'Lv' + lv + ' ' + out;
  }

  function kiraBadgeText(n) {
    var lv = clamp(Math.floor(num(n, 1)), 1, MAX_KIRA);
    return lv >= MAX_KIRA ? '👑MAX' : '★' + lv;
  }

  /* ============================================================
   * 3. 画面の土台・モーダル・3Dの傾き・共通デッキ組込
   * ============================================================ */
  function guardClicks(root) {
    var pressed = false;
    root.addEventListener('pointerdown', function () { pressed = true; }, true);
    root.addEventListener('click', function (e) {
      if (!pressed && e.detail > 0) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  }
  function mountScreen(container, cls) {
    injectStyle();
    container.innerHTML = '';
    var root = h('div', { class: 'bm-root ' + cls });
    guardClicks(root);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    container.appendChild(root);
    return root;
  }
  function emptyNotice(root, onBack) {
    root.appendChild(h('div', { class: 'bm-empty' },
      h('p', { text: 'カードを よみこめなかったよ。 もういちど ひらいてね。' }),
      button('もどる', 'is-primary', function () { if (onBack) onBack(); })));
  }
  function openModal(opts) {
    injectStyle();
    var before = document.activeElement;
    var closed = false;
    var panel = h('div', {
      class: 'bm-panel ' + (opts.cls || ''),
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': opts.label,
      tabindex: '-1'
    });
    var back = h('div', { class: 'bm-root bm-backdrop' }, panel);
    guardClicks(back);
    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      if (before && before.isConnected && before.focus) before.focus({ preventScroll: true });
      if (opts.onClose) opts.onClose(result);
    }
    function onKey(e) {
      var layers = document.querySelectorAll('.bm-backdrop');
      if (layers[layers.length - 1] !== back) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = panel.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled])');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    var downOnBack = false;
    back.addEventListener('pointerdown', function (e) { downOnBack = e.target === back; });
    back.addEventListener('click', function (e) { if (e.target === back && downOnBack) close(); });
    back.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    panel.appendChild(h('button', { class: 'bm-close', 'data-modal-close': '1', 'aria-label': 'とじる', onclick: function () { sfx('tap'); close(); }, text: '✕' }));
    opts.build(panel, close);
    panel.focus({ preventScroll: true });
    return { close: close, panel: panel };
  }
  function toast(root, text, actionLabel, action) {
    var host = root || document.body;
    var old = host.querySelector('.bm-toast');
    if (old) old.remove();
    var el = h('div', { class: 'bm-toast', role: 'status' }, h('span', { text: text }),
      action ? button(actionLabel, 'is-small', function () { el.remove(); action(); }) : null);
    host.appendChild(el);
    setTimeout(function () { if (el.isConnected) el.remove(); }, action ? 5200 : 2800);
  }

  function attachTilt(host, body, opts) {
    var max = (opts && opts.max) || 16, reduced = isReduced();
    var id = null, tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0, last = 0, t = 0, seen = false;
    function point(e) {
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    }
    host.addEventListener('pointerdown', function (e) {
      if (id !== null) return;
      id = e.pointerId;
      try { host.setPointerCapture(id); } catch (err) { /* 合成イベント */ }
      host.classList.add('is-touch', 'is-tilting');
      body.classList.add('is-tilting');
      point(e);
    });
    host.addEventListener('pointermove', function (e) { if (e.pointerId === id) point(e); });
    function end(e) {
      if (e.pointerId !== id) return;
      id = null; vx = vy = 0; t = 0;
      host.classList.remove('is-touch', 'is-tilting');
      body.classList.remove('is-tilting');
    }
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    function frame(now) {
      if (host.isConnected) seen = true;
      else if (seen) return;
      var dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016);
      last = now; t += dt;
      if (id !== null) {
        var k = 1 - Math.exp(-16 * dt);
        x += (tx - x) * k; y += (ty - y) * k;
      } else {
        var idle = reduced ? 0 : Math.min(1, t / 1.5);
        var gx = Math.sin(now / 900) * 0.34 * idle, gy = Math.cos(now / 1250) * 0.22 * idle;
        vx += ((gx - x) * 220 - vx * 15) * dt; vy += ((gy - y) * 220 - vy * 15) * dt;
        x += vx * dt; y += vy * dt;
      }
      var s = body.style;
      s.setProperty('--rx', (-y * max).toFixed(2) + 'deg');
      s.setProperty('--ry', (x * max).toFixed(2) + 'deg');
      s.setProperty('--mx', ((x + 1) * 50).toFixed(1) + '%');
      s.setProperty('--my', ((y + 1) * 50).toFixed(1) + '%');
      s.setProperty('--nx', x.toFixed(3));
      s.setProperty('--ny', y.toFixed(3));
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function tiltCard(inner, rarity, kira, cls) {
    var body = h('div', { class: 'bm-tilt', 'data-rarity': rarity, 'data-kira': kira || 1 }, inner,
      h('div', { class: 'bm-holo-clip', 'aria-hidden': 'true' }, h('div', { class: 'bm-holo' }), h('div', { class: 'bm-glare' })));
    var crest = (rarity === 'BOSS' || rarity === 'LR') && !cls;
    var host = h('div', { class: 'bm-tilt-host ' + (cls || '') + (crest ? 'has-crest' : '') }, body);
    attachTilt(host, body);
    return host;
  }

  // デッキ内のボスカード入替2択モーダル（ボス図鑑・カード詳細・デッキ編成で共通利用）
  function openBossSwapModal(existingBossCards, newBossCard, playerLabel, onChoose) {
    var st = readState();
    openModal({
      label: 'いれかえる ボスを えらんでね',
      cls: 'is-boss-swap',
      build: function (panel, close) {
        var row = h('div', { class: 'bm-swap-grid' });
        existingBossCards.forEach(function (oldBoss) {
          var kira = kiraOf(st, oldBoss.id);
          row.appendChild(h('button', {
            class: 'bm-swap-opt',
            onclick: function () {
              sfx('kira_up', { level: 3 });
              vibrate(35);
              close();
              if (onChoose) onChoose(oldBoss);
            }
          },
            cardBox(oldBoss, st, 'md'),
            h('b', { text: oldBoss.name }),
            h('small', { text: 'パワー ' + (oldBoss.power + kiraPowerBonus(kira, oldBoss)) + ' ／ Lv' + kira }),
            h('span', { class: 'bm-swap-cta', text: '🔄 この ボスと いれかえる！' })));
        });
        append(panel, [
          h('h2', { text: '👑 いれかえる ボスを えらんでね！' }),
          h('p', { class: 'bm-swap-lead', text: (playerLabel ? playerLabel + ' の ' : '') + 'デッキは ボスが 2まい いっぱいだよ。「' + newBossCard.name + '」と いれかえる ボスを 1まい えらぼう！' }),
          row,
          h('div', { class: 'bm-row' },
            closeButton('やめる', '', close))
        ]);
      }
    });
  }

  // いま えらんでいるデッキ枠。対戦準備画面とデッキ編成画面のうち、最後に選んだ方を使う。
  // 対戦準備の選択は ui.js の内部だけにあるため、選んだ直後の画面表示（aria-pressed）から読み取る。
  var activeDeckIndex = { p1: 0, p2: 0 };
  function setActiveDeckIndex(playerKey, idx) {
    if ((playerKey === 'p1' || playerKey === 'p2') && idx >= 0 && idx < SLOT_COUNT_V2) activeDeckIndex[playerKey] = idx;
  }
  document.addEventListener('click', function (e) {
    var hit = e.target && e.target.closest ? e.target.closest('.bx-pl .bx-choice.is-deck') : null;
    if (!hit) return;
    var playerKey = hit.closest('.bx-pl').classList.contains('p2') ? 'p2' : 'p1';
    setTimeout(function () {
      var list = document.querySelectorAll('.bx-pl.' + playerKey + ' .bx-choice.is-deck');
      for (var i = 0; i < list.length; i++) {
        if (list[i].getAttribute('aria-pressed') === 'true') { setActiveDeckIndex(playerKey, i); return; }
      }
    }, 0);
  }, true);

  // ボス図鑑・詳細モーダルからワンタップでデッキへ入れる共通処理
  function quickAddBossToDeck(playerKey, bossCard, hostRoot, onUpdated) {
    if (!bossCard || !ready()) return;
    // 知らせは、開いている窓の裏に隠れないよう一番上の窓に出す
    function notify(text) {
      var layers = document.querySelectorAll('.bm-backdrop');
      toast(layers[layers.length - 1] || hostRoot, text);
    }
    var st = readState();
    if (!owned(st, bossCard.id)) {
      sfx('ui_cancel');
      notify('まだ もっていない ボスカードだよ！');
      return;
    }
    var pInfo = PLAYER[playerKey] || PLAYER.p1;
    var slotIdx = activeDeckIndex[playerKey] || 0;
    var slots = loadPlayerSlots(playerKey);
    var deck = slots[slotIdx] || { name: 'バランスデッキ', cards: autoDeck('balance') };
    var cards = deck.cards.slice();

    if (cards.indexOf(bossCard.id) >= 0) {
      sfx('tap');
      notify('✅ ' + pInfo.icon + ' ' + pInfo.short + 'の デッキ「' + deck.name + '」に もう はいっているよ！');
      return;
    }

    var currentBosses = cards.map(cardById).filter(isBossCard);
    var limit = bossDeckLimit();

    if (currentBosses.length >= limit) {
      // すでに2枚入っている場合は2択モーダルで1タップ入替
      sfx('tap');
      openBossSwapModal(currentBosses, bossCard, pInfo.icon + ' ' + pInfo.name, function (removedBoss) {
        var next = cards.filter(function (id) { return id !== removedBoss.id; });
        next.push(bossCard.id);
        next = sortDeck(next);
        if (!savePlayerSlot(playerKey, slotIdx, deck.name, next)) { notify('デッキに いれられなかったよ。もういちど ためしてね'); return; }
        notify('👑 ' + pInfo.icon + ' ' + pInfo.short + '「' + deck.name + '」に いれたよ！（' + removedBoss.name + ' と いれかえ）');
        if (onUpdated) onUpdated();
      });
      return;
    }

    // ボス0〜1枚：一番パワーの低い通常高コスト枠（無ければ通常最小パワー枠）と自動入替
    var normalsInDeck = cards.map(cardById).filter(function (c) { return c && !isBossCard(c); });
    var highNormals = normalsInDeck.filter(function (c) { return c.cost >= 4; });
    var pool = highNormals.length ? highNormals : normalsInDeck;
    pool.sort(function (a, b) {
      var pa = a.power + kiraPowerBonus(kiraOf(st, a.id), a);
      var pb = b.power + kiraPowerBonus(kiraOf(st, b.id), b);
      return pa - pb || b.cost - a.cost;
    });
    var dropCard = pool[0];
    if (!dropCard) return;

    var nextCards = cards.filter(function (id) { return id !== dropCard.id; });
    nextCards.push(bossCard.id);
    nextCards = sortDeck(nextCards);
    if (!savePlayerSlot(playerKey, slotIdx, deck.name, nextCards)) { sfx('ui_cancel'); notify('デッキに いれられなかったよ。もういちど ためしてね'); return; }
    sfx('kira_up', { level: 3 });
    vibrate(35);
    notify('⚡ ' + pInfo.icon + ' ' + pInfo.short + '「' + deck.name + '」に いれたよ！（' + dropCard.name + ' と いれかえ）');
    if (onUpdated) onUpdated();
  }

  /* ============================================================
   * 4. パックの中身（抽選と記録・N〜BOSS対応）
   * ============================================================ */
  function normalizePacks(input) {
    if (input === null || input === undefined) input = [{}];
    var flat = [];
    (Array.isArray(input) ? input : [input]).forEach(function (raw) {
      var c = raw || {};
      if (Array.isArray(c.packs)) {
        c.packs.forEach(function (p) {
          flat.push(Object.assign({}, p, {
            player: p.player || c.player || c.side,
            name: p.name || c.name,
            rotate: p.rotate || c.rotate
          }));
        });
      } else {
        flat.push(c);
      }
    });
    return flat.map(function (c) {
      var who = c.player || c.side;
      var p = who === 'p2' || who === 2 ? 'p2' : 'p1';
      return {
        player: who === 'team' ? 'team' : p,
        name: who === 'team' ? 'ふたりの パック' : c.name || PLAYER[p].name,
        color: who === 'team' ? '#35d07f' : PLAYER[p].color,
        master: !!(c.masterBonus || c.isMaster),
        boss: !!(c.bossBonus || c.isBoss),
        min: c.guaranteedMinRarity || null,
        rotate: !!c.rotate,
        packId: c.id || null,
        onSaved: typeof c.onSaved === 'function' ? c.onSaved : null,
        raw: c
      };
    });
  }

  function drawPack(cfg) {
    var res = BCB.Engine.openPack({
      save: readState(),
      masterBonus: cfg.master,
      bossBonus: cfg.boss,
      guaranteedMinRarity: cfg.min
    });
    res.view = res.cards.map(function (r) {
      var card = cardById(r.cardId);
      return {
        card: card,
        from: r.isSurprise ? disguiseFor(card, r.shownRarity) : null,
        isNew: !!r.isNew,
        kira: r.kiraAfter || 1,
        stars: num(r.starsGained, 0),
        shards: num(r.shardsGained, 0)
      };
    });
    return res;
  }

  function disguiseFor(card, rarity) {
    if (!card) return null;
    var r = rarity || 'R';
    var tribe = isFusion(card) ? (pick(recipeOf(card)) || 'robo') : card.tribe;
    var normals = normalCards();
    var hit = normals.filter(function (x) { return x.tribe === tribe && x.rarity === r && x.id !== card.id; })[0];
    if (hit) return hit;
    hit = normals.filter(function (x) { return x.rarity === r && x.id !== card.id; })[0];
    return hit || normals[0] || null;
  }

  function commitPack(res) {
    var saveRes = BCB.Save.save(Object.assign({}, readState(), res.updates));
    var savedOk = !(saveRes && saveRes.ok === false);
    if (savedOk && res.view) {
      res.view.forEach(function (o) {
        if (o.card) {
          notifyMetaEvent('card_acquired', { cardId: o.card.id, rarity: o.card.rarity, kiraLevel: o.kira });
        }
      });
    }
    return {
      savedOk: savedOk,
      stars: starsOf(readState()),
      shards: shardsOf(readState()),
      bonus: num(res.starsGained, 0) - res.view.reduce(function (n, o) { return n + o.stars; }, 0)
    };
  }

  /* ============================================================
   * 5. パック開封画面（GameVFX単一Canvas統合・5歳救済ボタン付き）
   * ============================================================ */
  function openPackScreen(container, packConfigs, onComplete, extraOpts) {
    var opts = {};
    if (container && !(container instanceof Element)) {
      opts = container;
      packConfigs = opts.packs;
      onComplete = opts.onDone || opts.onComplete;
      container = opts.container || document.getElementById('app-root') || document.body;
    } else if (extraOpts && typeof extraOpts === 'object') {
      opts = extraOpts;
    } else if (typeof extraOpts === 'function') {
      opts = { onSaved: extraOpts };
    }
    var onSaved = typeof opts.onSaved === 'function' ? opts.onSaved : null;
    if (!onSaved && packConfigs && !Array.isArray(packConfigs) && typeof packConfigs.onSaved === 'function') {
      onSaved = packConfigs.onSaved;
    }
    var packs = normalizePacks(packConfigs), results = [], finished = false, current = null;
    var root = mountScreen(container, 'bm-pack-screen');
    function finish() {
      if (finished) return;
      finished = true;
      if (current) current();
      callVfx('clear');
      root.remove();
      if (typeof onComplete === 'function') onComplete(results);
    }
    if (!ready() || !BCB.Engine) { emptyNotice(root, finish); return { destroy: finish }; }
    if (!packs.length) { finish(); return { destroy: finish }; }
    var reduced = isReduced();
    if (window.GameAudio && window.GameAudio.playBgm) window.GameAudio.playBgm('pack');
    function next(i) {
      if (i >= packs.length) { finish(); return; }
      if (current) current();
      current = runPack(root, packs[i], i, packs.length, reduced, function (r) { results.push(r); }, function () { next(i + 1); }, onSaved);
    }
    next(0);
    return { destroy: function () { if (current) current(); finished = true; callVfx('clear'); root.remove(); } };
  }

  function runPack(root, cfg, index, total, reduced, onResult, onNext, onSaved) {
    var drawn = drawPack(cfg), cards = drawn.view;
    var alive = true;
    var stage = h('div', { class: 'bm-stage' + (cfg.rotate ? ' is-rot' : '') + (reduced ? ' is-calm' : ''), style: '--pc:' + cfg.color });
    var live = h('div', { class: 'bm-sr', role: 'status' });
    var head = h('div', { class: 'bm-pack-head' },
      h('span', { class: 'bm-player-tag', text: cfg.name }),
      h('h2', { text: total > 1 ? (cfg.player === 'team' ? 'ごほうび' : 'なかよし') + ' ' + total + 'パック！ ' + (index + 1) + 'こめ' : 'カードパックを あけよう！' }));
    var caption = h('div', { class: 'bm-caption', 'aria-hidden': 'true' });
    var center = h('div', { class: 'bm-pack-center' });
    var foot = h('div', { class: 'bm-pack-foot' });
    root.innerHTML = '';
    stage.appendChild(h('div', { class: 'bm-rays', 'aria-hidden': 'true' }));
    append(stage, [head, center, foot, caption, live]);
    root.appendChild(stage);

    var best = cards.reduce(function (m, o) {
      var shown = o.from || o.card;
      return Math.max(m, shown ? rarityRank(shown.rarity) : 0);
    }, 0);
    var bestRarity = RARITY_ORDER[best] || 'R';
    var omen = best >= 6 ? '#ff1e56' : best >= 5 ? '#ff2e63' : best >= 4 ? '#ff9cf0' : best >= 2 ? '#ffd84d' : best >= 1 ? '#a9dcff' : '#dce6f7';

    function localRect(el) {
      var s = stage.getBoundingClientRect(), r = el.getBoundingClientRect();
      var x = r.left - s.left, y = r.top - s.top;
      if (cfg.rotate) { x = s.right - r.right; y = s.bottom - r.bottom; }
      return { x: x, y: y, w: r.width, h: r.height };
    }
    function say(text, cls) {
      live.textContent = text;
      caption.textContent = text;
      caption.className = 'bm-caption ' + (cls || '');
      void caption.offsetWidth;
      caption.classList.add('is-on');
    }
    function shake(big) {
      if (reduced) return;
      center.classList.remove('is-shake', 'is-shake-big');
      void center.offsetWidth;
      center.classList.add(big ? 'is-shake-big' : 'is-shake');
    }
    function flash(color) {
      if (reduced) return;
      var f = h('div', { class: 'bm-flash', style: 'background:' + color });
      stage.appendChild(f);
      setTimeout(function () { if (f.isConnected) f.remove(); }, 420);
    }

    /* --- やぶる（指スワイプ ＋ 5歳救済「ビリッと あける！」3タップボタン） --- */
    var foil = [
      h('span', { class: 'bm-foil-mark', text: 'BRAVE' }),
      h('span', { class: 'bm-foil-mark is-cross', text: 'CROSS' }),
      h('span', { class: 'bm-foil-sub', text: 'カード ' + cards.length + 'まい いり' })
    ];
    function foilLayer(cls) {
      return h('div', { class: 'bm-foil ' + cls + (cfg.boss || cfg.master ? ' is-gold' : ''), 'aria-hidden': 'true' },
        foil.map(function (n) { return n.cloneNode(true); }));
    }
    var flapRest = foilLayer('is-flap'), flapTorn = foilLayer('is-flap is-torn');
    var pack = h('div', {
      class: 'bm-pack',
      role: 'button',
      tabindex: '0',
      'aria-label': 'カードパック。 ヨコに なぞるか、 ボタンを おして やぶろう',
      style: '--omen:' + omen
    },
      h('div', { class: 'bm-leak', 'aria-hidden': 'true' }), foilLayer('is-body'), flapRest, flapTorn,
      h('div', { class: 'bm-perf', 'aria-hidden': 'true' }),
      h('div', { class: 'bm-guide', 'aria-hidden': 'true', text: '👉' }));
    var ripBtn = button('ビリッと あける！', 'is-primary is-big', function () { tapTear(0.35); }, '✂️');
    var help = h('p', { class: 'bm-help' },
      h('b', { text: 'ヨコに なぞるか ボタンで やぶろう！' }));
    append(center, pack);
    append(foot, [help, ripBtn]);

    var pid = null, sx = 0, sy = 0, moved = 0, dir = 1, base = 0, p = 0, tick = 0, opened = false, springing = 0;
    function emitTearSpark(prog) {
      var r = pack.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var ratioX = dir > 0 ? prog : (1 - prog);
      var sxPos = cfg.rotate ? (r.right - r.width * ratioX) : (r.left + r.width * ratioX);
      var syPos = cfg.rotate ? (r.bottom - r.height * 0.2) : (r.top + r.height * 0.2);
      callVfx('playPackTearSpark', sxPos, syPos, prog, omen);
    }
    function drawTear(v) {
      p = clamp(v, 0, 1);
      var cut = p * 100;
      pack.style.setProperty('--p', p.toFixed(3));
      if (dir > 0) {
        flapTorn.style.clipPath = 'inset(0 ' + (100 - cut) + '% 0 0)';
        flapRest.style.clipPath = 'inset(0 0 0 ' + cut + '%)';
      } else {
        flapTorn.style.clipPath = 'inset(0 0 0 ' + (100 - cut) + '%)';
        flapRest.style.clipPath = 'inset(0 ' + cut + '% 0 0)';
      }
      flapTorn.style.transformOrigin = (dir > 0 ? cut : 100 - cut) + '% 100%';
      flapTorn.style.transform = 'rotate(' + (dir * p * 24) + 'deg)';
      var n = Math.floor(p * 12);
      if (n > tick) {
        sfx('pack_rip', { progress: p });
        vibrate(p >= 0.35 ? 10 : 6);
        emitTearSpark(p);
      }
      tick = n;
      if (p >= 0.68) openPack();
    }
    function spring() {
      var my = ++springing;
      (function step() {
        if (my !== springing || opened || pid !== null || !alive) return;
        var d = base - p;
        if (Math.abs(d) < 0.005) { drawTear(base); return; }
        drawTear(p + d * 0.28);
        requestAnimationFrame(step);
      })();
    }
    function tapTear(stepAmt) {
      if (opened) return;
      base = Math.min(1, base + (stepAmt || 0.24));
      pack.classList.remove('is-tapped'); void pack.offsetWidth; pack.classList.add('is-tapped');
      spring();
    }
    pack.addEventListener('pointerdown', function (e) {
      if (opened || pid !== null) return;
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; moved = 0;
      try { pack.setPointerCapture(pid); } catch (err) { /* 合成イベント */ }
      pack.classList.add('is-hold');
    });
    pack.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid || opened) return;
      var dx = (e.clientX - sx) * (cfg.rotate ? -1 : 1);
      moved = Math.max(moved, Math.abs(dx), Math.abs(e.clientY - sy));
      if (Math.abs(dx) < 10) return;
      if (base === 0 && p < 0.05) dir = dx > 0 ? 1 : -1;
      drawTear(Math.max(base, base + Math.max(0, dx * dir - 10) / (pack.clientWidth * 0.92)));
    });
    function release(e) {
      if (e.pointerId !== pid) return;
      pid = null;
      pack.classList.remove('is-hold');
      if (opened) return;
      if (e.type === 'pointerup' && (moved < 14 || p > base + 0.12)) tapTear(0.24);
      else spring();
    }
    pack.addEventListener('pointerup', release);
    pack.addEventListener('pointercancel', release);
    pack.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapTear(0.35); } });
    drawTear(0);

    var savedNotified = false;
    function openPack() {
      if (opened) return;
      opened = true;
      ripBtn.disabled = true;
      var record = commitPack(drawn);
      var savedCards = cards.map(function (o) {
        return {
          id: o.card ? o.card.id : '',
          rarity: o.card ? o.card.rarity : 'R',
          isNew: o.isNew,
          kiraLevel: o.kira,
          promoted: !!o.from
        };
      });
      var packResult = {
        player: cfg.player,
        starsTotal: record.stars,
        starsGained: num(drawn.starsGained, 0),
        cards: savedCards
      };
      onResult(packResult);
      // Saveへの保存が完了した直後にだけ、1回限り onSaved(cards) を通知する（途中キャンセル時は呼ばない）
      if (record.savedOk && !savedNotified) {
        savedNotified = true;
        var savedMeta = { index: index, total: total, pack: cfg.raw || cfg, packId: cfg.packId, result: packResult };
        if (typeof onSaved === 'function') {
          try { onSaved(savedCards, savedMeta); } catch (err) { /* 通知側の失敗で開封演出を止めない */ }
        }
        if (typeof cfg.onSaved === 'function' && cfg.onSaved !== onSaved) {
          try { cfg.onSaved(savedCards, savedMeta); } catch (err) { /* 通知側の失敗で開封演出を止めない */ }
        }
      }
      sfx('gacha_roll'); vibrate(45);
      pack.classList.add('is-open');
      pack.style.setProperty('--dir', dir);
      var sc = screenCenterOf(pack);
      if (vfxReady()) {
        callVfx('playPackExplosion', { rarity: bestRarity, x: sc.x, y: sc.y });
        callVfx('feedback', best >= 4 ? 3 : 2, sc.x, sc.y, { attr: best >= 5 ? 'fire' : 'light' });
      }
      flash(omen);
      setTimeout(function () { if (alive) dealCards(record); }, reduced ? 240 : 480);
    }

    /* --- めくる --- */
    function dealCards(record) {
      pack.remove();
      foot.innerHTML = '';
      foot.appendChild(h('p', { class: 'bm-help' }, h('b', { text: 'カードを タップして めくろう！' })));
      var left = cards.length, chain = Promise.resolve();
      var row = h('div', { class: 'bm-deal' });
      cards.forEach(function (o, i) {
        var front = h('div', { class: 'bm-face is-front' });
        var backImg = h('img', { class: 'bm-back-img', alt: '', src: ASSET_BASE + 'ui/card_back.jpg', draggable: 'false' });
        backImg.addEventListener('error', function () { backImg.remove(); });
        var flip = h('div', { class: 'bm-flip' },
          h('div', { class: 'bm-face is-back' }, h('span', { text: '？' }), backImg),
          front);
        var tag = h('div', { class: 'bm-result' });
        var btn = h('button', {
          class: 'bm-deal-card',
          'aria-label': (i + 1) + 'まいめの カードを めくる',
          style: '--i:' + (i - (cards.length - 1) / 2) + ';--n:' + i
        }, h('div', { class: 'bm-aura', 'aria-hidden': 'true' }), flip);
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          btn.disabled = true;
          sfx('tap');
          chain = chain.then(function () { return alive ? reveal(o, btn, flip, front, tag) : null; }).then(function () {
            left--;
            if (alive && left === 0) showSummary(record);
          });
        });
        row.appendChild(h('div', { class: 'bm-deal-slot' }, btn, tag));
      });
      center.appendChild(row);
    }

    function setFace(front, btn, card) {
      front.innerHTML = '';
      if (card) {
        front.appendChild(cardBox(card, readState()));
        btn.setAttribute('data-rarity', card.rarity);
      }
    }
    function mid(btn) { var r = localRect(btn); return { x: r.x + r.w / 2, y: r.y + r.h / 2, r: r }; }

    var hero = null;
    function dropHero() { if (hero) hero.remove(); hero = null; }

    async function strikeLrOrBoss(card, btn, front, flip) {
      var isBoss = isBossCard(card);
      var big = vfxReady() && !cfg.rotate;
      var m = mid(btn);
      stage.classList.add('is-lr-dark');
      btn.style.setProperty('--tx', (stage.clientWidth / 2 - m.x) + 'px');
      btn.style.setProperty('--ty', (stage.clientHeight * 0.52 - m.y) + 'px');
      btn.classList.add('is-spot');
      if (window.GameAudio && typeof window.GameAudio.setDramaMute === 'function') {
        window.GameAudio.setDramaMute(true, 0.02, { autoReleaseSec: 3.5 });
      }
      sfx(isBoss ? 'boss_first_get' : 'lr_blackout');
      vibrate([40, 60, 40, 60, 140]);
      if (big) {
        callVfx('playLrBlackout', {
          label: isBoss ? '👑 BOSS LEGEND!!' : 'LEGEND CROSS!!',
          subLabel: card.name,
          isBoss: isBoss,
          calm: reduced
        });
      }
      await wait(reduced ? 280 : 440);
      if (!alive) return;
      btn.classList.add('is-tremble');
      sfx('thunder');
      await wait(reduced ? 300 : 480);
      if (!alive) return;
      btn.classList.remove('is-tremble');
      setFace(front, btn, card);
      flip.classList.add('is-flipped');
      btn.classList.add('is-reborn');
      var sc = screenCenterOf(btn);
      callVfx('feedback', 4, sc.x, sc.y, { attr: card.element || 'fire' });
      if (!big) { shake(true); flash('#ffd84d'); }
      var msg = isBoss ? '👑 BOSS LEGEND!! ボスカード こうりん！！' : '👑 LEGEND CROSS!! レジェンド こうりん！！';
      if (big) {
        live.textContent = msg;
        hero = h('div', { class: 'bm-root bm-hero', 'aria-hidden': 'true' },
          h('div', { class: 'bm-hero-card is-lr', style: 'width:' + Math.round(m.r.w) + 'px' }, cardBox(card, readState())),
          h('p', { class: 'bm-hero-text is-lr', text: msg }));
        var host = document.getElementById('vfx-canvas');
        (host && host.parentNode ? host.parentNode : document.body).appendChild(hero);
        await wait(1550);
        dropHero();
      } else {
        say(msg, 'is-lr');
        await wait(1700);
      }
      if (window.GameAudio && typeof window.GameAudio.setDramaMute === 'function') {
        window.GameAudio.setDramaMute(false, 0.25);
      }
      if (!alive) return;
      stage.classList.remove('is-lr-dark');
      btn.classList.remove('is-spot');
      await wait(240);
    }

    async function strike(card, btn, front, flip, fromCard) {
      if (card.rarity === 'LR' || isBossCard(card)) {
        await strikeLrOrBoss(card, btn, front, flip);
        return;
      }
      var big = vfxReady() && !cfg.rotate, T = window.GameVFX && window.GameVFX.TIMING, m = mid(btn);
      stage.classList.add('is-dark');
      btn.style.setProperty('--tx', (stage.clientWidth / 2 - m.x) + 'px');
      btn.style.setProperty('--ty', (stage.clientHeight * 0.52 - m.y) + 'px');
      btn.classList.add('is-spot');
      await wait(280);
      if (!alive) return;
      btn.classList.add('is-tremble');
      vibrate([20, 40, 20, 40, 60]);
      sfx(card.rarity === 'UR' ? 'rarity_ur' : 'rarity_ssr');
      var sc = screenCenterOf(btn);
      if (big) {
        if (fromCard) {
          callVfx('playTwoStageUpgrade', { from: fromCard.rarity, to: card.rarity, x: sc.x, y: sc.y, calm: reduced });
        } else {
          callVfx('playPackExplosion', { rarity: card.rarity, x: sc.x, y: sc.y });
        }
      }
      await wait(big ? (T ? T.packBolt : 560) : reduced ? 280 : 480);
      if (!alive) return;
      if (!big) { shake(true); flash('#ffffff'); }
      sfx('thunder'); vibrate(110);
      await wait(big ? (T ? T.packBreak - T.packBolt : 240) : 130);
      if (!alive) return;
      btn.classList.remove('is-tremble');
      setFace(front, btn, card);
      flip.classList.add('is-flipped');
      btn.classList.add('is-reborn');
      callVfx('feedback', card.rarity === 'UR' ? 4 : 3, sc.x, sc.y, { attr: card.element || 'light' });
      var ur = card.rarity === 'UR';
      var msg = ur ? (isFusion(card) ? 'ちょうレア！ クロスごうたい かいほう！！' : 'ちょうレア！ ウルトラレア ゲット！！') : 'しょうかく！ スーパーレア！！';
      if (big) {
        live.textContent = msg;
        hero = h('div', { class: 'bm-root bm-hero', 'aria-hidden': 'true' },
          h('div', { class: 'bm-hero-card', style: 'width:' + Math.round(m.r.w) + 'px' }, cardBox(card, readState())),
          h('p', { class: 'bm-hero-text ' + (ur ? 'is-rainbow' : 'is-gold'), text: msg }));
        var host = document.getElementById('vfx-canvas');
        (host && host.parentNode ? host.parentNode : document.body).appendChild(hero);
        await wait(T ? T.packEnd - T.packBreak : 1800);
        dropHero();
      } else {
        say(msg, ur ? 'is-rainbow' : 'is-gold');
        await wait(1600);
      }
      if (!alive) return;
      stage.classList.remove('is-dark');
      btn.classList.remove('is-spot');
      await wait(240);
    }

    async function reveal(o, btn, flip, front, tag) {
      if (!o.card) return;
      var first = o.from || o.card;
      if (first.rarity === 'LR' || isBossCard(first)) await strikeLrOrBoss(first, btn, front, flip);
      else if (first.rarity === 'UR') await strike(first, btn, front, flip, null);
      else {
        setFace(front, btn, first);
        sfx('card_flip', { rarity: first.rarity });
        flip.classList.add('is-flipped');
        await wait(280);
        if (!alive) return;
        celebrate(first, btn);
        await wait(first.rarity === 'SSR' ? 720 : 180);
        if (alive && o.from) {
          await wait(360);
          if (alive) await strike(o.card, btn, front, flip, o.from);
        }
      }
      if (alive) showTag(o, tag, btn);
    }

    function celebrate(card, btn) {
      var sc = screenCenterOf(btn);
      if (card.rarity === 'N' || card.rarity === 'R') {
        callVfx('feedback', 1, sc.x, sc.y, { attr: card.element || 'water' });
      } else if (card.rarity === 'SR') {
        sfx('rarity_sr'); flash('rgba(190,130,255,.45)');
        callVfx('feedback', 2, sc.x, sc.y, { attr: card.element || 'dark' });
      } else {
        sfx('rarity_ssr'); shake(false);
        callVfx('playPackExplosion', { rarity: 'SSR', x: sc.x, y: sc.y });
        callVfx('feedback', 3, sc.x, sc.y, { attr: card.element || 'light' });
        say('スーパーレア！！', 'is-gold');
      }
    }

    function showTag(o, tag, btn) {
      if (o.isNew) append(tag, h('span', { class: 'bm-new', text: 'NEW!' }));
      else {
        append(tag, h('span', { class: 'bm-kira', text: 'キラ ' + kiraBadgeText(o.kira) }));
        if (o.stars > 0) append(tag, h('span', { class: 'bm-star', text: '⭐ +' + o.stars }));
        if (o.shards > 0) append(tag, h('span', { class: 'bm-shard-tag', text: '🔷 +' + o.shards }));
      }
      tag.classList.add('is-on');
      btn.setAttribute('aria-label', o.card.name + (o.isNew ? ' あたらしい カード' : ' キラレベル ' + o.kira));
      live.textContent = o.card.name + (o.isNew ? ' を ゲット！' : ' が もっと キラキラに なった！');
    }

    function showSummary(record) {
      foot.innerHTML = '';
      var last = index + 1 >= total;
      append(foot, h('p', { class: 'bm-help' },
        h('b', { text: 'クロススター ⭐ ' + record.stars + 'こ' + (record.bonus ? '（マスターボーナス +1）' : '') }),
        h('span', { text: record.stars >= STAR_COST ? 'ずかんで すきな カードと こうかん できるよ！' : 'あと ' + (STAR_COST - record.stars) + 'こで すきな カードと こうかん！' })));
      var b = button(last ? 'やったね！ つぎへ' : 'つぎの パックへ', 'is-primary is-big', function () { b.disabled = true; sfx('tap'); onNext(); });
      foot.appendChild(b);
      b.focus({ preventScroll: true });
    }
    return function () {
      alive = false;
      dropHero();
      if (window.GameAudio && typeof window.GameAudio.setDramaMute === 'function') {
        window.GameAudio.setDramaMute(false, 0.1);
      }
      stage.remove();
    };
  }

  /* ============================================================
   * 6. 超軽量バトルずかん（全316枚段階表示・もってる順・ボス図鑑導線）
   * ============================================================ */
  function screenHeader(title, onBack, right) {
    return h('header', { class: 'bm-head' },
      button('もどる', 'is-back', function () { sfx('tap'); onBack(); }, '◀'),
      h('h1', { text: title }),
      right);
  }

  function formatRewardText(r) {
    if (!r) return '';
    var parts = [];
    if (r.jewels > 0) parts.push('💎' + r.jewels + 'ジュエル');
    if (r.tickets > 0) parts.push('🎫チケ×' + r.tickets);
    if (r.tenTickets > 0) parts.push('🎟️10れんチケ×' + r.tenTickets);
    if (r.ssrTickets > 0) parts.push('🌟SSRぜったいチケ×' + r.ssrTickets);
    if (r.urTickets > 0) parts.push('🌈URぜったいチケ×' + r.urTickets);
    if (r.shards > 0) parts.push('🔷かけら×' + r.shards);
    return parts.join(' / ');
  }

  function executeShardExchange(cardId, mode) {
    var st = readState();
    if (BCB.Gacha && typeof BCB.Gacha.exchangeShards === 'function') {
      var res = BCB.Gacha.exchangeShards({ save: st, cardId: cardId, mode: mode });
      if (!res || !res.ok) return res || { ok: false, message: 'こうかん できなかったよ' };
      if (res.updates) {
        var cleanUpdates = {};
        if (typeof res.updates.cross_shards === 'number') cleanUpdates.cross_shards = res.updates.cross_shards;
        if (res.updates.collection) cleanUpdates.collection = res.updates.collection;
        BCB.Save.save(Object.assign({}, readState(), cleanUpdates));
      }
      var cardObj = cardById(cardId);
      if (mode === 'unlock') notifyMetaEvent('card_acquired', { cardId: cardId, rarity: cardObj ? cardObj.rarity : 'R', kiraLevel: 1 });
      else notifyMetaEvent('kira_up', { cardId: cardId, newKiraLevel: res.newKiraLevel });
      return res;
    }
    var card = cardById(cardId);
    if (!card) return { ok: false, message: 'カードが みつからないよ' };
    var curShards = shardsOf(st);
    if (mode === 'unlock') {
      if (owned(st, cardId)) return { ok: false, message: 'もう もっているよ' };
      var uCost = shardUnlockCost(card.rarity);
      if (curShards < uCost) return { ok: false, message: 'かけらが あと ' + (uCost - curShards) + 'こ たりないよ' };
      var nextCol = Object.assign({}, st.collection);
      nextCol[cardId] = { owned: true, kira_level: 1, count: 1 };
      BCB.Save.save(Object.assign({}, st, { cross_shards: curShards - uCost, collection: nextCol }));
      notifyMetaEvent('card_acquired', { cardId: cardId, rarity: card.rarity, kiraLevel: 1 });
      return { ok: true, mode: 'unlock', cost: uCost, newKiraLevel: 1, shardsLeft: curShards - uCost };
    }
    if (!owned(st, cardId)) return { ok: false, message: 'まだ もっていないよ' };
    var curKira = kiraOf(st, cardId);
    if (curKira >= MAX_KIRA) return { ok: false, message: 'もう キラLv5 マックスだよ！' };
    var lCost = shardLbCost(card.rarity);
    if (curShards < lCost) return { ok: false, message: 'かけらが あと ' + (lCost - curShards) + 'こ たりないよ' };
    var nextCol2 = Object.assign({}, st.collection);
    var prev = nextCol2[cardId] || { owned: true, kira_level: 1, count: 1 };
    nextCol2[cardId] = Object.assign({}, prev, { owned: true, kira_level: curKira + 1, count: num(prev.count, 1) + 1 });
    BCB.Save.save(Object.assign({}, st, { cross_shards: curShards - lCost, collection: nextCol2 }));
    notifyMetaEvent('kira_up', { cardId: cardId, newKiraLevel: curKira + 1 });
    return { ok: true, mode: 'limit_break', cost: lCost, newKiraLevel: curKira + 1, shardsLeft: curShards - lCost };
  }

  function renderZukanScreen(container, onBack) {
    var root = mountScreen(container, 'bm-zukan');
    function leave() { root.remove(); if (typeof onBack === 'function') onBack(); }
    if (!ready()) { emptyNotice(root, leave); return { destroy: function () { root.remove(); }, refresh: function () {} }; }

    var tab = 'cards';
    var fState = {
      tribe: 'all',
      element: 'all',
      rarity: 'all',
      own: 'all',           // 'all' | 'owned' | 'missing'
      query: '',
      sort: 'owned_first',  // 初期表示は「もってるじゅん」優先（P1-11）
      dir: 1,
      detailsOpen: false
    };
    var shownLimit = ZUKAN_PAGE_SIZE;
    var activeFiltered = [];
    var activeGridEl = null;
    var activeMoreWrap = null;
    var searchTimer = 0;

    // ヘッダ右側: ⭐スター & 🔷かけら
    var starPill = h('div', { class: 'bm-starbox' });
    var shardPill = h('div', { class: 'bm-shardbox' });
    var wallet = h('div', { class: 'bm-wallet' }, starPill, shardPill);

    // 進捗バー & マイルストーン報酬ボタン
    var progFill = h('div', { class: 'bm-prog-fill' });
    var progText = h('span', { class: 'bm-prog-text' });
    var progBar = h('div', { class: 'bm-prog' },
      h('div', { class: 'bm-prog-track' }, progFill),
      progText);
    var milestoneBadge = h('span', { class: 'bm-badge-dot', 'aria-hidden': 'true' });
    var milestoneBtn = h('button', {
      class: 'bm-btn is-reward',
      onclick: function () { sfx('tap'); openMilestonesModal(); }
    }, h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: '🎁' }), h('span', { text: 'ずかん ごほうび' }), milestoneBadge);

    // 大タブ（カード / きょだいボス）
    var tabs = h('div', { class: 'bm-tabs', role: 'tablist' });
    var tabBtns = {};
    [['cards', '🃏', 'カード'], ['bosses', '👹', 'ボスずかん']].forEach(function (t) {
      tabBtns[t[0]] = h('button', {
        class: 'bm-tab',
        role: 'tab',
        onclick: function () {
          tab = t[0];
          shownLimit = ZUKAN_PAGE_SIZE;
          sfx('tap');
          body.scrollTop = 0;
          draw();
        }
      });
      tabBtns[t[0]].dataset.label = t[1] + ' ' + t[2];
      tabs.appendChild(tabBtns[t[0]]);
    });
    var topBar = h('div', { class: 'bm-ztop' }, tabs, progBar, milestoneBtn);

    // P2-12: コンパクトな常設フィルタ（検索＋所持3択＋詳細開閉＋先頭👑BOSSレアチップ）
    var filterWrap = h('div', { class: 'bm-zfilters' });
    var topCtrlRow = h('div', { class: 'bm-zctrl' });

    var searchInput = h('input', {
      type: 'search',
      class: 'bm-search-input',
      placeholder: 'なまえで さがす（ひらがなOK）',
      'aria-label': 'カードの なまえを さがす',
      enterkeyhint: 'search',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'none'
    });
    var clearSearchBtn = h('button', {
      class: 'bm-search-clear',
      'aria-label': 'けんさくを けす',
      text: '✕',
      onclick: function () {
        searchInput.value = '';
        fState.query = '';
        clearSearchBtn.hidden = true;
        shownLimit = ZUKAN_PAGE_SIZE;
        sfx('tap');
        body.scrollTop = 0;
        drawBodyOnly();
      }
    });
    clearSearchBtn.hidden = true;
    searchInput.addEventListener('input', function () {
      clearSearchBtn.hidden = !searchInput.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        searchTimer = 0;
        fState.query = normSearch(searchInput.value);
        shownLimit = ZUKAN_PAGE_SIZE;
        body.scrollTop = 0;
        drawBodyOnly();
      }, 110);
    });
    var searchBox = h('div', { class: 'bm-search-box' },
      h('span', { class: 'bm-search-ico', 'aria-hidden': 'true', text: '🔍' }),
      searchInput,
      clearSearchBtn);

    var ownGroup = h('div', { class: 'bm-seg', role: 'group', 'aria-label': 'もってる か まだか' });
    var detailToggleBtn = h('button', {
      class: 'bm-btn is-filter-toggle',
      'aria-expanded': 'false',
      onclick: function () {
        fState.detailsOpen = !fState.detailsOpen;
        sfx('tap');
        drawFilterBars();
      }
    });

    // クイックレアリティレール（先頭に 👑 BOSS チップ＋右端フェードヒント）
    var rarityRail = h('div', { class: 'bm-rail bm-rare-rail is-fade-right', role: 'group', 'aria-label': 'レアど で しぼりこみ' });
    var resultMeta = h('div', { class: 'bm-zmeta' });

    // 折りたたみ詳細フィルタ（しゅぞく・ぞくせい・ならびかえ）
    var detailDrawer = h('div', { class: 'bm-zdrawer', hidden: true });
    var tribeRail = h('div', { class: 'bm-rail bm-tribe-rail is-fade-right', role: 'tablist', 'aria-label': 'しゅぞく で しぼりこみ' });
    var elemRail = h('div', { class: 'bm-rail bm-sub-rail is-fade-right', role: 'group', 'aria-label': 'ぞくせい で しぼりこみ' });
    var sortRail = h('div', { class: 'bm-rail bm-sort-rail is-fade-right', role: 'group', 'aria-label': 'ならびかえ' });
    append(detailDrawer, [tribeRail, elemRail, sortRail]);

    append(topCtrlRow, [searchBox, ownGroup, detailToggleBtn]);
    append(filterWrap, [topCtrlRow, h('div', { class: 'bm-zquick-row' }, rarityRail, resultMeta), detailDrawer]);

    var body = h('div', { class: 'bm-scroll' });
    append(root, [screenHeader('ずかん', leave, wallet), topBar, filterWrap, body]);

    function detailFilterCount() {
      var n = 0;
      if (fState.tribe !== 'all') n++;
      if (fState.element !== 'all') n++;
      if (fState.sort !== 'owned_first' || fState.dir !== 1) n++;
      return n;
    }

    function hasActiveFilters() {
      return fState.tribe !== 'all' || fState.element !== 'all' || fState.rarity !== 'all' ||
        fState.own !== 'all' || fState.query !== '' || fState.sort !== 'owned_first' || fState.dir !== 1;
    }

    function resetFilters() {
      fState.tribe = 'all';
      fState.element = 'all';
      fState.rarity = 'all';
      fState.own = 'all';
      fState.query = '';
      fState.sort = 'owned_first';
      fState.dir = 1;
      shownLimit = ZUKAN_PAGE_SIZE;
      searchInput.value = '';
      clearSearchBtn.hidden = true;
      body.scrollTop = 0;
      sfx('tap');
      drawFilterBars();
      drawBodyOnly();
    }

    function filterAndSortCards(st) {
      var list = allCards();
      var q = fState.query;
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (fState.tribe !== 'all' && c.tribe !== fState.tribe) continue;
        if (fState.element !== 'all' && c.element !== fState.element) continue;
        if (fState.rarity !== 'all' && c.rarity !== fState.rarity) continue;
        if (fState.own !== 'all') {
          var isOwn = owned(st, c.id);
          if (fState.own === 'owned' && !isOwn) continue;
          if (fState.own === 'missing' && isOwn) continue;
        }
        if (q) {
          var hay = searchIndex[c.id] || normSearch(c.name);
          if (hay.indexOf(q) < 0) continue;
        }
        out.push(c);
      }
      var s = fState.sort, d = fState.dir;
      out.sort(function (a, b) {
        var diff = 0;
        if (s === 'owned_first') {
          var oa = owned(st, a.id) ? 0 : 1;
          var ob = owned(st, b.id) ? 0 : 1;
          if (oa !== ob) return oa - ob;
          // 所持済みの中ではボスカード・高レアが見つけやすく、同格なら番号順
          diff = (isBossCard(b) ? 1 : 0) - (isBossCard(a) ? 1 : 0) || (cardNumberInt(a) - cardNumberInt(b));
        } else if (s === 'number') {
          diff = cardNumberInt(a) - cardNumberInt(b);
        } else if (s === 'power') {
          diff = (b.power - a.power) || (cardNumberInt(a) - cardNumberInt(b));
        } else if (s === 'cost') {
          var ca = isFusion(a) ? (a.fusion_cost || 4) : a.cost;
          var cb = isFusion(b) ? (b.fusion_cost || 4) : b.cost;
          diff = (ca - cb) || (b.power - a.power);
        } else if (s === 'rarity') {
          diff = (rarityRank(b.rarity) - rarityRank(a.rarity)) || (b.power - a.power);
        }
        return diff * d;
      });
      return out;
    }

    function drawFilterBars() {
      var st = readState();
      var cards = allCards();
      var rareLeft = rarityRail.scrollLeft;
      var trLeft = tribeRail.scrollLeft;
      var elLeft = elemRail.scrollLeft;
      var sortLeft = sortRail.scrollLeft;

      // 所持3択
      ownGroup.innerHTML = '';
      [['all', 'ぜんぶ'], ['owned', 'もってる'], ['missing', 'まだ']].forEach(function (item) {
        ownGroup.appendChild(h('button', {
          class: 'bm-seg-btn',
          'aria-pressed': String(fState.own === item[0]),
          'data-own': item[0],
          onclick: function () {
            fState.own = item[0];
            shownLimit = ZUKAN_PAGE_SIZE;
            body.scrollTop = 0;
            sfx('tap');
            drawFilterBars();
            drawBodyOnly();
          },
          text: item[1]
        }));
      });

      // 詳細フィルタ開閉ボタン
      var dCnt = detailFilterCount();
      detailToggleBtn.setAttribute('aria-expanded', String(fState.detailsOpen));
      detailToggleBtn.classList.toggle('is-open', fState.detailsOpen);
      detailToggleBtn.classList.toggle('is-active', dCnt > 0);
      detailToggleBtn.innerHTML = '';
      append(detailToggleBtn, [
        h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: '🔧' }),
        h('span', { text: fState.detailsOpen ? 'とじる' : 'くわしく' }),
        dCnt > 0 ? h('span', { class: 'bm-mini-badge', text: String(dCnt) }) : null
      ]);

      // レアリティチップ（先頭に 👑 BOSS を配置！）
      rarityRail.innerHTML = '';
      var rFrag = document.createDocumentFragment();
      var bossCountAll = bossCardsList().length;
      var bossCountOwn = bossCardsList().filter(function (c) { return owned(st, c.id); }).length;
      var rareOrder = ['BOSS', 'all', 'LR', 'UR', 'SSR', 'SR', 'R', 'N'];
      var availR = availableRarities();
      rareOrder.forEach(function (rid) {
        if (rid !== 'all' && availR.indexOf(rid) < 0) return;
        var isBossChip = rid === 'BOSS';
        var isAll = rid === 'all';
        var col = isAll ? '#8496ee' : (RARITY_COLOR[rid] || '#8496ee');
        var label = isBossChip ? ('👑 BOSS ' + bossCountOwn + '/' + bossCountAll) : isAll ? 'ぜんぶ' : rid;
        rFrag.appendChild(h('button', {
          class: 'bm-fchip is-rare' + (isBossChip ? ' is-boss-chip' : ''),
          'aria-pressed': String(fState.rarity === rid),
          style: '--c:' + col,
          'data-rarity-filter': rid,
          onclick: function () {
            fState.rarity = (fState.rarity === rid && rid !== 'all') ? 'all' : rid;
            shownLimit = ZUKAN_PAGE_SIZE;
            body.scrollTop = 0;
            sfx('tap');
            drawFilterBars();
            drawBodyOnly();
          },
          text: label
        }));
      });
      rarityRail.appendChild(rFrag);

      // 折りたたみ詳細フィルタの中身（開いている時だけ構築）
      detailDrawer.hidden = !fState.detailsOpen;
      if (fState.detailsOpen) {
        var counts = { all: { own: 0, total: cards.length } };
        cards.forEach(function (c) {
          if (!counts[c.tribe]) counts[c.tribe] = { own: 0, total: 0 };
          counts[c.tribe].total++;
          if (owned(st, c.id)) {
            counts.all.own++;
            counts[c.tribe].own++;
          }
        });

        tribeRail.innerHTML = '';
        var tFrag = document.createDocumentFragment();
        tFrag.appendChild(h('span', { class: 'bm-rail-label', text: 'しゅぞく' }));
        ['all'].concat(availableTribes()).forEach(function (tid) {
          var isAll = tid === 'all';
          var t = isAll ? { icon: '📚', short: 'ぜんぶ' } : tribeInfo(tid);
          var cnt = counts[tid] || { own: 0, total: 0 };
          tFrag.appendChild(h('button', {
            class: 'bm-fchip is-tribe',
            role: 'tab',
            'aria-selected': String(fState.tribe === tid),
            'data-tribe': tid,
            onclick: function () {
              fState.tribe = tid;
              shownLimit = ZUKAN_PAGE_SIZE;
              body.scrollTop = 0;
              sfx('tap');
              drawFilterBars();
              drawBodyOnly();
            }
          },
            h('span', { class: 'bm-fchip-ico', 'aria-hidden': 'true', text: t.icon }),
            h('span', { text: t.short }),
            h('small', { text: cnt.own + '/' + cnt.total })));
        });
        tribeRail.appendChild(tFrag);

        elemRail.innerHTML = '';
        var eFrag = document.createDocumentFragment();
        eFrag.appendChild(h('span', { class: 'bm-rail-label', text: 'ぞくせい' }));
        ['all'].concat(availableElements()).forEach(function (eid) {
          var isAll = eid === 'all';
          var el = isAll ? { icon: '✨', name: 'ぜんぶ', color: '#8496ee' } : elementInfo(eid);
          eFrag.appendChild(h('button', {
            class: 'bm-fchip is-elem',
            'aria-pressed': String(fState.element === eid),
            style: '--c:' + el.color,
            'data-element': eid,
            onclick: function () {
              fState.element = eid;
              shownLimit = ZUKAN_PAGE_SIZE;
              body.scrollTop = 0;
              sfx('tap');
              drawFilterBars();
              drawBodyOnly();
            },
            text: isAll ? 'ぜんぶ' : el.icon + ' ' + el.name
          }));
        });
        elemRail.appendChild(eFrag);

        sortRail.innerHTML = '';
        var sFrag = document.createDocumentFragment();
        sFrag.appendChild(h('span', { class: 'bm-rail-label', text: 'ならびかえ' }));
        [
          ['owned_first', 'もってるじゅん'],
          ['number', 'ばんごう'],
          ['power', 'パワー'],
          ['cost', 'コスト'],
          ['rarity', 'レア']
        ].forEach(function (item) {
          var on = fState.sort === item[0];
          var arrow = on && item[0] !== 'owned_first' ? (fState.dir === 1 ? ' ▼' : ' ▲') : '';
          sFrag.appendChild(h('button', {
            class: 'bm-fchip is-sort',
            'aria-pressed': String(on),
            'data-sort': item[0],
            onclick: function () {
              if (fState.sort === item[0] && item[0] !== 'owned_first') fState.dir = -fState.dir;
              else { fState.sort = item[0]; fState.dir = 1; }
              shownLimit = ZUKAN_PAGE_SIZE;
              body.scrollTop = 0;
              sfx('tap');
              drawFilterBars();
              drawBodyOnly();
            },
            text: item[1] + arrow
          }));
        });
        if (hasActiveFilters()) {
          sFrag.appendChild(button('リセット', 'is-reset-chip', resetFilters, '↺'));
        }
        sortRail.appendChild(sFrag);
      }

      rarityRail.scrollLeft = rareLeft;
      tribeRail.scrollLeft = trLeft;
      elemRail.scrollLeft = elLeft;
      sortRail.scrollLeft = sortLeft;
    }

    // 1枚分の図鑑カードタイル生成（番号はカード外の下部ラベルへ配置：P1-12）
    function makeZukanTile(c, st, favId) {
      var has = owned(st, c.id);
      var kira = has ? kiraOf(st, c.id) : 0;
      var boss = isBossCard(c);
      var isFav = favId === c.id;
      var numText = '#' + (c.number || '---');
      return h('button', {
        class: 'bm-zcard' + (has ? '' : ' is-missing') + (boss ? ' is-boss-tile' : ''),
        'data-id': c.id,
        'aria-label': has
          ? (numText + ' ' + c.name + (boss ? ' ボスカード' : '') + ' キラレベル ' + kira)
          : (numText + ' まだ もっていない カード。 ' + hintOf(c)),
        onclick: function () { sfx('tap'); openCard(c); }
      },
        h('div', { class: 'bm-zcard-art' },
          has ? cardBox(c, st, 'md', { lazy: true, compact: true }) : silhouette(c, { lazy: true }),
          has && kira > 1 ? h('span', { class: 'bm-zkira' + (kira >= MAX_KIRA ? ' is-max' : ''), text: kiraBadgeText(kira) }) : null,
          isFav ? h('span', { class: 'bm-zfav', 'aria-label': 'ホームに かざりちゅう', text: '⭐' }) : null),
        h('span', { class: 'bm-zfoot' },
          h('span', { class: 'bm-znum-out', text: numText }),
          boss ? h('span', { class: 'bm-zboss-pill', text: '👑BOSS' }) : null,
          has ? h('span', { class: 'bm-zmini-name', text: c.name }) : h('span', { class: 'bm-zmini-name is-miss', text: '？？？' })));
    }

    function updateMoreButton(st, favId) {
      if (!activeMoreWrap) return;
      activeMoreWrap.innerHTML = '';
      var rem = activeFiltered.length - shownLimit;
      if (rem <= 0) return;
      var nextBatch = Math.min(ZUKAN_PAGE_SIZE, rem);
      activeMoreWrap.appendChild(button(
        'つぎの ' + nextBatch + 'まいを みる（あと ' + rem + 'まい）',
        'is-primary is-more-btn',
        function () {
          sfx('tap');
          var prevEnd = shownLimit;
          shownLimit = Math.min(activeFiltered.length, shownLimit + ZUKAN_PAGE_SIZE);
          if (activeGridEl) {
            var frag = document.createDocumentFragment();
            var stNow = readState();
            var favNow = favoriteCardIdOf(stNow);
            for (var i = prevEnd; i < shownLimit; i++) {
              frag.appendChild(makeZukanTile(activeFiltered[i], stNow, favNow));
            }
            activeGridEl.appendChild(frag);
          }
          updateMoreButton(readState(), favoriteCardIdOf(readState()));
          updateResultMeta();
        },
        '📖'
      ));
    }

    function updateResultMeta() {
      var total = allCards().length;
      var showing = Math.min(shownLimit, activeFiltered.length);
      resultMeta.innerHTML = '';
      resultMeta.appendChild(h('span', {
        class: 'bm-zmeta-cnt',
        text: showing + ' / ' + activeFiltered.length + ' まい（ぜん' + total + '）'
      }));
      if (hasActiveFilters()) {
        resultMeta.appendChild(button('リセット', 'is-reset-chip', resetFilters, '↺'));
      }
    }

    function drawBodyOnly() {
      var st = readState();
      var favId = favoriteCardIdOf(st);
      body.innerHTML = '';
      activeGridEl = null;
      activeMoreWrap = null;

      if (tab === 'cards') {
        activeFiltered = filterAndSortCards(st);
        updateResultMeta();
        if (!activeFiltered.length) {
          body.appendChild(h('div', { class: 'bm-empty-filter' },
            h('p', { text: 'あてはまる カードが なかったよ！' }),
            button('しぼりこみを リセット', 'is-primary', resetFilters, '↺')));
          return;
        }
        var grid = h('div', { class: 'bm-zgrid' });
        var frag = document.createDocumentFragment();
        var end = Math.min(shownLimit, activeFiltered.length);
        for (var i = 0; i < end; i++) {
          frag.appendChild(makeZukanTile(activeFiltered[i], st, favId));
        }
        grid.appendChild(frag);
        activeGridEl = grid;
        activeMoreWrap = h('div', { class: 'bm-more-wrap' });
        append(body, [grid, activeMoreWrap]);
        updateMoreButton(st, favId);
      } else {
        // ボス図鑑（全10体）：所持バッジ＋難易度＆ボスカード進捗＋ワンタップ詳細導線
        var bosses = allBosses();
        var ownedBossCardCnt = bosses.filter(function (b) {
          var bc = bossCardForBossId(b.id);
          return bc && owned(st, bc.id);
        }).length;
        var beatCnt = bosses.filter(function (b) { return (st.boss_defeated && st.boss_defeated[b.id] || {}).cleared; }).length;
        var summaryBar = h('div', { class: 'bm-boss-summary' },
          h('span', { class: 'bm-bsum-badge', text: '🏆 たおした ボス ' + beatCnt + ' / ' + bosses.length + ' たい' }),
          h('span', { class: 'bm-bsum-badge', text: '👑 もってる ボスカード ' + ownedBossCardCnt + ' / ' + bosses.length + ' まい' }),
          h('span', { class: 'bm-bsum-tip', text: 'ボスを たおすか かけら2000こで じぶんの デッキに いれられるよ！' }));

        var bgrid = h('div', { class: 'bm-bgrid' });
        var bfrag = document.createDocumentFragment();
        bosses.forEach(function (b) {
          var rec = (st.boss_defeated && st.boss_defeated[b.id]) || {};
          var el = elementInfo(b.element);
          var weaks = (b.weak_elements || []).map(function (w) { return elementInfo(w).icon; }).join('');
          var bc = bossCardForBossId(b.id);
          var hasCard = !!(bc && owned(st, bc.id));
          var bcKira = hasCard ? kiraOf(st, bc.id) : 0;

          var badgeRow = h('div', { class: 'bm-boss-badges' },
            h('span', { class: 'bm-diff-badge' + (hasCard ? ' is-clear' : ''), text: '🙂 ボスカード' + (hasCard ? '✓' : '') }),
            b.hard ? h('span', { class: 'bm-diff-badge' + (rec.hard_cleared ? ' is-clear-hard' : ''), text: '🔥かくせい+1' + (rec.hard_cleared ? '✓' : '') }) : null,
            b.extreme ? h('span', { class: 'bm-diff-badge' + (rec.extreme_cleared ? ' is-clear-ex' : ''), text: '💀きわみしょうごう' + (rec.extreme_cleared ? '✓' : '') }) : null);

          bfrag.appendChild(h('button', {
            class: 'bm-boss' + (rec.cleared ? ' is-defeated' : '') + (hasCard ? ' is-card-owned' : ''),
            'data-id': b.id,
            onclick: function () { sfx('tap'); openBoss(b); }
          },
            artImage('bosses', b.id, '', { lazy: true }),
            h('div', { class: 'bm-boss-top' },
              h('span', {
                class: 'bm-boss-card-pill ' + (hasCard ? 'is-owned' : 'is-locked'),
                text: hasCard ? ('👑 カードあり Lv' + bcKira) : '🔒 カードなし'
              }),
              h('span', { class: 'bm-boss-el', style: 'background:' + el.color, text: el.icon + ' ' + el.name }),
              weaks ? h('span', { class: 'bm-boss-weak', text: 'じゃくてん:' + weaks }) : null),
            h('div', { class: 'bm-boss-foot' },
              h('div', { class: 'bm-boss-name-row' },
                h('span', { class: 'bm-boss-num', text: b.number || b.id }),
                h('span', { class: 'bm-boss-name', text: b.name })),
              badgeRow,
              h('span', {
                class: 'bm-boss-sub' + (hasCard ? ' is-ready' : rec.cleared ? ' is-clear' : ''),
                text: hasCard
                  ? '⚡ タップで カードみる・デッキに いれる！'
                  : (rec.cleared ? '🏆 ' + (rec.clear_count || 1) + 'かい たおした！' : '⚔️ たおして ボスカードを ゲットしよう！')
              }))));
        });
        bgrid.appendChild(bfrag);
        append(body, [summaryBar, bgrid]);
      }
    }

    function draw() {
      var st = readState(), cards = allCards(), bosses = allBosses();
      var have = cards.filter(function (c) { return owned(st, c.id); }).length;
      var beat = bosses.filter(function (b) { return (st.boss_defeated && st.boss_defeated[b.id] || {}).cleared; }).length;
      var pct = cards.length ? Math.round((have / cards.length) * 100) : 0;

      starPill.textContent = '⭐ ' + starsOf(st);
      starPill.setAttribute('aria-label', 'クロススター ' + starsOf(st) + 'こ');
      starPill.classList.toggle('is-ready', starsOf(st) >= STAR_COST && have < cards.length);

      shardPill.textContent = '🔷 ' + shardsOf(st);
      shardPill.setAttribute('aria-label', 'クロスのかけら ' + shardsOf(st) + 'こ');

      progFill.style.transform = 'scaleX(' + (Math.max(0, Math.min(100, pct)) / 100).toFixed(4) + ')';
      progText.textContent = 'ずかん ' + have + ' / ' + cards.length + ' まい（' + pct + '%）';

      var dexClaimable = 0;
      if (BCB.Meta && typeof BCB.Meta.getMissionSummary === 'function') {
        try {
          var sum = BCB.Meta.getMissionSummary();
          dexClaimable = num(sum && sum.dexClaimableCount, 0);
        } catch (e) { dexClaimable = 0; }
      }
      milestoneBadge.textContent = dexClaimable > 0 ? String(dexClaimable) : '';
      milestoneBadge.hidden = dexClaimable <= 0;
      milestoneBtn.classList.toggle('is-has-claim', dexClaimable > 0);

      tabBtns.cards.textContent = tabBtns.cards.dataset.label + ' ' + have + '/' + cards.length;
      tabBtns.bosses.textContent = tabBtns.bosses.dataset.label + '（たおした ' + beat + '/' + bosses.length + '）';
      Object.keys(tabBtns).forEach(function (k) { tabBtns[k].setAttribute('aria-selected', String(k === tab)); });

      filterWrap.hidden = tab !== 'cards';
      if (tab === 'cards') drawFilterBars();
      drawBodyOnly();
    }

    /* ---------- 図鑑マイルストーン報酬モーダル（v3新マイルストーン4種対応） ---------- */
    function openMilestonesModal() {
      openModal({
        label: 'ずかん ごほうび',
        cls: 'is-milestones',
        build: function (panel) {
          var headerRow = h('div', { class: 'bm-ms-head' });
          var listHost = h('div', { class: 'bm-ms-list' });
          append(panel, [h('h2', { text: '🎁 ずかん ごほうび（ぜん316まい＆ボス）' }), headerRow, listHost]);

          function renderList() {
            headerRow.innerHTML = '';
            listHost.innerHTML = '';
            var items = [];
            var claimable = 0;
            if (BCB.Meta && typeof BCB.Meta.getMissionSummary === 'function') {
              var sum = BCB.Meta.getMissionSummary();
              items = (sum && sum.dexMilestones) || [];
              claimable = num(sum && sum.dexClaimableCount, 0);
            } else {
              var st = readState(), have = allCards().filter(function (c) { return owned(st, c.id); }).length;
              [15, 50, 100, 200, 306, 316].forEach(function (t) {
                items.push({ id: 'fb_' + t, name: 'ずかん ' + t + 'まい たっせい！', icon: '📘', progress: Math.min(t, have), target: t, completed: have >= t, claimed: false, claimable: false, reward: { jewels: t * 10 } });
              });
            }

            var claimBtn = button(
              claimable > 0 ? ('まとめて うけとる！（' + claimable + 'けん）') : 'うけとれる ごほうびは ないよ',
              claimable > 0 ? 'is-primary' : '',
              function () {
                if (!BCB.Meta || typeof BCB.Meta.claimAllMissions !== 'function') return;
                var res = BCB.Meta.claimAllMissions();
                if (res && res.claimedCount > 0) {
                  sfx('reward');
                  vibrate(60);
                  var rw = formatRewardText(res.totalRewards);
                  toast(root, '🎉 ごほうび ' + res.claimedCount + 'けん ゲット！ ' + rw);
                  draw();
                  renderList();
                }
              },
              '🎁'
            );
            claimBtn.disabled = claimable <= 0;
            headerRow.appendChild(claimBtn);

            var ordered = items.slice().sort(function (a, b) {
              var wa = a.claimable ? 0 : (!a.claimed ? 1 : 2);
              var wb = b.claimable ? 0 : (!b.claimed ? 1 : 2);
              if (wa !== wb) return wa - wb;
              var ba = (a.type === 'boss_cards' || a.id === 'dex_total_316') ? 0 : 1;
              var bb = (b.type === 'boss_cards' || b.id === 'dex_total_316') ? 0 : 1;
              return ba - bb;
            });

            var frag = document.createDocumentFragment();
            ordered.forEach(function (m) {
              var pct = m.target > 0 ? Math.min(100, Math.round((m.progress / m.target) * 100)) : 0;
              var isV3Special = m.type === 'boss_cards' || m.id === 'dex_total_316';
              var stateText = m.claimed ? '✅ うけとりずみ' : m.claimable ? '✨ うけとれる！' : (m.progress + ' / ' + m.target);
              var titleLabel = m.titleId && BCB.Meta && BCB.Meta.getTitleName ? (' ＋ しょうごう「' + BCB.Meta.getTitleName(m.titleId) + '」') : '';
              frag.appendChild(h('div', {
                class: 'bm-ms-item' + (m.claimable ? ' is-claimable' : m.claimed ? ' is-claimed' : '') + (isV3Special ? ' is-boss-ms' : '')
              },
                h('span', { class: 'bm-ms-ico', 'aria-hidden': 'true', text: m.icon || '📘' }),
                h('div', { class: 'bm-ms-body' },
                  h('div', { class: 'bm-ms-title' },
                    h('span', { class: 'bm-ms-name-wrap' },
                      isV3Special ? h('span', { class: 'bm-v3-pill', text: '👑 NEW' }) : null,
                      h('b', { text: m.name })),
                    h('span', { class: 'bm-ms-state', text: stateText })),
                  h('div', { class: 'bm-ms-bar' }, h('div', { class: 'bm-ms-bar-fill', style: 'width:' + pct + '%' })),
                  h('p', { class: 'bm-ms-reward', text: 'ごほうび：' + formatRewardText(m.reward) + titleLabel }))));
            });
            listHost.appendChild(frag);
          }
          renderList();
        }
      });
    }

    function chip(icon, text, color) {
      return h('span', { class: 'bm-chip', style: color ? '--c:' + color : null },
        icon ? h('span', { 'aria-hidden': 'true', text: icon }) : null,
        text);
    }

    function buildFavoriteToggleBtn(c) {
      var btn = h('button', {
        class: 'bm-btn is-fav-btn',
        onclick: function () {
          var nowFav = toggleFavoriteCard(c, root);
          syncFav(nowFav);
          draw();
        }
      });
      function syncFav(isOn) {
        btn.setAttribute('aria-pressed', String(isOn));
        btn.classList.toggle('is-on', isOn);
        btn.textContent = isOn ? '⭐ ホームに かざってるよ！' : '☆ ホームに かざる';
      }
      syncFav(favoriteCardIdOf(readState()) === c.id);
      return btn;
    }

    function launchBossChallenge(bossId, closeModalFn) {
      sfx('select');
      if (closeModalFn) closeModalFn();
      root.remove();
      if (BCB.UI && typeof BCB.UI.showSetup === 'function') {
        BCB.UI.showSetup('coop', { bossId: bossId });
        return;
      }
      window.dispatchEvent(new CustomEvent('bcb:challenge-boss', { detail: { bossId: bossId } }));
      if (typeof onBack === 'function') onBack();
    }

    function openCard(c) {
      var st = readState(), has = owned(st, c.id);
      openModal({
        label: has ? c.name : 'まだ もっていない カード',
        cls: 'is-detail' + (isBossCard(c) ? ' is-boss-card-modal' : ''),
        build: function (panel, close) {
          if (!has) { buildSecret(panel, close, c, st); return; }
          buildOwnedDetail(panel, close, c);
        }
      });
    }

    function buildOwnedDetail(panel, close, c) {
      var st = readState();
      var kira = kiraOf(st, c.id);
      var kBonus = kiraPowerBonus(kira, c);
      var effPower = c.power + kBonus;
      var boss = isBossCard(c);
      var el = elementInfo(c.element), tr = tribeInfo(c.tribe), sk = c.skill || {};

      var side = h('div', { class: 'bm-info' },
        h('div', { class: 'bm-detail-head' },
          h('span', { class: 'bm-detail-num', text: '#' + (c.number || '---') }),
          boss ? h('span', { class: 'bm-v3-pill', text: '👑 BOSSカード' }) : null,
          h('h2', { text: c.name })),
        h('div', { class: 'bm-chips' },
          chip(tr.icon, tr.name, tr.color),
          chip(el.icon, el.name, el.color),
          chip('', c.rarity + ' ' + (RARITY_NAME[c.rarity] || ''), RARITY_COLOR[c.rarity]),
          chip('', (boss ? 'かくせい ' : 'キラ ') + kiraText(kira, c), kira >= MAX_KIRA ? '#ff66cc' : '#ffd21f')),
        h('div', { class: 'bm-stats' },
          h('div', null,
            h('small', { text: kBonus > 0 ? ('パワー（+' + kBonus + '）') : 'パワー' }),
            h('b', { text: String(effPower) })),
          h('div', null,
            h('small', { text: 'つかう パワーたま' }),
            h('b', { text: '🔵 ' + (isFusion(c) ? (c.fusion_cost || 4) : c.cost) }))),
        (c.boss_cry || c.flavor_text) ? h('blockquote', { class: 'bm-serif' },
          h('small', { text: boss ? 'ボス しょうかん セリフ' : 'ひっさつ セリフ' }),
          h('p', { text: '「' + (c.boss_cry || c.flavor_text) + '」' })) : null,
        h('div', { class: 'bm-skill' },
          h('small', { text: 'スキル' }),
          h('b', { text: (sk.emoji ? sk.emoji + ' ' : '') + (sk.name || '') }),
          h('p', { text: sk.short_text || sk.description || '' })));

      // ボスカードの場合：弱点＋ワンタップ「⚡ デッキに いれる！」ボタン
      if (boss) {
        if (Array.isArray(c.weak_elements) && c.weak_elements.length) {
          side.appendChild(h('div', { class: 'bm-boss-weak-row' },
            h('small', { text: 'じゃくてん（あいてに このぞくせいが あると ようちゅうい）' }),
            h('div', { class: 'bm-chips' }, c.weak_elements.map(function (w) {
              var we = elementInfo(w); return chip(we.icon, we.name, we.color);
            }))));
        }
        var deckActBox = h('div', { class: 'bm-boss-deck-box' });
        function renderDeckActBtns() {
          deckActBox.innerHTML = '';
          append(deckActBox, [
            h('small', { text: '⚡ ワンタップで デッキに いれよう！（ボスは 2まいまで）' }),
            h('div', { class: 'bm-row is-left' },
              button('🔵 P1 デッキに いれる！', 'is-boss-cta', function () {
                quickAddBossToDeck('p1', c, root, renderDeckActBtns);
              }, '⚡'),
              button('🟠 P2 デッキに いれる！', 'is-boss-cta is-p2', function () {
                quickAddBossToDeck('p2', c, root, renderDeckActBtns);
              }, '⚡'))
          ]);
        }
        renderDeckActBtns();
        side.appendChild(deckActBox);
      }

      // 進化ライン表示
      if (c.evolution && (c.evolution.prev_id || c.evolution.next_id)) {
        var prevC = c.evolution.prev_id ? cardById(c.evolution.prev_id) : null;
        var nextC = c.evolution.next_id ? cardById(c.evolution.next_id) : null;
        var evoRow = h('div', { class: 'bm-evo-row' });
        if (prevC) {
          evoRow.appendChild(h('button', {
            class: 'bm-evo-link',
            onclick: function () { sfx('tap'); close(); openCard(prevC); },
            text: '◀ しんかまえ：' + (owned(st, prevC.id) ? prevC.name : '？？？')
          }));
        }
        if (nextC) {
          evoRow.appendChild(h('button', {
            class: 'bm-evo-link',
            onclick: function () { sfx('tap'); close(); openCard(nextC); },
            text: 'しんかさき：' + (owned(st, nextC.id) ? nextC.name : '？？？') + ' ▶'
          }));
        }
        side.appendChild(h('div', { class: 'bm-evo-box' }, h('small', { text: '⚡ ちょうしんか ライン' }), evoRow));
      }

      // キラ・ボス覚醒強化導線（クロスのかけら）
      var lbArea = h('div', { class: 'bm-lb-box' });
      if (kira >= MAX_KIRA) {
        lbArea.appendChild(h('p', {
          class: 'bm-lb-max',
          text: (boss ? '👑 ボス きわみ かくせい MAX！' : '👑 キラLv5 マックス！') + '（バトルパワー +' + kiraPowerBonus(MAX_KIRA, c) + '）'
        }));
      } else {
        var lbCost = shardLbCost(c.rarity);
        var curShards = shardsOf(st);
        var nextBonus = kiraPowerBonus(kira + 1, c);
        var canLb = curShards >= lbCost;
        function renderLbIdle() {
          lbArea.innerHTML = '';
          var b = button(
            '🔷 かけら ' + lbCost + 'こで ' + (boss ? 'かくせいLv' : 'キラLv') + (kira + 1) + ' に パワーアップ！',
            'is-primary',
            function () { sfx('tap'); renderLbConfirm(); },
            '✨'
          );
          b.disabled = !canLb;
          append(lbArea, [
            b,
            h('p', {
              class: 'bm-lb-note',
              text: 'パワー +' + kBonus + ' → +' + nextBonus + '（いま かけら ' + curShards + 'こ' + (canLb ? '' : ' ／ あと ' + (lbCost - curShards) + 'こ') + '）'
            })
          ]);
        }
        function renderLbConfirm() {
          lbArea.innerHTML = '';
          append(lbArea, [
            h('p', { class: 'bm-ask', text: '🔷 かけら ' + lbCost + 'こ つかって Lv' + (kira + 1) + ' に パワーアップ する？' }),
            h('div', { class: 'bm-row' },
              button('パワーアップ する！', 'is-primary', function () {
                var res = executeShardExchange(c.id, 'limit_break');
                if (!res.ok) { toast(root, res.message || 'パワーアップ できなかったよ'); renderLbIdle(); return; }
                sfx('kira_up', { level: res.newKiraLevel });
                vibrate(50);
                close();
                draw();
                toast(root, '✨ ' + c.name + ' が Lv' + res.newKiraLevel + ' になった！');
                openCard(c);
              }, '✨'),
              button('やめる', '', function () { sfx('tap'); renderLbIdle(); }))
          ]);
        }
        renderLbIdle();
      }
      side.appendChild(lbArea);

      // 合体レシピ（通常カードは関連合体をコンパクト表示）
      if (isFusion(c)) {
        var tribes = recipeOf(c);
        side.appendChild(h('div', { class: 'bm-recipe' },
          h('h3', { text: 'ごうたい レシピ' }),
          h('div', { class: 'bm-recipe-row' },
            chip(tribeInfo(tribes[0]).icon, tribeInfo(tribes[0]).name),
            h('b', { text: '＋' }),
            chip(tribeInfo(tribes[1]).icon, tribeInfo(tribes[1]).name)),
          h('p', { text: 'パワーたま ' + (c.fusion_cost || 4) + 'こで クロスごうたい！' })));
      } else {
        var related = fusionCards().filter(function (f) { return recipeOf(f).indexOf(c.tribe) >= 0; });
        if (related.length) {
          var relChips = h('div', { class: 'bm-rel-fusions' });
          related.forEach(function (f) {
            var partner = recipeOf(f).filter(function (t) { return t !== c.tribe; })[0] || c.tribe;
            var pt = tribeInfo(partner);
            var ownF = owned(st, f.id);
            relChips.appendChild(h('button', {
              class: 'bm-rel-fbtn' + (ownF ? ' is-own' : ''),
              onclick: function () { sfx('tap'); close(); openCard(f); },
              text: '＋' + pt.icon + ' ' + (ownF ? f.name : '？？？')
            }));
          });
          side.appendChild(h('div', { class: 'bm-recipe' },
            h('h3', { text: 'この しゅぞくで できる クロスごうたい（' + related.length + 'しゅ）' }),
            relChips));
        }
      }

      append(panel, [
        h('div', { class: 'bm-show' },
          tiltCard(cardBox(c, st, 'lg'), c.rarity, kira),
          h('p', { class: 'bm-tip', text: '👆 ゆびで なぞると キラキラ うごくよ！' }),
          buildFavoriteToggleBtn(c)),
        side
      ]);
    }

    function buildSecret(panel, close, c, st) {
      var boss = isBossCard(c);
      var bossData = boss ? bossDataForCard(c) : null;
      var curStars = starsOf(st);
      var curShards = shardsOf(st);
      var enoughStar = !boss && curStars >= STAR_COST;
      var uCost = shardUnlockCost(c.rarity);
      var enoughShard = curShards >= uCost;

      var area = h('div', { class: 'bm-exchange' });
      function askStar() {
        area.innerHTML = '';
        append(area, [
          h('p', { class: 'bm-ask', text: '⭐ ' + STAR_COST + 'こ つかって この カードと こうかん する？' }),
          h('div', { class: 'bm-row' },
            button('こうかん する！', 'is-primary', exchangeStar, '⭐'),
            button('やめる', '', function () { sfx('tap'); idle(); }))
        ]);
      }
      function askShard() {
        area.innerHTML = '';
        append(area, [
          h('p', { class: 'bm-ask', text: '🔷 かけら ' + uCost + 'こ つかって ' + (boss ? c.name : 'この カード') + ' を かいほう する？' }),
          h('div', { class: 'bm-row' },
            button('かいほう する！', 'is-primary', exchangeShard, '🔷'),
            button('やめる', '', function () { sfx('tap'); idle(); }))
        ]);
      }
      function idle() {
        area.innerHTML = '';
        var btns = [];
        if (boss && bossData) {
          btns.push(button('このボスに ちょうせん！（たおしてゲット！）', 'is-boss-cta', function () {
            launchBossChallenge(bossData.id, close);
          }, '⚔️'));
        }
        if (!boss) {
          var bStar = button('⭐ ' + STAR_COST + 'こで こうかん', 'is-primary', function () { sfx('tap'); askStar(); });
          bStar.disabled = !enoughStar;
          btns.push(bStar);
        }
        var bShard = button(
          enoughShard ? ('🔷 かけら ' + uCost + 'こで かいほう') : ('🔷 かけら ' + uCost + 'こ（あと ' + (uCost - curShards) + 'こ）'),
          'is-shard-btn',
          function () { sfx('tap'); askShard(); }
        );
        bShard.disabled = !enoughShard;
        btns.push(bShard);

        append(area, [
          h('div', { class: 'bm-exchange-btns' }, btns),
          h('p', { class: 'bm-ex-note', text: boss ? ('いま かけら：🔷 ' + curShards + 'こ（⭐こうかん は たいしょうがい）') : ('いま：⭐ ' + curStars + 'こ ／ 🔷 かけら ' + curShards + 'こ') }),
          h('p', { class: 'bm-ex-note', text: boss ? '① ふたりで ボスに かつ（100%ゲット！） ② ボスガチャ ③ かけら2000こ で ゲット！' : 'ガチャ・シャッフル・バトルの あとの パックでも でるよ！' })
        ]);
      }
      function exchangeStar() {
        var res = BCB.Save.exchangeCrossStar(c.id);
        if (!res.ok) { close(); draw(); return; }
        notifyMetaEvent('card_acquired', { cardId: c.id, rarity: c.rarity, kiraLevel: 1 });
        close();
        draw();
        sfx(c.rarity === 'LR' ? 'lr_blackout' : c.rarity === 'UR' ? 'rarity_ur' : 'rarity_ssr');
        toast(root, '🎉 ' + c.name + ' を ゲット！');
        openCard(c);
      }
      function exchangeShard() {
        var res = executeShardExchange(c.id, 'unlock');
        if (!res.ok) { toast(root, res.message || 'かいほう できなかったよ'); idle(); return; }
        close();
        draw();
        sfx(boss ? 'boss_first_get' : c.rarity === 'LR' ? 'lr_blackout' : c.rarity === 'UR' ? 'rarity_ur' : 'rarity_ssr');
        if (boss) callVfx('playBossGetCelebration', c.name, c.element);
        toast(root, '🎉 かけらで ' + c.name + ' を かいほう！');
        openCard(c);
      }
      idle();

      append(panel, [
        h('div', { class: 'bm-show' }, silhouette(c)),
        h('div', { class: 'bm-info' },
          h('div', { class: 'bm-detail-head' },
            h('span', { class: 'bm-detail-num', text: '#' + (c.number || '---') }),
            h('h2', { text: boss ? c.name : '？？？' })),
          h('div', { class: 'bm-chips' },
            chip('', c.rarity + ' ' + (RARITY_NAME[c.rarity] || ''), RARITY_COLOR[c.rarity]),
            chip(tribeInfo(c.tribe).icon, tribeInfo(c.tribe).name)),
          h('p', { class: 'bm-hint' }, h('small', { text: boss ? 'ゲットの しかた' : 'ヒント' }), hintOf(c)),
          area)
      ]);
    }

    /* ---------- ボス詳細モーダル大刷新（👹てきデータ ／ 👑カードみる 切替＋デッキ導線） ---------- */
    function openBoss(b, initialView) {
      var bc = bossCardForBossId(b.id);
      var st0 = readState();
      var hasCard0 = !!(bc && owned(st0, bc.id));
      var viewMode = initialView || (hasCard0 ? 'card' : 'enemy');
      var diff = 'normal';

      function specFor(d) {
        if (d === 'extreme' && b.extreme) return Object.assign({}, b, b.extreme);
        if (d === 'hard' && b.hard) return Object.assign({}, b, b.hard);
        return b;
      }

      openModal({
        label: b.name,
        cls: 'is-detail is-boss',
        build: function (panel, close) {
          var contentWrap = h('div', { class: 'bm-boss-modal-wrap' });
          panel.appendChild(contentWrap);

          function renderBossModal() {
            var st = readState();
            var rec = (st.boss_defeated && st.boss_defeated[b.id]) || {};
            var el = elementInfo(b.element);
            var hasCard = !!(bc && owned(st, bc.id));
            var bcKira = hasCard ? kiraOf(st, bc.id) : 0;
            if (!hasCard && viewMode === 'card') viewMode = 'enemy';

            contentWrap.innerHTML = '';

            // 上部：ボス名＆所持時は「👹 てきデータ ／ 👑 カードみる」トグル
            var topHeader = h('div', { class: 'bm-boss-mhead' },
              h('div', { class: 'bm-detail-head' },
                h('span', { class: 'bm-detail-num', text: b.number || b.id }),
                h('h2', { text: b.name }),
                h('span', {
                  class: 'bm-boss-card-pill ' + (hasCard ? 'is-owned' : 'is-locked'),
                  text: hasCard ? ('👑 カードあり Lv' + bcKira) : '🔒 カードなし'
                })));

            if (hasCard && bc) {
              var modeToggle = h('div', { class: 'bm-boss-view-toggle', role: 'tablist', 'aria-label': 'ひょうじ きりかえ' },
                h('button', {
                  class: 'bm-bv-btn',
                  role: 'tab',
                  'aria-selected': String(viewMode === 'card'),
                  onclick: function () { viewMode = 'card'; sfx('tap'); renderBossModal(); },
                  text: '👑 カードみる'
                }),
                h('button', {
                  class: 'bm-bv-btn',
                  role: 'tab',
                  'aria-selected': String(viewMode === 'enemy'),
                  onclick: function () { viewMode = 'enemy'; sfx('tap'); renderBossModal(); },
                  text: '👹 てきデータ'
                }));
              topHeader.appendChild(modeToggle);
            }
            contentWrap.appendChild(topHeader);

            var cols = h('div', { class: 'bm-boss-cols' });
            contentWrap.appendChild(cols);

            if (viewMode === 'card' && hasCard && bc) {
              // --- 👑 カードみる（実物3Dボスカード＋ホームに飾る＋ワンタップデッキ入替） ---
              var kBonus = kiraPowerBonus(bcKira, bc);
              var tr = tribeInfo(bc.tribe);
              var sk = bc.skill || {};

              var showCol = h('div', { class: 'bm-show is-card-view' },
                tiltCard(cardBox(bc, st, 'lg'), 'BOSS', bcKira),
                h('p', { class: 'bm-tip', text: '👆 ゆびで なぞると 3Dで ひかるよ！' }),
                buildFavoriteToggleBtn(bc));

              var deckBox = h('div', { class: 'bm-boss-deck-box' },
                h('small', { text: '⚡ ワンタップで デッキに いれよう！（ボスは 2まいまで）' }),
                h('div', { class: 'bm-row is-left' },
                  button('🔵 P1の デッキに いれる！', 'is-boss-cta', function () {
                    quickAddBossToDeck('p1', bc, root, renderBossModal);
                  }, '⚡'),
                  button('🟠 P2の デッキに いれる！', 'is-boss-cta is-p2', function () {
                    quickAddBossToDeck('p2', bc, root, renderBossModal);
                  }, '⚡')));

              // 覚醒レベルアップ枠
              var lbWrap = h('div', { class: 'bm-lb-box' });
              if (bcKira >= MAX_KIRA) {
                lbWrap.appendChild(h('p', { class: 'bm-lb-max', text: '👑 きわみ かくせい MAX！（パワー +' + kiraPowerBonus(MAX_KIRA, bc) + '）' }));
              } else {
                var lbCost = shardLbCost('BOSS');
                var curS = shardsOf(st);
                var okLb = curS >= lbCost;
                var lbBtn = button(
                  okLb ? ('🔷 かけら ' + lbCost + 'こで かくせいLv' + (bcKira + 1) + ' へ！') : ('🔷 かけら ' + lbCost + 'こ（あと ' + (lbCost - curS) + 'こ）'),
                  'is-primary',
                  function () {
                    var res = executeShardExchange(bc.id, 'limit_break');
                    if (!res.ok) { toast(root, res.message || 'パワーアップ できなかったよ'); return; }
                    sfx('kira_up', { level: res.newKiraLevel });
                    vibrate(50);
                    draw();
                    toast(root, '👑 ' + bc.name + ' が かくせいLv' + res.newKiraLevel + ' になった！');
                    renderBossModal();
                  },
                  '✨'
                );
                lbBtn.disabled = !okLb;
                append(lbWrap, [
                  lbBtn,
                  h('p', { class: 'bm-lb-note', text: 'つよい・げきむず の ボスを たおしても かくせいLvが あがるよ！' })
                ]);
              }

              var infoCol = h('div', { class: 'bm-info' },
                h('div', { class: 'bm-chips' },
                  chip('👑', 'BOSS ボスレジェンド', RARITY_COLOR.BOSS),
                  chip(tr.icon, tr.name, tr.color),
                  chip(el.icon, el.name, el.color),
                  chip('✨', 'かくせい ' + kiraText(bcKira, bc), '#ffd21f')),
                h('div', { class: 'bm-stats' },
                  h('div', null, h('small', { text: kBonus > 0 ? ('パワー（+' + kBonus + '）') : 'パワー' }), h('b', { text: String(bc.power + kBonus) })),
                  h('div', null, h('small', { text: 'パワーたま' }), h('b', { text: '🔵 ' + bc.cost }))),
                deckBox,
                bc.boss_cry ? h('blockquote', { class: 'bm-serif' }, h('small', { text: 'ボス しょうかん セリフ' }), h('p', { text: '「' + bc.boss_cry + '」' })) : null,
                h('div', { class: 'bm-skill' },
                  h('small', { text: 'せんよう スキル' }),
                  h('b', { text: (sk.emoji ? sk.emoji + ' ' : '') + (sk.name || '') }),
                  h('p', { text: sk.short_text || '' })),
                lbWrap);

              append(cols, [showCol, infoCol]);
              return;
            }

            // --- 👹 てきデータ（未所持時は挑戦＆かけら2000解放ボタンを大きく表示） ---
            var diffTabs = h('div', { class: 'bm-boss-dtabs', role: 'tablist' });
            var statsBox = h('div', { class: 'bm-stats' });
            var gimmickBox = h('div', { class: 'bm-gimmick-list' });
            var movesBox = h('ul', { class: 'bm-moves' });

            var diffs = [['normal', '🙂 ふつう', !!rec.cleared]];
            if (b.hard) diffs.push(['hard', '🔥 つよい', !!rec.hard_cleared]);
            if (b.extreme) diffs.push(['extreme', '💀 げきむず', !!rec.extreme_cleared]);

            function renderDiff() {
              var sp = specFor(diff);
              diffTabs.innerHTML = '';
              diffs.forEach(function (item) {
                diffTabs.appendChild(h('button', {
                  class: 'bm-boss-dtab' + (item[2] ? ' is-cleared' : ''),
                  role: 'tab',
                  'aria-selected': String(diff === item[0]),
                  onclick: function () { diff = item[0]; sfx('tap'); renderDiff(); },
                  text: item[1] + (item[2] ? ' 🏆' : '')
                }));
              });

              statsBox.innerHTML = '';
              append(statsBox, [
                h('div', null, h('small', { text: 'ボス HP' }), h('b', { text: '❤️ ' + sp.max_hp })),
                h('div', null, h('small', { text: 'おこり HP' }), h('b', { text: '💢 ' + (sp.enrage_hp_threshold || 0) })),
                h('div', null, h('small', { text: 'たおした かず' }), h('b', { text: '🏆 ' + (rec.clear_count || 0) }))
              ]);

              var pat = sp.pattern || b.pattern || [];
              var seenGimmicks = {};
              var gimmicks = [];
              pat.forEach(function (m) {
                if (m.special && !seenGimmicks[m.special] && BOSS_GIMMICKS[m.special]) {
                  seenGimmicks[m.special] = true;
                  gimmicks.push(BOSS_GIMMICKS[m.special]);
                }
              });
              gimmickBox.innerHTML = '';
              if (gimmicks.length) {
                gimmicks.forEach(function (gm) {
                  gimmickBox.appendChild(h('div', { class: 'bm-gimmick-card' },
                    h('b', { text: gm.icon + ' ' + gm.name }),
                    h('p', { text: gm.desc }),
                    h('small', { text: '💡 たいさく：' + gm.tip })));
                });
              }

              var turnOrder = [1, 2, 0];
              var sortedPat = pat.slice().sort(function (a, b2) {
                return turnOrder.indexOf(a.turn_mod) - turnOrder.indexOf(b2.turn_mod);
              });
              movesBox.innerHTML = '';
              sortedPat.forEach(function (m, idx) {
                var gm = m.special && BOSS_GIMMICKS[m.special];
                var turnLabel = m.turn_mod === 0 ? '3ターンめ（ひっさつ）' : (m.turn_mod || (idx + 1)) + 'ターンめ';
                movesBox.appendChild(h('li', { class: m.special === 'heavy_attack' ? 'is-heavy' : '' },
                  h('div', { class: 'bm-move-head' },
                    h('span', { class: 'bm-move-turn', text: turnLabel }),
                    h('b', { text: (gm ? gm.icon + ' ' : '') + m.name }),
                    h('span', { class: 'bm-move-pow', text: 'パワー ' + m.required_power + ' / 💥' + (m.damage_to_team || 1) })),
                  m.telegraph_text ? h('small', { class: 'bm-move-desc', text: m.telegraph_text }) : null));
              });
            }
            renderDiff();

            var clearBadges = h('div', { class: 'bm-chips' },
              chip(hasCard ? '👑' : '⚪', '🙂 ボスカード' + (hasCard ? ' ゲット' : ' まだ'), hasCard ? '#ffd21f' : '#4a5598'),
              b.hard ? chip(rec.hard_cleared ? '🔥' : '⚪', '🔥かくせい+1' + (rec.hard_cleared ? ' OK' : ' まだ'), rec.hard_cleared ? '#ff8a1f' : '#4a5598') : null,
              b.extreme ? chip(rec.extreme_cleared ? '💀' : '⚪', '💀きわみしょうごう' + (rec.extreme_cleared ? ' OK' : ' まだ'), rec.extreme_cleared ? '#ff2e63' : '#4a5598') : null);

            // 未所持時の入手アクション（挑戦＋かけら2000解放）
            var acquireBox = null;
            if (!hasCard && bc) {
              var uCost = shardUnlockCost('BOSS');
              var curSh = shardsOf(st);
              var canUnlock = curSh >= uCost;
              acquireBox = h('div', { class: 'bm-boss-acquire' });
              function renderAcquireIdle() {
                acquireBox.innerHTML = '';
                var shardBtn = button(
                  canUnlock ? ('かけら ' + uCost + 'こで かいほう') : ('かけら ' + uCost + 'こ（あと ' + (uCost - curSh) + 'こ）'),
                  'is-shard-btn',
                  function () { sfx('tap'); renderAcquireConfirm(); },
                  '🔷'
                );
                shardBtn.disabled = !canUnlock;
                append(acquireBox, [
                  button('このボスに ちょうせん！（たおしてゲット！）', 'is-boss-cta', function () {
                    launchBossChallenge(b.id, close);
                  }, '⚔️'),
                  shardBtn,
                  h('p', { class: 'bm-ex-note', text: 'いまの かけら：🔷 ' + curSh + 'こ ／ ボスガチャでも ゲット できるよ！' })
                ]);
              }
              function renderAcquireConfirm() {
                acquireBox.innerHTML = '';
                append(acquireBox, [
                  h('p', { class: 'bm-ask', text: '🔷 かけら ' + uCost + 'こ つかって「' + bc.name + '」を かいほう する？' }),
                  h('div', { class: 'bm-row' },
                    button('かいほう する！', 'is-primary', function () {
                      var res = executeShardExchange(bc.id, 'unlock');
                      if (!res.ok) { toast(root, res.message || 'かいほう できなかったよ'); renderAcquireIdle(); return; }
                      sfx('boss_first_get');
                      vibrate([40, 50, 80]);
                      callVfx('playBossGetCelebration', bc.name, bc.element);
                      draw();
                      toast(root, '👑 ボスカード「' + bc.name + '」を ゲットしたよ！');
                      viewMode = 'card';
                      renderBossModal();
                    }, '👑'),
                    button('やめる', '', function () { sfx('tap'); renderAcquireIdle(); }))
                ]);
              }
              renderAcquireIdle();
            }

            var exTitleId = 'title_boss_ex_' + String(b.id || '').slice(-2);
            var exTitleName = (BCB.Meta && typeof BCB.Meta.getTitleName === 'function') ? BCB.Meta.getTitleName(exTitleId) : '';

            var leftCol = h('div', { class: 'bm-show' },
              tiltCard(h('div', { class: 'bm-bosscard' }, artImage('bosses', b.id, b.name)), 'BOSS', 3, 'is-wide'),
              h('p', { class: 'bm-tip', text: '👆 ゆびで なぞると うごくよ！' }),
              clearBadges,
              b.reward && b.reward.title ? h('p', { class: 'bm-boss-title-rw', text: '🏅 ふつう しょうごう：「' + b.reward.title + '」' }) : null,
              exTitleName ? h('p', { class: 'bm-boss-title-rw is-ex', text: '👑 げきむず きわみしょうごう：「' + exTitleName + '」' }) : null,
              acquireBox);

            var rightCol = h('div', { class: 'bm-info' },
              h('p', { text: b.subtitle || '' }),
              diffTabs,
              statsBox,
              h('div', { class: 'bm-boss-attrs' },
                h('div', null, h('h3', { text: 'ぞくせい' }), h('div', { class: 'bm-chips' }, chip(el.icon, el.name, el.color))),
                h('div', null, h('h3', { text: 'じゃくてん（これで こうげき！）' }),
                  h('div', { class: 'bm-chips' }, (b.weak_elements || []).map(function (w) { var we = elementInfo(w); return chip(we.icon, we.name, we.color); })))),
              h('h3', { text: 'せんよう ギミック ＆ たいさく' }),
              gimmickBox,
              h('h3', { text: '3ターン わざ パターン' }),
              movesBox);

            append(cols, [leftCol, rightCol]);
          }

          renderBossModal();
        }
      });
    }

    draw();
    return { destroy: function () { root.remove(); }, refresh: draw };
  }

  /* ============================================================
   * 7. デッキ編成（5枠・ボス枠2枚対応・重複なし表紙・おまかせ8種・コード共有）
   * ============================================================ */
  function sortDeck(ids) {
    return ids.slice().sort(function (a, b) {
      var x = cardById(a), y = cardById(b);
      if (!x || !y) return 0;
      var bx = isBossCard(x) ? 1 : 0, by = isBossCard(y) ? 1 : 0;
      if (bx !== by) return bx - by; // 通常カード（低コスト順）→ 右端に切り札ボスカード
      return (x.cost - y.cost) || (x.power - y.power) || (cardNumberInt(x) - cardNumberInt(y));
    });
  }

  function buildLocalAutoDeck(mode, ownedIds) {
    var pool = ownedIds.map(cardById).filter(isDeckable);
    if (pool.length < DECK_SIZE) {
      normalCards().forEach(function (c) {
        if (pool.length < DECK_SIZE && pool.indexOf(c) < 0) pool.push(c);
      });
    }
    var st = readState();
    var limit = bossDeckLimit();
    var deck = [];
    var rest = pool.slice();
    while (deck.length < DECK_SIZE && rest.length) {
      var slotsLeft = DECK_SIZE - deck.length;
      var lowCount = deck.filter(function (d) { return d.cost <= 2; }).length;
      var highCount = deck.filter(function (d) { return d.cost >= 4; }).length;
      var bossCount = deck.filter(isBossCard).length;
      var lowNeeded = 4 - lowCount;
      var maxHeavy = mode === 'power_rush' ? 5 : (mode === 'boss_kings' ? 4 : 3);
      var cands = rest.filter(function (c) {
        if (isBossCard(c) && bossCount >= limit) return false;
        return (lowNeeded < slotsLeft || c.cost <= 2) && !(highCount >= maxHeavy && c.cost >= 4);
      });
      if (!cands.length) cands = rest.filter(function (c) { return !(isBossCard(c) && bossCount >= limit); });
      if (!cands.length) cands = rest;

      var best = cands[0], bestScore = -1e9;
      cands.forEach(function (c) {
        var score = (c.power + kiraPowerBonus(kiraOf(st, c.id), c)) / 320;
        var sk = c.skill ? c.skill.id : '';
        var evoHit = deck.some(function (d) { return d.evolution && (d.evolution.next_id === c.id || d.evolution.prev_id === c.id); });
        if (mode === 'kids_easy') {
          // 5歳向け：出しやすいコスト1〜3厚め＋分かりやすいパワー/バリア/回復＋所持ボスは切り札1〜2枚
          if (isBossCard(c)) score += (bossCount === 0 ? 45 : 22);
          if (c.cost <= 2) score += 8;
          if (c.cost === 3) score += 6;
          if (['barrier', 'absorb', 'power_up', 'double_strike', 'energy_boost', 'boss_iron_barrier', 'boss_volcano_fang'].indexOf(sk) >= 0) score += 10;
          score -= 1.6 * deck.filter(function (d) { return d.element === c.element; }).length;
        } else if (mode === 'boss_kings') {
          if (isBossCard(c)) score += 90;
          if (c.cost <= 2) score += 10;
          if (['energy_boost', 'draw_plus', 'burst_charge'].indexOf(sk) >= 0) score += 16;
          score -= 2 * deck.filter(function (d) { return d.element === c.element; }).length;
        } else if (mode === 'new_tribes') {
          if (NEW_TRIBES.indexOf(c.tribe) >= 0) score += 22;
          if (isBossCard(c)) score += 12;
          if (evoHit) score += 4;
          score -= 2 * deck.filter(function (d) { return d.tribe === c.tribe && deck.length >= 6; }).length;
        } else if (mode === 'tower_endurance') {
          if (['absorb', 'barrier', 'draw_plus', 'phantom_echo', 'element_shift', 'energy_boost', 'boss_iron_barrier', 'boss_absolute_zero'].indexOf(sk) >= 0) score += 10;
          if (isBossCard(c)) score += 12;
          if (evoHit) score += 5;
          score -= 1.8 * deck.filter(function (d) { return d.element === c.element; }).length;
        }
        if (score > bestScore) { bestScore = score; best = c; }
      });
      deck.push(best);
      rest.splice(rest.indexOf(best), 1);
    }
    return sortDeck(deck.map(function (c) { return c.id; }));
  }

  function autoDeck(mode) {
    var ownedIds = getOwnedDeckableIds();
    if (mode === 'kids_easy') {
      return buildLocalAutoDeck('kids_easy', ownedIds);
    }
    if (BCB.Save && typeof BCB.Save.buildAutoDeck === 'function') {
      var res = sortDeck(BCB.Save.buildAutoDeck(mode, ownedIds));
      if (mode === 'boss_kings' || mode === 'new_tribes' || mode === 'tower_endurance') {
        var bal = sortDeck(BCB.Save.buildAutoDeck('balance', ownedIds));
        if (mode !== 'boss_kings' && res.join(',') === bal.join(',')) {
          return buildLocalAutoDeck(mode, ownedIds);
        }
      }
      return res;
    }
    return buildLocalAutoDeck(mode, ownedIds);
  }

  function fillDeck(ids) {
    var out = ids.slice();
    var limit = bossDeckLimit();
    var bossCnt = out.filter(function (id) { return isBossCard(cardById(id)); }).length;
    autoDeck('balance').concat(getOwnedDeckableIds()).forEach(function (id) {
      if (out.length >= DECK_SIZE || out.indexOf(id) >= 0) return;
      var c = cardById(id);
      if (isBossCard(c) && bossCnt >= limit) return;
      out.push(id);
      if (isBossCard(c)) bossCnt++;
    });
    return sortDeck(out);
  }

  function loadPlayerSlots(p) {
    var st = readState();
    var savedArr = (st.decks && Array.isArray(st.decks[p])) ? st.decks[p] : [];
    var out = [];
    for (var i = 0; i < SLOT_COUNT_V2; i++) {
      if (savedArr[i] && Array.isArray(savedArr[i].cards) && savedArr[i].cards.length === DECK_SIZE) {
        out.push({ name: savedArr[i].name || ('デッキ' + (i + 1)), cards: savedArr[i].cards.slice() });
      } else if (i < 3) {
        out.push(BCB.Save.getDeck(p, i));
      } else if (i === 3) {
        out.push({ name: 'しんしゅぞくデッキ', cards: autoDeck('new_tribes') });
      } else {
        out.push({ name: 'タワーデッキ', cards: autoDeck('tower_endurance') });
      }
    }
    return out;
  }

  function savePlayerSlot(p, i, name, cards) {
    if (cards.length !== DECK_SIZE) return false;
    var res = BCB.Save.saveDeck(p, i, name, cards);
    if (res && res.ok) return true;
    if (res && res.reason === 'bad_slot') {
      var st = readState();
      var nextDecks = {
        p1: (st.decks && st.decks.p1 ? st.decks.p1.slice() : []),
        p2: (st.decks && st.decks.p2 ? st.decks.p2.slice() : [])
      };
      while (nextDecks[p].length <= i) {
        nextDecks[p].push({ name: 'デッキ' + (nextDecks[p].length + 1), cards: autoDeck('balance') });
      }
      nextDecks[p][i] = { name: name, cards: cards.slice() };
      var saved = BCB.Save.save(Object.assign({}, st, { decks: nextDecks }));
      return !!(saved && saved.ok);
    }
    return false;
  }

  // P1-10: 5枠のデッキ表紙が同じ絵にならないように未重複の代表カードを選出
  function cardArtKey(c) {
    if (!c) return '';
    return (c.artVariant && c.artVariant.baseImage) || c.image || c.id;
  }
  function pickUniqueSlotCovers(slotList) {
    var usedArt = {};
    var usedId = {};
    return slotList.map(function (deck) {
      var cards = (deck.cards || []).map(cardById).filter(Boolean).sort(function (a, b) {
        var ba = isBossCard(a) ? 1 : 0, bb = isBossCard(b) ? 1 : 0;
        if (bb !== ba) return bb - ba;
        return (b.power - a.power) || (rarityRank(b.rarity) - rarityRank(a.rarity));
      });
      var picked = null;
      for (var i = 0; i < cards.length; i++) {
        var key = cardArtKey(cards[i]);
        if (!usedArt[key]) { picked = cards[i]; usedArt[key] = true; usedId[cards[i].id] = true; break; }
      }
      if (!picked) {
        for (var j = 0; j < cards.length; j++) {
          if (!usedId[cards[j].id]) { picked = cards[j]; usedId[cards[j].id] = true; break; }
        }
      }
      return picked || cards[0] || null;
    });
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;font-size:16px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function renderDeckScreen(container, onBack) {
    var root = mountScreen(container, 'bm-deck'), player = 'p1', slot = { p1: activeDeckIndex.p1, p2: activeDeckIndex.p2 };
    if (!ready()) {
      emptyNotice(root, function () { root.remove(); if (onBack) onBack(); });
      return { destroy: function () { root.remove(); } };
    }

    var drafts = { p1: loadPlayerSlots('p1'), p2: loadPlayerSlots('p2') };
    var df = { tribe: 'all', element: 'all', cost: 'all', onlyBoss: false, sort: 'cost' };

    function save(p, i) {
      p = p || player; i = i === undefined ? slot[player] : i;
      if (drafts[p][i].cards.length === DECK_SIZE) {
        savePlayerSlot(p, i, drafts[p][i].name, drafts[p][i].cards);
      }
    }

    function leave() {
      var short = [];
      ['p1', 'p2'].forEach(function (p) {
        drafts[p].forEach(function (d, i) { if (d.cards.length < DECK_SIZE) short.push([p, i]); });
      });
      if (!short.length) { root.remove(); if (typeof onBack === 'function') onBack(); return; }
      openModal({
        label: 'デッキが たりないよ', cls: 'is-ask',
        build: function (panel, close) {
          append(panel, [
            h('h2', { text: 'デッキが まだ 10まい ないよ' }),
            h('p', { text: 'たりない カードを おまかせで いれる？' }),
            h('div', { class: 'bm-row' },
              button('おまかせで いれる', 'is-primary', function () {
                short.forEach(function (x) { var d = drafts[x[0]][x[1]]; d.cards = fillDeck(d.cards); save(x[0], x[1]); });
                close(); leave();
              }, '✨'),
              button('じぶんで えらぶ', '', function () { close(); }))
          ]);
        }
      });
    }

    var switcher = h('div', { class: 'bm-switch', role: 'group', 'aria-label': 'だれの デッキ？' });
    var slots = h('div', { class: 'bm-slots is-fade-right', role: 'group', 'aria-label': 'デッキを えらぶ（5わく）' });
    var count = h('b', { class: 'bm-count', role: 'status' });
    var bossPill = h('span', { class: 'bm-boss-limit-pill', role: 'status' });
    var countBox = h('div', { class: 'bm-count-box' }, count, bossPill);
    var actionTools = h('div', { class: 'bm-dtools' },
      button('おまかせ パワーアップ', 'is-upgrade', function () { sfx('tap'); openUpgradeModal(); }, '✨'),
      button('デッキコード', 'is-code', function () { sfx('tap'); openDeckCodeModal(); }, '📋'),
      button('なまえ', 'is-name', function () { sfx('tap'); chooseName(); }, '✏️'));

    var checker = h('div', { class: 'bm-checker is-fade-right', 'aria-label': 'クロスごうたい チェッカー' });
    var deckRow = h('div', { class: 'bm-deckrow' });
    var auto = h('div', { class: 'bm-auto is-fade-right' }, AUTO_DECKS.map(function (a) {
      var b = button(a.label, 'is-auto' + (a.highlight ? ' is-auto-' + a.highlight : ''), function () { applyAuto(a); }, a.icon);
      b.dataset.auto = a.id;
      return b;
    }));
    var ownFilterBar = h('div', { class: 'bm-dfilter' });
    var list = h('div', { class: 'bm-scroll bm-own' });

    append(root, [
      screenHeader('デッキを つくる', leave, switcher),
      h('div', { class: 'bm-deckbar' }, slots, countBox),
      h('div', { class: 'bm-decksub' }, checker, actionTools),
      deckRow,
      auto,
      ownFilterBar,
      list
    ]);

    function cur() { return drafts[player][slot[player]]; }

    var boxes = {};
    function box(where, c, st) {
      var kira = kiraOf(st, c.id);
      var key = where + c.id + ':' + kira;
      return boxes[key] || (boxes[key] = cardBox(c, st, 'sm', { lazy: true, compact: true }));
    }

    function applyAuto(a) {
      var d = cur(), old = { name: d.name, cards: d.cards.slice() }, p = player, i = slot[player];
      d.cards = autoDeck(a.id);
      d.name = a.deckName;
      sfx('select'); save(); draw(true);
      toast(root, a.icon + ' ' + a.deckName + ' かんせい！', 'もとに もどす', function () {
        drafts[p][i] = old; save(p, i); draw();
      });
    }

    function highlightBossSlots() {
      var bossEls = deckRow.querySelectorAll('.bm-dslot.is-boss-slot');
      for (var i = 0; i < bossEls.length; i++) {
        bossEls[i].classList.remove('is-boss-warn');
        void bossEls[i].offsetWidth;
        bossEls[i].classList.add('is-boss-warn');
      }
      bossPill.classList.remove('is-warn-pulse');
      void bossPill.offsetWidth;
      bossPill.classList.add('is-warn-pulse');
    }

    function toggle(id) {
      var d = cur(), i = d.cards.indexOf(id), targetCard = cardById(id);
      if (i >= 0) {
        d.cards.splice(i, 1);
        sfx('tap');
        save(); draw();
        return;
      }

      var limit = bossDeckLimit();
      var currentBosses = d.cards.map(cardById).filter(isBossCard);

      // すでにボス2枚入っている状態で3枚目のボスをタップ → ハイライト＆優しい2択入替モーダル！
      if (isBossCard(targetCard) && currentBosses.length >= limit) {
        sfx('tap');
        highlightBossSlots();
        toast(root, '👑 ボスは 2まいまで！ どれかと いれかえよう');
        openBossSwapModal(currentBosses, targetCard, PLAYER[player].icon + ' ' + PLAYER[player].name, function (removedBoss) {
          var idx = d.cards.indexOf(removedBoss.id);
          if (idx >= 0) d.cards.splice(idx, 1);
          d.cards = sortDeck(d.cards.concat(targetCard.id));
          save();
          draw(true);
          toast(root, '👑 ' + removedBoss.name + ' と ' + targetCard.name + ' を いれかえたよ！');
        });
        return;
      }

      if (d.cards.length >= DECK_SIZE) {
        sfx('ui_cancel');
        deckRow.classList.remove('is-full'); void deckRow.offsetWidth; deckRow.classList.add('is-full');
        toast(root, '10まい いっぱい！ うえの カードを タップして はずしてね');
        return;
      }

      d.cards = sortDeck(d.cards.concat(id));
      sfx('select');
      save(); draw();
    }

    function chooseName() {
      var presets = (BCB.Data.DECK_PRESET_NAMES || []).slice();
      EXTRA_DECK_NAMES.forEach(function (n) { if (presets.indexOf(n) < 0) presets.push(n); });
      openModal({
        label: 'デッキの なまえを えらぶ', cls: 'is-names',
        build: function (panel, close) {
          append(panel, [
            h('h2', { text: 'かっこいい なまえを えらぼう！' }),
            h('div', { class: 'bm-names' }, presets.map(function (n) {
              return button(n, n === cur().name ? 'is-primary' : '', function () {
                cur().name = n; sfx('select'); save(); draw(); close();
              });
            }))
          ]);
        }
      });
    }

    /* ---------- 1タップ「✨ おまかせ パワーアップ」モーダル ---------- */
    function runUpgradeCalc(cards, st) {
      if (BCB.Meta && typeof BCB.Meta.upgradeDeck === 'function') {
        return BCB.Meta.upgradeDeck(cards, st.collection);
      }
      var next = autoDeck('balance');
      var avg = function (ids) {
        if (!ids.length) return 0;
        return Math.round(ids.reduce(function (s, id) {
          var c = cardById(id);
          return s + (c ? c.power + kiraPowerBonus(kiraOf(st, id), c) : 0);
        }, 0) / ids.length);
      };
      var beforeAvg = avg(cards), afterAvg = avg(next);
      return {
        ok: true,
        changed: next.join(',') !== cards.join(',') && afterAvg > beforeAvg,
        beforeAvgPower: beforeAvg,
        afterAvgPower: afterAvg,
        powerDiff: afterAvg - beforeAvg,
        changes: [],
        upgradedCards: afterAvg > beforeAvg ? next : cards.slice(),
        summaryText: afterAvg > beforeAvg ? ('パワーへいきん +' + (afterAvg - beforeAvg) + '！') : 'いまの デッキが ばっちり さいきょう だよ！'
      };
    }

    function openUpgradeModal() {
      var d = cur();
      var baseIds = d.cards.length === DECK_SIZE ? d.cards.slice() : fillDeck(d.cards);
      var st = readState();
      var res = runUpgradeCalc(baseIds, st);

      openModal({
        label: 'おまかせ パワーアップ',
        cls: 'is-upgrade-modal',
        build: function (panel, close) {
          append(panel, h('h2', { text: '✨ おまかせ パワーアップ' }));
          if (!res || !res.ok) {
            append(panel, [h('p', { text: 'デッキを 10まい そろえてから つかってね！' })]);
            return;
          }
          var diffSign = res.powerDiff > 0 ? '+' + res.powerDiff : String(res.powerDiff || 0);
          append(panel, h('div', { class: 'bm-upg-summary' },
            h('div', { class: 'bm-upg-stat' },
              h('small', { text: 'へいきん パワー' }),
              h('b', { text: res.beforeAvgPower + ' → ' + res.afterAvgPower }),
              res.powerDiff > 0 ? h('span', { class: 'bm-upg-plus', text: diffSign }) : null),
            h('p', { class: 'bm-upg-msg', text: res.summaryText || '' })));

          if (!res.changed) {
            append(panel, [
              h('p', { class: 'bm-upg-done', text: '🏆 ぜんぶ さいきょうクラスの カードが はいっているよ！' }),
              h('div', { class: 'bm-row' }, closeButton('OK！', 'is-primary', close))
            ]);
            return;
          }

          if (res.changes && res.changes.length) {
            var chList = h('ul', { class: 'bm-upg-changes' });
            res.changes.forEach(function (ch) {
              var dp = num(ch.powerDelta, 0);
              chList.appendChild(h('li', null,
                h('span', { class: 'bm-upg-from', text: ch.removedName + ' (' + ch.removedPower + ')' }),
                h('span', { class: 'bm-upg-arrow', text: '➔' }),
                h('b', { class: 'bm-upg-to', text: ch.addedName + ' (' + ch.addedPower + ')' }),
                h('span', { class: 'bm-upg-tag', text: (dp >= 0 ? '+' + dp : dp) + ' ' + (ch.reason || '') })));
            });
            panel.appendChild(chList);
          }

          append(panel, h('div', { class: 'bm-row' },
            button('この デッキに パワーアップ！', 'is-primary', function () {
              var p = player, idx = slot[player];
              var old = { name: d.name, cards: d.cards.slice() };
              d.cards = sortDeck(res.upgradedCards);
              save(p, idx);
              sfx('kira_up', { level: 3 });
              vibrate(45);
              close();
              draw(true);
              toast(root, '✨ パワーアップ かんりょう！ ' + (res.summaryText || ''), 'もとに もどす', function () {
                drafts[p][idx] = old; save(p, idx); draw();
              });
            }, '✨'),
            closeButton('やめる', '', close)));
        }
      });
    }

    /* ---------- オフライン「📋 デッキコード共有」モーダル（ボス入り＆3枚エラー案内対応） ---------- */
    function openDeckCodeModal() {
      var d = cur();
      var codeRes = (BCB.Meta && typeof BCB.Meta.encodeDeckCode === 'function' && d.cards.length === DECK_SIZE)
        ? BCB.Meta.encodeDeckCode(d.cards)
        : { ok: false, message: d.cards.length < DECK_SIZE ? 'デッキを 10まい そろえると コードが でるよ！' : 'デッキコード きのうを じゅんびちゅう だよ' };

      openModal({
        label: 'オフライン デッキコード きょうゆう',
        cls: 'is-code-modal',
        build: function (panel, close) {
          var modeTab = 'share';
          var tabsRow = h('div', { class: 'bm-tabs' });
          var content = h('div', { class: 'bm-code-body' });
          append(panel, [h('h2', { text: '📋 デッキコード きょうゆう（ボスいりOK！）' }), tabsRow, content]);

          function chipForCardId(id, extraCls) {
            var c = cardById(id);
            var label = c ? ((isBossCard(c) ? '👑 ' : '') + c.name) : id;
            return h('span', { class: 'bm-chip ' + (extraCls || '') + (c && isBossCard(c) ? ' is-boss-chip' : ''), text: label });
          }

          function drawTab() {
            tabsRow.innerHTML = '';
            [['share', '📤 コードを みせる'], ['import', '📥 コードを よみこむ']].forEach(function (t) {
              tabsRow.appendChild(h('button', {
                class: 'bm-tab',
                'aria-selected': String(modeTab === t[0]),
                onclick: function () { modeTab = t[0]; sfx('tap'); drawTab(); },
                text: t[1]
              }));
            });
            content.innerHTML = '';
            if (modeTab === 'share') {
              if (!codeRes.ok) {
                content.appendChild(h('p', { class: 'bm-code-err', text: codeRes.message || 'コードを つくれなかったよ' }));
                return;
              }
              var bossInDeck = d.cards.filter(function (id) { return isBossCard(cardById(id)); }).length;
              var codeBox = h('div', { class: 'bm-code-display', tabindex: '0', 'aria-label': 'デッキコード ' + codeRes.code, text: codeRes.code });
              var copyStatus = h('p', { class: 'bm-code-hint', text: 'おともだちに この もじを おしえてあげよう！' + (bossInDeck > 0 ? '（👑 ボス ' + bossInDeck + 'まい いり）' : '') });
              var copyBtn = button('コードを コピーする', 'is-primary', function () {
                sfx('select');
                copyTextToClipboard(codeRes.code).then(function (ok) {
                  copyStatus.textContent = ok ? '✅ コピーしたよ！ そのまま はりつけできるよ！' : 'うえの コードを ながおしして コピーしてね！';
                });
              }, '📋');
              append(content, [
                h('p', { text: 'いま えらんでいる デッキ「' + d.name + '」の コードだよ：' }),
                codeBox,
                copyBtn,
                copyStatus
              ]);
            } else {
              var input = h('input', {
                type: 'text',
                class: 'bm-code-input',
                placeholder: 'BCB2-XXXX-XXXX-XXXX-XXXX-XXXX',
                'aria-label': 'デッキコードを にゅうりょく',
                autocapitalize: 'characters',
                autocorrect: 'off',
                autocomplete: 'off',
                spellcheck: 'false'
              });
              var previewHost = h('div', { class: 'bm-code-preview' });
              function runDecode() {
                previewHost.innerHTML = '';
                if (!BCB.Meta || typeof BCB.Meta.decodeDeckCode !== 'function') {
                  previewHost.appendChild(h('p', { class: 'bm-code-err', text: 'デッキコード よみこみ きのうが みつからないよ' }));
                  return;
                }
                var res = BCB.Meta.decodeDeckCode(input.value, getOwnedDeckableIds());
                if (!res.ok) {
                  sfx('ui_cancel');
                  var errMsg = res.reason === 'too_many_boss_cards'
                    ? '👑 ボスカードは デッキに 2まい まで だよ！ ボスが 3まいいじょう はいった コードは つかえないよ。'
                    : (res.message || 'コードが まちがっているよ');
                  previewHost.appendChild(h('p', { class: 'bm-code-err', text: '⚠️ ' + errMsg }));
                  return;
                }
                sfx('select');
                if (res.completeOwned || !res.missingIds || !res.missingIds.length) {
                  append(previewHost, [
                    h('p', { class: 'bm-code-ok', text: '✅ 10まい ぜんぶ もっているよ！ そのまま つかえる！' }),
                    h('div', { class: 'bm-code-chips' }, res.cards.map(function (id) { return chipForCardId(id); })),
                    button('この デッキを よみこむ！', 'is-primary', function () {
                      applyImportedDeck(res.cards, close);
                    }, '📥')
                  ]);
                } else {
                  var sugIds = res.suggestedCards || [];
                  var addedSubs = sugIds.filter(function (id) { return res.cards.indexOf(id) < 0; });
                  append(previewHost, [
                    h('p', { class: 'bm-code-warn', text: '💡 もっていない カードが ' + res.missingIds.length + 'まい あるよ！ かわりの カードを よういしたよ！' }),
                    h('div', { class: 'bm-code-subbox' },
                      h('small', { text: 'まだ もっていない カード' }),
                      h('div', { class: 'bm-code-chips' }, res.missingIds.map(function (id) { return chipForCardId(id, 'is-miss'); })),
                      h('small', { text: 'かわりの おすすめ カード（おなじ コストたい）' }),
                      h('div', { class: 'bm-code-chips' }, addedSubs.map(function (id) { return chipForCardId(id, 'is-sub'); }))),
                    button('かわりの カードで よみこむ！', 'is-primary', function () {
                      applyImportedDeck(sugIds, close);
                    }, '✨')
                  ]);
                }
              }
              append(content, [
                h('p', { text: 'おしえてもらった コードを いれてね（ハイフンなし・こもじでも OK！）' }),
                h('div', { class: 'bm-code-inrow' }, input, button('よみこむ', 'is-primary', runDecode, '🔍')),
                previewHost
              ]);
            }
          }
          drawTab();
        }
      });
    }

    function applyImportedDeck(ids, closeModalFn) {
      if (!Array.isArray(ids) || ids.length !== DECK_SIZE) return;
      var d = cur(), p = player, idx = slot[player];
      var old = { name: d.name, cards: d.cards.slice() };
      d.cards = sortDeck(ids);
      save(p, idx);
      sfx('reward');
      if (closeModalFn) closeModalFn();
      draw(true);
      toast(root, '📋 デッキコードを よみこんだよ！', 'もとに もどす', function () {
        drafts[p][idx] = old; save(p, idx); draw();
      });
    }

    /* ---------- クロスごうたいチェッカー（36種スマート表示） ---------- */
    function drawChecker(st, d) {
      var has = {};
      d.cards.forEach(function (id) {
        var c = cardById(id);
        if (c) has[c.tribe] = (has[c.tribe] || 0) + 1;
      });
      var fusions = fusionCards();
      var ranked = fusions.map(function (f) {
        var r = recipeOf(f), own = owned(st, f.id), lack = r.filter(function (t) { return !has[t]; });
        var ok = own && !lack.length;
        var priority = ok ? 0 : (!lack.length ? 1 : (own && lack.length === 1 ? 2 : (lack.length === 1 ? 3 : 4)));
        return { f: f, r: r, own: own, lack: lack, ok: ok, priority: priority };
      }).sort(function (a, b) { return a.priority - b.priority || (cardNumberInt(a.f) - cardNumberInt(b.f)); });

      var litCount = ranked.filter(function (x) { return x.ok; }).length;
      var preview = ranked.slice(0, 3);

      checker.innerHTML = '';
      append(checker, h('span', { class: 'bm-checker-title', text: '✨ ごうたい ' + litCount + '/' + fusions.length }));
      preview.forEach(function (x) {
        var msg = x.ok ? 'ごうたい できる！' : x.lack.length ? x.lack.map(function (t) { return tribeInfo(t).short; }).join('・') + ' が いるよ' : 'ごうたいカードを ゲットしよう';
        checker.appendChild(h('div', { class: 'bm-fuse' + (x.ok ? ' is-lit' : ''), 'data-id': x.f.id },
          h('span', { class: 'bm-fuse-icons', 'aria-hidden': 'true' }, x.r.map(function (t, i) {
            return [i ? h('i', { text: '＋' }) : null, h('span', { class: has[t] ? 'is-in' : '', text: tribeInfo(t).icon })];
          })),
          h('span', { class: 'bm-fuse-text' }, h('b', { text: x.own ? x.f.name : '？？？' }), h('small', { text: msg }))));
      });
      if (fusions.length > 3) {
        checker.appendChild(button('ぜんぶ(' + litCount + ')', 'is-fuse-all', function () {
          sfx('tap');
          openFusionCheckerModal(ranked, has);
        }, '🌈'));
      }
    }

    function openFusionCheckerModal(ranked, has) {
      openModal({
        label: 'クロスごうたい チェック ぜんいちらん',
        cls: 'is-fchecker-modal',
        build: function (panel) {
          var lit = ranked.filter(function (x) { return x.ok; }).length;
          append(panel, h('h2', { text: '🌈 クロスごうたい チェック（いま ' + lit + ' / ' + ranked.length + ' たい OK！）' }));
          var grid = h('div', { class: 'bm-fcheck-grid' });
          var frag = document.createDocumentFragment();
          ranked.forEach(function (x) {
            var msg = x.ok ? '✨ ごうたい できる！' : x.lack.length ? x.lack.map(function (t) { return tribeInfo(t).name; }).join(' と ') + ' を いれよう' : 'ごうたいカード まだ もっていないよ';
            frag.appendChild(h('div', { class: 'bm-fuse' + (x.ok ? ' is-lit' : '') },
              h('span', { class: 'bm-fuse-icons', 'aria-hidden': 'true' }, x.r.map(function (t, i) {
                return [i ? h('i', { text: '＋' }) : null, h('span', { class: has[t] ? 'is-in' : '', text: tribeInfo(t).icon })];
              })),
              h('span', { class: 'bm-fuse-text' },
                h('b', { text: x.own ? (x.f.name + ' (' + x.f.rarity + ')') : '？？？ (' + x.f.rarity + ')' }),
                h('small', { text: msg }))));
          });
          grid.appendChild(frag);
          panel.appendChild(grid);
        }
      });
    }

    /* ---------- 所持リスト用 フィルタ（先頭に 👑 ボス チップ追加＋右端フェード） ---------- */
    function drawOwnFilterBar(totalOwned, shownCount, ownedBossCount) {
      var prevRail = ownFilterBar.querySelector('.bm-dfilter-rail');
      var prevLeft = prevRail ? prevRail.scrollLeft : 0;
      ownFilterBar.innerHTML = '';
      var rail = h('div', { class: 'bm-rail bm-dfilter-rail is-fade-right' });
      var frag = document.createDocumentFragment();

      // ボスカードだけ表示チップ
      frag.appendChild(h('button', {
        class: 'bm-fchip is-dchip is-boss-chip',
        'aria-pressed': String(df.onlyBoss),
        'data-df-boss': '1',
        onclick: function () {
          df.onlyBoss = !df.onlyBoss;
          list.scrollTop = 0;
          sfx('tap');
          drawOwnListOnly();
        },
        text: '👑 ボス (' + ownedBossCount + ')'
      }));

      // 種族
      frag.appendChild(h('span', { class: 'bm-rail-sep', 'aria-hidden': 'true' }));
      frag.appendChild(h('span', { class: 'bm-rail-label', text: 'しゅぞく' }));
      ['all'].concat(availableNormalTribes()).forEach(function (tid) {
        var isAll = tid === 'all';
        var t = isAll ? { icon: '📚', short: 'ぜんぶ' } : tribeInfo(tid);
        frag.appendChild(h('button', {
          class: 'bm-fchip is-dchip',
          'aria-pressed': String(df.tribe === tid),
          'data-df-tribe': tid,
          onclick: function () { df.tribe = tid; list.scrollTop = 0; sfx('tap'); drawOwnListOnly(); },
          text: isAll ? 'ぜんぶ' : (t.icon + ' ' + t.short)
        }));
      });

      // 属性
      frag.appendChild(h('span', { class: 'bm-rail-sep', 'aria-hidden': 'true' }));
      frag.appendChild(h('span', { class: 'bm-rail-label', text: 'ぞくせい' }));
      ['all'].concat(availableElements()).forEach(function (eid) {
        var isAll = eid === 'all';
        var el = isAll ? { icon: '', name: 'ぜんぶ', color: '#8496ee' } : elementInfo(eid);
        frag.appendChild(h('button', {
          class: 'bm-fchip is-dchip is-elem',
          'aria-pressed': String(df.element === eid),
          style: '--c:' + el.color,
          'data-df-elem': eid,
          onclick: function () { df.element = eid; list.scrollTop = 0; sfx('tap'); drawOwnListOnly(); },
          text: isAll ? 'ぜんぶ' : el.icon
        }));
      });

      // コスト 1〜5
      frag.appendChild(h('span', { class: 'bm-rail-sep', 'aria-hidden': 'true' }));
      frag.appendChild(h('span', { class: 'bm-rail-label', text: 'コスト' }));
      ['all', 1, 2, 3, 4, 5].forEach(function (cv) {
        frag.appendChild(h('button', {
          class: 'bm-fchip is-dchip',
          'aria-pressed': String(df.cost === cv),
          'data-df-cost': String(cv),
          onclick: function () { df.cost = cv; list.scrollTop = 0; sfx('tap'); drawOwnListOnly(); },
          text: cv === 'all' ? 'ぜんぶ' : '🔵' + cv
        }));
      });

      // 並び替え
      frag.appendChild(h('span', { class: 'bm-rail-sep', 'aria-hidden': 'true' }));
      [['cost', 'コストじゅん'], ['power', 'パワーじゅん'], ['rarity', 'レアじゅん']].forEach(function (s) {
        frag.appendChild(h('button', {
          class: 'bm-fchip is-dchip',
          'aria-pressed': String(df.sort === s[0]),
          onclick: function () { df.sort = s[0]; list.scrollTop = 0; sfx('tap'); drawOwnListOnly(); },
          text: s[1]
        }));
      });

      if (df.onlyBoss || df.tribe !== 'all' || df.element !== 'all' || df.cost !== 'all') {
        frag.appendChild(button('リセット', 'is-reset-chip', function () {
          df.onlyBoss = false; df.tribe = 'all'; df.element = 'all'; df.cost = 'all';
          list.scrollTop = 0; sfx('tap'); drawOwnListOnly();
        }, '↺'));
      }
      frag.appendChild(h('span', { class: 'bm-df-cnt', text: shownCount + '/' + totalOwned + 'まい' }));

      rail.appendChild(frag);
      ownFilterBar.appendChild(rail);
      rail.scrollLeft = prevLeft;
    }

    function drawOwnListOnly() {
      var st = readState(), d = cur(), top = list.scrollTop;
      var ownedDeckables = deckableCards().filter(function (c) { return owned(st, c.id); });
      var ownedBossCount = ownedDeckables.filter(isBossCard).length;
      var filtered = ownedDeckables.filter(function (c) {
        if (df.onlyBoss && !isBossCard(c)) return false;
        if (df.tribe !== 'all' && c.tribe !== df.tribe) return false;
        if (df.element !== 'all' && c.element !== df.element) return false;
        if (df.cost !== 'all' && c.cost !== df.cost) return false;
        return true;
      });
      filtered.sort(function (a, b) {
        if (df.sort === 'power') return (b.power - a.power) || (a.cost - b.cost);
        if (df.sort === 'rarity') return (rarityRank(b.rarity) - rarityRank(a.rarity)) || (b.power - a.power);
        // デフォルト（コスト順）：ボスカードが見つけやすいように先頭or通常順を両立
        if (df.onlyBoss) return (b.power - a.power) || (cardNumberInt(a) - cardNumberInt(b));
        var ba = isBossCard(a) ? 0 : 1, bb = isBossCard(b) ? 0 : 1;
        if (ba !== bb) return ba - bb;
        return (a.cost - b.cost) || (b.power - a.power) || (cardNumberInt(a) - cardNumberInt(b));
      });

      drawOwnFilterBar(ownedDeckables.length, filtered.length, ownedBossCount);
      list.innerHTML = '';
      if (!filtered.length) {
        list.appendChild(h('div', { class: 'bm-empty-filter' },
          h('p', { text: df.onlyBoss ? 'まだ ボスカードを もっていないよ！ ふたりで ボスを たおそう！' : 'この じょうけんの もってる カードは ないよ！' }),
          button('ぜんぶ みせる', 'is-primary', function () {
            df.onlyBoss = false; df.tribe = 'all'; df.element = 'all'; df.cost = 'all'; sfx('tap'); drawOwnListOnly();
          }, '↺')));
        return;
      }
      var grid = h('div', { class: 'bm-owngrid' });
      var frag = document.createDocumentFragment();
      filtered.forEach(function (c) {
        var inDeck = d.cards.indexOf(c.id) >= 0;
        var kira = kiraOf(st, c.id);
        var boss = isBossCard(c);
        frag.appendChild(h('button', {
          class: 'bm-ocard' + (inDeck ? ' is-in' : '') + (boss ? ' is-boss-own' : ''),
          'data-id': c.id,
          'aria-pressed': String(inDeck),
          'aria-label': (boss ? 'ボスカード ' : '') + c.name + (inDeck ? ' を はずす' : ' を いれる'),
          onclick: function () { toggle(c.id); }
        },
          box('own:', c, st),
          boss ? h('span', { class: 'bm-oboss-tag', text: '👑BOSS' }) : null,
          kira > 1 ? h('span', { class: 'bm-okira' + (kira >= MAX_KIRA ? ' is-max' : ''), text: kiraBadgeText(kira) }) : null,
          inDeck ? h('span', { class: 'bm-check', 'aria-hidden': 'true', text: '✓' }) : null));
      });
      grid.appendChild(frag);
      list.appendChild(grid);
      list.scrollTop = top;
    }

    function draw(pop) {
      var st = readState(), d = cur(), need = DECK_SIZE, limit = bossDeckLimit();
      var bossInDeck = d.cards.filter(function (id) { return isBossCard(cardById(id)); }).length;
      root.style.setProperty('--pc', PLAYER[player].color);

      switcher.innerHTML = '';
      ['p1', 'p2'].forEach(function (p) {
        switcher.appendChild(h('button', {
          class: 'bm-pbtn',
          style: '--c:' + PLAYER[p].color,
          'aria-pressed': String(p === player),
          'data-player': p,
          onclick: function () { player = p; sfx('tap'); list.scrollTop = 0; draw(); },
          text: PLAYER[p].icon + ' ' + PLAYER[p].name
        }));
      });

      // P1-10: 5枠ごとに重複しない表紙サムネ＋省略されない2行ラベル
      var covers = pickUniqueSlotCovers(drafts[player]);
      slots.innerHTML = '';
      drafts[player].forEach(function (x, i) {
        var on = i === slot[player];
        var cov = covers[i];
        var bCnt = x.cards.filter(function (id) { return isBossCard(cardById(id)); }).length;
        var thumb = cov ? h('span', { class: 'bm-slot-thumb', 'aria-hidden': 'true' }, artImage('cards', cov.id, '', { lazy: true })) : null;
        slots.appendChild(h('button', {
          class: 'bm-slot',
          'aria-pressed': String(on),
          'data-slot': i,
          onclick: function () { slot[player] = i; setActiveDeckIndex(player, i); sfx('tap'); draw(); }
        },
          thumb,
          h('span', { class: 'bm-slot-meta' },
            h('b', { text: (i + 1) + (bCnt > 0 ? ' 👑' + bCnt : '') }),
            h('span', { class: 'bm-slot-name', text: x.name }))));
      });

      count.textContent = d.cards.length + ' / ' + need + ' まい' + (d.cards.length < need ? '（あと' + (need - d.cards.length) + '）' : ' OK！');
      count.classList.toggle('is-short', d.cards.length < need);

      bossPill.textContent = '👑 ボスわく ' + bossInDeck + ' / ' + limit;
      bossPill.classList.toggle('is-full', bossInDeck >= limit);
      bossPill.classList.toggle('is-has', bossInDeck > 0);

      drawChecker(st, d);
      deckRow.innerHTML = '';
      for (var i = 0; i < DECK_SIZE; i++) {
        (function (id, idx) {
          var c = id && cardById(id);
          var boss = c && isBossCard(c);
          deckRow.appendChild(c
            ? h('button', {
                class: 'bm-dslot' + (pop ? ' is-pop' : '') + (boss ? ' is-boss-slot' : ''),
                style: '--n:' + idx,
                'data-id': id,
                'aria-label': c.name + ' を はずす',
                onclick: function () { toggle(id); }
              },
                box('deck:', c, st),
                boss ? h('span', { class: 'bm-dslot-boss', 'aria-hidden': 'true', text: '👑' }) : null)
            : h('div', { class: 'bm-dslot is-empty', 'aria-hidden': 'true', text: '＋' }));
        })(d.cards[i], i);
      }
      drawOwnListOnly();
    }
    draw();
    return { destroy: function () { root.remove(); } };
  }

  /* ============================================================
   * 8. せってい（バトルのはやさ・muted完全同期・resetSettings・共通版番号）
   * ============================================================ */
  function openSettingsModal(onClose) {
    var wasReset = false;
    return openModal({
      label: 'せってい', cls: 'is-settings',
      onClose: function () { if (typeof onClose === 'function') onClose({ reset: wasReset, settings: ready() ? readState().settings : null }); },
      build: function (panel) {
        var body = h('div', { class: 'bm-setlist' }), A = window.GameAudio;
        var verBadge = h('div', {
          class: 'bm-ver-corner bx-ver-corner',
          text: 'ブレイブ・クロス・バトル ' + appVersion() + '（ぜん' + allCards().length + 'まい＋ボスカードたいおう）'
        });
        append(panel, [h('h2', { text: '⚙️ せってい' }), body, verBadge]);
        if (!ready()) { body.appendChild(h('p', { text: 'せっていを よみこめなかったよ。' })); return; }

        function current() {
          var s = Object.assign({
            bgm_volume: 0.6,
            se_volume: 0.9,
            muted: false,
            battle_speed: 'normal',
            flat_pvp_mode: false
          }, readState().settings || {});
          if (typeof s.muted !== 'boolean') s.muted = !!(A && A.isMuted && A.isMuted());
          return s;
        }
        function change(key, val) {
          var part = {};
          part[key] = val;
          var next = BCB.Save.updateSettings(part);
          // 念のため未知キー扱いされた場合のフォールバック保存
          if (next && next[key] !== val && (key === 'flat_pvp_mode' || key === 'muted' || key === 'battle_speed')) {
            var st = readState();
            var patched = Object.assign({}, st.settings);
            patched[key] = val;
            BCB.Save.save(Object.assign({}, st, { settings: patched }));
            next = patched;
          }
          if (key === 'muted' && A && typeof A.setMuted === 'function') {
            A.setMuted(!!val);
          }
          applySettings(next || current());
        }
        function slider(s, key, icon, label, test) {
          var valPct = Math.round(num(s[key], 0.6) * 100);
          var out = h('output', { text: valPct });
          var input = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(valPct), 'aria-label': label, 'data-key': key });
          function paint() { input.style.setProperty('--v', input.value + '%'); out.textContent = input.value; }
          input.addEventListener('input', function () { paint(); change(key, Number(input.value) / 100); });
          if (test) input.addEventListener('change', function () { sfx('tap'); });
          paint();
          return h('div', { class: 'bm-set is-slider' },
            h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: icon }),
            h('span', { class: 'bm-set-label', text: label }),
            input, out);
        }
        function sw(s, key, icon, label, note) {
          var b = h('button', {
            class: 'bm-set',
            role: 'switch',
            'aria-checked': String(!!s[key]),
            'data-key': key,
            onclick: function () {
              var v = b.getAttribute('aria-checked') !== 'true';
              b.setAttribute('aria-checked', String(v));
              state.textContent = v ? 'オン' : 'オフ';
              change(key, v);
              if (key !== 'muted' || !v) sfx('tap');
            }
          },
            h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: icon }),
            h('span', { class: 'bm-set-label' }, label, h('small', { text: note })));
          var state = h('span', { class: 'bm-knob', 'aria-hidden': 'true', text: s[key] ? 'オン' : 'オフ' });
          b.appendChild(state);
          return b;
        }
        function speedPicker(s) {
          var curSpeed = s.battle_speed === 'fast' ? 'fast' : 'normal';
          var group = h('div', { class: 'bm-speed-seg', role: 'group', 'aria-label': 'バトルの はやさ' });
          function paintBtns() {
            group.innerHTML = '';
            [['normal', '🐢 ふつう'], ['fast', '⚡ はやい']].forEach(function (it) {
              group.appendChild(h('button', {
                class: 'bm-speed-btn',
                'aria-pressed': String(curSpeed === it[0]),
                'data-speed': it[0],
                onclick: function () {
                  curSpeed = it[0];
                  change('battle_speed', curSpeed);
                  sfx('select');
                  paintBtns();
                },
                text: it[1]
              }));
            });
          }
          paintBtns();
          return h('div', { class: 'bm-set is-speed' },
            h('span', { class: 'bm-ico', 'aria-hidden': 'true', text: '⚡' }),
            h('span', { class: 'bm-set-label' }, 'バトルの はやさ', h('small', { text: '「はやい」にすると ターンの テンポが サクサク すすむよ' })),
            group);
        }
        function hold() {
          var t0 = 0, raf = 0, fill = h('span', { class: 'bm-hold-fill', 'aria-hidden': 'true' }), label = h('span', { class: 'bm-hold-label', text: '2びょう ながおしで けす' });
          var b = h('button', { class: 'bm-btn is-danger bm-hold' }, fill, label);
          function step(now) {
            if (!b.isConnected || document.hidden) { cancel(); return; }
            var r = clamp((now - t0) / 2000, 0, 1);
            fill.style.transform = 'scaleX(' + r + ')';
            if (r < 1) { raf = requestAnimationFrame(step); return; }
            raf = 0;
            watch(false);
            wasReset = true;
            BCB.Save.reset();
            // B-12: データ全消去時に必ず GameAudio.resetSettings() を呼ぶ
            if (A && typeof A.resetSettings === 'function') A.resetSettings();
            if (A && typeof A.setMuted === 'function') A.setMuted(false);
            applySettings(readState().settings);
            window.dispatchEvent(new CustomEvent('bcb:save-reset'));
            vibrate(80);
            render(current());
            toast(panel, 'さいしょの じょうたいに もどしたよ');
          }
          // 画面が隠れたら必ず中止（隠れている間に時計だけ進み、戻った瞬間に消えるのを防ぐ）
          function onHide() { if (document.hidden) cancel(); }
          function watch(on) {
            var fn = on ? 'addEventListener' : 'removeEventListener';
            document[fn]('visibilitychange', onHide);
            window[fn]('pagehide', cancel);
            window[fn]('blur', cancel);
          }
          function begin() { if (!raf && !document.hidden) { watch(true); t0 = performance.now(); raf = requestAnimationFrame(step); label.textContent = 'そのまま おしてね…'; } }
          function cancel() { watch(false); if (raf) { cancelAnimationFrame(raf); raf = 0; } fill.style.transform = 'scaleX(0)'; label.textContent = '2びょう ながおしで けす'; }
          b.addEventListener('pointerdown', function (e) { if (e.isPrimary) begin(); });
          ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (n) { b.addEventListener(n, cancel); });
          b.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); begin(); } });
          b.addEventListener('keyup', cancel);
          return h('div', { class: 'bm-reset' },
            h('p', null, h('b', { text: 'データを けす' }), h('span', { text: 'あつめた カードも デッキも ぜんぶ きえるよ。 おうちの ひとと いっしょに やってね。' })),
            b);
        }
        function render(s) {
          body.innerHTML = '';
          append(body, [
            slider(s, 'bgm_volume', '🎵', 'おんがく', false),
            slider(s, 'se_volume', '🔊', 'こうかおん', true),
            sw(s, 'muted', '🔇', 'おと ミュート', 'ぜんぶの おとを オン・オフ できるよ'),
            speedPicker(s),
            sw(s, 'hand_privacy_guard', '🙈', 'てふだ ガード', 'おしている あいだだけ てふだが みえる'),
            sw(s, 'hero_guide_glow', '🦸', 'ヒーロー おすすめ', 'つよい カードが ひかって おしえてくれる'),
            sw(s, 'reduced_flash', '🌙', 'ひかり ひかえめ', 'ピカピカと ゆれを すくなく する'),
            sw(s, 'flat_pvp_mode', '⚖️', 'たいせん フラットモード', 'キラの パワーアップなしで たいせん（おなじ つよさ！）'),
            hold()
          ]);
        }
        render(current());
      }
    });
  }

  /* ============================================================
   * 9. v3.0 ミッション＆しょうごうモーダル
   *    - 日替わりスペシャル6枠目・新実績8種・新マイルストーン4種
   *    - 全54称号（極ボス10種含む）・全ボタン48px以上保証
   * ============================================================ */
  function allTitlesCatalog() {
    if (BCB.Meta && Array.isArray(BCB.Meta.TITLES) && BCB.Meta.TITLES.length) {
      return BCB.Meta.TITLES;
    }
    return [{ id: 'title_rookie', name: 'はじまりの ゆうしゃ', condition: 'さいしょから もってるよ！', category: 'starter', icon: '🔰', rarity: 'N' }];
  }

  function rewardChipsEl(rw) {
    if (!rw) return null;
    var chips = [];
    if (rw.jewels > 0) chips.push(h('span', { class: 'bm-rw-chip is-jewel', text: '💎 ' + rw.jewels }));
    if (rw.tickets > 0) chips.push(h('span', { class: 'bm-rw-chip is-ticket', text: '🎫 ×' + rw.tickets }));
    if (rw.tenTickets > 0) chips.push(h('span', { class: 'bm-rw-chip is-ticket', text: '🎟️ 10れん×' + rw.tenTickets }));
    if (rw.ssrTickets > 0) chips.push(h('span', { class: 'bm-rw-chip is-ssr', text: '🌟 SSRぜったい×' + rw.ssrTickets }));
    if (rw.urTickets > 0) chips.push(h('span', { class: 'bm-rw-chip is-ur', text: '🌈 URぜったい×' + rw.urTickets }));
    if (rw.shards > 0) chips.push(h('span', { class: 'bm-rw-chip is-shard', text: '🔷 かけら×' + rw.shards }));
    if (rw.titleId && BCB.Meta && BCB.Meta.getTitleName) {
      var tn = BCB.Meta.getTitleName(rw.titleId);
      if (tn) chips.push(h('span', { class: 'bm-rw-chip is-title', text: '👑 しょうごう「' + tn + '」' }));
    }
    return chips.length ? h('div', { class: 'bm-rw-chips' }, chips) : null;
  }

  function openMissionModal(onClose) {
    var activeTab = 'dailies';
    var anyClaimed = false;
    var busy = false;

    return openModal({
      label: 'ミッション ＆ ごほうび',
      cls: 'is-wide is-mission-v3',
      onClose: function () { if (typeof onClose === 'function') onClose({ claimed: anyClaimed }); },
      build: function (panel, close) {
        var topBar = h('div', { class: 'bm-mv-top' });
        var claimBanner = h('div', { class: 'bm-mv-banner', role: 'status' });
        var tabsEl = h('div', { class: 'bm-tabs bm-mv-tabs', role: 'tablist', 'aria-label': 'ミッションの しゅるい' });
        var listWrap = h('div', { class: 'bm-mv-list' });

        function getSum() {
          if (BCB.Meta && typeof BCB.Meta.getMissionSummary === 'function') {
            try { return BCB.Meta.getMissionSummary() || {}; } catch (e) { /* fallback */ }
          }
          return { claimableCount: 0, dailies: [], achievements: [], dexMilestones: [] };
        }
        function normItem(raw) {
          var prog = num(raw.progress !== undefined ? raw.progress : raw.current, 0);
          var target = Math.max(1, num(raw.target !== undefined ? raw.target : raw.goal, 1));
          var claimed = !!(raw.claimed || raw.isClaimed);
          var claimable = !claimed && !!(raw.claimable || raw.canClaim || raw.completed || prog >= target);
          var rew = Object.assign({}, raw.reward || {});
          if (raw.titleId && !rew.titleId) rew.titleId = raw.titleId;
          return {
            id: raw.id || '',
            type: raw.type || '',
            category: raw.category || '',
            icon: raw.icon || '📋',
            name: raw.name || raw.title || 'ミッション',
            progress: Math.min(prog, target),
            target: target,
            claimed: claimed,
            claimable: claimable,
            reward: rew
          };
        }
        function cntClaimable(arr) {
          return (arr || []).filter(function (x) { return normItem(x).claimable; }).length;
        }
        function isV3Highlight(it) {
          if (it.id === 'daily_special') return 'special';
          if (it.type === 'boss_cards' || it.id === 'dex_total_316') return 'boss';
          if (/^ach_(boss_card|boss_summon|boss_clash|overdrive|giant_kill|boss_extreme)/.test(it.id)) return 'boss';
          return '';
        }

        function doClaimAll() {
          if (busy || !BCB.Meta || typeof BCB.Meta.claimAllMissions !== 'function') return;
          busy = true;
          var res = null;
          try { res = BCB.Meta.claimAllMissions(); } catch (e) { res = null; }
          busy = false;
          if (!res || !res.ok || !res.claimedCount) {
            sfx('tap');
            toast(panel, 'うけとれる ごほうびは ないよ！');
            draw();
            return;
          }
          anyClaimed = true;
          sfx('mission_claim');
          sfx('reward', { volume: 0.7 });
          vibrate([30, 35, 50]);
          callVfx('feedback', 3, window.innerWidth / 2, window.innerHeight * 0.3, { attr: 'light' });

          claimBanner.innerHTML = '';
          claimBanner.classList.add('is-show');
          append(claimBanner, [
            h('b', { text: '🎉 ' + res.claimedCount + 'この ごほうびを まとめて ゲット！！' }),
            rewardChipsEl(res.totalRewards),
            Array.isArray(res.newlyUnlockedTitles) && res.newlyUnlockedTitles.length
              ? h('p', {
                  class: 'bm-mv-titles',
                  text: '👑 あたらしい しょうごう：' + res.newlyUnlockedTitles.map(function (tid) {
                    return '「' + ((BCB.Meta && BCB.Meta.getTitleName && BCB.Meta.getTitleName(tid)) || tid) + '」';
                  }).join('・')
                })
              : null
          ]);
          draw();
        }

        function draw() {
          var sum = getSum();
          var dList = Array.isArray(sum.dailies) ? sum.dailies : [];
          var aList = Array.isArray(sum.achievements) ? sum.achievements : [];
          var xList = Array.isArray(sum.dexMilestones) ? sum.dexMilestones : [];
          var totalClaim = typeof sum.claimableCount === 'number'
            ? sum.claimableCount
            : (cntClaimable(dList) + cntClaimable(aList) + cntClaimable(xList));

          topBar.innerHTML = '';
          var claimBtn = button(
            totalClaim > 0 ? ('まとめて うけとる！（' + totalClaim + 'こ）') : 'ぜんぶ うけとりずみ！',
            totalClaim > 0 ? 'is-primary' : '',
            doClaimAll,
            totalClaim > 0 ? '🎁' : '✅'
          );
          claimBtn.disabled = totalClaim <= 0;
          append(topBar, [
            h('b', { class: 'bm-mv-lead', text: totalClaim > 0 ? ('✨ クリアした ミッションが ' + totalClaim + 'こ あるよ！') : 'まいにち スペシャルや ボスじっせきに ちょうせんしよう！' }),
            claimBtn
          ]);

          var tabDefs = [
            ['dailies', '📅 デイリー (' + dList.length + ')', cntClaimable(dList)],
            ['achievements', '🏅 じっせき (' + aList.length + ')', cntClaimable(aList)],
            ['dexMilestones', '📖 ずかん ごほうび', cntClaimable(xList)]
          ];
          tabsEl.innerHTML = '';
          tabDefs.forEach(function (t) {
            tabsEl.appendChild(h('button', {
              class: 'bm-tab bm-mv-tab',
              role: 'tab',
              'aria-selected': String(activeTab === t[0]),
              onclick: function () { activeTab = t[0]; listWrap.scrollTop = 0; sfx('tap'); draw(); }
            },
              h('span', { text: t[1] }),
              t[2] > 0 ? h('span', { class: 'bm-mv-badge', text: String(t[2]) }) : null));
          });

          var rawArr = activeTab === 'dailies' ? dList : (activeTab === 'achievements' ? aList : xList);
          var items = rawArr.map(normItem);
          items.sort(function (a, b) {
            var pa = a.claimable ? 0 : a.claimed ? 2 : 1;
            var pb = b.claimable ? 0 : b.claimed ? 2 : 1;
            if (pa !== pb) return pa - pb;
            if (activeTab === 'dailies') {
              if (a.id === 'daily_special') return -1;
              if (b.id === 'daily_special') return 1;
            }
            var ha = isV3Highlight(a) ? 0 : 1;
            var hb = isV3Highlight(b) ? 0 : 1;
            return ha - hb;
          });

          listWrap.innerHTML = '';
          var frag = document.createDocumentFragment();
          items.forEach(function (it) {
            var pct = Math.min(100, Math.round((it.progress / it.target) * 100));
            var hl = isV3Highlight(it);
            var sideEl = it.claimable
              ? button('うけとる！', 'is-primary is-sm-claim', doClaimAll, '🎁')
              : it.claimed
                ? h('span', { class: 'bm-mv-done', text: '✅ クリアずみ' })
                : h('span', { class: 'bm-mv-prog', text: it.progress + ' / ' + it.target });

            frag.appendChild(h('div', {
              class: 'bm-mv-row' + (it.claimable ? ' is-ready' : '') + (it.claimed ? ' is-claimed' : '') + (hl ? ' is-hl-' + hl : '')
            },
              h('div', { class: 'bm-mv-main' },
                h('div', { class: 'bm-mv-trow' },
                  h('span', { class: 'bm-mv-ico', 'aria-hidden': 'true', text: it.icon }),
                  hl === 'special' ? h('span', { class: 'bm-v3-pill is-special', text: '🎯 きょうの スペシャル！' }) : null,
                  hl === 'boss' ? h('span', { class: 'bm-v3-pill', text: '👑 ボス' }) : null,
                  h('b', { text: it.name }),
                  it.claimable ? h('span', { class: 'bm-mv-clear-tag', text: 'CLEAR!' }) : null),
                h('div', { class: 'bm-ms-bar' }, h('div', { class: 'bm-ms-bar-fill' + (pct >= 100 ? ' is-full' : ''), style: 'width:' + pct + '%' })),
                rewardChipsEl(it.reward)),
              h('div', { class: 'bm-mv-side' }, sideEl)));
          });
          listWrap.appendChild(frag);
        }

        append(panel, [
          h('h2', { text: '📋 ミッション ＆ ごほうび' }),
          topBar,
          claimBanner,
          tabsEl,
          listWrap,
          h('div', { class: 'bm-row' }, closeButton('とじる', '', close))
        ]);
        draw();
      }
    });
  }

  function openTitleModal(onClose) {
    var side = 'p1';
    var cat = 'all';      // 'all' | 'boss' | 'battle' | 'dex' | 'other'
    var onlyOwned = false;
    var busy = false;

    return openModal({
      label: 'しょうごう を えらぶ',
      cls: 'is-wide is-title-v3',
      onClose: onClose,
      build: function (panel, close) {
        var topBar = h('div', { class: 'bm-tv-top' });
        var catRail = h('div', { class: 'bm-rail bm-tv-cats is-fade-right', role: 'tablist', 'aria-label': 'しょうごう の しゅるい' });
        var previewBox = h('div', { class: 'bm-tv-preview' });
        var gridWrap = h('div', { class: 'bm-tv-grid-wrap' });

        function catOf(t) {
          if (t.category === 'boss' || t.rarity === 'BOSS') return 'boss';
          if (t.category === 'battle' || t.category === 'fusion') return 'battle';
          if (t.category === 'dex' || t.category === 'tribe') return 'dex';
          return 'other';
        }

        function draw() {
          var st = readState();
          var titlesState = st.titles || {};
          var unlocked = Array.isArray(titlesState.unlocked) ? titlesState.unlocked : ['title_rookie'];
          var equippedMap = titlesState.equipped || { p1: 'title_rookie', p2: 'title_rookie' };
          var curEqId = equippedMap[side] || 'title_rookie';
          var all = allTitlesCatalog();
          var curMeta = null;
          for (var i = 0; i < all.length; i++) if (all[i].id === curEqId) { curMeta = all[i]; break; }
          curMeta = curMeta || all[0];

          topBar.innerHTML = '';
          append(topBar, [
            h('div', { class: 'bm-tv-p-seg' },
              h('button', {
                class: 'bm-tv-pbtn is-p1',
                'aria-pressed': String(side === 'p1'),
                onclick: function () { side = 'p1'; sfx('tap'); draw(); },
                text: '🔵 プレイヤー1'
              }),
              h('button', {
                class: 'bm-tv-pbtn is-p2',
                'aria-pressed': String(side === 'p2'),
                onclick: function () { side = 'p2'; sfx('tap'); draw(); },
                text: '🟠 プレイヤー2'
              })),
            h('div', { class: 'bm-tv-right' },
              h('span', { class: 'bm-tv-cnt', text: '👑 ' + unlocked.length + ' / ' + all.length }),
              h('button', {
                class: 'bm-tv-own-btn',
                'aria-pressed': String(onlyOwned),
                onclick: function () { onlyOwned = !onlyOwned; sfx('tap'); draw(); },
                text: onlyOwned ? 'もってる だけ' : 'ぜんぶ みせる'
              }))
          ]);

          var cLeft = catRail.scrollLeft;
          catRail.innerHTML = '';
          [
            ['all', '🌟 ぜんぶ'],
            ['boss', '👑 ボス・きわみ'],
            ['battle', '⚔️ バトル'],
            ['dex', '📖 ずかん'],
            ['other', '🗼 タワー・ほか']
          ].forEach(function (it) {
            catRail.appendChild(h('button', {
              class: 'bm-fchip is-tv-cat' + (it[0] === 'boss' ? ' is-boss-chip' : ''),
              role: 'tab',
              'aria-selected': String(cat === it[0]),
              onclick: function () { cat = it[0]; gridWrap.scrollTop = 0; sfx('tap'); draw(); },
              text: it[1]
            }));
          });
          catRail.scrollLeft = cLeft;

          previewBox.innerHTML = '';
          previewBox.className = 'bm-tv-preview ' + (side === 'p2' ? 'is-p2' : 'is-p1') + (curMeta.rarity === 'BOSS' ? ' is-boss-plate' : '');
          append(previewBox, [
            h('small', { text: (side === 'p2' ? 'プレイヤー2' : 'プレイヤー1') + ' が いま つけている しょうごう（VSがめんに でるよ！）' }),
            h('div', { class: 'bm-tv-plate' },
              h('span', { 'aria-hidden': 'true', text: curMeta.icon || '⚔️' }),
              h('b', { text: curMeta.name }),
              curMeta.rarity === 'BOSS' ? h('span', { class: 'bm-v3-pill', text: 'BOSS' }) : null)
          ]);

          var list = all.filter(function (t) {
            if (onlyOwned && unlocked.indexOf(t.id) < 0) return false;
            if (cat !== 'all' && catOf(t) !== cat) return false;
            return true;
          });
          list.sort(function (a, b) {
            var ea = a.id === curEqId ? 0 : (unlocked.indexOf(a.id) >= 0 ? 1 : 2);
            var eb = b.id === curEqId ? 0 : (unlocked.indexOf(b.id) >= 0 ? 1 : 2);
            if (ea !== eb) return ea - eb;
            return (rarityRank(b.rarity) - rarityRank(a.rarity));
          });

          gridWrap.innerHTML = '';
          var grid = h('div', { class: 'bm-tv-grid' });
          var frag = document.createDocumentFragment();
          list.forEach(function (t) {
            var has = unlocked.indexOf(t.id) >= 0;
            var isEq = t.id === curEqId;
            var isBossT = t.rarity === 'BOSS';
            var tColor = (t.rarity && RARITY_COLOR[t.rarity]) || '#4d60c2';

            frag.appendChild(h('button', {
              class: 'bm-tv-card' + (has ? ' is-open' : ' is-lock') + (isEq ? ' is-equipped' : '') + (isBossT ? ' is-boss-title' : ''),
              style: has && !isEq ? ('--tc:' + tColor) : null,
              disabled: !has,
              'aria-pressed': has ? String(isEq) : null,
              onclick: function () {
                if (busy || !has || isEq) return;
                busy = true;
                var res = null;
                try {
                  if (BCB.Meta && typeof BCB.Meta.equipTitle === 'function') res = BCB.Meta.equipTitle(side, t.id);
                  else {
                    var curSt = readState();
                    curSt.titles = curSt.titles || { unlocked: unlocked.slice(), equipped: { p1: 'title_rookie', p2: 'title_rookie' } };
                    curSt.titles.equipped[side] = t.id;
                    BCB.Save.save(curSt);
                    res = { ok: true };
                  }
                } catch (e) { res = null; }
                busy = false;
                if (res && res.ok !== false) {
                  sfx('select');
                  vibrate(20);
                  draw();
                  toast(panel, '👑「' + t.name + '」を そうび したよ！');
                }
              }
            },
              h('div', { class: 'bm-tv-ctop' },
                h('span', { class: 'bm-tv-ico', 'aria-hidden': 'true', text: isEq ? '⭐' : (has ? (t.icon || '🎖️') : '🔒') }),
                isBossT ? h('span', { class: 'bm-v3-pill', text: 'BOSS' }) : null,
                isEq ? h('span', { class: 'bm-tv-eq', text: 'そうびちゅう' })
                  : (has ? h('span', { class: 'bm-tv-can', text: 'タップで そうび' }) : h('span', { class: 'bm-tv-lock', text: 'まだ' }))),
              h('b', { class: 'bm-tv-name', text: t.name }),
              t.condition ? h('small', { class: 'bm-tv-cond', text: t.condition }) : null));
          });
          grid.appendChild(frag);
          gridWrap.appendChild(grid);
        }

        append(panel, [
          h('h2', { text: '👑 しょうごう（ぜん ' + allTitlesCatalog().length + 'しゅるい）' }),
          topBar,
          catRail,
          previewBox,
          gridWrap,
          h('div', { class: 'bm-row' }, closeButton('とじる', 'is-primary', close))
        ]);
        draw();
      }
    });
  }

  /* ============================================================
   * 10. 見た目（v3.0 超軽量シルエット・48px以上保証・端フェード・SVGゼロ）
   * ============================================================ */
  function injectStyle() {
    if (document.getElementById('bcb-meta-style')) return;
    document.head.appendChild(h('style', { id: 'bcb-meta-style', text: CSS }));
  }

  var CSS = [
    /* 48px未満になりやすい外部称号札の安全補強（ホーム・対戦準備の称号ボタンも48px以上保証） */
    '.bx-title-tag,.bx-pl-title{min-height:48px!important;min-width:48px!important;display:inline-flex!important;align-items:center!important}',
    '.bm-root{--ink:#0a0f2e;--navy:#141d52;--line:#3a4aa0;--yel:#ffd21f;--pc:#2f8bff;position:absolute;inset:0;box-sizing:border-box;padding:max(14px,env(safe-area-inset-top,14px)) max(18px,env(safe-area-inset-right,18px)) max(14px,env(safe-area-inset-bottom,14px)) max(18px,env(safe-area-inset-left,18px));overflow:hidden;display:flex;flex-direction:column;gap:8px;color:#fff;background:radial-gradient(120% 90% at 50% 0,#27379a 0,#141d52 48%,#0a0f2e 100%);font-family:"Noto Sans JP","Hiragino Sans",Roboto,sans-serif;font-weight:700;font-size:18px;line-height:1.42;word-break:keep-all;overflow-wrap:anywhere;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;touch-action:none}',
    '.bm-root *{box-sizing:border-box}.bm-root h1,.bm-root h2,.bm-root h3,.bm-root p,.bm-root ul,.bm-root blockquote{margin:0;padding:0}:where(.bm-root) :where(button){font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation}.bm-root :focus-visible{outline:4px solid #fff;outline-offset:3px}',
    '.bm-root input{font:inherit;font-size:16px;-webkit-user-select:text;user-select:text}',
    '.bm-root h1{font-size:25px;font-weight:900;letter-spacing:.03em}.bm-root h2{font-size:22px;font-weight:900;line-height:1.3;text-wrap:balance}.bm-root h3{font-size:15px;color:#b9c6ff}',
    '.bm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}',
    '.bm-root .bm-btn{min-height:52px;min-width:52px;padding:8px 16px;border-radius:16px;background:#2c3c92;box-shadow:0 4px 0 #131b4d;font-size:18px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:8px;line-height:1.2;transition:transform .11s ease-out,box-shadow .11s ease-out}.bm-root .bm-btn:active:not(:disabled){transform:translateY(3px) scale(.97);box-shadow:0 1px 0 #131b4d}',
    '.bm-root .bm-btn.is-primary{background:var(--yel);color:var(--ink);box-shadow:0 4px 0 #b07800}.bm-root .bm-btn.is-primary:active:not(:disabled){box-shadow:0 1px 0 #b07800}.bm-root .bm-btn.is-big{min-height:70px;min-width:240px;font-size:23px}.bm-root .bm-btn:disabled{background:#39406b;color:#a9b0d4;box-shadow:none;cursor:default}.bm-ico{font-size:1.12em;line-height:1}',
    '.bm-root .bm-btn.is-shard-btn{background:#2d7ff9;color:#fff;box-shadow:0 4px 0 #11439c}.bm-root .bm-btn.is-boss-cta{background:linear-gradient(135deg,#ff1e56,#ff7a1f);color:#fff;border:2px solid #ffd700;box-shadow:0 4px 0 #7a0926}.bm-root .bm-btn.is-boss-cta.is-p2{background:linear-gradient(135deg,#ff8a1f,#ff2e63);box-shadow:0 4px 0 #7a2909}',
    '.bm-root .bm-btn.is-fav-btn{width:100%;background:#1d2a72;border:3px solid #5b70d8;color:#fff;box-shadow:0 4px 0 #0d1440}.bm-root .bm-btn.is-fav-btn.is-on{background:linear-gradient(135deg,#ffd21f,#ff9d1c);color:#0a0f2e;border-color:#fff;box-shadow:0 4px 0 #9c6200}',
    '.bm-root .bm-btn.is-reward{position:relative;background:#233180;border:3px solid #ffd21f;color:#fff;font-size:16px;padding:6px 14px;flex:none}.bm-root .bm-btn.is-reward.is-has-claim{background:linear-gradient(135deg,#ffd21f,#ff9d1c);color:#0a0f2e;border-color:#fff;animation:bm-pulse 1.8s infinite}',
    '.bm-root .bm-btn.is-more-btn{min-height:62px;min-width:280px;font-size:19px}',
    '.bm-badge-dot{position:absolute;right:-8px;top:-8px;min-width:28px;height:28px;padding:0 6px;border-radius:99px;background:#ff2e63;color:#fff;border:3px solid #fff;font-size:15px;font-weight:900;display:grid;place-items:center}.bm-badge-dot[hidden]{display:none}',
    '.bm-v3-pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:99px;background:linear-gradient(135deg,#2a041a,#b80d3a 60%,#ffd700);border:1.5px solid #ffd700;color:#fff9d6;font-size:12px;font-weight:900;line-height:1.2;white-space:nowrap}.bm-v3-pill.is-special{background:linear-gradient(135deg,#7a2bc4,#ff9d1c);border-color:#ffe680}',
    '.bm-row{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}.bm-row.is-left{justify-content:flex-start}.bm-empty{margin:auto;text-align:center;display:grid;gap:24px;justify-items:center}',
    '.bm-empty-filter{margin:24px auto;padding:28px;border-radius:20px;background:#0d1440;text-align:center;display:grid;gap:16px;justify-items:center;max-width:460px}',
    '.bm-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:6px 8px 14px;margin:0 -8px;scrollbar-width:none}.bm-scroll::-webkit-scrollbar{display:none}.bm-scroll *{touch-action:pan-y}',
    '.bm-head{display:flex;align-items:center;gap:14px;min-height:54px;flex:none}.bm-head h1{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.bm-toast{position:absolute;left:50%;bottom:max(22px,env(safe-area-inset-bottom,22px));transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:14px;width:max-content;max-width:calc(100% - 36px);padding:12px 20px;border-radius:20px;background:#fff;color:var(--ink);font-size:18px;font-weight:900;box-shadow:0 10px 30px rgba(0,0,0,.45);animation:bm-up .22s ease-out}.bm-toast .bm-btn{color:#fff;font-size:16px;flex:none}',
    /* 横スクロール右端フェードヒント（検見監査・低1） */
    '.is-fade-right{padding-right:28px;-webkit-mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 28px),transparent 100%);mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 28px),transparent 100%)}',
    /* カード ＆ 小カード簡潔化（P1-1, P1-2） */
    '.bm-cardbox{position:relative;width:100%;aspect-ratio:5/7;container-type:inline-size}.bm-cardbox>*{width:100%!important;height:100%!important;max-width:none!important;margin:0!important;word-break:normal;overflow-wrap:normal}.bm-cardbox .bx-power{white-space:nowrap}.bm-cardbox .bx-emblem,.bm-av-emblem{display:none!important}',
    '.bm-cardbox.is-compact .bx-name,.bm-cardbox.is-compact .bx-skill,.bm-cardbox.is-compact .bx-tribe,.bm-cardbox.is-compact .bx-kira-tag,.bm-cardbox.is-compact .bm-card-name{display:none!important}',
    '.bm-cardbox .bx-card[data-rarity=UR] .bx-skill,.bm-cardbox .bx-card[data-rarity=LR] .bx-skill,.bm-cardbox .bx-card[data-rarity=BOSS] .bx-skill{font-size:8.5cqw}.bm-cardbox .bx-card[data-rarity=UR] .bx-power,.bm-cardbox .bx-card[data-rarity=LR] .bx-power,.bm-cardbox .bx-card[data-rarity=BOSS] .bx-power{font-size:18cqw;padding-right:1.5cqw}',
    '.bm-card{position:relative;overflow:hidden;border-radius:7cqw;border:3cqw solid #4da6ff;background:#101742}.bm-card[data-rarity=N]{border-color:#95a5a6}.bm-card[data-rarity=SR]{border-color:#b366ff}.bm-card[data-rarity=SSR]{border-color:#ffc83d}.bm-card[data-rarity=UR]{border-color:#ff66cc}.bm-card[data-rarity=LR]{border-color:#ff2e63}.bm-card[data-rarity=BOSS],.bm-card.is-boss-card{border:3.6cqw solid #ffd700;background:linear-gradient(170deg,#24061a,#090312);box-shadow:inset 0 0 0 1.4cqw #ff1e56}',
    '.bm-card-boss-crest{position:absolute;left:50%;top:2cqw;transform:translateX(-50%);z-index:4;padding:1cqw 5cqw;border-radius:99px;background:linear-gradient(90deg,#ffd700,#ff4d6d);color:#1a040e;font-size:8cqw;font-weight:900;white-space:nowrap}',
    '.bm-card-ph{position:absolute;inset:0;display:grid;place-items:center;font-size:44cqw}.bm-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}.bm-art.is-missing{display:none}',
    '.bm-av-tint{position:absolute;inset:0;pointer-events:none;z-index:1}',
    '.bm-card-cost{position:absolute;left:2cqw;top:2cqw;z-index:2;width:22cqw;height:22cqw;border-radius:50%;display:grid;place-items:center;background:#0b6cff;border:1.5cqw solid #fff;font-size:14cqw;font-weight:900;line-height:1;color:#fff}.bm-card-elem{position:absolute;right:2cqw;top:2cqw;z-index:2;width:20cqw;height:20cqw;border-radius:50%;display:grid;place-items:center;font-size:12cqw;line-height:1;border:1.5cqw solid #fff}',
    '.bm-card-foot{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:9cqw 3cqw 3cqw;display:grid;grid-template-columns:auto 1fr;align-items:end;column-gap:3cqw;color:#fff;background:linear-gradient(transparent,rgba(6,9,32,.92) 38%)}.bm-card-rare{font-size:10cqw;font-weight:900;color:#ffe680}.bm-card[data-rarity=LR] .bm-card-rare,.bm-card[data-rarity=BOSS] .bm-card-rare{color:#ff6b8b}.bm-card-power{font-size:19cqw;font-weight:900;line-height:1;text-align:right;text-shadow:0 0 1.5cqw #000,0 1cqw 0 #000}.bm-card-name{grid-column:1/3;font-size:8.4cqw;line-height:1.2;text-align:center;font-weight:900}',
    /* P1-11 & P1-13: 超軽量シルエット（7重filter廃止・形くっきり・？は右上隅へ小さく配置） */
    '.is-secret .bm-card{border-color:#4a5598;border-style:dashed;background:#0d1438}.is-boss-secret .bm-card{border-color:#ff4778;background:#1f091d}.is-secret .bm-secret-veil{box-shadow:inset 0 0 7cqw rgba(140,170,255,.6)}.is-boss-secret .bm-secret-veil{box-shadow:inset 0 0 8cqw rgba(255,90,140,.7)}',
    '.is-secret .bm-art{filter:brightness(.5) contrast(1.12)}',
    '.bm-secret-veil{position:absolute;inset:0;z-index:1;background:linear-gradient(180deg,rgba(14,22,68,.08),rgba(10,15,46,.34));pointer-events:none}',
    '.bm-secret-q{position:absolute;right:5cqw;top:5cqw;z-index:3;width:22cqw;height:22cqw;border-radius:50%;display:grid;place-items:center;background:rgba(10,15,46,.82);border:1.5cqw solid rgba(255,255,255,.7);font-size:13cqw;font-weight:900;color:#ffe680;line-height:1;pointer-events:none}',
    '.bm-secret-boss-tag{position:absolute;left:5cqw;top:5cqw;z-index:3;padding:1.5cqw 4.5cqw;border-radius:99px;background:rgba(184,13,58,.9);border:1cqw solid #ffd700;color:#fff7c2;font-size:7.8cqw;font-weight:900;pointer-events:none}',
    '.bm-secret-hint{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:3cqw 2cqw;background:rgba(10,15,46,.88);text-align:center;font-size:max(11px,8.5cqw);line-height:1.2;color:#dce5ff}',
    /* モーダル */
    '.bm-backdrop{position:fixed;z-index:9000;height:100dvh;align-items:center;justify-content:center;background:rgba(5,8,28,.82);animation:bm-fade .16s ease-out}',
    '.bm-panel{position:relative;width:min(1020px,100%);max-height:100%;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none;border-radius:28px;padding:22px;background:#1b2768;border:4px solid #5b70d8;display:flex;flex-direction:column;gap:16px;outline:0;animation:bm-in .22s cubic-bezier(.2,.9,.3,1.15)}.bm-panel>h2{padding-right:72px}.bm-panel.is-title-v3>h2{min-height:56px;display:flex;align-items:center;flex:none}',
    '.bm-panel.is-wide{width:min(960px,100%)}.bm-panel.is-boss-swap{width:min(720px,100%)}',
    '.bm-root .bm-close{position:absolute;right:14px;top:14px;z-index:6;width:58px;height:58px;border-radius:18px;background:#fff;color:var(--ink);font-size:26px;font-weight:900;display:grid;place-items:center}',
    '.bm-panel.is-ask{width:min(620px,100%);text-align:center;padding-top:64px}',
    '.bm-panel.is-detail{flex-direction:row;align-items:flex-start;gap:24px}.bm-panel.is-boss{flex-direction:column;gap:14px}',
    '.bm-boss-modal-wrap{display:flex;flex-direction:column;gap:14px;width:100%}',
    '.bm-boss-mhead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-right:66px}',
    '.bm-boss-view-toggle{display:inline-flex;gap:6px;padding:4px;border-radius:16px;background:#0a0f2e;border:2px solid #ffd700}',
    '.bm-root .bm-bv-btn{min-height:48px;padding:6px 16px;border-radius:12px;font-size:16px;font-weight:900;color:#d6e1ff;white-space:nowrap}.bm-root .bm-bv-btn[aria-selected=true]{background:linear-gradient(135deg,#ffd21f,#ff7a1f);color:#14040d}',
    '.bm-boss-cols{display:flex;align-items:flex-start;gap:24px;width:100%}',
    '.bm-show{flex:0 0 min(300px,36%);display:grid;gap:12px;justify-items:center}.bm-show>*{width:100%}.bm-show.is-card-view{flex-basis:min(310px,38%)}.bm-tip{text-align:center;font-size:15px;color:#ffe680}',
    '.bm-info{flex:1;min-width:0;display:grid;gap:12px;align-content:start}.bm-detail-head{display:flex;align-items:center;gap:10px;padding-right:66px;flex-wrap:wrap}.bm-boss-mhead .bm-detail-head{padding-right:0}.bm-detail-num{padding:2px 10px;border-radius:8px;background:#0a0f2e;color:#9eb3ff;font-size:14px;font-variant-numeric:tabular-nums}',
    '.bm-panel.is-boss .bm-show:not(.is-card-view){flex-basis:42%}.bm-bosscard{position:relative;aspect-ratio:16/9;border-radius:20px;overflow:hidden;border:4px solid #ff5a4d;background:#2b0d2f}.bm-boss-title-rw{text-align:center;padding:8px 12px;border-radius:12px;background:#0d1440;color:#ffe680;font-size:15px}.bm-boss-title-rw.is-ex{border:2px solid #ffd700;background:#2a0b24;color:#fff2a6}',
    '.bm-boss-deck-box,.bm-boss-acquire{padding:12px 14px;border-radius:16px;background:linear-gradient(135deg,#2a0b26,#101748);border:2px solid #ffd700;display:grid;gap:10px}.bm-boss-deck-box small{font-size:14px;color:#ffe680}',
    '.bm-boss-weak-row{display:grid;gap:6px}.bm-boss-weak-row small{font-size:14px;color:#b9c6ff}',
    '.bm-swap-lead{font-size:17px;color:#dce5ff;line-height:1.5}.bm-swap-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.bm-swap-opt{padding:14px;border-radius:20px;background:#0d1440;border:3px solid #ffd700;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center}.bm-swap-opt .bm-cardbox{max-width:170px}.bm-swap-opt b{font-size:17px}.bm-swap-opt small{font-size:14px;color:#c9d6ff}.bm-swap-cta{width:100%;min-height:48px;display:grid;place-items:center;padding:6px 10px;border-radius:12px;background:#ffd21f;color:#0a0f2e;font-size:16px;font-weight:900}',
    '.bm-chips{display:flex;flex-wrap:wrap;gap:8px}.bm-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:99px;background:#0d1440;border:2.5px solid var(--c,#8496ee);font-size:15px}.bm-chip.is-miss{border-color:#ff5a4d;color:#ffb9b3}.bm-chip.is-sub{border-color:#35d07f;color:#b8ffdb}.bm-chip.is-boss-chip{border-color:#ffd700;background:#320922;color:#fff3b0}',
    '.bm-stats{display:flex;gap:10px}.bm-stats>div{flex:1;padding:8px 14px;border-radius:16px;background:#0d1440}.bm-stats small,.bm-skill small,.bm-serif small,.bm-hint small,.bm-evo-box small{display:block;font-size:14px;color:#b9c6ff}.bm-stats b{font-size:26px;font-weight:900;line-height:1.15;font-variant-numeric:tabular-nums}',
    '.bm-serif{padding:10px 16px!important;border-radius:16px;background:#fff;color:var(--ink)}.bm-serif small{color:#4b568f}.bm-serif p{font-size:18px;font-weight:900}.bm-skill b{font-size:18px}.bm-hint{font-size:18px}',
    '.bm-evo-box{padding:10px 14px;border-radius:14px;background:#0d1440;display:grid;gap:8px}.bm-evo-row{display:flex;flex-wrap:wrap;gap:8px}.bm-root .bm-evo-link{min-height:52px;padding:6px 14px;border-radius:12px;background:#243384;border:2px solid #5f75e8;font-size:15px;font-weight:900}',
    '.bm-lb-box{padding:12px 14px;border-radius:16px;background:#0d1440;border:2px solid #3a4aa0;display:grid;gap:8px;justify-items:start}.bm-lb-max{color:#ffd21f;font-size:17px}.bm-lb-note,.bm-ex-note{font-size:14px;color:#c9d2ff}',
    '.bm-recipe{padding:10px 14px;border-radius:16px;border:3px solid #ff8fe0;display:grid;gap:8px}.bm-recipe-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
    '.bm-rel-fusions{display:flex;flex-wrap:wrap;gap:8px}.bm-root .bm-rel-fbtn{min-height:52px;padding:6px 12px;border-radius:12px;background:#0d1440;border:2px solid #6b4c9a;font-size:14px;font-weight:900;color:#d6dfff}.bm-root .bm-rel-fbtn.is-own{border-color:#ff8fe0;color:#fff;background:#3a1d6e}',
    '.bm-exchange{display:grid;gap:12px;justify-items:start}.bm-exchange-btns{display:flex;flex-wrap:wrap;gap:10px}.bm-exchange .bm-row{justify-content:flex-start}.bm-ask{font-size:18px;color:#ffe680}',
    /* ボス詳細 */
    '.bm-boss-dtabs{display:flex;gap:8px}.bm-root .bm-boss-dtab{flex:1;min-height:52px;padding:6px 10px;border-radius:14px;background:#0d1440;border:3px solid #3a4aa0;font-size:16px;font-weight:900}.bm-root .bm-boss-dtab[aria-selected=true]{background:#fff;color:var(--ink);border-color:#fff}',
    '.bm-boss-attrs{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.bm-gimmick-list{display:grid;gap:8px}.bm-gimmick-card{padding:10px 14px;border-radius:14px;background:#0d1440;border-left:5px solid #ffd21f;display:grid;gap:3px}.bm-gimmick-card b{font-size:16px;color:#ffd21f}.bm-gimmick-card p{font-size:14px}.bm-gimmick-card small{font-size:13px;color:#8ef5c0}',
    '.bm-moves{list-style:none;display:grid;gap:8px}.bm-moves li{padding:10px 14px;border-radius:14px;background:#0d1440;display:grid;gap:4px;border:2px solid #2d3d8e}.bm-moves li.is-heavy{border-color:#ff5a4d;background:#2a122e}',
    '.bm-move-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bm-move-turn{padding:2px 8px;border-radius:8px;background:#243384;font-size:13px;color:#c9d2ff}.bm-move-pow{margin-left:auto;color:#ffd21f;font-variant-numeric:tabular-nums}.bm-move-desc{font-size:14px;color:#d8e0ff}',
    /* 3Dの傾き */
    /* 王冠はカードの上へ はみ出すので、カード側の描画の切り取りを外し、上に余白を取る */
    '.bm-tilt-host.has-crest{padding:30px 0 12px}.has-crest+.bm-tip{position:relative;z-index:1}.bm-zcard .bx-boss-crest,.bm-zcard .bx-lr-crown{display:none}.bm-tilt-host.has-crest .bx-card{contain:layout style!important}',
    '.bm-tilt-host{perspective:920px;touch-action:none;cursor:grab}.bm-tilt{position:relative;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));will-change:transform}.bm-tilt .bx-holo,.bm-tilt .bx-glare,.bm-tilt .bx-glit{display:none}.bm-holo-clip{position:absolute;inset:0;overflow:hidden;border-radius:20px;pointer-events:none;-webkit-mask-image:radial-gradient(circle at 50% 42%,rgba(0,0,0,.18) 0%,rgba(0,0,0,.18) 38%,rgba(0,0,0,1) 75%);mask-image:radial-gradient(circle at 50% 42%,rgba(0,0,0,.18) 0%,rgba(0,0,0,.18) 38%,rgba(0,0,0,1) 75%)}',
    '.bm-holo{position:absolute;inset:-70%;opacity:var(--ho,.09);mix-blend-mode:color-dodge;transition:opacity 200ms ease-out;transform:translate3d(calc(var(--nx,0)*-28%),calc(var(--ny,0)*-28%),0);background:repeating-linear-gradient(118deg,transparent 0% 10%,#ffd23f 17%,#4dff9a 24%,#3fc8ff 31%,#ff5cd6 38%,transparent 48% 58%)}.bm-glare{position:absolute;inset:-60%;opacity:var(--gl,.10);mix-blend-mode:overlay;transition:opacity 200ms ease-out;transform:translate3d(calc(var(--nx,0)*30%),calc(var(--ny,0)*30%),0);background:radial-gradient(circle at 50% 50%,rgb(255 255 255 / .85) 0%,rgb(255 255 255 / .24) 24%,transparent 54%)}',
    '.bm-tilt[data-rarity=N]{--ho:.06;--gl:.08;--ho-t:.18;--gl-t:.20}.bm-tilt[data-rarity=R]{--ho:.09;--gl:.10;--ho-t:.22;--gl-t:.24}.bm-tilt[data-rarity=SR]{--ho:.10;--gl:.11;--ho-t:.24;--gl-t:.24}.bm-tilt[data-rarity=SR] .bm-holo{background:repeating-linear-gradient(118deg,transparent 0% 12%,#e8b4ff 20%,#ff7ad9 28%,transparent 38% 54%)}.bm-tilt[data-rarity=SSR]{--ho:.11;--gl:.12;--ho-t:.27;--gl-t:.24}.bm-tilt[data-rarity=SSR] .bm-holo{background:repeating-linear-gradient(118deg,transparent 0% 12%,#fff4b0 20%,#ffc83d 28%,#ff8c00 35%,transparent 46% 58%)}.bm-tilt[data-rarity=UR]{--ho:.12;--gl:.13;--ho-t:.30;--gl-t:.28}.bm-tilt[data-rarity=LR]{--ho:.12;--gl:.14;--ho-t:.32;--gl-t:.32}.bm-tilt[data-rarity=BOSS]{--ho:.12;--gl:.14;--ho-t:.32;--gl-t:.32}.bm-tilt[data-rarity=BOSS] .bm-holo{background:repeating-linear-gradient(122deg,transparent 0% 10%,rgb(255 204 64 / .75) 14%,rgb(255 248 205 / .88) 16%,rgb(212 68 96 / .42) 19%,transparent 25% 36%)}',
    '.bm-tilt[data-kira="2"]{--kb:.005}.bm-tilt[data-kira="3"]{--kb:.01}.bm-tilt[data-kira="4"]{--kb:.015}.bm-tilt[data-kira="5"]{--kb:.02}.bm-tilt-host:is(.is-tilting,:active) .bm-holo,.bm-tilt.is-tilting .bm-holo{opacity:min(.32,calc(var(--ho-t,.22) + var(--kb,0)))}.bm-tilt-host:is(.is-tilting,:active) .bm-glare,.bm-tilt.is-tilting .bm-glare{opacity:var(--gl-t,.24)}',
    /* ずかん上部＆コンパクト絞り込み（P2-12解消） */
    '.bm-wallet{display:flex;gap:8px;align-items:center}.bm-starbox,.bm-shardbox{min-height:48px;padding:4px 14px;border-radius:99px;background:#0a0f2e;border:3px solid #ffd21f;font-size:18px;font-weight:900;display:grid;place-items:center;font-variant-numeric:tabular-nums;white-space:nowrap}.bm-starbox.is-ready{background:#ffd21f;color:#0a0f2e}.bm-shardbox{border-color:#4da6ff}',
    '.bm-ztop{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:none}.bm-tabs{display:flex;gap:8px;flex:0 0 auto}.bm-root .bm-tab{min-height:50px;padding:6px 16px;border-radius:14px;background:#2c3c92;font-size:17px;font-weight:900;white-space:nowrap}.bm-root .bm-tab[aria-selected=true]{background:#fff;color:var(--ink)}',
    '.bm-prog{flex:1;min-width:170px;display:grid;gap:3px}.bm-prog-track{height:12px;border-radius:99px;background:#0a0f2e;border:2px solid #3a4aa0;overflow:hidden}.bm-prog-fill{width:100%;height:100%;background:linear-gradient(90deg,#35d07f,#ffd21f);transform-origin:left center;transform:scaleX(0);transition:transform .25s ease-out}.bm-prog-text{font-size:14px;color:#d9e2ff;font-variant-numeric:tabular-nums}',
    '.bm-zfilters{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;flex:none;min-width:0;max-width:100%}.bm-zfilters[hidden]{display:none}',
    '.bm-zquick-row{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;min-width:0}',
    '.bm-zquick-row .bm-rail{flex:1 1 420px;min-width:0}.bm-zquick-row .bm-zmeta{margin-left:auto}',
    '.bm-zdrawer{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;padding:8px 10px;border-radius:16px;background:rgba(10,15,46,.72);border:2px solid #3a4aa0}.bm-zdrawer[hidden]{display:none}',
    '.bm-rail{display:flex;align-items:center;gap:7px;overflow-x:auto;overscroll-behavior-x:contain;touch-action:pan-x;scrollbar-width:none;padding:2px 0}.bm-rail::-webkit-scrollbar{display:none}.bm-rail *{touch-action:pan-x}',
    '.bm-rail-label{flex:none;font-size:13px;color:#b9c6ff;padding:0 4px}.bm-rail-sep{flex:none;width:2px;height:28px;background:#3a4aa0;margin:0 4px}',
    '.bm-root .bm-fchip{flex:none;min-height:48px;min-width:48px;padding:6px 13px;border-radius:13px;background:#1d2a72;border:2px solid var(--c,#4758b5);font-size:15px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}.bm-fchip small{font-size:12px;opacity:.85;font-variant-numeric:tabular-nums}',
    '.bm-root .bm-fchip.is-boss-chip{background:linear-gradient(135deg,#3b081e,#1e0b3a);border-color:#ffd700;color:#fff2a6}',
    '.bm-root .bm-fchip[aria-selected=true],.bm-root .bm-fchip[aria-pressed=true]{background:var(--c,#fff);color:#0a0f2e;border-color:#fff}.bm-root .bm-fchip.is-tribe[aria-selected=true]{background:#fff;color:var(--ink)}.bm-root .bm-fchip.is-boss-chip[aria-pressed=true]{background:linear-gradient(135deg,#ffd700,#ff4778);color:#1a030c;border-color:#fff}',
    '.bm-zctrl{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bm-search-box{flex:1;min-width:190px;position:relative;display:flex;align-items:center;background:#0a0f2e;border:2.5px solid #4758b5;border-radius:13px;min-height:54px;padding:0 10px}.bm-search-ico{margin-right:6px}.bm-search-input{flex:1;min-width:0;height:49px;background:none;border:0;color:#fff;outline:0;font-size:16px;font-weight:700}.bm-search-input::placeholder{color:#8c9ad6}.bm-root .bm-search-clear{min-width:48px;min-height:48px;border-radius:10px;background:#2c3c92;color:#fff;font-size:17px;font-weight:900;flex:none}',
    '.bm-seg{display:flex;gap:4px;background:#0a0f2e;padding:3px;border-radius:13px;border:2px solid #3a4aa0}.bm-root .bm-seg-btn{min-height:48px;padding:4px 11px;border-radius:10px;font-size:14px;font-weight:900;white-space:nowrap}.bm-root .bm-seg-btn[aria-pressed=true]{background:#ffd21f;color:var(--ink)}',
    '.bm-root .bm-btn.is-filter-toggle{min-height:50px;padding:6px 14px;font-size:15px;background:#22307d;border:2px solid #5b70d8;box-shadow:none}.bm-root .bm-btn.is-filter-toggle.is-open,.bm-root .bm-btn.is-filter-toggle.is-active{border-color:#ffd21f;background:#2e41a3}',
    '.bm-mini-badge{min-width:22px;height:22px;padding:0 5px;border-radius:99px;background:#ffd21f;color:#0a0f2e;font-size:13px;font-weight:900;display:grid;place-items:center}',
    '.bm-zmeta{display:flex;align-items:center;gap:8px;flex:none;font-size:14px;color:#c9d2ff;white-space:nowrap}.bm-root .bm-btn.is-reset-chip{min-height:48px;padding:4px 12px;font-size:14px;background:#3a4aa0;box-shadow:none}',
    /* 316枚グリッド（カード外下部ラベル：P1-12解消） */
    '.bm-zgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(126px,1fr));gap:12px 10px;width:100%}',
    '.bm-zcard{display:flex;flex-direction:column;gap:4px;text-align:left;transition:transform .1s ease-out;contain:layout style paint}.bm-zcard:active,.bm-ocard:active,.bm-dslot:active{transform:scale(.96)}',
    '.bm-zcard-art{position:relative;width:100%}',
    '.bm-zfoot{display:flex;align-items:center;align-content:flex-start;flex-wrap:wrap;gap:2px 4px;flex:1;padding:4px 5px 5px;border-radius:8px;background:rgba(10,15,46,.78);font-size:12px;line-height:1.2;min-height:22px}',
    '.bm-znum-out{flex:none;color:#9eb3ff;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bm-zboss-pill{flex:none;padding:0 4px;border-radius:4px;background:#b80d3a;color:#fff2a6;font-size:10px;font-weight:900}',
    '.bm-zmini-name{flex:1 0 100%;min-width:0;max-width:100%;min-height:2.6em;color:#eef2ff;font-size:12.5px;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal;line-break:anywhere;overflow-wrap:anywhere;letter-spacing:-.02em}.bm-zmini-name.is-miss{color:#8694cc}',
    '.bm-zfav{position:absolute;left:-4px;bottom:-4px;z-index:4;width:28px;height:28px;border-radius:50%;background:#ffd21f;color:#0a0f2e;border:2px solid #fff;font-size:15px;display:grid;place-items:center;pointer-events:none}',
    '.bm-zkira,.bm-okira{position:absolute;right:-4px;bottom:6px;z-index:4;padding:2px 7px;border-radius:99px;background:#ffd21f;color:#0a0f2e;font-size:13px;font-weight:900;box-shadow:0 2px 6px rgba(0,0,0,.45);pointer-events:none}.bm-zkira.is-max,.bm-okira.is-max{background:linear-gradient(90deg,#ff66cc,#ffd21f);color:#0a0f2e}',
    '.bm-more-wrap{display:flex;justify-content:center;padding:18px 0 8px}',
    /* マイルストーンモーダル */
    '.bm-panel.is-milestones{width:min(820px,100%)}.bm-ms-head{display:flex;justify-content:flex-end}.bm-ms-list{display:grid;gap:10px}.bm-ms-item{display:flex;align-items:center;gap:14px;padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid #354599}.bm-ms-item.is-boss-ms{border-color:#ffd700;background:linear-gradient(120deg,#2a0b24,#131b52)}.bm-ms-item.is-claimable{border-color:#ffd21f;background:#26235c}.bm-ms-item.is-claimed{opacity:.65}.bm-ms-ico{font-size:32px;flex:none}.bm-ms-body{flex:1;min-width:0;display:grid;gap:6px}.bm-ms-title{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}.bm-ms-name-wrap{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}.bm-ms-state{color:#ffd21f;font-size:15px}.bm-ms-bar{height:10px;border-radius:99px;background:#1c255e;overflow:hidden}.bm-ms-bar-fill{height:100%;background:linear-gradient(90deg,#35d07f,#ffd21f)}.bm-ms-bar-fill.is-full{background:linear-gradient(90deg,#35d07f,#9effd1)}.bm-ms-reward{font-size:14px;color:#c9d2ff}',
    /* ボス10体グリッド */
    '.bm-boss-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 14px;margin-bottom:10px;border-radius:16px;background:linear-gradient(110deg,#300820,#16205a);border:2px solid #ffd700}.bm-bsum-badge{font-size:17px;font-weight:900;color:#fff2a6}.bm-bsum-tip{font-size:14px;color:#dce5ff}',
    '.bm-bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px}',
    '.bm-boss{position:relative;aspect-ratio:16/10;border-radius:20px!important;overflow:hidden;border:4px solid #ff5a4d!important;display:flex!important;flex-direction:column;justify-content:space-between;text-align:left;background:#1b0b29}.bm-boss.is-defeated{border-color:#ffd21f!important}.bm-boss.is-card-owned{border-color:#ffd700!important;box-shadow:0 0 18px rgba(255,30,86,.45)}',
    '.bm-boss-top{position:relative;z-index:2;display:flex;align-items:center;gap:6px;padding:8px 10px;background:linear-gradient(rgba(10,15,46,.88),transparent);flex-wrap:wrap}',
    '.bm-boss-card-pill{padding:3px 10px;border-radius:99px;font-size:13px;font-weight:900;white-space:nowrap}.bm-boss-card-pill.is-owned{background:linear-gradient(135deg,#ff1e56,#ffb800);color:#1a030c;border:1.5px solid #fff7c2;box-shadow:0 0 10px rgba(255,184,0,.55)}.bm-boss-card-pill.is-locked{background:rgba(10,15,46,.85);color:#b9c6ff;border:1.5px solid #5969b8}',
    '.bm-boss-num{padding:2px 7px;border-radius:7px;background:#0a0f2e;font-size:13px;color:#ffd21f;flex:none}.bm-boss-el{padding:2px 9px;border-radius:99px;font-size:13px;color:#0a0f2e;font-weight:900}.bm-boss-weak{margin-left:auto;padding:2px 9px;border-radius:99px;background:#0a0f2ed8;font-size:13px}',
    '.bm-boss-foot{position:relative;z-index:2;padding:10px 12px;background:linear-gradient(transparent,rgba(10,15,46,.96) 28%);display:grid;gap:4px}.bm-boss-name-row{display:flex;align-items:center;gap:8px}.bm-boss-name{font-size:19px;font-weight:900}.bm-boss-badges{display:flex;flex-wrap:wrap;gap:5px}.bm-diff-badge{padding:2px 8px;border-radius:8px;background:rgba(255,255,255,.14);color:#c9d2ff;font-size:12px;font-weight:900}.bm-diff-badge.is-clear{background:#ffd21f;color:#0a0f2e}.bm-diff-badge.is-clear-hard{background:#ff8a1f;color:#0a0f2e}.bm-diff-badge.is-clear-ex{background:#ff2e63;color:#fff}.bm-boss-sub{font-size:14px;color:#c9d2ff}.bm-boss-sub.is-clear{color:#ffd21f}.bm-boss-sub.is-ready{color:#9effd1;font-weight:900}',
    /* デッキ編成（5枠重複なし表紙・ボス枠ピル・省略なし） */
    '.bm-deck{gap:7px}.bm-switch{display:flex;gap:8px}.bm-root .bm-pbtn{min-height:50px;padding:0 16px;border-radius:14px;border:3.5px solid var(--c);font-size:17px;font-weight:900}.bm-root .bm-pbtn[aria-pressed=true]{background:var(--c);color:#0a0f2e}',
    '.bm-deckbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none}.bm-slots{flex:1;min-width:0;display:flex;gap:7px;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}.bm-slots::-webkit-scrollbar{display:none}',
    '.bm-root .bm-slot{flex:0 0 auto;min-width:142px;max-width:186px;min-height:56px;padding:4px 8px;border-radius:14px;background:#232f7c;border:2px solid #4456b5;display:flex;align-items:center;gap:7px;text-align:left;line-height:1.18}',
    '.bm-slot-thumb{position:relative;flex:none;width:32px;height:44px;border-radius:6px;overflow:hidden;border:2px solid rgba(255,255,255,.55);background:#0a0f2e}.bm-slot-meta{min-width:0;flex:1;display:grid;gap:1px}.bm-slot-meta b{font-size:12px;color:#ffe680;line-height:1.1}.bm-slot-name{font-size:13px;font-weight:900;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;line-height:1.18}',
    '.bm-root .bm-slot[aria-pressed=true]{background:#fff;color:#0a0f2e;border-color:#ffd21f}.bm-root .bm-slot[aria-pressed=true] .bm-slot-meta b{color:#b04500}',
    '.bm-count-box{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap}.bm-count{font-size:17px;color:#7dffae;font-variant-numeric:tabular-nums;white-space:nowrap}.bm-count.is-short{color:#ffb35c}',
    '.bm-boss-limit-pill{display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:4px 12px;border-radius:99px;background:linear-gradient(120deg,#2c081c,#191d54);border:2px solid #ffd700;color:#fff2a6;font-size:15px;font-weight:900;white-space:nowrap}.bm-boss-limit-pill.is-full{background:linear-gradient(120deg,#7a0c30,#b83a00);border-color:#fff}.bm-boss-limit-pill.is-warn-pulse{animation:bm-nudge .32s}',
    '.bm-decksub{display:flex;align-items:stretch;gap:8px;flex-wrap:wrap;flex:none}.bm-dtools{display:flex;gap:7px;flex:none}.bm-root .bm-btn.is-upgrade{background:linear-gradient(135deg,#ff9d1c,#ff4d6d);color:#fff;box-shadow:0 4px 0 #8a1932;font-size:15px;padding:6px 12px}.bm-root .bm-btn.is-code{background:#2d7ff9;color:#fff;box-shadow:0 4px 0 #12408c;font-size:15px;padding:6px 12px}.bm-root .bm-btn.is-name{min-height:52px;padding:6px 12px;font-size:15px}',
    '.bm-checker{flex:1;min-width:260px;display:flex;gap:7px;align-items:stretch;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}.bm-checker::-webkit-scrollbar{display:none}.bm-checker-title{flex:none;display:grid;place-items:center;font-size:14px;padding:0 4px;color:#ffe680;white-space:nowrap}.bm-fuse{flex:0 0 auto;min-width:168px;max-width:220px;display:flex;align-items:center;gap:7px;padding:5px 9px;border-radius:13px;background:#0d1440;border:2.5px solid #3a4aa0}.bm-fuse-icons{flex:none;font-size:20px;line-height:1;display:flex;align-items:center;gap:2px}.bm-fuse-icons i{font-size:12px;font-style:normal}.bm-fuse-icons span{opacity:.3}.bm-fuse-icons .is-in{opacity:1}.bm-fuse-text{min-width:0;display:grid;line-height:1.18}.bm-fuse-text b{font-size:13px;white-space:normal;word-break:keep-all}.bm-fuse-text small{font-size:12px;color:#c9d2ff}.bm-fuse.is-lit{border-color:#ff8fe0;background:linear-gradient(100deg,#7a2bc4,#c42b8e)}.bm-fuse.is-lit small{color:#ffee8a}.bm-root .bm-btn.is-fuse-all{flex:none;font-size:14px;padding:6px 10px;background:#5e2b99;box-shadow:0 3px 0 #2e1152}',
    '.bm-fcheck-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}',
    '.bm-deckrow{display:grid;grid-template-columns:repeat(10,1fr);gap:7px;padding:7px;border-radius:16px;background:#0a0f2e;border:3.5px solid var(--pc);flex:none}.bm-deckrow.is-full{animation:bm-nudge .3s}.bm-dslot{position:relative;min-width:48px;min-height:48px;border-radius:10px}.bm-dslot.is-boss-slot{box-shadow:0 0 0 2.5px #ffd700,0 0 12px rgba(255,30,86,.65)}.bm-dslot.is-boss-warn{animation:bm-boss-warn .6s ease-out}.bm-dslot-boss{position:absolute;left:50%;top:-7px;transform:translateX(-50%);z-index:5;padding:0 5px;border-radius:99px;background:#ffd700;color:#1a030c;font-size:12px;line-height:1.3;pointer-events:none}.bm-dslot.is-empty{aspect-ratio:5/7;border:3px dashed #5564b8;border-radius:10px;display:grid;place-items:center;font-size:24px;color:#7f8ee0}.bm-dslot.is-pop{animation:bm-pop .26s calc(var(--n)*24ms) both cubic-bezier(.2,.9,.3,1.3)}',
    '.bm-auto{display:flex;gap:7px;overflow-x:auto;touch-action:pan-x;scrollbar-width:none;padding-bottom:3px;flex:none}.bm-auto::-webkit-scrollbar{display:none}.bm-root .bm-btn.is-auto{flex:0 0 auto;min-height:48px;padding:6px 12px;font-size:14px;background:#1f9d62;box-shadow:0 3px 0 #0c5531;white-space:nowrap}.bm-root .bm-btn.is-auto-boss{background:linear-gradient(135deg,#b80d3a,#e67e00);border:2px solid #ffd700;box-shadow:0 3px 0 #5c061d}.bm-root .bm-btn.is-auto-kids{background:linear-gradient(135deg,#2f8bff,#1fa87a);border:2px solid #fff;box-shadow:0 3px 0 #0f4485}',
    '.bm-dfilter{display:block;flex:none}.bm-df-cnt{flex:none;font-size:14px;color:#c9d2ff;padding:0 6px;font-variant-numeric:tabular-nums}',
    '.bm-owngrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(106px,1fr));gap:10px}.bm-ocard{position:relative;contain:layout style paint}.bm-ocard.is-boss-own .bm-cardbox{box-shadow:0 0 0 2px #ffd700;border-radius:10px}.bm-oboss-tag{position:absolute;left:50%;top:-6px;transform:translateX(-50%);z-index:4;padding:1px 6px;border-radius:99px;background:linear-gradient(90deg,#ffd700,#ff1e56);color:#1a030c;font-size:11px;font-weight:900;pointer-events:none;white-space:nowrap}.bm-ocard.is-in .bm-cardbox{opacity:.42}.bm-check{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:46px;height:46px;border-radius:50%;background:#35d07f;color:#06281a;font-size:28px;font-weight:900;display:grid;place-items:center}',
    '.bm-names{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}.bm-names .bm-btn{padding:8px;font-size:16px}',
    /* 強化・コードモーダル */
    '.bm-panel.is-upgrade-modal,.bm-panel.is-code-modal{width:min(760px,100%)}',
    '.bm-upg-summary{padding:16px;border-radius:18px;background:#0d1440;display:grid;gap:8px;text-align:center}.bm-upg-stat{display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap}.bm-upg-stat b{font-size:28px;font-variant-numeric:tabular-nums}.bm-upg-plus{padding:4px 12px;border-radius:99px;background:#35d07f;color:#06281a;font-size:19px;font-weight:900}.bm-upg-msg{font-size:18px;color:#ffe680}.bm-upg-done{text-align:center;font-size:19px;color:#7dffae}',
    '.bm-upg-changes{list-style:none;display:grid;gap:8px}.bm-upg-changes li{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px;border-radius:14px;background:#0d1440;font-size:15px}.bm-upg-from{color:#aeb8e6;text-decoration:line-through}.bm-upg-arrow{color:#ffd21f}.bm-upg-to{color:#fff}.bm-upg-tag{margin-left:auto;padding:2px 10px;border-radius:99px;background:#1f9d62;font-size:13px}',
    '.bm-code-body{display:grid;gap:14px;justify-items:stretch}.bm-code-display{padding:16px;border-radius:16px;background:#0a0f2e;border:3px solid #ffd21f;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:clamp(17px,3vw,26px);font-weight:900;letter-spacing:.08em;color:#ffd21f;-webkit-user-select:text;user-select:text;word-break:break-all}',
    '.bm-code-inrow{display:flex;gap:10px;flex-wrap:wrap}.bm-code-input{flex:1;min-width:220px;min-height:54px;padding:10px 14px;border-radius:14px;background:#0a0f2e;border:3px solid #5b70d8;color:#fff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:17px;font-weight:900;letter-spacing:.06em}',
    '.bm-code-hint{text-align:center;font-size:15px;color:#c9d2ff}.bm-code-err{padding:12px 16px;border-radius:14px;background:#4a1525;border:2px solid #ff5a4d;color:#ffd0cc}.bm-code-ok{color:#7dffae;font-size:18px}.bm-code-warn{color:#ffe680;font-size:17px}',
    '.bm-code-preview{display:grid;gap:12px}.bm-code-subbox{padding:12px;border-radius:14px;background:#0d1440;display:grid;gap:8px}.bm-code-chips{display:flex;flex-wrap:wrap;gap:6px}',
    /* せってい v3.0 */
    '.bm-panel.is-settings{width:min(760px,100%);gap:12px}.bm-setlist{display:grid;gap:9px}.bm-root .bm-set{display:flex;align-items:center;gap:14px;min-height:58px;padding:6px 16px;border-radius:16px;background:#0d1440;text-align:left;width:100%;font-size:18px}.bm-set-label{flex:1;line-height:1.28}.bm-set-label small{display:block;font-size:13px;color:#b9c6ff}.bm-set.is-slider .bm-set-label{flex:0 0 6.5em}.bm-set output{width:2.4em;text-align:right;font-size:21px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bm-speed-seg{display:inline-flex;gap:6px;background:#1a2566;padding:4px;border-radius:14px;border:2px solid #495cc0}.bm-root .bm-speed-btn{min-height:48px;min-width:94px;padding:6px 12px;border-radius:10px;font-size:16px;font-weight:900;color:#dce5ff;white-space:nowrap}.bm-root .bm-speed-btn[aria-pressed=true]{background:#ffd21f;color:#0a0f2e}',
    '.bm-knob{flex:none;width:100px;height:48px;border-radius:99px;background:#48528c;display:flex;align-items:center;justify-content:flex-end;padding:0 14px;position:relative;font-size:17px}.bm-knob::before{content:"";position:absolute;left:5px;top:5px;width:38px;height:38px;border-radius:50%;background:#fff;transition:transform .16s}[aria-checked=true] .bm-knob{background:#35d07f;color:#06281a;justify-content:flex-start}[aria-checked=true] .bm-knob::before{transform:translateX(52px)}',
    '.bm-set input{flex:1;min-width:0;height:52px;margin:0;background:none;-webkit-appearance:none;appearance:none;touch-action:none}.bm-set input::-webkit-slider-runnable-track{height:16px;border-radius:8px;background:linear-gradient(90deg,#ffd21f var(--v),#48528c var(--v))}.bm-set input::-webkit-slider-thumb{-webkit-appearance:none;width:50px;height:50px;margin-top:-17px;border-radius:50%;background:#fff;border:6px solid #ffd21f}.bm-set input::-moz-range-track{height:16px;border-radius:8px;background:#48528c}.bm-set input::-moz-range-progress{height:16px;border-radius:8px;background:#ffd21f}.bm-set input::-moz-range-thumb{width:38px;height:38px;border-radius:50%;background:#fff;border:6px solid #ffd21f}',
    '.bm-reset{display:flex;align-items:center;gap:18px;padding:8px 0 0 14px}.bm-reset p{flex:1;font-size:14px;color:#ffc9c2}.bm-reset p b{display:block;font-size:19px;color:#fff}.bm-root .bm-hold{position:relative;overflow:hidden;background:#b3271e;box-shadow:none;font-size:17px;touch-action:none;min-height:60px;width:290px}.bm-hold-fill{position:absolute;inset:0;background:#ff7a5c;transform:scaleX(0);transform-origin:0 50%}.bm-hold-label{position:relative}',
    '.bm-ver-corner{text-align:right;font-size:12px;color:#9eb3ff;opacity:.85;padding-top:2px;font-variant-numeric:tabular-nums}',
    /* ミッション＆しょうごう v3.0（48px以上ボタン完全保証） */
    '.bm-mv-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid #4458bd}.bm-mv-lead{font-size:17px;color:#ffe885}',
    '.bm-mv-banner{display:none;padding:12px 16px;border-radius:16px;background:linear-gradient(100deg,#1a5e44,#1e3b7a);border:2px solid #5dffb2;gap:6px}.bm-mv-banner.is-show{display:grid;animation:bm-in .2s ease-out}.bm-mv-titles{font-size:15px;color:#ffe885}',
    '.bm-mv-tabs{display:flex;gap:8px;width:100%}.bm-root .bm-mv-tab{flex:1;min-height:52px;display:inline-flex;align-items:center;justify-content:center;gap:6px}.bm-mv-badge{min-width:24px;height:24px;padding:0 6px;border-radius:99px;background:#ff2e63;color:#fff;font-size:13px;font-weight:900;display:grid;place-items:center}',
    '.bm-mv-list{display:grid;gap:10px;max-height:52dvh;overflow-y:auto;padding-right:4px;scrollbar-width:none}.bm-mv-list::-webkit-scrollbar{display:none}',
    '.bm-mv-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;border-radius:16px;background:#0d1440;border:2px solid #354699}.bm-mv-row.is-hl-special{border-color:#ff9d1c;background:linear-gradient(105deg,#33165c,#141d52)}.bm-mv-row.is-hl-boss{border-color:#ffd700;background:linear-gradient(105deg,#2b0922,#131b52)}.bm-mv-row.is-ready{border-color:#ffd21f;background:linear-gradient(100deg,#253585,#1b2869)}.bm-mv-row.is-claimed{opacity:.65}',
    '.bm-mv-main{flex:1;min-width:0;display:grid;gap:5px}.bm-mv-trow{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.bm-mv-ico{font-size:22px}.bm-mv-clear-tag{padding:1px 8px;border-radius:99px;background:#35d07f;color:#062313;font-size:12px;font-weight:900}',
    '.bm-mv-side{flex:none;min-width:116px;display:grid;place-items:center}.bm-mv-done{font-size:15px;color:#7dffae}.bm-mv-prog{font-size:16px;color:#c7d4ff;font-variant-numeric:tabular-nums}.bm-root .bm-btn.is-sm-claim{min-height:48px;padding:6px 14px;font-size:15px}',
    '.bm-rw-chips{display:flex;flex-wrap:wrap;gap:6px}.bm-rw-chip{display:inline-flex;align-items:center;padding:2px 9px;border-radius:10px;background:#0a0f2e;border:1.5px solid #495cc0;font-size:13px;font-weight:900}.bm-rw-chip.is-jewel{border-color:#3fd3ff;color:#b8f3ff}.bm-rw-chip.is-ticket{border-color:#ff9cf0;color:#ffd8fb}.bm-rw-chip.is-ssr{border-color:#ffd21f;color:#ffea8a}.bm-rw-chip.is-ur{border-color:#ff66cc;color:#ffc4ed}.bm-rw-chip.is-shard{border-color:#a58bff;color:#e0d4ff}.bm-rw-chip.is-title{border-color:#35d07f;color:#b5ffd9}',
    '.bm-tv-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.bm-tv-p-seg{display:flex;gap:8px;flex-wrap:wrap}.bm-tv-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.bm-root .bm-tv-pbtn,.bm-root .bm-tv-own-btn{min-height:50px;min-width:50px;padding:6px 16px;border-radius:14px;background:#0d1440;border:2px solid #4d60c2;font-size:16px;font-weight:900}.bm-root .bm-tv-pbtn.is-p1[aria-pressed=true]{background:#2f8bff;color:#06112d;border-color:#fff}.bm-root .bm-tv-pbtn.is-p2[aria-pressed=true]{background:#ff8a1f;color:#1f0d00;border-color:#fff}.bm-root .bm-tv-own-btn[aria-pressed=true]{background:#ffd21f;color:#0a0f2e;border-color:#fff}',
    '.bm-tv-cnt{display:inline-flex;align-items:center;min-height:48px;padding:4px 14px;border-radius:99px;background:#0a0f2e;border:2px solid #ffd21f;color:#ffe680;font-size:16px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bm-tv-preview{padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid #2f8bff;text-align:center;display:grid;gap:6px}.bm-tv-preview.is-p2{border-color:#ff8a1f}.bm-tv-preview.is-boss-plate{border-color:#ffd700;background:linear-gradient(120deg,#2e0820,#12184a)}.bm-tv-preview small{font-size:13px;color:#c7d4ff}',
    '.bm-tv-plate{display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:6px 22px;border-radius:99px;background:linear-gradient(90deg,#25399c,#5d2c9c,#25399c);border:2px solid #ffd21f;font-size:20px;font-weight:900;margin:0 auto}',
    '.bm-tv-grid-wrap{max-height:46dvh;overflow-y:auto;padding:2px;scrollbar-width:none}.bm-tv-grid-wrap::-webkit-scrollbar{display:none}',
    '.bm-tv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}',
    '.bm-root .bm-tv-card{min-height:76px;padding:12px 14px;border-radius:16px;background:#0d1440;border:2px solid var(--tc,#3c4ea8);text-align:left;display:grid;gap:5px;align-content:start}.bm-root .bm-tv-card.is-boss-title.is-open{background:linear-gradient(135deg,#2e0820,#171a52);border-color:#ffd700}.bm-root .bm-tv-card.is-equipped{background:linear-gradient(120deg,#2c40a6,#4a2885);border:3px solid #ffd21f}.bm-root .bm-tv-card.is-lock{opacity:.64;border-style:dashed;cursor:default}',
    '.bm-tv-ctop{display:flex;align-items:center;gap:6px}.bm-tv-ico{font-size:20px;line-height:1}.bm-tv-eq{margin-left:auto;padding:2px 9px;border-radius:99px;background:#ffd21f;color:#0a0f2e;font-size:12px;font-weight:900}.bm-tv-can{margin-left:auto;font-size:12px;color:#9effd1}.bm-tv-lock{margin-left:auto;font-size:12px;color:#9da8d4}.bm-tv-name{font-size:17px;color:#fff}.bm-tv-cond{font-size:13px;color:#b8c7ff}',
    /* パック（GameVFX統合・N〜BOSS対応） */
    '.bm-pack-screen{padding:0}.bm-stage{position:absolute;inset:0;padding:22px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;overflow:hidden;box-shadow:inset 0 0 0 8px var(--pc)}.bm-stage.is-rot{transform:rotate(180deg)}.bm-stage::before{content:"";position:absolute;inset:0;background:#04061a;opacity:0;transition:opacity .25s;z-index:2;pointer-events:none}.bm-stage.is-dark::before{opacity:.82}.bm-stage.is-lr-dark::before{background:#020108;opacity:.96;transition:opacity .08s}.bm-stage.is-calm.is-lr-dark::before{background:#09102c;opacity:.88;transition:opacity .25s}',
    '.bm-rays{position:absolute;left:50%;top:50%;width:200vmax;height:200vmax;margin:-100vmax;opacity:.12;background:repeating-conic-gradient(#fff 0 7deg,transparent 7deg 20deg);animation:bm-spin 60s linear infinite;pointer-events:none}.is-calm .bm-rays{animation:none}',
    '.bm-pack-head{position:relative;display:grid;gap:8px;justify-items:center;text-align:center}.bm-player-tag{padding:4px 24px;border-radius:99px;background:var(--pc);color:#0a0f2e;font-size:20px;font-weight:900}.bm-pack-head h2{font-size:28px}',
    '.bm-pack-center{position:relative;z-index:3;flex:1;width:100%;min-height:0;display:grid;place-items:center}.bm-pack-foot{position:relative;min-height:130px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px}.bm-help{text-align:center;display:grid;gap:2px}.bm-help b{font-size:22px;font-weight:900}.bm-help span{color:#c9d2ff}',
    '.bm-pack{--dir:1;position:relative;height:min(48vh,420px);aspect-ratio:5/7;touch-action:none;cursor:grab;animation:bm-drop .5s cubic-bezier(.2,.9,.3,1.2)}.bm-pack.is-tapped{animation:bm-nudge .22s}',
    '.bm-foil{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:6px;background:linear-gradient(105deg,transparent 22%,rgba(255,255,255,.75) 32%,transparent 42%,transparent 62%,rgba(255,255,255,.4) 70%,transparent 80%),linear-gradient(160deg,#dfe8f7,#8fa3c8 38%,#e9f0fb 55%,#6f86b4);color:#122062}.bm-foil.is-gold{background:linear-gradient(105deg,transparent 22%,rgba(255,255,255,.8) 32%,transparent 42%,transparent 62%,rgba(255,255,255,.4) 70%,transparent 80%),linear-gradient(160deg,#fff0a8,#e0a21b 38%,#fff3bd 55%,#b87400)}.bm-foil::before,.bm-foil::after{content:"";position:absolute;left:0;right:0;height:7%;background:repeating-linear-gradient(90deg,rgba(18,32,98,.28) 0 3px,transparent 3px 8px)}.bm-foil::before{top:0}.bm-foil::after{bottom:0}',
    '.bm-foil-mark{font-size:44px;font-weight:900;font-style:italic;line-height:1;letter-spacing:.02em;transform:skewY(-6deg);-webkit-text-stroke:1px #fff}.bm-foil-mark.is-cross{color:#d3202e;font-size:56px}.bm-foil-sub{margin-top:24px;padding:4px 16px;border-radius:99px;background:#122062;color:#fff;font-size:17px}',
    '.bm-foil.is-body{clip-path:polygon(0 21%,5% 19%,10% 21%,15% 19%,20% 21%,25% 19%,30% 21%,35% 19%,40% 21%,45% 19%,50% 21%,55% 19%,60% 21%,65% 19%,70% 21%,75% 19%,80% 21%,85% 19%,90% 21%,95% 19%,100% 21%,100% 100%,0 100%)}.bm-foil.is-flap{bottom:auto;height:20.5%;overflow:hidden;border-radius:6px 6px 0 0}.bm-foil.is-flap>*{display:none}.bm-foil.is-flap::before{height:34%}.bm-foil.is-flap::after{display:none}',
    '.bm-leak{position:absolute;left:-30%;right:-30%;top:-45%;height:110%;opacity:var(--p,0);transform:scale(calc(.5 + var(--p,0)*.8));background:radial-gradient(closest-side,#fff 0,var(--omen) 34%,transparent 100%)}.bm-perf{position:absolute;left:0;right:0;top:20%;border-top:4px dashed #d3202e;opacity:calc(1 - var(--p,0)*1.5)}.bm-guide{position:absolute;left:4%;top:19%;font-size:54px;line-height:1;animation:bm-guide 1.5s ease-in-out infinite;pointer-events:none}.is-hold .bm-guide,.is-open .bm-guide{display:none}',
    '.bm-pack.is-open{animation:bm-away .5s .12s ease-in both}.bm-pack.is-open .bm-flap,.bm-pack.is-open .is-flap{transition:transform .42s ease-out,opacity .42s;transform:translate(calc(var(--dir)*60%),-260%) rotate(calc(var(--dir)*70deg))!important;opacity:0}',
    '.bm-flash{position:absolute;inset:0;z-index:6;pointer-events:none;animation:bm-flash .4s ease-out both}.bm-caption{position:absolute;left:0;right:0;top:15%;z-index:7;text-align:center;font-size:min(6.4vw,58px);font-weight:900;line-height:1.15;opacity:0;pointer-events:none;padding:0 24px;color:#fff;paint-order:stroke fill;-webkit-text-stroke:12px #0a0f2e}.bm-caption.is-gold{color:#ffd21f}.bm-caption.is-rainbow{color:#ff9cf0}.bm-caption.is-lr{color:#ff3868;-webkit-text-stroke:12px #1a040c}.bm-caption.is-on{animation:bm-cap 1.7s cubic-bezier(.2,.9,.3,1.2) both}',
    '.bm-deal{display:flex;justify-content:center;gap:min(4vw,44px);width:100%}.bm-deal-slot{width:min(27%,270px,calc((100vh - 400px)*.7));display:grid;gap:10px;align-content:start}.bm-root .bm-deal-card{position:relative;width:100%;aspect-ratio:5/7;perspective:1000px;cursor:pointer;animation:bm-deal .5s calc(var(--n)*90ms) both cubic-bezier(.2,.9,.3,1.15);transition:scale .28s,translate .28s}.bm-deal-card:disabled{color:#fff}.bm-deal-card.is-spot{scale:1.25;translate:var(--tx,0) var(--ty,0);z-index:4;pointer-events:none}.bm-root.bm-hero{z-index:45;padding:0;background:none;pointer-events:none;display:block}.bm-hero-card{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);animation:bm-hero .5s cubic-bezier(.2,.9,.3,1.3)}.bm-root .bm-hero-text{position:absolute;left:24px;right:24px;bottom:24px;text-align:center;font-size:min(5.4vw,52px);line-height:1.2;font-weight:900;color:#ffd21f;paint-order:stroke fill;-webkit-text-stroke:12px #0a0f2e}.bm-hero-text.is-rainbow{color:#ff9cf0}.bm-hero-text.is-lr{color:#ff3868;-webkit-text-stroke:12px #1a040c}@keyframes bm-hero{from{transform:translate(-50%,-50%) scale(1.7)}}',
    '.bm-flip{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .42s cubic-bezier(.3,.8,.3,1.1)}.bm-flip.is-flipped{transform:rotateY(180deg)}.bm-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:14px}.bm-face.is-front{transform:rotateY(180deg)}.bm-face.is-back{overflow:hidden;background:#1d2f9a;border:5px solid #ffd21f;display:grid;place-items:center;font-size:80px;font-weight:900}.bm-back-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '.bm-aura{position:absolute;inset:-22%;border-radius:50%;opacity:0;transition:opacity .3s}.bm-deal-card[data-rarity=N] .bm-aura{opacity:.45;background:radial-gradient(closest-side,#c5d0e6,transparent)}.bm-deal-card[data-rarity=R] .bm-aura{opacity:.6;background:radial-gradient(closest-side,#4da6ff,transparent)}.bm-deal-card[data-rarity=SR] .bm-aura{opacity:.75;background:radial-gradient(closest-side,#c99bff,transparent)}.bm-deal-card[data-rarity=SSR] .bm-aura{opacity:.95;background:radial-gradient(closest-side,#fff1a8,#ffb300 50%,transparent)}.bm-deal-card[data-rarity=UR] .bm-aura{opacity:.95;background:conic-gradient(#ff5a5a,#ffe84d,#5dff8f,#4de1ff,#a77bff,#ff5a5a);-webkit-mask:radial-gradient(closest-side,#000 55%,transparent);mask:radial-gradient(closest-side,#000 55%,transparent)}.bm-deal-card[data-rarity=LR] .bm-aura,.bm-deal-card[data-rarity=BOSS] .bm-aura{opacity:1;background:conic-gradient(#ff1e56,#ffd84d,#ffffff,#ff66cc,#4de1ff,#ff1e56);-webkit-mask:radial-gradient(closest-side,#000 50%,transparent);mask:radial-gradient(closest-side,#000 50%,transparent)}',
    '.is-tremble .bm-flip{animation:bm-tremble .09s linear infinite}.is-calm .is-tremble .bm-flip{animation:none}.is-reborn .bm-front,.is-reborn .is-front .bm-cardbox{animation:bm-reborn .5s cubic-bezier(.2,.9,.3,1.3)}',
    '.bm-result{min-height:64px;display:flex;flex-wrap:wrap;gap:4px 8px;justify-content:center;align-content:start;opacity:0}.bm-result.is-on{opacity:1;animation:bm-pop .3s cubic-bezier(.2,.9,.3,1.4)}.bm-result span{padding:2px 12px;border-radius:99px;font-size:17px;font-weight:900;white-space:nowrap}.bm-new{background:#ff3d57;font-size:21px!important}.bm-kira{background:#0a0f2e;color:#ffe680}.bm-star{background:#ffd21f;color:#0a0f2e}.bm-shard-tag{background:#2d7ff9;color:#fff}',
    '.is-shake{animation:bm-shake .3s}.is-shake-big{animation:bm-shake .3s 2}',
    '@keyframes bm-fade{from{opacity:0}}@keyframes bm-in{from{opacity:0;transform:scale(.94)}}@keyframes bm-up{from{opacity:0;transform:translate(-50%,16px)}}@keyframes bm-spin{to{transform:rotate(1turn)}}@keyframes bm-pop{from{opacity:0;transform:scale(.6)}}@keyframes bm-nudge{25%{transform:translateX(-7px)}60%{transform:translateX(6px)}}@keyframes bm-drop{from{opacity:0;transform:translateY(-50vh) rotate(-8deg)}}@keyframes bm-away{to{opacity:0;transform:translateY(30%) scale(.7)}}@keyframes bm-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.03)}}@keyframes bm-boss-warn{0%,100%{transform:scale(1)}35%{transform:scale(1.12)}70%{transform:scale(.96)}}',
    '@keyframes bm-guide{0%{transform:translateX(0);opacity:0}20%{opacity:1}75%{opacity:1}100%{transform:translateX(min(26vh,220px));opacity:0}}@keyframes bm-flash{from{opacity:.75}to{opacity:0}}@keyframes bm-cap{0%{opacity:0;transform:scale(2)}16%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}@keyframes bm-deal{from{opacity:0;transform:translateX(calc(var(--i)*-100%)) scale(.3) rotate(20deg)}}@keyframes bm-tremble{0%,100%{translate:2px -2px}50%{translate:-2px 2px}}@keyframes bm-reborn{from{transform:scale(1.35)}}@keyframes bm-shake{20%{transform:translate(-10px,5px)}40%{transform:translate(8px,-6px)}60%{transform:translate(-6px,3px)}80%{transform:translate(3px,-2px)}}',
    /* ホバー演出はマウス等ポインタ対応機器のみ（タッチ張り付き防止） */
    '@media (hover:hover) and (pointer:fine){.bm-root .bm-btn:hover:not(:disabled){filter:brightness(1.08)}.bm-zcard:hover,.bm-ocard:hover,.bm-dslot:hover,.bm-tv-card.is-open:hover,.bm-swap-opt:hover{transform:translateY(-2px)}.bm-boss:hover{filter:brightness(1.06)}}',
    /* たて向き */
    '@media (orientation:portrait){.bm-deck .bm-head{gap:8px}.bm-deck .bm-head h1{font-size:20px}.bm-zgrid{grid-template-columns:repeat(auto-fill,minmax(122px,1fr))}.bm-bgrid{grid-template-columns:1fr}.bm-deckrow{grid-template-columns:repeat(5,1fr)}.bm-owngrid{grid-template-columns:repeat(auto-fill,minmax(92px,1fr))}.bm-deckbar{flex-wrap:wrap}.bm-slots{flex-basis:100%}.bm-count-box{width:100%;justify-content:space-between}.bm-panel.is-detail,.bm-boss-cols{flex-direction:column;align-items:stretch}.bm-show{flex:none!important;width:min(280px,64%);align-self:center}.is-boss .bm-show:not(.is-card-view){width:100%}.bm-boss-attrs{grid-template-columns:1fr}.bm-pack{height:min(40vh,420px)}.bm-detail-head{padding-right:0}.bm-dtools{width:100%;justify-content:space-between}.bm-dtools .bm-btn{flex:1}.bm-swap-grid{grid-template-columns:1fr}.bm-set.is-speed{flex-wrap:wrap}.bm-speed-seg{width:100%}.bm-root .bm-speed-btn{flex:1}.bm-reset{flex-direction:column;align-items:stretch;padding-left:0}.bm-root .bm-hold{width:100%}}',
    '@media (prefers-reduced-motion:reduce){.bm-root *,.bm-root{animation-duration:.01ms!important;animation-iteration-count:1!important}}'
  ].join('\n');

  BCB.MetaUI = {
    openPackScreen: openPackScreen,
    renderZukanScreen: renderZukanScreen,
    renderDeckScreen: renderDeckScreen,
    openSettingsModal: openSettingsModal,
    openMissionModal: openMissionModal,
    openTitleModal: openTitleModal
  };

  // BCB.MissionUI が既にある場合はログインボーナスを保持したまま v3.0 強化版のミッション＆しょうごうへ接続
  BCB.MissionUI = Object.assign({}, BCB.MissionUI || {}, {
    openMissionModal: openMissionModal,
    openTitleModal: openTitleModal
  });
})(window.BCB);
