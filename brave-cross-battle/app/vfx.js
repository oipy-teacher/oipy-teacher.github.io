/*
 * GameVFX v3.1 - かっこいいバトルカード用 Canvas 2D シネマティック演出エンジン
 * 外部ライブラリなし・通常スクリプト（ファイルを直接開いても、サーバー経由でも動く）
 *
 * 使い方
 *   <canvas id="vfx"></canvas> <script src="vfx.js"></script>
 *   GameVFX.init(document.getElementById('vfx'), document.getElementById('stage'));
 *   GameVFX.setCameraTarget(document.querySelector('.bx-cam-stage'));
 *
 * 座標は canvas 左上を原点とする CSS px（画面全体に敷いた canvas なら clientX / clientY と同じ）。
 *
 *   setCameraTarget(el)               バトルステージDOMを2Dシネマティックカメラへ登録（GPU合成のみ）
 *   cameraCue(cueName, opts)          summon / attack / clash / critical / overdrive / boss_descent / boss_clash / finish / reset（opts.speedScale対応）
 *   stopBossDescent()                 進行中のボス降臨演出・黒帯・暗幕・カメラを即座に終了・クリア
 *   stopCinematic()                   進行中の降臨/必殺/クラッシュ/フィニッシュ等の全シネマティック演出と黒帯・暗幕を即座に終了・クリア
 *   playFinishCinematic(opts)         とどめの一撃専用シネマティック（ヒットストップ→スローモーション→紙吹雪→優雅復帰、opts.speedScale対応）
 *   getCameraState()                  { zoom, x, y, roll, trauma, letterbox, enabled, hasTarget }
 *   feedback(tier, x, y, opts)        統一ゲームフィール階層（tier: 1〜4）
 *   triggerShake(trauma)              0〜1 を加算。揺れ幅は trauma の2乗（平滑カメラの上に加算）
 *   triggerHitStop(ms, opts)          単一デッドライン管理（通常上限110ms、パック雷撃等は150ms）
 *   playAttributeBeam(attr, x0, y0, x1, y1)   attr: fire / water / thunder / wind / light / dark（別名: playBeam）
 *   playClash(x, y, attr, intensity)          intensity: 1=通常 2=有利 3=必殺
 *   playDamagePopup(x, y, text, color, isBig) バネ飛び出し＋放物線バウンド＋星粒
 *   playCutInBurst(label, subLabel, colorTheme)（別名: playCutin）
 *   playPackExplosion(rarity)         N / R / SR / SSR / UR / LR / BOSS
 *   playLrBlackout(labelOrOpts, subLabel)     LR / BOSS 専用暗転→紋裂→爆発→カットイン
 *   playTwoStageUpgrade(fromOrOpts, to)       1段目→溜め→指定座標への雷撃割れ→上位色爆発
 *   playTenPullBurst(bestRarityOrOpts)        10連召喚陣スパーク演出
 *   playRelicTrigger(label, color)            タワーレリック発動の黄金リング演出
 *   playCardLand(x, y, elem, rarity)          召喚着地衝撃波＋属性ダスト＋カメラ連動
 *   playCriticalSlash(x, y, elem, bonusText)  斜め2本属性斬撃光帯＋スピード線＋ばつぐんバウンド＋カメラ連動
 *   playBossCardSummon(bossName, quote, elem, opts)  暗黒黄金魔方陣＋深紅黄金スピード線＋4重衝撃波＋2000msカメラ同期
 *   playBossClash(elemA, elemB, opts)         斜め亀裂分断＋両側衝突＋稲妻6本＋全周爆発＋カメラ連動
 *   playOverdriveBurst(label, subLabel, elem, opts)  外周64本スピード線＋虹金衝撃波3重＋星粒＋カメラ連動
 *   playPackTearSpark(x, y, progress, omenColor)     指先アルミ箔片＆漏れ光火花
 *   playBossGetCelebration(bossName, elem, opts)     暗黒黄金後光＋上昇金火の粉＋紙吹雪120枚
 *   playAmbientSparkles(enabled)
 *   clear()
 *   setOptions({ shake: 0〜1, calm: true/false, reducedFlash: true/false, reduced_flash: true/false, cameraMotion: true/false|0〜1 })
 *   TIMING
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- 定数
  var MAX_DT = 0.05;
  var MAX_DPR = 1.5;
  var LOW_DPR = 1.0;
  var MIN_DPR = 0.75;
  var Q_HIGH = 1;
  var Q_MID = 0.6;
  var Q_LOW = 0.35;
  var P_MAX = 280;            // 粒子プール
  var AMB_MAX = 24;           // 常駐きらめき（合計 304）
  var MAX_LETTERBOX = 0.065;  // 通常黒帯の上限高さ（画面比6.5%以下）
  var MAX_LETTERBOX_FINISH = 0.055; // フィニッシュ時黒帯の上限高さ（5.5%以下）
  var HIT_SCALE = 0.04;       // ヒットストップ中の時間の進み
  var HIT_CAP_NORMAL = 110;   // 通常バトルのヒットストップ上限（ms）
  var HIT_CAP_LONG = 150;     // パック雷撃等の特例上限（ms）
  var SHAKE_DECAY = 1.35;
  var MAX_ROLL_DEG = 1.4;     // トラウマ揺れの最大ロール角（子どもが酔わない上限）
  var MAX_CAM_ROLL_DEG = 1.8; // シネマティック・ダッチアングル上限
  var CAM_VFX_FOLLOW = 0.85;  // Canvas ワールド演出のカメラ連動係数
  var FLASH_GAP = 0.34;       // WCAG 2.3.1: 大面積フラッシュは毎秒3回未満（340ms間隔）
  var AMBIENT_STEP_MS = 33;   // 静止画面の常駐粒子のみ稼働時は約30fpsへ間引き
  var BEAM_CHARGE = 0.10, BEAM_HIT = 0.26, BEAM_HOLD = 0.82, BEAM_END = 1.08;
  var CUT_LAND = 0.50, CUT_CLOSE = 1.45, CUT_END = 1.70;
  var PK_CRACK = 0.26, PK_BOLT = 0.58, PK_BREAK = 0.82, PK_TITLE = 1.18, PK_END = 3.30;
  var PK_LOW_END = 1.50;
  var LR_CRACK = 0.45, LR_BURST = 0.95, LR_CARD = 1.45, LR_END = 2.60;
  var UPG_CHARGE = 0.42, UPG_BOLT = 0.72, UPG_BURST = 0.96, UPG_END = 2.05;
  var TEN_CHARGE = 0.55, TEN_BURST = 0.95, TEN_END = 1.95;
  var RELIC_END = 1.15;
  var SLASH_HIT = 0.08, SLASH_END = 0.58;
  var BSUM_CUT = 0.22, BSUM_HIT = 0.46, BSUM_LAND = 1.75, BSUM_END = 2.00;
  var BCLASH_BOLT = 0.28, BCLASH_BURST = 0.52, BCLASH_END = 1.05;
  var OD_BAND = 0.26, OD_HIT = 0.48, OD_END = 1.45;
  var BGET_BURST = 0.35, BGET_TITLE = 0.55, BGET_END = 3.20;
  var FIN_SLOW_START = 0.28, FIN_SLOW_END = 1.15, FIN_END = 1.65;
  var FIN_SLOW_MIN = 0.18;
  var TAU = Math.PI * 2;
  var FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans CJK JP","Noto Sans JP",sans-serif';

  var WHITE = 0, ORANGE = 1, RED = 2, YELLOW = 3, CYAN = 4, BLUE = 5,
      VIOLET = 6, GREEN = 7, MAGENTA = 8, GOLD = 9, ICE = 10, LIME = 11,
      CRIMSON = 12, VOID = 13;
  var COLORS = ['#ffffff', '#ff8c00', '#ff3414', '#ffd93b', '#35e0ff', '#1e74ff',
                '#8a5bff', '#2ee59d', '#ff5cd6', '#ffc226', '#bdf3ff', '#b6ff5c',
                '#ff1744', '#4a148c'];
  var RAINBOW = [RED, ORANGE, YELLOW, LIME, GREEN, CYAN, BLUE, VIOLET, MAGENTA];

  var GLOW = 0, STREAK = 1, STAR = 2, SHARD = 3, SMOKE = 4, CONFETTI = 5,
      CRYSTAL = 6, BLADE = 7, BUBBLE = 8, TYPES = 9;
  // 0 = 通常合成（先に描く） 1 = 加算合成
  var ADDITIVE = new Uint8Array([1, 1, 1, 0, 0, 0, 0, 1, 1]);
  var CELL = 64;

  var FIRE = 0, WATER = 1, THUNDER = 2, WIND = 3, LIGHT = 4, DARK = 5;
  var ATTRS = {
    fire: FIRE, '炎': FIRE, '火': FIRE,
    water: WATER, ice: WATER, '水': WATER, '氷': WATER,
    thunder: THUNDER, lightning: THUNDER, electric: THUNDER, '雷': THUNDER,
    wind: WIND, '風': WIND,
    light: LIGHT, galaxy: LIGHT, '光': LIGHT,
    dark: DARK, shadow: DARK, void: DARK, abyss: DARK, '闇': DARK, 'やみ': DARK
  };
  var ATTR_MAIN = [ORANGE, CYAN, CYAN, GREEN, MAGENTA, VIOLET];
  var ATTR_SUB = [RED, BLUE, VIOLET, LIME, VIOLET, CRIMSON];
  var ATTR_PAL = [
    [RED, ORANGE, YELLOW, ORANGE],
    [BLUE, CYAN, ICE, CYAN],
    [CYAN, WHITE, VIOLET, ICE],
    [GREEN, LIME, WHITE, GREEN],
    RAINBOW,
    [VOID, VIOLET, CRIMSON, MAGENTA]
  ];
  var RARITY_META = {
    N:    { rank: 0, main: ICE,     sub: CYAN,    rainbow: false, isBoss: false, label: 'NORMAL' },
    R:    { rank: 1, main: BLUE,    sub: CYAN,    rainbow: false, isBoss: false, label: 'RARE!!' },
    SR:   { rank: 2, main: VIOLET,  sub: MAGENTA, rainbow: false, isBoss: false, label: 'SUPER RARE!!' },
    SSR:  { rank: 3, main: GOLD,    sub: ORANGE,  rainbow: false, isBoss: false, label: 'DOUBLE SUPER RARE!!' },
    UR:   { rank: 4, main: MAGENTA, sub: CYAN,    rainbow: true,  isBoss: false, label: 'ULTRA RARE!!' },
    LR:   { rank: 5, main: CRIMSON, sub: GOLD,    rainbow: true,  isBoss: false, label: 'LEGEND RARE!!' },
    BOSS: { rank: 6, main: GOLD,    sub: CRIMSON, rainbow: true,  isBoss: true,  label: 'BOSS LEGEND!!' }
  };
  function rarityOf(r) {
    if (r && typeof r === 'object' && typeof r.rank === 'number') return r;
    var k = String(r || 'SR').toUpperCase();
    return RARITY_META[k] || RARITY_META.SR;
  }

  // ---------------------------------------------------------------- 状態
  var canvas = null, ctx = null, shakeEl = null, camTargetEl = null, observer = null;
  var reduceMql = null, reduceMqlHandler = null;
  var W = 0, H = 0, D = 1, S = 1, diag = 0;
  var raf = 0, last = -1, lastDrawNow = -1, running = false, hidden = false;
  var simT = 0, realT = 0;
  var quality = 1, slowTime = 0, slowFrames = 0, errorCount = 0;
  var optShake = 1, optCalm = false;
  var prefersReducedMotion = false;
  var optCameraMotion = null;  // null=自動(reduced-motion準拠), true/false=明示指定
  var optCameraScale = 1;      // 0〜1 のカメラモーション強度倍率

  var trauma = 0, shakePhase = 0, shakeDirty = false;
  var hitStop = 0, hitStopUntil = 0;
  var slowMoScale = 1;         // フィニッシュ用スローモーション倍率（単一タイムスケール統合）
  var dim = 0;
  var flashA = 0, flashX = 0, flashY = 0, flashC = WHITE, flashR = 0, flashLast = -9;
  var tintA = 0, tintC = GOLD; // reduced_flash 用の穏やかな枠ティント
  var focusT = 9, focusDur = 0.42, focusX = 0, focusY = 0, focusC = WHITE, focusK = 1;

  // 2Dシネマティック・カメラリグ状態（すべて実時間指数平滑＋加算トラウマ揺れ）
  var cam = {
    zoom: 1, x: 0, y: 0, roll: 0,
    outZoom: 1, outX: 0, outY: 0, outRoll: 0,
    vignette: 0, vignetteCol: GOLD, vignetteX: 0, vignetteY: 0,
    letterbox: 0, letterboxCol: GOLD,
    cue: null, cueT: 0, cueDur: 0, cueSpeedScale: 1, cueX: 0, cueY: 0, cueK: 1,
    cueElem: LIGHT, cueVertical: false, cueSign: 1, cueStepFlags: 0,
    cueSlowMo: false,
    domDirty: false, lastTransform: '', activeEl: null
  };
  var worldPass = false, worldCamActive = false, canvasDirty = false;
  var wmA = 1, wmB = 0, wmC = 0, wmD = 1, wmE = 0, wmF = 0;

  // ---------------------------------------------------------------- 乱数（配列や関数を生まない）
  var rs = 0x2f6e2b1;
  function rnd() {
    rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
    return (rs >>> 0) / 4294967296;
  }
  function rr(a, b) { return a + (b - a) * rnd(); }
  // 形を固定コマで差し替えるための種つき乱数
  var ss = 1;
  function seed(n) { ss = (Math.imul(n | 0, 0x9e3779b1) ^ 0x5bd1e995) | 0; if (!ss) ss = 1; srnd(); srnd(); }
  function srnd() {
    ss ^= ss << 13; ss ^= ss >>> 17; ss ^= ss << 5;
    return (ss >>> 0) / 4294967296;
  }

  // ---------------------------------------------------------------- 数学・安全ガード
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function c01(v) { return v <= 0 ? 0 : v >= 1 ? 1 : v; }
  function normSpeedScale(v) {
    var n = num(v, 1);
    return n > 0 ? clamp(n, 0.25, 2.5) : 1;
  }
  function outCubic(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var u = 1 - t;
    return 1 - u * u * u;
  }
  function outQuart(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var u = 1 - t;
    return 1 - u * u * u * u;
  }
  function outBack(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var u = t - 1;
    var v = 1 + 2.7 * u * u * u + 1.7 * u * u;
    return v < 0 ? 0 : v;
  }
  function inQuad(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t;
  }
  function frac(v) { return v - Math.floor(v); }
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function safeR(r) { return (r > 0.01 && isFinite(r)) ? r : 0.01; }
  function safeArc(g, x, y, r, s, e, ccw) {
    g.arc(x, y, safeR(r), s, e, !!ccw);
  }
  function safeEllipse(g, x, y, rx, ry, rot, s, e, ccw) {
    g.ellipse(x, y, safeR(rx), safeR(ry), rot || 0, s, e, !!ccw);
  }
  function attrOf(a) {
    if (a === undefined || a === null) return LIGHT;
    var v = ATTRS[String(a).toLowerCase()];
    return v === undefined ? LIGHT : v;
  }
  // 減衰バネの厳密解。フレーム分割に左右されない（剛性440・減衰17・初期0.15・初速16）
  function spring(t) {
    if (t <= 0) return 0;
    var v = 1 + Math.exp(-8.5 * t) * (-0.85 * Math.cos(19.177 * t) + 0.4576 * Math.sin(19.177 * t));
    return v < 0.01 ? 0.01 : v;
  }

  // ---------------------------------------------------------------- 事前に焼く画像
  var atlas = null, big = null, stripes = null, tongue = null, crescent = null,
      dragon = null, galaxy = null, voidVortex = null, rainbowTex = null, spike = null,
      raysGold = null, raysGoldOuter = null, raysRainbow = null,
      vigTex = null, vigBossTex = null, rimTexCache = null;
  var tintCache = { w: 0, h: 0, border: 0, hex: '', top: null, bot: null, left: null, right: null };
  var bossArtShadeCache = { w: 0, h: 0, dyBucket: -1, grad: null };

  function invalidateGradientCaches() {
    tintCache.w = 0; tintCache.h = 0; tintCache.border = 0; tintCache.hex = '';
    tintCache.top = null; tintCache.bot = null; tintCache.left = null; tintCache.right = null;
    bossArtShadeCache.w = 0; bossArtShadeCache.h = 0; bossArtShadeCache.dyBucket = -1; bossArtShadeCache.grad = null;
  }

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rgba(hex, a) {
    return 'rgba(' + parseInt(hex.substr(1, 2), 16) + ',' + parseInt(hex.substr(3, 2), 16) + ',' +
      parseInt(hex.substr(5, 2), 16) + ',' + a + ')';
  }
  function radial(g, x, y, r, hex, core) {
    var gr = g.createRadialGradient(x, y, 0, x, y, safeR(r));
    if (core) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, 'rgba(255,255,255,.85)'); }
    else gr.addColorStop(0, rgba(hex, 0.9));
    gr.addColorStop(0.34, rgba(hex, 0.5));
    gr.addColorStop(0.62, rgba(hex, 0.15));
    gr.addColorStop(1, rgba(hex, 0));
    return gr;
  }
  function poly(g, pts) {
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
  }

  function bakeAtlas() {
    atlas = mk(CELL * COLORS.length, CELL * TYPES);
    var g = atlas.getContext('2d'), c, hex, i, gr;
    function cell(type) { g.setTransform(1, 0, 0, 1, c * CELL + 32, type * CELL + 32); g.globalAlpha = 1; }
    for (c = 0; c < COLORS.length; c++) {
      hex = COLORS[c];
      cell(GLOW); g.fillStyle = radial(g, 0, 0, 30, hex, true); g.fillRect(-30, -30, 60, 60);

      cell(STREAK); g.scale(1, 0.24); g.fillStyle = radial(g, 0, 0, 30, hex, true); g.fillRect(-30, -30, 60, 60);

      cell(STAR); g.globalAlpha = 0.6; g.fillStyle = radial(g, 0, 0, 20, hex, false); g.fillRect(-30, -30, 60, 60);
      g.globalAlpha = 1; g.fillStyle = hex; g.beginPath();
      for (i = 0; i < 8; i++) {
        var a = i * Math.PI / 4, r = i % 2 ? 4.5 : 30;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.beginPath();
      for (i = 0; i < 8; i++) {
        a = i * Math.PI / 4; r = i % 2 ? 3 : 18;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fill();

      cell(SHARD);
      poly(g, [-26, 6, -4, -24, 24, -8, 10, 22]); g.fillStyle = hex; g.fill();
      poly(g, [-26, 6, -4, -24, 2, 2]); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
      poly(g, [-26, 6, 2, 2, 10, 22]); g.fillStyle = 'rgba(0,0,30,.32)'; g.fill();

      cell(SMOKE); gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
      gr.addColorStop(0, rgba(hex, 0.55)); gr.addColorStop(0.5, rgba(hex, 0.25)); gr.addColorStop(1, rgba(hex, 0));
      g.fillStyle = gr; g.fillRect(-30, -30, 60, 60);

      cell(CONFETTI); g.fillStyle = hex; g.fillRect(-15, -24, 30, 48);
      g.fillStyle = 'rgba(255,255,255,.38)'; g.fillRect(-15, -24, 30, 17);

      cell(CRYSTAL); g.lineCap = 'round';
      for (i = 0; i < 6; i++) {
        g.save(); g.rotate(i * Math.PI / 3);
        poly(g, [0, 0, 5, -14, 0, -29, -5, -14]); g.fillStyle = hex; g.fill();
        poly(g, [0, 0, 0, -29, -5, -14]); g.fillStyle = 'rgba(255,255,255,.7)'; g.fill();
        g.restore();
      }

      cell(BLADE); g.beginPath(); g.moveTo(-28, 6); g.quadraticCurveTo(0, -26, 28, 6);
      g.quadraticCurveTo(0, -8, -28, 6); g.fillStyle = hex; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath();
      g.moveTo(-26, 4); g.quadraticCurveTo(0, -25, 26, 4); g.stroke();

      cell(BUBBLE); g.strokeStyle = hex; g.lineWidth = 3; g.beginPath(); safeArc(g, 0, 0, 25, 0, TAU); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); safeArc(g, 0, 0, 19, 3.6, 4.7); g.stroke();
    }
  }

  function bakeAll() {
    var i, g, gr, c;
    bakeAtlas();
    big = []; stripes = [];
    for (i = 0; i < COLORS.length; i++) {
      c = mk(256, 256); g = c.getContext('2d');
      g.fillStyle = radial(g, 128, 128, 128, COLORS[i], i === WHITE); g.fillRect(0, 0, 256, 256);
      big.push(c);
      c = mk(128, 128); g = c.getContext('2d'); gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, rgba(COLORS[i], 0)); gr.addColorStop(0.25, rgba(COLORS[i], 0.12));
      gr.addColorStop(0.42, rgba(COLORS[i], 0.6)); gr.addColorStop(0.5, rgba(COLORS[i], 1));
      gr.addColorStop(0.58, rgba(COLORS[i], 0.6)); gr.addColorStop(0.75, rgba(COLORS[i], 0.12));
      gr.addColorStop(1, rgba(COLORS[i], 0));
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      gr = g.createLinearGradient(0, 0, 128, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.1, 'rgba(0,0,0,1)'); gr.addColorStop(0.9, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      stripes.push(c);
    }

    // 炎の舌（右向き・先端が細い）
    tongue = mk(192, 96); g = tongue.getContext('2d');
    var fl = [['rgba(255,40,10,.55)', 1], ['rgba(255,130,0,.8)', 0.74], ['rgba(255,225,90,.95)', 0.46]];
    for (i = 0; i < 3; i++) {
      var k = fl[i][1];
      gr = g.createLinearGradient(10, 0, 10 + 176 * k, 0);
      gr.addColorStop(0, 'rgba(255,60,0,0)'); gr.addColorStop(0.25, fl[i][0]); gr.addColorStop(1, 'rgba(255,60,0,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(8, 48);
      g.bezierCurveTo(20, 48 - 52 * k, 90 * k, 48 - 40 * k, 184 * k + 6, 40);
      g.bezierCurveTo(110 * k, 52, 40, 48 + 58 * k, 8, 48); g.fill();
    }

    // 真空刃（右へ飛ぶ三日月）
    crescent = mk(128, 256); g = crescent.getContext('2d');
    gr = g.createLinearGradient(20, 0, 120, 0);
    gr.addColorStop(0, 'rgba(46,229,157,0)'); gr.addColorStop(0.55, 'rgba(46,229,157,.65)'); gr.addColorStop(1, 'rgba(235,255,240,1)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(10, 4);
    g.bezierCurveTo(150, 60, 150, 196, 10, 252); g.bezierCurveTo(84, 190, 84, 66, 10, 4); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.beginPath(); g.moveTo(12, 6);
    g.bezierCurveTo(149, 62, 149, 194, 12, 250); g.stroke();

    bakeDragon();

    // 銀河
    galaxy = mk(512, 512); g = galaxy.getContext('2d'); g.globalCompositeOperation = 'lighter';
    g.fillStyle = radial(g, 256, 256, 250, COLORS[VIOLET], false); g.globalAlpha = 0.55; g.fillRect(0, 0, 512, 512);
    seed(77);
    for (i = 0; i < 1500; i++) {
      var u = Math.pow(srnd(), 0.7), arm = (i % 3) * TAU / 3;
      var a = arm + u * 5.2 + (srnd() - 0.5) * (0.35 + 0.5 * u), r = 14 + u * 228 + (srnd() - 0.5) * 20;
      var sz = srnd() < 0.05 ? 7 : 1.6 + srnd() * 2.6;
      g.globalAlpha = (1 - u * 0.75) * (0.35 + srnd() * 0.6);
      g.drawImage(atlas, RAINBOW[(i % 3 * 3 + (u * 5 | 0)) % 9] * CELL, 0, CELL, CELL,
        256 + Math.cos(a) * r - sz * 1.8, 256 + Math.sin(a) * r - sz * 1.8, sz * 3.6, sz * 3.6);
    }
    g.globalAlpha = 1; g.drawImage(big[WHITE], 176, 176, 160, 160);

    // 紫黒の虚空渦（やみ属性・ボス演出用）
    voidVortex = mk(256, 256); g = voidVortex.getContext('2d');
    gr = g.createRadialGradient(128, 128, 12, 128, 128, 126);
    gr.addColorStop(0, 'rgba(6,2,14,.98)'); gr.addColorStop(0.32, 'rgba(42,8,78,.88)');
    gr.addColorStop(0.62, 'rgba(138,43,226,.38)'); gr.addColorStop(0.84, 'rgba(255,23,68,.24)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = 'lighter';
    seed(109);
    for (i = 0; i < 6; i++) {
      var armBase = i * TAU / 6;
      g.beginPath();
      for (var k2 = 0; k2 <= 28; k2++) {
        var u2 = k2 / 28, ang2 = armBase + u2 * 3.8, rad2 = 16 + u2 * 102;
        var vx2 = 128 + Math.cos(ang2) * rad2, vy2 = 128 + Math.sin(ang2) * rad2;
        if (k2) g.lineTo(vx2, vy2); else g.moveTo(vx2, vy2);
      }
      g.strokeStyle = i % 2 ? 'rgba(255,23,68,.62)' : 'rgba(155,89,255,.72)';
      g.lineWidth = i % 2 ? 4 : 6; g.lineCap = 'round'; g.stroke();
    }

    // 横に継ぎ目なくスクロールする虹プラズマ
    rainbowTex = mk(512, 128); g = rainbowTex.getContext('2d'); gr = g.createLinearGradient(0, 0, 512, 0);
    for (i = 0; i <= 12; i++) gr.addColorStop(i / 12, 'hsl(' + (i * 30 % 360) + ',100%,60%)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(stripes[WHITE], 60, 0, 8, 128, 0, 0, 512, 128);

    // 氷柱（上向き）
    spike = mk(64, 256); g = spike.getContext('2d');
    poly(g, [32, 2, 58, 90, 48, 254, 16, 254, 6, 90]); gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, '#7fe6ff'); gr.addColorStop(1, 'rgba(20,100,255,.15)');
    g.fillStyle = gr; g.fill();
    poly(g, [32, 2, 6, 90, 16, 254, 30, 96]); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill();
    poly(g, [32, 2, 58, 90, 40, 104]); g.fillStyle = 'rgba(0,90,220,.35)'; g.fill();

    raysGold = bakeRays(false, false); raysGoldOuter = bakeRays(false, true); raysRainbow = bakeRays(true, false);

    // シネマティック外周寄りビネット（上下中央のライフ・HP表示を妨げず、四隅を映画的に引き締める）
    vigTex = mk(256, 256); g = vigTex.getContext('2d');
    gr = g.createRadialGradient(128, 128, 72, 128, 128, 180);
    gr.addColorStop(0, 'rgba(4,2,14,0)');
    gr.addColorStop(0.50, 'rgba(4,2,14,0.08)');
    gr.addColorStop(0.76, 'rgba(4,2,14,0.34)');
    gr.addColorStop(0.92, 'rgba(4,2,14,0.58)');
    gr.addColorStop(1, 'rgba(4,2,14,0.72)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);

    // ボス顔カットイン用ビネット（中央の顔をクリアに保ち、四隅を暗黒魔方陣へ馴染ませる）
    vigBossTex = mk(256, 256); g = vigBossTex.getContext('2d');
    gr = g.createRadialGradient(128, 120, 60, 128, 120, 174);
    gr.addColorStop(0, 'rgba(7,2,18,0)');
    gr.addColorStop(0.56, 'rgba(7,2,18,0.16)');
    gr.addColorStop(0.84, 'rgba(7,2,18,0.64)');
    gr.addColorStop(1, 'rgba(7,2,18,0.90)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);

    rimTexCache = new Array(COLORS.length);
  }

  function getRimTex(colIdx) {
    var idx = (colIdx >= 0 && colIdx < COLORS.length) ? colIdx : GOLD;
    if (!rimTexCache) rimTexCache = new Array(COLORS.length);
    if (rimTexCache[idx]) return rimTexCache[idx];
    var c = mk(128, 128), g = c.getContext('2d');
    var hex = COLORS[idx] || COLORS[GOLD];
    var gr = g.createRadialGradient(64, 64, 38, 64, 64, 90);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.64, rgba(hex, 0.34));
    gr.addColorStop(0.90, rgba(hex, 0.62));
    gr.addColorStop(1, rgba(hex, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    rimTexCache[idx] = c;
    return c;
  }

  function bakeRays(rainbow, hollow) {
    var c = mk(512, 512), g = c.getContext('2d'), i;
    g.translate(256, 256);
    for (i = 0; i < 16; i++) {
      var a = i * TAU / 16, w = i % 2 ? 0.07 : 0.13;
      g.fillStyle = rainbow ? 'hsl(' + (i * 22.5) + ',100%,66%)' : (i % 2 ? '#fff3c0' : '#ffc226');
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - w) * 256, Math.sin(a - w) * 256);
      g.lineTo(Math.cos(a + w) * 256, Math.sin(a + w) * 256); g.fill();
    }
    g.globalCompositeOperation = 'destination-in';
    var gr = g.createRadialGradient(0, 0, 0, 0, 0, 256);
    if (hollow) {
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.34, 'rgba(0,0,0,0)');
      gr.addColorStop(0.54, 'rgba(0,0,0,.78)');
      gr.addColorStop(0.78, 'rgba(0,0,0,.42)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(0.45, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    }
    g.fillStyle = gr; g.fillRect(-256, -256, 512, 512);
    return c;
  }

  // 水龍の頭（右向き・首の付け根が左端中央）
  function bakeDragon() {
    dragon = mk(384, 256);
    var g = dragon.getContext('2d'), gr;
    g.lineJoin = 'round';
    gr = g.createLinearGradient(0, 40, 0, 220);
    gr.addColorStop(0, '#e9ffff'); gr.addColorStop(0.35, '#35d6ff'); gr.addColorStop(1, '#0a4fd6');
    g.fillStyle = 'rgba(120,235,255,.8)';
    poly(g, [120, 96, 14, 18, 84, 104, 0, 74, 70, 128, 0, 150, 78, 158, 20, 226, 130, 176]); g.fill();
    g.fillStyle = '#f4ffff';
    g.beginPath(); g.moveTo(168, 82); g.quadraticCurveTo(110, 44, 56, 8); g.quadraticCurveTo(136, 26, 200, 74); g.fill();
    g.beginPath(); g.moveTo(196, 76); g.quadraticCurveTo(160, 40, 128, 4); g.quadraticCurveTo(190, 30, 222, 72); g.fill();
    g.fillStyle = '#0d58d8';
    g.beginPath(); g.moveTo(130, 168); g.quadraticCurveTo(190, 176, 226, 172); g.quadraticCurveTo(280, 190, 336, 212);
    g.quadraticCurveTo(250, 236, 176, 208); g.quadraticCurveTo(140, 192, 130, 168); g.fill();
    g.fillStyle = 'rgba(255,255,255,.92)'; poly(g, [206, 154, 356, 146, 316, 204, 226, 178]); g.fill();
    g.fillStyle = 'rgba(80,220,255,.7)'; poly(g, [206, 154, 340, 152, 296, 192, 226, 176]); g.fill();
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(70, 128); g.quadraticCurveTo(110, 74, 190, 70); g.quadraticCurveTo(230, 74, 262, 98);
    g.quadraticCurveTo(310, 92, 352, 108); g.quadraticCurveTo(378, 122, 372, 150); g.lineTo(340, 144);
    g.quadraticCurveTo(270, 150, 214, 160); g.quadraticCurveTo(170, 196, 100, 176); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.beginPath(); g.moveTo(80, 120);
    g.quadraticCurveTo(116, 76, 190, 71); g.quadraticCurveTo(230, 75, 262, 99); g.quadraticCurveTo(310, 93, 352, 109); g.stroke();
    g.fillStyle = '#fff';
    poly(g, [350, 146, 340, 184, 328, 146]); g.fill(); poly(g, [306, 148, 296, 174, 286, 150]); g.fill();
    poly(g, [262, 152, 254, 172, 246, 154]); g.fill(); poly(g, [312, 204, 304, 178, 294, 200]); g.fill();
    g.fillStyle = '#04174f'; poly(g, [202, 116, 252, 104, 262, 120, 222, 130]); g.fill();
    g.fillStyle = '#fff26b'; poly(g, [214, 118, 248, 109, 254, 119, 226, 126]); g.fill();
    g.fillStyle = '#04174f'; g.fillRect(234, 111, 5, 13);
    g.strokeStyle = 'rgba(230,255,255,.95)'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(344, 118); g.bezierCurveTo(330, 60, 270, 60, 236, 34); g.stroke();
    g.beginPath(); g.moveTo(300, 206); g.bezierCurveTo(260, 250, 200, 236, 150, 250); g.stroke();
  }

  // ---------------------------------------------------------------- 描画の小道具（ワールドカメラ連動対応）
  function syncWorldMatrix() {
    var dz = cam.outZoom - 1;
    var hasMove = Math.abs(dz) > 0.0005 || Math.abs(cam.outX) > 0.05 || Math.abs(cam.outY) > 0.05 || Math.abs(cam.outRoll) > 0.005;
    if (!hasMove) {
      worldCamActive = false;
      wmA = D; wmB = 0; wmC = 0; wmD = D; wmE = 0; wmF = 0;
      return;
    }
    worldCamActive = true;
    var vz = 1 + dz * CAM_VFX_FOLLOW;
    var vx = cam.outX * CAM_VFX_FOLLOW;
    var vy = cam.outY * CAM_VFX_FOLLOW;
    var vr = cam.outRoll * (Math.PI / 180) * CAM_VFX_FOLLOW;
    var cx = W * 0.5, cy = H * 0.5;
    var c = Math.cos(vr) * vz * D, s = Math.sin(vr) * vz * D;
    wmA = c; wmB = s; wmC = -s; wmD = c;
    wmE = (cx + vx) * D - c * cx + s * cy;
    wmF = (cy + vy) * D - s * cx - c * cy;
  }
  function beginWorldPass() { worldPass = true; base(); }
  function endWorldPass() { worldPass = false; base(); }
  function base() {
    if (worldPass && worldCamActive) ctx.setTransform(wmA, wmB, wmC, wmD, wmE, wmF);
    else ctx.setTransform(D, 0, 0, D, 0, 0);
  }
  function local(x, y, a) {
    if (worldPass && worldCamActive) {
      var ca = Math.cos(a), sa = Math.sin(a);
      ctx.setTransform(
        wmA * ca + wmC * sa, wmB * ca + wmD * sa,
        -wmA * sa + wmC * ca, -wmB * sa + wmD * ca,
        wmA * x + wmC * y + wmE, wmB * x + wmD * y + wmF
      );
      return;
    }
    var c = Math.cos(a) * D, s = Math.sin(a) * D;
    ctx.setTransform(c, s, -s, c, x * D, y * D);
  }
  function add() { ctx.globalCompositeOperation = 'lighter'; }
  function over() { ctx.globalCompositeOperation = 'source-over'; }
  function glow(c, x, y, r, a) {
    if (a <= 0.004 || r <= 0.01 || !isFinite(r)) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(big[c], x - r, y - r, r * 2, r * 2);
  }
  function band(c, x0, x1, hw, a) {
    if (a <= 0.004 || x1 - x0 < 0.5 || hw <= 0.01 || !isFinite(hw)) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(stripes[c], x0, -hw, x1 - x0, hw * 2);
  }
  function spin(img, x, y, r, rot, a) {
    if (a <= 0.004 || r <= 0.01 || !isFinite(r)) return;
    local(x, y, rot); ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(img, -r, -r, r * 2, r * 2);
  }
  function flare(c, x, y, r, rot, a) {
    if (a <= 0.004 || r <= 0.01 || !isFinite(r)) return;
    local(x, y, rot); band(c, -r, r, r * 0.055, a); band(WHITE, -r * 0.7, r * 0.7, r * 0.024, a);
    local(x, y, rot + Math.PI / 2); band(c, -r, r, r * 0.055, a); band(WHITE, -r * 0.7, r * 0.7, r * 0.024, a);
    base();
  }
  function spinCell(type, c, x, y, r, rot, a) {
    if (r <= 0.01 || !isFinite(r) || a <= 0.004) return;
    local(x, y, rot); ctx.globalAlpha = c01(a);
    ctx.drawImage(atlas, c * CELL, type * CELL, CELL, CELL, -r, -r, r * 2, r * 2);
  }

  // 暗黒黄金の回転幾何魔方陣（Canvas 2D のみ）
  function drawBossSigil(x, y, r, rot, alpha, accentCol) {
    if (r <= 1 || alpha <= 0.004) return;
    var rr0 = safeR(r), i, ang;
    var isLow = quality <= Q_LOW;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // 外輪・中輪・内輪
    ctx.strokeStyle = COLORS[GOLD];
    if (!isLow) {
      ctx.globalAlpha = 0.28 * alpha; ctx.lineWidth = 12 * S;
      ctx.beginPath(); safeArc(ctx, 0, 0, rr0, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 0.92 * alpha; ctx.lineWidth = 3.2 * S;
    ctx.beginPath(); safeArc(ctx, 0, 0, rr0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = COLORS[accentCol || CRIMSON]; ctx.globalAlpha = 0.85 * alpha; ctx.lineWidth = 2.4 * S;
    ctx.beginPath(); safeArc(ctx, 0, 0, rr0 * 0.84, 0, TAU); ctx.stroke();
    if (!isLow) {
      ctx.strokeStyle = '#fff3b0'; ctx.globalAlpha = 0.7 * alpha; ctx.lineWidth = 1.6 * S;
      ctx.beginPath(); safeArc(ctx, 0, 0, rr0 * 0.46, 0, TAU); ctx.stroke();
    }
    // 破線ルーン輪（高負荷時は setLineDash を省略）
    if (quality > Q_MID) {
      ctx.setLineDash([12 * S, 8 * S]);
      ctx.strokeStyle = '#ffe875'; ctx.globalAlpha = 0.72 * alpha; ctx.lineWidth = 2 * S;
      ctx.beginPath(); safeArc(ctx, 0, 0, rr0 * 0.92, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 二重四角（八芒星・超軽量時は1重）
    var sqCount = isLow ? 1 : 2;
    for (var s = 0; s < sqCount; s++) {
      ctx.beginPath();
      for (i = 0; i <= 4; i++) {
        ang = (s * Math.PI / 4) + i * Math.PI / 2;
        var px2 = Math.cos(ang) * rr0 * 0.84, py2 = Math.sin(ang) * rr0 * 0.84;
        if (i) ctx.lineTo(px2, py2); else ctx.moveTo(px2, py2);
      }
      ctx.strokeStyle = s ? COLORS[accentCol || CRIMSON] : COLORS[GOLD];
      ctx.globalAlpha = 0.85 * alpha; ctx.lineWidth = (s ? 2.4 : 3.2) * S; ctx.stroke();
    }
    // 8方向の鋭角爪スパイク（1パスへバッチ化）
    ctx.fillStyle = '#fff4b8'; ctx.globalAlpha = 0.85 * alpha;
    var rTip = rr0 * 1.09, rBase = rr0 * 0.94, hwBase = rr0 * 0.055;
    ctx.beginPath();
    for (i = 0; i < 8; i++) {
      ang = i * TAU / 8;
      var ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.moveTo(sa * rTip, -ca * rTip);
      ctx.lineTo(sa * rBase + ca * hwBase, -ca * rBase + sa * hwBase);
      ctx.lineTo(sa * rBase - ca * hwBase, -ca * rBase - sa * hwBase);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  // 王冠シルエット幾何紋（Canvas 2D のみ）
  function drawCrownCrest(x, y, size, alpha) {
    if (size <= 1 || alpha <= 0.004) return;
    var w = size, h = size * 0.62;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.45);
    ctx.lineTo(-w * 0.58, -h * 0.28);
    ctx.lineTo(-w * 0.24, h * 0.05);
    ctx.lineTo(0, -h * 0.55);
    ctx.lineTo(w * 0.24, h * 0.05);
    ctx.lineTo(w * 0.58, -h * 0.28);
    ctx.lineTo(w * 0.5, h * 0.45);
    ctx.closePath();
    ctx.strokeStyle = COLORS[CRIMSON]; ctx.globalAlpha = 0.42 * alpha; ctx.lineWidth = 14 * S; ctx.stroke();
    ctx.strokeStyle = COLORS[GOLD]; ctx.globalAlpha = 0.95 * alpha; ctx.lineWidth = 5 * S; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.9 * alpha; ctx.lineWidth = 1.8 * S; ctx.stroke();
    ctx.restore();
  }

  var bo = new Float32Array(33), br = new Float32Array(12);
  // 中点変位の稲妻を現在のパスへ足す。形は直前の seed() で決まる
  function bolt(x0, y0, x1, y1, disp, branches) {
    var n = branches >= 0 ? 32 : 16, step = n, i, dx = x1 - x0, dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len, nb = 0;
    bo[0] = 0; bo[n] = 0;
    while (step > 1) {
      var half = step >> 1;
      for (i = half; i < n; i += step) bo[i] = (bo[i - half] + bo[i + half]) * 0.5 + (srnd() - 0.5) * 2 * disp;
      disp *= 0.56; step = half;
    }
    ctx.moveTo(x0, y0);
    for (i = 1; i <= n; i++) {
      var u = i / n, px = x0 + dx * u + nx * bo[i], py = y0 + dy * u + ny * bo[i];
      ctx.lineTo(px, py);
      if (nb < branches && i > 3 && i % 6 === 0) { br[nb * 2] = px; br[nb * 2 + 1] = py; nb++; }
    }
    for (i = 0; i < nb; i++) {
      var side = srnd() < 0.5 ? -1 : 1, l = len * (0.12 + srnd() * 0.2), t = 0.45 + srnd() * 0.5;
      var ax = dx / len, ay = dy / len, c = Math.cos(t), s = Math.sin(t) * side;
      bolt(br[i * 2], br[i * 2 + 1], br[i * 2] + (ax * c - ay * s) * l, br[i * 2 + 1] + (ax * s + ay * c) * l, l * 0.16, -1);
    }
  }
  function strokeBolt(w, outer, mid, a) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (quality > Q_LOW) {
      ctx.globalAlpha = 0.22 * a; ctx.strokeStyle = COLORS[outer]; ctx.lineWidth = w * 5; ctx.stroke();
    }
    ctx.globalAlpha = 0.6 * a; ctx.strokeStyle = COLORS[mid]; ctx.lineWidth = w * 2; ctx.stroke();
    ctx.globalAlpha = a; ctx.strokeStyle = '#fff'; ctx.lineWidth = w * 0.75; ctx.stroke();
  }

  // ---------------------------------------------------------------- 粒子プール（SoA・生成ゼロ）
  function F() { return new Float32Array(P_MAX); }
  var px = F(), py = F(), vx = F(), vy = F(), pg = F(), pd = F(), ps = F(), pl = F(), pm = F(), pr = F(), pw = F();
  var pt = new Uint8Array(P_MAX), pc = new Uint8Array(P_MAX), pn = 0;

  function maxParticles() {
    return quality <= Q_LOW ? 72 : quality < Q_HIGH ? 140 : P_MAX;
  }
  function trimParticles() {
    var cap = maxParticles();
    if (pn > cap) pn = cap;
  }

  function spawn(type, c, x, y, svx, svy, g, drag, size, life, rot, vrot) {
    var cap = maxParticles();
    if (pn > cap) pn = cap;
    var i, j, k, best;
    if (pn < cap) i = pn++;
    else {
      i = rnd() * cap | 0; best = pl[i] / pm[i];
      for (k = 0; k < 4; k++) { j = rnd() * cap | 0; if (pl[j] / pm[j] < best) { best = pl[j] / pm[j]; i = j; } }
    }
    px[i] = x; py[i] = y; vx[i] = svx; vy[i] = svy; pg[i] = g; pd[i] = drag < 0.05 ? 0.05 : drag;
    ps[i] = size; pl[i] = life; pm[i] = life; pr[i] = rot; pw[i] = vrot; pt[i] = type; pc[i] = c;
  }
  function kill(i) {
    var j = --pn;
    if (i === j) return;
    px[i] = px[j]; py[i] = py[j]; vx[i] = vx[j]; vy[i] = vy[j]; pg[i] = pg[j]; pd[i] = pd[j]; ps[i] = ps[j];
    pl[i] = pl[j]; pm[i] = pm[j]; pr[i] = pr[j]; pw[i] = pw[j]; pt[i] = pt[j]; pc[i] = pc[j];
  }
  function updateParticles(dt) {
    for (var i = pn - 1; i >= 0; i--) {
      pl[i] -= dt;
      if (pl[i] <= 0) { kill(i); continue; }
      var k = pd[i], e = Math.exp(-k * dt), f = (1 - e) / k, vt = pg[i] / k;
      px[i] += vx[i] * f; vx[i] *= e;
      py[i] += vt * dt + (vy[i] - vt) * f; vy[i] = vt + (vy[i] - vt) * e;
      pr[i] += pw[i] * dt;
    }
  }
  function drawParticles(pass) {
    for (var i = 0; i < pn; i++) {
      var t = pt[i];
      if (ADDITIVE[t] !== pass) continue;
      var u = pl[i] / pm[i], a = u * 2.4, s = ps[i], sx, sy, rot = pr[i];
      if (a > 1) a = 1;
      if (t === STREAK) {
        var sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
        rot = Math.atan2(vy[i], vx[i]); sx = (s + sp * 0.07) / 60; sy = s * (0.4 + 0.6 * u) / 22;
      } else if (t === SMOKE) {
        sx = sy = s * (2.4 - 1.4 * u) / 60; a = Math.min((1 - u) * 8, u * 1.3, 1) * 0.36;
      } else if (t === CONFETTI) {
        sx = s / 48; sy = sx * Math.cos(rot * 2.3); rot = rot * 0.6;
      } else if (t === GLOW) {
        sx = sy = s * (0.35 + 0.65 * u) / 34;
      } else if (t === STAR) {
        sx = sy = s * (0.55 + 0.45 * Math.sin(pl[i] * 22 + i)) * (0.4 + 0.6 * u) / 34;
      } else sx = sy = s / 56;
      if (a <= 0.015) continue;
      var c, n;
      var noRot = (t === GLOW || t === SMOKE);
      if (worldPass && worldCamActive) {
        if (noRot) {
          ctx.setTransform(
            wmA * sx, wmB * sx, wmC * sy, wmD * sy,
            wmA * px[i] + wmC * py[i] + wmE, wmB * px[i] + wmD * py[i] + wmF
          );
        } else {
          c = Math.cos(rot); n = Math.sin(rot);
          ctx.setTransform(
            (wmA * c + wmC * n) * sx, (wmB * c + wmD * n) * sx,
            (-wmA * n + wmC * c) * sy, (-wmB * n + wmD * c) * sy,
            wmA * px[i] + wmC * py[i] + wmE, wmB * px[i] + wmD * py[i] + wmF
          );
        }
      } else if (noRot) {
        ctx.setTransform(D * sx, 0, 0, D * sy, px[i] * D, py[i] * D);
      } else {
        c = Math.cos(rot) * D; n = Math.sin(rot) * D;
        ctx.setTransform(c * sx, n * sx, -n * sy, c * sy, px[i] * D, py[i] * D);
      }
      ctx.globalAlpha = a;
      ctx.drawImage(atlas, pc[i] * CELL, t * CELL, CELL, CELL, -32, -32, 64, 64);
    }
    base();
  }

  // 属性ごとに質感を変えた飛び散り
  function burst(attr, x, y, power, count) {
    var pal = ATTR_PAL[attr], n = count * quality | 0, i, a, v, c;
    for (i = 0; i < n; i++) {
      a = rnd() * TAU; c = pal[rnd() * pal.length | 0];
      var m = i % 20, k = power * S;
      if (m < 8) {
        v = rr(420, 1500) * k;
        var stCol = attr === DARK ? (rnd() < 0.55 ? CRIMSON : VIOLET) : (rnd() < 0.3 ? WHITE : c);
        spawn(STREAK, stCol, x, y, Math.cos(a) * v, Math.sin(a) * v, attr === FIRE ? -200 : attr === DARK ? -40 : 120, 4.2, rr(7, 14) * S, rr(0.35, 0.85), 0, 0);
      } else if (m < 13) {
        v = rr(140, 760) * k;
        if (attr === LIGHT) spawn(STAR, c, x, y, Math.cos(a) * v, Math.sin(a) * v, 0, 2.6, rr(18, 46) * S, rr(0.6, 1.3), rnd() * 6, rr(-3, 3));
        else if (attr === DARK) spawn(rnd() < 0.45 ? STAR : GLOW, rnd() < 0.4 ? CRIMSON : VIOLET, x, y, Math.cos(a) * v, Math.sin(a) * v, -60, 2.5, rr(14, 38) * S, rr(0.55, 1.15), rnd() * 6, rr(-4, 4));
        else spawn(GLOW, c, x, y, Math.cos(a) * v, Math.sin(a) * v, attr === FIRE ? -420 : attr === WATER ? 520 : 0, 2.6, rr(12, 34) * S, rr(0.5, 1.1), 0, 0);
      } else if (m < 17) {
        v = rr(220, 900) * k;
        if (attr === WATER) spawn(rnd() < 0.55 ? CRYSTAL : SHARD, rnd() < 0.5 ? ICE : CYAN, x, y, Math.cos(a) * v, Math.sin(a) * v - 180 * S, 760 * S, 1.6, rr(14, 34) * S, rr(0.7, 1.2), rnd() * 6, rr(-9, 9));
        else if (attr === WIND) spawn(BLADE, c, x, y, Math.cos(a) * v, Math.sin(a) * v, -60, 2.2, rr(20, 46) * S, rr(0.5, 1.0), rnd() * 6, rr(-16, 16));
        else if (attr === THUNDER) spawn(STAR, rnd() < 0.5 ? WHITE : CYAN, x, y, Math.cos(a) * v, Math.sin(a) * v, 0, 4, rr(16, 34) * S, rr(0.25, 0.6), rnd() * 6, 0);
        else if (attr === LIGHT) spawn(SHARD, c, x, y, Math.cos(a) * v, Math.sin(a) * v, 300 * S, 1.8, rr(10, 22) * S, rr(0.6, 1.1), rnd() * 6, rr(-10, 10));
        else if (attr === DARK) spawn(SHARD, rnd() < 0.55 ? VOID : CRIMSON, x, y, Math.cos(a) * v, Math.sin(a) * v - 90 * S, 240 * S, 1.9, rr(12, 28) * S, rr(0.65, 1.15), rnd() * 6, rr(-11, 11));
        else spawn(SHARD, rnd() < 0.5 ? RED : ORANGE, x, y, Math.cos(a) * v, Math.sin(a) * v - 160 * S, 820 * S, 1.4, rr(8, 22) * S, rr(0.6, 1.1), rnd() * 6, rr(-12, 12));
      } else {
        v = rr(50, 260) * k;
        spawn(SMOKE, attr === FIRE ? RED : attr === DARK ? VOID : ATTR_SUB[attr], x + rr(-20, 20), y + rr(-20, 20), Math.cos(a) * v, Math.sin(a) * v - 40, attr === FIRE ? -120 : attr === DARK ? -70 : 0, 2.2, rr(60, 130) * S, rr(0.6, 1.2), 0, 0);
      }
    }
  }

  // ---------------------------------------------------------------- 固定個数の演出スロット
  function pool(n, make) { var a = [], i; for (i = 0; i < n; i++) a.push(make()); return a; }
  function take(list) {
    var best = list[0], i;
    for (i = 0; i < list.length; i++) {
      if (!list[i].on) { best = list[i]; break; }
      if (list[i].t > best.t) best = list[i];
    }
    best.on = true; best.t = 0; return best;
  }
  var rings = pool(24, function () { return { on: false, t: 0, x: 0, y: 0, r: 0, dur: 1, w: 1, c: 0, sq: 1 }; });
  var beams = pool(4, function () { return { on: false, t: 0, attr: 0, x0: 0, y0: 0, x1: 0, y1: 0, ang: 0, len: 0, acc: 0, id: 0 }; });
  var impacts = pool(6, function () { return { on: false, t: 0, attr: 0, x: 0, y: 0, k: 1, id: 0 }; });
  var popups = pool(12, function () { return { on: false, t: 0, x: 0, y: 0, vx: 0, big: false, sp: null }; });
  var slashes = pool(4, function () { return { on: false, t: 0, speedScale: 1, x: 0, y: 0, attr: LIGHT, id: 0, hitDone: false, calm: false, sp: null }; });
  var cut = { on: false, t: 0, speedScale: 1, id: 0, main: '#fff', accent: '#fff', c: 0, c2: 0, grad: null, label: null, sub: null };
  var pack = { on: false, t: 0, id: 0, tier: 0, x: 0, y: 0, acc: 0, title: null };
  var lrFx = { on: false, t: 0, id: 0, acc: 0, calm: false, isBoss: false, label: null, sub: null, grad: null };
  var upgFx = { on: false, t: 0, id: 0, acc: 0, calm: false, from: RARITY_META.R, to: RARITY_META.SSR, x: 0, y: 0, title: null };
  var tenFx = { on: false, t: 0, id: 0, acc: 0, lit: 0, calm: false, meta: RARITY_META.SR, x: 0, y: 0 };
  var bossSummon = { on: false, t: 0, speedScale: 1, id: 0, acc: 0, calm: false, attr: DARK, x: 0, y: 0, title: null, name: null, quote: null, grad: null, img: null, imgSrc: '', focusX: 0.5, focusY: 0.34, hasArtFrame: false };
  var bossImgCache = Object.create(null);
  var bossClash = { on: false, t: 0, speedScale: 1, id: 0, calm: false, vertical: false, attrA: FIRE, attrB: DARK, label: null };
  var overdrive = { on: false, t: 0, speedScale: 1, id: 0, calm: false, attr: LIGHT, label: null, sub: null, power: null, grad: null };
  var bossGet = { on: false, t: 0, speedScale: 1, id: 0, acc: 0, calm: false, attr: DARK, title: null, name: null, quote: null };
  var finishFx = { on: false, t: 0, speedScale: 1, id: 0, x: 0, y: 0, attr: LIGHT, isBoss: false, calm: false, slowDone: false, textSp: null };
  var relics = pool(3, function () { return { on: false, t: 0, x: 0, y: 0, c: GOLD, hex: '#ffc226', sp: null, id: 0 }; });
  var ambOn = false, ambA = 0;
  var idGen = 1;

  function takeLimited(list, limit) {
    var n = Math.min(list.length, limit), best = list[0], i;
    for (i = 0; i < n; i++) {
      if (!list[i].on) { best = list[i]; break; }
      if (list[i].t > best.t) best = list[i];
    }
    best.on = true; best.t = 0; return best;
  }
  function maxRings() {
    return quality <= Q_LOW ? 8 : quality < Q_HIGH ? 14 : rings.length;
  }
  function ring(x, y, r, delay, dur, w, c, sq) {
    var o = takeLimited(rings, maxRings());
    o.t = -delay; o.x = x; o.y = y; o.r = r; o.dur = dur; o.w = w; o.c = c; o.sq = sq || 1;
  }
  function drawRings() {
    var isLow = quality <= Q_LOW, isMid = quality <= Q_MID;
    for (var i = 0; i < rings.length; i++) {
      var o = rings[i];
      if (!o.on || o.t < 0) continue;
      var u = c01(o.t / o.dur), a = (1 - u) * (1 - u);
      if (a <= 0.015) continue;
      var r = safeR(o.r * outQuart(u) + 2);
      var w = 1.5 + (o.w - 1.5) * (1 - outCubic(u));
      ctx.beginPath();
      if (o.sq === 1) safeArc(ctx, o.x, o.y, r, 0, TAU);
      else safeEllipse(ctx, o.x, o.y, r, r * o.sq, 0, 0, TAU);
      ctx.strokeStyle = COLORS[o.c];
      if (!isMid) {
        ctx.globalAlpha = a * 0.3; ctx.lineWidth = w * 3; ctx.stroke();
      }
      ctx.globalAlpha = a; ctx.lineWidth = w; ctx.stroke();
      if (!isLow) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = w * 0.35; ctx.stroke();
      }
    }
  }

  function addTrauma(v) { trauma = clamp(trauma + v, 0, 1); }
  // 単一デッドライン管理（多重ヒット時に短いフリーズが長いフリーズを潰さない）
  function applyHitStop(ms, allowLong) {
    var raw = num(ms, 0);
    if (raw <= 0) return;
    var cap = allowLong ? HIT_CAP_LONG : HIT_CAP_NORMAL;
    var eff = optCalm ? clamp(raw * 0.55, 25, 50) : clamp(raw, 0, cap);
    var deadline = realT + eff / 1000;
    if (deadline > hitStopUntil) hitStopUntil = deadline;
    hitStop = Math.max(0, hitStopUntil - realT);
  }
  function flash(x, y, c, r, a, forceCalm) {
    var isCalm = forceCalm || optCalm;
    if (isCalm) {
      // ひかりひかえめ：強い白フラッシュを廃止し、穏やかな枠ティント（opacity 0.25, 220msフェード）へ置換
      tintC = c;
      tintA = Math.max(tintA, Math.min(0.25, a * 0.32));
      return;
    }
    if (realT - flashLast < FLASH_GAP) return;
    flashLast = realT; flashX = x; flashY = y; flashC = c; flashR = r; flashA = Math.min(0.85, a);
  }
  function focus(x, y, c, k) { focusT = 0; focusX = x; focusY = y; focusC = c; focusK = k; }

  function spawnImpact(attr, x, y, k) {
    for (var i = 0; i < impacts.length; i++) {
      var o = impacts[i];
      if (o.on && o.attr === attr && o.t < 0.35 && Math.abs(o.x - x) < 90 && Math.abs(o.y - y) < 90) {
        if (k > o.k) o.k = k;
        return;
      }
    }
    o = take(impacts); o.attr = attr; o.x = x; o.y = y; o.k = k; o.id = idGen++;
  }

  function tryVibrate(pat) {
    if (optCalm || !pat) return;
    try {
      if (global.navigator && typeof global.navigator.vibrate === 'function') global.navigator.vibrate(pat);
    } catch (e) {}
  }

  // ---------------------------------------------------------------- 集中線＆穏やか枠ティント
  function drawFocus() {
    if (focusT >= focusDur) return;
    var u = focusT / focusDur, a = (1 - u * u) * (optCalm ? 0.3 : 1) * (finishFx.on ? 0.45 : 1);
    if (a <= 0.01) return;
    var n = quality <= Q_LOW ? 14 : quality < Q_HIGH ? 24 : 48, p, i;
    var passes = quality <= Q_LOW ? 1 : 2;
    var m = Math.min(W, H);
    for (p = 0; p < passes; p++) {
      // calm 時は静止スピード線（点滅させない）
      seed((optCalm ? 0 : (focusT / 0.06 | 0)) + 31 * idGen);
      ctx.beginPath();
      for (i = 0; i < n; i++) {
        var ang = (i + srnd()) / n * TAU, w = (0.006 + srnd() * 0.018) * focusK, ri = m * (0.24 + srnd() * 0.2 + u * 0.12);
        if (passes > 1 && (i % 3 === 0) !== (p === 1)) continue;
        ctx.moveTo(focusX + Math.cos(ang) * ri, focusY + Math.sin(ang) * ri);
        ctx.lineTo(focusX + Math.cos(ang - w) * diag * 1.1, focusY + Math.sin(ang - w) * diag * 1.1);
        ctx.lineTo(focusX + Math.cos(ang + w) * diag * 1.1, focusY + Math.sin(ang + w) * diag * 1.1);
        ctx.closePath();
      }
      ctx.fillStyle = p ? '#fff' : COLORS[focusC]; ctx.globalAlpha = a * (p ? 0.8 : 0.55); ctx.fill();
    }
  }

  function drawCalmTint() {
    if (tintA <= 0.004) return;
    var border = Math.round(Math.max(24, Math.min(W, H) * 0.09));
    var hex = COLORS[tintC] || COLORS[GOLD];
    if (tintCache.w !== W || tintCache.h !== H || tintCache.border !== border || tintCache.hex !== hex) {
      tintCache.w = W; tintCache.h = H; tintCache.border = border; tintCache.hex = hex;
      var gTop = ctx.createLinearGradient(0, 0, 0, border);
      gTop.addColorStop(0, rgba(hex, 1)); gTop.addColorStop(1, rgba(hex, 0));
      var gBot = ctx.createLinearGradient(0, H, 0, H - border);
      gBot.addColorStop(0, rgba(hex, 1)); gBot.addColorStop(1, rgba(hex, 0));
      var gLeft = ctx.createLinearGradient(0, 0, border, 0);
      gLeft.addColorStop(0, rgba(hex, 0.85)); gLeft.addColorStop(1, rgba(hex, 0));
      var gRight = ctx.createLinearGradient(W, 0, W - border, 0);
      gRight.addColorStop(0, rgba(hex, 0.85)); gRight.addColorStop(1, rgba(hex, 0));
      tintCache.top = gTop; tintCache.bot = gBot; tintCache.left = gLeft; tintCache.right = gRight;
    }
    over(); base();
    ctx.globalAlpha = c01(tintA);
    ctx.fillStyle = tintCache.top; ctx.fillRect(0, 0, W, border);
    ctx.fillStyle = tintCache.bot; ctx.fillRect(0, H - border, W, border);
    ctx.fillStyle = tintCache.left; ctx.fillRect(0, 0, border, H);
    ctx.fillStyle = tintCache.right; ctx.fillRect(W - border, 0, border, H);
  }

  // ---------------------------------------------------------------- ビーム6種（ローカル座標：x が進行方向）
  function flameBody(x0, x1, w, t, k) {
    var x, st = Math.max(14, (x1 - x0) / 40), h, e, n = Math.ceil((x1 - x0) / st), i;
    ctx.beginPath(); ctx.moveTo(x0, 0);
    for (i = 0; i <= n; i++) {
      x = Math.min(x0 + i * st, x1);
      e = Math.min(1, 0.35 + (x - x0) / 180) * Math.sqrt(c01((x1 - x) / (w * 1.3)));
      h = w * k * e * (0.8 + 0.2 * Math.sin(x * 0.04 - t * 24) + 0.16 * Math.sin(x * 0.09 - t * 38));
      ctx.lineTo(x, -h);
    }
    for (i = n; i >= 0; i--) {
      x = Math.min(x0 + i * st, x1);
      e = Math.min(1, 0.35 + (x - x0) / 180) * Math.sqrt(c01((x1 - x) / (w * 1.3)));
      h = w * k * e * (0.8 + 0.2 * Math.sin(x * 0.043 - t * 26 + 2) + 0.16 * Math.sin(x * 0.085 - t * 35 + 1));
      ctx.lineTo(x, h);
    }
    ctx.closePath();
  }
  function flameLayers(x0, x1, w, t, a) {
    add(); band(RED, x0 - w * 0.4, x1 + w * 0.4, w * 3, 0.55 * a);
    over();
    flameBody(x0, x1, w, t, 1.12); ctx.fillStyle = '#d9210c'; ctx.globalAlpha = 0.62 * a; ctx.fill();
    flameBody(x0, x1, w, t * 1.1, 0.8); ctx.fillStyle = '#ff7a00'; ctx.globalAlpha = 0.85 * a; ctx.fill();
    flameBody(x0, x1, w, t * 1.25, 0.5); ctx.fillStyle = '#ffd02e'; ctx.globalAlpha = 0.95 * a; ctx.fill();
    flameBody(x0, x1, w, t * 1.4, 0.24); ctx.fillStyle = '#fffbe0'; ctx.globalAlpha = a; ctx.fill();
  }
  function tongues(x0, x1, w, t, a, n, speed) {
    var cnt = Math.max(5, Math.round(n * quality));
    add();
    for (var i = 0; i < cnt; i++) {
      var u = frac(i * 0.618 + t * speed), x = x0 + (x1 - x0) * u, side = i % 2 ? 1 : -1;
      var s = w * (1.5 + 0.9 * frac(i * 0.37)), y = side * w * (0.35 + 0.6 * frac(i * 0.73));
      ctx.globalAlpha = a * Math.min(1, u * 6, (1 - u) * 5) * 0.8;
      ctx.drawImage(tongue, x - s * 0.5, y - s * 0.42, s * 2.1, s * 0.84);
    }
  }

  function beamFire(b, x0, x1, w, t, a) {
    flameLayers(x0, x1, w, t, a);
    tongues(x0, x1, w, t, a, 20, 2.1);
    var r = w * (2.3 + 0.25 * Math.sin(t * 40));
    glow(RED, x1, 0, r * 1.7, 0.7 * a); glow(ORANGE, x1, 0, r * 1.2, 0.9 * a); glow(WHITE, x1, 0, r * 0.7, 0.9 * a);
  }

  function waveY(x, t, w) { return Math.sin(x * 0.0105 - t * 11) * w * 0.55; }
  function helix(x0, x1, w, t, front) {
    var st = 14, prev = false, x, s, ph, on, k;
    ctx.beginPath();
    for (s = 0; s < 2; s++) {
      prev = false;
      for (x = x0; x <= x1; x += st) {
        ph = x * 0.034 - t * 24 + s * Math.PI; on = (Math.cos(ph) > 0) === front;
        k = Math.min(1, 0.3 + (x - x0) / 150);
        if (on) { var y = waveY(x, t, w) + Math.sin(ph) * w * 1.35 * k; if (prev) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        prev = on;
      }
    }
  }
  function beamWater(b, x0, x1, w, t, a) {
    var x, i, st = quality <= Q_LOW ? 26 : quality < Q_HIGH ? 20 : 14;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    add(); band(BLUE, x0, x1, w * 3, 0.5 * a);
    over(); helix(x0, x1, w, t, false);
    ctx.strokeStyle = '#0c4fd0'; ctx.globalAlpha = 0.8 * a; ctx.lineWidth = w * 0.42; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, waveY(x0, t, w));
    for (x = x0; x < x1; x += st) ctx.lineTo(x, waveY(x, t, w));
    ctx.strokeStyle = '#0a56e0'; ctx.globalAlpha = 0.9 * a; ctx.lineWidth = w * 1.25; ctx.stroke();
    ctx.strokeStyle = '#21c4ff'; ctx.lineWidth = w * 0.86; ctx.stroke();
    ctx.strokeStyle = '#d8fbff'; ctx.lineWidth = w * 0.26; ctx.stroke();
    if (quality > Q_LOW) {
      ctx.beginPath();
      for (x = x0 + frac(t * 6) * 26; x < x1 - w; x += 26) {
        var y = waveY(x, t, w), q = w * 0.4;
        ctx.moveTo(x - q * 0.5, y - q); ctx.quadraticCurveTo(x + q * 0.6, y, x - q * 0.5, y + q);
      }
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.5 * a; ctx.lineWidth = 2.5; ctx.stroke();
    }
    helix(x0, x1, w, t, true);
    ctx.strokeStyle = '#22d3ff'; ctx.globalAlpha = 0.95 * a; ctx.lineWidth = w * 0.4; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = w * 0.13; ctx.stroke();
    add(); glow(CYAN, x1, waveY(x1, t, w), w * 3.4, 0.7 * a);
    over();
    var hy = waveY(x1, t, w), sl = Math.cos(x1 * 0.0105 - t * 11) * 0.0105 * w * 0.55, hs = w * 5.2;
    var flip = Math.cos(b.ang) < 0 ? -1 : 1, open = 1 + 0.05 * Math.sin(t * 30);
    ctx.save(); ctx.translate(x1, hy); ctx.rotate(Math.atan(sl)); ctx.scale(1, flip);
    ctx.globalAlpha = a; ctx.drawImage(dragon, -hs * 0.72, -hs * 0.35 * open, hs, hs * 0.667 * open);
    ctx.restore();
    add();
    var bubN = Math.max(4, Math.round(14 * quality));
    for (i = 0; i < bubN; i++) {
      var u = frac(i * 0.618 + t * 1.3), bs = w * (0.25 + 0.4 * frac(i * 0.31));
      ctx.globalAlpha = a * (1 - u) * 0.8;
      ctx.drawImage(atlas, ICE * CELL, BUBBLE * CELL, CELL, CELL, x0 + (x1 - x0) * u, Math.sin(i * 2.4 + t * 5) * w * 1.7, bs, bs);
    }
  }

  function beamThunder(b, x0, x1, w, t, a) {
    var f = t / 0.045 | 0, L = x1 - x0;
    add(); band(VIOLET, x0, x1, w * 3.2, 0.5 * a); band(BLUE, x0, x1, w * 1.6, 0.4 * a);
    seed(f * 7 + b.id * 131); ctx.beginPath();
    bolt(x0, 0, x1, 0, w * 1.9, 0); bolt(x0, 0, x1, 0, w * 1.6, 0);
    strokeBolt(w * 0.1, VIOLET, CYAN, 0.75 * a);
    seed(f * 13 + b.id * 57); ctx.beginPath();
    bolt(x0, 0, x1, 0, w * 1.25, 5);
    strokeBolt(w * 0.27, VIOLET, CYAN, a);
    glow(CYAN, x1, 0, w * 3, 0.75 * a); glow(WHITE, x1, 0, w * 1.7, a);
    for (var i = 0; i < 5; i++) glow(ICE, x0 + L * frac(i * 0.23 + t * 1.9), (srnd() - 0.5) * w * 2, w * 0.9, 0.7 * a);
  }

  function beamWind(b, x0, x1, w, t, a) {
    var i, s, x, k;
    var streamN = quality <= Q_LOW ? 2 : quality < Q_HIGH ? 3 : 4;
    var bladeN = quality <= Q_LOW ? 3 : quality < Q_HIGH ? 5 : 7;
    var stepX = quality <= Q_LOW ? 22 : 12;
    add(); band(GREEN, x0, x1, w * 3, 0.42 * a);
    ctx.lineCap = 'round';
    for (s = 0; s < streamN; s++) {
      ctx.beginPath();
      for (x = x0, i = 0; x <= x1; x += stepX, i++) {
        k = Math.min(1, 0.25 + (x - x0) / 260);
        var y = Math.sin(x * 0.02 - t * 26 + s * TAU / streamN) * w * (1.1 + 0.6 * k) * k;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = COLORS[s % 2 ? LIME : GREEN]; ctx.globalAlpha = 0.28 * a; ctx.lineWidth = w * 0.3; ctx.stroke();
      ctx.strokeStyle = '#f0fff6'; ctx.globalAlpha = 0.8 * a; ctx.lineWidth = w * 0.06; ctx.stroke();
    }
    for (i = 0; i < bladeN; i++) {
      var u = frac(i / bladeN + t * 2.3); x = x0 + (x1 - x0) * u;
      var h = w * (2.2 + 2.6 * u);
      ctx.save(); ctx.translate(x, 0); ctx.rotate((i % 2 ? 0.34 : -0.34));
      ctx.globalAlpha = a * Math.min(1, u * 5, (1 - u) * 8 + 0.15);
      ctx.drawImage(crescent, -h * 0.4, -h * 0.5, h * 0.5, h);
      if (quality > Q_LOW) {
        ctx.globalAlpha *= 0.35; ctx.drawImage(crescent, -h * 0.75, -h * 0.42, h * 0.42, h * 0.84);
      }
      ctx.restore();
    }
    var windLineN = quality <= Q_LOW ? 6 : 14;
    ctx.beginPath();
    for (i = 0; i < windLineN; i++) {
      u = frac(i * 0.618 + t * 3.4); x = x0 + (x1 - x0) * u; y = (frac(i * 0.377) - 0.5) * w * 3.4;
      ctx.moveTo(x, y); ctx.lineTo(Math.min(x + w * 2.2, x1), y);
    }
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.55 * a; ctx.lineWidth = 2; ctx.stroke();
  }

  function beamLight(b, x0, x1, w, t, a) {
    var x, i, s, tile = w * 11, hw = w * 2.6 * (1 + 0.06 * Math.sin(t * 46));
    add(); band(VIOLET, x0, x1, w * 5, 0.5 * a);
    ctx.globalAlpha = a;
    ctx.save(); ctx.beginPath(); ctx.moveTo(x0, 0); ctx.quadraticCurveTo(x0, -hw, x0 + hw, -hw);
    ctx.lineTo(Math.max(x0 + hw, x1 - hw), -hw); ctx.quadraticCurveTo(x1 + hw * 0.4, -hw * 0.7, x1 + hw * 0.4, 0);
    ctx.quadraticCurveTo(x1 + hw * 0.4, hw * 0.7, Math.max(x0 + hw, x1 - hw), hw);
    ctx.lineTo(x0 + hw, hw); ctx.quadraticCurveTo(x0, hw, x0, 0); ctx.clip();
    for (x = x0 - frac(-t * 2.6) * tile; x < x1; x += tile) {
      var l = Math.max(x, x0), r = Math.min(x + tile, x1);
      if (r - l > 1) ctx.drawImage(rainbowTex, (l - x) / tile * 512, 0, (r - l) / tile * 512, 128, l, -hw, r - l, hw * 2);
    }
    ctx.restore();
    band(WHITE, x0, x1, w * 1.25, a); band(WHITE, x0, x1, w * 0.7, a);
    for (s = 0; s < 3; s++) {
      ctx.beginPath();
      for (x = x0, i = 0; x <= x1; x += 14, i++) {
        var y = Math.sin(x * 0.022 - t * 22 + s * TAU / 3) * w * 1.5;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = COLORS[s === 0 ? GOLD : s === 1 ? MAGENTA : CYAN];
      ctx.globalAlpha = 0.9 * a; ctx.lineWidth = w * 0.13; ctx.stroke();
    }
    var ellN = quality <= Q_LOW ? 3 : quality < Q_HIGH ? 4 : 6;
    for (i = 0; i < ellN; i++) {
      var u = frac(i / ellN + t * 1.7); x = x0 + (x1 - x0) * u;
      ctx.beginPath(); safeEllipse(ctx, x, 0, w * 0.6, w * (1.7 + u * 0.9), 0, 0, TAU);
      ctx.strokeStyle = COLORS[RAINBOW[(i + 2) % 9]]; ctx.globalAlpha = a * (1 - u * 0.6); ctx.lineWidth = w * 0.14; ctx.stroke();
    }
    glow(MAGENTA, x1, 0, w * 5, 0.7 * a); glow(WHITE, x1, 0, w * 3, a);
  }

  function beamDark(b, x0, x1, w, t, a) {
    var x, i, s, f = t / 0.045 | 0;
    add(); band(VOID, x0 - w * 0.4, x1 + w * 0.4, w * 3.8, 0.72 * a);
    band(VIOLET, x0, x1, w * 2.1, 0.48 * a);
    over();
    flameBody(x0, x1, w, t * 0.9, 1.18); ctx.fillStyle = '#090214'; ctx.globalAlpha = 0.88 * a; ctx.fill();
    flameBody(x0, x1, w, t * 1.1, 0.78); ctx.fillStyle = '#2d0857'; ctx.globalAlpha = 0.82 * a; ctx.fill();
    flameBody(x0, x1, w, t * 1.3, 0.36); ctx.fillStyle = '#12031f'; ctx.globalAlpha = 0.92 * a; ctx.fill();
    add(); ctx.lineCap = 'round';
    for (s = 0; s < 3; s++) {
      ctx.beginPath();
      for (x = x0, i = 0; x <= x1; x += 14, i++) {
        var y = Math.sin(x * 0.025 - t * 23 + s * TAU / 3) * w * (1.25 + 0.25 * Math.sin(t * 14 + s));
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = COLORS[s === 0 ? CRIMSON : VIOLET];
      ctx.globalAlpha = (s === 0 ? 0.92 : 0.7) * a; ctx.lineWidth = w * (s === 0 ? 0.16 : 0.22); ctx.stroke();
    }
    seed(f * 11 + b.id * 97); ctx.beginPath();
    bolt(x0, 0, x1, 0, w * 1.1, 4);
    strokeBolt(w * 0.22, VOID, CRIMSON, 0.95 * a);
    over();
    var r = w * (2.2 + 0.18 * Math.sin(t * 32));
    ctx.save(); ctx.translate(x1, 0); ctx.rotate(t * 6.5);
    ctx.globalAlpha = 0.9 * a; ctx.drawImage(voidVortex, -r * 1.35, -r * 1.35, r * 2.7, r * 2.7);
    ctx.restore();
    add();
    glow(CRIMSON, x1, 0, r * 1.45, 0.85 * a); glow(VIOLET, x1, 0, r * 1.9, 0.6 * a);
    band(CRIMSON, x1 - r * 1.6, x1 + r * 1.6, w * 0.26, 0.9 * a);
    band(WHITE, x1 - r * 1.0, x1 + r * 1.0, w * 0.1, 0.9 * a);
  }

  var BEAM_DRAW = [beamFire, beamWater, beamThunder, beamWind, beamLight, beamDark];

  function drawBeams() {
    for (var i = 0; i < beams.length; i++) {
      var b = beams[i];
      if (!b.on) continue;
      var t = b.t, m = ATTR_MAIN[b.attr], w = 46 * S;
      add(); base();
      var ch = c01(t / BEAM_CHARGE), out = 1 - c01((t - BEAM_HOLD) / 0.2);
      if (b.attr === DARK) {
        over(); spin(voidVortex, b.x0, b.y0, 155 * S * outBack(t / 0.2), t * 5.2, 0.92 * out);
        add(); base(); glow(CRIMSON, b.x0, b.y0, 110 * S * ch, 0.85 * out); glow(VIOLET, b.x0, b.y0, 155 * S * ch, 0.65 * out);
      } else {
        glow(m, b.x0, b.y0, 150 * S * ch, 0.8 * out); glow(WHITE, b.x0, b.y0, 70 * S * ch, out);
        if (b.attr === LIGHT) spin(galaxy, b.x0, b.y0, 170 * S * outBack(t / 0.2), -t * 5, out);
      }
      if (t <= BEAM_CHARGE) { base(); continue; }
      var x1 = b.len * inQuad((t - BEAM_CHARGE) / (BEAM_HIT - BEAM_CHARGE));
      var x0 = b.len * inQuad((t - BEAM_HOLD) / (BEAM_END - BEAM_HOLD));
      var a = 1 - inQuad((t - BEAM_HOLD) / (BEAM_END - BEAM_HOLD));
      w *= 1 + 0.5 * Math.exp(-Math.abs(t - BEAM_HIT) * 9);
      w *= 0.35 + 0.65 * a;
      if (x1 - x0 > 4 && a > 0.01) {
        local(b.x0, b.y0, b.ang);
        BEAM_DRAW[b.attr](b, x0, x1, w, t, a);
      }
      base();
    }
  }

  function updateBeams(dt) {
    for (var i = 0; i < beams.length; i++) {
      var b = beams[i];
      if (!b.on) continue;
      var p = b.t; b.t += dt;
      if (p < BEAM_HIT && b.t >= BEAM_HIT) {
        spawnImpact(b.attr, b.x1, b.y1, 0.8);
        ring(b.x1, b.y1, 230 * S, 0, 0.5, 16 * S, ATTR_MAIN[b.attr]);
        burst(b.attr, b.x1, b.y1, 0.7, 60); addTrauma(0.3);
      }
      if (b.t >= BEAM_END) { b.on = false; continue; }
      if (b.t < BEAM_CHARGE || b.t > BEAM_HOLD) continue;
      b.acc += dt * 170 * quality;
      while (b.acc >= 1) {
        b.acc -= 1;
        var head = inQuad((b.t - BEAM_CHARGE) / (BEAM_HIT - BEAM_CHARGE)), u = rnd() * head;
        var off = rr(-34, 34) * S, x = b.x0 + (b.x1 - b.x0) * u - Math.sin(b.ang) * off, y = b.y0 + (b.y1 - b.y0) * u + Math.cos(b.ang) * off;
        var f = rr(60, 420) * S, dx = Math.cos(b.ang) * f, dy = Math.sin(b.ang) * f, pal = ATTR_PAL[b.attr], c = pal[rnd() * pal.length | 0];
        switch (b.attr) {
          case FIRE: spawn(rnd() < 0.7 ? GLOW : STREAK, c, x, y, dx * 0.5 + rr(-80, 80), dy * 0.5 - rr(40, 200), -300 * S, 1.6, rr(6, 18) * S, rr(0.5, 1.1), 0, 0); break;
          case WATER: spawn(rnd() < 0.35 ? CRYSTAL : rnd() < 0.5 ? BUBBLE : GLOW, c, x, y, dx * 0.6, dy * 0.6 - rr(0, 260), 720 * S, 1.2, rr(8, 22) * S, rr(0.4, 0.9), rnd() * 6, rr(-6, 6)); break;
          case THUNDER: spawn(STREAK, c, x, y, rr(-620, 620) * S, rr(-620, 620) * S, 0, 5, rr(6, 11) * S, rr(0.12, 0.35), 0, 0); break;
          case WIND: spawn(rnd() < 0.5 ? BLADE : STREAK, c, x, y, dx * 1.8, dy * 1.8 + rr(-160, 160), -40, 1.8, rr(10, 28) * S, rr(0.35, 0.8), rnd() * 6, rr(-18, 18)); break;
          case DARK: spawn(rnd() < 0.45 ? SMOKE : rnd() < 0.65 ? STREAK : STAR, rnd() < 0.4 ? CRIMSON : rnd() < 0.7 ? VOID : VIOLET, x, y, dx * 0.55 + rr(-140, 140), dy * 0.55 + rr(-140, 140), -50 * S, 2.0, rr(10, 32) * S, rr(0.4, 0.95), rnd() * 6, rr(-8, 8)); break;
          default: spawn(STAR, c, x, y, dx * 0.7 + rr(-120, 120), dy * 0.7 + rr(-160, 160), 0, 1.8, rr(12, 34) * S, rr(0.5, 1.1), rnd() * 6, rr(-2, 2));
        }
      }
    }
  }

  // ---------------------------------------------------------------- 着弾の属性演出
  var IMPACT_END = 1.0;
  function drawImpacts() {
    for (var q = 0; q < impacts.length; q++) {
      var o = impacts[q];
      if (!o.on) continue;
      var t = o.t, k = o.k * S, a = 1 - inQuad((t - 0.45) / (IMPACT_END - 0.45)), i, u, n, r, ang;
      add(); base();
      glow(ATTR_MAIN[o.attr], o.x, o.y, 260 * k * outCubic(t / 0.12), 0.75 * a);
      switch (o.attr) {
        case FIRE:
          var len = 520 * k * outQuart(t / 0.3), w = 74 * k * (0.4 + 0.6 * a);
          local(o.x, o.y + 40 * k, -Math.PI / 2);
          flameLayers(0, len, w, t * 0.8 + 3, a); tongues(0, len * 1.05, w, t + o.id, a, 14, 1.9);
          base(); glow(YELLOW, o.x, o.y, 130 * k, 0.8 * a);
          break;
        case WATER:
          over(); n = quality <= Q_LOW ? 5 : quality < Q_HIGH ? 8 : 11;
          for (i = 0; i < n; i++) {
            ang = (i + 0.4 * frac(i * 0.618 + o.id * 0.3)) / n * TAU;
            var g = outBack((t - i % 3 * 0.03) / 0.22), l = (150 + 110 * frac(i * 0.37 + 0.2)) * k * g;
            if (l < 1) continue;
            local(o.x, o.y, ang); ctx.globalAlpha = a * 0.95;
            ctx.drawImage(spike, -l * 0.15, -l - 14 * k, l * 0.3, l);
          }
          add(); spinCell(CRYSTAL, ICE, o.x, o.y, 120 * k * outBack(t / 0.25), t * 1.2, a);
          base(); glow(WHITE, o.x, o.y, 90 * k, 0.8 * a);
          break;
        case THUNDER:
          var f = t / 0.045 | 0;
          if (o.k >= 0.95 && t < 0.42) {
            seed(f * 5 + o.id * 91); ctx.beginPath(); bolt(o.x + 90 * k, -20, o.x, o.y, 90 * k, quality <= Q_LOW ? 2 : 5);
            strokeBolt(9 * k, VIOLET, CYAN, 1 - inQuad(t / 0.42));
          }
          var thN = quality <= Q_LOW ? 4 : quality < Q_HIGH ? 6 : 9;
          seed(f * 11 + o.id * 17); ctx.beginPath();
          for (i = 0; i < thN; i++) {
            ang = (i + srnd() * 0.8) / thN * TAU; r = (150 + 150 * srnd()) * k * outCubic(t / 0.12);
            bolt(o.x, o.y, o.x + Math.cos(ang) * r, o.y + Math.sin(ang) * r, r * 0.2, -1);
          }
          strokeBolt(3.4 * k, VIOLET, CYAN, a); glow(WHITE, o.x, o.y, 110 * k, a);
          break;
        case WIND:
          ctx.lineCap = 'round';
          var wRingN = quality <= Q_LOW ? 5 : quality < Q_HIGH ? 8 : 13;
          for (i = 0; i < wRingN; i++) {
            u = i / Math.max(1, wRingN - 1); r = safeR((34 + 190 * u * u + 50 * u) * k * outCubic(t / 0.2));
            var ph = t * 19 + i * 0.75, yy = o.y + 110 * k - u * 330 * k * outCubic(t / 0.28);
            var xx = o.x + Math.sin(t * 7 + u * 3) * 24 * k * u;
            ctx.beginPath(); safeEllipse(ctx, xx, yy, r, r * 0.27, 0, ph, ph + 4.3);
            if (quality > Q_LOW) {
              ctx.strokeStyle = COLORS[i % 3 ? GREEN : LIME]; ctx.globalAlpha = 0.42 * a; ctx.lineWidth = 15 * k; ctx.stroke();
            }
            ctx.strokeStyle = '#f2fff8'; ctx.globalAlpha = 0.9 * a; ctx.lineWidth = 3 * k; ctx.stroke();
          }
          for (i = 0; i < 2; i++) {
            u = c01((t - i * 0.07) / 0.3); if (u <= 0 || u >= 1) continue;
            local(o.x, o.y, i ? 0.7 : Math.PI - 0.7);
            r = 520 * k * outQuart(u); band(GREEN, -r, r, 34 * k * (1 - u), 1); band(WHITE, -r, r, 13 * k * (1 - u), 1);
          }
          base();
          break;
        case DARK:
          r = 280 * k * outBack(t / 0.28);
          over();
          spin(voidVortex, o.x, o.y, r * 1.15, -t * 3.6, 0.95 * a);
          base();
          ctx.beginPath(); safeArc(ctx, o.x, o.y, r * 0.34 * (1 - 0.3 * t), 0, TAU);
          ctx.fillStyle = '#070112'; ctx.globalAlpha = 0.88 * a; ctx.fill();
          ctx.strokeStyle = COLORS[CRIMSON]; ctx.lineWidth = 4 * k; ctx.globalAlpha = 0.9 * a; ctx.stroke();
          add();
          for (i = 0; i < 2; i++) {
            u = c01((t - i * 0.05) / 0.34); if (u <= 0 || u >= 1) continue;
            local(o.x, o.y, i ? -0.52 : 0.52);
            var sr = 540 * k * outQuart(u);
            band(CRIMSON, -sr, sr, 42 * k * (1 - u), 0.95);
            band(WHITE, -sr * 0.8, sr * 0.8, 12 * k * (1 - u), 0.95);
          }
          base();
          seed((t / 0.05 | 0) * 13 + o.id * 41); ctx.beginPath();
          var dkN = quality <= Q_LOW ? 3 : quality < Q_HIGH ? 4 : 6;
          for (i = 0; i < dkN; i++) {
            ang = (i + srnd() * 0.5) / dkN * TAU; var dr = (140 + 130 * srnd()) * k * outCubic(t / 0.14);
            bolt(o.x, o.y, o.x + Math.cos(ang) * dr, o.y + Math.sin(ang) * dr, dr * 0.18, -1);
          }
          strokeBolt(3.2 * k, VOID, CRIMSON, 0.9 * a);
          if (quality > Q_LOW) flare(CRIMSON, o.x, o.y, 430 * k * (1 - 0.35 * t), -t * 0.45, 0.9 * a);
          glow(VIOLET, o.x, o.y, 170 * k, 0.7 * a);
          break;
        default:
          r = 300 * k * outBack(t / 0.35);
          spin(galaxy, o.x, o.y, r, t * 3.4, a);
          if (quality > Q_MID) spin(raysRainbow, o.x, o.y, r * 1.25, -t * 1.1, 0.75 * a);
          if (quality > Q_LOW) flare(MAGENTA, o.x, o.y, 460 * k * (1 - 0.4 * t), t * 0.5, a);
          glow(WHITE, o.x, o.y, 110 * k, a);
      }
      base();
    }
  }

  // ---------------------------------------------------------------- ボス画像キャッシュ＆安全判定
  function resolveBossImage(srcOrImg) {
    if (!srcOrImg) return null;
    if (typeof srcOrImg === 'string') {
      var key = srcOrImg.trim();
      if (!key) return null;
      if (bossImgCache[key]) return bossImgCache[key];
      if (typeof global.Image !== 'function') return null;
      try {
        var img = new global.Image();
        img.decoding = 'async';
        img._vfxBroken = false;
        img.onerror = function () { img._vfxBroken = true; };
        img.src = key;
        bossImgCache[key] = img;
        return img;
      } catch (e) {
        return null;
      }
    }
    if (typeof srcOrImg === 'object') return srcOrImg;
    return null;
  }
  function isDrawableImage(img) {
    if (!img || typeof img !== 'object' || img._vfxBroken) return false;
    if (img.complete === false) return false;
    var iw = num(img.naturalWidth, 0) || num(img.width, 0);
    var ih = num(img.naturalHeight, 0) || num(img.height, 0);
    return iw > 0 && ih > 0;
  }
  var BOSS_DEFAULT_FOCUS = {
    boss_01: [0.40, 0.34],
    boss_02: [0.39, 0.30],
    boss_03: [0.50, 0.24],
    boss_04: [0.50, 0.32],
    boss_05: [0.50, 0.28],
    boss_06: [0.33, 0.36],
    boss_07: [0.50, 0.28],
    boss_08: [0.50, 0.34],
    boss_09: [0.50, 0.24],
    boss_10: [0.43, 0.30]
  };
  var BOSS_NAME_FOCUS = [
    ['ギガ・ダークドラゴン', [0.40, 0.34]],
    ['デストロイ・メカスカル', [0.39, 0.30]],
    ['アビス・エンペラー', [0.50, 0.24]],
    ['ギャラクシー・オメガドラゴン', [0.50, 0.32]],
    ['エンペラー・ギガカイザー', [0.50, 0.28]],
    ['マグマ・ティラノキング', [0.33, 0.36]],
    ['カゲロウ', [0.50, 0.28]],
    ['フロスト', [0.50, 0.34]],
    ['ナイトロード', [0.50, 0.24]],
    ['ビーストゴッド', [0.43, 0.30]]
  ];
  function parseFocusXY(focusInput, bossFocus, imgSrc, bossName) {
    var fx = 0.5, fy = 0.30;
    var hasExplicit = false;
    var src = focusInput !== undefined ? focusInput : (bossFocus && (bossFocus.focus || bossFocus.pos));
    if (Array.isArray(src) && src.length >= 2) {
      var ax = num(src[0], 50), ay = num(src[1], 30);
      fx = ax > 1 ? ax / 100 : ax;
      fy = ay > 1 ? ay / 100 : ay;
      hasExplicit = true;
    } else if (typeof src === 'string') {
      var parts = src.trim().split(/\s+/);
      var px0 = parseFloat(parts[0]), py0 = parseFloat(parts[1]);
      if (isFinite(px0)) { fx = px0 > 1 ? px0 / 100 : px0; hasExplicit = true; }
      if (isFinite(py0)) { fy = py0 > 1 ? py0 / 100 : py0; hasExplicit = true; }
    } else if (src && typeof src === 'object') {
      if (src.x !== undefined) { fx = num(src.x, 50) > 1 ? num(src.x, 50) / 100 : num(src.x, 0.5); hasExplicit = true; }
      if (src.y !== undefined) { fy = num(src.y, 30) > 1 ? num(src.y, 30) / 100 : num(src.y, 0.30); hasExplicit = true; }
    }
    if (!hasExplicit) {
      var matched = null;
      if (typeof imgSrc === 'string' && imgSrc) {
        var m = imgSrc.match(/boss_\d{2}/i);
        if (m && BOSS_DEFAULT_FOCUS[m[0].toLowerCase()]) matched = BOSS_DEFAULT_FOCUS[m[0].toLowerCase()];
      }
      if (!matched && typeof bossName === 'string' && bossName) {
        for (var i = 0; i < BOSS_NAME_FOCUS.length; i++) {
          if (bossName.indexOf(BOSS_NAME_FOCUS[i][0]) >= 0) { matched = BOSS_NAME_FOCUS[i][1]; break; }
        }
      }
      if (matched) { fx = matched[0]; fy = matched[1]; }
    }
    return [clamp(fx, 0.1, 0.9), clamp(fy, 0.1, 0.9)];
  }

  // ---------------------------------------------------------------- 文字（1文字ずつ事前に焼き、縁取り段と塗り段を分ける・最大48文字＆自然2行折り返し）
  var MAX_TEXT_CHARS = 48;
  var WRAP_THRESHOLD = 20;
  function isSpaceChar(ch) { return ch === ' ' || ch === '\u3000' || ch === '\t'; }
  function isSentenceBreakChar(ch) {
    return ch === '！' || ch === '!' || ch === '？' || ch === '?' || ch === '…' || ch === '。';
  }
  function isClauseBreakChar(ch) { return ch === '、' || ch === ','; }
  function trimCharLine(arr) {
    var s = 0, e = arr.length;
    while (s < e && isSpaceChar(arr[s])) s++;
    while (e > s && isSpaceChar(arr[e - 1])) e--;
    return arr.slice(s, e);
  }
  function splitTextLines(rawText, allowWrap) {
    var raw = String(rawText || '').replace(/\r/g, '');
    if (!raw) return [];
    // 明示的な改行があれば最大2行で分割
    if (allowWrap !== false && raw.indexOf('\n') >= 0) {
      var rawLines = raw.split('\n');
      var l1 = trimCharLine(Array.from(rawLines[0] || ''));
      var l2 = trimCharLine(Array.from(rawLines.slice(1).join(' ')));
      var totalLen = l1.length + l2.length;
      if (totalLen > MAX_TEXT_CHARS) {
        if (l1.length >= MAX_TEXT_CHARS) { l1 = l1.slice(0, MAX_TEXT_CHARS); l2 = []; }
        else { l2 = l2.slice(0, MAX_TEXT_CHARS - l1.length); }
      }
      if (l1.length && l2.length) return [l1, l2];
      return l1.length ? [l1] : (l2.length ? [l2] : []);
    }
    var chars = Array.from(raw).slice(0, MAX_TEXT_CHARS);
    var n = chars.length;
    if (!n) return [];
    if (allowWrap === false || n <= WRAP_THRESHOLD) return [chars];
    var minIdx = Math.max(4, Math.floor(n * 0.28));
    var maxIdx = Math.min(n - 4, Math.ceil(n * 0.76));
    var bestIdx = -1, bestScore = 1e9, i;
    for (i = minIdx; i <= maxIdx; i++) {
      var prev = chars[i - 1], curr = chars[i];
      // 連続する感嘆符・疑問符の途中では割らない
      if (isSentenceBreakChar(prev) && isSentenceBreakChar(curr)) continue;
      var dist = Math.abs(i - n * 0.5) / n;
      var score = 1e9;
      if (isSentenceBreakChar(prev)) {
        score = 0.0 + dist * 0.8;
      } else if (isClauseBreakChar(prev)) {
        score = 0.35 + dist * 1.0;
      } else if (isSpaceChar(curr)) {
        score = 0.45 + dist * 1.1;
      } else if (isSpaceChar(prev)) {
        score = 0.48 + dist * 1.1;
      } else if (prev === '・') {
        score = 0.85 + dist * 1.2;
      }
      if (score < bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) bestIdx = Math.ceil(n / 2);
    var lineA = trimCharLine(chars.slice(0, bestIdx));
    var lineB = trimCharLine(chars.slice(bestIdx));
    if (!lineA.length || !lineB.length) return [chars];
    return [lineA, lineB];
  }

  function TextSprite() {
    this.cv = null; this.n = 0; this.cell = 0; this.css = 0; this.total = 0;
    this.adv = new Float32Array(MAX_TEXT_CHARS);
    this.lines = 1; this.line1Len = 0; this.lineTotals = [0, 0]; this.lineGap = 0;
  }
  function bakeText(sp, text, size, maxW, top, bottom, outline, inner, allowWrap) {
    var lineArr = splitTextLines(text, allowWrap);
    if (!sp.cv) sp.cv = mk(8, 8);
    if (!lineArr.length) {
      sp.n = 0; sp.total = 0; sp.lines = 1; sp.line1Len = 0; sp.lineTotals[0] = 0; sp.lineTotals[1] = 0; sp.lineGap = 0;
      return;
    }
    var l1 = lineArr[0], l2 = lineArr.length > 1 ? lineArr[1] : null;
    var chars = l2 ? l1.concat(l2).slice(0, MAX_TEXT_CHARS) : l1.slice(0, MAX_TEXT_CHARS);
    var n = chars.length, l1Len = Math.min(l1.length, n), i;
    var g = sp.cv.getContext('2d'), w1 = 0, w2 = 0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.font = '900 ' + size + 'px ' + FONT;
    for (i = 0; i < n; i++) {
      sp.adv[i] = g.measureText(chars[i]).width + size * 0.045;
      if (i < l1Len) w1 += sp.adv[i]; else w2 += sp.adv[i];
    }
    var maxLineW = l2 && l1Len < n ? Math.max(w1, w2) : w1;
    if (maxLineW > maxW && maxLineW > 0) {
      var k = maxW / maxLineW;
      size *= k; w1 *= k; w2 *= k; maxLineW = maxW;
      for (i = 0; i < n; i++) sp.adv[i] *= k;
    }
    var css = Math.max(8, size * 1.7);
    var maxResByW = Math.floor(4096 / Math.max(1, n)) / css;
    var res = Math.max(0.25, Math.min(Math.max(1, D), maxResByW));
    var cell = Math.max(2, Math.floor(css * res));
    if (sp.cv.width < n * cell) sp.cv.width = n * cell;
    if (sp.cv.height < cell * 2) sp.cv.height = cell * 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, sp.cv.width, sp.cv.height);
    g.font = '900 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    var gr = g.createLinearGradient(0, -size * 0.46, 0, size * 0.46);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.2, top); gr.addColorStop(0.5, bottom);
    gr.addColorStop(0.52, top); gr.addColorStop(1, bottom);
    for (i = 0; i < n; i++) {
      var cx = (i + 0.5) * cell;
      g.setTransform(res, 0, 0, res, cx, cell * 0.5);
      g.strokeStyle = 'rgba(5,8,28,.75)'; g.lineWidth = size * 0.24; g.strokeText(chars[i], size * 0.05, size * 0.075);
      g.strokeStyle = outline; g.lineWidth = size * 0.23; g.strokeText(chars[i], 0, 0);
      if (inner) { g.strokeStyle = inner; g.lineWidth = size * 0.1; g.strokeText(chars[i], 0, 0); }
      g.setTransform(res, 0, 0, res, cx, cell * 1.5);
      g.fillStyle = gr; g.fillText(chars[i], 0, 0);
    }
    sp.n = n; sp.cell = cell; sp.css = css; sp.total = maxLineW;
    sp.lines = (l2 && l1Len < n) ? 2 : 1;
    sp.line1Len = sp.lines === 2 ? l1Len : n;
    sp.lineTotals[0] = w1; sp.lineTotals[1] = sp.lines === 2 ? w2 : 0;
    sp.lineGap = sp.lines === 2 ? size * 1.24 : 0;
  }
  // mode 0: バネで飛び出す（数値） / 1: 大きい状態から叩きつける（見出し） / 2: calm用スムーズ出現
  function drawText(sp, x, y, rot, t, gap, mode, a, wob) {
    if (!sp || !sp.n || a <= 0.004) return;
    var effMode = (optCalm && mode === 1) ? 2 : mode;
    var c = Math.cos(rot), s = Math.sin(rot), row, ln, i;
    var lineCount = sp.lines === 2 ? 2 : 1;
    for (row = 0; row < 2; row++) {
      for (ln = 0; ln < lineCount; ln++) {
        var iStart = ln === 0 ? 0 : sp.line1Len;
        var iEnd = ln === 0 ? sp.line1Len : sp.n;
        var lx = -sp.lineTotals[ln] / 2;
        var ly = lineCount === 2 ? (ln === 0 ? -sp.lineGap * 0.5 : sp.lineGap * 0.5) : 0;
        for (i = iStart; i < iEnd; i++) {
          var tt = t - i * gap, k, al = a, mid = lx + sp.adv[i] / 2, oy = 0;
          lx += sp.adv[i];
          if (tt <= 0) continue;
          if (effMode === 1) {
            k = tt < 0.11 ? 3.0 - 2.1 * inQuad(tt / 0.11) : 1 - 0.1 * Math.exp(-13 * (tt - 0.11)) * Math.cos(36 * (tt - 0.11));
            al *= c01(tt / 0.06);
          } else if (effMode === 2) {
            k = 0.94 + 0.06 * outCubic(tt / 0.22);
            al *= c01(tt / 0.18);
          } else {
            k = spring(tt);
            oy = -wob * Math.exp(-6 * tt) * Math.abs(Math.sin(tt * 11));
          }
          var totalY = oy + ly;
          var X = x + mid * c - totalY * s, Y = y + mid * s + totalY * c, z = Math.max(0.01, k) * D;
          ctx.setTransform(c * z, s * z, -s * z, c * z, X * D, Y * D);
          ctx.globalAlpha = al;
          ctx.drawImage(sp.cv, i * sp.cell, row * sp.cell, sp.cell, sp.cell, -sp.css / 2, -sp.css / 2, sp.css, sp.css);
        }
      }
    }
    base();
  }

  function drawPopups() {
    for (var i = 0; i < popups.length; i++) {
      var p = popups[i];
      if (!p.on) continue;
      var t = p.t, end = p.big ? 1.28 : 1.02;
      // 強化版：バネ飛び出し＋放物線2段バウンド（0.0〜0.42主弧→0.42〜0.68小バウンド→ふわっと上昇）
      var dy;
      if (t < 0.42) {
        dy = -410 * t + 760 * t * t;
      } else if (t < 0.68) {
        var b1 = t - 0.42;
        dy = -38.1 - 150 * b1 + 575 * b1 * b1;
      } else {
        var z = t - 0.68;
        dy = -38.2 - 54 * z + 22 * (1 - Math.exp(-8 * z));
      }
      var y = p.y + S * dy;
      var x = p.x + p.vx * outCubic(t / 0.85);
      var a = 1 - c01((t - end + 0.22) / 0.22);
      if (p.big && quality > Q_LOW) {
        add();
        spin(raysGold, x, y, 220 * S * outBack(t / 0.25), t * 1.4, (optCalm ? 0.42 : 0.8) * a * (1 - c01((t - 0.52) / 0.5)));
        base(); over();
      }
      drawText(p.sp, x, y, p.big ? -0.06 : 0, t, 0.028, 0, a, (p.big ? 42 : 24) * S);
    }
  }

  // ---------------------------------------------------------------- 属性ばつぐん / クリティカル斬撃
  function drawSlashes() {
    for (var q = 0; q < slashes.length; q++) {
      var s = slashes[q];
      if (!s.on) continue;
      var t = s.t, m = ATTR_MAIN[s.attr], sub = ATTR_SUB[s.attr], i;
      var calm = s.calm || optCalm;
      var fade = 1 - inQuad((t - 0.34) / (SLASH_END - 0.34));
      add();
      // 画面端スピード線（0〜280ms）
      if (t < 0.28) {
        var su = t / 0.28, sa = (1 - su * su) * (calm ? 0.32 : 0.72);
        var nSpd = quality <= Q_LOW ? 12 : quality < Q_HIGH ? 18 : 28;
        seed(s.id * 43 + (calm ? 0 : (t / 0.05 | 0)));
        ctx.beginPath();
        for (i = 0; i < nSpd; i++) {
          var ang = (i + srnd()) / nSpd * TAU;
          var ri = Math.min(W, H) * (0.34 + srnd() * 0.16);
          ctx.moveTo(s.x + Math.cos(ang) * ri, s.y + Math.sin(ang) * ri);
          ctx.lineTo(s.x + Math.cos(ang) * diag * 0.9, s.y + Math.sin(ang) * diag * 0.9);
        }
        ctx.strokeStyle = COLORS[m]; ctx.globalAlpha = sa * 0.65; ctx.lineWidth = 4 * S; ctx.stroke();
        if (quality > Q_MID) {
          ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = sa * 0.9; ctx.lineWidth = 1.6 * S; ctx.stroke();
        }
      }
      // 斜め2本の属性斬撃光帯
      for (i = 0; i < 2; i++) {
        var st = t - i * 0.045;
        if (st <= 0 || st > 0.42) continue;
        var u = c01(st / 0.34);
        var len = 340 * S * outQuart(c01(st / 0.14));
        var hw = (i === 0 ? 30 : 24) * S * (1 - u * 0.85);
        local(s.x, s.y, i === 0 ? -0.62 : 0.62);
        if (quality > Q_LOW) band(sub, -len * 1.15, len * 1.15, hw * 1.6, 0.7 * (1 - u));
        band(m, -len, len, hw, 0.95 * (1 - u * 0.7));
        band(WHITE, -len * 0.88, len * 0.88, hw * 0.36, 1 - u * 0.65);
        base();
      }
      if (t >= SLASH_HIT) {
        var bt = t - SLASH_HIT;
        glow(m, s.x, s.y, 180 * S * (1 - c01(bt / 0.35)), (calm ? 0.35 : 0.72) * fade);
      }
      base();
    }
  }
  function drawSlashTexts() {
    for (var q = 0; q < slashes.length; q++) {
      var s = slashes[q];
      if (!s.on || s.t < SLASH_HIT || !s.sp || !s.sp.n) continue;
      var bt = s.t - SLASH_HIT;
      var fade = 1 - inQuad((s.t - 0.34) / (SLASH_END - 0.34));
      over();
      drawText(s.sp, s.x, s.y - 34 * S - 24 * S * outCubic(bt / 0.3), -0.06, bt, 0.02, 0, fade, 28 * S);
      base();
    }
  }
  function updateSlashes(dt) {
    for (var q = 0; q < slashes.length; q++) {
      var s = slashes[q];
      if (!s.on) continue;
      var sp = s.speedScale || 1;
      s.t += dt / sp;
      if (!s.hitDone && s.t >= SLASH_HIT) {
        s.hitDone = true;
        var m = ATTR_MAIN[s.attr], sub = ATTR_SUB[s.attr];
        applyHitStop(85 * sp, false);
        addTrauma(0.58);
        flash(s.x, s.y, m, 340 * S, 0.65, s.calm);
        ring(s.x, s.y, 240 * S, 0, 0.36, 18 * S, WHITE);
        ring(s.x, s.y, 340 * S, 0.04, 0.48, 22 * S, m);
        var n = Math.max(8, (18 * quality) | 0);
        for (var i = 0; i < n; i++) {
          var a = i / n * TAU + rr(-0.15, 0.15), v = rr(320, 880) * S;
          spawn(i % 2 ? STAR : STREAK, i % 3 === 0 ? WHITE : i % 2 ? m : sub, s.x, s.y,
            Math.cos(a) * v, Math.sin(a) * v, 140 * S, 2.8, rr(14, 34) * S, rr(0.4, 0.8), rnd() * 6, rr(-5, 5));
        }
      }
      if (s.t >= SLASH_END) s.on = false;
    }
  }

  // ---------------------------------------------------------------- カットイン（実時間で進む）
  function drawCut() {
    if (!cut.on) return;
    var t = cut.t, i, u, cx = W / 2, cy = H / 2, hh = H * 0.2;
    var open = outQuart((t - 0.16) / 0.3), close = 1 - inQuad((t - CUT_CLOSE) / 0.2);
    if (t < 0.5) {
      var cutSpdN = quality <= Q_LOW ? 18 : quality < Q_HIGH ? 30 : 48;
      add(); ctx.beginPath(); seed(cut.id);
      for (i = 0; i < cutSpdN; i++) {
        var ang = srnd() * TAU, off = srnd(), sp = c01(t / 0.42 * 1.5 - off * 0.5); if (sp <= 0 || sp >= 1) continue;
        var r = diag * 0.62 * (1 - inQuad(sp)), r2 = r + diag * 0.12 * (1 - sp);
        ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r); ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      }
      ctx.lineCap = 'round'; ctx.strokeStyle = cut.main; ctx.globalAlpha = optCalm ? 0.3 : 0.6; ctx.lineWidth = 9 * S; ctx.stroke();
      if (quality > Q_LOW) {
        ctx.strokeStyle = '#fff'; ctx.globalAlpha = optCalm ? 0.45 : 1; ctx.lineWidth = 3 * S; ctx.stroke();
      }
    }
    u = outCubic((t - 0.34) / 0.25) * (1 - c01((t - 1.2) / 0.35));
    if (u > 0) {
      add(); local(cx, H, -Math.PI / 2);
      band(cut.c, 0, H, 300 * S * u, optCalm ? 0.35 : 0.7);
      if (quality > Q_LOW) band(cut.c2, 0, H, 170 * S * u, optCalm ? 0.35 : 0.7);
      band(WHITE, 0, H, 80 * S * u, optCalm ? 0.4 : 0.9);
    }
    if (open > 0 && close > 0) {
      over(); local(cx, cy, -0.227); ctx.transform(1, 0, 0, close, 0, 0);
      var L = diag * 0.62, x1 = -L + 2 * L * open;
      ctx.fillStyle = cut.grad; ctx.globalAlpha = 0.95; ctx.fillRect(-L, -hh, x1 + L, hh * 2);
      var bandLineN = quality <= Q_LOW ? 10 : quality < Q_HIGH ? 16 : 26;
      add(); ctx.beginPath();
      for (i = 0; i < bandLineN; i++) {
        var yy = (frac(i * 0.618 + 0.07) * 2 - 1) * hh * 0.94, ln = L * (0.16 + 0.3 * frac(i * 0.37));
        var xx = L - frac(i * 0.271 + (optCalm ? 0 : t * (1.4 + frac(i * 0.53)))) * (2 * L + ln);
        var e = Math.min(xx + ln, x1); if (e > xx) { ctx.moveTo(xx, yy); ctx.lineTo(e, yy); }
      }
      ctx.lineCap = 'butt'; ctx.strokeStyle = '#fff'; ctx.globalAlpha = optCalm ? 0.22 : 0.4; ctx.lineWidth = 4 * S; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.globalAlpha = 1;
      ctx.fillRect(-L, -hh - 3 * S, x1 + L, 6 * S); ctx.fillRect(-L, hh - 3 * S, x1 + L, 6 * S);
      ctx.translate(0, -hh); band(cut.c, -L, x1, 40 * S, 0.9); ctx.translate(0, hh * 2); band(cut.c2, -L, x1, 40 * S, 0.9);
      ctx.translate(0, -hh); glow(WHITE, x1, 0, hh * 1.3, 1 - open);
      base();
    }
    var ta = 1 - c01((t - CUT_CLOSE) / 0.14), rise = cut.sub && cut.sub.n ? H * 0.045 : 0;
    if (t > CUT_LAND && quality > Q_LOW) { add(); spin(raysRainbow, cx, cy, H * 0.62 * outCubic((t - CUT_LAND) / 0.3), t * 0.6, (optCalm ? 0.25 : 0.5) * ta); base(); }
    over();
    drawText(cut.label, cx - Math.sin(0.12) * rise, cy - rise, -0.12, t - 0.36, 0.03, 1, ta, 0);
    drawText(cut.sub, cx + H * 0.02, cy + H * 0.115, -0.12, t - 0.62, 0.014, 1, ta, 0);
    if (t > CUT_LAND && !optCalm && quality > Q_LOW) { add(); flare(cut.c, cx + W * 0.34 * (1 - 1.9 * c01((t - 0.6) / 0.7)), cy - H * 0.12, 170 * S, 0.3, ta * (1 - c01((t - 1.0) / 0.35))); }
    base();
  }
  function updateCut(dt) {
    if (!cut.on) return;
    var p = cut.t, i; cut.t += dt / (cut.speedScale || 1);
    if (p < CUT_LAND && cut.t >= CUT_LAND) {
      flash(W / 2, H / 2, cut.c, diag * 0.6, 0.75); addTrauma(0.75);
      ring(W / 2, H / 2, 620 * S, 0, 0.6, 34 * S, cut.c); ring(W / 2, H / 2, 480 * S, 0.06, 0.55, 20 * S, WHITE);
      for (i = 0; i < 130 * quality; i++) {
        var side = rnd() < 0.5 ? -1 : 1;
        spawn(i % 3 ? STREAK : STAR, rnd() < 0.5 ? cut.c : rnd() < 0.5 ? cut.c2 : WHITE, W / 2 + side * rr(0, W * 0.35), H / 2 + rr(-0.12, 0.12) * H,
          side * rr(200, 1400) * S, rr(-900, 500) * S, 200, 2.4, rr(9, 30) * S, rr(0.5, 1.2), rnd() * 6, rr(-4, 4));
      }
    }
    if (p < CUT_CLOSE && cut.t >= CUT_CLOSE) ring(W / 2, H / 2, 700 * S, 0, 0.5, 22 * S, WHITE, 0.4);
    if (cut.t >= CUT_END) cut.on = false;
  }

  // ---------------------------------------------------------------- ボスカード降臨（実時間で進行）
  function drawBossArtCutIn(b, t, cx, cy, env, calm) {
    if (!isDrawableImage(b.img) || W <= 0 || H <= 0) return false;
    var iw = num(b.img.naturalWidth, 0) || num(b.img.width, 0);
    var ih = num(b.img.naturalHeight, 0) || num(b.img.height, 0);
    if (iw <= 0 || ih <= 0) return false;
    var attrCol = ATTR_MAIN[b.attr];
    var inU = outQuart(c01((t - 0.03) / 0.28));
    var zoom = calm
      ? (1.11 + 0.03 * c01(t / BSUM_END))
      : (1.30 - 0.22 * inU + 0.09 * c01((t - 0.30) / (BSUM_END - 0.45)));
    var coverScale = Math.max(W / iw, H / ih) * zoom;
    var dw = Math.max(1, iw * coverScale);
    var dh = Math.max(1, ih * coverScale);
    var faceTargetY = H * 0.47;
    var maxDrop = Math.min(H * 0.11, Math.max(0, dh - H));
    var baseDx = clamp(cx - dw * b.focusX, W - dw, 0);
    var baseDy = clamp(faceTargetY - dh * b.focusY, H - dh, maxDrop);
    var slideX = calm ? 0 : (1 - inU) * W * 0.34;
    var slideY = calm ? 0 : (1 - inU) * H * 0.03;
    var dx = baseDx + slideX, dy = baseDy + slideY;
    var openU = outQuart(c01(t / 0.22));
    var closeStart = BSUM_END - 0.26;
    var closeU = 1 - inQuad((t - closeStart) / (BSUM_END - closeStart));
    var bandH = Math.max(2, H * (0.24 + 0.76 * openU) * closeU);
    var artA = c01((t - 0.02) / 0.16) * env;
    if (artA <= 0.004 || !isFinite(dx) || !isFinite(dy) || !isFinite(dw) || !isFinite(dh)) return false;

    var topY = cy - bandH * 0.5;
    ctx.save();
    base(); over();
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(W, topY);
    ctx.lineTo(W, topY + bandH);
    ctx.lineTo(0, topY + bandH);
    ctx.closePath();
    ctx.clip();

    // ボス顔アート本体（スライドイン＆拡大ズーム）
    ctx.globalAlpha = artA * (calm ? 0.88 : 0.96);
    try {
      ctx.drawImage(b.img, dx, dy, dw, dh);
    } catch (e) {
      ctx.restore();
      return false;
    }

    // 暗黒ビネット馴染ませ（事前焼きテクスチャで毎フレーム createRadialGradient を回避）
    ctx.globalAlpha = artA;
    if (vigBossTex) ctx.drawImage(vigBossTex, 0, 0, W, H);

    // 上下テキスト可読性用の暗黒グラデーション帯（解像度・dyバケット単位でキャッシュ）
    var dyBucket = dy > 1 ? Math.round(clamp((Math.max(0, dy) + H * 0.015) / H, 0.02, 0.22) * 50) : 0;
    if (bossArtShadeCache.w !== W || bossArtShadeCache.h !== H || bossArtShadeCache.dyBucket !== dyBucket || !bossArtShadeCache.grad) {
      bossArtShadeCache.w = W; bossArtShadeCache.h = H; bossArtShadeCache.dyBucket = dyBucket;
      var shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(7,2,18,0.95)');
      if (dyBucket > 0) {
        var topCover = dyBucket / 50;
        shade.addColorStop(topCover, 'rgba(7,2,18,0.90)');
        shade.addColorStop(Math.min(0.30, topCover + 0.09), 'rgba(7,2,18,0.20)');
      } else {
        shade.addColorStop(0.16, 'rgba(7,2,18,0.22)');
      }
      shade.addColorStop(0.30, 'rgba(7,2,18,0)');
      shade.addColorStop(0.60, 'rgba(7,2,18,0)');
      shade.addColorStop(0.75, 'rgba(7,2,18,0.68)');
      shade.addColorStop(1, 'rgba(7,2,18,0.92)');
      bossArtShadeCache.grad = shade;
    }
    ctx.fillStyle = bossArtShadeCache.grad;
    ctx.fillRect(0, 0, W, H);

    // 属性縁光（事前焼きリムテクスチャで毎フレーム createRadialGradient を回避・低品質時は全面加算を段階省略）
    if (quality > Q_LOW) {
      add();
      var rimPulse = t >= BSUM_HIT ? (1 - c01((t - BSUM_HIT) / 0.45)) : 0;
      var rimA = artA * ((calm ? 0.26 : 0.52) + rimPulse * 0.32);
      ctx.globalAlpha = c01(rimA);
      ctx.drawImage(getRimTex(attrCol), 0, 0, W, H);
      if (quality > Q_MID) {
        ctx.globalAlpha = c01(artA * ((calm ? 0.22 : 0.42) + rimPulse * 0.25));
        ctx.drawImage(getRimTex(GOLD), 0, 0, W, H);
      }
    }

    // 上下エッジの光帯
    if (bandH < H - 4) {
      ctx.fillStyle = '#ffe875';
      ctx.globalAlpha = artA * 0.9;
      ctx.fillRect(0, topY, W, 3 * S);
      ctx.fillRect(0, topY + bandH - 3 * S, W, 3 * S);
    }
    ctx.restore();
    base();
    return true;
  }

  function drawBossSummonBackdrop() {
    if (!bossSummon.on) return;
    var b = bossSummon, t = b.t, cx = W / 2, cy = H / 2, i;
    var calm = b.calm || optCalm;
    var fadeStart = BSUM_END - 0.30;
    var env = 1 - inQuad((t - fadeStart) / (BSUM_END - fadeStart));
    // 暗黒黄金の暗転幕＆背面魔方陣（顔アートが全面を覆う高負荷時は背面オーバーラップを省略）
    var artCoversFull = isDrawableImage(b.img) && !calm && t >= 0.22 && t <= BSUM_END - 0.26 && env >= 0.95 && quality <= Q_MID;
    var sigilR = Math.min(W, H) * 0.38 * outBack(t / 0.32);
    if (!artCoversFull) {
      over(); base();
      var bgA = (calm ? 0.68 : 0.88) * outCubic(t / (calm ? 0.25 : 0.08)) * env;
      if (bgA > 0.004) {
        ctx.globalAlpha = bgA; ctx.fillStyle = '#070212'; ctx.fillRect(0, 0, W, H);
      }
      over(); spin(voidVortex, cx, cy, sigilR * 1.15, -t * 1.4, 0.85 * env);
      add(); base();
      drawBossSigil(cx, cy, sigilR, t * (calm ? 0.3 : 1.05), env, CRIMSON);
      if (quality > Q_MID) {
        drawBossSigil(cx, cy, sigilR * 0.64, -t * (calm ? 0.45 : 1.55), 0.8 * env, ATTR_MAIN[b.attr]);
      }
      if (t >= BSUM_HIT && isDrawableImage(b.img) && quality > Q_MID) {
        var htBg = t - BSUM_HIT;
        spin(raysGold, cx, cy, diag * 0.62 * outCubic(htBg / 0.28), t * 0.65, (calm ? 0.20 : 0.35) * env);
        base();
      }
    }

    // ボス顔アート・ド迫力カットイン（未読込・未指定時は false を返して魔方陣＋文字で安全完走）
    var hasArt = drawBossArtCutIn(b, t, cx, cy, env, calm);
    b.hasArtFrame = hasArt;
    if (hasArt && quality >= Q_HIGH) {
      // 顔アートの前面には外周寄りの極薄黄金魔方陣のみ添え、ボスの顔を一切隠さない
      add(); base();
      drawBossSigil(cx, H * 0.47, sigilR * 1.24, t * (calm ? 0.25 : 0.9), (calm ? 0.06 : 0.12) * env, GOLD);
    }

    // 深紅＋黄金の縦横スピード線（220ms〜・顔アートあり時は中央の顔エリアを避けて外周のみに描く）
    if (t >= BSUM_CUT) {
      var ct = t - BSUM_CUT;
      var lineA = c01(ct / 0.12) * env * (calm ? (hasArt ? 0.14 : 0.26) : (hasArt ? 0.22 : 0.72));
      var lineCnt = quality <= Q_LOW ? 10 : quality < Q_HIGH ? 18 : 34;
      seed(b.id * 29 + (calm ? 0 : (ct / 0.05 | 0)));
      ctx.beginPath();
      for (i = 0; i < lineCnt; i++) {
        if (i % 2 === 0) {
          var yy = srnd() * H;
          if (hasArt && yy > H * 0.17 && yy < H * 0.67) {
            ctx.moveTo(0, yy); ctx.lineTo(W * 0.18, yy);
            ctx.moveTo(W * 0.82, yy); ctx.lineTo(W, yy);
          } else {
            ctx.moveTo(0, yy); ctx.lineTo(W, yy);
          }
        } else {
          var xx = srnd() * W;
          if (hasArt && xx > W * 0.18 && xx < W * 0.82) {
            ctx.moveTo(xx, 0); ctx.lineTo(xx, H * 0.16);
            ctx.moveTo(xx, H * 0.68); ctx.lineTo(xx, H);
          } else {
            ctx.moveTo(xx, 0); ctx.lineTo(xx, H);
          }
        }
      }
      ctx.strokeStyle = COLORS[GOLD]; ctx.globalAlpha = lineA * 0.45; ctx.lineWidth = 3 * S; ctx.stroke();
      if (quality > Q_LOW) {
        ctx.strokeStyle = COLORS[CRIMSON]; ctx.globalAlpha = lineA * 0.55; ctx.lineWidth = 1.6 * S; ctx.stroke();
      }

      // 斜めカットイン帯（顔アートがある時は下部の文字領域に配置し、ボスの顔を絶対に隠さない）
      var bOpen = outQuart(ct / 0.22), bClose = 1 - inQuad((t - (BSUM_END - 0.28)) / 0.24);
      if (bOpen > 0 && bClose > 0) {
        var hh = hasArt ? H * 0.115 : H * 0.18;
        var bandY = hasArt ? H * 0.77 : cy;
        var bandRot = hasArt ? -0.055 : -0.16;
        var L = diag * 0.62, x1 = -L + 2 * L * bOpen;
        over(); local(cx, bandY, bandRot); ctx.transform(1, 0, 0, bClose, 0, 0);
        ctx.fillStyle = b.grad; ctx.globalAlpha = hasArt ? 0.78 : 0.94; ctx.fillRect(-L, -hh, x1 + L, hh * 2);
        add();
        ctx.fillStyle = '#ffe875'; ctx.globalAlpha = 1;
        ctx.fillRect(-L, -hh - 3 * S, x1 + L, 6 * S); ctx.fillRect(-L, hh - 3 * S, x1 + L, 6 * S);
        if (quality > Q_LOW) {
          ctx.translate(0, -hh); band(GOLD, -L, x1, (hasArt ? 24 : 36) * S, 0.85);
          ctx.translate(0, hh * 2); band(hasArt ? ATTR_MAIN[b.attr] : CRIMSON, -L, x1, (hasArt ? 24 : 36) * S, 0.85);
        }
        base();
      }
    }
    if (t >= BSUM_HIT) {
      var ht = t - BSUM_HIT;
      if (hasArt) {
        // 顔アート表示時は中抜け光帯を極薄(<=0.10)で外周のみに重ね、ボスの顔をくっきり見せる（低品質時は省略）
        if (quality > Q_MID) {
          add();
          spin(raysGoldOuter || raysGold, cx, H * 0.47, diag * 0.62 * outCubic(ht / 0.28), t * 0.65, (calm ? 0.06 : 0.09) * env);
        }
      } else {
        add();
        spin(raysGold, cx, cy, diag * (quality <= Q_LOW ? 0.48 : 0.62) * outCubic(ht / 0.28), t * 0.65, (calm ? 0.3 : 0.78) * env);
      }
    }
    base();
  }

  // ボス降臨の見出し・名前・決めゼリフ（必ず drawLetterbox() の後に描画し、黒帯の内側へ確実に収める）
  function drawBossSummonOverlay() {
    if (!bossSummon.on) return;
    var b = bossSummon, t = b.t, cx = W / 2, cy = H / 2;
    if (t < BSUM_CUT) return;
    var fadeStart = BSUM_END - 0.30;
    var env = 1 - inQuad((t - fadeStart) / (BSUM_END - fadeStart));
    if (env <= 0.004) return;
    var ct = t - BSUM_CUT;
    var hasArt = !!b.hasArtFrame;
    var qTwo = b.quote && b.quote.lines === 2;
    var barH = getCurrentLetterboxPx();
    var minSafeBar = Math.round(H * MAX_LETTERBOX);
    var safeTop = Math.max(barH, minSafeBar) + Math.max(10, 12 * S);
    var safeBot = H - Math.max(barH, minSafeBar) - Math.max(8, 10 * S);
    var titleHalfH = (b.title && b.title.css) ? b.title.css * 0.36 : 34 * S;
    var quoteHalfH = (b.quote && b.quote.n)
      ? (qTwo ? (b.quote.lineGap * 0.5 + b.quote.css * 0.28) : (b.quote.css * 0.30))
      : 0;

    over(); base();
    if (hasArt) {
      var titleY = Math.max(H * 0.145, safeTop + titleHalfH);
      var quoteY = Math.min(H * (qTwo ? 0.835 : 0.845), safeBot - quoteHalfH);
      var nameY = Math.min(H * (qTwo ? 0.705 : 0.730), b.quote && b.quote.n ? (quoteY - (qTwo ? H * 0.125 : H * 0.105)) : (safeBot - 44 * S));
      drawText(b.title, cx, titleY, -0.025, ct, 0.02, 1, env, 0);
      drawText(b.name, cx, nameY, -0.03, ct - 0.09, 0.016, 1, env, 0);
      if (b.quote && b.quote.n) drawText(b.quote, cx, quoteY, -0.015, ct - 0.16, 0.009, 1, env, 0);
    } else {
      var noArtTitleY = Math.max(cy - H * (qTwo ? 0.145 : 0.115), safeTop + titleHalfH);
      var noArtQuoteY = Math.min(cy + H * (qTwo ? 0.155 : 0.14), safeBot - quoteHalfH);
      drawText(b.title, cx, noArtTitleY, -0.08, ct, 0.022, 1, env, 0);
      drawText(b.name, cx, cy + H * (qTwo ? -0.01 : 0.02), -0.08, ct - 0.1, 0.018, 1, env, 0);
      if (b.quote && b.quote.n) drawText(b.quote, cx, noArtQuoteY, -0.04, ct - 0.16, 0.009, 1, env, 0);
      if (t >= BSUM_HIT) {
        var ht = t - BSUM_HIT;
        var crestY = Math.max(safeTop + 26 * S, noArtTitleY - titleHalfH - 26 * S);
        if (crestY + 24 * S < noArtTitleY - titleHalfH * 0.6) {
          add();
          drawCrownCrest(cx, crestY, 68 * S * outBack(ht / 0.24), env);
        }
      }
    }
    base();
  }

  function updateBossSummon(dt) {
    if (!bossSummon.on) return;
    var b = bossSummon, p = b.t, cx = W / 2, cy = H / 2, i, a, v;
    var sp = b.speedScale || 1;
    b.t += dt / sp;
    if (p < BSUM_HIT && b.t >= BSUM_HIT) {
      applyHitStop(105 * sp, false);
      addTrauma(0.88);
      flash(cx, cy, GOLD, diag * 0.62, 0.85, b.calm);
      focus(cx, cy, CRIMSON, 1.3);
      // 暗黒黄金の4重衝撃波
      ring(cx, cy, 260 * S, 0, 0.45, 24 * S, WHITE);
      ring(cx, cy, 400 * S, 0.04, 0.56, 26 * S, GOLD);
      ring(cx, cy, 540 * S, 0.09, 0.66, 22 * S, CRIMSON);
      ring(cx, cy, 680 * S, 0.15, 0.76, 18 * S, VOID);
      // 金火の粉
      var n = Math.max(32, (96 * quality) | 0);
      for (i = 0; i < n; i++) {
        a = rnd() * TAU; v = rr(180, 1250) * S;
        var col = i % 4 === 0 ? CRIMSON : i % 5 === 0 ? WHITE : GOLD;
        spawn(i % 3 === 0 ? STAR : i % 2 ? GLOW : STREAK, col, cx + rr(-40, 40) * S, cy + rr(-40, 40) * S,
          Math.cos(a) * v, Math.sin(a) * v - 180 * S, -160 * S, 2.0, rr(8, 26) * S, rr(0.65, 1.3), rnd() * 6, rr(-5, 5));
      }
    }
    if (p < BSUM_LAND && b.t >= BSUM_LAND) {
      ring(b.x, b.y, 260 * S, 0, 0.42, 22 * S, GOLD, 0.42);
      ring(b.x, b.y, 340 * S, 0.05, 0.5, 16 * S, CRIMSON, 0.42);
      addTrauma(0.45);
    }
    if (b.t >= BSUM_END) b.on = false;
  }

  // ---------------------------------------------------------------- ボス・クラッシュ（実時間で進行）
  function drawBossClashBackdrop() {
    if (!bossClash.on) return;
    var b = bossClash, t = b.t, cx = W / 2, cy = H / 2, i;
    var calm = b.calm || optCalm;
    var env = 1 - inQuad((t - 0.78) / (BCLASH_END - 0.78));
    var colA = ATTR_MAIN[b.attrA], colB = ATTR_MAIN[b.attrB];
    var open = outQuart(t / 0.18);
    // 斜め亀裂で画面を2分割して両側エネルギー帯を描画
    var sx0, sy0, sx1, sy1;
    if (b.vertical) {
      sx0 = 0; sy0 = cy + H * 0.14; sx1 = W; sy1 = cy - H * 0.14;
    } else {
      sx0 = cx + W * 0.16; sy0 = 0; sx1 = cx - W * 0.16; sy1 = H;
    }
    over(); base();
    var fillAlpha = (calm ? 0.24 : 0.42) * open * env;
    if (fillAlpha > 0.01) {
      // 領域A
      ctx.save();
      ctx.beginPath();
      if (b.vertical) { ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(sx1, sy1); ctx.lineTo(sx0, sy0); }
      else { ctx.moveTo(0, 0); ctx.lineTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.lineTo(0, H); }
      ctx.closePath(); ctx.clip();
      ctx.fillStyle = rgba(COLORS[colA], fillAlpha);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      // 領域B
      ctx.save();
      ctx.beginPath();
      if (b.vertical) { ctx.moveTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.lineTo(W, H); ctx.lineTo(0, H); }
      else { ctx.moveTo(sx0, sy0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(sx1, sy1); }
      ctx.closePath(); ctx.clip();
      ctx.fillStyle = rgba(COLORS[colB], fillAlpha);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 斜めの分断亀裂
    add(); base();
    seed(b.id * 37 + 3);
    ctx.beginPath();
    bolt(sx0, sy0, sx1, sy1, 24 * S, quality <= Q_LOW ? 1 : 2);
    strokeBolt((calm ? 6 : 10) * S * open, CRIMSON, GOLD, env);

    // 280ms〜：両側エネルギー衝突＆稲妻
    if (t >= BCLASH_BOLT) {
      var bt = t - BCLASH_BOLT;
      var clashR = (130 + 180 * outCubic(bt / 0.24)) * S;
      glow(colA, cx - (b.vertical ? 0 : 48 * S), cy - (b.vertical ? 48 * S : 0), clashR, 0.85 * env);
      glow(colB, cx + (b.vertical ? 0 : 48 * S), cy + (b.vertical ? 48 * S : 0), clashR, 0.85 * env);
      if (quality > Q_LOW) glow(WHITE, cx, cy, clashR * 0.65, env);
      var nBolts = quality <= Q_LOW ? 3 : quality < Q_HIGH ? 4 : 6;
      seed(b.id * 59 + (calm ? 0 : (bt / 0.045 | 0)) * 11);
      ctx.beginPath();
      for (i = 0; i < nBolts; i++) {
        var ang = i / nBolts * TAU + srnd() * 0.4;
        var rad = diag * (0.36 + 0.16 * srnd()) * outCubic(bt / 0.16);
        bolt(cx, cy, cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 34 * S, quality <= Q_LOW ? -1 : 1);
      }
      strokeBolt((calm ? 3.5 : 5.5) * S, CRIMSON, GOLD, env);
    }
    if (t >= BCLASH_BURST) {
      var lt = t - BCLASH_BURST;
      spin(raysGold, cx, cy, diag * (quality <= Q_LOW ? 0.46 : 0.6) * outCubic(lt / 0.25), t * 0.9, (calm ? 0.35 : 0.78) * env);
    }
    base();
  }
  function drawBossClashOverlay() {
    if (!bossClash.on || bossClash.t < BCLASH_BURST) return;
    var b = bossClash, t = b.t, cx = W / 2, cy = H / 2;
    var env = 1 - inQuad((t - 0.78) / (BCLASH_END - 0.78));
    if (env <= 0.004) return;
    over(); base();
    drawText(b.label, cx, cy, -0.06, t - BCLASH_BURST, 0.02, 1, env, 0);
    base();
  }
  function updateBossClash(dt) {
    if (!bossClash.on) return;
    var b = bossClash, p = b.t, cx = W / 2, cy = H / 2;
    var sp = b.speedScale || 1;
    b.t += dt / sp;
    if (p < BCLASH_BOLT && b.t >= BCLASH_BOLT) {
      addTrauma(0.5);
      ring(cx, cy, 320 * S, 0, 0.4, 20 * S, GOLD);
    }
    if (p < BCLASH_BURST && b.t >= BCLASH_BURST) {
      applyHitStop(95 * sp, false);
      addTrauma(0.95);
      flash(cx, cy, GOLD, diag * 0.68, 0.85, b.calm);
      focus(cx, cy, CRIMSON, 1.35);
      ring(cx, cy, 300 * S, 0, 0.45, 26 * S, WHITE);
      ring(cx, cy, 460 * S, 0.04, 0.56, 26 * S, ATTR_MAIN[b.attrA]);
      ring(cx, cy, 580 * S, 0.08, 0.66, 22 * S, ATTR_MAIN[b.attrB]);
      ring(cx, cy, 700 * S, 0.13, 0.76, 18 * S, CRIMSON);
      burst(b.attrA, cx, cy, 1.1, 64);
      burst(b.attrB, cx, cy, 1.1, 64);
    }
    if (b.t >= BCLASH_END) b.on = false;
  }

  // ---------------------------------------------------------------- オーバードライブ発動（実時間で進行）
  var OD_PASS_COLS = [GOLD, CYAN, MAGENTA, YELLOW];
  function drawOverdriveBackdrop() {
    if (!overdrive.on) return;
    var o = overdrive, t = o.t, cx = W / 2, cy = H / 2, i, p;
    var calm = o.calm || optCalm;
    var env = 1 - inQuad((t - 1.15) / (OD_END - 1.15));
    add(); base();
    // 外周4辺から中心へ向かうスピード線（色グループへバッチ化し stroke 回数を段階削減）
    var nLines = quality <= Q_LOW ? 16 : quality < Q_HIGH ? 28 : 52;
    var passCnt = quality <= Q_LOW ? 2 : 4;
    var lineA = c01(t / 0.12) * env * (calm ? 0.3 : 0.85);
    var baseSeed = o.id * 71 + (calm ? 0 : (t / 0.045 | 0)) * 7;
    for (p = 0; p < passCnt; p++) {
      seed(baseSeed);
      ctx.beginPath();
      for (i = 0; i < nLines; i++) {
        var side = i % 4, u = (Math.floor(i / 4) + srnd() * 0.7) / (nLines / 4);
        var rProg = srnd();
        if ((i % passCnt) !== p) continue;
        var ex = side === 0 ? u * W : side === 1 ? W : side === 2 ? u * W : 0;
        var ey = side === 0 ? 0 : side === 1 ? u * H : side === 2 ? H : u * H;
        var prog = calm ? 0.55 : frac(rProg + t * 2.6);
        var x0 = ex + (cx - ex) * prog * 0.55;
        var y0 = ey + (cy - ey) * prog * 0.55;
        var x1 = ex + (cx - ex) * Math.min(0.82, prog * 0.55 + 0.28);
        var y1 = ey + (cy - ey) * Math.min(0.82, prog * 0.55 + 0.28);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      }
      ctx.strokeStyle = COLORS[p === 0 ? GOLD : OD_PASS_COLS[p]];
      ctx.globalAlpha = lineA * (p === 0 ? 0.9 : 0.68);
      ctx.lineWidth = (p === 0 ? 4.5 : 2.5) * S;
      ctx.stroke();
    }
    // 260ms〜：斜めフルスクリーン帯＋虹後光
    if (t >= OD_BAND) {
      var bt = t - OD_BAND;
      var open = outQuart(bt / 0.2), close = 1 - inQuad((t - 1.18) / 0.24);
      if (open > 0 && close > 0) {
        var hh = H * 0.18, L = diag * 0.64, x1b = -L + 2 * L * open;
        over(); local(cx, cy, -0.18); ctx.transform(1, 0, 0, close, 0, 0);
        ctx.fillStyle = o.grad; ctx.globalAlpha = 0.94; ctx.fillRect(-L, -hh, x1b + L, hh * 2);
        add();
        ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 1;
        ctx.fillRect(-L, -hh - 3 * S, x1b + L, 6 * S); ctx.fillRect(-L, hh - 3 * S, x1b + L, 6 * S);
        if (quality > Q_LOW) {
          ctx.translate(0, -hh); band(GOLD, -L, x1b, 38 * S, 0.9);
          ctx.translate(0, hh * 2); band(ATTR_MAIN[o.attr], -L, x1b, 38 * S, 0.9);
        }
        base();
      }
      if (t >= OD_HIT) {
        add();
        spin(raysRainbow, cx, cy, diag * (quality <= Q_LOW ? 0.46 : 0.62) * outCubic((t - OD_HIT) / 0.28), t * 0.75, (calm ? 0.3 : 0.75) * env);
      }
    }
    base();
  }
  function drawOverdriveOverlay() {
    if (!overdrive.on || overdrive.t < OD_BAND) return;
    var o = overdrive, t = o.t, cx = W / 2, cy = H / 2;
    var env = 1 - inQuad((t - 1.15) / (OD_END - 1.15));
    if (env <= 0.004) return;
    var bt = t - OD_BAND;
    over(); base();
    var rise = o.sub && o.sub.n ? H * 0.045 : 0;
    drawText(o.label, cx, cy - rise, -0.09, bt, 0.03, 1, env, 0);
    if (o.sub && o.sub.n) drawText(o.sub, cx, cy + H * 0.11, -0.09, bt - 0.16, 0.016, 1, env, 0);
    if (t >= OD_HIT && o.power && o.power.n) {
      drawText(o.power, cx, cy + H * 0.24, -0.04, t - OD_HIT, 0.02, 0, env, 26 * S);
    }
    base();
  }
  function updateOverdrive(dt) {
    if (!overdrive.on) return;
    var o = overdrive, p = o.t, cx = W / 2, cy = H / 2, i, a, v;
    var sp = o.speedScale || 1;
    o.t += dt / sp;
    if (p < OD_HIT && o.t >= OD_HIT) {
      applyHitStop(85 * sp, false);
      addTrauma(0.85);
      flash(cx, cy, GOLD, diag * 0.65, 0.85, o.calm);
      focus(cx, cy, GOLD, 1.25);
      // 虹金衝撃波3重
      ring(cx, cy, 340 * S, 0, 0.48, 26 * S, GOLD);
      ring(cx, cy, 500 * S, 0.05, 0.58, 24 * S, ATTR_MAIN[o.attr]);
      ring(cx, cy, 660 * S, 0.10, 0.68, 20 * S, MAGENTA);
      // 星粒飛び散り＋属性ストリーク
      var stars = Math.max(12, (24 * quality) | 0);
      for (i = 0; i < stars; i++) {
        a = i / stars * TAU + rr(-0.1, 0.1); v = rr(380, 1150) * S;
        spawn(STAR, i % 3 === 0 ? GOLD : RAINBOW[i % 9], cx, cy, Math.cos(a) * v, Math.sin(a) * v, 140 * S, 2.2, rr(20, 42) * S, rr(0.55, 1.15), rnd() * 6, rr(-6, 6));
      }
      burst(o.attr, cx, cy, 1.0, 64);
    }
    if (o.t >= OD_END) o.on = false;
  }

  // ---------------------------------------------------------------- ボスカードゲット祝賀（実時間で進行）
  function drawBossGetBackdrop() {
    if (!bossGet.on) return;
    var g = bossGet, t = g.t, cx = W / 2, cy = H * 0.5;
    var calm = g.calm || optCalm;
    var env = outCubic(t / (calm ? 0.3 : 0.15)) * (1 - inQuad((t - 2.75) / (BGET_END - 2.75)));
    over(); base();
    // 暗黒黄金の祝祭背景
    ctx.globalAlpha = (calm ? 0.62 : 0.8) * env;
    ctx.fillStyle = '#070314';
    ctx.fillRect(0, 0, W, H);
    // 暗黒黄金の後光＋虹後光＋回転魔方陣
    add();
    spin(raysGold, cx, cy, diag * (quality <= Q_LOW ? 0.50 : 0.66) * outCubic(t / 0.45), t * (calm ? 0.12 : 0.45), (calm ? 0.38 : 0.82) * env);
    if (quality > Q_MID) {
      spin(raysRainbow, cx, cy, diag * 0.48 * outCubic(t / 0.5), -t * (calm ? 0.1 : 0.32), (calm ? 0.25 : 0.52) * env);
    }
    drawBossSigil(cx, cy, Math.min(W, H) * 0.32 * outBack(t / 0.4), t * (calm ? 0.15 : 0.55), 0.72 * env, CRIMSON);
    drawCrownCrest(cx, Math.max(H * 0.08, 42 * S), 64 * S * outBack((t - 0.35) / 0.3), env);
    base();
  }
  function drawBossGetOverlay() {
    if (!bossGet.on || bossGet.t < BGET_TITLE) return;
    var g = bossGet, t = g.t, cx = W / 2;
    var calm = g.calm || optCalm;
    var env = outCubic(t / (calm ? 0.3 : 0.15)) * (1 - inQuad((t - 2.75) / (BGET_END - 2.75)));
    if (env <= 0.004) return;
    var tt = t - BGET_TITLE;
    var qTwo = g.quote && g.quote.lines === 2;
    over(); base();
    drawText(g.title, cx, Math.max(H * 0.15, 84 * S), -0.02, tt, 0.026, 1, env, 0);
    if (g.name && g.name.n) drawText(g.name, cx, H * (qTwo ? 0.785 : 0.82), 0, tt - 0.16, 0.016, 1, env, 0);
    if (g.quote && g.quote.n) drawText(g.quote, cx, H * (qTwo ? 0.895 : 0.89), 0, tt - 0.28, 0.009, 1, env, 0);
    base();
  }
  function updateBossGet(dt) {
    if (!bossGet.on) return;
    var g = bossGet, p = g.t, cx = W / 2, cy = H * 0.5, i;
    g.t += dt / (g.speedScale || 1);
    // 上昇する金火の粉（継続スポーン）
    if (g.t < BGET_END - 0.4) {
      g.acc += dt * (g.calm || optCalm ? 26 : 52) * quality;
      while (g.acc >= 1) {
        g.acc -= 1;
        spawn(rnd() < 0.35 ? STAR : GLOW, rnd() < 0.25 ? CRIMSON : rnd() < 0.8 ? GOLD : WHITE,
          rnd() * W, H + 15, rr(-45, 45) * S, -rr(140, 360) * S, -50 * S, 0.6, rr(8, 22) * S, rr(1.2, 2.2), rnd() * 6, rr(-3, 3));
      }
    }
    // 350ms：虹金リング3重＋紙吹雪120枚
    if (p < BGET_BURST && g.t >= BGET_BURST) {
      addTrauma(0.55);
      flash(cx, cy, GOLD, diag * 0.58, 0.78, g.calm);
      ring(cx, cy, 340 * S, 0, 0.55, 24 * S, GOLD);
      ring(cx, cy, 500 * S, 0.06, 0.68, 22 * S, CRIMSON);
      ring(cx, cy, 660 * S, 0.12, 0.78, 18 * S, MAGENTA);
      confetti(Math.max(50, (120 * quality) | 0));
      for (i = 0; i < (36 * quality | 0); i++) {
        var a = rnd() * TAU, v = rr(220, 960) * S;
        spawn(STAR, i % 3 === 0 ? CRIMSON : GOLD, cx, cy, Math.cos(a) * v, Math.sin(a) * v - 120 * S, 160 * S, 2.2, rr(14, 34) * S, rr(0.7, 1.4), rnd() * 6, rr(-5, 5));
      }
    }
    if (g.t >= BGET_END) g.on = false;
  }

  // ---------------------------------------------------------------- パック開封
  var PACK_COL = [CYAN, VIOLET, GOLD, GOLD, CRIMSON];
  function pillars(x, n, u, t, rainbow, c, a) {
    var cnt = quality <= Q_LOW ? Math.max(2, Math.ceil(n * 0.5)) : quality < Q_HIGH ? Math.max(3, Math.ceil(n * 0.7)) : n;
    for (var i = 0; i < cnt; i++) {
      var o = i - (cnt - 1) / 2, d = c01(u * 1.5 - Math.abs(o) * 0.12);
      if (d <= 0) continue;
      var w = (cnt > 5 ? 120 : 96) * S * (1 - Math.abs(o) / cnt) * (1 + 0.12 * Math.sin(t * 17 + i * 2)), X = x + o * 118 * S;
      local(X, H + 10, -Math.PI / 2 + o * 0.045);
      band(rainbow ? RAINBOW[(i + (t * 5 | 0)) % 9] : c, 0, H * 1.25 * outCubic(d), w, 0.85 * a);
      if (quality > Q_LOW) band(WHITE, 0, H * 1.25 * outCubic(d), w * 0.34, a);
    }
    base();
  }
  function drawCracks(p) {
    var u = c01((p.t - PK_CRACK) / (PK_BOLT - PK_CRACK)), i, j;
    if (u <= 0 || p.t > PK_BREAK) return;
    var crackN = quality <= Q_LOW ? 5 : quality < Q_HIGH ? 7 : 9;
    var startJ = quality <= Q_LOW ? 1 : 0;
    for (j = startJ; j < 3; j++) {
      seed(p.id * 7 + 3); ctx.beginPath();
      for (i = 0; i < crackN; i++) {
        var a = (i + srnd() * 0.6) / crackN * TAU, r = (150 + 90 * srnd()) * S * outCubic(u * 1.6 - i * 0.05), g = srnd();
        if (r > 2) { var keep = ss; bolt(p.x, p.y, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 1.25, 26 * S, -1); ss = keep ^ (g * 1e6 | 0) || 1; }
      }
      ctx.strokeStyle = j === 0 ? COLORS[p.tier === 4 ? CRIMSON : RAINBOW[(p.t * 26 | 0) % 9]] : j === 1 ? COLORS[GOLD] : '#fff';
      ctx.globalAlpha = j === 0 ? (p.tier === 4 ? 0.55 : 0.35) : 0.9; ctx.lineWidth = (j === 0 ? 24 : j === 1 ? 9 : 3) * S * (0.4 + 0.6 * u); ctx.stroke();
    }
    glow(p.tier === 4 ? GOLD : WHITE, p.x, p.y, 120 * S * u, 0.8 * u);
  }
  function drawPack() {
    var p = pack;
    if (!p.on) return;
    var t = p.t, a, i, c = PACK_COL[p.tier];
    add();
    if (p.tier < 2) {
      a = 1 - inQuad((t - 0.6) / 0.85);
      spin(raysGold, p.x, p.y, diag * 0.5 * outCubic(t / 0.3), t * 0.5, 0.6 * a);
      pillars(p.x, p.tier ? 5 : 3, t / 0.35, t, false, c, a);
      glow(c, p.x, p.y, 330 * S * outCubic(t / 0.2), 0.8 * a); flare(c, p.x, p.y, 420 * S * outCubic(t / 0.2), 0, a);
      base(); return;
    }
    if (t < PK_BREAK) {
      var u = c01(t / PK_BOLT), jit = u * 4 * S;
      if (p.tier === 4) { over(); spin(voidVortex, p.x, p.y, 380 * S * outCubic(t / 0.28), t * 2.2, 0.85); add(); base(); }
      spin(raysGold, p.x, p.y, (p.tier === 4 ? 560 : 480) * S * outCubic(t / 0.25), t * 0.9, 0.85);
      pillars(p.x, p.tier === 4 ? 3 : 1, t / 0.3, t, false, GOLD, 0.35 + 0.4 * u);
      glow(p.tier === 4 ? CRIMSON : GOLD, p.x + Math.sin(t * 91) * jit, p.y + Math.cos(t * 77) * jit, 240 * S * (0.7 + 0.4 * u), 0.9);
      drawCracks(p);
    }
    if (t >= PK_BOLT && t < PK_BREAK + 0.12) {
      var f = (t - PK_BOLT) / 0.05 | 0, b = 1 - inQuad((t - PK_BOLT) / (PK_BREAK + 0.12 - PK_BOLT));
      var nb = p.tier === 4 ? 5 : 4;
      if (quality <= Q_LOW) nb = Math.min(nb, 2);
      else if (quality < Q_HIGH) nb = Math.min(nb, 3);
      for (i = 0; i < nb; i++) {
        seed(f * 19 + i * 101 + p.id); ctx.beginPath();
        bolt(p.x + (i - (nb - 1) / 2) * 165 * S, -30, p.x, p.y, 110 * S, i === nb - 1 ? (quality <= Q_LOW ? 2 : 5) : 2);
        var bOut = i === 0 ? MAGENTA : i === 1 ? GOLD : i === 2 ? CYAN : i === 3 ? VIOLET : CRIMSON;
        var bMid = i === 0 ? MAGENTA : i === 1 ? GOLD : i === 2 ? CYAN : i === 3 ? ICE : GOLD;
        strokeBolt((i === nb - 1 ? 16 : 7) * S, bOut, bMid, optCalm ? b * 0.55 : b);
      }
      glow(WHITE, p.x, p.y, (p.tier === 4 ? 360 : 300) * S, optCalm ? b * 0.45 : b);
    }
    if (t >= PK_BREAK) {
      var v = t - PK_BREAK; a = 1 - inQuad((t - 2.5) / (PK_END - 2.5));
      spin(raysRainbow, p.x, p.y, diag * (p.tier === 4 ? 0.72 : 0.62) * outCubic(v / 0.35), t * 0.45, (optCalm ? 0.48 : 0.88) * a);
      if (quality > Q_MID) {
        spin(p.tier === 4 ? raysGold : raysRainbow, p.x, p.y, diag * (p.tier === 4 ? 0.52 : 0.42) * outCubic(v / 0.3), -t * 0.7, (optCalm ? 0.38 : 0.68) * a);
      }
      pillars(p.x, p.tier === 4 ? 11 : p.tier === 3 ? 9 : 7, v / 0.35, t, true, 0, a * (1 - 0.75 * c01((v - 0.5) / 0.9)));
      if (quality > Q_LOW) {
        spin(galaxy, p.x, p.y, (p.tier === 4 ? 400 : 330) * S * outBack(v / 0.4), t * 1.6, 0.75 * a);
      }
      flare(p.tier === 4 ? CRIMSON : GOLD, p.x, p.y, (p.tier === 4 ? 760 : 640) * S * (1 - 0.5 * c01(v / 1.2)), 0, (optCalm ? 0.4 : 1) * a * (1 - c01((v - 0.4) / 0.9)));
      if (p.tier === 4 && quality > Q_LOW) flare(GOLD, p.x, p.y, 620 * S * (1 - 0.45 * c01(v / 1.2)), Math.PI / 4, (optCalm ? 0.4 : 1) * a * (1 - c01((v - 0.35) / 0.85)));
    }
    base();
  }
  function drawPackTitle() {
    if (!pack.on || pack.tier < 2 || pack.t < PK_TITLE) return;
    over();
    drawText(pack.title, W / 2, Math.max(H * 0.13, 70 * S), -0.03, pack.t - PK_TITLE, 0.035, 1, 1 - c01((pack.t - PK_END + 0.35) / 0.3), 0);
  }
  function confetti(n) {
    for (var i = 0; i < n; i++) {
      var side = i % 2 ? 1 : -1;
      spawn(CONFETTI, RAINBOW[rnd() * 9 | 0], W / 2 - side * W * 0.52, H * rr(0.55, 0.9), side * rr(250, 1500) * S, -rr(700, 1900) * S,
        620 * S, 1.5, rr(14, 28) * S, rr(1.6, 2.5), rnd() * 6, rr(-9, 9));
    }
  }
  function updatePack(dt) {
    var p = pack, i, a, v;
    if (!p.on) return;
    var o = p.t, c = PACK_COL[p.tier]; p.t += dt;
    if (p.tier < 2) {
      if (o === 0 && p.t > 0) {
        flash(p.x, p.y, c, diag * 0.5, 0.7); addTrauma(p.tier ? 0.6 : 0.45);
        ring(p.x, p.y, 420 * S, 0, 0.6, 26 * S, WHITE); ring(p.x, p.y, 520 * S, 0.06, 0.7, 20 * S, c);
        for (i = 0; i < (p.tier ? 210 : 140) * quality; i++) {
          a = rnd() * TAU; v = rr(200, 1300) * S;
          spawn(i % 3 === 0 ? STAR : i % 3 === 1 ? STREAK : SHARD, rnd() < 0.3 ? WHITE : rnd() < 0.7 ? c : p.tier ? MAGENTA : BLUE, p.x, p.y,
            Math.cos(a) * v, Math.sin(a) * v - 260 * S, 520 * S, 2.2, rr(9, 28) * S, rr(0.6, 1.4), rnd() * 6, rr(-8, 8));
        }
      }
      if (p.t >= PK_LOW_END) p.on = false;
      return;
    }
    if (p.t < PK_BOLT) {
      p.acc += dt * (p.tier === 4 ? 200 : 170) * quality;
      while (p.acc >= 1) {
        p.acc -= 1; a = rnd() * TAU; v = rr(260, 460) * S;
        var pullCol = p.tier === 4 ? (rnd() < 0.45 ? GOLD : rnd() < 0.75 ? CRIMSON : WHITE) : (rnd() < 0.7 ? GOLD : WHITE);
        spawn(STREAK, pullCol, p.x + Math.cos(a) * v, p.y + Math.sin(a) * v, -Math.cos(a) * v * 2.6, -Math.sin(a) * v * 2.6, 0, 0.4, rr(6, 11) * S, 0.34, 0, 0);
      }
    }
    if (o < PK_BOLT && p.t >= PK_BOLT) {
      // パック雷撃のみ特例上限150msを許可
      applyHitStop(p.tier === 4 ? 150 : 130, true);
      addTrauma(p.tier === 4 ? 1.0 : 0.95);
      flash(p.x, p.y, p.tier === 4 ? GOLD : WHITE, diag * 0.48, 0.85); focus(p.x, p.y, p.tier === 4 ? CRIMSON : GOLD, p.tier === 4 ? 1.35 : 1.2);
      ring(p.x, p.y, 460 * S, 0, 0.5, 30 * S, p.tier === 4 ? GOLD : CYAN); ring(p.x, p.y, 580 * S, 0.06, 0.6, 22 * S, p.tier === 4 ? CRIMSON : MAGENTA);
      burst(THUNDER, p.x, p.y, p.tier === 4 ? 1.25 : 1.1, p.tier === 4 ? 85 : 70);
    }
    if (o < PK_BREAK && p.t >= PK_BREAK) {
      addTrauma(p.tier === 4 ? 0.75 : 0.6); flash(p.x, p.y, GOLD, diag * 0.62, 0.8);
      var rCnt = p.tier === 4 ? 5 : 4;
      for (i = 0; i < rCnt; i++) ring(p.x, p.y, (420 + i * 125) * S, i * 0.065, 0.78, 28 * S, i === 0 && p.tier === 4 ? GOLD : RAINBOW[(i * 2 + 1) % 9]);
      for (i = 0; i < (p.tier === 4 ? 44 : 36); i++) {
        a = i / (p.tier === 4 ? 44 : 36) * TAU; v = rr(500, 1550) * S;
        spawn(SHARD, p.tier === 4 && i % 3 === 0 ? CRIMSON : i % 4 ? GOLD : YELLOW, p.x, p.y, Math.cos(a) * v, Math.sin(a) * v - 200 * S, 900 * S, 1.1, rr(26, 64) * S, rr(0.8, 1.4), rnd() * 6, rr(-12, 12));
      }
      burst(LIGHT, p.x, p.y, p.tier === 4 ? 1.35 : 1.25, p.tier === 4 ? 170 : 150);
      confetti((p.tier === 4 ? 110 : p.tier === 3 ? 90 : 60) * quality);
    }
    if (o < PK_TITLE && p.t >= PK_TITLE) { addTrauma(p.tier === 4 ? 0.5 : 0.4); confetti((p.tier === 4 ? 85 : p.tier === 3 ? 70 : 40) * quality); }
    if (p.t > PK_TITLE && p.t < 2.6) {
      p.acc += dt * (p.tier === 4 ? 58 : 46) * quality;
      while (p.acc >= 1) {
        p.acc -= 1;
        spawn(rnd() < 0.5 ? CONFETTI : STAR, p.tier === 4 && rnd() < 0.25 ? GOLD : RAINBOW[rnd() * 9 | 0], rnd() * W, -20, rr(-90, 90), rr(120, 320) * S, 240 * S, 1.2, rr(14, 30) * S, rr(1.2, 2.2), rnd() * 6, rr(-6, 6));
      }
    }
    if (p.t >= PK_END) p.on = false;
  }

  // ---------------------------------------------------------------- LR / BOSS 専用暗転演出（実時間で進行）
  function drawLrBlackoutBackdrop() {
    if (!lrFx.on) return;
    var t = lrFx.t, cx = W / 2, cy = H / 2, u;
    var calm = lrFx.calm || optCalm;
    var boss = !!lrFx.isBoss;
    over(); base();
    var curtainA;
    if (t < LR_BURST) {
      curtainA = calm ? 0.86 * outCubic(t / 0.25) : 0.96 * c01(t / 0.05);
    } else if (t < LR_CARD) {
      curtainA = (calm ? 0.72 : 0.84) * (1 - 0.25 * c01((t - LR_BURST) / (LR_CARD - LR_BURST)));
    } else {
      curtainA = (calm ? 0.54 : 0.63) * (1 - inQuad((t - LR_CARD) / (LR_END - LR_CARD)));
    }
    if (curtainA > 0.004) {
      ctx.globalAlpha = curtainA;
      ctx.fillStyle = boss ? (calm ? '#120624' : '#060110') : (calm ? '#0b1536' : '#020208');
      ctx.fillRect(0, 0, W, H);
    }
    if (!calm && t < 0.16) {
      u = c01(t / 0.16);
      add();
      var lineHalf = W * 0.52 * (1 - outQuart(u));
      if (lineHalf > 2) {
        band(boss ? CRIMSON : WHITE, cx - lineHalf, cx + lineHalf, Math.max(1.5, 10 * S * (1 - u)), 1 - u * 0.6);
      }
      glow(GOLD, cx, cy, 48 * S * (1 - u), (1 - u) * 0.8);
      base();
    }
    // 0.45s〜0.98s: 黄金クロス亀裂（LR）または 暗黒黄金×深紅の王冠紋裂（BOSS）
    if (t >= LR_CRACK && t < LR_BURST + 0.14) {
      u = c01((t - LR_CRACK) / 0.28);
      var fade = t > LR_BURST ? 1 - c01((t - LR_BURST) / 0.14) : 1;
      var jit = (!calm && t < LR_BURST) ? c01((t - LR_CRACK) / (LR_BURST - LR_CRACK)) * 3.5 * S : 0;
      var jx = cx + Math.sin(t * 105) * jit, jy = cy + Math.cos(t * 89) * jit;
      var rx = W * 0.54 * outQuart(u), ry = H * 0.54 * outQuart(u);
      add();
      glow(boss ? CRIMSON : GOLD, jx, jy, 240 * S * u, (calm ? 0.5 : 0.85) * fade);
      if (boss) {
        over(); spin(voidVortex, jx, jy, 340 * S * u, -t * 1.8, (calm ? 0.45 : 0.82) * fade);
        add(); base();
        drawBossSigil(jx, jy, Math.min(W, H) * 0.28 * outQuart(u), t * (calm ? 0.25 : 1.1), fade, CRIMSON);
        drawCrownCrest(jx, jy - 10 * S, 130 * S * outQuart(u), fade);
      } else {
        spin(raysRainbow, jx, jy, 340 * S * u, t * 1.4, (calm ? 0.25 : 0.48) * fade);
      }
      base();
      seed(lrFx.id * 31 + 7);
      ctx.beginPath();
      bolt(jx, jy - ry, jx, jy + ry, 28 * S, 2);
      bolt(jx - rx, jy, jx + rx, jy, 28 * S, 2);
      strokeBolt((calm ? 7 : 11) * S * (0.65 + 0.35 * u), CRIMSON, GOLD, fade);
      if (t > LR_CRACK + 0.18 && quality > Q_LOW) {
        var du = c01((t - LR_CRACK - 0.18) / 0.24), dr = diag * 0.38 * outQuart(du);
        seed(lrFx.id * 53 + 11);
        ctx.beginPath();
        bolt(jx - dr * 0.7, jy - dr * 0.7, jx + dr * 0.7, jy + dr * 0.7, 22 * S, 1);
        bolt(jx + dr * 0.7, jy - dr * 0.7, jx - dr * 0.7, jy + dr * 0.7, 22 * S, 1);
        strokeBolt((calm ? 4.5 : 6.5) * S, boss ? VOID : VIOLET, boss ? CRIMSON : GOLD, 0.85 * fade);
      }
      base();
    }
    if (t >= LR_BURST) {
      var bt = t - LR_BURST;
      var env = 1 - inQuad((t - 2.05) / (LR_END - 2.05));
      var cardPull = c01((t - LR_CARD) / 0.45);
      if (boss) {
        over(); spin(voidVortex, cx, cy, 420 * S * outBack(bt / 0.36), -t * 1.2, (calm ? 0.45 : 0.82) * env);
      }
      add();
      spin(boss ? raysGold : raysRainbow, cx, cy, diag * (quality <= Q_LOW ? 0.50 : 0.68) * outCubic(bt / 0.32), t * 0.55, (calm ? 0.45 : 0.88) * env);
      if (quality > Q_MID) {
        spin(boss ? raysRainbow : raysGold, cx, cy, diag * 0.46 * outCubic(bt / 0.28), -t * 0.8, (calm ? 0.35 : 0.7) * env);
      }
      if (boss) {
        drawBossSigil(cx, cy, Math.min(W, H) * 0.35 * outBack(bt / 0.36), t * (calm ? 0.2 : 0.85), 0.75 * env, CRIMSON);
      } else if (quality > Q_LOW) {
        spin(galaxy, cx, cy, 360 * S * outBack(bt / 0.36), t * 1.8, (calm ? 0.42 : 0.72) * env);
      }
      if (quality > Q_LOW) {
        flare(boss ? CRIMSON : GOLD, cx, cy, 700 * S * (1 - 0.5 * c01(bt / 0.9)), 0, (calm ? 0.38 : 0.9) * env * (1 - cardPull * 0.7));
      }
      base();
    }
  }
  function drawLrBlackoutOverlay() {
    if (!lrFx.on || lrFx.t < LR_BURST) return;
    var t = lrFx.t, cx = W / 2, cy = H / 2;
    var bt = t - LR_BURST;
    var cardPull = c01((t - LR_CARD) / 0.45);
    var bandOpen = outQuart(bt / 0.22);
    var bandClose = 1 - inQuad((t - 1.72) / 0.32);
    if (bandOpen > 0 && bandClose > 0) {
      var hh = H * 0.16;
      over(); local(cx, cy - cardPull * H * 0.22, -0.14); ctx.transform(1, 0, 0, bandClose, 0, 0);
      var L = diag * 0.62, x1 = -L + 2 * L * bandOpen;
      ctx.fillStyle = lrFx.grad; ctx.globalAlpha = 0.94; ctx.fillRect(-L, -hh, x1 + L, hh * 2);
      add();
      ctx.fillStyle = '#fff5b8'; ctx.globalAlpha = 1;
      ctx.fillRect(-L, -hh - 3 * S, x1 + L, 6 * S); ctx.fillRect(-L, hh - 3 * S, x1 + L, 6 * S);
      ctx.translate(0, -hh); band(GOLD, -L, x1, 34 * S, 0.85);
      ctx.translate(0, hh * 2); band(CRIMSON, -L, x1, 34 * S, 0.85);
      base();
    }
    var ta = 1 - c01((t - 2.15) / 0.35);
    var ty = cy - cardPull * H * 0.32;
    var rise = lrFx.sub && lrFx.sub.n ? H * 0.042 : 0;
    over();
    drawText(lrFx.label, cx, ty - rise, -0.08 * (1 - cardPull * 0.6), bt, 0.022, 1, ta, 0);
    if (lrFx.sub && lrFx.sub.n) {
      drawText(lrFx.sub, cx, ty + H * 0.095 * (1 - cardPull * 0.2), -0.08 * (1 - cardPull * 0.6), bt - 0.14, 0.012, 1, ta, 0);
    }
    base();
  }
  function updateLrBlackout(dt) {
    if (!lrFx.on) return;
    var p = lrFx.t, cx = W / 2, cy = H / 2, i, a, v;
    var boss = !!lrFx.isBoss;
    lrFx.t += dt;
    if (p < LR_CRACK && lrFx.t >= LR_CRACK) {
      addTrauma(lrFx.calm ? 0.25 : 0.68);
      if (!lrFx.calm) applyHitStop(80, false);
      flash(cx, cy, boss ? CRIMSON : GOLD, diag * 0.45, 0.72, lrFx.calm);
      ring(cx, cy, 440 * S, 0, 0.5, 22 * S, GOLD);
      ring(cx, cy, 320 * S, 0.04, 0.45, 16 * S, CRIMSON);
      for (i = 0; i < 64 * quality; i++) {
        var horiz = i % 2 === 0;
        var off = rr(-0.45, 0.45) * (horiz ? W : H);
        var sx = horiz ? cx + off : cx + rr(-18, 18) * S;
        var sy = horiz ? cy + rr(-18, 18) * S : cy + off;
        spawn(i % 3 ? STREAK : STAR, i % 4 === 0 ? WHITE : i % 3 === 0 ? CRIMSON : GOLD, sx, sy,
          rr(-320, 320) * S, rr(-320, 320) * S, 120 * S, 2.8, rr(8, 22) * S, rr(0.35, 0.75), rnd() * 6, rr(-6, 6));
      }
    }
    if (lrFx.t >= LR_CRACK && lrFx.t < LR_BURST) {
      lrFx.acc += dt * 95 * quality;
      while (lrFx.acc >= 1) {
        lrFx.acc -= 1; a = rnd() * TAU; v = rr(120, 420) * S;
        var sparkCol = boss ? (rnd() < 0.45 ? GOLD : rnd() < 0.8 ? CRIMSON : WHITE) : RAINBOW[rnd() * 9 | 0];
        spawn(rnd() < 0.5 ? STAR : STREAK, sparkCol, cx + rr(-40, 40) * S, cy + rr(-40, 40) * S,
          Math.cos(a) * v, Math.sin(a) * v, 0, 2.4, rr(8, 20) * S, rr(0.28, 0.55), rnd() * 6, rr(-5, 5));
      }
    }
    if (p < LR_BURST && lrFx.t >= LR_BURST) {
      addTrauma(lrFx.calm ? 0.35 : 0.92);
      flash(cx, cy, boss ? CRIMSON : GOLD, diag * 0.65, 0.85, lrFx.calm);
      focus(cx, cy, boss ? CRIMSON : GOLD, 1.35);
      for (i = 0; i < 5; i++) ring(cx, cy, (420 + i * 130) * S, i * 0.055, 0.72, 26 * S, boss ? (i % 2 ? CRIMSON : GOLD) : (i === 0 ? GOLD : RAINBOW[(i * 2) % 9]));
      burst(boss ? DARK : LIGHT, cx, cy, 1.3, 150);
      for (i = 0; i < 36 * quality; i++) {
        a = i / (36 * quality) * TAU; v = rr(520, 1500) * S;
        spawn(SHARD, i % 3 === 0 ? CRIMSON : GOLD, cx, cy, Math.cos(a) * v, Math.sin(a) * v - 180 * S, 850 * S, 1.2, rr(22, 54) * S, rr(0.75, 1.3), rnd() * 6, rr(-12, 12));
      }
      confetti(90 * quality);
    }
    if (p < LR_CARD && lrFx.t >= LR_CARD) {
      ring(cx, cy, 520 * S, 0, 0.55, 18 * S, boss ? GOLD : WHITE);
      confetti(48 * quality);
    }
    if (lrFx.t > LR_BURST && lrFx.t < 2.15) {
      lrFx.acc += dt * 42 * quality;
      while (lrFx.acc >= 1) {
        lrFx.acc -= 1;
        spawn(rnd() < 0.55 ? STAR : CONFETTI, boss ? (rnd() < 0.55 ? GOLD : CRIMSON) : (rnd() < 0.3 ? GOLD : RAINBOW[rnd() * 9 | 0]), rnd() * W, -20,
          rr(-80, 80), rr(140, 320) * S, 220 * S, 1.2, rr(14, 28) * S, rr(1.0, 1.9), rnd() * 6, rr(-6, 6));
      }
    }
    if (lrFx.t >= LR_END) lrFx.on = false;
  }

  // ---------------------------------------------------------------- 二段階昇格演出（1段目→溜め→雷撃割れ→上位色爆発）
  function drawUpgrade() {
    if (!upgFx.on) return;
    var u = upgFx, t = u.t, x = u.x, y = u.y, fm = u.from, tm = u.to, i;
    var calm = u.calm || optCalm;
    add();
    if (t < UPG_CHARGE) {
      var e1 = outCubic(t / 0.22);
      spin(fm.rainbow ? raysRainbow : raysGold, x, y, 360 * S * e1, t * 0.7, 0.65);
      pillars(x, fm.rank >= 2 ? 5 : 3, t / 0.28, t, fm.rainbow, fm.main, 0.75);
      glow(fm.main, x, y, 220 * S * e1, 0.85);
    } else if (t < UPG_BURST) {
      var cu = c01((t - UPG_CHARGE) / (UPG_BOLT - UPG_CHARGE));
      var jit = calm ? 0 : cu * 5 * S, jx = x + Math.sin(t * 112) * jit, jy = y + Math.cos(t * 97) * jit;
      var rad = (240 - 110 * inQuad(cu)) * S;
      spin(raysGold, jx, jy, rad * 1.8, t * (1.2 + 2.4 * cu), 0.75);
      glow(fm.main, jx, jy, rad, 0.85 * (1 - 0.5 * cu));
      glow(tm.main, jx, jy, 150 * S * cu, 0.9 * cu);
      if (cu > 0.25) {
        var crU = c01((cu - 0.25) / 0.75);
        seed(u.id * 17 + 5); ctx.beginPath();
        for (i = 0; i < 7; i++) {
          var ca = (i + srnd() * 0.5) / 7 * TAU, cr = (120 + 80 * srnd()) * S * crU;
          bolt(jx, jy, jx + Math.cos(ca) * cr, jy + Math.sin(ca) * cr, 22 * S, -1);
        }
        strokeBolt(6 * S * crU, tm.sub, tm.main, 0.9);
      }
      if (t >= UPG_BOLT) {
        var bf = (t - UPG_BOLT) / 0.045 | 0;
        var ba = 1 - inQuad((t - UPG_BOLT) / (UPG_BURST - UPG_BOLT + 0.06));
        var nb = tm.rank >= 4 ? 4 : tm.rank >= 3 ? 3 : 2;
        if (quality <= Q_LOW) nb = Math.min(nb, 2);
        for (i = 0; i < nb; i++) {
          seed(bf * 23 + i * 89 + u.id); ctx.beginPath();
          bolt(x + (i - (nb - 1) / 2) * 150 * S, -30, x, y, 95 * S, i === nb - 1 ? (quality <= Q_LOW ? 2 : 4) : 2);
          var cOut = tm.rainbow ? RAINBOW[(i * 2 + 1) % 9] : tm.sub;
          var cMid = tm.rainbow ? RAINBOW[(i * 2 + 4) % 9] : tm.main;
          strokeBolt((i === nb - 1 ? 13 : 6.5) * S, cOut, cMid, calm ? ba * 0.6 : ba);
        }
        glow(WHITE, x, y, 260 * S, calm ? ba * 0.45 : ba);
      }
    } else {
      var bt = t - UPG_BURST, a = 1 - inQuad((t - 1.55) / (UPG_END - 1.55));
      var pCnt = tm.rank >= 5 ? 11 : tm.rank >= 4 ? 9 : tm.rank >= 3 ? 7 : 5;
      spin(tm.rainbow ? raysRainbow : raysGold, x, y, diag * (quality <= Q_LOW ? 0.46 : 0.58) * outCubic(bt / 0.3), t * 0.55, (calm ? 0.45 : 0.85) * a);
      pillars(x, pCnt, bt / 0.3, t, tm.rainbow, tm.main, a * (1 - 0.7 * c01((bt - 0.4) / 0.65)));
      if (tm.rainbow && quality > Q_LOW) spin(galaxy, x, y, 310 * S * outBack(bt / 0.35), t * 1.6, 0.68 * a);
      glow(tm.main, x, y, 360 * S * outCubic(bt / 0.2), 0.8 * a);
      if (quality > Q_LOW) flare(tm.main, x, y, 580 * S * (1 - 0.45 * c01(bt / 0.9)), 0, (calm ? 0.42 : 1) * a * (1 - c01((bt - 0.35) / 0.7)));
    }
    base();
  }
  function drawUpgradeTitle() {
    if (!upgFx.on || upgFx.t < UPG_BURST || !upgFx.title || !upgFx.title.n) return;
    var bt = upgFx.t - UPG_BURST, a = 1 - inQuad((upgFx.t - 1.55) / (UPG_END - 1.55));
    over();
    drawText(upgFx.title, W / 2, Math.max(H * 0.14, 72 * S), -0.03, bt - 0.08, 0.028, 1, a, 0);
    base();
  }
  function updateUpgrade(dt) {
    if (!upgFx.on) return;
    var u = upgFx, p = u.t, x = u.x, y = u.y, fm = u.from, tm = u.to, i, a, v;
    u.t += dt;
    if (p === 0 && u.t > 0) {
      ring(x, y, 300 * S, 0, 0.42, 18 * S, fm.main);
      addTrauma(0.25);
    }
    if (u.t >= UPG_CHARGE && u.t < UPG_BOLT) {
      u.acc += dt * 150 * quality;
      while (u.acc >= 1) {
        u.acc -= 1; a = rnd() * TAU; v = rr(220, 420) * S;
        spawn(STREAK, rnd() < 0.65 ? tm.main : WHITE, x + Math.cos(a) * v, y + Math.sin(a) * v,
          -Math.cos(a) * v * 2.8, -Math.sin(a) * v * 2.8, 0, 0.4, rr(6, 11) * S, 0.28, 0, 0);
      }
    }
    if (p < UPG_BOLT && u.t >= UPG_BOLT) {
      applyHitStop(u.calm ? 40 : 100, false);
      addTrauma(0.8);
      flash(x, y, tm.main, diag * 0.45, 0.78, u.calm);
      focus(x, y, tm.main, 1.15);
      ring(x, y, 420 * S, 0, 0.45, 24 * S, tm.main);
      for (i = 0; i < 28 * quality; i++) {
        a = i / (28 * quality) * TAU; v = rr(420, 1250) * S;
        spawn(SHARD, i % 3 ? fm.main : fm.sub, x, y, Math.cos(a) * v, Math.sin(a) * v - 160 * S, 820 * S, 1.2, rr(18, 46) * S, rr(0.65, 1.15), rnd() * 6, rr(-11, 11));
      }
      burst(THUNDER, x, y, 0.95, 52);
    }
    if (p < UPG_BURST && u.t >= UPG_BURST) {
      addTrauma(tm.rank >= 4 ? 0.75 : 0.55);
      flash(x, y, tm.main, diag * 0.58, 0.8, u.calm);
      for (i = 0; i < 4; i++) {
        var rc = tm.rainbow ? RAINBOW[(i * 2 + 1) % 9] : (i % 2 ? tm.sub : tm.main);
        ring(x, y, (380 + i * 115) * S, i * 0.055, 0.68, 24 * S, rc);
      }
      var pCount = (tm.rank >= 4 ? 140 : 105) * quality | 0;
      for (i = 0; i < pCount; i++) {
        a = rnd() * TAU; v = rr(260, 1450) * S;
        var pc2 = tm.rainbow ? RAINBOW[rnd() * 9 | 0] : (rnd() < 0.25 ? WHITE : rnd() < 0.7 ? tm.main : tm.sub);
        spawn(i % 3 === 0 ? STAR : i % 3 === 1 ? STREAK : SHARD, pc2, x, y,
          Math.cos(a) * v, Math.sin(a) * v - 200 * S, 460 * S, 2.0, rr(10, 32) * S, rr(0.55, 1.25), rnd() * 6, rr(-9, 9));
      }
      if (tm.rank >= 3) confetti((tm.rank >= 5 ? 85 : tm.rank >= 4 ? 65 : 42) * quality);
    }
    if (u.t >= UPG_END) u.on = false;
  }

  // ---------------------------------------------------------------- 10連召喚陣スパーク
  function drawTenPull() {
    if (!tenFx.on) return;
    var f = tenFx, t = f.t, x = f.x, y = f.y, m = f.meta, i;
    var calm = f.calm || optCalm;
    var baseR = Math.min(W, H) * 0.32;
    add();
    if (t < TEN_BURST) {
      var open = outBack(t / 0.34);
      var charge = c01((t - TEN_CHARGE) / (TEN_BURST - TEN_CHARGE));
      var r = safeR(baseR * open * (1 - 0.14 * inQuad(charge)));
      var rot = t * (0.85 + 2.6 * charge);
      var colMain = COLORS[m.main], colSub = COLORS[m.sub];
      if (m.rainbow) spin(galaxy, x, y, r * 1.15, -rot * 0.6, 0.55 * c01(t / 0.3));
      base();
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.strokeStyle = colMain;
      if (quality > Q_LOW) {
        ctx.globalAlpha = 0.32; ctx.lineWidth = 14 * S;
        ctx.beginPath(); safeArc(ctx, 0, 0, r, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 0.92; ctx.lineWidth = 3.5 * S;
      ctx.beginPath(); safeArc(ctx, 0, 0, r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = colSub; ctx.lineWidth = 2.2 * S; ctx.globalAlpha = 0.85;
      ctx.beginPath(); safeArc(ctx, 0, 0, r * 0.82, 0, TAU); ctx.stroke();
      if (quality > Q_MID) {
        ctx.setLineDash([14 * S, 10 * S]);
        ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.65; ctx.lineWidth = 2 * S;
        ctx.beginPath(); safeArc(ctx, 0, 0, r * 0.91, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      for (i = 0; i <= 10; i++) {
        var ang = ((i * 3) % 10) / 10 * TAU;
        var px2 = Math.cos(ang) * r * 0.82, py2 = Math.sin(ang) * r * 0.82;
        if (i) ctx.lineTo(px2, py2); else ctx.moveTo(px2, py2);
      }
      ctx.strokeStyle = colMain; ctx.globalAlpha = 0.25 + 0.45 * charge; ctx.lineWidth = 6 * S; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.5 + 0.4 * charge; ctx.lineWidth = 1.8 * S; ctx.stroke();
      ctx.restore();
      for (i = 0; i < 10; i++) {
        var na = rot + i / 10 * TAU;
        var nx = x + Math.cos(na) * r, ny = y + Math.sin(na) * r;
        var lit = i < f.lit;
        var nc = m.rainbow ? RAINBOW[i % 9] : (i % 2 ? m.sub : m.main);
        if (lit) {
          glow(nc, nx, ny, (34 + 18 * charge) * S, 0.9);
          glow(WHITE, nx, ny, 14 * S, 0.95);
          if (charge > 0) {
            ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(x, y);
            ctx.strokeStyle = COLORS[nc]; ctx.globalAlpha = 0.75 * charge; ctx.lineWidth = (2.5 + 4 * charge) * S; ctx.stroke();
          }
        } else {
          glow(m.sub, nx, ny, 16 * S, 0.35);
        }
      }
      glow(m.main, x, y, (70 + 170 * charge) * S, 0.45 + 0.5 * charge);
      glow(WHITE, x, y, (30 + 95 * charge) * S, 0.5 + 0.5 * charge);
      if (m.rank >= 3 && charge > 0.1) {
        seed((t / 0.05 | 0) * 17 + f.id); ctx.beginPath();
        for (i = 0; i < 5; i++) {
          var ba2 = rot + i * 2 / 10 * TAU;
          bolt(x + Math.cos(ba2) * r, y + Math.sin(ba2) * r, x, y, 28 * S, -1);
        }
        strokeBolt(4 * S, m.sub, m.rainbow ? RAINBOW[(t * 20 | 0) % 9] : m.main, calm ? 0.5 * charge : 0.85 * charge);
      }
    } else {
      var bt = t - TEN_BURST, a = 1 - inQuad(bt / (TEN_END - TEN_BURST));
      var rExp = safeR(baseR * (1.0 + 1.45 * outQuart(bt / 0.55)));
      spin(m.rainbow ? raysRainbow : raysGold, x, y, diag * 0.56 * outCubic(bt / 0.25), t * 0.7, (calm ? 0.45 : 0.8) * a);
      ctx.beginPath(); safeArc(ctx, x, y, rExp, 0, TAU);
      ctx.strokeStyle = COLORS[m.main]; ctx.globalAlpha = 0.7 * a; ctx.lineWidth = 10 * S * a; ctx.stroke();
      flare(m.main, x, y, 600 * S * (1 - 0.5 * c01(bt / 0.6)), 0, (calm ? 0.45 : 1) * a * (1 - c01(bt / 0.55)));
    }
    base();
  }
  function updateTenPull(dt) {
    if (!tenFx.on) return;
    var f = tenFx, p = f.t, x = f.x, y = f.y, m = f.meta, i, a, v;
    var baseR = Math.min(W, H) * 0.32;
    f.t += dt;
    if (f.t < TEN_CHARGE + 0.05) {
      var targetLit = clamp(Math.floor((f.t / TEN_CHARGE) * 10) + 1, 0, 10);
      while (f.lit < targetLit) {
        var idx = f.lit++;
        var rot = f.t * 0.85;
        var na = rot + idx / 10 * TAU;
        var nx = x + Math.cos(na) * baseR, ny = y + Math.sin(na) * baseR;
        var nc = m.rainbow ? RAINBOW[idx % 9] : (idx % 2 ? m.sub : m.main);
        ring(nx, ny, 72 * S, 0, 0.28, 7 * S, nc);
        for (i = 0; i < 6 * quality; i++) {
          a = rnd() * TAU; v = rr(120, 420) * S;
          spawn(i % 2 ? STAR : STREAK, nc, nx, ny, Math.cos(a) * v, Math.sin(a) * v, 0, 3.0, rr(8, 18) * S, rr(0.25, 0.55), rnd() * 6, rr(-5, 5));
        }
      }
    }
    if (f.t >= TEN_CHARGE && f.t < TEN_BURST) {
      f.acc += dt * 130 * quality;
      while (f.acc >= 1) {
        f.acc -= 1; a = rnd() * TAU; v = baseR * rr(0.85, 1.15);
        var sc = m.rainbow ? RAINBOW[rnd() * 9 | 0] : (rnd() < 0.7 ? m.main : WHITE);
        spawn(STREAK, sc, x + Math.cos(a) * v, y + Math.sin(a) * v, -Math.cos(a) * v * 2.7, -Math.sin(a) * v * 2.7, 0, 0.5, rr(6, 12) * S, 0.3, 0, 0);
      }
    }
    if (p < TEN_BURST && f.t >= TEN_BURST) {
      addTrauma(m.rank >= 4 ? 0.72 : m.rank >= 3 ? 0.55 : 0.38);
      flash(x, y, m.main, diag * 0.56, 0.78, f.calm);
      focus(x, y, m.main, m.rank >= 4 ? 1.2 : 0.95);
      ring(x, y, 420 * S, 0, 0.55, 24 * S, WHITE);
      ring(x, y, 560 * S, 0.05, 0.68, 22 * S, m.main);
      if (m.rank >= 3) ring(x, y, 680 * S, 0.11, 0.75, 16 * S, m.sub);
      var perRay = (m.rank >= 4 ? 13 : m.rank >= 3 ? 10 : 8) * quality | 0;
      for (i = 0; i < 10 * perRay; i++) {
        var ray = i % 10;
        a = ray / 10 * TAU + rr(-0.14, 0.14);
        v = rr(320, 1500) * S;
        var rc = m.rainbow ? RAINBOW[ray % 9] : (rnd() < 0.28 ? WHITE : rnd() < 0.7 ? m.main : m.sub);
        spawn(i % 3 === 0 ? STAR : STREAK, rc, x, y, Math.cos(a) * v, Math.sin(a) * v, 140 * S, 2.2, rr(10, 28) * S, rr(0.5, 1.15), rnd() * 6, rr(-7, 7));
      }
      if (m.rank >= 3) confetti((m.rank >= 5 ? 75 : m.rank >= 4 ? 55 : 35) * quality);
    }
    if (f.t >= TEN_END) f.on = false;
  }

  // ---------------------------------------------------------------- タワーレリック発動（控えめな黄金リング演出）
  function drawRelics() {
    for (var q = 0; q < relics.length; q++) {
      var r = relics[q];
      if (!r.on) continue;
      var t = r.t, u = c01(t / RELIC_END);
      var enter = outQuart(c01(t / 0.28));
      var fade = 1 - c01((t - 0.78) / (RELIC_END - 0.78));
      var rad = safeR((44 + 78 * enter) * S);
      add(); base();
      ctx.beginPath(); safeArc(ctx, r.x, r.y, rad, 0, TAU);
      ctx.strokeStyle = COLORS[GOLD];
      if (quality > Q_MID) {
        ctx.globalAlpha = 0.26 * fade; ctx.lineWidth = 9 * S * (1 - 0.4 * u); ctx.stroke();
      }
      ctx.globalAlpha = 0.85 * fade; ctx.lineWidth = 2.6 * S; ctx.stroke();
      ctx.beginPath(); safeArc(ctx, r.x, r.y, rad * 0.78, 0, TAU);
      ctx.strokeStyle = COLORS[r.c]; ctx.globalAlpha = 0.58 * fade; ctx.lineWidth = 1.6 * S; ctx.stroke();
      for (var i = 0; i < 4; i++) {
        var ang = t * 1.9 + i * TAU / 4;
        spinCell(STAR, i % 2 ? r.c : GOLD, r.x + Math.cos(ang) * rad, r.y + Math.sin(ang) * rad, 11 * S * fade, t * 2, 0.85 * fade);
      }
      base(); glow(GOLD, r.x, r.y, 82 * S * enter, 0.28 * fade);
      if (r.sp && r.sp.n) {
        over();
        drawText(r.sp, r.x, r.y - 10 * S * outCubic(t / 0.4), 0, t, 0.014, 0, fade, 8 * S);
      }
      base();
    }
  }

  // ---------------------------------------------------------------- 常駐きらめき（回転なし直接描画＆全面暗転時はスキップで軽量化）
  function drawAmbient() {
    if (ambA <= 0.004 || bossSummon.on || lrFx.on || bossGet.on || dim >= 0.75) return;
    var count = optCalm
      ? (quality <= Q_LOW ? 4 : quality < Q_HIGH ? 8 : (AMB_MAX >> 1))
      : (quality <= Q_LOW ? 6 : quality < Q_HIGH ? 12 : AMB_MAX);
    var speedK = optCalm ? 0.45 : 1;
    var baseAlpha = ambA * (optCalm ? 0.55 : 1);
    base();
    for (var i = 0; i < count; i++) {
      var u = frac(i * 0.618 + realT * speedK * (0.028 + 0.03 * frac(i * 0.37)));
      var x = frac(i * 0.7548 + 0.1) * W + Math.sin(realT * 0.6 * speedK + i) * 26 * S;
      var a = Math.sin(u * Math.PI) * (0.45 + 0.4 * Math.sin(realT * 2.6 * speedK + i * 1.7));
      if (a <= 0.004) continue;
      var r = (i % 3 ? 14 : 26) * S * (0.7 + 0.3 * a);
      var y = H * (1.04 - u * 1.08);
      var col = i % 4 === 0 ? CYAN : i % 4 === 1 ? MAGENTA : i % 4 === 2 ? GOLD : WHITE;
      var type = i % 3 ? GLOW : STAR;
      ctx.globalAlpha = c01(a * baseAlpha);
      ctx.drawImage(atlas, col * CELL, type * CELL, CELL, CELL, x - r, y - r, r * 2, r * 2);
    }
  }

  // ---------------------------------------------------------------- フィニッシュ専用シネマティック（実時間で進行＋単一スローモーション連携）
  // 上下端のライフ／HP欄（上部0〜12%・下部88〜100%）の白飛びを避ける安全クランプ＆安全半径
  function clampFinishCenter(x, y) {
    var sx = W > 0 ? clamp(num(x, W * 0.5), W * 0.10, W * 0.90) : num(x, 0);
    var sy = H > 0 ? clamp(num(y, H * 0.5), H * 0.28, H * 0.72) : num(y, 0);
    return [sx, sy];
  }
  function finishSafeRadius(y) {
    if (H <= 0) return 0;
    var topSafe = H * 0.125;
    var botSafe = H * 0.875;
    return Math.max(H * 0.14, Math.min(y - topSafe, botSafe - y));
  }

  function drawFinishBackdrop() {
    if (!finishFx.on) return;
    var f = finishFx, t = f.t, x = f.x, y = f.y, cx = W * 0.5, cy = H * 0.5;
    var calm = f.calm || optCalm;
    var col = f.isBoss ? GOLD : ATTR_MAIN[f.attr];
    var sub = f.isBoss ? CRIMSON : ATTR_SUB[f.attr];
    var env = outCubic(c01(t / 0.14)) * (1 - inQuad((t - FIN_SLOW_END) / (FIN_END - FIN_SLOW_END)));
    if (env <= 0.004) return;
    var maxR = finishSafeRadius(y);
    var centerMaxR = finishSafeRadius(cy);

    add(); base();
    // 0.0〜0.55s: 衝撃点からの放射光フラッシュ＆クロスフレア（上下ライフ欄を避ける安全半径＆控えめ不透明度）
    if (t < 0.55) {
      var fa = (1 - inQuad(t / 0.55)) * (calm ? 0.24 : 0.46);
      var fr = Math.min(diag * (0.24 + 0.22 * outQuart(c01(t / 0.28))), maxR);
      spin(f.isBoss ? raysGold : raysRainbow, x, y, fr, t * 0.9, fa * 0.68);
      if (quality > Q_LOW) {
        flare(col, x, y, Math.min(diag * 0.42, 420 * S, maxR * 1.05) * outQuart(c01(t / 0.18)), 0.28, fa * 0.85);
      }
      glow(WHITE, x, y, Math.min(180 * S, maxR * 0.72) * (1 - 0.4 * c01(t / 0.45)), fa * (calm ? 0.35 : 0.52));
    }
    // 0.18〜1.55s: 中心ビネット光彩＆黄金放射光（上下0〜12%・88〜100%へはみ出さない安全半径）
    if (t >= 0.18) {
      var gt = t - 0.18;
      var ga = outCubic(c01(gt / 0.24)) * env;
      var raysR = Math.min(diag * 0.46, centerMaxR) * outCubic(c01(gt / 0.35));
      spin(raysGold, cx, cy, raysR, t * (calm ? 0.15 : 0.42), (calm ? 0.20 : (quality < Q_HIGH ? 0.38 : 0.36)) * ga);
      if (quality >= Q_HIGH) {
        spin(raysRainbow, cx, cy, Math.min(diag * 0.36, centerMaxR * 0.85) * outCubic(c01(gt / 0.40)), -t * (calm ? 0.12 : 0.28), (calm ? 0.14 : 0.24) * ga);
      }
      if (f.isBoss) {
        var sigR = Math.min(Math.min(W, H) * 0.30, centerMaxR * 0.88) * outBack(c01(gt / 0.32));
        drawBossSigil(cx, cy, sigR, t * (calm ? 0.2 : 0.65), 0.44 * ga, CRIMSON);
        drawCrownCrest(cx, Math.max(H * 0.20, 86 * S), 52 * S * outBack(c01((gt - 0.1) / 0.28)), ga * 0.85);
      }
      if (quality > Q_LOW) {
        glow(sub, x, y, Math.min(200 * S, maxR * 0.85), (calm ? 0.16 : 0.26) * ga);
      }
    }
    base();
  }
  function drawFinishOverlay() {
    if (!finishFx.on || !finishFx.textSp || !finishFx.textSp.n) return;
    var f = finishFx, t = f.t;
    if (t < 0.20) return;
    var tt = t - 0.20;
    var a = 1 - inQuad((t - (FIN_END - 0.35)) / 0.35);
    if (a <= 0.004) return;
    over(); base();
    drawText(f.textSp, W * 0.5, H * 0.48, -0.04, tt, 0.024, 1, a, 0);
    base();
  }
  function updateFinish(dt) {
    if (!finishFx.on) return;
    var f = finishFx, i, ang, v;
    f.t += dt / (f.speedScale || 1);
    // 0.28s: スローモーション開始＆金・属性の光粒＋紙吹雪バースト
    if (!f.slowDone && f.t >= FIN_SLOW_START) {
      f.slowDone = true;
      var col = f.isBoss ? GOLD : ATTR_MAIN[f.attr];
      var sub = f.isBoss ? CRIMSON : ATTR_SUB[f.attr];
      var maxR = finishSafeRadius(f.y);
      ring(f.x, f.y, Math.min(360 * S, maxR * 0.94), 0, 0.62, 20 * S, GOLD);
      if (quality > Q_LOW) ring(f.x, f.y, Math.min(440 * S, maxR), 0.06, 0.78, 16 * S, col);
      burst(f.attr, f.x, f.y, 1.05, f.isBoss ? 72 : 56);
      var starN = Math.max(8, (24 * quality) | 0);
      for (i = 0; i < starN; i++) {
        ang = i / starN * TAU + rr(-0.14, 0.14);
        v = rr(240, 1080) * S;
        spawn(i % 3 === 0 ? STAR : STREAK, i % 3 === 0 ? GOLD : i % 2 ? col : sub, f.x, f.y,
          Math.cos(ang) * v, Math.sin(ang) * v - 110 * S, 160 * S, 1.9, rr(14, 34) * S, rr(0.8, 1.45), rnd() * 6, rr(-6, 6));
      }
      confetti(Math.max(18, ((f.isBoss ? 64 : 48) * quality) | 0));
    }
    if (f.t >= FIN_END) {
      f.on = false;
    }
  }

  // ---------------------------------------------------------------- シネマティック光影ビネット＆レターボックス（Canvas一本化・軽量化）
  function getCurrentLetterboxPx() {
    if (cam.letterbox <= 0.001 || W <= 0 || H <= 0) return 0;
    var maxLb = (finishFx.on || cam.cue === 'finish') ? MAX_LETTERBOX_FINISH : MAX_LETTERBOX;
    return Math.round(H * clamp(cam.letterbox, 0, maxLb));
  }

  function drawCinematicVignette() {
    if (cam.vignette <= 0.004 || W <= 0 || H <= 0) return;
    var isFin = finishFx.on || cam.cue === 'finish';
    // フィニッシュ時は上下のライフ・HP表示をはっきり視認できるよう外周寄り・控えめな濃さへ調整
    var va = c01(cam.vignette) * (optCalm ? 0.65 : 1) * (isFin ? 0.62 : 0.92);
    over(); base();
    if (vigTex) {
      ctx.globalAlpha = va;
      ctx.drawImage(vigTex, 0, 0, W, H);
    }

    // 属性・黄金の外周リム光彩（quality <= 0.6 では2重目の全面加算合成を省略）
    if (quality > Q_MID) {
      add();
      ctx.globalAlpha = c01((optCalm ? 0.16 : 0.34) * va);
      ctx.drawImage(getRimTex(cam.vignetteCol), 0, 0, W, H);
    }
    over(); base();
  }

  function drawLetterbox() {
    var barH = getCurrentLetterboxPx();
    if (barH < 1) return;
    var alpha = c01(cam.letterbox / 0.032);
    var hex = COLORS[cam.letterboxCol] || COLORS[GOLD];
    over(); base();
    ctx.globalAlpha = 0.92 * alpha;
    ctx.fillStyle = '#04020a';
    ctx.fillRect(0, 0, W, barH);
    ctx.fillRect(0, H - barH, W, barH);
    // 帯の境界に極細の光エッジ（Canvas一本化で上下1本ずつ）
    add();
    ctx.globalAlpha = (optCalm ? 0.28 : 0.55) * alpha;
    ctx.fillStyle = hex;
    var edgeH = Math.max(1, 1.8 * S);
    ctx.fillRect(0, barH - edgeH, W, edgeH);
    ctx.fillRect(0, H - barH, W, edgeH);
    over(); base();
  }

  // ---------------------------------------------------------------- 2Dシネマティック・カメラリグ（指数平滑＋加算トラウマ揺れ＋GPUコンポジット専用）
  var camExplicitNone = false;
  function isCamMotionAllowed() {
    if (optCameraMotion === false) return false;
    if (optCameraMotion === true) return optCameraScale > 0;
    return !prefersReducedMotion && optCameraScale > 0;
  }
  function isElementUsable(el) {
    return !!(el && el.style && el.isConnected !== false);
  }
  function getActiveCamEl() {
    if (camTargetEl) return isElementUsable(camTargetEl) ? camTargetEl : null;
    if (camExplicitNone) return null;
    return isElementUsable(shakeEl) ? shakeEl : null;
  }
  function cleanDomElement(el) {
    if (!el || !el.style) return;
    el.style.transform = '';
    if (el.classList && typeof el.classList.remove === 'function') {
      el.classList.remove('is-cam-active');
    }
  }
  function resetCameraDom() {
    if (cam.activeEl) {
      cleanDomElement(cam.activeEl);
      cam.activeEl = null;
    }
    var cur = getActiveCamEl();
    if (cur) cleanDomElement(cur);
    cam.domDirty = false;
    cam.lastTransform = '';
    shakeDirty = false;
  }
  function resetCameraImmediate() {
    cam.zoom = 1; cam.x = 0; cam.y = 0; cam.roll = 0;
    cam.outZoom = 1; cam.outX = 0; cam.outY = 0; cam.outRoll = 0;
    cam.vignette = 0; cam.letterbox = 0;
    cam.cue = null; cam.cueT = 0; cam.cueDur = 0; cam.cueStepFlags = 0; cam.cueSlowMo = false;
    slowMoScale = 1;
    trauma = 0;
    resetCameraDom();
    syncWorldMatrix();
  }
  function setCameraTargetInternal(el, isExplicit) {
    var prev = cam.activeEl;
    if (prev && prev !== el) cleanDomElement(prev);
    if (isExplicit) {
      camTargetEl = el || null;
      camExplicitNone = !el;
    }
    if (!el && shakeEl && isExplicit) cleanDomElement(shakeEl);
    cam.activeEl = null;
    cam.lastTransform = '';
    if (!getActiveCamEl()) {
      cam.domDirty = false;
      shakeDirty = false;
    }
  }

  function computeFocusPan(tx, ty, targetZoom, weight) {
    if (targetZoom <= 1 || W <= 0 || H <= 0) return [0, 0];
    var w = weight === undefined ? 0.55 : weight;
    var rawX = (W * 0.5 - tx) * (targetZoom - 1) * w;
    var rawY = (H * 0.5 - ty) * (targetZoom - 1) * w;
    var maxX = Math.max(0, (W * 0.5) * (targetZoom - 1));
    var maxY = Math.max(0, (H * 0.5) * (targetZoom - 1));
    return [clamp(rawX, -maxX, maxX), clamp(rawY, -maxY, maxY)];
  }

  function startCameraCue(cueName, opts, fromFx) {
    var name = String(cueName || '').toLowerCase();
    var o = (opts && typeof opts === 'object') ? opts : {};
    if (name === 'reset') {
      if (o.smooth === true) {
        cam.cue = null; cam.cueT = 0; cam.cueDur = 0; cam.cueStepFlags = 0; cam.cueSlowMo = false;
        slowMoScale = 1;
        wake();
      } else {
        resetCameraImmediate();
      }
      return;
    }
    var x = num(o.x, W * 0.5);
    var y = num(o.y, H * 0.5);
    var k = clamp(num(o.intensity, 1), 0.2, 1.8);
    var elem = attrOf(o.elem !== undefined ? o.elem : o.attr);
    var sign = (x < W * 0.5) ? -1 : 1;
    if (Math.abs(x - W * 0.5) < W * 0.08) sign = (idGen % 2 === 0) ? 1 : -1;
    var skipFx = !!(fromFx || o._fromFx);

    cam.cue = name;
    cam.cueT = 0;
    var spScale = normSpeedScale(o.speedScale);
    cam.cueSpeedScale = spScale;
    cam.cueX = x;
    cam.cueY = y;
    cam.cueK = k;
    cam.cueElem = elem;
    cam.cueVertical = !!o.vertical;
    cam.cueSign = sign;
    cam.cueStepFlags = skipFx ? 1 : 0; // bit0: 既存FXからの内部連携フラグ
    cam.cueSlowMo = (name === 'finish');
    cam.vignetteX = x;
    cam.vignetteY = y;
    cam.vignetteCol = (name === 'boss_descent' || name === 'boss_clash' || name === 'finish') ? GOLD : ATTR_MAIN[elem];
    cam.letterboxCol = (name === 'boss_descent' || name === 'boss_clash') ? CRIMSON : GOLD;

    var hasDur = o.duration !== undefined && isFinite(+o.duration);
    function pickDur(baseDur, minDur) {
      return Math.max(minDur, hasDur ? num(o.duration, baseDur) : baseDur * spScale);
    }

    // 各キューの既定尺と初動フィードバック
    if (name === 'summon') {
      cam.cueDur = pickDur(0.42, 0.14);
      if (!skipFx) {
        applyHitStop(45 * spScale, false);
        ring(x, y, 165 * S, 0, 0.34, 14 * S, ATTR_MAIN[elem], 0.42);
        addTrauma(0.20 * k);
      }
    } else if (name === 'attack') {
      cam.cueDur = pickDur(0.56, 0.16);
      if (!skipFx) addTrauma(0.32 * k);
    } else if (name === 'clash') {
      cam.cueDur = pickDur(0.68, 0.18);
      if (!skipFx) {
        addTrauma(0.55 * k);
        // 対向スパーク
        var spN = Math.max(10, (24 * quality) | 0);
        for (var ci = 0; ci < spN; ci++) {
          var side = (ci % 2 === 0) ? -1 : 1;
          var ang = (side < 0 ? Math.PI : 0) + rr(-0.65, 0.65);
          var spd = rr(320, 920) * S;
          spawn(ci % 3 === 0 ? STAR : STREAK, ci % 3 === 0 ? WHITE : (side < 0 ? ATTR_MAIN[elem] : ATTR_SUB[elem]),
            x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, 120 * S, 2.8, rr(10, 22) * S, rr(0.3, 0.65), rnd() * 6, rr(-6, 6));
        }
        ring(x, y, 220 * S, 0, 0.38, 16 * S, ATTR_MAIN[elem]);
      }
    } else if (name === 'critical') {
      cam.cueDur = pickDur(0.62, 0.18);
      if (!skipFx) {
        applyHitStop(85 * spScale, false);
        addTrauma(0.58 * k);
        flash(x, y, ATTR_MAIN[elem], 320 * S, 0.62, optCalm);
      }
    } else if (name === 'overdrive') {
      cam.cueDur = pickDur(OD_END, 0.35);
      if (!skipFx) {
        addTrauma(0.62 * k);
        ring(x, y, 320 * S, 0, 0.46, 22 * S, GOLD);
        ring(x, y, 480 * S, 0.05, 0.56, 20 * S, ATTR_MAIN[elem]);
        focus(x, y, GOLD, 1.2);
      }
    } else if (name === 'boss_descent') {
      cam.cueDur = pickDur(BSUM_END, 0.45);
      cam.vignetteX = W * 0.5; cam.vignetteY = H * 0.48;
      if (!skipFx) addTrauma(0.28 * k);
    } else if (name === 'boss_clash') {
      cam.cueDur = pickDur(BCLASH_END, 0.3);
      cam.vignetteX = W * 0.5; cam.vignetteY = H * 0.5;
      if (!skipFx) addTrauma(0.78 * k);
    } else if (name === 'finish') {
      cam.cueDur = pickDur(FIN_END, 0.45);
      if (!skipFx) {
        applyHitStop(110 * spScale, false);
        addTrauma(0.78 * k);
      }
    } else {
      // 未知キュー名は軽いフォーカスとして安全処理
      cam.cueDur = pickDur(0.45, 0.16);
    }
    wake();
  }

  function updateCameraRig(dt) {
    // 1. 目標値と追従レートをキューの現在時刻から決定（実時間 dt）
    var gz = 1, gx = 0, gy = 0, gr = 0, gvig = 0, glb = 0;
    var rz = 11.5, rp = 11.5, rrRate = 12.5, rv = 9.5, rl = 10.5;
    var motionScale = isCamMotionAllowed() ? optCameraScale * (optCalm ? 0.45 : 1) : 0;

    if (cam.cue) {
      cam.cueT += dt;
      var t = cam.cueT, dur = cam.cueDur || 0.5, u = dur > 0 ? t / dur : 1;
      var k = cam.cueK, sign = cam.cueSign;
      var skipFx = (cam.cueStepFlags & 1) !== 0;
      var pan;

      if (cam.cue === 'summon') {
        if (t < dur * 0.44) {
          gz = 1 + 0.05 * k; rz = 24; rp = 22;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.65);
          gx = pan[0]; gy = pan[1]; gvig = 0.18 * k; rv = 18;
        } else {
          rz = 11; rp = 11; rv = 9;
        }
      } else if (cam.cue === 'attack') {
        if (t < 0.07 * (cam.cueSpeedScale || 1)) {
          // アンティシペーション（一瞬の引き）
          gz = 1 - 0.025 * k; rz = 28; rp = 20;
          gvig = 0.14 * k; rv = 20;
        } else if (t < dur * 0.58) {
          gz = 1 + 0.09 * k; rz = 26; rp = 24; rrRate = 22;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.72);
          gx = pan[0]; gy = pan[1];
          gr = clamp(1.2 * k * sign, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.26 * k; rv = 16;
        } else {
          rz = 10; rp = 10; rrRate = 11; rv = 8.5;
        }
      } else if (cam.cue === 'clash') {
        if (t < dur * 0.52) {
          gz = 1 + 0.11 * k; rz = 22; rp = 20; rrRate = 18;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.55);
          gx = pan[0]; gy = pan[1];
          gr = clamp(0.65 * k * sign, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.42 * k; rv = 18;
        } else {
          rz = 9.5; rp = 9.5; rrRate = 10.5; rv = 8;
        }
      } else if (cam.cue === 'critical') {
        if (t < dur * 0.46) {
          gz = 1 + 0.12 * k; rz = 28; rp = 26; rrRate = 24;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.78);
          gx = pan[0]; gy = pan[1];
          gr = clamp(1.6 * k * sign, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.54 * k; rv = 24;
        } else {
          rz = 10.5; rp = 10.5; rrRate = 11.5; rv = 9;
        }
      } else if (cam.cue === 'overdrive') {
        if (t < dur * 0.16) {
          gz = 1 - 0.02 * k; rz = 16;
          gvig = 0.36 * k; glb = 0.048; rv = 14; rl = 12;
        } else if (t < dur * 0.70) {
          gz = 1 + 0.14 * k; rz = 22; rp = 18; rrRate = 18;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.45);
          gx = pan[0]; gy = pan[1];
          gr = clamp(-1.1 * k, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.52 * k; glb = 0.058; rv = 14; rl = 11;
        } else {
          rz = 9.5; rp = 9.5; rrRate = 10; rv = 8.5; rl = 9.5;
        }
      } else if (cam.cue === 'boss_descent') {
        // 2000ms尺（speedScale連動）に完全同期：黒帯は上下6.2%へスリム化
        if (u < 0.22) {
          gz = 1 - 0.06 * k; rz = 10;
          gvig = 0.58; glb = 0.062; rv = 12; rl = 12;
        } else if (u < 0.64) {
          if (!(cam.cueStepFlags & 2) && u >= 0.23) {
            cam.cueStepFlags |= 2;
            if (!skipFx) {
              applyHitStop(105 * (cam.cueSpeedScale || 1), false);
              addTrauma(0.80 * k);
              flash(W * 0.5, H * 0.5, GOLD, diag * 0.58, 0.78, optCalm);
              ring(W * 0.5, H * 0.5, 360 * S, 0, 0.52, 22 * S, GOLD);
              ring(W * 0.5, H * 0.5, 520 * S, 0.05, 0.64, 18 * S, CRIMSON);
            }
          }
          gz = 1 + 0.16 * k; rz = 20; rp = 16; rrRate = 16;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.42);
          gx = pan[0]; gy = pan[1];
          gr = clamp(0.95 * k * sign, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.56; glb = 0.062; rv = 12; rl = 11;
        } else {
          rz = 8; rp = 8.5; rrRate = 9; rv = 7.5; rl = 8.5;
        }
      } else if (cam.cue === 'boss_clash') {
        if (u < 0.27) {
          gz = 1 + 0.05 * k; rz = 14; rrRate = 14;
          gr = clamp((cam.cueVertical ? 0.85 : -1.2) * k, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.48; glb = 0.050; rv = 14; rl = 12;
        } else if (u < 0.68) {
          gz = 1 + 0.14 * k; rz = 24; rp = 20; rrRate = 20;
          var drift = (cam.cueVertical ? 14 : 18) * S * k;
          gx = cam.cueVertical ? 0 : drift * sign;
          gy = cam.cueVertical ? -drift : 0;
          gr = clamp((cam.cueVertical ? -0.9 : 1.35) * k, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.56; glb = 0.062; rv = 16; rl = 11;
        } else {
          rz = 9.5; rp = 9.5; rrRate = 10.5; rv = 8.5; rl = 9;
        }
      } else if (cam.cue === 'finish') {
        // とどめ時：黒帯は上下5.2%（5.5%以下）、暗幕ビネットはライフ視認性優先で外周寄り0.50
        if (u < 0.70) {
          gz = 1 + 0.18 * k; rz = 18; rp = 16; rrRate = 14;
          pan = computeFocusPan(cam.cueX, cam.cueY, gz, 0.72);
          gx = pan[0]; gy = pan[1];
          gr = clamp(0.85 * k * sign, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);
          gvig = 0.50; glb = 0.052; rv = 12; rl = 12;
        } else {
          rz = 8; rp = 8; rrRate = 8.5; rv = 7.5; rl = 8.5;
        }
      }

      if (cam.cueT >= dur) {
        cam.cue = null;
        cam.cueT = 0;
        cam.cueDur = 0;
        cam.cueSpeedScale = 1;
        cam.cueSlowMo = false;
      }
    }

    // アクセシビリティ（prefers-reduced-motion または cameraMotion=false）：ズーム・パン・ロールを抑制し穏やかな光彩のみ許可
    if (motionScale <= 0) {
      gz = 1; gx = 0; gy = 0; gr = 0;
      glb *= 0.45;
      gvig *= 0.65;
    } else if (motionScale < 1) {
      gz = 1 + (gz - 1) * motionScale;
      gx *= motionScale;
      gy *= motionScale;
      gr *= motionScale;
    }
    gz = clamp(gz, 0.90, 1.22);
    gr = clamp(gr, -MAX_CAM_ROLL_DEG, MAX_CAM_ROLL_DEG);

    // 2. フレームレート非依存の指数平滑（1 - exp(-rate * realDt)）
    var tz = 1 - Math.exp(-rz * dt);
    var tp = 1 - Math.exp(-rp * dt);
    var tr = 1 - Math.exp(-rrRate * dt);
    var tv = 1 - Math.exp(-rv * dt);
    var tl = 1 - Math.exp(-rl * dt);

    cam.zoom += (gz - cam.zoom) * tz;
    cam.roll += (gr - cam.roll) * tr;
    cam.x += (gx - cam.x) * tp;
    cam.y += (gy - cam.y) * tp;
    cam.vignette += (gvig - cam.vignette) * tv;
    cam.letterbox += (glb - cam.letterbox) * tl;

    // 3. ビューのクランプ（画面端の黒余白が出ない安全なパン範囲に制限）
    var rollRad = Math.abs(cam.roll) * (Math.PI / 180);
    var maxPanX = cam.zoom > 1 ? Math.max(0, (W * 0.5) * (cam.zoom - 1) - Math.sin(rollRad) * H * 0.12) : 0;
    var maxPanY = cam.zoom > 1 ? Math.max(0, (H * 0.5) * (cam.zoom - 1) - Math.sin(rollRad) * W * 0.12) : 0;
    cam.x = clamp(cam.x, -maxPanX, maxPanX);
    cam.y = clamp(cam.y, -maxPanY, maxPanY);

    // 4. トラウマ揺れ（実時間減衰・trauma^2 × 多周波正弦ノイズ、ランダム震え禁止）を平滑カメラの上に加算
    trauma = Math.max(0, trauma - SHAKE_DECAY * dt);
    var shakeX = 0, shakeY = 0, shakeRoll = 0;
    if (trauma > 0) {
      shakePhase += dt * 42;
      var rmShake = (prefersReducedMotion || !isCamMotionAllowed()) ? 0.2 : 1;
      var sk = trauma * trauma * optShake * (optCalm ? 0.25 : 1) * rmShake;
      var p = shakePhase;
      shakeX = (Math.sin(p * 1.13) * 0.55 + Math.sin(p * 2.41) * 0.30 + Math.sin(p * 3.73) * 0.15) * 26 * S * sk;
      shakeY = (Math.sin(p * 1.37 + 1.1) * 0.55 + Math.sin(p * 2.77 + 0.7) * 0.30 + Math.sin(p * 4.19) * 0.15) * 20 * S * sk;
      shakeRoll = (optCalm || prefersReducedMotion || !isCamMotionAllowed()) ? 0 :
        (Math.sin(p * 0.91 + 2.3) * 0.65 + Math.sin(p * 2.09 + 0.4) * 0.35) * MAX_ROLL_DEG * sk;
    }

    cam.outZoom = cam.zoom;
    cam.outX = cam.x + shakeX;
    cam.outY = cam.y + shakeY;
    cam.outRoll = cam.roll + shakeRoll;

    // 5. 静止スナップ＆完全クリーン復帰（微小残留でrAFやDOM transform更新がダラダラ続くのを防止）
    var settled = !cam.cue && trauma <= 0 &&
      Math.abs(cam.zoom - 1) < 0.0015 &&
      Math.abs(cam.x) < 0.18 && Math.abs(cam.y) < 0.18 &&
      Math.abs(cam.roll) < 0.02;
    if (settled) {
      cam.zoom = 1; cam.x = 0; cam.y = 0; cam.roll = 0;
      cam.outZoom = 1; cam.outX = 0; cam.outY = 0; cam.outRoll = 0;
    }
    if (!cam.cue && gvig === 0 && cam.vignette < 0.006) cam.vignette = 0;
    if (!cam.cue && glb === 0 && cam.letterbox < 0.0015) cam.letterbox = 0;

    // 6. DOM へ GPU コンポジット専用の transform のみ反映（レイアウト・ペイント再計算ゼロ）
    var targetEl = getActiveCamEl();
    if (cam.activeEl && cam.activeEl !== targetEl) {
      cleanDomElement(cam.activeEl);
      cam.activeEl = null;
      cam.lastTransform = '';
    }
    if (targetEl) {
      if (settled) {
        if (cam.domDirty || shakeDirty) {
          cleanDomElement(targetEl);
          cam.domDirty = false;
          cam.lastTransform = '';
          shakeDirty = false;
        }
        cam.activeEl = null;
      } else {
        var tf = 'translate3d(' + cam.outX.toFixed(2) + 'px,' + cam.outY.toFixed(2) + 'px,0) scale(' +
          cam.outZoom.toFixed(4) + ') rotate(' + cam.outRoll.toFixed(3) + 'deg)';
        if (!cam.domDirty && targetEl.classList && typeof targetEl.classList.add === 'function') {
          targetEl.classList.add('is-cam-active');
        }
        if (tf !== cam.lastTransform) {
          targetEl.style.transform = tf;
          cam.lastTransform = tf;
        }
        cam.activeEl = targetEl;
        cam.domDirty = true;
        shakeDirty = trauma > 0;
      }
    } else {
      cam.domDirty = false;
      shakeDirty = false;
    }

    syncWorldMatrix();
  }

  // ---------------------------------------------------------------- 1コマ
  function anyOn(list) { for (var i = 0; i < list.length; i++) if (list[i].on) return true; return false; }
  function advance(list, dt, end) {
    for (var i = 0; i < list.length; i++) if (list[i].on) { list[i].t += dt; if (list[i].t >= end) list[i].on = false; }
  }
  function isCameraBusy() {
    return !!cam.cue || cam.domDirty || cam.vignette > 0.006 || cam.letterbox > 0.0015 ||
      Math.abs(cam.zoom - 1) >= 0.0015 || Math.abs(cam.x) >= 0.18 || Math.abs(cam.y) >= 0.18 || Math.abs(cam.roll) >= 0.02;
  }
  function hasCanvasVisuals() {
    return pn > 0 || dim > 0.004 || flashA > 0 || tintA > 0.004 || focusT < focusDur ||
      cam.vignette > 0.004 || cam.letterbox > 0.001 || ambA > 0.004 || finishFx.on ||
      cut.on || pack.on || lrFx.on || upgFx.on || tenFx.on || bossSummon.on || bossClash.on || overdrive.on || bossGet.on ||
      anyOn(beams) || anyOn(impacts) || anyOn(rings) || anyOn(popups) || anyOn(relics) || anyOn(slashes);
  }
  function hasActiveFx() {
    return pn > 0 || trauma > 0 || shakeDirty || flashA > 0 || tintA > 0.004 || focusT < focusDur || dim > 0.004 || hitStop > 0 ||
      slowMoScale < 0.999 || isCameraBusy() || finishFx.on ||
      cut.on || pack.on || lrFx.on || upgFx.on || tenFx.on || bossSummon.on || bossClash.on || overdrive.on || bossGet.on ||
      anyOn(beams) || anyOn(impacts) || anyOn(rings) || anyOn(popups) || anyOn(relics) || anyOn(slashes);
  }
  function busy() {
    return hasActiveFx() || ambOn || ambA > 0.004;
  }
  function isAmbientOnly() {
    return !hasActiveFx() && (ambOn || ambA > 0.004);
  }

  function computeSlowMoScale() {
    var t = -1;
    if (finishFx.on) t = finishFx.t;
    else if (cam.cue === 'finish' && cam.cueSlowMo) t = cam.cueT / (cam.cueSpeedScale || 1);
    if (t < FIN_SLOW_START || t >= FIN_SLOW_END) return 1;
    var u = c01((t - FIN_SLOW_START) / (FIN_SLOW_END - FIN_SLOW_START));
    // 滑らかなイーズ復帰（0.18x → 1.0x）
    var ease = u * u * (3 - 2 * u);
    return FIN_SLOW_MIN + (1 - FIN_SLOW_MIN) * ease;
  }

  function step(dt) {
    var i, o;
    // 単一タイムスケール統合：ヒットストップ(0.04x)とスローモーション(0.18x〜1.0x)の遅い方を採用
    slowMoScale = computeSlowMoScale();
    var sim = dt * slowMoScale;
    if (hitStopUntil > realT) {
      var remain = hitStopUntil - realT;
      var h = Math.min(remain, dt);
      var stopScale = Math.min(HIT_SCALE, slowMoScale);
      sim = h * stopScale + (dt - h) * slowMoScale;
    }
    realT += dt;
    if (hitStopUntil > 0 && realT >= hitStopUntil) hitStopUntil = 0;
    hitStop = hitStopUntil > realT ? hitStopUntil - realT : 0;
    simT += sim;

    // 実時間進行（ヒットストップ・スローモーション中もカメラ・揺れ・UI演出は滑らかに進行）
    updateCut(dt);
    updateLrBlackout(dt);
    updateBossSummon(dt);
    updateBossClash(dt);
    updateOverdrive(dt);
    updateBossGet(dt);
    updateFinish(dt);
    updateSlashes(dt);
    advance(relics, dt, RELIC_END);
    updateCameraRig(dt);
    focusT += dt;
    if (flashA > 0) { flashA -= dt * 5; if (flashA < 0) flashA = 0; }
    if (tintA > 0) { tintA -= dt * (0.25 / 0.22); if (tintA < 0) tintA = 0; }
    ambA += ((ambOn ? 1 : 0) - ambA) * (1 - Math.exp(-3 * dt));

    // シミュレーション時間進行（ヒットストップ・スローモーションが効く物理・衝撃波・粒子）
    updatePack(sim);
    updateUpgrade(sim);
    updateTenPull(sim);
    updateBeams(sim);
    updateParticles(sim);
    advance(impacts, sim, IMPACT_END);
    for (i = 0; i < rings.length; i++) { o = rings[i]; if (o.on) { o.t += sim; if (o.t >= o.dur) o.on = false; } }
    for (i = 0; i < popups.length; i++) { o = popups[i]; if (o.on) { o.t += sim; if (o.t >= (o.big ? 1.28 : 1.02)) o.on = false; } }

    // 背景ディム（光を引き立てる）
    var want = 0;
    if (anyOn(impacts)) want = 0.3;
    if (anyOn(beams)) want = 0.42;
    if (pack.on) want = pack.tier < 2 ? (pack.t < 0.9 ? 0.45 : 0) : pack.t < PK_BREAK ? 0.82 : pack.t < 2.6 ? 0.6 : 0;
    if (upgFx.on) want = Math.max(want, upgFx.t < UPG_BURST ? 0.78 : upgFx.t < 1.65 ? 0.52 : 0);
    if (tenFx.on) want = Math.max(want, tenFx.t < TEN_BURST ? 0.7 : tenFx.t < 1.45 ? 0.4 : 0);
    if (cut.on && cut.t < CUT_CLOSE) want = Math.max(want, 0.8);
    if (overdrive.on && overdrive.t < 1.18) want = Math.max(want, 0.72);
    if (finishFx.on && finishFx.t < FIN_SLOW_END) want = Math.max(want, 0.22);
    dim += (want - dim) * (1 - Math.exp(-(want > dim ? 16 : 6) * dt));
    if (want === 0 && dim < 0.004) dim = 0;

    draw();
  }

  function draw() {
    worldPass = false;
    if (!hasCanvasVisuals()) {
      if (canvasDirty) {
        base(); over(); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
        canvasDirty = false;
      }
      return;
    }
    canvasDirty = true;
    base(); over(); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    var hasFullCurtain = bossSummon.on || lrFx.on || bossGet.on;
    var dimMin = quality <= Q_MID ? 0.03 : 0.008;
    if (dim > dimMin && !hasFullCurtain) {
      ctx.globalAlpha = dim; ctx.fillStyle = '#060918'; ctx.fillRect(0, 0, W, H);
    }
    add(); drawAmbient();
    drawPack(); drawUpgrade(); drawTenPull();

    // ワールド空間1：ビーム・属性着弾（ステージDOMとカメラ連動・稼働時のみ切替）
    if (anyOn(impacts) || anyOn(beams)) {
      beginWorldPass();
      drawImpacts(); drawBeams();
      endWorldPass();
    }

    // シネマティック環境レイヤー：光影ビネット＆レターボックス（必ずボス顔演出・カットイン文字・ダメージ数字より先に描画）
    drawCinematicVignette();
    drawLetterbox();

    // スクリーン空間：全画面シネマティック幕・ボス顔演出
    drawBossGetBackdrop();
    drawLrBlackoutBackdrop();
    drawBossSummonBackdrop();
    drawBossClashBackdrop();
    drawOverdriveBackdrop();
    drawFinishBackdrop();

    // ワールド空間2：粒子・衝撃波・斬撃（暗転幕の上に煌めき、カメラ連動・稼働時のみ切替）
    if (pn > 0 || anyOn(rings) || anyOn(slashes)) {
      beginWorldPass();
      if (pn > 0) { over(); drawParticles(0); add(); drawParticles(1); }
      else { add(); }
      drawRings(); drawSlashes();
      endWorldPass();
    }

    // スクリーン空間：集中線・フラッシュ・穏やか枠ティント
    add(); drawFocus();
    if (flashA > 0.01) {
      var flA = finishFx.on ? Math.min(flashA, 0.42) : flashA;
      var flR = finishFx.on ? Math.min(flashR, finishSafeRadius(flashY)) : flashR;
      glow(flashC, flashX, flashY, flR, flA);
      if (quality > Q_LOW) {
        glow(WHITE, flashX, flashY, flR * 0.42, finishFx.on ? flA * 0.52 : flA);
      }
      if (quality > Q_MID && !finishFx.on) {
        flare(flashC, flashX, flashY, flR * 0.9, 0.35, flA);
      }
    }
    drawCalmTint();

    // 最前面UI文字・カットイン文字・ダメージ数字レイヤー（黒帯・ビネットに隠れず100%鮮明表示）
    drawBossSummonOverlay();
    drawBossClashOverlay();
    drawOverdriveOverlay();
    drawBossGetOverlay();
    drawLrBlackoutOverlay();
    drawCut(); drawPackTitle(); drawUpgradeTitle(); drawRelics();
    drawFinishOverlay();
    drawSlashTexts();
    over(); drawPopups();
    ctx.globalAlpha = 1; over(); base();
  }

  function frame(now) {
    raf = 0;
    if (!running || hidden) return;
    // 静止画面（常駐きらめきのみ稼働）は30fps相当へ低負荷間引き
    var ambOnly = isAmbientOnly();
    if (ambOnly && lastDrawNow >= 0 && (now - lastDrawNow) < AMBIENT_STEP_MS) {
      raf = requestAnimationFrame(frame);
      return;
    }
    var raw = last < 0 ? 0 : (now - last) / 1000;
    last = now;
    lastDrawNow = now;
    var dt = clamp(raw, 0, MAX_DT);

    // 実動演出中に遅延(24ms超)が続いたら最初の2〜3遅延フレームで素早く3段階へ自動軽量化
    // （DPR 1.5→1.0→0.75 / quality 1.0→0.6→0.35）
    if (!ambOnly && raw > 0 && raw < 0.5 && quality > Q_LOW) {
      if (raw > 0.024) {
        slowFrames += raw > 0.055 ? 2 : 1;
        slowTime += Math.min(raw, 0.12);
      } else {
        slowFrames = 0;
        slowTime = Math.max(0, slowTime - raw * 1.5);
      }
      if (quality > Q_MID && (slowFrames >= 2 || slowTime > 0.07)) {
        var nextMidDpr = Math.min(global.devicePixelRatio || 1, LOW_DPR);
        // 元々 DPR<=1.0 で解像度が変わらない低速環境の大遅延時は、1回のリサイズで即第3段階へ降格
        quality = (nextMidDpr === D && raw > 0.048) ? Q_LOW : Q_MID;
        slowFrames = 0;
        slowTime = 0;
        trimParticles();
        resize(true, true);
      } else if (quality <= Q_MID && quality > Q_LOW && (slowFrames >= 2 || slowTime > 0.07)) {
        quality = Q_LOW;
        slowFrames = 0;
        slowTime = 0;
        trimParticles();
        resize(true, true);
      }
    }

    // 不死身ガード：万一例外が起きても rAF ループが絶対に死なない
    try {
      step(dt);
    } catch (err) {
      errorCount++;
      if (global.console && typeof global.console.error === 'function') {
        global.console.error('[GameVFX] draw/step error recovered:', err);
      }
    }

    if (running && !hidden && busy()) {
      raf = requestAnimationFrame(frame);
    } else if (!hidden) {
      running = false; last = -1; lastDrawNow = -1;
      if (canvasDirty) {
        try { base(); ctx.clearRect(0, 0, W, H); canvasDirty = false; } catch (e) {}
      }
    }
  }

  function wake() {
    if (!ctx || hidden || running) return;
    running = true; last = -1; lastDrawNow = -1; slowTime = 0; slowFrames = 0;
    raf = requestAnimationFrame(frame);
  }

  function onVisibility() {
    var doc = global.document;
    hidden = !!(doc && doc.hidden);
    if (hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      last = -1; lastDrawNow = -1;
    } else if (ctx && (running || busy())) {
      running = true; last = -1; lastDrawNow = -1;
      if (!raf) raf = requestAnimationFrame(frame);
    }
  }

  // ---------------------------------------------------------------- 大きさの追従
  function resize(force, skipDraw) {
    if (!canvas) return;
    var w = canvas.clientWidth || global.innerWidth || 1, h = canvas.clientHeight || global.innerHeight || 1;
    var maxDpr = quality <= Q_LOW ? MIN_DPR : quality < Q_HIGH ? LOW_DPR : MAX_DPR;
    var d = Math.min(global.devicePixelRatio || 1, maxDpr);
    var cw = Math.max(1, Math.round(w * d)), ch = Math.max(1, Math.round(h * d));
    W = w; H = h; D = d; S = clamp(Math.min(w, h) / 860, 0.5, 1.5); diag = Math.sqrt(w * w + h * h);
    tintCache.w = 0;
    bossArtShadeCache.w = 0;
    if (force === true || canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw; canvas.height = ch;
      invalidateGradientCaches();
      if (running && !skipDraw) { try { draw(); } catch (e) {} }
    }
  }
  function onResize() { resize(false); }
  function onRestored() { invalidateGradientCaches(); bakeAll(); }

  function warmUp() {
    var el = shakeEl, cel = camTargetEl, keep = rs, i, c = mk(1, 1).getContext('2d');
    var allAttrs = ['fire', 'water', 'thunder', 'wind', 'light', 'dark'];
    shakeEl = null; camTargetEl = null;
    for (i = 0; i < allAttrs.length; i++) {
      api.playAttributeBeam(allAttrs[i], W * 0.2, H * 0.5, W * 0.8, H * 0.5);
      api.playClash(W * 0.5, H * 0.5, allAttrs[i], 2);
    }
    api.playDamagePopup(W * 0.5, H * 0.5, '0123456789', '', true);
    api.playCutInBurst('ちょうかくせい!!', 'クロス ごうたい', 'cross');
    hitStop = 0; hitStopUntil = 0;
    for (i = 0; i < 16; i++) {
      step(MAX_DT);
      if (i === 15 && c && c.drawImage) {
        c.drawImage(canvas, 0, 0, 1, 1);
      }
    }
    api.clear(); flashLast = -9; rs = keep; shakeEl = el; camTargetEl = cel;
  }

  // ---------------------------------------------------------------- 色の解決
  var probe = null;
  function toHex(css) {
    var s = String(css || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    try {
      if (!probe) probe = mk(1, 1).getContext('2d', { willReadFrequently: true });
      probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#ffffff'; probe.fillStyle = s; probe.fillRect(0, 0, 1, 1);
      var d = probe.getImageData(0, 0, 1, 1).data;
      return '#' + ((1 << 24) + (d[0] << 16) + (d[1] << 8) + d[2]).toString(16).slice(1);
    } catch (e) {
      return COLORS[GOLD];
    }
  }
  function nearest(hex) {
    var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16), best = 0, bd = 1e9;
    if (!isFinite(r)) return GOLD;
    for (var i = 0; i < COLORS.length; i++) {
      var q = COLORS[i], dr = parseInt(q.substr(1, 2), 16) - r, dg = parseInt(q.substr(3, 2), 16) - g, db = parseInt(q.substr(5, 2), 16) - b;
      var d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function attrOrColor(v, fallback) {
    if (!v) return COLORS[fallback];
    var a = ATTRS[String(v).toLowerCase()];
    return a === undefined ? toHex(String(v)) : COLORS[ATTR_MAIN[a]];
  }
  function metaFromColor(colorStr) {
    var key = String(colorStr || '').toLowerCase();
    if (key === 'boss') return RARITY_META.BOSS;
    if (key === 'lr' || key === 'legend') return RARITY_META.LR;
    if (key === 'rainbow' || key === 'ur') return RARITY_META.UR;
    if (key === 'gold' || key === 'ssr') return RARITY_META.SSR;
    if (key === 'purple' || key === 'violet' || key === 'sr') return RARITY_META.SR;
    if (key === 'blue' || key === 'cyan' || key === 'r') return RARITY_META.R;
    var idx = nearest(toHex(colorStr));
    if (idx === CRIMSON) return { rank: 5, main: CRIMSON, sub: GOLD, rainbow: true, isBoss: false, label: 'LEGEND RARE!!' };
    if (idx === GOLD || idx === YELLOW || idx === ORANGE) return { rank: 3, main: GOLD, sub: ORANGE, rainbow: false, isBoss: false, label: 'DOUBLE SUPER RARE!!' };
    if (idx === MAGENTA) return { rank: 4, main: MAGENTA, sub: CYAN, rainbow: true, isBoss: false, label: 'ULTRA RARE!!' };
    if (idx === VIOLET || idx === VOID) return { rank: 2, main: VIOLET, sub: MAGENTA, rainbow: false, isBoss: false, label: 'SUPER RARE!!' };
    return { rank: 1, main: idx, sub: CYAN, rainbow: false, isBoss: false, label: 'RARE!!' };
  }

  // ---------------------------------------------------------------- 公開API
  var api = {
    TIMING: {
      beamHit: BEAM_HIT * 1000, beamEnd: BEAM_END * 1000,
      cutInLand: CUT_LAND * 1000, cutInEnd: CUT_END * 1000,
      packBolt: PK_BOLT * 1000, packBreak: PK_BREAK * 1000 + 125, packTitle: PK_TITLE * 1000 + 125,
      packEnd: PK_END * 1000 + 125, packEndNormal: PK_LOW_END * 1000,
      lrCrack: LR_CRACK * 1000, lrBurst: LR_BURST * 1000, lrCard: LR_CARD * 1000, lrEnd: LR_END * 1000,
      upgradeCharge: UPG_CHARGE * 1000, upgradeBolt: UPG_BOLT * 1000, upgradeBurst: UPG_BURST * 1000, upgradeEnd: UPG_END * 1000,
      tenPullCharge: TEN_CHARGE * 1000, tenPullBurst: TEN_BURST * 1000, tenPullEnd: TEN_END * 1000,
      relicEnd: RELIC_END * 1000,
      slashHit: SLASH_HIT * 1000, slashEnd: SLASH_END * 1000,
      bossSummonCut: BSUM_CUT * 1000, bossSummonHit: BSUM_HIT * 1000, bossSummonLand: BSUM_LAND * 1000, bossSummonEnd: BSUM_END * 1000,
      bossClashBolt: BCLASH_BOLT * 1000, bossClashBurst: BCLASH_BURST * 1000, bossClashEnd: BCLASH_END * 1000,
      overdriveBand: OD_BAND * 1000, overdriveHit: OD_HIT * 1000, overdriveEnd: OD_END * 1000,
      bossGetBurst: BGET_BURST * 1000, bossGetTitle: BGET_TITLE * 1000, bossGetEnd: BGET_END * 1000,
      finishSlowStart: FIN_SLOW_START * 1000, finishSlowEnd: FIN_SLOW_END * 1000, finishEnd: FIN_END * 1000
    },

    init: function (canvasElement, shakeTargetElement) {
      if (!canvasElement || !canvasElement.getContext) return false;
      var doc = global.document;
      if (canvas) {
        api.clear();
        if (observer) { observer.disconnect(); observer = null; }
        if (global.removeEventListener) global.removeEventListener('resize', onResize);
        if (canvas.removeEventListener) canvas.removeEventListener('contextrestored', onRestored);
        if (doc && doc.removeEventListener) doc.removeEventListener('visibilitychange', onVisibility);
        if (reduceMql && reduceMqlHandler) {
          try {
            if (typeof reduceMql.removeEventListener === 'function') reduceMql.removeEventListener('change', reduceMqlHandler);
            else if (typeof reduceMql.removeListener === 'function') reduceMql.removeListener(reduceMqlHandler);
          } catch (e) {}
          reduceMql = null; reduceMqlHandler = null;
        }
      }
      if (shakeEl && shakeEl !== shakeTargetElement) cleanDomElement(shakeEl);
      canvas = canvasElement; shakeEl = shakeTargetElement || null;
      if (!camTargetEl) camExplicitNone = false;
      ctx = canvas.getContext('2d');
      invalidateGradientCaches();
      if (canvas.style) canvas.style.pointerEvents = 'none';
      var before = canvas.clientWidth; canvas.width += 16;
      if ((!before || canvas.clientWidth !== before) && canvas.style) {
        canvas.style.position = 'fixed'; canvas.style.left = '0'; canvas.style.top = '0';
        canvas.style.width = '100%'; canvas.style.height = '100%';
        if (!canvas.style.zIndex) canvas.style.zIndex = '50';
      }
      if (global.matchMedia) {
        try {
          reduceMql = global.matchMedia('(prefers-reduced-motion: reduce)');
          prefersReducedMotion = !!(reduceMql && reduceMql.matches);
          if (prefersReducedMotion) { optShake = Math.min(optShake, 0.35); optCalm = true; }
          reduceMqlHandler = function (ev) {
            prefersReducedMotion = !!(ev ? ev.matches : (reduceMql && reduceMql.matches));
            if (prefersReducedMotion) {
              optCalm = true;
              if (!isCamMotionAllowed()) resetCameraDom();
            }
          };
          if (reduceMql && typeof reduceMql.addEventListener === 'function') reduceMql.addEventListener('change', reduceMqlHandler);
          else if (reduceMql && typeof reduceMql.addListener === 'function') reduceMql.addListener(reduceMqlHandler);
        } catch (e) {
          prefersReducedMotion = false;
        }
      }
      hidden = !!(doc && doc.hidden);
      if (!atlas) bakeAll();
      resize(true); warmUp();
      if (global.addEventListener) global.addEventListener('resize', onResize);
      if (canvas.addEventListener) canvas.addEventListener('contextrestored', onRestored);
      if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', onVisibility);
      if (global.ResizeObserver) { observer = new ResizeObserver(onResize); observer.observe(canvas); }
      return true;
    },

    // v3.1 シネマティック・カメラ＆ゲームフィール API
    setCameraTarget: function (el) {
      setCameraTargetInternal(el || null, true);
      return !!getActiveCamEl();
    },

    cameraCue: function (cueName, opts) {
      if (!ctx) return;
      startCameraCue(cueName, opts, false);
    },

    // 進行中のボス降臨演出・黒帯・暗幕・カメラを即座に終了・クリア
    stopBossDescent: function () {
      bossSummon.on = false;
      bossSummon.t = 0;
      bossSummon.acc = 0;
      bossSummon.speedScale = 1;
      bossSummon.img = null;
      bossSummon.imgSrc = '';
      bossSummon.hasArtFrame = false;
      cam.letterbox = 0;
      cam.vignette = 0;
      hitStop = 0;
      hitStopUntil = 0;
      flashA = 0;
      tintA = 0;
      focusT = focusDur;
      dim = 0;
      if (cam.cue === 'boss_descent' || !cam.cue) {
        resetCameraImmediate();
      } else {
        syncWorldMatrix();
      }
      if (ctx) {
        if (busy()) {
          try { draw(); } catch (e) {}
        } else {
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          running = false; last = -1; lastDrawNow = -1;
          worldPass = false; base(); ctx.clearRect(0, 0, W, H); canvasDirty = false;
        }
      }
    },

    // 進行中の降臨/必殺/クラッシュ/フィニッシュ等のシネマティック演出と黒帯・暗幕・粒子・カメラを即座に終了・クリア
    stopCinematic: function () {
      var i;
      bossSummon.on = false; bossSummon.t = 0; bossSummon.acc = 0; bossSummon.speedScale = 1;
      bossSummon.img = null; bossSummon.imgSrc = ''; bossSummon.hasArtFrame = false;
      bossClash.on = false; bossClash.t = 0; bossClash.speedScale = 1;
      overdrive.on = false; overdrive.t = 0; overdrive.speedScale = 1;
      finishFx.on = false; finishFx.t = 0; finishFx.speedScale = 1; finishFx.slowDone = false;
      cut.on = false; cut.t = 0; cut.speedScale = 1;
      lrFx.on = false; lrFx.t = 0;
      bossGet.on = false; bossGet.t = 0; bossGet.speedScale = 1;
      pn = 0;
      for (i = 0; i < rings.length; i++) rings[i].on = false;
      for (i = 0; i < slashes.length; i++) slashes[i].on = false;
      hitStop = 0; hitStopUntil = 0; slowMoScale = 1;
      dim = 0; flashA = 0; tintA = 0; focusT = focusDur;
      resetCameraImmediate();
      if (ctx) {
        if (busy()) {
          try { draw(); } catch (e) {}
        } else {
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          running = false; last = -1; lastDrawNow = -1;
          worldPass = false; base(); ctx.clearRect(0, 0, W, H); canvasDirty = false;
        }
      }
    },

    playFinishCinematic: function (opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var safePos = clampFinishCenter(o.x, o.y);
      var cx = safePos[0], cy = safePos[1];
      var maxR = finishSafeRadius(cy);
      var a = attrOf(o.elem !== undefined ? o.elem : o.attr);
      var isBoss = !!o.isBoss;
      var calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      var spScale = normSpeedScale(o.speedScale);
      var col = isBoss ? GOLD : ATTR_MAIN[a];
      var sub = isBoss ? CRIMSON : ATTR_SUB[a];

      finishFx.on = true; finishFx.t = 0; finishFx.speedScale = spScale; finishFx.id = idGen++;
      finishFx.x = cx; finishFx.y = cy; finishFx.attr = a;
      finishFx.isBoss = isBoss; finishFx.calm = calm; finishFx.slowDone = false;

      if (!finishFx.textSp) finishFx.textSp = new TextSprite();
      var txt = o.winnerText !== undefined && o.winnerText !== null ? String(o.winnerText).trim() : '';
      if (txt.length > 0) {
        bakeText(finishFx.textSp, txt, Math.min(H * 0.145, W * 0.125), W * 0.88,
          isBoss ? '#fff8c4' : '#fff6b0', isBoss ? '#ff2a55' : COLORS[col], isBoss ? '#240214' : '#180c3c', '#ffffff');
      } else {
        finishFx.textSp.n = 0;
      }

      // 0.0〜0.28s: ヒットストップ＋1.18xズーム＋スリムレターボックス＋上下HP保護付きフラッシュ
      applyHitStop(110 * spScale, false);
      addTrauma(isBoss ? 0.92 : 0.78);
      flash(cx, cy, col, Math.min(diag * 0.40, maxR), 0.42, calm);
      focus(cx, cy, col, 1.15);
      ring(cx, cy, Math.min(240 * S, maxR * 0.78), 0, 0.48, 22 * S, WHITE);
      ring(cx, cy, Math.min(340 * S, maxR * 0.94), 0.04, 0.62, 20 * S, col);
      if (quality > Q_LOW) ring(cx, cy, Math.min(420 * S, maxR), 0.09, 0.76, 16 * S, sub);
      startCameraCue('finish', { x: cx, y: cy, elem: o.elem !== undefined ? o.elem : o.attr, intensity: isBoss ? 1.15 : 1.0, duration: FIN_END * spScale, speedScale: spScale }, true);
      tryVibrate(isBoss ? [35, 40, 80] : [28, 30, 55]);
      wake();
    },

    getCameraState: function () {
      return {
        zoom: cam.outZoom,
        x: cam.outX,
        y: cam.outY,
        roll: cam.outRoll,
        trauma: trauma,
        letterbox: cam.letterbox,
        enabled: isCamMotionAllowed(),
        hasTarget: !!getActiveCamEl()
      };
    },

    // 統一ゲームフィール階層（Tier 1〜4）
    feedback: function (tier, x, y, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var lv = clamp(Math.round(num(tier, 2)), 1, 4);
      var cx = num(x, W / 2), cy = num(y, H / 2);
      var a = attrOf(o.elem !== undefined ? o.elem : o.attr);
      var col = o.color ? nearest(attrOrColor(o.color, ATTR_MAIN[a])) : ATTR_MAIN[a];
      var sub = ATTR_SUB[a];
      var calm = o.calm !== undefined ? !!o.calm : optCalm;

      // Tier 1..4 基準パラメータ（2.1章マトリクス準拠）
      var defTrauma   = [0, 0.10, 0.32, 0.68, 0.95][lv];
      var defStop     = [0,    0,   45,   70,   90][lv];
      var defFlashA   = [0,    0, 0.45, 0.70, 0.85][lv];
      var defFlashR   = [0,    0,  220,  360,  520][lv];
      var defParts    = [0,    6,   32,  110,  180][lv];
      var defPartsLow = [0,    4,   16,   60,  100][lv];
      var defVibe     = [0,    8,   18,   32, [30, 40, 70]][lv];

      var tr = o.trauma !== undefined ? Math.max(0, num(o.trauma, defTrauma)) : defTrauma;
      var stopMs = o.hitStop !== undefined ? num(o.hitStop, defStop) : defStop;
      var allowLong = !!o.allowLongStop;
      var pCount = o.particles !== undefined ? num(o.particles, defParts) : (quality < 1 ? defPartsLow : defParts);
      var flA = o.flash !== undefined ? num(o.flash, defFlashA) : defFlashA;

      if (tr > 0) addTrauma(tr);
      if (stopMs > 0) applyHitStop(stopMs, allowLong);
      if (flA > 0) flash(cx, cy, col, defFlashR * S, flA, calm);

      // 衝撃波リング
      if (o.rings !== false) {
        if (lv === 1) {
          ring(cx, cy, 80 * S, 0, 0.28, 10 * S, col);
        } else if (lv === 2) {
          ring(cx, cy, 180 * S, 0, 0.36, 16 * S, WHITE);
          ring(cx, cy, 260 * S, 0.04, 0.44, 14 * S, col);
        } else if (lv === 3) {
          ring(cx, cy, 260 * S, 0, 0.40, 20 * S, WHITE);
          ring(cx, cy, 380 * S, 0.045, 0.52, 22 * S, col);
          ring(cx, cy, 500 * S, 0.09, 0.62, 16 * S, sub);
          focus(cx, cy, col, 1.05);
        } else {
          ring(cx, cy, 280 * S, 0, 0.44, 24 * S, WHITE);
          ring(cx, cy, 400 * S, 0.04, 0.55, 26 * S, col);
          ring(cx, cy, 540 * S, 0.085, 0.66, 20 * S, sub);
          ring(cx, cy, 680 * S, 0.13, 0.78, 18 * S, col, 0.42);
          focus(cx, cy, col, 1.3);
        }
      }

      if (pCount > 0) {
        if (lv === 1) {
          for (var i = 0; i < pCount; i++) {
            var ang = rnd() * TAU, v = rr(100, 320) * S;
            spawn(i % 2 ? STAR : GLOW, i % 3 === 0 ? WHITE : col, cx, cy, Math.cos(ang) * v, Math.sin(ang) * v, 60 * S, 3.0, rr(8, 16) * S, rr(0.25, 0.5), rnd() * 6, rr(-4, 4));
          }
        } else {
          burst(a, cx, cy, 0.55 + lv * 0.18, pCount);
        }
      }

      if (o.vibrate !== false) tryVibrate(o.vibrate || defVibe);
      wake();
    },

    triggerShake: function (v) { if (ctx) { addTrauma(Math.max(0, num(v, 0.5))); wake(); } },

    triggerHitStop: function (ms, opts) {
      if (!ctx) return;
      var allowLong = !!(opts && (opts.allowLong || opts.allowLongStop || opts.packBolt));
      applyHitStop(num(ms, 90), allowLong);
      wake();
    },

    playAttributeBeam: function (attr, fromX, fromY, toX, toY) {
      if (!ctx) return;
      var b = take(beams);
      b.attr = attrOf(attr); b.x0 = num(fromX, W * 0.2); b.y0 = num(fromY, H / 2); b.x1 = num(toX, W * 0.8); b.y1 = num(toY, H / 2);
      var dx = b.x1 - b.x0, dy = b.y1 - b.y0;
      b.ang = Math.atan2(dy, dx); b.len = Math.max(1, Math.sqrt(dx * dx + dy * dy)); b.acc = 0; b.id = idGen++;
      wake();
    },

    playBeam: function (attr, fromX, fromY, toX, toY) {
      return api.playAttributeBeam(attr, fromX, fromY, toX, toY);
    },

    playClash: function (x, y, attr, intensity) {
      if (!ctx) return;
      x = num(x, W / 2); y = num(y, H / 2);
      var k = clamp(num(intensity, 1), 0.3, 3), a = attrOf(attr), m = ATTR_MAIN[a], s = ATTR_SUB[a], z = (0.75 + 0.25 * k) * S;
      idGen++;
      flash(x, y, m, 330 * z * 1.3, Math.min(0.85, 0.6 + 0.12 * k)); focus(x, y, m, 0.8 + 0.25 * k);
      ring(x, y, 260 * z, 0, 0.42, 24 * z, WHITE); ring(x, y, 360 * z, 0.055, 0.55, 28 * z, m); ring(x, y, 460 * z, 0.11, 0.7, 18 * z, s);
      if (k >= 2) { ring(x, y, 600 * z, 0.03, 0.6, 14 * z, WHITE, 0.32); ring(x, y, 660 * z, 0.16, 0.85, 20 * z, m); }
      spawnImpact(a, x, y, 0.75 + 0.25 * k);
      burst(a, x, y, 0.8 + 0.2 * k, 110 + 70 * k);
      addTrauma(clamp(0.24 + 0.25 * k, 0, 1));
      applyHitStop(45 + 22 * k, false);
      if (k >= 1.8 && !finishFx.on && !bossSummon.on && !bossClash.on && !overdrive.on) {
        startCameraCue('clash', { x: x, y: y, elem: attr, intensity: clamp(0.55 + 0.18 * k, 0.6, 1.1) }, true);
      }
      wake();
    },

    playDamagePopup: function (x, y, text, color, isBig) {
      if (!ctx) return;
      var p = take(popups), size = (isBig ? 112 : 80) * S, c = attrOrColor(color, isBig ? GOLD : WHITE);
      if (!p.sp) p.sp = new TextSprite();
      bakeText(p.sp, text === undefined || text === null ? '' : text, size, W * 0.9, isBig ? '#fff6b0' : '#ffffff', c, isBig ? '#a30d2b' : '#101a4a', isBig ? '#ffffff' : null);
      var half = p.sp.total / 2 + size * 0.2;
      p.big = !!isBig; p.vx = rr(-64, 64) * S;
      p.x = half * 2 > W ? W / 2 : clamp(num(x, W / 2), half + 50 * S, W - half - 50 * S);
      p.y = clamp(num(y, H / 2), size * 0.7 + 70 * S, H - size * 0.6);
      var starCount = isBig ? (optCalm ? 8 : 16) : (optCalm ? 3 : 6);
      var colIdx = nearest(c);
      for (var i = 0; i < starCount; i++) {
        var a = i / starCount * TAU + rr(-0.18, 0.18);
        var v = rr(isBig ? 420 : 220, isBig ? 860 : 460) * S;
        spawn(STAR, i % 2 ? colIdx : WHITE, p.x, p.y, Math.cos(a) * v, Math.sin(a) * v - (isBig ? 110 : 60) * S, 240 * S, 3,
          rr(isBig ? 20 : 12, isBig ? 42 : 24) * S, rr(isBig ? 0.55 : 0.35, isBig ? 1.0 : 0.68), rnd() * 6, rr(-5, 5));
      }
      wake();
    },

    playCutInBurst: function (label, subLabel, colorTheme, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : (colorTheme && typeof colorTheme === 'object' ? colorTheme : {});
      var th = colorTheme, key = typeof th === 'string' ? th.toLowerCase() : '', a = ATTRS[key], main, acc;
      if (th && typeof th === 'object') { main = attrOrColor(th.main || th.primary, GOLD); acc = attrOrColor(th.accent || th.secondary, MAGENTA); }
      else if (key === 'cross' || key === 'fusion' || key === 'rainbow') { main = COLORS[MAGENTA]; acc = COLORS[GOLD]; }
      else if (key === 'lr' || key === 'legend' || key === 'boss') { main = COLORS[GOLD]; acc = COLORS[CRIMSON]; }
      else if (a !== undefined) { main = COLORS[ATTR_MAIN[a]]; acc = COLORS[ATTR_SUB[a]]; }
      else { main = attrOrColor(th, GOLD); acc = main; }
      cut.on = true; cut.t = 0; cut.speedScale = normSpeedScale(o.speedScale); cut.id = idGen++; cut.main = main; cut.accent = acc; cut.c = nearest(main); cut.c2 = nearest(acc);
      var hh = H * 0.2; cut.grad = ctx.createLinearGradient(0, -hh, 0, hh);
      if (a === DARK || key === 'boss') {
        cut.grad.addColorStop(0, acc); cut.grad.addColorStop(0.28, '#1a042e'); cut.grad.addColorStop(0.5, '#070112');
        cut.grad.addColorStop(0.72, '#1a042e'); cut.grad.addColorStop(1, main);
      } else {
        cut.grad.addColorStop(0, acc); cut.grad.addColorStop(0.3, '#120b34'); cut.grad.addColorStop(0.5, '#0a0a26');
        cut.grad.addColorStop(0.7, '#120b34'); cut.grad.addColorStop(1, main);
      }
      if (!cut.label) { cut.label = new TextSprite(); cut.sub = new TextSprite(); }
      var topCol = a === DARK ? '#ff9eb5' : '#ffe34d';
      var botCol = a === DARK ? '#ff1744' : '#ff7a00';
      var outCol = a === DARK ? '#2a0548' : '#c2102e';
      bakeText(cut.label, label || '', Math.min(H * 0.2, W * 0.17), W * 0.86, topCol, botCol, outCol, '#ffffff');
      bakeText(cut.sub, subLabel || '', Math.min(H * 0.075, W * 0.07), W * 0.8, '#ffffff', main, '#0b0e2c', null);
      wake();
    },

    playCutin: function (label, subLabel, colorTheme, opts) {
      return api.playCutInBurst(label, subLabel, colorTheme, opts);
    },

    playPackExplosion: function (rarityOrOpts) {
      if (!ctx) return;
      var o = (rarityOrOpts && typeof rarityOrOpts === 'object') ? rarityOrOpts : { rarity: rarityOrOpts };
      var r = String(o.rarity || 'SR').toUpperCase();
      pack.on = true; pack.t = 0; pack.acc = 0; pack.id = idGen++;
      pack.x = num(o.x, W / 2); pack.y = num(o.y, H * 0.52);
      pack.tier = (r === 'LR' || r === 'BOSS') ? 4 : r === 'UR' ? 3 : r === 'SSR' ? 2 : r === 'SR' ? 1 : 0;
      if (pack.tier >= 2) {
        if (!pack.title) pack.title = new TextSprite();
        var titleText = r === 'BOSS' ? 'BOSS LEGEND!!' : pack.tier === 4 ? 'LEGEND RARE!!' : pack.tier === 3 ? 'ULTRA RARE!!' : 'SUPER RARE!!';
        var topC = pack.tier === 4 ? '#fff9c4' : '#fff27a';
        var botC = pack.tier === 4 ? '#ff2e63' : '#ff5cd6';
        var outC = pack.tier === 4 ? '#2b0848' : '#4a1fb8';
        bakeText(pack.title, titleText, Math.min(H * 0.13, W * 0.11), W * 0.86, topC, botC, outC, '#ffffff');
      }
      wake();
    },

    // 両互換：playLrBlackout(label, subLabel) / playLrBlackout({ label, subLabel, isBoss, calm, card })
    playLrBlackout: function (labelOrOpts, subLabel) {
      if (!ctx) return;
      var isObj = labelOrOpts && typeof labelOrOpts === 'object';
      var o = isObj ? labelOrOpts : { label: labelOrOpts, subLabel: subLabel };
      var card = o.card && typeof o.card === 'object' ? o.card : null;
      var isBoss = o.isBoss !== undefined ? !!o.isBoss :
        !!(card && (String(card.rarity || '').toUpperCase() === 'BOSS' || card.isBoss || card.is_boss));
      var lbl = o.label || (isBoss ? '👑 BOSS LEGEND!!' : 'LEGEND CROSS!!');
      var sub = o.subLabel !== undefined ? o.subLabel : (card && card.name ? card.name : '');
      var calm = o.calm !== undefined ? !!o.calm : !!optCalm;

      lrFx.on = true; lrFx.t = 0; lrFx.acc = 0; lrFx.id = idGen++;
      lrFx.calm = calm; lrFx.isBoss = isBoss;
      var hh = H * 0.16;
      lrFx.grad = ctx.createLinearGradient(0, -hh, 0, hh);
      if (isBoss) {
        lrFx.grad.addColorStop(0, '#ffb800'); lrFx.grad.addColorStop(0.22, '#3a041a');
        lrFx.grad.addColorStop(0.5, '#090212'); lrFx.grad.addColorStop(0.78, '#3a041a');
        lrFx.grad.addColorStop(1, '#ff1744');
      } else {
        lrFx.grad.addColorStop(0, '#ffc226'); lrFx.grad.addColorStop(0.24, '#1b072e');
        lrFx.grad.addColorStop(0.5, '#070212'); lrFx.grad.addColorStop(0.76, '#1b072e');
        lrFx.grad.addColorStop(1, '#ff1744');
      }
      if (!lrFx.label) { lrFx.label = new TextSprite(); lrFx.sub = new TextSprite(); }
      bakeText(lrFx.label, lbl, Math.min(H * 0.16, W * 0.135), W * 0.88,
        isBoss ? '#fff6b8' : '#fff7b0', isBoss ? '#ff2a55' : '#ff9e00', isBoss ? '#1f0218' : '#3a043d', '#ffffff');
      bakeText(lrFx.sub, sub, Math.min(H * 0.068, W * 0.062), W * 0.82, '#ffffff', '#ffd93b', '#12082e', null);
      wake();
    },

    // 両互換：playTwoStageUpgrade(fromRarity, toRarity) / playTwoStageUpgrade({ from, to, x, y, calm })
    playTwoStageUpgrade: function (fromOrOpts, to) {
      if (!ctx) return;
      var isObj = fromOrOpts && typeof fromOrOpts === 'object';
      var o = isObj ? fromOrOpts : { from: fromOrOpts, to: to };
      var fm = rarityOf(o.from || 'R'), tm = rarityOf(o.to || 'SSR');
      upgFx.on = true; upgFx.t = 0; upgFx.acc = 0; upgFx.id = idGen++;
      upgFx.from = fm; upgFx.to = tm;
      upgFx.x = num(o.x, W / 2); upgFx.y = num(o.y, H * 0.52);
      upgFx.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      if (!upgFx.title) upgFx.title = new TextSprite();
      var topC = tm.rank >= 5 ? '#fff8c4' : tm.rank >= 4 ? '#fff27a' : '#ffffff';
      var botC = COLORS[tm.main];
      var outC = tm.rank >= 5 ? '#2b0848' : '#1b1148';
      bakeText(upgFx.title, o.title || tm.label, Math.min(H * 0.115, W * 0.10), W * 0.86, topC, botC, outC, '#ffffff');
      wake();
    },

    // 両互換：playTenPullBurst('UR') / playTenPullBurst({ bestRarity, color, calm, x, y })
    playTenPullBurst: function (bestRarityOrOpts) {
      if (!ctx) return;
      var isObj = bestRarityOrOpts && typeof bestRarityOrOpts === 'object';
      var o = isObj ? bestRarityOrOpts : { bestRarity: bestRarityOrOpts };
      var meta;
      if (o.bestRarity || o.rarity) {
        meta = rarityOf(o.bestRarity || o.rarity);
      } else if (o.color) {
        meta = metaFromColor(o.color);
      } else {
        meta = RARITY_META.SR;
      }
      tenFx.on = true; tenFx.t = 0; tenFx.acc = 0; tenFx.lit = 0; tenFx.id = idGen++;
      tenFx.meta = meta;
      tenFx.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      tenFx.x = num(o.x, W / 2); tenFx.y = num(o.y, H * 0.5);
      wake();
    },

    playRelicTrigger: function (label, color) {
      if (!ctx) return;
      var slotIdx = 0, activeCount = 0, i;
      for (i = 0; i < relics.length; i++) if (relics[i].on) activeCount++;
      var r = take(relics);
      for (i = 0; i < relics.length; i++) if (relics[i] === r) { slotIdx = i; break; }
      var hex = attrOrColor(color, GOLD);
      r.c = nearest(hex); r.hex = hex; r.id = idGen++;
      r.x = W * 0.5 + (activeCount > 0 ? ((slotIdx % 3) - 1) * Math.min(180 * S, W * 0.2) : 0);
      r.y = clamp(H * 0.24 + (activeCount > 0 ? (slotIdx % 2) * 38 * S : 0), 72 * S, H * 0.42);
      if (!r.sp) r.sp = new TextSprite();
      bakeText(r.sp, label || '', Math.min(H * 0.044, W * 0.052), W * 0.72, '#fff9d6', '#ffc226', '#3d2400', null);
      var n = Math.max(4, (10 * quality) | 0);
      for (i = 0; i < n; i++) {
        var a = i / n * TAU + rr(-0.2, 0.2), v = rr(90, 220) * S;
        spawn(i % 2 ? STAR : GLOW, i % 3 === 0 ? r.c : GOLD, r.x, r.y, Math.cos(a) * v, Math.sin(a) * v - 30 * S, -35 * S, 2.8, rr(10, 18) * S, rr(0.45, 0.85), rnd() * 6, rr(-3, 3));
      }
      wake();
    },

    // v3.0 新演出 1: カード召喚着地衝撃波＋属性ダスト＋軽ヒットストップ45ms
    playCardLand: function (x, y, elem, rarity) {
      if (!ctx) return;
      var cx = num(x, W / 2), cy = num(y, H / 2);
      var a = attrOf(elem), m = ATTR_MAIN[a], sub = ATTR_SUB[a];
      var rm = rarityOf(rarity || 'R');
      var baseRad = (160 + rm.rank * 14) * S;
      ring(cx, cy, baseRad, 0, 0.36, (14 + rm.rank * 1.5) * S, m, 0.42);
      if (rm.rank >= 3) {
        ring(cx, cy, baseRad * 1.32, 0.045, 0.44, 12 * S, rm.isBoss ? CRIMSON : rm.rainbow ? GOLD : sub, 0.42);
      }
      // 属性ダスト（12〜20粒、横方向に低く広がる）
      var dustN = Math.max(8, ((12 + Math.min(8, rm.rank * 2)) * quality) | 0);
      for (var i = 0; i < dustN; i++) {
        var ang = (i / dustN) * TAU + rr(-0.2, 0.2);
        var vx0 = Math.cos(ang) * rr(180, 520) * S;
        var vy0 = Math.sin(ang) * rr(60, 190) * S - rr(20, 90) * S;
        var col = rm.isBoss && i % 3 === 0 ? GOLD : (i % 4 === 0 ? WHITE : i % 2 ? m : sub);
        spawn(i % 4 === 0 ? SMOKE : i % 3 === 0 ? STREAK : GLOW, col, cx + rr(-18, 18) * S, cy + rr(-8, 8) * S,
          vx0, vy0, 260 * S, 3.2, rr(10, 26) * S, rr(0.3, 0.65), rnd() * 6, rr(-4, 4));
      }
      if (rm.rank >= 4) {
        for (var j = 0; j < 8; j++) {
          var sa = j / 8 * TAU, sv = rr(200, 460) * S;
          spawn(STAR, rm.isBoss ? (j % 2 ? CRIMSON : GOLD) : RAINBOW[j % 9], cx, cy, Math.cos(sa) * sv, Math.sin(sa) * sv - 100 * S, 120 * S, 2.5, rr(14, 24) * S, rr(0.45, 0.8), rnd() * 6, rr(-5, 5));
        }
      }
      applyHitStop(45, false);
      addTrauma(0.24 + rm.rank * 0.03);
      if (!finishFx.on && !bossSummon.on && !bossClash.on && !overdrive.on) {
        startCameraCue('summon', { x: cx, y: cy, elem: elem, intensity: clamp(0.75 + rm.rank * 0.08, 0.75, 1.25) }, true);
      }
      tryVibrate(18);
      wake();
    },

    // v3.0 新演出 2: 属性ばつぐん / クリティカル斜め2本斬撃＋スピード線＋バウンド文字＋カメラ連動
    playCriticalSlash: function (x, y, elem, bonusText, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var spScale = normSpeedScale(o.speedScale);
      var s = take(slashes);
      s.x = num(x, W / 2); s.y = num(y, H / 2);
      s.attr = attrOf(elem); s.id = idGen++; s.hitDone = false; s.calm = !!optCalm; s.speedScale = spScale;
      if (!s.sp) s.sp = new TextSprite();
      var txt = bonusText ? String(bonusText) : 'ばつぐん!!';
      var m = ATTR_MAIN[s.attr];
      bakeText(s.sp, txt, Math.min(H * 0.095, W * 0.088), W * 0.84, '#fff7b0', COLORS[m], '#3b0924', '#ffffff');
      if (!finishFx.on && !bossSummon.on) {
        startCameraCue('critical', { x: s.x, y: s.y, elem: elem, intensity: 0.95, speedScale: spScale }, true);
      }
      wake();
    },

    // v3.0 新演出 3: ボスカード降臨（暗黒黄金魔方陣＋ボス顔アートカットイン＋深紅黄金スピード線＋4重衝撃波＋金火の粉＋speedScale連動カメラ同期）
    playBossCardSummon: function (bossName, quote, elem, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var spScale = normSpeedScale(o.speedScale);
      bossSummon.on = true; bossSummon.t = 0; bossSummon.acc = 0; bossSummon.speedScale = spScale; bossSummon.id = idGen++;
      bossSummon.attr = attrOf(elem || 'dark');
      bossSummon.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      bossSummon.x = num(o.x, W / 2); bossSummon.y = num(o.y, H * 0.56);
      var imgInput = o.image !== undefined ? o.image : (o.img !== undefined ? o.img : o.art);
      bossSummon.img = resolveBossImage(imgInput);
      bossSummon.imgSrc = typeof imgInput === 'string' ? imgInput : '';
      bossSummon.hasArtFrame = false;
      var fxy = parseFocusXY(o.focus, o.bossFocus, bossSummon.imgSrc, bossName);
      bossSummon.focusX = fxy[0]; bossSummon.focusY = fxy[1];
      var hh = H * 0.17;
      bossSummon.grad = ctx.createLinearGradient(0, -hh, 0, hh);
      bossSummon.grad.addColorStop(0, '#ffb800'); bossSummon.grad.addColorStop(0.22, '#3a041a');
      bossSummon.grad.addColorStop(0.5, '#090212'); bossSummon.grad.addColorStop(0.78, '#3a041a');
      bossSummon.grad.addColorStop(1, '#ff1744');
      if (!bossSummon.title) {
        bossSummon.title = new TextSprite();
        bossSummon.name = new TextSprite();
        bossSummon.quote = new TextSprite();
      }
      bakeText(bossSummon.title, o.title || '👑 ボス こうりん!!', Math.min(H * 0.095, W * 0.090), W * 0.88, '#fff6b8', '#ffb800', '#2b0214', '#ffffff');
      bakeText(bossSummon.name, bossName || 'BOSS', Math.min(H * 0.092, W * 0.088), W * 0.88, '#ffffff', '#ff2a55', '#1d0214', '#ffd93b');
      bakeText(bossSummon.quote, quote || '', Math.min(H * 0.050, W * 0.046), W * 0.88, '#fff8dc', '#ffd93b', '#12051c', null, true);
      startCameraCue('boss_descent', { x: bossSummon.x, y: bossSummon.y, elem: elem || 'dark', duration: BSUM_END * spScale, speedScale: spScale }, true);
      wake();
    },

    // v3.0 新演出 4: ボス・クラッシュ（斜め亀裂分断＋両側衝突＋稲妻6本＋全周爆発＋カメラ連動）
    playBossClash: function (elemA, elemB, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var spScale = normSpeedScale(o.speedScale);
      bossClash.on = true; bossClash.t = 0; bossClash.speedScale = spScale; bossClash.id = idGen++;
      bossClash.attrA = attrOf(elemA || 'fire');
      bossClash.attrB = attrOf(elemB || 'dark');
      bossClash.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      bossClash.vertical = !!o.vertical;
      if (!bossClash.label) bossClash.label = new TextSprite();
      bakeText(bossClash.label, o.label || '💥 ボス・クラッシュ!!', Math.min(H * 0.15, W * 0.125), W * 0.88, '#fff7b0', '#ff1744', '#24021a', '#ffffff');
      startCameraCue('boss_clash', { vertical: bossClash.vertical, elem: elemA || 'fire', duration: BCLASH_END * spScale, speedScale: spScale }, true);
      wake();
    },

    // v3.0 新演出 5: オーバードライブ発動（外周スピード線＋虹金衝撃波3重＋星粒＋カメラ連動）
    playOverdriveBurst: function (label, subLabel, elem, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      var spScale = normSpeedScale(o.speedScale);
      overdrive.on = true; overdrive.t = 0; overdrive.speedScale = spScale; overdrive.id = idGen++;
      overdrive.attr = attrOf(elem || 'light');
      overdrive.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      var hh = H * 0.18;
      overdrive.grad = ctx.createLinearGradient(0, -hh, 0, hh);
      overdrive.grad.addColorStop(0, '#ffd93b');
      overdrive.grad.addColorStop(0.24, '#240948');
      overdrive.grad.addColorStop(0.5, '#0b0824');
      overdrive.grad.addColorStop(0.76, '#240948');
      overdrive.grad.addColorStop(1, COLORS[ATTR_MAIN[overdrive.attr]]);
      if (!overdrive.label) {
        overdrive.label = new TextSprite();
        overdrive.sub = new TextSprite();
        overdrive.power = new TextSprite();
      }
      bakeText(overdrive.label, label || '⚡ オーバードライブ!!', Math.min(H * 0.15, W * 0.13), W * 0.88, '#fff9c4', '#ff8c00', '#38063c', '#ffffff');
      bakeText(overdrive.sub, subLabel || '', Math.min(H * 0.066, W * 0.06), W * 0.82, '#ffffff', COLORS[ATTR_MAIN[overdrive.attr]], '#0d0b28', null);
      bakeText(overdrive.power, o.powerText || '', Math.min(H * 0.095, W * 0.09), W * 0.72, '#fff6b0', '#ffd93b', '#8a0a24', '#ffffff');
      startCameraCue('overdrive', { elem: elem || 'light', duration: OD_END * spScale, speedScale: spScale }, true);
      wake();
    },

    // v3.0 新演出 6: パック破り指先アルミ箔片＆漏れ光火花
    playPackTearSpark: function (x, y, progress, omenColor) {
      if (!ctx) return;
      var cx = num(x, W / 2), cy = num(y, H * 0.35);
      var prog = c01(num(progress, 0.3));
      var omenMeta = metaFromColor(omenColor || '#35e0ff');
      var mainCol = omenMeta.main;
      var sparkN = Math.max(3, Math.round((4 + prog * 7) * quality));
      var i, ang, v;
      for (i = 0; i < sparkN; i++) {
        var isFoil = i % 3 === 0;
        ang = -Math.PI * 0.5 + rr(-1.45, 1.45);
        v = rr(140, 420 + prog * 480) * S;
        if (isFoil) {
          // アルミ箔片
          spawn(SHARD, i % 2 ? ICE : WHITE, cx + rr(-8, 8) * S, cy + rr(-6, 6) * S,
            Math.cos(ang) * v, Math.sin(ang) * v - 80 * S, 640 * S, 1.4, rr(8, 18) * S, rr(0.35, 0.75), rnd() * 6, rr(-14, 14));
        } else {
          // 予兆色の漏れ光火花
          var col = omenMeta.rainbow ? RAINBOW[(i + (realT * 20 | 0)) % 9] : (i % 4 === 0 ? WHITE : mainCol);
          spawn(i % 2 ? STREAK : STAR, col, cx, cy,
            Math.cos(ang) * v * 1.15, Math.sin(ang) * v - 60 * S, 120 * S, 3.2, rr(6, 16) * S, rr(0.22, 0.5), rnd() * 6, rr(-6, 6));
        }
      }
      if (prog >= 0.35 && prog < 0.68) {
        addTrauma(0.05 + prog * 0.08);
      } else if (prog >= 0.68) {
        ring(cx, cy, (140 + prog * 90) * S, 0, 0.34, 14 * S, mainCol);
        addTrauma(0.22);
      }
      wake();
    },

    // v3.0 新演出 7: ボスカードゲットお祝い（暗黒黄金後光＋上昇金火の粉＋紙吹雪＋虹金リング3重）
    playBossGetCelebration: function (bossName, elem, opts) {
      if (!ctx) return;
      var o = (opts && typeof opts === 'object') ? opts : {};
      bossGet.on = true; bossGet.t = 0; bossGet.acc = 0; bossGet.speedScale = normSpeedScale(o.speedScale); bossGet.id = idGen++;
      bossGet.attr = attrOf(elem || 'dark');
      bossGet.calm = o.calm !== undefined ? !!o.calm : !!optCalm;
      if (!bossGet.title) {
        bossGet.title = new TextSprite();
        bossGet.name = new TextSprite();
        bossGet.quote = new TextSprite();
      }
      var titleTxt = o.title || (o.isUpgrade ? '👑 ボス かくせい レベルアップ!!' : '👹 ボスカード ゲット!!');
      bakeText(bossGet.title, titleTxt, Math.min(H * 0.105, W * 0.092), W * 0.9, '#fff7b0', '#ffb800', '#380520', '#ffffff');
      bakeText(bossGet.name, bossName || '', Math.min(H * 0.072, W * 0.068), W * 0.84, '#ffffff', '#ff5cd6', '#180524', null);
      bakeText(bossGet.quote, o.quote || '', Math.min(H * 0.046, W * 0.045), W * 0.84, '#fff8dc', '#ffd93b', '#12051c', null);
      wake();
    },

    playAmbientSparkles: function (enabled) { if (ctx) { ambOn = enabled !== false; wake(); } },

    setOptions: function (o) {
      if (!o) return;
      if (o.shake !== undefined) optShake = clamp(num(o.shake, 1), 0, 1);
      if (o.calm !== undefined) optCalm = !!o.calm;
      if (o.reduced_flash !== undefined) optCalm = !!o.reduced_flash;
      if (o.reducedFlash !== undefined) optCalm = !!o.reducedFlash;
      if (o.cameraMotion !== undefined) {
        if (typeof o.cameraMotion === 'boolean') {
          optCameraMotion = o.cameraMotion;
          optCameraScale = o.cameraMotion ? 1 : 0;
        } else {
          optCameraScale = clamp(num(o.cameraMotion, 1), 0, 1);
          optCameraMotion = optCameraScale > 0;
        }
        if (!isCamMotionAllowed()) {
          cam.zoom = 1; cam.x = 0; cam.y = 0; cam.roll = 0;
          cam.outZoom = 1; cam.outX = 0; cam.outY = 0; cam.outRoll = 0;
          if (trauma <= 0) resetCameraDom();
          syncWorldMatrix();
        }
      }
    },

    clear: function () {
      if (!ctx) return;
      var i, l;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; running = false; last = -1; lastDrawNow = -1; pn = 0; trauma = 0; hitStop = 0; hitStopUntil = 0;
      slowMoScale = 1;
      dim = 0; flashA = 0; tintA = 0; focusT = 9;
      ambOn = false; ambA = 0;
      cut.on = false; cut.speedScale = 1; pack.on = false; lrFx.on = false; upgFx.on = false; tenFx.on = false;
      bossSummon.on = false; bossSummon.speedScale = 1; bossSummon.img = null; bossSummon.imgSrc = ''; bossSummon.hasArtFrame = false;
      bossClash.on = false; bossClash.speedScale = 1; overdrive.on = false; overdrive.speedScale = 1; bossGet.on = false; bossGet.speedScale = 1;
      finishFx.on = false; finishFx.speedScale = 1;
      for (i = 0; i < rings.length; i++) rings[i].on = false;
      for (i = 0, l = beams; i < l.length; i++) l[i].on = false;
      for (i = 0, l = impacts; i < l.length; i++) l[i].on = false;
      for (i = 0, l = popups; i < l.length; i++) l[i].on = false;
      for (i = 0, l = relics; i < l.length; i++) l[i].on = false;
      for (i = 0, l = slashes; i < l.length; i++) l[i].on = false;
      resetCameraImmediate();
      worldPass = false; base(); ctx.clearRect(0, 0, W, H); canvasDirty = false;
    },

    // 動作確認用。manual(seed) の後は step(秒) で1コマずつ進められる
    _debug: {
      manual: function (n) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0; running = true; realT = 0; simT = 0; hitStopUntil = 0; hitStop = 0; slowMoScale = 1;
        flashLast = -9; shakePhase = 0; lastDrawNow = -1; rs = n | 0 || 1;
      },
      step: function (dt) { step(clamp(dt, 0, MAX_DT)); },
      state: function () {
        var s = 0; for (var i = 0; i < pn; i++) s += px[i] + py[i];
        return {
          particles: pn, capacity: P_MAX + AMB_MAX, sum: s, simT: simT, realT: realT,
          trauma: trauma, hitStop: hitStop, slowMoScale: slowMoScale, running: running, busy: ctx ? busy() : false,
          ambientOnly: ctx ? isAmbientOnly() : false, hidden: hidden, calm: optCalm,
          camera: api.getCameraState(),
          dpr: D, width: W, height: H, quality: quality, errorCount: errorCount
        };
      }
    }
  };

  global.GameVFX = api;
})(window);
