/*
 * ブレイブ・クロス・バトル v3.0 : クロスタワー UI ＆ メタ（ログイン・ミッション・称号）UI
 * 公開先:
 *   window.BCB.TowerUI
 *     renderTowerScreen(containerEl, onBack, onStartBattle)
 *     renderRewardScreen(containerEl, run, onBack, onStartBattle)
 *     renderResultScreen(containerEl, result, onBack, onStartBattle)
 *     openDailyRankingModal(date, onClose)
 *   window.BCB.MissionUI
 *     openLoginBonusModal(onClose)
 *     openMissionModal(onClose)
 *     openTitleModal(onClose)
 *
 * 連携先:
 *   BCB.Data / BCB.Save / BCB.Tower / BCB.Meta / BCB.UI.renderCardElement
 *   window.GameAudio / window.GameVFX
 *
 * 方針:
 *   - 通常の <script src> で読み込む IIFE（モジュール構文不使用・file:// 対応）
 *   - クラス名接頭辞は bt- で統一し、既存の bx- / bm- と衝突させない
 *   - SVG手描きイラスト不使用（カードは BCB.UI.renderCardElement、演出は Canvas 2D / CSS）
 *   - ひらがな中心・大きなタップボタン（48px以上）・連打防止・safe-area / reduced-motion 対応
 */
