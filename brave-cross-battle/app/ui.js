/* ブレイブ・クロス・バトル v3.0 : 画面と操作（window.BCB.UI / BCB.CardTilt / BCB.AssetLoader）
 * 通常の <script> で最後に読み込む（file://・ローカルHTTP・PWA すべて対応）。
 * ルール計算は engine.js、演出は vfx.js、音は audio.js、
 * ガチャ/シャッフルは ui_gacha.js、タワー/ミッション/称号は ui_tower.js、
 * パック/ずかん/デッキ/設定は ui_meta.js に任せる。
 * SVG手描きは完全ゼロ（CSSグラデ・clip-path・Canvas 2D・生成画像のみ）。
 *
 * 公開 API:
 *   BCB.UI.init()
 *   BCB.UI.showTitle() / showHome() / showSetup(mode, opts)
 *   BCB.UI.startTowerBattle(run, onFinish)
 *   BCB.UI.renderCardElement(card, opts)
 *   BCB.UI.toast(文, {flip, host}) / showMissionPop(missions)
 *   BCB.UI.openSettings(onClose) / applySettings() / getScreen()
 *   BCB.CardTilt.attach(el, mode) / detach(el) / clearAll()
 *   BCB.AssetLoader.enqueue(urls, tier) / preloadForMatch(d1, d2, bossId, maxWaitMs) / isLoaded(url)
 */
window.BCB = window.BCB || {};
(function (global) {
  'use strict';
  var BCB = global.BCB, D = BCB.Data, Save = BCB.Save, doc = global.document;
  var APP_VERSION = global.BCB_APP_VERSION || 'v3.1.2';
  var PENDING_PACKS_KEY = 'bcb_pending_packs_v3';
  var HANDICAP_SIDE_KEY = 'bcb_handicap_side_v3';
  var CAMERA_MOTION_KEY = 'bcb_camera_motion_v3';
  var root, modal, cutin, canvas;
  var currentScreen = '';
  var activeScreenCtrl = null;
  var loginAutoPrompted = false;
  var v3GiftPrompted = false;
  var historyReady = false;
  var ignorePopOnce = false;
  var missionPopLayer = null;
  var missionPopQueue = [];
  var missionPopRunning = false;
  var missionPopActive = null;

  // ================================================================ フォールバック＆定数定義
  var FALLBACK_ELEMENTS = {
    fire: { id: 'fire', name: 'ほのお', color: '#FF4D2E', emoji: '🔥', strong_against: 'wind', weak_against: 'water' },
    wind: { id: 'wind', name: 'かぜ', color: '#2ECC71', emoji: '🍃', strong_against: 'thunder', weak_against: 'fire' },
    thunder: { id: 'thunder', name: 'かみなり', color: '#F5C400', emoji: '⚡', strong_against: 'water', weak_against: 'wind' },
    water: { id: 'water', name: 'みず', color: '#1E90FF', emoji: '💧', strong_against: 'fire', weak_against: 'thunder' },
    light: { id: 'light', name: 'ひかり', color: '#FFE066', emoji: '✨', strong_against: 'dark', weak_against: 'dark' },
    dark: { id: 'dark', name: 'やみ', color: '#8E44AD', emoji: '🌑', strong_against: 'light', weak_against: 'light' }
  };
  var FALLBACK_TRIBES = {
    robo: { id: 'robo', name: 'ロボ', emoji: '🤖', color: '#5B8DEF' },
    dragon: { id: 'dragon', name: 'ドラゴン', emoji: '🐉', color: '#E0483E' },
    knight: { id: 'knight', name: 'ナイト', emoji: '🛡️', color: '#8FA3BF' },
    dino: { id: 'dino', name: 'きょうりゅう', emoji: '🦖', color: '#4CAF50' },
    ninja: { id: 'ninja', name: 'にんじゃ', emoji: '🥷', color: '#7E57C2' },
    space: { id: 'space', name: 'うちゅうせんし', emoji: '🚀', color: '#29B6F6' },
    beast: { id: 'beast', name: 'けもの', emoji: '🐺', color: '#E67E22' },
    mage: { id: 'mage', name: 'まほうつかい', emoji: '🧙', color: '#9B59B6' },
    phantom: { id: 'phantom', name: 'げんじゅう', emoji: '👻', color: '#1ABC9C' },
    fusion: { id: 'fusion', name: 'クロスごうたい', emoji: '✨', color: '#FFD21F' }
  };
  var FALLBACK_BOSS_FOCUS = {
    boss_01: { pos: '50% 34%', zoom: 1.06, tint: 'rgba(255, 68, 28, 0.16)' },
    boss_02: { pos: '50% 30%', zoom: 1.08, tint: 'rgba(64, 196, 255, 0.16)' },
    boss_03: { pos: '50% 26%', zoom: 1.06, tint: 'rgba(156, 77, 255, 0.20)' },
    boss_04: { pos: '50% 32%', zoom: 1.05, tint: 'rgba(255, 224, 102, 0.18)' },
    boss_05: { pos: '50% 28%', zoom: 1.08, tint: 'rgba(255, 196, 38, 0.18)' },
    boss_06: { pos: '50% 36%', zoom: 1.06, tint: 'rgba(255, 84, 34, 0.18)' },
    boss_07: { pos: '50% 28%', zoom: 1.08, tint: 'rgba(46, 229, 157, 0.16)' },
    boss_08: { pos: '50% 34%', zoom: 1.06, tint: 'rgba(53, 214, 255, 0.18)' },
    boss_09: { pos: '50% 26%', zoom: 1.08, tint: 'rgba(180, 60, 255, 0.20)' },
    boss_10: { pos: '50% 30%', zoom: 1.06, tint: 'rgba(80, 240, 170, 0.16)' }
  };
  // 協力ボス戦の背景ボス顔オフセット（HP欄とカード置き場の間に顔を堂々と見せる：N-4）
  var COOP_BOSS_BG_POS = {
    boss_01: { pos: '50% 14%', top: 60 },
    boss_02: { pos: '46% 16%', top: 54 },
    boss_03: { pos: '50% 10%', top: 66 },
    boss_04: { pos: '50% 12%', top: 64 },
    boss_05: { pos: '50% 10%', top: 66 },
    boss_06: { pos: '46% 18%', top: 56 },
    boss_07: { pos: '50% 14%', top: 56 },
    boss_08: { pos: '50% 18%', top: 54 },
    boss_09: { pos: '50% 12%', top: 62 },
    boss_10: { pos: '50% 16%', top: 56 }
  };
  var UI_VISUALS = {
    title_hero_bg: 'assets/ui/title_hero_bg.jpg',
    boss_arena_bg: 'assets/ui/boss_arena_bg.jpg',
    boss_pack: 'assets/ui/boss_pack.jpg',
    pack_standard: 'assets/ui/pack_standard.jpg',
    pack_fusion: 'assets/ui/pack_fusion.jpg'
  };
  var GIMMICK_ICON = {
    heavy_attack: '⚠️',
    boss_barrier_half_damage: '🛡️',
    boss_drain_power: '🌑',
    boss_meteor_barrage: '☄️',
    boss_energy_jam: '⚡',
    boss_magma_burn: '🔥',
    boss_shadow_dodge: '🥷',
    boss_frost_chill: '❄️',
    boss_iron_counter: '⚔️',
    boss_storm_gale: '🌪️'
  };
  var GIMMICK_HINT = {
    heavy_attack: '🛡️ バリアの カードで ふせごう！',
    boss_barrier_half_damage: '🔨 バリアやぶり か 🌈 ちょうひっさつで くだこう！',
    boss_drain_power: '✨ ひかりの カードで うちけせるよ！',
    boss_meteor_barrage: '💪 おしかえせば +600 だいチャンス！',
    boss_energy_jam: '💪 おしかえせば パワーたまを まもれるよ！',
    boss_magma_burn: '💧 みずの カードで ほのおを けせるよ！',
    boss_shadow_dodge: '✨ クロスごうたい か 🔨 バリアやぶりで ひっちゅう！',
    boss_frost_chill: '🔥 ほのおの カードで こおりを とかそう！',
    boss_iron_counter: '🛡️ はんげきに ちゅうい！ バリアが あんしん！',
    boss_storm_gale: '🤝 おなじ ぞくせい・しゅぞくで とくだいブレイク！'
  };
  var RELIC_EMOJI_FALLBACK = {
    rel_ember_charm: '🔥', rel_gale_feather: '🍃', rel_aqua_drop: '💧', rel_shadow_orb: '🌑',
    rel_energy_crystal: '🔵', rel_heart_seed: '🌱', rel_evo_crown: '👑', rel_burst_battery: '🔋',
    rel_iron_aegis: '🛡️', rel_lucky_dice: '🎲', rel_tribe_banner: '🚩', rel_vampire_fang: '🧛',
    rel_cross_reactor: '⚛️', rel_double_edge: '⚔️', rel_phoenix_plume: '🪶', rel_rainbow_prism: '🌈',
    rel_time_hourglass: '⏳', rel_master_medal: '🏅', rel_boss_crown: '👹', rel_overdrive_core: '⚡'
  };
  var DEFAULT_FRAME_BY_RARITY = {
    N: 'n_matte', R: 'r_metallic', SR: 'sr_holo',
    SSR: 'ssr_gold', UR: 'ur_prism', LR: 'lr_obsidian_rainbow',
    BOSS: 'boss_abyss_gold'
  };
  var HANDICAP_PRESETS = {
    none: {
      id: 'none', emoji: '⚔️', name: 'ガチしょうぶ',
      short: 'おなじ つよさで しょうぶ！',
      conf: { extraLife: 0, powerBonus: 0, bossCostDiscount: 0, guaranteeOpeningBoss: false },
      masterJewelMul: 1.0, masterLabel: ''
    },
    light: {
      id: 'light', emoji: '🌟', name: 'ちょっと つよい',
      short: '❤️+1　👑さいしょに ボス！',
      conf: { extraLife: 1, powerBonus: 0, bossCostDiscount: 0, guaranteeOpeningBoss: true },
      masterJewelMul: 1.3, masterLabel: 'おにいちゃん ボーナス！(×1.3)'
    },
    super: {
      id: 'super', emoji: '🦸', name: 'スーパーヒーロー',
      short: '❤️+2　⚡+150　👑ボス たま-1',
      conf: { extraLife: 2, powerBonus: 150, bossCostDiscount: 1, guaranteeOpeningBoss: true },
      masterJewelMul: 1.6, masterLabel: 'さいきょう おにいちゃん！(×1.6)'
    }
  };

  function getElem(id) {
    return (D && D.ELEMENTS && D.ELEMENTS[id]) || FALLBACK_ELEMENTS[id] || FALLBACK_ELEMENTS.fire;
  }
  function getTribe(id) {
    return (D && D.TRIBES && D.TRIBES[id]) || FALLBACK_TRIBES[id] || FALLBACK_TRIBES.robo;
  }
  function isBossCardObj(c) {
    return !!(c && (c.category === 'boss' || c.rarity === 'BOSS'));
  }
  function getBossFocus(c) {
    if (!c) return null;
    var map = (D && D.BOSS_FOCUS_MAP) || FALLBACK_BOSS_FOCUS;
    if (c.source_boss_id && map[c.source_boss_id]) return map[c.source_boss_id];
    if (c.bossFocus && typeof c.bossFocus === 'object') return c.bossFocus;
    if (c.source_boss_id && FALLBACK_BOSS_FOCUS[c.source_boss_id]) return FALLBACK_BOSS_FOCUS[c.source_boss_id];
    return null;
  }
  function getCardImgSrc(c) {
    if (!c) return '';
    return (c.artVariant && c.artVariant.baseImage) || c.image || '';
  }
  function getRarityRank(r) {
    var map = (D && D.RARITY_RANK) || { N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 };
    return typeof map[r] === 'number' ? map[r] : 0;
  }
  function isElemStrong(aEl, dEl) {
    if (!aEl || !dEl) return false;
    var e = getElem(aEl);
    return !!(e && e.strong_against === dEl) || (aEl === 'dark' && dEl === 'light') || (aEl === 'light' && dEl === 'dark');
  }
  function getTitleNameForSide(side) {
    var st = Save.load();
    var eq = st && st.titles && st.titles.equipped ? st.titles.equipped[side] : null;
    if (!eq) return '';
    if (BCB.Meta && typeof BCB.Meta.getTitleName === 'function') {
      return BCB.Meta.getTitleName(eq) || '';
    }
    return '';
  }
  function getOwnedKira(cardId) {
    try {
      var m = Save.getOwnedMap();
      return m && m[cardId] && m[cardId].kira_level ? Math.max(1, Math.min(5, m[cardId].kira_level)) : 1;
    } catch (e) { return 1; }
  }
  function buildKiraMap(flatMode) {
    if (flatMode) return {};
    var owned = Save.getOwnedMap(), map = {};
    Object.keys(owned).forEach(function (id) {
      map[id] = owned[id] && owned[id].kira_level ? owned[id].kira_level : 1;
    });
    return map;
  }
  function getTotalNormalTickets(st) {
    if (!st || !st.tickets) return 0;
    return Math.max(0, Number(st.tickets.normal || 0));
  }
  function getSpecialTicketCount(st) {
    if (!st || !st.tickets) return 0;
    return Math.max(0, Number(st.tickets.ten || 0) + Number(st.tickets.ssr || 0) + Number(st.tickets.ur || 0));
  }
  function getDeckSlotCount(k) {
    var st = Save.load();
    var arr = st && st.decks && Array.isArray(st.decks[k]) ? st.decks[k] : null;
    if (arr && arr.length >= 5) return 5;
    if (arr && arr.length > 0) return arr.length;
    return 3;
  }
  function loadCameraMotion() {
    try {
      var raw = Save && typeof Save.load === 'function' ? (Save.load().settings || {}) : {};
      if (typeof raw.camera_motion === 'boolean') return raw.camera_motion;
    } catch (e) { /* 無視 */ }
    try {
      if (global.localStorage) {
        var v = global.localStorage.getItem(CAMERA_MOTION_KEY);
        if (v === 'false' || v === '0') return false;
        if (v === 'true' || v === '1') return true;
      }
    } catch (e) { /* 無視 */ }
    return true;
  }
  function saveCameraMotion(val) {
    var b = !!val;
    try {
      if (global.localStorage) global.localStorage.setItem(CAMERA_MOTION_KEY, b ? 'true' : 'false');
    } catch (e) { /* 無視 */ }
    try {
      if (Save && typeof Save.updateSettings === 'function') Save.updateSettings({ camera_motion: b });
    } catch (e) { /* 無視 */ }
    return b;
  }
  function settings() {
    var raw = (Save && typeof Save.load === 'function' && Save.load().settings) || {};
    var out = Object.assign({}, raw);
    if (typeof out.camera_motion !== 'boolean') out.camera_motion = loadCameraMotion();
    return out;
  }
  function isCalmMode() {
    var st = settings();
    return !!st.reduced_flash || !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function isCameraMotionActive(st) {
    st = st || settings();
    return st.camera_motion !== false && !isCalmMode();
  }
  function isFastBattle() {
    return settings().battle_speed === 'fast';
  }
  function speedMs(ms) {
    return isFastBattle() ? Math.max(80, Math.round(ms * 0.6)) : ms;
  }

  // ================================================================ 3段優先度プリローダ BCB.AssetLoader
  var AssetLoader = (function () {
    var MAX_CONCURRENT = 3;
    var loaded = Object.create(null);
    var inflight = Object.create(null);
    var queued = Object.create(null);
    var queues = [[], [], []];
    var active = 0;
    var bgStarted = false;

    function normUrl(u) {
      return typeof u === 'string' && u.trim() ? u.trim() : '';
    }
    function loadOne(url) {
      if (loaded[url]) return Promise.resolve(true);
      if (inflight[url]) return inflight[url];
      var p = new Promise(function (resolve) {
        var img = new Image();
        img.decoding = 'sync';
        var done = false;
        function finish(ok) {
          if (done) return;
          done = true;
          delete inflight[url];
          if (ok) loaded[url] = true;
          resolve(ok);
        }
        img.onload = function () {
          if (typeof img.decode === 'function') {
            img.decode().then(function () { finish(true); }, function () { finish(true); });
          } else {
            finish(true);
          }
        };
        img.onerror = function () { finish(false); };
        img.src = url;
        if (img.complete && img.naturalWidth > 0) {
          if (typeof img.decode === 'function') {
            img.decode().then(function () { finish(true); }, function () { finish(true); });
          } else {
            finish(true);
          }
        }
      });
      inflight[url] = p;
      return p;
    }

    function pump() {
      while (active < MAX_CONCURRENT) {
        var nextUrl = null;
        for (var t = 0; t < 3; t++) {
          while (queues[t].length) {
            var cand = queues[t].shift();
            if (!loaded[cand]) { nextUrl = cand; break; }
          }
          if (nextUrl) break;
        }
        if (!nextUrl) return;
        delete queued[nextUrl];
        active++;
        (function (u) {
          loadOne(u).then(function () {
            active = Math.max(0, active - 1);
            pump();
          });
        })(nextUrl);
      }
    }

    function enqueue(urls, tier) {
      var t = tier === 0 ? 0 : tier === 1 ? 1 : 2;
      [].concat(urls || []).forEach(function (raw) {
        var u = normUrl(raw);
        if (!u || loaded[u] || inflight[u]) return;
        if (queued[u] !== undefined) {
          if (t < queued[u]) {
            var oldQ = queues[queued[u]];
            var idx = oldQ.indexOf(u);
            if (idx >= 0) oldQ.splice(idx, 1);
            queued[u] = t;
            queues[t].push(u);
          }
          return;
        }
        queued[u] = t;
        queues[t].push(u);
      });
      pump();
    }

    function preloadForMatch(deckIds1, deckIds2, bossId, maxWaitMs) {
      var urls = [];
      var seen = Object.create(null);
      function pushUrl(u) {
        var nu = normUrl(u);
        if (nu && !seen[nu]) { seen[nu] = true; urls.push(nu); }
      }
      pushUrl(D.UI_ASSETS && D.UI_ASSETS.card_back);
      pushUrl(bossId ? UI_VISUALS.boss_arena_bg : (D.UI_ASSETS && D.UI_ASSETS.arena_bg));
      if (bossId && D.BOSSES_BY_ID && D.BOSSES_BY_ID[bossId]) {
        pushUrl(D.BOSSES_BY_ID[bossId].image);
      }
      [].concat(deckIds1 || [], deckIds2 || []).forEach(function (id) {
        var c = D.CARDS_BY_ID && D.CARDS_BY_ID[id];
        if (c) pushUrl(getCardImgSrc(c));
      });
      var pending = urls.filter(function (u) { return !loaded[u]; });
      if (!pending.length) return Promise.resolve(true);

      // Tier1 優先キューで同時3本ずつデコードしつつ、最大 maxWaitMs で打ち切り
      var cap = typeof maxWaitMs === 'number' && maxWaitMs > 0 ? maxWaitMs : 1200;
      var i = 0;
      var allDone = new Promise(function (resolve) {
        var running = 0, finished = 0;
        function step() {
          if (finished >= pending.length) { resolve(true); return; }
          while (running < MAX_CONCURRENT && i < pending.length) {
            var u = pending[i++];
            running++;
            loadOne(u).then(function () {
              running--;
              finished++;
              step();
            });
          }
        }
        step();
      });
      return Promise.race([
        allDone,
        new Promise(function (r) { setTimeout(function () { r(false); }, cap); })
      ]);
    }

    function startBackground() {
      if (bgStarted) return;
      bgStarted = true;
      // Tier 0: UI＆ホーム展示＆先頭デッキ
      var tier0 = [
        UI_VISUALS.title_hero_bg,
        D.UI_ASSETS && D.UI_ASSETS.card_back,
        D.UI_ASSETS && D.UI_ASSETS.arena_bg,
        UI_VISUALS.boss_arena_bg,
        D.UI_ASSETS && D.UI_ASSETS.app_icon,
        UI_VISUALS.boss_pack,
        UI_VISUALS.pack_standard,
        UI_VISUALS.pack_fusion
      ];
      try {
        var d1 = Save.getDeck('p1', 0);
        if (d1 && d1.cards) d1.cards.slice(0, 4).forEach(function (id) {
          var c = D.CARDS_BY_ID[id];
          if (c) tier0.push(getCardImgSrc(c));
        });
      } catch (e) { /* 無視 */ }
      enqueue(tier0, 0);

      // Tier 2: 空き時間に残りユニーク画像を2枚ずつ静かにキャッシュ
      var rest = [];
      var seen = Object.create(null);
      tier0.forEach(function (u) { if (u) seen[u] = true; });
      (D.BOSSES || []).forEach(function (b) {
        if (b && b.image && !seen[b.image]) { seen[b.image] = true; rest.push(b.image); }
      });
      (D.CARDS || []).forEach(function (c) {
        var u = getCardImgSrc(c);
        if (u && !seen[u]) { seen[u] = true; rest.push(u); }
      });

      var idx = 0;
      var idleFn = global.requestIdleCallback || function (cb) { return setTimeout(cb, 140); };
      function feedIdle() {
        if (idx >= rest.length) return;
        if (queues[0].length === 0 && queues[1].length === 0 && queues[2].length < 2) {
          enqueue(rest.slice(idx, idx + 2), 2);
          idx += 2;
        }
        idleFn(feedIdle);
      }
      setTimeout(function () { idleFn(feedIdle); }, 900);
    }

    return {
      enqueue: enqueue,
      preloadForMatch: preloadForMatch,
      startBackground: startBackground,
      isLoaded: function (u) { return !!loaded[normUrl(u)]; },
      markLoaded: function (u) { var nu = normUrl(u); if (nu) loaded[nu] = true; }
    };
  })();
  BCB.AssetLoader = AssetLoader;

  // ================================================================ 共通3Dチルト＆3層ホロ BCB.CardTilt
  var CardTilt = (function () {
    var items = [];
    var rafId = 0;
    var lastTime = 0;

    function applyVars(it) {
      var maxDeg = it.mode === 'full' ? 16 : 10;
      var rx = (-it.y * maxDeg).toFixed(2) + 'deg';
      var ry = (it.x * maxDeg).toFixed(2) + 'deg';
      var mx = (50 + it.x * 42).toFixed(1) + '%';
      var my = (50 + it.y * 42).toFixed(1) + '%';
      var st = it.el.style;
      st.setProperty('--rx', rx);
      st.setProperty('--ry', ry);
      st.setProperty('--mx', mx);
      st.setProperty('--my', my);
    }

    function step(now) {
      rafId = 0;
      var dt = lastTime ? Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000)) : 0.016;
      lastTime = now;
      var calm = isCalmMode();
      var needMore = false;

      for (var i = items.length - 1; i >= 0; i--) {
        var it = items[i];
        if (!it.el || !it.el.isConnected) {
          detachItem(i);
          continue;
        }
        if (calm && !it.active) {
          if (Math.abs(it.x) > 0.005 || Math.abs(it.y) > 0.005) {
            it.x = 0; it.y = 0; it.vx = 0; it.vy = 0;
            applyVars(it);
          }
          it.running = false;
          continue;
        }

        if (it.active) {
          var follow = 1 - Math.exp(-18 * dt);
          it.x += (it.tx - it.x) * follow;
          it.y += (it.ty - it.y) * follow;
          it.vx = 0; it.vy = 0;
          applyVars(it);
          needMore = true;
        } else if (it.mode === 'full') {
          var gx = Math.sin((now + it.phase) / 920) * 0.28;
          var gy = Math.cos((now + it.phase) / 1280) * 0.18;
          // 減衰バネでアイドル目標点へ復帰（k=220, d=16）
          var ax = (gx - it.x) * 220 - it.vx * 16;
          var ay = (gy - it.y) * 220 - it.vy * 16;
          it.vx += ax * dt; it.vy += ay * dt;
          it.x += it.vx * dt; it.y += it.vy * dt;
          applyVars(it);
          needMore = true;
        } else if (it.running) {
          // touch モード：離した後は減衰バネ復帰し、0.6秒または静止で自動停止
          it.restTimer += dt;
          var ax2 = (0 - it.x) * 220 - it.vx * 16;
          var ay2 = (0 - it.y) * 220 - it.vy * 16;
          it.vx += ax2 * dt; it.vy += ay2 * dt;
          it.x += it.vx * dt; it.y += it.vy * dt;
          if (it.restTimer >= 0.6 || (Math.abs(it.x) < 0.004 && Math.abs(it.y) < 0.004 && Math.abs(it.vx) < 0.02 && Math.abs(it.vy) < 0.02)) {
            it.x = 0; it.y = 0; it.vx = 0; it.vy = 0;
            it.running = false;
          } else {
            needMore = true;
          }
          applyVars(it);
        }
      }

      if (needMore && items.length) {
        rafId = requestAnimationFrame(step);
      } else {
        lastTime = 0;
      }
    }

    function wake() {
      if (!rafId && items.length) {
        lastTime = 0;
        rafId = requestAnimationFrame(step);
      }
    }

    function detachItem(idx) {
      var it = items[idx];
      if (!it) return;
      if (it.el && it.handlers) {
        it.el.removeEventListener('pointerdown', it.handlers.down);
        it.el.removeEventListener('pointermove', it.handlers.move);
        it.el.removeEventListener('pointerup', it.handlers.up);
        it.el.removeEventListener('pointercancel', it.handlers.up);
        it.el.removeEventListener('pointerleave', it.handlers.leave);
        it.el.classList.remove('is-tilting');
      }
      items.splice(idx, 1);
    }

    function detach(node) {
      for (var i = items.length - 1; i >= 0; i--) {
        if (items[i].el === node) detachItem(i);
      }
    }

    function attach(node, mode) {
      if (!node || !node.classList) return;
      detach(node);
      var m = mode === 'full' ? 'full' : mode === 'touch' ? 'touch' : 'lite';
      node.dataset.tilt = m;
      if (m === 'lite') return;

      var it = {
        el: node, mode: m, active: false, running: m === 'full',
        pid: null, x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, restTimer: 0,
        phase: Math.random() * 6000, handlers: null
      };

      function updateTarget(e) {
        var r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        it.tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
        it.ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      }

      var handlers = {
        down: function (e) {
          if (e.button > 0) return;
          it.pid = e.pointerId;
          it.active = true;
          it.running = true;
          it.restTimer = 0;
          node.classList.add('is-tilting');
          updateTarget(e);
          wake();
        },
        move: function (e) {
          if (it.active && (it.pid === null || e.pointerId === it.pid)) {
            updateTarget(e);
            wake();
          } else if (m === 'full' && e.pointerType === 'mouse') {
            it.active = true;
            it.running = true;
            it.restTimer = 0;
            node.classList.add('is-tilting');
            updateTarget(e);
            wake();
          }
        },
        up: function (e) {
          if (it.pid !== null && e.pointerId !== it.pid) return;
          it.pid = null;
          it.active = false;
          it.restTimer = 0;
          node.classList.remove('is-tilting');
          wake();
        },
        leave: function (e) {
          if (e.pointerType === 'mouse' && it.pid === null) {
            it.active = false;
            it.restTimer = 0;
            node.classList.remove('is-tilting');
            wake();
          }
        }
      };

      it.handlers = handlers;
      node.addEventListener('pointerdown', handlers.down);
      node.addEventListener('pointermove', handlers.move);
      node.addEventListener('pointerup', handlers.up);
      node.addEventListener('pointercancel', handlers.up);
      node.addEventListener('pointerleave', handlers.leave);
      items.push(it);
      if (m === 'full') wake();
    }

    function clearAll() {
      for (var i = items.length - 1; i >= 0; i--) detachItem(i);
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      lastTime = 0;
    }

    return { attach: attach, detach: detach, clearAll: clearAll };
  })();
  BCB.CardTilt = CardTilt;

  // ================================================================ 小道具
  function el(tag, cls, content) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (content !== undefined && content !== null) {
      [].concat(content).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        n.appendChild(c.nodeType ? c : doc.createTextNode(String(c)));
      });
    }
    return n;
  }
  function button(cls, content, onTap, label) {
    var opts = (label && typeof label === 'object') ? label : null;
    var ariaLabel = opts ? opts.label : label;
    var b = el('button', 'bx-btn ' + (cls || ''), content);
    b.type = 'button';
    if (ariaLabel) b.setAttribute('aria-label', ariaLabel);
    onPress(b, onTap, !!(opts && opts.silent));
    return b;
  }
  /* 指1本ごとに追う。click は2人同時だと取りこぼすので使わない（キーボードの Enter だけ click で受ける） */
  function onPress(node, fn, silent) {
    var pid = null, sx = 0, sy = 0;
    node.addEventListener('pointerdown', function (e) {
      if (pid !== null || node.disabled || e.button > 0) return;
      pid = e.pointerId; sx = e.clientX; sy = e.clientY;
      node.classList.add('is-down');
      try { node.setPointerCapture(pid); } catch (x) { /* 合成イベント */ }
    });
    function end(e) {
      if (e.pointerId !== pid) return;
      pid = null; node.classList.remove('is-down');
      if (e.type === 'pointercancel' || node.disabled || !node.isConnected) return;
      if (Math.abs(e.clientX - sx) > 28 || Math.abs(e.clientY - sy) > 28) return;
      if (!silent) sfx('tap');
      fn(e);
    }
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('click', function (e) {
      if (e.detail === 0 && !node.disabled) {
        if (!silent) sfx('tap');
        fn(e);
      }
    });
  }
  function sfx(name, o) { if (global.GameAudio && typeof global.GameAudio.playSfx === 'function') global.GameAudio.playSfx(name, o); }
  function elemSfx(elem, o) { sfx(elem || 'light', o); }
  function playHitAudio(opts) {
    if (global.GameAudio && typeof global.GameAudio.playHit === 'function') {
      global.GameAudio.playHit(opts);
    } else {
      sfx('clash');
    }
  }
  function bgm(name) { if (global.GameAudio && typeof global.GameAudio.playBgm === 'function') global.GameAudio.playBgm(name); }
  function vfx(name) {
    var v = global.GameVFX;
    if (v && typeof v[name] === 'function') return v[name].apply(v, [].slice.call(arguments, 1));
  }
  function cameraCue(name, opts) {
    var v = global.GameVFX;
    if (v && typeof v.cameraCue === 'function') {
      try { return v.cameraCue(name, opts || {}); } catch (e) { /* 安全継続 */ }
    }
  }
  function setCameraTarget(elNode) {
    var v = global.GameVFX;
    if (v && typeof v.setCameraTarget === 'function') {
      try { v.setCameraTarget(elNode || null); } catch (e) { /* 安全継続 */ }
    }
  }
  function resetCameraTarget() {
    cameraCue('reset');
    setCameraTarget(null);
  }
  function playFinishCinematic(opts) {
    var v = global.GameVFX;
    if (v && typeof v.playFinishCinematic === 'function') {
      try { return v.playFinishCinematic(opts || {}); } catch (e) { /* 安全継続 */ }
    }
  }
  function pulseCardClass(node, cls, ms) {
    if (!node || !cls) return;
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
    setTimeout(function () {
      if (node && node.isConnected) node.classList.remove(cls);
    }, ms || 520);
  }
  function battleSpeedScale() {
    return isFastBattle() ? 0.6 : 1;
  }
  function stopCinematicVfx() {
    var v = global.GameVFX;
    if (!v) return;
    try {
      if (typeof v.stopBossDescent === 'function') v.stopBossDescent();
      if (typeof v.stopCinematic === 'function') v.stopCinematic();
    } catch (e) { /* 安全継続 */ }
  }
  function isMatchEnded(m, r) {
    if (!m) return true;
    if (m.finished || m._finishCinematicPlayed || (r && r.finished)) return true;
    try {
      var st = m.game && typeof m.game.getState === 'function' ? m.game.getState() : null;
      if (st && (st.winner || st.finished || st.phase === 'finished')) return true;
    } catch (e) { /* 無視 */ }
    return false;
  }
  var beatSyncTimer = 0;
  var beatSyncTarget = null;
  function stopBattleBeatSync() {
    if (beatSyncTimer) {
      clearInterval(beatSyncTimer);
      beatSyncTimer = 0;
    }
    if (beatSyncTarget) {
      beatSyncTarget.classList.remove('is-beat-pulse');
      beatSyncTarget = null;
    }
  }
  function startBattleBeatSync(m) {
    stopBattleBeatSync();
    if (!m || !m.ui || !m.ui.arenaDepth) return;
    var node = m.ui.arenaDepth;
    beatSyncTarget = node;
    var lastBeat = -1;
    beatSyncTimer = setInterval(function () {
      if (!m || m.dead || currentScreen !== 'battle' || !node.isConnected) {
        stopBattleBeatSync();
        return;
      }
      if (m.paused || isCalmMode()) {
        if (node.classList.contains('is-beat-pulse')) node.classList.remove('is-beat-pulse');
        return;
      }
      var A = global.GameAudio;
      if (!A || typeof A.getBeatInfo !== 'function') return;
      var info = null;
      try { info = A.getBeatInfo(); } catch (e) { return; }
      if (!info || !(info.bpm > 0) || typeof info.phase !== 'number') {
        if (node.classList.contains('is-beat-pulse')) node.classList.remove('is-beat-pulse');
        return;
      }
      var inHead = info.phase >= 0 && info.phase < 0.16;
      if (inHead) {
        if (info.beat !== lastBeat) {
          lastBeat = info.beat;
          node.classList.remove('is-beat-pulse');
          void node.offsetWidth;
          node.classList.add('is-beat-pulse');
        }
      } else if (node.classList.contains('is-beat-pulse')) {
        node.classList.remove('is-beat-pulse');
      }
    }, 50);
  }
  function setCinemaDrama(m, mode) {
    if (!m || !m.ui) return;
    var bars = m.ui.cinemaBars, vig = m.ui.dramaVignette, depth = m.ui.arenaDepth;
    var on = !!mode && mode !== 'off';
    // 黒帯・暗幕は Canvas 側（vfx.js）に一本化し、CSS 側の二重黒帯・金線重複を抑止
    if (bars) {
      bars.classList.remove('is-on', 'is-od', 'is-boss', 'is-finish');
    }
    if (vig) {
      vig.classList.toggle('is-on', on);
      vig.classList.toggle('is-od', mode === 'od');
      vig.classList.toggle('is-boss', mode === 'boss');
      vig.classList.toggle('is-finish', mode === 'finish');
    }
    if (depth) {
      depth.classList.toggle('is-boss', mode === 'boss');
      depth.classList.toggle('is-od', mode === 'od');
    }
  }
  async function triggerFinishCinematic(m, opts, waitMs) {
    if (!m || m._finishCinematicPlayed) return;
    m._finishCinematicPlayed = true;
    var o = opts || {};
    setCinemaDrama(m, 'finish');
    sfx('finish_boom', { element: o.elem || 'light', isBoss: !!o.isBoss });
    // とどめ時の決着文字は VFX 側の主役演出に一本化（ui.js 側の重複バナーを出さない）
    playFinishCinematic({
      x: o.x,
      y: o.y,
      elem: o.elem || 'light',
      winnerText: o.winnerText || 'FINISH!!',
      isBoss: !!o.isBoss,
      speedScale: battleSpeedScale()
    });
    if (waitMs !== 0) {
      var finDur = (global.GameVFX && global.GameVFX.TIMING && global.GameVFX.TIMING.finishEnd) || 1650;
      var hold = Math.max(750, Math.min(1800, speedMs(waitMs || finDur)));
      try {
        await wait(m, hold, true);
      } finally {
        stopCinematicVfx();
        cameraCue('reset');
        setCinemaDrama(m, null);
      }
    }
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function center(node) {
    var r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* 非対応 */ } }

  // 開いている全モーダル（ガチャ・図鑑・タワー・設定・ミッション・称号・本体）を最上位順で検出
  function isNodeVisible(node) {
    if (!node || !node.isConnected) return false;
    var cs = global.getComputedStyle ? global.getComputedStyle(node) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    var rects = node.getClientRects ? node.getClientRects() : null;
    return !rects || rects.length > 0;
  }
  function effectiveZIndex(node) {
    var cur = node, best = 0;
    while (cur && cur !== doc.body && cur !== doc.documentElement) {
      var cs = global.getComputedStyle ? global.getComputedStyle(cur) : null;
      if (cs && cs.zIndex && cs.zIndex !== 'auto') {
        var z = Number(cs.zIndex);
        if (isFinite(z) && z > best) best = z;
      }
      cur = cur.parentElement;
    }
    return best;
  }
  function getVisibleModals() {
    var raw = doc.querySelectorAll('.bx-modal, .bg-modal-back, .bm-backdrop, .bt-backdrop, [aria-modal="true"], #modal-layer > *');
    var list = [];
    for (var i = 0; i < raw.length; i++) {
      var elNode = raw[i];
      if (!elNode || elNode.classList.contains('bx-toast') || elNode.classList.contains('bx-mpop-layer')) continue;
      var rootOverlay = elNode.closest('.bx-modal, .bg-modal-back, .bm-backdrop, .bt-backdrop') || elNode;
      if (list.indexOf(rootOverlay) >= 0) continue;
      if (!isNodeVisible(rootOverlay)) continue;
      list.push(rootOverlay);
    }
    list.sort(function (a, b) {
      var za = effectiveZIndex(a), zb = effectiveZIndex(b);
      if (za !== zb) return za - zb;
      if (a === b) return 0;
      var pos = a.compareDocumentPosition ? a.compareDocumentPosition(b) : 0;
      return (pos & 4) ? -1 : 1;
    });
    return list;
  }
  function getTopVisibleModal() {
    var list = getVisibleModals();
    return list.length ? list[list.length - 1] : null;
  }
  function hasOpenModal() {
    return getVisibleModals().length > 0;
  }
  function closeTopModal(top) {
    if (!top) return false;
    var closeSelector = '.bx-modal-close, .bg-modal-close, .bm-close, .bt-close, .bt-modal-close, .bt-x, [data-modal-close], button[aria-label="とじる"]';
    var closeBtn = top.querySelector(closeSelector);
    if (closeBtn && !closeBtn.disabled && isNodeVisible(closeBtn)) {
      closeBtn.click();
      return true;
    }
    // 結果・お祝いモーダルなど意図的に閉じないモーダルはホーム遷移だけ阻止して残す
    if (top.querySelector('.is-result, .is-boss-celebrate')) {
      return false;
    }
    // ポーズモーダルは「つづける」で安全に解除
    if (top.querySelector('.bx-pause-menu')) {
      var contBtn = top.querySelector('.bx-pause-menu .bx-btn.is-main');
      if (contBtn && !contBtn.disabled) { contBtn.click(); return true; }
    }
    // その他オーバーレイ（ボタン名が「とじる」「もどる」「やめる」等）を広く検出
    var btns = top.querySelectorAll('button:not([disabled])');
    for (var i = btns.length - 1; i >= 0; i--) {
      var txt = (btns[i].textContent || '').trim();
      if (/^(✕|×|とじる|やめる|もどる|わかった！?)$/.test(txt) && isNodeVisible(btns[i])) {
        btns[i].click();
        return true;
      }
    }
    // 最終手段：Escape キーで外部モーダルのキーハンドラを呼ぶ
    if (top.classList.contains('bg-modal-back') || top.classList.contains('bm-backdrop') || top.classList.contains('bt-backdrop')) {
      try {
        doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return true;
      } catch (e) { /* 無視 */ }
    }
    return false;
  }

  // Android端スワイプ「戻る」対策：全モーダル最上位1枚閉じ＋画面履歴の安全管理（検見高1・P1-7）
  function pushHistoryScreen(name) {
    if (!global.history || typeof global.history.pushState !== 'function') return;
    try {
      if (!historyReady) {
        global.history.replaceState({ bxScreen: name }, '');
        historyReady = true;
      } else {
        global.history.pushState({ bxScreen: name }, '');
      }
    } catch (e) { /* file:// 等の制限環境では安全に無視 */ }
  }
  function setupBackGuard() {
    global.addEventListener('popstate', function () {
      if (ignorePopOnce) { ignorePopOnce = false; return; }
      var topModal = getTopVisibleModal();
      if (topModal) {
        closeTopModal(topModal);
        pushHistoryScreen(currentScreen || 'home');
        return;
      }
      if (currentScreen === 'battle' && M && !M.dead) {
        pushHistoryScreen('battle');
        if (!M.paused) openPause(M);
        return;
      }
      if (currentScreen && currentScreen !== 'home' && currentScreen !== 'title') {
        showHome();
        return;
      }
      pushHistoryScreen(currentScreen || 'home');
      toast('🏠 いま ホームがめん だよ');
    });
  }

  function cleanupScreenCtrl() {
    if (activeScreenCtrl && typeof activeScreenCtrl.destroy === 'function') {
      try { activeScreenCtrl.destroy(); } catch (e) { /* 無視 */ }
    }
    activeScreenCtrl = null;
  }
  function setScreen(name, node) {
    if (name !== 'battle') {
      stopBattleBeatSync();
      stopCinematicVfx();
      resetCameraTarget();
      if (M) {
        M.dead = true;
        if (M.resume) M.resume.splice(0).forEach(function (f) { f(); });
        M = null;
      }
    }
    cleanupScreenCtrl();
    CardTilt.clearAll();
    vfx('clear');
    if (cutin) { cutin.classList.remove('is-skip'); cutin.textContent = ''; }
    modal.textContent = '';
    var changed = currentScreen !== name;
    currentScreen = name;
    root.textContent = '';
    root.dataset.screen = name;
    root.appendChild(node);
    if (changed) pushHistoryScreen(name);
  }
  function toast(text, o) {
    var t = el('div', 'bx-toast' + (o && o.flip ? ' is-flip' : ''), text);
    t.setAttribute('role', 'status');
    ((o && o.host) || modal).appendChild(t);
    setTimeout(function () { t.remove(); }, 1900);
  }
  function openModal(title, body, o) {
    o = o || {};
    interruptMissionPopForModal();
    var wrap = el('div', 'bx-modal'), box = el('section', 'bx-modal-box ' + (o.cls || ''));
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
    function close() { wrap.remove(); if (o.onClose) o.onClose(); }
    box.appendChild(el('h2', 'bx-modal-title', title));
    box.appendChild(body);
    if (!o.noClose) box.appendChild(button('is-sub bx-modal-close', o.closeLabel || 'とじる', close));
    wrap.appendChild(box); modal.appendChild(wrap);
    return { close: close, box: box, wrap: wrap };
  }

  // バトル中リアルタイム・ミッション達成ポップ（操作非ブロック・2.4秒）
  function ensureMissionPopLayer() {
    if (missionPopLayer && missionPopLayer.isConnected) return missionPopLayer;
    missionPopLayer = el('div', 'bx-mpop-layer');
    var shell = doc.getElementById('app-shell') || doc.body;
    shell.appendChild(missionPopLayer);
    return missionPopLayer;
  }
  function interruptMissionPopForModal() {
    if (!missionPopActive) return;
    var cur = missionPopActive;
    missionPopActive = null;
    if (cur.card && cur.card.isConnected) cur.card.remove();
    if (missionPopLayer) missionPopLayer.textContent = '';
    if (cur.mission) missionPopQueue.unshift(cur.mission);
    if (typeof cur.abort === 'function') cur.abort();
  }
  function formatRewardShort(rw) {
    if (!rw || typeof rw !== 'object') return '';
    var parts = [];
    if (rw.jewels) parts.push('💎+' + rw.jewels);
    if (rw.tickets) parts.push('🎟️+' + rw.tickets);
    if (rw.ssrTickets) parts.push('🌟SSRチケ+' + rw.ssrTickets);
    if (rw.urTickets) parts.push('🌈URチケ+' + rw.urTickets);
    if (rw.shards) parts.push('🔷+' + rw.shards);
    return parts.join(' ');
  }
  function showMissionPop(missions) {
    if (!Array.isArray(missions) || !missions.length) return;
    missions.forEach(function (ms) {
      if (ms && ms.name) missionPopQueue.push(ms);
    });
    if (missionPopRunning) return;
    missionPopRunning = true;
    (async function drain() {
      var host = ensureMissionPopLayer();
      while (missionPopQueue.length) {
        // お祝いモーダル・結果モーダル等の表示中はキュー待機して絶対に重ならない（N-9・検見低1）
        while (hasOpenModal()) {
          await sleep(320);
        }
        var ms = missionPopQueue.shift();
        var rwText = formatRewardShort(ms.reward);
        var card = el('div', 'bx-mpop', [
          el('span', 'bx-mpop-ico', ms.icon || '🎉'),
          el('div', 'bx-mpop-body', [
            el('b', '', '🎉 たっせい！「' + ms.name + '」'),
            rwText ? el('small', '', rwText + '（ミッションで もらえるよ！）') : null
          ])
        ]);
        var aborted = false;
        var abortResolve = null;
        var abortPromise = new Promise(function (r) { abortResolve = r; });
        missionPopActive = {
          mission: ms,
          card: card,
          abort: function () { aborted = true; if (abortResolve) abortResolve(); }
        };
        host.textContent = '';
        host.appendChild(card);
        sfx('reward', { volume: 0.65 });
        var deadline = Date.now() + 2400;
        while (!aborted && Date.now() < deadline) {
          if (hasOpenModal()) {
            interruptMissionPopForModal();
            break;
          }
          await Promise.race([sleep(Math.min(120, Math.max(20, deadline - Date.now()))), abortPromise]);
        }
        if (aborted) continue;
        missionPopActive = null;
        card.classList.add('is-out');
        await sleep(240);
        if (card.isConnected) card.remove();
      }
      missionPopRunning = false;
    })();
  }

  // ================================================================ カード描画（N〜LR + 新BOSS + 絵抜け0% + 3Dチルト）
  function buildVariantStyle(av, artNode, bossFocus) {
    var filters = [];
    if (av && typeof av === 'object') {
      if (typeof av.hueRotate === 'number' && av.hueRotate !== 0) filters.push('hue-rotate(' + av.hueRotate + 'deg)');
      if (typeof av.saturate === 'number' && av.saturate !== 1) filters.push('saturate(' + av.saturate + ')');
      if (typeof av.brightness === 'number' && av.brightness !== 1) filters.push('brightness(' + av.brightness + ')');
      if (typeof av.contrast === 'number' && av.contrast !== 1) filters.push('contrast(' + av.contrast + ')');
    }
    if (filters.length) artNode.style.setProperty('--av-filter', filters.join(' '));

    var transforms = [];
    var ox = (av && typeof av.offsetX === 'number' && isFinite(av.offsetX)) ? av.offsetX : 0;
    var oy = (av && typeof av.offsetY === 'number' && isFinite(av.offsetY)) ? av.offsetY : 0;
    var hasOffset = ox !== 0 || oy !== 0;
    if (hasOffset) transforms.push('translate(' + ox + '%, ' + oy + '%)');
    if (av && av.flipX) transforms.push('scaleX(-1)');
    var zoom = (bossFocus && typeof bossFocus.zoom === 'number') ? bossFocus.zoom : (av && typeof av.zoom === 'number' ? av.zoom : 1);
    if (zoom !== 1) transforms.push('scale(' + zoom + ')');
    if (transforms.length) artNode.style.setProperty('--av-transform', transforms.join(' '));

    if (bossFocus && bossFocus.pos) {
      artNode.style.objectPosition = bossFocus.pos;
      artNode.style.transformOrigin = bossFocus.pos;
    } else if (av && Array.isArray(av.focus) && av.focus.length >= 2) {
      var pos = av.focus[0] + '% ' + av.focus[1] + '%';
      artNode.style.objectPosition = pos;
      artNode.style.transformOrigin = hasOffset ? '50% 50%' : pos;
    } else if (hasOffset) {
      artNode.style.transformOrigin = '50% 50%';
    }
  }

  function attachResilientArt(art, imgSrc, face, skel, fallback, useSync) {
    art.decoding = useSync ? 'sync' : 'async';
    art.loading = 'eager';
    art.draggable = false;
    var retries = 0;

    function markOk(instant) {
      if (!(art.complete && art.naturalWidth > 0)) return;
      AssetLoader.markLoaded(imgSrc);
      art.classList.add('is-loaded');
      if (instant) art.classList.add('is-instant');
      if (skel) skel.classList.add('is-loaded');
    }

    art.onload = function () {
      if (art.complete && art.naturalWidth > 0) markOk(AssetLoader.isLoaded(imgSrc));
    };
    art.onerror = function () {
      if (retries < 2 && imgSrc) {
        retries++;
        var waitMs = retries === 1 ? 300 : 900;
        setTimeout(function () {
          if (!art.isConnected) return;
          art.src = '';
          art.src = imgSrc;
        }, waitMs);
        return;
      }
      // 2回失敗しても真っ暗・壊れアイコンにしない（属性グラデ＋種族絵文字＋カード名エンブレム表示）
      art.style.display = 'none';
      if (skel) skel.classList.add('is-loaded');
      if (fallback) fallback.classList.add('is-show');
    };

    // img.complete && img.naturalWidth > 0 が確認できるまではスケルトン下地を絶対に消さない（検見低1）
    art.src = imgSrc;
    if (art.complete && art.naturalWidth > 0) {
      markOk(true);
    } else if (typeof art.decode === 'function') {
      art.decode().then(function () {
        if (art.complete && art.naturalWidth > 0) markOk(AssetLoader.isLoaded(imgSrc));
      }, function () { /* onerror/onload に任せる */ });
    }
  }

  function renderCardElement(card, opts) {
    var o = opts || {};
    var c = typeof card === 'string' ? D.CARDS_BY_ID[card] : card;
    var n = el('div', 'bx-card bx-size-' + (o.size || 'md'));
    if (o.width) n.style.width = o.width + 'px';
    var inner = el('div', 'bx-card-in'), back = el('div', 'bx-card-back');
    var backImg = el('img');
    backImg.decoding = 'sync';
    backImg.alt = 'うらむきの カード';
    backImg.draggable = false;
    backImg.onerror = function () { backImg.style.display = 'none'; };
    backImg.src = D.UI_ASSETS.card_back;
    back.appendChild(backImg);

    var tiltMode = o.tilt === false ? 'lite' : (o.tilt || 'lite');

    if (c) {
      var elem = getElem(c.element), tribe = getTribe(c.tribe);
      var isBoss = isBossCardObj(c);
      var av = c.artVariant && typeof c.artVariant === 'object' ? c.artVariant : null;
      var bossFocus = isBoss ? getBossFocus(c) : null;
      var kira = Math.max(1, Math.min(5, Number(o.kira) || 1));
      var frameStyle = isBoss
        ? ((av && av.frameStyle) || 'boss_abyss_gold')
        : ((av && av.frameStyle) || DEFAULT_FRAME_BY_RARITY[c.rarity] || 'r_metallic');
      var imgSrc = getCardImgSrc(c);
      var useSync = o.syncDecode !== false;

      n.dataset.card = c.id;
      n.dataset.rarity = c.rarity;
      n.dataset.frame = frameStyle;
      n.dataset.kira = String(kira);
      n.dataset.tilt = tiltMode;
      n.style.setProperty('--elem', elem.color);
      n.style.setProperty('--tribe', tribe.color || elem.color);

      if (!o.locked && isBoss) {
        n.classList.add('is-boss-card');
        inner.appendChild(el('div', 'bx-boss-aura'));
      }

      var face = el('div', 'bx-card-face');
      // 常設の属性色グラデ＋種族絵文字スケルトン受け皿（真っ暗な空き枠を永久撲滅）
      var skel = el('div', 'bx-art-skel', [
        el('span', 'bx-skel-ico', tribe.emoji)
      ]);
      skel.setAttribute('aria-hidden', 'true');
      face.appendChild(skel);

      var fallback = el('div', 'bx-art-fallback', [
        el('span', 'bx-fb-ico', tribe.emoji),
        el('b', 'bx-fb-name', c.name)
      ]);
      fallback.setAttribute('aria-hidden', 'true');
      face.appendChild(fallback);

      if (o.locked) {
        n.classList.add('is-locked');
        var sh = el('img', 'bx-art');
        sh.alt = 'まだ もっていない カード';
        if (bossFocus && bossFocus.pos) sh.style.objectPosition = bossFocus.pos;
        else if (av && Array.isArray(av.focus) && av.focus.length >= 2) sh.style.objectPosition = av.focus[0] + '% ' + av.focus[1] + '%';
        attachResilientArt(sh, imgSrc, face, skel, fallback, useSync);
        face.appendChild(sh);
        face.appendChild(el('div', 'bx-lock', [el('b', '', '？'), el('span', '', tribe.emoji + ' ' + tribe.name)]));
      } else {
        var art = el('img', 'bx-art');
        art.alt = c.name;
        buildVariantStyle(av, art, bossFocus);
        attachResilientArt(art, imgSrc, face, skel, fallback, useSync);
        face.appendChild(art);

        if (isBoss) {
          var bv = el('div', 'bx-boss-vignette');
          bv.setAttribute('aria-hidden', 'true');
          face.appendChild(bv);
        }

        var tintColor = (bossFocus && bossFocus.tint) || (av && av.tint && av.tint.color);
        if (tintColor) {
          var tint = el('div', 'bx-tint');
          tint.style.background = tintColor;
          tint.style.mixBlendMode = (av && av.tint && av.tint.blend) || 'screen';
          face.appendChild(tint);
        }

        if (av && av.overlayFx && av.overlayFx !== 'none') {
          var fx = el('div', 'bx-fx bx-fx-' + av.overlayFx);
          fx.setAttribute('aria-hidden', 'true');
          face.appendChild(fx);
        }

        // 4隅集約：左上＝コスト＆レアリティ＆キラ印、右上＝属性＆種族（中央顔100%無遮蔽）
        var baseCost = c.category === 'fusion' ? c.fusion_cost : c.cost;
        var cost = o.costOverride === undefined || o.costOverride === null ? baseCost : o.costOverride;
        face.appendChild(el('div', 'bx-cost' + (cost < baseCost ? ' is-cheap' : ''), cost));
        face.appendChild(el('div', 'bx-elem', elem.emoji));
        face.appendChild(el('div', 'bx-tribe', tribe.emoji));

        // BOSSカードは上端の👑 BOSS王冠バッジのみにして重複「BOSS」札を外し絵を広く見せる（N-2）
        if (!isBoss) {
          var rarText = c.rarity === 'LR' ? '👑 LR' : c.rarity;
          face.appendChild(el('div', 'bx-rar is-r-' + c.rarity, rarText));
        }

        // キラLv2〜4・Lv5「👑きわみ」をパワー数字と重ならない左上コスト下（レア札の下）へ配置（N-14）
        if (kira >= 2) {
          face.appendChild(el('div', 'bx-kira-badge is-k' + kira + (isBoss ? ' is-boss-pos' : ''), kira === 5 ? (isBoss ? '👑きわみ' : '👑Lv5') : '★' + kira));
        }

        // 読めない漢字紋章は5歳・9歳に不要のため非表示化（P1-2）

        var boost = Number(o.towerBoost || 0);
        var dispPower = c.power + boost;
        var powEl = el('span', 'bx-power' + (boost > 0 ? ' is-boosted' : ''), dispPower);
        var skillEmoji = (c.skill && c.skill.emoji) || '⚔️';
        var name = el('div', 'bx-name', c.name);
        name.style.setProperty('--len', Math.max(8, c.name.length));
        face.appendChild(el('div', 'bx-info', [
          el('div', 'bx-row', [
            el('span', 'bx-skill', [skillEmoji, boost > 0 ? el('i', 'bx-tboost', '+' + boost) : null]),
            powEl
          ]),
          name
        ]));

        // 3層ホログラム（レア度＆キラLvに応じて有効化）
        var rarRank = getRarityRank(c.rarity);
        var needHolo = rarRank >= 2 || kira >= 2 || frameStyle === 'sr_holo' || frameStyle === 'ssr_gold' || frameStyle === 'ur_prism' || frameStyle === 'lr_obsidian_rainbow' || isBoss;
        if (needHolo) face.appendChild(el('div', 'bx-holo'));
        face.appendChild(el('div', 'bx-glare'));
        if (tiltMode !== 'lite' && (rarRank >= 3 || kira >= 3 || isBoss)) {
          face.appendChild(el('div', 'bx-glit'));
        }
        if (c.rarity === 'LR' || kira >= 4) face.appendChild(el('div', 'bx-aura'));
      }
      inner.appendChild(face);
      if (!o.locked && isBoss) {
        inner.appendChild(el('div', 'bx-boss-crest', '👑 BOSS'));
      } else if (!o.locked && c.rarity === 'LR') {
        n.classList.add('is-lr');
        inner.appendChild(el('div', 'bx-lr-crown', '👑'));
      }
      if (!o.locked && kira >= 5) {
        n.classList.add('is-kira-max');
      }
    }
    inner.appendChild(back);
    n.appendChild(inner);
    if (o.badge) n.appendChild(el('div', 'bx-badge', o.badge));
    if (o.faceDown || !c) n.classList.add('is-down-face');
    if (o.glow) n.classList.add('is-glow');
    if (o.onTap) {
      n.tabIndex = 0; n.setAttribute('role', 'button');
      n.setAttribute('aria-label', o.locked || !c ? 'カード' : c.name + ' パワー' + c.power);
      onPress(n, function (e) { o.onTap(c, n, e); });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onTap(c, n, e); } });
    }
    if (c && !o.locked && tiltMode !== 'lite') {
      CardTilt.attach(n, tiltMode);
    }
    return n;
  }

  // ================================================================ タイトル（背景全面ヒーロー画・v表記撤去）
  function logo(cls) {
    return el('h1', 'bx-logo ' + (cls || ''), [
      el('span', 'l1', 'ブレイブ'),
      el('span', 'l2', 'クロス・バトル'),
      el('small', '', 'BRAVE CROSS BATTLE')
    ]);
  }
  function showTitle() {
    var s = el('div', 'bx-screen bx-title');
    var bg = el('img', 'bx-title-bg');
    bg.decoding = 'sync';
    bg.src = UI_VISUALS.title_hero_bg;
    bg.alt = '';
    bg.draggable = false;
    bg.onerror = function () { bg.style.display = 'none'; };
    s.appendChild(bg);
    s.appendChild(el('div', 'bx-title-shade'));

    var wrap = el('div', 'bx-title-inner', [
      logo(),
      el('div', 'bx-title-pill', 'ぜん ' + D.CARDS.length + 'まい ＆ ボス ' + D.BOSSES.length + 'たい ＆ クロスタワー！')
    ]);
    var started = false;
    var chimePlayed = false;
    var startBtn = button('is-main is-huge bx-pulse bx-start-btn', '▶ スタート！', function () {
      if (started) return;
      started = true;
      if (global.GameAudio && typeof global.GameAudio.unlock === 'function') global.GameAudio.unlock();
      sfx('burst'); bgm('title');
      goFullscreen();
      var c = center(s); vfx('playClash', c.x, c.y, 'light', 1);
      setTimeout(showHome, 380);
    }, { silent: true });
    wrap.appendChild(startBtn);

    var audioHint = el('button', 'bx-audio-hint is-locked', '🔊 タップすると おとが なるよ！');
    audioHint.type = 'button';
    audioHint.setAttribute('aria-live', 'polite');

    function getAudioStateSafe() {
      if (global.GameAudio && typeof global.GameAudio.getState === 'function') {
        return global.GameAudio.getState();
      }
      return { unlocked: false, muted: !!settings().muted };
    }
    function syncAudioHint(state) {
      var st = state || getAudioStateSafe();
      var muted = !!st.muted;
      var unlocked = !!st.unlocked;
      audioHint.classList.remove('is-muted', 'is-locked', 'is-hidden');
      if (muted) {
        audioHint.classList.add('is-muted');
        audioHint.textContent = '🔇 おとが オフだよ（タップで オン）';
        audioHint.disabled = false;
        audioHint.tabIndex = 0;
        audioHint.setAttribute('aria-hidden', 'false');
      } else if (!unlocked) {
        audioHint.classList.add('is-locked');
        audioHint.textContent = '🔊 タップすると おとが なるよ！';
        audioHint.disabled = false;
        audioHint.tabIndex = 0;
        audioHint.setAttribute('aria-hidden', 'false');
      } else {
        audioHint.classList.add('is-hidden');
        audioHint.disabled = true;
        audioHint.tabIndex = -1;
        audioHint.setAttribute('aria-hidden', 'true');
      }
    }
    function isStartBtnTarget(target) {
      if (!target) return false;
      if (target === startBtn) return true;
      if (typeof target.closest === 'function') return !!target.closest('.bx-start-btn');
      var cur = target.parentNode;
      while (cur) {
        if (cur === startBtn) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    onPress(audioHint, function (e) {
      var A = global.GameAudio;
      var mutedNow = (A && typeof A.isMuted === 'function' && A.isMuted()) || !!settings().muted;
      if (mutedNow) {
        if (Save && typeof Save.updateSettings === 'function') Save.updateSettings({ muted: false });
        if (A && typeof A.setMuted === 'function') A.setMuted(false);
        applySettings();
        if (A && typeof A.unlock === 'function') A.unlock(e);
        bgm('title');
        if (!chimePlayed && !started) {
          chimePlayed = true;
          sfx('title_chime');
        }
        syncAudioHint(getAudioStateSafe());
      } else {
        if (A && typeof A.unlock === 'function') A.unlock(e);
        bgm('title');
        var st = getAudioStateSafe();
        if (st.unlocked && !chimePlayed && !started && !st.muted) {
          chimePlayed = true;
          sfx('title_chime');
        }
        syncAudioHint(st);
      }
    }, true);
    wrap.appendChild(audioHint);

    function onAudioState(e) {
      if (currentScreen !== 'title' || !s.isConnected) return;
      var detail = (e && e.detail) ? e.detail : getAudioStateSafe();
      syncAudioHint(detail);
      if (detail && detail.justUnlocked && !detail.muted && !chimePlayed && !started) {
        if (detail.source === 'gesture' && !isStartBtnTarget(detail.target)) {
          chimePlayed = true;
          sfx('title_chime');
        }
      }
    }

    s.appendChild(wrap);
    setScreen('title', s);
    global.addEventListener('bcb:audio-state', onAudioState);
    activeScreenCtrl = {
      destroy: function () {
        global.removeEventListener('bcb:audio-state', onAudioState);
      }
    };
    bgm('title');
    syncAudioHint(getAudioStateSafe());
    vfx('playAmbientSparkles', true);
  }
  function goFullscreen() {
    var d = doc.documentElement;
    if (doc.fullscreenElement || !d.requestFullscreen) return;
    try { var p = d.requestFullscreen({ navigationUI: 'hide' }); if (p && p.catch) p.catch(function () {}); } catch (e) { /* 使えない端末 */ }
  }

  // ================================================================ 外部画面への遷移
  function openMeta(name, fn) {
    var m = BCB.MetaUI;
    if (!m || typeof m[fn] !== 'function') { toast('いま じゅんびちゅう だよ'); return; }
    var s = el('div', 'bx-screen'); setScreen(name, s);
    var ctrl = m[fn](s, showHome);
    if (ctrl && typeof ctrl.destroy === 'function') activeScreenCtrl = ctrl;
  }
  function openGacha() {
    var G = BCB.GachaUI;
    if (!G || typeof G.renderGachaScreen !== 'function') { toast('ガチャは じゅんびちゅう だよ'); return; }
    var s = el('div', 'bx-screen'); setScreen('gacha', s);
    var ctrl = G.renderGachaScreen(s, showHome);
    if (ctrl && typeof ctrl.destroy === 'function') activeScreenCtrl = ctrl;
  }
  function openShuffle() {
    var G = BCB.GachaUI;
    if (!G || typeof G.renderLuckyShuffleScreen !== 'function') { toast('5まいシャッフルは じゅんびちゅう だよ'); return; }
    var s = el('div', 'bx-screen'); setScreen('shuffle', s);
    var ctrl = G.renderLuckyShuffleScreen(s, showHome);
    if (ctrl && typeof ctrl.destroy === 'function') activeScreenCtrl = ctrl;
  }
  function openTower(outcome) {
    var T = BCB.TowerUI;
    if (!T || typeof T.renderTowerScreen !== 'function') { toast('クロスタワーは じゅんびちゅう だよ'); return; }
    var s = el('div', 'bx-screen'); setScreen('tower', s);
    var ctrl = T.renderTowerScreen(s, showHome, function (runObj) {
      startTowerBattle(runObj, function (battleRes) {
        if (battleRes && battleRes.aborted) {
          openTower();
          return;
        }
        bgm('pack');
        var comp = (BCB.Tower && typeof BCB.Tower.completeFloorBattle === 'function')
          ? BCB.Tower.completeFloorBattle(runObj, battleRes)
          : null;
        openTower(comp);
      });
    });
    if (ctrl && typeof ctrl.destroy === 'function') activeScreenCtrl = ctrl;
    if (outcome && ctrl && typeof ctrl.showBattleOutcome === 'function') {
      ctrl.showBattleOutcome(outcome);
    }
  }

  /* rewards = Engine の result.rewards。たいめんは P2 のパックを P2 側に向ける */
  function extractPacksFromRes(res, layout) {
    var packs = [];
    if (!res || !Array.isArray(res.rewards)) return packs;
    res.rewards.forEach(function (r) {
      (r.packs || []).forEach(function (p) {
        var x = { player: r.side, rotate: layout === 'face' && r.side === 'p2' };
        Object.keys(p).forEach(function (key) { x[key] = p[key]; });
        packs.push(x);
      });
    });
    return packs;
  }
  function loadLocalPendingPacks() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(PENDING_PACKS_KEY) : null;
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveLocalPendingPacks(arr) {
    try {
      if (!global.localStorage) return;
      if (!arr || !arr.length) global.localStorage.removeItem(PENDING_PACKS_KEY);
      else global.localStorage.setItem(PENDING_PACKS_KEY, JSON.stringify(arr.slice(-50)));
    } catch (e) { /* 容量超過等は無視 */ }
  }
  function getPendingPacks() {
    var fromSave = [];
    try {
      if (Save && typeof Save.getPendingPacks === 'function') {
        var sList = Save.getPendingPacks();
        if (Array.isArray(sList)) fromSave = sList.slice();
      }
    } catch (e) { /* 無視 */ }
    var fromLocal = loadLocalPendingPacks();
    return fromSave.concat(fromLocal);
  }
  function addPendingPacksFromRes(res, layout, mode) {
    if (res && res._pendingSaved) {
      var prev = res._pendingSaveResult || { added: 0, full: false, entries: res._pendingPackEntries || [] };
      return {
        added: 0,
        alreadySaved: true,
        full: !!prev.full,
        entries: Array.isArray(res._pendingPackEntries) ? res._pendingPackEntries : []
      };
    }
    var packs = extractPacksFromRes(res, layout);
    if (!packs.length) return { added: 0, alreadySaved: false, full: false, entries: [] };
    var entries = [];
    if (Save && typeof Save.addPendingPack === 'function') {
      var added = 0;
      var full = false;
      packs.forEach(function (p) {
        try {
          var r = Save.addPendingPack({
            player: p.player || 'p1',
            reason: p.reason || 'battle_reward',
            mode: mode || p.mode || null,
            guaranteedMinRarity: p.guaranteedMinRarity || p.minRarity || null,
            createdAt: Date.now()
          });
          if (r && r.ok === false) {
            full = true;
          } else {
            added++;
            entries.push({
              source: 'save',
              pack: (r && r.pack) ? r.pack : null,
              cfg: Object.assign({}, p)
            });
          }
        } catch (e) { /* フォールバック */ }
      });
      var saveOut = { added: added, alreadySaved: false, full: full, entries: entries };
      if (res && typeof res === 'object') {
        res._pendingSaved = true;
        res._pendingPackEntries = entries;
        res._pendingSaveResult = saveOut;
      }
      return saveOut;
    }
    var cur = loadLocalPendingPacks();
    var localAdded = 0;
    var localFull = false;
    packs.forEach(function (p, idx) {
      if (cur.length >= 50) { localFull = true; return; }
      var item = Object.assign({}, p, { _lid: 'lp_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 6) });
      cur.push(item);
      entries.push({ source: 'local', pack: item, cfg: Object.assign({}, p) });
      localAdded++;
    });
    saveLocalPendingPacks(cur);
    var localOut = { added: localAdded, alreadySaved: false, full: localFull, entries: entries };
    if (res && typeof res === 'object') {
      res._pendingSaved = true;
      res._pendingPackEntries = entries;
      res._pendingSaveResult = localOut;
    }
    return localOut;
  }
  function peekPendingPack() {
    try {
      if (Save && typeof Save.getPendingPacks === 'function') {
        var sList = Save.getPendingPacks();
        if (Array.isArray(sList) && sList.length) {
          return { source: 'save', pack: sList[0] };
        }
      }
    } catch (e) { /* 無視 */ }
    var localList = loadLocalPendingPacks();
    if (localList.length) {
      return { source: 'local', pack: localList[0] };
    }
    return null;
  }
  function consumeOnePendingPack(entry) {
    if (!entry) return false;
    if (entry.source === 'save') {
      try {
        if (Save && typeof Save.consumePendingPack === 'function') {
          var r = Save.consumePendingPack(entry.pack && entry.pack.id);
          return !!(r && r.ok !== false);
        }
      } catch (e) { return false; }
      return false;
    }
    if (entry.source === 'local') {
      var localList = loadLocalPendingPacks();
      if (!localList.length) return false;
      var lid = entry.pack && entry.pack._lid;
      var idx = lid ? localList.findIndex(function (x) { return x && x._lid === lid; }) : 0;
      if (idx >= 0) localList.splice(idx, 1);
      else localList.shift();
      saveLocalPendingPacks(localList);
      return true;
    }
    return false;
  }
  function openPendingPacks() {
    var entry = peekPendingPack();
    if (!entry) { toast('あけられる パックは ないよ'); return; }
    if (!BCB.MetaUI || !BCB.MetaUI.openPackScreen) { showHome(); return; }
    var item = entry.pack || {};
    var consumed = false;
    function consumeOnce() {
      if (consumed) return;
      consumed = true;
      consumeOnePendingPack(entry);
    }
    var packCfg = {
      player: item.player || 'p1',
      rotate: false,
      guaranteedMinRarity: item.guaranteedMinRarity || null,
      reason: item.reason || 'reward',
      mode: item.mode || null,
      onSaved: consumeOnce
    };
    var s = el('div', 'bx-screen'); setScreen('pack', s);
    var ctrl = BCB.MetaUI.openPackScreen(s, [packCfg], function (results) {
      if (Array.isArray(results) && results.length > 0) {
        consumeOnce();
      }
      if (peekPendingPack()) {
        openPendingPacks();
      } else {
        showHome();
      }
    });
    activeScreenCtrl = {
      destroy: function () {
        if (ctrl && typeof ctrl.destroy === 'function') ctrl.destroy();
      }
    };
  }
  function openPacks(res, layout, mode) {
    var packs = extractPacksFromRes(res, layout);
    if (!BCB.MetaUI || !BCB.MetaUI.openPackScreen || !packs.length) { showHome(); return; }
    // 勝利直後のパックも未退避なら保護キューへ退避し、実際に1パック開封・保存完了した瞬間に1個ずつ消費する
    addPendingPacksFromRes(res, layout, mode || null);
    var savedEntries = (res && Array.isArray(res._pendingPackEntries)) ? res._pendingPackEntries.slice() : [];
    var consumedFlags = packs.map(function () { return false; });
    function consumeAt(idx) {
      if (idx < 0 || idx >= packs.length || consumedFlags[idx]) return;
      consumedFlags[idx] = true;
      var entry = savedEntries[idx];
      if (entry && !entry._consumed) {
        entry._consumed = true;
        consumeOnePendingPack(entry);
      }
    }
    // 各パック固有の onSaved コールバックに消費を一本化（2人対戦で1個目開封時に2個目が誤消費されるのを完全防止）
    var packConfigs = packs.map(function (p, idx) {
      var cfg = Object.assign({}, p);
      var origOnSaved = typeof cfg.onSaved === 'function' ? cfg.onSaved : null;
      var done = false;
      cfg.onSaved = function (savedCards, savedMeta) {
        if (done) return;
        done = true;
        consumeAt(idx);
        if (origOnSaved) {
          try { origOnSaved(savedCards, savedMeta); } catch (e) { /* 無視 */ }
        }
      };
      return cfg;
    });
    var s = el('div', 'bx-screen'); setScreen('pack', s);
    var ctrl = BCB.MetaUI.openPackScreen(s, packConfigs, function (results) {
      var doneCount = Array.isArray(results) ? results.length : 0;
      for (var k = 0; k < doneCount && k < packs.length; k++) {
        consumeAt(k);
      }
      showHome();
    });
    activeScreenCtrl = {
      destroy: function () {
        if (ctrl && typeof ctrl.destroy === 'function') ctrl.destroy();
      }
    };
  }

  // ================================================================ ホーム v3.0（ヒーロー＆ボス ショーケース）
  function countClearedBosses(st) {
    var map = (st && st.boss_defeated) || {}, n = 0;
    D.BOSSES.forEach(function (b) { if (map[b.id] && map[b.id].cleared) n++; });
    return n;
  }
  // 次に倒すべき未撃破ボス（全撃破時は日替わりボス）を返す（N-8）
  function pickFeaturedBoss(st) {
    var list = D.BOSSES || [];
    if (!list.length) return null;
    var map = (st && st.boss_defeated) || {};
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!map[b.id] || !map[b.id].cleared) return b;
    }
    var dayIdx = Math.floor(Date.now() / 86400000) % list.length;
    return list[dayIdx] || list[0];
  }

  function buildShowcaseList(st) {
    var owned = Save.getOwnedMap();
    var list = [];
    var seen = Object.create(null);
    function add(id) {
      if (!id || seen[id] || !D.CARDS_BY_ID[id]) return;
      if (!owned[id]) return;
      seen[id] = true;
      list.push(D.CARDS_BY_ID[id]);
    }
    // 1. お気に入り設定
    if (st.settings && st.settings.favorite_card_id) add(st.settings.favorite_card_id);
    // 2. 所持ボスカード（新しい番号／強い順）
    var ownedBosses = (D.BOSS_CARD_IDS || []).filter(function (id) { return !!owned[id]; })
      .map(function (id) { return D.CARDS_BY_ID[id]; }).filter(Boolean)
      .sort(function (a, b) { return b.power - a.power || b.number.localeCompare(a.number); });
    ownedBosses.forEach(function (c) { add(c.id); });
    // 3. 所持最高レア（LR / UR / SSR）上位6枚
    var highOwned = Object.keys(owned).map(function (id) { return D.CARDS_BY_ID[id]; }).filter(Boolean)
      .filter(function (c) { return !seen[c.id]; })
      .sort(function (a, b) {
        return getRarityRank(b.rarity) - getRarityRank(a.rarity) || b.power - a.power;
      });
    highOwned.slice(0, 6).forEach(function (c) { add(c.id); });
    // 4. P1 デッキ1番手（念のため）
    try {
      var d1 = Save.getDeck('p1', setup.decks.p1 || 0);
      if (d1 && Array.isArray(d1.cards)) {
        d1.cards.slice().sort(function (a, b) {
          var ca = D.CARDS_BY_ID[a], cb = D.CARDS_BY_ID[b];
          return (cb ? cb.power : 0) - (ca ? ca.power : 0);
        }).slice(0, 2).forEach(add);
      }
    } catch (e) { /* 無視 */ }
    if (!list.length && D.CARDS[0]) list.push(D.CARDS[0]);
    return list;
  }

  function showV3BossGiftModal(gifts, onDone) {
    var body = el('div', 'bx-boss-gift-modal');
    body.appendChild(el('p', 'bx-gift-lead', 'まえに たおした ボスが きみの カードに なったよ！ デッキに いれて つかおう！'));
    var row = el('div', 'bx-gift-cards');
    var firstCard = null;
    gifts.forEach(function (g) {
      var c = D.CARDS_BY_ID[g.cardId];
      if (!c) return;
      if (!firstCard) firstCard = c;
      var cardEl = renderCardElement(c, {
        size: 'md', kira: g.kiraLevel || getOwnedKira(c.id), tilt: 'full'
      });
      row.appendChild(el('div', 'bx-gift-item', [
        cardEl,
        el('small', '', c.name + '（★Lv' + (g.kiraLevel || 1) + '）')
      ]));
    });
    body.appendChild(row);
    var dlg;
    body.appendChild(button('is-main is-huge bx-pulse', '🎉 やったー！ うけとる！', function () {
      dlg.close();
    }));
    sfx('boss_first_get');
    if (firstCard) {
      vfx('playBossGetCelebration', firstCard.name, firstCard.element, {
        title: '🎉 ボスカード ゲット!!',
        quote: firstCard.boss_cry || '',
        image: getCardImgSrc(firstCard)
      });
    }
    dlg = openModal('🎉 まえに たおした ボスの カードを ゲットしたよ！', body, {
      noClose: true,
      cls: 'is-boss-celebrate',
      onClose: function () {
        if (typeof onDone === 'function') onDone();
      }
    });
  }

  function showHome() {
    var st = Save.load();
    var owned = Object.keys(Save.getOwnedMap()).length;
    var totalCards = D.CARDS.length;
    var jewels = typeof st.cross_jewels === 'number' ? st.cross_jewels : 0;
    var tickets = getTotalNormalTickets(st);
    var spTickets = getSpecialTicketCount(st);
    var stars = typeof st.cross_stars === 'number' ? st.cross_stars : 0;

    var loginInfo = (BCB.Meta && typeof BCB.Meta.checkDailyLogin === 'function')
      ? BCB.Meta.checkDailyLogin() : { canClaim: false };
    var missionSummary = (BCB.Meta && typeof BCB.Meta.getMissionSummary === 'function')
      ? BCB.Meta.getMissionSummary() : { claimableCount: 0 };
    var claimable = missionSummary.claimableCount || 0;
    var activeTower = (BCB.Tower && typeof BCB.Tower.loadRun === 'function') ? BCB.Tower.loadRun() : null;
    var hearts = st.lucky_shuffle && typeof st.lucky_shuffle.hearts === 'number' ? st.lucky_shuffle.hearts : 5;
    var maxHearts = st.lucky_shuffle && st.lucky_shuffle.max_hearts ? st.lucky_shuffle.max_hearts : 5;
    var bossCleared = countClearedBosses(st);
    var ownedBossCount = typeof Save.getOwnedBossIds === 'function' ? Save.getOwnedBossIds().length : 0;
    var p1Title = getTitleNameForSide('p1');
    var pendingPacks = getPendingPacks();
    var pendingPackCount = pendingPacks.length;
    var featuredBoss = pickFeaturedBoss(st);

    var s = el('div', 'bx-screen bx-home');

    function refreshIfHome() {
      if (currentScreen === 'home') showHome();
    }

    function iconBtn(cls, emoji, label, badgeCount, isHot, fn) {
      var kids = [el('span', 'bx-hbtn-ico', emoji), el('small', 'bx-hbtn-lbl', label)];
      if (badgeCount > 0) kids.push(el('i', 'bx-red-badge', badgeCount > 99 ? '99+' : badgeCount));
      else if (isHot) kids.push(el('i', 'bx-hot-dot', '!'));
      return button('bx-hbtn ' + (cls || '') + (isHot ? ' is-hot' : ''), kids, fn, label);
    }

    function tile(cls, emoji, title, sub, imgSrc, chipText, fn, opts) {
      var to = opts || {};
      var ariaTitle = typeof title === 'string' ? title : (to.ariaLabel || 'メニュー');
      var b = button('bx-tile ' + cls, null, function (e) {
        if (to.onPackBadgeTap && e && e.target && e.target.closest && e.target.closest('.bx-tile-pack-badge')) {
          to.onPackBadgeTap();
          return;
        }
        fn(e);
      }, ariaTitle);
      if (imgSrc) {
        var im = el('img', 'bx-tile-art');
        im.decoding = 'sync';
        im.src = imgSrc; im.alt = ''; im.draggable = false;
        im.onerror = function () { im.style.display = 'none'; };
        b.appendChild(im);
      }
      if (to.standImg) {
        var stImg = el('img', 'bx-tile-boss-stand');
        stImg.decoding = 'sync';
        stImg.src = to.standImg; stImg.alt = ''; stImg.draggable = false;
        stImg.onerror = function () { stImg.style.display = 'none'; };
        b.appendChild(stImg);
      }
      if (chipText) b.appendChild(el('span', 'bx-tile-chip', chipText));
      if (to.packBadge) b.appendChild(el('span', 'bx-tile-pack-badge', to.packBadge));
      var titleContent = Array.isArray(title) ? [emoji + ' '].concat(title) : (emoji + ' ' + title);
      b.appendChild(el('span', 'bx-tile-text', [
        el('b', '', titleContent),
        el('small', '', sub)
      ]));
      return b;
    }

    // ヘッダー左：ロゴ＋装備称号（48px以上確保）
    var brand = el('div', 'bx-home-brand', [
      logo('is-small'),
      p1Title ? button('bx-title-tag', '👑 ' + p1Title, function () {
        if (BCB.MissionUI && BCB.MissionUI.openTitleModal) BCB.MissionUI.openTitleModal(refreshIfHome);
        else toast('しょうごうは じゅんびちゅう だよ');
      }, 'そうび しょうごう') : null
    ]);

    // ヘッダー中央：通貨＆所持数
    var stats = el('div', 'bx-stats', [
      el('span', 'st-cards', '🃏 ' + owned + '/' + totalCards),
      el('span', 'st-jewel', '💎 ' + jewels.toLocaleString()),
      el('span', 'st-ticket', '🎟️ ' + tickets + (spTickets > 0 ? ' (+' + spTickets + ')' : '')),
      el('span', 'st-star', '⭐ ' + stars)
    ]);

    // ヘッダー右：ワンタップアクション（未開封ごほうびパックがあれば先頭に「🎁 ○こ」を表示：N-1）
    var actionNodes = [];
    if (pendingPackCount > 0) {
      actionNodes.push(button('bx-hbtn is-pending-pack is-hot bx-pending-pack-btn', [
        el('span', 'bx-hbtn-ico', '🎁'),
        el('small', 'bx-hbtn-lbl', pendingPackCount + 'こ あける')
      ], openPendingPacks, 'ごほうびパックを あける'));
    }
    actionNodes.push(
      iconBtn('is-login', '🎁', 'ログイン', 0, !!loginInfo.canClaim, function () {
        if (BCB.MissionUI && BCB.MissionUI.openLoginBonusModal) BCB.MissionUI.openLoginBonusModal(refreshIfHome);
        else toast('ログインボーナスは じゅんびちゅう だよ');
      }),
      iconBtn('is-mission', '📋', 'ミッション', claimable, claimable > 0, function () {
        if (BCB.MissionUI && BCB.MissionUI.openMissionModal) BCB.MissionUI.openMissionModal(refreshIfHome);
        else toast('ミッションは じゅんびちゅう だよ');
      }),
      iconBtn('is-title', '👑', 'しょうごう', 0, false, function () {
        if (BCB.MissionUI && BCB.MissionUI.openTitleModal) BCB.MissionUI.openTitleModal(refreshIfHome);
        else toast('しょうごうは じゅんびちゅう だよ');
      }),
      button('is-sub is-square bx-set-btn', '⚙️', function () { openSettings(); }, 'せってい')
    );
    var actions = el('div', 'bx-home-actions', actionNodes);

    s.appendChild(el('header', 'bx-home-head', [brand, stats, actions]));

    // 左ペイン（縦向きは上部帯）：ヒーロー＆ボス ショーケース
    var showcaseList = buildShowcaseList(st);
    var showIdx = 0;
    var showcaseCardBox = el('div', 'bx-hero-card-wrap');
    var speechBox = el('div', 'bx-hero-speech');
    var favBtn = button('bx-hero-fav', '⭐ おきにいり', function () {
      var cur = showcaseList[showIdx];
      if (!cur) return;
      var curFav = (settings().favorite_card_id || null);
      var nextFav = curFav === cur.id ? null : cur.id;
      Save.updateSettings({ favorite_card_id: nextFav });
      sfx(nextFav ? 'select' : 'tap');
      toast(nextFav ? ('⭐「' + cur.name + '」を ホームの しゅやくに したよ！') : 'おきにいりを はずしたよ');
      renderShowcase();
    }, 'ホームに かざる');
    var heroMeta = el('div', 'bx-hero-meta');
    var speechTimer = 0;

    function triggerHeroSpeech(cardObj, nodeEl) {
      var line = (cardObj.boss_cry || cardObj.flavor_text || (cardObj.name + '、しゅつげき だ！'));
      speechBox.textContent = '「' + line + '」';
      speechBox.classList.remove('is-pop');
      void speechBox.offsetWidth;
      speechBox.classList.add('is-pop');
      clearTimeout(speechTimer);
      speechTimer = setTimeout(function () { speechBox.classList.remove('is-pop'); }, 2800);
      if (nodeEl) {
        var pt = center(nodeEl);
        vfx('feedback', isBossCardObj(cardObj) ? 2 : 1, pt.x, pt.y, { attr: cardObj.element, vibrate: 10 });
        nodeEl.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(1.07) translateY(-6px)', offset: 0.35 },
          { transform: 'scale(1)' }
        ], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
      elemSfx(cardObj.element, { volume: 0.65 });
    }

    function renderShowcase() {
      var cur = showcaseList[showIdx] || showcaseList[0];
      if (!cur) return;
      showcaseCardBox.textContent = '';
      var kira = getOwnedKira(cur.id);
      var cardNode = renderCardElement(cur, {
        size: 'fill', kira: kira, tilt: 'full',
        onTap: function (cObj, elNode) { triggerHeroSpeech(cObj, elNode); }
      });
      showcaseCardBox.appendChild(cardNode);

      var isFav = settings().favorite_card_id === cur.id;
      favBtn.textContent = isFav ? '★ しゅやくちゅう' : '☆ しゅやくにする';
      favBtn.classList.toggle('is-on', isFav);

      var speechTxt = cur.boss_cry || cur.flavor_text || (cur.name + ' じゅんび OK！');
      speechBox.textContent = '「' + speechTxt + '」';

      var bossPct = Math.round((bossCleared / Math.max(1, D.BOSSES.length)) * 100);
      var dexPct = Math.round((owned / Math.max(1, totalCards)) * 100);
      heroMeta.textContent = '';
      heroMeta.appendChild(el('div', 'bx-hero-label', [
        el('b', '', (isBossCardObj(cur) ? '👑 ' : '✨ ') + cur.name),
        el('small', '', (showIdx + 1) + ' / ' + showcaseList.length + '　ゆびで なぞって ひからせよう！')
      ]));
      heroMeta.appendChild(el('div', 'bx-hero-bars', [
        el('div', 'bx-hbar', [
          el('span', '', '👹 ボスカード ' + ownedBossCount + '/' + D.BOSSES.length),
          el('div', 'bx-hbar-track', el('i', 'is-boss', null))
        ]),
        el('div', 'bx-hbar', [
          el('span', '', '📖 ずかん ' + dexPct + '%'),
          el('div', 'bx-hbar-track', el('i', 'is-dex', null))
        ])
      ]));
      var tracks = heroMeta.querySelectorAll('.bx-hbar-track i');
      if (tracks[0]) tracks[0].style.transform = 'scaleX(' + Math.max(0.02, ownedBossCount / Math.max(1, D.BOSSES.length)) + ')';
      if (tracks[1]) tracks[1].style.transform = 'scaleX(' + Math.max(0.02, dexPct / 100) + ')';
      heroMeta.dataset.bossPct = String(bossPct);
    }

    var navRow = el('div', 'bx-hero-nav', [
      button('is-sub bx-hero-arrow', '◀', function () {
        if (showcaseList.length <= 1) return;
        showIdx = (showIdx - 1 + showcaseList.length) % showcaseList.length;
        sfx('select'); renderShowcase();
      }, 'まえの カード'),
      favBtn,
      button('is-sub bx-hero-arrow', '▶', function () {
        if (showcaseList.length <= 1) return;
        showIdx = (showIdx + 1) % showcaseList.length;
        sfx('select'); renderShowcase();
      }, 'つぎの カード')
    ]);

    var showcasePane = el('aside', 'bx-hero-stage', [
      el('div', 'bx-hero-spotlight'),
      el('div', 'bx-hero-main', [
        showcaseCardBox,
        el('div', 'bx-hero-side', [speechBox, heroMeta, navRow])
      ])
    ]);
    renderShowcase();

    // 右ペイン：アクションメニュー（新素材＋ひらがな徹底＋ボス立ち絵＋未開パックバッジ）
    var gachaChip = jewels >= 1000 ? '10れん OK！' : (tickets > 0 || spTickets > 0) ? 'チケあり！' : 'ボス＆LR ねらえ！';
    var towerChip = activeTower ? ('つづき ' + activeTower.floor + 'F') : (st.tower_profile && st.tower_profile.best_floor ? ('さいこう ' + st.tower_profile.best_floor + 'F') : 'NEW!');
    var bossChip = 'げきは ' + bossCleared + '/' + D.BOSSES.length + '・カード ' + ownedBossCount + '/' + D.BOSSES.length;
    var bossSub = featuredBoss ? ('つぎは ' + featuredBoss.name + '！') : 'たおして ボスカードを ゲット！';

    var tiles = el('div', 'bx-tiles', [
      tile('t-vs', '⚔️', 'ふたりで たいせん', 'せーの！で カードを だそう', UI_VISUALS.title_hero_bg, '2P バトル', function () { showSetup('versus'); }),
      tile('t-boss', '👹', 'ふたりで ボス', bossSub, UI_VISUALS.boss_arena_bg, bossChip, function () { showSetup('coop'); }, {
        standImg: featuredBoss ? featuredBoss.image : ''
      }),
      tile('t-tower', '🗼', 'クロスタワー', '10かい せいは＆エンドレス！', 'assets/cards/fusion_01.jpg', towerChip, function () { openTower(); }),
      tile('t-gacha', '🎰', 'ガチャ', 'ボス＆LRを ゲットしよう！', UI_VISUALS.boss_pack, gachaChip, openGacha, {
        packBadge: pendingPackCount > 0 ? ('🎁 ' + pendingPackCount + 'こ') : '',
        onPackBadgeTap: pendingPackCount > 0 ? openPendingPacks : null
      }),
      tile('t-shuffle', '🍀', ['5まい', el('br'), 'シャッフル'], 'ドキドキ ラッキーチャレンジ！', D.UI_ASSETS.card_back, '❤️ ' + hearts + '/' + maxHearts, openShuffle, {
        ariaLabel: '5まいシャッフル'
      }),
      tile('t-cpu', '🤖', 'ひとりで', 'ロボと ひとりで バトル', 'assets/cards/robo_03.jpg', '1P バトル', function () { showSetup('cpu'); }),
      tile('t-deck', '🗂️', 'デッキ', 'おまかせで つよくする OK', UI_VISUALS.pack_standard, getDeckSlotCount('p1') + 'わく', function () { openMeta('deck', 'renderDeckScreen'); }),
      tile('t-book', '📖', 'ずかん', 'ぜん' + totalCards + 'まいを コンプ！', UI_VISUALS.pack_fusion, owned + '/' + totalCards, function () { openMeta('zukan', 'renderZukanScreen'); })
    ]);

    s.appendChild(el('div', 'bx-home-body', [showcasePane, tiles]));
    setScreen('home', s);
    bgm('title');
    vfx('playAmbientSparkles', true);

    // 1. v3移行ボスカードお祝いギフト（最優先）
    var pendingGifts = (!v3GiftPrompted && typeof Save.getPendingV3BossGifts === 'function')
      ? Save.getPendingV3BossGifts() : [];
    if (pendingGifts.length > 0) {
      v3GiftPrompted = true;
      if (typeof Save.consumePendingV3BossGifts === 'function') Save.consumePendingV3BossGifts();
      setTimeout(function () {
        if (currentScreen !== 'home' || modal.children.length > 0) return;
        showV3BossGiftModal(pendingGifts, function () {
          if (currentScreen === 'home') showHome();
        });
      }, 280);
      return;
    }

    // 2. 初回ホーム起動時、当日ログインボーナス未受取なら自動案内
    if (!loginAutoPrompted && loginInfo.canClaim && BCB.MissionUI && typeof BCB.MissionUI.openLoginBonusModal === 'function') {
      loginAutoPrompted = true;
      setTimeout(function () {
        if (currentScreen !== 'home' || modal.children.length > 0) return;
        BCB.MissionUI.openLoginBonusModal(refreshIfHome);
      }, 360);
    }
  }

  // ================================================================ せってい（muted同期＋カメラえんしゅつ連動＋バージョン表示）
  function applySettings() {
    var st = settings(), A = global.GameAudio;
    if (A) {
      if (typeof A.setBgmVolume === 'function') A.setBgmVolume(st.bgm_volume);
      if (typeof A.setSfxVolume === 'function') A.setSfxVolume(st.se_volume);
      if (typeof A.setMuted === 'function' && typeof st.muted === 'boolean') A.setMuted(st.muted);
    }
    var calm = isCalmMode();
    var camPref = st.camera_motion !== false;
    var camOn = camPref && !calm;
    var shakeVal = calm ? 0.35 : (camOn ? 1 : 0.4);
    vfx('setOptions', {
      calm: calm,
      reduced_flash: calm,
      shake: shakeVal,
      cameraMotion: camOn
    });
    if (!camOn) cameraCue('reset');
    if (root) {
      root.classList.toggle('is-calm', calm);
      root.classList.toggle('is-no-camera', !camOn);
    }
  }
  function injectCameraMotionSettingRow(listEl) {
    if (!listEl || !listEl.isConnected) return;
    var existing = listEl.querySelector('[data-key="camera_motion"]');
    var st = settings();
    var calm = isCalmMode();
    var camPref = st.camera_motion !== false;
    var noteText = calm
      ? '「ひかり ひかえめ」が オンのため いまは おやすみちゅう だよ'
      : 'ひっさつや ボスこうりんの ズーム・はくりょくカメラを オン・オフ';
    var nextChecked = String(camPref);
    var nextKnob = camPref ? 'オン' : 'オフ';
    if (existing) {
      if (existing.getAttribute('aria-checked') !== nextChecked) {
        existing.setAttribute('aria-checked', nextChecked);
      }
      var kNode = existing.querySelector('.bm-knob');
      if (kNode && kNode.textContent !== nextKnob) kNode.textContent = nextKnob;
      var sm = existing.querySelector('.bm-set-label small');
      if (sm && sm.textContent !== noteText) sm.textContent = noteText;
      return;
    }
    var btn = el('button', 'bm-set');
    btn.type = 'button';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', nextChecked);
    btn.setAttribute('data-key', 'camera_motion');
    var ico = el('span', 'bm-ico', '🎥');
    ico.setAttribute('aria-hidden', 'true');
    var lbl = el('span', 'bm-set-label', [
      doc.createTextNode('カメラえんしゅつ'),
      el('small', '', noteText)
    ]);
    var knob = el('span', 'bm-knob', nextKnob);
    knob.setAttribute('aria-hidden', 'true');
    btn.appendChild(ico);
    btn.appendChild(lbl);
    btn.appendChild(knob);
    btn.addEventListener('click', function () {
      var nextVal = btn.getAttribute('aria-checked') !== 'true';
      saveCameraMotion(nextVal);
      var valStr = String(nextVal);
      var lblStr = nextVal ? 'オン' : 'オフ';
      if (btn.getAttribute('aria-checked') !== valStr) btn.setAttribute('aria-checked', valStr);
      if (knob.textContent !== lblStr) knob.textContent = lblStr;
      applySettings();
      sfx('tap');
    });
    var anchor = listEl.querySelector('[data-key="reduced_flash"]');
    if (anchor && anchor.parentNode === listEl) {
      if (anchor.nextSibling) listEl.insertBefore(btn, anchor.nextSibling);
      else listEl.appendChild(btn);
    } else {
      var resetBox = listEl.querySelector('.bm-reset');
      if (resetBox && resetBox.parentNode === listEl) listEl.insertBefore(btn, resetBox);
      else listEl.appendChild(btn);
    }
  }
  function openSettings(onClose) {
    if (!BCB.MetaUI || !BCB.MetaUI.openSettingsModal) { toast('いま じゅんびちゅう だよ'); return; }
    var setObs = null;
    function cleanupObs() {
      if (setObs) { try { setObs.disconnect(); } catch (e) { /* 無視 */ } setObs = null; }
    }
    BCB.MetaUI.openSettingsModal(function (r) {
      cleanupObs();
      applySettings();
      if (typeof onClose === 'function') onClose(r);
      if (r && r.reset && currentScreen === 'home') showHome();
    });
    // 設定画面の「カメラえんしゅつ」スイッチ差し込み＋バージョン番号表示
    setTimeout(function () {
      var topM = getTopVisibleModal();
      var box = topM ? topM.querySelector('.bm-panel, .bm-modal, .bx-modal-box, [role="dialog"]') : null;
      if (box && !box.querySelector('.bx-ver-corner')) {
        box.appendChild(el('div', 'bx-ver-corner', 'ブレイブ・クロス・バトル ' + (global.BCB_APP_VERSION || APP_VERSION)));
      }
      var setList = box ? box.querySelector('.bm-setlist') : null;
      if (setList) {
        var obsOpts = { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-checked'] };
        injectCameraMotionSettingRow(setList);
        if (typeof global.MutationObserver === 'function') {
          var isUpdating = false;
          setObs = new global.MutationObserver(function (mutations) {
            if (!setList.isConnected) { cleanupObs(); return; }
            if (isUpdating) return;
            var camRow = setList.querySelector('[data-key="camera_motion"]');
            if (camRow && Array.isArray(mutations) && mutations.length > 0) {
              var onlySelf = mutations.every(function (rec) {
                return rec && rec.target && (rec.target === camRow || camRow.contains(rec.target));
              });
              if (onlySelf) return;
            }
            isUpdating = true;
            try {
              setObs.disconnect();
              injectCameraMotionSettingRow(setList);
            } finally {
              if (setObs) {
                if (typeof setObs.takeRecords === 'function') setObs.takeRecords();
                if (setList.isConnected) setObs.observe(setList, obsOpts);
              }
              isUpdating = false;
            }
          });
          setObs.observe(setList, obsOpts);
        }
      }
    }, 30);
  }

  // ================================================================ 試合の準備（5歳シンプル1タップ＋公平化＋ハンデ＋おまかせ）
  function loadHandicapSide() {
    try {
      var v = global.localStorage ? global.localStorage.getItem(HANDICAP_SIDE_KEY) : null;
      return v === 'p1' ? 'p1' : 'p2';
    } catch (e) { return 'p2'; }
  }
  function saveHandicapSide(side) {
    try { if (global.localStorage) global.localStorage.setItem(HANDICAP_SIDE_KEY, side === 'p1' ? 'p1' : 'p2'); } catch (e) { /* 無視 */ }
  }
  var setup = {
    layout: 'face',
    styles: { p1: 'hero', p2: 'hero' }, // P1-6: 両者公平に hero を初期値へ統一
    decks: { p1: 0, p2: 0 },
    rule: null,
    boss: 'boss_01',
    bossLevel: 'normal',
    cpu: 'normal',
    handicap: 'none',
    handicapSide: loadHandicapSide(),
    showDetails: false
  };
  var BOSS_LEVEL = [
    ['normal', '🙂', 'ふつう', 'ごうけい よそうが みえる！'],
    ['hard', '🔥', 'つよい', 'たしざんは じぶんで！ さくせん ひっす'],
    ['extreme', '💀', 'げきむず', 'さいきょう！ ごうたい＆たいさく ひっす']
  ];
  var CPU = [
    ['easy', '🔰', 'れんしゅうロボ', 'よわい'],
    ['normal', '🛡️', 'ライバルナイト', 'ふつう'],
    ['hard', '🐲', 'チャンピオン・ドラゴン', 'つよい']
  ];

  function getBossSpecForLevel(b, level) {
    if (level === 'extreme' && b.extreme) return b.extreme;
    if ((level === 'hard' || level === 'extreme') && b.hard) return b.hard;
    return b;
  }

  // デッキごとに重複しにくい表紙カードを選出（P1-10）
  function pickDeckCoverCard(cards, usedCoverIds) {
    var list = (cards || []).map(function (id) { return D.CARDS_BY_ID[id]; }).filter(Boolean);
    list.sort(function (a, b) {
      var ab = isBossCardObj(a) ? 1 : 0, bb = isBossCardObj(b) ? 1 : 0;
      if (bb !== ab) return bb - ab;
      return b.power - a.power || getRarityRank(b.rarity) - getRarityRank(a.rarity);
    });
    for (var i = 0; i < list.length; i++) {
      var src = getCardImgSrc(list[i]);
      if (src && !usedCoverIds[src]) {
        usedCoverIds[src] = true;
        return list[i];
      }
    }
    return list[0] || D.CARDS[0];
  }

  function showSetup(mode, opts) {
    opts = opts || {};
    if (opts.bossId && D.BOSSES_BY_ID[opts.bossId]) setup.boss = opts.bossId;
    if (settings().handicap_preset && HANDICAP_PRESETS[settings().handicap_preset]) {
      setup.handicap = settings().handicap_preset;
    }

    var s = el('div', 'bx-screen bx-setup');
    var names = { versus: 'ふたりで たいせん', coop: 'ふたりで ボス', cpu: 'ひとりで' };
    var spinning = false;
    // 画面遷移のたびに必ず閉じた状態で開始（N-19）
    setup.showDetails = false;
    var detailsOpen = false;
    var bodyBox = el('div', 'bx-setup-body');
    s.appendChild(el('header', 'bx-bar', [
      button('is-sub', '◀ もどる', function () { if (!spinning) showHome(); }),
      el('h2', '', names[mode] || 'バトル じゅんび')
    ]));
    s.appendChild(bodyBox);
    var go = button('is-main is-huge bx-pulse', '⚔️ すぐ あそぶ！', function () { if (!spinning) startMatch(mode); });
    s.appendChild(el('footer', 'bx-setup-foot', go));

    function group(title, node, cls) { return el('section', 'bx-group ' + (cls || ''), [el('h3', '', title), node]); }
    function choice(on, content, fn, cls) {
      var b = button('bx-choice ' + (cls || '') + (on ? ' is-on' : ''), content, function () { if (spinning) return; fn(); draw(); });
      b.setAttribute('aria-pressed', !!on); return b;
    }

    function autoBuildBestForSide(k) {
      var ownedBosses = typeof Save.getOwnedBossIds === 'function' ? Save.getOwnedBossIds() : [];
      var autoMode = ownedBosses.length > 0 ? 'boss_kings' : 'balance';
      var cards = Save.buildAutoDeck(autoMode);
      var slotIdx = setup.decks[k] || 0;
      var newName = ownedBosses.length > 0 ? '👑 ボスさいきょう' : '✨ おまかせさいきょう';
      var res = Save.saveDeck(k, slotIdx, newName, cards);
      if (res && res.ok) {
        sfx('kira_up', { level: 3 });
        toast((k === 'p1' ? '🔵P1' : '🟠P2') + ' わく' + (slotIdx + 1) + 'を「' + newName + '」に したよ！');
      } else {
        sfx('ui_cancel');
        toast((res && res.message) || 'おまかせデッキを つくれなかったよ');
      }
      draw();
    }

    function playerPanel(k) {
      var styles = el('div', 'bx-choices is-2');
      ['hero', 'master'].forEach(function (id) {
        var t = D.STYLES[id];
        styles.appendChild(choice(setup.styles[k] === id, [
          el('b', '', t.emoji + ' ' + t.name),
          el('small', '', id === 'hero' ? 'ぎゃくてんが つよい！' : 'ごほうび アップ！'),
          el('small', '', '❤️' + t.initial_life + '  🔵' + t.initial_energy)
        ], function () { setup.styles[k] = id; }));
      });

      var slotCount = getDeckSlotCount(k);
      if (setup.decks[k] >= slotCount) setup.decks[k] = 0;
      var decks = el('div', 'bx-choices is-decks');
      var usedCovers = Object.create(null);
      for (var i = 0; i < slotCount; i++) {
        (function (idx) {
          var d = Save.getDeck(k, idx);
          var lead = pickDeckCoverCard(d.cards, usedCovers);
          var leadSrc = getCardImgSrc(lead);
          var bossCnt = (d.cards || []).filter(function (id) { return isBossCardObj(D.CARDS_BY_ID[id]); }).length;
          var im = el('img', 'bx-deck-art');
          im.decoding = 'sync'; im.src = leadSrc; im.alt = ''; im.draggable = false;
          im.onerror = function () { im.style.display = 'none'; };
          decks.appendChild(choice(setup.decks[k] === idx, [
            im,
            el('span', 'bx-deck-meta', [
              el('i', 'bx-slot-num', 'わく' + (idx + 1) + (bossCnt > 0 ? ' 👑×' + bossCnt : '')),
              el('small', 'bx-deck-name', d.name)
            ])
          ], function () { setup.decks[k] = idx; }, 'is-deck'));
        })(i);
      }

      var autoBtn = button('is-auto-best', '✨ おまかせ さいきょう', function () {
        if (!spinning) autoBuildBestForSide(k);
      }, (k === 'p1' ? 'プレイヤー1' : 'プレイヤー2') + ' おまかせ さいきょう');

      var titleName = getTitleNameForSide(k);
      var titlePill = button('bx-pl-title', '👑 ' + (titleName || 'しょうごう なし'), function () {
        if (spinning) return;
        if (BCB.MissionUI && BCB.MissionUI.openTitleModal) BCB.MissionUI.openTitleModal(function () { draw(); });
        else toast('しょうごうは じゅんびちゅう だよ');
      }, (k === 'p1' ? 'プレイヤー1' : 'プレイヤー2') + 'の しょうごう');

      var head = el('div', 'bx-pl-head', [
        el('h3', '', k === 'p1' ? '🔵 プレイヤー1' : '🟠 プレイヤー2'),
        el('div', 'bx-pl-tools', [autoBtn, titlePill])
      ]);
      return el('section', 'bx-group bx-pl ' + k, [head, styles, decks]);
    }

    function buildSummaryBanner() {
      var p1Deck = Save.getDeck('p1', setup.decks.p1);
      var p2Deck = Save.getDeck('p2', setup.decks.p2);
      var ruleObj = setup.rule ? D.SPECIAL_RULES.filter(function (x) { return x.id === setup.rule; })[0] : null;
      var hc = HANDICAP_PRESETS[setup.handicap] || HANDICAP_PRESETS.none;
      var chips = [];
      if (mode === 'versus') {
        chips.push(setup.layout === 'face' ? '🔄 たいめん' : '👬 ならんで');
        chips.push('🔵P1: ' + p1Deck.name);
        chips.push('🟠P2: ' + p2Deck.name);
        if (hc.id !== 'none') chips.push(hc.emoji + ' ' + (setup.handicapSide === 'p1' ? '🔵P1' : '🟠P2') + ' ' + hc.name);
      } else if (mode === 'coop') {
        var b = D.BOSSES_BY_ID[setup.boss] || D.BOSSES[0];
        var lv = BOSS_LEVEL.filter(function (x) { return x[0] === setup.bossLevel; })[0] || BOSS_LEVEL[0];
        chips.push('👹 ' + b.name);
        chips.push(lv[1] + ' ' + lv[2]);
        chips.push('🔵' + p1Deck.name + ' ＆ 🟠' + p2Deck.name);
      } else {
        var cObj = CPU.filter(function (x) { return x[0] === setup.cpu; })[0] || CPU[1];
        chips.push(cObj[1] + ' ' + cObj[2]);
        chips.push('🔵' + p1Deck.name);
        if (hc.id !== 'none') chips.push(hc.emoji + ' ' + hc.name);
      }
      if (ruleObj) chips.push(ruleObj.emoji + ' ' + ruleObj.name);

      // 重複していた「すぐ あそぶ！」は下部メイン1つに整理（N-18）
      return el('section', 'bx-setup-hero is-wide', [
        el('div', 'bx-setup-chips', chips.map(function (t) { return el('span', '', t); })),
        el('div', 'bx-setup-quick-row', [
          button('is-sub bx-detail-toggle' + (detailsOpen ? ' is-open' : ''), detailsOpen ? '▲ くわしい せっていを とじる' : '⚙️ くわしく えらぶ（デッキ・ルール・スタイル）', function () {
            detailsOpen = !detailsOpen;
            setup.showDetails = detailsOpen;
            draw();
          })
        ])
      ]);
    }

    function draw() {
      bodyBox.textContent = '';
      var st = Save.load();
      var bossRecMap = (st && st.boss_defeated) || {};
      var ownedMap = Save.getOwnedMap();
      if (!D.BOSSES_BY_ID[setup.boss] && D.BOSSES[0]) setup.boss = D.BOSSES[0].id;

      // まず5歳が迷わないクイック開始カード
      bodyBox.appendChild(buildSummaryBanner());

      if (mode === 'versus') {
        bodyBox.appendChild(group('あそびかた', el('div', 'bx-choices is-2', [
          choice(setup.layout === 'face', [el('b', '', '🔄 たいめん'), el('small', '', 'むかいあって あそぶ')], function () { setup.layout = 'face'; }),
          choice(setup.layout === 'side', [el('b', '', '👬 ならんで'), el('small', '', 'よこに ならんで あそぶ')], function () { setup.layout = 'side'; })
        ]), 'is-wide'));

        // 兄弟ハンデ「おたすけスイッチ」（ちいさい こは どっち？ 🔵／🟠 を選べる：N-13）
        var hcWrap = el('div', 'bx-hc-wrap', [
          el('div', 'bx-hc-who', [
            el('span', 'bx-hc-who-lbl', 'ちいさい こは どっち？ 🔵／🟠'),
            el('div', 'bx-choices is-2 bx-hc-who-btns', [
              choice(setup.handicapSide === 'p1', [el('b', '', '🔵 プレイヤー1')], function () {
                setup.handicapSide = 'p1'; saveHandicapSide('p1');
              }, 'is-hc-p1'),
              choice(setup.handicapSide !== 'p1', [el('b', '', '🟠 プレイヤー2')], function () {
                setup.handicapSide = 'p2'; saveHandicapSide('p2');
              }, 'is-hc-p2')
            ])
          ]),
          el('div', 'bx-choices is-3', ['none', 'light', 'super'].map(function (hid) {
            var hp = HANDICAP_PRESETS[hid];
            return choice(setup.handicap === hid, [el('b', '', hp.emoji + ' ' + hp.name), el('small', '', hp.short)], function () {
              setup.handicap = hid;
              Save.updateSettings({ handicap_preset: hid });
            });
          }))
        ]);
        bodyBox.appendChild(group('おたすけスイッチ', hcWrap, 'is-wide'));
      }

      if (mode === 'coop') {
        var bs = el('div', 'bx-boss-grid');
        D.BOSSES.forEach(function (b, idx) {
          var spec = getBossSpecForLevel(b, setup.bossLevel);
          var rec = bossRecMap[b.id] || {};
          var bossCardId = D.BOSS_TO_CARD_MAP && D.BOSS_TO_CARD_MAP[b.id];
          var hasBossCard = !!(bossCardId && ownedMap[bossCardId]);
          var clearedBadge = rec.extreme_cleared
            ? el('span', 'bx-bclear is-ex', '💀せいは')
            : rec.hard_cleared
              ? el('span', 'bx-bclear is-hard', '🔥クリア')
              : rec.cleared
                ? el('span', 'bx-bclear is-norm', '⭐クリア')
                : null;
          var cardBadge = hasBossCard ? el('span', 'bx-bcard-own', '👑あり') : el('span', 'bx-bcard-get', '🎁ゲット!');
          var bElem = getElem(b.element);
          var weakStr = (b.weak_elements || []).map(function (e) { return getElem(e).emoji; }).join('');
          var im = el('img', 'bx-boss-pick'); im.decoding = 'sync'; im.src = b.image; im.alt = b.name; im.draggable = false;
          var numTag = el('span', 'bx-bnum', 'B' + (idx + 1 < 10 ? '0' : '') + (idx + 1) + ' ' + bElem.emoji);
          bs.appendChild(choice(setup.boss === b.id, [
            el('div', 'bx-boss-thumb', [im, numTag, clearedBadge, cardBadge]),
            el('b', 'bx-bname', b.name),
            el('small', 'bx-bmeta', 'HP ' + spec.max_hp + '  よわい ' + weakStr)
          ], function () { setup.boss = b.id; }, 'is-boss'));
        });
        var selBoss = D.BOSSES_BY_ID[setup.boss] || D.BOSSES[0];
        var bossWrap = el('div', 'bx-boss-wrap', [
          bs,
          selBoss && selBoss.subtitle ? el('div', 'bx-boss-sub', selBoss.name + '：' + selBoss.subtitle) : null
        ]);
        bodyBox.appendChild(group('どの ボスに いどむ？（ぜん ' + D.BOSSES.length + 'たい）', bossWrap, 'is-wide'));
        bodyBox.appendChild(group('ボスの つよさ（3だんかい）', el('div', 'bx-choices is-3', BOSS_LEVEL.map(function (c) {
          return choice(setup.bossLevel === c[0], [el('b', '', c[1] + ' ' + c[2]), el('small', '', c[3])], function () { setup.bossLevel = c[0]; }, 'is-lvl-' + c[0]);
        })), 'is-wide'));
      }

      if (mode === 'cpu') {
        bodyBox.appendChild(group('あいての つよさ', el('div', 'bx-choices is-3', CPU.map(function (c) {
          return choice(setup.cpu === c[0], [el('b', '', c[1] + ' ' + c[2]), el('small', '', c[3])], function () { setup.cpu = c[0]; });
        })), 'is-wide'));
        bodyBox.appendChild(group('おたすけスイッチ（5さい おうえん）', el('div', 'bx-choices is-3', ['none', 'light', 'super'].map(function (hid) {
          var hp = HANDICAP_PRESETS[hid];
          return choice(setup.handicap === hid, [el('b', '', hp.emoji + ' ' + hp.name), el('small', '', hp.short)], function () {
            setup.handicap = hid;
            Save.updateSettings({ handicap_preset: hid });
          });
        })), 'is-wide'));
      }

      // 「くわしく えらぶ」折りたたみ内：デッキ・スタイル・特別ルール
      if (detailsOpen) {
        bodyBox.appendChild(playerPanel('p1'));
        if (mode !== 'cpu') bodyBox.appendChild(playerPanel('p2'));

        var today = D.getTodaysRecommendedRule(), rules = el('div', 'bx-choices is-rules');
        function ruleBtn(id, emoji, name, text) {
          var b = choice(setup.rule === id, [el('b', '', emoji + ' ' + name), el('small', '', text), id && id === today.id ? el('i', 'bx-today', 'きょうの おすすめ') : null], function () { setup.rule = id; });
          b.dataset.rule = id || ''; rules.appendChild(b);
        }
        ruleBtn(null, '⚔️', 'ノーマル', 'いつもの ルール');
        D.SPECIAL_RULES.forEach(function (r) { ruleBtn(r.id, r.emoji, r.name, r.short_text); });
        rules.appendChild(button('bx-choice is-roulette', [el('b', '', '🎰 ルーレット！'), el('small', '', 'なにが でるかな？')], spin));
        bodyBox.appendChild(group('とくべつ ルール', rules, 'is-wide'));
      }
    }

    async function spin() {
      if (spinning) return; spinning = true; go.disabled = true;
      var bs = [].filter.call(bodyBox.querySelectorAll('[data-rule]'), function (b) { return b.dataset.rule; });
      bs.concat([].slice.call(bodyBox.querySelectorAll('[data-rule=""]'))).forEach(function (b) { b.classList.remove('is-on'); });
      var target = Math.floor(Math.random() * bs.length), steps = bs.length * 3 + target, i;
      for (i = 0; i <= steps; i++) {
        if (!s.isConnected) return;
        if (i) bs[(i - 1) % bs.length].classList.remove('is-spin');
        bs[i % bs.length].classList.add('is-spin');
        sfx('roulette', { mode: 'tick' });
        await sleep(55 + 260 * Math.pow(i / steps, 4));
      }
      setup.rule = bs[target].dataset.rule;
      var p = center(bs[target]); vfx('playClash', p.x, p.y, 'light', 1); sfx('rarity_sr');
      await sleep(500);
      if (!s.isConnected) return;
      spinning = false; go.disabled = false; draw();
      toast(D.SPECIAL_RULES[target].name);
    }

    draw(); setScreen('setup', s);
  }

  // ================================================================ バトル
  /* M = 進行中の試合1つ。やめたら dead にして、待っている演出をその場で打ち切る */
  var M = null;
  var DEAD = { dead: true };
  var SIDES = ['p1', 'p2'];
  var PLAYER_LABEL = { p1: 'プレイヤー1', p2: 'プレイヤー2' };

  function resolveHandicapSide(mode) {
    var preset = HANDICAP_PRESETS[setup.handicap] || HANDICAP_PRESETS.none;
    if (preset.id === 'none') return null;
    if (mode === 'cpu') return 'p1';
    if (mode === 'versus') {
      return setup.handicapSide === 'p1' ? 'p1' : 'p2';
    }
    return null;
  }

  function playerConf(k, flatMode, handicapSide) {
    var style = setup.styles[k];
    var preset = HANDICAP_PRESETS[setup.handicap] || HANDICAP_PRESETS.none;
    var conf = {
      name: PLAYER_LABEL[k],
      style: style,
      deck: Save.getDeck(k, setup.decks[k]).cards.slice(),
      ownedFusionIds: Save.getOwnedFusionIds(),
      recommendGlow: style === 'hero' && !!settings().hero_guide_glow,
      kiraMap: buildKiraMap(flatMode)
    };
    if (handicapSide === k && preset.id !== 'none') {
      conf.handicap = Object.assign({}, preset.conf);
    }
    return conf;
  }

  function startMatch(mode) {
    var E = BCB.Engine;
    var flatMode = mode === 'versus' && !!settings().flat_pvp_mode;
    var handicapSide = resolveHandicapSide(mode);
    var p1Conf = playerConf('p1', flatMode, handicapSide);
    var p2Conf = mode !== 'cpu' ? playerConf('p2', flatMode, handicapSide) : null;
    var conf = {
      ruleId: setup.rule,
      flatPvp: flatMode,
      players: { p1: p1Conf }
    };
    var game;
    if (p2Conf) conf.players.p2 = p2Conf;
    if (mode === 'coop') {
      conf.bossId = setup.boss;
      conf.bossLevel = setup.bossLevel;
      game = E.createCoopMatch(conf);
    } else {
      conf.mode = mode === 'cpu' ? 'cpu' : setup.layout === 'face' ? 'vs_face' : 'vs_side';
      conf.cpuLevel = setup.cpu;
      game = E.createMatch(conf);
    }
    if (M) M.dead = true;
    M = {
      game: game, kind: mode, layout: mode === 'versus' ? setup.layout : mode,
      isTower: false, towerRun: null, towerInfo: null, onTowerFinish: null,
      dead: false, paused: false, resume: [],
      burst: { p1: false, p2: false }, sel: { p1: null, p2: null }, picker: { p1: false, p2: false },
      fusions: 0, evolutions: 0, usedBurst: false, usedOverdrive: false,
      bossSummons: 0, bossClashes: 0, overdrives: 0, giantKillings: 0,
      liveReported: { evolve: 0, boss_summon: 0, boss_clash: 0, overdrive: 0, giant_kill: 0 },
      recorded: false, busy: true, ui: {}, seenCine: {},
      bossLevel: setup.bossLevel, cpuLevel: setup.cpu, handicapPreset: setup.handicap,
      handicapSide: handicapSide,
      planWasGood: false,
      preloadPromise: AssetLoader.preloadForMatch(
        p1Conf.deck,
        p2Conf ? p2Conf.deck : [],
        mode === 'coop' ? setup.boss : null,
        1200
      )
    };
    buildBattle(M);
    bgm(mode === 'coop' ? 'boss' : 'battle');
    run(intro(M));
  }

  /* ui_tower.js から呼ばれるクロスタワー専用バトル入口 */
  function startTowerBattle(runObj, onFinish) {
    var T = BCB.Tower;
    if (!T || typeof T.createFloorBattle !== 'function') {
      toast('クロスタワーの バトルじゅんびが できていないよ');
      if (typeof onFinish === 'function') onFinish({ aborted: true, ok: false });
      return;
    }
    var runData = runObj || (typeof T.loadRun === 'function' ? T.loadRun() : null);
    if (!runData) {
      toast('しんこうちゅうの タワーが ないよ');
      if (typeof onFinish === 'function') onFinish({ aborted: true, ok: false });
      return;
    }
    var game;
    try {
      game = T.createFloorBattle(runData);
    } catch (err) {
      console.error(err);
      toast('バトルを はじめられなかったよ');
      if (typeof onFinish === 'function') onFinish({ aborted: true, ok: false, error: err });
      return;
    }
    var info = game.towerInfo || (typeof T.getFloorInfo === 'function' ? T.getFloorInfo(runData) : { floor: runData.floor || 1 });
    var deckIds = Array.isArray(runData.deck) ? runData.deck.map(function (d) { return d.cardId; }) : [];
    if (M) M.dead = true;
    M = {
      game: game, kind: 'cpu', layout: 'cpu',
      isTower: true, towerRun: runData, towerInfo: info, onTowerFinish: onFinish,
      dead: false, paused: false, resume: [],
      burst: { p1: false, p2: false }, sel: { p1: null, p2: null }, picker: { p1: false, p2: false },
      fusions: 0, evolutions: 0, usedBurst: false, usedOverdrive: false,
      bossSummons: 0, bossClashes: 0, overdrives: 0, giantKillings: 0,
      liveReported: { evolve: 0, boss_summon: 0, boss_clash: 0, overdrive: 0, giant_kill: 0 },
      recorded: false, busy: true, ui: {}, seenCine: {},
      bossLevel: null, cpuLevel: info.cpuLevel || 'normal', handicapPreset: 'none', handicapSide: null,
      planWasGood: false,
      preloadPromise: AssetLoader.preloadForMatch(deckIds, [], null, 1200)
    };
    buildBattle(M);
    bgm(info.isBoss ? 'boss' : 'battle');
    run(intro(M));
  }

  function run(p) {
    p.catch(function (e) {
      if (e === DEAD) return;
      console.error(e);
      if (M && !M.dead) { quitMatch(); toast('うまく うごかなかったよ。ホームへ もどったよ'); }
    });
  }
  async function wait(m, ms, rawTime) {
    var d = rawTime ? ms : speedMs(ms);
    if (d > 0) await sleep(d);
    while (m.paused && !m.dead) await new Promise(function (r) { m.resume.push(r); });
    if (m.dead) throw DEAD;
  }
  function quitMatch() {
    var wasTower = M && M.isTower;
    var cb = M && M.onTowerFinish;
    stopBattleBeatSync();
    stopCinematicVfx();
    if (cutin) { cutin.classList.remove('is-skip'); cutin.textContent = ''; }
    if (M) { M.dead = true; M.resume.splice(0).forEach(function (r) { r(); }); M = null; }
    if (global.GameAudio) global.GameAudio.setBgmIntensity(0);
    resetCameraTarget();
    vfx('init', canvas, root); applySettings();
    if (wasTower) {
      if (typeof cb === 'function') cb({ aborted: true, ok: false, winner: null });
      else openTower();
    } else {
      showHome();
    }
  }

  function triggerLiveMission(m, eventType) {
    if (!BCB.Meta || typeof BCB.Meta.recordEvent !== 'function') return;
    try {
      var res = BCB.Meta.recordEvent(eventType, { count: 1 });
      if (eventType === 'evolve') m.liveReported.evolve++;
      else if (eventType === 'boss_summon') m.liveReported.boss_summon++;
      else if (eventType === 'boss_clash') m.liveReported.boss_clash++;
      else if (eventType === 'overdrive') m.liveReported.overdrive++;
      else if (eventType === 'giant_killing' || eventType === 'giant_kill') m.liveReported.giant_kill++;
      if (res && Array.isArray(res.newlyCompletedMissions) && res.newlyCompletedMissions.length) {
        showMissionPop(res.newlyCompletedMissions);
      }
    } catch (e) { /* 安全継続 */ }
  }

  // ---------------------------------------------------------------- バトル画面づくり
  function getTowerBoostForCard(m, cardId, uid) {
    if (!m.isTower || !m.towerRun || !Array.isArray(m.towerRun.deck)) return 0;
    var best = 0;
    m.towerRun.deck.forEach(function (d) {
      if (uid && d.uid === uid && d.towerBoost) best = Math.max(best, d.towerBoost);
      else if (d.cardId === cardId && d.towerBoost) best = Math.max(best, d.towerBoost);
    });
    return best;
  }

  function buildTowerBar(m) {
    var info = m.towerInfo || {}, runData = m.towerRun || {};
    var floor = info.floor || runData.floor || 1;
    var nodeLabels = {
      teach: 'はじめの バトル', combat: 'つうじょう バトル', elite: '🔥 きょうてき バトル',
      midboss: '👑 ちゅうボス', climax: '👑 タワーボス', endless_boss: '👑 エンドレスボス'
    };
    var floorTag = el('div', 'bx-tw-floor' + (info.isBoss ? ' is-boss' : ''), [
      el('b', '', (info.isBoss ? '👑 ' : '🗼 ') + floor + 'F'),
      el('span', '', nodeLabels[info.nodeType] || (floor > 10 ? 'エンドレス' : 'バトル')),
      runData.mode === 'daily' ? el('i', 'bx-tw-daily', '📅 デイリー') : null
    ]);

    var relicRow = el('div', 'bx-tw-relics');
    var relics = Array.isArray(runData.relics) ? runData.relics : [];
    if (relics.length) {
      relics.forEach(function (rid) {
        var rel = (BCB.Tower && BCB.Tower.RELICS_BY_ID && BCB.Tower.RELICS_BY_ID[rid]) || { id: rid, name: rid, description: '' };
        var ico = rel.emoji || RELIC_EMOJI_FALLBACK[rid] || '🔮';
        var chip = button('bx-tw-relic is-rel-' + (rel.rarity || 'common'), [el('span', '', ico), el('small', '', rel.name)], function () {
          toast(ico + ' ' + rel.name + '：' + (rel.description || rel.shortText || 'おまもり こうか はつどうちゅう！'));
        }, rel.name);
        relicRow.appendChild(chip);
      });
    } else {
      relicRow.appendChild(el('span', 'bx-tw-no-relic', '🔮 おまもり なし'));
    }
    return el('div', 'bx-tower-bar', [floorTag, relicRow]);
  }

  function buildBattle(m) {
    var ui = m.ui, st = m.game.getState();
    var s = ui.screen = el('div', 'bx-screen bx-battle' + (m.isTower ? ' is-tower' : ''));
    s.dataset.layout = m.layout;

    // カメラ対象ラッパー（背景・場・カードスロットのみを包み、HUDや手札はカメラ揺れ・ズームから分離）
    var camStage = ui.camStage = el('div', 'bx-cam-stage');

    // 背景：協力ボス戦は新生成 boss_arena_bg.jpg、通常戦は arena_bg.jpg（ボス降臨時は bossBg がフェードイン）
    var bg = ui.arenaBg = el('img', 'bx-arena-bg');
    bg.decoding = 'sync';
    bg.src = m.kind === 'coop' ? UI_VISUALS.boss_arena_bg : D.UI_ASSETS.arena_bg;
    bg.alt = ''; bg.draggable = false;
    bg.onerror = function () { bg.src = D.UI_ASSETS.arena_bg; };
    camStage.appendChild(bg);

    var bossBg = ui.bossArenaBg = el('img', 'bx-arena-bg is-boss-overlay');
    bossBg.decoding = 'sync';
    bossBg.src = UI_VISUALS.boss_arena_bg;
    bossBg.alt = ''; bossBg.draggable = false;
    camStage.appendChild(bossBg);

    ui.arenaDepth = el('div', 'bx-arena-depth');
    ui.arenaDepth.setAttribute('aria-hidden', 'true');
    camStage.appendChild(ui.arenaDepth);

    var field = ui.field = el('div', 'bx-field');
    if (m.kind === 'coop') {
      var b = D.BOSSES_BY_ID[st.boss.id], img = ui.bossImg = el('img', 'bx-boss-img');
      img.decoding = 'sync'; img.src = b.image; img.alt = b.name; img.draggable = false;
      var bgPos = COOP_BOSS_BG_POS[b.id] || { pos: '50% 16%', top: 56 };
      img.style.setProperty('--boss-pos', bgPos.pos);
      img.style.setProperty('--boss-top', bgPos.top + 'px');
      ui.bossHazardL = el('div', 'bx-boss-hazard is-left');
      ui.bossHazardR = el('div', 'bx-boss-hazard is-right');
      ui.boss = el('div', 'bx-boss', [img, ui.bossHazardL, ui.bossHazardR]);
      field.appendChild(ui.boss);
      ui.hpFill = el('i'); ui.hpLag = el('i', 'lag'); ui.hpText = el('span');
      ui.tele = el('div', 'bx-tele');
      ui.gimmickHint = el('div', 'bx-gimmick-hint');
      ui.next = el('div', 'bx-next');
      ui.plan = el('div', 'bx-plan');
    }

    ui.slots = {}; ui.pow = {}; ui.tags = {};
    function slot(k) {
      var box = el('div', 'bx-slot ' + k), hold = ui.slots[k] = el('div', 'bx-slot-card');
      ui.pow[k] = el('div', 'bx-pow'); ui.tags[k] = el('div', 'bx-tags');
      box.appendChild(hold); box.appendChild(ui.pow[k]); box.appendChild(ui.tags[k]);
      return box;
    }
    ui.mid = el('div', 'bx-mid'); ui.sum = el('div', 'bx-sum');
    ui.turnA = el('div', 'bx-turn'); ui.turnB = el('div', 'bx-turn is-flip');
    if (m.layout === 'face') ui.mid.appendChild(ui.turnB);
    ui.mid.appendChild(el('div', 'bx-vs', m.kind === 'coop' ? '＋' : 'VS'));
    ui.mid.appendChild(ui.sum); ui.mid.appendChild(ui.turnA);
    ui.bridge = el('div', 'bx-bridge');
    /* たいめんは、どちらの席から見ても自分の札が右に来る並び */
    var first = m.layout === 'face' || m.layout === 'cpu' ? 'p2' : 'p1';
    field.appendChild(el('div', 'bx-slots', [ui.bridge, slot(first), ui.mid, slot(first === 'p1' ? 'p2' : 'p1')]));
    camStage.appendChild(field);
    s.appendChild(camStage);

    // シネマティック演出層（暗転ビネット・上下レターボックス）
    ui.dramaVignette = el('div', 'bx-drama-vignette');
    ui.dramaVignette.setAttribute('aria-hidden', 'true');
    s.appendChild(ui.dramaVignette);
    ui.cinemaBars = el('div', 'bx-cinema-bars');
    ui.cinemaBars.setAttribute('aria-hidden', 'true');
    s.appendChild(ui.cinemaBars);

    if (m.kind === 'coop') {
      var bHud = D.BOSSES_BY_ID[st.boss.id];
      var lvlBadge = st.bossLevel === 'extreme' ? ' 💀げきむず' : st.bossLevel === 'hard' ? ' 🔥つよい' : '';
      // 中央上部は名前＋HPバー＋作戦メーター（未選択時非表示）のみにしてボスの顔を堂々と見せる（N-4）
      s.appendChild(el('div', 'bx-boss-top', [
        el('div', 'bx-boss-name', [
          el('b', '', bHud.name + lvlBadge),
          el('small', '', 'よわい ' + bHud.weak_elements.map(function (e) { return getElem(e).emoji; }).join(' '))
        ]),
        el('div', 'bx-hp', [ui.hpLag, ui.hpFill, ui.hpText]),
        ui.plan
      ]));
      // チームライフ＋攻撃予告を左上の非干渉領域へ移動（N-4）
      ui.teamLife = el('div', 'bx-team');
      ui.bossIntel = el('div', 'bx-boss-intel', [ui.teamLife, ui.tele, ui.gimmickHint, ui.next]);
      s.appendChild(ui.bossIntel);
    }

    if (m.isTower) {
      ui.towerBar = buildTowerBar(m);
      s.appendChild(ui.towerBar);
    }

    ui.banner = el('div', 'bx-banner'); s.appendChild(ui.banner);
    var side = el('div', 'bx-side'); side.appendChild(pauseButton(m));
    s.appendChild(side);
    var hasDark = !!(D.ELEMENTS && D.ELEMENTS.dark);
    var chartText = hasDark ? '🔥▶🍃▶⚡▶💧▶🔥　✨↔🌑' : '🔥▶🍃▶⚡▶💧▶🔥';
    var chart = el('div', 'bx-chart', chartText);
    chart.setAttribute('aria-label', 'ほのおは かぜに つよい。かぜは かみなりに つよい。かみなりは みずに つよい。みずは ほのおに つよい。ひかりと やみは おたがいに つよい');
    var info = el('div', 'bx-info2', [chart]);
    if (st.rule && st.rule.id) {
      var r = D.SPECIAL_RULES.filter(function (x) { return x.id === st.rule.id; })[0];
      if (r) info.appendChild(el('div', 'bx-rule', r.emoji + ' ' + r.name));
    }
    s.appendChild(info);
    if (m.layout === 'face') { var info2 = info.cloneNode(true); info2.classList.add('is-flip'); s.appendChild(info2); }

    ui.zones = {};
    SIDES.forEach(function (k) {
      var human = !(m.kind === 'cpu' && k === 'p2');
      var z = ui.zones[k] = {
        root: el('section', 'bx-zone ' + k + (human ? '' : ' is-cpu')),
        human: human,
        handNodes: Object.create(null) // DOM差分更新キャッシュ（P0-1根本対策）
      };
      z.root.setAttribute('aria-label', human ? PLAYER_LABEL[k] : 'あいて');
      z.flip = m.layout === 'face' && k === 'p2';
      if (z.flip) z.root.classList.add('is-flip');
      z.hud = el('div', 'bx-hud'); z.pop = el('div', 'bx-pop'); z.hand = el('div', 'bx-hand');
      z.root.appendChild(el('div', 'bx-hudwrap', [z.hud, z.pop]));
      if (human) z.root.appendChild(z.hand);
      s.appendChild(z.root);
    });
    setScreen('battle', s);
    vfx('init', canvas, camStage);
    setCameraTarget(camStage);
    applySettings();
    startBattleBeatSync(m);
    SIDES.forEach(function (k) { drawHud(m, k, st.players[k]); });
    if (m.kind === 'coop') drawBoss(m, st);
  }

  /* 1.2秒おし続けたら開く。短押し時は「ながく おしてね」案内（P2-10） */
  function pauseButton(m) {
    var b = el('button', 'bx-pause', [el('span', '', '⏸'), el('small', '', 'ながおし')]);
    b.type = 'button'; b.setAttribute('aria-label', 'ポーズ。1.2びょう ながおし');
    var pid = null, timer = 0, downAt = 0, opened = false;
    function cancel(e, showHint) {
      if (e && e.pointerId !== pid) return;
      var heldMs = Date.now() - downAt;
      pid = null; clearTimeout(timer); b.classList.remove('is-hold');
      if (showHint && !opened && heldMs > 30 && heldMs < 1150) {
        sfx('ui_cancel');
        toast('⏸ ながく おしてね！（1.2びょう）');
      }
      opened = false;
    }
    b.addEventListener('pointerdown', function (e) {
      if (pid !== null) return;
      pid = e.pointerId; downAt = Date.now(); opened = false;
      b.classList.add('is-hold');
      try { b.setPointerCapture(pid); } catch (x) { /* 合成イベント */ }
      timer = setTimeout(function () { opened = true; cancel(null, false); vibrate(20); openPause(m); }, 1200);
    });
    b.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid) return;
      var r = b.getBoundingClientRect();
      if (e.clientX < r.left - 16 || e.clientX > r.right + 16 || e.clientY < r.top - 16 || e.clientY > r.bottom + 16) cancel(e, false);
    });
    b.addEventListener('pointerup', function (e) { cancel(e, true); });
    b.addEventListener('pointercancel', function (e) { cancel(e, false); });
    b.addEventListener('click', function (e) { if (e.detail === 0) openPause(m); });
    return b;
  }
  function openPause(m) {
    if (m.dead || m.paused) return;
    m.paused = true; sfx('select');
    var sure = false, body = el('div', 'bx-pause-menu'), dlg;
    body.appendChild(button('is-main', '▶ つづける', function () { dlg.close(); }));
    body.appendChild(button('is-sub', '⚙️ せってい', function () { openSettings(); }));
    var quitLabel = m.isTower ? 'タワーがめんへ もどる' : 'やめて ホームへ';
    var quit = button('is-danger', quitLabel, function () {
      if (!sure) { sure = true; quit.textContent = m.isTower ? 'バトルを ちゅうだんする？' : 'ほんとうに やめる？'; return; }
      quitMatch();
    });
    body.appendChild(quit);
    dlg = openModal('ひとやすみ', body, { noClose: true, onClose: function () {
      m.paused = false; m.resume.splice(0).forEach(function (r) { r(); });
      if (!m.dead && !m.busy) SIDES.forEach(function (k) { drawZone(m, k); });
    } });
  }

  // ---------------------------------------------------------------- 表示の更新（200%オーバードライブ＆作戦進捗バー）
  function pips(n, max, on, off, cls, label) {
    var d = el('div', 'bx-pips ' + cls); d.setAttribute('aria-label', label + n);
    for (var i = 0; i < Math.max(n, max); i++) d.appendChild(el('span', i < n ? '' : 'off', i < n ? on : off));
    return d;
  }
  function drawHud(m, k, p, me) {
    var z = m.ui.zones[k], h = z.hud; h.textContent = '';
    var style = D.STYLES[p.style] || D.STYLES.hero;
    h.appendChild(el('div', 'bx-ava', p.isCpu ? (m.isTower && m.towerInfo && m.towerInfo.isBoss ? '👑' : '🤖') : style.emoji));
    z.life = m.kind === 'coop' ? null : pips(p.life, p.maxLife, '❤️', '🖤', 'is-life', 'ライフ');
    var orbs = pips(p.energy, p.baseEnergy, '', '', 'is-orb', 'パワーたま');
    [].forEach.call(orbs.children, function (o, i) { if (i >= p.baseEnergy && i < p.energy) o.className = 'plus'; });
    h.appendChild(el('div', 'bx-col', [z.life || el('b', 'bx-pname', PLAYER_LABEL[k]), orbs]));

    // 2段階必殺ゲージ（0〜100% バースト / 100〜200% ちょうひっさつ：N-24）
    var gaugeVal = Math.max(0, Math.min(200, Math.round(p.burstGauge || 0)));
    var isOdReady = !!(p.overdriveReady || gaugeVal >= 200);
    var isBurstReady = !!(p.burstReady || gaugeVal >= 100);
    var g = el('div', 'bx-gauge' + (isOdReady ? ' is-od' : isBurstReady ? ' is-full' : ''));
    var fill1 = el('i', 'bx-g1');
    fill1.style.transform = 'scaleX(' + Math.min(1, gaugeVal / 100) + ')';
    var fill2 = el('i', 'bx-g2');
    fill2.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (gaugeVal - 100) / 100)) + ')';
    var gLabel = isOdReady ? '🌈 ちょうひっさつ MAX!' : isBurstReady ? ('🔥 ' + gaugeVal + '% → 200%') : ('🔥 ' + gaugeVal + '%');
    g.appendChild(fill1); g.appendChild(fill2); g.appendChild(el('span', '', gLabel));
    g.setAttribute('aria-label', 'ひっさつゲージ ' + gaugeVal + 'パーセント');

    // なかまマーク（空のときは枠スロットを見せて分かりやすく＝P2-11）
    var marks = el('div', 'bx-marks');
    if (p.charges.length) {
      p.charges.forEach(function (t) { marks.appendChild(el('span', 'is-lit', getTribe(t).emoji)); });
    } else {
      marks.appendChild(el('span', 'is-slot', '◯'));
      marks.appendChild(el('span', 'is-slot', '◯'));
      marks.appendChild(el('small', '', 'ごうたいマーク'));
    }
    h.appendChild(el('div', 'bx-col is-wide', [g, marks]));

    if (p.isCpu) {
      var bonusTxt = m.isTower && m.towerInfo && m.towerInfo.enemyPowerBonus ? ('（' + (m.towerInfo.enemyPowerBonus > 0 ? '+' : '') + m.towerInfo.enemyPowerBonus + '）') : '';
      h.appendChild(el('b', 'bx-cpu-name', p.name + bonusTxt));
      h.appendChild(el('span', 'bx-cpu-hand', '🂠 ×' + p.handCount));
    }
    if (!me || m.busy || p.committed) return;
    var acts = el('div', 'bx-acts');
    if (isBurstReady) {
      var btnMainTxt = isOdReady ? '🌈 ちょうひっさつ！' : '💥 バースト！';
      var btnSubTxt = m.burst[k] ? 'ON！ カードを だそう' : (isOdReady ? '200% ちょうひっさつ！' : '100% パワー+400');
      var bb = button('bx-act is-burst' + (isOdReady ? ' is-od' : '') + (m.burst[k] ? ' is-on' : ''), [
        el('b', '', btnMainTxt),
        el('small', '', btnSubTxt)
      ], function () {
        if (!canAct(m, k)) return;
        m.burst[k] = !m.burst[k];
        sfx(m.burst[k] ? 'burst_toggle' : 'select');
        if (m.burst[k]) {
          var c = center(bb);
          vfx('feedback', isOdReady ? 2 : 1, c.x, c.y, { attr: isOdReady ? 'light' : 'fire', vibrate: 14 });
        }
        drawZone(m, k);
      });
      bb.setAttribute('aria-pressed', m.burst[k]);
      acts.appendChild(bb);
    }
    if (me.fusionOptions.length) acts.appendChild(button('bx-act is-fusion', [el('b', '', '✨ クロス'), el('small', '', 'ごうたい！！')], function () {
      if (!canAct(m, k)) return;
      m.picker[k] = !m.picker[k]; m.sel[k] = null; sfx('select'); drawZone(m, k);
    }));
    h.appendChild(acts);
  }
  function setLife(m, k, n) {
    var pip = m.kind === 'coop' ? m.ui.teamLife : m.ui.zones[k].life;
    if (!pip) return;
    var hearts = pip.querySelectorAll('span');
    [].forEach.call(hearts, function (h, i) {
      var on = i < n; if (on === !h.classList.contains('off')) return;
      h.classList.toggle('off', !on); h.textContent = on ? '❤️' : '🖤';
      h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop');
    });
  }
  function drawBoss(m, st) {
    var b = st.boss, r = b.hp / b.maxHp, ui = m.ui;
    ui.hpFill.style.transform = ui.hpLag.style.transform = 'scaleX(' + r + ')';
    ui.hpText.textContent = 'HP ' + b.hp + ' / ' + b.maxHp;
    ui.boss.classList.toggle('is-angry', !!b.enraged);
    var isHeavy = !!(b.attack && b.attack.heavy);
    var isGimmick = !!(b.attack && b.attack.special && b.attack.special !== 'heavy_attack');
    ui.boss.classList.toggle('is-hazard', isHeavy);
    ui.boss.classList.toggle('is-gimmick-warn', isGimmick);
    if (b.attack) {
      ui.tele.textContent = isHeavy
        ? ('⚠️ きょうこうげき！ ' + b.attack.requiredPower + '（💔' + b.attack.damage + 'ダメージ）')
        : b.attack.telegraph;
      ui.tele.classList.toggle('is-heavy', isHeavy);
      ui.tele.classList.toggle('is-gimmick', isGimmick);
      var hintText = b.attack.special ? (GIMMICK_HINT[b.attack.special] || '') : '';
      ui.gimmickHint.textContent = hintText ? ('💡 ' + hintText) : '';
    } else {
      ui.tele.textContent = '';
      ui.gimmickHint.textContent = '';
    }
    var n = b.nextAttack;
    if (n) {
      var nIco = (n.special && GIMMICK_ICON[n.special]) || (n.heavy ? '⚠️' : n.barrier ? '🛡️' : '');
      ui.next.textContent = 'つぎ ▶ ' + nIco + n.name + ' ' + n.requiredPower + '（💔' + n.damage + '）';
    } else {
      ui.next.textContent = '';
    }
    ui.teamLife.textContent = '';
    ui.teamLife.appendChild(el('small', '', 'チームライフ'));
    ui.teamLife.appendChild(pips(st.team.life, st.team.maxLife, '❤️', '🖤', 'is-life', 'チームライフ'));
  }

  /* さくせん会議メーター：進捗バー（赤→黄→緑）＋達成時にポロン音！ */
  function drawPlan(m) {
    if (m.kind !== 'coop') return;
    var box = m.ui.plan, st = m.game.getState(), acts = {};
    box.textContent = '';
    if (m.busy || st.bossLevel !== 'normal' || st.phase !== 'select') {
      m.planWasGood = false;
      return;
    }
    SIDES.forEach(function (k) { if (m.sel[k] !== null) acts[k] = { uid: m.sel[k], burst: m.burst[k] }; });
    var p = m.game.previewTeam(acts);
    if (!p.ok) {
      m.planWasGood = false;
      return;
    }
    var good = !!(p.defeated || p.pushedBack || p.blocked);
    var ratio = Math.max(0, Math.min(1, p.teamPower / Math.max(1, p.requiredPower)));
    var tierCls = good ? 'is-good' : ratio >= 0.72 ? 'is-mid' : 'is-low';
    box.className = 'bx-plan ' + tierCls;
    if (good && !m.planWasGood) {
      sfx('select', { pitch: 1.28, volume: 0.9 });
      box.classList.add('is-pop');
    }
    m.planWasGood = good;

    var barFill = el('i');
    barFill.style.transform = 'scaleX(' + Math.max(0.04, ratio) + ')';
    var topRow = el('div', 'bx-plan-row', [
      el('b', '', p.teamPower + ' / ' + p.requiredPower),
      el('small', '', p.defeated ? '🏆 これで たおせる！' : p.pushedBack ? '💪 おしかえせる！' : p.blocked ? '🛡️ ふせげる！' : 'あと ' + (p.requiredPower - p.teamPower) + '！')
    ]);
    box.appendChild(topRow);
    box.appendChild(el('div', 'bx-plan-bar', barFill));
  }
  function canAct(m, k) {
    return !m.dead && !m.busy && !m.paused && m.game.getState().phase === 'select' && !m.game.getState().players[k].committed;
  }

  // 5歳向けバトルガイド：手札バッジと相性ヒント（P2-9, 札場4.4）
  function computeCardGuideBadge(m, k, h, st) {
    if (h.evolves) return '⬆ ちょうしんか！';
    if (!settings().hero_guide_glow) return null;
    var c = D.CARDS_BY_ID[h.cardId];
    if (!c) return null;
    if (h.playable && isBossCardObj(c)) return '👑 だせるよ！';
    if (m.kind === 'coop' && st.boss && Array.isArray(st.boss.weakElements)) {
      if (h.playable && st.boss.weakElements.indexOf(c.element) >= 0) return '💥 じゃくてん！';
    } else if (st.players) {
      var opp = st.players[k === 'p1' ? 'p2' : 'p1'];
      if (h.playable && opp && opp.lastPlayed && D.CARDS_BY_ID[opp.lastPlayed]) {
        var lastOpp = D.CARDS_BY_ID[opp.lastPlayed];
        if (isElemStrong(c.element, lastOpp.element)) return '💥 かてる！';
      }
    }
    return null;
  }

  function computeAffinityHint(m, k, cardObj, st) {
    if (!cardObj) return null;
    if (m.kind === 'coop' && st.boss && Array.isArray(st.boss.weakElements)) {
      if (st.boss.weakElements.indexOf(cardObj.element) >= 0) {
        return { cls: 'is-good', text: '💥 ボスの じゃくてん！ だいダメージ チャンス！' };
      }
      if (isBossCardObj(cardObj) && cardObj.source_boss_id === st.boss.id) {
        return { cls: 'is-boss', text: '👑 おなじボス きょうめい！ パワー +200！' };
      }
      return null;
    }
    var opp = st.players && st.players[k === 'p1' ? 'p2' : 'p1'];
    if (opp && opp.lastPlayed && D.CARDS_BY_ID[opp.lastPlayed]) {
      var lastOpp = D.CARDS_BY_ID[opp.lastPlayed];
      if (isElemStrong(cardObj.element, lastOpp.element)) {
        return { cls: 'is-good', text: '💥 まえの あいて（' + getElem(lastOpp.element).emoji + '）に かてる ぞくせい！' };
      }
      if (isElemStrong(lastOpp.element, cardObj.element)) {
        return { cls: 'is-warn', text: '⚠️ まえの あいて（' + getElem(lastOpp.element).emoji + '）に ふりかも…' };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- 手札と操作（DOM差分更新でチラつき＆絵抜けゼロ！）
  function drawZone(m, k) {
    var z = m.ui.zones[k]; if (!z.human) return;
    var view = m.game.getView(k);
    var me = view.me, guard = !!settings().hand_privacy_guard;
    var st = m.game.getState();
    drawHud(m, k, me, me);
    z.root.classList.toggle('is-guard', guard);
    z.root.classList.toggle('is-wait', me.committed || m.busy);

    var visibleHand = me.hand.filter(function (h) { return !h.isCommitted; });
    z.handCount = visibleHand.length;
    if (m.kind === 'coop' || m.layout === 'side') {
      // 協力戦・ならんで戦でP1とP2の手札枚数が違っても両者のカードサイズを揃える（N-25）
      var otherSide = k === 'p1' ? 'p2' : 'p1';
      var otherZ = m.ui.zones[otherSide];
      var otherCnt = 0;
      try {
        var otherView = m.game.getView(otherSide);
        if (otherView && otherView.me && Array.isArray(otherView.me.hand)) {
          otherCnt = otherView.me.hand.filter(function (x) { return !x.isCommitted; }).length;
        }
      } catch (e) { otherCnt = (otherZ && otherZ.handCount) || 0; }
      var syncN = Math.max(4, visibleHand.length, otherCnt);
      z.hand.style.setProperty('--n', syncN);
      if (otherZ && otherZ.hand) otherZ.hand.style.setProperty('--n', syncN);
    } else {
      z.hand.style.setProperty('--n', Math.max(4, visibleHand.length));
    }
    var glow = settings().hero_guide_glow ? me.recommendation.glow : {};
    var aliveUids = Object.create(null);

    visibleHand.forEach(function (h, idx) {
      aliveUids[h.uid] = true;
      var kira = h.kiraLevel || getOwnedKira(h.cardId);
      var tBoost = m.isTower ? (h.towerBoost || getTowerBoostForCard(m, h.cardId, h.uid)) : 0;
      var badgeTxt = computeCardGuideBadge(m, k, h, st);
      var renderKey = [h.cardId, h.cost, kira, tBoost].join('|');
      var entry = z.handNodes[h.uid];
      var node;

      if (entry && entry.key === renderKey && entry.el && entry.el.isConnected) {
        // 既存DOMと<img>を再利用（タップ選択やバースト切替で画像を再生成しない！）
        node = entry.el;
        entry.handItem = h;
        // バッジのみ差分更新
        var oldBadge = node.querySelector('.bx-badge');
        if (badgeTxt) {
          if (oldBadge) {
            if (oldBadge.textContent !== badgeTxt) oldBadge.textContent = badgeTxt;
          } else {
            node.appendChild(el('div', 'bx-badge', badgeTxt));
          }
        } else if (oldBadge) {
          oldBadge.remove();
        }
      } else {
        if (entry && entry.el && entry.el.parentNode) entry.el.remove();
        node = renderCardElement(h.cardId, {
          size: 'fill',
          costOverride: h.cost,
          kira: kira,
          towerBoost: tBoost,
          badge: badgeTxt,
          glow: false,
          tilt: 'lite',
          syncDecode: true
        });
        node.dataset.uid = h.uid;
        node.tabIndex = 0; node.setAttribute('role', 'button');
        entry = { key: renderKey, el: node, handItem: h };
        z.handNodes[h.uid] = entry;
        bindCard(m, k, node, entry);
      }

      node.classList.toggle('is-sel', m.sel[k] === h.uid);
      node.classList.toggle('is-poor', !h.playable);
      node.classList.toggle('is-glow', !me.committed && !!glow[h.uid]);
      node.setAttribute('aria-label', guard ? 'てふだ' : D.CARDS_BY_ID[h.cardId].name);

      // 並び順がずれていればその位置へ移動（変更なければDOM移動なし）
      if (z.hand.children[idx] !== node) {
        z.hand.insertBefore(node, z.hand.children[idx] || null);
      }
    });

    // 手札から消えた uid のノードだけ削除
    Object.keys(z.handNodes).forEach(function (uid) {
      if (!aliveUids[uid]) {
        if (z.handNodes[uid] && z.handNodes[uid].el) z.handNodes[uid].el.remove();
        delete z.handNodes[uid];
      }
    });

    z.pop.textContent = '';
    if (me.committed) z.hud.appendChild(el('div', 'bx-ready', 'じゅんび OK！'));
    else if (m.picker[k] && me.fusionOptions.length) drawPicker(m, k, me);
    else if (m.sel[k] !== null) {
      var h2 = me.hand.filter(function (x) { return x.uid === m.sel[k]; })[0];
      if (h2) drawPreview(m, k, h2, me, st);
    }
    drawPlan(m);
  }

  function bindCard(m, k, node, entryRef) {
    var z = m.ui.zones[k], up = z.flip ? 1 : -1, pid = null, sx = 0, sy = 0, dx = 0, dy = 0, armedSounded = false;
    function getH() { return entryRef.handItem || entryRef; }
    function reset() { pid = null; armedSounded = false; node.classList.remove('is-drag', 'is-peek', 'is-armed'); node.style.transform = ''; }
    node.addEventListener('pointerdown', function (e) {
      if (pid !== null || e.button > 0) return;
      node.classList.add('is-peek');
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0; armedSounded = false;
      try { node.setPointerCapture(pid); } catch (x) { /* 合成イベント */ }
    });
    node.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      if (!canAct(m, k)) return;
      if (Math.abs(dx) + Math.abs(dy) > 12) {
        node.classList.add('is-drag');
        var f = z.flip ? -1 : 1;
        node.style.transform = 'translate3d(' + dx * f + 'px,' + dy * f + 'px,0) scale(1.08)';
        var isArmed = dy * up >= 60;
        node.classList.toggle('is-armed', isArmed);
        if (isArmed && !armedSounded) {
          armedSounded = true;
          sfx('select', { pitch: 1.15 });
          vibrate(10);
        }
      }
    });
    node.addEventListener('pointerup', function (e) {
      if (e.pointerId !== pid) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      var lift = dy * up, moved = Math.abs(dx) + Math.abs(dy) > 14;
      var h = getH();
      reset();
      if (!canAct(m, k)) return;
      if (lift >= 60) commit(m, k, { uid: h.uid });
      else if (!moved) select(m, k, h.uid);
    });
    node.addEventListener('pointercancel', function (e) { if (e.pointerId === pid) reset(); });
    node.addEventListener('keydown', function (e) { if (e.key === 'Enter' && canAct(m, k)) select(m, k, getH().uid); });
  }
  function select(m, k, uid) {
    m.sel[k] = m.sel[k] === uid ? null : uid; m.picker[k] = false;
    sfx('select'); drawZone(m, k);
  }

  // パワー予測計算：バースト +400 / 200%オーバードライブ +700（レリック時は +900）を正確反映！
  function calcPreviewBurstBonus(m, k, me) {
    if (!m.burst[k]) return 0;
    var R = BCB.Engine.RULES;
    var isOd = !!(me && (me.overdriveReady || (me.burstGauge || 0) >= (R.OVERDRIVE_FULL || 200)));
    if (isOd) {
      var hasCore = me && Array.isArray(me.relics) && me.relics.indexOf('rel_overdrive_core') >= 0;
      return (R.OVERDRIVE_POWER || 700) + (hasCore ? 200 : 0);
    }
    return R.BURST_POWER || 400;
  }

  function drawPreview(m, k, h, me, st) {
    var z = m.ui.zones[k], c = D.CARDS_BY_ID[h.cardId];
    var kira = h.kiraLevel || getOwnedKira(h.cardId);
    var tBoost = m.isTower ? (h.towerBoost || getTowerBoostForCard(m, h.cardId, h.uid)) : 0;
    var card = renderCardElement(c, { size: 'fill', costOverride: h.cost, kira: kira, towerBoost: tBoost, tilt: 'full', syncDecode: true });
    bindCard(m, k, card, { handItem: h });
    var burstAdd = calcPreviewBurstBonus(m, k, me);
    var power = h.estimatedPower + burstAdd;
    var hint = computeAffinityHint(m, k, c, st);
    var text = el('div', 'bx-pv-text', [
      el('b', 'bx-pv-name', (isBossCardObj(c) ? '👑 ' : '') + c.name),
      el('div', 'bx-pv-pow' + (burstAdd >= 700 ? ' is-od' : ''), '⚔️ ' + power + (burstAdd >= 700 ? ' 🌈ちょうひっさつ!' : burstAdd > 0 ? ' 🔥バースト!' : '')),
      hint ? el('div', 'bx-pv-hint ' + hint.cls, hint.text) : null,
      el('b', 'bx-pv-skill', c.skill.emoji + ' ' + c.skill.name),
      el('p', '', c.skill.short_text)
    ]);
    var go = button('is-main bx-go', h.playable ? 'だす！' : 'たまが たりない', function () { commit(m, k, { uid: h.uid }); });
    go.disabled = !h.playable;
    var p = el('div', 'bx-preview', [card, text, el('div', 'bx-pv-btns', [go, button('is-sub', 'やめる', function () { select(m, k, h.uid); })])]);
    p.addEventListener('pointerdown', function () { p.classList.add('is-peek'); });
    ['pointerup', 'pointercancel'].forEach(function (t) { p.addEventListener(t, function () { p.classList.remove('is-peek'); }); });
    z.pop.appendChild(p);
  }
  function drawPicker(m, k, me) {
    var z = m.ui.zones[k], seen = {}, list = el('div', 'bx-pick-list');
    me.fusionOptions.forEach(function (o) {
      if (seen[o.fusionId]) return; seen[o.fusionId] = true;
      var f = D.CARDS_BY_ID[o.fusionId];
      var b = button('bx-pick', [
        renderCardElement(f, { size: 'fill', costOverride: o.cost, kira: getOwnedKira(f.id), syncDecode: true }),
        el('span', '', [
          el('b', '', f.name),
          el('small', '', f.fusion_recipe.required_tribes.map(function (t) { return getTribe(t).emoji; }).join(' ＋ ') + ' 🔵' + o.cost)
        ])
      ], function () { commit(m, k, { fusionId: o.fusionId }); }, f.name + 'に がったい');
      list.appendChild(b);
    });
    z.pop.appendChild(el('div', 'bx-preview is-pick', [list, button('is-sub', 'やめる', function () { m.picker[k] = false; drawZone(m, k); })]));
  }
  function commit(m, k, action) {
    if (!canAct(m, k)) return;
    action.burst = m.burst[k];
    var r = m.game.commit(k, action), z = m.ui.zones[k];
    if (!r.ok) { sfx('ui_cancel'); toast(r.message, { host: z.pop }); return; }
    vibrate(18);
    sfx('card_flip', { pitch: 1.15 });
    sfx('lock', { delay: 0.09 });
    m.sel[k] = null; m.picker[k] = false;
    var playCard = r.play && D.CARDS_BY_ID[r.play.cardId];
    placeDown(m, k, playCard);
    drawZone(m, k);
    if (m.game.getState().phase === 'ready') { m.busy = true; run(resolve(m)); }
  }
  function placeDown(m, k, cardObj) {
    var c = renderCardElement(null, { size: 'fill', faceDown: true });
    c.appendChild(el('div', 'bx-stamp', 'じゅんび OK！'));
    m.ui.slots[k].textContent = ''; m.ui.slots[k].appendChild(c);
    var pt = center(m.ui.slots[k]);
    var landElem = (cardObj && cardObj.element) || (k === 'p1' ? 'water' : 'fire');
    pulseCardClass(c, 'is-land-slam', 480);
    cameraCue('summon', { x: pt.x, y: pt.y, elem: landElem });
    vfx('playCardLand', pt.x, pt.y, landElem, (cardObj && cardObj.rarity) || 'R');
  }

  // ---------------------------------------------------------------- 進行・演出（タップスキップ＆はやさ設定対応）
  async function banner(m, a, b, ms, cls, skippable) {
    var n = m.ui.banner; n.textContent = ''; n.className = 'bx-banner is-on ' + (cls || '');
    var line = function (flip) { return el('div', 'bx-banner-line' + (flip ? ' is-flip' : ''), [el('b', '', a), b ? el('small', '', b) : null]); };
    if (m.layout === 'face') n.appendChild(line(true));
    n.appendChild(line(false));
    var dur = speedMs(ms);
    if (skippable !== false) {
      var skipped = false, skipFn = null;
      var skipPromise = new Promise(function (r) { skipFn = function () { skipped = true; r(); }; });
      var armTimer = setTimeout(function () {
        if (!skipped && n.isConnected) {
          n.classList.add('is-skip');
          n.addEventListener('pointerdown', skipFn, { once: true });
        }
      }, 150);
      await Promise.race([sleep(dur), skipPromise]);
      clearTimeout(armTimer);
      n.removeEventListener('pointerdown', skipFn);
      n.classList.remove('is-skip');
      await wait(m, 0, true);
    } else {
      await wait(m, ms);
    }
    n.className = 'bx-banner'; n.textContent = '';
  }

  async function intro(m) {
    // 試合開始直前のデッキ＆ボス画像デコードを最大1.2秒待機（VS演出の裏で完了）
    if (m.preloadPromise) {
      await Promise.race([m.preloadPromise, sleep(1200)]);
      await wait(m, 0, true);
    }
    await wait(m, 260);
    var t1 = getTitleNameForSide('p1'), t2 = getTitleNameForSide('p2');
    if (m.isTower) {
      var info = m.towerInfo || {};
      var enemyName = (info.enemyPreview && info.enemyPreview.name) || 'タワーライバル';
      sfx(info.isBoss ? 'boss_roar' : 'clash');
      if (info.isBoss) vfx('triggerShake', 0.65);
      await banner(m, '🗼 ' + (info.floor || 1) + 'F  ' + enemyName, info.isBoss ? 'つよい ボスだ！ ぜんりょくで いどめ！' : 'クロスタワー バトル かいし！', info.isBoss ? 1300 : 1000, info.isBoss ? 'is-boss' : '');
    } else if (m.kind === 'coop') {
      sfx('boss_roar'); vfx('triggerShake', 0.7);
      var boss = D.BOSSES_BY_ID[m.game.bossId];
      var lvlTxt = m.bossLevel === 'extreme' ? '💀 げきむず！ ぜんりょくで たたかえ！' : m.bossLevel === 'hard' ? '🔥 つよい！ さくせんを たてろ！' : 'ふたりで ちからを あわせろ！';
      await banner(m, boss.name, lvlTxt, 1350, 'is-boss');
    } else {
      sfx('clash');
      var sub = (m.kind === 'versus' && (t1 || t2))
        ? ((t1 ? '🔵「' + t1 + '」' : '🔵P1') + ' VS ' + (t2 ? '🟠「' + t2 + '」' : '🟠P2'))
        : (t1 ? '👑 ' + t1 + '　しゅつじん！' : 'せーの！で カードを だそう');
      await banner(m, 'バトル かいし！', sub, 1050);
    }
    await nextTurn(m);
  }
  async function nextTurn(m) {
    m.busy = true;
    setCinemaDrama(m, null);
    cameraCue('reset');
    m.ui.screen.classList.remove('is-boss-descent-bg');
    SIDES.forEach(function (k) { m.ui.slots[k].textContent = ''; m.ui.pow[k].textContent = ''; m.ui.pow[k].dataset.v = 0; m.ui.tags[k].textContent = ''; m.burst[k] = false; m.sel[k] = null; m.picker[k] = false; });
    m.ui.sum.textContent = ''; m.ui.bridge.className = 'bx-bridge';
    var t = m.game.startTurn(), st = t.state;
    m.ui.turnA.textContent = m.ui.turnB.textContent = st.suddenDeath ? 'サドンデス！' : 'ターン ' + st.turn;
    if (m.kind === 'coop') drawBoss(m, st); else drawHud(m, 'p2', st.players.p2);
    var low = m.kind === 'coop' ? st.team.life <= 2 : Math.min(st.players.p1.life, st.players.p2.life) <= 2;
    if (global.GameAudio) global.GameAudio.setBgmIntensity(low || st.turn >= 12 ? 1 : 0);
    sfx('card_flip', { volume: 0.7 });
    SIDES.forEach(function (k) { drawZone(m, k); });

    (t.steps || []).forEach(function (stStep) {
      if (stStep.type === 'relic' || stStep.type === 'relic_effect' || stStep.type === 'relic_trigger' || stStep.type === 'tower_relic') {
        vfx('playRelicTrigger', stStep.label || stStep.text || stStep.name || '🔮 おまもり はつどう！', stStep.color || '#ffd21f');
      }
    });

    await banner(m, st.suddenDeath ? 'サドンデス！' : 'ターン ' + st.turn, (t.steps || []).some(function (s) { return s.type === 'cheer_orb'; }) ? 'おうえんたま ＋1！' : null, 520, 'is-small', true);
    if (m.kind === 'cpu') placeDown(m, 'p2');
    m.busy = false;
    SIDES.forEach(function (k) { drawZone(m, k); });
  }

  function tag(m, k, text, cls) {
    if (!m.ui.tags[k]) return;
    m.ui.tags[k].appendChild(el('span', cls || '', text));
  }
  function countTo(m, k, to) {
    var n = m.ui.pow[k];
    if (!n) return;
    var from = Number(n.dataset.v || 0), t0 = performance.now(), dur = speedMs(240), lastTick = 0;
    n.dataset.v = to; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop');
    (function f(now) {
      if (m.dead || Number(n.dataset.v) !== to) return;
      var p = Math.min(1, Math.max(0, (now - t0) / dur));
      n.textContent = Math.round((from + (to - from) * p) / 10) * 10;
      if (now - lastTick >= 46 && from !== to) {
        lastTick = now;
        sfx('count_tick', { progress: p, volume: 0.7 });
      }
      if (p < 1) requestAnimationFrame(f); else n.textContent = to;
    })(t0);
  }

  // 対面モードの必殺・合体・降臨大文字を奥向き（180度回転・小さめ）にも併記（N-12）
  function showFaceMirrorCutin(m, title, sub, cls, ms) {
    if (!m || m.layout !== 'face' || !cutin) return null;
    var old = cutin.querySelector('.bx-face-mirror-cutin');
    if (old) old.remove();
    var node = el('div', 'bx-face-mirror-cutin ' + (cls || ''), [
      el('b', '', title || ''),
      sub ? el('small', '', sub) : null
    ]);
    cutin.appendChild(node);
    var dur = speedMs(ms || 1250);
    setTimeout(function () { if (node.isConnected) node.remove(); }, dur);
    return node;
  }

  /* 2回目からはタップで飛ばせる＋fastモード0.6倍＋終了/スキップ時は演出・カメラ・黒帯を完全リセット */
  async function cine(m, key, ms) {
    var dur = speedMs(ms);
    var skip = null;
    var timerId = 0;
    try {
      if (!m.seenCine[key]) {
        m.seenCine[key] = true;
        await wait(m, dur, true);
        return;
      }
      var p = new Promise(function (r) { skip = r; });
      var tp = new Promise(function (r) { timerId = setTimeout(r, dur); });
      if (cutin) {
        cutin.classList.add('is-skip');
        cutin.addEventListener('pointerdown', skip, { once: true });
      }
      await Promise.race([tp, p]);
      await wait(m, 0, true);
    } finally {
      if (timerId) clearTimeout(timerId);
      if (cutin) {
        cutin.classList.remove('is-skip');
        if (skip) cutin.removeEventListener('pointerdown', skip);
        var mirrors = cutin.querySelectorAll('.bx-face-mirror-cutin');
        for (var i = 0; i < mirrors.length; i++) mirrors[i].remove();
      }
      stopCinematicVfx();
      cameraCue('reset');
      setCinemaDrama(m, false);
    }
  }
  async function fusionCine(m, step) {
    var f = D.CARDS_BY_ID[step.cardId], tribes = f.fusion_recipe.required_tribes;
    var isLr = f.rarity === 'LR';
    var mats = tribes.map(function (t) {
      return (step.materialCardIds || []).filter(function (id) { return D.CARDS_BY_ID[id] && D.CARDS_BY_ID[id].tribe === t; })[0] || (D.CARDS_BY_ID[t + '_02'] ? t + '_02' : D.CARDS[0].id);
    });
    var box = el('div', 'bx-fusion' + (isLr ? ' is-lr-fusion' : ''), mats.map(function (id, i) { return el('div', 'mat m' + i, renderCardElement(id, { size: 'fill', kira: getOwnedKira(id), syncDecode: true })); }));
    cutin.appendChild(box);
    try {
      sfx('fusion'); m.fusions++;
      await cine(m, 'fusion', 680);
      var c = center(cutin);
      vfx('playClash', c.x, c.y, isLr ? 'dark' : 'light', 3); sfx(isLr ? 'lr_blackout' : 'clash');
      box.textContent = ''; box.appendChild(el('div', 'bx-cross'));
      var fTitle = isLr ? 'レジェンド・クロス!!' : 'クロスごうたい!!';
      vfx('playCutInBurst', fTitle, f.name, isLr ? 'lr' : 'cross');
      var mirrorEl = showFaceMirrorCutin(m, fTitle, f.name, isLr ? 'is-boss' : 'is-od', 1350);
      await cine(m, 'fusion', 1350);
      if (mirrorEl && mirrorEl.isConnected) mirrorEl.remove();
      box.textContent = '';
      var ur = el('div', 'ur', renderCardElement(f, { size: 'fill', kira: getOwnedKira(f.id), tilt: 'full', syncDecode: true })); box.appendChild(ur);
      pulseCardClass(ur, 'is-land-slam', 560);
      cameraCue('summon', { x: c.x, y: c.y, elem: f.element || 'light' });
      sfx('rarity_ur');
      await cine(m, 'fusion', 900);
    } finally { box.remove(); }
  }
  async function reveal(m, r) {
    await wait(m, 220);
    sfx('hit_heavy', { volume: 0.45 });
    await banner(m, 'せーの！', 'クロス・オープン！', 520, '', true);
    SIDES.forEach(function (k) {
      var info = r.cards[k];
      var cardObj = D.CARDS_BY_ID[info.cardId];
      var kira = info.kiraLevel || ((m.kind === 'cpu' && k === 'p2') ? 1 : getOwnedKira(info.cardId));
      var tBoost = (m.isTower && k === 'p1') ? (info.towerBoost || getTowerBoostForCard(m, info.cardId, info.uid)) : 0;
      var c = renderCardElement(info.cardId, { size: 'fill', kira: kira, towerBoost: tBoost, tilt: 'touch', syncDecode: true });
      c.classList.add('is-open'); m.ui.slots[k].textContent = ''; m.ui.slots[k].appendChild(c);
      m.ui.pow[k].dataset.v = 0;
      sfx('card_flip', { rarity: cardObj && cardObj.rarity, pan: k === 'p1' ? -0.3 : 0.3 });
      var pt = center(m.ui.slots[k]);
      var elem = (cardObj && cardObj.element) || 'light';
      pulseCardClass(c, 'is-land-slam', 520);
      cameraCue('summon', { x: pt.x, y: pt.y, elem: elem });
      vfx('playCardLand', pt.x, pt.y, elem, (cardObj && cardObj.rarity) || 'R');
    });
    await wait(m, 420);
  }

  async function resolve(m) {
    var r = m.game.resolveTurn();
    if (!r.ok) throw new Error(r.code);
    m.ui.screen.classList.add('is-fight');
    await reveal(m, r);
    var steps = r.steps, i;
    for (i = 0; i < steps.length; i++) {
      var s = steps[i], next = steps[i + 1];
      await playStep(m, r, s, !!next && next.type === s.type);
    }
    await wait(m, 380);
    m.ui.screen.classList.remove('is-fight');
    if (r.finished) await finish(m, r); else await nextTurn(m);
  }

  function classifySkillTag(skillId) {
    if (skillId === 'power_drain' || skillId === 'phantom_echo' || skillId === 'boss_abyss_drain') return 'purple';
    if (skillId === 'revenge_strike' || skillId === 'burst_charge' || skillId === 'boss_dark_flare') return 'red';
    if (skillId === 'tribe_bond' || skillId === 'element_shift' || skillId === 'boss_omega_bigbang') return 'gold';
    return '';
  }

  async function playStep(m, r, s, more) {
    var k = s.side, isSide = k === 'p1' || k === 'p2', slotC = isSide ? center(m.ui.slots[k]) : null;
    var gap = more ? 60 : 380;
    if (isSide && s.power && typeof s.power[k] === 'number' && s.delta) countTo(m, k, s.power[k]);
    if (s.target && (s.target === 'p1' || s.target === 'p2') && s.power && typeof s.power[s.target] === 'number') {
      countTo(m, s.target, s.power[s.target]);
    }
    switch (s.type) {
      case 'fusion': await fusionCine(m, s); return;
      case 'boss_descent': {
        m.bossSummons++;
        var bCard = D.CARDS_BY_ID[s.cardId] || (isSide && D.CARDS_BY_ID[r.cards[k].cardId]);
        var bElem = s.element || (bCard && bCard.element) || 'dark';
        var bName = (bCard && bCard.name) || 'BOSS';
        var bCry = s.bossCry || (bCard && bCard.boss_cry) || '';
        var bImg = bCard ? getCardImgSrc(bCard) : '';
        var bdPt = slotC || center(m.ui.mid);
        if (m.kind !== 'coop') m.ui.screen.classList.add('is-boss-descent-bg');
        if (isSide) tag(m, k, '👑 ボスこうりん！', 'boss');
        setCinemaDrama(m, 'boss');
        cameraCue('boss_descent', { x: bdPt.x, y: bdPt.y, elem: bElem });
        sfx('boss_summon', { element: bElem });
        // ボス降臨へ顔アートと再生速度倍率を必ず渡す（N-7連携・はやい設定対応）
        vfx('playBossCardSummon',
          bName,
          bCry,
          bElem,
          { x: slotC ? slotC.x : undefined, y: slotC ? slotC.y : undefined, image: bImg, speedScale: battleSpeedScale() }
        );
        var bMirror = showFaceMirrorCutin(m, '👑 ボス こうりん!!', bName, 'is-boss', 2000);
        triggerLiveMission(m, 'boss_summon');
        try {
          await cine(m, 'boss_descent_' + (s.cardId || ''), 2000);
        } finally {
          if (bMirror && bMirror.isConnected) bMirror.remove();
          if (m.ui && m.ui.screen) m.ui.screen.classList.remove('is-boss-descent-bg');
          stopCinematicVfx();
          cameraCue('reset');
          setCinemaDrama(m, false);
        }
        return;
      }
      case 'boss_clash': {
        m.bossClashes++;
        sfx('boss_clash');
        if (!isCalmMode()) {
          SIDES.forEach(function (sk) {
            var cardEl = m.ui.slots[sk] && m.ui.slots[sk].querySelector('.bx-card');
            if (cardEl) pulseCardClass(cardEl, 'is-clash-lunge', speedMs(720));
          });
        }
        cameraCue('boss_clash', { vertical: m.layout === 'face' });
        vfx('playBossClash', r.cards.p1.element, r.cards.p2.element, { vertical: m.layout === 'face', speedScale: battleSpeedScale() });
        var bcMirror = showFaceMirrorCutin(m, '💥 ボス・クラッシュ!!', '', 'is-boss', 1050);
        triggerLiveMission(m, 'boss_clash');
        try {
          await cine(m, 'boss_clash', 1050);
        } finally {
          if (bcMirror && bcMirror.isConnected) bcMirror.remove();
          stopCinematicVfx();
          cameraCue('reset');
          setCinemaDrama(m, false);
        }
        return;
      }
      case 'base_power':
        if (isSide && s.power && typeof s.power[k] === 'number') countTo(m, k, s.power[k]);
        await wait(m, more ? 0 : 320);
        return;
      case 'kira_bonus':
        if (isSide && s.delta) {
          tag(m, k, '✨キラ +' + s.delta, 'gold');
          sfx('kira_up', { level: s.kiraLevel || 2, volume: 0.55 });
        }
        await wait(m, more ? 40 : 200);
        return;
      case 'tower_boost':
        if (isSide && s.delta) {
          tag(m, k, '🗼きょうか +' + s.delta, 'gold');
          sfx('kira_up', { level: 2, volume: 0.45 });
        }
        await wait(m, more ? 40 : 200);
        return;
      case 'enemy_power_bonus':
        if (isSide && s.delta) {
          tag(m, k, (s.handicap ? '🦸 おたすけ +' : '⚡ ほせい ') + (s.delta > 0 && !s.handicap ? '+' : '') + s.delta, s.handicap ? 'gold' : '');
        }
        await wait(m, more ? 40 : 200);
        return;
      case 'relic':
      case 'relic_effect':
      case 'relic_trigger':
      case 'tower_relic':
        if (isSide) {
          var rLabel = (s.emoji || '🔮') + ' ' + (s.label || s.text || s.name || 'おまもり');
          tag(m, k, rLabel.replace(/！$/, ''), 'gold');
        }
        sfx('select');
        vfx('playRelicTrigger', s.label || s.text || s.name || 'おまもり はつどう！', s.color || '#ffd21f');
        await wait(m, more ? 100 : 320);
        return;
      case 'rule_bonus': tag(m, k, 'ルール +' + s.delta); sfx('tap'); await wait(m, gap); return;
      case 'evolution':
        m.evolutions++;
        var evoTitle = s.perfect ? 'パーフェクトしんか!!' : 'ちょうしんか!!';
        tag(m, k, (s.perfect ? '🌟パーフェクト +' : 'ちょうしんか +') + s.delta, 'gold'); sfx('burst');
        m.ui.slots[k].classList.add('is-evo');
        vfx('playCutInBurst', evoTitle, D.CARDS_BY_ID[s.to].name, D.CARDS_BY_ID[s.to].element);
        var evoMirror = showFaceMirrorCutin(m, evoTitle, D.CARDS_BY_ID[s.to].name, '', 1400);
        triggerLiveMission(m, 'evolve');
        await cine(m, 'evo', 1400);
        if (evoMirror && evoMirror.isConnected) evoMirror.remove();
        m.ui.slots[k].classList.remove('is-evo'); return;
      case 'burst':
        m.usedBurst = true;
        tag(m, k, '💥 バースト +' + s.delta, 'red'); sfx('burst');
        vfx('playCutInBurst', 'バースト ちょうパワー!!', 'パワー +' + s.delta, 'fire');
        var burstMirror = showFaceMirrorCutin(m, 'バースト ちょうパワー!!', 'パワー +' + s.delta, '', 1350);
        triggerLiveMission(m, 'burst');
        await cine(m, 'burst', 1350);
        if (burstMirror && burstMirror.isConnected) burstMirror.remove();
        return;
      case 'overdrive': {
        m.usedBurst = true; m.usedOverdrive = true; m.overdrives++;
        var odElem = (isSide && r.cards[k].element) || 'light';
        var odPt = slotC || center(m.ui.mid);
        tag(m, k, '🌈 ちょうひっさつ +' + s.delta, 'od');
        setCinemaDrama(m, 'od');
        sfx('od_charge', { element: odElem });
        sfx('overdrive_activate');
        cameraCue('overdrive', { x: odPt.x, y: odPt.y, elem: odElem });
        // 「OD」を「ちょうひっさつ」に統一し、+700二重表示を1つに整理（N-24・はやい設定対応）
        vfx('playOverdriveBurst', '⚡ ちょうひっさつ!!', 'バリアかんつう！', odElem, { powerText: 'パワー +' + s.delta, speedScale: battleSpeedScale() });
        var odMirror = showFaceMirrorCutin(m, '⚡ ちょうひっさつ!!', 'パワー +' + s.delta + '・バリアかんつう！', 'is-od', 1400);
        triggerLiveMission(m, 'overdrive');
        try {
          await cine(m, 'overdrive', 1400);
        } finally {
          if (odMirror && odMirror.isConnected) odMirror.remove();
          stopCinematicVfx();
          cameraCue('reset');
          setCinemaDrama(m, false);
        }
        return;
      }
      case 'double_overdrive': {
        m.usedBurst = true; m.usedOverdrive = true; m.overdrives++;
        var dodPt = center(m.ui.mid);
        m.ui.bridge.className = 'bx-bridge is-on is-od';
        m.ui.sum.textContent = '+' + s.delta;
        setCinemaDrama(m, 'od');
        sfx('od_charge', { element: 'light' });
        sfx('overdrive_activate');
        cameraCue('overdrive', { x: dodPt.x, y: dodPt.y, elem: 'light' });
        vfx('playOverdriveBurst', 'ダブル・ちょうひっさつ!!', 'ギミックふんさい！', 'light', { powerText: 'チーム +' + s.delta, speedScale: battleSpeedScale() });
        triggerLiveMission(m, 'overdrive');
        try {
          await cine(m, 'double_overdrive', 1450);
        } finally {
          stopCinematicVfx();
          cameraCue('reset');
          setCinemaDrama(m, false);
        }
        return;
      }
      case 'element_advantage':
      case 'boss_weakness': {
        var advLbl = (s.type === 'boss_weakness' ? 'じゃくてん! +' : 'ばつぐん! +') + s.delta;
        tag(m, k, advLbl, s.element === 'dark' ? 'purple' : 'red');
        elemSfx(s.element);
        if (slotC) {
          cameraCue('critical', { x: slotC.x, y: slotC.y, elem: s.element });
          vfx('playCriticalSlash', slotC.x, slotC.y, s.element, advLbl);
        }
        await wait(m, more ? 180 : 520);
        return;
      }
      case 'giant_killing': {
        m.giantKillings++;
        var gkElem = s.element || (isSide && r.cards[k].element) || 'light';
        var gkLbl = 'ジャイアント・キリング! +' + s.delta;
        tag(m, k, '💥 ボスキラー +' + s.delta, 'red');
        playHitAudio({ tier: 'weak', combo: 2, hitStopMs: 70, element: gkElem });
        if (slotC) {
          cameraCue('critical', { x: slotC.x, y: slotC.y, elem: gkElem });
          vfx('playCriticalSlash', slotC.x, slotC.y, gkElem, gkLbl);
        }
        triggerLiveMission(m, 'giant_killing');
        await wait(m, more ? 180 : 560);
        return;
      }
      case 'boss_mirror': {
        if (isSide) tag(m, k, '👑 ほんもののおうじゃ +' + s.delta, 'boss');
        sfx('light', { volume: 0.9 });
        if (slotC) vfx('playDamagePopup', slotC.x, slotC.y, '+' + s.delta, 'gold', true);
        await banner(m, '👑 ミラー・ボスきょうめい!!', s.text || 'おれこそが ほんものの おうじゃだ！！', 920, 'is-boss', true);
        return;
      }
      case 'element_nullified': tag(m, k, 'ふりを けした！', 'gold'); sfx('shield'); await wait(m, gap); return;
      case 'power_drain':
      case 'enemy_debuff': {
        var opp = s.target || (isSide ? (k === 'p1' ? 'p2' : 'p1') : null);
        var dd = typeof s.delta === 'number' ? s.delta : (typeof s.powerDelta === 'number' ? s.powerDelta : -200);
        if (s.immune) {
          if (isSide) tag(m, k, 'きかなかった！', '');
          sfx('ui_cancel');
        } else if (m.kind === 'coop') {
          if (isSide) tag(m, k, '🌀ボス よわくなった ' + dd, 'purple');
          var bc = m.ui.boss ? center(m.ui.boss) : center(m.ui.mid);
          vfx('playDamagePopup', bc.x, bc.y, String(dd), 'dark', false);
          elemSfx('dark', { volume: 0.85 });
        } else if (opp === 'p1' || opp === 'p2') {
          if (s.power && typeof s.power[opp] === 'number') countTo(m, opp, s.power[opp]);
          tag(m, opp, '🌀パワー ' + dd, 'purple');
          var oc = center(m.ui.slots[opp]);
          vfx('playDamagePopup', oc.x, oc.y, String(dd), 'dark', false);
          elemSfx('dark', { volume: 0.85 });
        }
        await wait(m, more ? 150 : 420);
        return;
      }
      case 'tribe_bond':
      case 'element_shift':
      case 'burst_charge':
      case 'revenge_strike':
      case 'phantom_echo':
      case 'skill_open': {
        var sid = s.skillId || s.skill || s.type;
        var tCls = classifySkillTag(sid);
        var txt = (s.text || s.label || 'スキル はつどう').replace(/！$/, '');
        if (isSide) tag(m, k, txt, tCls);
        if (sid === 'power_drain' || sid === 'boss_abyss_drain') {
          elemSfx('dark', { volume: 0.8 });
        } else if (sid === 'element_shift' || sid === 'boss_omega_bigbang') {
          sfx('shield', { volume: 0.75 });
        } else if (sid === 'burst_charge' || sid === 'revenge_strike' || sid === 'boss_dark_flare') {
          sfx('burst_toggle', { volume: 0.85 });
        } else if (sid === 'phantom_echo') {
          sfx('light', { volume: 0.7 });
        } else {
          sfx('select');
        }
        await wait(m, more ? 150 : 400);
        return;
      }
      case 'counter':
        tag(m, k, 'カウンター +' + s.delta, 'red'); sfx('thunder');
        vfx('playCutInBurst', 'ぎゃくてん!!', 'カウンター +' + s.delta, 'thunder');
        var cntMirror = showFaceMirrorCutin(m, 'ぎゃくてん!!', 'カウンター +' + s.delta, '', 1400);
        await cine(m, 'counter', 1400);
        if (cntMirror && cntMirror.isConnected) cntMirror.remove();
        return;
      case 'double_cross': {
        var pType = s.pairType || 'element';
        m.ui.bridge.className = 'bx-bridge is-on' + (pType === 'double_boss' ? ' is-boss' : pType === 'perfect_tag' ? ' is-od' : '');
        m.ui.sum.textContent = '+' + s.delta;
        var a = center(m.ui.slots.p1), b = center(m.ui.slots.p2);
        sfx('light'); vfx('playAttributeBeam', pType === 'double_boss' ? 'dark' : 'light', a.x, a.y, b.x, b.y);
        await wait(m, 260);
        if (pType === 'double_boss') {
          vfx('playCutInBurst', '👑 ダブル・ボス・リンク!!', '+' + s.delta, 'boss');
          sfx('boss_clash');
        } else if (pType === 'perfect_tag') {
          vfx('playCutInBurst', '🌈 パーフェクト・タッグ!!', '+' + s.delta, 'cross');
          sfx('fusion');
        } else {
          vfx('playCutInBurst', '⚡ ダブル・クロスアタック!!', '+' + s.delta, 'cross');
          sfx('fusion');
        }
        await cine(m, 'pair_' + pType, 1400);
        return;
      }
      case 'energy_jam': {
        if (isMatchEnded(m, r)) return;
        var jPt = slotC || (m.ui.boss ? center(m.ui.boss) : center(m.ui.mid));
        if (isSide) tag(m, k, '⚡ たまを へらされた', 'purple');
        sfx('thunder', { volume: 0.8 });
        vfx('playDamagePopup', jPt.x, jPt.y, s.powerDelta ? String(s.powerDelta) : '🔵-1', 'thunder', false);
        await banner(m, '⚡ でんじジャミング！', s.text || 'あいての つぎの たまを へらした！', 720, 'is-small', true);
        return;
      }
      case 'damage_reduce': {
        if (isMatchEnded(m, r)) return;
        if (isSide) tag(m, k, '🥷 ダメージ -' + (s.reduced || 1), 'gold');
        sfx('shield', { volume: 0.85 });
        await banner(m, '🥷 ダメージを へらした！', s.text || '', 680, 'is-shield is-small', true);
        return;
      }
      case 'boss_gimmick': {
        var gKey = s.gimmick || s.special || '';
        var gIco = GIMMICK_ICON[gKey] || '💥';
        var gTitle = (s.name || s.gimmickName || s.title || 'ボスの とくしゅワザ！');
        if (gTitle.indexOf(gIco) < 0) gTitle = gIco + ' ' + gTitle;
        var gSub = s.text || s.message || s.detail || '';
        var goodCounter = !!(s.nullified || s.countered || s.broken || s.bonusTriggered || s.crushed || s.pushedBack || s.pairBroken || s.shattered);
        if (s.power) {
          SIDES.forEach(function (sk) {
            if (typeof s.power[sk] === 'number') countTo(m, sk, s.power[sk]);
          });
        }
        sfx('boss_gimmick');
        if (goodCounter) {
          sfx('light', { delay: 0.12 });
          await banner(m, gTitle, gSub || 'うまく たいさくした！！', 950, 'is-shield', true);
        } else {
          vfx('triggerShake', 0.55);
          await banner(m, gTitle, gSub, 1000, 'is-boss is-gimmick', true);
        }
        return;
      }
      case 'clash': if (m.kind === 'coop') await coopClash(m, r, s); else await clash(m, r, k); return;
      case 'draw_clash':
        await lunge(m, 'both');
        var c = center(m.ui.mid);
        playHitAudio({ tier: 'normal', combo: 1, hitStopMs: 65, element: 'light' });
        cameraCue('clash', { x: c.x, y: c.y, elem: 'light', vertical: m.layout === 'face' });
        vfx('playClash', c.x, c.y, 'light', 1);
        vfx('triggerHitStop', 65);
        await banner(m, 'ドロー・クラッシュ！', 'ごかく！', 800, '', true); return;
      case 'barrier_break':
        sfx('shield');
        playHitAudio({ tier: 'critical', combo: 1, hitStopMs: 85, element: 'light' });
        vfx('triggerHitStop', 85);
        await banner(m, s.overdrive ? '🌈 オーバーブレイク！' : 'バリアを こわした！', null, 650, 'is-small', true); return;
      case 'barrier_block':
        sfx('shield');
        (s.sides || [k]).forEach(function (x) { if (m.ui.slots[x]) m.ui.slots[x].classList.add('is-shield'); });
        await banner(m, 'バリアで ふせいだ！', null, 850, 'is-shield', true);
        (s.sides || [k]).forEach(function (x) { if (m.ui.slots[x]) m.ui.slots[x].classList.remove('is-shield'); }); return;
      case 'damage': {
        var targetNode = m.kind === 'coop' ? m.ui.teamLife : (m.ui.zones[k] && m.ui.zones[k].life);
        var at = targetNode ? center(targetNode) : center(m.ui.screen);
        var dmgPop = popupPosInward(m, at, -22, targetNode);
        setLife(m, k, s.after);
        var dmgStop = s.amount >= 2 ? 95 : 70;
        var winSide = k === 'p1' ? 'p2' : 'p1';
        var isFinalFinish = s.after === 0 && isMatchEnded(m, r);
        if (isFinalFinish) {
          var finH = global.innerHeight || 720;
          dmgPop.y = at.y <= finH * 0.5 ? Math.round(finH * 0.22) : Math.round(finH * 0.78);
        }
        var isOdFinish = m.kind !== 'coop' && isFinalFinish && r.flags && r.flags[winSide] && r.flags[winSide].overdrive;
        if (isOdFinish) {
          sfx('overdrive_finish');
        } else {
          playHitAudio({ tier: s.amount >= 2 ? 'critical' : 'normal', combo: s.amount, hitStopMs: dmgStop, element: 'fire' });
        }
        vibrate(s.amount >= 2 ? [30, 30, 50] : 36);
        vfx('playDamagePopup', dmgPop.x, dmgPop.y, '-' + s.amount, '#ff3414', s.amount > 1);
        vfx('triggerHitStop', dmgStop);
        vfx('triggerShake', s.amount >= 2 ? 0.55 : 0.35);
        if (isFinalFinish) {
          var finPt = center(m.ui.mid || m.ui.screen);
          var winCard = m.kind !== 'coop' && r.cards && r.cards[winSide];
          var finElem = m.kind === 'coop' ? 'dark' : ((winCard && winCard.element) || 'fire');
          var finIsBoss = m.kind === 'coop'
            || !!(winCard && isBossCardObj(D.CARDS_BY_ID[winCard.cardId]))
            || !!(m.isTower && m.towerInfo && m.towerInfo.isBoss);
          var finLabel = m.kind === 'coop'
            ? 'ちからつきた…'
            : (m.isTower
              ? (winSide === 'p1' ? (((m.towerInfo && m.towerInfo.floor) || 1) + 'F クリア！！') : 'まけちゃった…')
              : (nameOf(m, winSide) + 'の かち！'));
          await triggerFinishCinematic(m, {
            x: finPt.x,
            y: finPt.y,
            elem: finElem,
            winnerText: finLabel,
            isBoss: finIsBoss
          });
          return;
        }
        await wait(m, 650); return;
      }
      case 'absorb': {
        var healNode = m.kind === 'coop' ? m.ui.teamLife : (m.ui.zones[k] && m.ui.zones[k].life);
        var h = healNode ? center(healNode) : center(m.ui.screen);
        var healPop = popupPosInward(m, h, 26, healNode);
        setLife(m, k, s.after); sfx('heal'); vfx('playDamagePopup', healPop.x, healPop.y, '+' + s.amount, 'wind', false);
        await wait(m, 520); return;
      }
      case 'boss_barrier': sfx('shield'); await banner(m, 'ボスの バリア！', 'ダメージ はんぶん', 720, 'is-shield', true); return;
      case 'boss_barrier_break':
        sfx('shield');
        playHitAudio({ tier: 'critical', combo: 1, hitStopMs: 85, element: 'light' });
        vfx('triggerHitStop', 85);
        await banner(m, 'ボスの バリアを こわした！', null, 720, '', true); return;
      case 'boss_damage': await bossHit(m, r, s); return;
      case 'boss_enrage':
        sfx('boss_roar'); vfx('triggerShake', 0.8); m.ui.boss.classList.add('is-angry');
        await banner(m, 'ボスが おこった！！', 'パワー +' + s.powerBonus, 1100, 'is-boss', true); return;
      case 'pinch':
        if (isMatchEnded(m, r)) return;
        sfx('burst_toggle', { pitch: 0.82, volume: 0.75 });
        await banner(m, 'ピンチは チャンス！', 'ゲージ アップ！', 720, 'is-small', true); return;
      case 'burst_gauge':
        if (isMatchEnded(m, r)) return;
        if (s.overdriveReady && isSide) {
          sfx('burst_toggle', { pitch: 1.25 });
          await banner(m, '🌈 ちょうひっさつ まんたん！！', nameOf(m, k), 700, 'is-small', true);
        } else if (s.ready && isSide && (s.before || 0) < 100) {
          sfx('burst_toggle', { volume: 0.8 });
          await banner(m, '💥 バースト まんたん！！', nameOf(m, k), 650, 'is-small', true);
        }
        return;
      case 'sudden_death':
        if (isMatchEnded(m, r)) return;
        sfx('boss_roar'); await banner(m, 'サドンデス！', 'つぎに かった ほうが かち！', 1150, '', true); return;
      default: return;
    }
  }
  function popupPosInward(m, pt, dx, node) {
    var sw = global.innerWidth || 1024;
    var sh = global.innerHeight || 720;
    var midY = (m && m.ui && m.ui.screen) ? center(m.ui.screen).y : (sh / 2);
    var rect = (node && node.getBoundingClientRect) ? node.getBoundingClientRect() : null;
    var padY = Math.max(64, Math.round(sh * 0.16));
    var y = pt.y <= midY
      ? ((rect && rect.bottom ? rect.bottom : pt.y) + padY)
      : ((rect && rect.top ? rect.top : pt.y) - padY);
    var x = pt.x + (dx || 0);
    if (rect && rect.left < sw * 0.32 && pt.y <= midY) {
      var baseX = Math.max(rect.right + Math.max(48, Math.round(sw * 0.06)), Math.round(sw * 0.28));
      x = (dx || 0) > 0 ? (baseX + Math.max(120, Math.round(sw * 0.16))) : baseX;
    } else if (dx) {
      var spread = Math.max(58, Math.round(sw * 0.065));
      x = pt.x + (dx > 0 ? spread : -spread);
    }
    return { x: x, y: Math.max(Math.round(sh * 0.24), Math.min(Math.round(sh * 0.78), y)) };
  }
  function nameOf(m, k) { return m.kind === 'cpu' && k === 'p2' ? m.game.getState().players.p2.name : PLAYER_LABEL[k]; }

  async function lunge(m, who, hitDelayMs) {
    var list = who === 'both' ? ['p1', 'p2'] : [who];
    var hitDelay = hitDelayMs || 320;
    if (isCalmMode()) {
      var calmDur = speedMs(340);
      list.forEach(function (k) {
        var n = m.ui.slots[k];
        if (!n) return;
        n.classList.add('is-front');
        n.animate([
          { opacity: 1 },
          { opacity: 0.72, offset: 0.45 },
          { opacity: 1 }
        ], { duration: calmDur, easing: 'ease-out' }).onfinish = function () { n.classList.remove('is-front'); };
      });
      await wait(m, Math.min(200, hitDelay));
      return;
    }
    var a = center(m.ui.slots.p1), b = center(m.ui.slots.p2);
    var dur = speedMs(Math.max(520, hitDelay * 2));
    var d = who === 'both' ? 0.32 : 0.62;
    list.forEach(function (k) {
      var n = m.ui.slots[k];
      if (!n) return;
      // 自分スロットから敵スロットへ向かう実ベクトルを算出し、たいめんP2(180°回転)のみローカル反転
      var vx = k === 'p1' ? (b.x - a.x) : (a.x - b.x);
      var vy = k === 'p1' ? (b.y - a.y) : (a.y - b.y);
      var f = m.layout === 'face' && k === 'p2' ? -1 : 1;
      var tx = vx * f, ty = vy * f;
      n.classList.add('is-front');
      n.animate([
        { transform: 'translate3d(0,0,0)' },
        { transform: 'translate3d(0,0,0) scale(1.06,.92)', offset: 0.24, easing: 'ease-in' },
        { transform: 'translate3d(' + (tx * d) + 'px,' + (ty * d) + 'px,0) scale(.92,1.14)', offset: 0.50 },
        { transform: 'translate3d(' + (tx * d) + 'px,' + (ty * d) + 'px,0) scale(1.06)', offset: 0.68, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'translate3d(0,0,0)' }
      ], { duration: dur }).onfinish = function () { n.classList.remove('is-front'); };
    });
    await wait(m, Math.round(dur * 0.50), true);
  }
  function knock(node, dx, dy) {
    if (!node) return;
    if (isCalmMode()) {
      node.animate([
        { opacity: 0.55 },
        { opacity: 0.85, offset: 0.45 },
        { opacity: 1 }
      ], { duration: speedMs(340), easing: 'ease-out' });
      return;
    }
    node.animate([
      { transform: 'translate3d(0,0,0)', opacity: 0.62 },
      { transform: 'translate3d(' + dx + 'px,' + (dy - 18) + 'px,0) rotate(' + (dx >= 0 ? 12 : -12) + 'deg) scale(.92)', opacity: 0.82, offset: 0.28 },
      { transform: 'translate3d(0,0,0)', opacity: 1 }
    ], { duration: speedMs(520), easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
  async function clash(m, r, w) {
    var l = w === 'p1' ? 'p2' : 'p1', card = r.cards[w], a = center(m.ui.slots[w]), b = center(m.ui.slots[l]);
    var fl = r.flags[w] || {};
    var isOd = !!fl.overdrive;
    var big = fl.fusion || fl.burst || fl.counter || fl.boss || isOd;
    var power = big ? 3 : (fl.elementAdvantage || fl.evolved || fl.giantKilling) ? 2 : 1;
    var hitTier = isOd ? 'overdrive' : big ? 'critical' : power === 2 ? 'weak' : 'normal';
    var hitStopMs = isOd ? 105 : power === 3 ? 90 : power === 2 ? 75 : 60;
    var combo = fl.doubleStrike ? 2 : 1;

    var hitAt = (global.GameVFX && global.GameVFX.TIMING && global.GameVFX.TIMING.beamHit) || 260;
    if (big || power >= 2) sfx('camera_whoosh', { pitch: isOd ? 1.18 : 1.0 });
    cameraCue('attack', { x: a.x, y: a.y, elem: card.element, vertical: m.layout === 'face' });
    elemSfx(card.element);
    vfx('playAttributeBeam', card.element, a.x, a.y, b.x, b.y);
    await lunge(m, w, hitAt);

    cameraCue('clash', { x: b.x, y: b.y, elem: card.element, vertical: m.layout === 'face' });
    vfx('playClash', b.x, b.y, card.element, power);
    vfx('triggerHitStop', hitStopMs);
    playHitAudio({ tier: hitTier, combo: combo, hitStopMs: hitStopMs, element: card.element });
    vibrate(power === 3 ? [25, 30, 50] : 28);

    m.ui.slots[l].classList.add('is-lose', 'is-cracked');
    var f = m.layout === 'face' && l === 'p2' ? -1 : 1;
    knock(m.ui.slots[l], (b.x - a.x) * 0.24 * f, (b.y - a.y) * 0.24 * f);
    await wait(m, 560);
    m.ui.slots[l].classList.remove('is-lose', 'is-cracked');
  }
  async function coopClash(m, r, s) {
    m.ui.sum.textContent = '= ' + s.total + '！';
    sfx('select'); await wait(m, 440);
    var b = center(m.ui.boss);
    if (!r.pushedBack) {
      sfx('boss_roar'); await banner(m, 'おしきられた！', s.total + ' ＜ ' + s.requiredPower, 680, 'is-boss', true);
    } else await banner(m, 'おしかえした！！', s.total + ' ≧ ' + s.requiredPower, 620, '', true);
    if (r.pushedBack) sfx('camera_whoosh', { pitch: 1.05 });
    cameraCue('attack', { x: b.x, y: b.y, elem: (r.cards.p1 && r.cards.p1.element) || 'light', vertical: false });
    SIDES.forEach(function (k) {
      if (!isCalmMode()) {
        var cardEl = m.ui.slots[k] && m.ui.slots[k].querySelector('.bx-card');
        if (cardEl) pulseCardClass(cardEl, 'is-clash-lunge', speedMs(640));
      }
      var a = center(m.ui.slots[k]); elemSfx(r.cards[k].element);
      vfx('playAttributeBeam', r.cards[k].element, a.x, a.y, b.x, b.y);
    });
    await wait(m, (global.GameVFX && global.GameVFX.TIMING && global.GameVFX.TIMING.beamHit) || 260);
  }
  async function bossHit(m, r, s) {
    var b = center(m.ui.boss), ui = m.ui, st = m.game.getState().boss, big = s.amount >= 2500;
    var isOd = !!(r.doubleOverdrive || (r.flags && ((r.flags.p1 && r.flags.p1.overdrive) || (r.flags.p2 && r.flags.p2.overdrive))));
    var hitStopMs = s.after === 0 ? 105 : (isOd || big) ? 90 : 75;
    var tier = s.after === 0 || isOd ? 'overdrive' : big ? 'critical' : 'weak';
    var hitElem = (r.cards && r.cards.p1 && r.cards.p1.element) || 'light';

    if (big || isOd || s.after === 0) sfx('camera_whoosh', { pitch: 0.92 });
    cameraCue('clash', { x: b.x, y: b.y, elem: hitElem, vertical: false });
    vfx('playClash', b.x, b.y, 'light', big || s.after === 0 ? 3 : 2);
    vfx('triggerHitStop', hitStopMs);
    if (s.after === 0 && isOd) {
      sfx('overdrive_finish');
    } else {
      playHitAudio({ tier: tier, combo: r.pairType ? 2 : 1, hitStopMs: hitStopMs, element: 'light' });
    }
    vibrate(s.after === 0 ? [30, 40, 70] : 40);
    var bPop = popupPosInward(m, b, -22);
    if (s.after === 0) {
      bPop.y = Math.round((global.innerHeight || 720) * 0.22);
    }
    vfx('playDamagePopup', bPop.x, bPop.y, s.amount, 'fire', true);
    ui.bossImg.classList.remove('is-hit'); void ui.bossImg.offsetWidth; ui.bossImg.classList.add('is-hit');
    ui.hpFill.style.transform = 'scaleX(' + s.after / st.maxHp + ')';
    ui.hpText.textContent = 'HP ' + s.after + ' / ' + st.maxHp;
    await wait(m, 360);
    ui.hpLag.style.transform = 'scaleX(' + s.after / st.maxHp + ')';
    await wait(m, 420);
    if (s.after === 0 && isMatchEnded(m, r)) {
      var finPt = center(m.ui.mid || m.ui.screen);
      // 撃破フィニッシュ・シネマティック＋3連大爆発（決着文字はVFX側へ一本化）
      await triggerFinishCinematic(m, {
        x: finPt.x,
        y: finPt.y,
        elem: hitElem,
        winnerText: 'ボス げきは！！',
        isBoss: true
      }, 0);
      sfx('boss_clear'); ui.boss.classList.add('is-dead');
      vfx('feedback', 4, b.x, b.y, { attr: 'fire', flash: 0.75 });
      await wait(m, 260, true);
      vfx('feedback', 3, b.x - 90, b.y - 30, { attr: 'light', flash: 0 });
      await wait(m, 260, true);
      vfx('feedback', 4, b.x + 80, b.y - 20, { attr: 'gold', flash: 0 });
      await wait(m, 480, true);
    }
  }

  // ---------------------------------------------------------------- ボスカード1タップ組込ヘルパ（保存確定コールバック方式：N-3）
  function quickAddBossToDeck(bossCardId, side, onCommitted) {
    var k = side === 'p2' ? 'p2' : 'p1';
    var slotIdx = setup.decks[k] || 0;
    var deck = Save.getDeck(k, slotIdx);
    var cards = deck.cards.slice();
    if (cards.indexOf(bossCardId) >= 0) {
      toast('👑 もう ' + (k === 'p1' ? 'P1' : 'P2') + 'の デッキに はいっているよ！');
      if (typeof onCommitted === 'function') onCommitted({ ok: true, already: true });
      return { ok: true, already: true };
    }
    var bossIdsInDeck = cards.filter(function (id) { return isBossCardObj(D.CARDS_BY_ID[id]); });
    if (bossIdsInDeck.length >= (D.RULES_V3 && D.RULES_V3.BOSS_CARD_DECK_LIMIT || 2)) {
      // すでにボス2枚 → どれと入れ替えるか2択モーダル（保存確定時のみ onCommitted を呼ぶ）
      var swapBody = el('div', 'bx-swap-body');
      swapBody.appendChild(el('p', '', (k === 'p1' ? '🔵 P1' : '🟠 P2') + 'の ボスは 2まい まで だよ！ どちらと いれかえる？'));
      var row = el('div', 'bx-swap-row');
      var dlg;
      bossIdsInDeck.forEach(function (oldId) {
        var oldC = D.CARDS_BY_ID[oldId];
        row.appendChild(button('is-sub bx-swap-btn', [
          renderCardElement(oldC, { size: 'sm', kira: getOwnedKira(oldId) }),
          el('b', '', oldC.name)
        ], function () {
          var nextCards = cards.map(function (id) { return id === oldId ? bossCardId : id; });
          var r = Save.saveDeck(k, slotIdx, deck.name, nextCards);
          if (r && r.ok) {
            sfx('kira_up', { level: 4 });
            toast('👑 ' + D.CARDS_BY_ID[bossCardId].name + ' を ' + (k === 'p1' ? 'P1' : 'P2') + 'の デッキに いれたよ！');
            dlg.close();
            if (typeof onCommitted === 'function') onCommitted({ ok: true, swapped: true });
          } else {
            sfx('ui_cancel');
            toast((r && r.message) || 'いれかえ できなかったよ');
            dlg.close();
          }
        }));
      });
      swapBody.appendChild(row);
      dlg = openModal('いれかえる ボスを えらんでね', swapBody);
      return { ok: false, prompted: true };
    }

    // 通常の高コスト帯で一番パワーが低い札と自動入れ替え
    var replaceIdx = -1;
    var worstScore = Infinity;
    cards.forEach(function (id, idx) {
      var c = D.CARDS_BY_ID[id];
      if (!c || isBossCardObj(c)) return;
      var score = c.power + (c.cost <= 2 ? 1200 : 0);
      if (score < worstScore) { worstScore = score; replaceIdx = idx; }
    });
    if (replaceIdx < 0) replaceIdx = cards.length - 1;
    cards[replaceIdx] = bossCardId;
    var res = Save.saveDeck(k, slotIdx, deck.name, cards);
    if (res && res.ok) {
      sfx('kira_up', { level: 4 });
      toast('⚔️ ' + D.CARDS_BY_ID[bossCardId].name + ' を ' + (k === 'p1' ? 'P1' : 'P2') + 'デッキに いれたよ！');
      if (typeof onCommitted === 'function') onCommitted({ ok: true });
      return { ok: true };
    }
    sfx('ui_cancel');
    toast((res && res.message) || 'デッキに いれられなかったよ');
    return { ok: false };
  }

  // ---------------------------------------------------------------- ジュエル報酬・ハート回復・メタ連携
  function calcMatchJewelReward(m, res, won) {
    if (m.isTower) return { jewels: 0, ssrTickets: 0, normalTickets: 0, handicapLabel: '' };
    if (m.kind === 'coop') {
      if (!won) return { jewels: 100, ssrTickets: 0, normalTickets: 0, handicapLabel: '' };
      var boss = D.BOSSES_BY_ID[res.bossId];
      if (m.bossLevel === 'extreme') {
        var firstExtreme = !!(m.record && m.record.bossCardDrop && m.record.bossCardDrop.bossLevel === 'extreme' && m.record.bossCardDrop.isFirstForLevel);
        return { jewels: 700, ssrTickets: firstExtreme ? 1 : 0, normalTickets: firstExtreme ? 0 : 2, handicapLabel: '' };
      }
      if (m.bossLevel === 'hard') return { jewels: 450, ssrTickets: 0, normalTickets: 0, handicapLabel: '' };
      return { jewels: (boss && boss.reward && boss.reward.jewels) || 300, ssrTickets: 0, normalTickets: 0, handicapLabel: '' };
    }
    var hc = HANDICAP_PRESETS[m.handicapPreset] || HANDICAP_PRESETS.none;
    if (m.kind === 'cpu') {
      var j = 120;
      if (won) {
        j += 30;
        if (setup.styles.p1 === 'master') j += 30;
      }
      return { jewels: j, ssrTickets: 0, normalTickets: 0, handicapLabel: '' };
    }
    // versus：ハンデ有効時にマスター側（非ハンデ側）が勝利したらジュエル倍率ボーナス
    var vj = 120;
    if (setup.styles.p1 === 'master' || setup.styles.p2 === 'master') vj += 30;
    var hcLabel = '';
    if (hc.id !== 'none' && res.winner && res.winner !== m.handicapSide && hc.masterJewelMul > 1) {
      vj = Math.round(vj * hc.masterJewelMul);
      hcLabel = hc.masterLabel;
    }
    return { jewels: vj, ssrTickets: 0, normalTickets: 0, handicapLabel: hcLabel };
  }

  function applyPostMatchRewards(m, res, won, recordRes) {
    var bonus = calcMatchJewelReward(m, res, won);
    var st = Save.load();
    var heartRecovered = false;

    if (bonus.jewels > 0) {
      st.cross_jewels = (typeof st.cross_jewels === 'number' ? st.cross_jewels : 0) + bonus.jewels;
    }
    if (bonus.ssrTickets > 0 || bonus.normalTickets > 0) {
      if (!st.tickets || typeof st.tickets !== 'object') st.tickets = { normal: 0, ten: 0, ssr: 0, ur: 0 };
      st.tickets.ssr = (st.tickets.ssr || 0) + bonus.ssrTickets;
      st.tickets.normal = (st.tickets.normal || 0) + bonus.normalTickets;
    }
    // タワー戦など recordMatchResult を呼ばない経路のみハート回復
    if (m.isTower) {
      if (!st.lucky_shuffle || typeof st.lucky_shuffle !== 'object') {
        st.lucky_shuffle = { hearts: 5, max_hearts: 5 };
      }
      var maxHT = st.lucky_shuffle.max_hearts || 5;
      var curHT = typeof st.lucky_shuffle.hearts === 'number' ? st.lucky_shuffle.hearts : maxHT;
      if (curHT < maxHT) {
        st.lucky_shuffle.hearts = Math.min(maxHT, curHT + 1);
        heartRecovered = true;
      }
    } else {
      heartRecovered = !!(recordRes && typeof recordRes.heartsAfter === 'number');
    }
    Save.save(st);

    // メタ（ミッション・実績・称号）へ記録（バトル中にライブ報告済みの差分だけ渡して二重加算防止）
    var metaRes = null;
    if (BCB.Meta && typeof BCB.Meta.recordEvent === 'function') {
      metaRes = BCB.Meta.recordEvent('battle_end', {
        mode: m.isTower ? 'tower' : m.kind,
        winner: res.winner || 'draw',
        won: won,
        bossId: res.bossId || null,
        difficulty: m.kind === 'coop' ? m.bossLevel : (m.kind === 'cpu' ? m.cpuLevel : null),
        cpuLevel: m.kind === 'cpu' ? m.cpuLevel : null,
        hard: m.kind === 'coop' && (m.bossLevel === 'hard' || m.bossLevel === 'extreme'),
        fusions: m.fusions,
        evolutions: Math.max(0, m.evolutions - m.liveReported.evolve),
        usedBurst: m.usedBurst,
        burstWin: won && m.usedBurst,
        bossSummons: Math.max(0, m.bossSummons - m.liveReported.boss_summon),
        bossClashes: Math.max(0, m.bossClashes - m.liveReported.boss_clash),
        overdrives: Math.max(0, m.overdrives - m.liveReported.overdrive),
        giantKills: Math.max(0, m.giantKillings - m.liveReported.giant_kill)
      });
      if (metaRes && Array.isArray(metaRes.newlyCompletedMissions) && metaRes.newlyCompletedMissions.length) {
        showMissionPop(metaRes.newlyCompletedMissions);
      }
    }
    var stAfter = Save.load();
    var maxH = (stAfter.lucky_shuffle && stAfter.lucky_shuffle.max_hearts) || 5;
    var heartsNow = (stAfter.lucky_shuffle && typeof stAfter.lucky_shuffle.hearts === 'number') ? stAfter.lucky_shuffle.hearts : maxH;
    return {
      jewels: bonus.jewels,
      ssrTickets: bonus.ssrTickets,
      normalTickets: bonus.normalTickets,
      handicapLabel: bonus.handicapLabel,
      heartRecovered: heartRecovered && heartsNow <= maxH,
      heartsNow: heartsNow,
      maxHearts: maxH,
      unlockedTitles: (metaRes && metaRes.newlyUnlockedTitles) || []
    };
  }

  // ---------------------------------------------------------------- ボスカードゲット超豪華お祝いモーダル（N-1・N-3・N-9）
  function openBossDropCelebrationModal(drop, res, layout, kind, bonusInfo) {
    var bossCard = D.CARDS_BY_ID[drop.cardId];
    if (!bossCard) return false;
    var isNew = !!drop.isNew;
    var modalTitle = isNew ? '👹 ボスカード ゲット！！' : ('👑 ボス かくせい レベルアップ！！ ★Lv' + drop.newLevel);

    var cardEl = renderCardElement(bossCard, { size: 'lg', kira: drop.newLevel || 1, tilt: 'full', syncDecode: true });
    var cryEl = bossCard.boss_cry ? el('p', 'bx-bget-cry', '「' + bossCard.boss_cry + '」') : null;
    var subInfo = [];
    if (bonusInfo && bonusInfo.jewels > 0) subInfo.push(el('span', 'is-jewel', '💎 +' + bonusInfo.jewels));
    if (bonusInfo && bonusInfo.ssrTickets > 0) subInfo.push(el('span', 'is-ticket', '🌟 SSRチケ ×' + bonusInfo.ssrTickets));
    if (bonusInfo && bonusInfo.normalTickets > 0) subInfo.push(el('span', 'is-ticket', '🎟️ ガチャチケ ×' + bonusInfo.normalTickets));
    if (drop.shards > 0) subInfo.push(el('span', 'is-shard', '🔷 クロスのかけら +' + drop.shards));
    if (drop.extremeTitleId) {
      var tName = (BCB.Meta && BCB.Meta.getTitleName && BCB.Meta.getTitleName(drop.extremeTitleId)) || 'きわみしょうごう';
      subInfo.push(el('span', 'is-title', '👑 しんしょうごう「' + tName + '」'));
    }

    var used = false;
    var once = function (fn) { return function () { if (used) return; used = true; fn(); }; };

    // P1・P2の2ボタンを最初から並べ、実際に保存が確定したコールバック内でのみ更新（N-3）
    function makeDeckAddBtn(side, label) {
      var sideUpper = side === 'p1' ? 'P1' : 'P2';
      var curDeck = Save.getDeck(side, setup.decks[side] || 0);
      var alreadyIn = !!(curDeck && Array.isArray(curDeck.cards) && curDeck.cards.indexOf(bossCard.id) >= 0);
      var btn = button('is-sub bx-bget-deck is-' + side, alreadyIn ? ('✅ ' + sideUpper + ' に はいったよ！') : label, function () {
        quickAddBossToDeck(bossCard.id, side, function (resAdd) {
          if (resAdd && resAdd.ok) {
            btn.textContent = '✅ ' + sideUpper + ' に はいったよ！';
            btn.disabled = true;
          }
        });
      });
      if (alreadyIn) btn.disabled = true;
      return btn;
    }
    var deckBtnRow = el('div', 'bx-bget-deck-row', [
      makeDeckAddBtn('p1', '⚡ P1 デッキに いれる'),
      makeDeckAddBtn('p2', '⚡ P2 デッキに いれる')
    ]);

    var packs = (res.rewards || []).reduce(function (n, x) { return n + (x.packs ? x.packs.length : 0); }, 0);
    var btns = el('div', 'bx-bget-btns', [
      packs > 0
        ? button('is-main is-huge bx-pulse', '🎁 ごほうびパックを あける！', once(function () { leaveTo(function () { openPacks(res, layout, kind); }); }))
        : button('is-main is-huge', '🏠 ホームへ もどる', once(function () { leaveTo(showHome); })),
      button('is-sub bx-rematch-btn', '🔁 もういっかい！', once(function () {
        var saveRes = addPendingPacksFromRes(res, layout, kind);
        var hasProtected = !!(saveRes && (saveRes.added > 0 || (saveRes.alreadySaved && saveRes.entries && saveRes.entries.length > 0)));
        leaveTo(function () {
          startMatch(kind);
          if (saveRes && saveRes.full) toast('🎁 パックばこが いっぱいだよ！（50こ）さきに あけてね');
          else if (hasProtected) toast('🎁 パックは あとで あけられるよ！');
        });
      }))
    ]);

    var body = el('div', 'bx-boss-get-box', [
      el('div', 'bx-bget-card-stage', cardEl),
      el('b', 'bx-bget-name', bossCard.name + '（★Lv' + (drop.newLevel || 1) + '）'),
      cryEl,
      subInfo.length ? el('div', 'bx-res-rewards', subInfo) : null,
      deckBtnRow,
      btns
    ]);

    sfx('boss_first_get');
    bgm('pack');
    vfx('playBossGetCelebration', bossCard.name, bossCard.element, {
      isUpgrade: !isNew,
      quote: bossCard.boss_cry || '',
      image: getCardImgSrc(bossCard)
    });
    openModal(modalTitle, body, { noClose: true, cls: 'is-result is-boss-celebrate' });
    return true;
  }

  // ---------------------------------------------------------------- 結果 → ボスゲットお祝い / パック / リマッチ / タワー帰還
  async function finish(m, r) {
    m.finished = true;
    var res = r.result, st = m.game.getState();
    var coop = m.kind === 'coop';
    var won = coop ? res.winner === 'team' : m.kind === 'cpu' ? res.winner === 'p1' : true;
    if (global.GameAudio) global.GameAudio.setBgmIntensity(0);

    // ダメージステップを経ずに決着した場合（サドンデス・特殊決着等）のフィニッシュ・シネマティック保証
    var hasVfxFinish = !!(global.GameVFX && typeof global.GameVFX.playFinishCinematic === 'function');
    if (!m._finishCinematicPlayed) {
      var fcPt = center(m.ui.mid || m.ui.screen);
      var fcWinCard = (!coop && res.winner && r.cards && r.cards[res.winner]) || (r.cards && r.cards.p1);
      var fcElem = (fcWinCard && fcWinCard.element) || 'light';
      var fcIsBoss = coop || !!(m.isTower && m.towerInfo && m.towerInfo.isBoss) || !!(fcWinCard && isBossCardObj(D.CARDS_BY_ID[fcWinCard.cardId]));
      var fcLabel = m.isTower
        ? (res.winner === 'p1' ? (((m.towerInfo && m.towerInfo.floor) || 1) + 'F クリア！！') : 'まけちゃった…')
        : coop ? (won ? 'ボス げきは！！' : 'おしい！') : res.winner ? (nameOf(m, res.winner) + 'の かち！') : 'ひきわけ！';
      await triggerFinishCinematic(m, {
        x: fcPt.x,
        y: fcPt.y,
        elem: fcElem,
        winnerText: fcLabel,
        isBoss: fcIsBoss
      });
    }

    // クロスタワー戦の終了処理（決着文字はVFX側へ一本化し、VFX非対応時のみバナー表示）
    if (m.isTower) {
      var tInfo = m.towerInfo || {};
      var towerWon = res.winner === 'p1';
      if (!hasVfxFinish) {
        await banner(m, towerWon ? (tInfo.floor + 'F クリア！！') : 'まけちゃった…', towerWon ? 'つぎへ すすもう！' : 'タワーけっかへ', 1000, towerWon ? '' : 'is-boss', true);
      }
      stopCinematicVfx();
      setCinemaDrama(m, null);
      cameraCue('reset');
      if (!m.recorded) {
        m.recorded = true;
        applyPostMatchRewards(m, res, towerWon, null);
      }
      sfx(towerWon ? (tInfo.isBoss ? 'tower_clear' : 'win') : 'lose');
      bgm('pack'); // B-07: タワー戦後の報酬遷移で明示切替
      var c0 = center(m.ui.screen);
      if (towerWon) vfx('playClash', c0.x, c0.y, 'light', tInfo.isBoss ? 3 : 2);
      var payload = {
        ok: true,
        aborted: false,
        winner: res.winner || 'draw',
        won: towerWon,
        turns: res.turns || st.turn || 1,
        life: { p1: st.players.p1.life, p2: st.players.p2.life },
        fusionsUsed: m.fusions,
        evolutions: m.evolutions,
        usedBurst: m.usedBurst,
        floor: tInfo.floor || (m.towerRun && m.towerRun.floor) || 1,
        result: res,
        state: st
      };
      var cb = m.onTowerFinish;
      var runRef = m.towerRun;
      var tCards = el('div', 'bx-res-cards', [
        renderCardElement(r.cards.p1.cardId, { size: 'md', kira: getOwnedKira(r.cards.p1.cardId), tilt: 'touch' })
      ]);
      var tBody = el('div', 'bx-result', [
        el('p', 'bx-res-sub', towerWon ? ('🗼 ' + payload.floor + 'F とっぱ！ のこりライフ ❤️' + st.players.p1.life) : 'ちからつきた… おまもり・けっかを みよう！'),
        tCards,
        el('p', 'bx-res-info', 'ターン ' + payload.turns + '　❤️ ラッキーハート +1')
      ]);
      var tUsed = false;
      tBody.appendChild(button('is-main is-huge bx-pulse', towerWon ? '🎁 ごほうびを えらぶ！' : '🗼 けっかを みる', function () {
        if (tUsed) return; tUsed = true;
        leaveTo(function () {
          bgm('pack');
          if (typeof cb === 'function') cb(payload);
          else {
            var comp = (BCB.Tower && typeof BCB.Tower.completeFloorBattle === 'function') ? BCB.Tower.completeFloorBattle(runRef, payload) : null;
            openTower(comp);
          }
        });
      }));
      openModal(towerWon ? (payload.floor + 'F しょうり！') : 'タワー チャレンジ しゅうりょう', tBody, { noClose: true, cls: 'is-result' });
      return;
    }

    // 通常対戦 / CPU / 協力ボス戦（決着文字はVFX側の主役演出に一本化し、二重バナーを出さない）
    if (!hasVfxFinish) {
      await banner(m, coop ? (won ? 'ボス げきは！！' : 'おしい！') : res.winner ? 'K.O.！' : 'ひきわけ！', coop || !res.winner ? null : 'フィニッシュ！', 1000, '', true);
    }
    stopCinematicVfx();
    setCinemaDrama(m, null);
    cameraCue('reset');
    var bonusInfo = null;
    if (!m.recorded) {
      m.recorded = true;
      m.record = Save.recordMatchResult({
        mode: m.kind,
        winner: res.winner || 'draw',
        bossId: res.bossId,
        bossLevel: m.bossLevel,
        cpuLevel: m.cpuLevel,
        fusionsSummoned: m.fusions,
        evolutionsDone: m.evolutions,
        burstWin: won && m.usedBurst,
        bossCardsSummoned: m.bossSummons,
        bossClashes: m.bossClashes,
        overdrivesUsed: m.overdrives,
        giantKillings: m.giantKillings,
        crossStars: 0,
        packsOpened: 0
      });
      bonusInfo = applyPostMatchRewards(m, res, won, m.record);
      // 勝利直後にパック権利を安全退避（リザルトや開封直前でリロードしても権利を消失させない）
      addPendingPacksFromRes(res, m.layout, m.kind);
    }

    var layout = m.layout, kind = m.kind;
    // 協力ボス撃破＋ボスカードドロップ時は超豪華お祝いモーダルを表示！
    if (coop && won && m.record && m.record.bossCardDrop && m.record.bossCardDrop.dropped) {
      if (openBossDropCelebrationModal(m.record.bossCardDrop, res, layout, kind, bonusInfo)) return;
    }

    sfx(won ? 'win' : 'lose'); bgm('pack');
    var c = center(m.ui.screen); if (won) vfx('playClash', c.x, c.y, 'light', 2);
    var title = coop ? (won ? 'ふたりの しょうり！' : 'つぎは かてる！') : !res.winner ? 'ひきわけ！' : nameOf(m, res.winner) + 'の かち！';
    var sub = coop ? (won ? 'しょうごう「' + (res.title || 'ボスバスター') + '」' : 'あと HP ' + res.bossHp) : !res.winner ? 'ふたりとも つよい！' : won ? 'ナイス バトル！' : 'おしかった！ もういっかい！';
    var cards = el('div', 'bx-res-cards');
    SIDES.forEach(function (k) {
      if (!coop && res.winner && res.winner !== k) return;
      cards.appendChild(renderCardElement(r.cards[k].cardId, { size: 'md', kira: getOwnedKira(r.cards[k].cardId), tilt: 'touch' }));
    });
    var packs = (res.rewards || []).reduce(function (n, x) { return n + (x.packs ? x.packs.length : 0); }, 0), used = false;

    var rewardPills = el('div', 'bx-res-rewards', [
      bonusInfo && bonusInfo.jewels > 0 ? el('span', 'is-jewel', '💎 +' + bonusInfo.jewels + ' ジュエル') : null,
      bonusInfo && bonusInfo.handicapLabel ? el('span', 'is-ticket', '🌟 ' + bonusInfo.handicapLabel) : null,
      bonusInfo && bonusInfo.ssrTickets > 0 ? el('span', 'is-ticket', '🌟 SSRぜったいチケ ×' + bonusInfo.ssrTickets) : null,
      bonusInfo && bonusInfo.normalTickets > 0 ? el('span', 'is-ticket', '🎟️ ガチャチケ ×' + bonusInfo.normalTickets) : null,
      bonusInfo ? el('span', 'is-heart', bonusInfo.heartRecovered ? ('❤️ ハート +1（' + bonusInfo.heartsNow + '/' + bonusInfo.maxHearts + '）') : '❤️ ハート まんたん') : null
    ]);
    // 結果画面に新獲得称号の具体的な名前を表示（N-26）
    var unlockedTitleNames = [];
    if (bonusInfo && Array.isArray(bonusInfo.unlockedTitles)) {
      bonusInfo.unlockedTitles.forEach(function (item) {
        var tid = typeof item === 'string' ? item : (item && (item.id || item.titleId));
        var tLabel = (item && item.name) || (tid && BCB.Meta && typeof BCB.Meta.getTitleName === 'function' ? BCB.Meta.getTitleName(tid) : '') || '';
        if (tLabel && unlockedTitleNames.indexOf(tLabel) < 0) unlockedTitleNames.push(tLabel);
      });
    }
    var titleNote = unlockedTitleNames.length
      ? el('div', 'bx-res-titles', '👑 しんしょうごう ゲット！「' + unlockedTitleNames.join('」「') + '」')
      : (bonusInfo && bonusInfo.unlockedTitles && bonusInfo.unlockedTitles.length
        ? el('div', 'bx-res-titles', '👑 あたらしい しょうごう ゲット！')
        : null);

    var once = function (fn) { return function () { if (used) return; used = true; fn(); }; };
    var actionRow = el('div', 'bx-res-actions', [
      button('is-main is-huge bx-pulse', '🎁 パックを あける！', once(function () { leaveTo(function () { openPacks(res, layout, kind); }); })),
      button('is-sub bx-rematch-btn', '🔁 もういっかい！', once(function () {
        var saveRes = addPendingPacksFromRes(res, layout, kind);
        var hasProtected = !!(saveRes && (saveRes.added > 0 || (saveRes.alreadySaved && saveRes.entries && saveRes.entries.length > 0)));
        leaveTo(function () {
          startMatch(kind);
          if (saveRes && saveRes.full) toast('🎁 パックばこが いっぱいだよ！（50こ）さきに あけてね');
          else if (hasProtected) toast('🎁 パックは あとで あけられるよ！');
        });
      }))
    ]);

    var body = el('div', 'bx-result', [
      el('p', 'bx-res-sub', sub),
      cards,
      rewardPills,
      titleNote,
      el('p', 'bx-res-info', 'ターン ' + res.turns + '　🎁 カードパック ' + packs + 'こ'),
      actionRow
    ]);
    openModal(title, body, { noClose: true, cls: 'is-result' });
  }

  function leaveTo(fn) {
    stopBattleBeatSync();
    stopCinematicVfx();
    if (cutin) { cutin.classList.remove('is-skip'); cutin.textContent = ''; }
    if (M) { M.dead = true; M = null; }
    resetCameraTarget();
    vfx('init', canvas, root); applySettings(); modal.textContent = '';
    fn();
  }

  // ================================================================ 見た目（bx- 接頭辞のみ・SVG完全ゼロ・60fps）
  var CSS = `
@property --bx-ring{syntax:'<number>';inherits:false;initial-value:0}
@property --bx-lr-ang{syntax:'<angle>';inherits:false;initial-value:0deg}
@property --bx-boss-ang{syntax:'<angle>';inherits:false;initial-value:0deg}

.bx-screen{position:absolute;inset:0;overflow:hidden;background:radial-gradient(125% 95% at 50% 0,#1d2e7a 0,#0e1748 48%,#060a1c 100%);color:#f7f9ff;box-sizing:border-box}
.bx-screen *,.bx-modal *,.bx-fusion *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.bx-btn{font:inherit;color:#fff;border:0;padding:8px 18px;min-width:54px;min-height:54px;border-radius:16px;background:#263788;font-size:20px;font-weight:900;line-height:1.2;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;transition:transform 110ms cubic-bezier(.25,1,.5,1),filter 110ms ease-out,box-shadow 110ms ease-out;box-shadow:0 5px 0 #0008,inset 0 2px 0 #fff3}
.bx-btn.is-down,.bx-btn:active{transform:translateY(3px) scale(.96)}.bx-btn:disabled{filter:grayscale(.9);opacity:.55;cursor:default}
@media (hover:hover) and (pointer:fine){.bx-btn:not(:disabled):hover{filter:brightness(1.09);transform:translateY(-1px)}.bx-btn.is-down:hover,.bx-btn:active:hover{transform:translateY(3px) scale(.96)}}
.bx-btn:focus-visible,.bx-card:focus-visible,.bx-pause:focus-visible{outline:4px solid #fff;outline-offset:3px}
.bx-btn small{display:block;font-size:14px;font-weight:700}
.bx-btn.is-main{background:linear-gradient(180deg,#ffe869,#ff9f0a);color:#3a1400;text-shadow:0 1px 0 #fff8}
.bx-btn.is-sub{background:#344699}.bx-btn.is-danger{background:#c92d2a}
.bx-btn.is-huge{min-width:270px;min-height:74px;font-size:28px;border-radius:24px}.bx-btn.is-square{width:58px;height:58px;padding:0;font-size:26px}
.bx-pulse{animation:bx-pulse 1.5s ease-in-out infinite}@keyframes bx-pulse{50%{transform:scale(1.04)}}
.bx-toast{position:absolute;left:50%;top:16%;transform:translateX(-50%);z-index:90;padding:13px 26px;border-radius:99px;background:#fff;color:#0f184d;font-size:19px;font-weight:900;max-width:calc(100% - 36px);text-align:center;box-shadow:0 10px 28px #000a;pointer-events:none;animation:bx-in .18s}
#modal-layer>.bx-toast{pointer-events:none}.bx-toast.is-flip{transform:translateX(-50%) rotate(180deg)}@keyframes bx-in{from{opacity:0;transform:translateY(6px)}}
.bx-ver-corner{margin-top:10px;width:100%;text-align:right;font-size:12px;font-weight:800;color:#93a6e0;letter-spacing:.05em}

/* リアルタイム・ミッション達成ポップ（操作非ブロック・上端バー非干渉の下部配置：N-9・検見低1） */
.bx-mpop-layer{position:fixed;left:0;right:0;top:auto;bottom:max(18px,env(safe-area-inset-bottom,18px));z-index:95;display:flex;justify-content:center;pointer-events:none;padding:0 16px}
.bx-mpop{display:flex;align-items:center;gap:12px;padding:11px 22px;border-radius:99px;background:linear-gradient(90deg,#1a1046f5,#3c1668f5);border:3px solid #ffd21f;box-shadow:0 10px 28px #000b;color:#fff;animation:bx-mpop-in .28s cubic-bezier(.22,1,.36,1)}
.bx-mpop.is-out{opacity:0;transform:translateY(18px);transition:transform .24s,opacity .24s}
.bx-mpop-ico{font-size:26px;line-height:1}.bx-mpop-body b{display:block;font-size:16px;color:#ffe87a}.bx-mpop-body small{display:block;font-size:13px;font-weight:800;color:#dbe6ff}
@keyframes bx-mpop-in{from{opacity:0;transform:translateY(24px) scale(.92)}}

.bx-modal{position:absolute;inset:0;display:grid;place-items:center;background:#04061ad4;animation:bx-in .18s;touch-action:none}
.bx-modal-box{display:flex;flex-direction:column;align-items:center;gap:16px;max-width:calc(100% - 36px);max-height:calc(100% - 36px);overflow:auto;padding:24px 32px;border-radius:28px;background:linear-gradient(180deg,#25368f,#111a55);border:5px solid #ffd21f;box-shadow:0 18px 50px #000c;text-align:center}
.bx-modal-title{margin:0;font-size:30px;font-weight:900}.bx-modal-box.is-result .bx-modal-title{font-size:clamp(28px,4.8vw,48px);font-style:italic;color:#ffe45c;paint-order:stroke;-webkit-text-stroke:8px #6b1200}
.bx-modal-box.is-boss-celebrate{background:radial-gradient(circle at 50% 18%,#3a0928 0,#13051e 56%,#07020e 100%);border-color:#ffb800;box-shadow:0 0 60px rgb(255 184 0 / .45),0 20px 60px #000e}
.bx-pause-menu{display:grid;gap:16px;width:330px}.bx-pause-menu .bx-btn{min-height:68px;font-size:22px}
.bx-result{display:grid;justify-items:center;gap:14px}.bx-result p{margin:0;font-size:20px;font-weight:800}.bx-res-cards{display:flex;gap:18px;justify-content:center}.bx-res-cards .bx-card{width:min(190px,23vh)}
.bx-res-rewards{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.bx-res-rewards span{padding:7px 15px;border-radius:99px;font-size:16px;font-weight:900;background:#0b123b;border:2px solid #ffd21f;color:#ffe87a}
.bx-res-rewards .is-ticket{border-color:#ff7ad9;color:#ffd0f3}.bx-res-rewards .is-heart{border-color:#ff6b81;color:#ffc4ce}.bx-res-rewards .is-shard{border-color:#38bdf8;color:#bae6fd}.bx-res-rewards .is-title{border-color:#ffb800;background:#3a1026;color:#fff2a6}
.bx-res-titles{padding:6px 18px;border-radius:99px;background:linear-gradient(90deg,#ffd21f,#ff8a1f);color:#3a1400;font-size:17px;font-weight:900}
.bx-res-actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;align-items:center}
.bx-rematch-btn{min-height:66px;padding:10px 24px;font-size:22px;border-radius:20px;border:3px solid #7aa2ff}

/* ボスカードゲット＆移行お祝いモーダル */
.bx-boss-get-box,.bx-boss-gift-modal{display:grid;justify-items:center;gap:14px;max-width:740px}
.bx-bget-card-stage{padding:10px 0}.bx-bget-card-stage .bx-card{width:min(240px,34vh);animation:bx-bget-drop .55s cubic-bezier(.18,.95,.32,1.15)}
@keyframes bx-bget-drop{from{transform:scale(1.9) rotateY(180deg);opacity:0}}
.bx-bget-name{font-size:24px;color:#fff3b0;text-shadow:0 2px 10px #ff1e56}
.bx-bget-cry{margin:0;padding:8px 18px;border-radius:16px;background:rgb(255 184 0 / .14);border:2px solid rgb(255 184 0 / .45);font-size:17px;font-weight:800;color:#ffe8a3}
.bx-bget-deck-row{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;width:100%}
.bx-bget-btns{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;align-items:center;margin-top:4px}
.bx-bget-deck{min-height:60px;padding:10px 18px;font-size:18px;background:linear-gradient(180deg,#dc2626,#7f1d1d);border:3px solid #ffd21f;border-radius:18px}
.bx-bget-deck.is-p1{background:linear-gradient(180deg,#2563eb,#1d4ed8);border-color:#93c5fd}
.bx-bget-deck.is-p2{background:linear-gradient(180deg,#ea580c,#c2410c);border-color:#fed7aa}
.bx-gift-lead{margin:0;font-size:18px;font-weight:800;color:#ffe8a3}
.bx-gift-cards{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;max-height:46vh;overflow-y:auto;padding:12px 6px}
.bx-gift-item{display:grid;justify-items:center;gap:6px}.bx-gift-item .bx-card{width:140px}.bx-gift-item small{font-size:13px;font-weight:900;color:#ffe87a}
.bx-swap-body{display:grid;gap:14px;justify-items:center}.bx-swap-body p{margin:0;font-size:18px;font-weight:800}
.bx-swap-row{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.bx-swap-btn{display:grid;justify-items:center;gap:8px;padding:12px;border:3px solid #ffd21f}

/* ================================= カード（N/R/SR/SSR/UR/LR/BOSS + 3Dチルト + 絵抜け0%受け皿） ================================= */
.bx-card{position:relative;aspect-ratio:5/7;container-type:inline-size;flex:none;width:150px;user-select:none;-webkit-user-select:none;touch-action:none;perspective:900px;--rx:0deg;--ry:0deg;--mx:50%;--my:50%}
.bx-card[data-tilt="lite"]{contain:layout style}
.bx-size-sm{width:112px}.bx-size-lg{width:280px}.bx-size-fill{width:100%}
.bx-card-in{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .38s cubic-bezier(.3,.9,.3,1.15);will-change:transform}
.bx-card[data-tilt="full"] .bx-card-in,.bx-card.is-tilting .bx-card-in{transition:none}
.bx-card-face,.bx-card-back{position:absolute;inset:0;overflow:hidden;border-radius:7cqw;backface-visibility:hidden}
.bx-card-face{border:2.8cqw solid #6f9fd8;background:#0b1030;box-shadow:0 2cqw 5cqw #0009}

/* フレーム・レアリティ7段階 */
.bx-card[data-rarity=N] .bx-card-face,.bx-card[data-frame=n_matte] .bx-card-face{border-width:2.8cqw;border-color:#93a1b5;background:#161c2e;box-shadow:0 1.5cqw 3.5cqw #0007,inset 0 0 0 1cqw #e2e8f055}
.bx-card[data-rarity=R] .bx-card-face,.bx-card[data-frame=r_metallic] .bx-card-face{border-width:2.8cqw;border-color:transparent;background:linear-gradient(#0b1030,#0b1030) padding-box,linear-gradient(145deg,#c2e2ff,#4a8be6 48%,#1d4ca8 80%,#9fd0ff) border-box}
.bx-card[data-rarity=SR] .bx-card-face,.bx-card[data-frame=sr_holo] .bx-card-face{border-width:2.8cqw;border-color:transparent;background:linear-gradient(#0d0b2c,#0d0b2c) padding-box,linear-gradient(145deg,#f0c4ff,#9d4dff 50%,#4b12a8) border-box}
.bx-card[data-rarity=SSR] .bx-card-face,.bx-card[data-frame=ssr_gold] .bx-card-face{border-width:3.2cqw;border-color:transparent;background:linear-gradient(#1a1004,#1a1004) padding-box,linear-gradient(145deg,#fff9c2,#ffc83d 45%,#a85c00 76%,#ffe875) border-box;box-shadow:0 2cqw 6cqw #000a,inset 0 0 0 .9cqw rgb(255 245 180 / .65)}
.bx-card[data-rarity=UR] .bx-card-face,.bx-card[data-frame=ur_prism] .bx-card-face{border-width:3.2cqw;border-color:transparent;background:linear-gradient(#0b1030,#0b1030) padding-box,conic-gradient(from var(--bx-lr-ang),#ff4d6d,#ffd23f,#4dff9a,#3fc8ff,#a25bff,#ff4d6d) border-box;animation:bx-lr-spin 4.6s linear infinite;box-shadow:0 2cqw 7cqw #000b,inset 0 0 0 .9cqw rgb(255 255 255 / .45)}
.bx-card[data-rarity=LR] .bx-card-face,.bx-card[data-frame=lr_obsidian_rainbow] .bx-card-face{border:3.8cqw solid transparent;background:linear-gradient(160deg,#12101a,#07060d) padding-box,conic-gradient(from var(--bx-lr-ang),#ffd700,#ff2e63,#ff9f1c,#ffe869,#38f9d7,#5c7cfa,#c77dff,#ffd700) border-box;animation:bx-lr-spin 3s linear infinite;box-shadow:0 2cqw 9cqw #000d,inset 0 0 0 1.2cqw #ffd700cc}
@keyframes bx-lr-spin{to{--bx-lr-ang:360deg}}

/* 新BOSS専用：暗黒黄金×深紅の二重回転フレーム＋背面脈動オーラ＋王冠紋章（CSS clip-path・SVGゼロ） */
.bx-card[data-rarity=BOSS] .bx-card-face,.bx-card[data-frame=boss_abyss_gold] .bx-card-face,.bx-card[data-frame=boss_crimson_gold] .bx-card-face{
  border:3.8cqw solid transparent;
  background:
    linear-gradient(170deg,#16091f 0,#09030f 60%,#1c0b05 100%) padding-box,
    conic-gradient(from var(--bx-boss-ang),#14071d 0deg,#ffb800 32deg,#fff4b8 52deg,#ff2a55 86deg,#14071d 130deg,#d97706 185deg,#ffe875 215deg,#9d174d 260deg,#14071d 310deg,#ffb800 345deg,#14071d 360deg) border-box;
  animation:bx-boss-spin 2.8s linear infinite;
  box-shadow:0 3cqw 10cqw rgb(0 0 0 / .85),inset 0 0 0 1.3cqw rgb(255 215 90 / .92),inset 0 0 12cqw rgb(255 42 85 / .38);
}
@keyframes bx-boss-spin{to{--bx-boss-ang:360deg}}

.bx-boss-aura{position:absolute;inset:-4.5cqw;border-radius:10cqw;pointer-events:none;z-index:0;background:radial-gradient(closest-side,rgb(255 184 0 / .55) 45%,rgb(255 30 78 / .35) 75%,transparent 100%);box-shadow:0 0 22px 6px rgb(255 170 0 / .55),0 0 38px 10px rgb(168 20 80 / .45);animation:bx-boss-pulse 2.2s ease-in-out infinite;will-change:opacity,transform}
@keyframes bx-boss-pulse{0%,100%{opacity:.48;transform:scale(.99)}50%{opacity:1;transform:scale(1.03)}}

.bx-boss-crest{position:absolute;left:50%;top:-8.2cqw;z-index:8;transform:translateX(-50%);padding:1cqw 4.8cqw 1.8cqw;clip-path:polygon(8% 0%,92% 0%,100% 62%,50% 100%,0% 62%);background:linear-gradient(180deg,#fff6b8 0%,#ffb703 42%,#8a1c3b 100%);color:#1c0512;font-size:8.2cqw;font-weight:900;letter-spacing:.06em;white-space:nowrap;text-shadow:0 1px 0 rgb(255 255 255 / .75);backface-visibility:hidden;pointer-events:none}
.bx-card:has(.bx-badge) .bx-boss-crest,.bx-card:has(.bx-badge) .bx-lr-crown{display:none}
.bx-boss-vignette{position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(180deg,rgb(12 4 22 / .72) 0%,transparent 22%,transparent 64%,rgb(8 3 16 / .86) 100%)}

.bx-lr-crown{position:absolute;left:50%;top:-9cqw;transform:translateX(-50%);z-index:6;font-size:13cqw;line-height:1;backface-visibility:hidden;filter:drop-shadow(0 1cqw 3cqw #000) drop-shadow(0 0 4cqw #ffd21f);pointer-events:none}

/* 属性スケルトン受け皿＆失敗フォールバック（真っ暗な空き枠を永久撲滅） */
.bx-art-skel{position:absolute;inset:0;z-index:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,color-mix(in srgb,var(--elem) 42%,#151c48),#090d24 85%);overflow:hidden;transition:opacity 180ms}
.bx-art-skel::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 28%,rgb(255 255 255 / .22) 50%,transparent 72%);transform:translate3d(-100%,0,0);animation:bx-skel-shimmer 1.1s linear infinite}
.bx-art-skel.is-loaded{opacity:0;pointer-events:none}.bx-art-skel.is-loaded::after{animation:none}
.bx-skel-ico{font-size:36cqw;opacity:.38}
@keyframes bx-skel-shimmer{to{transform:translate3d(100%,0,0)}}

.bx-art-fallback{position:absolute;inset:0;z-index:1;display:none;flex-direction:column;align-items:center;justify-content:center;gap:4cqw;padding:12cqw 8cqw 24cqw;text-align:center;background:radial-gradient(circle at 50% 35%,color-mix(in srgb,var(--elem) 58%,#1a2258),#090d24 88%)}
.bx-art-fallback.is-show{display:flex}
.bx-fb-ico{font-size:44cqw;line-height:1;filter:drop-shadow(0 2cqw 6cqw #0009)}
.bx-fb-name{font-size:10cqw;font-weight:900;color:#fff;text-shadow:0 1px 4px #000;line-height:1.2}

/* アート＆artVariant合成層（ロード完了フェードイン、既読は瞬時） */
.bx-art{position:absolute;inset:0;z-index:1;width:100%;height:100%;object-fit:cover;object-position:50% 25%;pointer-events:none;filter:var(--av-filter,none);transform:var(--av-transform,none);opacity:0;transition:opacity 160ms ease-out}
.bx-art.is-loaded{opacity:1}.bx-art.is-instant{transition:none}
.bx-tint{position:absolute;inset:0;z-index:1;pointer-events:none}
.bx-fx{position:absolute;inset:0;z-index:1;pointer-events:none;mix-blend-mode:screen;opacity:.75}
.bx-fx-ember{background:radial-gradient(circle at 22% 78%,#ff6b2b88 0,transparent 18%),radial-gradient(circle at 78% 68%,#ffd23f88 0,transparent 15%),radial-gradient(circle at 52% 86%,#ff3d2e77 0,transparent 28%),linear-gradient(0deg,#ff4d2e55,transparent 48%)}
.bx-fx-wind_leaf{background:linear-gradient(125deg,transparent 24%,#4dff9a55 32%,transparent 40%,transparent 62%,#8affc155 70%,transparent 78%),radial-gradient(circle at 80% 24%,#2ecc7166 0,transparent 30%)}
.bx-fx-spark{background:linear-gradient(112deg,transparent 42%,#fff9a688 47%,#ffd21f77 50%,transparent 54%),linear-gradient(64deg,transparent 56%,#ffe86966 60%,transparent 65%),radial-gradient(circle at 30% 28%,#ffd21f55 0,transparent 26%)}
.bx-fx-droplet{background:radial-gradient(circle at 20% 25%,#9be8ff88 0,transparent 14%),radial-gradient(circle at 75% 42%,#3fc8ff77 0,transparent 16%),radial-gradient(circle at 38% 72%,#70dcff66 0,transparent 18%),linear-gradient(180deg,#3fc8ff33,transparent 45%)}
.bx-fx-starlight{background:radial-gradient(circle at 24% 22%,#fff8b8aa 0,transparent 12%),radial-gradient(circle at 78% 28%,#ffe06699 0,transparent 14%),radial-gradient(circle at 64% 66%,#ffffff88 0,transparent 10%),radial-gradient(circle at 28% 58%,#ffd23f66 0,transparent 15%)}
.bx-fx-void_mist{mix-blend-mode:normal;opacity:.85;background:radial-gradient(circle at 50% 85%,#5b1a8acc 0,transparent 52%),radial-gradient(circle at 18% 26%,#8e44ad66 0,transparent 32%),linear-gradient(0deg,#1a0630aa,transparent 45%)}
.bx-fx-prism_shards{background:conic-gradient(from 40deg at 70% 28%,#ff4d6d44,#ffd23f44,#4dff9a44,#3fc8ff44,#c77dff44,#ff4d6d44);opacity:.45}
.bx-fx-boss_aura{background:radial-gradient(circle at 50% 82%,rgb(255 184 0 / .42),transparent 46%),radial-gradient(circle at 18% 22%,rgb(255 30 86 / .36),transparent 36%);opacity:.85}

.bx-card-back{transform:rotateY(180deg);border:3cqw solid #ffd21f;background:radial-gradient(circle at 50% 45%,#283c99,#0d1444)}.bx-card-back img{width:100%;height:100%;object-fit:cover;display:block}
.bx-card.is-down-face .bx-card-in{transform:rotateY(180deg)}.bx-card.is-open .bx-card-in{animation:bx-flip .44s cubic-bezier(.3,.9,.3,1.1)}@keyframes bx-flip{from{transform:rotateY(180deg) scale(1.16)}}

/* 上部UIを縦22cqw以内へ集約し、中央〜左右の顔領域を完全開放（fusion_11/fusion_16顔隠れ対策） */
.bx-cost,.bx-elem,.bx-tribe{position:absolute;display:grid;place-items:center;width:19cqw;height:19cqw;border-radius:50%;font-size:11.8cqw;line-height:1;z-index:2}
.bx-cost{left:2cqw;top:2cqw;background:radial-gradient(circle at 35% 28%,#c8f3ff,#1e8bff 45%,#0a2c9c);border:1.4cqw solid #fff;font-size:14.5cqw;font-weight:900;text-shadow:0 0 3cqw #001a66,0 0 1cqw #001a66}
.bx-cost.is-cheap{background:radial-gradient(circle at 35% 28%,#d8ffd8,#1fc45a 45%,#07632a)}
.bx-elem{right:2cqw;top:2cqw;background:var(--elem);border:1.4cqw solid #fff}
.bx-tribe{right:22.5cqw;top:2.8cqw;width:15cqw;height:15cqw;border-radius:4cqw;font-size:10cqw;background:#0b1030e0;border:1cqw solid #fff4}
.bx-rar{position:absolute;left:22.5cqw;top:2.5cqw;z-index:2;padding:.4cqw 2.2cqw;border-radius:2.6cqw;background:#0b1030dd;font-size:6.6cqw;font-weight:900;line-height:1.1;letter-spacing:.02em;white-space:nowrap;border:.7cqw solid #fff3}
.bx-rar.is-r-N{background:#334155e6;color:#e2e8f0;border-color:#94a3b8}
.bx-rar.is-r-R{background:#12346ee6;color:#bde0ff;border-color:#60a5fa}
.bx-rar.is-r-SR{background:#3d136ee6;color:#efd4ff;border-color:#c084fc}
.bx-rar.is-r-SSR{background:linear-gradient(135deg,#664100,#b87400);color:#fff2a6;border-color:#ffd23f}
.bx-rar.is-r-UR{background:linear-gradient(135deg,#4f1569,#9c1f6e);color:#fff;border-color:#ff9cf0}
.bx-rar.is-r-LR{background:linear-gradient(135deg,#18121e,#3b2300);color:#ffe869;border-color:#ffd700}
.bx-rar.is-r-BOSS{background:linear-gradient(135deg,#2a041a,#7a1026);color:#fff2a6;border-color:#ffb800}
.bx-kira-badge{position:absolute;left:22.5cqw;top:12.2cqw;z-index:2;padding:.35cqw 2cqw;border-radius:2.5cqw;background:#0a0f2ee8;border:.7cqw solid #cbd5e1;color:#f1f5f9;font-size:6.4cqw;font-weight:900;line-height:1.1;white-space:nowrap;pointer-events:none;box-shadow:0 1px 4px #0009}
.bx-kira-badge.is-boss-pos{top:2.5cqw}
.bx-kira-badge.is-k3{border-color:#ffd23f;color:#ffe87a;background:#3a2300ee}
.bx-kira-badge.is-k4{border-color:#4dffdf;color:#b5fff2;background:#0a2c3eee}
.bx-kira-badge.is-k5{border-color:#ffd700;color:#fff6b3;background:linear-gradient(90deg,#ff2e63,#ff9f1c,#38f9d7,#a25bff);text-shadow:0 1px 2px #000}

.bx-info{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:7cqw 3.2cqw 2.4cqw;background:linear-gradient(transparent,#050818f2 38%,#050818fa)}
.bx-card[data-rarity=BOSS] .bx-info{border-top:.8cqw solid rgb(255 196 42 / .55)}
.bx-row{display:flex;align-items:center;justify-content:space-between;gap:1cqw}
.bx-skill{display:inline-flex;align-items:center;gap:1.5cqw;font-size:10.5cqw;line-height:1;white-space:nowrap;flex:0 1 auto;min-width:0}
.bx-tboost{font-style:normal;font-size:7.5cqw;font-weight:900;padding:.4cqw 2cqw;border-radius:99px;background:#ffd21f;color:#3a1400}
.bx-power{font-size:20cqw;font-weight:900;line-height:1;font-style:italic;color:#fff;paint-order:stroke fill;-webkit-text-stroke:2.5cqw #040614;font-variant-numeric:tabular-nums;white-space:nowrap;flex:0 0 auto;padding-right:1.2cqw}
.bx-card[data-rarity=UR] .bx-skill,.bx-card[data-rarity=LR] .bx-skill,.bx-card[data-rarity=BOSS] .bx-skill{font-size:8.8cqw;letter-spacing:-.04em}
.bx-card[data-rarity=UR] .bx-power,.bx-card[data-rarity=LR] .bx-power,.bx-card[data-rarity=BOSS] .bx-power{font-size:18.5cqw;padding-right:1.4cqw}
.bx-card[data-rarity=BOSS] .bx-power{color:#fff3a8;-webkit-text-stroke:2.5cqw #2a0414}
.bx-power.is-boosted{color:#ffe869}
.bx-name{margin-top:1cqw;font-weight:900;text-align:center;white-space:nowrap;font-size:min(11.5cqw,calc(90cqw / var(--len)));color:#fff;text-shadow:0 1px 3px #000}

/* 小さい札（<115px）は読めない小文字・紋章を自動で隠し、絵・コスト・パワー・属性をくっきり見せる（P1-1） */
@container (max-width: 114px){
  .bx-name,.bx-rar,.bx-kira-badge{display:none!important}
  .bx-info{padding:5cqw 3cqw 2.4cqw}
  .bx-power{font-size:23cqw}
}

/* 3層ホログラム反射（静止時は原画100%主役、指でなぞっている間のみふわっと輝き、中央顔はマスク保護：N-2・検見中3） */
.bx-holo,.bx-glare,.bx-glit{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden;border-radius:inherit;-webkit-mask-image:radial-gradient(circle at 50% 42%,rgba(0,0,0,.18) 0%,rgba(0,0,0,.18) 38%,rgba(0,0,0,1) 75%);mask-image:radial-gradient(circle at 50% 42%,rgba(0,0,0,.18) 0%,rgba(0,0,0,.18) 38%,rgba(0,0,0,1) 75%);transition:opacity 200ms ease-out}
.bx-holo{mix-blend-mode:color-dodge;opacity:.09}
.bx-holo::before{content:"";position:absolute;inset:-45%;background:repeating-linear-gradient(118deg,transparent 0% 10%,#ffd23f 17%,#4dff9a 24%,#3fc8ff 31%,#ff5cd6 38%,transparent 48% 58%);transform:translate3d(calc((50% - var(--mx)) * .52),calc((50% - var(--my)) * .52),0);will-change:transform}
.bx-card[data-rarity=SR] .bx-holo{opacity:.10}.bx-card[data-rarity=SR] .bx-holo::before{background:repeating-linear-gradient(118deg,transparent 0% 12%,#e8b4ff 20%,#ff7ad9 28%,transparent 38% 54%)}
.bx-card[data-rarity=SSR] .bx-holo{opacity:.11}.bx-card[data-rarity=SSR] .bx-holo::before{background:repeating-linear-gradient(118deg,transparent 0% 12%,#fff4b0 20%,#ffc83d 28%,#ff8c00 35%,transparent 46% 58%)}
.bx-card[data-rarity=UR] .bx-holo{opacity:.12}
.bx-card[data-rarity=LR] .bx-holo{opacity:.12}
.bx-card[data-rarity=BOSS] .bx-holo{opacity:.12}
.bx-card[data-rarity=BOSS] .bx-holo::before{background:repeating-linear-gradient(122deg,transparent 0% 10%,rgb(255 204 64 / .75) 14%,rgb(255 248 205 / .88) 16%,rgb(212 68 96 / .42) 19%,transparent 25% 36%)}

.bx-card.is-tilting .bx-holo{opacity:.22}
.bx-card.is-tilting[data-rarity=SR] .bx-holo{opacity:.24}
.bx-card.is-tilting[data-rarity=SSR] .bx-holo{opacity:.27}
.bx-card.is-tilting[data-rarity=UR] .bx-holo{opacity:.30}
.bx-card.is-tilting[data-rarity=LR] .bx-holo,.bx-card.is-tilting[data-rarity=BOSS] .bx-holo{opacity:.32}

.bx-glare{mix-blend-mode:overlay;opacity:.08}
.bx-card[data-rarity=R] .bx-glare{opacity:.10}.bx-card[data-rarity=SR] .bx-glare{opacity:.11}.bx-card[data-rarity=SSR] .bx-glare{opacity:.12}.bx-card[data-rarity=UR] .bx-glare{opacity:.13}.bx-card[data-rarity=LR] .bx-glare,.bx-card[data-rarity=BOSS] .bx-glare{opacity:.14}
.bx-card.is-tilting .bx-glare{opacity:.24}
.bx-card.is-tilting[data-rarity=UR] .bx-glare{opacity:.28}
.bx-card.is-tilting[data-rarity=LR] .bx-glare,.bx-card.is-tilting[data-rarity=BOSS] .bx-glare{opacity:.32}
.bx-glare::before{content:"";position:absolute;inset:-40%;background:radial-gradient(circle at 50% 50%,rgb(255 255 255 / .85) 0%,rgb(255 255 255 / .24) 24%,transparent 54%);transform:translate3d(calc((var(--mx) - 50%) * .58),calc((var(--my) - 50%) * .58),0);will-change:transform}

.bx-glit{mix-blend-mode:screen;opacity:0}
.bx-card.is-tilting .bx-glit{opacity:.24}
.bx-card.is-tilting[data-rarity=UR] .bx-glit{opacity:.28}
.bx-card.is-tilting[data-rarity=LR] .bx-glit,.bx-card.is-tilting[data-rarity=BOSS] .bx-glit{opacity:.34}
.bx-glit::before,.bx-glit::after{content:"";position:absolute;inset:-25%;background-image:radial-gradient(circle,rgb(255 255 255 / .95) 0 1px,transparent 1.8px),radial-gradient(circle,rgb(255 224 102 / .9) 0 .8px,transparent 1.5px),radial-gradient(circle,rgb(190 245 255 / .85) 0 1.2px,transparent 2px);background-size:53px 67px,79px 61px,43px 83px;background-position:7px 11px,31px 41px,19px 53px;will-change:transform}
.bx-glit::before{transform:translate3d(calc((var(--mx) - 50%) * .25),calc((var(--my) - 50%) * .25),0)}
.bx-glit::after{opacity:.68;background-size:71px 59px,47px 89px,61px 53px;background-position:23px 17px,13px 67px,41px 29px;transform:translate3d(calc((50% - var(--mx)) * .3),calc((50% - var(--my)) * .3),0)}
.bx-card[data-rarity=BOSS] .bx-glit::before,.bx-card[data-rarity=BOSS] .bx-glit::after{background-image:radial-gradient(circle,rgb(255 230 130 / .95) 0 1.1px,transparent 1.9px),radial-gradient(circle,rgb(255 248 215 / .85) 0 .75px,transparent 1.5px),radial-gradient(circle,rgb(255 184 56 / .85) 0 1.2px,transparent 2px)}

.bx-aura{position:absolute;inset:0;z-index:3;pointer-events:none;border-radius:0}
.bx-card[data-kira="4"] .bx-aura{box-shadow:inset 0 0 6cqw #38f9d799}
.bx-card[data-kira="5"] .bx-aura{border:0;border-radius:0;background:radial-gradient(ellipse at 50% 50%,transparent 65%,rgb(255 215 0 / .14) 84%,rgb(255 46 99 / .16) 93%,rgb(56 249 215 / .20) 100%);-webkit-mask:none;mask:none;animation:none;box-shadow:inset 0 0 5.5cqw rgb(255 215 0 / .44),inset 0 0 11cqw rgb(199 125 255 / .24),inset 0 0 15cqw rgb(56 249 215 / .22)}
.bx-card[data-kira="5"] .bx-card-face{box-shadow:0 2cqw 10cqw rgb(0 0 0 / .82),0 0 9cqw rgb(255 215 0 / .56),0 0 16cqw rgb(56 249 215 / .34),0 0 20cqw rgb(199 125 255 / .26),inset 0 0 0 1.1cqw rgb(255 232 120 / .68)}

.is-locked .bx-art{filter:brightness(0) opacity(.75)!important;transform:none!important}.is-locked .bx-card-face{background:#2d3b85}.bx-lock{position:absolute;inset:0;z-index:3;display:grid;place-content:center;text-align:center;font-size:10cqw;font-weight:900}.bx-lock b{font-size:40cqw}
/* 手札バッジはカード中央上端の外側へ浮かせてコスト丸＆属性丸かぶり0%、横向き協力戦でも1文字も省略しない */
.bx-badge{position:absolute;left:50%;top:-19px;transform:translateX(-50%);z-index:9;padding:2px 6px;border-radius:99px;background:linear-gradient(#fff3a0,#ffb300);color:#3a1200;font-size:clamp(9.5px,8.8cqw,12px);font-weight:900;letter-spacing:-.02em;line-height:1.15;white-space:nowrap;max-width:none;min-width:max-content;overflow:visible;text-overflow:clip;pointer-events:none;box-shadow:0 3px 10px #000a,0 0 10px #ffd21f;animation:bx-pulse2 1.1s infinite}@keyframes bx-pulse2{50%{transform:translateX(-50%) scale(1.06)}}
[data-layout=coop] .bx-hand .bx-badge,[data-layout=side] .bx-hand .bx-badge{top:-18px;padding:2px 5px;font-size:clamp(9px,8.4cqw,11px);letter-spacing:-.025em}
@media (orientation:landscape) and (max-width:960px){[data-layout=coop] .bx-hand .bx-badge,[data-layout=side] .bx-hand .bx-badge{padding:1.5px 4.5px;font-size:9px;letter-spacing:-.03em}}
.bx-card.is-glow::before{content:"";position:absolute;inset:-6px;border-radius:12px;background:#ffe45c;opacity:.65;animation:bx-glow 1.2s ease-in-out infinite}@keyframes bx-glow{0%,100%{opacity:.28}50%{opacity:.88}}

/* ================================= タイトル v3.0 ================================= */
.bx-logo{margin:0;display:grid;justify-items:center;font-weight:900;font-style:italic;line-height:1.02;text-align:center;filter:drop-shadow(0 8px 0 #0008)}
.bx-logo span{paint-order:stroke;-webkit-text-stroke:.16em #7a1200;background:none;color:#ffd21f}.bx-logo .l1{font-size:min(13vw,16vh);color:#fff}.bx-logo .l2{font-size:min(12vw,14.5vh)}
.bx-logo small{margin-top:.55em;font-size:min(2.6vw,2.6vh);letter-spacing:.28em;color:#dbe8ff;font-style:normal;text-shadow:0 2px 8px #000}
.bx-logo.is-small{justify-items:start;filter:none}.bx-logo.is-small .l1{font-size:20px}.bx-logo.is-small .l2{font-size:26px}.bx-logo.is-small small{display:none}
.bx-title{display:grid;place-items:center;padding:24px}
.bx-title-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 42%;z-index:0}
.bx-title-shade{position:absolute;inset:0;z-index:1;background:radial-gradient(circle at 50% 42%,rgb(10 14 42 / .28) 0%,rgb(6 10 28 / .72) 65%,rgb(4 6 18 / .92) 100%)}
.bx-title-inner{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vh;text-align:center}
.bx-title-pill{padding:9px 24px;border-radius:99px;background:#0a1138eb;border:2.5px solid #ffd21f;font-size:clamp(15px,2.2vw,21px);font-weight:900;color:#ffe87a;box-shadow:0 8px 24px #000a}
.bx-audio-hint{appearance:none;font:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:10px 22px;border-radius:999px;background:rgb(10 17 56 / .86);border:2px solid #ffd21f;color:#fff6cc;font-size:clamp(14px,1.9vw,18px);font-weight:900;line-height:1.25;letter-spacing:.02em;box-shadow:0 6px 20px #000a,0 0 14px rgb(255 210 31 / .28);backdrop-filter:blur(6px);transition:opacity .26s ease,transform .26s ease,visibility .26s ease,border-color .2s ease,background-color .2s ease}
.bx-audio-hint.is-down{transform:translateY(2px) scale(.98)}
.bx-audio-hint.is-locked{animation:bx-audio-hint-pulse 2.2s ease-in-out infinite}
@keyframes bx-audio-hint-pulse{0%,100%{transform:scale(1);box-shadow:0 6px 20px #000a,0 0 12px rgb(255 210 31 / .26)}50%{transform:scale(1.03);box-shadow:0 6px 22px #000b,0 0 22px rgb(255 210 31 / .56)}}
.bx-audio-hint.is-muted{background:rgb(64 16 14 / .90);border-color:#ff6b35;color:#ffe6d6;box-shadow:0 6px 20px #000a,0 0 16px rgb(255 107 53 / .42)}
.bx-audio-hint.is-hidden{opacity:0;pointer-events:none;visibility:hidden;transform:translateY(6px)}

/* ================================= ホーム v3.0（ヒーロー＆ボス ショーケース2カラム） ================================= */
.bx-home{display:grid;grid-template-rows:auto 1fr;gap:12px;padding:max(12px,env(safe-area-inset-top,12px)) max(20px,env(safe-area-inset-right,20px)) max(14px,env(safe-area-inset-bottom,14px)) max(20px,env(safe-area-inset-left,20px))}
.bx-home-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bx-home-brand{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bx-title-tag{min-height:48px;padding:6px 14px;border-radius:99px;background:linear-gradient(90deg,#2d3f9c,#5d2994);border:2px solid #ffd21f;font-size:14px;box-shadow:0 3px 0 #0007}
.bx-stats{margin-left:auto;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px}
.bx-stats span{padding:7px 13px;border-radius:99px;background:#090f30e6;border:2.5px solid #3c52a8;font-size:15px;font-weight:900;white-space:nowrap;font-variant-numeric:tabular-nums}
.bx-stats .st-jewel{border-color:#38bdf8;color:#bae6fd}
.bx-stats .st-ticket{border-color:#f472b6;color:#fbcfe8}
.bx-stats .st-star{border-color:#ffd21f;color:#fef08a}
.bx-stats .st-cards{border-color:#4ade80;color:#dcfce7}
.bx-home-actions{display:flex;align-items:center;gap:8px}
.bx-hbtn{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:74px;height:56px;padding:4px 10px;border-radius:16px;background:#20307d;border:2px solid #5268c7}
.bx-hbtn-ico{font-size:22px;line-height:1}.bx-hbtn-lbl{font-size:11px;font-weight:900;line-height:1.1;color:#e0e8ff}
.bx-hbtn.is-pending-pack{background:linear-gradient(180deg,#ffe066,#f59e0b);border-color:#fff5b8;color:#3a1400;min-width:84px}
.bx-hbtn.is-pending-pack .bx-hbtn-lbl{color:#3a1400;font-size:12px}
.bx-hbtn.is-login{background:linear-gradient(180deg,#b45309,#78350f);border-color:#fbbf24}
.bx-hbtn.is-mission{background:linear-gradient(180deg,#0f766e,#115e59);border-color:#2dd4bf}
.bx-hbtn.is-title{background:linear-gradient(180deg,#5b21b6,#3b0764);border-color:#c084fc}
.bx-hbtn.is-hot{box-shadow:0 5px 0 #0008,0 0 14px #ffd21f99}
.bx-red-badge,.bx-hot-dot{position:absolute;right:-6px;top:-6px;min-width:24px;height:24px;padding:0 6px;border-radius:99px;display:grid;place-items:center;background:#ef4444;color:#fff;border:2px solid #fff;font-size:13px;font-weight:900;font-style:normal;box-shadow:0 3px 8px #0009}
.bx-hot-dot{background:#f59e0b;color:#3a1400;animation:bx-pulse 1.2s infinite}

.bx-home-body{display:grid;grid-template-columns:minmax(310px,38%) 1fr;gap:16px;min-height:0}
.bx-hero-stage{position:relative;display:flex;flex-direction:column;justify-content:center;padding:12px 14px;border-radius:26px;background:radial-gradient(circle at 50% 30%,#27185c 0,#0d1236 62%,#070a20 100%);border:3px solid #4c5fd1;box-shadow:inset 0 0 40px rgb(0 0 0 / .6),0 10px 26px #0008;overflow:hidden;min-height:0}
.bx-hero-spotlight{position:absolute;left:50%;top:18%;width:140%;height:70%;transform:translateX(-50%);background:radial-gradient(ellipse at 50% 50%,rgb(255 210 60 / .16),transparent 68%);pointer-events:none}
.bx-hero-main{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:8px;height:100%;min-height:0}
.bx-hero-card-wrap{display:grid;place-items:center;flex:1;min-height:0;width:100%;padding:4px 0}
.bx-hero-card-wrap .bx-card{width:min(285px,42dvh,88%);max-height:100%}
.bx-hero-side{width:100%;display:grid;gap:7px;flex:none}
.bx-hero-speech{padding:8px 12px;border-radius:14px;background:#0a1034e6;border:2px solid #ffd21f;font-size:14.5px;font-weight:800;line-height:1.35;color:#fff6c4;text-align:center;min-height:42px;display:grid;place-items:center}
.bx-hero-speech.is-pop{animation:bx-pop-s .26s cubic-bezier(.22,1,.36,1)}@keyframes bx-pop-s{40%{transform:scale(1.04)}}
.bx-hero-meta{display:grid;gap:6px}
.bx-hero-label{text-align:center}.bx-hero-label b{display:block;font-size:16px;color:#fff}.bx-hero-label small{display:block;font-size:14px;color:#c7d5ff}
.bx-hero-bars{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.bx-hbar span{display:block;font-size:14px;font-weight:900;color:#dbe6ff;margin-bottom:3px;white-space:nowrap}
.bx-hbar-track{height:8px;border-radius:99px;background:#1a245c;overflow:hidden}
.bx-hbar-track i{display:block;height:100%;transform-origin:0 50%;border-radius:99px}
.bx-hbar-track .is-boss{background:linear-gradient(90deg,#ff2a55,#ffb800)}
.bx-hbar-track .is-dex{background:linear-gradient(90deg,#22c55e,#38bdf8)}
.bx-hero-nav{display:grid;grid-template-columns:56px 1fr 56px;gap:8px;align-items:center}
.bx-hero-arrow{min-width:52px;min-height:48px;padding:0;font-size:20px;border-radius:14px}
.bx-hero-fav{min-height:48px;padding:6px 10px;font-size:14.5px;border-radius:14px;background:#2b3a8a;border:2px solid #7289e8}
.bx-hero-fav.is-on{background:linear-gradient(180deg,#ffe066,#f59e0b);color:#3a1400;border-color:#fff5b8}

.bx-tiles{display:grid;gap:12px;grid-template:1.25fr 1.05fr .92fr / repeat(6,1fr);min-height:0}
.bx-tile{position:relative;overflow:hidden;padding:0;border-radius:22px;border:4px solid var(--c);background:#101950;grid-column:span 2;min-height:0;box-shadow:0 7px 0 #04071acc,inset 0 2px 0 #fff4}
.t-vs,.t-boss{grid-column:span 3}
.t-vs{--c:#ff5a3c}.t-boss{--c:#ff2a55;background-size:cover;background-repeat:no-repeat}.t-tower{--c:#10b981}.t-gacha{--c:#fbbf24}.t-shuffle{--c:#22d3ee}.t-cpu{--c:#3b82f6}.t-deck{--c:#22c55e}.t-book{--c:#f59e0b}
.bx-tile-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 24%;background-size:cover;background-repeat:no-repeat;transition:transform 200ms cubic-bezier(.25,1,.5,1)}
.bx-tile-boss-stand{position:absolute;right:0;bottom:0;width:82%;height:100%;object-fit:cover;object-position:50% 18%;z-index:1;pointer-events:none;filter:drop-shadow(0 8px 18px #000c);-webkit-mask-image:radial-gradient(ellipse 52% 66% at 60% 44%,#000 48%,transparent 96%);mask-image:radial-gradient(ellipse 52% 66% at 60% 44%,#000 48%,transparent 96%);transition:transform 220ms cubic-bezier(.25,1,.5,1)}
@media (hover:hover) and (pointer:fine){.bx-tile:hover .bx-tile-art{transform:scale(1.04)}.bx-tile:hover .bx-tile-boss-stand{transform:scale(1.05)}}
.bx-tile-chip{position:absolute;right:10px;top:9px;z-index:3;padding:4px 11px;border-radius:99px;background:#070c26eb;border:2px solid var(--c);color:#fff;font-size:12.5px;font-weight:900;box-shadow:0 4px 10px #0009}
.bx-tile-pack-badge{position:absolute;left:10px;top:9px;z-index:3;padding:4px 11px;border-radius:99px;background:linear-gradient(180deg,#ffe066,#f59e0b);border:2px solid #fff7b8;color:#3a1400;font-size:13px;font-weight:900;box-shadow:0 4px 10px #000a;animation:bx-pulse 1.3s infinite}
.bx-tile-text{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:28px 14px 11px;text-align:left;background:linear-gradient(transparent,#060a1ff2 50%)}
.bx-tile-text b{display:block;font-size:clamp(18px,2.1vw,26px);font-weight:900;text-shadow:0 2px 6px #000}
.t-shuffle .bx-tile-text b{font-size:clamp(16px,1.85vw,23px);line-height:1.12}
.bx-tile-text small{font-size:clamp(12px,1.3vw,15px);color:#dbe6ff}

/* ================================= 試合準備（シンプル1タップ＋折りたたみ詳細＋ハンデ） ================================= */
.bx-setup{display:grid;grid-template-rows:auto 1fr auto;gap:10px;padding:max(14px,env(safe-area-inset-top,14px)) max(20px,env(safe-area-inset-right,20px)) max(16px,env(safe-area-inset-bottom,16px)) max(20px,env(safe-area-inset-left,20px))}
.bx-bar{display:flex;align-items:center;gap:16px}.bx-bar h2{margin:0;font-size:26px;font-weight:900}
.bx-setup-body{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-content:start;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding-bottom:8px}
.bx-setup-body .bx-btn{touch-action:pan-y}
.bx-setup-hero{grid-column:1/-1;display:grid;gap:10px;padding:12px 16px;border-radius:20px;background:linear-gradient(135deg,#182468,#28175a);border:2.5px solid #ffd21f}
.bx-setup-chips{display:flex;flex-wrap:wrap;gap:7px}
.bx-setup-chips span{padding:5px 12px;border-radius:99px;background:#090f30e0;border:1.5px solid #5972d9;font-size:14px;font-weight:900;color:#eef3ff}
.bx-setup-quick-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.bx-detail-toggle{flex:1 1 240px;min-height:52px;font-size:17px;border:2px solid #6e86e6}
.bx-detail-toggle.is-open{background:#4338ca;border-color:#ffd21f}
.bx-hc-wrap{display:grid;gap:8px}
.bx-hc-who{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bx-hc-who-lbl{font-size:15px;font-weight:900;color:#ffe87a;white-space:nowrap}
.bx-hc-who-btns{flex:1;min-width:240px;margin-top:0!important}
.bx-choice.is-hc-p1.is-on{border-color:#60a5fa;background:#1d4ed8}
.bx-choice.is-hc-p2.is-on{border-color:#fdba74;background:#c2410c}

.bx-group{padding:10px 14px 14px;border-radius:20px;background:#090e2eb8;border:1.5px solid #2b3e96;min-width:0}
.bx-group.is-wide{grid-column:1/-1}.bx-group h3{margin:0 0 8px;font-size:18px;font-weight:900}
.bx-pl.p1{box-shadow:inset 0 0 0 3.5px #2f8bff}.bx-pl.p2{box-shadow:inset 0 0 0 3.5px #ff8a1f}
.bx-pl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap}.bx-pl-head h3{margin:0}
.bx-pl-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.bx-btn.is-auto-best{min-height:48px;padding:6px 12px;font-size:14px;border-radius:14px;background:linear-gradient(180deg,#f59e0b,#b45309);border:2px solid #fde68a}
.bx-pl-title{min-height:48px;padding:6px 14px;border-radius:99px;background:linear-gradient(90deg,#2b3c96,#5a2794);border:2px solid #ffd21f;font-size:14px;box-shadow:0 3px 0 #0007}

.bx-choices{display:grid;gap:10px}.bx-choices.is-2{grid-template-columns:1fr 1fr}.bx-choices.is-3{grid-template-columns:repeat(3,1fr)}.bx-choices.is-rules{grid-template-columns:repeat(4,1fr)}.bx-choices+.bx-choices{margin-top:10px}
.bx-choices.is-decks{grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}
.bx-choice{position:relative;min-width:0;padding:8px 10px;border:3.5px solid transparent;background:#243588}.bx-choice b{font-size:16.5px}.bx-choice small{font-size:13px;color:#d5ddff}
.bx-choice.is-on{border-color:#ffd21f;background:#4e34bd;box-shadow:0 5px 0 #0008,0 0 14px #ffd21f66}.bx-choice.is-spin{border-color:#fff;background:#ff5a3c}
.bx-choice.is-lvl-extreme.is-on{border-color:#ff4d6d;background:linear-gradient(180deg,#7a1036,#450920)}
.bx-choice.is-deck{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 9px;min-height:64px}
.bx-deck-art{width:40px;height:52px;object-fit:cover;object-position:50% 20%;border-radius:7px;flex:none}
.bx-deck-meta{min-width:0;display:grid;gap:2px}.bx-slot-num{font-style:normal;font-size:11.5px;font-weight:900;color:#ffe45c}
.bx-deck-name{font-size:13px;line-height:1.25;white-space:normal;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}

/* 全10体ボス選択グリッド */
.bx-boss-wrap{display:grid;gap:8px}
.bx-boss-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
.bx-choice.is-boss{padding:0 0 7px;overflow:hidden;display:flex;flex-direction:column;align-items:stretch;text-align:center;min-height:0}
.bx-boss-thumb{position:relative;width:100%;aspect-ratio:16/10;overflow:hidden;margin-bottom:5px;background:#120624}
.bx-boss-pick{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 26%}
.bx-bnum{position:absolute;left:5px;top:5px;padding:2px 7px;border-radius:99px;background:#070b1fe0;font-size:11px;font-weight:900}
.bx-bclear{position:absolute;right:5px;top:5px;padding:2px 7px;border-radius:99px;font-size:11px;font-weight:900;color:#fff;box-shadow:0 2px 6px #000a}
.bx-bclear.is-norm{background:#16a34a}.bx-bclear.is-hard{background:#ea580c}.bx-bclear.is-ex{background:linear-gradient(90deg,#dc2626,#9333ea)}
.bx-bcard-own,.bx-bcard-get{position:absolute;left:5px;bottom:5px;padding:2px 7px;border-radius:99px;font-size:10.5px;font-weight:900;box-shadow:0 2px 6px #000a}
.bx-bcard-own{background:#ffb800;color:#2b0a00}.bx-bcard-get{background:#be123c;color:#fff}
.bx-bname{padding:0 5px;font-size:13px!important;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bx-bmeta{padding:0 4px;font-size:11.5px!important;color:#c7d4ff}
.bx-boss-sub{padding:6px 12px;border-radius:12px;background:#141e5ccc;font-size:14px;font-weight:800;color:#ffe87a;text-align:center}

.bx-today{position:absolute;right:6px;top:-9px;padding:2px 10px;border-radius:99px;background:#ff3d6e;font-size:12px;font-style:normal}.bx-choice.is-roulette{background:linear-gradient(120deg,#ff3d6e,#a23dff)}
.bx-setup-foot{display:grid;place-items:center}

/* ================================= バトル＆クロスタワー帯 ================================= */
.bx-battle{--p1:#2f8bff;--p2:#ff8a1f}
/* カメラ対象ラッパー＆シネマティック層の最小ベース定義（詳細度0で style.css の装飾を最優先） */
:where(.bx-cam-stage){position:absolute;inset:0;z-index:1;overflow:hidden;transform-origin:50% 50%;pointer-events:none}
:where(.bx-cam-stage .bx-field){pointer-events:auto}
:where(.bx-drama-vignette){position:absolute;inset:0;z-index:7;pointer-events:none}
:where(.bx-cinema-bars){position:absolute;inset:0;z-index:7;pointer-events:none}
.bx-arena-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.62)}
.bx-arena-bg.is-boss-overlay{opacity:0;transition:opacity 420ms ease-out;pointer-events:none}
.bx-battle.is-boss-descent-bg .bx-arena-bg.is-boss-overlay{opacity:.95}

.bx-tower-bar{position:absolute;left:16px;right:16px;top:100px;z-index:6;display:flex;align-items:center;gap:10px;pointer-events:none}
.bx-tw-floor{flex:none;display:inline-flex;align-items:center;gap:7px;padding:6px 14px;border-radius:99px;background:#0a1138eb;border:2.5px solid #10b981;font-size:15px;font-weight:900;box-shadow:0 4px 12px #0009}
.bx-tw-floor.is-boss{border-color:#ffd21f;background:linear-gradient(90deg,#4a1040ee,#25104dee);color:#ffe87a}
.bx-tw-daily{font-style:normal;padding:1px 8px;border-radius:99px;background:#f59e0b;color:#3a1400;font-size:12px}
.bx-tw-relics{display:flex;align-items:center;gap:6px;overflow-x:auto;overscroll-behavior:contain;pointer-events:auto;padding:2px 0;max-width:100%;touch-action:pan-x}
.bx-tw-relic{display:inline-flex;align-items:center;gap:4px;min-height:48px;min-width:auto;padding:4px 12px;border-radius:99px;background:#121b54eb;border:2px solid #60a5fa;font-size:13px;white-space:nowrap;box-shadow:0 3px 0 #0007}
.bx-tw-relic.is-rel-rare{border-color:#c084fc;background:#26145ceb}
.bx-tw-relic.is-rel-legend{border-color:#ffd21f;background:linear-gradient(90deg,#4a2800eb,#3d124ceb);color:#ffe87a}
.bx-tw-relic small{font-size:12px;font-weight:900}
.bx-tw-no-relic{padding:5px 12px;border-radius:99px;background:#0a1138b8;font-size:12px;font-weight:800;color:#b8c7ff}

.bx-field{position:absolute;left:0;right:0;z-index:1}.bx-slots{position:absolute;inset:8px 0;display:flex;align-items:center;justify-content:center;gap:clamp(14px,3vw,48px)}
.bx-slot{position:relative;height:100%;max-height:300px;aspect-ratio:5/7;flex:none}.bx-slot-card{position:absolute;inset:0;border-radius:14px;border:3px dashed #fff5;background:#0a0f2e66}.bx-slot-card:not(:empty){border-color:transparent;background:none}.bx-slot-card.is-front{z-index:6}
.bx-slot.p1 .bx-slot-card:empty{border-color:var(--p1)}.bx-slot.p2 .bx-slot-card:empty{border-color:var(--p2)}
.bx-slot-card .bx-card{height:100%;width:auto}
/* 場に出たカードは元のパワー数字を隠し、カード外側の大きい計算パワー1つだけを見せて名前を守る（P1-9） */
.bx-slot-card .bx-card .bx-power{display:none}

.is-landing:not(.is-land-slam){animation:bx-land .28s cubic-bezier(.18,.92,.32,1.18)}
@keyframes bx-land{0%{transform:translateY(56px) scale(1.32) rotate(-6deg);opacity:0}68%{transform:translateY(-2px) scale(1.18,.84);opacity:1}100%{transform:none;opacity:1}}
.is-lose{filter:grayscale(.65) brightness(.72)}.is-evo{filter:brightness(1.45) drop-shadow(0 0 18px #ffd21f)}
.bx-slot-card.is-cracked::before{content:"";position:absolute;inset:0;z-index:5;pointer-events:none;background:linear-gradient(125deg,transparent 46%,rgb(255 255 255 / .92) 48%,rgb(255 80 60 / .85) 50%,transparent 53%),linear-gradient(52deg,transparent 44%,rgb(255 255 255 / .8) 46%,transparent 49%);clip-path:polygon(12% 0,92% 14%,100% 78%,58% 100%,0 84%,18% 32%);animation:bx-in .12s}
.bx-slot-card.is-shield::after{content:"🛡️";position:absolute;inset:-10px;z-index:4;display:grid;place-items:center;font-size:90px;border-radius:24px;background:#35b8ff55;border:5px solid #9be6ff;animation:bx-in .15s}
.bx-stamp{position:absolute;left:-6%;right:-6%;top:42%;z-index:2;padding:6px 0;background:#ffd21f;color:#3a1500;font-size:max(13px,13cqw);font-weight:900;text-align:center;transform:rotate(-9deg)}

/* 大きい計算後パワー1つだけをカード外側上部へ綺麗に配置（P1-9）。横の対面はカード横へ配置してゲージ重なり0%（検見高2） */
.bx-pow{position:absolute;left:50%;top:-34px;transform:translateX(-50%);z-index:7;padding:0 12px;border-radius:99px;font-size:44px;font-weight:900;font-style:italic;line-height:1;color:#fff;paint-order:stroke fill;-webkit-text-stroke:9px #a30d2b;font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap}
.bx-pow:empty{display:none}
.bx-pow.pop{animation:bx-pop .26s}@keyframes bx-pop{40%{transform:translateX(-50%) scale(1.32)}}
@keyframes bx-pop-side{40%{transform:scale(1.24)}}
@media (orientation:landscape){
  [data-layout=face] .bx-pow{left:calc(100% + 12px);top:4px;transform:none;padding:0 6px;font-size:36px;-webkit-text-stroke:7px #a30d2b}
  [data-layout=face] .bx-pow.pop{animation:bx-pop-side .26s}
  [data-layout=face] .bx-slot .bx-tags{top:52px}
}

.bx-tags{position:absolute;top:8px;z-index:7;display:grid;gap:5px;width:max-content;max-width:min(220px,32vw);pointer-events:none}.bx-slots>.bx-slot:nth-child(2) .bx-tags{right:calc(100% + 10px);justify-items:end}.bx-slots>.bx-slot:nth-child(4) .bx-tags{left:calc(100% + 10px)}
.bx-tags span{padding:4px 12px;border-radius:99px;background:#0a0f2eeb;border:2px solid #8fb4ff;font-size:15px;font-weight:900;max-width:92%;white-space:normal;word-break:break-word;line-height:1.2;animation:bx-in .2s}.bx-tags .gold{border-color:#ffd21f;color:#ffe45c}.bx-tags .red{border-color:#ff5a3c;color:#ffb8a8}.bx-tags .purple{border-color:#c084fc;color:#efd4ff}.bx-tags .boss{border-color:#ffb800;background:#3a0720ee;color:#fff2a6}.bx-tags .od{border-color:#38f9d7;background:linear-gradient(90deg,#4f1569ee,#b45309ee);color:#fff8c4}
.bx-mid{display:grid;justify-items:center;gap:6px;min-width:96px}.bx-vs{font-size:44px;font-weight:900;font-style:italic;color:#ffd21f;paint-order:stroke;-webkit-text-stroke:8px #7a1200;line-height:1}.bx-turn{padding:4px 12px;border-radius:99px;background:#0a0f2ecc;font-size:17px;font-weight:900;white-space:nowrap}.is-flip{transform:rotate(180deg)}
.bx-sum{font-size:34px;font-weight:900;color:#ffe45c;line-height:1;white-space:nowrap}
.bx-bridge{position:absolute;left:50%;top:50%;width:min(56%,560px);height:34px;margin-top:-17px;transform:translateX(-50%) scaleX(0);border-radius:99px;opacity:0;background:linear-gradient(90deg,#2f8bff,#fff,#ff5cd6,#fff,#ff8a1f);filter:blur(5px)}.bx-bridge.is-on{opacity:.9;transform:translateX(-50%) scaleX(1);transition:transform .3s}
.bx-bridge.is-boss{background:linear-gradient(90deg,#ff1e56,#ffb800,#fff6b8,#ffb800,#ff1e56)}
.bx-bridge.is-od{background:linear-gradient(90deg,#ff2e63,#ffd700,#38f9d7,#3fc8ff,#c77dff)}

.bx-banner{position:absolute;inset:0;z-index:8;display:none;pointer-events:none}.bx-banner.is-on{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px}.bx-banner.is-skip{pointer-events:auto;cursor:pointer}
.bx-banner-line{width:130%;padding:14px 0;text-align:center;background:linear-gradient(90deg,transparent,#c2102ee6 25%,#ff7a00e6 50%,#c2102ee6 75%,transparent);animation:bx-slash .2s cubic-bezier(.2,.9,.3,1)}@keyframes bx-slash{from{transform:translateX(-50%) scaleY(.2);opacity:0}}.bx-banner-line.is-flip{animation:none}
.bx-banner b{display:block;font-size:clamp(32px,6vw,68px);font-weight:900;font-style:italic;line-height:1.1;paint-order:stroke;-webkit-text-stroke:10px #3a0010}.bx-banner small{font-size:24px;font-weight:900}
.bx-banner.is-small b{font-size:38px}.bx-banner.is-shield .bx-banner-line{background:linear-gradient(90deg,transparent,#0a5cff 30%,#35d0ff 50%,#0a5cff 70%,transparent)}.bx-banner.is-boss .bx-banner-line{background:linear-gradient(90deg,transparent,#3b0a5c 25%,#8a1fd0 50%,#3b0a5c 75%,transparent)}
.bx-banner.is-gimmick .bx-banner-line{background:linear-gradient(90deg,transparent,#4c0866f0 22%,#b91c5cf0 50%,#4c0866f0 78%,transparent)}
.bx-side{position:absolute;left:24px;top:50%;z-index:9;transform:translateY(-50%)}
.bx-pause{position:relative;width:76px;height:76px;border:0;border-radius:50%;background:#0a0f2e;color:#fff;font:inherit;font-weight:900;touch-action:none;line-height:1.1}.bx-pause span{font-size:22px}.bx-pause small{display:block;font-size:14px;margin-top:1px}
.bx-pause::before{content:"";position:absolute;inset:-6px;border-radius:50%;background:conic-gradient(#ffd21f calc(var(--bx-ring)*1turn),#fff3 0);-webkit-mask:radial-gradient(closest-side,transparent 82%,#000 84%);mask:radial-gradient(closest-side,transparent 82%,#000 84%)}.bx-pause.is-hold::before{--bx-ring:1;transition:--bx-ring 1.2s linear}
.bx-info2{position:absolute;right:20px;z-index:2;display:grid;justify-items:end;gap:6px;pointer-events:none}.bx-chart,.bx-rule{padding:5px 12px;border-radius:99px;background:#0a0f2ecc;font-size:14px;font-weight:900;white-space:nowrap}.bx-rule{background:#c2102e}

.bx-zone{position:absolute;z-index:5;display:flex;flex-direction:column;gap:8px;padding:8px 24px 20px;background:linear-gradient(#0a0f2e99,#0a0f2ee6);border-top:5px solid var(--c)}.bx-zone.p1{--c:var(--p1)}.bx-zone.p2{--c:var(--p2)}
.bx-hudwrap{position:relative;flex:none}.bx-hud{position:relative;display:flex;align-items:center;gap:12px;min-height:72px;flex-wrap:wrap}
.bx-ava{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:var(--c);font-size:28px;flex:none}
.bx-col{display:grid;gap:5px}.bx-col.is-wide{width:154px}.bx-pname{font-size:16px}
.bx-pips{display:flex;gap:2px}.bx-pips span{font-size:20px;line-height:1.1;width:23px;text-align:center}.bx-pips .off{opacity:.45}.bx-pips .pop{animation:bx-heart .5s}@keyframes bx-heart{30%{transform:scale(1.9)}}
.bx-pips.is-orb{gap:4px;min-height:22px}.bx-pips.is-orb span{width:21px;height:21px;border-radius:50%;background:radial-gradient(circle at 35% 28%,#e0f8ff,#1e8bff 50%,#0a2c9c);box-shadow:0 0 8px #3fa9ff}.bx-pips.is-orb .off{background:#1c2660;box-shadow:none}.bx-pips.is-orb .plus{background:radial-gradient(circle at 35% 28%,#fff,#5ff5ff 50%,#0aa5b8);box-shadow:0 0 12px #5ff5ff}

/* 2段階ゲージ（100%赤橙 → 200%金虹オーバードライブ） */
.bx-gauge{position:relative;height:26px;border-radius:99px;overflow:hidden;background:#1c2660;border:2px solid #3c4ea8}
.bx-gauge i{position:absolute;inset:0;transform-origin:0 50%;transition:transform .3s}
.bx-gauge .bx-g1{background:linear-gradient(90deg,#ff3414,#ffb300)}
.bx-gauge .bx-g2{background:linear-gradient(90deg,#ffd700,#ff4d6d,#38f9d7,#c77dff)}
.bx-gauge::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 33%,#0a0f2e 33% 35%,transparent 35% 66%,#0a0f2e 66% 68%,transparent 68%)}
.bx-gauge span{position:absolute;inset:0;z-index:1;display:grid;place-items:center;padding:0 6px;font-size:11.5px;font-weight:900;letter-spacing:-.02em;text-shadow:0 0 4px #000,0 0 2px #000;white-space:nowrap}
.bx-gauge.is-full{border-color:#ff9f1c;box-shadow:0 0 14px #ff7a00}
.bx-gauge.is-od{border-color:#fff5a8;box-shadow:0 0 18px #ffd700,0 0 28px #ff2e63;animation:bx-pulse 1.1s infinite}

.bx-marks{display:flex;align-items:center;gap:4px;min-height:24px;font-size:18px;line-height:1.2;white-space:nowrap}
.bx-marks .is-slot{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;border:1.5px dashed #7f93df;font-size:10px;color:#7f93df}
.bx-marks small{font-size:12px;color:#aebcf5}
.bx-acts{display:flex;gap:10px;margin-left:auto}.bx-act{min-width:154px;height:72px;padding:4px 10px;border-radius:20px;animation:bx-pulse 1s infinite}.bx-act b{font-size:18px}.bx-act small{font-size:12px}
.bx-act.is-burst{background:linear-gradient(#ff8a1f,#d01212)}
.bx-act.is-burst.is-od{background:linear-gradient(110deg,#ff2e63,#ffd700 40%,#38f9d7 75%,#a23dff);color:#1a0526;text-shadow:0 1px 0 rgb(255 255 255 / .75)}
.bx-act.is-burst.is-on{animation:none;box-shadow:0 0 0 5px #fff,0 0 26px #ff7a00}
.bx-act.is-fusion{background:linear-gradient(100deg,#ff3d6e,#ffb300 30%,#16a34a 55%,#1e8bff 78%,#a23dff);text-shadow:0 0 5px #000,0 0 3px #000}
.bx-ready{margin-left:auto;padding:12px 26px;border-radius:99px;background:#ffd21f;color:#3a1500;font-size:22px;font-weight:900}
.bx-cpu-name{font-size:19px}.bx-cpu-hand{font-size:18px;font-weight:900}
.bx-hand{--hgap:12px;--hpad:24px;flex:1;min-height:0;display:flex;justify-content:center;align-items:center;gap:var(--hgap);padding-top:var(--hpad);container-type:size}
.bx-hand .bx-card{width:min(max(44px,calc((100cqw - (var(--n) - 1)*var(--hgap))/var(--n))),max(44px,calc((100cqh - var(--hpad))*5/7)));transition:transform 160ms cubic-bezier(.22,1,.36,1),opacity 180ms ease-out}.bx-hand .is-poor .bx-card-in{filter:brightness(.5) saturate(.5)}.bx-hand .is-sel{transform:translateY(-10px);outline:5px solid #ffd21f;border-radius:12px}.bx-card.is-drag{transition:none!important;z-index:20}.bx-card.is-armed{outline:6px solid #5ff58a;border-radius:12px}
@media (hover:hover) and (pointer:fine){.bx-hand .bx-card:not(.is-poor):not(.is-drag):not(.is-sel):hover{transform:translateY(-6px)}}
.is-wait .bx-hand{opacity:.55}.is-wait .bx-hand .bx-card{pointer-events:none}
.is-guard .bx-hand .bx-card:not(.is-peek)::after,.is-guard .bx-preview:not(.is-peek):not(.is-pick)>.bx-card::after{content:"🛡️";position:absolute;inset:0;z-index:4;display:grid;place-items:center;border-radius:12px;background:#17227af2;border:3px solid #8fb4ff;font-size:44px}.is-guard .bx-hand .bx-card:not(.is-peek) .bx-badge{display:none}.is-guard .bx-preview:not(.is-peek):not(.is-pick) .bx-pv-text{visibility:hidden}
/* drawPreviewを中央対戦エリア内に収めてハートやちょうひっさつボタンと非干渉にする（N-11） */
.bx-pop{position:absolute;left:0;right:0;bottom:calc(100% + 10px);z-index:15;pointer-events:none}.bx-pop>.bx-toast{top:auto;bottom:16px}
.bx-preview{pointer-events:auto;display:flex;align-items:center;gap:14px;height:var(--pv,220px);max-width:680px;margin:0 auto;padding:10px 14px;border-radius:22px;background:#121b58f7;border:4px solid #ffd21f;box-shadow:0 10px 30px #000a;animation:bx-up .16s}@keyframes bx-up{from{transform:translateY(30px);opacity:0}}
.bx-preview>.bx-card{height:100%;width:auto}.bx-pv-text{flex:1;min-width:0}.bx-pv-name{font-size:18px}.bx-pv-pow{font-size:28px;font-weight:900;font-style:italic;color:#ffe45c;line-height:1.18}.bx-pv-pow.is-od{color:#7af8ff;text-shadow:0 0 12px #ffd700}
.bx-pv-hint{display:inline-block;margin:2px 0 4px;padding:3px 10px;border-radius:99px;font-size:13px;font-weight:900}
.bx-pv-hint.is-good{background:#14532d;color:#bbf7d0;border:1.5px solid #4ade80}
.bx-pv-hint.is-warn{background:#7c2d12;color:#fed7aa;border:1.5px solid #fb923c}
.bx-pv-hint.is-boss{background:#4c0519;color:#fde68a;border:1.5px solid #fbbf24}
.bx-pv-skill{display:block;font-size:16px}.bx-pv-text p{margin:2px 0 0;font-size:15px;font-weight:700;line-height:1.35}
.bx-pv-btns{display:grid;gap:10px;flex:none;width:154px}.bx-go{min-height:68px;font-size:24px}.bx-go:disabled{font-size:16px}
.bx-preview.is-pick{justify-content:space-between}.bx-pick-list{display:flex;gap:12px;flex:1;min-width:0;height:100%;overflow-x:auto;touch-action:pan-x}.bx-pick{display:flex;align-items:center;gap:10px;flex:0 0 auto;min-width:220px;max-width:320px;height:100%;padding:6px;text-align:left}.bx-pick .bx-card{height:100%;width:auto}.bx-pick span b{font-size:16px}

[data-layout=face] .bx-field{top:34%;height:32%}[data-layout=face] .bx-zone{left:0;right:0;height:34%;--pv:min(210px,26dvh)}[data-layout=face] .bx-zone.p1{bottom:0}[data-layout=face] .bx-zone.p2{top:0}[data-layout=face] .bx-hud{max-width:860px;margin:auto}
[data-layout=face] .bx-slot.p2{transform:rotate(180deg)}[data-layout=face] .bx-slot.p2 .bx-tags{right:auto;left:calc(100% + 10px);justify-items:start}[data-layout=face] .bx-info2{bottom:calc(34% + 14px)}[data-layout=face] .bx-info2.is-flip{bottom:auto;right:auto;left:20px;top:calc(34% + 14px)}
[data-layout=side] .bx-field{top:20px;height:calc(58% - 28px)}[data-layout=side] .bx-zone{height:42%;bottom:0;width:50%;--pv:min(220px,28dvh)}[data-layout=side] .bx-zone.p1,[data-layout=coop] .bx-zone.p1{left:0;padding-right:14px}[data-layout=side] .bx-zone.p2,[data-layout=coop] .bx-zone.p2{right:0;padding-left:14px}
[data-layout=side] .bx-side,[data-layout=coop] .bx-side{top:auto;left:auto;right:24px;top:58px}[data-layout=side] .bx-info2,[data-layout=coop] .bx-info2{right:auto;left:24px;top:24px;justify-items:start}
[data-layout=cpu] .bx-zone.p1{left:0;right:0;bottom:0;height:40%;--pv:min(220px,28dvh)}[data-layout=cpu] .bx-zone.p2{left:0;right:0;top:0;padding:18px 24px 6px;border-top:0;border-bottom:5px solid var(--c)}[data-layout=cpu] .bx-field{top:106px;bottom:calc(40% + 8px)}[data-layout=cpu].is-tower .bx-field{top:148px}[data-layout=cpu] .bx-hud{max-width:900px;margin:auto;width:100%}[data-layout=cpu] .bx-side{top:38%}[data-layout=cpu] .bx-info2{top:114px}[data-layout=cpu].is-tower .bx-info2{top:150px}
[data-layout=coop] .bx-field{inset:0 0 40% 0}[data-layout=coop] .bx-zone{height:40%;bottom:0;width:50%;--pv:min(220px,28dvh)}[data-layout=coop] .bx-slots{inset:auto 0 6px;height:34%}

/* 協力ボス：ボスごとの顔縦位置調整＋攻撃予告は左上チームライフ下へ非干渉配置（N-4） */
.bx-boss{position:absolute;inset:0;overflow:hidden;background:#12051f}.bx-boss-img{position:absolute;left:0;right:0;top:var(--boss-top,56px);width:100%;height:calc(100% - var(--boss-top,56px));object-fit:cover;object-position:var(--boss-pos,50% 16%);transform-origin:50% 80%;-webkit-mask-image:linear-gradient(180deg,transparent 0%,#000 10%,#000 100%);mask-image:linear-gradient(180deg,transparent 0%,#000 10%,#000 100%);animation:bx-breathe 4s ease-in-out infinite}@keyframes bx-breathe{50%{transform:scale(1.035) translateY(-6px)}}
.bx-boss.is-hazard .bx-boss-img{animation-duration:1.8s}
.bx-boss-img.is-hit{animation:bx-hit .5s}@keyframes bx-hit{0%{filter:brightness(2.4)}15%{transform:translate(-22px,8px)}35%{transform:translate(18px,-6px)}55%{transform:translate(-12px,4px)}75%{transform:translate(6px,0)}}
.bx-boss::after{content:"";position:absolute;inset:0;background:linear-gradient(#070b1f88,transparent 24%,transparent 62%,#070b1fd9)}.bx-boss.is-angry::after{background:linear-gradient(#ff140055,transparent 38%,#5c0010d9)}.bx-boss.is-gimmick-warn::after{background:radial-gradient(circle at 50% 45%,transparent 48%,rgb(126 34 206 / .48) 100%)}.bx-boss.is-dead .bx-boss-img{transition:opacity 1s;opacity:0}
.bx-boss-hazard{display:none;position:absolute;top:0;bottom:0;width:22px;z-index:2;background:repeating-linear-gradient(-45deg,#dc2626 0 14px,#111 14px 28px);opacity:.88;pointer-events:none;animation:bx-haz-scroll 1.2s linear infinite}
.bx-boss-hazard.is-left{left:0}.bx-boss-hazard.is-right{right:0}
.bx-boss.is-hazard .bx-boss-hazard{display:block}
@keyframes bx-haz-scroll{to{background-position:0 40px}}

.bx-boss-top{position:absolute;left:50%;top:12px;z-index:3;width:min(620px,54%);transform:translateX(-50%);display:grid;gap:5px;pointer-events:none}.bx-boss-name{display:flex;justify-content:space-between;align-items:end;font-size:20px;text-shadow:0 0 6px #000,0 0 3px #000}.bx-boss-name small{font-size:16px;font-weight:900}
.bx-hp{position:relative;height:28px;border-radius:99px;overflow:hidden;background:#2a0b1a;border:3px solid #fff}.bx-hp i{position:absolute;inset:0;transform-origin:0 50%;background:linear-gradient(#ff7a5c,#d01212);transition:transform .25s}.bx-hp .lag{background:#ffe45c;transition:transform .5s}.bx-hp::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:3px;background:#fff9}.bx-hp span{position:absolute;inset:0;z-index:1;display:grid;place-items:center;font-size:15px;font-weight:900;text-shadow:0 0 4px #000,0 0 3px #000}

.bx-boss-intel{position:absolute;left:16px;top:68px;z-index:4;display:grid;gap:6px;justify-items:start;max-width:min(340px,31%);pointer-events:none}
.bx-team{padding:6px 14px 8px;border-radius:18px;background:#0a0f2ecc}.bx-team small{font-size:15px;font-weight:900}.bx-team .bx-pips span{font-size:24px;width:28px}[data-layout=coop] .bx-chart{font-size:13px}
.bx-tele{justify-self:start;padding:6px 14px;border-radius:16px;background:#fff;color:#7a1200;font-size:15px;font-weight:900;line-height:1.25;text-align:left;max-width:100%;white-space:normal}.bx-tele:empty{display:none}.bx-tele.is-heavy{background:#ffd21f;border:3px solid #dc2626;animation:bx-pulse 1s infinite}.bx-tele.is-gimmick{background:#f3e8ff;color:#581c87;border:2px solid #c084fc}
.bx-gimmick-hint{justify-self:start;padding:4px 12px;border-radius:14px;background:#1e0b38eb;border:1.5px solid #e9d5ff;color:#fef08a;font-size:13px;font-weight:900;line-height:1.25;text-align:left;max-width:100%;white-space:normal}.bx-gimmick-hint:empty{display:none}
.bx-next{justify-self:start;padding:3px 12px;border-radius:14px;background:#0a0f2ed4;color:#d5ddff;font-size:13px;font-weight:900;line-height:1.25;text-align:left;max-width:100%;white-space:normal}.bx-next:empty{display:none}
.bx-plan{justify-self:center;display:grid;gap:4px;min-width:260px;padding:6px 16px;border-radius:16px;background:#0a0f2ef2;border:3px solid #ffb3a8}.bx-plan:empty{display:none}
.bx-plan-row{display:flex;justify-content:space-between;align-items:baseline;gap:14px;font-size:20px;white-space:nowrap}.bx-plan-row small{font-size:16px;font-weight:900;color:#ffb3a8}
.bx-plan-bar{height:9px;border-radius:99px;background:#242d5e;overflow:hidden}.bx-plan-bar i{display:block;height:100%;transform-origin:0 50%;background:linear-gradient(90deg,#ef4444,#f97316);transition:transform 200ms}
.bx-plan.is-mid{border-color:#fbbf24}.bx-plan.is-mid .bx-plan-row small{color:#fde68a}.bx-plan.is-mid .bx-plan-bar i{background:linear-gradient(90deg,#f59e0b,#fde047)}
.bx-plan.is-good{border-color:#4ade80;box-shadow:0 0 18px rgb(74 222 128 / .45)}.bx-plan.is-good .bx-plan-row small{color:#86efac}.bx-plan.is-good .bx-plan-bar i{background:linear-gradient(90deg,#22c55e,#bef264)}
.bx-plan.is-pop{animation:bx-pop-s .28s}

/* 対面モード奥向き必殺・合体ミラーカットイン（N-12） */
.bx-face-mirror-cutin{position:absolute;left:50%;top:max(14px,env(safe-area-inset-top,14px));transform:translateX(-50%) rotate(180deg);z-index:20;pointer-events:none;padding:8px 24px;border-radius:18px;background:linear-gradient(90deg,#c2102ef0,#ff7a00f0,#c2102ef0);border:3px solid #ffe45c;box-shadow:0 8px 24px #000c;text-align:center;max-width:min(86vw,540px)}
.bx-face-mirror-cutin.is-boss{left:auto;right:max(12px,env(safe-area-inset-right,12px));top:max(8px,env(safe-area-inset-top,8px));transform:rotate(180deg);padding:6px 16px;background:linear-gradient(90deg,#2a041af2,#8a1c3bf2,#2a041af2);border-color:#ffb800;max-width:min(42vw,320px)}
@media (max-width:1100px){.bx-face-mirror-cutin.is-boss{top:max(6px,env(safe-area-inset-top,6px));padding:4px 12px;border-width:2px}.bx-face-mirror-cutin.is-boss b{font-size:clamp(15px,2.1vw,20px)}.bx-face-mirror-cutin.is-boss small{display:none}}
.bx-face-mirror-cutin.is-od{background:linear-gradient(90deg,#4f1569f2,#0d9488f2,#b45309f2);border-color:#7af8ff}
.bx-face-mirror-cutin b{display:block;font-size:clamp(20px,3.2vw,32px);font-weight:900;font-style:italic;color:#fff7b0;text-shadow:0 2px 6px #000;line-height:1.15}
.bx-face-mirror-cutin small{display:block;font-size:clamp(13px,1.8vw,18px);font-weight:900;color:#fff;margin-top:2px}

.bx-fusion{position:absolute;inset:0;display:grid;place-items:center;background:#04061ab3;animation:bx-in .15s}#cutin-layer.is-skip{pointer-events:auto}
.bx-fusion.is-lr-fusion{background:#02020ae6}
.bx-fusion>*{grid-area:1/1}.bx-fusion .mat{width:min(30vw,38vh)}.bx-fusion .m0{animation:bx-m0 .72s cubic-bezier(.7,0,.9,.5) both}.bx-fusion .m1{animation:bx-m1 .72s cubic-bezier(.7,0,.9,.5) both}
@keyframes bx-m0{from{transform:translateX(-70vw) rotate(-24deg)}40%{transform:translateX(-24vw) rotate(-8deg)}to{transform:translateX(-4vw)}}@keyframes bx-m1{from{transform:translateX(70vw) rotate(24deg)}40%{transform:translateX(24vw) rotate(8deg)}to{transform:translateX(4vw)}}
.bx-fusion:has(.bx-cross){background:none}.bx-cross{width:100%;height:100%;opacity:.5;background:linear-gradient(90deg,transparent 46%,#ffe45c 49%,#fff 50%,#ffe45c 51%,transparent 54%);animation:bx-beam .5s}@keyframes bx-beam{from{transform:scaleX(0)}}
.bx-fusion .ur{width:min(62vw,58vh);filter:drop-shadow(0 0 40px #ff9cf0);animation:bx-ur .34s cubic-bezier(.2,.9,.3,1.3)}@keyframes bx-ur{from{transform:scale(2.4);opacity:0}}

/* ================================= 縦向きタブレット・小画面対応 ================================= */
@media (orientation:portrait){
  .bx-home{gap:10px;padding:max(12px,env(safe-area-inset-top,12px)) 14px max(14px,env(safe-area-inset-bottom,14px))}
  .bx-home-head{gap:8px}.bx-stats{order:3;margin:0;width:100%;justify-content:flex-start}.bx-home-actions{margin-left:auto}
  .bx-hbtn{min-width:60px;height:52px;padding:3px 6px}.bx-btn.is-square{width:52px;height:52px;font-size:24px}

  .bx-home-body{grid-template-columns:1fr;grid-template-rows:minmax(168px,24dvh) 1fr;gap:10px}
  .bx-hero-stage{padding:10px 12px}
  .bx-hero-main{flex-direction:row;align-items:center;gap:12px}
  .bx-hero-card-wrap{flex:none;width:auto;height:100%;padding:2px 0}
  .bx-hero-card-wrap .bx-card{height:100%;width:auto}
  .bx-hero-side{flex:1;min-width:0;gap:6px}
  .bx-hero-speech{font-size:14px;min-height:38px;padding:6px 10px}
  .bx-hero-bars{gap:6px}

  .bx-tiles{grid-template:repeat(4,1fr)/repeat(2,1fr);gap:10px}
  .bx-tile,.t-vs,.t-boss{grid-column:span 1}
  .bx-tile-text{padding:20px 12px 9px}.bx-tile-text b{font-size:20px}.bx-tile-text small{font-size:12.5px}

  .bx-setup-body{grid-template-columns:1fr}.bx-choices.is-rules{grid-template-columns:repeat(2,1fr)}
  .bx-boss-grid{grid-template-columns:repeat(2,minmax(0,1fr))}

  /* 縦の「協力」「ならんで」手札を2段折り返しで最低120×168px以上へ拡大しカード名くっきり＆上下の空きを詰める（検見中1・N-25） */
  [data-layout=side] .bx-field{height:calc(56% - 24px)}
  [data-layout=coop] .bx-field{inset:0 0 44% 0}
  [data-layout=side] .bx-zone,[data-layout=coop] .bx-zone{height:44%;padding:8px 10px 10px;gap:4px;--pv:240px}
  [data-layout=side] .bx-hud,[data-layout=coop] .bx-hud{gap:6px;min-height:60px}[data-layout=side] .bx-act,[data-layout=coop] .bx-act{min-width:128px;height:60px}
  [data-layout=side] .bx-hand,[data-layout=coop] .bx-hand{flex-wrap:wrap;align-content:center;gap:8px;padding-top:22px}
  [data-layout=side] .bx-hand .bx-card,[data-layout=coop] .bx-hand .bx-card{width:min(calc((100cqw - 16px)/3),calc((100cqh - 32px)/2*5/7),132px);min-width:120px}
  [data-layout=side] .bx-preview,[data-layout=coop] .bx-preview{padding:10px;gap:10px;flex-wrap:wrap;align-content:center}[data-layout=side] .bx-preview:not(.is-pick)>.bx-card,[data-layout=coop] .bx-preview:not(.is-pick)>.bx-card{height:152px}[data-layout=side] .bx-pv-btns,[data-layout=coop] .bx-pv-btns{width:100%;grid-template-columns:2fr 1fr}
  /* 縦向き対戦・協力の場効果札が画面端で切れないよう幅と折り返しを調整（検見低4） */
  .bx-tags{max-width:min(144px,26vw)}
  .bx-tags span{max-width:92%;white-space:normal;word-break:break-word;overflow-wrap:anywhere;font-size:12.5px;padding:3px 8px;text-align:center}
  [data-layout=side] .bx-tags,[data-layout=coop] .bx-tags{max-width:min(138px,24vw)}
  [data-layout=coop] .bx-boss-top{top:68px;width:calc(100% - 32px)}
  [data-layout=coop] .bx-boss-intel{top:136px;left:10px;gap:4px;max-width:min(296px,37%)}
  [data-layout=coop] .bx-boss-intel .bx-team{padding:4px 10px 6px}
  [data-layout=coop] .bx-boss-intel .bx-team small{font-size:13px}
  [data-layout=coop] .bx-boss-intel .bx-team .bx-pips span{font-size:19px;width:22px}
  [data-layout=coop] .bx-boss-intel .bx-tele{padding:5px 10px;font-size:13px}
  [data-layout=coop] .bx-boss-intel .bx-gimmick-hint,[data-layout=coop] .bx-boss-intel .bx-next{padding:3px 10px;font-size:11.5px}
  [data-layout=coop] .bx-side{top:148px;right:14px}
}
@media (orientation:landscape) and (max-height:760px){
  .bx-home{gap:8px;padding:10px 16px 12px}.bx-hbtn{height:50px;min-width:64px}.bx-btn.is-square{width:50px;height:50px}
  .bx-setup{gap:8px;padding:10px 18px}.bx-btn.is-huge{min-height:60px;font-size:24px}
  .bx-group{padding:6px 12px 10px}.bx-group h3{font-size:16px;margin-bottom:4px}.bx-setup-body{gap:8px}
  .bx-choice{padding:5px 8px}.bx-choice b{font-size:15px}.bx-choice small{font-size:12px}.bx-ava{display:none}
}
@media (orientation:landscape) and (max-height:520px){
  [data-layout=coop] .bx-field,[data-layout=side] .bx-field{inset:0 0 46% 0;height:auto}
  [data-layout=coop] .bx-slots{inset:auto 0 4px;height:44%}
  [data-layout=coop] .bx-zone,[data-layout=side] .bx-zone{height:46%;padding:4px 10px 6px;gap:2px;border-top-width:3px;--pv:min(170px,42dvh)}
  [data-layout=coop] .bx-zone.p1,[data-layout=side] .bx-zone.p1{padding-right:8px}
  [data-layout=coop] .bx-zone.p2,[data-layout=side] .bx-zone.p2{padding-left:8px}
  [data-layout=coop] .bx-hud,[data-layout=side] .bx-hud{min-height:38px;gap:6px;flex-wrap:nowrap}
  [data-layout=coop] .bx-col,[data-layout=side] .bx-col{gap:2px}
  [data-layout=coop] .bx-col.is-wide,[data-layout=side] .bx-col.is-wide{width:112px}
  [data-layout=coop] .bx-pname,[data-layout=side] .bx-pname{font-size:12px;line-height:1.1}
  [data-layout=coop] .bx-pips.is-orb,[data-layout=side] .bx-pips.is-orb{gap:2px;min-height:15px}
  [data-layout=coop] .bx-pips.is-orb span,[data-layout=side] .bx-pips.is-orb span{width:14px;height:14px}
  [data-layout=coop] .bx-gauge,[data-layout=side] .bx-gauge{height:18px}
  [data-layout=coop] .bx-gauge span,[data-layout=side] .bx-gauge span{font-size:9.5px}
  [data-layout=coop] .bx-marks,[data-layout=side] .bx-marks{min-height:16px;font-size:13px;gap:2px}
  [data-layout=coop] .bx-marks .is-slot,[data-layout=side] .bx-marks .is-slot{width:15px;height:15px;font-size:8px}
  [data-layout=coop] .bx-acts,[data-layout=side] .bx-acts{gap:4px}
  [data-layout=coop] .bx-act,[data-layout=side] .bx-act{min-width:78px;height:38px;min-height:38px;padding:2px 6px;border-radius:12px}
  [data-layout=coop] .bx-act b,[data-layout=side] .bx-act b{font-size:12px}
  [data-layout=coop] .bx-act small,[data-layout=side] .bx-act small{font-size:9.5px}
  [data-layout=coop] .bx-ready,[data-layout=side] .bx-ready{padding:5px 12px;font-size:13px}
  [data-layout=coop] .bx-hand,[data-layout=side] .bx-hand{--hgap:6px;--hpad:18px;min-height:92px}
  [data-layout=coop] .bx-hand .bx-badge,[data-layout=side] .bx-hand .bx-badge{top:-16px;padding:1.5px 4px;font-size:9px}
  [data-layout=coop] .bx-boss-top{top:4px;gap:2px;width:min(420px,50%)}
  [data-layout=coop] .bx-boss-name{font-size:14px}
  [data-layout=coop] .bx-boss-name small{font-size:12px}
  [data-layout=coop] .bx-hp{height:18px;border-width:2px}
  [data-layout=coop] .bx-hp span{font-size:11px}
  [data-layout=coop] .bx-boss-intel{top:40px;left:8px;gap:3px;max-width:min(240px,29%)}
  [data-layout=coop] .bx-team{padding:3px 8px}
  [data-layout=coop] .bx-team small{font-size:11px}
  [data-layout=coop] .bx-team .bx-pips span{font-size:16px;width:18px}
  [data-layout=coop] .bx-tele,[data-layout=coop] .bx-gimmick-hint,[data-layout=coop] .bx-next{padding:3px 8px;font-size:11px}
  [data-layout=coop] .bx-side,[data-layout=side] .bx-side{top:34px;right:10px}
  [data-layout=coop] .bx-pause,[data-layout=side] .bx-pause{width:52px;height:52px}
  [data-layout=coop] .bx-pause span,[data-layout=side] .bx-pause span{font-size:16px}
  [data-layout=coop] .bx-pause small,[data-layout=side] .bx-pause small{font-size:10px}
}
.is-calm .bx-pulse,.is-calm .bx-audio-hint.is-locked,.is-calm .bx-act,.is-calm .bx-tele,.is-calm .bx-hot-dot,.is-calm .bx-gauge.is-od,.is-calm .bx-boss-hazard,.is-calm .bx-boss-aura,.is-calm .bx-card[data-rarity=UR] .bx-card-face,.is-calm .bx-card[data-rarity=LR] .bx-card-face,.is-calm .bx-card[data-rarity=BOSS] .bx-card-face,.is-calm .bx-card[data-kira="5"] .bx-aura,.is-calm .is-landing{animation:none}
@media (prefers-reduced-motion:reduce){.bx-pulse,.bx-audio-hint.is-locked,.bx-act,.bx-hot-dot,.bx-gauge.is-od,.bx-boss-hazard,.bx-boss-aura,.bx-boss-img:not(.is-hit),.bx-card[data-rarity=UR] .bx-card-face,.bx-card[data-rarity=LR] .bx-card-face,.bx-card[data-rarity=BOSS] .bx-card-face,.bx-card[data-kira="5"] .bx-aura,.is-landing{animation:none}}
`;

  // ================================================================ 起動
  function init() {
    root = doc.getElementById('app-root'); modal = doc.getElementById('modal-layer');
    cutin = doc.getElementById('cutin-layer'); canvas = doc.getElementById('vfx-canvas');
    if (!doc.getElementById('bx-ui-style')) { var st = el('style'); st.id = 'bx-ui-style'; st.textContent = CSS; doc.head.appendChild(st); }
    doc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    ['gesturestart', 'dblclick', 'dragstart'].forEach(function (t) { doc.addEventListener(t, function (e) { e.preventDefault(); }); });
    setupBackGuard();
    global.addEventListener('bcb:settings-changed', applySettings);
    global.addEventListener('bcb:save-reset', function () {
      try { if (global.localStorage) global.localStorage.removeItem(CAMERA_MOTION_KEY); } catch (e) { /* 無視 */ }
      applySettings();
    });
    vfx('init', canvas, root); applySettings();
    showTitle();
    AssetLoader.startBackground();
  }

  BCB.UI = {
    init: init,
    showTitle: showTitle,
    showHome: showHome,
    showSetup: showSetup,
    startTowerBattle: startTowerBattle,
    renderCardElement: renderCardElement,
    toast: toast,
    showMissionPop: showMissionPop,
    openSettings: openSettings,
    applySettings: applySettings,
    getScreen: function () { return currentScreen; }
  };
})(window);
