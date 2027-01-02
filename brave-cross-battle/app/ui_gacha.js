/*
 * ブレイブ・クロス・バトル v3.0 : ガチャ＆ラッキー5まいシャッフル画面
 * 公開先: window.BCB.GachaUI
 *   renderGachaScreen(containerEl, onBack)
 *   renderLuckyShuffleScreen(containerEl, onBack)
 *   openProbabilityModal(bannerId, onClose)
 *   openShardExchangeModal(onChanged, onClose)
 *
 * 連携先:
 *   BCB.Data / BCB.Save / BCB.Gacha / BCB.Meta / BCB.UI.renderCardElement
 *   GameAudio.playBgm / GameAudio.playSfx / GameAudio.setDramaMute / GameAudio.duckBgm
 *   BCB.VFX || GameVFX (playTenPullBurst / playLrBlackout / playTwoStageUpgrade / playPackTearSpark / playPackExplosion / clear)
 *
 * 通常の <script src> で読み込む（IIFE・ESモジュール不使用・file:// 対応）。
 * CSS クラス接頭辞はすべて bg- を使用（既存 bx- / bm- と非衝突）。SVG手描き不使用。
 */
window.BCB = window.BCB || {};
(function (BCB) {
  'use strict';

  /* ============================================================
   * 1. 定数・表示マスタ
   * ============================================================ */
  var RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS'];
  var RARITY_RANK = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 };
  var RARITY_META = {
    N:    { label: 'ノーマル',           short: 'N',    icon: '⚪', color: '#9fb0c7', bg: '#26324a' },
    R:    { label: 'レア',               short: 'R',    icon: '🔹', color: '#4da6ff', bg: '#133566' },
    SR:   { label: 'スーパーレア',       short: 'SR',   icon: '🟣', color: '#c07bff', bg: '#3b1c6b' },
    SSR:  { label: 'ダブルスーパーレア', short: 'SSR',  icon: '🌟', color: '#ffc83d', bg: '#5a3d06' },
    UR:   { label: 'ウルトラレア',       short: 'UR',   icon: '🌈', color: '#ff66cc', bg: '#5e144a' },
    LR:   { label: 'レジェンドレア',     short: 'LR',   icon: '👑', color: '#ff3868', bg: '#3b091a' },
    BOSS: { label: 'ボスレジェンド',     short: 'BOSS', icon: '👑', color: '#ff1e56', bg: '#2c0516' }
  };

  var ELEMENT_ORDER = ['fire', 'wind', 'thunder', 'water', 'light', 'dark'];
  var ELEMENT_FALLBACK = {
    fire:    { id: 'fire',    name: 'ほのお',   emoji: '🔥', color: '#ff4d2e', dark: '#54140a' },
    wind:    { id: 'wind',    name: 'かぜ',     emoji: '🍃', color: '#2ecc71', dark: '#0b4724' },
    thunder: { id: 'thunder', name: 'かみなり', emoji: '⚡', color: '#f5c400', dark: '#544100' },
    water:   { id: 'water',   name: 'みず',     emoji: '💧', color: '#1e90ff', dark: '#083263' },
    light:   { id: 'light',   name: 'ひかり',   emoji: '✨', color: '#ffe066', dark: '#544508' },
    dark:    { id: 'dark',    name: 'やみ',     emoji: '🌑', color: '#9b59b6', dark: '#301242' }
  };

  var TRIBE_ORDER = ['robo', 'dragon', 'knight', 'dino', 'ninja', 'space', 'beast', 'mage', 'phantom', 'fusion'];
  var TRIBE_FALLBACK = {
    robo:    { id: 'robo',    name: 'ロボ',           emoji: '🤖' },
    dragon:  { id: 'dragon',  name: 'ドラゴン',       emoji: '🐉' },
    knight:  { id: 'knight',  name: 'ナイト',         emoji: '🛡️' },
    dino:    { id: 'dino',    name: 'きょうりゅう',   emoji: '🦖' },
    ninja:   { id: 'ninja',   name: 'にんじゃ',       emoji: '🥷' },
    space:   { id: 'space',   name: 'うちゅうせんし', emoji: '🚀' },
    beast:   { id: 'beast',   name: 'けもの',         emoji: '🐺' },
    mage:    { id: 'mage',    name: 'まほうつかい',   emoji: '🧙' },
    phantom: { id: 'phantom', name: 'げんじゅう',     emoji: '👻' },
    fusion:  { id: 'fusion',  name: 'クロスごうたい', emoji: '🌈' }
  };

  var SHARD_UNLOCK_COST = { N: 30, R: 80, SR: 200, SSR: 500, UR: 1200, LR: 2500, BOSS: 2000 };
  var SHARD_LB_COST     = { N: 25, R: 60, SR: 150, SSR: 350, UR: 800,  LR: 1500, BOSS: 1200 };
  var MAX_KIRA = 5;
  var PITY_UR_MAX = 50;
  var PITY_UR_SOFT = 40;
  var PITY_LR_MAX = 80;
  var PITY_LR_SOFT = 65;
  var PITY_BOSS_MAX = 40;
  var PITY_BOSS_SOFT = 30;
  var HEART_REFILL_JEWEL = 50;
  var EXCHANGE_PAGE_SIZE = 24;

  var BANNER_THEMES = {
    banner_standard: {
      id: 'banner_standard',
      name: 'ブレイブ・オールスター',
      shortName: 'オールスター',
      badge: 'ぜん306まい とうじょう！',
      tagline: 'いろんな しゅぞくの カードが バランスよく でるよ！',
      accent: '#ffb81c',
      bg1: '#0c2352',
      bg2: '#1b3d7a',
      bg3: '#091533',
      packStyle: 'royal',
      packImage: 'assets/ui/pack_standard.jpg',
      heroCards: ['robo_03', 'dragon_03', 'knight_03']
    },
    banner_new_tribes: {
      id: 'banner_new_tribes',
      name: 'けもの・まほう・げんじゅう フェス！',
      shortName: 'しんしゅぞく',
      badge: 'しん3しゅぞく 2ばいアップ！',
      tagline: 'あたらしい なかま けもの・まほう・げんじゅう が でやすい！',
      accent: '#1ee39a',
      bg1: '#083a36',
      bg2: '#116354',
      bg3: '#071f24',
      packStyle: 'emerald',
      packImage: 'assets/ui/pack_fusion.jpg',
      heroCards: ['beast_03', 'mage_03', 'phantom_03', 'fusion_04']
    },
    banner_fusion_legend: {
      id: 'banner_fusion_legend',
      name: 'クロスごうたい・レジェンド まつり！',
      shortName: 'レジェンド まつり',
      badge: 'LR 1.0% / UR 3.5% おおアップ！',
      tagline: 'さいきょうの クロスごうたい＆レジェンドを ねらえ！',
      accent: '#ff3868',
      bg1: '#3b0a1f',
      bg2: '#6b122a',
      bg3: '#180612',
      packStyle: 'crimson',
      packImage: 'assets/ui/pack_fusion.jpg',
      heroCards: ['fusion_04', 'fusion_11', 'fusion_36', 'fusion_01', 'fusion_02']
    },
    banner_element_daily: {
      id: 'banner_element_daily',
      name: 'きょうの ぞくせい ピックアップ！',
      shortName: 'ひがわり ぞくせい',
      badge: 'まいにち ぞくせい チェンジ！',
      tagline: 'きょうの ぞくせいカードが 60%わくで どーんと でやすい！',
      accent: '#ff8a2b',
      bg1: '#331c0a',
      bg2: '#5c2f0c',
      bg3: '#1a0d05',
      packStyle: 'daily',
      packImage: 'assets/ui/pack_standard.jpg',
      heroCards: []
    },
    banner_boss_legend: {
      id: 'banner_boss_legend',
      name: '👑 ボス・レジェンド こうりん！',
      shortName: '👑 ボスこうりん',
      badge: 'ボス 10たい とうじょう！ 40かいで ボスかくてい！',
      tagline: 'さいきょうボス 10たいが ガチャで ゲットできる！ 40かいで かならず ボス！',
      accent: '#ffd04d',
      bg1: '#1a0514',
      bg2: '#660b25',
      bg3: '#09020a',
      packStyle: 'boss',
      packImage: 'assets/ui/boss_pack.jpg',
      includesBossCards: true,
      heroCards: ['boss_card_01', 'boss_card_03', 'boss_card_04', 'boss_card_05']
    }
  };

  var ASSET_BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + '../assets/' : 'assets/';
  })();

  /* ============================================================
   * 2. DOM ヘルパ＆各種アダプタ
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
      else el.setAttribute(k, v === true ? '' : v);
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

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function vibrate(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {} }
  function num(v, fallback) { var n = Number(v); return isFinite(n) ? n : (fallback || 0); }

  function resolveAssetPath(relPath) {
    if (!relPath) return '';
    if (/^(https?:|data:|blob:|\/|\.\.?\/)/.test(relPath)) return relPath;
    if (relPath.indexOf('assets/') === 0) return ASSET_BASE + relPath.slice(7);
    return ASSET_BASE.replace(/assets\/$/, '') + relPath;
  }

  function ready() { return !!(BCB.Data && BCB.Data.CARDS && BCB.Save); }
  function gachaReady() { return !!(ready() && BCB.Gacha); }
  function readState() { return BCB.Save.load(); }

  function isBossCard(card) {
    return !!(card && (card.category === 'boss' || card.rarity === 'BOSS'));
  }

  function allCards() {
    var base = (BCB.Data && Array.isArray(BCB.Data.CARDS)) ? BCB.Data.CARDS : [];
    var v3Boss = window.BCB_CARDS_V3_BOSS;
    var extra = v3Boss && (Array.isArray(v3Boss.BOSS_CARDS) ? v3Boss.BOSS_CARDS : v3Boss.CARDS);
    if (!Array.isArray(extra) || !extra.length) return base;
    var seen = {};
    var out = [];
    var i;
    for (i = 0; i < base.length; i++) {
      if (base[i] && base[i].id && !seen[base[i].id]) {
        seen[base[i].id] = true;
        out.push(base[i]);
      }
    }
    for (i = 0; i < extra.length; i++) {
      if (extra[i] && extra[i].id && !seen[extra[i].id]) {
        seen[extra[i].id] = true;
        out.push(extra[i]);
      }
    }
    return out;
  }

  function allBossCards() {
    return allCards().filter(isBossCard);
  }

  function cardById(id) {
    if (!id) return null;
    if (typeof id === 'object') return id;
    if (BCB.Data && BCB.Data.CARDS_BY_ID && BCB.Data.CARDS_BY_ID[id]) return BCB.Data.CARDS_BY_ID[id];
    var list = allCards();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function elementInfo(id) {
    var d = BCB.Data && BCB.Data.ELEMENTS && BCB.Data.ELEMENTS[id];
    var f = ELEMENT_FALLBACK[id] || ELEMENT_FALLBACK.light;
    return d ? { id: id, name: d.name || f.name, emoji: d.emoji || f.emoji, color: d.color || f.color, dark: f.dark } : f;
  }

  function tribeInfo(id) {
    var d = BCB.Data && BCB.Data.TRIBES && BCB.Data.TRIBES[id];
    var f = TRIBE_FALLBACK[id] || TRIBE_FALLBACK.fusion;
    return d ? { id: id, name: d.name || f.name, emoji: d.emoji || f.emoji } : f;
  }

  function isReduced() {
    var os = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var st = ready() ? readState() : null;
    return !!(os || (st && st.settings && st.settings.reduced_flash));
  }

  function getTickets(st) {
    var t = (st && st.tickets) || {};
    return {
      normal: num(t.normal, 0),
      ten: num(t.ten, 0),
      ssr: num(t.ssr, 0),
      ur: num(t.ur, 0)
    };
  }

  function getPity(st, rates) {
    var g = (st && st.gacha) || {};
    return {
      ur: rates && typeof rates.pityUr === 'number' ? rates.pityUr : num(g.pity_ur, 0),
      lr: rates && typeof rates.pityLr === 'number' ? rates.pityLr : num(g.pity_lr, 0),
      boss: rates && typeof rates.pityBoss === 'number' ? rates.pityBoss : num(g.pity_boss, 0)
    };
  }

  function getDailyElementFallback() {
    var now = new Date();
    var dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    return ELEMENT_ORDER[((dayNum % 6) + 6) % 6];
  }

  function getShardCost(mode, rarity) {
    var rates = BCB.Gacha && BCB.Gacha.SHARD_RATES;
    if (rates) {
      var tbl = mode === 'unlock' ? rates.unlock : rates.limit_break;
      if (tbl && typeof tbl[rarity] === 'number') return tbl[rarity];
    }
    var fb = mode === 'unlock' ? SHARD_UNLOCK_COST : SHARD_LB_COST;
    return fb[rarity] || 100;
  }

  function getPendingPacksSafe() {
    try {
      if (BCB.Save && typeof BCB.Save.getPendingPacks === 'function') {
        var list = BCB.Save.getPendingPacks();
        return Array.isArray(list) ? list : [];
      }
      var st = readState();
      return st && Array.isArray(st.pending_packs) ? st.pending_packs : [];
    } catch (e) {
      return [];
    }
  }

  function consumePendingPackSafe(packId) {
    var targetId = typeof packId === 'string' && packId.trim() ? packId.trim() : null;
    try {
      if (BCB.Save && typeof BCB.Save.consumePendingPack === 'function') {
        return targetId !== null ? BCB.Save.consumePendingPack(targetId) : BCB.Save.consumePendingPack();
      }
      var st = readState();
      if (st && Array.isArray(st.pending_packs) && st.pending_packs.length > 0) {
        var copy = st.pending_packs.slice();
        var idx = 0;
        if (targetId !== null) {
          idx = copy.findIndex(function (p) { return p && p.id === targetId; });
          if (idx < 0) return null;
        }
        var head = copy.splice(idx, 1)[0];
        BCB.Save.save(Object.assign({}, st, { pending_packs: copy }));
        return head;
      }
    } catch (e) {}
    return null;
  }

  function normalizeRewardPackConfigs(raw) {
    if (!raw) return [];
    var unwrapped = (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.pack && !Array.isArray(raw.packs))
      ? raw.pack
      : raw;
    var arr = Array.isArray(unwrapped) ? unwrapped : [unwrapped];
    var out = [];
    arr.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      if (Array.isArray(item.packs)) {
        item.packs.forEach(function (p) {
          if (!p || typeof p !== 'object') return;
          out.push(Object.assign({}, p, {
            player: p.player || item.player || item.side || 'p1',
            name: p.name || item.name,
            rotate: false
          }));
        });
      } else {
        out.push(Object.assign({}, item, { rotate: false }));
      }
    });
    return out;
  }

  function resolvePackImage(banner) {
    var id = banner && banner.id;
    if (banner && banner.packImage) return resolveAssetPath(banner.packImage);
    if (id === 'banner_boss_legend') return resolveAssetPath('assets/ui/boss_pack.jpg');
    if (id === 'banner_fusion_legend' || id === 'banner_fusion' || id === 'banner_new_tribes') {
      return resolveAssetPath('assets/ui/pack_fusion.jpg');
    }
    return resolveAssetPath('assets/ui/pack_standard.jpg');
  }

  function getBannersList() {
    var src = BCB.Gacha && (BCB.Gacha.BANNER_LIST || BCB.Gacha.BANNERS);
    var raw = [];
    if (Array.isArray(src)) {
      raw = src.slice();
    } else if (src && typeof src === 'object') {
      Object.keys(src).forEach(function (k) {
        var item = src[k];
        if (item && typeof item === 'object') {
          raw.push(Object.assign({ id: k }, item));
        }
      });
    }
    var order = [
      'banner_boss_legend',
      'banner_standard',
      'banner_new_tribes',
      'banner_fusion_legend',
      'banner_element_daily'
    ];
    if (!raw.length) {
      return order.map(function (id) { return Object.assign({}, BANNER_THEMES[id]); });
    }
    raw.sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });
    return raw.map(function (b) {
      var t = BANNER_THEMES[b.id] || BANNER_THEMES.banner_standard;
      var cleanName = (b.id === 'banner_fusion_legend') ? t.name : (b.id === 'banner_boss_legend' ? t.name : (b.name || t.name));
      return Object.assign({}, t, b, {
        id: b.id,
        name: cleanName,
        shortName: t.shortName || b.shortName || cleanName,
        badge: t.badge || b.badge,
        tagline: t.tagline || b.subtitle || b.description || '',
        packImage: b.packImage || t.packImage,
        includesBossCards: !!(b.includesBossCards || t.includesBossCards)
      });
    });
  }

  function getBannerRatesSafe(bannerId, st) {
    if (BCB.Gacha && typeof BCB.Gacha.getBannerRates === 'function') {
      try {
        var r = BCB.Gacha.getBannerRates(bannerId, st);
        if (r) return r;
      } catch (e) {}
    }
    var isBoss = bannerId === 'banner_boss_legend';
    var isLegend = bannerId === 'banner_fusion_legend';
    var g = (st && st.gacha) || {};
    return {
      bannerId: bannerId,
      includesBossCards: isBoss,
      N: isBoss ? 34.0 : (isLegend ? 37.0 : 38.0),
      R: isBoss ? 30.0 : 32.0,
      SR: isBoss ? 19.0 : 18.0,
      SSR: isBoss ? 10.0 : 8.5,
      UR: isBoss ? 4.0 : (isLegend ? 3.5 : 2.8),
      LR: isBoss ? 1.5 : (isLegend ? 1.0 : 0.7),
      BOSS: isBoss ? 1.5 : 0.0,
      pityUr: num(g.pity_ur, 0),
      pityLr: num(g.pity_lr, 0),
      pityBoss: num(g.pity_boss, 0),
      dailyElement: getDailyElementFallback()
    };
  }

  function formatPct(val, isRatio) {
    var v = num(val, 0);
    if (isRatio) v *= 100;
    return v.toFixed(1) + '%';
  }

  function detectRatioRates(rates) {
    var sum = num(rates.N, 0) + num(rates.R, 0) + num(rates.SR, 0) + num(rates.SSR, 0) +
      num(rates.UR, 0) + num(rates.LR, 0) + num(rates.BOSS, 0);
    return sum > 0 && sum <= 1.5;
  }

  /* ---------- Audio & VFX 安全連携（setDramaMute 専用バス方式） ---------- */
  var dramaMuteActive = false;

  function setDramaMuteSafe(active) {
    var A = window.GameAudio;
    if (!A) { dramaMuteActive = false; return; }
    if (active) {
      dramaMuteActive = true;
      if (typeof A.setDramaMute === 'function') {
        try { A.setDramaMute(true, 0.015, { autoReleaseSec: 4.5 }); } catch (e) {}
      } else if (typeof A.duckBgm === 'function') {
        try { A.duckBgm(0.10, 3.2); } catch (e) {}
      }
    } else {
      if (!dramaMuteActive) {
        if (typeof A.setDramaMute === 'function') {
          try { A.setDramaMute(false, 0.25); } catch (e) {}
        }
        return;
      }
      dramaMuteActive = false;
      if (typeof A.setDramaMute === 'function') {
        try { A.setDramaMute(false, 0.25); } catch (e) {}
      } else if (typeof A.duckBgm === 'function') {
        try { A.duckBgm(1.0, 0.25); } catch (e) {}
      }
    }
  }

  function sfx(name, opts) {
    var A = window.GameAudio;
    if (!A || typeof A.playSfx !== 'function') return;
    var has = !Array.isArray(A.sfxNames) || A.sfxNames.indexOf(name) >= 0;
    if (has) {
      try { A.playSfx(name, opts); } catch (e) {}
      return;
    }
    var fb = {
      gacha_roll: 'pack_rip',
      gacha_upgrade: 'thunder',
      lr_blackout: 'rarity_ur',
      boss_first_get: 'rarity_ur',
      boss_summon: 'boss_roar',
      shuffle_spin: 'tap',
      kira_up: 'rarity_sr',
      ui_cancel: 'tap'
    }[name];
    if (fb) {
      try { A.playSfx(fb, opts); } catch (e) {}
    }
  }

  function playBgmPack() {
    var A = window.GameAudio;
    if (A && typeof A.playBgm === 'function') {
      try { A.playBgm('pack'); } catch (e) {}
    }
  }

  function getVfx() {
    return (BCB && BCB.VFX) || window.GameVFX || null;
  }

  function vfxCall(method) {
    var V = getVfx();
    if (!V || typeof V[method] !== 'function') return false;
    var cv = document.getElementById('vfx-canvas');
    if (cv && cv.width === 300 && cv.height === 150) return false;
    try {
      var args = Array.prototype.slice.call(arguments, 1);
      V[method].apply(V, args);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- 先行画像プリロード（めくる瞬間の白抜け0ms化） ---------- */
  function preloadImageUrls(urls) {
    var seen = {};
    var promises = [];
    for (var i = 0; i < urls.length; i++) {
      var u = urls[i];
      if (!u || seen[u]) continue;
      seen[u] = true;
      promises.push((function (src) {
        return new Promise(function (resolve) {
          var img = new Image();
          img.decoding = 'async';
          var done = false;
          function fin() { if (!done) { done = true; resolve(); } }
          img.onload = function () {
            if (typeof img.decode === 'function') {
              img.decode().then(fin, fin);
            } else {
              fin();
            }
          };
          img.onerror = fin;
          img.src = src;
          setTimeout(fin, 1800);
        });
      })(u));
    }
    return Promise.all(promises);
  }

  /* ---------- カード描画（BCB.UI.renderCardElement 優先＆BOSS対応） ---------- */
  function cardImageSrc(card) {
    if (!card) return ASSET_BASE + 'ui/card_back.jpg';
    var baseImg = (card.artVariant && card.artVariant.baseImage) || card.image;
    if (baseImg) return resolveAssetPath(baseImg);
    return ASSET_BASE + 'cards/' + card.id + '.jpg';
  }

  function applyArtVariantToImg(card, img) {
    var av = card && card.artVariant;
    var filters = [];
    var transforms = [];
    if (av && typeof av === 'object') {
      if (typeof av.hueRotate === 'number' && av.hueRotate !== 0) filters.push('hue-rotate(' + av.hueRotate + 'deg)');
      if (typeof av.saturate === 'number' && av.saturate !== 1) filters.push('saturate(' + av.saturate + ')');
      if (typeof av.brightness === 'number' && av.brightness !== 1) filters.push('brightness(' + av.brightness + ')');
      if (typeof av.contrast === 'number' && av.contrast !== 1) filters.push('contrast(' + av.contrast + ')');
      if (av.flipX) transforms.push('scaleX(-1)');
      if (typeof av.zoom === 'number' && av.zoom !== 1) transforms.push('scale(' + av.zoom + ')');
      if (Array.isArray(av.focus) && av.focus.length >= 2) {
        var pos = av.focus[0] + '% ' + av.focus[1] + '%';
        img.style.objectPosition = pos;
        img.style.transformOrigin = pos;
      }
    } else if (card && card.bossFocus) {
      if (card.bossFocus.pos) {
        img.style.objectPosition = card.bossFocus.pos;
        img.style.transformOrigin = card.bossFocus.pos;
      }
      if (typeof card.bossFocus.zoom === 'number' && card.bossFocus.zoom !== 1) {
        transforms.push('scale(' + card.bossFocus.zoom + ')');
      }
    }
    if (filters.length) img.style.filter = filters.join(' ');
    if (transforms.length) img.style.transform = transforms.join(' ');
  }

  function fallbackCardNode(card, opts) {
    var o = opts || {};
    var el = elementInfo(card.element);
    var tr = tribeInfo(card.tribe);
    var isFus = card.category === 'fusion' || card.tribe === 'fusion';
    var img = h('img', { class: 'bg-fb-art', alt: card.name || '', draggable: 'false', decoding: 'async' });
    applyArtVariantToImg(card, img);
    img.addEventListener('error', function () { img.style.display = 'none'; });
    img.src = cardImageSrc(card);
    return h('div', { class: 'bg-fb-card' + (o.locked ? ' is-locked' : ''), 'data-rarity': card.rarity || 'R' },
      h('div', { class: 'bg-fb-ph', style: 'background:' + el.color, 'aria-hidden': 'true', text: tr.emoji }),
      img,
      h('span', { class: 'bg-fb-cost', text: isFus ? (card.fusion_cost || 4) : (card.cost || 1) }),
      h('span', { class: 'bg-fb-elem', style: 'background:' + el.color, text: el.emoji }),
      h('div', { class: 'bg-fb-foot' },
        h('span', { class: 'bg-fb-rar', text: card.rarity === 'BOSS' ? '👑 BOSS' : (card.rarity || 'R') }),
        h('span', { class: 'bg-fb-pow', text: card.power || 0 }),
        h('span', { class: 'bg-fb-name', text: card.name || '' })));
  }

  function renderCard(cardOrId, opts) {
    var c = cardById(cardOrId);
    var o = Object.assign({ size: 'fill' }, opts || {});
    if (!c) {
      return h('div', { class: 'bg-cardbox is-back' },
        h('img', { class: 'bg-back-img', src: ASSET_BASE + 'ui/card_back.jpg', alt: 'うらむきの カード', draggable: 'false' }));
    }
    var st = ready() ? readState() : null;
    var rec = st && st.collection && st.collection[c.id];
    var kira = o.kira || (rec && rec.kira_level) || 1;
    var node = null;
    if (BCB.UI && typeof BCB.UI.renderCardElement === 'function') {
      try {
        node = BCB.UI.renderCardElement(c, Object.assign({}, o, { kira: kira }));
      } catch (e) { node = null; }
    }
    if (!(node instanceof Element)) {
      node = fallbackCardNode(c, o);
    }
    return h('div', {
      class: 'bg-cardbox' + (o.locked ? ' is-locked' : '') + (isBossCard(c) ? ' is-boss-card' : ''),
      'data-rarity': c.rarity || 'R',
      'data-kira': String(kira)
    }, node);
  }

  /* 交換所リスト専用：超軽量カードサムネ（1画像＋loading="lazy"＋contain、初期DOM数激減） */
  function renderExchangeThumb(card, kira) {
    var el = elementInfo(card.element);
    var isFus = card.category === 'fusion' || card.tribe === 'fusion';
    var boss = isBossCard(card);
    var img = document.createElement('img');
    img.className = 'bg-ex-img';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    img.alt = card.name || '';
    applyArtVariantToImg(card, img);
    img.addEventListener('error', function () { img.style.display = 'none'; });
    img.src = cardImageSrc(card);

    return h('div', {
      class: 'bg-ex-thumb' + (boss ? ' is-boss' : ''),
      'data-rarity': card.rarity || 'R',
      style: '--ex-el:' + el.color + ';--ex-dk:' + el.dark
    },
      img,
      h('span', { class: 'bg-ex-cost', text: String(isFus ? (card.fusion_cost || 4) : (card.cost || 1)) }),
      kira >= 2 ? h('span', { class: 'bg-ex-ktag', text: kira >= MAX_KIRA ? '👑Lv5' : ('★' + kira) }) : null,
      h('div', { class: 'bg-ex-foot' },
        h('span', { class: 'bg-ex-rar', text: boss ? '👑BOSS' : (card.rarity || 'R') }),
        h('span', { class: 'bg-ex-pow', text: String(card.power || 0) })));
  }

  function kiraStarsText(lv, isBoss) {
    var n = clamp(num(lv, 1), 1, MAX_KIRA);
    if (n >= MAX_KIRA) return '👑 さいだい！';
    var s = '';
    for (var i = 0; i < MAX_KIRA; i++) s += i < n ? '★' : '☆';
    return (isBoss ? 'かくせい ' : 'キラ ') + s;
  }

  function applySaveIfNeeded(beforeSnapshot, updates) {
    if (!updates || typeof updates !== 'object') return;
    var now = readState();
    var clean = {};
    var k;
    for (k in updates) {
      if (Object.prototype.hasOwnProperty.call(updates, k) && k !== 'collectionDiff') {
        clean[k] = updates[k];
      }
    }
    var alreadySaved = false;
    if (beforeSnapshot) {
      if (typeof clean.cross_jewels === 'number' && now.cross_jewels === clean.cross_jewels && beforeSnapshot.cross_jewels !== clean.cross_jewels) alreadySaved = true;
      if (typeof clean.cross_shards === 'number' && now.cross_shards === clean.cross_shards && beforeSnapshot.cross_shards !== clean.cross_shards) alreadySaved = true;
      if (clean.gacha && now.gacha && now.gacha.total_pulls === clean.gacha.total_pulls && beforeSnapshot.total_pulls !== clean.gacha.total_pulls) alreadySaved = true;
      if (clean.lucky_shuffle && now.lucky_shuffle &&
        typeof beforeSnapshot.shuffle_plays === 'number' &&
        now.lucky_shuffle.total_plays === clean.lucky_shuffle.total_plays &&
        beforeSnapshot.shuffle_plays !== clean.lucky_shuffle.total_plays) alreadySaved = true;
    }
    if (!alreadySaved) {
      BCB.Save.save(Object.assign({}, now, clean));
    }
  }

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
    var root = h('div', { class: 'bg-root ' + cls + (isReduced() ? ' is-calm' : '') });
    guardClicks(root);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    container.appendChild(root);
    return root;
  }

  function btn(label, cls, onclick, icon) {
    return h('button', { class: 'bg-btn ' + (cls || ''), onclick: onclick },
      icon ? h('span', { class: 'bg-ico', 'aria-hidden': 'true', text: icon }) : null,
      h('span', { class: 'bg-btn-label', text: label }));
  }

  function showToast(root, text, kind) {
    var host = root || document.body;
    var old = host.querySelector('.bg-toast');
    if (old) old.remove();
    var el = h('div', { class: 'bg-toast ' + (kind ? 'is-' + kind : ''), role: 'status' }, text);
    host.appendChild(el);
    setTimeout(function () { if (el.isConnected) el.remove(); }, 2800);
  }

  function openModal(opts) {
    injectStyle();
    var before = document.activeElement;
    var closed = false;
    var panel = h('div', {
      class: 'bg-modal-panel ' + (opts.cls || ''),
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': opts.label || 'おしらせ',
      tabindex: '-1'
    });
    var back = h('div', { class: 'bg-root bg-modal-back' + (isReduced() ? ' is-calm' : '') }, panel);
    guardClicks(back);

    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      if (before && before.isConnected && before.focus) {
        try { before.focus({ preventScroll: true }); } catch (e) {}
      }
      if (typeof opts.onClose === 'function') opts.onClose(result);
    }

    function onKey(e) {
      var layers = document.querySelectorAll('.bg-modal-back');
      if (layers[layers.length - 1] !== back) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }

    var downOnBack = false;
    back.addEventListener('pointerdown', function (e) { downOnBack = (e.target === back); });
    back.addEventListener('click', function (e) { if (e.target === back && downOnBack && !opts.noBackdropClose) close(); });
    back.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);

    if (!opts.noCloseBtn) {
      panel.appendChild(h('button', {
        class: 'bg-modal-close',
        'data-modal-close': '1',
        'aria-label': 'とじる',
        onclick: function () { sfx('tap'); close(); },
        text: '✕'
      }));
    }
    opts.build(panel, close);
    try { panel.focus({ preventScroll: true }); } catch (e) {}
    return { close: close, panel: panel };
  }

  /* ---------- 3Dチルト＆ホロ鑑賞 ---------- */
  function attachTilt(host, body, maxDeg) {
    var max = maxDeg || 16, calm = isReduced();
    var pid = null, tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0, last = 0, t = 0, seen = false, raf = 0;
    function updatePoint(e) {
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    }
    host.addEventListener('pointerdown', function (e) {
      if (pid !== null) return;
      pid = e.pointerId;
      try { host.setPointerCapture(pid); } catch (err) {}
      updatePoint(e);
    });
    host.addEventListener('pointermove', function (e) { if (e.pointerId === pid) updatePoint(e); });
    function end(e) { if (e.pointerId === pid) { pid = null; vx = 0; vy = 0; t = 0; } }
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    function frame(now) {
      if (host.isConnected) seen = true;
      else if (seen) return;
      var dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016);
      last = now; t += dt;
      if (pid !== null) {
        var k = 1 - Math.exp(-16 * dt);
        x += (tx - x) * k; y += (ty - y) * k;
      } else {
        var idle = calm ? 0 : Math.min(1, t / 1.4);
        var gx = Math.sin(now / 860) * 0.32 * idle, gy = Math.cos(now / 1180) * 0.20 * idle;
        vx += ((gx - x) * 210 - vx * 15) * dt;
        vy += ((gy - y) * 210 - vy * 15) * dt;
        x += vx * dt; y += vy * dt;
      }
      var s = body.style;
      s.setProperty('--rx', (-y * max).toFixed(2) + 'deg');
      s.setProperty('--ry', (x * max).toFixed(2) + 'deg');
      s.setProperty('--nx', x.toFixed(3));
      s.setProperty('--ny', y.toFixed(3));
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function () { if (raf) cancelAnimationFrame(raf); };
  }

  function makeTiltCard(card, kira) {
    var rarity = (card && card.rarity) || 'R';
    var body = h('div', { class: 'bg-tilt', 'data-rarity': rarity, 'data-kira': String(kira || 1) },
      renderCard(card, { size: 'fill', kira: kira || 1 }),
      h('div', { class: 'bg-holo-clip', 'aria-hidden': 'true' },
        h('div', { class: 'bg-holo' }),
        h('div', { class: 'bg-glare' })));
    var host = h('div', { class: 'bg-tilt-host' }, body);
    attachTilt(host, body, 16);
    return host;
  }

  function openCardPreviewModal(card, kira) {
    if (!card) return;
    var el = elementInfo(card.element);
    var tr = tribeInfo(card.tribe);
    var rm = RARITY_META[card.rarity] || RARITY_META.R;
    var sk = card.skill || {};
    var isFus = card.category === 'fusion' || card.tribe === 'fusion';
    var boss = isBossCard(card);
    openModal({
      label: card.name,
      cls: 'is-card-preview' + (boss ? ' is-boss-preview' : ''),
      build: function (panel) {
        append(panel, [
          h('div', { class: 'bg-prev-left' },
            makeTiltCard(card, kira || 1),
            h('p', { class: 'bg-prev-tip', text: '👆 ゆびで なぞると キラキラ ひかるよ！' })),
          h('div', { class: 'bg-prev-right' },
            h('h2', { text: (boss ? '👑 ' : '') + card.name }),
            h('div', { class: 'bg-chips' },
              h('span', { class: 'bg-chip', style: '--c:' + rm.color, text: rm.icon + ' ' + card.rarity }),
              h('span', { class: 'bg-chip', style: '--c:' + el.color, text: el.emoji + ' ' + el.name }),
              h('span', { class: 'bg-chip', text: tr.emoji + ' ' + tr.name }),
              h('span', { class: 'bg-chip', style: '--c:#ffd21f', text: kiraStarsText(kira || 1, boss) })),
            h('div', { class: 'bg-stat-row' },
              h('div', { class: 'bg-stat-box' }, h('small', { text: 'パワー' }), h('b', { text: String(card.power) })),
              h('div', { class: 'bg-stat-box' }, h('small', { text: isFus ? 'ごうたい たま' : 'パワー たま' }), h('b', { text: '🔵 ' + (isFus ? (card.fusion_cost || 4) : (card.cost || 1)) }))),
            sk.name ? h('div', { class: 'bg-skill-box' },
              h('small', { text: 'スキル' }),
              h('b', { text: (sk.emoji ? sk.emoji + ' ' : '') + sk.name }),
              h('p', { text: sk.short_text || sk.description || '' })) : null,
            (card.boss_cry || card.flavor_text) ? h('blockquote', { class: 'bg-flavor', text: '「' + (card.boss_cry || card.flavor_text) + '」' }) : null)
        ]);
      }
    });
  }

  /* ============================================================
   * 3. 確率表モーダル（子ども向け1行サマリ＋おうちの人へ折りたたみ）
   * ============================================================ */
  function openProbabilityModal(bannerId, onClose) {
    if (!ready()) return;
    var st = readState();
    var banners = getBannersList();
    var banner = banners[0];
    for (var i = 0; i < banners.length; i++) {
      if (banners[i].id === bannerId) { banner = banners[i]; break; }
    }
    var isBossBanner = !!(banner.includesBossCards || banner.id === 'banner_boss_legend');
    var rates = getBannerRatesSafe(banner.id, st);
    var isRatio = detectRatioRates(rates);
    var pity = getPity(st, rates);
    var dailyEl = elementInfo(rates.dailyElement || getDailyElementFallback());

    var tenSlotRates = isBossBanner
      ? { N: 0, R: 0, SR: 52.0, SSR: 26.0, UR: 12.0, LR: 4.0, BOSS: 6.0 }
      : { N: 0, R: 0, SR: 60.0, SSR: 26.0, UR: 11.0, LR: 3.0, BOSS: 0.0 };
    var urPityRates   = { N: 0, R: 0, SR: 0, SSR: 0, UR: 85.0, LR: 15.0, BOSS: 0.0 };
    var lrPityRates   = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0,    LR: 100.0, BOSS: 0.0 };
    var bossPityRates = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0,    LR: 0,    BOSS: 100.0 };

    return openModal({
      label: 'ガチャの かくりつひょう',
      cls: 'is-rates',
      onClose: onClose,
      build: function (panel) {
        var kidSummary = isBossBanner
          ? '👑 40かい ひくと かならず ボス 1たい ゲット！ 10れん なら SRいじょう 1まい かくてい（ボスも 6%！）'
          : '🌟 10れん なら SRいじょう 1まい かくてい！ 50かいで かならず UR、80かいで かならず LR が でるよ！';

        var puNote = '';
        if (isBossBanner) {
          puNote = '👑 ボス・レジェンド 10たい ぜんいん とうじょう！ 30かいから かくりつUP、40かいで かならず ボス！（もっていない ボスが 80% でやすいよ）';
        } else if (banner.id === 'banner_new_tribes') {
          puNote = '🐺 けもの・🧙 まほうつかい・👻 げんじゅう＆かんれん ごうたいが 2ばい でやすいよ！';
        } else if (banner.id === 'banner_fusion_legend') {
          puNote = '🌈 クロスごうたい 36まい＆👑 ぜんLR 15まい！ LR 1.0%・UR 3.5% に おおアップ！';
        } else if (banner.id === 'banner_element_daily') {
          puNote = 'きょうの ピックアップ：' + dailyEl.emoji + ' ' + dailyEl.name + ' ぞくせい（おなじ レアの 60%わく）！';
        } else {
          puNote = 'ぜん306まいが まんべんなく でる スタンダードな ガチャだよ！';
        }

        var rowOrder = isBossBanner ? ['BOSS', 'LR', 'UR', 'SSR', 'SR', 'R', 'N'] : ['LR', 'UR', 'SSR', 'SR', 'R', 'N'];
        var tbody = h('tbody');
        rowOrder.forEach(function (r) {
          var rm = RARITY_META[r];
          var cells = [
            h('td', { class: 'bg-rt-rar' },
              h('span', { class: 'bg-rt-pill', style: 'background:' + rm.bg + ';border-color:' + rm.color + ';color:#fff', text: rm.icon + ' ' + r })),
            h('td', { class: 'bg-rt-num', text: formatPct(rates[r], isRatio) }),
            h('td', { class: 'bg-rt-num', text: formatPct(tenSlotRates[r], false) })
          ];
          if (isBossBanner) {
            cells.push(h('td', { class: 'bg-rt-num', text: formatPct(bossPityRates[r], false) }));
          }
          cells.push(h('td', { class: 'bg-rt-num', text: formatPct(urPityRates[r], false) }));
          cells.push(h('td', { class: 'bg-rt-num', text: formatPct(lrPityRates[r], false) }));
          tbody.appendChild(h('tr', { 'data-rarity': r }, cells));
        });

        var headCells = [
          h('th', { text: 'レア' }),
          h('th', { text: 'ふつう' }),
          h('th', { text: '10れん 10まいめ' })
        ];
        if (isBossBanner) headCells.push(h('th', { text: '40かい ボス' }));
        headCells.push(h('th', { text: '50かい UR' }));
        headCells.push(h('th', { text: '80かい LR' }));

        var detailsBody = h('div', { class: 'bg-rate-details-body' },
          h('div', { class: 'bg-table-wrap' },
            h('table', { class: 'bg-rate-table' },
              h('thead', null, h('tr', null, headCells)),
              tbody)),
          h('div', { class: 'bg-rate-rules' },
            isBossBanner ? h('div', { class: 'bg-rule-card is-boss-rule' },
              h('b', { text: '👑 40かいで かならず ボス（いま ' + pity.boss + ' / 40）' }),
              h('p', { text: '30かい いこうは 1かいごとに ボスの かくりつが +2.0% ずつ アップ！ 40かいめで かならず ボス 1たい ゲット（もっていない ボス 80%ゆうせん）。' })) : null,
            h('div', { class: 'bg-rule-card' },
              h('b', { text: '🌈 50かいで かならず URいじょう（いま ' + pity.ur + ' / 50）' }),
              h('p', { text: '40かい いこうは 1かいごとに UR・LR の かくりつが どんどん アップ！ 50かいめで URいじょう かくてい（もっていない カード 75%ゆうせん）。' })),
            h('div', { class: 'bg-rule-card' },
              h('b', { text: '👑 80かいで かならず LR（いま ' + pity.lr + ' / 80）' }),
              h('p', { text: '65かい いこうは 1かいごとに LR の かくりつが どんどん アップ！ 80かいめで さいきょう LR が かくてい（ぜんガチャ きょうつう）。' })),
            h('div', { class: 'bg-rule-card' },
              h('b', { text: '🎫 ぜったいチケットの かくりつ' }),
              h('p', { text: 'SSRかくていチケ：SSR 75% / UR 20% / LR 5%　｜　URかくていチケ：UR 85% / LR 15%' }))));

        var detailsEl = h('details', { class: 'bg-rate-details' },
          h('summary', { class: 'bg-rate-summary', text: '👪 おうちの ひとへ（くわしい かくりつ・ルールを ひらく）' }),
          detailsBody);

        append(panel, [
          h('h2', { text: '📊 かくりつひょう' }),
          h('div', { class: 'bg-rate-banner-name', text: banner.name }),
          h('div', { class: 'bg-rate-kid-hero', text: kidSummary }),
          h('p', { class: 'bg-rate-note', text: puNote }),
          detailsEl
        ]);
      }
    });
  }

  /* ============================================================
   * 4. クロスのかけら交換所モーダル（軽量サムネ＋24件ページング＋BOSS最優先）
   * ============================================================ */
  function openShardExchangeModal(onChanged, onClose) {
    if (!ready()) return;
    var mode = 'unlock'; // 'unlock' | 'limit_break'
    var tribeFilter = 'all';
    var rarityFilter = 'all';
    var shownLimit = EXCHANGE_PAGE_SIZE;
    var busy = false;

    return openModal({
      label: 'クロスのかけら こうかんじょ',
      cls: 'is-exchange',
      onClose: onClose,
      build: function (panel) {
        var shardsBadge = h('div', { class: 'bg-res-pill is-shard' });
        var modeTabs = h('div', { class: 'bg-seg-tabs', role: 'tablist' });
        var filterRow = h('div', { class: 'bg-filter-row' });
        var countLine = h('div', { class: 'bg-ex-count' });
        var gridWrap = h('div', { class: 'bg-ex-grid-wrap' });

        function renderHeader() {
          var st = readState();
          shardsBadge.textContent = '✨ かけら ' + num(st.cross_shards, 0);
        }

        function renderModeTabs() {
          modeTabs.innerHTML = '';
          [
            { id: 'unlock', label: '🆕 もっていない カードを ゲット' },
            { id: 'limit_break', label: '⭐ もっている カードを パワーアップ' }
          ].forEach(function (t) {
            modeTabs.appendChild(h('button', {
              class: 'bg-seg-tab' + (mode === t.id ? ' is-on' : ''),
              role: 'tab',
              'aria-selected': String(mode === t.id),
              onclick: function () {
                if (mode === t.id) return;
                mode = t.id;
                shownLimit = EXCHANGE_PAGE_SIZE;
                sfx('tap');
                renderModeTabs();
                renderGrid(true);
              },
              text: t.label
            }));
          });
        }

        function renderFilters() {
          filterRow.innerHTML = '';
          var rareBar = h('div', { class: 'bg-chip-scroll' });
          ['all', 'BOSS', 'LR', 'UR', 'SSR', 'SR', 'R', 'N'].forEach(function (r) {
            var lbl = r === 'all' ? 'ぜんレア' : (r === 'BOSS' ? '👑 ボス' : (RARITY_META[r].icon + ' ' + r));
            rareBar.appendChild(h('button', {
              class: 'bg-fchip' + (r === 'BOSS' ? ' is-boss-chip' : '') + (rarityFilter === r ? ' is-on' : ''),
              onclick: function () {
                rarityFilter = r;
                shownLimit = EXCHANGE_PAGE_SIZE;
                sfx('tap');
                renderFilters();
                renderGrid(true);
              },
              text: lbl
            }));
          });

          var tribeBar = h('div', { class: 'bg-chip-scroll' });
          ['all'].concat(TRIBE_ORDER).forEach(function (tr) {
            var lbl = tr === 'all' ? 'ぜんしゅぞく' : (tribeInfo(tr).emoji + ' ' + tribeInfo(tr).name);
            tribeBar.appendChild(h('button', {
              class: 'bg-fchip' + (tribeFilter === tr ? ' is-on' : ''),
              onclick: function () {
                tribeFilter = tr;
                shownLimit = EXCHANGE_PAGE_SIZE;
                sfx('tap');
                renderFilters();
                renderGrid(true);
              },
              text: lbl
            }));
          });

          append(filterRow, [
            h('div', { class: 'bg-scroll-wrap' }, rareBar),
            h('div', { class: 'bg-scroll-wrap' }, tribeBar)
          ]);
        }

        function confirmAndExchange(card, cost) {
          if (busy) return;
          var st = readState();
          var shards = num(st.cross_shards, 0);
          var boss = isBossCard(card);
          if (shards < cost) {
            sfx('ui_cancel');
            showToast(panel, 'かけらが あと ' + (cost - shards) + ' たりないよ！', 'warn');
            return;
          }
          var rec = (st.collection && st.collection[card.id]) || {};
          var curLv = num(rec.kira_level, 1);
          var msg = mode === 'unlock'
            ? '✨ かけら ' + cost + ' で 「' + card.name + '」 を ゲットする？'
            : '✨ かけら ' + cost + ' で 「' + card.name + '」 を ' + (boss ? 'かくせい' : 'キラ') + 'Lv' + curLv + ' → Lv' + (curLv + 1) + ' に パワーアップ する？';

          openModal({
            label: 'こうかん かくにん',
            cls: 'is-confirm',
            build: function (cPanel, cClose) {
              var execBtn = btn('こうかん する！', 'is-gold is-big', function () {
                if (busy) return;
                busy = true;
                execBtn.disabled = true;
                var latest = readState();
                var snap = { cross_shards: num(latest.cross_shards, 0) };
                var res = null;
                if (BCB.Gacha && typeof BCB.Gacha.exchangeShards === 'function') {
                  try {
                    res = BCB.Gacha.exchangeShards({ cardId: card.id, mode: mode, save: latest });
                  } catch (e) {
                    res = { ok: false, reason: 'error' };
                  }
                } else {
                  if (num(latest.cross_shards, 0) >= cost) {
                    var nextCol = Object.assign({}, latest.collection);
                    if (mode === 'unlock') {
                      nextCol[card.id] = { owned: true, kira_level: 1, count: 1 };
                    } else {
                      var r0 = nextCol[card.id] || { owned: true, kira_level: 1, count: 1 };
                      nextCol[card.id] = Object.assign({}, r0, {
                        kira_level: Math.min(MAX_KIRA, num(r0.kira_level, 1) + 1),
                        count: num(r0.count, 1) + 1
                      });
                    }
                    res = {
                      ok: true,
                      cost: cost,
                      newKiraLevel: nextCol[card.id].kira_level,
                      shardsLeft: num(latest.cross_shards, 0) - cost,
                      updates: { cross_shards: num(latest.cross_shards, 0) - cost, collection: nextCol }
                    };
                  } else {
                    res = { ok: false, reason: 'not_enough_shards' };
                  }
                }
                if (res && res.ok) {
                  applySaveIfNeeded(snap, res.updates);
                  if (boss && mode === 'unlock') {
                    sfx('boss_first_get');
                    vfxCall('playBossGetCelebration', card.name, card.element, { calm: isReduced() });
                  } else if (mode === 'limit_break') {
                    sfx('kira_up', { level: res.newKiraLevel || (curLv + 1) });
                  } else {
                    sfx(card.rarity === 'LR' || card.rarity === 'UR' || boss ? 'rarity_ur' : 'rarity_ssr');
                  }
                  vibrate([20, 30, 40]);
                  cClose();
                  renderHeader();
                  renderGrid(false);
                  if (typeof onChanged === 'function') onChanged();
                  showToast(panel, mode === 'unlock'
                    ? (boss ? '👑 ボス「' + card.name + '」を ゲットしたよ！！' : '🎉 ' + card.name + ' を ゲットしたよ！')
                    : '⭐ ' + card.name + ' が ' + (boss ? 'かくせい' : 'キラ') + 'Lv' + (res.newKiraLevel || (curLv + 1)) + ' に パワーアップ！', 'ok');
                } else {
                  sfx('ui_cancel');
                  cClose();
                  showToast(panel, (res && res.message) || 'こうかん できなかったよ。 かけらを かくにん してね。', 'warn');
                }
                busy = false;
              }, '✨');

              var cancelBtn = btn('やめる', 'is-sub', function () { sfx('tap'); cClose(); });
              cancelBtn.setAttribute('data-modal-close', '1');
              append(cPanel, [
                h('h2', { text: 'かけら こうかん' }),
                h('div', { class: 'bg-confirm-card' }, renderCard(card, { size: 'fill', kira: mode === 'unlock' ? 1 : curLv })),
                h('p', { class: 'bg-confirm-msg', text: msg }),
                h('div', { class: 'bg-row' },
                  execBtn,
                  cancelBtn)
              ]);
            }
          });
        }

        function buildExchangeItem(c, st, shards) {
          var rec = (st.collection && st.collection[c.id]) || {};
          var curLv = num(rec.kira_level, 1);
          var boss = isBossCard(c);
          var isMax = mode === 'limit_break' && curLv >= MAX_KIRA;
          var cost = getShardCost(mode, c.rarity);
          var canAfford = !isMax && shards >= cost;

          return h('div', {
            class: 'bg-ex-item' + (boss ? ' is-boss-item' : '') + (isMax ? ' is-max' : '') + (canAfford ? ' is-ready' : '')
          },
            h('button', {
              class: 'bg-ex-cardbtn',
              'aria-label': c.name + ' の しょうさいを みる',
              onclick: function () { sfx('tap'); openCardPreviewModal(c, mode === 'unlock' ? 1 : curLv); }
            }, renderExchangeThumb(c, mode === 'unlock' ? 1 : curLv)),
            h('div', { class: 'bg-ex-name', text: c.name }),
            mode === 'limit_break'
              ? h('div', { class: 'bg-ex-lv', text: kiraStarsText(curLv, boss) })
              : null,
            h('button', {
              class: 'bg-btn is-ex ' + (isMax ? 'is-maxed' : canAfford ? (boss ? 'is-boss-ex' : 'is-gold') : 'is-dim'),
              disabled: isMax,
              onclick: function () { sfx('tap'); confirmAndExchange(c, cost); }
            }, isMax ? '👑 さいだい！' : ('✨ ' + cost + (mode === 'unlock' ? ' ゲット' : ' パワーアップ！'))));
        }

        function renderGrid(resetScroll) {
          var st = readState();
          var shards = num(st.cross_shards, 0);
          var list = allCards().filter(function (c) {
            var rec = st.collection && st.collection[c.id];
            var has = !!(rec && rec.owned);
            if (mode === 'unlock' && has) return false;
            if (mode === 'limit_break' && !has) return false;
            if (rarityFilter !== 'all' && c.rarity !== rarityFilter) return false;
            if (tribeFilter !== 'all' && c.tribe !== tribeFilter) return false;
            return true;
          });

          // 未所持ボス・高レアを最優先（BOSS(6) > LR(5) > UR(4) > ...）
          list.sort(function (a, b) {
            var ra = RARITY_RANK[a.rarity] || 0;
            var rb = RARITY_RANK[b.rarity] || 0;
            if (rb !== ra) return rb - ra;
            return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
          });

          gridWrap.innerHTML = '';
          if (resetScroll) gridWrap.scrollTop = 0;

          if (!list.length) {
            countLine.textContent = '0まい';
            gridWrap.appendChild(h('div', { class: 'bg-empty-box' },
              h('p', {
                text: mode === 'unlock'
                  ? 'この じょうけんの カードは ぜんぶ もっているよ！ すごい！'
                  : 'この じょうけんの もっている カードが ないよ。'
              })));
            return;
          }

          var visibleCount = Math.min(list.length, shownLimit);
          var remainCount = list.length - visibleCount;
          countLine.textContent = visibleCount + ' / ' + list.length + ' まい ひょうじちゅう' +
            (rarityFilter === 'all' && mode === 'unlock' ? '（👑 ボス・レアじゅん）' : '');

          var grid = h('div', { class: 'bg-ex-grid' });
          for (var i = 0; i < visibleCount; i++) {
            grid.appendChild(buildExchangeItem(list[i], st, shards));
          }
          gridWrap.appendChild(grid);

          if (remainCount > 0) {
            var nextBatch = Math.min(EXCHANGE_PAGE_SIZE, remainCount);
            var moreBtn = btn('つぎを みる（＋' + nextBatch + 'まい ／ のこり ' + remainCount + 'まい）', 'is-util is-more-btn', function () {
              sfx('tap');
              var prevCount = visibleCount;
              shownLimit += EXCHANGE_PAGE_SIZE;
              var stNow = readState();
              var shNow = num(stNow.cross_shards, 0);
              var newVisible = Math.min(list.length, shownLimit);
              for (var j = prevCount; j < newVisible; j++) {
                grid.appendChild(buildExchangeItem(list[j], stNow, shNow));
              }
              visibleCount = newVisible;
              remainCount = list.length - visibleCount;
              countLine.textContent = visibleCount + ' / ' + list.length + ' まい ひょうじちゅう' +
                (rarityFilter === 'all' && mode === 'unlock' ? '（👑 ボス・レアじゅん）' : '');
              if (remainCount <= 0) {
                moreWrap.remove();
              } else {
                var nb = Math.min(EXCHANGE_PAGE_SIZE, remainCount);
                moreBtn.querySelector('.bg-btn-label').textContent = 'つぎを みる（＋' + nb + 'まい ／ のこり ' + remainCount + 'まい）';
              }
            }, '👇');
            var moreWrap = h('div', { class: 'bg-ex-more-wrap' }, moreBtn);
            gridWrap.appendChild(moreWrap);
          }
        }

        append(panel, [
          h('div', { class: 'bg-ex-top' },
            h('h2', { text: '✨ クロスのかけら こうかんじょ' }),
            shardsBadge),
          modeTabs,
          filterRow,
          countLine,
          gridWrap
        ]);

        renderHeader();
        renderModeTabs();
        renderFilters();
        renderGrid(true);
      }
    });
  }

  /* ============================================================
   * 5. ガチャ開封＆演出体験ステージ（本物パック絵・GameVFX統合・10連スマート）
   * ============================================================ */
  function normalizePullResults(rawResults, st) {
    return (rawResults || []).map(function (r) {
      var cid = r.cardId || r.id || (r.card && r.card.id);
      var card = cardById(cid) || r.card;
      var actualRarity = r.actualRarity || r.rarity || (card && card.rarity) || 'R';
      var isBoss = actualRarity === 'BOSS' || isBossCard(card);
      var rec = st && st.collection && st.collection[cid];
      var kiraAfter = num(r.kiraAfter || r.kiraLevel || r.newKiraLevel || (rec && rec.kira_level), 1);
      var pres = r.presentation || {};
      var shown1 = pres.shownRarityStage1 || actualRarity;
      var shown2 = pres.shownRarityStage2 || null;
      var steps = typeof pres.upgradeSteps === 'number'
        ? pres.upgradeSteps
        : (shown2 ? 2 : (shown1 !== actualRarity ? 1 : 0));
      var isBossDescent = typeof pres.isBossDescent === 'boolean' ? pres.isBossDescent : isBoss;
      var isLr = typeof pres.isLrBlackout === 'boolean' ? pres.isLrBlackout : (actualRarity === 'LR' || isBoss);
      var gate = pres.gateColor || (isBoss ? 'crimson_blackout' : isLr ? 'blackout' : actualRarity === 'UR' ? 'rainbow' : actualRarity === 'SSR' ? 'gold' : actualRarity === 'SR' ? 'purple' : 'blue');

      return {
        card: card,
        cardId: cid,
        actualRarity: actualRarity,
        isBoss: isBoss,
        isNew: !!r.isNew,
        kiraAfter: kiraAfter,
        kiraBefore: typeof r.kiraBefore === 'number' ? r.kiraBefore : (typeof r.prevKiraLevel === 'number' ? r.prevKiraLevel : (r.isNew ? 0 : Math.max(1, kiraAfter - 1))),
        shardsGained: num(r.shardsGained || r.shards, 0),
        isMaxOverflow: !!(r.isMaxOverflow || r.isOverflow || (!r.isNew && kiraAfter >= MAX_KIRA && r.prevKiraLevel >= MAX_KIRA)),
        presentation: {
          gateColor: gate,
          shownRarityStage1: shown1,
          shownRarityStage2: shown2,
          upgradeSteps: steps,
          isLrBlackout: isLr,
          isBossDescent: isBossDescent,
          reducedFlashSafe: isReduced() || !!pres.reducedFlashSafe
        }
      };
    }).filter(function (x) { return !!x.card; });
  }

  function disguiseCardFor(realCard, targetRarity) {
    if (!realCard || !targetRarity || realCard.rarity === targetRarity) return realCard;
    var list = allCards().filter(function (c) { return !isBossCard(c); });
    var sameTribe = list.filter(function (c) { return c.tribe === realCard.tribe && c.rarity === targetRarity; });
    if (sameTribe.length) return pick(sameTribe);
    var sameEl = list.filter(function (c) { return c.element === realCard.element && c.rarity === targetRarity; });
    if (sameEl.length) return pick(sameEl);
    var any = list.filter(function (c) { return c.rarity === targetRarity; });
    return any.length ? pick(any) : realCard;
  }

  function isHighlightItem(it) {
    if (!it) return false;
    var rk = RARITY_RANK[it.actualRarity] || 0;
    return rk >= RARITY_RANK.SSR || (it.presentation && it.presentation.upgradeSteps > 0) || it.isBoss;
  }

  function runPullExperience(hostRoot, banner, pullData, onFinish) {
    var calm = isReduced();
    var st = readState();
    var items = normalizePullResults(pullData.results, st);
    if (!items.length) {
      if (typeof onFinish === 'function') onFinish();
      return function () {};
    }

    // 当選確定直後に当選1〜10枚（＋昇格偽装カード）画像を先行 decode() プリロード
    var preloadList = [resolvePackImage(banner), ASSET_BASE + 'ui/card_back.jpg'];
    items.forEach(function (it) {
      preloadList.push(cardImageSrc(it.card));
      if (it.presentation.upgradeSteps > 0 && it.presentation.shownRarityStage1 !== it.actualRarity) {
        it._disguise1 = disguiseCardFor(it.card, it.presentation.shownRarityStage1);
        preloadList.push(cardImageSrc(it._disguise1));
      }
      if (it.presentation.upgradeSteps >= 2 && it.presentation.shownRarityStage2) {
        it._disguise2 = disguiseCardFor(it.card, it.presentation.shownRarityStage2);
        preloadList.push(cardImageSrc(it._disguise2));
      }
    });
    preloadImageUrls(preloadList);

    var alive = true;
    var skipped = false;
    var isTen = items.length > 1;
    var totalShards = num(pullData.totalShardsGained, items.reduce(function (a, x) { return a + x.shardsGained; }, 0));

    // 演出中タップ1枚即送り用の可キャンセル待機管理
    var stepResolvers = [];
    function waitStep(ms) {
      return new Promise(function (resolve) {
        var done = false;
        var entry = function () {
          if (done) return;
          done = true;
          clearTimeout(tid);
          resolve();
        };
        var tid = setTimeout(entry, ms);
        stepResolvers.push(entry);
      });
    }
    function flushCurrentWait() {
      var list = stepResolvers.splice(0, stepResolvers.length);
      for (var i = 0; i < list.length; i++) list[i]();
    }

    var isBossBanner = !!(banner.includesBossCards || banner.id === 'banner_boss_legend');
    var overlay = h('div', {
      class: 'bg-pull-stage' + (isBossBanner ? ' is-boss-stage' : '') + (calm ? ' is-calm' : ''),
      style: '--bg-acc:' + (banner.accent || '#ffb81c')
    });
    var rays = h('div', { class: 'bg-rays', 'aria-hidden': 'true' });
    var topBar = h('div', { class: 'bg-pull-top' });
    var titleEl = h('div', {
      class: 'bg-pull-title',
      text: isTen ? (isBossBanner ? '👑 ボス 10れん しょうかん！' : '✨ 10れん しょうかん！') : (isBossBanner ? '👑 ボス しょうかん！' : '✨ カード しょうかん！')
    });
    var skipBtn = btn('スキップ', 'is-skip', function () {
      if (skipped) return;
      skipped = true;
      sfx('tap');
      setDramaMuteSafe(false);
      vfxCall('clear');
      flushCurrentWait();
      showSummaryNow();
    }, '⏭');
    append(topBar, [titleEl, skipBtn]);

    var center = h('div', { class: 'bg-pull-center' });
    var foot = h('div', { class: 'bg-pull-foot' });
    var caption = h('div', { class: 'bg-pull-caption', 'aria-hidden': 'true' });
    var blackoutLayer = h('div', { class: 'bg-blackout', 'aria-hidden': 'true' });
    var live = h('div', { class: 'bg-sr', role: 'status' });

    // 演出中どこかをタップしたら現在の待ち時間を即送り（カードボタンやボタン類は除外）
    overlay.addEventListener('click', function (e) {
      if (skipped || !opened) return;
      if (e.target && e.target.closest && e.target.closest('button, .bg-tilt-host')) return;
      if (stepResolvers.length > 0) flushCurrentWait();
    });
    blackoutLayer.addEventListener('click', function (e) {
      if (skipped) return;
      if (e.target && e.target.closest && e.target.closest('.bg-tilt-host')) return;
      if (stepResolvers.length > 0) flushCurrentWait();
    });

    append(overlay, [rays, topBar, center, foot, blackoutLayer, caption, live]);
    hostRoot.appendChild(overlay);

    // 予兆色（最初の見せ方基準で期待感を演出）
    var bestGateRank = 0;
    var bestGateRarity = 'R';
    items.forEach(function (it) {
      var sr = it.presentation.shownRarityStage1 || 'R';
      var rk = RARITY_RANK[sr] || 0;
      if (rk > bestGateRank) {
        bestGateRank = rk;
        bestGateRarity = sr;
      }
    });
    var omenColor = bestGateRank >= 6 ? '#ff1e56'
      : bestGateRank >= 5 ? '#ff3868'
      : bestGateRank >= 4 ? '#ff7ae5'
      : bestGateRank >= 3 ? '#ffd84d'
      : bestGateRank >= 2 ? '#c07bff'
      : '#6ec6ff';

    function showCaption(text, styleCls) {
      live.textContent = text;
      caption.textContent = text;
      caption.className = 'bg-pull-caption ' + (styleCls || '');
      void caption.offsetWidth;
      caption.classList.add('is-on');
    }

    function flashScreen(color) {
      if (calm) return;
      var f = h('div', { class: 'bg-flash', style: 'background:' + color });
      overlay.appendChild(f);
      setTimeout(function () { if (f.isConnected) f.remove(); }, 440);
    }

    function shakeStage(big) {
      if (calm) return;
      center.classList.remove('is-shake', 'is-shake-big');
      void center.offsetWidth;
      center.classList.add(big ? 'is-shake-big' : 'is-shake');
    }

    function viewportMid(el) {
      var r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r };
    }

    /* ---------- ステップ1: 本物パックアート＋指スワイプ＆5歳救済3タップ破り ---------- */
    var packStyle = banner.packStyle || 'royal';
    var packArtUrl = resolvePackImage(banner);
    var packBgCss = 'background-image:url("' + packArtUrl + '")';

    function makePackLayer(cls, showLabels) {
      return h('div', {
        class: 'bg-foil is-' + packStyle + ' ' + cls,
        style: packBgCss,
        'aria-hidden': 'true'
      },
        showLabels ? h('span', { class: 'bg-foil-tag', text: banner.shortName || 'BRAVE CROSS' }) : null,
        showLabels ? h('span', { class: 'bg-foil-sub', text: isTen ? '10れん パック' : 'プレミアム パック' }) : null);
    }

    var flapRest = makePackLayer('is-flap is-flap-rest', false);
    var flapTorn = makePackLayer('is-flap is-flap-torn', false);
    var packEl = h('div', {
      class: 'bg-pack' + (isBossBanner ? ' is-boss-pack' : ''),
      role: 'button',
      tabindex: '0',
      'aria-label': 'パックを ヨコに スワイプする か、 3かい タップして あけよう！',
      style: '--omen:' + omenColor
    },
      h('div', { class: 'bg-pack-leak', 'aria-hidden': 'true' }),
      makePackLayer('is-body', true),
      flapRest,
      flapTorn,
      h('div', { class: 'bg-pack-perf', 'aria-hidden': 'true' }),
      h('div', { class: 'bg-pack-guide', 'aria-hidden': 'true', text: '👉' }));

    var tearBtn = btn('ビリッと あける！', 'is-gold is-tear-big', function () {
      tapTear();
    }, '✂️');

    center.appendChild(packEl);
    append(foot, [
      h('p', { class: 'bg-pull-help' },
        h('b', { text: 'ヨコに スワイプ か ボタン3かいで ビリッと あけよう！' })),
      tearBtn
    ]);

    var pid = null, sx = 0, sy = 0, moved = 0, dir = 1, base = 0, prog = 0, tick = 0, opened = false, springToken = 0;
    var tapSteps = 0;

    function emitTearSpark(p) {
      var r = packEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var ratioX = dir > 0 ? clamp(p, 0.05, 0.95) : clamp(1 - p, 0.05, 0.95);
      var sxPos = r.left + r.width * ratioX;
      var syPos = r.top + r.height * 0.205;
      vfxCall('playPackTearSpark', sxPos, syPos, p, omenColor);
    }

    function renderTear(v, fromSwipe) {
      prog = clamp(v, 0, 1);
      var cut = prog * 100;
      packEl.style.setProperty('--p', prog.toFixed(3));
      if (dir > 0) {
        flapTorn.style.clipPath = 'inset(0 ' + (100 - cut) + '% 79.5% 0)';
        flapRest.style.clipPath = 'inset(0 0 79.5% ' + cut + '%)';
      } else {
        flapTorn.style.clipPath = 'inset(0 0 79.5% ' + (100 - cut) + '%)';
        flapRest.style.clipPath = 'inset(0 ' + cut + '% 79.5% 0)';
      }
      flapTorn.style.transformOrigin = (dir > 0 ? cut : 100 - cut) + '% 20.5%';
      flapTorn.style.transform = 'rotate(' + (dir * prog * 24) + 'deg)';
      if (prog >= 0.35 && !calm) {
        packEl.classList.add('is-charged');
        rays.classList.add('is-fast');
      }
      var n = Math.floor(prog * 10);
      if (n > tick) {
        sfx('pack_rip', { progress: prog });
        vibrate(prog >= 0.35 ? 10 : 6);
        emitTearSpark(prog);
      }
      tick = n;
      if ((fromSwipe && prog >= 0.68) || prog >= 0.99) {
        triggerPackOpen();
      }
    }

    function runSpring() {
      var tok = ++springToken;
      (function step() {
        if (tok !== springToken || opened || pid !== null || !alive || skipped) return;
        var d = base - prog;
        if (Math.abs(d) < 0.008) {
          renderTear(base, false);
          return;
        }
        renderTear(prog + d * 0.32, false);
        requestAnimationFrame(step);
      })();
    }

    // 5歳救済：1タップで35%ずつ、3タップで全開＋火花
    function tapTear() {
      if (opened || skipped) return;
      tapSteps++;
      base = tapSteps >= 3 ? 1 : Math.min(0.70, base + 0.35);
      packEl.classList.remove('is-tapped');
      void packEl.offsetWidth;
      packEl.classList.add('is-tapped');
      emitTearSpark(base);
      sfx('pack_rip', { progress: base });
      vibrate(base >= 0.7 ? 14 : 8);
      if (tapSteps === 1) tearBtn.querySelector('.bg-btn-label').textContent = 'もういっかい ビリッ！（あと2かい）';
      else if (tapSteps === 2) tearBtn.querySelector('.bg-btn-label').textContent = 'さいごの ひとおし！（あと1かい）';
      if (base >= 0.99) {
        renderTear(1, false);
      } else {
        runSpring();
      }
    }

    packEl.addEventListener('pointerdown', function (e) {
      if (opened || skipped || pid !== null) return;
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; moved = 0;
      try { packEl.setPointerCapture(pid); } catch (err) {}
      packEl.classList.add('is-hold');
    });
    packEl.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid || opened || skipped) return;
      var dx = e.clientX - sx;
      moved = Math.max(moved, Math.abs(dx), Math.abs(e.clientY - sy));
      if (Math.abs(dx) < 8) return;
      if (base === 0 && prog < 0.05) dir = dx > 0 ? 1 : -1;
      renderTear(Math.max(base, base + Math.max(0, dx * dir - 8) / (packEl.clientWidth * 0.88)), true);
    });
    function releasePack(e) {
      if (e.pointerId !== pid) return;
      pid = null;
      packEl.classList.remove('is-hold');
      if (opened || skipped) return;
      if (e.type === 'pointerup' && (moved < 16 || prog > base + 0.14)) tapTear();
      else runSpring();
    }
    packEl.addEventListener('pointerup', releasePack);
    packEl.addEventListener('pointercancel', releasePack);
    packEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapTear(); }
    });
    renderTear(0, false);

    function triggerPackOpen() {
      if (opened || skipped) return;
      opened = true;
      tearBtn.disabled = true;
      sfx('gacha_roll');
      vibrate(45);
      packEl.classList.add('is-open');
      packEl.style.setProperty('--dir', String(dir));
      var m = viewportMid(packEl);
      vfxCall('playPackTearSpark', m.x, m.y - m.r.height * 0.25, 1, omenColor);
      if (isTen) {
        vfxCall('playTenPullBurst', { bestRarity: bestGateRarity, color: omenColor, calm: calm, x: m.x, y: m.y });
      } else {
        vfxCall('playPackExplosion', { rarity: bestGateRarity, x: m.x, y: m.y });
      }
      flashScreen(omenColor);

      setTimeout(function () {
        if (alive && !skipped) enterRevealGrid();
      }, calm ? 220 : 500);
    }

    /* ---------- ステップ2: カード展開（1枚 or 10連スマート一括めくり） ---------- */
    var cardEntries = [];
    var revealedCount = 0;
    var revealChain = Promise.resolve();
    var revealingAll = false;

    function enterRevealGrid() {
      rays.classList.remove('is-fast');
      center.innerHTML = '';
      foot.innerHTML = '';

      var grid = h('div', { class: 'bg-deal-grid ' + (isTen ? 'is-ten' : 'is-single') });
      cardEntries = items.map(function (it, idx) {
        var front = h('div', { class: 'bg-cface is-front' });
        var backImg = h('img', { class: 'bg-back-img', src: ASSET_BASE + 'ui/card_back.jpg', alt: '', draggable: 'false' });
        backImg.addEventListener('error', function () { backImg.remove(); });
        var flip = h('div', { class: 'bg-cflip' },
          h('div', { class: 'bg-cface is-back', 'data-omen': it.presentation.gateColor },
            h('span', { class: 'bg-back-q', text: '？' }),
            backImg),
          front);
        var aura = h('div', { class: 'bg-caura', 'aria-hidden': 'true' });
        var badges = h('div', { class: 'bg-cbadges' });
        var cardBtn = h('button', {
          class: 'bg-deal-card',
          style: '--n:' + idx,
          'aria-label': (idx + 1) + 'まいめの カードを めくる'
        }, aura, flip);

        var entry = {
          item: it,
          idx: idx,
          btn: cardBtn,
          flip: flip,
          front: front,
          badges: badges,
          opened: false,
          finished: false
        };

        cardBtn.addEventListener('click', function () {
          if (skipped) return;
          if (entry.finished) {
            sfx('tap');
            openCardPreviewModal(it.card, it.kiraAfter);
            return;
          }
          if (entry.opened) return;
          entry.opened = true;
          sfx('tap');
          revealChain = revealChain.then(function () {
            return (alive && !skipped) ? playSingleReveal(entry, false) : null;
          });
        });

        grid.appendChild(h('div', { class: 'bg-deal-slot' }, cardBtn, badges));
        return entry;
      });

      center.appendChild(grid);

      if (isTen) {
        var openAllBtn = btn('まとめて めくる！', 'is-gold is-big', function () {
          if (revealingAll || skipped) return;
          revealingAll = true;
          openAllBtn.disabled = true;
          sfx('select');
          runSmartOpenAll();
        }, '⚡');
        append(foot, [
          h('p', { class: 'bg-pull-help' }, h('span', { text: '1まいずつ タップ でも まとめて でも OK！（えんしゅつちゅう タップで はやおくり）' })),
          openAllBtn
        ]);
      } else {
        foot.appendChild(h('p', { class: 'bg-pull-help' }, h('b', { text: 'カードを タップして めくろう！' })));
      }
    }

    // 10連スマート一括めくり：N/R/SRを55ms波状並列オープン → SSR/UR/LR/BOSS・昇格のみズームハイライト
    async function runSmartOpenAll() {
      var lows = [];
      var highs = [];
      cardEntries.forEach(function (entry) {
        if (entry.opened) return;
        entry.opened = true;
        if (isHighlightItem(entry.item)) highs.push(entry);
        else lows.push(entry);
      });

      // 波状並列オープン（55ms刻み）
      if (lows.length) {
        var wavePromises = lows.map(function (entry, wi) {
          return (async function () {
            if (wi > 0) await wait(wi * 55);
            if (!alive || skipped) return;
            setCardFace(entry, entry.item.card, entry.item.actualRarity, entry.item.kiraAfter);
            entry.flip.classList.add('is-flipped');
            if (wi % 2 === 0 || entry.item.actualRarity === 'SR') {
              sfx(entry.item.actualRarity === 'SR' ? 'rarity_sr' : 'card_flip');
            }
            if (entry.item.actualRarity === 'SR') {
              var mm = viewportMid(entry.btn);
              vfxCall('feedback', 1, mm.x, mm.y, { color: '#c07bff' });
            }
            finishOne(entry);
          })();
        });
        await Promise.all(wavePromises);
        if (!alive || skipped) return;
        if (highs.length) await waitStep(calm ? 120 : 220);
      }

      // ハイライト（SSR/UR/LR/BOSS＆昇格）だけ順番にズーム演出
      for (var i = 0; i < highs.length; i++) {
        if (!alive || skipped) return;
        var hEntry = highs[i];
        hEntry.btn.classList.add('is-focus-zoom');
        await playSingleReveal(hEntry, true);
        hEntry.btn.classList.remove('is-focus-zoom');
        if (!alive || skipped) return;
        if (i < highs.length - 1) await waitStep(calm ? 100 : 180);
      }
    }

    function setCardFace(entry, card, rarityForAura, kira) {
      entry.front.innerHTML = '';
      entry.front.appendChild(renderCard(card, { size: 'fill', kira: kira || 1 }));
      entry.btn.setAttribute('data-rarity', rarityForAura || card.rarity);
    }

    function paintResultBadges(entry) {
      var it = entry.item;
      entry.badges.innerHTML = '';
      if (it.isNew) {
        entry.badges.appendChild(h('span', { class: 'bg-badge is-new', text: it.isBoss ? '👑 NEW!' : 'NEW!' }));
      } else {
        entry.badges.appendChild(h('span', {
          class: 'bg-badge is-kira' + (it.kiraAfter >= MAX_KIRA ? ' is-max' : ''),
          text: it.kiraAfter >= MAX_KIRA ? '👑 さいだい！' : ('★Lv' + it.kiraAfter)
        }));
      }
      if (it.shardsGained > 0) {
        entry.badges.appendChild(h('span', { class: 'bg-badge is-shard', text: '✨+' + it.shardsGained }));
      }
      entry.badges.classList.add('is-on');
      entry.btn.setAttribute('aria-label', it.card.name + (it.isNew ? ' NEWカード' : ' キラLv' + it.kiraAfter) + ' タップで かくだい');
    }

    /* ---------- 昇格＆LR / BOSS 暗転シークエンス（setDramaMute使用・復元保証） ---------- */
    async function playLrBlackoutDrama(entry) {
      var it = entry.item;
      var card = it.card;
      var isBoss = !!(it.isBoss || it.presentation.isBossDescent);

      setDramaMuteSafe(true);
      try {
        // 0.00s プツン暗転（reduced_flash時は穏やか濃紺フェード）
        blackoutLayer.className = 'bg-blackout is-on' + (isBoss ? ' is-boss-drama' : '') + (calm ? ' is-safe' : '');
        blackoutLayer.innerHTML = '';
        sfx('lr_blackout');
        vfxCall('playLrBlackout', {
          label: isBoss ? '👑 BOSS LEGEND!!' : 'LEGEND CROSS!!',
          subLabel: card.name,
          isBoss: isBoss,
          calm: calm,
          card: card
        });
        vibrate([40, 60, 120]);

        await waitStep(calm ? 300 : 450);
        if (!alive || skipped) return;

        // 0.45s 亀裂・衝撃
        shakeStage(true);
        sfx('gacha_upgrade');

        await waitStep(calm ? 300 : 480);
        if (!alive || skipped) return;

        // 0.95s カットイン
        var cutBanner = h('div', { class: 'bg-lr-cutin' + (isBoss ? ' is-boss-cutin' : '') },
          h('span', { class: 'bg-lr-sub', text: isBoss ? '👑 ボス・レジェンド こうりん！！' : '👑 レジェンドレア こうりん！！' }),
          h('strong', { class: 'bg-lr-main', text: isBoss ? 'BOSS LEGEND!!' : 'LEGEND CROSS!!' }));
        blackoutLayer.appendChild(cutBanner);
        if (isBoss && it.isNew) {
          sfx('boss_first_get');
        } else if (isBoss) {
          sfx('boss_summon', { element: card.element });
        } else {
          sfx('rarity_ur');
        }
        flashScreen(isBoss ? '#ff1e56' : '#ffe97a');

        await waitStep(calm ? 380 : 520);
        if (!alive || skipped) return;

        // 1.45s 実物3D降臨プレビュー
        setCardFace(entry, card, it.actualRarity, it.kiraAfter);
        entry.flip.classList.add('is-flipped');
        var descWrap = h('div', { class: 'bg-lr-reveal' },
          makeTiltCard(card, it.kiraAfter),
          h('div', { class: 'bg-lr-name', text: (isBoss ? '👑 ' : '') + card.name }),
          h('div', { class: 'bg-lr-badge-row' },
            it.isNew
              ? h('span', { class: 'bg-badge is-new', text: isBoss ? '👑 NEW ボス ゲット！' : 'NEW!' })
              : h('span', { class: 'bg-badge is-kira', text: kiraStarsText(it.kiraAfter, isBoss) }),
            it.shardsGained > 0 ? h('span', { class: 'bg-badge is-shard', text: '✨ かけら +' + it.shardsGained }) : null),
          h('p', { class: 'bg-lr-tap-hint', text: 'タップで つぎへ' }));
        blackoutLayer.appendChild(descWrap);

        await waitStep(calm ? 900 : 1400);
      } finally {
        setDramaMuteSafe(false);
        if (blackoutLayer.isConnected) {
          blackoutLayer.classList.remove('is-on', 'is-boss-drama');
          blackoutLayer.innerHTML = '';
        }
      }
    }

    async function playUpgradeStep(entry, fromRarity, toRarity, targetCard) {
      var m = viewportMid(entry.btn);
      entry.btn.classList.add('is-tremble');
      vibrate([20, 30, 50]);
      sfx('gacha_upgrade');
      vfxCall('playTwoStageUpgrade', { from: fromRarity, to: toRarity, x: m.x, y: m.y, calm: calm });

      await waitStep(calm ? 240 : 420);
      if (!alive || skipped) return;

      entry.btn.classList.remove('is-tremble');
      var boltColor = toRarity === 'BOSS' ? '#ff1e56' : toRarity === 'UR' ? '#ff66cc' : toRarity === 'SSR' ? '#ffd84d' : '#c07bff';
      shakeStage(toRarity === 'UR' || toRarity === 'BOSS');
      flashScreen(boltColor);
      sfx(toRarity === 'UR' || toRarity === 'BOSS' ? 'rarity_ur' : toRarity === 'SSR' ? 'rarity_ssr' : 'rarity_sr');

      setCardFace(entry, targetCard, toRarity, entry.item.kiraAfter);
      entry.btn.classList.remove('is-reborn');
      void entry.btn.offsetWidth;
      entry.btn.classList.add('is-reborn');

      var msg = toRarity === 'BOSS' ? '👑 ちょうしょうかく！ ボス こうりん！！'
        : toRarity === 'UR' ? '🌈 ちょうしょうかく！ ウルトラレア！！'
        : toRarity === 'SSR' ? '🌟 しょうかく！ ダブルスーパーレア！！'
        : '🟣 しょうかく！ スーパーレア！！';
      showCaption(msg, toRarity === 'BOSS' ? 'is-boss' : toRarity === 'UR' ? 'is-rainbow' : 'is-gold');

      await waitStep(calm ? 340 : 560);
    }

    async function playSingleReveal(entry, fastMode) {
      var it = entry.item;
      var pres = it.presentation;
      var actual = it.actualRarity;

      // 開幕LR / BOSS 暗転（昇格なし＋暗転）
      if ((pres.isLrBlackout || pres.isBossDescent) && pres.upgradeSteps === 0) {
        await playLrBlackoutDrama(entry);
        if (!alive || skipped) return;
        finishOne(entry);
        return;
      }

      // まず Stage1 の見た目でめくる
      var stage1Card = (pres.upgradeSteps > 0 && pres.shownRarityStage1 !== actual)
        ? (it._disguise1 || disguiseCardFor(it.card, pres.shownRarityStage1))
        : it.card;

      setCardFace(entry, stage1Card, pres.shownRarityStage1, pres.upgradeSteps > 0 ? 1 : it.kiraAfter);
      sfx('card_flip', { rarity: pres.shownRarityStage1 });
      entry.flip.classList.add('is-flipped');

      var m = viewportMid(entry.btn);
      if (pres.upgradeSteps === 0) {
        await waitStep(fastMode ? 110 : 220);
        if (!alive || skipped) return;
        if (actual === 'UR') {
          sfx('rarity_ur');
          vfxCall('playPackExplosion', { rarity: 'UR', x: m.x, y: m.y });
          shakeStage(true);
          showCaption('🌈 ウルトラレア！！', 'is-rainbow');
          await waitStep(fastMode ? 320 : 600);
        } else if (actual === 'SSR') {
          sfx('rarity_ssr');
          vfxCall('playPackExplosion', { rarity: 'SSR', x: m.x, y: m.y });
          if (!fastMode) showCaption('🌟 ダブルスーパーレア！！', 'is-gold');
          await waitStep(fastMode ? 220 : 380);
        } else if (actual === 'SR') {
          sfx('rarity_sr');
          vfxCall('feedback', 1, m.x, m.y, { color: '#c07bff' });
          await waitStep(fastMode ? 80 : 160);
        } else {
          await waitStep(fastMode ? 55 : 100);
        }
      } else {
        // 昇格あり：いったん止まった「間」をつくる
        await waitStep(fastMode ? 220 : 380);
        if (!alive || skipped) return;

        if (pres.upgradeSteps >= 2 && pres.shownRarityStage2) {
          var midCard = it._disguise2 || disguiseCardFor(it.card, pres.shownRarityStage2);
          await playUpgradeStep(entry, pres.shownRarityStage1, pres.shownRarityStage2, midCard);
          if (!alive || skipped) return;
          await waitStep(fastMode ? 180 : 320);
          if (!alive || skipped) return;
        }

        if ((actual === 'LR' || actual === 'BOSS') && (pres.isLrBlackout || pres.isBossDescent)) {
          await playLrBlackoutDrama(entry);
        } else {
          await playUpgradeStep(entry, pres.shownRarityStage2 || pres.shownRarityStage1, actual, it.card);
        }
      }

      if (!alive || skipped) return;
      finishOne(entry);
    }

    function finishOne(entry) {
      if (entry.finished) return;
      entry.finished = true;
      paintResultBadges(entry);
      revealedCount++;
      if (revealedCount >= cardEntries.length) {
        showFooterDone();
      }
    }

    function buildCelebrationBannerIfAny() {
      var highlights = items.filter(function (it) {
        return it.isNew && (it.actualRarity === 'BOSS' || it.actualRarity === 'LR');
      });
      if (!highlights.length) return null;
      highlights.sort(function (a, b) { return (RARITY_RANK[b.actualRarity] || 0) - (RARITY_RANK[a.actualRarity] || 0); });
      var top = highlights[0];
      var isBossTop = top.actualRarity === 'BOSS';
      return h('button', {
        class: 'bg-skip-celeb' + (isBossTop ? ' is-boss-celeb' : ''),
        onclick: function () {
          sfx('tap');
          openCardPreviewModal(top.card, top.kiraAfter);
        }
      },
        h('span', {
          text: isBossTop
            ? ('👑 NEW ボス「' + top.card.name + '」ゲット！ タップで 3Dかんしょう！')
            : ('👑 NEW レジェンド「' + top.card.name + '」ゲット！ タップで 3Dかんしょう！')
        }));
    }

    function showSummaryNow() {
      setDramaMuteSafe(false);
      blackoutLayer.classList.remove('is-on', 'is-boss-drama');
      blackoutLayer.innerHTML = '';
      skipBtn.style.display = 'none';
      center.innerHTML = '';
      foot.innerHTML = '';

      var celeb = buildCelebrationBannerIfAny();
      if (celeb) {
        center.appendChild(celeb);
        if (items.some(function (x) { return x.isNew && x.actualRarity === 'BOSS'; })) {
          sfx('boss_first_get');
        }
      }

      var grid = h('div', { class: 'bg-deal-grid ' + (isTen ? 'is-ten' : 'is-single') });
      items.forEach(function (it, idx) {
        var cardBtn = h('button', {
          class: 'bg-deal-card is-instant',
          'data-rarity': it.actualRarity,
          style: '--n:' + idx,
          'aria-label': it.card.name + ' の しょうさいを みる',
          onclick: function () { sfx('tap'); openCardPreviewModal(it.card, it.kiraAfter); }
        },
          h('div', { class: 'bg-caura', 'aria-hidden': 'true' }),
          h('div', { class: 'bg-cflip is-flipped' },
            h('div', { class: 'bg-cface is-front' }, renderCard(it.card, { size: 'fill', kira: it.kiraAfter }))));
        var badges = h('div', { class: 'bg-cbadges is-on' },
          it.isNew
            ? h('span', { class: 'bg-badge is-new', text: it.isBoss ? '👑 NEW!' : 'NEW!' })
            : h('span', {
                class: 'bg-badge is-kira' + (it.kiraAfter >= MAX_KIRA ? ' is-max' : ''),
                text: it.kiraAfter >= MAX_KIRA ? '👑 さいだい！' : ('★Lv' + it.kiraAfter)
              }),
          it.shardsGained > 0 ? h('span', { class: 'bg-badge is-shard', text: '✨+' + it.shardsGained }) : null);
        grid.appendChild(h('div', { class: 'bg-deal-slot' }, cardBtn, badges));
      });
      center.appendChild(grid);
      showFooterDone();
    }

    function showFooterDone() {
      skipBtn.style.display = 'none';
      foot.innerHTML = '';
      var newCount = items.filter(function (x) { return x.isNew; }).length;
      var bossCount = items.filter(function (x) { return x.isBoss; }).length;
      var summaryParts = [];
      if (bossCount > 0) summaryParts.push('👑 ボス ' + bossCount + 'たい！');
      if (newCount > 0) summaryParts.push('🆕 NEW ' + newCount + 'まい！');
      if (totalShards > 0) summaryParts.push('✨ かけら +' + totalShards);
      if (!summaryParts.length) summaryParts.push('カードを ゲットしたよ！');

      var doneBtn = btn('やったね！ ガチャへ もどる', 'is-gold is-big', function () {
        doneBtn.disabled = true;
        sfx('tap');
        cleanup();
        if (typeof onFinish === 'function') onFinish();
      }, '🎉');

      append(foot, [
        h('div', { class: 'bg-sum-line', text: summaryParts.join('　／　') + '（カードを タップで かくだい）' }),
        doneBtn
      ]);
      try { doneBtn.focus({ preventScroll: true }); } catch (e) {}
    }

    function cleanup() {
      alive = false;
      skipped = true;
      flushCurrentWait();
      setDramaMuteSafe(false);
      vfxCall('clear');
      overlay.remove();
    }
    return cleanup;
  }

  /* ============================================================
   * 6. ガチャメイン画面 (renderGachaScreen)
   * ============================================================ */
  function renderGachaScreen(containerEl, onBack) {
    var root = mountScreen(containerEl, 'bg-gacha-screen');
    var activeCleanup = null;
    var busy = false;

    function leave() {
      setDramaMuteSafe(false);
      if (activeCleanup) { activeCleanup(); activeCleanup = null; }
      root.remove();
      if (typeof onBack === 'function') onBack();
    }

    if (!ready()) {
      root.appendChild(h('div', { class: 'bg-empty-box' },
        h('p', { text: 'ガチャの じゅんびが できなかったよ。 もういちど ひらいてね。' }),
        btn('もどる', 'is-gold', leave, '◀')));
      return { destroy: function () { setDramaMuteSafe(false); root.remove(); }, refresh: function () {} };
    }

    playBgmPack();

    var banners = getBannersList();
    var currentIdx = 0;

    // 要素骨組み
    var resBar = h('div', { class: 'bg-res-bar' });
    var header = h('header', { class: 'bg-head' },
      btn('もどる', 'is-back', function () { sfx('tap'); leave(); }, '◀'),
      h('h1', { text: 'クロス ガチャ' }),
      resBar);

    var tabBar = h('div', { class: 'bg-btabs', role: 'tablist', 'aria-label': 'ガチャ バナーを えらぶ' });
    var tabWrap = h('div', { class: 'bg-scroll-wrap bg-btabs-wrap' }, tabBar);
    var pendingArea = h('div', { class: 'bg-pending-bar' });
    var carouselStage = h('div', { class: 'bg-carousel' });
    var pityArea = h('div', { class: 'bg-pity-bar' });
    var actionArea = h('div', { class: 'bg-actions' });

    var mainBody = h('div', { class: 'bg-gacha-main' },
      tabWrap,
      pendingArea,
      carouselStage,
      pityArea,
      actionArea);

    append(root, [header, mainBody]);

    // 横スワイプでバナー切替
    var swId = null, swX = 0, swY = 0;
    carouselStage.addEventListener('pointerdown', function (e) {
      if (swId !== null) return;
      swId = e.pointerId; swX = e.clientX; swY = e.clientY;
    });
    carouselStage.addEventListener('pointerup', function (e) {
      if (e.pointerId !== swId) return;
      swId = null;
      var dx = e.clientX - swX, dy = e.clientY - swY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        var next = (currentIdx + (dx < 0 ? 1 : -1) + banners.length) % banners.length;
        selectBanner(next);
      }
    });
    carouselStage.addEventListener('pointercancel', function () { swId = null; });

    function selectBanner(idx) {
      if (idx === currentIdx) return;
      currentIdx = clamp(idx, 0, banners.length - 1);
      sfx('tap');
      draw();
    }

    function pickHeroCardsForBanner(banner, dailyElem) {
      var cards = allCards();
      if (banner.includesBossCards || banner.id === 'banner_boss_legend') {
        var bosses = allBossCards();
        if (bosses.length) {
          var pickedBoss = [];
          (banner.heroCards || []).forEach(function (id) {
            var c = cardById(id);
            if (c && pickedBoss.length < 3) pickedBoss.push(c);
          });
          for (var bi = 0; bi < bosses.length && pickedBoss.length < 3; bi++) {
            if (pickedBoss.indexOf(bosses[bi]) < 0) pickedBoss.push(bosses[bi]);
          }
          return pickedBoss;
        }
      }
      var normalCards = cards.filter(function (c) { return !isBossCard(c); });
      if (banner.id === 'banner_element_daily') {
        var pool = normalCards.filter(function (c) { return c.element === dailyElem && (RARITY_RANK[c.rarity] || 0) >= 3; });
        if (pool.length < 3) pool = normalCards.filter(function (c) { return c.element === dailyElem; });
        pool.sort(function (a, b) { return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0); });
        return pool.slice(0, 3);
      }
      var picked = [];
      (banner.heroCards || []).forEach(function (id) {
        var c = cardById(id);
        if (c && !isBossCard(c) && picked.length < 3) picked.push(c);
      });
      if (picked.length < 3) {
        var fallback = normalCards.slice().sort(function (a, b) { return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0); });
        for (var i = 0; i < fallback.length && picked.length < 3; i++) {
          if (picked.indexOf(fallback[i]) < 0) picked.push(fallback[i]);
        }
      }
      return picked;
    }

    function executePull(count, currency) {
      if (busy) return;
      if (!gachaReady() || typeof BCB.Gacha.pull !== 'function') {
        showToast(root, 'ガチャの システムを じゅんびちゅう だよ！', 'warn');
        return;
      }
      busy = true;
      var st = readState();
      var snap = {
        cross_jewels: num(st.cross_jewels, 0),
        cross_shards: num(st.cross_shards, 0),
        total_pulls: num(st.gacha && st.gacha.total_pulls, 0)
      };
      var banner = banners[currentIdx];

      var res;
      try {
        res = BCB.Gacha.pull({
          bannerId: banner.id,
          count: count,
          currency: currency,
          save: st
        });
      } catch (err) {
        busy = false;
        showToast(root, 'ガチャで エラーが おきたよ。 もういちど ためしてね。', 'warn');
        return;
      }

      if (!res || !res.ok) {
        busy = false;
        sfx('ui_cancel');
        var reasonMap = {
          not_enough_jewels: 'クロスジュエルが たりないよ！ バトルや タワーで あつめよう！',
          not_enough_tickets: 'チケットが たりないよ！ ミッションや ログインで ゲットしよう！',
          invalid_currency: 'いまは この チケットを つかえないよ。'
        };
        showToast(root, (res && reasonMap[res.reason]) || 'ジュエルや チケットが たりないよ！', 'warn');
        draw();
        return;
      }

      applySaveIfNeeded(snap, res.updates);
      window.dispatchEvent(new CustomEvent('bcb:gacha-pulled', { detail: { bannerId: banner.id, count: count, result: res } }));

      sfx('select');
      draw();
      activeCleanup = runPullExperience(root, banner, res, function () {
        activeCleanup = null;
        busy = false;
        draw();
      });
    }

    function openPendingRewardPack() {
      if (busy) return;
      var beforeList = getPendingPacksSafe();
      if (!beforeList.length) {
        draw();
        return;
      }
      var targetPack = beforeList[0];
      var targetPackId = (targetPack && typeof targetPack.id === 'string' && targetPack.id.trim())
        ? targetPack.id.trim()
        : null;
      var packs = normalizeRewardPackConfigs(targetPack);
      if (!packs.length) {
        draw();
        showToast(root, 'ごほうびパックを よみこめなかったよ。', 'warn');
        return;
      }

      var packConsumed = false;
      var consumeTargetOnce = function () {
        if (packConsumed) return;
        packConsumed = true;
        consumePendingPackSafe(targetPackId);
      };

      busy = true;
      sfx('select');
      draw();

      if (BCB.MetaUI && typeof BCB.MetaUI.openPackScreen === 'function') {
        var packHost = h('div', { class: 'bg-reward-pack-host' });
        root.appendChild(packHost);
        var packCtrl = null;
        var finished = false;
        var finishReward = function (results) {
          if (finished) return;
          finished = true;
          if (Array.isArray(results) && results.length > 0) {
            consumeTargetOnce();
          }
          activeCleanup = null;
          if (packHost.isConnected) packHost.remove();
          playBgmPack();
          busy = false;
          draw();
        };
        activeCleanup = function () {
          finished = true;
          if (packCtrl && typeof packCtrl.destroy === 'function') {
            try { packCtrl.destroy(); } catch (e) {}
          }
          if (packHost.isConnected) packHost.remove();
        };
        var screenPacks = packs.map(function (p) {
          return Object.assign({}, p, {
            id: p.id || targetPackId,
            onSaved: consumeTargetOnce
          });
        });
        try {
          packCtrl = BCB.MetaUI.openPackScreen(packHost, screenPacks, finishReward, {
            onSaved: consumeTargetOnce,
            onPackSaved: consumeTargetOnce
          });
        } catch (err) {
          finishReward();
          showToast(root, 'パックを ひらけなかったよ。', 'warn');
        }
        return;
      }

      if (BCB.Engine && typeof BCB.Engine.openPack === 'function') {
        try {
          var cfg = packs[0] || {};
          var packRes = BCB.Engine.openPack({
            save: readState(),
            masterBonus: !!(cfg.masterBonus || cfg.isMaster || cfg.master),
            bossBonus: !!(cfg.bossBonus || cfg.isBoss || cfg.boss),
            guaranteedMinRarity: cfg.guaranteedMinRarity || cfg.min || null
          });
          if (!packRes || !packRes.updates) {
            busy = false;
            draw();
            showToast(root, 'パックを ほぞんできなかったよ。', 'warn');
            return;
          }
          var saveRes = BCB.Save.save(Object.assign({}, readState(), packRes.updates));
          if (saveRes && saveRes.ok === false) {
            busy = false;
            draw();
            showToast(root, 'パックを ほぞんできなかったよ。', 'warn');
            return;
          }
          consumeTargetOnce();
          var fallbackResults = (Array.isArray(packRes.cards) ? packRes.cards : []).map(function (c) {
            return {
              cardId: c.cardId,
              actualRarity: (cardById(c.cardId) || {}).rarity || c.shownRarity || 'R',
              isNew: !!c.isNew,
              kiraAfter: c.kiraAfter || 1,
              shardsGained: num(c.shardsGained, 0)
            };
          });
          activeCleanup = runPullExperience(root, banners[currentIdx], { results: fallbackResults }, function () {
            activeCleanup = null;
            busy = false;
            draw();
          });
          return;
        } catch (err2) {}
      }

      busy = false;
      draw();
      showToast(root, 'パックがめんを じゅんびちゅう だよ！', 'warn');
    }

    function draw() {
      var st = readState();
      var jewels = num(st.cross_jewels, 0);
      var shards = num(st.cross_shards, 0);
      var tk = getTickets(st);
      var banner = banners[currentIdx];
      var isBossBanner = !!(banner.includesBossCards || banner.id === 'banner_boss_legend');
      var rates = getBannerRatesSafe(banner.id, st);
      var pity = getPity(st, rates);
      var dailyEl = elementInfo(rates.dailyElement || getDailyElementFallback());

      var bg1 = banner.bg1, bg2 = banner.bg2, bg3 = banner.bg3, acc = banner.accent;
      if (banner.id === 'banner_element_daily') {
        acc = dailyEl.color;
        bg1 = dailyEl.dark;
        bg2 = dailyEl.color;
        bg3 = '#0d1024';
      }
      root.style.setProperty('--bg-acc', acc);

      // 1. リソースバー
      resBar.innerHTML = '';
      append(resBar, [
        h('span', { class: 'bg-res-pill is-jewel', 'aria-label': 'クロスジュエル ' + jewels }, '💎 ' + jewels),
        h('span', { class: 'bg-res-pill is-ticket', 'aria-label': 'ガチャチケット ' + tk.normal + 'まい' }, '🎫 ' + tk.normal),
        tk.ten > 0 ? h('span', { class: 'bg-res-pill is-ten', 'aria-label': '10れんチケット ' + tk.ten + 'まい' }, '🎟️×' + tk.ten) : null,
        h('span', { class: 'bg-res-pill is-shard', 'aria-label': 'クロスのかけら ' + shards }, '✨ ' + shards)
      ]);

      // 2. 5バナー切替タブ
      tabBar.innerHTML = '';
      banners.forEach(function (b, idx) {
        var label = b.id === 'banner_element_daily' ? (dailyEl.emoji + ' ' + dailyEl.name + 'PU') : b.shortName;
        var bIsBoss = !!(b.includesBossCards || b.id === 'banner_boss_legend');
        tabBar.appendChild(h('button', {
          class: 'bg-btab' + (bIsBoss ? ' is-boss-tab' : '') + (idx === currentIdx ? ' is-on' : ''),
          role: 'tab',
          'aria-selected': String(idx === currentIdx),
          onclick: function () { selectBanner(idx); },
          text: label
        }));
      });

      // 2.5 未開封ごほうびパック箱の開封導線（目利 N-1 連携）
      var pendingPacks = getPendingPacksSafe();
      pendingArea.innerHTML = '';
      if (pendingPacks.length > 0) {
        pendingArea.style.display = '';
        var openPendingBtn = h('button', {
          class: 'bg-pending-btn',
          disabled: busy,
          onclick: openPendingRewardPack
        },
          h('span', { class: 'bg-pending-ico', 'aria-hidden': 'true', text: '🎁' }),
          h('span', { class: 'bg-pending-text', text: 'たまった ごほうびパック（' + pendingPacks.length + 'こ）を あける！' }),
          h('span', { class: 'bg-pending-arrow', 'aria-hidden': 'true', text: '▶' }));
        pendingArea.appendChild(openPendingBtn);
      } else {
        pendingArea.style.display = 'none';
      }

      // 3. ヒーローバナーカルーセル（本物パックアート主役＋ピックアップカード扇展開）
      var heroes = pickHeroCardsForBanner(banner, dailyEl.id);
      var bannerBadge = banner.id === 'banner_element_daily'
        ? (dailyEl.emoji + ' きょうは ' + dailyEl.name + ' ぞくせい ピックアップ！')
        : banner.badge;
      var packThumbImg = h('img', {
        class: 'bg-hero-packimg',
        src: resolvePackImage(banner),
        alt: banner.name + ' の パック',
        draggable: 'false',
        decoding: 'async'
      });
      packThumbImg.addEventListener('error', function () { packThumbImg.style.display = 'none'; });

      carouselStage.innerHTML = '';
      var heroCard = h('div', {
        class: 'bg-hero-banner is-' + (banner.packStyle || 'royal') + (isBossBanner ? ' is-boss-banner' : ''),
        style: '--b1:' + bg1 + ';--b2:' + bg2 + ';--b3:' + bg3 + ';--bacc:' + acc
      },
        h('button', {
          class: 'bg-nav-arrow is-prev',
          'aria-label': 'まえの バナーへ',
          onclick: function () { selectBanner((currentIdx - 1 + banners.length) % banners.length); },
          text: '◀'
        }),
        h('div', { class: 'bg-hero-info' },
          h('div', { class: 'bg-hero-pill', text: bannerBadge }),
          h('h2', { class: 'bg-hero-title', text: banner.name }),
          h('p', { class: 'bg-hero-desc', text: banner.tagline }),
          h('div', { class: 'bg-hero-util-row' },
            btn('かくりつひょう', 'is-util', function () { sfx('tap'); openProbabilityModal(banner.id); }, '📊'),
            btn('かけら こうかんじょ', 'is-util is-shard-btn', function () { sfx('tap'); openShardExchangeModal(function () { draw(); }); }, '✨'))),
        h('div', { class: 'bg-hero-showcase' },
          h('div', { class: 'bg-hero-packbadge', 'aria-hidden': 'true' }, packThumbImg),
          h('div', { class: 'bg-hero-fan' },
            heroes.map(function (c, i) {
              return h('button', {
                class: 'bg-hero-card pos-' + i,
                'aria-label': c.name + ' の しょうさいを みる',
                onclick: function () { sfx('tap'); openCardPreviewModal(c, 1); }
              }, renderCard(c, { size: 'fill', kira: (c.rarity === 'LR' || c.rarity === 'BOSS') ? 5 : 3 }));
            }))),
        h('button', {
          class: 'bg-nav-arrow is-next',
          'aria-label': 'つぎの バナーへ',
          onclick: function () { selectBanner((currentIdx + 1) % banners.length); },
          text: '▶'
        }),
        h('div', { class: 'bg-dots', 'aria-hidden': 'true' },
          banners.map(function (_, i) { return h('span', { class: 'bg-dot' + (i === currentIdx ? ' is-on' : '') }); })));
      carouselStage.appendChild(heroCard);

      // 4. 天井プログレスバー（ボスバナー時は専用40かいボス確定メーターを最優先表示）
      var urRemain = Math.max(1, PITY_UR_MAX - pity.ur);
      var lrRemain = Math.max(1, PITY_LR_MAX - pity.lr);
      var bossRemain = Math.max(1, PITY_BOSS_MAX - pity.boss);
      var urPct = clamp((pity.ur / PITY_UR_MAX) * 100, 0, 100);
      var lrPct = clamp((pity.lr / PITY_LR_MAX) * 100, 0, 100);
      var bossPct = clamp((pity.boss / PITY_BOSS_MAX) * 100, 0, 100);
      var urSoft = pity.ur >= PITY_UR_SOFT;
      var lrSoft = pity.lr >= PITY_LR_SOFT;
      var bossSoft = pity.boss >= PITY_BOSS_SOFT;

      pityArea.innerHTML = '';
      pityArea.className = 'bg-pity-bar' + (isBossBanner ? ' has-boss-pity' : '');
      if (isBossBanner) {
        pityArea.appendChild(
          h('div', { class: 'bg-pity-item is-boss' + (bossSoft ? ' is-hot' : '') },
            h('div', { class: 'bg-pity-top' },
              h('span', { text: '👑 あと ' + bossRemain + 'かいで ボスかくてい！' + (bossSoft ? ' 🔥かくりつUPちゅう' : '') }),
              h('b', { text: pity.boss + ' / ' + PITY_BOSS_MAX })),
            h('div', { class: 'bg-pity-track is-boss-track' },
              h('div', { class: 'bg-pity-fill is-boss', style: 'transform:scaleX(' + (bossPct / 100).toFixed(4) + ')' }))));
      }
      append(pityArea, [
        h('div', { class: 'bg-pity-item is-ur' + (urSoft ? ' is-hot' : '') },
          h('div', { class: 'bg-pity-top' },
            h('span', { text: '🌈 あと ' + urRemain + 'かいで かならず UR！' + (urSoft ? ' 🔥UPちゅう' : '') }),
            h('b', { text: pity.ur + ' / ' + PITY_UR_MAX })),
          h('div', { class: 'bg-pity-track' },
            h('div', { class: 'bg-pity-fill is-ur', style: 'transform:scaleX(' + (urPct / 100).toFixed(4) + ')' }))),
        h('div', { class: 'bg-pity-item is-lr' + (lrSoft ? ' is-hot' : '') },
          h('div', { class: 'bg-pity-top' },
            h('span', { text: '👑 あと ' + lrRemain + 'かいで かならず LR！' + (lrSoft ? ' 🔥ちょうUP' : '') }),
            h('b', { text: pity.lr + ' / ' + PITY_LR_MAX })),
          h('div', { class: 'bg-pity-track' },
            h('div', { class: 'bg-pity-fill is-lr', style: 'transform:scaleX(' + (lrPct / 100).toFixed(4) + ')' })))
      ]);

      // 5. 召喚ボタン群（P2-8：バッジはボタン上外側ラッパーに配置し文字重なりゼロ）
      var useNormalTicket = tk.normal >= 1;
      var canSingle = useNormalTicket || jewels >= 100;

      var tenCurrency = tk.ten >= 1 ? 'ten_ticket' : (jewels >= 1000 ? 'jewel' : (tk.normal >= 10 ? 'ticket' : 'jewel'));
      var canTen = tk.ten >= 1 || jewels >= 1000 || tk.normal >= 10;
      var tenSub = tk.ten >= 1 ? '🎟️ 10れんチケット ×1' : (jewels >= 1000 || tk.normal < 10 ? '💎 1,000 ジュエル' : '🎫 チケット ×10');

      var singleBtn = h('button', {
        class: 'bg-pull-btn is-single' + (canSingle ? '' : ' is-lack'),
        disabled: busy,
        onclick: function () { executePull(1, useNormalTicket ? 'ticket' : 'jewel'); }
      },
        h('span', { class: 'bg-pbtn-main', text: '1かい ひく！' }),
        h('span', { class: 'bg-pbtn-cost', text: useNormalTicket ? '🎫 チケット 1まい' : '💎 100 ジュエル' }));

      var tenRibbonText = isBossBanner ? '👑 SRいじょう 1まい かくてい！（ボス 6%！）' : 'SRいじょう 1まい かくてい！';
      var tenBtn = h('button', {
        class: 'bg-pull-btn is-ten' + (isBossBanner ? ' is-boss-ten' : '') + (canTen ? '' : ' is-lack'),
        disabled: busy,
        onclick: function () { executePull(10, tenCurrency); }
      },
        h('span', { class: 'bg-pbtn-main', text: '10れん ガチャ！' }),
        h('span', { class: 'bg-pbtn-cost', text: tenSub }));

      var tenSlot = h('div', { class: 'bg-ten-wrap' },
        h('span', { class: 'bg-pbtn-ribbon' + (isBossBanner ? ' is-boss-ribbon' : ''), text: tenRibbonText }),
        tenBtn);

      var ssrBtn = h('button', {
        class: 'bg-pull-btn is-ssr-tk' + (tk.ssr > 0 ? ' is-ready' : ' is-lack'),
        disabled: busy || tk.ssr <= 0,
        onclick: function () { executePull(1, 'ssr_ticket'); }
      },
        h('span', { class: 'bg-pbtn-main', text: '🌟 SSRぜったいチケ' }),
        h('span', { class: 'bg-pbtn-cost', text: 'もちもの ' + tk.ssr + 'まい' }));

      var urBtn = h('button', {
        class: 'bg-pull-btn is-ur-tk' + (tk.ur > 0 ? ' is-ready' : ' is-lack'),
        disabled: busy || tk.ur <= 0,
        onclick: function () { executePull(1, 'ur_ticket'); }
      },
        h('span', { class: 'bg-pbtn-main', text: '🌈 URぜったいチケ' }),
        h('span', { class: 'bg-pbtn-cost', text: 'もちもの ' + tk.ur + 'まい' }));

      actionArea.innerHTML = '';
      append(actionArea, [
        h('div', { class: 'bg-pull-primary-row' },
          h('div', { class: 'bg-single-wrap' }, singleBtn),
          tenSlot),
        h('div', { class: 'bg-pull-ticket-row' }, ssrBtn, urBtn)
      ]);
    }

    draw();
    return {
      destroy: function () {
        setDramaMuteSafe(false);
        if (activeCleanup) { activeCleanup(); activeCleanup = null; }
        root.remove();
      },
      refresh: draw
    };
  }

  /* ============================================================
   * 7. ラッキー5まいシャッフル画面 (renderLuckyShuffleScreen)
   * ============================================================ */
  var RIVAL_FALLBACKS = [
    { name: 'ロボたろう', emoji: '🤖' },
    { name: 'ドラゴンマスター', emoji: '🐉' },
    { name: 'にんじゃはかせ', emoji: '🥷' },
    { name: 'ほしのプリンセス', emoji: '✨' }
  ];

  function extractBoardCards(board) {
    if (!board) return [];
    var arr = board.cards || board.cardIds || [];
    return arr.map(function (c) { return cardById(c); }).filter(Boolean);
  }

  function boardHeartCost(board, idx) {
    if (board && typeof board.heartCost === 'number') return board.heartCost;
    if (board && typeof board.cost === 'number') return board.cost;
    if (board && typeof board.hearts === 'number') return board.hearts;
    return [1, 2, 3, 2][idx] || 1;
  }

  function isBossGodBoard(board, cards) {
    if (board && (board.isBossGodBoard || board.tier === 'boss_god')) return true;
    return Array.isArray(cards) && cards.some(isBossCard);
  }

  function isGodBoard(board, cards) {
    if (isBossGodBoard(board, cards)) return true;
    if (board && (board.isGodBoard || board.tier === 'god' || board.kind === 'god')) return true;
    var lr = 0, ur = 0;
    cards.forEach(function (c) {
      if (c.rarity === 'LR') lr++;
      if (c.rarity === 'UR') ur++;
    });
    return lr >= 1 && ur >= 1;
  }

  function isBonusBoard(board) {
    return !!(board && (board.isBonusBoard || board.isGuaranteed || board.tier === 'bonus' || board.kind === 'bonus'));
  }

  function renderLuckyShuffleScreen(containerEl, onBack) {
    var root = mountScreen(containerEl, 'bg-shuffle-screen');
    var busy = false;
    var activeStageCleanup = null;

    function leave() {
      setDramaMuteSafe(false);
      if (activeStageCleanup) { activeStageCleanup(); activeStageCleanup = null; }
      root.remove();
      if (typeof onBack === 'function') onBack();
    }

    if (!ready()) {
      root.appendChild(h('div', { class: 'bg-empty-box' },
        h('p', { text: 'シャッフルの じゅんびが できなかったよ。 もういちど ひらいてね。' }),
        btn('もどる', 'is-gold', leave, '◀')));
      return { destroy: function () { setDramaMuteSafe(false); root.remove(); }, refresh: function () {} };
    }

    playBgmPack();

    var topRight = h('div', { class: 'bg-res-bar' });
    var header = h('header', { class: 'bg-head' },
      btn('もどる', 'is-back', function () { sfx('tap'); leave(); }, '◀'),
      h('h1', { text: 'ラッキー 5まい シャッフル' }),
      topRight);

    var toolBar = h('div', { class: 'bg-sh-toolbar' });
    var boardList = h('div', { class: 'bg-sh-boards' });
    append(root, [header, toolBar, boardList]);

    function ensureBoards() {
      var st = readState();
      var ls = st.lucky_shuffle || {};
      var hasValidBoards = Array.isArray(ls.boards) && ls.boards.length >= 4 &&
        ls.boards.every(function (b) { return b && (b.id || b.boardId); });
      if (hasValidBoards) return ls.boards;
      if (BCB.Gacha && typeof BCB.Gacha.generateShuffleBoards === 'function') {
        try {
          var gen = BCB.Gacha.generateShuffleBoards(st);
          var boards = (gen && gen.boards) || gen || [];
          if (Array.isArray(boards) && boards.length) {
            if (gen && gen.updates && gen.updates.lucky_shuffle) {
              BCB.Save.save(Object.assign({}, st, { lucky_shuffle: gen.updates.lucky_shuffle }));
            } else {
              var nextLs = Object.assign({}, ls, { boards: boards });
              BCB.Save.save(Object.assign({}, st, { lucky_shuffle: nextLs }));
            }
            return boards;
          }
        } catch (e) {}
      }
      return [];
    }

    function refillHeart() {
      if (busy) return;
      var st = readState();
      var ls = st.lucky_shuffle || { hearts: 0, max_hearts: 5 };
      var hearts = num(ls.hearts, 0);
      var maxH = num(ls.max_hearts, 5);
      var jewels = num(st.cross_jewels, 0);
      if (hearts >= maxH) {
        sfx('tap');
        showToast(root, '❤️ ハートは まんたんだよ！', 'ok');
        return;
      }
      if (jewels < HEART_REFILL_JEWEL) {
        sfx('ui_cancel');
        showToast(root, '💎 ジュエルが 50 たりないよ！ バトルすると ハート+1 かいふく するよ！', 'warn');
        return;
      }
      busy = true;
      var nextLs = Object.assign({}, ls, { hearts: Math.min(maxH, hearts + 1) });
      BCB.Save.save(Object.assign({}, st, {
        cross_jewels: jewels - HEART_REFILL_JEWEL,
        lucky_shuffle: nextLs
      }));
      sfx('select');
      vibrate(25);
      busy = false;
      draw();
      showToast(root, '❤️ ラッキーハートを +1 ほじゅう したよ！', 'ok');
    }

    function rerollBoards() {
      if (busy) return;
      var st = readState();
      var ls = st.lucky_shuffle || {};
      var left = num(ls.free_rerolls_left, 0);
      if (left <= 0) {
        sfx('ui_cancel');
        showToast(root, 'きょうの むりょう こうしんは おわりだよ。 バトルを 1かい あそぶと ボードが かわるよ！', 'warn');
        return;
      }
      if (!gachaReady() || typeof BCB.Gacha.generateShuffleBoards !== 'function') {
        showToast(root, 'ボードこうしんを じゅんびちゅう だよ！', 'warn');
        return;
      }
      busy = true;
      try {
        var gen = BCB.Gacha.generateShuffleBoards(st);
        var nextLs = (gen && gen.updates && gen.updates.lucky_shuffle)
          ? Object.assign({}, gen.updates.lucky_shuffle, { free_rerolls_left: Math.max(0, left - 1) })
          : Object.assign({}, ls, {
              boards: (gen && gen.boards) || gen || [],
              free_rerolls_left: Math.max(0, left - 1)
            });
        BCB.Save.save(Object.assign({}, st, { lucky_shuffle: nextLs }));
        sfx('card_flip');
        showToast(root, '🔄 4くみの ボードを あたらしく したよ！', 'ok');
      } catch (e) {
        showToast(root, 'こうしん できなかったよ。', 'warn');
      }
      busy = false;
      draw();
    }

    function tryChallengeBoard(boardIndex, board) {
      if (busy) return;
      if (!gachaReady() || typeof BCB.Gacha.playLuckyShuffle !== 'function') {
        showToast(root, 'シャッフルを じゅんびちゅう だよ！', 'warn');
        return;
      }
      var st = readState();
      var ls = st.lucky_shuffle || {};
      var hearts = num(ls.hearts, 0);
      var cost = boardHeartCost(board, boardIndex);

      if (hearts < cost) {
        var lack = cost - hearts;
        var needJewels = lack * HEART_REFILL_JEWEL;
        var jewels = num(st.cross_jewels, 0);
        openModal({
          label: 'ハートが たりないよ',
          cls: 'is-confirm',
          build: function (panel, close) {
            var canBuy = jewels >= needJewels;
              var closeBackBtn = btn('もどる', 'is-sub', function () { sfx('tap'); close(); });
              closeBackBtn.setAttribute('data-modal-close', '1');
              append(panel, [
                h('h2', { text: '❤️ ハートが あと ' + lack + 'こ たりないよ' }),
                h('p', {
                  class: 'bg-confirm-msg',
                  text: canBuy
                    ? '💎 ' + needJewels + ' ジュエルで ハートを ほじゅうして ちょうせん する？'
                    : 'バトルを 1かい あそぶと ハートが +1 かいふく するよ！'
                }),
                h('div', { class: 'bg-row' },
                  canBuy ? btn('💎 ' + needJewels + 'で ちょうせん！', 'is-gold is-big', function () {
                    sfx('select');
                    close();
                    startShuffleStage(boardIndex, board, true);
                  }) : null,
                  closeBackBtn)
              ]);
          }
        });
        return;
      }
      sfx('select');
      startShuffleStage(boardIndex, board, false);
    }

    /* ---------- シャッフル＆ピック演出ステージ（GameVFX統合・shuffle_spin接続） ---------- */
    function startShuffleStage(boardIndex, board, useJewelForHeart) {
      if (busy) return;
      busy = true;
      var calm = isReduced();
      var cards = extractBoardCards(board);
      if (cards.length < 5) {
        busy = false;
        showToast(root, 'ボードの カードが そろっていないよ。', 'warn');
        return;
      }
      cards = cards.slice(0, 5);
      preloadImageUrls(cards.map(cardImageSrc));

      var alive = true;
      var picked = false;
      var readyToPick = false;

      var bossGod = isBossGodBoard(board, cards);
      var god = isGodBoard(board, cards);
      var bonus = isBonusBoard(board);
      var overlay = h('div', {
        class: 'bg-sh-stage' + (bossGod ? ' is-boss-god' : god ? ' is-god' : bonus ? ' is-bonus' : '') + (calm ? ' is-calm' : '')
      });

      var title = h('h2', {
        class: 'bg-sh-stage-title',
        text: bossGod ? '👑 ボス・ゴッドボード シャッフル！！'
          : god ? '👑 ゴッドボード シャッフル！！'
          : bonus ? '🌟 ラッキー ボーナス シャッフル！'
          : '🃏 よく みててね… シャッフル！'
      });
      var subMsg = h('p', {
        class: 'bg-sh-stage-sub',
        text: bossGod ? 'さいきょう ボスカードいり！ この 5まいから 1まい ゲット！' : 'この 5まいから 1まい ゲットできるよ！'
      });

      var slotsWrap = h('div', { class: 'bg-sh-arena' });
      var slotNodes = [];
      for (var i = 0; i < 5; i++) {
        (function (idx) {
          var front = h('div', { class: 'bg-cface is-front' }, renderCard(cards[idx], { size: 'fill', kira: 1 }));
          var backImg = h('img', { class: 'bg-back-img', src: ASSET_BASE + 'ui/card_back.jpg', alt: '', draggable: 'false' });
          backImg.addEventListener('error', function () { backImg.remove(); });
          var flip = h('div', { class: 'bg-cflip is-flipped' },
            h('div', { class: 'bg-cface is-back' + (bossGod ? ' is-boss-back' : '') },
              h('span', { class: 'bg-back-q', text: '？' }),
              backImg),
            front);
          var badge = h('div', { class: 'bg-cbadges' });
          var cardBtn = h('button', {
            class: 'bg-sh-pickcard',
            style: '--slot:' + idx,
            disabled: true,
            'aria-label': (idx + 1) + 'ばんめの カードを えらぶ',
            onclick: function () { onPick(idx); }
          }, flip);
          var wrap = h('div', { class: 'bg-sh-pickslot', style: '--slot:' + idx }, cardBtn, badge);
          slotsWrap.appendChild(wrap);
          slotNodes.push({ idx: idx, wrap: wrap, btn: cardBtn, flip: flip, front: front, badge: badge });
        })(i);
      }

      var foot = h('div', { class: 'bg-sh-stage-foot' });
      append(overlay, [title, subMsg, slotsWrap, foot]);
      root.appendChild(overlay);

      activeStageCleanup = function () {
        alive = false;
        setDramaMuteSafe(false);
        vfxCall('clear');
        overlay.remove();
      };

      // シャッフルアニメ（3パターン：slide / cross / wave、shuffle_spin ステップ同期）
      var pattern = pick(['slide', 'cross', 'wave']);
      (async function runIntroShuffle() {
        await wait(calm ? 420 : 850);
        if (!alive) return;

        // 全5枚を裏返す
        sfx('card_flip');
        slotNodes.forEach(function (s) { s.flip.classList.remove('is-flipped'); });
        subMsg.textContent = 'シャッフルちゅう…！';
        await wait(calm ? 260 : 420);
        if (!alive) return;

        var steps = calm ? 2 : 5;
        var pos = [0, 1, 2, 3, 4];
        for (var k = 0; k < steps; k++) {
          if (!alive) return;
          if (pattern === 'slide') {
            var last = pos.pop(); pos.unshift(last);
          } else if (pattern === 'cross') {
            pos = [pos[4], pos[2], pos[0], pos[3], pos[1]];
          } else {
            pos = [pos[1], pos[3], pos[4], pos[0], pos[2]];
          }
          slotsWrap.classList.add('is-shuffling-' + pattern);
          slotNodes.forEach(function (s, idx2) {
            s.wrap.style.setProperty('--slot', String(pos[idx2]));
            var offsetX = (pos[idx2] - idx2) * 108;
            var offsetY = pattern === 'wave' ? Math.sin((idx2 + k) * 1.4) * 28 : (k % 2 ? -14 : 14);
            s.wrap.style.transform = 'translate3d(' + offsetX + '%, ' + offsetY + 'px, 0)';
          });
          sfx('shuffle_spin', { step: k, pattern: pattern });
          await wait(calm ? 180 : 210);
        }
        if (!alive) return;

        slotsWrap.classList.remove('is-shuffling-' + pattern);
        slotNodes.forEach(function (s) {
          s.wrap.style.transform = '';
        });
        await wait(calm ? 80 : 220);
        if (!alive) return;
        slotNodes.forEach(function (s) {
          s.btn.disabled = false;
          s.btn.classList.add('is-ready');
        });
        readyToPick = true;
        title.textContent = '✨ すきな 1まいを タップしよう！';
        subMsg.textContent = 'どれに する？ どきどき！';
      })();

      async function onPick(pickIndex) {
        if (!readyToPick || picked || !alive) return;
        picked = true;
        slotNodes.forEach(function (s) { s.btn.disabled = true; s.btn.classList.remove('is-ready'); });

        var stNow = readState();
        var snap = {
          cross_jewels: num(stNow.cross_jewels, 0),
          cross_shards: num(stNow.cross_shards, 0),
          shuffle_plays: num(stNow.lucky_shuffle && stNow.lucky_shuffle.total_plays, 0)
        };
        var reqBoardId = (board && (board.boardId || board.id)) || undefined;
        var reqGen = (board && typeof board.generation === 'number') ? board.generation : undefined;

        var res;
        try {
          res = BCB.Gacha.playLuckyShuffle({
            boardIndex: boardIndex,
            boardId: reqBoardId,
            boardGeneration: reqGen,
            pickIndex: pickIndex,
            useJewelForHeart: !!useJewelForHeart,
            save: stNow
          });
        } catch (err) {
          res = { ok: false, reason: 'error' };
        }

        if (!res || !res.ok) {
          sfx('ui_cancel');
          if (activeStageCleanup) { activeStageCleanup(); activeStageCleanup = null; }
          busy = false;
          showToast(root, (res && res.message) || 'シャッフル できなかったよ。 ハートを かくにん してね。', 'warn');
          draw();
          return;
        }

        applySaveIfNeeded(snap, res.updates);
        window.dispatchEvent(new CustomEvent('bcb:lucky-shuffle-done', { detail: res }));

        var revealedIds = Array.isArray(res.revealedAll) && res.revealedAll.length === 5
          ? res.revealedAll.slice()
          : cards.map(function (c) { return c.id; });
        var pickedCard = cardById(res.pickedCard) || cardById(revealedIds[pickIndex]) || cards[pickIndex];
        if (pickedCard) revealedIds[pickIndex] = pickedCard.id;

        var cr = res.cardResult || {};
        var isNew = !!cr.isNew;
        var bossHit = isBossCard(pickedCard);
        var stAfter = readState();
        var rec = pickedCard && stAfter.collection && stAfter.collection[pickedCard.id];
        var kiraAfter = num(cr.kiraAfter || cr.kiraLevel || cr.newKiraLevel || (rec && rec.kira_level), 1);
        var shardsGained = num(cr.shardsGained || cr.shards, 0);

        // 選んだ1枚をオープン！
        var chosenSlot = slotNodes[pickIndex];
        chosenSlot.front.innerHTML = '';
        chosenSlot.front.appendChild(renderCard(pickedCard, { size: 'fill', kira: kiraAfter }));
        chosenSlot.btn.setAttribute('data-rarity', pickedCard.rarity);
        chosenSlot.wrap.classList.add('is-picked');
        chosenSlot.flip.classList.add('is-flipped');

        var rareRank = RARITY_RANK[pickedCard.rarity] || 0;
        var br = chosenSlot.btn.getBoundingClientRect();
        var cx = br.left + br.width / 2;
        var cy = br.top + br.height / 2;

        if (bossHit && isNew) {
          sfx('boss_first_get');
          vfxCall('playBossGetCelebration', pickedCard.name, pickedCard.element, { calm: calm });
        } else if (bossHit) {
          sfx('boss_summon', { element: pickedCard.element });
          vfxCall('playPackExplosion', { rarity: 'BOSS', x: cx, y: cy });
        } else {
          sfx(rareRank >= 4 ? 'rarity_ur' : rareRank >= 3 ? 'rarity_ssr' : rareRank >= 2 ? 'rarity_sr' : 'card_flip');
          if (rareRank >= 3) {
            vfxCall('playPackExplosion', { rarity: pickedCard.rarity, x: cx, y: cy });
          } else {
            vfxCall('feedback', 1, cx, cy, { color: (RARITY_META[pickedCard.rarity] || RARITY_META.R).color });
          }
        }
        vibrate(rareRank >= 3 ? [30, 40, 60] : 25);

        chosenSlot.badge.innerHTML = '';
        if (isNew) chosenSlot.badge.appendChild(h('span', { class: 'bg-badge is-new', text: bossHit ? '👑 NEW!' : 'NEW!' }));
        else chosenSlot.badge.appendChild(h('span', { class: 'bg-badge is-kira', text: kiraAfter >= MAX_KIRA ? '👑 さいだい！' : ('★Lv' + kiraAfter) }));
        if (shardsGained > 0) chosenSlot.badge.appendChild(h('span', { class: 'bg-badge is-shard', text: '✨+' + shardsGained }));
        chosenSlot.badge.classList.add('is-on');

        title.textContent = (bossHit ? '👑 ボス「' : '🎉 ') + pickedCard.name + (bossHit ? '」を ゲット！！' : ' を ゲット！！');
        subMsg.textContent = 'のこりの 4まいも オープン！';

        await wait(calm ? 320 : 580);
        if (!alive) return;

        var missedHigh = null;
        slotNodes.forEach(function (s, idx3) {
          if (idx3 === pickIndex) return;
          var c = cardById(revealedIds[idx3]) || cards[idx3];
          if (!c) return;
          s.front.innerHTML = '';
          s.front.appendChild(renderCard(c, { size: 'fill', kira: 1 }));
          s.wrap.classList.add('is-missed');
          s.flip.classList.add('is-flipped');
          if ((RARITY_RANK[c.rarity] || 0) >= 4 && (!missedHigh || (RARITY_RANK[c.rarity] || 0) > (RARITY_RANK[missedHigh.rarity] || 0))) {
            missedHigh = c;
          }
        });
        sfx('card_flip');

        if (bossHit) {
          subMsg.textContent = 'さいきょうの ボスカードを ひきあてた！！ だいしょうり！！';
        } else if (missedHigh && rareRank < 4) {
          subMsg.textContent = 'うわー！ べつの ばしょに ' + missedHigh.rarity + '「' + missedHigh.name + '」が いたよ！';
        } else if (rareRank >= 4) {
          subMsg.textContent = 'すごすぎる！！ ちょうレア だいせいかい！！';
        } else {
          subMsg.textContent = 'やったね！ つぎの ボードにも ちょうせん しよう！';
        }

        chosenSlot.btn.disabled = false;
        chosenSlot.btn.onclick = function () { sfx('tap'); openCardPreviewModal(pickedCard, kiraAfter); };

        var backBtn = btn('ボードに もどる', 'is-gold is-big', function () {
          backBtn.disabled = true;
          sfx('tap');
          if (activeStageCleanup) { activeStageCleanup(); activeStageCleanup = null; }
          busy = false;
          draw();
        }, '✔');
        foot.innerHTML = '';
        foot.appendChild(backBtn);
        try { backBtn.focus({ preventScroll: true }); } catch (e) {}
      }
    }

    function draw() {
      var st = readState();
      var jewels = num(st.cross_jewels, 0);
      var ls = st.lucky_shuffle || { hearts: 5, max_hearts: 5, free_rerolls_left: 3, miss_streak: 0 };
      var hearts = num(ls.hearts, 0);
      var maxHearts = num(ls.max_hearts, 5);
      var rerolls = num(ls.free_rerolls_left, 0);
      var missStreak = num(ls.miss_streak, 0);
      var boards = ensureBoards();

      topRight.innerHTML = '';
      append(topRight, [
        h('span', { class: 'bg-res-pill is-heart', 'aria-label': 'ラッキーハート ' + hearts + ' / ' + maxHearts }, '❤️ ' + hearts + ' / ' + maxHearts),
        h('span', { class: 'bg-res-pill is-jewel', 'aria-label': 'クロスジュエル ' + jewels }, '💎 ' + jewels)
      ]);

      toolBar.innerHTML = '';
      var heartsVisual = '';
      for (var i = 0; i < maxHearts; i++) heartsVisual += i < hearts ? '❤️' : '🤍';

      var refillBtn = btn('💎 50で ❤️+1', 'is-heart-add', refillHeart);
      if (hearts >= maxHearts) refillBtn.disabled = true;

      var rerollBtn = btn('むりょう こうしん（のこり ' + rerolls + '）', 'is-util', rerollBoards, '🔄');
      if (rerolls <= 0) rerollBtn.disabled = true;

      append(toolBar, [
        h('div', { class: 'bg-sh-heartbox' },
          h('span', { class: 'bg-sh-hearts-ico', text: heartsVisual }),
          h('small', { text: 'バトル1かいで ❤️+1 かいふく！' })),
        h('div', { class: 'bg-sh-actions' },
          refillBtn,
          rerollBtn,
          h('span', {
            class: 'bg-streak-pill' + (missStreak >= 2 ? ' is-soon' : ''),
            text: missStreak >= 3 ? '🌟 ボーナス ボード とうじょうちゅう！' : 'ラッキー ボーナスまで ' + missStreak + ' / 3'
          }))
      ]);

      boardList.innerHTML = '';
      if (!boards.length) {
        boardList.appendChild(h('div', { class: 'bg-empty-box' },
          h('p', { text: 'ボードを じゅんびちゅう だよ。 こうしん ボタンを おしてみてね。' })));
        return;
      }

      boards.slice(0, 4).forEach(function (board, idx) {
        var bCards = extractBoardCards(board);
        var cost = boardHeartCost(board, idx);
        var bossGod = isBossGodBoard(board, bCards);
        var god = isGodBoard(board, bCards);
        var bonus = isBonusBoard(board);
        var rival = RIVAL_FALLBACKS[idx % RIVAL_FALLBACKS.length];
        var rivalName = board.rivalName || board.ownerName || board.title || rival.name;
        var rivalEmoji = board.rivalEmoji || board.emoji || rival.emoji;
        var tierLabel = bossGod ? '👑 ボス・ゴッドボード！！'
          : god ? '👑 ゴッドボード！！'
          : bonus ? '🌟 ラッキー ボーナス！'
          : (board.tierLabel || board.label || ['カジュアル', 'チャンス', 'ハイレア', 'スペシャル'][idx]);
        if (typeof tierLabel === 'string' && tierLabel.indexOf('\u4fdd\u8a3c') >= 0) {
          tierLabel = '🌟 ラッキー ボーナス！';
        }

        var heartIcons = '';
        for (var k = 0; k < cost; k++) heartIcons += '❤️';

        var cardRow = h('div', { class: 'bg-sh-cardrow' },
          bCards.slice(0, 5).map(function (c) {
            return h('button', {
              class: 'bg-sh-mini',
              'aria-label': c.name + ' の しょうさい',
              onclick: function () { sfx('tap'); openCardPreviewModal(c, 1); }
            }, renderCard(c, { size: 'fill', kira: 1 }));
          }));

        var isPlayed = board.played === true;
        var challengeBtn = h('button', {
          class: 'bg-btn is-challenge ' + (isPlayed ? 'is-sub' : (bossGod ? 'is-boss-god-btn' : god ? 'is-god-btn' : bonus ? 'is-bonus-btn' : 'is-gold')),
          disabled: busy || isPlayed,
          onclick: function () { tryChallengeBoard(idx, board); }
        },
          h('span', { class: 'bg-ch-main', text: isPlayed ? '✓ プレイずみ' : 'ちょうせん！' }),
          h('span', { class: 'bg-ch-cost', text: isPlayed ? 'こうしん で あたらしく' : (heartIcons + ' (' + cost + ')') }));

        boardList.appendChild(h('article', {
          class: 'bg-sh-board' + (bossGod ? ' is-boss-god' : god ? ' is-god' : '') + (bonus ? ' is-bonus' : '')
        },
          h('div', { class: 'bg-sh-bhead' },
            h('span', { class: 'bg-sh-rival', text: rivalEmoji + ' ' + rivalName + ' の 5まい' }),
            h('span', {
              class: 'bg-sh-tier' + (bossGod ? ' is-boss-god' : god ? ' is-god' : bonus ? ' is-bonus' : ''),
              text: tierLabel
            })),
          h('div', { class: 'bg-sh-bbody' },
            cardRow,
            challengeBtn)));
      });
    }

    draw();
    return {
      destroy: function () {
        setDramaMuteSafe(false);
        if (activeStageCleanup) { activeStageCleanup(); activeStageCleanup = null; }
        root.remove();
      },
      refresh: draw
    };
  }

  /* ============================================================
   * 8. スタイル定義（すべて bg- 接頭辞・SVG不使用・60fps＆56px以上準拠）
   * ============================================================ */
  function injectStyle() {
    if (document.getElementById('bcb-gacha-style')) return;
    document.head.appendChild(h('style', { id: 'bcb-gacha-style', text: CSS }));
  }

  var CSS = [
    /* 土台・共通 */
    '.bg-root{--bg-ink:#090d22;--bg-surf:#131b3d;--bg-acc:#ffb81c;position:absolute;inset:0;width:100%;height:100%;height:100dvh;box-sizing:border-box;padding:calc(14px + env(safe-area-inset-top,0px)) calc(18px + env(safe-area-inset-right,0px)) calc(14px + env(safe-area-inset-bottom,0px)) calc(18px + env(safe-area-inset-left,0px));overflow:hidden;display:flex;flex-direction:column;gap:10px;color:#fff;background:radial-gradient(120% 85% at 50% 0%,#1f2e6d 0%,#0f1638 52%,#070b1e 100%);font-family:"Noto Sans JP","Hiragino Sans",Roboto,sans-serif;font-weight:700;font-size:17px;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent;touch-action:none}',
    '.bg-root *{box-sizing:border-box}.bg-root h1,.bg-root h2,.bg-root h3,.bg-root p,.bg-root blockquote{margin:0;padding:0}',
    ':where(.bg-root) :where(button){font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}',
    '.bg-root :focus-visible{outline:4px solid #fff;outline-offset:3px}',
    '.bg-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}',

    /* ヘッダー＆リソース */
    '.bg-head{display:flex;align-items:center;gap:14px;min-height:58px;flex:none}',
    '.bg-head h1{flex:1;font-size:clamp(20px,2.8vw,30px);font-weight:900;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.bg-res-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}',
    '.bg-res-pill{min-height:44px;padding:6px 14px;border-radius:99px;background:#090e27;border:3px solid #3c53a8;font-size:19px;font-weight:900;display:inline-flex;align-items:center;gap:4px;font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.bg-res-pill.is-jewel{border-color:#3ec8ff;color:#b8edff}',
    '.bg-res-pill.is-ticket{border-color:#ffb81c;color:#ffe694}',
    '.bg-res-pill.is-ten{border-color:#ff66cc;color:#ffc4ee}',
    '.bg-res-pill.is-shard{border-color:#f5a623;color:#ffe0a3}',
    '.bg-res-pill.is-heart{border-color:#ff4f7b;color:#ffb8ca}',

    /* ボタン共通（56px以上・即時押下フィードバック） */
    '.bg-btn{min-height:56px;min-width:56px;padding:8px 18px;border-radius:16px;background:#25357d;box-shadow:0 5px 0 #101742;font-size:19px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:8px;line-height:1.15;transition:transform 100ms ease-out}',
    '.bg-btn:active:not(:disabled){transform:translateY(4px) scale(.97);box-shadow:0 1px 0 #101742}',
    '.bg-btn.is-gold{background:linear-gradient(180deg,#ffe054,#f5a611);color:#1a1000;box-shadow:0 5px 0 #945d00}',
    '.bg-btn.is-gold:active:not(:disabled){box-shadow:0 1px 0 #945d00}',
    '.bg-btn.is-sub{background:#344073;color:#e5ecff;box-shadow:0 5px 0 #192045}',
    '.bg-btn.is-big{min-height:68px;min-width:230px;font-size:22px;padding:10px 28px}',
    '.bg-btn.is-tear-big{min-height:68px;min-width:min(360px,92%);font-size:23px;padding:12px 28px;border:3px solid #fff3b0}',
    '.bg-btn.is-back{padding:8px 18px;font-size:19px}',
    '.bg-btn.is-util{min-height:56px;padding:6px 16px;font-size:17px;background:#192861;border:2px solid #5976d9;box-shadow:0 4px 0 #0d153b}',
    '.bg-btn.is-shard-btn{border-color:#ffb81c;background:#3b2708;color:#ffe299}',
    '.bg-btn.is-skip{min-height:56px;padding:6px 18px;font-size:18px;background:rgba(15,22,56,.88);border:2px solid #96a8eb;box-shadow:none}',
    '.bg-btn:disabled{background:#343b5c!important;color:#97a0c4!important;border-color:#4b5278!important;box-shadow:none!important;cursor:default}',
    '.bg-ico{font-size:1.15em;line-height:1}',
    '@media (hover:hover) and (pointer:fine){.bg-btn:hover:not(:disabled){filter:brightness(1.08)}.bg-pull-btn:hover:not(:disabled){filter:brightness(1.08);transform:translateY(-2px)}.bg-btab:hover{filter:brightness(1.12)}}',

    /* 横スクロール端見え工夫 */
    '.bg-scroll-wrap{position:relative;min-width:0}',
    '.bg-scroll-wrap::after{content:"";position:absolute;top:0;right:0;bottom:0;width:36px;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(15,22,56,.92))}',
    '.bg-modal-panel .bg-scroll-wrap::after{background:linear-gradient(90deg,transparent,rgba(22,33,87,.95))}',

    /* カードボックス（BCB.UI.renderCardElement 互換ラッパー＆BOSS王冠上切れ防止） */
    '.bg-cardbox{position:relative;width:100%;aspect-ratio:5/7;container-type:inline-size;border-radius:7cqw;overflow:visible}',
    '.bg-cardbox.is-back{overflow:hidden}',
    '.bg-cardbox>*{width:100%!important;height:100%!important;max-width:none!important;margin:0!important;word-break:normal;overflow-wrap:normal}',
    '.bg-cardbox .bx-power{white-space:nowrap}',
    '.bg-cardbox.is-boss-card{box-shadow:0 0 0 2px #ffd04d,0 0 18px rgba(255,30,86,.65)}',
    '.bg-cardbox[data-kira="2"]::after,.bg-cardbox[data-kira="3"]::after,.bg-cardbox[data-kira="4"]::after,.bg-cardbox[data-kira="5"]::after{content:"";position:absolute;inset:0;z-index:4;pointer-events:none;border-radius:7cqw}',
    '.bg-cardbox[data-kira="2"]::after{box-shadow:inset 0 0 0 3px rgba(226,238,255,.7);background:linear-gradient(125deg,transparent 30%,rgba(255,255,255,.32) 48%,transparent 62%)}',
    '.bg-cardbox[data-kira="3"]::after{box-shadow:inset 0 0 0 3px #ffd84d;background:linear-gradient(125deg,transparent 25%,rgba(255,222,90,.36) 48%,transparent 65%)}',
    '.bg-cardbox[data-kira="4"]::after{box-shadow:inset 0 0 0 4px #ff7ae5,0 0 12px rgba(255,122,229,.65);background:linear-gradient(120deg,rgba(80,220,255,.2),rgba(255,102,204,.22),rgba(255,224,102,.2))}',
    '.bg-cardbox[data-kira="5"]::after{box-shadow:0 0 12px rgba(255,215,0,.62),0 0 22px rgba(56,249,215,.4),0 0 30px rgba(255,46,99,.38);background:linear-gradient(125deg,transparent 26%,rgba(255,255,255,.16) 45%,rgba(190,248,255,.15) 52%,transparent 70%)}',
    '.bg-cardbox[data-kira="5"]:has(>.bg-fb-card)::after{box-shadow:inset 0 0 0 3px rgba(255,232,122,.92),0 0 14px rgba(255,215,0,.68),0 0 26px rgba(255,46,99,.52);background:linear-gradient(125deg,rgba(255,46,99,.18),rgba(255,215,0,.16) 28%,rgba(56,249,215,.16) 54%,rgba(63,200,255,.18) 78%,rgba(199,125,255,.18))}',
    '.bg-back-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;pointer-events:none}',
    '.bg-fb-card{position:relative;width:100%;height:100%;overflow:hidden;border-radius:7cqw;border:3cqw solid #4da6ff;background:#101742}',
    '.bg-fb-card[data-rarity=N]{border-color:#9fb0c7}.bg-fb-card[data-rarity=SR]{border-color:#c07bff}.bg-fb-card[data-rarity=SSR]{border-color:#ffc83d}.bg-fb-card[data-rarity=UR]{border-color:#ff66cc}.bg-fb-card[data-rarity=LR]{border-color:#ff3868}.bg-fb-card[data-rarity=BOSS]{border-color:#ffd04d;box-shadow:inset 0 0 14px rgba(255,30,86,.7)}',
    '.bg-fb-ph{position:absolute;inset:0;display:grid;place-items:center;font-size:44cqw}.bg-fb-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}',
    '.bg-fb-cost{position:absolute;left:2cqw;top:2cqw;width:21cqw;height:21cqw;border-radius:50%;display:grid;place-items:center;background:#0b6cff;border:1.5cqw solid #fff;font-size:13cqw;font-weight:900;color:#fff}',
    '.bg-fb-elem{position:absolute;right:2cqw;top:2cqw;width:19cqw;height:19cqw;border-radius:50%;display:grid;place-items:center;font-size:12cqw;border:1.5cqw solid #fff}',
    '.bg-fb-foot{position:absolute;left:0;right:0;bottom:0;padding:8cqw 3cqw 3cqw;display:grid;grid-template-columns:auto 1fr;align-items:end;background:linear-gradient(transparent,rgba(6,9,32,.94) 38%)}',
    '.bg-fb-rar{font-size:10cqw;font-weight:900;color:#ffe680}.bg-fb-pow{font-size:18cqw;font-weight:900;text-align:right}.bg-fb-name{grid-column:1/3;font-size:8.4cqw;text-align:center;line-height:1.15}',

    /* ガチャメイン画面 */
    '.bg-gacha-main{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none}',
    '.bg-gacha-main::-webkit-scrollbar{display:none}',
    '.bg-btabs-wrap{flex:none}',
    '.bg-btabs{display:flex;gap:8px;overflow-x:auto;touch-action:pan-x;padding-right:28px;scrollbar-width:none}',
    '.bg-btabs::-webkit-scrollbar{display:none}',
    '.bg-btab{flex:1 0 132px;min-height:56px;padding:6px 12px;border-radius:14px;background:#192459;border:2px solid #354794;font-size:clamp(14px,1.55vw,17px);font-weight:900;line-height:1.15;white-space:nowrap;transition:transform 100ms ease-out,background 140ms}',
    '.bg-btab.is-boss-tab{background:linear-gradient(135deg,#38071b,#190514);border-color:#ffd04d;color:#ffe89e}',
    '.bg-btab:active{transform:scale(.97)}',
    '.bg-btab.is-on{background:var(--bg-acc);color:#120d00;border-color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.38)}',
    '.bg-btab.is-boss-tab.is-on{background:linear-gradient(135deg,#ffd04d,#ff2e63);color:#1c0410;border-color:#fff6c4;box-shadow:0 0 18px rgba(255,30,86,.55)}',

    /* 未開封ごほうびパック箱の開封導線 */
    '.bg-pending-bar{flex:none;display:flex}',
    '.bg-pending-btn{width:100%;min-height:60px;padding:10px 18px;border-radius:18px;display:flex;align-items:center;justify-content:center;gap:10px;background:linear-gradient(95deg,#ffe259 0%,#ff9f0a 52%,#ff5e3a 100%);color:#230c00;border:3px solid #fff7c2;box-shadow:0 5px 0 #8a3c00,0 0 22px rgba(255,196,38,.45);font-size:clamp(17px,2.1vw,22px);font-weight:900;line-height:1.2;transition:transform 100ms ease-out,box-shadow 100ms ease-out}',
    '.bg-pending-btn:active:not(:disabled){transform:translateY(4px) scale(.98);box-shadow:0 1px 0 #8a3c00}',
    '.bg-pending-btn:disabled{opacity:.55;box-shadow:none;cursor:default}',
    '.bg-pending-ico{font-size:1.3em;line-height:1}.bg-pending-text{flex:0 1 auto;text-align:center}.bg-pending-arrow{font-size:.95em;opacity:.85}',
    '.bg-reward-pack-host{position:absolute;inset:0;z-index:60;background:#070b1e}',

    '.bg-carousel{flex:1;min-height:224px;touch-action:pan-y;display:flex}',
    '.bg-hero-banner{position:relative;flex:1;border-radius:24px;padding:16px 66px;display:grid;grid-template-columns:1.04fr 1.06fr;align-items:center;gap:14px;overflow:hidden;border:4px solid var(--bacc);background:radial-gradient(90% 110% at 82% 50%,var(--b2) 0%,var(--b1) 55%,var(--b3) 100%);box-shadow:0 14px 36px rgba(0,0,0,.45)}',
    '.bg-hero-banner.is-boss-banner{border-color:#ffd04d;box-shadow:0 0 30px rgba(255,30,86,.45),inset 0 0 28px rgba(255,208,77,.18)}',
    '.bg-hero-banner::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(-30deg,rgba(255,255,255,.04) 0 14px,transparent 14px 34px);pointer-events:none}',
    '.bg-hero-info{position:relative;z-index:2;display:grid;gap:8px;align-content:center}',
    '.bg-hero-pill{justify-self:start;padding:5px 14px;border-radius:99px;background:var(--bacc);color:#120d00;font-size:15px;font-weight:900;box-shadow:0 3px 10px rgba(0,0,0,.35)}',
    '.bg-hero-banner.is-boss-banner .bg-hero-pill{background:linear-gradient(90deg,#ffd04d,#ff2e63);color:#fff;border:2px solid #fff5c4}',
    '.bg-hero-title{font-size:clamp(21px,3vw,33px);font-weight:900;line-height:1.18;text-shadow:0 4px 12px rgba(0,0,0,.55)}',
    '.bg-hero-desc{font-size:clamp(14px,1.6vw,17px);color:#e8eeff;line-height:1.38}',
    '.bg-hero-util-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:2px}',
    '.bg-hero-showcase{position:relative;z-index:2;height:100%;min-height:204px;padding:12px 4px 10px;display:flex;align-items:center;justify-content:center}',
    '.bg-hero-packbadge{position:relative;z-index:5;flex:none;width:clamp(114px,31%,138px);aspect-ratio:5/7;border-radius:14px;overflow:hidden;border:3px solid rgba(255,244,196,.95);box-shadow:0 14px 32px rgba(0,0,0,.74),0 0 24px rgba(255,196,38,.42);transform:rotate(-4deg);pointer-events:none}',
    '.bg-hero-banner.is-boss-banner .bg-hero-packbadge{border-color:#ffd04d;box-shadow:0 16px 36px rgba(0,0,0,.8),0 0 30px rgba(255,30,86,.68)}',
    '.bg-hero-packbadge::after{content:"";position:absolute;inset:0;background:linear-gradient(125deg,rgba(255,255,255,.26) 0%,transparent 38%,transparent 72%,rgba(255,255,255,.12) 100%);pointer-events:none}',
    '.bg-hero-packimg{width:100%;height:100%;object-fit:cover;display:block}',
    '.bg-hero-fan{position:relative;z-index:2;display:flex;align-items:center;margin-left:-24px;padding-top:14px}',
    '.bg-hero-card{position:relative;flex:none;width:clamp(84px,9.2vw,112px);transition:transform 140ms ease-out;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55))}',
    '.bg-hero-card.pos-0{transform:rotate(-6deg) translateY(4px) scale(.94);z-index:2}',
    '.bg-hero-card.pos-1{margin-left:-22px;transform:translateY(-6px) scale(1.04);z-index:3}',
    '.bg-hero-card.pos-2{margin-left:-22px;transform:rotate(9deg) translateY(6px) scale(.92);z-index:1}',
    '.bg-hero-card:active{transform:scale(1.06)!important;z-index:6}',
    '.bg-nav-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:4;width:56px;height:68px;border-radius:16px;background:rgba(9,13,34,.75);border:2px solid rgba(255,255,255,.35);font-size:24px;font-weight:900;display:grid;place-items:center}',
    '.bg-nav-arrow.is-prev{left:8px}.bg-nav-arrow.is-next{right:8px}',
    '.bg-nav-arrow:active{transform:translateY(-50%) scale(.94)}',
    '.bg-dots{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;gap:2px;z-index:3}',
    '.bg-dot{width:24px;height:10px;border-radius:99px;background:rgba(255,255,255,.35);transform-origin:center;transform:scaleX(.42);transition:transform .18s ease-out,background .18s}',
    '.bg-dot.is-on{transform:scaleX(1);background:var(--bacc)}',

    /* 天井バー（ボスバナー専用40かい強調） */
    '.bg-pity-bar{display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none}',
    '.bg-pity-item{padding:9px 14px;border-radius:16px;background:#0d1436;border:2px solid #30418a;display:grid;gap:5px}',
    '.bg-pity-item.is-boss{grid-column:1 / -1;padding:11px 16px;background:linear-gradient(90deg,#2c0618,#19051a 60%,#331d05);border:3px solid #ffd04d;box-shadow:0 0 18px rgba(255,30,86,.35)}',
    '.bg-pity-item.is-boss .bg-pity-top{font-size:clamp(16px,2vw,21px);color:#fff2b3}',
    '.bg-pity-item.is-hot{border-color:#ff9d1c;background:#261809}',
    '.bg-pity-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:clamp(13px,1.5vw,16px);font-weight:900}',
    '.bg-pity-top b{font-variant-numeric:tabular-nums;color:#ffe680;white-space:nowrap}',
    '.bg-pity-track{height:11px;border-radius:99px;background:#1c2654;overflow:hidden}',
    '.bg-pity-track.is-boss-track{height:15px;background:#2b0c1c}',
    '.bg-pity-fill{width:100%;height:100%;border-radius:99px;transform-origin:left center;transform:scaleX(0);transition:transform .35s ease-out}',
    '.bg-pity-fill.is-ur{background:linear-gradient(90deg,#ff66cc,#ffd84d)}',
    '.bg-pity-fill.is-lr{background:linear-gradient(90deg,#ff3868,#ffb81c,#4dff9a)}',
    '.bg-pity-fill.is-boss{background:linear-gradient(90deg,#ff1e56,#ffb800,#fff2a8)}',

    /* 召喚ボタン群（P2-8：バッジを上外側に独立配置し重なり完全防止） */
    '.bg-actions{display:grid;gap:8px;flex:none}',
    '.bg-pull-primary-row{display:grid;grid-template-columns:1fr 1.35fr;gap:12px;align-items:end}',
    '.bg-single-wrap{display:flex;flex-direction:column;justify-content:flex-end}',
    '.bg-ten-wrap{display:flex;flex-direction:column;align-items:stretch;gap:4px}',
    '.bg-pbtn-ribbon{align-self:center;padding:3px 14px;border-radius:99px;background:#e01e4a;color:#fff;font-size:13px;font-weight:900;line-height:1.25;box-shadow:0 2px 6px rgba(0,0,0,.4);white-space:nowrap}',
    '.bg-pbtn-ribbon.is-boss-ribbon{background:linear-gradient(90deg,#ff1e56,#b50938);border:2px solid #ffd04d;color:#fff5c4}',
    '.bg-pull-ticket-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.bg-pull-btn{position:relative;min-height:68px;padding:10px 16px;border-radius:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-weight:900;transition:transform 100ms ease-out,box-shadow 100ms ease-out}',
    '.bg-pull-btn:active:not(:disabled){transform:translateY(4px) scale(.98)}',
    '.bg-pull-btn.is-single{background:linear-gradient(180deg,#2d8dff,#1559c7);box-shadow:0 5px 0 #0a2e73;color:#fff}',
    '.bg-pull-btn.is-ten{background:linear-gradient(180deg,#ffe14d,#f59300);box-shadow:0 5px 0 #8f4e00;color:#1b0d00}',
    '.bg-pull-btn.is-ten.is-boss-ten{background:linear-gradient(135deg,#ffd04d,#ff5526 58%,#d9164d);color:#fff;border:2px solid #fff3b0;box-shadow:0 5px 0 #6b0823;text-shadow:0 2px 4px rgba(0,0,0,.45)}',
    '.bg-pull-btn.is-ssr-tk{min-height:58px;background:linear-gradient(180deg,#523809,#382504);border:3px solid #ffc83d;box-shadow:0 4px 0 #1f1402;color:#ffe79e}',
    '.bg-pull-btn.is-ssr-tk.is-ready{background:linear-gradient(180deg,#ffd84d,#e39000);color:#1b0d00;border-color:#fff5c4}',
    '.bg-pull-btn.is-ur-tk{min-height:58px;background:linear-gradient(180deg,#47143b,#2e0b26);border:3px solid #ff66cc;box-shadow:0 4px 0 #1c0617;color:#ffc4ee}',
    '.bg-pull-btn.is-ur-tk.is-ready{background:linear-gradient(115deg,#ff4d8d,#ffb81c 50%,#4de1ff);color:#120718;border-color:#fff}',
    '.bg-pull-btn.is-lack{opacity:.72}',
    '.bg-pull-btn:disabled{opacity:.48;box-shadow:none;cursor:default}',
    '.bg-pbtn-main{font-size:clamp(18px,2.3vw,24px);line-height:1.15}',
    '.bg-pbtn-cost{font-size:15px;opacity:.94;font-variant-numeric:tabular-nums}',

    /* 開封ステージ */
    '.bg-pull-stage{position:absolute;inset:0;z-index:40;padding:calc(16px + env(safe-area-inset-top,0px)) 20px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;justify-content:space-between;overflow:hidden;overflow:clip;background:radial-gradient(100% 90% at 50% 45%,#202e75 0%,#0b102d 65%,#040714 100%)}',
    '.bg-pull-stage.is-boss-stage{background:radial-gradient(100% 90% at 50% 45%,#520a24 0%,#180414 60%,#050108 100%)}',
    '.bg-rays{position:absolute;left:50%;top:50%;width:200vmax;height:200vmax;margin:-100vmax;opacity:.14;background:repeating-conic-gradient(#fff 0 6deg,transparent 6deg 18deg);animation:bg-spin 55s linear infinite;pointer-events:none}',
    '.bg-rays.is-fast{animation-duration:16s;opacity:.24}',
    '.is-calm .bg-rays{animation:none}',
    '.bg-pull-top{position:relative;z-index:6;width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '.bg-pull-title{font-size:clamp(22px,3vw,30px);font-weight:900}',
    '.bg-pull-center{position:relative;z-index:4;flex:1;width:100%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none}.bg-pull-center::-webkit-scrollbar{display:none}',
    '.bg-pull-foot{position:relative;z-index:6;min-height:106px;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:8px}',
    '.bg-pull-help{text-align:center;display:grid;gap:2px}.bg-pull-help b{font-size:clamp(18px,2.2vw,22px)}.bg-pull-help span{color:#cbd6ff;font-size:15px}',
    '.bg-sum-line{font-size:18px;font-weight:900;color:#ffe680;text-align:center}',
    '.bg-skip-celeb{min-height:56px;padding:10px 22px;border-radius:16px;background:linear-gradient(90deg,#ff3868,#ffb81c);color:#fff;border:3px solid #fff3b0;font-size:18px;font-weight:900;box-shadow:0 6px 24px rgba(255,56,104,.55);animation:bg-pop .28s ease-out}',
    '.bg-skip-celeb.is-boss-celeb{background:linear-gradient(90deg,#2b0416,#b80d3a 50%,#d98c00);border-color:#ffd04d;color:#fff6c4}',

    /* 本物パックアート スワイプパック */
    '.bg-pack{--dir:1;position:relative;height:min(48dvh,410px);aspect-ratio:5/7;touch-action:none;cursor:grab;animation:bg-drop .48s cubic-bezier(.2,.9,.3,1.2);filter:drop-shadow(0 18px 28px rgba(0,0,0,.65))}',
    '.bg-pack.is-boss-pack{filter:drop-shadow(0 0 26px rgba(255,30,86,.55)) drop-shadow(0 18px 28px rgba(0,0,0,.7))}',
    '.bg-pack.is-tapped{animation:bg-nudge .2s}',
    '.bg-pack.is-charged:not(.is-open){animation:bg-pack-vibe .12s linear infinite}',
    '.is-calm .bg-pack.is-charged{animation:none}',
    '.bg-foil{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:24% 8% 8%;border-radius:12px;overflow:hidden;background-size:cover;background-position:center;background-repeat:no-repeat;box-shadow:inset 0 0 0 2px rgba(255,255,255,.32)}',
    '.bg-foil.is-royal{background-color:#153675}',
    '.bg-foil.is-emerald{background-color:#0f5c4a}',
    '.bg-foil.is-crimson{background-color:#5e0e29}',
    '.bg-foil.is-daily{background-color:#4d2508}',
    '.bg-foil.is-boss{background-color:#1c0512;box-shadow:inset 0 0 0 3px rgba(255,208,77,.85)}',
    '.bg-foil::before,.bg-foil::after{content:"";position:absolute;left:0;right:0;height:6%;background:repeating-linear-gradient(90deg,rgba(12,18,52,.42) 0 3px,rgba(255,255,255,.22) 3px 7px);pointer-events:none}.bg-foil::before{top:0}.bg-foil::after{bottom:0}',
    '.bg-foil-tag{padding:4px 14px;border-radius:99px;background:rgba(9,13,34,.84);border:2px solid rgba(255,230,128,.8);color:#ffe680;font-size:14px;font-weight:900;box-shadow:0 4px 10px rgba(0,0,0,.5)}',
    '.bg-foil-sub{padding:5px 16px;border-radius:99px;background:rgba(9,13,34,.88);border:2px solid rgba(255,255,255,.55);color:#fff;font-size:15px;font-weight:900;box-shadow:0 4px 10px rgba(0,0,0,.5)}',
    '.bg-foil.is-body{clip-path:polygon(0 21%,5% 19%,10% 21%,15% 19%,20% 21%,25% 19%,30% 21%,35% 19%,40% 21%,45% 19%,50% 21%,55% 19%,60% 21%,65% 19%,70% 21%,75% 19%,80% 21%,85% 19%,90% 21%,95% 19%,100% 21%,100% 100%,0 100%)}',
    '.bg-foil.is-flap{inset:0;padding:0;clip-path:inset(0 0 79.5% 0);border-radius:12px}.bg-foil.is-flap::after{display:none}',
    '.bg-pack-leak{position:absolute;left:-34%;right:-34%;top:-44%;height:110%;opacity:var(--p,0);transform:scale(calc(.55 + var(--p,0)*.9));background:radial-gradient(closest-side,#fff 0,var(--omen) 38%,transparent 100%);pointer-events:none}',
    '.bg-pack-perf{position:absolute;left:0;right:0;top:20.2%;border-top:4px dashed #ffe066;opacity:calc(1 - var(--p,0)*1.3);filter:drop-shadow(0 2px 4px #000);pointer-events:none}',
    '.bg-pack-guide{position:absolute;left:6%;top:16%;font-size:48px;animation:bg-guide 1.45s ease-in-out infinite;pointer-events:none;filter:drop-shadow(0 3px 6px rgba(0,0,0,.7))}',
    '.bg-pack.is-hold .bg-pack-guide,.bg-pack.is-open .bg-pack-guide{display:none}',
    '.bg-pack.is-open{animation:bg-away .46s .1s ease-in both}',
    '.bg-pack.is-open .is-flap{transition:transform .38s ease-out,opacity .38s;transform:translate(calc(var(--dir)*62%),-220%) rotate(calc(var(--dir)*68deg))!important;opacity:0}',

    /* 1枚/10連カード配置（BOSS王冠の上部余白を確保） */
    '.bg-deal-grid{width:100%;max-width:1080px;padding-top:8px;display:grid;justify-items:center;align-items:start;gap:14px 12px}',
    '.bg-deal-grid.is-single{grid-template-columns:1fr}.bg-deal-grid.is-single .bg-deal-slot{width:min(270px,54vw,calc((100dvh - 300px)*.7))}',
    '.bg-deal-grid.is-ten{grid-template-columns:repeat(5,1fr)}',
    '.bg-deal-grid.is-ten .bg-deal-slot{width:min(100%,156px,calc((100dvh - 330px)*.36))}',
    '.bg-deal-slot{display:grid;gap:6px;justify-items:center;padding-top:14px}',
    '.bg-deal-card{position:relative;width:100%;aspect-ratio:5/7;perspective:1000px;animation:bg-deal .42s calc(var(--n)*48ms) both cubic-bezier(.2,.9,.3,1.15);transition:transform .24s cubic-bezier(.2,.9,.3,1.2)}',
    '.bg-deal-card.is-instant{animation:bg-pop .25s calc(var(--n)*24ms) both}',
    '.bg-deal-card.is-focus-zoom{transform:scale(1.18);z-index:12}',
    '.bg-deal-card:active{transform:scale(.96)}',
    '.bg-cflip{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .36s cubic-bezier(.3,.85,.3,1.1)}',
    '.bg-cflip.is-flipped{transform:rotateY(180deg)}',
    '.bg-cface{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:12px;overflow:hidden}',
    '.bg-cface.is-front{transform:rotateY(180deg);overflow:visible}',
    '.bg-cface.is-back{background:#182678;border:4px solid #ffd84d;display:grid;place-items:center}',
    '.bg-cface.is-back.is-boss-back{border-color:#ff1e56;box-shadow:0 0 18px rgba(255,30,86,.85)}',
    '.bg-cface.is-back[data-omen=purple]{border-color:#c07bff;box-shadow:0 0 14px rgba(192,123,255,.65)}',
    '.bg-cface.is-back[data-omen=gold]{border-color:#ffd84d;box-shadow:0 0 18px rgba(255,216,77,.8)}',
    '.bg-cface.is-back[data-omen=rainbow],.bg-cface.is-back[data-omen=blackout]{border-color:#ff66cc;box-shadow:0 0 22px rgba(255,102,204,.9)}',
    '.bg-cface.is-back[data-omen=crimson_blackout]{border-color:#ffd04d;box-shadow:0 0 24px rgba(255,30,86,.95)}',
    '.bg-back-q{position:relative;z-index:2;font-size:46px;font-weight:900;text-shadow:0 2px 10px #000}',
    '.bg-caura{position:absolute;inset:-18%;border-radius:50%;opacity:0;transition:opacity .25s;pointer-events:none}',
    '.bg-deal-card[data-rarity=SR] .bg-caura{opacity:.7;background:radial-gradient(closest-side,#c07bff,transparent)}',
    '.bg-deal-card[data-rarity=SSR] .bg-caura{opacity:.9;background:radial-gradient(closest-side,#fff0a0,#ffaa00 50%,transparent)}',
    '.bg-deal-card[data-rarity=UR] .bg-caura{opacity:.95;background:conic-gradient(#ff4d6d,#ffe84d,#4dff9a,#3fc8ff,#a25bff,#ff4d6d);-webkit-mask:radial-gradient(closest-side,#000 55%,transparent);mask:radial-gradient(closest-side,#000 55%,transparent)}',
    '.bg-deal-card[data-rarity=LR] .bg-caura{opacity:1;background:conic-gradient(#ff2e63,#ffe84d,#ffffff,#ff66cc,#3fc8ff,#ff2e63);-webkit-mask:radial-gradient(closest-side,#000 58%,transparent);mask:radial-gradient(closest-side,#000 58%,transparent)}',
    '.bg-deal-card[data-rarity=BOSS] .bg-caura{opacity:1;background:conic-gradient(#ff1e56,#ffd04d,#1a0414,#ff1e56,#fff2a8,#ff1e56);-webkit-mask:radial-gradient(closest-side,#000 60%,transparent);mask:radial-gradient(closest-side,#000 60%,transparent)}',
    '.bg-deal-card.is-tremble .bg-cflip{animation:bg-tremble .08s linear infinite}.is-calm .bg-deal-card.is-tremble .bg-cflip{animation:none}',
    '.bg-deal-card.is-reborn .bg-cface.is-front{animation:bg-reborn .46s cubic-bezier(.2,.9,.3,1.3)}',

    '.bg-cbadges{min-height:28px;display:flex;flex-wrap:wrap;gap:4px;justify-content:center;opacity:0}',
    '.bg-cbadges.is-on{opacity:1;animation:bg-pop .26s cubic-bezier(.2,.9,.3,1.3)}',
    '.bg-badge{padding:2px 8px;border-radius:99px;font-size:13px;font-weight:900;white-space:nowrap;line-height:1.25}',
    '.bg-badge.is-new{background:#ff2e63;color:#fff}',
    '.bg-badge.is-kira{background:#0b1130;color:#ffe680;border:1.5px solid #ffd84d}',
    '.bg-badge.is-kira.is-max{background:linear-gradient(90deg,#ff3868,#ffb81c);color:#fff;border-color:#fff}',
    '.bg-badge.is-shard{background:#f5a611;color:#1a1000}',

    /* 演出レイヤー・LR / BOSS 暗転 */
    '.bg-flash{position:absolute;inset:0;z-index:9;pointer-events:none;animation:bg-flash .42s ease-out both}',
    '.bg-pull-caption{position:absolute;left:0;right:0;top:14%;z-index:10;text-align:center;font-size:min(5.6vw,52px);font-weight:900;line-height:1.15;opacity:0;pointer-events:none;padding:0 20px;color:#fff;paint-order:stroke fill;-webkit-text-stroke:10px #090d22}',
    '.bg-pull-caption.is-gold{color:#ffd84d}.bg-pull-caption.is-rainbow{color:#ff8fe8}.bg-pull-caption.is-boss{color:#ffd04d;-webkit-text-stroke:10px #3b0418}',
    '.bg-pull-caption.is-on{animation:bg-cap 1.45s cubic-bezier(.2,.9,.3,1.2) both}',

    '.bg-blackout{position:absolute;inset:0;z-index:7;background:#02030a;opacity:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;transition:opacity .12s ease-out}',
    '.bg-blackout.is-boss-drama{background:radial-gradient(circle at 50% 45%,#360417 0%,#08010a 72%)}',
    '.bg-blackout.is-safe{background:#0b1436;transition:opacity .26s ease-out}',
    '.bg-blackout.is-on{opacity:1;pointer-events:auto}',
    '.bg-lr-cutin{text-align:center;display:grid;gap:4px;animation:bg-pop .38s cubic-bezier(.2,.9,.3,1.3)}',
    '.bg-lr-sub{font-size:clamp(18px,2.8vw,28px);font-weight:900;color:#ffe680;letter-spacing:.08em}',
    '.bg-lr-main{font-size:clamp(34px,6.4vw,72px);font-weight:900;font-style:italic;letter-spacing:.04em;color:#fff;text-shadow:0 0 24px #ff3868,0 0 48px #ffd84d}',
    '.bg-lr-cutin.is-boss-cutin .bg-lr-main{color:#fff3b0;text-shadow:0 0 26px #ff1e56,0 0 54px #ffb800}',
    '.bg-lr-reveal{display:grid;justify-items:center;gap:10px;padding-top:14px;animation:bg-reborn .48s cubic-bezier(.2,.9,.3,1.25)}',
    '.bg-lr-reveal .bg-tilt-host{width:min(240px,46vw)}',
    '.bg-lr-name{font-size:clamp(22px,3vw,32px);font-weight:900;color:#fff}',
    '.bg-lr-badge-row{display:flex;gap:8px;justify-content:center}',
    '.bg-lr-tap-hint{font-size:15px;color:#cbd6ff;opacity:.85}',

    /* ラッキー5枚シャッフル画面 */
    '.bg-sh-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 14px;border-radius:18px;background:#0e163c;border:2px solid #30418a;flex:none}',
    '.bg-sh-heartbox{display:grid;gap:2px}.bg-sh-hearts-ico{font-size:24px;letter-spacing:2px}.bg-sh-heartbox small{font-size:14px;color:#c2ceff}',
    '.bg-sh-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}',
    '.bg-btn.is-heart-add{background:#c92455;box-shadow:0 4px 0 #6e0f2d;font-size:17px}',
    '.bg-streak-pill{padding:8px 14px;border-radius:99px;background:#19255c;border:2px solid #4c62bf;font-size:15px;font-weight:900}',
    '.bg-streak-pill.is-soon{background:#4f3506;border-color:#ffd84d;color:#ffe680}',

    '.bg-sh-boards{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;grid-template-columns:1fr 1fr;gap:12px;align-content:start;padding:2px 2px 10px;scrollbar-width:none}',
    '.bg-sh-boards::-webkit-scrollbar{display:none}',
    '.bg-sh-board{padding:12px 14px;border-radius:20px;background:linear-gradient(160deg,#18245c,#0e1538);border:3px solid #3c52a8;display:grid;gap:10px}',
    '.bg-sh-board.is-bonus{background:linear-gradient(160deg,#4a3408,#241804);border-color:#ffd84d;box-shadow:0 0 22px rgba(255,216,77,.28)}',
    '.bg-sh-board.is-god{background:linear-gradient(145deg,#300b26,#14081d 55%,#3b2606);border:4px solid #ff66cc;box-shadow:0 0 28px rgba(255,102,204,.42),inset 0 0 24px rgba(255,216,77,.18)}',
    '.bg-sh-board.is-boss-god{background:linear-gradient(145deg,#3d051a,#12030e 52%,#3d2404);border:4px solid #ffd04d;box-shadow:0 0 32px rgba(255,30,86,.58),inset 0 0 28px rgba(255,208,77,.25)}',
    '.bg-sh-bhead{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.bg-sh-rival{font-size:17px;font-weight:900}',
    '.bg-sh-tier{padding:3px 12px;border-radius:99px;background:#263780;font-size:14px;font-weight:900}',
    '.bg-sh-tier.is-bonus{background:#ffd84d;color:#1b0d00}',
    '.bg-sh-tier.is-god{background:linear-gradient(90deg,#ff3868,#ffd84d,#4de1ff);color:#140718}',
    '.bg-sh-tier.is-boss-god{background:linear-gradient(90deg,#ff1e56,#ffd04d);color:#1c0410;border:2px solid #fff5c4}',
    '.bg-sh-bbody{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px}',
    '.bg-sh-cardrow{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding-top:12px}',
    '.bg-sh-mini{width:100%;transition:transform 100ms ease-out}.bg-sh-mini:active{transform:scale(.95)}',
    '.bg-btn.is-challenge{min-width:118px;min-height:76px;padding:8px 12px;flex-direction:column;gap:2px}',
    '.bg-btn.is-god-btn{background:linear-gradient(135deg,#ff3868,#ffb81c);color:#fff;box-shadow:0 5px 0 #7a102b;border:2px solid #fff3b0}',
    '.bg-btn.is-boss-god-btn{background:linear-gradient(135deg,#ffd04d,#ff1e56);color:#fff;box-shadow:0 5px 0 #5c041d;border:3px solid #fff5c4;text-shadow:0 2px 4px rgba(0,0,0,.45)}',
    '.bg-btn.is-bonus-btn{background:linear-gradient(180deg,#ffe054,#f59e0b);color:#1a1000;box-shadow:0 5px 0 #8a5100}',
    '.bg-ch-main{font-size:18px;font-weight:900}.bg-ch-cost{font-size:14px}',

    /* シャッフル実行ステージ */
    '.bg-sh-stage{position:absolute;inset:0;z-index:45;padding:calc(20px + env(safe-area-inset-top,0px)) 20px calc(20px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:14px;background:radial-gradient(110% 90% at 50% 40%,#22327a 0%,#0b112e 65%,#050817 100%)}',
    '.bg-sh-stage.is-god{background:radial-gradient(110% 90% at 50% 40%,#57133f 0%,#1a0826 60%,#09030f 100%)}',
    '.bg-sh-stage.is-boss-god{background:radial-gradient(110% 90% at 50% 40%,#630926 0%,#1b0412 58%,#07010a 100%)}',
    '.bg-sh-stage.is-bonus{background:radial-gradient(110% 90% at 50% 40%,#593d08 0%,#1f1505 65%,#0a0702 100%)}',
    '.bg-sh-stage-title{font-size:clamp(22px,3.2vw,34px);font-weight:900;text-align:center}',
    '.bg-sh-stage-sub{font-size:clamp(16px,2vw,21px);color:#ffe680;text-align:center;min-height:1.5em}',
    '.bg-sh-arena{width:100%;max-width:960px;flex:1;display:grid;grid-template-columns:repeat(5,1fr);align-items:center;gap:min(2vw,18px)}',
    '.bg-sh-pickslot{display:grid;gap:8px;justify-items:center;padding-top:14px;transition:transform .2s cubic-bezier(.25,1,.5,1),opacity .3s}',
    '.bg-sh-pickslot.is-picked{transform:translateY(-14px) scale(1.08);z-index:4}',
    '.bg-sh-pickslot.is-missed{opacity:.58;transform:scale(.93)}',
    '.bg-sh-pickcard{position:relative;width:100%;aspect-ratio:5/7;perspective:1000px;transition:transform 120ms ease-out}',
    '.bg-sh-pickcard.is-ready{animation:bg-float 1.4s calc(var(--slot)*120ms) ease-in-out infinite}',
    '.is-calm .bg-sh-pickcard.is-ready{animation:none}',
    '.bg-sh-pickcard.is-ready:active{transform:scale(.95)}',
    '.bg-sh-stage-foot{min-height:76px;display:flex;align-items:center;justify-content:center}',

    /* モーダル（確率表・交換所・カード詳細・確認） */
    '.bg-modal-back{position:fixed;inset:0;z-index:9200;padding:18px;display:flex;align-items:center;justify-content:center;background:rgba(4,7,24,.84);animation:bg-fade .16s ease-out}',
    '.bg-modal-panel{position:relative;width:min(1020px,100%);max-height:92dvh;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none;border-radius:26px;padding:24px;background:#162157;border:4px solid #5870d4;display:flex;flex-direction:column;gap:14px;outline:0;animation:bg-pop .22s ease-out}',
    '.bg-modal-panel::-webkit-scrollbar{display:none}',
    '.bg-modal-panel>h2{padding-right:68px;font-size:26px;font-weight:900}',
    '.bg-modal-close{position:absolute;right:14px;top:14px;z-index:5;width:58px;height:58px;border-radius:18px;background:#fff;color:#090d22;font-size:28px;font-weight:900}',
    '.bg-modal-panel.is-confirm{width:min(560px,100%);text-align:center;align-items:center}',
    '.bg-confirm-card{width:170px;padding-top:16px}.bg-confirm-msg{font-size:20px;font-weight:900;line-height:1.45}',
    '.bg-row{display:flex;flex-wrap:wrap;gap:14px;justify-content:center}',

    /* 確率表（子ども向け1行サマリ＋おうちの人へ折りたたみ） */
    '.bg-rate-banner-name{font-size:20px;font-weight:900;color:#ffe680}',
    '.bg-rate-kid-hero{padding:14px 18px;border-radius:16px;background:linear-gradient(135deg,#2d1c59,#1a2f78);border:3px solid #ffd84d;font-size:clamp(17px,2.1vw,21px);font-weight:900;line-height:1.45;color:#fff6c4}',
    '.bg-rate-note{padding:10px 14px;border-radius:14px;background:#0d1438;font-size:16px;color:#dce6ff}',
    '.bg-rate-details{border-radius:16px;background:#0d1438;border:2px solid #3c53a8;overflow:hidden}',
    '.bg-rate-summary{min-height:56px;padding:12px 16px;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:17px;font-weight:900;color:#cfe0ff;list-style:none}',
    '.bg-rate-summary::-webkit-details-marker{display:none}',
    '.bg-rate-details-body{padding:0 14px 14px;display:grid;gap:12px}',
    '.bg-table-wrap{overflow-x:auto;touch-action:pan-x}',
    '.bg-rate-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}',
    '.bg-rate-table th,.bg-rate-table td{padding:10px 8px;border-bottom:2px solid #2b3b82;text-align:center;font-size:16px}',
    '.bg-rate-table th{color:#b7c7ff;font-size:14px;background:#090f2b}',
    '.bg-rt-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 12px;border-radius:99px;border:2px solid;font-weight:900}',
    '.bg-rt-num{font-weight:900;font-size:18px}',
    '.bg-rate-rules{display:grid;gap:8px}',
    '.bg-rule-card{padding:10px 14px;border-radius:14px;background:#131c4a;display:grid;gap:3px}',
    '.bg-rule-card.is-boss-rule{border:2px solid #ffd04d;background:#29091c}',
    '.bg-rule-card b{font-size:16px;color:#ffe680}.bg-rule-card p{font-size:15px;color:#d6e0ff}',

    /* 交換所（超軽量サムネ・contain・ページング） */
    '.bg-modal-panel.is-exchange{height:90dvh;overflow:hidden}',
    '.bg-ex-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:68px;flex:none}',
    '.bg-ex-top h2{font-size:24px;font-weight:900}',
    '.bg-seg-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none}',
    '.bg-seg-tab{min-height:56px;padding:8px 12px;border-radius:14px;background:#0d1438;border:2px solid #3c50a3;font-size:17px;font-weight:900}',
    '.bg-seg-tab.is-on{background:#ffd84d;color:#1a1000;border-color:#fff}',
    '.bg-filter-row{display:grid;gap:6px;flex:none}',
    '.bg-chip-scroll{display:flex;gap:6px;overflow-x:auto;touch-action:pan-x;padding:0 34px 2px 0;scrollbar-width:none}',
    '.bg-chip-scroll::-webkit-scrollbar{display:none}',
    '.bg-fchip{flex:none;min-height:56px;min-width:56px;padding:6px 14px;border-radius:99px;background:#0d1438;border:2px solid #3a4c99;font-size:16px;font-weight:900;white-space:nowrap}',
    '.bg-fchip.is-boss-chip{background:linear-gradient(135deg,#38061a,#190514);border-color:#ffd04d;color:#ffe89e}',
    '.bg-fchip.is-on{background:#fff;color:#090d22;border-color:#fff}',
    '.bg-fchip.is-boss-chip.is-on{background:linear-gradient(135deg,#ffd04d,#ff1e56);color:#1c0410;border-color:#fff6c4}',
    '.bg-ex-count{font-size:14px;color:#c2d0ff;flex:none}',
    '.bg-ex-grid-wrap{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none}',
    '.bg-ex-grid-wrap::-webkit-scrollbar{display:none}',
    '.bg-ex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:12px;padding-top:6px}',
    '.bg-ex-item{padding:10px;border-radius:16px;background:#0d1438;border:2px solid #2e3e87;display:grid;gap:6px;align-content:start;contain:layout style paint}',
    '.bg-ex-item.is-boss-item{background:linear-gradient(160deg,#290617,#100414);border-color:#ffd04d}',
    '.bg-ex-item.is-ready{border-color:#ffd84d}',
    '.bg-ex-cardbtn{width:100%;padding-top:14px}',
    '.bg-ex-thumb{position:relative;width:100%;aspect-ratio:5/7;border-radius:10px;overflow:hidden;border:3px solid #4da6ff;background:radial-gradient(circle at 50% 40%,var(--ex-el,#2a3b80),var(--ex-dk,#090f2b));contain:layout style paint}',
    '.bg-ex-thumb[data-rarity=N]{border-color:#9fb0c7}.bg-ex-thumb[data-rarity=SR]{border-color:#c07bff}.bg-ex-thumb[data-rarity=SSR]{border-color:#ffc83d}.bg-ex-thumb[data-rarity=UR]{border-color:#ff66cc}.bg-ex-thumb[data-rarity=LR]{border-color:#ff3868}.bg-ex-thumb.is-boss{border-color:#ffd04d;box-shadow:inset 0 0 12px rgba(255,30,86,.7)}',
    '.bg-ex-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}',
    '.bg-ex-cost{position:absolute;left:5px;top:5px;min-width:26px;height:26px;padding:0 5px;border-radius:99px;background:#0b6cff;border:2px solid #fff;color:#fff;font-size:13px;font-weight:900;display:grid;place-items:center;line-height:1}',
    '.bg-ex-ktag{position:absolute;right:5px;top:5px;padding:2px 6px;border-radius:8px;background:rgba(9,13,34,.86);border:1.5px solid #ffd84d;color:#ffe680;font-size:11px;font-weight:900}',
    '.bg-ex-foot{position:absolute;left:4px;right:4px;bottom:4px;display:flex;align-items:center;justify-content:space-between;gap:3px;pointer-events:none}',
    '.bg-ex-rar{flex:0 0 auto;padding:2px 6px;border-radius:7px;background:rgba(7,10,28,.88);color:#ffe680;font-size:11px;font-weight:900;line-height:1.1;white-space:nowrap}',
    '.bg-ex-thumb.is-boss .bg-ex-rar{background:linear-gradient(90deg,#ff1e56,#b50938);color:#fff5c4;border:1px solid #ffd04d;padding:2px 5px;font-size:10px;letter-spacing:-.02em}',
    '.bg-ex-pow{flex:0 0 auto;padding:2px 5px;border-radius:7px;background:rgba(7,10,28,.88);color:#fff;font-size:13px;font-weight:900;line-height:1.1;font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.bg-ex-thumb.is-boss .bg-ex-pow{font-size:12px;padding:2px 5px}',
    '.bg-ex-name{font-size:13px;font-weight:900;text-align:center;line-height:1.2;min-height:2.4em;display:grid;place-items:center}',
    '.bg-ex-lv{font-size:13px;color:#ffe680;text-align:center}',
    '.bg-btn.is-ex{min-height:56px;width:100%;padding:6px 8px;font-size:15px;border-radius:12px}',
    '.bg-btn.is-boss-ex{background:linear-gradient(135deg,#ffd04d,#ff1e56);color:#fff;box-shadow:0 4px 0 #5e051d;text-shadow:0 1px 3px rgba(0,0,0,.45)}',
    '.bg-btn.is-dim{background:#293361;color:#b2bddf;box-shadow:0 3px 0 #141a38}',
    '.bg-btn.is-maxed{background:#2d2040;color:#ffe680}',
    '.bg-ex-more-wrap{padding:14px 0 6px;display:flex;justify-content:center}',
    '.bg-btn.is-more-btn{min-height:60px;min-width:min(360px,96%);font-size:18px}',

    /* カード拡大プレビュー＆3Dチルト */
    '.bg-modal-panel.is-card-preview{flex-direction:row;align-items:center;gap:28px;width:min(860px,100%)}',
    '.bg-modal-panel.is-boss-preview{background:linear-gradient(145deg,#240617,#100419);border-color:#ffd04d}',
    '.bg-prev-left{flex:0 0 min(300px,42%);display:grid;gap:10px;justify-items:center}',
    '.bg-prev-tip{font-size:15px;color:#ffe680;text-align:center}',
    '.bg-prev-right{flex:1;min-width:0;display:grid;gap:12px;padding-right:40px}',
    '.bg-chips{display:flex;flex-wrap:wrap;gap:6px}',
    '.bg-chip{padding:4px 12px;border-radius:99px;background:#0b1130;border:2px solid var(--c,#6b82db);font-size:15px;font-weight:900}',
    '.bg-stat-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.bg-stat-box{padding:8px 14px;border-radius:14px;background:#0b1130}.bg-stat-box small{display:block;font-size:13px;color:#b7c7ff}.bg-stat-box b{font-size:28px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.bg-skill-box{padding:10px 14px;border-radius:14px;background:#0b1130;display:grid;gap:2px}.bg-skill-box small{font-size:13px;color:#b7c7ff}.bg-skill-box b{font-size:19px}',
    '.bg-flavor{padding:10px 14px!important;border-radius:14px;background:#fff;color:#090d22;font-size:17px;font-weight:900}',
    '.bg-tilt-host{width:100%;padding-top:16px;perspective:920px;touch-action:none;cursor:grab}',
    '.bg-tilt{position:relative;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));will-change:transform;filter:drop-shadow(0 18px 22px rgba(0,0,0,.5))}',
    '.bg-holo-clip{position:absolute;inset:0;overflow:hidden;border-radius:16px;pointer-events:none}',
    '.bg-holo{position:absolute;inset:-70%;opacity:.22;mix-blend-mode:color-dodge;transform:translate3d(calc(var(--nx,0)*-26%),calc(var(--ny,0)*-26%),0);background:repeating-linear-gradient(115deg,#ff4d6d 0,#ffd23f 5%,#4dff9a 10%,#3fc8ff 15%,#a25bff 20%,#ff4d6d 25%)}',
    '.bg-glare{position:absolute;inset:-60%;opacity:.5;mix-blend-mode:overlay;transform:translate3d(calc(var(--nx,0)*28%),calc(var(--ny,0)*28%),0);background:radial-gradient(circle at 50% 50%,#fff 0,rgba(255,255,255,.32) 16%,transparent 38%)}',
    '.bg-tilt[data-rarity=UR] .bg-holo,.bg-tilt[data-rarity=LR] .bg-holo{opacity:.48}',
    '.bg-tilt[data-rarity=BOSS] .bg-holo{opacity:.58;background:repeating-linear-gradient(120deg,rgba(20,4,28,.4) 0,rgba(255,196,38,.9) 8%,rgba(255,248,196,1) 11%,rgba(255,30,86,.88) 15%,rgba(26,8,42,.4) 22%)}',

    /* トースト＆空表示 */
    '.bg-toast{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);z-index:9500;max-width:calc(100% - 36px);padding:12px 22px;border-radius:18px;background:#fff;color:#090d22;font-size:18px;font-weight:900;box-shadow:0 12px 30px rgba(0,0,0,.5);animation:bg-up .2s ease-out;text-align:center}',
    '.bg-toast.is-warn{background:#ffe08a;color:#2b1500}',
    '.bg-toast.is-ok{background:#9effc8;color:#052915}',
    '.bg-empty-box{margin:auto;text-align:center;display:grid;gap:16px;justify-items:center;padding:28px}',

    /* アニメーション（transform / opacity のみ） */
    '.is-shake{animation:bg-shake .28s}.is-shake-big{animation:bg-shake .28s 2}',
    '@keyframes bg-fade{from{opacity:0}}@keyframes bg-pop{from{opacity:0;transform:scale(.82)}}@keyframes bg-up{from{opacity:0;transform:translate(-50%,16px)}}',
    '@keyframes bg-spin{to{transform:rotate(1turn)}}@keyframes bg-drop{from{opacity:0;transform:translateY(-45dvh) rotate(-8deg)}}',
    '@keyframes bg-away{to{opacity:0;transform:translateY(28%) scale(.72)}}@keyframes bg-nudge{25%{transform:translateX(-8px)}65%{transform:translateX(7px)}}',
    '@keyframes bg-pack-vibe{0%,100%{transform:translate3d(2px,-1px,0)}50%{transform:translate3d(-2px,1px,0)}}',
    '@keyframes bg-guide{0%{transform:translateX(0);opacity:0}20%{opacity:1}75%{opacity:1}100%{transform:translateX(min(22dvh,190px));opacity:0}}',
    '@keyframes bg-deal{from{opacity:0;transform:translateY(40px) scale(.55) rotate(12deg)}}@keyframes bg-tremble{0%,100%{transform:translate3d(2px,-2px,0)}50%{transform:translate3d(-2px,2px,0)}}',
    '@keyframes bg-reborn{from{transform:scale(1.32)}}@keyframes bg-flash{from{opacity:.75}to{opacity:0}}',
    '@keyframes bg-cap{0%{opacity:0;transform:scale(1.85)}18%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}',
    '@keyframes bg-shake{20%{transform:translate(-9px,5px)}45%{transform:translate(8px,-6px)}70%{transform:translate(-5px,3px)}}',
    '@keyframes bg-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}',

    /* 縦向きタブレット・小画面対応 */
    '@media (orientation:portrait),(max-width:860px){.bg-hero-banner{grid-template-columns:1fr;grid-template-rows:auto auto;align-content:center;gap:10px;padding:14px 52px 26px;text-align:center}.bg-hero-info{gap:6px}.bg-hero-pill{justify-self:center}.bg-hero-util-row{justify-content:center}.bg-hero-showcase{height:auto;min-height:0;padding:4px 0 4px}.bg-hero-packbadge{width:clamp(132px,28vw,216px);box-shadow:0 16px 36px rgba(0,0,0,.78),0 0 28px rgba(255,196,38,.48)}.bg-hero-fan{margin-left:-24px;padding-top:18px}.bg-hero-card{width:clamp(82px,17vw,136px)}.bg-pity-bar{grid-template-columns:1fr}.bg-sh-boards{grid-template-columns:1fr}.bg-sh-bbody{grid-template-columns:1fr}.bg-btn.is-challenge{width:100%;min-height:58px;flex-direction:row;gap:10px}.bg-modal-panel.is-card-preview{flex-direction:column}.bg-prev-left{width:min(260px,62%)}.bg-prev-right{padding-right:0}.bg-deal-grid.is-ten{grid-template-columns:repeat(2,1fr);max-width:440px}.bg-deal-grid.is-ten .bg-deal-slot{width:min(100%,150px)}.bg-pbtn-ribbon{font-size:12px;padding:2px 10px}}',
    '@media (prefers-reduced-motion:reduce){.bg-root *,.bg-root{animation-duration:.01ms!important;animation-iteration-count:1!important}}'
  ].join('\n');

  /* ============================================================
   * 9. 公開 API
   * ============================================================ */
  BCB.GachaUI = {
    renderGachaScreen: renderGachaScreen,
    renderLuckyShuffleScreen: renderLuckyShuffleScreen,
    openProbabilityModal: openProbabilityModal,
    openShardExchangeModal: openShardExchangeModal
  };
})(window.BCB);