window.BCB = window.BCB || {};
(function (BCB) {
  'use strict';

  /* ============================================================
   * 1. 定数・フォールバック定義
   * ============================================================ */
  var DECK_SLOT_COUNT = 5;
  var TOWER_MIN_DECK = 8;
  var TOWER_MAX_DECK = 15;
  var MAX_TOWER_BOOST = 400;
  var BOOST_STEP = 200;
  var SKIP_CARD_JEWELS = 30;

  var TRIBE_FALLBACK = {
    robo:    { name: 'ロボ',         emoji: '🤖', color: '#4da6ff' },
    dragon:  { name: 'ドラゴン',     emoji: '🐉', color: '#ff5a3c' },
    knight:  { name: 'ナイト',       emoji: '🛡️', color: '#ffd24d' },
    dino:    { name: 'きょうりゅう', emoji: '🦖', color: '#46c97b' },
    ninja:   { name: 'にんじゃ',     emoji: '🥷', color: '#9c78ff' },
    space:   { name: 'うちゅうせんし', emoji: '🚀', color: '#3fd3ff' },
    beast:   { name: 'けもの',       emoji: '🐺', color: '#e67e22' },
    mage:    { name: 'まほうつかい', emoji: '🧙', color: '#9b59b6' },
    phantom: { name: 'げんじゅう',   emoji: '👻', color: '#1abc9c' },
    fusion:  { name: 'クロスごうたい', emoji: '🌈', color: '#ff66cc' }
  };

  var ELEMENT_FALLBACK = {
    fire:    { name: 'ほのお',   emoji: '🔥', color: '#ff4d2e' },
    wind:    { name: 'かぜ',     emoji: '🍃', color: '#2ecc71' },
    thunder: { name: 'かみなり', emoji: '⚡', color: '#f5c400' },
    water:   { name: 'みず',     emoji: '💧', color: '#1e90ff' },
    light:   { name: 'ひかり',   emoji: '✨', color: '#ffe066' },
    dark:    { name: 'やみ',     emoji: '🌑', color: '#8e44ad' }
  };

  var RARITY_COLOR = {
    N: '#95a5a6', R: '#4da6ff', SR: '#b366ff',
    SSR: '#ffc83d', UR: '#ff66cc', LR: '#ff2e63',
    BOSS: '#ff1e56'
  };

  var NODE_META = {
    teach:        { icon: '🌱', label: 'にゅうもん',   badge: '1F スタート',    tone: 'teach' },
    combat:       { icon: '⚔️', label: 'バトル',       badge: 'つうじょうせん',  tone: 'combat' },
    rest:         { icon: '⛺', label: 'きゅうけい',   badge: 'きゅうけいじょ',  tone: 'rest' },
    elite:        { icon: '💀', label: 'きょうてき',   badge: 'おまもり あり！', tone: 'elite' },
    midboss:      { icon: '👹', label: 'ちゅうボス',   badge: 'おまもり あり！', tone: 'boss' },
    climax:       { icon: '👑', label: 'ちょうじょう', badge: '10F ボス！',      tone: 'climax' },
    boss:         { icon: '👑', label: 'ボス',         badge: 'ボスバトル！',    tone: 'climax' },
    endless_boss: { icon: '👑', label: 'むげんボス',   badge: 'エンドレスボス',  tone: 'climax' }
  };

  var RELIC_RARITY_META = {
    common: { label: 'コモン',     color: '#4da6ff', icon: '🔹' },
    rare:   { label: 'レア',       color: '#b366ff', icon: '🟣' },
    legend: { label: 'レジェンド', color: '#ffd21f', icon: '👑' }
  };

  var RELIC_TIMING_LABEL = {
    on_power_calc:   'バトルちゅう いつも',
    on_turn_start:   'ターンの はじめ',
    on_run_start:    'てにいれた とき',
    on_floor_clear:  'フロア しょうりご',
    on_evolve:       'ちょうしんか するとき',
    on_battle_start: 'バトルの はじめ',
    on_win:          'かった とき',
    on_fusion:       'クロスごうたい するとき',
    on_lethal:       'ピンチ（ライフ0）の とき',
    on_boss_summon:  'ボスカードを だした とき',
    on_gauge_gain:   'ゲージが たまる とき',
    on_damage:       'ダメージを うける とき',
    on_reward:       'ごほうびを もらう とき'
  };

  var RELIC_EMOJI_MAP = {
    rel_ember_charm:    '🔥',
    rel_gale_feather:   '🍃',
    rel_aqua_drop:      '💧',
    rel_shadow_orb:     '🌑',
    rel_energy_crystal: '💎',
    rel_heart_seed:     '❤️',
    rel_evo_crown:      '👑',
    rel_burst_battery:  '🔋',
    rel_iron_aegis:     '🛡️',
    rel_lucky_dice:     '🎲',
    rel_tribe_banner:   '🚩',
    rel_vampire_fang:   '🦇',
    rel_cross_reactor:  '⚛️',
    rel_double_edge:    '⚔️',
    rel_phoenix_plume:  '🪶',
    rel_rainbow_prism:  '🌈',
    rel_time_hourglass: '⏳',
    rel_master_medal:   '🏅',
    rel_boss_crown:     '👑',
    rel_overdrive_core: '🌈'
  };

  var FALLBACK_LOGIN_DAYS = [
    { day: 1, reward: { jewels: 300 }, text: 'きょうも バトルしよう！' },
    { day: 2, reward: { tickets: 2 }, text: 'ガチャで なかまを ふやそう！' },
    { day: 3, reward: { jewels: 500 }, text: 'どんどん つよくなってるね！' },
    { day: 4, reward: { shards: 150 }, text: 'ほしい カードと こうかん できるよ！' },
    { day: 5, reward: { tickets: 3, heartsFull: true }, text: '5まいシャッフルにも ちょうせんだ！' },
    { day: 6, reward: { jewels: 700 }, text: 'あしたは ちょうごうか ほうしゅう！！' },
    { day: 7, reward: { ssrTickets: 1, jewels: 1000 }, text: '7にちめ たっせい！！ さいこうの 1まいを ひこう！' }
  ];

  var FALLBACK_TITLES = [
    { id: 'title_rookie',          name: 'はじまりの ゆうしゃ',       condition: 'さいしょから もっているよ' },
    { id: 'title_first_win',       name: 'はつしょうり！',             condition: 'バトルで 1しょう する' },
    { id: 'title_evolve_pro',      name: 'ちょうしんか たつじん',     condition: 'ちょうしんかを 10かい きめる' },
    { id: 'title_burst_hero',      name: 'ぎゃくてん ヒーロー',       condition: 'バーストかくせいで 5しょう する' },
    { id: 'title_dragon_buster',   name: 'ドラゴンバスター',           condition: 'ギガ・ダークドラゴンを たおす' },
    { id: 'title_mecha_breaker',   name: 'メカブレイカー',             condition: 'デストロイ・メカスカルを たおす' },
    { id: 'title_hard_slayer',     name: 'さいきょう ボスハンター',   condition: 'きょうりょくボス「つよい」を たおす' },
    { id: 'title_coop_bros',       name: 'さいきょう コンビ',         condition: 'きょうりょくボスせんを 10しょう' },
    { id: 'title_cpu_king',        name: 'CPU チャンピオン',           condition: 'CPU「つよい」に 5しょう' },
    { id: 'title_battle_50',       name: 'バトル マスター',           condition: 'バトルを 50かい あそぶ' },
    { id: 'title_fusion_debut',    name: 'クロス ごうたいし',         condition: 'クロスごうたいを はじめて つかう' },
    { id: 'title_fusion_20',       name: 'れんぞく クロスおう',       condition: 'クロスごうたいを 20かい つかう' },
    { id: 'title_fusion_all',      name: 'ぜんごうたいの はしゃ',     condition: 'クロスごうたい 36まい コンプリート' },
    { id: 'title_gacha_lucky',     name: 'ゴッドハンド',               condition: 'ガチャで LRを ゲットする' },
    { id: 'title_upgrade_star',    name: 'ミラクル しょうかく',       condition: '2だんかい しょうかくを みる' },
    { id: 'title_shuffle_ace',     name: 'シャッフル めいじん',       condition: '5まいシャッフルで URいじょうを あてる' },
    { id: 'title_kira_max',        name: 'キラキラ レジェンド',       condition: 'カードを キラLv5（かんとつ）にする' },
    { id: 'title_tower_clear',     name: 'クロスタワー せいは！',     condition: 'クロスタワー 10Fを せいはする' },
    { id: 'title_tower_20',        name: 'てんくうの ちょうせんしゃ', condition: 'クロスタワー 20Fに とうたつ' },
    { id: 'title_tower_30',        name: 'むげんの おうじゃ',         condition: 'クロスタワー 30Fに とうたつ' },
    { id: 'title_daily_hero',      name: 'デイリー ランナー',         condition: 'デイリータワーを 3にち あそぶ' },
    { id: 'title_relic_collector', name: 'おまもり コレクター',       condition: 'おまもりを 12しゅるい はっけん' },
    { id: 'title_dex_100',         name: 'カード はかせ',             condition: 'ずかん 100まい たっせい' },
    { id: 'title_dex_200',         name: 'だいずかん マスター',       condition: 'ずかん 200まい たっせい' },
    { id: 'title_dex_306',         name: 'クロス・マスター306',       condition: 'ずかん 306まい コンプリート' },
    { id: 'title_tribe_robo',      name: 'てっこうの しれいかん',     condition: 'ロボ 30まい コンプリート' },
    { id: 'title_tribe_dragon',    name: 'ドラゴン ロード',           condition: 'ドラゴン 30まい コンプリート' },
    { id: 'title_tribe_knight',    name: 'せいなる きしおう',         condition: 'ナイト 30まい コンプリート' },
    { id: 'title_tribe_dino',      name: 'ジュラシック キング',       condition: 'きょうりゅう 30まい コンプリート' },
    { id: 'title_tribe_ninja',     name: 'でんせつの しのび',         condition: 'にんじゃ 30まい コンプリート' },
    { id: 'title_tribe_space',     name: 'ぎんがの えいゆう',         condition: 'うちゅうせんし 30まい コンプリート' },
    { id: 'title_tribe_new3',      name: 'しんせかいの かいたくしゃ', condition: 'しん3しゅぞくの どれかを 30まい コンプ' }
  ];

  /* ============================================================
   * 2. DOM / 演出 / 安全ユーティリティ
   * ============================================================ */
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
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    if (tag === 'button' && !el.hasAttribute('type')) el.type = 'button';
    return el;
  }

  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) {
      for (var i = 0; i < c.length; i++) append(el, c[i]);
    } else {
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    }
  }

  function btn(label, cls, onclick, icon, disabled) {
    var b = h('button', {
      class: 'bt-btn ' + (cls || ''),
      disabled: !!disabled,
      onclick: onclick
    },
      icon ? h('span', { class: 'bt-ico', 'aria-hidden': 'true', text: icon }) : null,
      h('span', { class: 'bt-btn-label', text: label })
    );
    return b;
  }

  function readState() {
    if (BCB.Save && typeof BCB.Save.load === 'function') {
      try { return BCB.Save.load() || {}; } catch (e) { /* 安全フォールバック */ }
    }
    return {};
  }

  function isReducedMotion() {
    var os = false;
    try {
      os = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { os = false; }
    var st = readState();
    return !!(os || (st.settings && st.settings.reduced_flash));
  }

  // B-06 根治：未定義SEのときだけフォールバックし、連打抑制・ミュート時の { ok: false } で別SEを誤爆させない
  function playSfx(name, fallback, opts) {
    var A = window.GameAudio;
    if (!A || typeof A.playSfx !== 'function') return;
    try {
      if (Array.isArray(A.sfxNames) && A.sfxNames.indexOf(name) < 0) {
        if (fallback && A.sfxNames.indexOf(fallback) >= 0) {
          A.playSfx(fallback, opts);
        }
        return;
      }
      A.playSfx(name, opts);
    } catch (e) { /* 音エラーで操作を止めない */ }
  }

  // B-07 根治：タワー各画面で明示的に BGM を切り替える
  function playBgm(name, opts) {
    var A = window.GameAudio;
    if (!A || typeof A.playBgm !== 'function') return;
    try {
      A.playBgm(name, opts);
    } catch (e) { /* 音エラーで操作を止めない */ }
  }

  function vfxCall(fnName) {
    var V = window.GameVFX;
    if (!V || typeof V[fnName] !== 'function') return;
    try {
      var args = Array.prototype.slice.call(arguments, 1);
      V[fnName].apply(V, args);
    } catch (e) { /* 演出エラーで操作を止めない */ }
  }

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* 非対応端末 */ }
  }

  function cardById(id) {
    if (!id) return null;
    if (typeof id === 'object' && id.id) return id;
    if (BCB.Data && BCB.Data.CARDS_BY_ID && BCB.Data.CARDS_BY_ID[id]) return BCB.Data.CARDS_BY_ID[id];
    if (BCB.Data && Array.isArray(BCB.Data.CARDS)) {
      for (var i = 0; i < BCB.Data.CARDS.length; i++) {
        if (BCB.Data.CARDS[i].id === id) return BCB.Data.CARDS[i];
      }
    }
    var extBoss = window.BCB_CARDS_V3_BOSS;
    var bList = extBoss && (Array.isArray(extBoss.BOSS_CARDS) ? extBoss.BOSS_CARDS : extBoss.CARDS);
    if (Array.isArray(bList)) {
      for (var j = 0; j < bList.length; j++) {
        if (bList[j] && bList[j].id === id) return bList[j];
      }
    }
    return null;
  }

  function isBossCardObj(cardOrId) {
    var c = cardById(cardOrId);
    return !!(c && (c.category === 'boss' || c.rarity === 'BOSS'));
  }

  function countBossCardsInList(list) {
    if (!Array.isArray(list)) return 0;
    if (BCB.Tower && typeof BCB.Tower.countDeckBossCards === 'function') {
      try { return BCB.Tower.countDeckBossCards(list); } catch (e) { /* フォールバック */ }
    }
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var cid = typeof item === 'string' ? item : (item && (item.cardId || item.id));
      if (isBossCardObj(cid)) n++;
    }
    return n;
  }

  function tribeInfo(id) {
    if (BCB.Data && BCB.Data.TRIBES && BCB.Data.TRIBES[id]) return BCB.Data.TRIBES[id];
    return TRIBE_FALLBACK[id] || { name: id || '？？？', emoji: '🃏', color: '#7f8ee0' };
  }

  function elemInfo(id) {
    if (BCB.Data && BCB.Data.ELEMENTS && BCB.Data.ELEMENTS[id]) return BCB.Data.ELEMENTS[id];
    return ELEMENT_FALLBACK[id] || { name: id || 'ひかり', emoji: '✨', color: '#ffe066' };
  }

  function relicById(id) {
    if (!id) return null;
    if (typeof id === 'object' && id.id) return id;
    if (BCB.Tower && BCB.Tower.RELICS_BY_ID && BCB.Tower.RELICS_BY_ID[id]) return BCB.Tower.RELICS_BY_ID[id];
    if (BCB.Tower && Array.isArray(BCB.Tower.RELICS)) {
      for (var i = 0; i < BCB.Tower.RELICS.length; i++) {
        if (BCB.Tower.RELICS[i].id === id) return BCB.Tower.RELICS[i];
      }
    }
    return {
      id: String(id),
      name: String(id),
      rarity: 'common',
      timing: 'on_power_calc',
      description: 'ふしぎな おまもりだよ！'
    };
  }

  function relicEmoji(relic) {
    if (!relic) return '🔮';
    if (relic.emoji || relic.icon) return relic.emoji || relic.icon;
    return RELIC_EMOJI_MAP[relic.id] || '🔮';
  }

  function relicDesc(relic) {
    if (!relic) return '';
    return relic.description || relic.desc || relic.short_text || relic.text || 'バトルで ちからを かしてくれるよ！';
  }

  function relicRarityKey(relic) {
    var r = (relic && relic.rarity ? String(relic.rarity) : 'common').toLowerCase();
    if (r === 'legend' || r === 'legendary' || r === 'lr' || r === 'ur') return 'legend';
    if (r === 'rare' || r === 'sr' || r === 'ssr') return 'rare';
    return 'common';
  }

  function todayStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return y + '-' + m + '-' + day;
  }

  // カード描画：必ず BCB.UI.renderCardElement を優先使用（SVG手描き禁止）
  function renderCardBox(cardOrId, opts) {
    var o = opts || {};
    var card = cardById(cardOrId);
    var st = readState();
    var kira = o.kira;
    if (kira === undefined && card && st.collection && st.collection[card.id]) {
      kira = st.collection[card.id].kira_level || 1;
    }
    var node = null;
    if (BCB.UI && typeof BCB.UI.renderCardElement === 'function' && card) {
      try {
        node = BCB.UI.renderCardElement(card, {
          size: o.size || 'md',
          kira: kira || 1,
          costOverride: o.costOverride,
          badge: o.badge,
          glow: o.glow,
          locked: o.locked
        });
      } catch (e) { node = null; }
    }
    if (!(node instanceof Element)) {
      var el = card ? elemInfo(card.element) : elemInfo('light');
      var tr = card ? tribeInfo(card.tribe) : tribeInfo('robo');
      var rarity = (card && card.rarity) || 'R';
      var cost = card ? (card.category === 'fusion' ? (card.fusion_cost || 4) : card.cost) : 1;
      node = h('div', { class: 'bt-fallback-card', 'data-rarity': rarity, style: '--el:' + el.color },
        h('div', { class: 'bt-fc-top' },
          h('span', { class: 'bt-fc-cost', text: String(cost) }),
          h('span', { class: 'bt-fc-el', text: el.emoji })
        ),
        h('div', { class: 'bt-fc-mid', 'aria-hidden': 'true', text: tr.emoji }),
        h('div', { class: 'bt-fc-foot' },
          h('span', { class: 'bt-fc-rar', text: rarity }),
          h('span', { class: 'bt-fc-pow', text: String(card ? card.power : '???') }),
          h('span', { class: 'bt-fc-name', text: card ? card.name : 'カード' })
        )
      );
    }
    var isCompact = !!(o.compact || o.size === 'sm');
    var isBoss = isBossCardObj(card);
    var wrap = h('div', {
      class: 'bt-cardbox' + (isCompact ? ' is-compact' : '') + (o.isTrialBoss ? ' is-trial-boss-card' : ''),
      'data-rarity': (card && card.rarity) || 'R',
      'data-boss': isBoss ? 'true' : null
    }, node);
    if (o.boost && o.boost > 0) {
      wrap.appendChild(h('span', { class: 'bt-boost-badge', text: '+' + o.boost }));
    }
    if (o.tagText) {
      wrap.appendChild(h('span', { class: 'bt-card-tag ' + (o.tagCls || ''), text: o.tagText }));
    }
    return wrap;
  }

  // 前の画面タップの click 貫通防止
  function guardClicks(root) {
    var pressed = false;
    root.addEventListener('pointerdown', function () { pressed = true; }, true);
    root.addEventListener('click', function (e) {
      if (!pressed && e.detail > 0) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
  }

  function mountScreen(container, cls) {
    injectStyle();
    container.innerHTML = '';
    var root = h('div', { class: 'bt-root ' + (cls || '') + (isReducedMotion() ? ' is-calm' : '') });
    guardClicks(root);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    container.appendChild(root);
    return root;
  }

  function showToast(root, text) {
    if (!root) return;
    var old = root.querySelector('.bt-toast');
    if (old) old.remove();
    var el = h('div', { class: 'bt-toast', role: 'status', text: text });
    root.appendChild(el);
    setTimeout(function () { if (el.isConnected) el.remove(); }, 2500);
  }

  // 軽いお祝いパーティクル（Canvas 2D・SVG不使用）
  function burstConfetti(host, count) {
    if (!host || isReducedMotion()) return;
    var cv = h('canvas', { class: 'bt-fx-canvas', 'aria-hidden': 'true' });
    host.appendChild(cv);
    var ctx = cv.getContext('2d');
    if (!ctx) { cv.remove(); return; }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = host.clientWidth || 600;
    var ht = host.clientHeight || 400;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(ht * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var colors = ['#ffd21f', '#ff66cc', '#4de1ff', '#5dff8f', '#ff6b4a', '#ffffff'];
    var parts = [];
    var n = count || 44;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 140 + Math.random() * 340;
      parts.push({
        x: w * (0.25 + Math.random() * 0.5),
        y: ht * (0.25 + Math.random() * 0.3),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 140,
        size: 5 + Math.random() * 7,
        rot: Math.random() * 6.28,
        spin: (Math.random() - 0.5) * 10,
        color: colors[i % colors.length],
        life: 0.75 + Math.random() * 0.55
      });
    }
    var last = 0;
    function step(now) {
      if (!cv.isConnected) return;
      var dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016);
      last = now;
      ctx.clearRect(0, 0, w, ht);
      var alive = 0;
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        p.life -= dt;
        if (p.life <= 0) continue;
        alive++;
        p.vy += 460 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 0.35);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
        ctx.restore();
      }
      if (alive > 0) requestAnimationFrame(step);
      else cv.remove();
    }
    requestAnimationFrame(step);
  }

  // 共通モーダル（フォーカス復帰・Esc・Tabトラップ・背景貫通防止）
  function openModal(opts) {
    injectStyle();
    var before = document.activeElement;
    var closed = false;
    var panel = h('div', {
      class: 'bt-panel ' + (opts.cls || ''),
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': opts.label || 'おしらせ',
      tabindex: '-1'
    });
    var back = h('div', { class: 'bt-root bt-backdrop' + (isReducedMotion() ? ' is-calm' : '') }, panel);
    guardClicks(back);

    function close(res) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      if (before && before.isConnected && before.focus) {
        try { before.focus({ preventScroll: true }); } catch (e) { /* 無視 */ }
      }
      if (typeof opts.onClose === 'function') opts.onClose(res);
    }

    function onKey(e) {
      var layers = document.querySelectorAll('.bt-backdrop');
      if (layers[layers.length - 1] !== back) return;
      if (e.key === 'Escape' && !opts.noEscape) {
        e.preventDefault();
        playSfx('tap');
        close();
        return;
      }
      if (e.key !== 'Tab') return;
      var focusables = panel.querySelectorAll('button:not([disabled]),[tabindex]:not([tabindex="-1"]),input:not([disabled])');
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      var active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    var downOnBack = false;
    back.addEventListener('pointerdown', function (e) { downOnBack = (e.target === back); });
    back.addEventListener('click', function (e) {
      if (e.target === back && downOnBack && !opts.noBackdropClose) {
        playSfx('tap');
        close();
      }
    });
    back.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', onKey, true);

    var mountTarget = document.getElementById('modal-layer') || document.body;
    mountTarget.appendChild(back);

    if (!opts.noCloseBtn) {
      panel.appendChild(h('button', {
        class: 'bt-close',
        'aria-label': 'とじる',
        'data-modal-close': '1',
        onclick: function () { playSfx('tap'); close(); },
        text: '✕'
      }));
    }
    opts.build(panel, close);
    try { panel.focus({ preventScroll: true }); } catch (e) { /* 無視 */ }
    return { close: close, panel: panel };
  }

  // 報酬オブジェクトを子ども向けチップ配列へ変換
  function formatRewardItems(rew) {
    var list = [];
    if (!rew || typeof rew !== 'object') return list;
    var jewels = rew.jewels || rew.cross_jewels || rew.crossJewels || 0;
    var tickets = rew.tickets || rew.normalTickets || (rew.ticketsObj && rew.ticketsObj.normal) || 0;
    var tenTickets = rew.tenTickets || 0;
    var ssrTickets = rew.ssrTickets || rew.ssr_tickets || 0;
    var urTickets = rew.urTickets || rew.ur_tickets || 0;
    var shards = rew.shards || rew.cross_shards || rew.crossShards || 0;
    var heartsFull = !!(rew.refillHearts || rew.heartsFull || rew.fullHearts || rew.luckyHeartsFull);
    var titleId = rew.title || rew.titleId;

    if (jewels > 0) list.push({ icon: '💎', text: jewels + ' ジュエル', cls: 'is-jewel' });
    if (tickets > 0) list.push({ icon: '🎫', text: 'チケット ×' + tickets, cls: 'is-ticket' });
    if (tenTickets > 0) list.push({ icon: '🎟️', text: '10れんチケット ×' + tenTickets, cls: 'is-ticket' });
    if (ssrTickets > 0) list.push({ icon: '🌟', text: 'SSRかくてい ×' + ssrTickets, cls: 'is-ssr' });
    if (urTickets > 0) list.push({ icon: '🌈', text: 'URかくてい ×' + urTickets, cls: 'is-ur' });
    if (shards > 0) list.push({ icon: '✨', text: 'かけら ×' + shards, cls: 'is-shard' });
    if (heartsFull) list.push({ icon: '💖', text: 'ハート ぜんかいふく', cls: 'is-heart' });
    if (titleId) {
      var tObj = findTitleMeta(titleId);
      list.push({ icon: '🎖️', text: 'しょうごう「' + (tObj ? tObj.name : titleId) + '」', cls: 'is-title' });
    }
    return list;
  }

  function renderRewardChips(rew) {
    var items = formatRewardItems(rew);
    if (!items.length) return null;
    return h('div', { class: 'bt-rew-chips' }, items.map(function (it) {
      return h('span', { class: 'bt-rew-chip ' + it.cls },
        h('span', { 'aria-hidden': 'true', text: it.icon }),
        h('span', { text: it.text })
      );
    }));
  }

  function allTitlesList() {
    if (BCB.Meta && Array.isArray(BCB.Meta.TITLES) && BCB.Meta.TITLES.length) {
      return BCB.Meta.TITLES;
    }
    return FALLBACK_TITLES;
  }

  function findTitleMeta(id) {
    var list = allTitlesList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  /* ============================================================
   * 3. タワー共通データヘルパー
   * ============================================================ */
  function getRentalDeckInfo() {
    if (BCB.Tower && typeof BCB.Tower.getRentalDeck === 'function') {
      try {
        var r = BCB.Tower.getRentalDeck();
        if (Array.isArray(r) && r.length) return { name: 'レンタル おすすめ10まい', cards: r.slice(0, 10) };
        if (r && Array.isArray(r.cards)) return { name: r.name || 'レンタル おすすめ10まい', cards: r.cards.slice(0, 10) };
      } catch (e) { /* フォールバック */ }
    }
    if (BCB.Save && typeof BCB.Save.buildAutoDeck === 'function') {
      try {
        var auto = BCB.Save.buildAutoDeck('balance');
        if (Array.isArray(auto) && auto.length) return { name: 'レンタル おすすめ10まい', cards: auto.slice(0, 10) };
      } catch (e) { /* フォールバック */ }
    }
    var fallback = [];
    if (BCB.Data && Array.isArray(BCB.Data.CARDS)) {
      for (var i = 0; i < BCB.Data.CARDS.length && fallback.length < 10; i++) {
        var c = BCB.Data.CARDS[i];
        if (c.category !== 'fusion' && c.tribe !== 'fusion') fallback.push(c.id);
      }
    }
    return { name: 'レンタル おすすめ10まい', cards: fallback };
  }

  function getSavedDecksForSide(side) {
    var out = [];
    var st = readState();
    var rawList = (st.decks && Array.isArray(st.decks[side])) ? st.decks[side] : [];
    var count = Math.max(DECK_SLOT_COUNT, rawList.length);
    for (var i = 0; i < count; i++) {
      var d = null;
      if (BCB.Save && typeof BCB.Save.getDeck === 'function') {
        try { d = BCB.Save.getDeck(side, i); } catch (e) { d = null; }
      }
      if (!d && rawList[i]) d = rawList[i];
      if (d && Array.isArray(d.cards) && d.cards.length) {
        out.push({ slot: i, name: d.name || ('デッキ ' + (i + 1)), cards: d.cards.slice() });
      }
    }
    return out;
  }

  function getFloorNodeType(floor) {
    if (BCB.Tower && Array.isArray(BCB.Tower.FLOOR_BEATS) && floor >= 1 && floor <= BCB.Tower.FLOOR_BEATS.length) {
      var b = BCB.Tower.FLOOR_BEATS[floor - 1];
      if (b && (b.nodeType || b.type)) return b.nodeType || b.type;
    }
    if (floor <= 10) {
      var map10 = { 1: 'teach', 2: 'combat', 3: 'rest', 4: 'elite', 5: 'midboss', 6: 'rest', 7: 'combat', 8: 'elite', 9: 'rest', 10: 'climax' };
      return map10[floor] || 'combat';
    }
    var m = floor % 5;
    if (m === 1) return 'combat';
    if (m === 2) return 'elite';
    if (m === 3) return 'rest';
    if (m === 4) return 'elite';
    return 'endless_boss';
  }

  function getFloorIntensity(floor) {
    if (BCB.Tower && Array.isArray(BCB.Tower.FLOOR_BEATS) && floor >= 1 && floor <= BCB.Tower.FLOOR_BEATS.length) {
      var b = BCB.Tower.FLOOR_BEATS[floor - 1];
      if (b && typeof b.intensity === 'number') return b.intensity;
    }
    var table = { 1: 0.2, 2: 0.45, 3: 0.1, 4: 0.72, 5: 0.85, 6: 0.1, 7: 0.55, 8: 0.8, 9: 0.2, 10: 1.0 };
    if (floor <= 10) return table[floor] || 0.5;
    var m = floor % 5;
    if (m === 3) return 0.15;
    if (m === 0) return 1.0;
    if (m === 2 || m === 4) return 0.85;
    return 0.65;
  }

  function safeFloorInfo(run) {
    var info = null;
    if (BCB.Tower && typeof BCB.Tower.getFloorInfo === 'function' && run) {
      try { info = BCB.Tower.getFloorInfo(run); } catch (e) { info = null; }
    }
    var floor = (run && run.floor) || 1;
    var nodeType = (info && (info.nodeType || info.type)) || getFloorNodeType(floor);
    return {
      floor: (info && info.floor) || floor,
      nodeType: nodeType,
      label: (info && info.label) || null,
      intensity: (info && typeof info.intensity === 'number') ? info.intensity : getFloorIntensity(floor),
      enemyLife: (info && typeof info.enemyLife === 'number') ? info.enemyLife : null,
      enemyPowerBonus: (info && typeof info.enemyPowerBonus === 'number') ? info.enemyPowerBonus : null,
      cpuLevel: (info && info.cpuLevel) || null,
      jewelReward: (info && typeof info.jewelReward === 'number') ? info.jewelReward : null,
      ticketReward: (info && typeof info.ticketReward === 'number') ? info.ticketReward : 0,
      hasCardReward: info && info.hasCardReward !== undefined ? !!info.hasCardReward : (nodeType !== 'rest'),
      hasRelicReward: info && info.hasRelicReward !== undefined ? !!info.hasRelicReward : (nodeType === 'elite' || nodeType === 'midboss' || nodeType === 'endless_boss'),
      restActions: (info && info.restActions) || (floor === 9 ? 2 : 1),
      enemyPreview: (info && (info.enemyPreview || info.enemy)) || null,
      rule: (info && info.rule) || null,
      isBoss: !!(info && info.isBoss) || nodeType === 'midboss' || nodeType === 'climax' || nodeType === 'boss' || nodeType === 'endless_boss',
      raw: info
    };
  }

  function normalizeDeckEntry(entry, idx) {
    if (typeof entry === 'string') return { uid: 'card_' + idx, cardId: entry, towerBoost: 0, isTrialBoss: false };
    if (!entry) return null;
    return {
      uid: entry.uid || ('card_' + idx),
      cardId: entry.cardId || entry.id,
      towerBoost: Number(entry.towerBoost || entry.boost || 0),
      isTrialBoss: entry.isTrialBoss === true
    };
  }

  function renderLifeHearts(life, maxLife) {
    var cur = Math.max(0, Number(life || 0));
    var max = Math.max(cur, Number(maxLife || 5));
    var wrap = h('span', { class: 'bt-hearts', 'aria-label': 'ライフ ' + cur + ' わる ' + max });
    var visualMax = Math.min(max, 10);
    for (var i = 0; i < visualMax; i++) {
      wrap.appendChild(h('span', {
        class: 'bt-heart' + (i < cur ? ' is-on' : ' is-off'),
        'aria-hidden': 'true',
        text: i < cur ? '❤️' : '🖤'
      }));
    }
    wrap.appendChild(h('b', { class: 'bt-heart-num', text: cur + '/' + max }));
    return wrap;
  }

  function openRelicDetailModal(relicOrId) {
    var rel = relicById(relicOrId);
    if (!rel) return;
    var rKey = relicRarityKey(rel);
    var rMeta = RELIC_RARITY_META[rKey] || RELIC_RARITY_META.common;
    var accentColor = rel.color || rMeta.color;
    var timingTxt = RELIC_TIMING_LABEL[rel.timing] || 'バトルちゅう';
    openModal({
      label: rel.name || 'おまもり',
      cls: 'is-narrow bt-relic-modal',
      build: function (panel, close) {
        append(panel, [
          h('div', { class: 'bt-relic-hero', style: '--rc:' + accentColor },
            h('div', { class: 'bt-relic-bigico', 'aria-hidden': 'true', text: relicEmoji(rel) }),
            h('div', { class: 'bt-relic-htext' },
              h('span', { class: 'bt-rar-pill', style: '--rc:' + accentColor, text: rMeta.icon + ' ' + rMeta.label }),
              h('h2', { text: rel.name || 'おまもり' })
            )
          ),
          h('div', { class: 'bt-info-box' },
            h('small', { text: 'はつどう タイミング' }),
            h('b', { text: timingTxt })
          ),
          h('div', { class: 'bt-info-box is-accent' },
            h('small', { text: 'こうか' }),
            h('p', { class: 'bt-relic-desc', text: relicDesc(rel) })
          ),
          h('div', { class: 'bt-actions' },
            btn('わかった！', 'is-primary is-wide', function () { playSfx('tap'); close(); })
          )
        ]);
      }
    });
  }

  function openCardDetailModal(cardOrId, boost, extra) {
    var card = cardById(cardOrId);
    if (!card) return;
    var ex = extra || {};
    var tr = tribeInfo(card.tribe);
    var el = elemInfo(card.element);
    var sk = card.skill || {};
    var totalPow = Number(card.power || 0) + Number(boost || 0);
    var isBoss = isBossCardObj(card);
    openModal({
      label: card.name,
      cls: 'is-detail',
      build: function (panel, close) {
        append(panel, [
          h('div', { class: 'bt-card-detail-wrap' },
            h('div', { class: 'bt-card-detail-art' },
              renderCardBox(card, {
                size: 'lg',
                boost: boost,
                isTrialBoss: !!ex.isTrialBoss
              })
            ),
            h('div', { class: 'bt-card-detail-info' },
              ex.isTrialBoss
                ? h('span', { class: 'bt-trial-boss-badge is-inline', text: '👑 おためし ボス！（この タワー げんてい）' })
                : (isBoss ? h('span', { class: 'bt-boss-count-pill', text: '👑 ボスカード' }) : null),
              h('h2', { text: card.name }),
              h('div', { class: 'bt-chip-row' },
                h('span', { class: 'bt-chip', text: tr.emoji + ' ' + tr.name }),
                h('span', { class: 'bt-chip', style: '--c:' + el.color, text: el.emoji + ' ' + el.name }),
                h('span', { class: 'bt-chip', style: '--c:' + (RARITY_COLOR[card.rarity] || '#4da6ff'), text: card.rarity })
              ),
              h('div', { class: 'bt-stat-grid' },
                h('div', { class: 'bt-stat-box' },
                  h('small', { text: 'パワー' }),
                  h('b', { text: boost ? (totalPow + ' (+' + boost + ')') : String(totalPow) })
                ),
                h('div', { class: 'bt-stat-box' },
                  h('small', { text: 'パワーだま' }),
                  h('b', { text: '🔵 ' + (card.category === 'fusion' ? (card.fusion_cost || 4) : card.cost) })
                )
              ),
              h('div', { class: 'bt-info-box' },
                h('small', { text: 'スキル' }),
                h('b', { text: (sk.emoji ? sk.emoji + ' ' : '') + (sk.name || 'なし') }),
                h('p', { text: sk.short_text || sk.description || '' })
              ),
              btn('とじる', 'is-primary', function () { playSfx('tap'); close(); })
            )
          )
        ]);
      }
    });
  }

  function openRunDeckModal(run, opts) {
    if (!run) return;
    var o = opts || {};
    playBgm('title');
    var entries = (run.deck || []).map(normalizeDeckEntry).filter(Boolean);
    var bossCount = countBossCardsInList(entries);
    entries.sort(function (a, b) {
      var ca = cardById(a.cardId) || { cost: 9, power: 0 };
      var cb = cardById(b.cardId) || { cost: 9, power: 0 };
      return (ca.cost - cb.cost) || ((cb.power + b.towerBoost) - (ca.power + a.towerBoost));
    });
    var fusions = Array.isArray(run.ownedFusionIds) ? run.ownedFusionIds : [];

    openModal({
      label: 'いまの ランデッキ',
      cls: 'is-wide',
      onClose: function () {
        if (o.restoreBgm) playBgm(o.restoreBgm);
      },
      build: function (panel, close) {
        var grid = h('div', { class: 'bt-deck-grid' }, entries.map(function (ent) {
          var card = cardById(ent.cardId);
          var isBoss = isBossCardObj(card);
          return h('button', {
            class: 'bt-deck-card-btn',
            'aria-label': (card ? card.name : ent.cardId) + (ent.towerBoost ? ' きょうか +' + ent.towerBoost : ''),
            onclick: function () { playSfx('tap'); openCardDetailModal(ent.cardId, ent.towerBoost, { isTrialBoss: ent.isTrialBoss }); }
          },
            renderCardBox(ent.cardId, {
              size: 'sm',
              compact: true,
              boost: ent.towerBoost,
              isTrialBoss: ent.isTrialBoss,
              tagText: ent.isTrialBoss ? '👑 おためし' : (isBoss ? '👑 ボス' : null),
              tagCls: ent.isTrialBoss ? 'is-boss-trial' : (isBoss ? 'is-boss' : '')
            })
          );
        }));

        var body = h('div', { class: 'bt-modal-scroll' }, [
          h('div', { class: 'bt-deck-modal-meta' },
            h('p', { class: 'bt-subnote', text: 'カードを タップすると なまえと スキルが おおきく みられるよ！（' + entries.length + 'まい / 8〜15まい）' }),
            bossCount > 0 ? h('span', { class: 'bt-boss-count-pill', text: '👑 ボス ' + bossCount + 'まい' }) : null
          ),
          grid
        ]);

        if (fusions.length) {
          body.appendChild(h('h3', { class: 'bt-sec-title', text: '🌈 つかえる クロスごうたい（' + fusions.length + 'まい）' }));
          body.appendChild(h('div', { class: 'bt-deck-grid is-fusion' }, fusions.slice(0, 12).map(function (fid) {
            var fc = cardById(fid);
            return h('button', {
              class: 'bt-deck-card-btn',
              'aria-label': fc ? fc.name : fid,
              onclick: function () { playSfx('tap'); openCardDetailModal(fid, 0); }
            }, renderCardBox(fid, { size: 'sm', compact: true }));
          })));
        }

        append(panel, [
          h('h2', { text: '🃏 いまの ランデッキ（' + entries.length + 'まい）' }),
          body,
          h('div', { class: 'bt-actions' },
            btn('とじる', 'is-primary', function () { playSfx('tap'); close(); })
          )
        ]);
      }
    });
  }

  // P2-5 対応：SEED などの管理用コードは前面に出さず、記録の詳細モーダルに収める
  function openRecordDetailModal(info) {
    var d = info || {};
    var rows = [
      { label: 'モード', value: d.mode === 'daily' ? '📅 デイリータワー' : '🗼 つうじょうタワー' },
      { label: 'スタイル', value: d.style === 'master' ? '🔥 マスター' : '🦸 ヒーロー' }
    ];
    if (d.floor !== undefined && d.floor !== null) {
      rows.push({ label: 'かいそう', value: d.floor + 'F' });
    }
    if (d.turnsTotal !== undefined && d.turnsTotal !== null) {
      rows.push({ label: 'ごうけい ターン', value: d.turnsTotal + 'ターン' });
    }
    if (d.fusionsUsedTotal !== undefined && d.fusionsUsedTotal !== null) {
      rows.push({ label: 'クロスごうたい', value: d.fusionsUsedTotal + 'かい' });
    }
    if (d.dailyDate) {
      rows.push({ label: 'ひづけ', value: d.dailyDate });
    }
    rows.push({ label: 'シード（きろくコード）', value: d.seed || '---' });

    openModal({
      label: 'きろくの しょうさい',
      cls: 'is-narrow',
      build: function (panel, close) {
        append(panel, [
          h('h2', { text: '📋 きろくの しょうさい' }),
          h('div', { class: 'bt-record-detail-list' }, rows.map(function (r) {
            return h('div', { class: 'bt-record-detail-row' },
              h('small', { text: r.label }),
              h('b', { text: r.value })
            );
          })),
          h('div', { class: 'bt-actions' },
            btn('とじる', 'is-primary is-wide', function () { playSfx('tap'); close(); })
          )
        ]);
      }
    });
  }

  function openRelicListModal(relicIds) {
    var ids = Array.isArray(relicIds) ? relicIds : [];
    openModal({
      label: 'もっている おまもり',
      cls: 'is-wide',
      build: function (panel, close) {
        var content;
        if (!ids.length) {
          content = h('div', { class: 'bt-empty-box' },
            h('p', { text: 'まだ おまもりを もっていないよ。' }),
            h('small', { text: '4F・5F・8Fの きょうてきや ボスに かつと ゲットできるよ！' })
          );
        } else {
          content = h('div', { class: 'bt-relic-list-grid' }, ids.map(function (rid) {
            var rel = relicById(rid);
            var rKey = relicRarityKey(rel);
            var rMeta = RELIC_RARITY_META[rKey] || RELIC_RARITY_META.common;
            var accentColor = rel.color || rMeta.color;
            return h('button', {
              class: 'bt-relic-card',
              style: '--rc:' + accentColor,
              onclick: function () { playSfx('tap'); openRelicDetailModal(rel); }
            },
              h('div', { class: 'bt-relic-card-top' },
                h('span', { class: 'bt-relic-card-ico', 'aria-hidden': 'true', text: relicEmoji(rel) }),
                h('span', { class: 'bt-rar-pill', style: '--rc:' + accentColor, text: rMeta.label })
              ),
              h('b', { class: 'bt-relic-card-name', text: rel.name }),
              h('p', { class: 'bt-relic-card-desc', text: relicDesc(rel) })
            );
          }));
        }
        append(panel, [
          h('h2', { text: '🔮 もっている おまもり（' + ids.length + 'こ）' }),
          h('div', { class: 'bt-modal-scroll' }, content),
          h('div', { class: 'bt-actions' },
            btn('とじる', 'is-primary', function () { playSfx('tap'); close(); })
          )
        ]);
      }
    });
  }

  /* ============================================================
   * 4. デイリースコアボードモーダル
   * ============================================================ */
  function getDailyRankingsSafe(date) {
    if (BCB.Tower && typeof BCB.Tower.getDailyRankings === 'function') {
      try {
        var r = BCB.Tower.getDailyRankings(date);
        if (Array.isArray(r)) return r;
      } catch (e) { /* フォールバック */ }
    }
    var st = readState();
    var arr = (st.tower_profile && Array.isArray(st.tower_profile.daily_rankings)) ? st.tower_profile.daily_rankings : [];
    if (!date || date === 'all') return arr;
    return arr.filter(function (x) { return !x.date || x.date === date; });
  }

  function buildRankingTable(rankings, highlightRunId) {
    if (!rankings || !rankings.length) {
      return h('div', { class: 'bt-empty-box' },
        h('p', { text: 'まだ きろくが ないよ！' }),
        h('small', { text: 'デイリータワーに ちょうせんして 1ばんの きろくを つくろう！' })
      );
    }
    var sorted = rankings.slice().sort(function (a, b) {
      return (Number(b.score || 0) - Number(a.score || 0)) || (Number(b.floor || 0) - Number(a.floor || 0));
    });
    return h('ol', { class: 'bt-rank-list' }, sorted.slice(0, 15).map(function (row, idx) {
      var medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : String(idx + 1);
      var isMe = highlightRunId && (row.runId === highlightRunId);
      return h('li', { class: 'bt-rank-row' + (idx < 3 ? ' is-top' : '') + (isMe ? ' is-me' : '') },
        h('span', { class: 'bt-rank-pos', text: medal }),
        h('div', { class: 'bt-rank-main' },
          h('b', { text: row.playerName || row.name || 'プレイヤー' }),
          h('small', { text: (row.floor || row.reachedFloor || 1) + 'F とうたつ' + (row.style === 'master' ? ' ・ マスター' : ' ・ ヒーロー') + (row.date ? ' ・ ' + row.date : '') })
        ),
        h('strong', { class: 'bt-rank-score', text: Number(row.score || 0).toLocaleString() + ' pt' })
      );
    }));
  }

  function openDailyRankingModal(date, onClose) {
    var dStr = date || todayStr();
    var showAll = false;
    return openModal({
      label: 'デイリー ランキング',
      cls: 'is-wide',
      onClose: onClose,
      build: function (panel, close) {
        var tabs = h('div', { class: 'bt-seg-row' });
        var body = h('div', { class: 'bt-modal-scroll' });
        var seedTxt = (BCB.Tower && typeof BCB.Tower.getDailySeed === 'function')
          ? BCB.Tower.getDailySeed(dStr) : ('DAILY-' + dStr);

        function draw() {
          tabs.innerHTML = '';
          append(tabs, [
            h('button', {
              class: 'bt-seg-btn',
              'aria-pressed': String(!showAll),
              onclick: function () { playSfx('tap'); showAll = false; draw(); },
              text: '📅 きょう（' + dStr + '）'
            }),
            h('button', {
              class: 'bt-seg-btn',
              'aria-pressed': String(showAll),
              onclick: function () { playSfx('tap'); showAll = true; draw(); },
              text: '🏆 これまでの ぜんきろく'
            })
          ]);
          body.innerHTML = '';
          var list = getDailyRankingsSafe(showAll ? 'all' : dStr);
          body.appendChild(buildRankingTable(list, null));
        }

        append(panel, [
          h('h2', { text: '🏅 デイリータワー スコアボード' }),
          tabs,
          body,
          h('div', { class: 'bt-actions' },
            btn('きろくの しょうさい', 'is-sub is-sm', function () {
              playSfx('tap');
              openRecordDetailModal({ mode: 'daily', dailyDate: dStr, seed: seedTxt });
            }, '📋'),
            btn('とじる', 'is-primary', function () { playSfx('tap'); close(); })
          )
        ]);
        draw();
      }
    });
  }

  /* ============================================================
   * 5. BCB.TowerUI : メイン画面・マップ・リワード・休憩所・リザルト
   * ============================================================ */
  function renderTowerScreen(containerEl, onBack, onStartBattle) {
    var root = mountScreen(containerEl, 'bt-tower-screen');
    var alive = true;
    var busy = false;
    var endlessConfirmedForRunId = null;
    var drawNotice = null;

    // セットアップ選択状態
    var setup = {
      mode: 'normal',        // 'normal' | 'daily'
      style: 'hero',         // 'hero' | 'master'
      playerSide: 'p1',      // 'p1' | 'p2'
      playerName: 'プレイヤー1',
      deckKey: 'rental',     // 'rental' | 'p1:0'..'p1:4' | 'p2:0'..'p2:4'
      forceSetup: false      // アクティブランがあっても新規画面を開く場合
    };

    function leave() {
      if (busy) return;
      alive = false;
      root.remove();
      if (typeof onBack === 'function') onBack();
    }

    if (!BCB.Tower) {
      append(root, [
        h('div', { class: 'bt-empty-screen' },
          h('h2', { text: '🗼 クロスタワー じゅんびちゅう' }),
          h('p', { text: 'タワーの データを よみこめなかったよ。 もういちど ひらいてね。' }),
          btn('もどる', 'is-primary is-big', leave, '◀')
        )
      ]);
      return { destroy: function () { alive = false; root.remove(); }, refresh: function () {} };
    }

    function loadActiveRun() {
      try {
        if (typeof BCB.Tower.hasActiveRun === 'function' && !BCB.Tower.hasActiveRun()) return null;
        return typeof BCB.Tower.loadRun === 'function' ? BCB.Tower.loadRun() : null;
      } catch (e) { return null; }
    }

    function getSelectedDeckCards() {
      if (setup.deckKey === 'rental') return getRentalDeckInfo().cards;
      var parts = setup.deckKey.split(':');
      var side = parts[0] || 'p1';
      var idx = Number(parts[1] || 0);
      var decks = getSavedDecksForSide(side);
      for (var i = 0; i < decks.length; i++) {
        if (decks[i].slot === idx) return decks[i].cards;
      }
      return getRentalDeckInfo().cards;
    }

    function getSelectedDeckLabel() {
      if (setup.deckKey === 'rental') return '✨ レンタル おすすめ10まい';
      var parts = setup.deckKey.split(':');
      var side = parts[0] || 'p1';
      var idx = Number(parts[1] || 0);
      var decks = getSavedDecksForSide(side);
      for (var i = 0; i < decks.length; i++) {
        if (decks[i].slot === idx) {
          return (side === 'p2' ? 'プレイヤー2' : 'プレイヤー1') + '「' + decks[i].name + '」';
        }
      }
      return '✨ レンタル おすすめ10まい';
    }

    function renderHeader(titleText, modeForTheme, extraRight) {
      var st = readState();
      var jewels = Number(st.cross_jewels || 0);
      var bestFloor = Number((st.tower_profile && st.tower_profile.best_floor) || 0);
      root.classList.toggle('is-daily', modeForTheme === 'daily');
      return h('header', { class: 'bt-head' },
        btn('もどる', 'is-back', function () { playSfx('tap'); leave(); }, '◀'),
        h('h1', { class: 'bt-title', text: titleText }),
        h('div', { class: 'bt-head-right' },
          h('span', { class: 'bt-pill is-jewel', 'aria-label': 'クロスジュエル ' + jewels }, '💎 ' + jewels.toLocaleString()),
          bestFloor > 0 ? h('span', { class: 'bt-pill is-best', text: '🏆 さいこう ' + bestFloor + 'F' }) : null,
          btn('ランキング', 'is-sub is-sm', function () { playSfx('tap'); openDailyRankingModal(todayStr()); }, '🏅'),
          extraRight || null
        )
      );
    }

    /* ---------- A. ロビー / 新規挑戦セットアップ ---------- */
    function drawLobby(activeRun) {
      if (!alive) return;
      playBgm('title');
      root.innerHTML = '';
      var isDaily = setup.mode === 'daily';
      var dailyDate = todayStr();

      append(root, renderHeader(isDaily ? '📅 デイリータワー' : '🗼 クロスタワー', setup.mode));

      var scroll = h('div', { class: 'bt-scroll bt-lobby-scroll' });

      // 1) 続きから再開 / 未精算ごほうび受取バナー（アクティブランがある場合）
      if (activeRun && !setup.forceSetup) {
        var rModeLabel = activeRun.mode === 'daily' ? '📅 デイリータワー' : '🗼 つうじょうタワー';
        var isPendingSettle = activeRun.stage === 'pending_settlement';
        var resumeBox = h('section', { class: 'bt-resume-card' + (isPendingSettle ? ' is-pending' : ''), 'aria-label': isPendingSettle ? 'ごほうび うけとり' : 'つづきから さいかい' },
          h('div', { class: 'bt-resume-info' },
            h('span', { class: 'bt-tag-pill is-gold', text: isPendingSettle ? '⚠️ まだ うけとっていない ごほうびが あるよ！' : 'とちゅうの ぼうけんが あるよ！' }),
            h('h2', { text: rModeLabel + '　' + (activeRun.floor || 1) + 'F' }),
            h('div', { class: 'bt-resume-stats' },
              renderLifeHearts(activeRun.life, activeRun.maxLife),
              h('span', { class: 'bt-chip', text: activeRun.style === 'master' ? '🔥 マスター' : '🦸 ヒーロー' }),
              h('span', { class: 'bt-chip', text: '🃏 ' + (activeRun.deck ? activeRun.deck.length : 10) + 'まい' }),
              h('span', { class: 'bt-chip', text: '🔮 ' + (activeRun.relics ? activeRun.relics.length : 0) + 'こ' }),
              h('span', { class: 'bt-chip is-jewel', text: '💎 +' + (activeRun.earnedJewels || 0) })
            )
          ),
          h('div', { class: 'bt-resume-actions' },
            isPendingSettle
              ? btn('ごほうびを うけとる（さいしこう）', 'is-primary is-big', function () {
                  if (busy) return;
                  playSfx('select');
                  drawPendingSettlementView(activeRun, null);
                }, '🎁')
              : btn('つづきから あそぶ！', 'is-primary is-big', function () {
                  if (busy) return;
                  playSfx('select');
                  drawRunFlow(activeRun);
                }, '▶'),
            !isPendingSettle
              ? btn('あたらしく ちょうせん', 'is-danger-outline', function () {
                  if (busy) return;
                  playSfx('tap');
                  confirmAbandon(activeRun, function () {
                    setup.forceSetup = false;
                    drawLobby(null);
                  });
                }, '🔄')
              : null
          )
        );
        scroll.appendChild(resumeBox);
      }

      // 2) モード切替（通常タワー / デイリータワー）
      var modeTabs = h('div', { class: 'bt-mode-tabs', role: 'tablist', 'aria-label': 'タワーの モード' }, [
        h('button', {
          class: 'bt-mode-tab',
          role: 'tab',
          'aria-selected': String(setup.mode === 'normal'),
          onclick: function () { playSfx('tap'); setup.mode = 'normal'; drawLobby(activeRun); }
        },
          h('span', { class: 'bt-mode-ico', text: '🗼' }),
          h('div', null,
            h('b', { text: 'つうじょうタワー' }),
            h('small', { text: '10F クリア ＆ エンドレスに ちょうせん！' })
          )
        ),
        h('button', {
          class: 'bt-mode-tab is-daily-tab',
          role: 'tab',
          'aria-selected': String(setup.mode === 'daily'),
          onclick: function () { playSfx('tap'); setup.mode = 'daily'; drawLobby(activeRun); }
        },
          h('span', { class: 'bt-mode-ico', text: '📅' }),
          h('div', null,
            h('b', { text: 'デイリータワー' }),
            h('small', { text: 'きょう おなじ じょうけんで スコアきょうそう！' })
          )
        )
      ]);
      scroll.appendChild(modeTabs);

      if (isDaily) {
        var dailyBanner = h('div', { class: 'bt-daily-banner' },
          h('div', null,
            h('b', { text: '📅 きょうの デイリータワー（' + dailyDate + '）' }),
            h('small', { text: 'ふたりで おなじ てき・おなじ ほうしゅうに いどんで スコアを くらべよう！' })
          ),
          h('div', { class: 'bt-daily-who' },
            h('span', { text: 'ちょうせんする ひと：' }),
            ['プレイヤー1', 'プレイヤー2'].map(function (nm) {
              return h('button', {
                class: 'bt-seg-btn is-sm',
                'aria-pressed': String(setup.playerName === nm),
                onclick: function () { playSfx('tap'); setup.playerName = nm; drawLobby(activeRun); },
                text: nm
              });
            })
          )
        );
        scroll.appendChild(dailyBanner);
      }

      // 3) スタイル選択 + デッキ選択（2カラムグリッド）
      var setupGrid = h('div', { class: 'bt-setup-grid' });

      // スタイル選択
      var styleCard = h('section', { class: 'bt-box' },
        h('h2', { class: 'bt-box-title', text: '① スタイルを えらぼう' }),
        h('div', { class: 'bt-style-choices' }, [
          h('button', {
            class: 'bt-choice-tile',
            'aria-pressed': String(setup.style === 'hero'),
            onclick: function () { playSfx('select'); setup.style = 'hero'; drawLobby(activeRun); }
          },
            h('span', { class: 'bt-choice-ico', text: '🦸' }),
            h('b', { text: 'ヒーロー' }),
            h('small', { text: 'ライフ 6・おすすめガイドつき！' }),
            h('small', { text: 'はじめてでも たのしく のぼれるよ' })
          ),
          h('button', {
            class: 'bt-choice-tile is-master',
            'aria-pressed': String(setup.style === 'master'),
            onclick: function () { playSfx('select'); setup.style = 'master'; drawLobby(activeRun); }
          },
            h('span', { class: 'bt-choice-ico', text: '🔥' }),
            h('b', { text: 'マスター' }),
            h('small', { text: 'ライフ 5・ほんかく バトル！' }),
            h('small', { text: 'ハイスコアと むげんかいを めざせ！' })
          )
        ])
      );

      // デッキ選択（レンタル10枚 + p1/p2 5枠）
      var bossLimit = (BCB.Tower && BCB.Tower.BOSS_CARD_DECK_LIMIT) || 2;
      var decksForSide = getSavedDecksForSide(setup.playerSide);
      var rentalInfo = getRentalDeckInfo();
      var rentalBossCnt = countBossCardsInList(rentalInfo.cards);
      var deckOptionsWrap = h('div', { class: 'bt-deck-pick-list' });

      // レンタル10枚ボタン
      deckOptionsWrap.appendChild(h('button', {
        class: 'bt-deck-opt is-rental',
        'aria-pressed': String(setup.deckKey === 'rental'),
        onclick: function () { playSfx('select'); setup.deckKey = 'rental'; drawLobby(activeRun); }
      },
        h('span', { class: 'bt-deck-opt-num', text: '✨' }),
        h('div', { class: 'bt-deck-opt-text' },
          h('b', { text: rentalInfo.name }),
          h('div', { class: 'bt-deck-opt-sub' },
            h('small', { text: 'カードが すくなくても すぐ つよい 10まい！' }),
            rentalBossCnt > 0 ? h('span', { class: 'bt-boss-count-pill is-xs', text: '👑 ボス ' + rentalBossCnt + 'まい' }) : null
          )
        )
      ));

      // 5枠デッキ
      decksForSide.forEach(function (d) {
        var key = setup.playerSide + ':' + d.slot;
        var bCnt = countBossCardsInList(d.cards);
        deckOptionsWrap.appendChild(h('button', {
          class: 'bt-deck-opt',
          'aria-pressed': String(setup.deckKey === key),
          onclick: function () { playSfx('select'); setup.deckKey = key; drawLobby(activeRun); }
        },
          h('span', { class: 'bt-deck-opt-num', text: String(d.slot + 1) }),
          h('div', { class: 'bt-deck-opt-text' },
            h('b', { text: d.name }),
            h('div', { class: 'bt-deck-opt-sub' },
              h('small', { text: d.cards.length + 'まい' }),
              bCnt > 0
                ? h('span', {
                    class: 'bt-boss-count-pill is-xs' + (bCnt > bossLimit ? ' is-warn' : ''),
                    text: '👑 ボス ' + bCnt + 'まい'
                  })
                : null
            )
          )
        ));
      });

      var sideSwitch = h('div', { class: 'bt-seg-row is-compact' }, ['p1', 'p2'].map(function (s) {
        return h('button', {
          class: 'bt-seg-btn is-sm',
          'aria-pressed': String(setup.playerSide === s),
          onclick: function () { playSfx('tap'); setup.playerSide = s; drawLobby(activeRun); },
          text: s === 'p1' ? '🔵 プレイヤー1' : '🟠 プレイヤー2'
        });
      }));

      // 選択中デッキのカードプレビュー（小カードでは極小文字・漢字紋章を隠し、絵・コスト・パワー・属性をくっきり表示）
      var pickedCards = getSelectedDeckCards();
      var pickedBossCount = countBossCardsInList(pickedCards);
      var previewStrip = h('div', { class: 'bt-mini-preview' }, pickedCards.map(function (cid) {
        var c = cardById(cid);
        var isB = isBossCardObj(c);
        return h('button', {
          class: 'bt-mini-card-btn',
          'aria-label': c ? c.name : cid,
          onclick: function () { playSfx('tap'); openCardDetailModal(cid, 0); }
        }, renderCardBox(cid, {
          size: 'sm',
          compact: true,
          tagText: isB ? '👑' : null,
          tagCls: isB ? 'is-boss' : ''
        }));
      }));

      var deckCard = h('section', { class: 'bt-box' },
        h('div', { class: 'bt-box-head' },
          h('h2', { class: 'bt-box-title', text: '② デッキを えらぼう（5わく＋レンタル）' }),
          sideSwitch
        ),
        deckOptionsWrap,
        h('div', { class: 'bt-preview-label-row' },
          h('span', { class: 'bt-preview-label', text: 'えらんでいる デッキ：' + getSelectedDeckLabel() }),
          pickedBossCount > 0
            ? h('span', {
                class: 'bt-boss-count-pill' + (pickedBossCount > bossLimit ? ' is-warn' : ''),
                text: pickedBossCount > bossLimit
                  ? ('⚠️ 👑 ボス ' + pickedBossCount + 'まい（' + bossLimit + 'まい まで！）')
                  : ('👑 ボス ' + pickedBossCount + 'まい')
              })
            : null
        ),
        previewStrip
      );

      append(setupGrid, [styleCard, deckCard]);
      scroll.appendChild(setupGrid);

      // 開始フッター
      var startBtn = btn(
        isDaily ? '📅 デイリータワーへ しゅっぱつ！' : '🚀 クロスタワーへ しゅっぱつ！',
        'is-primary is-huge',
        function () {
          if (busy) return;
          if (activeRun && activeRun.stage === 'pending_settlement') {
            playSfx('ui_cancel', 'tap');
            drawPendingSettlementView(activeRun, null);
            return;
          }
          if (activeRun) {
            playSfx('tap');
            confirmAbandon(activeRun, function () { startNewRun(); });
          } else {
            startNewRun();
          }
        }
      );

      append(root, [
        scroll,
        h('footer', { class: 'bt-foot-bar' }, startBtn)
      ]);
    }

    function startNewRun() {
      if (busy) return;
      busy = true;
      playSfx('select');
      drawNotice = null;
      var deckIds = getSelectedDeckCards();
      var res = null;
      try {
        res = BCB.Tower.startRun({
          mode: setup.mode,
          style: setup.style,
          deckIds: deckIds,
          playerName: setup.playerName,
          date: setup.mode === 'daily' ? todayStr() : undefined
        });
      } catch (e) {
        res = { ok: false, reason: 'error' };
      }
      busy = false;
      if (!res || !res.ok || !res.run) {
        playSfx('ui_cancel', 'tap');
        showToast(root, (res && res.message) || 'タワーを はじめられなかったよ。 デッキを えらびなおしてね。');
        return;
      }
      setup.forceSetup = false;
      drawRunFlow(res.run);
    }

    function confirmAbandon(run, onDone) {
      openModal({
        label: 'いまの ぼうけんを やめる？',
        cls: 'is-narrow is-ask',
        build: function (panel, close) {
          append(panel, [
            h('h2', { text: 'いまの ぼうけん（' + (run.floor || 1) + 'F）を おわる？' }),
            h('p', { class: 'bt-ask-msg', text: 'これまで ゲットした ジュエルは ちゃんと もらえるよ！ さいしょの 1Fから やりなおします。' }),
            h('div', { class: 'bt-actions' },
              btn('おわって あたらしくする', 'is-danger', function () {
                if (busy) return;
                busy = true;
                playSfx('tap');
                var abRes = null;
                try {
                  if (typeof BCB.Tower.abandonRun === 'function') abRes = BCB.Tower.abandonRun();
                } catch (e) { abRes = null; }
                busy = false;
                close();
                if (abRes && abRes.settlementPending) {
                  drawPendingSettlementView(abRes.run || loadActiveRun() || run, abRes);
                  return;
                }
                if (typeof onDone === 'function') onDone(abRes);
              }),
              btn('やっぱり つづける', 'is-primary', function () { playSfx('tap'); close(); })
            )
          ]);
        }
      });
    }

    /* ---------- B. ラン進行ディスパッチャ ---------- */
    function drawRunFlow(run) {
      if (!alive) return;
      if (!run) {
        drawLobby(loadActiveRun());
        return;
      }
      var stage = run.stage || 'pre_battle';
      if (stage === 'pending_settlement') {
        drawPendingSettlementView(run, null);
        return;
      }
      if (stage === 'reward_card') {
        drawCardRewardView(run);
        return;
      }
      if (stage === 'reward_relic') {
        drawRelicRewardView(run);
        return;
      }
      if (stage === 'rest') {
        drawRestView(run);
        return;
      }
      if (stage === 'tower_cleared' || stage === 'clear_choice' ||
          (run.towerCleared && run.floor === 11 && stage === 'pre_battle' && endlessConfirmedForRunId !== run.runId)) {
        drawTowerClearChoiceView(run, null);
        return;
      }
      if (stage === 'lost' || stage === 'finished') {
        drawResultView({ status: stage === 'lost' ? 'lost' : 'tower_cleared', run: run });
        return;
      }
      drawTowerMapView(run);
    }

    /* ---------- B-2. 未精算ごほうび 再試行画面（pending_settlement 安全UI） ---------- */
    function drawPendingSettlementView(run, failRes) {
      if (!alive) return;
      playBgm('pack');
      root.innerHTML = '';
      var r = run || loadActiveRun() || {};
      var ps = r.pendingSettlement || {};
      var clearedFloor = ps.clearedFloor !== undefined ? ps.clearedFloor : Math.max(0, Number(r.clearedFloors || 0));
      var jewels = Number(r.earnedJewels || 0);
      var tickets = Number(r.earnedTickets || 0);

      append(root, renderHeader('🎁 ごほうびを うけとろう！', r.mode));

      var retryBtn = btn('ごほうびを うけとる（さいしこう）', 'is-primary is-huge bt-pulse-btn', function () {
        if (busy) return;
        busy = true;
        retryBtn.disabled = true;
        var res = null;
        try {
          if (typeof BCB.Tower.retryPendingSettlement === 'function') {
            res = BCB.Tower.retryPendingSettlement(r);
          } else if (typeof BCB.Tower.abandonRun === 'function') {
            res = BCB.Tower.abandonRun();
          }
        } catch (e) { res = null; }
        busy = false;
        retryBtn.disabled = false;

        if (res && res.ok) {
          playSfx('reward', 'mission_claim');
          vfxCall('feedback', 3, undefined, undefined, { elem: 'light', color: '#ffd21f' });
          vibrate([25, 40, 50]);
          var outStatus = (r.towerCleared || clearedFloor >= 10) ? 'tower_cleared' : (res.status === 'settled' ? 'retired' : 'lost');
          drawResultView({ status: outStatus, run: r, summary: res.summary });
          showToast(root, '🎉 ごほうびを ちゃんと うけとったよ！');
        } else {
          playSfx('ui_cancel', 'tap');
          showToast(root, (res && res.message) || 'まだ ほぞん できなかったよ。もういちど おしてね！');
          if (res && res.run) drawPendingSettlementView(res.run, res);
        }
      }, '🎁');

      var body = h('div', { class: 'bt-scroll bt-result-body' },
        h('section', { class: 'bt-pending-box' },
          h('div', { class: 'bt-res-ico', 'aria-hidden': 'true', text: '🎁' }),
          h('h2', { text: 'ごほうびの ほぞんが まだ おわっていないよ' }),
          h('p', { class: 'bt-ask-msg', text: 'だいじょうぶ！ これまで あつめた ごほうびは きえて いないよ。したの ボタンを おして もういちど うけとろう！' }),
          failRes && failRes.message ? h('p', { class: 'bt-pending-note', text: failRes.message }) : null,
          h('div', { class: 'bt-res-grid' }, [
            h('div', { class: 'bt-stat-box' },
              h('small', { text: 'クリアした かい' }),
              h('b', { text: clearedFloor + 'F' })
            ),
            h('div', { class: 'bt-stat-box is-jewel' },
              h('small', { text: 'うけとる ジュエル' }),
              h('b', { text: '💎 +' + jewels.toLocaleString() })
            ),
            h('div', { class: 'bt-stat-box' },
              h('small', { text: 'うけとる チケット' }),
              h('b', { text: '🎫 +' + tickets })
            )
          ]),
          h('div', { class: 'bt-actions' }, retryBtn)
        )
      );

      append(root, [
        body,
        h('footer', { class: 'bt-foot-bar' },
          btn('ホームへ もどる', 'is-sub is-big', function () { playSfx('tap'); leave(); }, '🏠')
        )
      ]);
    }

    /* ---------- C. タワーマップ＆現在階バトル準備画面 ---------- */
    function drawTowerMapView(run) {
      if (!alive) return;
      playBgm('title');
      root.innerHTML = '';
      var info = safeFloorInfo(run);
      var floor = run.floor || info.floor || 1;
      var nodeMeta = NODE_META[info.nodeType] || NODE_META.combat;
      var relics = Array.isArray(run.relics) ? run.relics : [];
      var deckLen = Array.isArray(run.deck) ? run.deck.length : 10;
      var deckBossCount = countBossCardsInList(run.deck);
      var showDrawBanner = !!(drawNotice && Number(drawNotice.floor) === Number(floor));

      append(root, renderHeader(
        run.mode === 'daily' ? '📅 デイリータワー ' + floor + 'F' : '🗼 クロスタワー ' + floor + 'F',
        run.mode
      ));

      // ランHUDバー
      var hud = h('div', { class: 'bt-run-hud' },
        h('div', { class: 'bt-hud-left' },
          h('span', { class: 'bt-floor-pill', text: floor <= 10 ? (floor + 'F / 10F') : ('🔥 エンドレス ' + floor + 'F') }),
          renderLifeHearts(run.life, run.maxLife),
          deckBossCount > 0 ? h('span', { class: 'bt-boss-count-pill is-xs', text: '👑 ボス ' + deckBossCount + 'まい' }) : null,
          relics.indexOf('rel_phoenix_plume') >= 0 && !run.phoenixUsed
            ? h('span', { class: 'bt-chip is-gold', text: '🪶 ふっかつOK' }) : null,
          h('span', { class: 'bt-chip is-jewel', text: '💎 +' + (run.earnedJewels || 0) }),
          run.earnedTickets > 0 ? h('span', { class: 'bt-chip is-ticket', text: '🎫 +' + run.earnedTickets }) : null
        ),
        h('div', { class: 'bt-hud-right' },
          btn('デッキ (' + deckLen + ')', 'is-sub is-sm', function () { playSfx('tap'); openRunDeckModal(run); }, '🃏'),
          btn('おまもり (' + relics.length + ')', 'is-sub is-sm', function () { playSfx('tap'); openRelicListModal(relics); }, '🔮'),
          btn('リタイア', 'is-danger-outline is-sm', function () {
            playSfx('tap');
            confirmAbandon(run, function (abRes) {
              drawResultView({
                status: 'retired',
                run: run,
                summary: (abRes && abRes.summary) || {
                  reachedFloor: Math.max(0, floor - 1),
                  seed: run.seed,
                  earnedJewels: run.earnedJewels || 0,
                  earnedTickets: run.earnedTickets || 0,
                  mode: run.mode
                }
              });
            });
          }, '🏳️')
        )
      );

      // メイン2ペイン（左：マップ、右：現在階詳細）
      var main = h('div', { class: 'bt-tower-main' });

      // 左：1F〜10F＆エンドレス階マップ
      var mapStart = 1;
      var mapEnd = floor <= 10 ? 10 : Math.ceil(floor / 5) * 5 + 5;
      var mapList = h('div', { class: 'bt-map-list', role: 'list', 'aria-label': 'タワーマップ' });
      var currentEl = null;

      // 上が高い階（塔をのぼる感覚）にするため降順で並べる
      for (var f = mapEnd; f >= mapStart; f--) {
        var nt = (f === floor) ? info.nodeType : getFloorNodeType(f);
        var nm = NODE_META[nt] || NODE_META.combat;
        var stateCls = f < floor ? 'is-done' : f === floor ? 'is-now' : 'is-lock';
        var inten = getFloorIntensity(f);
        var stars = nt === 'rest' ? 'かいふく・パワーアップ' : ('★'.repeat(Math.max(1, Math.min(5, Math.round(inten * 5)))));

        var row = h('div', {
          class: 'bt-map-node ' + stateCls + ' tone-' + nm.tone,
          role: 'listitem',
          'aria-current': f === floor ? 'step' : null
        },
          h('div', { class: 'bt-map-fnum', text: f + 'F' }),
          h('div', { class: 'bt-map-dot', 'aria-hidden': 'true', text: f < floor ? '✓' : nm.icon }),
          h('div', { class: 'bt-map-info' },
            h('div', { class: 'bt-map-top' },
              h('b', { text: nm.label }),
              f === floor ? h('span', { class: 'bt-now-badge', text: 'いまここ！' }) : null,
              f === 10 ? h('span', { class: 'bt-boss-badge', text: '🏆 10F クリア！' }) : null,
              f > 10 && f % 5 === 0 ? h('span', { class: 'bt-boss-badge', text: '🔥 エンドレスボス' }) : null
            ),
            h('small', { text: stars + (f === 9 ? '（2かい えらべる！）' : '') })
          )
        );
        if (f === floor) currentEl = row;
        mapList.appendChild(row);
      }

      var mapPane = h('section', { class: 'bt-map-pane' },
        h('div', { class: 'bt-pane-head' },
          h('h2', { text: floor <= 10 ? '🗼 1F〜10F マップ' : '🔥 エンドレス マップ' }),
          btn('しょうさい', 'is-sub is-sm', function () {
            playSfx('tap');
            openRecordDetailModal({
              mode: run.mode,
              style: run.style,
              floor: floor,
              turnsTotal: run.turnsTotal,
              fusionsUsedTotal: run.fusionsUsedTotal,
              dailyDate: run.dailyDate,
              seed: run.seed
            });
          }, '📋')
        ),
        mapList
      );

      // 右：現在階の詳細＆予告パネル
      var detailPane = h('section', { class: 'bt-detail-pane' });
      var detailScroll = h('div', { class: 'bt-detail-scroll' });

      detailScroll.appendChild(h('div', { class: 'bt-floor-hero tone-' + nodeMeta.tone },
        h('span', { class: 'bt-floor-hero-ico', 'aria-hidden': 'true', text: nodeMeta.icon }),
        h('div', null,
          h('span', { class: 'bt-tag-pill', text: nodeMeta.badge }),
          h('h2', { text: floor + 'F：' + ((info.enemyPreview && info.enemyPreview.name) || nodeMeta.label) })
        )
      ));

      // 引き分け後の同階再戦バナー（羽もライフも減らずに再戦できることを明示）
      if (showDrawBanner) {
        detailScroll.appendChild(h('div', { class: 'bt-draw-banner', role: 'status' },
          h('b', { text: '🤝 ' + (drawNotice.message || 'ひきわけ！ もういちど ちょうせん できるよ') }),
          h('p', { text: 'まけて いないから ふしちょうのはねも へっていないよ！ おなじ ' + floor + 'F から もういちど バトル しよう！' })
        ));
      }

      if (info.nodeType === 'rest') {
        detailScroll.appendChild(h('div', { class: 'bt-info-box is-rest' },
          h('b', { text: floor === 9 ? '⛺ けっせんまえ だいきゅうけい！（2かい えらべるよ！）' : '⛺ ひとやすみ しよう！' }),
          h('p', { text: 'ライフを ぜんかいふく したり、カードを パワー+200 パワーアップ したり、いらない カードを 1まい けせるよ！' })
        ));
      } else {
        // 敵情報プレビュー
        var ep = info.enemyPreview || {};
        var enemyLife = info.enemyLife !== null ? info.enemyLife : (ep.life || ep.maxLife || (floor <= 2 ? 4 : floor <= 4 ? 5 : floor <= 9 ? 6 : 7));
        var powerMod = info.enemyPowerBonus !== null ? info.enemyPowerBonus : ((ep.powerBonus !== undefined) ? ep.powerBonus : (ep.powerMod !== undefined ? ep.powerMod : null));
        var cpuLv = info.cpuLevel || ep.aiLevel || 'normal';
        var aiLabel = cpuLv === 'easy' ? 'やさしい' : cpuLv === 'hard' ? 'つよい' : 'ふつう';
        var enemyTribe = (ep.mainTribe || ep.tribe) ? tribeInfo(ep.mainTribe || ep.tribe) : null;

        var enemyBox = h('div', { class: 'bt-enemy-box' },
          h('h3', { text: '👾 てきの じょうほう' }),
          h('div', { class: 'bt-stat-grid' },
            h('div', { class: 'bt-stat-box' },
              h('small', { text: 'てきの ライフ' }),
              h('b', { text: '❤️ ' + enemyLife })
            ),
            h('div', { class: 'bt-stat-box' },
              h('small', { text: 'パワーほせい' }),
              h('b', { text: powerMod === null ? 'ふつう' : (powerMod >= 0 ? '+' + powerMod : String(powerMod)) })
            ),
            h('div', { class: 'bt-stat-box' },
              h('small', { text: 'つよさ' }),
              h('b', { text: aiLabel })
            )
          ),
          enemyTribe ? h('p', { class: 'bt-enemy-tribe', text: 'しゅぞく テーマ：' + enemyTribe.emoji + ' ' + enemyTribe.name }) : null,
          ep.description || ep.subtitle ? h('p', { class: 'bt-enemy-desc', text: ep.description || ep.subtitle }) : null
        );

        // 敵の切り札プレビューカードがあれば表示
        var previewIds = [];
        if (ep.aceCardId) previewIds.push(ep.aceCardId);
        if (Array.isArray(ep.ownedFusionIds) && ep.ownedFusionIds.length) previewIds.push(ep.ownedFusionIds[0]);
        if (Array.isArray(ep.previewCards)) previewIds = previewIds.concat(ep.previewCards);
        else if (Array.isArray(ep.deckIds)) previewIds = previewIds.concat(ep.deckIds.slice(0, 3));
        else if (Array.isArray(ep.cards)) previewIds = previewIds.concat(ep.cards.slice(0, 3));
        var uniqPreview = [];
        previewIds.forEach(function (cid) {
          var id = typeof cid === 'string' ? cid : (cid && (cid.cardId || cid.id));
          if (id && uniqPreview.indexOf(id) < 0 && uniqPreview.length < 3) uniqPreview.push(id);
        });
        if (uniqPreview.length) {
          enemyBox.appendChild(h('small', { class: 'bt-preview-cap', text: 'てきの ちゅうもく カード（タップで しょうさい）' }));
          enemyBox.appendChild(h('div', { class: 'bt-enemy-cards' }, uniqPreview.map(function (cid) {
            return h('button', {
              class: 'bt-enemy-card-btn',
              onclick: function () { playSfx('tap'); openCardDetailModal(cid, 0); }
            }, renderCardBox(cid, { size: 'sm', compact: true }));
          })));
        }
        detailScroll.appendChild(enemyBox);

        // 特別ルール予告
        if (info.rule) {
          var rName = typeof info.rule === 'string' ? info.rule : (info.rule.name || info.rule.title || 'とくべつルール');
          var rDesc = typeof info.rule === 'string' ? '' : (info.rule.description || info.rule.desc || info.rule.text || '');
          detailScroll.appendChild(h('div', { class: 'bt-rule-box' },
            h('span', { class: 'bt-rule-tag', text: '⚡ とくべつルール よこく' }),
            h('b', { text: rName }),
            rDesc ? h('p', { text: rDesc }) : null
          ));
        }

        // 勝利後ごほうび予告
        var hasRelicRew = info.hasRelicReward;
        detailScroll.appendChild(h('div', { class: 'bt-rew-preview' },
          h('small', { text: 'かったら もらえる ごほうび' }),
          h('div', { class: 'bt-chip-row' },
            h('span', { class: 'bt-chip is-heart', text: '❤️ ライフ +1' }),
            h('span', { class: 'bt-chip is-jewel', text: info.jewelReward ? ('💎 +' + info.jewelReward + ' ジュエル') : '💎 ジュエル' }),
            info.ticketReward > 0 ? h('span', { class: 'bt-chip is-ticket', text: '🎫 チケット ×' + info.ticketReward }) : null,
            info.hasCardReward ? h('span', { class: 'bt-chip', text: '🃏 カード 3たく' }) : null,
            (floor === 5 || floor === 10) ? h('span', { class: 'bt-chip is-gold', text: '👑 おためしボス チャンス！' }) : null,
            hasRelicRew ? h('span', { class: 'bt-chip is-gold', text: '🔮 おまもり 3たく！' }) : null,
            floor === 10 ? h('span', { class: 'bt-chip is-gold', text: '👑 10F クリア 500J＋チケット×2！' }) : null
          )
        ));
      }

      // 所持レリック一覧バー（タップで詳細）
      var relicStrip = h('div', { class: 'bt-relic-strip' },
        h('div', { class: 'bt-relic-strip-head' },
          h('small', { text: '🔮 もっている おまもり（タップで こうかを みる）' })
        ),
        relics.length
          ? h('div', { class: 'bt-relic-chips' }, relics.map(function (rid) {
              var rel = relicById(rid);
              var rMeta = RELIC_RARITY_META[relicRarityKey(rel)] || RELIC_RARITY_META.common;
              var accentColor = rel.color || rMeta.color;
              return h('button', {
                class: 'bt-relic-chip',
                style: '--rc:' + accentColor,
                onclick: function () { playSfx('tap'); openRelicDetailModal(rel); }
              },
                h('span', { 'aria-hidden': 'true', text: relicEmoji(rel) }),
                h('span', { text: rel.name })
              );
            }))
          : h('p', { class: 'bt-relic-empty', text: 'まだ なし（4F・5F・8Fで ゲットできるよ！）' })
      );
      detailScroll.appendChild(relicStrip);

      // バトル開始 / 休憩所に入るボタン
      var goBtn;
      if (info.nodeType === 'rest') {
        goBtn = btn('⛺ きゅうけいじょへ はいる！', 'is-primary is-huge', function () {
          if (busy) return;
          playSfx('select');
          drawRestView(run);
        });
      } else {
        var battleBtnLabel = showDrawBanner
          ? ('🤝 ' + floor + 'F もういちど バトル！')
          : ((info.isBoss ? '👑 ' : '⚔️ ') + floor + 'F バトル かいし！');
        goBtn = btn(
          battleBtnLabel,
          'is-primary is-huge' + (info.isBoss ? ' is-boss-btn' : ''),
          function () {
            if (busy) return;
            busy = true;
            drawNotice = null;
            if (info.isBoss) {
              playSfx('boss_roar', 'lock');
              vfxCall('feedback', 3, undefined, undefined, { elem: 'dark', color: '#ff1e56' });
              vibrate([25, 30, 45]);
            } else {
              playSfx('lock', 'select');
              vibrate(30);
            }
            if (typeof onStartBattle === 'function') {
              onStartBattle(run);
            } else {
              busy = false;
              showToast(root, 'バトルがめんの じゅんびちゅう だよ');
            }
          }
        );
      }

      append(detailPane, [detailScroll, h('div', { class: 'bt-detail-cta' }, goBtn)]);
      append(main, [mapPane, detailPane]);
      append(root, [hud, main]);

      if (currentEl && currentEl.scrollIntoView) {
        setTimeout(function () {
          try { currentEl.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (e) { /* 無視 */ }
        }, 0);
      }
    }

    /* ---------- D. 勝利後リワード：カード3択 ---------- */
    function drawCardRewardView(run) {
      if (!alive) return;
      playBgm('pack');
      root.innerHTML = '';
      var floor = run.floor || 1;
      var choices = (run.pendingChoices && Array.isArray(run.pendingChoices.cards)) ? run.pendingChoices.cards : [];
      var details = (run.pendingChoices && Array.isArray(run.pendingChoices.cardDetails)) ? run.pendingChoices.cardDetails : [];
      var detailMap = {};
      details.forEach(function (d) {
        if (d && d.cardId) detailMap[d.cardId] = d;
      });
      var deckLen = Array.isArray(run.deck) ? run.deck.length : 10;
      var isFull = deckLen >= TOWER_MAX_DECK;
      var bossLimit = (BCB.Tower && BCB.Tower.BOSS_CARD_DECK_LIMIT) || 2;
      var curBossCount = countBossCardsInList(run.deck);
      var st = readState();

      var hasTrialBossOffer = choices.some(function (cid) {
        var c = cardById(cid);
        var det = detailMap[cid];
        return !!(det && det.isTrialBoss) || isBossCardObj(c);
      });

      append(root, renderHeader(
        hasTrialBossOffer
          ? ('👑 ' + floor + 'F しょうり！ おためし ボス しゅつげん！')
          : ('🎉 ' + floor + 'F しょうり！ カードを えらぼう'),
        run.mode,
        btn('いまのデッキ (' + deckLen + ')', 'is-sub is-sm', function () {
          playSfx('tap');
          openRunDeckModal(run, { restoreBgm: 'pack' });
        }, '🃏')
      ));

      var body = h('div', { class: 'bt-scroll bt-reward-body' });
      body.appendChild(h('div', { class: 'bt-reward-banner' + (hasTrialBossOffer ? ' is-boss-offer' : '') },
        h('h2', { text: hasTrialBossOffer
          ? '👑 おためし ボスカード が でたよ！ 1まい えらぼう！'
          : 'すきな カードを 1まい デッキに いれよう！' }),
        h('p', { text: isFull
          ? 'デッキが ' + TOWER_MAX_DECK + 'まい いっぱいだよ！ スキップして 💎+' + SKIP_CARD_JEWELS + ' ジュエルを もらおう！'
          : (hasTrialBossOffer
            ? 'おためし ボスは この タワー げんていで なかまに できる とくべつな きりふだ だよ！'
            : 'もっていない カードも タワーの あいだは おためしで つかえるよ！') })
      ));

      var cardsRow = h('div', { class: 'bt-choice-3grid' }, choices.map(function (cid) {
        var card = cardById(cid);
        if (!card) return null;
        var sk = card.skill || {};
        var det = detailMap[cid];
        var isTrialBoss = !!(det && det.isTrialBoss) || isBossCardObj(card);
        var isUnowned = !(st.collection && st.collection[card.id] && st.collection[card.id].owned);
        var bossBlocked = isTrialBoss && curBossCount >= bossLimit;
        var disabled = isFull || bossBlocked;
        var ctaLabel = isFull
          ? 'デッキ いっぱい'
          : (bossBlocked ? ('ボスは ' + bossLimit + 'まい まで') : (isTrialBoss ? '👑 おためし ボスに する！' : 'この カードに する！'));

        return h('div', { class: 'bt-rew-card-col' },
          h('button', {
            class: 'bt-rew-card-btn' + (isTrialBoss ? ' is-trial-boss' : ''),
            disabled: disabled,
            'aria-label': card.name + (isTrialBoss ? ' おためし ボス を デッキに いれる' : ' を デッキに いれる'),
            onclick: function () {
              if (busy || disabled) return;
              busy = true;
              var res = null;
              try { res = BCB.Tower.chooseCardReward(run, card.id); } catch (e) { res = null; }
              busy = false;
              if (res && res.ok && res.run) {
                if (isTrialBoss) {
                  playSfx('boss_first_get', 'rarity_ur');
                  vfxCall('playBossGetCelebration', card.name, card.element || 'dark', {
                    title: '👑 おためし ボス ゲット!!',
                    quote: 'この タワー げんてい の きりふだ！'
                  });
                  vfxCall('feedback', 4, undefined, undefined, { elem: card.element || 'dark', color: '#ffd700' });
                  vibrate([30, 40, 70]);
                  drawRunFlow(res.run);
                  showToast(root, '👑 おためし ボス「' + card.name + '」を ゲット！（この タワー げんてい）');
                } else {
                  playSfx('select');
                  vibrate(25);
                  drawRunFlow(res.run);
                }
              } else {
                playSfx('ui_cancel', 'tap');
                showToast(root, (res && res.message) || 'カードを えらべなかったよ');
                drawRunFlow(loadActiveRun());
              }
            }
          },
            isTrialBoss
              ? h('span', { class: 'bt-trial-boss-badge', text: '👑 おためし ボス！（この タワー げんてい）' })
              : null,
            renderCardBox(card, {
              size: 'lg',
              isTrialBoss: isTrialBoss,
              tagText: !isTrialBoss && isUnowned ? '✨ おためし！' : null,
              tagCls: 'is-trial'
            }),
            h('div', { class: 'bt-rew-card-meta' },
              h('b', { text: card.name }),
              h('small', { text: (sk.emoji ? sk.emoji + ' ' : '') + (sk.short_text || sk.name || '') })
            ),
            h('span', { class: 'bt-pick-cta' + (isTrialBoss ? ' is-boss-cta' : ''), text: ctaLabel })
          )
        );
      }));

      body.appendChild(cardsRow);

      var skipBtn = btn('スキップして 💎 +' + SKIP_CARD_JEWELS + ' ジュエル もらう', 'is-sub is-big', function () {
        if (busy) return;
        busy = true;
        playSfx('tap');
        var res = null;
        try { res = BCB.Tower.chooseCardReward(run, null); } catch (e) { res = null; }
        busy = false;
        if (res && res.ok && res.run) {
          drawRunFlow(res.run);
        } else {
          drawRunFlow(loadActiveRun());
        }
      }, '⏭️');

      append(root, [body, h('footer', { class: 'bt-foot-bar' }, skipBtn)]);
      burstConfetti(root, hasTrialBossOffer ? 42 : 26);
    }

    /* ---------- E. 勝利後リワード：レリック3択 ---------- */
    function drawRelicRewardView(run) {
      if (!alive) return;
      playBgm('pack');
      root.innerHTML = '';
      var floor = run.floor || 1;
      var choices = (run.pendingChoices && Array.isArray(run.pendingChoices.relics)) ? run.pendingChoices.relics : [];

      append(root, renderHeader('🔮 おまもり（レリック）を 1つ えらぼう！', run.mode,
        btn('いまの おまもり (' + (run.relics ? run.relics.length : 0) + ')', 'is-sub is-sm', function () {
          playSfx('tap');
          openRelicListModal(run.relics || []);
        }, '🔮')
      ));

      var body = h('div', { class: 'bt-scroll bt-reward-body' });
      body.appendChild(h('div', { class: 'bt-reward-banner is-gold' },
        h('h2', { text: floor + 'F クリア ごほうび！ おまもりを 1つ ゲットしよう！' }),
        h('p', { text: 'おまもりは この ぼうけんの あいだ ずっと パワーを かしてくれるよ！' })
      ));

      var grid = h('div', { class: 'bt-choice-3grid is-relic' }, choices.map(function (rid) {
        var rel = relicById(rid);
        var rKey = relicRarityKey(rel);
        var rMeta = RELIC_RARITY_META[rKey] || RELIC_RARITY_META.common;
        var accentColor = rel.color || rMeta.color;
        var tLabel = RELIC_TIMING_LABEL[rel.timing] || 'バトルちゅう';

        return h('button', {
          class: 'bt-rew-relic-btn is-' + rKey + (rel.id === 'rel_boss_crown' ? ' is-boss-relic' : '') + (rel.id === 'rel_overdrive_core' ? ' is-od-relic' : ''),
          style: '--rc:' + accentColor,
          onclick: function () {
            if (busy) return;
            busy = true;
            playSfx(rKey === 'legend' ? 'rarity_ur' : 'rarity_ssr', 'select');
            vfxCall('playRelicTrigger', relicEmoji(rel) + ' ' + rel.name, accentColor);
            if (rKey === 'legend') {
              vfxCall('feedback', 3, undefined, undefined, { elem: 'light', color: accentColor });
            }
            vibrate(35);
            var res = null;
            try { res = BCB.Tower.chooseRelicReward(run, rel.id); } catch (e) { res = null; }
            busy = false;
            if (res && res.ok && res.run) {
              drawRunFlow(res.run);
            } else {
              drawRunFlow(loadActiveRun());
            }
          }
        },
          h('span', { class: 'bt-rar-pill', style: '--rc:' + accentColor, text: rMeta.icon + ' ' + rMeta.label }),
          h('div', { class: 'bt-rew-relic-ico', 'aria-hidden': 'true', text: relicEmoji(rel) }),
          h('b', { class: 'bt-rew-relic-name', text: rel.name }),
          h('small', { class: 'bt-rew-relic-timing', text: '⏱ ' + tLabel }),
          h('p', { class: 'bt-rew-relic-desc', text: relicDesc(rel) }),
          h('span', { class: 'bt-pick-cta', text: 'この おまもりに する！' })
        );
      }));

      body.appendChild(grid);
      append(root, [body]);
      burstConfetti(root, 34);
    }

    /* ---------- F. 休憩所3択（9Fは2回選択！） ---------- */
    function drawRestView(run) {
      if (!alive) return;
      playBgm('title');
      root.innerHTML = '';
      var floor = run.floor || 3;
      var actionsLeft = (run.pendingChoices && typeof run.pendingChoices.restActionsLeft === 'number')
        ? run.pendingChoices.restActionsLeft
        : (floor === 9 ? 2 : 1);
      if (actionsLeft <= 0) actionsLeft = 1;

      var entries = (run.deck || []).map(normalizeDeckEntry).filter(Boolean);
      var canBoost = entries.some(function (e) { return e.towerBoost < MAX_TOWER_BOOST; });
      var canRemove = entries.length > TOWER_MIN_DECK;
      var isFullLife = Number(run.life || 0) >= Number(run.maxLife || 5);

      append(root, renderHeader(
        floor === 9 ? '⛺ 9F けっせんまえ だいきゅうけい！' : '⛺ ' + floor + 'F きゅうけいじょ',
        run.mode,
        btn('デッキ (' + entries.length + ')', 'is-sub is-sm', function () { playSfx('tap'); openRunDeckModal(run); }, '🃏')
      ));

      var body = h('div', { class: 'bt-scroll bt-reward-body' });
      body.appendChild(h('div', { class: 'bt-reward-banner is-rest' },
        h('div', { class: 'bt-rest-status' },
          renderLifeHearts(run.life, run.maxLife),
          h('span', { class: 'bt-chip is-gold', text: '✨ あと ' + actionsLeft + 'かい えらべるよ！' })
        ),
        h('h2', { text: floor === 9 ? 'つぎは 10F ボス！ 2つ えらんで じゅんびしよう！' : 'すきな ことを 1つ えらぼう！' })
      ));

      function execRest(payload, toastMsg) {
        if (busy) return;
        busy = true;
        playSfx(payload && payload.action === 'heal' ? 'heal' : 'select', 'select');
        vibrate(25);
        var res = null;
        try { res = BCB.Tower.chooseRestAction(run, payload); } catch (e) { res = null; }
        busy = false;
        if (res && res.ok && res.run) {
          drawRunFlow(res.run);
          if (toastMsg) showToast(root, toastMsg);
        } else {
          playSfx('ui_cancel', 'tap');
          showToast(root, 'えらべなかったよ。 もういちど ためしてね。');
          drawRunFlow(loadActiveRun());
        }
      }

      function openPickCardForRest(mode) {
        var isBoostMode = mode === 'boost';
        openModal({
          label: isBoostMode ? 'パワー+200 する カードを えらぶ' : 'けす カードを えらぶ',
          cls: 'is-wide',
          build: function (panel, close) {
            var listEl = h('div', { class: 'bt-deck-grid' }, entries.map(function (ent) {
              var card = cardById(ent.cardId);
              if (!card) return null;
              var disabled = isBoostMode ? (ent.towerBoost >= MAX_TOWER_BOOST) : false;
              var curPow = Number(card.power || 0) + ent.towerBoost;
              var nextPow = curPow + BOOST_STEP;
              return h('button', {
                class: 'bt-deck-card-btn is-pickable',
                disabled: disabled,
                onclick: function () {
                  if (busy || disabled) return;
                  close();
                  execRest(
                    { action: mode, targetUid: ent.uid },
                    isBoostMode
                      ? ('⬆️ ' + card.name + ' の パワーが +' + BOOST_STEP + ' アップ！')
                      : ('🗑️ ' + card.name + ' を デッキから はずしたよ！')
                  );
                }
              },
                renderCardBox(card, {
                  size: 'sm',
                  compact: true,
                  boost: ent.towerBoost,
                  isTrialBoss: ent.isTrialBoss,
                  tagText: ent.isTrialBoss ? '👑 おためし' : null,
                  tagCls: ent.isTrialBoss ? 'is-boss-trial' : ''
                }),
                h('span', {
                  class: 'bt-rest-card-note',
                  text: isBoostMode
                    ? (disabled ? 'さいだい (+400)' : (curPow + ' → ' + nextPow))
                    : 'この 1まいを けす'
                })
              );
            }));

            append(panel, [
              h('h2', { text: isBoostMode ? '⬆️ どの カードを パワー +' + BOOST_STEP + ' する？' : '🗑️ どの カードを 1まい けす？' }),
              h('p', { class: 'bt-subnote', text: isBoostMode
                ? 'おなじ カードは 2かい（+400）まで つよく できるよ！'
                : 'よわい カードを けすと つよい カードが ひきやすく なるよ！（いま ' + entries.length + 'まい）' }),
              h('div', { class: 'bt-modal-scroll' }, listEl),
              h('div', { class: 'bt-actions' },
                btn('やめる', 'is-sub', function () { playSfx('tap'); close(); })
              )
            ]);
          }
        });
      }

      var restGrid = h('div', { class: 'bt-choice-3grid is-rest' }, [
        // 1. 全回復
        h('button', {
          class: 'bt-rest-opt is-heal',
          onclick: function () { execRest({ action: 'heal' }, '❤️ ライフが ぜんかいふく したよ！'); }
        },
          h('span', { class: 'bt-rest-ico', 'aria-hidden': 'true', text: '❤️' }),
          h('b', { text: 'ぜんかいふく' }),
          h('p', { text: isFullLife ? 'いま ライフ まんたんだよ（えらぶことも できるよ）' : 'ライフを ' + (run.maxLife || 5) + ' まで いっきに かいふく！' }),
          h('span', { class: 'bt-pick-cta', text: 'かいふく する！' })
        ),
        // 2. カード+200強化
        h('button', {
          class: 'bt-rest-opt is-boost',
          disabled: !canBoost,
          onclick: function () { playSfx('tap'); openPickCardForRest('boost'); }
        },
          h('span', { class: 'bt-rest-ico', 'aria-hidden': 'true', text: '⬆️' }),
          h('b', { text: 'カード パワー +' + BOOST_STEP }),
          h('p', { text: canBoost ? 'すきな カード 1まいを この ぼうけんちゅう ずっと パワー +200！' : 'ぜんぶの カードが さいだいまで つよくなってるよ！' }),
          h('span', { class: 'bt-pick-cta', text: 'カードを えらぶ！' })
        ),
        // 3. 1枚削除
        h('button', {
          class: 'bt-rest-opt is-remove',
          disabled: !canRemove,
          onclick: function () { playSfx('tap'); openPickCardForRest('remove'); }
        },
          h('span', { class: 'bt-rest-ico', 'aria-hidden': 'true', text: '🗑️' }),
          h('b', { text: 'カードを 1まい けす' }),
          h('p', { text: canRemove ? 'いらない カードを 1まい けして、つよい カードを ひきやすく するよ！' : 'デッキは ' + TOWER_MIN_DECK + 'まい いじょう ひつようだよ' }),
          h('span', { class: 'bt-pick-cta', text: canRemove ? 'けす カードを えらぶ' : 'これいじょう けせないよ' })
        ),
        // 4. 9F大休憩限定：ランダムおまもり（tower.js 対応）
        floor === 9 ? h('button', {
          class: 'bt-rest-opt is-relic-opt',
          onclick: function () { execRest({ action: 'relic' }, '🔮 ランダムなおまもりを ゲットしたよ！'); }
        },
          h('span', { class: 'bt-rest-ico', 'aria-hidden': 'true', text: '🔮' }),
          h('b', { text: 'ランダム おまもり' }),
          h('p', { text: 'まだ もっていない おまもりを ランダムで 1つ ゲット！（ぜんぶ もっていたら +100J）' }),
          h('span', { class: 'bt-pick-cta', text: 'おまもりを もらう！' })
        ) : null
      ]);

      body.appendChild(restGrid);
      append(root, [body]);
    }

    /* ---------- G. 10Fクリア時の選択（エンドレスへすすむ／ここまででかえる） ---------- */
    function drawTowerClearChoiceView(run, summary) {
      if (!alive) return;
      playBgm('pack');
      root.innerHTML = '';
      playSfx('tower_clear', 'rarity_ur');
      vfxCall('feedback', 4, undefined, undefined, { elem: 'light', color: '#ffd700' });

      append(root, renderHeader('👑 10F クリア！！ おめでとう！！', run && run.mode));

      var body = h('div', { class: 'bt-scroll bt-clear-body' },
        h('div', { class: 'bt-clear-hero' },
          h('div', { class: 'bt-clear-crown', 'aria-hidden': 'true', text: '👑' }),
          h('h2', { text: 'クロスタワー 10F クリア！！' }),
          h('p', { text: 'さいごの ボスを たおしたよ！ すごい かつやくだね！' }),
          h('div', { class: 'bt-rew-chips is-center' },
            h('span', { class: 'bt-rew-chip is-jewel', text: '💎 ボーナス +500 ジュエル' }),
            h('span', { class: 'bt-rew-chip is-ticket', text: '🎫 ガチャチケット ×2' }),
            h('span', { class: 'bt-rew-chip is-title', text: '🎖️ しょうごう「クロスタワー せいは！」' })
          )
        ),
        h('div', { class: 'bt-clear-choices' }, [
          h('button', {
            class: 'bt-clear-opt is-endless',
            onclick: function () {
              if (busy) return;
              busy = true;
              playSfx('lock', 'select');
              var nextRun = run;
              if (nextRun && nextRun.runId) endlessConfirmedForRunId = nextRun.runId;
              try {
                if (typeof BCB.Tower.continueEndless === 'function') {
                  var r = BCB.Tower.continueEndless(run);
                  if (r && r.run) nextRun = r.run;
                } else if (typeof BCB.Tower.chooseEndless === 'function') {
                  var r2 = BCB.Tower.chooseEndless(run, true);
                  if (r2 && r2.run) nextRun = r2.run;
                } else if (nextRun) {
                  if (nextRun.floor <= 10) nextRun.floor = 11;
                  nextRun.stage = 'pre_battle';
                }
              } catch (e) { /* そのまま続行 */ }
              busy = false;
              drawRunFlow(nextRun);
            }
          },
            h('span', { class: 'bt-clear-opt-ico', text: '🔥' }),
            h('b', { text: 'エンドレス（11F〜）へ すすむ！' }),
            h('small', { text: 'どこまで のぼれるか げんかいに ちょうせん！ ほうしゅうも さらに アップ！' })
          ),
          h('button', {
            class: 'bt-clear-opt is-return',
            onclick: function () {
              if (busy) return;
              busy = true;
              playSfx('select');
              var finishRes = null;
              try {
                if (typeof BCB.Tower.finishRun === 'function') finishRes = BCB.Tower.finishRun(run);
                else if (typeof BCB.Tower.retireRun === 'function') finishRes = BCB.Tower.retireRun(run);
                else if (typeof BCB.Tower.abandonRun === 'function') finishRes = BCB.Tower.abandonRun({ reason: 'retreat_after_clear' });
              } catch (e) { finishRes = null; }
              busy = false;
              if (finishRes && finishRes.settlementPending) {
                drawPendingSettlementView(finishRes.run || loadActiveRun() || run, finishRes);
                return;
              }
              drawResultView({
                status: 'tower_cleared',
                run: run,
                summary: (finishRes && finishRes.summary) || summary || {
                  reachedFloor: (run && run.floor) || 10,
                  seed: run && run.seed,
                  earnedJewels: (run && run.earnedJewels) || 500,
                  earnedTickets: (run && run.earnedTickets) || 2,
                  mode: run && run.mode,
                  dailyScore: finishRes && finishRes.score
                }
              });
            }
          },
            h('span', { class: 'bt-clear-opt-ico', text: '🏠' }),
            h('b', { text: 'ここまでで かえる' }),
            h('small', { text: 'いまの ごほうびを ぜんぶ もって ばっちり クリアきろく！' })
          )
        ])
      );

      append(root, [body]);
      burstConfetti(root, 60);
    }

    /* ---------- H. 敗北／終了リザルト＋デイリースコアボード ---------- */
    function drawResultView(outcome) {
      if (!alive) return;
      playBgm('pack');
      root.innerHTML = '';
      var out = outcome || {};
      var run = out.run || {};
      var sum = out.summary || {};
      var status = out.status || 'lost';
      var isClear = (status === 'tower_cleared' || status === 'cleared');
      var reached = sum.clearedFloor !== undefined ? Math.max(sum.clearedFloor, sum.reachedFloor || 0) : (sum.reachedFloor !== undefined ? sum.reachedFloor : (sum.floor !== undefined ? sum.floor : (run.floor || 1)));
      var seed = sum.seed || run.seed || '---';
      var jewels = sum.totalJewels !== undefined ? sum.totalJewels : (sum.earnedJewels !== undefined ? sum.earnedJewels : (sum.jewels !== undefined ? sum.jewels : (run.earnedJewels || 0)));
      var tickets = sum.totalTickets !== undefined ? sum.totalTickets : (sum.earnedTickets !== undefined ? sum.earnedTickets : (sum.tickets !== undefined ? sum.tickets : (run.earnedTickets || 0)));
      var relicCount = Array.isArray(sum.relics) ? sum.relics.length : (Array.isArray(run.relics) ? run.relics.length : 0);
      var isDaily = (sum.mode || run.mode) === 'daily';
      var score = sum.dailyScore !== undefined ? sum.dailyScore : sum.score;
      var isNewBest = !!(sum.isNewBest || sum.newRecord);
      var dailyDate = sum.dailyDate || run.dailyDate || todayStr();
      var highlightRunId = sum.runId || run.runId || null;

      append(root, renderHeader(isClear ? '🏆 クロスタワー クリア！' : '💫 クロスタワー けっか', isDaily ? 'daily' : 'normal'));

      var body = h('div', { class: 'bt-scroll bt-result-body' });

      var hero = h('section', { class: 'bt-res-hero' + (isClear ? ' is-clear' : '') },
        h('div', { class: 'bt-res-ico', 'aria-hidden': 'true', text: isClear ? '🏆' : '🌟' }),
        h('h2', { text: isClear ? '10F クリア！ おめでとう！！' : 'よく がんばったね！' }),
        h('div', { class: 'bt-res-floor-row' },
          h('strong', { class: 'bt-res-floor', text: reached + 'F とうたつ！' }),
          isNewBest ? h('span', { class: 'bt-new-record', text: '✨ しんきろく！' }) : null
        )
      );

      var stats = h('div', { class: 'bt-res-grid' }, [
        h('div', { class: 'bt-stat-box is-jewel' },
          h('small', { text: 'ゲットした ジュエル' }),
          h('b', { text: '💎 +' + Number(jewels || 0).toLocaleString() })
        ),
        h('div', { class: 'bt-stat-box' },
          h('small', { text: 'ゲットした チケット' }),
          h('b', { text: '🎫 +' + Number(tickets || 0) })
        ),
        h('div', { class: 'bt-stat-box' },
          h('small', { text: 'あつめた おまもり' }),
          h('b', { text: '🔮 ' + relicCount + 'こ' })
        )
      ]);
      if (isDaily && score !== undefined && score !== null) {
        stats.appendChild(h('div', { class: 'bt-stat-box is-gold' },
          h('small', { text: 'デイリー スコア' }),
          h('b', { text: '🏅 ' + Number(score).toLocaleString() + ' pt' })
        ));
      }

      body.appendChild(hero);
      body.appendChild(stats);

      if (isDaily) {
        var rankings = getDailyRankingsSafe(dailyDate);
        body.appendChild(h('section', { class: 'bt-box bt-res-rank' },
          h('h3', { class: 'bt-box-title', text: '🏅 きょうの デイリー スコアボード（' + dailyDate + '）' }),
          buildRankingTable(rankings, highlightRunId)
        ));
      }

      var foot = h('footer', { class: 'bt-foot-bar' },
        btn('もういちど ちょうせん！', 'is-primary is-big', function () {
          playSfx('select');
          setup.forceSetup = false;
          drawLobby(loadActiveRun());
        }, '🗼'),
        btn('きろくの しょうさい', 'is-sub is-big', function () {
          playSfx('tap');
          openRecordDetailModal({
            mode: isDaily ? 'daily' : 'normal',
            style: run.style || 'hero',
            floor: reached,
            turnsTotal: sum.turnsTotal !== undefined ? sum.turnsTotal : run.turnsTotal,
            fusionsUsedTotal: sum.fusionsUsedTotal !== undefined ? sum.fusionsUsedTotal : run.fusionsUsedTotal,
            dailyDate: isDaily ? dailyDate : null,
            seed: seed
          });
        }, '📋'),
        btn('ホームへ もどる', 'is-sub is-big', function () { playSfx('tap'); leave(); }, '🏠')
      );

      append(root, [body, foot]);
      if (isClear) burstConfetti(root, 50);
    }

    // 初期表示：アクティブランがあり未消化のリワード・休憩・未精算があればそこへ直行、そうでなければロビーへ
    var initialRun = loadActiveRun();
    if (initialRun && initialRun.stage && initialRun.stage !== 'pre_battle') {
      drawRunFlow(initialRun);
    } else {
      drawLobby(initialRun);
    }

    return {
      destroy: function () { alive = false; root.remove(); },
      refresh: function () {
        var r = loadActiveRun();
        if (r && r.stage && r.stage !== 'pre_battle') drawRunFlow(r);
        else drawLobby(r);
      },
      showBattleOutcome: function (completeResult) {
        if (!completeResult) { drawLobby(loadActiveRun()); return; }
        var sum = completeResult.summary || {};
        if (completeResult.status === 'pending_settlement' || completeResult.settlementPending) {
          drawPendingSettlementView(completeResult.run || loadActiveRun(), completeResult);
          return;
        }
        if (completeResult.status === 'draw' || completeResult.isDraw === true) {
          var dRun = completeResult.run || loadActiveRun();
          drawNotice = {
            floor: (dRun && dRun.floor) || sum.floor || 1,
            message: completeResult.message || 'ひきわけ！ もういちど ちょうせん できるよ'
          };
          playSfx('select');
          drawRunFlow(dRun);
          showToast(root, '🤝 ' + drawNotice.message);
          return;
        }
        drawNotice = null;
        if (completeResult.status === 'revived' && completeResult.run) {
          playSfx('rarity_ur', 'select');
          vfxCall('feedback', 3, undefined, undefined, { elem: 'fire', color: '#ff7a1a' });
          vfxCall('playRelicTrigger', '🪶 ふしちょうのはね ふっかつ！', '#ff7a1a');
          drawRunFlow(completeResult.run);
          showToast(root, '🪶 ふしちょうのはねが ひかった！ ライフ ' + completeResult.run.life + ' で ふっかつ！！');
        } else if (completeResult.status === 'lost') {
          drawResultView(completeResult);
        } else if (completeResult.status === 'tower_cleared') {
          if (completeResult.run && (completeResult.run.stage === 'reward_card' || completeResult.run.stage === 'reward_relic')) {
            // 10Fの報酬を選んでから11F進入口でエンドレス/帰還を選べる流れ
            playSfx('tower_clear', 'boss_clear');
            vfxCall('feedback', 4, undefined, undefined, { elem: 'light', color: '#ffd700' });
            drawRunFlow(completeResult.run);
            showToast(root, '👑 10F クリア おめでとう！！ ごほうびを えらぼう！');
          } else {
            drawTowerClearChoiceView(completeResult.run, completeResult.summary);
          }
        } else if (completeResult.run) {
          var beatBoss = sum.nodeType === 'midboss' || sum.nodeType === 'climax' || sum.nodeType === 'endless_boss' || (typeof sum.floor === 'number' && sum.floor % 5 === 0);
          if (beatBoss) {
            playSfx('boss_clear', 'win');
            vfxCall('feedback', 3, undefined, undefined, { elem: 'fire', color: '#ffd21f' });
          }
          drawRunFlow(completeResult.run);
        } else {
          drawLobby(loadActiveRun());
        }
      }
    };
  }

  // 直接リワード画面／敗北リザルト画面を開くショートカット
  function renderRewardScreen(containerEl, run, onBack, onStartBattle) {
    var ctrl = renderTowerScreen(containerEl, onBack, onStartBattle);
    if (run && ctrl && ctrl.showBattleOutcome) {
      ctrl.showBattleOutcome({
        status: run.stage === 'tower_cleared' ? 'tower_cleared' : (run.stage === 'lost' ? 'lost' : 'won'),
        run: run
      });
    }
    return ctrl;
  }

  function renderResultScreen(containerEl, outcome, onBack, onStartBattle) {
    var ctrl = renderTowerScreen(containerEl, onBack, onStartBattle);
    if (ctrl && ctrl.showBattleOutcome) {
      ctrl.showBattleOutcome(outcome || { status: 'lost' });
    }
    return ctrl;
  }

  /* ============================================================
   * 6. BCB.MissionUI : ログインボーナス / ミッション / 称号
   * ============================================================ */

  /* ---------- 6.1 7日ログインボーナス モーダル ---------- */
  function openLoginBonusModal(onClose) {
    var claimedJustNow = false;
    var busy = false;

    return openModal({
      label: 'まいにち ログインボーナス',
      cls: 'is-wide bt-login-modal',
      onClose: function () {
        if (typeof onClose === 'function') onClose({ claimed: claimedJustNow });
      },
      build: function (panel, close) {
        var gridWrap = h('div', { class: 'bt-login-grid' });
        var msgBox = h('div', { class: 'bt-login-msg' });
        var actionWrap = h('div', { class: 'bt-actions' });

        function getDaysDef() {
          if (BCB.Meta && Array.isArray(BCB.Meta.LOGIN_REWARDS) && BCB.Meta.LOGIN_REWARDS.length) {
            return BCB.Meta.LOGIN_REWARDS.map(function (it, idx) {
              return {
                day: it.day || (idx + 1),
                reward: it.reward || it.rewards || it,
                text: it.text || it.message || (FALLBACK_LOGIN_DAYS[idx] && FALLBACK_LOGIN_DAYS[idx].text) || ''
              };
            });
          }
          return FALLBACK_LOGIN_DAYS;
        }

        function checkStatus() {
          if (BCB.Meta && typeof BCB.Meta.checkDailyLogin === 'function') {
            try { return BCB.Meta.checkDailyLogin() || {}; } catch (e) { /* フォールバック */ }
          }
          var st = readState();
          var lb = st.login_bonus || {};
          var already = lb.last_claim_date === todayStr();
          var curDay = Number(lb.cycle_day || 0);
          var nextDay = already ? (curDay || 1) : ((curDay % 7) + 1);
          return { canClaim: !already, nextDay: nextDay, alreadyClaimedToday: already, totalDays: Number(lb.total_days || 0) };
        }

        function draw(justStampedDay) {
          var status = checkStatus();
          var days = getDaysDef();
          var st = readState();
          var lb = st.login_bonus || {};
          var cycleDay = Number(lb.cycle_day || 0);
          var canClaim = !!status.canClaim;
          var targetDay = Number(status.nextDay || (canClaim ? ((cycleDay % 7) + 1) : (cycleDay || 1)));
          var totalDays = Number(lb.total_days || status.totalDays || 0);

          gridWrap.innerHTML = '';
          days.forEach(function (d) {
            var isDone = canClaim ? (d.day < targetDay) : (d.day <= (cycleDay || targetDay));
            var isToday = canClaim && d.day === targetDay;
            var isPop = justStampedDay && d.day === justStampedDay;
            var items = formatRewardItems(d.reward);

            var card = h('div', {
              class: 'bt-stamp-card' +
                (d.day === 7 ? ' is-day7' : '') +
                (isDone ? ' is-done' : '') +
                (isToday ? ' is-today' : '') +
                (isPop ? ' is-pop' : '')
            },
              h('div', { class: 'bt-stamp-day', text: d.day + 'にちめ' }),
              h('div', { class: 'bt-stamp-rews' }, items.map(function (it) {
                return h('div', { class: 'bt-stamp-rew' },
                  h('span', { class: 'bt-stamp-ico', 'aria-hidden': 'true', text: it.icon }),
                  h('b', { text: it.text })
                );
              })),
              isDone ? h('div', { class: 'bt-stamp-mark', 'aria-label': 'うけとりずみ', text: '💮 ゲット！' }) : null,
              isToday ? h('div', { class: 'bt-stamp-today-tag', text: '✨ きょう！' }) : null
            );
            gridWrap.appendChild(card);
          });

          var activeDef = days[Math.max(0, Math.min(days.length - 1, targetDay - 1))] || days[0];
          msgBox.innerHTML = '';
          append(msgBox, [
            h('p', { class: 'bt-login-lead', text: justStampedDay
              ? '🎉 ' + justStampedDay + 'にちめの ボーナスを ゲットしたよ！'
              : (canClaim ? activeDef.text : 'きょうの ボーナスは うけとりずみ だよ！ また あした きてね！') }),
            h('small', { text: 'るいけい ログイン：' + totalDays + 'にち（やすんでも リセットされないよ！）' })
          ]);

          actionWrap.innerHTML = '';
          if (canClaim) {
            var claimBtn = btn('きょうの ボーナスを うけとる！', 'is-primary is-huge', function () {
              if (busy) return;
              busy = true;
              claimBtn.disabled = true;
              var res = null;
              try {
                if (BCB.Meta && typeof BCB.Meta.claimDailyLogin === 'function') {
                  res = BCB.Meta.claimDailyLogin();
                }
              } catch (e) { res = null; }
              busy = false;
              if (res && res.ok !== false) {
                claimedJustNow = true;
                playSfx('mission_claim', 'rarity_ssr');
                vibrate([25, 40, 50]);
                burstConfetti(panel, 48);
                draw(res.day || targetDay);
              } else {
                playSfx('tap');
                showToast(panel, 'うけとれなかったよ。 もういちど ためしてね。');
                draw(null);
              }
            }, '🎁');
            actionWrap.appendChild(claimBtn);
          } else {
            actionWrap.appendChild(btn(justStampedDay ? 'やったね！ とじる' : 'とじる', 'is-primary is-big', function () {
              playSfx('tap');
              close();
            }));
          }
        }

        append(panel, [
          h('h2', { text: '🎁 まいにち ログインスタンプ' }),
          gridWrap,
          msgBox,
          actionWrap
        ]);
        draw(null);
      }
    });
  }

  /* ---------- 6.2 ミッション（3タブ＋一括受取）モーダル ---------- */
  function openMissionModal(onClose) {
    var activeTab = 'dailies'; // 'dailies' | 'achievements' | 'dexMilestones'
    var busy = false;
    var anyClaimed = false;

    return openModal({
      label: 'ミッション ＆ ごほうび',
      cls: 'is-wide bt-mission-modal',
      onClose: function () {
        if (typeof onClose === 'function') onClose({ claimed: anyClaimed });
      },
      build: function (panel, close) {
        var topBar = h('div', { class: 'bt-mission-top' });
        var claimBanner = h('div', { class: 'bt-claim-banner', role: 'status' });
        var tabsEl = h('div', { class: 'bt-tabs', role: 'tablist', 'aria-label': 'ミッションの しゅるい' });
        var listWrap = h('div', { class: 'bt-modal-scroll bt-mission-list' });

        function getSummary() {
          if (BCB.Meta && typeof BCB.Meta.getMissionSummary === 'function') {
            try {
              var s = BCB.Meta.getMissionSummary();
              if (s) return s;
            } catch (e) { /* フォールバック */ }
          }
          return { claimableCount: 0, dailies: [], achievements: [], dexMilestones: [] };
        }

        function normalizeItem(raw) {
          var progress = Number(raw.progress !== undefined ? raw.progress : (raw.current !== undefined ? raw.current : 0));
          var target = Math.max(1, Number(raw.target !== undefined ? raw.target : (raw.goal !== undefined ? raw.goal : (raw.required || 1))));
          var claimed = !!(raw.claimed || raw.isClaimed);
          var claimable = !claimed && !!(raw.claimable || raw.canClaim || raw.completed || progress >= target);
          var baseRew = raw.reward || raw.rewards || null;
          var mergedRew = baseRew ? Object.assign({}, baseRew) : {};
          if (raw.titleId && !mergedRew.titleId && !mergedRew.title) mergedRew.titleId = raw.titleId;
          return {
            id: raw.id || '',
            icon: raw.icon || '',
            title: raw.title || raw.name || raw.label || 'ミッション',
            desc: raw.description || raw.desc || '',
            progress: Math.min(progress, target),
            rawProgress: progress,
            target: target,
            claimed: claimed,
            claimable: claimable,
            reward: mergedRew
          };
        }

        function countClaimable(arr) {
          var n = 0;
          (arr || []).forEach(function (x) { if (normalizeItem(x).claimable) n++; });
          return n;
        }

        function handleClaimAll() {
          if (busy) return;
          if (!BCB.Meta || typeof BCB.Meta.claimAllMissions !== 'function') {
            showToast(panel, 'いま じゅんびちゅう だよ');
            return;
          }
          busy = true;
          var res = null;
          try { res = BCB.Meta.claimAllMissions(); } catch (e) { res = null; }
          busy = false;

          if (!res || !res.ok || !res.claimedCount) {
            playSfx('tap');
            showToast(panel, 'うけとれる ほうしゅうは ないよ！');
            draw();
            return;
          }

          anyClaimed = true;
          // 仕様明記：必ず GameAudio.playSfx('mission_claim') を呼ぶ（B-06根治：未定義時のみフォールバック）
          playSfx('mission_claim', 'rarity_ssr');
          vibrate([30, 35, 50]);
          burstConfetti(panel, 52);

          claimBanner.innerHTML = '';
          claimBanner.classList.add('is-show');
          append(claimBanner, [
            h('b', { text: '🎉 ' + res.claimedCount + 'この ごほうびを まとめて ゲット！！' }),
            renderRewardChips(res.totalRewards || res.rewards || res),
            Array.isArray(res.newlyUnlockedTitles) && res.newlyUnlockedTitles.length
              ? h('p', { class: 'bt-unlocked-titles', text: '🎖️ あたらしい しょうごう：' + res.newlyUnlockedTitles.map(function (tid) {
                  var tm = findTitleMeta(tid);
                  return '「' + (tm ? tm.name : tid) + '」';
                }).join('・') })
              : null
          ]);
          draw();
        }

        function draw() {
          var sum = getSummary();
          var dList = Array.isArray(sum.dailies) ? sum.dailies : [];
          var aList = Array.isArray(sum.achievements) ? sum.achievements : [];
          var xList = Array.isArray(sum.dexMilestones) ? sum.dexMilestones : [];
          var totalClaimable = typeof sum.claimableCount === 'number'
            ? sum.claimableCount
            : (countClaimable(dList) + countClaimable(aList) + countClaimable(xList));

          // 上部一括受取バー
          topBar.innerHTML = '';
          var claimAllBtn = btn(
            totalClaimable > 0 ? 'まとめて うけとる！（' + totalClaimable + 'こ）' : 'ぜんぶ うけとりずみ！',
            totalClaimable > 0 ? 'is-primary is-big bt-pulse-btn' : 'is-sub is-big',
            handleClaimAll,
            totalClaimable > 0 ? '🎁' : '✅',
            totalClaimable <= 0
          );
          append(topBar, [
            h('div', { class: 'bt-mission-count' },
              h('b', { text: totalClaimable > 0 ? '✨ クリアした ミッションが ' + totalClaimable + 'こ あるよ！' : 'バトルや タワーで ミッションを クリアしよう！' })
            ),
            claimAllBtn
          ]);

          // 3タブ
          var tabDefs = [
            { id: 'dailies',       icon: '📅', label: 'デイリー',       badge: countClaimable(dList) },
            { id: 'achievements',  icon: '🏅', label: 'じっせき',       badge: countClaimable(aList) },
            { id: 'dexMilestones', icon: '📖', label: 'ずかん ほうしゅう', badge: countClaimable(xList) }
          ];
          tabsEl.innerHTML = '';
          tabDefs.forEach(function (t) {
            tabsEl.appendChild(h('button', {
              class: 'bt-tab',
              role: 'tab',
              'aria-selected': String(activeTab === t.id),
              onclick: function () {
                playSfx('tap');
                activeTab = t.id;
                listWrap.scrollTop = 0;
                draw();
              }
            },
              h('span', { text: t.icon + ' ' + t.label }),
              t.badge > 0 ? h('span', { class: 'bt-tab-badge', text: String(t.badge) }) : null
            ));
          });

          // リスト（未受取 → 進行中 → 受取済みの順に並べる）
          var rawArr = activeTab === 'dailies' ? dList : (activeTab === 'achievements' ? aList : xList);
          var items = rawArr.map(normalizeItem);
          items.sort(function (a, b) {
            var pa = a.claimable ? 0 : a.claimed ? 2 : 1;
            var pb = b.claimable ? 0 : b.claimed ? 2 : 1;
            return pa - pb;
          });

          listWrap.innerHTML = '';
          if (!items.length) {
            listWrap.appendChild(h('div', { class: 'bt-empty-box' },
              h('p', { text: 'ミッションが まだ ないよ。' })
            ));
            return;
          }

          items.forEach(function (it) {
            var pct = Math.max(0, Math.min(100, it.target > 0 ? Math.round((it.progress / it.target) * 100) : 0));
            var statusEl;
            if (it.claimable) {
              statusEl = btn('うけとる！', 'is-primary is-sm', handleClaimAll, '🎁');
            } else if (it.claimed) {
              statusEl = h('span', { class: 'bt-m-done', text: '✅ クリアずみ' });
            } else {
              statusEl = h('span', { class: 'bt-m-prog-num', text: it.progress + ' / ' + it.target });
            }

            listWrap.appendChild(h('div', {
              class: 'bt-mission-row' + (it.claimable ? ' is-ready' : '') + (it.claimed ? ' is-claimed' : '')
            },
              h('div', { class: 'bt-m-main' },
                h('div', { class: 'bt-m-title-row' },
                  it.icon ? h('span', { class: 'bt-m-ico', 'aria-hidden': 'true', text: it.icon }) : null,
                  h('b', { text: it.title }),
                  it.claimable ? h('span', { class: 'bt-ready-tag', text: 'クリア！' }) : null
                ),
                it.desc ? h('small', { class: 'bt-m-desc', text: it.desc }) : null,
                h('div', { class: 'bt-bar-wrap', 'aria-hidden': 'true' },
                  h('div', { class: 'bt-bar-fill' + (pct >= 100 ? ' is-full' : ''), style: 'transform:scaleX(' + (pct / 100).toFixed(4) + ')' })
                ),
                renderRewardChips(it.reward)
              ),
              h('div', { class: 'bt-m-side' }, statusEl)
            ));
          });
        }

        append(panel, [
          h('h2', { text: '📋 ミッション ＆ ごほうび' }),
          topBar,
          claimBanner,
          tabsEl,
          listWrap,
          h('div', { class: 'bt-actions' },
            btn('とじる', 'is-sub', function () { playSfx('tap'); close(); })
          )
        ]);
        draw();
      }
    });
  }

  /* ---------- 6.3 称号一覧＆p1/p2装備切替 モーダル ---------- */
  function openTitleModal(onClose) {
    var side = 'p1'; // 'p1' | 'p2'
    var filter = 'all'; // 'all' | 'unlocked'
    var busy = false;

    return openModal({
      label: 'しょうごう を えらぶ',
      cls: 'is-wide bt-title-modal',
      onClose: onClose,
      build: function (panel, close) {
        var sideBar = h('div', { class: 'bt-title-topbar' });
        var previewBox = h('div', { class: 'bt-title-preview' });
        var gridWrap = h('div', { class: 'bt-modal-scroll' });

        function draw() {
          var st = readState();
          var titlesState = st.titles || {};
          var unlocked = Array.isArray(titlesState.unlocked) ? titlesState.unlocked : ['title_rookie'];
          var equippedMap = titlesState.equipped || { p1: 'title_rookie', p2: 'title_rookie' };
          var curEquippedId = equippedMap[side] || 'title_rookie';
          var all = allTitlesList();
          var curMeta = findTitleMeta(curEquippedId) || all[0] || { name: 'はじまりの ゆうしゃ' };

          // プレイヤー切替＋フィルタ
          sideBar.innerHTML = '';
          append(sideBar, [
            h('div', { class: 'bt-seg-row' }, [
              h('button', {
                class: 'bt-seg-btn is-p1',
                'aria-pressed': String(side === 'p1'),
                onclick: function () { playSfx('tap'); side = 'p1'; draw(); },
                text: '🔵 プレイヤー1'
              }),
              h('button', {
                class: 'bt-seg-btn is-p2',
                'aria-pressed': String(side === 'p2'),
                onclick: function () { playSfx('tap'); side = 'p2'; draw(); },
                text: '🟠 プレイヤー2'
              })
            ]),
            h('div', { class: 'bt-title-meta-right' },
              h('span', { class: 'bt-pill is-best', text: '🎖️ ' + unlocked.length + ' / ' + all.length }),
              h('button', {
                class: 'bt-seg-btn is-sm',
                'aria-pressed': String(filter === 'unlocked'),
                onclick: function () { playSfx('tap'); filter = (filter === 'all' ? 'unlocked' : 'all'); draw(); },
                text: filter === 'unlocked' ? 'もってるもの だけ' : 'すべて ひょうじ'
              })
            )
          ]);

          // 装備中プレビュー
          previewBox.innerHTML = '';
          previewBox.className = 'bt-title-preview ' + (side === 'p2' ? 'is-p2' : 'is-p1');
          append(previewBox, [
            h('small', { text: (side === 'p2' ? 'プレイヤー2' : 'プレイヤー1') + ' が いま つけている しょうごう（VSカットインに でるよ！）' }),
            h('div', { class: 'bt-title-plate' },
              h('span', { 'aria-hidden': 'true', text: '⚔️' }),
              h('b', { text: curMeta.name }),
              h('span', { 'aria-hidden': 'true', text: '⚔️' })
            )
          ]);

          // 全称号一覧
          var list = all.filter(function (t) {
            return filter === 'all' || unlocked.indexOf(t.id) >= 0;
          });
          // 装備中 → 解放済み → 未解放 の順に並べる
          list.sort(function (a, b) {
            var ea = a.id === curEquippedId ? 0 : (unlocked.indexOf(a.id) >= 0 ? 1 : 2);
            var eb = b.id === curEquippedId ? 0 : (unlocked.indexOf(b.id) >= 0 ? 1 : 2);
            return ea - eb;
          });

          gridWrap.innerHTML = '';
          gridWrap.appendChild(h('div', { class: 'bt-title-grid' }, list.map(function (t) {
            var has = unlocked.indexOf(t.id) >= 0;
            var isEq = t.id === curEquippedId;
            var condText = t.condition || t.description || t.desc || '';
            var tColor = (t.rarity && RARITY_COLOR[t.rarity]) ? RARITY_COLOR[t.rarity] : '#3c4ea8';

            return h('button', {
              class: 'bt-title-card' + (has ? ' is-open' : ' is-lock') + (isEq ? ' is-equipped' : ''),
              style: has && !isEq ? ('--tc:' + tColor) : null,
              disabled: !has,
              'aria-pressed': has ? String(isEq) : null,
              onclick: function () {
                if (busy || !has || isEq) return;
                busy = true;
                var res = null;
                try {
                  if (BCB.Meta && typeof BCB.Meta.equipTitle === 'function') {
                    res = BCB.Meta.equipTitle(side, t.id);
                  } else if (BCB.Save && typeof BCB.Save.save === 'function') {
                    var curSt = readState();
                    curSt.titles = curSt.titles || { unlocked: unlocked.slice(), equipped: { p1: 'title_rookie', p2: 'title_rookie' } };
                    curSt.titles.equipped[side] = t.id;
                    BCB.Save.save(curSt);
                    res = { ok: true };
                  }
                } catch (e) { res = null; }
                busy = false;
                if (res && res.ok !== false) {
                  playSfx('select');
                  vibrate(20);
                  draw();
                  showToast(panel, '🎖️ 「' + t.name + '」を そうび したよ！');
                } else {
                  playSfx('tap');
                  showToast(panel, 'そうび できなかったよ');
                }
              }
            },
              h('div', { class: 'bt-title-card-top' },
                h('span', { class: 'bt-title-ico', 'aria-hidden': 'true', text: isEq ? '⭐' : (has ? (t.icon || '🎖️') : '🔒') }),
                isEq ? h('span', { class: 'bt-eq-badge', text: 'そうびちゅう' })
                  : (has ? h('span', { class: 'bt-can-eq', text: 'タップで そうび' }) : h('span', { class: 'bt-lock-badge', text: 'まだ' }))
              ),
              h('b', { class: 'bt-title-card-name', text: t.name }),
              condText ? h('small', { class: 'bt-title-card-cond', text: condText }) : null
            );
          })));
        }

        append(panel, [
          h('h2', { text: '🎖️ しょうごう（ぜん ' + allTitlesList().length + 'しゅるい）' }),
          sideBar,
          previewBox,
          gridWrap,
          h('div', { class: 'bt-actions' },
            btn('とじる', 'is-primary', function () { playSfx('tap'); close(); })
          )
        ]);
        draw();
      }
    });
  }

  /* ============================================================
   * 7. スタイル注入（接頭辞 bt- 統一・mobile-native & polish 準拠）
   * ============================================================ */
  function injectStyle() {
    if (document.getElementById('bcb-tower-style')) return;
    document.head.appendChild(h('style', { id: 'bcb-tower-style', text: CSS }));
  }

  var CSS = [
    /* ルート・基盤 */
    '.bt-root{--ink:#090e2b;--navy:#131c50;--card:#1b2768;--line:#3f52b5;--yel:#ffd21f;--yel-d:#b07800;--cyan:#3fd3ff;--green:#35d07f;--pink:#ff66cc;--red:#ff5252;--p1:#2f8bff;--p2:#ff8a1f;position:absolute;inset:0;box-sizing:border-box;padding:max(18px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(18px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left));overflow:hidden;display:flex;flex-direction:column;gap:12px;color:#fff;background:radial-gradient(125% 95% at 50% 0,#253698 0,#131b4e 52%,#080d28 100%);font-family:"Noto Sans JP","Hiragino Sans",Roboto,sans-serif;font-weight:700;font-size:17px;line-height:1.45;word-break:keep-all;overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent;touch-action:none}',
    '.bt-root.is-daily{background:radial-gradient(125% 95% at 50% 0,#155263 0,#11264f 52%,#080d28 100%)}',
    '.bt-root *{box-sizing:border-box}.bt-root h1,.bt-root h2,.bt-root h3,.bt-root p,.bt-root ol,.bt-root ul{margin:0;padding:0}',
    ':where(.bt-root) :where(button){font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}',
    '.bt-root :focus-visible{outline:4px solid #fff;outline-offset:3px}',
    '.bt-root h1{font-size:25px;font-weight:900;letter-spacing:.03em}.bt-root h2{font-size:22px;font-weight:900;line-height:1.3;text-wrap:balance}.bt-root h3{font-size:17px;color:#c5d2ff;font-weight:900}',

    /* ボタン */
    '.bt-btn{min-height:56px;min-width:56px;padding:8px 18px;border-radius:16px;background:#2b3c94;box-shadow:0 5px 0 #111847;font-size:18px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:8px;line-height:1.2;transition:transform 110ms ease-out,box-shadow 110ms ease-out,background-color 140ms}',
    '.bt-btn:active:not(:disabled){transform:translateY(4px) scale(.98);box-shadow:0 1px 0 #111847}',
    '.bt-btn.is-primary{background:var(--yel);color:var(--ink);box-shadow:0 5px 0 var(--yel-d)}.bt-btn.is-primary:active:not(:disabled){box-shadow:0 1px 0 var(--yel-d)}',
    '.bt-btn.is-boss-btn{background:linear-gradient(135deg,#ffd21f,#ff7a33);color:var(--ink);box-shadow:0 5px 0 #9c3800}',
    '.bt-btn.is-sub{background:#23317a;border:2px solid #4e62c7;box-shadow:0 4px 0 #111847}',
    '.bt-btn.is-back{background:#23317a;border:2px solid #4e62c7;padding:8px 16px;min-height:54px}',
    '.bt-btn.is-danger{background:#d93636;color:#fff;box-shadow:0 5px 0 #7a1414}',
    '.bt-btn.is-danger-outline{background:#2b1838;border:2px solid #ff6b6b;color:#ffd0d0;box-shadow:0 4px 0 #1b0c24}',
    '.bt-btn.is-sm{min-height:50px;min-width:50px;padding:6px 14px;font-size:16px;border-radius:14px}',
    '.bt-btn.is-big{min-height:66px;min-width:220px;font-size:21px;padding:10px 24px}',
    '.bt-btn.is-huge{min-height:74px;min-width:280px;font-size:23px;padding:12px 28px;border-radius:20px}',
    '.bt-btn.is-wide{min-width:220px}',
    '.bt-btn:disabled{background:#343c66;color:#9da6cf;border-color:#444d7d;box-shadow:none;cursor:default;opacity:.72}',
    '.bt-ico{font-size:1.15em;line-height:1}',
    '@media (hover:hover) and (pointer:fine){.bt-btn:hover:not(:disabled){filter:brightness(1.08)}.bt-mode-tab:hover,.bt-choice-tile:hover,.bt-deck-opt:hover,.bt-rew-card-btn:hover:not(:disabled),.bt-rew-relic-btn:hover,.bt-rest-opt:hover:not(:disabled),.bt-title-card.is-open:hover,.bt-relic-chip:hover,.bt-relic-card:hover{transform:translateY(-2px);filter:brightness(1.06)}}',

    /* ヘッダー・スクロール・ピル */
    '.bt-head{display:flex;align-items:center;gap:14px;min-height:56px;flex:none;flex-wrap:wrap}',
    '.bt-title{flex:1;min-width:180px}',
    '.bt-head-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.bt-pill{display:inline-flex;align-items:center;gap:5px;min-height:44px;padding:4px 14px;border-radius:99px;background:#0c1238;border:2px solid #4d60c2;font-size:17px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bt-pill.is-jewel{border-color:#3fd3ff;color:#b8f3ff}.bt-pill.is-best{border-color:var(--yel);color:#ffe885}',
    '.bt-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:4px 6px 12px;margin:0 -6px;scrollbar-width:none}',
    '.bt-scroll::-webkit-scrollbar{display:none}.bt-scroll *{touch-action:pan-y}',
    '.bt-foot-bar{flex:none;display:flex;justify-content:center;gap:14px;flex-wrap:wrap;padding-top:4px}',
    '.bt-actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin-top:4px}',
    '.bt-toast{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);z-index:80;max-width:calc(100% - 36px);padding:12px 24px;border-radius:18px;background:#fff;color:var(--ink);font-size:19px;font-weight:900;box-shadow:0 10px 28px rgba(0,0,0,.48);animation:bt-up .2s ease-out}',
    '.bt-fx-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:70}',
    '.bt-empty-screen{margin:auto;text-align:center;display:grid;gap:18px;justify-items:center;max-width:520px}',
    '.bt-empty-box{padding:28px 20px;border-radius:18px;background:#0d1440;border:2px dashed #4a5cb5;text-align:center;display:grid;gap:8px;color:#d0daff}',

    /* 共通チップ・カードボックス */
    '.bt-chip-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
    '.bt-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 12px;border-radius:99px;background:#0d1440;border:2px solid var(--c,#5568c7);font-size:15px;font-weight:900}',
    '.bt-chip.is-jewel{border-color:#3fd3ff;color:#b8f3ff}.bt-chip.is-ticket{border-color:#ff9cf0;color:#ffd0fa}.bt-chip.is-gold{border-color:var(--yel);color:#ffe885}.bt-chip.is-heart{border-color:#ff6b81;color:#ffc4ce}',
    '.bt-tag-pill{display:inline-block;padding:3px 12px;border-radius:99px;background:#263791;font-size:14px;font-weight:900;color:#d9e2ff}',
    '.bt-tag-pill.is-gold{background:var(--yel);color:var(--ink)}',
    '.bt-rar-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 12px;border-radius:99px;background:#0b1033;border:2px solid var(--rc,#4da6ff);color:#fff;font-size:14px;font-weight:900}',
    '.bt-rew-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.bt-rew-chips.is-center{justify-content:center}',
    '.bt-rew-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:10px;background:#0c133b;border:2px solid #495cc0;font-size:14px;font-weight:900}',
    '.bt-rew-chip.is-jewel{border-color:#3fd3ff;color:#b8f3ff}.bt-rew-chip.is-ticket{border-color:#ff9cf0;color:#ffd8fb}.bt-rew-chip.is-ssr{border-color:#ffd21f;color:#ffea8a}.bt-rew-chip.is-ur{border-color:#ff66cc;color:#ffc4ed}.bt-rew-chip.is-shard{border-color:#a58bff;color:#e0d4ff}.bt-rew-chip.is-heart{border-color:#ff6b81;color:#ffc4ce}.bt-rew-chip.is-title{border-color:#35d07f;color:#b5ffd9}',

    '.bt-cardbox{position:relative;width:100%;aspect-ratio:5/7;container-type:inline-size}',
    '.bt-cardbox>*:not(.bt-boost-badge):not(.bt-card-tag){width:100%!important;height:100%!important;max-width:none!important;margin:0!important;word-break:normal;overflow-wrap:normal}',
    '.bt-cardbox .bx-power{white-space:nowrap}',
    '.bt-cardbox .bx-emblem{display:none!important}',
    '.bt-cardbox.is-compact .bx-name,.bt-cardbox.is-compact .bx-rar,.bt-cardbox.is-compact .bx-tribe,.bt-cardbox.is-compact .bx-kira-tag,.bt-cardbox.is-compact .bx-skill,.bt-cardbox.is-compact .bt-fc-name,.bt-cardbox.is-compact .bt-fc-rar{display:none!important}',
    '.bt-cardbox.is-compact .bx-cost{width:32cqw;height:32cqw;font-size:21cqw;border-width:2cqw}',
    '.bt-cardbox.is-compact .bx-elem{width:30cqw;height:30cqw;font-size:18cqw;border-width:2cqw}',
    '.bt-cardbox.is-compact .bx-info{padding:6cqw 4cqw 4cqw}',
    '.bt-cardbox.is-compact .bx-row{justify-content:flex-end}',
    '.bt-cardbox.is-compact .bx-power{font-size:27cqw;-webkit-text-stroke:3.4cqw #000}',
    '.bt-cardbox.is-compact .bt-fc-pow{grid-column:1/3;font-size:18px}',
    '.bt-cardbox.is-trial-boss-card{border-radius:14px;box-shadow:0 0 0 3px #ffd700,0 0 22px rgba(255,30,86,.7)}',
    '.bt-boost-badge{position:absolute;right:-6px;top:-6px;z-index:4;padding:2px 9px;border-radius:99px;background:linear-gradient(135deg,#35d07f,#10a35a);color:#062313;border:2px solid #fff;font-size:14px;font-weight:900;box-shadow:0 3px 10px rgba(0,0,0,.45)}',
    '.bt-card-tag{position:absolute;left:50%;top:-10px;transform:translateX(-50%);z-index:4;padding:2px 10px;border-radius:99px;background:#ff4f8b;color:#fff;border:2px solid #fff;font-size:13px;font-weight:900;white-space:nowrap}',
    '.bt-card-tag.is-boss,.bt-card-tag.is-boss-trial{background:linear-gradient(135deg,#2a0616,#b80d3a 60%,#ffd700);border-color:#ffd700;color:#fff9d6;box-shadow:0 2px 10px rgba(255,30,86,.55)}',
    '.bt-boss-count-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 12px;border-radius:99px;background:linear-gradient(120deg,#2d0718,#6b0f2d);border:2px solid #ffd700;color:#ffe98a;font-size:14px;font-weight:900;white-space:nowrap}',
    '.bt-boss-count-pill.is-xs{padding:2px 9px;font-size:12px}',
    '.bt-boss-count-pill.is-warn{background:#5c111d;border-color:#ff5252;color:#ffd0d0}',
    '.bt-fallback-card{position:relative;width:100%;height:100%;border-radius:12px;border:3px solid var(--el,#4da6ff);background:linear-gradient(160deg,#1a2666,#0c133b);display:flex;flex-direction:column;justify-content:space-between;padding:6px;overflow:hidden}',
    '.bt-fc-top{display:flex;justify-content:space-between;align-items:center}.bt-fc-cost{width:24px;height:24px;border-radius:50%;background:#0b6cff;border:2px solid #fff;display:grid;place-items:center;font-size:13px;font-weight:900}',
    '.bt-fc-mid{text-align:center;font-size:34cqw;line-height:1}.bt-fc-foot{background:rgba(8,12,38,.9);border-radius:8px;padding:4px 6px;display:grid;grid-template-columns:auto 1fr;gap:2px 4px;align-items:end}.bt-fc-rar{font-size:11px;color:#ffe680}.bt-fc-pow{text-align:right;font-size:16px;font-weight:900}.bt-fc-name{grid-column:1/3;font-size:11px;text-align:center;line-height:1.2}',

    /* ライフハート */
    '.bt-hearts{display:inline-flex;align-items:center;gap:3px;padding:4px 12px;border-radius:99px;background:#0c1238;border:2px solid #ff6b81}',
    '.bt-heart{font-size:16px;line-height:1}.bt-heart.is-off{opacity:.35}',
    '.bt-heart-num{margin-left:5px;font-size:16px;font-variant-numeric:tabular-nums}',

    /* ロビー＆セットアップ */
    '.bt-lobby-scroll{display:flex;flex-direction:column;gap:14px}',
    '.bt-resume-card{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 20px;border-radius:22px;background:linear-gradient(120deg,#25368f,#1c2a70);border:3px solid var(--yel);box-shadow:0 8px 24px rgba(0,0,0,.35)}',
    '.bt-resume-card.is-pending{background:linear-gradient(120deg,#5c2214,#331c5e);border-color:#ff9f43}',
    '.bt-resume-info{display:grid;gap:8px}.bt-resume-stats{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.bt-resume-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}',
    '.bt-mode-tabs{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.bt-mode-tab{display:flex;align-items:center;gap:14px;min-height:64px;padding:14px 18px;border-radius:18px;background:#16205a;border:3px solid #3a4ca8;text-align:left;transition:transform 110ms ease-out,border-color 140ms,background-color 140ms}',
    '.bt-mode-tab:active{transform:scale(.98)}.bt-mode-tab[aria-selected=true]{background:#253894;border-color:var(--yel);box-shadow:0 0 0 2px rgba(255,210,31,.25)}',
    '.bt-mode-tab.is-daily-tab[aria-selected=true]{background:#155263;border-color:#5dffb2}',
    '.bt-mode-ico{font-size:34px;line-height:1;flex:none}.bt-mode-tab b{display:block;font-size:20px}.bt-mode-tab small{display:block;font-size:14px;color:#c9d6ff}',
    '.bt-daily-banner{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:12px 18px;border-radius:16px;background:rgba(15,44,68,.85);border:2px solid #5dffb2}',
    '.bt-daily-banner b{display:block;font-size:17px;color:#9effd1}.bt-daily-banner small{color:#d3f7ff;font-size:14px}',
    '.bt-daily-who{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:15px}',

    '.bt-setup-grid{display:grid;grid-template-columns:minmax(280px,1fr) minmax(360px,1.45fr);gap:14px;align-items:start}',
    '.bt-box{padding:16px 18px;border-radius:20px;background:rgba(16,24,72,.92);border:2px solid #3d50b0;display:grid;gap:12px}',
    '.bt-box-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
    '.bt-box-title{font-size:18px;font-weight:900;color:#ffe885}',
    '.bt-style-choices{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.bt-choice-tile{padding:16px 12px;border-radius:16px;background:#0e1545;border:3px solid #3c4ea8;display:grid;gap:4px;justify-items:center;text-align:center;min-height:142px;align-content:center;transition:transform 110ms ease-out,border-color 140ms}',
    '.bt-choice-tile:active{transform:scale(.97)}.bt-choice-tile[aria-pressed=true]{background:#223590;border-color:var(--yel)}.bt-choice-tile.is-master[aria-pressed=true]{background:#4a1c54;border-color:#ff7a33}',
    '.bt-choice-ico{font-size:38px;line-height:1}.bt-choice-tile b{font-size:21px}.bt-choice-tile small{font-size:13px;color:#cdd8ff}',

    '.bt-seg-row{display:flex;gap:8px;flex-wrap:wrap}',
    '.bt-seg-btn{min-height:52px;min-width:52px;padding:8px 16px;border-radius:14px;background:#0e1545;border:2px solid #4456b5;font-size:16px;font-weight:900;transition:transform 100ms ease-out}',
    '.bt-seg-btn.is-sm{min-height:50px;min-width:50px;padding:8px 14px;font-size:15px}',
    '.bt-seg-btn:active{transform:scale(.96)}.bt-seg-btn[aria-pressed=true]{background:#fff;color:var(--ink);border-color:#fff}',
    '.bt-seg-btn.is-p1[aria-pressed=true]{background:var(--p1);color:#06112d;border-color:var(--p1)}',
    '.bt-seg-btn.is-p2[aria-pressed=true]{background:var(--p2);color:#1f0d00;border-color:var(--p2)}',

    '.bt-deck-pick-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}',
    '.bt-deck-opt{display:flex;align-items:center;gap:10px;min-height:58px;padding:10px 12px;border-radius:14px;background:#0e1545;border:2px solid #3f51ae;text-align:left;transition:transform 100ms ease-out}',
    '.bt-deck-opt:active{transform:scale(.97)}.bt-deck-opt[aria-pressed=true]{background:#243894;border-color:var(--yel)}.bt-deck-opt.is-rental{grid-column:1/-1;background:linear-gradient(100deg,#1a337d,#1e5478)}',
    '.bt-deck-opt-num{flex:none;width:32px;height:32px;border-radius:50%;background:#1e2c75;display:grid;place-items:center;font-size:15px;font-weight:900}',
    '.bt-deck-opt-text{min-width:0;flex:1}.bt-deck-opt-text b{display:block;font-size:15px;line-height:1.3;white-space:normal;overflow:visible;word-break:keep-all;overflow-wrap:anywhere}.bt-deck-opt-text small{font-size:13px;color:#b8c7ff}',
    '.bt-deck-opt-sub{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px}',
    '.bt-preview-label-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
    '.bt-preview-label{font-size:14px;color:#c9d6ff}',
    '.bt-mini-preview{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:6px}',
    '.bt-mini-card-btn{padding:0;min-width:48px;min-height:48px;transition:transform 100ms}.bt-mini-card-btn:active{transform:scale(.94)}',

    /* タワー進行HUD＆2ペイン */
    '.bt-run-hud{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:18px;background:rgba(10,16,48,.92);border:2px solid #3d50b0}',
    '.bt-hud-left,.bt-hud-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.bt-floor-pill{padding:5px 14px;border-radius:99px;background:var(--yel);color:var(--ink);font-size:17px;font-weight:900}',
    '.bt-tower-main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(270px,36%) 1fr;gap:14px}',
    '.bt-map-pane,.bt-detail-pane{min-height:0;display:flex;flex-direction:column;border-radius:20px;background:rgba(15,22,68,.9);border:2px solid #3d50b0;padding:14px;gap:10px}',
    '.bt-pane-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;flex-wrap:wrap}',
    '.bt-seed-chip{font-size:13px;padding:3px 10px;border-radius:99px;background:#0a1036;color:#9eb0f5;font-variant-numeric:tabular-nums}',
    '.bt-map-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;display:flex;flex-direction:column;gap:8px;padding:4px 4px 10px;scrollbar-width:none;position:relative}',
    '.bt-map-list::-webkit-scrollbar{display:none}.bt-map-list *{touch-action:pan-y}',
    '.bt-map-node{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:#0d1440;border:2px solid #32418f;position:relative}',
    '.bt-map-node.is-done{opacity:.68;border-color:#2c7a56;background:#0c222e}',
    '.bt-map-node.is-now{background:linear-gradient(100deg,#2c41a8,#3b2b94);border:3px solid var(--yel);box-shadow:0 0 16px rgba(255,210,31,.32)}',
    '.bt-map-node.tone-rest.is-now{background:linear-gradient(100deg,#1a5c4b,#194066);border-color:#5dffb2}',
    '.bt-map-node.tone-climax.is-now{background:linear-gradient(100deg,#6e1e59,#94331d);border-color:#ffd21f}',
    '.bt-map-fnum{width:42px;text-align:center;font-size:17px;font-weight:900;color:#ffe680;font-variant-numeric:tabular-nums}',
    '.bt-map-dot{width:40px;height:40px;flex:none;border-radius:50%;background:#1e2c7a;display:grid;place-items:center;font-size:21px}',
    '.bt-map-node.is-done .bt-map-dot{background:#29a86c;color:#062313;font-weight:900}',
    '.bt-map-node.is-now .bt-map-dot{background:var(--yel);color:var(--ink)}',
    '.bt-map-info{flex:1;min-width:0;display:grid;gap:2px}.bt-map-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.bt-map-top b{font-size:16px}.bt-map-info small{font-size:13px;color:#b8c7ff}',
    '.bt-now-badge{padding:1px 8px;border-radius:99px;background:var(--yel);color:var(--ink);font-size:12px;font-weight:900}',
    '.bt-boss-badge{padding:1px 8px;border-radius:99px;background:#ff4f6d;color:#fff;font-size:12px;font-weight:900}',

    /* 現在階詳細ペイン */
    '.bt-detail-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;display:flex;flex-direction:column;gap:12px;padding-right:4px;scrollbar-width:none}',
    '.bt-detail-scroll::-webkit-scrollbar{display:none}.bt-detail-scroll *{touch-action:pan-y}',
    '.bt-detail-cta{flex:none;display:flex;justify-content:center;padding-top:4px}',
    '.bt-floor-hero{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:16px;background:linear-gradient(120deg,#23348c,#192466);border:2px solid #586dd6}',
    '.bt-floor-hero.tone-climax,.bt-floor-hero.tone-boss{background:linear-gradient(120deg,#6e1e59,#3c1659);border-color:#ff7aa8}',
    '.bt-floor-hero.tone-rest{background:linear-gradient(120deg,#165947,#173e61);border-color:#5dffb2}',
    '.bt-floor-hero-ico{font-size:44px;line-height:1;flex:none}',
    '.bt-enemy-box{padding:14px 16px;border-radius:16px;background:#0c133d;border:2px solid #3c4ea8;display:grid;gap:10px}',
    '.bt-stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}',
    '.bt-stat-box{padding:10px 12px;border-radius:14px;background:#16205a;border:2px solid #37489e;display:grid;gap:2px}',
    '.bt-stat-box.is-jewel{border-color:#3fd3ff}.bt-stat-box.is-gold{border-color:var(--yel)}',
    '.bt-stat-box small{font-size:13px;color:#b8c7ff}.bt-stat-box b{font-size:21px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bt-enemy-tribe{font-size:15px;color:#d9e4ff}.bt-enemy-desc{font-size:14px;color:#b8c7ff}',
    '.bt-preview-cap{font-size:13px;color:#ffe680}',
    '.bt-enemy-cards{display:grid;grid-template-columns:repeat(3,minmax(0,96px));gap:10px}',
    '.bt-enemy-card-btn{padding:0;min-width:48px;min-height:48px;transition:transform 100ms}.bt-enemy-card-btn:active{transform:scale(.95)}',
    '.bt-draw-banner{padding:14px 16px;border-radius:16px;background:linear-gradient(110deg,#155245,#1e3b7a);border:3px solid #5dffb2;display:grid;gap:4px;box-shadow:0 4px 18px rgba(93,255,178,.22)}',
    '.bt-draw-banner b{font-size:18px;color:#b5ffd9}.bt-draw-banner p{font-size:14px;color:#e4fff0}',
    '.bt-pending-box{padding:24px 20px;border-radius:24px;background:linear-gradient(135deg,#3d1a4f,#182463);border:3px solid #ffd21f;text-align:center;display:grid;gap:14px;max-width:780px;width:100%;margin:auto}',
    '.bt-pending-note{font-size:14px;color:#ffd0d0;background:rgba(92,17,29,.65);padding:8px 14px;border-radius:12px}',
    '.bt-rule-box{padding:12px 16px;border-radius:16px;background:linear-gradient(100deg,#52246e,#2e1d63);border:2px solid #ff9cf0;display:grid;gap:4px}',
    '.bt-rule-tag{font-size:13px;color:#ffd0fa;font-weight:900}.bt-rule-box b{font-size:18px;color:#fff}.bt-rule-box p{font-size:14px;color:#f2dbff}',
    '.bt-rew-preview{padding:12px 14px;border-radius:14px;background:#0c133d;display:grid;gap:8px}.bt-rew-preview small{font-size:13px;color:#b8c7ff}',
    '.bt-relic-strip{padding:12px 14px;border-radius:14px;background:#0c133d;display:grid;gap:8px}.bt-relic-strip-head small{font-size:13px;color:#ffe680}',
    '.bt-relic-chips{display:flex;flex-wrap:wrap;gap:8px}',
    '.bt-relic-chip{display:inline-flex;align-items:center;gap:6px;min-height:48px;min-width:48px;padding:8px 14px;border-radius:12px;background:#1a2566;border:2px solid var(--rc,#4da6ff);font-size:14px;font-weight:900;transition:transform 100ms ease-out}',
    '.bx-btn.bx-tw-relic,.bx-tw-relic{min-height:48px;min-width:48px;padding:6px 14px}',
    '.bt-relic-chip:active{transform:scale(.95)}.bt-relic-empty{font-size:14px;color:#9eb0f5}',
    '.bt-info-box{padding:14px 16px;border-radius:16px;background:#0c133d;border:2px solid #3c4ea8;display:grid;gap:6px}.bt-info-box.is-accent{border-color:var(--yel)}.bt-info-box.is-rest{border-color:#5dffb2;background:#102b3d}',
    '.bt-info-box small{font-size:14px;color:#b8c7ff}',

    /* リワード・休憩所・10Fクリア・リザルト */
    '.bt-reward-body,.bt-clear-body,.bt-result-body{display:flex;flex-direction:column;gap:16px}',
    '.bt-reward-banner{padding:16px 20px;border-radius:18px;background:linear-gradient(110deg,#253894,#1c2b73);border:2px solid #5d73de;text-align:center;display:grid;gap:6px}',
    '.bt-reward-banner.is-gold{border-color:var(--yel);background:linear-gradient(110deg,#4a3614,#252369)}',
    '.bt-reward-banner.is-boss-offer{border:3px solid #ffd700;background:linear-gradient(115deg,#38071a,#160726 52%,#4d2b05);box-shadow:0 0 26px rgba(255,30,86,.42),inset 0 0 18px rgba(255,215,0,.18)}',
    '.bt-reward-banner.is-rest{border-color:#5dffb2;background:linear-gradient(110deg,#154a3f,#162b5c)}',
    '.bt-reward-banner p{font-size:15px;color:#d6e1ff}',
    '.bt-rest-status{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;align-items:center}',
    '.bt-choice-3grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;max-width:980px;width:100%;margin:0 auto}.bt-choice-3grid.is-rest{grid-template-columns:repeat(auto-fit,minmax(210px,1fr));max-width:1040px}',
    '.bt-rew-card-col{display:flex}',
    '.bt-rew-card-btn{position:relative;overflow:hidden;flex:1;padding:14px;border-radius:20px;background:#131d56;border:3px solid #4c62cc;display:flex;flex-direction:column;align-items:center;gap:10px;transition:transform 120ms ease-out,border-color 140ms}',
    '.bt-rew-card-btn.is-trial-boss{background:linear-gradient(155deg,#300618,#12041f 52%,#422804);border:3px solid #ffd700;box-shadow:0 0 28px rgba(255,30,86,.55),0 0 14px rgba(255,215,0,.45),inset 0 0 20px rgba(255,30,86,.22)}',
    '.bt-rew-card-btn.is-trial-boss::after{content:"";position:absolute;inset:-40% -80%;background:linear-gradient(115deg,transparent 35%,rgba(255,235,140,.28) 48%,rgba(255,70,120,.22) 54%,transparent 65%);transform:translateX(-60%);animation:bt-boss-shimmer 2.6s ease-in-out infinite;pointer-events:none}',
    '.bt-trial-boss-badge{position:relative;z-index:2;display:inline-flex;align-items:center;justify-content:center;padding:5px 12px;border-radius:99px;background:linear-gradient(90deg,#ffd700,#ff8a1f 50%,#ff1e56);color:#1d020b;border:2px solid #fff7c2;font-size:13px;font-weight:900;text-align:center;line-height:1.25;box-shadow:0 4px 14px rgba(255,215,0,.5);animation:bt-badge-glow 1.8s ease-in-out infinite}',
    '.bt-trial-boss-badge.is-inline{align-self:flex-start}',
    '.bt-rew-card-btn:active:not(:disabled){transform:scale(.97)}.bt-rew-card-btn .bt-cardbox{max-width:210px;position:relative;z-index:2}',
    '.bt-rew-card-meta{position:relative;z-index:2;text-align:center;display:grid;gap:3px}.bt-rew-card-meta b{font-size:17px}.bt-rew-card-meta small{font-size:13px;color:#c9d6ff}',
    '.bt-pick-cta{position:relative;z-index:2;margin-top:auto;width:100%;min-height:48px;display:grid;place-items:center;padding:10px 12px;border-radius:12px;background:var(--yel);color:var(--ink);font-size:16px;font-weight:900;text-align:center}',
    '.bt-pick-cta.is-boss-cta{background:linear-gradient(135deg,#ffe97a,#ffb300 55%,#ff4778);color:#1d020b;box-shadow:0 3px 12px rgba(255,30,86,.45)}',
    '.bt-rew-card-btn:disabled .bt-pick-cta,.bt-rest-opt:disabled .bt-pick-cta{background:#3a436e;color:#9ea7cf}',

    '.bt-rew-relic-btn{padding:18px 16px;border-radius:22px;background:#131d56;border:3px solid var(--rc,#4da6ff);display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;min-height:290px;transition:transform 120ms ease-out}',
    '.bt-rew-relic-btn.is-legend{background:linear-gradient(160deg,#402818,#1c1d59);box-shadow:0 0 22px rgba(255,210,31,.24)}',
    '.bt-rew-relic-btn.is-boss-relic{background:linear-gradient(160deg,#4a0c24,#1d0c3b);box-shadow:0 0 26px rgba(255,30,86,.38)}',
    '.bt-rew-relic-btn.is-od-relic{background:linear-gradient(160deg,#0c3b4f,#1d1659);box-shadow:0 0 26px rgba(0,229,255,.34)}',
    '.bt-rew-relic-btn:active{transform:scale(.97)}.bt-rew-relic-ico{font-size:56px;line-height:1}.bt-rew-relic-name{font-size:20px}.bt-rew-relic-timing{font-size:13px;color:#ffe680}.bt-rew-relic-desc{font-size:15px;color:#dce5ff}',

    '.bt-rest-opt{padding:20px 16px;border-radius:22px;background:#131d56;border:3px solid #4c62cc;display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;min-height:260px;transition:transform 120ms ease-out}',
    '.bt-rest-opt.is-heal{border-color:#ff6b81}.bt-rest-opt.is-boost{border-color:#35d07f}.bt-rest-opt.is-remove{border-color:#ff9f43}.bt-rest-opt.is-relic-opt{border-color:var(--yel)}',
    '.bt-rest-opt:active:not(:disabled){transform:scale(.97)}.bt-rest-opt:disabled{opacity:.55;cursor:default}',
    '.bt-rest-ico{font-size:52px;line-height:1}.bt-rest-opt b{font-size:21px}.bt-rest-opt p{font-size:15px;color:#d6e1ff}',
    '.bt-rest-card-note{display:block;margin-top:6px;padding:3px 8px;border-radius:8px;background:#0a1036;color:#ffe680;font-size:13px;font-weight:900;text-align:center}',

    '.bt-clear-hero{padding:24px 20px;border-radius:24px;background:linear-gradient(135deg,#5a2c7a,#2a2e85 55%,#5c4212);border:3px solid var(--yel);text-align:center;display:grid;gap:10px;max-width:820px;width:100%;margin:0 auto}',
    '.bt-clear-crown{font-size:66px;line-height:1}.bt-clear-choices{display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:820px;width:100%;margin:0 auto}',
    '.bt-clear-opt{padding:22px 18px;border-radius:22px;border:3px solid #586dd6;background:#15205e;display:grid;gap:8px;justify-items:center;text-align:center;transition:transform 110ms ease-out}',
    '.bt-clear-opt.is-endless{border-color:#ff7a33;background:linear-gradient(145deg,#5e1f4a,#2b1c69)}.bt-clear-opt.is-return{border-color:#35d07f;background:linear-gradient(145deg,#154a42,#162961)}',
    '.bt-clear-opt:active{transform:scale(.97)}.bt-clear-opt-ico{font-size:48px;line-height:1}.bt-clear-opt b{font-size:21px}.bt-clear-opt small{font-size:14px;color:#dce5ff}',

    '.bt-res-hero{padding:22px;border-radius:22px;background:#131d56;border:3px solid #4e63cc;text-align:center;display:grid;gap:8px;max-width:820px;width:100%;margin:0 auto}',
    '.bt-res-hero.is-clear{border-color:var(--yel);background:linear-gradient(135deg,#472c70,#1c2a75)}',
    '.bt-res-ico{font-size:56px;line-height:1}.bt-res-floor-row{display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap}.bt-res-floor{font-size:32px;color:#ffe680}',
    '.bt-new-record{padding:4px 12px;border-radius:99px;background:#ff3d57;color:#fff;font-size:15px;font-weight:900}',
    '.bt-seed-line{font-size:14px;color:#aebef7;font-variant-numeric:tabular-nums}',
    '.bt-res-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;max-width:820px;width:100%;margin:0 auto}',
    '.bt-res-rank{max-width:820px;width:100%;margin:0 auto}',

    /* ランキング */
    '.bt-rank-list{list-style:none;display:grid;gap:8px}',
    '.bt-rank-row{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:#0d1440;border:2px solid #354599}',
    '.bt-rank-row.is-top{border-color:#ffd21f;background:#1c235e}.bt-rank-row.is-me{border-color:#5dffb2;box-shadow:0 0 0 2px rgba(93,255,178,.28)}',
    '.bt-rank-pos{width:38px;text-align:center;font-size:22px;font-weight:900}.bt-rank-main{flex:1;min-width:0;display:grid}.bt-rank-main b{font-size:17px}.bt-rank-main small{font-size:13px;color:#b8c7ff}',
    '.bt-rank-score{font-size:20px;color:#ffe680;font-variant-numeric:tabular-nums}',

    /* モーダル */
    '.bt-backdrop{position:fixed;inset:0;z-index:9200;align-items:center;justify-content:center;background:rgba(5,8,28,.82);animation:bt-fade .16s ease-out}',
    '.bt-panel{position:relative;width:min(940px,100%);max-height:100%;display:flex;flex-direction:column;gap:14px;border-radius:26px;padding:24px;background:#192463;border:3px solid #5a70d6;outline:0;overflow:hidden;animation:bt-in .22s cubic-bezier(.2,.9,.3,1.1)}',
    '.bt-panel.is-narrow{width:min(580px,100%)}.bt-panel.is-ask{text-align:center}.bt-panel>h2{padding-right:66px}',
    '.bt-close{position:absolute;right:14px;top:14px;z-index:6;width:58px;height:58px;border-radius:18px;background:#fff;color:var(--ink);font-size:26px;font-weight:900;display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,0,0,.35)}',
    '.bt-close:active{transform:scale(.93)}',
    '.bt-modal-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:4px;margin:0 -4px;scrollbar-width:none}',
    '.bt-modal-scroll::-webkit-scrollbar{display:none}.bt-modal-scroll *{touch-action:pan-y}',
    '.bt-subnote{font-size:15px;color:#c7d4ff;margin-bottom:10px}.bt-sec-title{margin:16px 0 8px}',
    '.bt-ask-msg{font-size:17px;color:#dce5ff;line-height:1.6}',

    /* デッキ・カード・レリック・記録詳細モーダル */
    '.bt-deck-modal-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}',
    '.bt-deck-modal-meta .bt-subnote{margin-bottom:0}',
    '.bt-record-detail-list{display:grid;gap:8px}',
    '.bt-record-detail-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:14px;background:#0d1440;border:2px solid #354699}',
    '.bt-record-detail-row small{font-size:14px;color:#b8c7ff}.bt-record-detail-row b{font-size:16px;color:#fff;font-variant-numeric:tabular-nums}',
    '.bt-deck-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(115px,1fr));gap:12px}',
    '.bt-deck-card-btn{padding:0;min-width:48px;min-height:48px;display:flex;flex-direction:column;align-items:stretch;transition:transform 100ms}.bt-deck-card-btn:active:not(:disabled){transform:scale(.95)}.bt-deck-card-btn:disabled{opacity:.48;cursor:default}',
    '.bt-card-detail-wrap{display:flex;gap:24px;align-items:center;flex-wrap:wrap}.bt-card-detail-art{flex:0 0 min(260px,42%);margin:0 auto}.bt-card-detail-info{flex:1;min-width:240px;display:grid;gap:12px}',
    '.bt-relic-hero{display:flex;align-items:center;gap:16px;padding:14px;border-radius:18px;background:#0d1440;border:2px solid var(--rc,#4da6ff)}.bt-relic-bigico{font-size:56px;line-height:1}.bt-relic-htext{display:grid;gap:6px}.bt-relic-desc{font-size:18px;line-height:1.5}',
    '.bt-relic-list-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}',
    '.bt-relic-card{min-height:48px;min-width:48px;padding:14px;border-radius:16px;background:#0d1440;border:2px solid var(--rc,#4da6ff);text-align:left;display:grid;gap:6px;align-content:start;transition:transform 100ms ease-out}',
    '.bt-relic-card-top{display:flex;justify-content:space-between;align-items:center}.bt-relic-card-ico{font-size:32px;line-height:1}.bt-relic-card-name{font-size:17px}.bt-relic-card-desc{font-size:14px;color:#c7d4ff}',

    /* ログインボーナスモーダル */
    '.bt-login-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
    '.bt-stamp-card{position:relative;padding:24px 10px 12px;border-radius:16px;background:#0d1440;border:2px solid #3f52b0;display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;min-height:132px}',
    '.bt-stamp-card.is-day7{grid-column:span 2;background:linear-gradient(135deg,#523614,#252269);border:3px solid var(--yel)}',
    '.bt-stamp-card.is-today{border:3px solid var(--yel);background:linear-gradient(145deg,#253a99,#1b2c78);box-shadow:0 0 18px rgba(255,210,31,.35)}',
    '.bt-stamp-card.is-done{border-color:#35d07f;background:#10293d}',
    '.bt-stamp-card.is-pop .bt-stamp-mark{animation:bt-stamp-pop .38s cubic-bezier(.2,.9,.3,1.35)}',
    '.bt-stamp-day{padding:2px 10px;border-radius:99px;background:#1d2b75;font-size:13px;font-weight:900;color:#ffe680}',
    '.bt-stamp-rews{display:grid;gap:4px;margin:auto 0}.bt-stamp-rew{display:flex;align-items:center;justify-content:center;gap:4px;font-size:15px}.bt-stamp-ico{font-size:20px}',
    '.bt-stamp-mark{position:absolute;inset:0;display:grid;place-items:center;background:rgba(8,14,40,.58);border-radius:14px;font-size:20px;font-weight:900;color:#ff8095;text-shadow:0 2px 8px #000}',
    '.bt-stamp-today-tag{position:absolute;right:6px;top:6px;padding:1px 8px;border-radius:99px;background:var(--yel);color:var(--ink);font-size:12px;font-weight:900}',
    '.bt-login-msg{text-align:center;display:grid;gap:4px}.bt-login-lead{font-size:19px;font-weight:900;color:#ffe885}.bt-login-msg small{font-size:14px;color:#b8c7ff}',

    /* ミッションモーダル */
    '.bt-mission-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid #4458bd}',
    '.bt-mission-count b{font-size:17px;color:#ffe885}',
    '.bt-claim-banner{display:none;padding:12px 16px;border-radius:16px;background:linear-gradient(100deg,#1a5e44,#1e3b7a);border:2px solid #5dffb2;gap:6px}.bt-claim-banner.is-show{display:grid;animation:bt-in .22s ease-out}',
    '.bt-unlocked-titles{font-size:15px;color:#ffe885;font-weight:900}',
    '.bt-tabs{display:flex;gap:8px;flex:none}',
    '.bt-tab{flex:1;min-height:54px;padding:6px 10px;border-radius:14px;background:#243382;font-size:17px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform 100ms ease-out}',
    '.bt-tab:active{transform:scale(.97)}.bt-tab[aria-selected=true]{background:#fff;color:var(--ink)}',
    '.bt-tab-badge{min-width:24px;height:24px;padding:0 6px;border-radius:99px;background:#ff3d57;color:#fff;font-size:13px;font-weight:900;display:grid;place-items:center}',
    '.bt-mission-list{display:flex;flex-direction:column;gap:10px}',
    '.bt-mission-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid #354699}',
    '.bt-mission-row.is-ready{border-color:var(--yel);background:linear-gradient(100deg,#253585,#1b2869)}',
    '.bt-mission-row.is-claimed{opacity:.65;border-color:#2c5252}',
    '.bt-m-main{flex:1;min-width:0;display:grid;gap:4px}.bt-m-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bt-m-title-row b{font-size:17px}',
    '.bt-ready-tag{padding:1px 8px;border-radius:99px;background:#35d07f;color:#062313;font-size:12px;font-weight:900}',
    '.bt-m-desc{font-size:14px;color:#b8c7ff}',
    '.bt-bar-wrap{height:10px;border-radius:99px;background:#1d2861;overflow:hidden;margin-top:2px}.bt-bar-fill{width:100%;height:100%;border-radius:99px;background:linear-gradient(90deg,#3fd3ff,#ffd21f);transform-origin:left center;transform:scaleX(0);transition:transform .25s ease-out}.bt-bar-fill.is-full{background:linear-gradient(90deg,#35d07f,#8bffb5)}',
    '.bt-m-side{flex:none;display:grid;place-items:center;min-width:110px}',
    '.bt-m-done{font-size:15px;color:#7dffae;font-weight:900}.bt-m-prog-num{font-size:16px;color:#c7d4ff;font-variant-numeric:tabular-nums}',

    /* 称号モーダル */
    '.bt-title-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;flex:none}',
    '.bt-title-meta-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.bt-title-preview{padding:12px 16px;border-radius:16px;background:#0d1440;border:2px solid var(--p1);text-align:center;display:grid;gap:6px;flex:none}',
    '.bt-title-preview.is-p2{border-color:var(--p2)}.bt-title-preview small{font-size:13px;color:#c7d4ff}',
    '.bt-title-plate{display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:6px 22px;border-radius:99px;background:linear-gradient(90deg,#25399c,#5d2c9c,#25399c);border:2px solid var(--yel);font-size:21px;font-weight:900;color:#fff;margin:0 auto}',
    '.bt-title-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}',
    '.bt-title-card{min-height:68px;padding:12px 14px;border-radius:16px;background:#0d1440;border:2px solid var(--tc,#3c4ea8);text-align:left;display:grid;gap:5px;align-content:start;transition:transform 100ms ease-out}',
    '.bt-title-card.is-open:active{transform:scale(.97)}.bt-title-card.is-equipped{background:linear-gradient(120deg,#2c40a6,#4a2885);border:3px solid var(--yel)}',
    '.bt-title-card.is-lock{opacity:.62;border-style:dashed;cursor:default}',
    '.bt-title-card-top{display:flex;justify-content:space-between;align-items:center;gap:6px}.bt-title-ico{font-size:20px;line-height:1}',
    '.bt-eq-badge{padding:2px 9px;border-radius:99px;background:var(--yel);color:var(--ink);font-size:12px;font-weight:900}',
    '.bt-can-eq{font-size:12px;color:#9effd1}.bt-lock-badge{font-size:12px;color:#9da8d4}',
    '.bt-title-card-name{font-size:17px;color:#fff}.bt-title-card-cond{font-size:13px;color:#b8c7ff}',

    /* アニメーション */
    '.bt-pulse-btn{animation:bt-pulse 1.8s ease-in-out infinite}',
    '@keyframes bt-fade{from{opacity:0}}@keyframes bt-in{from{opacity:0;transform:scale(.95)}}@keyframes bt-up{from{opacity:0;transform:translate(-50%,14px)}}@keyframes bt-stamp-pop{0%{transform:scale(2.1) rotate(-14deg);opacity:0}70%{transform:scale(.92) rotate(4deg);opacity:1}100%{transform:scale(1) rotate(0);opacity:1}}@keyframes bt-pulse{0%,100%{box-shadow:0 5px 0 var(--yel-d),0 0 0 0 rgba(255,210,31,.45)}50%{box-shadow:0 5px 0 var(--yel-d),0 0 0 10px rgba(255,210,31,0)}}@keyframes bt-boss-shimmer{0%,100%{transform:translateX(-75%)}50%{transform:translateX(75%)}}@keyframes bt-badge-glow{0%,100%{box-shadow:0 4px 14px rgba(255,215,0,.45)}50%{box-shadow:0 4px 22px rgba(255,30,86,.8),0 0 14px rgba(255,215,0,.8)}}',

    /* レスポンシブ（縦向き・狭幅タブレット対応） */
    '@media (max-width:860px),(orientation:portrait){.bt-setup-grid{grid-template-columns:1fr}.bt-tower-main{grid-template-columns:1fr;grid-template-rows:minmax(180px,34%) 1fr}.bt-choice-3grid{grid-template-columns:1fr}.bt-clear-choices{grid-template-columns:1fr}.bt-login-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bt-stamp-card.is-day7{grid-column:span 2}.bt-mini-preview{grid-template-columns:repeat(5,minmax(0,1fr))}.bt-mode-tabs{grid-template-columns:1fr}.bt-panel{padding:18px}}',
    '.bt-root.is-calm *,.bt-root.is-calm{animation:none!important;transition-duration:.01ms!important}',
    '@media (prefers-reduced-motion:reduce){.bt-root *,.bt-root{animation:none!important;transition-duration:.01ms!important}}'
  ].join('\n');

  /* ============================================================
   * 8. 公開API
   * ============================================================ */
  BCB.TowerUI = {
    renderTowerScreen: renderTowerScreen,
    renderRewardScreen: renderRewardScreen,
    renderResultScreen: renderResultScreen,
    openDailyRankingModal: openDailyRankingModal
  };

  BCB.MissionUI = {
    openLoginBonusModal: openLoginBonusModal,
    openMissionModal: openMissionModal,
    openTitleModal: openTitleModal
  };
  if (typeof document !== 'undefined' && document.head) {
    injectStyle();
  }
})(window.BCB);
