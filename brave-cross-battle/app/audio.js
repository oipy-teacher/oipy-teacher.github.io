/*!
 * かっこいいバトルカード 効果音＆高品質BGMエンジン v3.1.2（完全オフライン）
 *
 * BGM : assets/audio/{title,battle,boss,pack}.m4a（v4 生楽器オーケストラ／ロック音源・-16.5 LUFS）を
 *       Web Audio AudioBuffer で完全シームレスループ再生（file:// では HTMLAudioElement、失敗時は内蔵シンセへ自動フォールバック）
 *       起動直後の ArrayBuffer 先行プリフェッチ・自動再生許可環境での即再生・制限環境での1タップゼロ遅延解放・状態通知イベント(bcb:audio-state)
 *       オーディオクロック基準ビート同期・ヒステリシス付き適応音楽・ポンプ防止独立ダッキング・演出用独立ミュートバス内蔵
 * 効果音 : 全54本スタジオ録音＋物理フォーリー製 .m4a サンプラー（AACプライミング自動トリム・Tier1→2→3優先プリロード・反マシンガン揺らぎ）
 *          ＋複合SE7種＆BGMスケール追従（count_tick / hit_impact / kira_up / card_flip 等）＋優先度付きボイス制御(16声)
 *          ＋未デコード時の超軽量即応フォールバック＋file://向け HTMLAudioElement プール再生（100%後方互換）
 *
 * 読み込み : <script src="audio.js"></script>  → window.GameAudio
 */
