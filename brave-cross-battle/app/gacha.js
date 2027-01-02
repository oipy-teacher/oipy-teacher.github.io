/* ブレイブ・クロス・バトル v3.0 : ガチャ・かけら交換所・クロススター交換・ラッキー5枚シャッフル
 * 通常の <script src="app/gacha.js"></script> で読み込む（file://・ローカルHTTP・PWA すべて対応）。
 * 公開するもの: window.BCB.Gacha
 * 方針:
 *   - 入力の save オブジェクトは一切書き換えない純関数設計（差分と最新状態を updates で返却）。
 *   - シード付き PRNG（Mulberry32）＋ Fisher-Yates シャッフルで決定論的再現と完全な公平性を保証。
 *   - 抽選本体と演出の乱数ストリームを分離し、演出変更が抽選結果の再現性を壊さない構造にする。
 *   - 既存4バナーは v2.0 と100%不変（BOSSカード完全除外）。第5バナー「ボス・レジェンド こうりん！」と
 *     専用ボス天井（ソフト30連・ハード40連・未所持80%優先）、かけら交換所BOSS対応、
 *     ボス・ゴッドボード＆保存済み盤面ID・世代の厳格検証による2回引き防止を提供する。
 */
(function (root) {
  'use strict';

  var BCB = root.BCB = root.BCB || {};

  /* =========================================================
   * 1. 定数・マスタ定義
   * =======================================================*/
  var RARITY_ORDER = Object.freeze(['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS']);
  var RARITY_RANK = Object.freeze({ N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 });
  var DAILY_ELEMENTS = Object.freeze(['fire', 'wind', 'thunder', 'water', 'light', 'dark']);
  var NEW_TRIBES = Object.freeze(['beast', 'mage', 'phantom']);

  var COSTS = Object.freeze({
    SINGLE_JEWEL: 100,
    TEN_JEWEL: 1000,
    HEART_JEWEL: 50,
    MAX_HEARTS: 5,
    MAX_KIRA_LEVEL: 5,
    CROSS_STAR_COST: 5,
    HARD_PITY_UR: 50,
    HARD_PITY_LR: 80,
    HARD_PITY_BOSS: 40,
    SOFT_PITY_UR_START: 40,
    SOFT_PITY_LR_START: 65,
    SOFT_PITY_BOSS_START: 30,
    SOFT_PITY_UR_STEP_UR: 2.0,
    SOFT_PITY_UR_STEP_LR: 0.3,
    SOFT_PITY_LR_STEP_LR: 1.5,
    SOFT_PITY_BOSS_STEP_BOSS: 2.0,
    UNOWNED_PRIORITY_RATE: 0.75,
    UNOWNED_BOSS_PRIORITY_RATE: 0.80,
    GOD_BOARD_RATE: 0.10,
    BOSS_GOD_BOARD_SHARE: 0.50,
    BONUS_BOARD_MISS_STREAK: 3
  });

  var SHARD_RATES = deepFreeze({
    dupe: { N: 5, R: 15, SR: 40, SSR: 100, UR: 250, LR: 500, BOSS: 800 },
    overflow: { N: 10, R: 30, SR: 80, SSR: 200, UR: 500, LR: 1000, BOSS: 1600 },
    unlock: { N: 30, R: 80, SR: 200, SSR: 500, UR: 1200, LR: 2500, BOSS: 2000 },
    limit_break: { N: 25, R: 60, SR: 150, SSR: 350, UR: 800, LR: 1500, BOSS: 1200 }
  });

  // 10連10枠目（SR以上確定）と確定チケット・天井枠の確率テーブル（合計100.0）
  var TEN_SLOT_GUARANTEE_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 60.0, SSR: 26.0, UR: 11.0, LR: 3.0, BOSS: 0.0
  });
  var TEN_SLOT_BOSS_GUARANTEE_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 52.0, SSR: 26.0, UR: 12.0, LR: 4.0, BOSS: 6.0
  });
  var HARD_PITY_UR_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 0.0, SSR: 0.0, UR: 85.0, LR: 15.0, BOSS: 0.0
  });
  var HARD_PITY_LR_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 0.0, SSR: 0.0, UR: 0.0, LR: 100.0, BOSS: 0.0
  });
  var HARD_PITY_BOSS_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 0.0, SSR: 0.0, UR: 0.0, LR: 0.0, BOSS: 100.0
  });
  var TICKET_SSR_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 0.0, SSR: 75.0, UR: 20.0, LR: 5.0, BOSS: 0.0
  });
  var TICKET_UR_RATES = Object.freeze({
    N: 0.0, R: 0.0, SR: 0.0, SSR: 0.0, UR: 85.0, LR: 15.0, BOSS: 0.0
  });

  // 5バナー定義（既存4バナーは v2.0 と完全不変＋第5バナー banner_boss_legend を追加）
  var BANNERS = deepFreeze({
    banner_standard: {
      id: 'banner_standard',
      name: 'ブレイブ・オールスター',
      subtitle: 'ぜん306まい！ まずは なんでも あつめよう！',
      emoji: '🌟',
      accentColor: '#3B82F6',
      pickupType: 'none',
      pickupRateShare: 0.0,
      pickupWeightMultiplier: 1.0,
      includesBossCards: false,
      baseRates: { N: 38.0, R: 32.0, SR: 18.0, SSR: 8.5, UR: 2.8, LR: 0.7 }
    },
    banner_new_tribes: {
      id: 'banner_new_tribes',
      name: 'けもの・まほう・げんじゅう フェス！',
      subtitle: 'しん3しゅぞく＆ごうたい ピックアップ！',
      emoji: '🐺',
      accentColor: '#E67E22',
      pickupType: 'new_tribes',
      pickupTribes: ['beast', 'mage', 'phantom'],
      pickupRateShare: 0.50,
      pickupWeightMultiplier: 2.0,
      includesBossCards: false,
      baseRates: { N: 38.0, R: 32.0, SR: 18.0, SSR: 8.5, UR: 2.8, LR: 0.7 }
    },
    banner_fusion_legend: {
      id: 'banner_fusion_legend',
      name: 'クロスごうたい・レジェンドまつり！',
      subtitle: 'ごうたい36しゅ＆LR・UR アップ！',
      emoji: '👑',
      accentColor: '#FF2E63',
      pickupType: 'fusion_legend',
      pickupRateShare: 0.50,
      pickupWeightMultiplier: 2.0,
      includesBossCards: false,
      baseRates: { N: 37.0, R: 32.0, SR: 18.0, SSR: 8.5, UR: 3.5, LR: 1.0 }
    },
    banner_element_daily: {
      id: 'banner_element_daily',
      name: 'きょうの ぞくせい ピックアップ！',
      subtitle: 'まいにち かわる ぞくせい 60%ピックアップ！',
      emoji: '🔥',
      accentColor: '#9B59B6',
      pickupType: 'element_daily',
      dailyElements: ['fire', 'wind', 'thunder', 'water', 'light', 'dark'],
      pickupRateShare: 0.60,
      pickupWeightMultiplier: 2.5,
      includesBossCards: false,
      baseRates: { N: 38.0, R: 32.0, SR: 18.0, SSR: 8.5, UR: 2.8, LR: 0.7 }
    },
    banner_boss_legend: {
      id: 'banner_boss_legend',
      name: 'ボス・レジェンド こうりん！',
      subtitle: 'さいきょうボス 10たいが ガチャで でる！ 40れんで ボスかくてい！',
      emoji: '👑',
      accentColor: '#FF1E56',
      packImage: 'assets/ui/boss_pack.jpg',
      bannerImage: 'assets/ui/boss_pack.jpg',
      pickupType: 'boss_legend',
      pickupRateShare: 1.0,
      pickupWeightMultiplier: 1.0,
      includesBossCards: true,
      baseRates: { N: 34.0, R: 30.0, SR: 19.0, SSR: 10.0, UR: 4.0, LR: 1.5, BOSS: 1.5 }
    }
  });

  var BANNER_LIST = Object.freeze([
    BANNERS.banner_standard,
    BANNERS.banner_new_tribes,
    BANNERS.banner_fusion_legend,
    BANNERS.banner_element_daily,
    BANNERS.banner_boss_legend
  ]);

  // ラッキー5枚シャッフル用の架空ライバル
  var SHUFFLE_RIVALS = deepFreeze([
    { name: 'ロボたろう', emoji: '🤖' },
    { name: 'ドラゴンマスター', emoji: '🐉' },
    { name: 'にんじゃはかせ', emoji: '🥷' },
    { name: 'ほしのプリンセス', emoji: '✨' },
    { name: 'けものハンター', emoji: '🐺' },
    { name: 'まほうしょうねん', emoji: '🧙' },
    { name: 'げんじゅうたんてい', emoji: '👻' },
    { name: 'ナイトたいちょう', emoji: '🛡️' },
    { name: 'きょうりゅうおう', emoji: '🦖' },
    { name: 'クロスチャンピオン', emoji: '👑' }
  ]);

  var SHUFFLE_PATTERNS = Object.freeze(['slide', 'cross', 'wave']);
  var MAX_PLAYED_BOARD_IDS = 64;
  var PRESENTATION_SEED_SALT = 0x9E3779B9;

  /* =========================================================
   * 2. 汎用ヘルパ・シード付きRNG・シャッフル
   * =======================================================*/
  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      var keys = Object.keys(value);
      for (var i = 0; i < keys.length; i++) {
        deepFreeze(value[keys[i]]);
      }
    }
    return value;
  }

  function has(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function toNonNegInt(v, fallback) {
    if (typeof v === 'number' && isFinite(v)) {
      return Math.max(0, Math.floor(v));
    }
    return fallback;
  }

  function roundRate(v) {
    return Math.round(v * 10000) / 10000;
  }

  function isBossCard(card) {
    return !!card && (card.category === 'boss' || card.rarity === 'BOSS');
  }

  /** FNV-1a 32bit + Murmur3 finalizer（文字列・数値どちらでも決定論的 uint32 化） */
  function hashSeedToUint32(seed) {
    if (typeof seed === 'number' && isFinite(seed)) {
      return seed >>> 0;
    }
    var str = String(seed);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  /** Mulberry32 シード付き PRNG（[0, 1) の一様乱数） */
  function createSeededRng(seed) {
    if (typeof seed === 'function') return seed;
    if (seed === undefined || seed === null) return Math.random;
    var a = hashSeedToUint32(seed);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 演出専用乱数ストリームを生成（抽選本体から完全分離） */
  function createPresentationRng(baseSeed, explicitPresSeed) {
    if (explicitPresSeed !== undefined && explicitPresSeed !== null) {
      return createSeededRng(explicitPresSeed);
    }
    if (baseSeed === undefined || baseSeed === null || typeof baseSeed === 'function') {
      return Math.random;
    }
    var derived = (hashSeedToUint32(baseSeed) ^ PRESENTATION_SEED_SALT) >>> 0;
    return createSeededRng(derived);
  }

  /** Fisher-Yates 公平シャッフル（非破壊・入力配列のコピーをシャッフルして返す） */
  function fisherYatesShuffle(list, rng) {
    var r = typeof rng === 'function' ? rng : Math.random;
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      if (j > i) j = i;
      if (j < 0) j = 0;
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickOne(list, rng) {
    if (!list || !list.length) return null;
    var idx = Math.floor(rng() * list.length);
    if (idx >= list.length) idx = list.length - 1;
    if (idx < 0) idx = 0;
    return list[idx];
  }

  /** 端末ローカル日付に基づく日数番号（data.js と同一基準） */
  function getLocalDayNumber(date) {
    var d = Object.prototype.toString.call(date) === '[object Date]' && !isNaN(date.getTime())
      ? date
      : new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }

  /** 日替わりピックアップ属性（6属性ローテーション） */
  function getDailyElement(date) {
    var dayNumber = getLocalDayNumber(date);
    var n = DAILY_ELEMENTS.length;
    return DAILY_ELEMENTS[((dayNumber % n) + n) % n];
  }

  /** ボスカード一覧を取得（data.js 結合済みまたは cards_boss_v3.js 直接読込の双方に対応） */
  function getBossCardPool() {
    var out = [];
    var seen = {};
    if (BCB.Data && Array.isArray(BCB.Data.CARDS)) {
      for (var i = 0; i < BCB.Data.CARDS.length; i++) {
        var c = BCB.Data.CARDS[i];
        if (isBossCard(c) && typeof c.id === 'string' && !has(seen, c.id)) {
          seen[c.id] = true;
          out.push(c);
        }
      }
    }
    var bossMod = root.BCB_CARDS_V3_BOSS;
    var bossCards = bossMod && (Array.isArray(bossMod.BOSS_CARDS) ? bossMod.BOSS_CARDS : bossMod.CARDS);
    if (Array.isArray(bossCards)) {
      for (var j = 0; j < bossCards.length; j++) {
        var bc = bossCards[j];
        if (isBossCard(bc) && typeof bc.id === 'string' && !has(seen, bc.id)) {
          seen[bc.id] = true;
          out.push(bc);
        }
      }
    }
    return out;
  }

  /** カードプール取得（includeBoss=false のとき category==='boss' / rarity==='BOSS' を完全除外） */
  function getCardPool(includeBoss) {
    var out = [];
    var seen = {};
    if (BCB.Data && Array.isArray(BCB.Data.CARDS)) {
      for (var i = 0; i < BCB.Data.CARDS.length; i++) {
        var c = BCB.Data.CARDS[i];
        if (!c || typeof c.id !== 'string' || has(seen, c.id)) continue;
        if (!includeBoss && isBossCard(c)) continue;
        seen[c.id] = true;
        out.push(c);
      }
    }
    if (includeBoss) {
      var bossCards = getBossCardPool();
      for (var j = 0; j < bossCards.length; j++) {
        var bc = bossCards[j];
        if (!has(seen, bc.id)) {
          seen[bc.id] = true;
          out.push(bc);
        }
      }
    }
    return out;
  }

  function getCardById(cardId) {
    if (typeof cardId !== 'string') return null;
    if (BCB.Data && BCB.Data.CARDS_BY_ID && has(BCB.Data.CARDS_BY_ID, cardId)) {
      return BCB.Data.CARDS_BY_ID[cardId];
    }
    var cards = getCardPool(true);
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] && cards[i].id === cardId) return cards[i];
    }
    return null;
  }

  /** 入力 save を破壊せず安全に正規化した作業コピーを作る */
  function createWorkingSave(rawSave) {
    var src = isObj(rawSave) ? clone(rawSave) : {};
    var collection = isObj(src.collection) ? src.collection : {};
    var ticketsSrc = isObj(src.tickets) ? src.tickets : {};
    var gachaSrc = isObj(src.gacha) ? src.gacha : {};
    var shuffleSrc = isObj(src.lucky_shuffle) ? src.lucky_shuffle : {};
    var settingsSrc = isObj(src.settings) ? src.settings : {};

    var pityUr = has(gachaSrc, 'pity_ur')
      ? toNonNegInt(gachaSrc.pity_ur, 0)
      : (has(src, 'pity_ur') ? toNonNegInt(src.pity_ur, 0) : toNonNegInt(src.pityUr, 0));
    var pityLr = has(gachaSrc, 'pity_lr')
      ? toNonNegInt(gachaSrc.pity_lr, 0)
      : (has(src, 'pity_lr') ? toNonNegInt(src.pity_lr, 0) : toNonNegInt(src.pityLr, 0));
    var pityBoss = has(gachaSrc, 'pity_boss')
      ? toNonNegInt(gachaSrc.pity_boss, 0)
      : (has(src, 'pity_boss') ? toNonNegInt(src.pity_boss, 0) : toNonNegInt(src.pityBoss, 0));

    var playedIdsRaw = Array.isArray(shuffleSrc.played_board_ids) ? shuffleSrc.played_board_ids : [];
    var playedBoardIds = [];
    for (var i = 0; i < playedIdsRaw.length; i++) {
      if (typeof playedIdsRaw[i] === 'string' && playedIdsRaw[i].length > 0 && playedBoardIds.indexOf(playedIdsRaw[i]) === -1) {
        playedBoardIds.push(playedIdsRaw[i]);
      }
    }
    if (playedBoardIds.length > MAX_PLAYED_BOARD_IDS) {
      playedBoardIds = playedBoardIds.slice(playedBoardIds.length - MAX_PLAYED_BOARD_IDS);
    }

    return {
      collection: collection,
      cross_jewels: toNonNegInt(src.cross_jewels, 0),
      cross_shards: toNonNegInt(src.cross_shards, 0),
      cross_stars: toNonNegInt(src.cross_stars, 0),
      tickets: {
        normal: toNonNegInt(ticketsSrc.normal, 0),
        ten: toNonNegInt(ticketsSrc.ten, 0),
        ssr: toNonNegInt(ticketsSrc.ssr, 0),
        ur: toNonNegInt(ticketsSrc.ur, 0)
      },
      gacha: {
        total_pulls: toNonNegInt(gachaSrc.total_pulls, 0),
        pity_ur: pityUr,
        pity_lr: pityLr,
        pity_boss: pityBoss,
        lr_obtained: toNonNegInt(gachaSrc.lr_obtained, 0),
        boss_obtained: toNonNegInt(gachaSrc.boss_obtained, 0),
        two_stage_upgrades: toNonNegInt(gachaSrc.two_stage_upgrades, 0)
      },
      lucky_shuffle: {
        hearts: has(shuffleSrc, 'hearts')
          ? Math.min(COSTS.MAX_HEARTS, toNonNegInt(shuffleSrc.hearts, COSTS.MAX_HEARTS))
          : COSTS.MAX_HEARTS,
        max_hearts: has(shuffleSrc, 'max_hearts')
          ? Math.max(1, toNonNegInt(shuffleSrc.max_hearts, COSTS.MAX_HEARTS))
          : COSTS.MAX_HEARTS,
        last_heart_reset_date: typeof shuffleSrc.last_heart_reset_date === 'string'
          ? shuffleSrc.last_heart_reset_date
          : null,
        miss_streak: toNonNegInt(shuffleSrc.miss_streak, 0),
        free_rerolls_left: has(shuffleSrc, 'free_rerolls_left')
          ? toNonNegInt(shuffleSrc.free_rerolls_left, 3)
          : 3,
        total_plays: toNonNegInt(shuffleSrc.total_plays, 0),
        ur_plus_hits: toNonNegInt(shuffleSrc.ur_plus_hits, 0),
        board_generation: toNonNegInt(shuffleSrc.board_generation, 0),
        played_board_ids: playedBoardIds,
        boards: Array.isArray(shuffleSrc.boards) ? shuffleSrc.boards : []
      },
      settings: {
        reduced_flash: settingsSrc.reduced_flash === true
      }
    };
  }

  /* =========================================================
   * 3. 排出確率・天井計算（getBannerRates）
   * =======================================================*/
  /**
   * バナーと現在セーブ状態から「次の1連」の正確な排出確率を返す。
   * - 既存4バナー（includesBossCards === false）：BOSS は常に 0%、v2.0 と完全不変。
   * - 第5バナー（banner_boss_legend / includesBossCards === true）：
   *     40連目（pity_boss + 1 >= 40）: BOSS 100%確定（最優先）
   *     ソフト天井：pity_boss + 1 >= 30 で 1連ごとに BOSS +2.0%（N/Rから比例減算、10連10枠目はSR/SSRから減算）
   * - 共通天井：
   *     80連目（pity_lr + 1 >= 80）: LR 100%確定（50連天井より優先）
   *     50連目（pity_ur + 1 >= 50）: UR 85% / LR 15%
   *     ソフト天井：pity_ur + 1 >= 40（UR +2.0%, LR +0.3%）、pity_lr + 1 >= 65（LR +1.5%）
   */
  function computePullRates(banner, pityUr, pityLr, pityBoss, isTenGuaranteeSlot) {
    var hasBoss = banner && banner.includesBossCards === true;
    var nextUr = pityUr + 1;
    var nextLr = pityLr + 1;
    var nextBoss = pityBoss + 1;

    // 第5バナー専用 40連ハード天井（BOSS確定・最優先で突破率0%を保証）
    if (hasBoss && nextBoss >= COSTS.HARD_PITY_BOSS) {
      return {
        N: HARD_PITY_BOSS_RATES.N,
        R: HARD_PITY_BOSS_RATES.R,
        SR: HARD_PITY_BOSS_RATES.SR,
        SSR: HARD_PITY_BOSS_RATES.SSR,
        UR: HARD_PITY_BOSS_RATES.UR,
        LR: HARD_PITY_BOSS_RATES.LR,
        BOSS: HARD_PITY_BOSS_RATES.BOSS
      };
    }

    // 80連ハード天井（LR確定・50連天井より優先）
    if (nextLr >= COSTS.HARD_PITY_LR) {
      return {
        N: HARD_PITY_LR_RATES.N,
        R: HARD_PITY_LR_RATES.R,
        SR: HARD_PITY_LR_RATES.SR,
        SSR: HARD_PITY_LR_RATES.SSR,
        UR: HARD_PITY_LR_RATES.UR,
        LR: HARD_PITY_LR_RATES.LR,
        BOSS: 0.0
      };
    }

    // 50連ハード天井（UR以上確定）
    if (nextUr >= COSTS.HARD_PITY_UR) {
      return {
        N: HARD_PITY_UR_RATES.N,
        R: HARD_PITY_UR_RATES.R,
        SR: HARD_PITY_UR_RATES.SR,
        SSR: HARD_PITY_UR_RATES.SSR,
        UR: HARD_PITY_UR_RATES.UR,
        LR: HARD_PITY_UR_RATES.LR,
        BOSS: 0.0
      };
    }

    var base = isTenGuaranteeSlot
      ? (hasBoss ? TEN_SLOT_BOSS_GUARANTEE_RATES : TEN_SLOT_GUARANTEE_RATES)
      : banner.baseRates;

    var rates = {
      N: base.N || 0.0,
      R: base.R || 0.0,
      SR: base.SR || 0.0,
      SSR: base.SSR || 0.0,
      UR: base.UR || 0.0,
      LR: base.LR || 0.0,
      BOSS: hasBoss ? (base.BOSS || 0.0) : 0.0
    };

    var softUrSteps = nextUr >= COSTS.SOFT_PITY_UR_START
      ? (nextUr - COSTS.SOFT_PITY_UR_START + 1)
      : 0;
    var softLrSteps = nextLr >= COSTS.SOFT_PITY_LR_START
      ? (nextLr - COSTS.SOFT_PITY_LR_START + 1)
      : 0;
    var softBossSteps = (hasBoss && nextBoss >= COSTS.SOFT_PITY_BOSS_START)
      ? (nextBoss - COSTS.SOFT_PITY_BOSS_START + 1)
      : 0;

    if (softUrSteps > 0 || softLrSteps > 0 || softBossSteps > 0) {
      var addUr = softUrSteps * COSTS.SOFT_PITY_UR_STEP_UR;
      var addLr = softUrSteps * COSTS.SOFT_PITY_UR_STEP_LR + softLrSteps * COSTS.SOFT_PITY_LR_STEP_LR;
      var addBoss = softBossSteps * COSTS.SOFT_PITY_BOSS_STEP_BOSS;
      var totalAdd = addUr + addLr + addBoss;

      if (!isTenGuaranteeSlot) {
        // 通常枠は N / R から比例減算
        var nrSum = rates.N + rates.R;
        if (nrSum >= totalAdd && nrSum > 0) {
          var subN = totalAdd * (rates.N / nrSum);
          var subR = totalAdd - subN;
          rates.N -= subN;
          rates.R -= subR;
        } else {
          var remain = totalAdd - nrSum;
          rates.N = 0;
          rates.R = 0;
          var subSr = Math.min(rates.SR, remain);
          rates.SR -= subSr;
          remain -= subSr;
          if (remain > 0) {
            var subSsr = Math.min(rates.SSR, remain);
            rates.SSR -= subSsr;
            remain -= subSsr;
          }
          if (remain > 0) {
            var available = totalAdd - remain;
            var scale = available > 0 ? available / totalAdd : 0;
            addUr *= scale;
            addLr *= scale;
            addBoss *= scale;
          }
        }
      } else {
        // 10連10枠目は N/R が 0 のため SR → SSR の順で減算
        var rem10 = totalAdd;
        var takeSr = Math.min(rates.SR, rem10);
        rates.SR -= takeSr;
        rem10 -= takeSr;
        if (rem10 > 0) {
          var takeSsr = Math.min(rates.SSR, rem10);
          rates.SSR -= takeSsr;
          rem10 -= takeSsr;
        }
        if (rem10 > 0) {
          var avail10 = totalAdd - rem10;
          var scale10 = avail10 > 0 ? avail10 / totalAdd : 0;
          addUr *= scale10;
          addLr *= scale10;
          addBoss *= scale10;
        }
      }

      rates.UR += addUr;
      rates.LR += addLr;
      if (hasBoss) {
        rates.BOSS += addBoss;
      }
    }

    // 既存4バナーは BOSS=0 を厳密固定
    if (!hasBoss) {
      rates.BOSS = 0.0;
    }

    // 丸め誤差を吸収して合計 100.0000 に正規化
    var sum = 0;
    for (var i = 0; i < RARITY_ORDER.length; i++) {
      var rk = RARITY_ORDER[i];
      rates[rk] = Math.max(0, roundRate(rates[rk]));
      sum += rates[rk];
    }
    var diff = roundRate(100 - sum);
    if (diff !== 0) {
      var adjustKey = rates.N > 0
        ? 'N'
        : (rates.SR > 0 ? 'SR' : (rates.UR > 0 ? 'UR' : (rates.LR > 0 ? 'LR' : 'BOSS')));
      rates[adjustKey] = Math.max(0, roundRate(rates[adjustKey] + diff));
    }

    return rates;
  }

  function getBannerRates(bannerId, saveState, options) {
    var banner = has(BANNERS, bannerId) ? BANNERS[bannerId] : BANNERS.banner_standard;
    var work = createWorkingSave(saveState);
    var opts = isObj(options) ? options : {};
    var dailyElement = getDailyElement(opts.date);
    var rates = computePullRates(
      banner,
      work.gacha.pity_ur,
      work.gacha.pity_lr,
      work.gacha.pity_boss,
      opts.isTenGuaranteeSlot === true
    );

    return {
      bannerId: banner.id,
      includesBossCards: banner.includesBossCards === true,
      N: rates.N,
      R: rates.R,
      SR: rates.SR,
      SSR: rates.SSR,
      UR: rates.UR,
      LR: rates.LR,
      BOSS: rates.BOSS,
      pityUr: work.gacha.pity_ur,
      pityLr: work.gacha.pity_lr,
      pityBoss: work.gacha.pity_boss,
      dailyElement: dailyElement
    };
  }

  /* =========================================================
   * 4. ピックアップ判定・レアリティ/カード抽選・演出生成
   * =======================================================*/
  function isPickupCard(card, bannerId, dateOrElement) {
    if (!card || !has(BANNERS, bannerId)) return false;
    var banner = BANNERS[bannerId];

    if (banner.pickupType === 'boss_legend') {
      return isBossCard(card);
    }

    // 既存4バナーではボスカードは一切ピックアップ対象外
    if (isBossCard(card)) return false;
    if (banner.pickupType === 'none') return false;

    if (banner.pickupType === 'new_tribes') {
      if (NEW_TRIBES.indexOf(card.tribe) !== -1) return true;
      if (card.category === 'fusion' && card.fusion_recipe && Array.isArray(card.fusion_recipe.required_tribes)) {
        var req = card.fusion_recipe.required_tribes;
        for (var i = 0; i < req.length; i++) {
          if (NEW_TRIBES.indexOf(req[i]) !== -1) return true;
        }
      }
      return false;
    }

    if (banner.pickupType === 'fusion_legend') {
      return card.category === 'fusion' || card.rarity === 'LR';
    }

    if (banner.pickupType === 'element_daily') {
      var targetEl = (typeof dateOrElement === 'string' && DAILY_ELEMENTS.indexOf(dateOrElement) !== -1)
        ? dateOrElement
        : getDailyElement(dateOrElement);
      return card.element === targetEl;
    }

    return false;
  }

  function rollRarity(rates, rng) {
    var roll = rng() * 100;
    var acc = 0;
    var lastNonZero = 'N';
    for (var i = 0; i < RARITY_ORDER.length; i++) {
      var rk = RARITY_ORDER[i];
      var w = rates[rk] || 0;
      if (w > 0) lastNonZero = rk;
      acc += w;
      if (roll < acc) return rk;
    }
    return lastNonZero;
  }

  /**
   * 指定レアリティのカード一覧を取得。
   * - rarity === 'BOSS' かつ includeBoss !== false のときはボスカードのみ返す（不在時は LR 側へ安全フォールバック）。
   * - 通常レアリティ（N/R/SR/SSR/UR/LR）は常に非ボスプールから取得し、ボスカードの混入を100%防ぐ。
   */
  function getPoolForRarity(rarity, options) {
    var opts = isObj(options) ? options : {};
    var allowBoss = opts.includeBoss === true || (opts.includeBoss !== false && rarity === 'BOSS');

    if (rarity === 'BOSS') {
      if (allowBoss) {
        var bosses = getBossCardPool();
        if (bosses.length > 0) return bosses;
      }
      // ボスカード未読込時の安全フォールバック（LR → UR）
      return getPoolForRarity('LR', { includeBoss: false });
    }

    var cards = getCardPool(false);
    var matched = [];
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] && cards[i].rarity === rarity) matched.push(cards[i]);
    }
    if (matched.length > 0) return matched;

    var normalOrder = ['N', 'R', 'SR', 'SSR', 'UR', 'LR'];
    var baseRank = normalOrder.indexOf(rarity);
    if (baseRank < 0) baseRank = 1;
    for (var dist = 1; dist < normalOrder.length; dist++) {
      var lowerIdx = baseRank - dist;
      var upperIdx = baseRank + dist;
      if (lowerIdx >= 0) {
        var lowKey = normalOrder[lowerIdx];
        for (var j = 0; j < cards.length; j++) {
          if (cards[j] && cards[j].rarity === lowKey) matched.push(cards[j]);
        }
        if (matched.length > 0) return matched;
      }
      if (upperIdx < normalOrder.length) {
        var upKey = normalOrder[upperIdx];
        for (var k = 0; k < cards.length; k++) {
          if (cards[k] && cards[k].rarity === upKey) matched.push(cards[k]);
        }
        if (matched.length > 0) return matched;
      }
    }
    return cards.slice();
  }

  function isOwnedCard(collection, cardId) {
    return has(collection, cardId) && !!collection[cardId] && collection[cardId].owned === true;
  }

  function filterUnowned(pool, collection) {
    var out = [];
    for (var i = 0; i < pool.length; i++) {
      if (!isOwnedCard(collection, pool[i].id)) out.push(pool[i]);
    }
    return out;
  }

  function selectCardFromBanner(rarity, banner, dailyElement, collection, pityInfo, rng) {
    var includeBoss = banner && banner.includesBossCards === true && rarity === 'BOSS';
    var rarityPool = getPoolForRarity(rarity, { includeBoss: includeBoss });
    if (!rarityPool.length) return null;

    var isHardBoss = isObj(pityInfo) ? pityInfo.isHardBoss === true : false;
    var isPityGuaranteed = isObj(pityInfo)
      ? (pityInfo.isHardBoss === true || pityInfo.isHardUr === true || pityInfo.isHardLr === true)
      : !!pityInfo;

    var targetPool = rarityPool;
    if (banner.pickupType !== 'none' && banner.pickupType !== 'boss_legend' && banner.pickupRateShare > 0) {
      var puPool = [];
      var nonPuPool = [];
      for (var i = 0; i < rarityPool.length; i++) {
        if (isPickupCard(rarityPool[i], banner.id, dailyElement)) {
          puPool.push(rarityPool[i]);
        } else {
          nonPuPool.push(rarityPool[i]);
        }
      }
      if (puPool.length > 0 && nonPuPool.length > 0) {
        targetPool = rng() < banner.pickupRateShare ? puPool : nonPuPool;
      } else if (puPool.length > 0) {
        targetPool = puPool;
      }
    }

    // 天井確定枠：BOSS天井は80%、UR/LR天井は75%の確率で未所持カードを優先選出
    if (isPityGuaranteed) {
      var priorityRate = (isHardBoss && rarity === 'BOSS')
        ? COSTS.UNOWNED_BOSS_PRIORITY_RATE
        : COSTS.UNOWNED_PRIORITY_RATE;
      var unownedInTarget = filterUnowned(targetPool, collection);
      if (unownedInTarget.length > 0 && rng() < priorityRate) {
        return pickOne(unownedInTarget, rng);
      }
      if (unownedInTarget.length === 0 && targetPool !== rarityPool) {
        var unownedInAll = filterUnowned(rarityPool, collection);
        if (unownedInAll.length > 0 && rng() < priorityRate) {
          return pickOne(unownedInAll, rng);
        }
      }
    }

    return pickOne(targetPool, rng);
  }

  function gateColorForRarity(rarity) {
    if (rarity === 'BOSS') return 'crimson_blackout';
    if (rarity === 'LR') return 'blackout';
    if (rarity === 'UR') return 'rainbow';
    if (rarity === 'SSR') return 'gold';
    if (rarity === 'SR') return 'purple';
    return 'blue';
  }

  /**
   * 二段階昇格＆LR暗転＆BOSS紅蓮降臨の演出仕様オブジェクトを生成（専用乱数ストリームで実行）
   * - BOSS: isBossDescent=true, isLrBlackout=true, gateColor='crimson_blackout'
   *         40% 開幕紅蓮暗転 / 35% UR→紅蓮暗転BOSS / 25% SSR→UR→紅蓮暗転BOSS
   */
  function buildPresentation(actualRarity, reducedFlashSafe, presRng) {
    var rng = typeof presRng === 'function' ? presRng : Math.random;
    var shownStage1 = actualRarity;
    var shownStage2 = null;
    var upgradeSteps = 0;
    var isLrBlackout = false;
    var isBossDescent = false;
    var gateColor = gateColorForRarity(actualRarity);

    if (actualRarity === 'SSR') {
      // 1段階昇格 25%（R/SR → SSR）
      if (rng() < 0.25) {
        upgradeSteps = 1;
        shownStage1 = rng() < 0.5 ? 'R' : 'SR';
        gateColor = gateColorForRarity(shownStage1);
      }
    } else if (actualRarity === 'UR') {
      // 2段階昇格 12%（R/SR → SSR → UR）、1段階昇格 25%（SSR → UR）
      var rUr = rng();
      if (rUr < 0.12) {
        upgradeSteps = 2;
        shownStage1 = rng() < 0.5 ? 'R' : 'SR';
        shownStage2 = 'SSR';
        gateColor = gateColorForRarity(shownStage1);
      } else if (rUr < 0.37) {
        upgradeSteps = 1;
        shownStage1 = 'SSR';
        gateColor = gateColorForRarity('SSR');
      }
    } else if (actualRarity === 'LR') {
      // 2段階昇格 35%（SR/SSR → UR → LR暗転）、1段階昇格 25%（UR → LR暗転）、開幕暗転 40%
      isLrBlackout = true;
      var rLr = rng();
      if (rLr < 0.35) {
        upgradeSteps = 2;
        shownStage1 = rng() < 0.5 ? 'SR' : 'SSR';
        shownStage2 = 'UR';
        gateColor = gateColorForRarity(shownStage1);
      } else if (rLr < 0.60) {
        upgradeSteps = 1;
        shownStage1 = 'UR';
        gateColor = gateColorForRarity('UR');
      } else {
        upgradeSteps = 0;
        shownStage1 = 'LR';
        gateColor = 'blackout';
      }
    } else if (actualRarity === 'BOSS') {
      // 40% 開幕紅蓮暗転 / 35% 1段階昇格（UR→紅蓮暗転BOSS）/ 25% 2段階昇格（SSR→UR→紅蓮暗転BOSS）
      isBossDescent = true;
      isLrBlackout = true;
      gateColor = 'crimson_blackout';
      var rBoss = rng();
      if (rBoss < 0.40) {
        upgradeSteps = 0;
        shownStage1 = 'BOSS';
        shownStage2 = null;
      } else if (rBoss < 0.75) {
        upgradeSteps = 1;
        shownStage1 = 'UR';
        shownStage2 = null;
      } else {
        upgradeSteps = 2;
        shownStage1 = 'SSR';
        shownStage2 = 'UR';
      }
    }

    return {
      gateColor: gateColor,
      shownRarityStage1: shownStage1,
      shownRarityStage2: shownStage2,
      upgradeSteps: upgradeSteps,
      isLrBlackout: isLrBlackout,
      isBossDescent: isBossDescent,
      reducedFlashSafe: !!reducedFlashSafe
    };
  }

  /* =========================================================
   * 5. カード獲得・ダブり凸（キラ/覚醒Lv1〜5）・かけら計算（共通）
   * =======================================================*/
  function applyCardAcquisition(workSave, card, collectionDiff) {
    var rarity = has(SHARD_RATES.dupe, card.rarity) ? card.rarity : 'R';
    var collection = workSave.collection;
    var owned = isOwnedCard(collection, card.id);

    if (!owned) {
      collection[card.id] = { owned: true, kira_level: 1, count: 1 };
      if (collectionDiff) collectionDiff[card.id] = clone(collection[card.id]);
      return {
        cardId: card.id,
        rarity: card.rarity,
        isNew: true,
        isDupe: false,
        isOverflow: false,
        prevKiraLevel: 0,
        newKiraLevel: 1,
        count: 1,
        shardsGained: 0
      };
    }

    var entry = collection[card.id];
    var prevKira = Math.min(COSTS.MAX_KIRA_LEVEL, Math.max(1, toNonNegInt(entry.kira_level, 1)));
    var isOverflow = prevKira >= COSTS.MAX_KIRA_LEVEL;
    var newKira = isOverflow ? COSTS.MAX_KIRA_LEVEL : prevKira + 1;
    var shardsGained = isOverflow ? SHARD_RATES.overflow[rarity] : SHARD_RATES.dupe[rarity];

    entry.owned = true;
    entry.kira_level = newKira;
    entry.count = toNonNegInt(entry.count, 1) + 1;
    workSave.cross_shards += shardsGained;
    if (collectionDiff) collectionDiff[card.id] = clone(entry);

    return {
      cardId: card.id,
      rarity: card.rarity,
      isNew: false,
      isDupe: true,
      isOverflow: isOverflow,
      prevKiraLevel: prevKira,
      newKiraLevel: newKira,
      count: entry.count,
      shardsGained: shardsGained
    };
  }

  /* =========================================================
   * 6. ガチャ実行 pull()
   * =======================================================*/
  function pull(params) {
    var p = isObj(params) ? params : {};
    var currency = typeof p.currency === 'string' ? p.currency : 'jewel';
    var isFixedTicket = currency === 'ssr_ticket' || currency === 'ur_ticket';

    var bannerId = p.bannerId;
    if (!bannerId && isFixedTicket) bannerId = 'banner_standard';
    if (!has(BANNERS, bannerId)) {
      return { ok: false, reason: 'unknown_banner', message: 'バナーが みつかりません' };
    }
    var banner = BANNERS[bannerId];

    // 支払い種別と回数の検証
    var count;
    if (currency === 'ten_ticket') {
      count = p.count === undefined ? 10 : p.count;
      if (count !== 10) {
        return { ok: false, reason: 'invalid_count', message: '10れんチケットは 10れん せんようです' };
      }
    } else if (isFixedTicket) {
      count = p.count === undefined ? 1 : p.count;
      if (count !== 1) {
        return { ok: false, reason: 'invalid_count', message: 'かくていチケットは 1かいずつ ひけます' };
      }
    } else if (currency === 'jewel' || currency === 'ticket') {
      count = p.count === undefined ? 1 : p.count;
      if (count !== 1 && count !== 10) {
        return { ok: false, reason: 'invalid_count', message: 'ガチャは 1れん か 10れんで ひけます' };
      }
    } else {
      return { ok: false, reason: 'invalid_currency', message: 'つかう アイテムが ただしくありません' };
    }

    var cards = getCardPool(banner.includesBossCards === true);
    if (!cards.length) {
      return { ok: false, reason: 'no_cards', message: 'カードデータが よみこまれていません' };
    }

    var workSave = createWorkingSave(p.save);
    var spent = {
      currency: currency,
      amount: 0,
      jewels: 0,
      tickets: { normal: 0, ten: 0, ssr: 0, ur: 0 }
    };

    // コスト検証・減算（作業コピーのみ）
    if (currency === 'jewel') {
      var jewelCost = count === 10 ? COSTS.TEN_JEWEL : COSTS.SINGLE_JEWEL;
      if (workSave.cross_jewels < jewelCost) {
        return {
          ok: false,
          reason: 'not_enough_jewels',
          message: 'クロスジュエルが たりません',
          required: jewelCost,
          available: workSave.cross_jewels
        };
      }
      workSave.cross_jewels -= jewelCost;
      spent.amount = jewelCost;
      spent.jewels = jewelCost;
    } else if (currency === 'ticket') {
      if (workSave.tickets.normal < count) {
        return {
          ok: false,
          reason: 'not_enough_tickets',
          message: 'ガチャチケットが たりません',
          required: count,
          available: workSave.tickets.normal
        };
      }
      workSave.tickets.normal -= count;
      spent.amount = count;
      spent.tickets.normal = count;
    } else if (currency === 'ten_ticket') {
      if (workSave.tickets.ten < 1) {
        return {
          ok: false,
          reason: 'not_enough_ten_tickets',
          message: '10れんチケットが たりません',
          required: 1,
          available: workSave.tickets.ten
        };
      }
      workSave.tickets.ten -= 1;
      spent.amount = 1;
      spent.tickets.ten = 1;
    } else if (currency === 'ssr_ticket') {
      if (workSave.tickets.ssr < 1) {
        return {
          ok: false,
          reason: 'not_enough_ssr_tickets',
          message: 'SSRかくていチケットが たりません',
          required: 1,
          available: workSave.tickets.ssr
        };
      }
      workSave.tickets.ssr -= 1;
      spent.amount = 1;
      spent.tickets.ssr = 1;
    } else if (currency === 'ur_ticket') {
      if (workSave.tickets.ur < 1) {
        return {
          ok: false,
          reason: 'not_enough_ur_tickets',
          message: 'URかくていチケットが たりません',
          required: 1,
          available: workSave.tickets.ur
        };
      }
      workSave.tickets.ur -= 1;
      spent.amount = 1;
      spent.tickets.ur = 1;
    }

    // 抽選本体用と演出用で乱数ストリームを完全分離
    var drawRng = createSeededRng(p.seed);
    var presRng = createPresentationRng(p.seed, p.presentationSeed);
    var dailyElement = getDailyElement(p.date);
    var reducedFlashSafe = workSave.settings.reduced_flash === true;
    var results = [];
    var collectionDiff = {};
    var totalShardsGained = 0;

    for (var slot = 0; slot < count; slot++) {
      var isTenGuaranteeSlot = count === 10 && slot === 9 && !isFixedTicket;
      var isHardBoss = false;
      var isHardUr = false;
      var isHardLr = false;
      var slotRates;

      if (currency === 'ssr_ticket') {
        slotRates = TICKET_SSR_RATES;
      } else if (currency === 'ur_ticket') {
        slotRates = TICKET_UR_RATES;
      } else {
        var nextUr = workSave.gacha.pity_ur + 1;
        var nextLr = workSave.gacha.pity_lr + 1;
        var nextBoss = workSave.gacha.pity_boss + 1;
        isHardBoss = banner.includesBossCards === true && nextBoss >= COSTS.HARD_PITY_BOSS;
        isHardLr = !isHardBoss && nextLr >= COSTS.HARD_PITY_LR;
        isHardUr = !isHardBoss && !isHardLr && nextUr >= COSTS.HARD_PITY_UR;
        slotRates = computePullRates(
          banner,
          workSave.gacha.pity_ur,
          workSave.gacha.pity_lr,
          workSave.gacha.pity_boss,
          isTenGuaranteeSlot
        );
      }

      var rolledRarity = rollRarity(slotRates, drawRng);
      var card = selectCardFromBanner(
        rolledRarity,
        banner,
        dailyElement,
        workSave.collection,
        { isHardBoss: isHardBoss, isHardUr: isHardUr, isHardLr: isHardLr },
        drawRng
      );
      var actualRarity = card.rarity;

      // 天井カウント更新＆リセット（確定チケットは天井温存）
      if (!isFixedTicket) {
        workSave.gacha.pity_ur += 1;
        workSave.gacha.pity_lr += 1;
        if (actualRarity === 'LR') {
          workSave.gacha.pity_lr = 0;
          workSave.gacha.pity_ur = 0;
        } else if (actualRarity === 'UR') {
          workSave.gacha.pity_ur = 0;
        }

        // 専用ボス天井は banner_boss_legend のみ増減・他バナーでは温存
        if (banner.includesBossCards === true) {
          workSave.gacha.pity_boss += 1;
          if (actualRarity === 'BOSS') {
            workSave.gacha.pity_boss = 0;
          }
        }
      }

      workSave.gacha.total_pulls += 1;
      if (actualRarity === 'LR') {
        workSave.gacha.lr_obtained += 1;
      } else if (actualRarity === 'BOSS') {
        workSave.gacha.boss_obtained += 1;
      }

      var presentation = buildPresentation(actualRarity, reducedFlashSafe, presRng);
      if (presentation.upgradeSteps === 2) {
        workSave.gacha.two_stage_upgrades += 1;
      }

      var acq = applyCardAcquisition(workSave, card, collectionDiff);
      totalShardsGained += acq.shardsGained;

      results.push({
        slotIndex: slot,
        cardId: card.id,
        card: card,
        actualRarity: actualRarity,
        isPickup: isPickupCard(card, banner.id, dailyElement),
        isTenGuaranteeSlot: isTenGuaranteeSlot,
        isPityTriggered: isHardBoss || isHardUr || isHardLr,
        pityType: isHardBoss ? 'boss_hard' : (isHardLr ? 'lr_hard' : (isHardUr ? 'ur_hard' : null)),
        isNew: acq.isNew,
        isDupe: acq.isDupe,
        isOverflow: acq.isOverflow,
        prevKiraLevel: acq.prevKiraLevel,
        newKiraLevel: acq.newKiraLevel,
        shardsGained: acq.shardsGained,
        presentation: presentation
      });
    }

    return {
      ok: true,
      reason: null,
      bannerId: banner.id,
      dailyElement: dailyElement,
      count: count,
      results: results,
      spent: spent,
      pityAfter: {
        ur: workSave.gacha.pity_ur,
        lr: workSave.gacha.pity_lr,
        boss: workSave.gacha.pity_boss
      },
      totalShardsGained: totalShardsGained,
      updates: {
        cross_jewels: workSave.cross_jewels,
        cross_shards: workSave.cross_shards,
        tickets: clone(workSave.tickets),
        gacha: clone(workSave.gacha),
        collection: clone(workSave.collection),
        collectionDiff: collectionDiff
      }
    };
  }

  /* =========================================================
   * 7. かけら交換所 exchangeShards() ＆ クロススター交換 exchangeCrossStar()
   * =======================================================*/
  /**
   * クロススター（⭐5個）で未所持の通常/合体カードを1枚解放（純関数）。
   * ボスカードは対象外として分かりやすい案内メッセージを返す。
   */
  function exchangeCrossStar(params) {
    var p = isObj(params) ? params : {};
    var cardId = p.cardId;
    var card = getCardById(cardId);

    if (!card) {
      return { ok: false, reason: 'unknown_card', message: 'カードが みつかりません' };
    }

    var workSave = createWorkingSave(p.save);
    var cost = COSTS.CROSS_STAR_COST;

    if (isBossCard(card)) {
      return {
        ok: false,
        reason: 'boss_not_exchangeable',
        message: 'ボスカードは クロススターこうかん たいしょうがい だよ！ きょうりょくボスげきは・ボスガチャ・かけら2000で ゲットしよう！',
        cardId: cardId,
        cost: cost,
        starsLeft: workSave.cross_stars
      };
    }

    if (isOwnedCard(workSave.collection, cardId)) {
      return {
        ok: false,
        reason: 'already_owned',
        message: 'もう もっている カードです',
        cardId: cardId,
        cost: cost,
        newKiraLevel: workSave.collection[cardId].kira_level,
        starsLeft: workSave.cross_stars
      };
    }

    if (workSave.cross_stars < cost) {
      return {
        ok: false,
        reason: 'not_enough_stars',
        message: 'クロススターが たりません',
        cardId: cardId,
        cost: cost,
        newKiraLevel: 0,
        starsLeft: workSave.cross_stars
      };
    }

    workSave.cross_stars -= cost;
    workSave.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
    var collectionDiff = {};
    collectionDiff[cardId] = clone(workSave.collection[cardId]);

    return {
      ok: true,
      reason: null,
      mode: 'cross_star',
      cardId: cardId,
      cost: cost,
      prevKiraLevel: 0,
      newKiraLevel: 1,
      starsLeft: workSave.cross_stars,
      updates: {
        cross_stars: workSave.cross_stars,
        collection: clone(workSave.collection),
        collectionDiff: collectionDiff
      }
    };
  }

  function exchangeShards(params) {
    var p = isObj(params) ? params : {};
    var cardId = p.cardId;
    var mode = p.mode;

    if (mode === 'cross_star' || mode === 'star') {
      return exchangeCrossStar(p);
    }

    var card = getCardById(cardId);
    if (!card) {
      return { ok: false, reason: 'unknown_card', message: 'カードが みつかりません' };
    }
    if (mode !== 'unlock' && mode !== 'limit_break') {
      return { ok: false, reason: 'invalid_mode', message: 'こうかん モードが ただしくありません' };
    }

    var workSave = createWorkingSave(p.save);
    var rarity = has(SHARD_RATES.unlock, card.rarity) ? card.rarity : 'R';
    var owned = isOwnedCard(workSave.collection, cardId);
    var collectionDiff = {};

    if (mode === 'unlock') {
      if (owned) {
        return {
          ok: false,
          reason: 'already_owned',
          message: 'もう もっている カードです',
          cost: SHARD_RATES.unlock[rarity],
          newKiraLevel: workSave.collection[cardId].kira_level,
          shardsLeft: workSave.cross_shards
        };
      }
      var unlockCost = SHARD_RATES.unlock[rarity];
      if (workSave.cross_shards < unlockCost) {
        return {
          ok: false,
          reason: 'not_enough_shards',
          message: 'クロスのかけらが たりません',
          cost: unlockCost,
          newKiraLevel: 0,
          shardsLeft: workSave.cross_shards
        };
      }
      workSave.cross_shards -= unlockCost;
      workSave.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
      collectionDiff[cardId] = clone(workSave.collection[cardId]);

      return {
        ok: true,
        reason: null,
        mode: 'unlock',
        cardId: cardId,
        cost: unlockCost,
        prevKiraLevel: 0,
        newKiraLevel: 1,
        shardsLeft: workSave.cross_shards,
        updates: {
          cross_shards: workSave.cross_shards,
          collection: clone(workSave.collection),
          collectionDiff: collectionDiff
        }
      };
    }

    // mode === 'limit_break'
    if (!owned) {
      return {
        ok: false,
        reason: 'not_owned',
        message: 'まずは カードを てにいれよう',
        cost: SHARD_RATES.limit_break[rarity],
        newKiraLevel: 0,
        shardsLeft: workSave.cross_shards
      };
    }

    var entry = workSave.collection[cardId];
    var prevKira = Math.min(COSTS.MAX_KIRA_LEVEL, Math.max(1, toNonNegInt(entry.kira_level, 1)));
    if (prevKira >= COSTS.MAX_KIRA_LEVEL) {
      return {
        ok: false,
        reason: 'already_max_kira',
        message: isBossCard(card) ? 'もう かくせいLv5（マックス）です！' : 'もう キラLv5（マックス）です！',
        cost: 0,
        newKiraLevel: COSTS.MAX_KIRA_LEVEL,
        shardsLeft: workSave.cross_shards
      };
    }

    var lbCost = SHARD_RATES.limit_break[rarity];
    if (workSave.cross_shards < lbCost) {
      return {
        ok: false,
        reason: 'not_enough_shards',
        message: 'クロスのかけらが たりません',
        cost: lbCost,
        newKiraLevel: prevKira,
        shardsLeft: workSave.cross_shards
      };
    }

    workSave.cross_shards -= lbCost;
    entry.owned = true;
    entry.kira_level = prevKira + 1;
    entry.count = toNonNegInt(entry.count, 1) + 1;
    collectionDiff[cardId] = clone(entry);

    return {
      ok: true,
      reason: null,
      mode: 'limit_break',
      cardId: cardId,
      cost: lbCost,
      prevKiraLevel: prevKira,
      newKiraLevel: entry.kira_level,
      shardsLeft: workSave.cross_shards,
      updates: {
        cross_shards: workSave.cross_shards,
        collection: clone(workSave.collection),
        collectionDiff: collectionDiff
      }
    };
  }

  /* =========================================================
   * 8. ゲットチャレンジ風「ラッキー5枚シャッフル」（§4 & v3.0安全化）
   * =======================================================*/
  /** 指定レアリティ配列（5枚）から重複を極力避けて5枚のカードIDを選ぶ */
  function pickFiveCardsForBoard(raritySlots, rng) {
    var picked = [];
    var used = {};
    for (var i = 0; i < raritySlots.length; i++) {
      var slotRarity = raritySlots[i];
      var pool = getPoolForRarity(slotRarity, { includeBoss: slotRarity === 'BOSS' });
      var unused = [];
      for (var j = 0; j < pool.length; j++) {
        if (!has(used, pool[j].id)) unused.push(pool[j]);
      }
      var chosen = pickOne(unused.length > 0 ? unused : pool, rng);
      if (chosen) {
        picked.push(chosen.id);
        used[chosen.id] = true;
      }
    }
    return fisherYatesShuffle(picked, rng);
  }

  function extractBoardId(board) {
    if (!isObj(board)) return null;
    if (typeof board.id === 'string' && board.id.length > 0) return board.id;
    if (typeof board.boardId === 'string' && board.boardId.length > 0) return board.boardId;
    return null;
  }

  function extractBoardGeneration(board) {
    if (!isObj(board)) return null;
    if (typeof board.generation === 'number' && isFinite(board.generation) && board.generation >= 0) {
      return Math.floor(board.generation);
    }
    return null;
  }

  /**
   * ラッキー5枚シャッフルのチャレンジボード4組を生成する（純関数）。
   * - 枠0: カジュアル (SR1, R2, N2 / ハート1)
   * - 枠1: チャンス (SSR1, SR1, R2, N1 / ハート2)
   *        ※ miss_streak >= 3 のとき「SSR2枚確定・消費ハート1」ボーナスボードへ自動昇格
   * - 枠2: ハイレア (UR1, SR1, R2, N1 / ハート3)
   * - 枠3: スペシャル (SSR2, SR1, R1, N1 / ハート2)
   *        ※ 10%でゴッドボード出現：
   *           うち50%は「👑 ボス・ゴッドボード！！」(tier:'boss_god', BOSS1, LR1, UR1, SSR2 / ハート3)
   *           うち50%は通常「ゴッドボード！！」(tier:'god', LR1, UR2, SSR2 / ハート3)
   */
  function generateShuffleBoards(save, seed) {
    var workSave = createWorkingSave(save);
    var rng = createSeededRng(seed);
    var missStreak = workSave.lucky_shuffle.miss_streak;
    var isBonusSlot2 = missStreak >= COSTS.BONUS_BOARD_MISS_STREAK;
    var isGodBoard = rng() < COSTS.GOD_BOARD_RATE;
    var hasBossPool = getBossCardPool().length > 0;
    var isBossGodBoard = isGodBoard && hasBossPool && (rng() < COSTS.BOSS_GOD_BOARD_SHARE);

    var nextGeneration = workSave.lucky_shuffle.board_generation + 1;
    var rivals = fisherYatesShuffle(SHUFFLE_RIVALS, rng).slice(0, 4);

    var slot3Spec;
    if (isBossGodBoard) {
      slot3Spec = {
        tier: 'boss_god',
        label: '👑 ボス・ゴッドボード！！',
        heartCost: 3,
        isGodBoard: true,
        isBossGodBoard: true,
        isBonusBoard: false,
        rarities: ['BOSS', 'LR', 'UR', 'SSR', 'SSR']
      };
    } else if (isGodBoard) {
      slot3Spec = {
        tier: 'god',
        label: 'ゴッドボード！！',
        heartCost: 3,
        isGodBoard: true,
        isBossGodBoard: false,
        isBonusBoard: false,
        rarities: ['LR', 'UR', 'UR', 'SSR', 'SSR']
      };
    } else {
      slot3Spec = {
        tier: 'special',
        label: 'スペシャル',
        heartCost: 2,
        isGodBoard: false,
        isBossGodBoard: false,
        isBonusBoard: false,
        rarities: ['SSR', 'SSR', 'SR', 'R', 'N']
      };
    }

    var specs = [
      {
        tier: 'casual',
        label: 'カジュアル',
        heartCost: 1,
        isGodBoard: false,
        isBossGodBoard: false,
        isBonusBoard: false,
        rarities: ['SR', 'R', 'R', 'N', 'N']
      },
      isBonusSlot2
        ? {
            tier: 'bonus',
            label: 'ラッキー ボーナス！',
            heartCost: 1,
            isGodBoard: false,
            isBossGodBoard: false,
            isBonusBoard: true,
            rarities: ['SSR', 'SSR', 'SR', 'R', 'N']
          }
        : {
            tier: 'chance',
            label: 'チャンス',
            heartCost: 2,
            isGodBoard: false,
            isBossGodBoard: false,
            isBonusBoard: false,
            rarities: ['SSR', 'SR', 'R', 'R', 'N']
          },
      {
        tier: 'high_rare',
        label: 'ハイレア',
        heartCost: 3,
        isGodBoard: false,
        isBossGodBoard: false,
        isBonusBoard: false,
        rarities: ['UR', 'SR', 'R', 'R', 'N']
      },
      slot3Spec
    ];

    var boards = [];
    for (var i = 0; i < specs.length; i++) {
      var spec = specs[i];
      var rival = rivals[i] || SHUFFLE_RIVALS[i % SHUFFLE_RIVALS.length];
      var boardId = 'board_g' + nextGeneration + '_' + i + '_' + Math.floor(rng() * 1000000000);
      boards.push({
        index: i,
        id: boardId,
        boardId: boardId,
        generation: nextGeneration,
        tier: spec.tier,
        label: spec.label,
        rivalName: rival.name,
        rivalEmoji: rival.emoji,
        heartCost: spec.heartCost,
        isGodBoard: spec.isGodBoard,
        isBossGodBoard: spec.isBossGodBoard,
        isBonusBoard: spec.isBonusBoard,
        cards: pickFiveCardsForBoard(spec.rarities, rng),
        played: false
      });
    }

    workSave.lucky_shuffle.boards = clone(boards);
    workSave.lucky_shuffle.board_generation = nextGeneration;

    return {
      boards: boards,
      boardGeneration: nextGeneration,
      updates: {
        lucky_shuffle: clone(workSave.lucky_shuffle)
      }
    };
  }

  /**
   * ラッキー5枚シャッフルを実行（Fisher-Yates公平1/5抽選・純関数）。
   * - 通常呼び出しでは保存済み盤面の ID・世代を厳格検証し、盤面の直接渡し（params.board）を拒否する。
   * - 直接盤面渡しはテスト専用明示オプション（allowDirectBoardForTest: true）のみ受理。
   * - 消費・獲得・使用済み印（played: true ＆ played_board_ids 追記）を同一タイミングで確定し2回引きを根治。
   */
  function playLuckyShuffle(params) {
    var p = isObj(params) ? params : {};
    var boardIndex = p.boardIndex;
    var reqBoardId = typeof p.boardId === 'string' && p.boardId.length > 0 ? p.boardId : null;
    var reqGeneration = (typeof p.boardGeneration === 'number' && isFinite(p.boardGeneration))
      ? Math.floor(p.boardGeneration)
      : ((typeof p.generation === 'number' && isFinite(p.generation)) ? Math.floor(p.generation) : null);
    var pickIndex = p.pickIndex;
    var useJewelForHeart = p.useJewelForHeart === true;
    var allowDirectBoardForTest = p.allowDirectBoardForTest === true;

    if (typeof pickIndex !== 'number' || !isFinite(pickIndex) || Math.floor(pickIndex) !== pickIndex || pickIndex < 0 || pickIndex > 4) {
      return { ok: false, reason: 'invalid_pick_index', message: 'えらぶ カードの ばしょが ただしくありません' };
    }

    var workSave = createWorkingSave(p.save);
    var boards = workSave.lucky_shuffle.boards;
    var playedBoardIds = workSave.lucky_shuffle.played_board_ids;
    var savedGeneration = workSave.lucky_shuffle.board_generation;
    var board = null;
    var resolvedBoardIndex = null;
    var resolvedBoardId = null;
    var resolvedGeneration = null;

    // 盤面直接渡しはテスト明示オプション以外では完全拒否（工藤監査バグ根治）
    if (p.board !== undefined) {
      if (!allowDirectBoardForTest) {
        return {
          ok: false,
          reason: 'direct_board_forbidden',
          message: 'ほぞんずみの ボードから えらんでね'
        };
      }
      if (!isObj(p.board) || !Array.isArray(p.board.cards) || p.board.cards.length !== 5) {
        return { ok: false, reason: 'invalid_board', message: 'ボードのデータが ただしくありません' };
      }
      board = clone(p.board);
      resolvedBoardId = extractBoardId(board) || reqBoardId;
      resolvedGeneration = extractBoardGeneration(board);
    } else {
      if (!Array.isArray(boards) || !boards.length) {
        return { ok: false, reason: 'no_boards', message: 'チャレンジボードが ありません' };
      }

      var hasValidIndex = typeof boardIndex === 'number' && isFinite(boardIndex) && Math.floor(boardIndex) === boardIndex;

      if (reqBoardId !== null) {
        // boardId 指定時は保存済み盤面から ID 一致を厳格検索
        var foundIdx = -1;
        for (var bi = 0; bi < boards.length; bi++) {
          if (extractBoardId(boards[bi]) === reqBoardId) {
            foundIdx = bi;
            break;
          }
        }
        if (foundIdx === -1) {
          return { ok: false, reason: 'board_not_found', message: 'ボードが みつかりません' };
        }
        if (hasValidIndex && foundIdx !== boardIndex) {
          return { ok: false, reason: 'board_id_mismatch', message: 'ボードの じょうほうが いっちしません' };
        }
        resolvedBoardIndex = foundIdx;
        board = boards[foundIdx];
      } else if (hasValidIndex) {
        if (boardIndex < 0 || boardIndex >= boards.length) {
          return { ok: false, reason: 'invalid_board_index', message: 'ボードが みつかりません' };
        }
        resolvedBoardIndex = boardIndex;
        board = boards[boardIndex];
      } else {
        return { ok: false, reason: 'missing_board_ref', message: 'ボードが えらばれていません' };
      }

      if (!isObj(board) || !Array.isArray(board.cards) || board.cards.length !== 5) {
        return { ok: false, reason: 'invalid_board', message: 'ボードのデータが ただしくありません' };
      }

      resolvedBoardId = extractBoardId(board);
      if (!resolvedBoardId) {
        return { ok: false, reason: 'missing_board_id', message: 'ボードの ばんごうが ただしくありません' };
      }

      resolvedGeneration = extractBoardGeneration(board);
      if (reqGeneration !== null) {
        if (resolvedGeneration === null || resolvedGeneration !== reqGeneration) {
          return { ok: false, reason: 'board_generation_mismatch', message: 'ボードが こうしんされました。 もういちど えらんでね' };
        }
      }
      if (savedGeneration > 0 && resolvedGeneration !== null && resolvedGeneration !== savedGeneration) {
        return { ok: false, reason: 'stale_board_generation', message: 'ふるい ボードは つかえません' };
      }
    }

    // 同一盤面の2回引き完全防止（played フラグ ＋ played_board_ids 履歴の二重検証）
    if (board.played === true || (resolvedBoardId && playedBoardIds.indexOf(resolvedBoardId) !== -1)) {
      return { ok: false, reason: 'board_already_played', message: 'このボードは もう あそびました' };
    }

    // 盤面内5枚のカード実在をコスト消費前に全検証（途中失敗でハートだけ減るのを防ぐ）
    for (var ci = 0; ci < board.cards.length; ci++) {
      if (!getCardById(board.cards[ci])) {
        return { ok: false, reason: 'unknown_card', message: 'ボードの カードが みつかりません' };
      }
    }

    var heartCost = Math.max(1, toNonNegInt(board.heartCost, 1));
    var currentHearts = workSave.lucky_shuffle.hearts;
    var heartsSpent = 0;
    var jewelsSpent = 0;

    if (currentHearts >= heartCost) {
      heartsSpent = heartCost;
    } else {
      var missingHearts = heartCost - currentHearts;
      var neededJewels = missingHearts * COSTS.HEART_JEWEL;
      if (!useJewelForHeart) {
        return {
          ok: false,
          reason: 'not_enough_hearts',
          message: 'ラッキーハートが たりません',
          heartsLeft: currentHearts,
          missingHearts: missingHearts,
          neededJewels: neededJewels
        };
      }
      if (workSave.cross_jewels < neededJewels) {
        return {
          ok: false,
          reason: 'not_enough_jewels',
          message: 'ハートほじゅうの ジュエルが たりません',
          heartsLeft: currentHearts,
          missingHearts: missingHearts,
          neededJewels: neededJewels
        };
      }
      heartsSpent = currentHearts;
      jewelsSpent = neededJewels;
    }

    // 厳密な Fisher-Yates 公平 1/5 シャッフル（抽選本体と演出用乱数を分離）
    var drawRng = createSeededRng(p.seed);
    var presRng = createPresentationRng(p.seed, p.presentationSeed);
    var revealedAll = fisherYatesShuffle(board.cards, drawRng);
    var pickedCardId = revealedAll[pickIndex];
    var cardObj = getCardById(pickedCardId);
    if (!cardObj) {
      return { ok: false, reason: 'unknown_card', message: 'えらばれた カードが みつかりません' };
    }
    var shufflePattern = pickOne(SHUFFLE_PATTERNS, presRng);

    // すべての検証・抽選完了後に消費・獲得・使用済み印を同一タイミングで確定
    workSave.lucky_shuffle.hearts = currentHearts - heartsSpent;
    workSave.cross_jewels -= jewelsSpent;

    var collectionDiff = {};
    var cardResult = applyCardAcquisition(workSave, cardObj, collectionDiff);

    // R以下なら連続ハズレ加算、SR以上ならリセット
    var rank = has(RARITY_RANK, cardObj.rarity) ? RARITY_RANK[cardObj.rarity] : 1;
    if (rank <= RARITY_RANK.R) {
      workSave.lucky_shuffle.miss_streak += 1;
    } else {
      workSave.lucky_shuffle.miss_streak = 0;
    }

    workSave.lucky_shuffle.total_plays += 1;
    if (rank >= RARITY_RANK.UR) {
      workSave.lucky_shuffle.ur_plus_hits += 1;
    }
    if (cardObj.rarity === 'BOSS') {
      workSave.gacha.boss_obtained += 1;
    }

    if (resolvedBoardIndex !== null && Array.isArray(workSave.lucky_shuffle.boards) && workSave.lucky_shuffle.boards[resolvedBoardIndex]) {
      workSave.lucky_shuffle.boards[resolvedBoardIndex].played = true;
    }
    if (resolvedBoardId && playedBoardIds.indexOf(resolvedBoardId) === -1) {
      playedBoardIds.push(resolvedBoardId);
      if (playedBoardIds.length > MAX_PLAYED_BOARD_IDS) {
        workSave.lucky_shuffle.played_board_ids = playedBoardIds.slice(playedBoardIds.length - MAX_PLAYED_BOARD_IDS);
      }
    }
    if (resolvedGeneration !== null && workSave.lucky_shuffle.board_generation === 0) {
      workSave.lucky_shuffle.board_generation = resolvedGeneration;
    }

    return {
      ok: true,
      reason: null,
      boardIndex: resolvedBoardIndex,
      boardId: resolvedBoardId,
      boardGeneration: resolvedGeneration,
      pickIndex: pickIndex,
      pickedCard: pickedCardId,
      card: cardObj,
      revealedAll: revealedAll,
      cardResult: cardResult,
      heartsSpent: heartsSpent,
      jewelsSpent: jewelsSpent,
      heartsLeft: workSave.lucky_shuffle.hearts,
      missStreak: workSave.lucky_shuffle.miss_streak,
      shufflePattern: shufflePattern,
      updates: {
        cross_jewels: workSave.cross_jewels,
        cross_shards: workSave.cross_shards,
        gacha: clone(workSave.gacha),
        collection: clone(workSave.collection),
        collectionDiff: collectionDiff,
        lucky_shuffle: clone(workSave.lucky_shuffle)
      }
    };
  }

  /* =========================================================
   * 9. 公開 API
   * =======================================================*/
  BCB.Gacha = Object.freeze({
    RARITY_ORDER: RARITY_ORDER,
    RARITY_RANK: RARITY_RANK,
    BANNERS: BANNERS,
    BANNER_LIST: BANNER_LIST,
    COSTS: COSTS,
    SHARD_RATES: SHARD_RATES,
    TEN_SLOT_GUARANTEE_RATES: TEN_SLOT_GUARANTEE_RATES,
    TEN_SLOT_BOSS_GUARANTEE_RATES: TEN_SLOT_BOSS_GUARANTEE_RATES,
    DAILY_ELEMENTS: DAILY_ELEMENTS,
    SHUFFLE_PATTERNS: SHUFFLE_PATTERNS,
    getDailyElement: getDailyElement,
    isPickupCard: isPickupCard,
    getBannerRates: getBannerRates,
    buildPresentation: buildPresentation,
    pull: pull,
    exchangeShards: exchangeShards,
    exchangeCrossStar: exchangeCrossStar,
    exchangeCrossStars: exchangeCrossStar,
    generateShuffleBoards: generateShuffleBoards,
    playLuckyShuffle: playLuckyShuffle,
    createSeededRng: createSeededRng,
    fisherYatesShuffle: fisherYatesShuffle
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