(function (root) {
  'use strict';
  if (!root || (root.GameAudio && root.GameAudio.playSfx)) return; // 二重読み込み対策

  var VERSION = '3.1.2';
  var STORE_KEY = 'battlecard.audio.v1';
  var DEFAULT_SETTINGS = { master: 0.8, bgm: 0.7, sfx: 0.9, muted: false };
  var MAX_VOICES = 16;             // 同時に鳴らす効果音の上限（優先度制御付き）
  var SAME_SFX_GAP = 0.028;        // 同じ効果音の最短間隔（秒）
  var LOOKAHEAD = 0.3;             // 内蔵シンセBGMの先読み（秒）
  var TICK_MS = 40;
  var EPS = 0.0001;
  var PRIMING_44K_SEC = 2112 / 44100; // AAC 44.1kHz プライミング基準（約47.891ms）
  var LOOP_XFADE_SEC = 0.015;      // ループ境界の15ms Equal-Power オーバーラップ長
  var COUNT_TICK_BASE_MIDI = 74;   // count_tick 再生側スケール追従基準音高（D5 = 587.33Hz）
  var MAX_CONCURRENT_FETCH = 4;    // 同時プリフェッチ上限
  var HTML_SFX_POOL_SIZE = 3;      // file:// 用 SE プール本数（各ID最大3本）
  var PENDING_SFX_MAX = 2;         // 初回タップ直後の suspended 救済キュー上限
  var PENDING_SFX_TTL_MS = 300;    // 救済キューの有効期限（ms）
  var UNLOCK_RETRY_GUARD_MS = 120; // pointerdown の resume() が停滞した際の再試行許可閾値（ms）
  var doc = root.document;

  // ───────────── 共通の小道具 ─────────────
  var warned = {};
  function warn(key, err) {
    if (warned[key]) return;
    warned[key] = true;
    try { root.console.warn('[GameAudio] ' + key, err || ''); } catch (e) { /* 無視 */ }
  }
  /** 公開関数・イベントはすべてこれで包み、例外を外へ漏らさない */
  function safe(label, fn, fallback) {
    return function () {
      try { return fn.apply(null, arguments); }
      catch (e) {
        warn(label, e);
        return typeof fallback === 'function' ? fallback() : fallback;
      }
    };
  }
  function num(v, def, lo, hi) {
    if (typeof v === 'string' && v.trim() !== '') v = Number(v); // スライダーの値は文字で届く
    if (typeof v !== 'number') return def;
    return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function curve(v) { return v <= 0 ? 0 : v * v; } // 耳の感じ方に合わせた二乗カーブ
  function swallow(p) { if (p && p.catch) p.catch(function () {}); }
  function isHidden() { return !!(doc && doc.hidden); }
  function off(node) { try { node.disconnect(); } catch (e) { /* 切断済み */ } }

  // ───────────── 設定の保存 ─────────────
  var settings = {
    master: DEFAULT_SETTINGS.master,
    bgm: DEFAULT_SETTINGS.bgm,
    sfx: DEFAULT_SETTINGS.sfx,
    muted: DEFAULT_SETTINGS.muted
  };
  (function load() {
    try {
      var s = JSON.parse(root.localStorage.getItem(STORE_KEY) || 'null');
      if (!s || typeof s !== 'object') return;
      ['master', 'bgm', 'sfx'].forEach(function (k) { settings[k] = num(s[k], settings[k], 0, 1); });
      settings.muted = s.muted === true;
    } catch (e) { /* 保存が使えない環境では初期値で動く */ }
  })();
  function save() {
    try { root.localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* 無視 */ }
  }

  // ───────────── エンジン本体状態 ─────────────
  var ctx = null;
  var bus = null;               // 音の通り道一式
  var noise = null;             // 使い回すノイズ（内蔵シンセBGM＋超軽量フォールバック用）
  var createFails = 0;
  var lastGesture = -1e9;
  var voices = [];
  var lastPlayed = {};
  var lastPitchSlot = {};       // 前回と同じピッチ帯を避けるためのスロット記憶
  var lastVolSign = {};         // 微小音量ゆらぎの偏り防止
  var song = null;              // 今鳴っている曲（BufferSong / HtmlSong / SynthSong）
  var wantedBgm = null;         // タップ前に頼まれた曲も覚えておく
  var intensity = 0;
  var intensityLevel = 0;       // ヒステリシス付き適応レベル（0: 通常 / 1: 高揚 / 2: クライマックス）
  var timer = null;
  var duckReqs = [];            // アクティブなダッキング要求キュー（B-10対策）
  var duckLevel = 1, duckUntil = 0;
  var dramaMuted = false;       // 演出用一時ミュート状態（settings/localStorage 非干渉）
  var dramaTimer = null;        // 自動復帰フェイルセーフタイマー

  // 起動・解放管理状態
  var autoStartTried = false;
  var autoStartCancelled = false;
  var hasEverUnlocked = false;
  var unlockPending = false;
  var unlockPendingSince = 0;
  var unlockPendingEvType = '';
  var unlockPendingPhase = '';
  var pendingUnlockSource = null;
  var pendingUnlockTarget = null;
  var pendingSfxQueue = [];     // 初回タップ直後の suspended 救済キュー

  // BGM / SE プリフェッチ＆デコードキャッシュ
  var rawCache = Object.create(null);     // url -> ArrayBuffer（AudioContext不要の先読み）
  var rawLoading = Object.create(null);   // url -> Promise<ArrayBuffer>
  var rawFailed = Object.create(null);    // url -> true
  var fetchQueue = [];                    // { url, resolve, reject }
  var activeFetches = 0;

  var bgmBuffers = Object.create(null);   // bgmId -> AudioBuffer
  var bgmLoading = Object.create(null);   // bgmId -> Promise<AudioBuffer>
  var bgmFailed = Object.create(null);    // bgmId -> true
  var bgmStartingId = null;               // 起動進行中の曲ID（レース防止）
  var bgmToken = 0;                       // 非同期ロードの世代管理（曲切替時の競合防止）

  var sfxBuffers = Object.create(null);   // sfxId -> AudioBuffer（プライミングトリム済み）
  var sfxDecoding = Object.create(null);  // sfxId -> Promise<AudioBuffer>
  var sfxFailed = Object.create(null);    // sfxId -> true
  var htmlSfxPools = Object.create(null); // file:// 用: sfxId -> { els: [], idx: 0 }

  var tier1DecodeStarted = false;
  var bgPreloadStarted = false;
  var isFileProto = !!(root.location && root.location.protocol === 'file:');

  // ───────────── BGM メタデータ（v4・完全維持） ─────────────
  var BGM_FILES = {
    title:  { url: 'assets/audio/title.m4a',  loopDur: 61.672200, bpm: 124.53,   beatsPerBar: 4, keyRoot: 62, scale: [0, 2, 4, 7, 9],          gain: 0.84 }, // D major
    battle: { url: 'assets/audio/battle.m4a', loopDur: 58.514286, bpm: 147.66,   beatsPerBar: 4, keyRoot: 62, scale: [0, 2, 3, 5, 7, 10],      gain: 0.82 }, // D minor
    boss:   { url: 'assets/audio/boss.m4a',   loopDur: 62.693878, bpm: 137.8125, beatsPerBar: 4, keyRoot: 60, scale: [0, 2, 3, 5, 7, 8, 10],   gain: 0.82 }, // C minor
    pack:   { url: 'assets/audio/pack.m4a',   loopDur: 46.811429, bpm: 123.05,   beatsPerBar: 4, keyRoot: 65, scale: [0, 2, 4, 7, 9],          gain: 0.84 }  // F major
  };

  // ───────────── 新SE 54本メタデータ（sfx_manifest.json + 設計書3.2節 Tier 14/19/21 完全準拠） ─────────────
  var SFX_DIR = 'assets/audio/sfx/';
  var ELEMENTS = { fire: 1, water: 1, thunder: 1, wind: 1, light: 1, dark: 1 };
  var COMBO_SEMIS = [0, 2, 3, 4, 5, 6];

  var SFX_TIER1 = [
    'title_chime', 'tap', 'select', 'ui_cancel', 'card_flip', 'card_slide', 'lock',
    'hit_contact', 'hit_normal', 'hit_weak', 'hit_critical', 'pack_tear_grain', 'pack_rip', 'burst'
  ];
  var SFX_TIER2 = [
    'burst_toggle', 'count_tick', 'roulette_tick', 'roulette_stop', 'hit_overdrive',
    'clash', 'hit_heavy', 'fire', 'water', 'thunder', 'wind', 'light', 'dark',
    'shield', 'heal', 'camera_whoosh', 'kira_sparkle', 'reward', 'mission_claim'
  ];
  var SFX_TIER3 = [
    'gacha_roll', 'gacha_upgrade', 'rarity_sr', 'rarity_ssr', 'rarity_ur', 'lr_blackout',
    'kira_up', 'fusion', 'od_charge', 'overdrive_activate', 'overdrive_finish', 'finish_boom',
    'boss_roar', 'boss_gimmick', 'boss_summon', 'boss_clash', 'boss_clear', 'boss_first_get',
    'win', 'lose', 'tower_clear'
  ];
  var SFX_FILES = SFX_TIER1.concat(SFX_TIER2, SFX_TIER3); // 全54本

  // [id]: { tier, prio, vary, vol(base_vol), duck, dur(duration_target), cat(フォールバック6種), gap? }
  var SFX_META = {
    // ── カテゴリA：UI・操作・カード捌き（11本） ──
    title_chime:        { tier: 1, prio: 3, vary: false,  vol: 1.00, duck: [0.85, 0.45], dur: 0.55, cat: 'ui_chime' },
    tap:                { tier: 1, prio: 1, vary: 1,      vol: 0.92, duck: [0.94, 0.05], dur: 0.09, cat: 'ui_click' },
    select:             { tier: 1, prio: 1, vary: 'soft', vol: 0.95, duck: [0.92, 0.08], dur: 0.20, cat: 'ui_chime' },
    ui_cancel:          { tier: 1, prio: 1, vary: 1,      vol: 0.90, duck: false,        dur: 0.16, cat: 'ui_click' },
    card_flip:          { tier: 1, prio: 1, vary: 1,      vol: 1.00, duck: [0.88, 0.10], dur: 0.22, cat: 'card' },
    card_slide:         { tier: 1, prio: 1, vary: 1,      vol: 0.92, duck: [0.92, 0.08], dur: 0.13, cat: 'card' },
    lock:               { tier: 1, prio: 2, vary: 1,      vol: 1.00, duck: [0.80, 0.14], dur: 0.26, cat: 'impact' },
    burst_toggle:       { tier: 2, prio: 2, vary: 1,      vol: 0.98, duck: [0.85, 0.18], dur: 0.26, cat: 'ui_chime' },
    count_tick:         { tier: 2, prio: 1, vary: 'vol',  vol: 0.88, duck: false,        dur: 0.07, cat: 'ui_click', gap: 0.022 },
    roulette_tick:      { tier: 2, prio: 1, vary: 'soft', vol: 0.90, duck: false,        dur: 0.06, cat: 'ui_click' },
    roulette_stop:      { tier: 2, prio: 2, vary: false,  vol: 1.00, duck: [0.72, 0.35], dur: 0.48, cat: 'ui_chime' },

    // ── カテゴリB：バトル打撃・斬撃・属性・演出（16本） ──
    hit_contact:        { tier: 1, prio: 2, vary: 1,      vol: 1.00, duck: [0.82, 0.12], dur: 0.10, cat: 'impact' },
    hit_normal:         { tier: 1, prio: 2, vary: 1,      vol: 1.00, duck: [0.76, 0.24], dur: 0.32, cat: 'impact' },
    hit_weak:           { tier: 1, prio: 2, vary: 'vol',  vol: 1.04, duck: [0.45, 0.45], dur: 0.52, cat: 'impact' },
    hit_critical:       { tier: 1, prio: 3, vary: 'vol',  vol: 1.08, duck: [0.28, 0.62], dur: 0.68, cat: 'impact' },
    hit_overdrive:      { tier: 2, prio: 4, vary: 'vol',  vol: 1.12, duck: [0.10, 0.95], dur: 0.92, cat: 'impact' },
    clash:              { tier: 2, prio: 2, vary: 1,      vol: 1.00, duck: [0.55, 0.32], dur: 0.46, cat: 'impact' },
    hit_heavy:          { tier: 2, prio: 2, vary: 1,      vol: 1.04, duck: [0.45, 0.38], dur: 0.48, cat: 'impact' },
    fire:               { tier: 2, prio: 2, vary: 1,      vol: 1.00, duck: [0.62, 0.38], dur: 0.56, cat: 'impact' },
    water:              { tier: 2, prio: 2, vary: 1,      vol: 1.00, duck: [0.65, 0.34], dur: 0.52, cat: 'sparkle' },
    thunder:            { tier: 2, prio: 2, vary: 1,      vol: 1.04, duck: [0.45, 0.48], dur: 0.66, cat: 'impact' },
    wind:               { tier: 2, prio: 2, vary: 1,      vol: 0.98, duck: [0.68, 0.34], dur: 0.52, cat: 'card' },
    light:              { tier: 2, prio: 2, vary: 'soft', vol: 1.00, duck: [0.62, 0.48], dur: 0.62, cat: 'sparkle' },
    dark:               { tier: 2, prio: 2, vary: 1,      vol: 1.02, duck: [0.60, 0.38], dur: 0.58, cat: 'impact' },
    shield:             { tier: 2, prio: 2, vary: 1,      vol: 1.00, duck: [0.65, 0.32], dur: 0.52, cat: 'impact' },
    heal:               { tier: 2, prio: 2, vary: 'soft', vol: 0.98, duck: [0.68, 0.50], dur: 0.68, cat: 'sparkle' },
    camera_whoosh:      { tier: 2, prio: 2, vary: 1,      vol: 0.96, duck: [0.84, 0.24], dur: 0.30, cat: 'card' },

    // ── カテゴリC：ガチャ・パック・キラキラ・ごほうび（12本） ──
    pack_tear_grain:    { tier: 1, prio: 2, vary: 1,      vol: 0.96, duck: [0.92, 0.06], dur: 0.08, cat: 'card', gap: 0.024 },
    pack_rip:           { tier: 1, prio: 2, vary: 'soft', vol: 1.02, duck: [0.70, 0.25], dur: 0.62, cat: 'card' },
    gacha_roll:         { tier: 3, prio: 3, vary: false,  vol: 1.00, duck: [0.35, 1.48], dur: 1.48, cat: 'fanfare' },
    gacha_upgrade:      { tier: 3, prio: 3, vary: false,  vol: 1.04, duck: [0.26, 1.05], dur: 1.05, cat: 'sparkle' },
    rarity_sr:          { tier: 3, prio: 3, vary: false,  vol: 1.00, duck: [0.48, 0.72], dur: 0.78, cat: 'fanfare' },
    rarity_ssr:         { tier: 3, prio: 3, vary: false,  vol: 1.04, duck: [0.28, 1.32], dur: 1.35, cat: 'fanfare' },
    rarity_ur:          { tier: 3, prio: 4, vary: false,  vol: 1.08, duck: [0.13, 2.15], dur: 2.15, cat: 'fanfare' },
    lr_blackout:        { tier: 3, prio: 4, vary: false,  vol: 1.10, duck: [0.02, 3.10], dur: 2.95, cat: 'fanfare' },
    kira_up:            { tier: 3, prio: 3, vary: 'vol',  vol: 1.00, duck: [0.58, 0.65], dur: 0.72, cat: 'sparkle' },
    kira_sparkle:       { tier: 2, prio: 1, vary: 'soft', vol: 0.90, duck: false,        dur: 0.36, cat: 'sparkle' },
    reward:             { tier: 2, prio: 3, vary: false,  vol: 1.00, duck: [0.50, 0.80], dur: 0.82, cat: 'sparkle' },
    mission_claim:      { tier: 2, prio: 3, vary: false,  vol: 1.00, duck: [0.55, 0.88], dur: 0.92, cat: 'fanfare' },

    // ── カテゴリD：大技・ボス・勝敗ファンファーレ（15本） ──
    burst:              { tier: 1, prio: 3, vary: false,  vol: 1.06, duck: [0.20, 1.10], dur: 1.15, cat: 'fanfare' },
    fusion:             { tier: 3, prio: 3, vary: false,  vol: 1.04, duck: [0.22, 1.15], dur: 1.18, cat: 'fanfare' },
    od_charge:          { tier: 3, prio: 3, vary: 'vol',  vol: 1.02, duck: [0.35, 0.55], dur: 0.56, cat: 'sparkle' },
    overdrive_activate: { tier: 3, prio: 4, vary: false,  vol: 1.08, duck: [0.15, 1.55], dur: 1.52, cat: 'fanfare' },
    overdrive_finish:   { tier: 3, prio: 4, vary: false,  vol: 1.12, duck: [0.04, 2.35], dur: 2.25, cat: 'fanfare' },
    finish_boom:        { tier: 3, prio: 4, vary: 'vol',  vol: 1.10, duck: [0.12, 0.72], dur: 0.65, cat: 'impact' },
    boss_roar:          { tier: 3, prio: 4, vary: false,  vol: 1.08, duck: [0.22, 1.40], dur: 1.45, cat: 'impact' },
    boss_gimmick:       { tier: 3, prio: 4, vary: false,  vol: 1.06, duck: [0.24, 1.50], dur: 1.48, cat: 'impact' },
    boss_summon:        { tier: 3, prio: 4, vary: false,  vol: 1.10, duck: [0.12, 2.00], dur: 1.95, cat: 'impact' },
    boss_clash:         { tier: 3, prio: 4, vary: false,  vol: 1.12, duck: [0.06, 2.15], dur: 2.05, cat: 'impact' },
    boss_clear:         { tier: 3, prio: 4, vary: false,  vol: 1.08, duck: [0.12, 2.30], dur: 2.25, cat: 'fanfare' },
    boss_first_get:     { tier: 3, prio: 4, vary: false,  vol: 1.08, duck: [0.08, 2.65], dur: 2.55, cat: 'fanfare' },
    win:                { tier: 3, prio: 4, vary: false,  vol: 1.06, duck: [0.15, 1.95], dur: 1.95, cat: 'fanfare' },
    lose:               { tier: 3, prio: 3, vary: false,  vol: 0.96, duck: [0.25, 1.45], dur: 1.45, cat: 'fanfare' },
    tower_clear:        { tier: 3, prio: 4, vary: false,  vol: 1.10, duck: [0.12, 2.55], dur: 2.45, cat: 'fanfare' }
  };

  // 複合論理名3種（実ファイルは部品側を参照）
  var COMPOSITE_LOGICAL_NAMES = ['hit_impact', 'roulette', 'shuffle_spin'];

  // 公開 sfxNames（既存46論理名＋title_chime＋全部品＝全57名・100%後方互換）
  var ALL_SFX_NAMES = (function () {
    var map = Object.create(null);
    var list = [];
    function add(n) { if (!map[n]) { map[n] = true; list.push(n); } }
    SFX_FILES.forEach(add);
    COMPOSITE_LOGICAL_NAMES.forEach(add);
    return list;
  })();
  var VALID_SFX_MAP = (function () {
    var m = Object.create(null);
    ALL_SFX_NAMES.forEach(function (n) { m[n] = true; });
    return m;
  })();

  function sfxUrl(id) { return SFX_DIR + id + '.m4a'; }

  // ───────────── 適応音楽・ランダム揺らぎ・スケール計算（完全維持） ─────────────
  /** ヒステリシス付き適応音楽レベル判定（0: 通常 / 1: 高揚 / 2: クライマックス） */
  function computeIntensityLevel(v, cur) {
    if (v >= 0.72) return 2;
    if (v < 0.22) return 0;
    if (cur === 2) return v < 0.58 ? 1 : 2;
    if (cur === 1) return 1;
    return v >= 0.35 ? 1 : 0;
  }
  function effectiveIntensity(v, lvl) {
    return num(0.55 * v + 0.45 * (lvl / 2), 0, 0, 1);
  }

  /** 前回と同じスロットを確実に避ける微小ランダムピッチ（既定 ±0.65半音 ≒ ±3.8%） */
  var PITCH_SLOTS = [-1.0, -0.5, 0.0, 0.5, 1.0];
  function nextPitchSpread(key, semiSpan) {
    var span = semiSpan === undefined ? 0.65 : semiSpan;
    if (span <= 0) return 1;
    var prev = has(lastPitchSlot, key) ? lastPitchSlot[key] : -1;
    var pick = Math.floor(Math.random() * (PITCH_SLOTS.length - (prev >= 0 ? 1 : 0)));
    if (prev >= 0 && pick >= prev) pick++;
    lastPitchSlot[key] = pick;
    var semis = (PITCH_SLOTS[pick] + rnd(-0.18, 0.18)) * span;
    return Math.pow(2, semis / 12);
  }
  /** 微小音量ゆらぎ（±1.2dB ≒ 0.871〜1.148倍、連続同極回避で自然な粒立ち） */
  function nextVolJitter(key, dbSpan) {
    var span = dbSpan === undefined ? 1.2 : dbSpan;
    if (span <= 0) return 1;
    var prevSign = has(lastVolSign, key) ? lastVolSign[key] : 0;
    var sign = prevSign === 0 ? (Math.random() < 0.5 ? -1 : 1) : (Math.random() < 0.72 ? -prevSign : prevSign);
    lastVolSign[key] = sign;
    var db = sign * rnd(0.2, span);
    return Math.pow(10, db / 20);
  }

  /** 再生中BGMのキー＆スケール情報を取得（停止時は active: false） */
  function getActiveMusicScale() {
    var id = (song && song.id) || wantedBgm;
    if (id && has(BGM_FILES, id) && BGM_FILES[id].scale) {
      var m = BGM_FILES[id];
      return { active: true, id: id, keyRoot: m.keyRoot, scale: m.scale };
    }
    return { active: false, id: null, keyRoot: 60, scale: [0, 2, 4, 7, 9] };
  }
  /** スケール上の段階ステップを半音数へ変換（オクターブ跨ぎ対応・上限クランプ付き） */
  function scaleStepSemis(scale, stepIdx, maxSemi) {
    var s = scale && scale.length ? scale : [0, 2, 4, 7, 9];
    var idx = Math.max(0, Math.round(stepIdx));
    var oct = Math.floor(idx / s.length);
    var semi = oct * 12 + s[idx % s.length];
    return maxSemi !== undefined ? Math.min(maxSemi, semi) : semi;
  }
  /** キー＆スケール上のMIDIノート番号を算出 */
  function scaleMidi(keyRoot, scale, degree, octOffset) {
    return keyRoot + (octOffset || 0) * 12 + scaleStepSemis(scale, degree);
  }
  /** オーディオ出力遅延を安全に取得（ビート同期の聴感補正用） */
  function getOutputLatencySec() {
    if (!ctx) return 0;
    if (typeof ctx.outputLatency === 'number' && isFinite(ctx.outputLatency) && ctx.outputLatency > 0) {
      return Math.min(0.25, ctx.outputLatency);
    }
    if (typeof ctx.baseLatency === 'number' && isFinite(ctx.baseLatency) && ctx.baseLatency > 0) {
      return Math.min(0.15, ctx.baseLatency);
    }
    return 0;
  }

  // ───────────── 波形・フィルタ・バス構築（完全維持） ─────────────
  function makeNoise(kind) {
    var len = Math.floor(ctx.sampleRate * 2);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0), i, w;
    if (kind === 'pink') {
      var b0 = 0, b1 = 0, b2 = 0;
      for (i = 0; i < len; i++) {
        w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      }
    } else {
      for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
  function makeImpulse(sec) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }
  function makeCurve(fn) {
    var n = 2049, c = new Float32Array(n);
    for (var i = 0; i < n; i++) c[i] = fn(i * 2 / (n - 1) - 1);
    return c;
  }
  /** Equal-Power クロスフェード用 32点カーブ（cos/sin） */
  function makeEqualPowerCurve(fromVal, toVal, mode) {
    var n = 32, arr = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var p = i / (n - 1);
      var k = mode === 'out' ? Math.cos(p * Math.PI * 0.5) : Math.sin(p * Math.PI * 0.5);
      arr[i] = mode === 'out'
        ? toVal + (fromVal - toVal) * k
        : fromVal + (toVal - fromVal) * k;
    }
    return arr;
  }
  function applyEqualPower(param, fromVal, toVal, startTime, dur, mode) {
    var d = Math.max(0.018, dur);
    if (param.setValueCurveAtTime) {
      try {
        param.setValueCurveAtTime(makeEqualPowerCurve(fromVal, toVal, mode), startTime, d);
        return;
      } catch (e) { /* 一部環境・重複スケジュール時は線形ランプへフォールバック */ }
    }
    param.setValueAtTime(Math.max(EPS, fromVal), startTime);
    param.linearRampToValueAtTime(toVal, startTime + d);
  }

  function gainNode(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function filterNode(type, f, q, g) {
    var n = ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f;
    if (q !== undefined && n.Q) n.Q.value = q;
    if (g !== undefined && n.gain) n.gain.value = g;
    return n;
  }
  function panNode(p) {
    if (!ctx.createStereoPanner) return gainNode(1); // 古い端末では中央で鳴らす
    var n = ctx.createStereoPanner(); n.pan.value = p; return n;
  }

  function buildGraph() {
    var b = {};
    b.master = gainNode(settings.muted ? 0 : curve(settings.master));
    b.sfx = gainNode(curve(settings.sfx));
    b.bgm = gainNode(curve(settings.bgm));
    b.duck = gainNode(1);
    b.drama = gainNode(dramaMuted ? 0 : 1);

    // タブレット内蔵スピーカー向け BGM 低域整理＆中高域明瞭化 EQ
    b.bgmHpf = filterNode('highpass', 70, 0.707);
    b.bgmLowShelf = filterNode('lowshelf', 150, 0.707, -3.5);
    b.bgmPeak = filterNode('peaking', 2200, 0.9, 1.5);
    b.bgmEqIn = b.bgmHpf;

    // 1.1s ステレオリバーブ → HPF 420Hz → LPF 6.5kHz → bus.sfx（バス互換維持・新SEサンプラーはドライ直結）
    b.reverb = ctx.createConvolver();
    b.reverb.buffer = makeImpulse(1.1);
    b.reverbCut = filterNode('highpass', 420, 0.707);
    b.reverbLp = filterNode('lowpass', 6500, 0.707);

    // 低音に倍音を足す標準サチュレーション曲線
    b.punchCurve = makeCurve(function (x) { return Math.tanh(x * 2.4) / Math.tanh(2.4); });
    // タブレット小型スピーカー向けに第2・第3倍音(110〜240Hz)を明瞭化する非対称サチュレーション
    var subNorm = Math.max(Math.abs(Math.tanh(2.8 + 0.25)), Math.abs(Math.tanh(-2.8 + 0.25)));
    b.subPunchCurve = makeCurve(function (x) {
      return Math.tanh(x * 2.8 + 0.25 * x * x) / subNorm;
    });

    // マスター段：HPF 38Hz → Compressor(-6dB / 8:1 / att 4ms / rel 180ms) → SoftClipper(±0.96)
    b.masterCut = filterNode('highpass', 38, 0.707);
    b.compressor = ctx.createDynamicsCompressor();
    b.compressor.threshold.value = -6;
    b.compressor.knee.value = 6;
    b.compressor.ratio.value = 8;
    b.compressor.attack.value = 0.004;
    b.compressor.release.value = 0.18;
    b.trim = gainNode(0.84);
    b.clip = ctx.createWaveShaper();
    b.clip.curve = makeCurve(function (x) {
      var a = Math.abs(x), k = 0.76;
      if (a > k) a = k + 0.20 * Math.tanh((a - k) / 0.20);
      return x < 0 ? -a : a;
    });

    // 結線
    b.bgmHpf.connect(b.bgmLowShelf);
    b.bgmLowShelf.connect(b.bgmPeak);
    b.bgmPeak.connect(b.bgm);
    b.bgm.connect(b.duck);
    b.duck.connect(b.drama);
    b.drama.connect(b.master);

    b.reverb.connect(b.reverbCut);
    b.reverbCut.connect(b.reverbLp);
    b.reverbLp.connect(b.sfx);
    b.sfx.connect(b.master);

    b.master.connect(b.masterCut);
    b.masterCut.connect(b.compressor);
    b.compressor.connect(b.trim);
    b.trim.connect(b.clip);
    b.clip.connect(ctx.destination);
    return b;
  }

  // ───────────── 状態通知イベント（bcb:audio-state） ─────────────
  function emitAudioState(extra) {
    if (!root || typeof root.dispatchEvent !== 'function') return;
    var detail = getState();
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (k) { detail[k] = extra[k]; });
    }
    try {
      if (typeof root.CustomEvent === 'function') {
        root.dispatchEvent(new root.CustomEvent('bcb:audio-state', { detail: detail }));
      }
    } catch (e) { /* 古い環境では無視 */ }
  }

  // ───────────── 先行プリフェッチ（AudioContext 不要の rawCache・同時4本優先キュー） ─────────────
  function pumpFetchQueue() {
    while (activeFetches < MAX_CONCURRENT_FETCH && fetchQueue.length > 0) {
      var item = fetchQueue.shift();
      runOneFetch(item);
    }
  }
  function runOneFetch(item) {
    activeFetches++;
    root.fetch(item.url).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
      return res.arrayBuffer();
    }).then(function (ab) {
      rawCache[item.url] = ab;
      delete rawLoading[item.url];
      activeFetches--;
      pumpFetchQueue();
      item.resolve(ab);
    }).catch(function (err) {
      delete rawLoading[item.url];
      rawFailed[item.url] = true;
      activeFetches--;
      pumpFetchQueue();
      item.reject(err);
    });
  }
  function prefetchRaw(url, highPriority) {
    if (rawCache[url]) return Promise.resolve(rawCache[url]);
    if (rawFailed[url] || isFileProto || !root.fetch) return Promise.reject(new Error('unavailable'));
    if (rawLoading[url]) return rawLoading[url];
    var p = new Promise(function (resolve, reject) {
      var job = { url: url, resolve: resolve, reject: reject };
      if (highPriority) fetchQueue.unshift(job);
      else fetchQueue.push(job);
      pumpFetchQueue();
    });
    rawLoading[url] = p;
    return p;
  }

  /** audio.js 読込直後に AudioContext 不要で title.m4a と Tier 1 SE 14本を先読み開始 */
  function prefetchStartupRaw() {
    if (isFileProto || !root.fetch) return;
    // Queue 0（起動最速 4本）: title.m4a, title_chime, tap, burst
    var q0 = [
      BGM_FILES.title.url,
      sfxUrl('title_chime'),
      sfxUrl('tap'),
      sfxUrl('burst')
    ];
    // Queue 1（Tier 1 残り 11本）
    var q1 = [];
    for (var i = 0; i < SFX_TIER1.length; i++) {
      var id = SFX_TIER1[i];
      if (id !== 'title_chime' && id !== 'tap' && id !== 'burst') q1.push(sfxUrl(id));
    }
    var q0Promises = q0.map(function (u) {
      return prefetchRaw(u, false).catch(function () {});
    });
    Promise.all(q0Promises).then(function () {
      for (var j = 0; j < q1.length; j++) {
        swallow(prefetchRaw(q1[j], false));
      }
    });
    // 起動 1.2秒後のアイドル時に Tier 2/3 と他BGM の rawCache 先読みも静かに開始
    root.setTimeout(safe('idlePreload', function () {
      scheduleBackgroundPreload();
    }), 1200);
  }

  // ───────────── AAC プライミング無音自動トリム（ゼロ遅延発音の要） ─────────────
  function trimSfxPriming(buffer) {
    if (!buffer || !ctx || buffer.length < 128 || buffer.numberOfChannels < 1) return buffer;
    var sr = buffer.sampleRate || 44100;
    var chCount = buffer.numberOfChannels;
    var maxSkip = Math.min(buffer.length - 64, Math.floor(sr * 0.070));
    var thresh = 0.002;
    var win = Math.max(4, Math.floor(sr * 0.0005));
    var chs = [];
    for (var c = 0; c < chCount; c++) chs.push(buffer.getChannelData(c));

    var onset = -1;
    for (var i = 0; i < maxSkip; i++) {
      var hit = false;
      for (var c1 = 0; c1 < chCount; c1++) {
        if (Math.abs(chs[c1][i]) > thresh) { hit = true; break; }
      }
      if (!hit && i % win === 0 && i + win <= buffer.length) {
        var sumSq = 0;
        for (var w = 0; w < win; w++) {
          var v0 = chs[0][i + w];
          sumSq += v0 * v0;
        }
        if (Math.sqrt(sumSq / win) > thresh) hit = true;
      }
      if (hit) { onset = i; break; }
    }
    if (onset < 0 || onset <= Math.floor(sr * 0.002)) return buffer;

    // 直前 1.5ms 内の最も近いゼロクロス点へスナップ
    var ch0 = chs[0];
    var lo = Math.max(1, onset - Math.floor(sr * 0.0015));
    var trimStart = onset;
    var minAbs = Math.abs(ch0[onset]);
    for (var k = onset; k >= lo; k--) {
      var prev = ch0[k - 1], cur = ch0[k];
      if ((prev <= 0 && cur >= 0) || (prev >= 0 && cur <= 0)) {
        trimStart = k;
        break;
      }
      if (Math.abs(cur) < minAbs) {
        minAbs = Math.abs(cur);
        trimStart = k;
      }
    }

    var newLen = buffer.length - trimStart;
    if (newLen < 64) return buffer;
    var out = ctx.createBuffer(chCount, newLen, sr);
    var fadeN = Math.min(16, newLen);
    for (var c2 = 0; c2 < chCount; c2++) {
      var dst = out.getChannelData(c2);
      dst.set(chs[c2].subarray(trimStart));
      for (var f = 0; f < fadeN; f++) dst[f] *= (f / fadeN);
    }
    return out;
  }

  function decodeBuf(arrBuf) {
    return new Promise(function (resolve, reject) {
      try {
        var p = ctx.decodeAudioData(arrBuf, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      } catch (e) { reject(e); }
    });
  }

  function loadSfxBuffer(id, highPriority) {
    if (sfxBuffers[id]) return Promise.resolve(sfxBuffers[id]);
    if (sfxFailed[id] || !has(SFX_META, id) || isFileProto || !root.fetch || !ctx || ctx.state === 'closed') {
      return Promise.reject(new Error('unavailable'));
    }
    if (sfxDecoding[id]) return sfxDecoding[id];
    var url = sfxUrl(id);
    var p = prefetchRaw(url, !!highPriority).then(function (ab) {
      if (!ctx || ctx.state === 'closed') throw new Error('no context');
      // detach 防止のため必ず .slice(0) してデコード
      var copy = ab && typeof ab.slice === 'function' ? ab.slice(0) : ab;
      return decodeBuf(copy);
    }).then(function (decoded) {
      var trimmed = trimSfxPriming(decoded);
      sfxBuffers[id] = trimmed;
      delete rawCache[url]; // デコード完了後に生バイナリ開放
      delete sfxDecoding[id];
      return trimmed;
    }).catch(function (err) {
      delete sfxDecoding[id];
      sfxFailed[id] = true;
      throw err;
    });
    sfxDecoding[id] = p;
    return p;
  }

  function runPool(ids, concurrency, worker, onDone) {
    var idx = 0, running = 0, done = false;
    function fin() {
      running--;
      step();
    }
    function launch(item) {
      running++;
      Promise.resolve().then(function () { return worker(item); }).then(fin, fin);
    }
    function step() {
      if (done) return;
      while (running < concurrency && idx < ids.length) {
        launch(ids[idx++]);
      }
      if (running === 0 && idx >= ids.length) {
        done = true;
        if (onDone) onDone();
      }
    }
    step();
  }

  /** ctx 生成直後（suspended でも可）に title BGM と Tier 1 SE 14本を最優先並列デコード */
  function startTier1Decode() {
    if (tier1DecodeStarted || isFileProto || !root.fetch || !ctx || ctx.state === 'closed') return;
    tier1DecodeStarted = true;
    // title BGM も suspended のまま先行デコード開始
    if (has(BGM_FILES, 'title') && !bgmBuffers.title && !bgmFailed.title && !bgmLoading.title) {
      swallow(loadBgmBuffer('title'));
    }
    // title_chime / burst / tap を最先頭にして同時4本デコード
    var ordered = ['title_chime', 'burst', 'tap'];
    for (var i = 0; i < SFX_TIER1.length; i++) {
      if (ordered.indexOf(SFX_TIER1[i]) < 0) ordered.push(SFX_TIER1[i]);
    }
    runPool(ordered, 4, function (id) {
      if (sfxBuffers[id] || sfxFailed[id] || !ctx || ctx.state === 'closed') return;
      return loadSfxBuffer(id, true).catch(function () {});
    }, function () {
      scheduleBackgroundPreload();
      ensureAllDecodedAfterUnlock();
    });
  }

  /** Queue 2（Tier 2 19本 + 他BGM）→ Queue 3（Tier 3 21本）の段階プリロード */
  function scheduleBackgroundPreload() {
    if (bgPreloadStarted || isFileProto || !root.fetch) return;
    bgPreloadStarted = true;
    var otherBgms = ['battle', 'pack', 'boss'];

    function preloadBgmItem(id) {
      if (bgmBuffers[id] || bgmFailed[id]) return;
      if (ctx && ctx.state === 'running') return loadBgmBuffer(id).catch(function () {});
      return prefetchRaw(BGM_FILES[id].url, false).catch(function () {});
    }
    function preloadSfxItem(id) {
      if (sfxBuffers[id] || sfxFailed[id]) return;
      if (ctx && ctx.state === 'running') return loadSfxBuffer(id, false).catch(function () {});
      return prefetchRaw(sfxUrl(id), false).catch(function () {});
    }

    runPool(SFX_TIER2, 3, preloadSfxItem, function () {
      runPool(otherBgms, 2, preloadBgmItem, function () {
        runPool(SFX_TIER3, 2, preloadSfxItem);
      });
    });
  }

  /** ctx が後から running になった際に rawCache 済みの Tier 2/3 SE も順次デコード */
  function ensureAllDecodedAfterUnlock() {
    if (isFileProto || !root.fetch || !ctx || ctx.state !== 'running') return;
    var rest = SFX_TIER2.concat(SFX_TIER3).filter(function (id) {
      return !sfxBuffers[id] && !sfxFailed[id] && !sfxDecoding[id];
    });
    if (rest.length > 0) {
      runPool(rest, 2, function (id) {
        if (sfxBuffers[id] || sfxFailed[id] || !ctx || ctx.state === 'closed') return;
        return loadSfxBuffer(id, false).catch(function () {});
      });
    }
    var otherBgms = ['battle', 'pack', 'boss'].filter(function (id) {
      return !bgmBuffers[id] && !bgmFailed[id] && !bgmLoading[id];
    });
    if (otherBgms.length > 0) {
      runPool(otherBgms, 1, function (id) {
        if (bgmBuffers[id] || bgmFailed[id] || !ctx || ctx.state === 'closed') return;
        return loadBgmBuffer(id).catch(function () {});
      });
    }
  }

  // ───────────── AudioContext 生成・解放・復帰・自動再生 ─────────────
  function flushPendingSfx() {
    if (!ctx || ctx.state !== 'running' || pendingSfxQueue.length === 0) return;
    var q = pendingSfxQueue.splice(0, pendingSfxQueue.length);
    var nowMs = Date.now();
    for (var i = 0; i < q.length; i++) {
      var item = q[i];
      if (nowMs - item.queuedAt <= PENDING_SFX_TTL_MS) {
        playSfx(item.name, item.opts);
      }
    }
  }

  function ensurePlaybackAfterUnlock(fadeSec) {
    if (isHidden() || !ctx || ctx.state === 'closed') return;
    var fade = fadeSec !== undefined ? fadeSec : 0.06;
    if (song) {
      if (song.mode === 'htmlAudio') {
        if (song.isPaused && song.isPaused()) song.resume();
      } else if (song.mode === 'synth') {
        if (ctx.state === 'running') startTimer();
      } else if (song.resume) {
        song.resume();
      }
    } else if (wantedBgm && bgmStartingId !== wantedBgm) {
      if (isFileProto || ctx.state === 'running') {
        startSong(wantedBgm, fade);
      }
    }
  }

  function completeUnlockTransition(source, target) {
    if (!ctx || ctx.state !== 'running' || isHidden()) return;
    unlockPending = false;
    unlockPendingSince = 0;
    unlockPendingEvType = '';
    unlockPendingPhase = '';
    var just = !hasEverUnlocked;
    hasEverUnlocked = true;
    var src = source || pendingUnlockSource || 'statechange';
    var tgt = target !== undefined ? target : pendingUnlockTarget;
    pendingUnlockSource = null;
    pendingUnlockTarget = null;

    ensurePlaybackAfterUnlock(0.06);
    startTier1Decode();
    ensureAllDecodedAfterUnlock();
    flushPendingSfx();
    emitAudioState({ justUnlocked: just, source: src, target: tgt || null });
  }

  function ensureContext() {
    if (ctx && ctx.state !== 'closed') return true;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC || createFails >= 5) return false;
    voices = []; song = null; lastPlayed = {};
    lastPitchSlot = {}; lastVolSign = {};
    duckReqs = []; duckLevel = 1; duckUntil = 0;
    bgmStartingId = null; unlockPending = false; unlockPendingSince = 0;
    unlockPendingEvType = ''; unlockPendingPhase = '';
    try {
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
      noise = { white: makeNoise('white'), pink: makeNoise('pink') };
      bus = buildGraph();
    } catch (e) {
      createFails++;
      try { if (ctx && ctx.close) swallow(ctx.close()); } catch (e2) { /* 無視 */ }
      ctx = null; bus = null;
      warn('音の準備に失敗しました（ゲームは続行します）', e);
      return false;
    }
    ctx.onstatechange = safe('statechange', function () {
      if (!ctx) return;
      if (ctx.state === 'running') {
        unlockPending = false;
        unlockPendingSince = 0;
        unlockPendingEvType = '';
        unlockPendingPhase = '';
        if (isHidden()) {
          swallow(ctx.suspend());
          return;
        }
        if (!hasEverUnlocked) {
          completeUnlockTransition(pendingUnlockSource || 'statechange', pendingUnlockTarget);
          return;
        }
        if (song && song.mode === 'synth') startTimer();
        flushPendingSfx();
        emitAudioState({ justUnlocked: false, source: 'statechange' });
      } else if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        stopTimer();
        emitAudioState({ justUnlocked: false, source: 'statechange' });
      }
    });
    tier1DecodeStarted = false;
    startTier1Decode();
    return true;
  }

  /** 自動再生許可環境での起動即再生（1セッション1回のみ試行） */
  function tryAutoStart() {
    if (autoStartTried || isHidden()) return;
    autoStartTried = true;
    if (!ensureContext()) return;
    if (ctx.state === 'running') {
      if (!hasEverUnlocked) {
        if (autoStartCancelled || pendingUnlockSource === 'gesture') {
          completeUnlockTransition(pendingUnlockSource || 'gesture', pendingUnlockTarget);
        } else {
          completeUnlockTransition('auto', null);
        }
      }
      return;
    }
    if (isFileProto) {
      emitAudioState({ justUnlocked: false, source: 'auto' });
      return;
    }
    if (ctx.state === 'suspended') {
      pendingUnlockSource = 'auto';
      pendingUnlockTarget = null;
      var settled = false;
      var p = null;
      try { p = ctx.resume(); } catch (e) { p = null; }
      if (p && p.then) {
        p.then(safe('autoStartResume', function () {
          settled = true;
          if (ctx && ctx.state === 'running' && !isHidden()) {
            if (!hasEverUnlocked) {
              if (autoStartCancelled || pendingUnlockSource === 'gesture') {
                completeUnlockTransition(pendingUnlockSource || 'gesture', pendingUnlockTarget);
              } else {
                completeUnlockTransition('auto', null);
              }
            }
          } else {
            if (pendingUnlockSource === 'auto') pendingUnlockSource = null;
            emitAudioState({ justUnlocked: false, source: 'auto' });
          }
        }), function () {
          settled = true;
          if (pendingUnlockSource === 'auto') pendingUnlockSource = null;
          emitAudioState({ justUnlocked: false, source: 'auto' });
        });
        // 制限環境では非ジェスチャー resume() が pending のまま止まるため、150ms で案内ピル表示を確定通知
        root.setTimeout(safe('autoStartCheck', function () {
          autoStartCancelled = true;
          if (!settled && !hasEverUnlocked) {
            if (pendingUnlockSource === 'auto') pendingUnlockSource = null;
            emitAudioState({ justUnlocked: false, source: 'auto' });
          }
        }), 150);
      } else {
        if (pendingUnlockSource === 'auto') pendingUnlockSource = null;
        emitAudioState({ justUnlocked: false, source: 'auto' });
      }
    }
  }

  // キャプチャイベント（pointerdown / pointerup / touchstart / touchend / mousedown / click / keydown）で解放。
  // HTTP/HTTPS/PWA では ctx.resume() 解決＆ctx.state === 'running' 確認後に startSong() を開始し先走りレースを根治。
  // press 側の resume() が pending でも release 側（pointerup/touchend/click 等）や別種イベント時は即再試行を許可。
  function unlock(ev) {
    autoStartCancelled = true;
    lastGesture = Date.now();
    if (isHidden() || !ensureContext()) return false;
    var target = ev && ev.target ? ev.target : null;
    var evType = ev && ev.type ? String(ev.type) : '';

    if (ctx.state === 'running') {
      unlockPending = false;
      unlockPendingSince = 0;
      unlockPendingEvType = '';
      unlockPendingPhase = '';
      pendingUnlockSource = null;
      pendingUnlockTarget = null;
      var just = !hasEverUnlocked;
      hasEverUnlocked = true;
      ensurePlaybackAfterUnlock(0.06);
      startTier1Decode();
      ensureAllDecodedAfterUnlock();
      flushPendingSfx();
      if (just) {
        emitAudioState({ justUnlocked: true, source: 'gesture', target: target });
      }
      return true;
    }

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      // file:// の HtmlSong のみジェスチャー同期コールスタック内で play() / startSong() を実行
      if (song && song.mode === 'htmlAudio' && song.isPaused && song.isPaused()) {
        song.resume();
      } else if (isFileProto && wantedBgm && !song && !bgmLoading[wantedBgm] && bgmStartingId !== wantedBgm) {
        startSong(wantedBgm, 0.06);
      } else if (!isFileProto && wantedBgm && has(BGM_FILES, wantedBgm) && !rawCache[BGM_FILES[wantedBgm].url] && !bgmBuffers[wantedBgm]) {
        // HTTP/HTTPS/PWA では先走り startSong をせず、生データ取得だけ最優先で確保しておく
        swallow(prefetchRaw(BGM_FILES[wantedBgm].url, true));
      }

      pendingUnlockSource = 'gesture';
      if (target) pendingUnlockTarget = target;

      var isReleaseEvent = (evType === 'pointerup' || evType === 'touchend' || evType === 'click' || evType === 'keydown' || evType === '');
      var phase = isReleaseEvent ? 'release' : 'press';
      var shouldAttemptResume = !unlockPending
        || (isReleaseEvent && unlockPendingPhase !== 'release')
        || (isReleaseEvent && evType !== unlockPendingEvType)
        || (isReleaseEvent && (Date.now() - unlockPendingSince >= UNLOCK_RETRY_GUARD_MS));
      if (shouldAttemptResume) {
        unlockPending = true;
        unlockPendingSince = Date.now();
        unlockPendingEvType = evType;
        unlockPendingPhase = phase;
        try {
          var s = ctx.createBufferSource();
          s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
          s.connect(ctx.destination);
          s.onended = function () { off(s); };
          s.start(0);
        } catch (e) { /* 無視 */ }
        var p = null;
        try {
          p = ctx.resume();
        } catch (e2) {
          unlockPending = false;
          unlockPendingSince = 0;
          unlockPendingEvType = '';
          unlockPendingPhase = '';
        }
        if (p && p.then) {
          p.then(safe('unlockResume', function () {
            unlockPending = false;
            unlockPendingSince = 0;
            unlockPendingEvType = '';
            unlockPendingPhase = '';
            if (!ctx || ctx.state !== 'running' || isHidden()) return;
            var resolvedTarget = target || pendingUnlockTarget;
            if (!hasEverUnlocked) {
              completeUnlockTransition('gesture', resolvedTarget);
            } else {
              ensurePlaybackAfterUnlock(0.06);
              startTier1Decode();
              ensureAllDecodedAfterUnlock();
              flushPendingSfx();
              emitAudioState({ justUnlocked: false, source: 'gesture', target: resolvedTarget });
            }
          }), function () {
            unlockPending = false;
            unlockPendingSince = 0;
            unlockPendingEvType = '';
            unlockPendingPhase = '';
          });
        } else {
          unlockPending = false;
          unlockPendingSince = 0;
          unlockPendingEvType = '';
          unlockPendingPhase = '';
          if (ctx.state === 'running') {
            completeUnlockTransition('gesture', target || pendingUnlockTarget);
          }
        }
      }
      return true;
    }

    return false;
  }

  function sleep() {
    stopTimer();
    if (song && song.pause) song.pause();
    if (ctx && ctx.state === 'running') swallow(ctx.suspend());
  }
  function wake() {
    if (!ctx || isHidden() || ctx.state === 'closed') return;
    var resumeWork = safe('wakeResume', function () {
      if (!ctx || isHidden() || ctx.state === 'closed') return;
      if (song) {
        if (song.resume) song.resume();
        if (song.mode === 'synth' && ctx.state === 'running') startTimer();
      } else if (wantedBgm && bgmStartingId !== wantedBgm) {
        startSong(wantedBgm, 0.12);
      }
    });
    if (ctx.state !== 'running') {
      var p = null;
      try { p = ctx.resume(); } catch (e) { /* 無視 */ }
      if (p && p.then) p.then(resumeWork, function () { /* 次のユーザータップで unlock() が復帰する */ });
      else if (ctx.state === 'running') resumeWork();
    } else {
      resumeWork();
    }
  }

  function ramp(param, v, sec) {
    var t = ctx.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
    else { var cur = param.value; param.cancelScheduledValues(t); param.setValueAtTime(cur, t); }
    param.linearRampToValueAtTime(v, t + Math.max(0.005, sec));
  }

  // ───────────── 独立ダッキング＆演出ミュート（完全維持） ─────────────
  /**
   * 効果音が鳴る間だけ独立バス(bus.duck)でBGMを下げる（ユーザースライダー bus.bgm には一切触らない）。
   * 各ダッキング要求を個別期限管理し、深い要求終了後は残存する浅い要求レベルへ段階復帰、全要求終了で1.0へ滑らかに復帰。
   */
  function duck(level, at, hold) {
    if (!ctx || !bus) return;
    var now = ctx.currentTime;
    var reqLevel = num(level, 1, 0, 1);
    var rawStart = Math.max(now, num(at, now, 0, 1e9));
    var startAt = rawStart <= now + 0.008 ? now : rawStart;
    var dur = Math.max(0.025, num(hold, 0.05, 0.025, 30));
    var endAt = rawStart + dur;

    duckReqs = duckReqs.filter(function (r) { return r.endAt > now + 1e-4; });
    if (duckReqs.length >= 64) duckReqs.shift();
    duckReqs.push({ level: reqLevel, depth: 1 - reqLevel, startAt: startAt, endAt: endAt });

    var rawTimes = [now];
    var maxEnd = now;
    for (var i = 0; i < duckReqs.length; i++) {
      var req = duckReqs[i];
      if (req.startAt > now + 1e-4) rawTimes.push(req.startAt);
      if (req.endAt > now + 1e-4) {
        rawTimes.push(req.endAt);
        if (req.endAt > maxEnd) maxEnd = req.endAt;
      }
    }
    rawTimes.sort(function (a, b) { return a - b; });
    var times = [rawTimes[0]];
    for (var ti = 1; ti < rawTimes.length; ti++) {
      if (rawTimes[ti] - times[times.length - 1] > 1e-4) times.push(rawTimes[ti]);
    }

    var g = bus.duck.gain;
    var cur = num(g.value, 1, 0, 1);
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
    else { g.cancelScheduledValues(now); g.setValueAtTime(cur, now); }

    var prevTarget = null;
    var nowTarget = 1;
    for (var bi = 0; bi < times.length; bi++) {
      var t = times[bi];
      var minLvl = 1;
      for (var ri = 0; ri < duckReqs.length; ri++) {
        var r = duckReqs[ri];
        if (r.startAt <= t + 1e-4 && r.endAt > t + 1e-4) {
          if (r.level < minLvl) minLvl = r.level;
        }
      }
      if (bi === 0) {
        nowTarget = minLvl;
        var initTau = minLvl <= cur + 1e-3 ? 0.015 : (0.14 + 0.025 * Math.min(1, Math.max(0, 1 - cur)));
        g.setTargetAtTime(minLvl, t, initTau);
        prevTarget = minLvl;
      } else if (Math.abs(minLvl - prevTarget) > 1e-4) {
        var tau = minLvl < prevTarget ? 0.015 : (0.14 + 0.025 * Math.min(1, Math.max(0, 1 - prevTarget)));
        g.setTargetAtTime(minLvl, t, tau);
        prevTarget = minLvl;
      }
    }

    duckLevel = nowTarget;
    duckUntil = maxEnd;

    if (song && song.applyDuck) {
      song.applyDuck(reqLevel, dur, Math.max(0, startAt - now));
    }
  }

  /** 演出専用の一時BGMミュート（settings / localStorage には一切触らない） */
  function setDramaMute(active, fadeSec, opts) {
    var on = !!active;
    var o = opts && typeof opts === 'object' ? opts : {};
    var fade = num(fadeSec, 0.025, 0.005, 3);
    dramaMuted = on;

    if (dramaTimer !== null) {
      root.clearTimeout(dramaTimer);
      dramaTimer = null;
    }

    if (bus && bus.drama && ctx && ctx.state !== 'closed') {
      ramp(bus.drama.gain, on ? 0 : 1, fade);
    }
    if (song && song.syncVolume) song.syncVolume();

    if (on && o.autoReleaseSec !== false) {
      var relSec = num(o.autoReleaseSec, 6.0, 0.2, 30);
      dramaTimer = root.setTimeout(safe('dramaAutoRelease', function () {
        dramaTimer = null;
        if (dramaMuted) setDramaMute(false, 0.25);
      }), Math.round(relSec * 1000));
    }
    return dramaMuted;
  }

  // ───────────── 新SEサンプラーボイス（SampleVoice）＋超軽量即応フォールバック ─────────────
  function SampleVoice(name, t0, pitch, volume, pan, prio) {
    this.name = name;
    this.t0 = t0;
    this.pitch = pitch;
    this.volume = volume;
    this.prio = prio || 2;
    this.nodes = [];
    this.sources = [];
    this.waitTimers = [];
    this.live = 0;
    this.end = t0;
    this.dead = false;
    this.stopped = false;
    // 新SE .m4a はマスタリング済み空間余韻を含むため bus.reverb へは送らず bus.sfx 直結
    this.out = this.keep(gainNode(volume));
    this.panOut = this.keep(panNode(pan));
    this.out.connect(this.panOut);
    this.panOut.connect(bus.sfx);
  }
  SampleVoice.prototype = {
    keep: function (n) { this.nodes.push(n); return n; },
    run: function (src, t, end, offset) {
      var self = this;
      this.sources.push(src);
      this.keep(src);
      this.live++;
      this.end = Math.max(this.end, end);
      src.onended = function () { if (--self.live <= 0) self.dispose(); };
      if (offset === undefined) src.start(t); else src.start(t, offset);
      src.stop(end);
    },
    dispose: function () {
      if (this.dead) return;
      this.dead = true;
      for (var wi = 0; wi < this.waitTimers.length; wi++) root.clearTimeout(this.waitTimers[wi]);
      this.waitTimers = [];
      this.nodes.forEach(off);
      this.nodes = [];
      this.sources = [];
      var i = voices.indexOf(this);
      if (i >= 0) voices.splice(i, 1);
    },
    stop: function (fade) {
      if (this.dead || !ctx) return;
      this.stopped = true;
      for (var wi = 0; wi < this.waitTimers.length; wi++) root.clearTimeout(this.waitTimers[wi]);
      this.waitTimers = [];
      if (this.sources.length === 0) {
        this.dispose();
        return;
      }
      var t = ctx.currentTime, f = fade || 0.02;
      ramp(this.out.gain, 0, f);
      this.sources.forEach(function (s) { try { s.stop(t + f + 0.01); } catch (e) { /* 停止済み */ } });
      var i = voices.indexOf(this);
      if (i >= 0) voices.splice(i, 1);
    },
    /** サンプラー1レイヤー予約。未デコード時は最大350msだけ本物 .m4a のデコード完了を待ち、失敗・超過時のみフォールバック */
    layer: function (sfxId, opt) {
      var self = this;
      var o = opt && typeof opt === 'object' ? opt : {};
      var at = num(o.at, 0, 0, 12);
      var t = this.t0 + at;
      var rate = num(this.pitch * num(o.rate, 1, 0.25, 4), 1, 0.25, 4);
      var meta = SFX_META[sfxId];
      var layerGain = num(o.g, 1, 0, 4) * (meta ? meta.vol : 1);
      var layerPan = num(o.pan, 0, -1, 1);

      function playDecodedBuffer(b, startTime) {
        var src = ctx.createBufferSource();
        src.buffer = b;
        if (src.playbackRate) src.playbackRate.value = rate;
        var g = self.keep(gainNode(layerGain));
        var p = self.keep(panNode(layerPan));
        src.connect(g);
        g.connect(p);
        p.connect(self.out);
        var playDur = Math.max(0.03, (b.duration || 0.15) / rate);
        self.run(src, startTime, startTime + playDur + 0.02);
      }

      var buf = sfxBuffers[sfxId];
      if (buf) {
        playDecodedBuffer(buf, t);
        return;
      }

      // 未デコードならボイスを生かしたまま loadSfxBuffer 完了を最大350ms待機し、本物 .m4a を即再生
      if (has(SFX_META, sfxId) && !sfxFailed[sfxId] && !isFileProto && root.fetch) {
        var settled = false;
        var waitTimer = null;
        self.live++;
        self.end = Math.max(self.end, t + 0.40 + Math.max(0.15, (meta ? meta.dur : 0.25) / rate));

        function clearWaitTimer() {
          if (waitTimer !== null) {
            root.clearTimeout(waitTimer);
            var ti = self.waitTimers.indexOf(waitTimer);
            if (ti >= 0) self.waitTimers.splice(ti, 1);
            waitTimer = null;
          }
        }
        function fallbackAndRelease() {
          if (settled) return;
          settled = true;
          clearWaitTimer();
          if (!self.dead && !self.stopped && ctx && ctx.state === 'running') {
            var fbAt = Math.max(at, (ctx.currentTime + 0.002) - self.t0);
            playEmergencyFallback(self, meta ? meta.cat : 'ui_click', {
              at: fbAt,
              g: layerGain * 0.45,
              rate: rate,
              pan: layerPan
            });
          }
          if (--self.live <= 0) self.dispose();
        }

        waitTimer = root.setTimeout(safe('sfxDecodeWaitTimeout', fallbackAndRelease), 350);
        self.waitTimers.push(waitTimer);

        loadSfxBuffer(sfxId, true).then(safe('sfxDecodeWaitResolve', function (decoded) {
          if (settled) return;
          settled = true;
          clearWaitTimer();
          if (decoded && !self.dead && !self.stopped && ctx && ctx.state === 'running') {
            var playAt = Math.max(t, ctx.currentTime + 0.002);
            playDecodedBuffer(decoded, playAt);
          }
          if (--self.live <= 0) self.dispose();
        }), safe('sfxDecodeWaitReject', fallbackAndRelease));
        return;
      }

      playEmergencyFallback(this, meta ? meta.cat : 'ui_click', {
        at: at,
        g: layerGain * 0.45,
        rate: rate,
        pan: layerPan
      });
    }
  };

  /** 未デコード時・エラー時の超軽量即応フォールバック（6カテゴリのみ・無音回避用） */
  function playEmergencyFallback(v, cat, opt) {
    if (!ctx || !noise || v.dead) return;
    var o = opt || {};
    var t = v.t0 + (o.at || 0);
    var gMul = num(o.g, 0.45, 0.02, 2);
    var rate = num(o.rate, 1, 0.4, 2.5);
    var pan = num(o.pan, 0, -1, 1);

    function emitTone(type, f0, f1, dt, dur, amp, atOff) {
      var st = t + (atOff || 0);
      var osc = ctx.createOscillator();
      var g = v.keep(ctx.createGain());
      var p = v.keep(panNode(pan));
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, f0), st);
      if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), st + Math.max(0.01, dt || dur));
      g.gain.setValueAtTime(EPS, st);
      g.gain.linearRampToValueAtTime(amp * gMul, st + 0.002);
      g.gain.exponentialRampToValueAtTime(EPS, st + dur);
      osc.connect(g); g.connect(p); p.connect(v.out);
      v.run(osc, st, st + dur + 0.015);
    }
    function emitNoise(bufKind, freq, q, dur, amp, atOff) {
      var st = t + (atOff || 0);
      var src = ctx.createBufferSource();
      src.buffer = noise[bufKind || 'white'];
      src.loop = true;
      var flt = v.keep(filterNode('bandpass', freq, q || 1.8));
      var g = v.keep(ctx.createGain());
      var p = v.keep(panNode(pan));
      g.gain.setValueAtTime(EPS, st);
      g.gain.linearRampToValueAtTime(amp * gMul, st + 0.002);
      g.gain.exponentialRampToValueAtTime(EPS, st + dur);
      src.connect(flt); flt.connect(g); g.connect(p); p.connect(v.out);
      v.run(src, st, st + dur + 0.015, rnd(0, 1.5));
    }

    switch (cat) {
      case 'ui_chime':
        emitTone('triangle', 587.3 * rate, 587.3 * rate, 0.06, 0.09, 0.55, 0);
        emitTone('sine', 880 * rate, 880 * rate, 0.14, 0.18, 0.5, 0.032);
        break;
      case 'card':
        emitNoise('white', 2400 * rate, 1.6, 0.075, 0.65, 0);
        emitTone('sine', 220, 95, 0.04, 0.055, 0.45, 0.055);
        break;
      case 'impact':
        emitTone('sine', 165, 46, 0.12, 0.22, 0.85, 0);
        emitNoise('pink', 1100, 1.0, 0.16, 0.65, 0);
        break;
      case 'sparkle':
        emitTone('sine', 1174.7 * rate, 1174.7 * rate, 0.12, 0.20, 0.42, 0);
        emitTone('sine', 1760 * rate, 1760 * rate, 0.16, 0.24, 0.36, 0.04);
        break;
      case 'fanfare':
        emitTone('triangle', 587.3, 587.3, 0.24, 0.34, 0.42, 0);
        emitTone('triangle', 740.0, 740.0, 0.24, 0.36, 0.38, 0.04);
        emitTone('triangle', 880.0, 880.0, 0.28, 0.42, 0.42, 0.08);
        break;
      default: // ui_click
        emitTone('triangle', 600 * rate, 720 * rate, 0.025, 0.04, 0.55, 0);
        emitNoise('white', 3000 * rate, 2.2, 0.012, 0.4, 0);
        break;
    }
  }

  // ───────────── file:// 環境向け HTMLAudioElement SE プール再生 ─────────────
  function getHtmlSfxElement(sfxId) {
    var pool = htmlSfxPools[sfxId];
    if (!pool) {
      pool = { els: [], idx: 0 };
      htmlSfxPools[sfxId] = pool;
    }
    // 停止中（paused または ended）の要素を優先再利用
    for (var i = 0; i < pool.els.length; i++) {
      var cand = pool.els[i];
      if (cand && (cand.paused || cand.ended)) return cand;
    }
    if (pool.els.length < HTML_SFX_POOL_SIZE) {
      var el = new root.Audio(sfxUrl(sfxId));
      el.preload = 'auto';
      pool.els.push(el);
      return el;
    }
    var picked = pool.els[pool.idx % pool.els.length];
    pool.idx = (pool.idx + 1) % pool.els.length;
    return picked;
  }

  function HtmlSfxVoice(name, t0, pitch, volume, pan, prio) {
    this.name = name;
    this.t0 = t0;
    this.pitch = pitch;
    this.volume = volume;
    this.pan = pan;
    this.prio = prio || 2;
    this.timers = [];
    this.playingEls = [];
    this.end = t0;
    this.dead = false;
    this.cleanupTimer = null;
  }
  HtmlSfxVoice.prototype = {
    scheduleCleanup: function () {
      var self = this;
      if (this.cleanupTimer !== null) { root.clearTimeout(this.cleanupTimer); this.cleanupTimer = null; }
      var now = ctx ? ctx.currentTime : 0;
      var waitMs = Math.max(80, Math.round((this.end - now + 0.08) * 1000));
      this.cleanupTimer = root.setTimeout(function () {
        self.cleanupTimer = null;
        self.dispose();
      }, waitMs);
    },
    dispose: function () {
      if (this.dead) return;
      this.dead = true;
      for (var i = 0; i < this.timers.length; i++) root.clearTimeout(this.timers[i]);
      this.timers = [];
      if (this.cleanupTimer !== null) { root.clearTimeout(this.cleanupTimer); this.cleanupTimer = null; }
      this.playingEls = [];
      var idx = voices.indexOf(this);
      if (idx >= 0) voices.splice(idx, 1);
    },
    stop: function () {
      if (this.dead) return;
      for (var i = 0; i < this.timers.length; i++) root.clearTimeout(this.timers[i]);
      this.timers = [];
      for (var j = 0; j < this.playingEls.length; j++) {
        try { this.playingEls[j].pause(); } catch (e) { /* 無視 */ }
      }
      this.playingEls = [];
      this.dispose();
    },
    layer: function (sfxId, opt) {
      var self = this;
      var o = opt && typeof opt === 'object' ? opt : {};
      var at = num(o.at, 0, 0, 12);
      var meta = SFX_META[sfxId];
      var rate = num(this.pitch * num(o.rate, 1, 0.25, 4), 1, 0.5, 2.0);
      var layerGain = num(o.g, 1, 0, 4) * (meta ? meta.vol : 1);
      var estDur = ((meta ? meta.dur : 0.25) / rate) + 0.04;
      this.end = Math.max(this.end, this.t0 + at + estDur);
      this.scheduleCleanup();

      var now = ctx ? ctx.currentTime : 0;
      var delayMs = Math.max(0, Math.round(((this.t0 - now) + at) * 1000));

      function fire() {
        if (self.dead || settings.muted || isHidden()) return;
        var el = null;
        try {
          el = getHtmlSfxElement(sfxId);
          el.volume = num(curve(settings.master) * curve(settings.sfx) * self.volume * layerGain, 0, 0, 1);
          if ('preservesPitch' in el) el.preservesPitch = false;
          try { el.playbackRate = rate; } catch (e1) { /* 非対応端末は無視 */ }
          try { el.currentTime = 0; } catch (e2) { /* 無視 */ }
          self.playingEls.push(el);
          var pr = el.play();
          if (pr && pr.catch) {
            pr.catch(function () {
              // 失敗時のみ超軽量WebAudioフォールバックで無音回避
              if (!self.dead && ctx && bus && ctx.state === 'running') {
                var fv = new SampleVoice(self.name, ctx.currentTime + 0.002, 1, self.volume, self.pan, self.prio);
                playEmergencyFallback(fv, meta ? meta.cat : 'ui_click', { at: 0, g: layerGain * 0.45, rate: rate, pan: o.pan || 0 });
                voices.push(fv);
              }
            });
          }
        } catch (e3) {
          if (!self.dead && ctx && bus && ctx.state === 'running') {
            var fv2 = new SampleVoice(self.name, ctx.currentTime + 0.002, 1, self.volume, self.pan, self.prio);
            playEmergencyFallback(fv2, meta ? meta.cat : 'ui_click', { at: 0, g: layerGain * 0.45, rate: rate, pan: o.pan || 0 });
            voices.push(fv2);
          }
        }
      }

      if (delayMs <= 4) {
        fire();
      } else {
        var tid = root.setTimeout(fire, delayMs);
        this.timers.push(tid);
      }
    }
  };

  // ───────────── 複合SE・オプション付きSE ディスパッチャ（全57論理名・設計書3.4節準拠） ─────────────
  function resolveSfxSpec(name, o) {
    if (name === 'hit_impact') {
      var tr = String(o.tier || 'normal').toLowerCase();
      if (tr !== 'weak' && tr !== 'critical' && tr !== 'overdrive') tr = 'normal';
      var defMs = tr === 'overdrive' ? 160 : tr === 'critical' ? 140 : tr === 'weak' ? 115 : 75;
      var hs = num(o.hitStopMs, defMs, 0, 400) / 1000;
      return {
        prio: tr === 'overdrive' ? 4 : tr === 'critical' ? 3 : 2,
        vary: 'vol',
        gap: SAME_SFX_GAP,
        duck: tr === 'overdrive' ? [0.10, 1.10] : tr === 'critical' ? [0.28, 0.65] : tr === 'weak' ? [0.45, 0.45] : [0.78, 0.22],
        hold: hs + (tr === 'overdrive' ? 0.95 : tr === 'critical' ? 0.55 : tr === 'weak' ? 0.38 : 0.18)
      };
    }
    if (name === 'pack_rip') {
      if (o.progress !== undefined) {
        return { prio: 2, vary: 'soft', gap: 0.024, duck: [0.92, 0.05], hold: 0.05 };
      }
      return { prio: 2, vary: 'soft', gap: SAME_SFX_GAP, duck: [0.70, 0.25], hold: 0.25 };
    }
    if (name === 'roulette') {
      if (o.mode === 'tick') {
        return { prio: 1, vary: 'soft', gap: SAME_SFX_GAP, duck: [0.92, 0.05], hold: 0.05 };
      }
      var rDur = num(o.duration, 2.4, 0.5, 6);
      return { prio: 2, vary: false, gap: SAME_SFX_GAP, duck: [0.72, rDur + 0.30], hold: rDur + 0.30 };
    }
    if (name === 'shuffle_spin') {
      var isStep = o.step !== undefined;
      return { prio: 1, vary: 1, gap: SAME_SFX_GAP, duck: [0.85, isStep ? 0.12 : 0.45], hold: isStep ? 0.12 : 0.45 };
    }
    if (name === 'card_flip') {
      return { prio: 1, vary: 1, gap: SAME_SFX_GAP, duck: [0.88, 0.10], hold: 0.10 };
    }
    if (name === 'boss_summon') {
      return { prio: 4, vary: false, gap: SAME_SFX_GAP, duck: [0.12, 2.00], hold: 2.00 };
    }
    if (name === 'kira_up') {
      return { prio: 3, vary: 'vol', gap: SAME_SFX_GAP, duck: [0.58, 0.65], hold: 0.65 };
    }
    if (name === 'count_tick') {
      return { prio: 1, vary: 'vol', gap: 0.022, duck: false, hold: 0 };
    }
    var m = SFX_META[name];
    return {
      prio: m ? m.prio : 2,
      vary: m ? m.vary : false,
      gap: m && m.gap !== undefined ? m.gap : SAME_SFX_GAP,
      duck: m ? m.duck : false,
      hold: m && m.duck ? m.duck[1] : 0
    };
  }

  function scheduleSfxLayers(v, name, o) {
    // 1) hit_impact（2フェーズ＋6属性＋コンボBGMスケール追従）
    if (name === 'hit_impact') {
      var tr = String(o.tier || 'normal').toLowerCase();
      if (tr !== 'weak' && tr !== 'critical' && tr !== 'overdrive') tr = 'normal';
      var defMs = tr === 'overdrive' ? 160 : tr === 'critical' ? 140 : tr === 'weak' ? 115 : 75;
      var hs = num(o.hitStopMs, defMs, 0, 400) / 1000;
      var combo = Math.round(num(o.combo, 1, 1, 12));
      var ms = getActiveMusicScale();
      var semis = ms.active
        ? scaleStepSemis(ms.scale, Math.min(combo - 1, 5), 10)
        : COMBO_SEMIS[Math.min(combo - 1, COMBO_SEMIS.length - 1)];

      // Phase 1 (at = 0): 接触瞬間（最大+3半音）
      var contactRate = Math.pow(2, Math.min(3, semis * 0.45) / 12);
      v.layer('hit_contact', { at: 0, rate: contactRate, g: 1.0 });

      // Phase 2 (at = hs): ティア別本体（胴鳴り痩せ防止で semis * 0.30）
      var bodyRate = Math.pow(2, (semis * 0.30) / 12);
      v.layer('hit_' + tr, { at: hs, rate: bodyRate, g: 1.0 });

      // 6属性重ね
      var elem = o.element ? String(o.element).toLowerCase() : '';
      if (elem && has(ELEMENTS, elem)) {
        var elAt = tr === 'normal' ? 0.01 : tr === 'overdrive' ? hs + 0.02 : hs + 0.015;
        var elG = tr === 'normal' ? 0.38 : tr === 'weak' ? 0.55 : tr === 'critical' ? 0.62 : 0.72;
        v.layer(elem, { at: elAt, g: elG });
      }

      // コンボ輝き (combo >= 2)
      if (combo >= 2) {
        var spSemi = scaleStepSemis(ms.scale, Math.min(combo - 2, 5), 10);
        v.layer('kira_sparkle', {
          at: hs + 0.025,
          rate: Math.pow(2, spSemi / 12),
          g: 0.36 + Math.min(combo, 5) * 0.05
        });
      }
      return;
    }

    // 2) pack_rip（progress あり: pack_tear_grain / 完了時: pack_rip 本体）
    if (name === 'pack_rip') {
      if (o.progress !== undefined) {
        var p = num(o.progress, 0, 0, 1);
        v.layer('pack_tear_grain', { at: 0, rate: 0.88 + 0.32 * p, pan: -0.6 + 1.2 * p, g: 1.0 });
      } else {
        v.layer('pack_rip', { at: 0, g: 1.0 });
      }
      return;
    }

    // 3) roulette（mode: 'tick' 単発 / 通常時 減速連打＋roulette_stop）
    if (name === 'roulette') {
      if (o.mode === 'tick') {
        v.layer('roulette_tick', { at: 0, g: 1.0 });
        return;
      }
      var dur = num(o.duration, 2.4, 0.5, 6);
      var n = Math.round(6 + dur * 8);
      for (var ri = 0; ri < n; ri++) {
        var rat = dur * (1 - Math.sqrt(1 - ri / n));
        v.layer('roulette_tick', {
          at: rat,
          rate: 0.96 + 0.22 * (ri / n),
          pan: 0.25 * Math.sin(rat * 9),
          g: 0.95
        });
      }
      v.layer('roulette_stop', { at: dur, g: 1.0 });
      return;
    }

    // 4) shuffle_spin（step 単発 / 5連一括）
    if (name === 'shuffle_spin') {
      var pat = o.pattern;
      function calcPan(idx) {
        if (pat === 'cross') return idx % 2 ? 0.65 : -0.65;
        if (pat === 'wave') return Math.sin(idx * 1.35) * 0.7;
        return -0.65 + 0.325 * Math.min(4, idx);
      }
      if (o.step !== undefined) {
        var st = Math.round(num(o.step, 0, 0, 7));
        v.layer('card_slide', { at: 0, rate: Math.pow(2, (st * 0.7) / 12), pan: calcPan(st), g: 1.0 });
        if (st >= 4) v.layer('card_flip', { at: 0.055, g: 0.82 });
        return;
      }
      for (var si = 0; si < 5; si++) {
        v.layer('card_slide', { at: si * 0.072, rate: Math.pow(2, (si * 0.7) / 12), pan: calcPan(si), g: 1.0 });
      }
      v.layer('card_flip', { at: 0.37, g: 0.88 });
      return;
    }

    // 5) card_flip（rarity 連動 kira_sparkle 重ね）
    if (name === 'card_flip') {
      v.layer('card_flip', { at: 0, g: 1.0 });
      var r = o.rarity;
      var rTier = 0;
      if (typeof r === 'string') {
        var ru = r.toUpperCase();
        if (ru === 'LR' || ru === 'BOSS' || ru === 'UR') rTier = 3;
        else if (ru === 'SSR') rTier = 2;
        else if (ru === 'SR' || ru === 'R') rTier = 1;
      } else if (typeof r === 'number' && r >= 2) {
        rTier = r >= 5 ? 3 : r >= 4 ? 2 : 1;
      }
      if (rTier === 1) {
        v.layer('kira_sparkle', { at: 0.065, g: 0.35, rate: 1.0 });
      } else if (rTier === 2) {
        v.layer('kira_sparkle', { at: 0.065, g: 0.52, rate: Math.pow(2, 2 / 12) });
      } else if (rTier >= 3) {
        v.layer('kira_sparkle', { at: 0.065, g: 0.68, rate: Math.pow(2, 4 / 12) });
        v.layer('kira_sparkle', { at: 0.11, g: 0.42, rate: Math.pow(2, 7 / 12) });
      }
      return;
    }

    // 6) boss_summon（element 属性重ね）
    if (name === 'boss_summon') {
      v.layer('boss_summon', { at: 0, g: 1.0 });
      var bElem = o.element ? String(o.element).toLowerCase() : '';
      if (bElem && has(ELEMENTS, bElem)) {
        v.layer(bElem, { at: 0.32, g: 0.58 });
      }
      return;
    }

    // 7) kira_up（level 1..5 連動ピッチ・音量・kira_sparkle 重ね）
    if (name === 'kira_up') {
      var lv = Math.round(num(o.level, 2, 1, 5));
      v.layer('kira_up', {
        at: 0,
        rate: Math.pow(2, ((lv - 2) * 0.65) / 12),
        g: 0.86 + (lv - 1) * 0.06
      });
      if (lv >= 3) {
        v.layer('kira_sparkle', {
          at: 0.15,
          g: 0.35 + lv * 0.06,
          rate: Math.pow(2, ((lv - 2) * 1.0) / 12)
        });
      }
      if (lv === 5) {
        v.layer('kira_sparkle', {
          at: 0.28,
          g: 0.48,
          rate: Math.pow(2, (((lv - 2) * 1.0) + 5) / 12)
        });
      }
      return;
    }

    // 8) count_tick（COUNT_TICK_BASE_MIDI = 74 基準で BGM スケール追従 playbackRate）
    if (name === 'count_tick') {
      var cp = num(o.progress, 0, 0, 1);
      var cms = getActiveMusicScale();
      var cRate;
      if (cms.active) {
        var cStep = Math.round(cp * 5); // 0..5段をBGMスケール上で上昇
        var targetMidi = scaleMidi(cms.keyRoot, cms.scale, cStep, 1);
        cRate = Math.pow(2, (targetMidi - COUNT_TICK_BASE_MIDI) / 12);
      } else {
        cRate = Math.pow(2, (5 * cp) / 12);
      }
      cRate = num(cRate, 1, 0.65, 1.75);
      v.layer('count_tick', { at: 0, rate: cRate, g: 1.0 });
      return;
    }

    // 9) その他41論理SE＋新規 title_chime＋部品SEの直接1対1再生
    v.layer(name, { at: 0, g: 1.0 });
  }

  var NO_SOUND = { ok: false, duration: 0, stop: function () {} };

  /** 終了済みボイスを掃除し、上限超過時は最低優先度（同優先度なら最古）のボイスを間引く */
  function evictVoiceIfNeeded(newPrio, now) {
    for (var k = voices.length - 1; k >= 0; k--) {
      if (voices[k].end <= now) voices[k].dispose();
    }
    while (voices.length >= MAX_VOICES) {
      var victimIdx = -1;
      var lowestPrio = Infinity;
      for (var i = 0; i < voices.length; i++) {
        if (voices[i].prio < lowestPrio) {
          lowestPrio = voices[i].prio;
          victimIdx = i;
        }
      }
      if (victimIdx < 0 || lowestPrio > newPrio) return false;
      voices[victimIdx].stop(0.015);
    }
    return true;
  }

  function playSfx(name, opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    if (typeof name !== 'string' || !VALID_SFX_MAP[name]) { warn('知らない効果音: ' + String(name)); return NO_SOUND; }
    if (settings.muted || isHidden()) return NO_SOUND;
    if (!ctx || ctx.state === 'closed') return NO_SOUND;

    // 初回タップ直後に ctx.state !== 'running' の場合は最大2件・350ms以内を退避し running 到達 0ms 後に即発火
    if (ctx.state !== 'running') {
      if (Date.now() - lastGesture <= 350 && !isFileProto) {
        if (pendingSfxQueue.length >= PENDING_SFX_MAX) pendingSfxQueue.shift();
        var copiedOpts = {};
        Object.keys(o).forEach(function (k) { copiedOpts[k] = o[k]; });
        pendingSfxQueue.push({ name: name, opts: copiedOpts, queuedAt: Date.now() });
        return { ok: true, duration: 0.25, stop: function () {} };
      }
      if (Date.now() - lastGesture > 1000 || voices.length >= 4) return NO_SOUND;
    }

    var spec = resolveSfxSpec(name, o);
    var now = ctx.currentTime;
    var delay = num(o.delay, 0, 0, 10);
    var t0 = now + 0.004 + delay;
    if (has(lastPlayed, name) && Math.abs(t0 - lastPlayed[name]) < spec.gap) return NO_SOUND;
    lastPlayed[name] = t0;

    if (!evictVoiceIfNeeded(spec.prio, now)) return NO_SOUND;

    // 反マシンガン＆有機的揺らぎ
    var pitchSpread = 1;
    var volJitter = 1;
    if (spec.vary === 1) {
      pitchSpread = nextPitchSpread(name, name === 'tap' ? 0.72 : 0.65);
      volJitter = nextVolJitter(name, 1.2);
    } else if (spec.vary === 'soft') {
      pitchSpread = nextPitchSpread(name, 0.25);
      volJitter = nextVolJitter(name, 1.2);
    } else if (spec.vary === 'vol') {
      volJitter = nextVolJitter(name, 1.2);
    }

    var pitch = num(o.pitch, 1, 0.25, 4) * pitchSpread;
    var vol = num(o.volume, 1, 0, 2) * volJitter;
    var pan = num(o.pan, 0, -1, 1);

    var useHtmlPool = isFileProto && !!root.Audio;
    var v = useHtmlPool
      ? new HtmlSfxVoice(name, t0, pitch, vol, pan, spec.prio)
      : new SampleVoice(name, t0, pitch, vol, pan, spec.prio);

    try {
      scheduleSfxLayers(v, name, o);
    } catch (e) {
      v.stop(0.005);
      v.dispose();
      throw e;
    }
    voices.push(v);

    if (o.duck !== false && spec.duck !== false && spec.duck) {
      duck(num(o.duck, spec.duck[0], 0, 1), t0, spec.hold || spec.duck[1]);
    }
    return {
      ok: true,
      duration: Math.max(0.03, v.end - now),
      stop: safe('stop', function () { v.stop(0.04); })
    };
  }

  /** ヒットストップ連動打撃レイヤー公開API */
  function playHit(opts) {
    return playSfx('hit_impact', opts && typeof opts === 'object' ? opts : {});
  }

  // ───────────── BGMの譜面（フォールバック用内蔵シンセ・完全維持） ─────────────
  var SONGS = {
    title: {
      bpm: 118, gain: 0.78,
      chords: 'C G/B Am7 Em7 Fmaj7 C/E Dm7 G7 C G/B Am7 Em7 Fmaj7 C/E Dm7 G7',
      lead: ['E5 . G5 C6 B5 G5 E5 .', 'D5 . G5 B5 A5 G5 D5 .', 'C5 E5 G5 A5 G5 E5 C5 D5', 'E5 G5 B5 _ G5 _ . .',
        'A5 . A5 C6 B5 A5 G5 F5', 'G5 _ E5 G5 C6 _ _ .', 'A5 F5 D5 F5 A5 _ C6 A5', 'B5 _ G5 A5 B5 _ D6 _',
        'C6 _ B5 C6 G5 _ E5 G5', 'B5 _ A5 B5 G5 _ D5 .', 'A5 _ G5 A5 E5 _ C5 E5', 'G5 _ B5 _ E5 _ _ .',
        'F5 A5 C6 A5 F5 A5 C6 E6', 'C6 _ G5 _ E5 G5 C6 .', 'D6 _ C6 A5 F5 _ A5 C6', 'B5 _ D6 _ G5 A5 B5 D6'],
      leadSound: { type: 'square', det: [-5, 5], g: 0.12, a: 0.008, s: 0.5, r: 0.12, lp: 2400, pan: 0.1 },
      arp: { seq: [0, 2, 3, 4, 3, 2, 0, 2, 3, 4, 5, 4, 3, 2, 3, 2], type: 'triangle', g: 0.15, d: 0.1, pan: -0.38, oct: 0 },
      bass: { pat: 'r...r...r...r.o.', type: 'triangle', g: 0.4, lp: 520, sub: 0.2 },
      pad: { pat: 'x.......x.......', g: 0.045, lp: 1300, len: 7 },
      kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.o.', fill: '....x.......x.xx', drum: 0.8
    },
    battle: {
      bpm: 144, gain: 0.76,
      chords: 'Dm Dm Bb C Dm Dm Gm A7 Bb C Am Dm Gm A7 Bb C>A7',
      lead: ['D5 . D5 F5 . E5 D5 A4', 'D5 . F5 A5 _ G5 F5 E5', 'D5 . D5 F5 . G5 F5 D5', 'E5 . G5 C5 _ _ E5 .',
        'D5 . D5 F5 . E5 D5 A4', 'D5 F5 A5 D6 _ C6 A5 .', 'Bb5 . A5 G5 _ D5 G5 Bb5', 'A5 _ _ G5 E5 _ C#5 E5',
        'F5 F5 G5 A5 _ G5 F5 .', 'E5 E5 F5 G5 _ E5 C5 .', 'E5 E5 G5 A5 _ C6 A5 G5', 'A5 _ F5 _ D5 _ _ .',
        'G5 G5 A5 Bb5 _ A5 G5 D5', 'E5 _ G5 _ A5 _ C#6 _', 'D6 _ C6 Bb5 _ A5 Bb5 F5', 'G5 _ E5 G5 A5 _ C#6 E6'],
      leadSound: { type: 'sawtooth', det: [-7, 7], g: 0.13, a: 0.005, s: 0.65, r: 0.09, lp: 3400, pan: 0.05 },
      bass: { pat: 'rorrorrorrorrror', type: 'sawtooth', g: 0.34, lp: 850, lpTo: 260, sub: 0.18 },
      pad: { pat: 'x.....x.....x...', g: 0.075, lp: 1700, len: 2.5 },
      kick: 'x..x..x.x.x...x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hat2: 'x.o.x.o.x.o.x.o.', fill: '....x..xx.xxxxxx', drum: 1
    },
    boss: {
      bpm: 160, gain: 0.74,
      chords: 'Em F Em F>G Am Em F B7 C D Bm Em C D Em>D B7',
      lead: ['E5 _ _ . B4 _ E5 _', 'F5 _ _ . C5 _ F5 _', 'E5 _ G5 _ B5 _ A5 G5', 'A5 _ F5 _ G5 _ D5 _',
        'C5 _ E5 _ A5 _ _ G5', 'B5 _ G5 _ E5 _ _ .', 'A5 _ C6 _ F5 _ A5 _', 'B5 _ A5 _ F#5 _ D#5 _',
        'G5 . G5 E5 G5 _ C6 _', 'A5 . A5 F#5 A5 _ D6 _', 'B5 _ D6 _ F#5 _ B5 _', 'G5 _ _ F#5 E5 _ _ .',
        'C6 _ B5 C6 G5 _ E5 G5', 'D6 _ C6 D6 A5 _ F#5 A5', 'E6 _ _ B5 D6 _ A5 _', 'B5 _ D#6 _ F#6 _ _ .'],
      leadSound: { type: 'sawtooth', det: [-9, 9], g: 0.13, a: 0.006, s: 0.75, r: 0.1, lp: 4200, pan: 0, vib: 14, high: 0.025 },
      arp: { seq: [0, 2, 3, 2, 1, 2, 3, 2, 0, 2, 3, 2, 1, 2, 4, 2], type: 'sawtooth', g: 0.085, d: 0.08, pan: 'alt', oct: 0, lp: 2400 },
      bass: { pat: 'r.rrr.rrr.rrr.rr', type: 'sawtooth', g: 0.36, lp: 620, sub: 0.26 },
      pad: { pat: 'x...............', g: 0.06, lp: 1200, len: 14 },
      kick: 'x.x...xxx.x..xx.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', hat2: 'x.oxx.oxx.oxx.ox', fill: 'x.x.x.xxx.xxxxxx', drum: 1,
      stab: 4
    },
    pack: {
      bpm: 126, gain: 0.80,
      chords: 'Fmaj7 G Em7 Am7 Fmaj7 G Am7 G7',
      lead: ['A5 . C6 . E6 _ C6 .', 'B5 . D6 . G5 _ . .', 'G5 . B5 . E6 _ D6 B5', 'C6 _ _ . A5 . C6 .',
        'A5 C6 F6 E6 _ C6 A5 .', 'B5 D6 G6 _ D6 _ B5 .', 'C6 _ E6 _ A5 _ E6 _', 'D6 _ B5 D6 G6 _ _ .'],
      leadSound: { type: 'triangle', det: [-4, 4], g: 0.17, a: 0.004, s: 0.35, r: 0.16, lp: 5000, pan: 0.12 },
      arp: { seq: [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 3], type: 'triangle', g: 0.13, d: 0.09, pan: 'alt', oct: 12 },
      bass: { pat: 'r..r..o.r..r..5.', type: 'triangle', g: 0.42, lp: 520, sub: 0.2 },
      pad: { pat: 'x...............', g: 0.045, lp: 1500, len: 15 },
      kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..o...o...o...o.', fill: 'x...x.x.xxxxxxxx', drum: 0.75
    }
  };

  var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function pitchClass(s) { return (PC[s.charAt(0)] + (s.charAt(1) === '#' ? 1 : s.charAt(1) === 'b' ? -1 : 0) + 12) % 12; }
  var QUALITY = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
  function parseChord(s) {
    var m = /^([A-G][#b]?)(maj7|m7|m|7)?(?:\/([A-G][#b]?))?$/.exec(s);
    var r = pitchClass(m[1]), iv = QUALITY[m[2] || ''];
    var b = m[3] ? pitchClass(m[3]) : r;
    var base = 60 + (r > 7 ? r - 12 : r);
    return {
      bass: 36 + b,
      tones: iv.map(function (i) { return base + i; }),
      pad: iv.map(function (i) { return 55 + (r + i - 7 + 24) % 12; })
    };
  }
  function parseSong(s) {
    var p = { steps: [], bars: [] };
    p.bars = s.chords.split(' ').map(function (c) {
      var two = c.split('>').map(parseChord);
      return two.length > 1 ? two : [two[0], two[0]];
    });
    var last = null;
    s.lead.forEach(function (bar, b) {
      bar.split(' ').forEach(function (n, i) {
        var step = b * 16 + i * 2;
        if (n === '_') { if (last) last.len += 2; return; }
        if (n === '.') { last = null; return; }
        var m = /^([A-G][#b]?)(\d)$/.exec(n);
        last = { midi: 12 * (Number(m[2]) + 1) + pitchClass(m[1]), len: 2 };
        p.steps[step] = last;
      });
    });
    return p;
  }

  // ───────────── BGMの演奏（フォールバック用内蔵シンセ・完全維持） ─────────────
  function SynthSong(id, fadeIn) {
    var d = SONGS[id], self = this;
    this.id = id; this.def = d; this.mode = 'synth';
    this.score = d.parsed || (d.parsed = parseSong(d));
    this.total = this.score.bars.length * 16;
    this.stepDur = 60 / d.bpm / 4;
    this.step = 0; this.loops = 0;
    this.next = ctx.currentTime + 0.06;
    this.startedAt = this.next;
    this.loopDur = this.total * this.stepDur;
    this.beatsPerBar = 4;
    this.sources = []; this.nodes = []; this.closed = false;

    function add(n, to) { self.nodes.push(n); n.connect(to); return n; }
    this.out = add(gainNode(EPS), bus.bgmEqIn);
    var t0 = ctx.currentTime + 0.012;
    applyEqualPower(this.out.gain, EPS, d.gain, t0, Math.max(0.02, fadeIn), 'in');

    var L = d.leadSound;
    var leadPan = add(panNode(L.pan), this.out);
    this.lead = add(filterNode('lowpass', L.lp, 1), leadPan);
    if (ctx.createDelay) {
      var echo = add(ctx.createDelay(1), add(panNode(-0.4), this.out));
      echo.delayTime.value = this.stepDur * 3;
      var fb = add(gainNode(0.28), echo); echo.connect(fb);
      this.lead.connect(add(gainNode(0.22), echo));
    }

    this.bass = add(filterNode('lowpass', d.bass.lp, 1.2), this.out);
    this.sub = add(gainNode(1), this.out);
    this.wideL = add(panNode(-0.85), this.out);
    this.wideR = add(panNode(0.85), this.out);
    this.padL = add(filterNode('lowpass', d.pad.lp), this.wideL);
    this.padR = add(filterNode('lowpass', d.pad.lp), this.wideR);
    if (d.arp) {
      var ap = d.arp.pan, alt = ap === 'alt', cut = d.arp.lp || 6000;
      this.arpL = add(filterNode('lowpass', cut), alt ? this.wideL : add(panNode(ap), this.out));
      this.arpR = alt ? add(filterNode('lowpass', cut), this.wideR) : this.arpL;
    }
    this.snareBus = add(filterNode('bandpass', 2400, 0.5), this.out);
    this.hatBus = add(filterNode('highpass', 7200), add(panNode(0.2), this.out));
    this.dry = add(gainNode(1), this.out);
    this.heat = add(gainNode(0), this.out);
    this.heat.gain.value = intensity;
    this.heatIn = add(filterNode('highpass', 1400), this.heat);

    if (L.vib) {
      this.vib = gainNode(L.vib); this.nodes.push(this.vib);
      this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 5.5;
      this.lfo.connect(this.vib); this.lfo.start();
      this.nodes.push(this.lfo);
    }
  }
  SynthSong.prototype = {
    play: function (src, g, t, end, offset, onEnd) {
      var self = this, rec = src;
      this.sources.push(rec);
      src.onended = function () {
        off(src); off(g);
        if (onEnd) onEnd();
        var i = self.sources.indexOf(rec);
        if (i >= 0) self.sources.splice(i, 1);
      };
      if (offset === undefined) src.start(t); else src.start(t, offset);
      src.stop(end);
    },
    note: function (type, midi, t, len, g, to, o) {
      var osc = ctx.createOscillator(), e = ctx.createGain(), a = o.a || 0.004, end, vib = this.vib;
      osc.type = type;
      osc.frequency.setValueAtTime(hz(midi), t);
      if (o.det) osc.detune.setValueAtTime(o.det, t);
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(g, t + a);
      if (o.s) {
        var rel = Math.max(t + a + 0.03, t + len * 0.92);
        e.gain.setTargetAtTime(g * o.s, t + a, 0.07);
        e.gain.setTargetAtTime(0, rel, o.r / 4);
        end = rel + o.r * 1.6;
      } else {
        e.gain.exponentialRampToValueAtTime(EPS, t + a + len);
        end = t + a + len + 0.01;
      }
      osc.connect(e); e.connect(to);
      var useVib = o.vib && vib;
      if (useVib) vib.connect(osc.detune);
      this.play(osc, e, t, end, undefined, useVib ? function () {
        try { vib.disconnect(osc.detune); } catch (x) { /* 切断済み */ }
      } : null);
    },
    hit: function (buf, t, d, g, to) {
      var s = ctx.createBufferSource(), e = ctx.createGain();
      s.buffer = noise[buf]; s.loop = true;
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(g, t + 0.002);
      e.gain.exponentialRampToValueAtTime(EPS, t + Math.max(0.005, d));
      s.connect(e); e.connect(to);
      this.play(s, e, t, t + Math.max(0.005, d) + 0.01, rnd(0, 1.8));
    },
    drop: function (type, f0, f1, bend, d, g, t) {
      var o = ctx.createOscillator(), e = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + bend);
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(g, t + 0.002);
      e.gain.exponentialRampToValueAtTime(EPS, t + d);
      o.connect(e); e.connect(this.dry);
      this.play(o, e, t, t + d + 0.01);
    },
    playStep: function (step, t) {
      var d = this.def, sd = this.stepDur, s = step % 16, bar = Math.floor(step / 16);
      var bars = this.score.bars.length, ch = this.score.bars[bar][s < 8 ? 0 : 1];
      var second = bar >= bars / 2, lastBar = bar === bars - 1, i;

      var k = d.drum;
      if (d.kick.charAt(s) === 'x') this.drop('sine', 155, 46, 0.09, 0.19, 0.62 * k, t);
      if ((lastBar ? d.fill : d.snare).charAt(s) === 'x') {
        var acc = lastBar && s % 4 ? 0.6 : 1;
        this.drop('triangle', 215, 125, 0.055, 0.11, 0.26 * k * acc, t);
        this.hit('white', t, 0.13, 0.5 * k * acc, this.snareBus);
      }
      var h = (second && d.hat2 ? d.hat2 : d.hat).charAt(s);
      if (h === 'x') this.hit('white', t, 0.035, (s % 4 ? 0.09 : 0.14) * k, this.hatBus);
      else if (h === 'o') this.hit('white', t, 0.14, 0.14 * k, this.hatBus);
      if (s === 0 && (bar === 0 || bar === bars / 2) && (step || this.loops)) this.hit('white', t, 0.9, 0.2 * k, this.hatBus);

      var B = d.bass, bp = B.pat.charAt(s);
      if (bp !== '.') {
        var bm = ch.bass + (bp === 'o' ? 12 : bp === '5' ? 7 : 0);
        if (B.lpTo) {
          this.bass.frequency.setValueAtTime(B.lp, t);
          this.bass.frequency.exponentialRampToValueAtTime(B.lpTo, t + sd * 0.9);
        }
        var bl = B.lpTo ? sd * 1.1 : sd * 1.8;
        this.note(B.type, bm, t, bl, B.g, this.bass, {});
        this.note('sine', bm < 41 ? bm : bm - 12, t, bl, B.sub, this.sub, {});
      }

      if (d.pad.pat.charAt(s) === 'x') {
        for (i = 0; i < ch.pad.length; i++) {
          this.note('sawtooth', ch.pad[i], t, sd * d.pad.len, d.pad.g, i % 2 ? this.padL : this.padR, { a: 0.012, s: 0.7, r: 0.12 });
          this.note('sawtooth', ch.pad[i], t, sd * d.pad.len, d.pad.g, i % 2 ? this.padR : this.padL, { a: 0.012, s: 0.7, r: 0.12, det: 9 });
        }
      }
      if (d.stab && s === 0 && bar % d.stab === 0) {
        for (i = 0; i < ch.pad.length; i++) this.note('sawtooth', ch.pad[i] - 12, t, 0.32, 0.12, i % 2 ? this.wideL : this.wideR, {});
        this.hit('pink', t, 0.16, 0.45, this.dry);
      }

      var A = d.arp, n;
      if (A) {
        n = A.seq[s];
        this.note(A.type, ch.tones[n % ch.tones.length] + 12 * Math.floor(n / ch.tones.length) + A.oct, t, A.d,
          A.g * (s % 4 ? 0.8 : 1), s % 2 ? this.arpR : this.arpL, {});
      }
      if (intensity > 0.01) {
        n = [0, 1, 2, 3, 2, 1, 3, 2][s % 8];
        this.note('square', ch.tones[n % ch.tones.length] + 12 * Math.floor(n / ch.tones.length) + 12, t, 0.07, 0.07, this.heatIn, {});
      }

      var m = this.score.steps[step], L = d.leadSound;
      if (m) {
        var len = m.len * sd;
        for (i = 0; i < L.det.length; i++) {
          this.note(L.type, m.midi, t, len, L.g, this.lead, { a: L.a, s: L.s, r: L.r, det: L.det[i], vib: m.len >= 4 });
        }
        if (L.high) this.note('square', m.midi + 12, t, len, L.high, this.lead, { a: L.a, s: L.s, r: L.r });
      }
    },
    advance: function () {
      this.next += this.stepDur;
      if (++this.step >= this.total) { this.step = 0; this.loops++; }
    },
    pump: function () {
      if (!ctx || ctx.state !== 'running') return;
      var now = ctx.currentTime;
      while (this.next < now) this.advance();
      while (this.next < now + LOOKAHEAD) {
        if (!settings.muted && !dramaMuted) {
          try { this.playStep(this.step, this.next); } catch (e) { warn('BGMの1音をとばしました', e); }
        }
        this.advance();
      }
    },
    close: function (fade) {
      if (this.closed) return;
      this.closed = true;
      var self = this, t = ctx.currentTime, f = Math.max(0.02, fade), end = t + f + 0.02;
      var cur = this.out.gain.value;
      if (this.out.gain.cancelAndHoldAtTime) this.out.gain.cancelAndHoldAtTime(t);
      else this.out.gain.cancelScheduledValues(t);
      applyEqualPower(this.out.gain, Math.max(EPS, cur), 0, t, f, 'out');
      this.sources.forEach(function (s) { try { s.stop(end); } catch (e) { /* 停止済み */ } });
      var tail = ctx.createBufferSource();
      tail.buffer = noise.white; tail.loop = true;
      tail.onended = function () {
        try { if (self.lfo) self.lfo.stop(); } catch (e) { /* 停止済み */ }
        self.nodes.forEach(off); off(tail); self.nodes = [];
      };
      var mute = gainNode(0); this.nodes.push(mute);
      tail.connect(mute); mute.connect(bus.bgmEqIn);
      tail.start(t); tail.stop(end + 0.05);
    },
    setIntensity: function (v, sec, lvl) {
      var eff = effectiveIntensity(v, lvl !== undefined ? lvl : intensityLevel);
      if (this.heat) ramp(this.heat.gain, eff, sec);
    },
    getBeatInfo: function () {
      if (this.closed || !ctx || ctx.state !== 'running') return null;
      var heard = ctx.currentTime - getOutputLatencySec();
      var raw = Math.max(0, heard - this.startedAt);
      var songTime = this.loopDur > 0 ? (raw % this.loopDur) : raw;
      var secPerBeat = 60 / this.def.bpm;
      var totalBeats = songTime / secPerBeat;
      var beat = Math.floor(totalBeats);
      return {
        bpm: this.def.bpm,
        songTime: songTime,
        beat: beat,
        bar: Math.floor(beat / this.beatsPerBar),
        phase: totalBeats - beat,
        intensity: intensity,
        bgm: this.id
      };
    }
  };

  // ───────────── 高品質オーディオファイルBGM（Web Audio AudioBuffer・完全維持） ─────────────
  function snapZeroCross(ch, idx, sr) {
    var rad = Math.max(8, Math.floor(sr * 0.002));
    var lo = Math.max(1, idx - rad);
    var hi = Math.min(ch.length - 1, idx + rad);
    var bestIdx = idx;
    var bestAbs = Math.abs(ch[idx] || 0);
    for (var i = lo; i <= hi; i++) {
      var prev = ch[i - 1], cur = ch[i];
      if ((prev <= 0 && cur >= 0) || (prev >= 0 && cur <= 0)) {
        if (Math.abs(i - idx) < Math.abs(bestIdx - idx) || bestAbs > 0.002) {
          bestIdx = i;
          bestAbs = Math.abs(cur);
          if (bestAbs < 0.0005) break;
        }
      } else if (Math.abs(cur) < bestAbs) {
        bestAbs = Math.abs(cur);
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function detectLoopWindow(buffer, expectedDur) {
    var dur = buffer.duration;
    var sr = buffer.sampleRate || 44100;
    var start = 0;
    var diff = dur - expectedDur;

    if (diff > 0.020 && diff < 0.140 && buffer.numberOfChannels > 0) {
      var ch = buffer.getChannelData(0);
      var winLen = Math.max(8, Math.floor(sr * 0.002));
      var maxScan = Math.min(ch.length - winLen, Math.floor(sr * 0.070));
      var detected = PRIMING_44K_SEC;
      for (var i = 0; i < maxScan; i += Math.max(1, Math.floor(winLen / 4))) {
        var sumSq = 0;
        for (var j = 0; j < winLen; j++) {
          var v = ch[i + j];
          sumSq += v * v;
        }
        if (Math.sqrt(sumSq / winLen) > 0.004) {
          detected = Math.max(0, i / sr);
          break;
        }
      }
      var loPrime = Math.max(0, Math.min(PRIMING_44K_SEC, 2112 / sr) - 0.005);
      var hiPrime = Math.max(PRIMING_44K_SEC, 2112 / sr) + 0.005;
      start = Math.min(hiPrime, Math.max(loPrime, detected));
      start = snapZeroCross(ch, Math.floor(start * sr), sr) / sr;
    }

    var end = Math.min(dur, start + expectedDur);
    if (end - start >= 1.0 && buffer.numberOfChannels > 0) {
      var ch0 = buffer.getChannelData(0);
      var endIdx = Math.min(ch0.length - 1, Math.floor(end * sr));
      end = snapZeroCross(ch0, endIdx, sr) / sr;
    }
    if (end - start < 1.0) { start = 0; end = dur; }
    return { start: start, end: end };
  }

  function buildSeamlessLoopBuffer(buffer, win) {
    try {
      var sr = buffer.sampleRate || 44100;
      var chCount = buffer.numberOfChannels || 1;
      var sIdx = Math.max(0, Math.floor(win.start * sr));
      var eIdx = Math.min(buffer.length, Math.floor(win.end * sr));
      var loopSamples = eIdx - sIdx;
      var xfade = Math.floor(LOOP_XFADE_SEC * sr);
      if (loopSamples < xfade * 4 || loopSamples <= 0) return null;

      var out = ctx.createBuffer(chCount, loopSamples, sr);
      for (var c = 0; c < chCount; c++) {
        var src = buffer.getChannelData(c);
        var dst = out.getChannelData(c);
        for (var i = 0; i < loopSamples; i++) dst[i] = src[sIdx + i];
        var hasTailAfter = (eIdx + xfade) <= src.length;
        var hasLeadBefore = sIdx >= xfade;
        if (hasTailAfter) {
          for (var k = 0; k < xfade; k++) {
            var p = k / xfade;
            dst[k] = src[sIdx + k] * Math.sin(p * Math.PI * 0.5) + src[eIdx + k] * Math.cos(p * Math.PI * 0.5);
          }
        } else if (hasLeadBefore) {
          for (var m = 0; m < xfade; m++) {
            var q = m / xfade;
            var pos = loopSamples - xfade + m;
            dst[pos] = src[eIdx - xfade + m] * Math.cos(q * Math.PI * 0.5) + src[sIdx - xfade + m] * Math.sin(q * Math.PI * 0.5);
          }
        } else {
          var edge = Math.min(Math.floor(sr * 0.003), Math.floor(loopSamples / 8));
          for (var j = 0; j < edge; j++) {
            var r = j / edge;
            var tailVal = dst[loopSamples - edge + j];
            var headVal = dst[j];
            dst[loopSamples - edge + j] = tailVal * (1 - r * 0.5) + headVal * (r * 0.5);
          }
        }
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  function BufferSong(id, buffer, fadeIn) {
    var meta = BGM_FILES[id] || { loopDur: buffer.duration, bpm: 120, beatsPerBar: 4, gain: 0.84 };
    var win = detectLoopWindow(buffer, meta.loopDur);
    this.id = id;
    this.mode = 'buffer';
    this.closed = false;
    this.baseGain = meta.gain;
    this.bpm = meta.bpm || 120;
    this.beatsPerBar = meta.beatsPerBar || 4;
    this.nodes = [];

    var eff = effectiveIntensity(intensity, intensityLevel);
    var wideGain = intensityLevel === 0 ? 0 : (intensityLevel === 1 ? 0.085 : 0.165);

    this.lp = filterNode('lowpass', 9200 + 10800 * eff, 0.707);
    this.midPeak = filterNode('peaking', 2600, 0.85, 2.6 * eff);
    this.shelf = filterNode('highshelf', 3200, 0.707, 4.0 * eff);
    this.boost = gainNode(1 + 0.14 * eff);
    this.out = gainNode(EPS);
    this.nodes.push(this.lp, this.midPeak, this.shelf, this.boost, this.out);

    var seamless = buffer._seamlessLoop || null;
    if (!seamless) {
      seamless = buildSeamlessLoopBuffer(buffer, win);
      if (seamless) buffer._seamlessLoop = seamless;
    }

    this.src = ctx.createBufferSource();
    this.nodes.push(this.src);
    if (seamless) {
      this.src.buffer = seamless;
      this.src.loop = true;
      this.src.loopStart = 0;
      this.src.loopEnd = seamless.duration;
      this.loopDur = seamless.duration;
    } else {
      this.src.buffer = buffer;
      this.src.loop = true;
      this.src.loopStart = win.start;
      this.src.loopEnd = win.end;
      this.loopDur = Math.max(0.1, win.end - win.start);
    }
    this.src.playbackRate.value = 1;

    this.src.connect(this.lp);
    this.lp.connect(this.midPeak);
    this.midPeak.connect(this.shelf);
    this.shelf.connect(this.boost);
    this.boost.connect(this.out);

    this.wideSend = null;
    if (ctx.createDelay && ctx.createStereoPanner) {
      try {
        var whp = filterNode('highpass', 1800, 0.707);
        var wSend = gainNode(wideGain);
        var dlL = ctx.createDelay(0.05); dlL.delayTime.value = 0.007;
        var dlR = ctx.createDelay(0.05); dlR.delayTime.value = 0.011;
        var pL = panNode(-0.85), pR = panNode(0.85);
        this.shelf.connect(whp);
        whp.connect(wSend);
        wSend.connect(dlL); dlL.connect(pL); pL.connect(this.boost);
        wSend.connect(dlR); dlR.connect(pR); pR.connect(this.boost);
        this.wideSend = wSend;
        this.nodes.push(whp, wSend, dlL, dlR, pL, pR);
      } catch (e) { /* 非対応環境では原音経路のみ */ }
    }

    this.out.connect(bus.bgmEqIn);

    var t0 = ctx.currentTime + 0.012;
    this.startedAt = t0;
    this.out.gain.setValueAtTime(EPS, ctx.currentTime);
    applyEqualPower(this.out.gain, EPS, this.baseGain, t0, Math.max(0.018, fadeIn), 'in');
    this.src.start(t0, seamless ? 0 : win.start);
  }
  BufferSong.prototype = {
    setIntensity: function (v, sec, lvl) {
      if (this.closed || !ctx) return;
      var s = num(sec, 0.85, 0.6, 1.2);
      var lv = lvl !== undefined ? lvl : intensityLevel;
      var eff = effectiveIntensity(v, lv);

      ramp(this.lp.frequency, 9200 + 10800 * eff, s);
      ramp(this.midPeak.gain, 2.6 * eff, s);
      ramp(this.shelf.gain, 4.0 * eff, s);
      ramp(this.boost.gain, 1 + 0.14 * eff, s);
      if (this.wideSend) {
        ramp(this.wideSend.gain, lv === 0 ? 0 : (lv === 1 ? 0.085 : 0.165), s);
      }
      if (this.src && this.src.playbackRate && this.src.playbackRate.value !== 1) {
        this.src.playbackRate.value = 1;
      }
    },
    getBeatInfo: function () {
      if (this.closed || !ctx || ctx.state !== 'running') return null;
      var heard = ctx.currentTime - getOutputLatencySec();
      var rawPos = Math.max(0, heard - this.startedAt);
      var songTime = this.loopDur > 0 ? (rawPos % this.loopDur) : rawPos;
      var secPerBeat = 60 / this.bpm;
      var totalBeats = songTime / secPerBeat;
      var beat = Math.floor(totalBeats);
      return {
        bpm: this.bpm,
        songTime: songTime,
        beat: beat,
        bar: Math.floor(beat / this.beatsPerBar),
        phase: totalBeats - beat,
        intensity: intensity,
        bgm: this.id
      };
    },
    close: function (fade) {
      if (this.closed) return;
      this.closed = true;
      var self = this, t = ctx.currentTime, f = Math.max(0.02, fade);
      var cur = this.out.gain.value;
      if (this.out.gain.cancelAndHoldAtTime) this.out.gain.cancelAndHoldAtTime(t);
      else this.out.gain.cancelScheduledValues(t);
      applyEqualPower(this.out.gain, Math.max(EPS, cur), 0, t, f, 'out');
      var cleanup = function () {
        self.nodes.forEach(off);
        self.nodes = [];
      };
      try {
        this.src.onended = cleanup;
        this.src.stop(t + f + 0.04);
      } catch (e) {
        cleanup();
      }
    }
  };

  // ───────────── file:// 環境向け HTMLAudioElement BGM 再生（完全維持） ─────────────
  function HtmlSong(id, fadeIn, onFail) {
    var meta = BGM_FILES[id], self = this;
    this.id = id;
    this.mode = 'htmlAudio';
    this.closed = false;
    this.baseGain = meta.gain;
    this.bpm = meta.bpm || 120;
    this.beatsPerBar = meta.beatsPerBar || 4;
    this.loopDur = meta.loopDur || 0;
    this.fadeFactor = 0;
    this.duckFactor = 1;
    this.duckReqs = [];
    this.duckSmoothTimer = null;
    this.fadeTimer = null;

    var el = new root.Audio(meta.url);
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0;
    try { el.playbackRate = 1; } catch (e) { /* 無視 */ }
    this.el = el;

    el.addEventListener('error', function () {
      if (!self.closed && onFail) onFail();
    }, { once: true });

    var startMs = Date.now(), durMs = Math.max(30, fadeIn * 1000);
    this.fadeTimer = root.setInterval(function () {
      if (self.closed) { root.clearInterval(self.fadeTimer); self.fadeTimer = null; return; }
      var p = Math.min(1, (Date.now() - startMs) / durMs);
      self.fadeFactor = Math.sin(p * Math.PI * 0.5);
      self.syncVolume();
      if (p >= 1) { root.clearInterval(self.fadeTimer); self.fadeTimer = null; }
    }, 20);

    var pr = el.play();
    if (pr && pr.catch) {
      pr.catch(function () {
        if (!self.closed && onFail && el.error) onFail();
      });
    }
  }
  HtmlSong.prototype = {
    isPaused: function () { return !!(this.el && this.el.paused); },
    syncVolume: function () {
      if (!this.el || this.closed) return;
      var eff = effectiveIntensity(intensity, intensityLevel);
      var v = (settings.muted || dramaMuted)
        ? 0
        : curve(settings.master) * curve(settings.bgm) * this.baseGain * this.fadeFactor * this.duckFactor * (1 + 0.14 * eff);
      this.el.volume = num(v, 0, 0, 1);
    },
    setIntensity: function (_v, _sec, _lvl) {
      if (!this.el || this.closed) return;
      try { this.el.playbackRate = 1; } catch (e) { /* 無視 */ }
      this.syncVolume();
    },
    getBeatInfo: function () {
      if (this.closed || !this.el || this.el.paused) return null;
      var ct = num(this.el.currentTime, 0, 0, 1e6);
      var songTime = this.loopDur > 0 ? (ct % this.loopDur) : ct;
      var secPerBeat = 60 / this.bpm;
      var totalBeats = songTime / secPerBeat;
      var beat = Math.floor(totalBeats);
      return {
        bpm: this.bpm,
        songTime: songTime,
        beat: beat,
        bar: Math.floor(beat / this.beatsPerBar),
        phase: totalBeats - beat,
        intensity: intensity,
        bgm: this.id
      };
    },
    applyDuck: function (level, holdSec, delaySec) {
      var self = this;
      var nowMs = Date.now();
      var startMs = nowMs + Math.max(0, Math.round(num(delaySec, 0, 0, 30) * 1000));
      var endMs = startMs + Math.max(25, Math.round(num(holdSec, 0.05, 0.025, 30) * 1000));
      var reqLevel = num(level, 1, 0, 1);
      this.duckReqs = this.duckReqs.filter(function (r) { return r.endMs > nowMs; });
      if (this.duckReqs.length >= 64) this.duckReqs.shift();
      this.duckReqs.push({ level: reqLevel, depth: 1 - reqLevel, startMs: startMs, endMs: endMs });
      if (this.duckSmoothTimer !== null) return;
      this.duckSmoothTimer = root.setInterval(function () {
        if (self.closed) {
          root.clearInterval(self.duckSmoothTimer); self.duckSmoothTimer = null;
          return;
        }
        var tMs = Date.now();
        self.duckReqs = self.duckReqs.filter(function (r) { return r.endMs > tMs; });
        var target = 1;
        for (var i = 0; i < self.duckReqs.length; i++) {
          var r = self.duckReqs[i];
          if (r.startMs <= tMs && r.endMs > tMs && r.level < target) target = r.level;
        }
        if (target < self.duckFactor) {
          self.duckFactor += (target - self.duckFactor) * 0.45;
          if (self.duckFactor - target < 0.015) self.duckFactor = target;
        } else if (target > self.duckFactor) {
          self.duckFactor += (target - self.duckFactor) * 0.105;
          if (target - self.duckFactor < 0.012) self.duckFactor = target;
        }
        self.syncVolume();
        if (self.duckReqs.length === 0 && Math.abs(1 - self.duckFactor) < 0.001) {
          self.duckFactor = 1;
          self.syncVolume();
          root.clearInterval(self.duckSmoothTimer);
          self.duckSmoothTimer = null;
        }
      }, 15);
    },
    pause: function () { try { if (this.el && !this.el.paused) this.el.pause(); } catch (e) { /* 無視 */ } },
    resume: function () { try { if (this.el && !this.closed && this.el.paused && !isHidden()) swallow(this.el.play()); } catch (e) { /* 無視 */ } },
    close: function (fade) {
      if (this.closed) return;
      this.closed = true;
      if (this.fadeTimer) { root.clearInterval(this.fadeTimer); this.fadeTimer = null; }
      if (this.duckSmoothTimer) { root.clearInterval(this.duckSmoothTimer); this.duckSmoothTimer = null; }
      var el = this.el, startVol = el ? el.volume : 0, startMs = Date.now(), durMs = Math.max(30, fade * 1000);
      if (!el || startVol <= 0.002 || settings.muted) {
        if (el) { try { el.volume = 0; el.pause(); el.src = ''; } catch (e) { /* 無視 */ } }
        this.el = null;
        return;
      }
      var ft = root.setInterval(function () {
        if (settings.muted) {
          root.clearInterval(ft);
          try { el.volume = 0; el.pause(); el.src = ''; } catch (e) { /* 無視 */ }
          return;
        }
        var p = Math.min(1, (Date.now() - startMs) / durMs);
        try { el.volume = Math.max(0, startVol * Math.cos(p * Math.PI * 0.5)); } catch (e) { /* 無視 */ }
        if (p >= 1) {
          root.clearInterval(ft);
          try { el.volume = 0; el.pause(); el.src = ''; } catch (e) { /* 無視 */ }
        }
      }, 20);
      this.el = null;
    }
  };

  function loadBgmBuffer(id) {
    if (bgmBuffers[id]) return Promise.resolve(bgmBuffers[id]);
    if (bgmFailed[id] || !has(BGM_FILES, id) || !root.fetch || isFileProto) return Promise.reject(new Error('unavailable'));
    if (bgmLoading[id]) return bgmLoading[id];
    var url = BGM_FILES[id].url;
    var p = prefetchRaw(url, true).then(function (ab) {
      if (!ctx || ctx.state === 'closed') throw new Error('no context');
      // detach 防止のため必ず .slice(0) してデコード
      var copy = ab && typeof ab.slice === 'function' ? ab.slice(0) : ab;
      return decodeBuf(copy);
    }).then(function (decoded) {
      bgmBuffers[id] = decoded;
      delete rawCache[url]; // デコード完了後にメモリ開放
      delete bgmLoading[id];
      return decoded;
    }).catch(function (err) {
      delete bgmLoading[id];
      bgmFailed[id] = true;
      warn('BGM読込失敗(' + id + ')、内蔵シンセに切替えます', err);
      throw err;
    });
    bgmLoading[id] = p;
    return p;
  }

  var tick = safe('BGM', function () {
    if (song && song.mode === 'synth' && ctx && ctx.state === 'running') song.pump();
  });
  function startTimer() {
    if (timer === null && !isHidden() && ctx && ctx.state === 'running') {
      timer = root.setInterval(tick, TICK_MS);
      tick();
    }
  }
  function stopTimer() { if (timer !== null) { root.clearInterval(timer); timer = null; } }

  function startSynthFallback(id, fade) {
    if (song) { song.close(Math.max(0.05, fade)); song = null; }
    bgmStartingId = null;
    song = new SynthSong(id, fade);
    if (ctx && ctx.state === 'running') startTimer();
  }

  function startSong(id, fade) {
    var tok = ++bgmToken;
    bgmStartingId = id;
    stopTimer();
    if (song) { song.close(Math.max(0.05, fade)); song = null; }

    // 1) キャッシュ済み AudioBuffer があるなら即座に完全シームレス再生
    if (bgmBuffers[id]) {
      bgmStartingId = null;
      song = new BufferSong(id, bgmBuffers[id], fade);
      return;
    }

    // 2) file:// の場合は HTMLAudioElement で高品質 .m4a を直接再生（失敗時のみシンセ）
    if (isFileProto && has(BGM_FILES, id) && !bgmFailed[id] && root.Audio) {
      bgmStartingId = null;
      song = new HtmlSong(id, fade, function () {
        bgmFailed[id] = true;
        if (bgmToken === tok && wantedBgm === id && ctx && ctx.state !== 'closed') {
          startSynthFallback(id, 0.15);
        }
      });
      return;
    }

    // 3) HTTP/HTTPS/PWA では rawCache 経由 fetch + decodeAudioData でロード（失敗時のみシンセへフォールバック）
    if (has(BGM_FILES, id) && !bgmFailed[id] && root.fetch) {
      loadBgmBuffer(id).then(function (decoded) {
        if (bgmStartingId === id) bgmStartingId = null;
        if (bgmToken !== tok || wantedBgm !== id || !ctx || ctx.state === 'closed') return;
        if (song) { song.close(0.15); song = null; }
        stopTimer();
        song = new BufferSong(id, decoded, fade);
      }, function () {
        if (bgmStartingId === id) bgmStartingId = null;
        if (bgmToken !== tok || wantedBgm !== id || !ctx || ctx.state === 'closed') return;
        startSynthFallback(id, fade);
      });
      return;
    }

    // 4) 最終フォールバック：内蔵シンセ
    startSynthFallback(id, fade);
  }
  function stopBgm(fade) {
    wantedBgm = null;
    bgmStartingId = null;
    bgmToken++;
    if (song) { song.close(fade); song = null; }
    stopTimer();
    return true;
  }
  function playBgm(name, opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var fade = num(o.fade, 0.35, 0.02, 5);
    if (name === 'stop' || name === null || name === undefined || name === false) return stopBgm(fade);
    if (typeof name !== 'string' || !has(SONGS, name)) { warn('知らないBGM: ' + String(name)); return false; }
    wantedBgm = name;

    // 初回呼出時に1回だけ自動再生許可環境チェックを実行
    if (!ctx || ctx.state === 'closed') {
      if (!autoStartTried) tryAutoStart();
      return true;
    }
    if (ctx.state !== 'running' && !isFileProto) {
      // 未解放環境では先走り startSong をせず、rawCache のみ確保して初回タップ解放を待つ
      if (has(BGM_FILES, name) && !rawCache[BGM_FILES[name].url] && !bgmBuffers[name]) {
        swallow(prefetchRaw(BGM_FILES[name].url, true));
      }
      return true;
    }
    if (song && song.id === name && !o.restart) {
      if (song.mode === 'synth') { if (ctx.state === 'running') startTimer(); }
      else if (song.resume) song.resume();
      return true;
    }
    if (!song && bgmStartingId === name && !o.restart) return true;
    startSong(name, fade);
    return true;
  }

  // ───────────── 音量・ミュート・初期化 ─────────────
  function setVolume(kind, v) {
    if (kind !== 'master' && kind !== 'bgm' && kind !== 'sfx') return false;
    settings[kind] = num(v, settings[kind], 0, 1);
    save();
    if (bus && !(kind === 'master' && settings.muted)) ramp(bus[kind].gain, curve(settings[kind]), 0.03);
    if (song && song.syncVolume) song.syncVolume();
    return true;
  }
  function setMuted(m) {
    settings.muted = !!m;
    save();
    if (bus) ramp(bus.master.gain, settings.muted ? 0 : curve(settings.master), 0.03);
    if (song && song.syncVolume) song.syncVolume();
    emitAudioState({ source: 'mute' });
    return settings.muted;
  }
  function resetSettings() {
    settings.master = DEFAULT_SETTINGS.master;
    settings.bgm = DEFAULT_SETTINGS.bgm;
    settings.sfx = DEFAULT_SETTINGS.sfx;
    settings.muted = DEFAULT_SETTINGS.muted;
    save();
    setDramaMute(false, 0.03);
    if (bus && ctx && ctx.state !== 'closed') {
      ramp(bus.master.gain, curve(settings.master), 0.03);
      ramp(bus.bgm.gain, curve(settings.bgm), 0.03);
      ramp(bus.sfx.gain, curve(settings.sfx), 0.03);
    }
    if (song && song.syncVolume) song.syncVolume();
    emitAudioState({ source: 'reset' });
    return {
      master: settings.master,
      bgm: settings.bgm,
      sfx: settings.sfx,
      muted: settings.muted
    };
  }
  function volumeSetter(kind) { return safe('volume', function (v) { return setVolume(kind, v); }, false); }

  function getBeatInfo() {
    if (song && song.getBeatInfo) {
      var info = song.getBeatInfo();
      if (info) return info;
    }
    return {
      bpm: 0,
      songTime: 0,
      beat: 0,
      bar: 0,
      phase: 0,
      intensity: intensity,
      bgm: null
    };
  }

  function setBgmIntensity(v) {
    var prevLevel = intensityLevel;
    intensity = num(v, 0, 0, 1);
    intensityLevel = computeIntensityLevel(intensity, prevLevel);
    var transitionSec = intensityLevel > prevLevel ? 0.75 : (intensityLevel < prevLevel ? 1.1 : 0.65);
    if (song && song.setIntensity) song.setIntensity(intensity, transitionSec, intensityLevel);
    return intensity;
  }

  function getState() {
    return {
      version: VERSION,
      supported: !!(root.AudioContext || root.webkitAudioContext),
      context: ctx ? ctx.state : 'none',
      unlocked: !!ctx && ctx.state === 'running',
      bgm: wantedBgm, bgmMode: song ? song.mode : 'none',
      loadedBgm: Object.keys(bgmBuffers),
      loadedSfx: Object.keys(sfxBuffers).length,
      totalSfx: SFX_FILES.length,
      intensity: intensity, intensityLevel: intensityLevel, activeSfx: voices.length,
      dramaMuted: dramaMuted,
      master: settings.master, bgmVolume: settings.bgm, sfxVolume: settings.sfx, muted: settings.muted
    };
  }

  root.GameAudio = {
    version: VERSION,
    sfxNames: ALL_SFX_NAMES.slice(),
    bgmNames: Object.keys(SONGS),
    playSfx: safe('playSfx', playSfx, function () { return NO_SOUND; }),
    playHit: safe('playHit', playHit, function () { return NO_SOUND; }),
    stopAllSfx: safe('stopAllSfx', function () {
      pendingSfxQueue.length = 0;
      voices.slice().forEach(function (v) { v.stop(0.04); });
    }),
    playBgm: safe('playBgm', playBgm, false),
    stopBgm: safe('stopBgm', function (fade) { return stopBgm(num(fade, 0.35, 0.02, 5)); }, false),
    setBgmIntensity: safe('setBgmIntensity', setBgmIntensity, 0),
    getBeatInfo: safe('getBeatInfo', getBeatInfo, function () {
      return { bpm: 0, songTime: 0, beat: 0, bar: 0, phase: 0, intensity: 0, bgm: null };
    }),
    setDramaMute: safe('setDramaMute', setDramaMute, false),
    setVolume: safe('volume', setVolume, false),
    setMasterVolume: volumeSetter('master'),
    setBgmVolume: volumeSetter('bgm'),
    setSfxVolume: volumeSetter('sfx'),
    setMuted: safe('setMuted', setMuted, false),
    toggleMute: safe('toggleMute', function () { return setMuted(!settings.muted); }, false),
    isMuted: function () { return settings.muted; },
    resetSettings: safe('resetSettings', resetSettings, function () { return { master: DEFAULT_SETTINGS.master, bgm: DEFAULT_SETTINGS.bgm, sfx: DEFAULT_SETTINGS.sfx, muted: DEFAULT_SETTINGS.muted }; }),
    unlock: safe('unlock', unlock, false),
    getState: safe('getState', getState, function () { return {}; })
  };

  // ───────────── 自動の見張り ＆ 起動先行プリフェッチ ─────────────
  safe('listeners', function () {
    var onGesture = safe('unlock', unlock, false);
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach(function (ev) {
      root.addEventListener(ev, onGesture, { capture: true, passive: true });
    });
    var onSleep = safe('sleep', sleep), onWake = safe('wake', wake);
    if (doc) doc.addEventListener('visibilitychange', function () { if (isHidden()) onSleep(); else onWake(); });
    root.addEventListener('pagehide', onSleep);
    root.addEventListener('pageshow', onWake);
    prefetchStartupRaw();
  })();
})(typeof window !== 'undefined' ? window : null);
