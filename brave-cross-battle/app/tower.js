/*
 * ブレイブ・クロス・バトル v3.0 — エンドレス・クロスタワー（ローグライト連戦）
 *
 * 読み込み順: (cards_boss_v3.js) → data.js → (cards_v2.js) → engine.js → tower.js
 * 公開するもの: window.BCB.Tower
 *
 * 設計の柱:
 *   1. レリック（おまもり）全20種（コモン6・レア6・レジェンド8）
 *      - rel_master_medal を UR/LR/BOSS へ拡張
 *      - 新レリック2種（rel_boss_crown / rel_overdrive_core）追加
 *   2. 1F〜10F ノコギリ波ペーシング（FLOOR_BEATS）＋ 11F〜エンドレス5階周期スケーリング
 *   3. FNV-1a 32bit + Murmur3 finalizer による用途別サブシード完全分離
 *      (floor_enemy / floor_reward / floor_trial_boss / floor_relic / battle_deck / battle_ai)
 *   4. ラン専用セーブ brave_cross_battle_tower_run_v2（+_backup・破損時自動復旧・バージョン検証）
 *      と精算原子化（settlementId 固定・保存失敗時は未精算保持で再試行可能・二重精算100%防止）
 *   5. 試合結果の厳格検証（runId / floor / matchRevision / battleId / 完了状態）＆引き分け保護
 *   6. ボスカード対応（開始デッキ最大2枚・5F/10F報酬30%でおためしボスカード出現）
 */
(function (root) {
  'use strict';

  var BCB = root.BCB = root.BCB || {};

  // ------------------------------------------------------------------
  // 1. 定数・セーブキー
  // ------------------------------------------------------------------
  var VERSION = '3.0.0';
  var RUN_SAVE_KEY = 'brave_cross_battle_tower_run_v2';
  var RUN_BACKUP_KEY = RUN_SAVE_KEY + '_backup';
  var SETTLEMENT_HISTORY_KEY = 'brave_cross_battle_tower_settlements_v3';
  var RUN_SAVE_VERSION = 3;

  var DECK_MIN = 8;
  var DECK_MAX = 15;
  var BOSS_CARD_DECK_LIMIT = 2;
  var TRIAL_BOSS_CHANCE = 0.30;
  var MAX_BOOST = 400;
  var BOOST_STEP = 200;
  var SKIP_CARD_JEWELS = 30;
  var PHOENIX_REVIVE_LIFE = 3;
  var MIN_MAX_LIFE = 3;
  var DAILY_PARTICIPATION_JEWELS = 200;
  var DAILY_FLOOR_JEWELS = 30;
  var MAX_DAILY_RANKINGS = 50;
  var MAX_SETTLEMENT_HISTORY = 200;

  var RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS'];
  var RARITY_RANK = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 };

  var VALID_STAGES = ['pre_battle', 'reward_card', 'reward_relic', 'rest', 'pending_settlement'];

  // メモリフォールバック（localStorage が存在しない環境のみ使用）
  var memoryStore = Object.create(null);
  var fallbackDailyRankings = [];
  var fallbackSettledMap = Object.create(null);
  var lastLoadError = null;
  var runIdSeq = 0;

  // ------------------------------------------------------------------
  // 2. 小道具
  // ------------------------------------------------------------------
  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.keys(value).forEach(function (k) { deepFreeze(value[k]); });
    }
    return value;
  }

  function fail(code, message, extra) {
    var out = { ok: false, code: code, message: message };
    if (isObj(extra)) {
      Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    }
    return out;
  }

  function cleanPlayerName(name) {
    var text = typeof name === 'string' ? name.trim() : '';
    return text ? Array.from(text).slice(0, 12).join('') : 'プレイヤー1';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateKey(date) {
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      return date.trim();
    }
    var d = Object.prototype.toString.call(date) === '[object Date]' && !isNaN(date.getTime())
      ? date
      : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function makeSettlementId(runId) {
    return 'settle_' + String(runId || 'unknown');
  }

  function isBossCard(card) {
    return !!(card && (card.category === 'boss' || card.rarity === 'BOSS'));
  }

  function isDeckableCard(card) {
    return !!(card && card.category !== 'fusion');
  }

  function isSaveResultOk(res) {
    if (res === true) return true;
    if (isObj(res) && res.ok === true) return true;
    return false;
  }

  // ------------------------------------------------------------------
  // 3. 決定論的サブシード導出（FNV-1a 32bit + Murmur3 finalizer）＆ PRNG
  // ------------------------------------------------------------------
  /**
   * ランシード文字列と用途・階層などのパーツから決定論的な 32bit 符号なし整数を導出する。
   * パーツ境界に区切りバイト (0x1f) を入れるため連結衝突が起きない。
   */
  function deriveSubSeed(seedStr) {
    var h = 2166136261 >>> 0; // FNV-1a 32bit offset basis
    for (var i = 0; i < arguments.length; i++) {
      var part = arguments[i] === undefined || arguments[i] === null ? '' : String(arguments[i]);
      for (var j = 0; j < part.length; j++) {
        h ^= part.charCodeAt(j) & 0xff;
        h = Math.imul(h, 16777619) >>> 0;
        var hi = part.charCodeAt(j) >>> 8;
        if (hi) {
          h ^= hi;
          h = Math.imul(h, 16777619) >>> 0;
        }
      }
      h ^= 0x1f;
      h = Math.imul(h, 16777619) >>> 0;
    }
    // MurmurHash3 32bit finalizer (fmix32)
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  /** Mulberry32 決定論的乱数生成器（0 以上 1 未満を返す）。 */
  function seededRng(seed) {
    var a = (typeof seed === 'string' ? deriveSubSeed(seed) : (seed >>> 0));
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, n) {
    if (n <= 1) return 0;
    return Math.min(n - 1, Math.floor(rng() * n));
  }

  function pickOne(rng, list) {
    return list[randInt(rng, list.length)];
  }

  function weightedPick(rng, items, weightFn) {
    var total = 0;
    var weights = items.map(function (it) {
      var w = Math.max(0, weightFn(it));
      total += w;
      return w;
    });
    if (total <= 0) return pickOne(rng, items);
    var r = rng() * total;
    for (var i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }

  // ------------------------------------------------------------------
  // 4. レリック（おまもり）全20種（コモン6・レア6・レジェンド8）
  // ------------------------------------------------------------------
  var RELICS = [
    // コモン 6種
    {
      id: 'rel_ember_charm',
      name: 'ほのおのおまもり',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '🔥',
      color: '#FF5A36',
      description: 'ほのお カードの パワー +150！',
      effect: { element: 'fire', powerBonus: 150 }
    },
    {
      id: 'rel_gale_feather',
      name: 'はやてのはね',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '🪶',
      color: '#2ECC71',
      description: 'かぜ・かみなり カードの パワー +120！',
      effect: { elements: ['wind', 'thunder'], powerBonus: 120 }
    },
    {
      id: 'rel_aqua_drop',
      name: 'みずのしずく',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '💧',
      color: '#1E90FF',
      description: 'みず・ひかり カードの パワー +120！',
      effect: { elements: ['water', 'light'], powerBonus: 120 }
    },
    {
      id: 'rel_shadow_orb',
      name: 'やみのまがたま',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '🔮',
      color: '#8E44AD',
      description: 'やみ カードの パワー +180！',
      effect: { element: 'dark', powerBonus: 180 }
    },
    {
      id: 'rel_energy_crystal',
      name: 'パワーけっしょう',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_turn_start',
      timings: ['on_turn_start'],
      emoji: '💎',
      color: '#2D7FF9',
      description: '1ターンめの はじめの パワーたま +1！',
      effect: { turn1EnergyBonus: 1 }
    },
    {
      id: 'rel_heart_seed',
      name: 'いのちのタネ',
      rarity: 'common',
      rarityLabel: 'コモン',
      timing: 'on_run_start',
      timings: ['on_run_start', 'on_floor_clear'],
      emoji: '🌱',
      color: '#FF6FA5',
      description: 'さいだいライフ +1、てにいれたとき ライフ +2！',
      effect: { maxLifeDelta: 1, immediateHeal: 2 }
    },
    // レア 6種
    {
      id: 'rel_evo_crown',
      name: 'しんかのかんむり',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_evolve',
      timings: ['on_evolve'],
      emoji: '👑',
      color: '#FFC83D',
      description: 'ちょうしんか ボーナスが +250 → +400 に アップ！',
      effect: { evolutionPowerOverride: 400, evolutionPowerBonus: 150 }
    },
    {
      id: 'rel_burst_battery',
      name: 'バーストでんち',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_turn_start',
      timings: ['on_turn_start', 'on_battle_start'],
      emoji: '🔋',
      color: '#FFB300',
      description: 'バトルの はじめに バーストゲージ +34（1めもり）！',
      effect: { initialBurstGain: 34 }
    },
    {
      id: 'rel_iron_aegis',
      name: 'てっぺきのたて',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_battle_start',
      timings: ['on_battle_start', 'on_damage'],
      emoji: '🛡️',
      color: '#3FA9F5',
      description: 'バトルで さいしょに まけた ダメージを 1 へらす！',
      effect: { firstDamageReduction: 1 }
    },
    {
      id: 'rel_lucky_dice',
      name: 'ラッキーダイス',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_turn_start',
      timings: ['on_turn_start', 'on_power_calc'],
      emoji: '🎲',
      color: '#B366FF',
      description: 'ぐうすうターンに ランダムで パワー +150！',
      effect: { evenTurnRandomPower: 150, chance: 0.5 }
    },
    {
      id: 'rel_tribe_banner',
      name: 'なかまのはた',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '🚩',
      color: '#E67E22',
      description: 'ひかっている クロスチャージ 1つにつき パワー +60！',
      effect: { powerPerCharge: 60 }
    },
    {
      id: 'rel_vampire_fang',
      name: 'きゅうしゅうのキバ',
      rarity: 'rare',
      rarityLabel: 'レア',
      timing: 'on_win',
      timings: ['on_win'],
      emoji: '🦇',
      color: '#E0483E',
      description: '2ダメージいじょう あたえて かつと ライフ +1（1バトル1かい）！',
      effect: { minDamageForHeal: 2, healAmount: 1, maxPerBattle: 1 }
    },
    // レジェンド 8種
    {
      id: 'rel_cross_reactor',
      name: 'クロスリアクター',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_fusion',
      timings: ['on_fusion'],
      emoji: '⚡',
      color: '#FF66CC',
      description: 'クロスごうたいの たま -1（さいしょう2）＆ 2→3かい まで！',
      effect: { fusionCostDiscount: 1, fusionCostMin: 2, fusionLimitOverride: 3 }
    },
    {
      id: 'rel_double_edge',
      name: 'げきりんのつるぎ',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_power_calc',
      timings: ['on_power_calc', 'on_run_start'],
      emoji: '⚔️',
      color: '#FF2E63',
      description: 'パワー いつも +200！ ただし さいだいライフ -1（さいしょう3）',
      effect: { flatPowerBonus: 200, maxLifeDelta: -1, minMaxLife: MIN_MAX_LIFE }
    },
    {
      id: 'rel_phoenix_plume',
      name: 'ふしちょうのはね',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_lethal',
      timings: ['on_lethal'],
      emoji: '🕊️',
      color: '#FF7A1A',
      description: 'ぼうけんちゅう 1かいだけ、ライフ0になっても ライフ3で ふっかつ！',
      effect: { reviveLife: PHOENIX_REVIVE_LIFE, usesPerRun: 1 }
    },
    {
      id: 'rel_rainbow_prism',
      name: 'にじいろプリズム',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_power_calc',
      timings: ['on_power_calc'],
      emoji: '🌈',
      color: '#22B8CF',
      description: 'ぞくせい あいしょうボーナスが +300 → +500 に アップ！',
      effect: { elementAdvantageOverride: 500 }
    },
    {
      id: 'rel_time_hourglass',
      name: 'ときのすなどけい',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_turn_start',
      timings: ['on_turn_start'],
      emoji: '⏳',
      color: '#7C5CFF',
      description: '3ターンごとに てふだ1まい ひく＆パワーたま +1！',
      effect: { everyNTurns: 3, drawBonus: 1, energyBonus: 1 }
    },
    {
      id: 'rel_master_medal',
      name: 'チャンピオンメダル',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_power_calc',
      timings: ['on_power_calc', 'on_reward'],
      emoji: '🏅',
      color: '#FFD700',
      description: 'UR/LR/BOSS パワー +250！ デッキに 1まい あるごとに ジュエル +10%！',
      effect: { highRarityPowerBonus: 250, rarities: ['UR', 'LR', 'BOSS'], jewelBonusPerCard: 0.1 }
    },
    {
      id: 'rel_boss_crown',
      name: 'ボスのおうかん',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_power_calc',
      timings: ['on_power_calc', 'on_boss_summon'],
      emoji: '👑',
      color: '#FF1E56',
      description: 'ボスカードの パワー +200＆しょうかん ゲージ +20！',
      effect: { bossPowerBonus: 200, bossSummonBurstGain: 20 }
    },
    {
      id: 'rel_overdrive_core',
      name: 'オーバードライブ・コア',
      rarity: 'legend',
      rarityLabel: 'レジェンド',
      timing: 'on_power_calc',
      timings: ['on_power_calc', 'on_gauge_gain'],
      emoji: '🌈',
      color: '#00E5FF',
      description: 'ゲージの たまりかた +30%＆オーバードライブ パワー +200！',
      effect: { gaugeGainMultiplier: 1.3, gaugeGainBonusRate: 0.3, overdrivePowerBonus: 200, overdrivePowerOverride: 900 }
    }
  ];

  var RELICS_BY_ID = RELICS.reduce(function (map, relic) {
    map[relic.id] = relic;
    return map;
  }, {});

  // ------------------------------------------------------------------
  // 5. 1F〜10F ノコギリ波 FLOOR_BEATS ＋ 11F〜エンドレス5階周期スケーリング
  // ------------------------------------------------------------------
  var FLOOR_BEATS = [
    {
      floor: 1, room: 'floor_1', type: 'teach', nodeType: 'teach', label: 'はじめての バトル',
      intensity: 0.20, enemyLife: 4, enemyPowerBonus: -100, cpuLevel: 'easy',
      jewelReward: 60, ticketReward: 0, hasCardReward: true, hasRelicReward: false,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 0, fusionSlots: 0
    },
    {
      floor: 2, room: 'floor_2', type: 'combat', nodeType: 'combat', label: 'つうじょう バトル',
      intensity: 0.45, enemyLife: 4, enemyPowerBonus: 0, cpuLevel: 'easy',
      jewelReward: 60, ticketReward: 0, hasCardReward: true, hasRelicReward: false,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 0, fusionSlots: 0
    },
    {
      floor: 3, room: 'floor_3', type: 'rest', nodeType: 'rest', label: 'きゅうけいじょ',
      intensity: 0.10, enemyLife: 0, enemyPowerBonus: 0, cpuLevel: null,
      jewelReward: 0, ticketReward: 0, hasCardReward: false, hasRelicReward: false,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 1, fusionSlots: 0
    },
    {
      floor: 4, room: 'floor_4', type: 'elite', nodeType: 'elite', label: 'つよい てき バトル',
      intensity: 0.72, enemyLife: 5, enemyPowerBonus: 100, cpuLevel: 'normal',
      jewelReward: 100, ticketReward: 0, hasCardReward: true, hasRelicReward: true,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 0, fusionSlots: 1
    },
    {
      floor: 5, room: 'floor_5', type: 'midboss', nodeType: 'midboss', label: 'タワー ちゅうボス',
      intensity: 0.85, enemyLife: 6, enemyPowerBonus: 150, cpuLevel: 'normal',
      jewelReward: 150, ticketReward: 0, hasCardReward: true, hasRelicReward: true,
      cardMinRarity: 'SR', hasRule: true, isBoss: true, restActions: 0, fusionSlots: 1
    },
    {
      floor: 6, room: 'floor_6', type: 'rest', nodeType: 'rest', label: 'きゅうけいじょ',
      intensity: 0.10, enemyLife: 0, enemyPowerBonus: 0, cpuLevel: null,
      jewelReward: 0, ticketReward: 0, hasCardReward: false, hasRelicReward: false,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 1, fusionSlots: 0
    },
    {
      floor: 7, room: 'floor_7', type: 'combat', nodeType: 'combat', label: 'とくべつ ルール バトル',
      intensity: 0.55, enemyLife: 5, enemyPowerBonus: 150, cpuLevel: 'normal',
      jewelReward: 60, ticketReward: 0, hasCardReward: true, hasRelicReward: false,
      cardMinRarity: null, hasRule: true, isBoss: false, restActions: 0, fusionSlots: 0
    },
    {
      floor: 8, room: 'floor_8', type: 'elite', nodeType: 'elite', label: 'マスター きょうてき バトル',
      intensity: 0.80, enemyLife: 6, enemyPowerBonus: 200, cpuLevel: 'hard',
      jewelReward: 120, ticketReward: 0, hasCardReward: true, hasRelicReward: true,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 0, fusionSlots: 2
    },
    {
      floor: 9, room: 'floor_9', type: 'rest', nodeType: 'rest', label: 'けっせんまえの おおきな きゅうけい',
      intensity: 0.20, enemyLife: 0, enemyPowerBonus: 0, cpuLevel: null,
      jewelReward: 0, ticketReward: 0, hasCardReward: false, hasRelicReward: false,
      cardMinRarity: null, hasRule: false, isBoss: false, restActions: 2, fusionSlots: 0
    },
    {
      floor: 10, room: 'floor_10', type: 'climax', nodeType: 'climax', label: 'ちょうじょうボス',
      intensity: 1.00, enemyLife: 7, enemyPowerBonus: 250, cpuLevel: 'hard',
      jewelReward: 500, ticketReward: 2, hasCardReward: true, hasRelicReward: true,
      cardMinRarity: 'SSR', hasRule: true, isBoss: true, restActions: 0, fusionSlots: 2
    }
  ];

  /**
   * 1F〜10Fは FLOOR_BEATS、11F〜は5階周期エンドレス定義を返す。
   */
  function getFloorBeat(floor) {
    var f = Math.max(1, Math.floor(Number(floor) || 1));
    if (f <= FLOOR_BEATS.length) return clone(FLOOR_BEATS[f - 1]);

    var k = f - 10;
    var mod = f % 5;
    var enemyPowerBonus = 250 + Math.min(900, k * 45);
    var enemyLife = Math.min(10, 6 + Math.floor(k / 4));
    var baseJewel = 80 + Math.min(120, Math.floor(k / 5) * 20);
    var cpuLevel = f <= 3 ? 'easy' : f <= 7 ? 'normal' : 'hard';

    if (mod === 1) {
      return {
        floor: f, room: 'floor_' + f, type: 'combat', nodeType: 'combat', label: 'エンドレス バトル',
        intensity: 0.60, enemyLife: enemyLife, enemyPowerBonus: enemyPowerBonus, cpuLevel: cpuLevel,
        jewelReward: baseJewel, ticketReward: 0, hasCardReward: true, hasRelicReward: false,
        cardMinRarity: null, hasRule: true, isBoss: false, restActions: 0, fusionSlots: 1
      };
    }
    if (mod === 2) {
      return {
        floor: f, room: 'floor_' + f, type: 'elite', nodeType: 'elite', label: 'エンドレス つよい てき バトル',
        intensity: 0.78, enemyLife: enemyLife, enemyPowerBonus: enemyPowerBonus, cpuLevel: cpuLevel,
        jewelReward: baseJewel + 40, ticketReward: 0, hasCardReward: true, hasRelicReward: true,
        cardMinRarity: null, hasRule: false, isBoss: false, restActions: 0, fusionSlots: 2
      };
    }
    if (mod === 3) {
      return {
        floor: f, room: 'floor_' + f, type: 'rest', nodeType: 'rest', label: 'てんくう きゅうけいじょ',
        intensity: 0.15, enemyLife: 0, enemyPowerBonus: 0, cpuLevel: null,
        jewelReward: 0, ticketReward: 0, hasCardReward: false, hasRelicReward: false,
        cardMinRarity: null, hasRule: false, isBoss: false, restActions: 1, fusionSlots: 0
      };
    }
    if (mod === 4) {
      return {
        floor: f, room: 'floor_' + f, type: 'elite', nodeType: 'elite', label: 'エンドレス つよい てき バトル',
        intensity: 0.85, enemyLife: enemyLife, enemyPowerBonus: enemyPowerBonus, cpuLevel: 'hard',
        jewelReward: baseJewel + 60, ticketReward: 0, hasCardReward: true, hasRelicReward: false,
        cardMinRarity: null, hasRule: true, isBoss: false, restActions: 0, fusionSlots: 2
      };
    }
    // mod === 0: 5階ごとのエンドレスボス（15F, 20F, 25F...）
    return {
      floor: f, room: 'floor_' + f, type: 'climax', nodeType: 'climax', label: 'エンドレス ボス',
      intensity: 0.98, enemyLife: Math.min(10, enemyLife + 1), enemyPowerBonus: enemyPowerBonus + 50, cpuLevel: 'hard',
      jewelReward: baseJewel + 200, ticketReward: 1, hasCardReward: true, hasRelicReward: true,
      cardMinRarity: 'SR', hasRule: true, isBoss: true, restActions: 0, fusionSlots: 2
    };
  }

  /**
   * level-design ペーシング検証: 問題がなければ空配列を返す。
   */
  function pacingProblems(beats, high, maxHighRun) {
    var list = Array.isArray(beats) ? beats : FLOOR_BEATS;
    var hi = typeof high === 'number' ? high : 0.7;
    var maxRun = typeof maxHighRun === 'number' ? maxHighRun : 2;
    var problems = [];
    var run = 0;

    for (var i = 0; i < list.length; i++) {
      var beat = list[i];
      var name = beat.room || ('floor_' + (beat.floor || (i + 1)));
      var type = beat.type || beat.nodeType;
      run = beat.intensity >= hi ? run + 1 : 0;
      if (run > maxRun) {
        problems.push(name + ': ' + run + ' high-intensity beats in a row');
      }
      if (type === 'climax' && (i === 0 || (list[i - 1].type || list[i - 1].nodeType) !== 'rest')) {
        problems.push(name + ': no rest beat right before the climax');
      }
    }
    if (list.length > 0 && (list[0].type || list[0].nodeType) !== 'teach') {
      problems.push((list[0].room || 'floor_1') + ': the level does not open with a teach beat');
    }
    return problems;
  }

  // ------------------------------------------------------------------
  // 6. データアクセスヘルパ（v1 / v2 / v3 ボスカード全互換）
  // ------------------------------------------------------------------
  function getData() {
    if (!BCB.Data) throw new Error('[BCB.Tower] window.BCB.Data が よみこまれていません');
    return BCB.Data;
  }

  function getExternalBossCards() {
    var ext = root.BCB_CARDS_V3_BOSS;
    if (ext && Array.isArray(ext.BOSS_CARDS)) return ext.BOSS_CARDS;
    if (ext && Array.isArray(ext.CARDS)) return ext.CARDS;
    return [];
  }

  function getAllCards() {
    var d = getData();
    var base = Array.isArray(d.CARDS) ? d.CARDS.slice() : [];
    var seen = Object.create(null);
    base.forEach(function (c) {
      if (c && c.id) seen[c.id] = true;
    });
    // data.js にまだ未結合の環境でも BCB_CARDS_V3_BOSS を自動認識する
    getExternalBossCards().forEach(function (bc) {
      if (bc && bc.id && !seen[bc.id]) {
        base.push(bc);
        seen[bc.id] = true;
      }
    });
    return base;
  }

  function getCardsById() {
    var d = getData();
    var map = Object.create(null);
    if (d.CARDS_BY_ID) {
      Object.keys(d.CARDS_BY_ID).forEach(function (k) {
        map[k] = d.CARDS_BY_ID[k];
      });
    } else if (Array.isArray(d.CARDS)) {
      d.CARDS.forEach(function (c) {
        if (c && c.id) map[c.id] = c;
      });
    }
    getExternalBossCards().forEach(function (bc) {
      if (bc && bc.id && !has(map, bc.id)) {
        map[bc.id] = bc;
      }
    });
    return map;
  }

  function getNormalCards() {
    return getAllCards().filter(function (c) { return c.category !== 'fusion' && !isBossCard(c); });
  }

  function getBossCards() {
    return getAllCards().filter(isBossCard);
  }

  function getFusionCards() {
    return getAllCards().filter(function (c) { return c.category === 'fusion'; });
  }

  function countDeckBossCards(deck) {
    if (!Array.isArray(deck)) return 0;
    var cardsById = getCardsById();
    var count = 0;
    deck.forEach(function (entry) {
      var cid = typeof entry === 'string' ? entry : (isObj(entry) ? entry.cardId : null);
      if (cid && has(cardsById, cid) && isBossCard(cardsById[cid])) {
        count += 1;
      }
    });
    return count;
  }

  function getSpecialRules() {
    var d = getData();
    var rules = Array.isArray(d.SPECIAL_RULES) ? d.SPECIAL_RULES : [];
    // タワーはライフ引継ぎ仕様のため、ライフ強制3化ルールは除外する
    var filtered = rules.filter(function (r) { return r.id !== 'rule_speed_3'; });
    return filtered.length ? filtered : rules;
  }

  function getStyleConfig(styleId) {
    var d = getData();
    var styles = d.STYLES || {};
    if (has(styles, styleId)) return styles[styleId];
    return styleId === 'master'
      ? { id: 'master', initial_life: 5 }
      : { id: 'hero', initial_life: 6 };
  }

  function getRentalDeckIds() {
    var d = getData();
    var preset = d.PRESET_DECKS && d.PRESET_DECKS.balance && Array.isArray(d.PRESET_DECKS.balance.cards)
      ? d.PRESET_DECKS.balance.cards.slice()
      : [];
    var cardsById = getCardsById();
    var valid = preset.filter(function (id) { return has(cardsById, id) && isDeckableCard(cardsById[id]); });
    if (valid.length >= DECK_MIN) return valid.slice(0, 10);
    return getNormalCards().slice(0, 10).map(function (c) { return c.id; });
  }

  // ------------------------------------------------------------------
  // 7. ラン専用セーブ管理（プロフィールセーブと完全分離・読取例外分離）
  // ------------------------------------------------------------------
  function getStorage() {
    try {
      if (typeof root.localStorage !== 'undefined' && root.localStorage !== null) {
        return root.localStorage;
      }
    } catch (e) {
      // ストレージアクセス不可時はメモリへフォールバック
    }
    return null;
  }

  function storageGetDetail(key) {
    var st = getStorage();
    if (st) {
      try {
        return { ok: true, value: st.getItem(key), error: null };
      } catch (e) {
        return { ok: false, value: null, error: e };
      }
    }
    return { ok: true, value: has(memoryStore, key) ? memoryStore[key] : null, error: null };
  }

  function storageGet(key) {
    var d = storageGetDetail(key);
    return d.ok ? d.value : null;
  }

  function storageSet(key, value) {
    var st = getStorage();
    if (st) {
      try { st.setItem(key, value); return true; } catch (e) { return false; }
    }
    memoryStore[key] = value;
    return true;
  }

  function storageRemove(key) {
    var st = getStorage();
    if (st) {
      try { st.removeItem(key); } catch (e) { /* 削除不可でも続行 */ }
    }
    delete memoryStore[key];
  }

  function parseRunJson(raw) {
    if (!raw || typeof raw !== 'string') return { ok: false, reason: 'empty', data: null };
    try {
      var parsed = JSON.parse(raw);
      if (!isObj(parsed)) return { ok: false, reason: 'not_object', data: null };
      return { ok: true, reason: null, data: parsed };
    } catch (e) {
      return { ok: false, reason: 'parse_error', data: null };
    }
  }

  function migrateRun_1_to_2(d) {
    var out = clone(d);
    out.version = 2;
    if (typeof out.seed !== 'string') out.seed = String(out.seed || 'TOWER-00000001');
    if (typeof out.phoenixUsed !== 'boolean') out.phoenixUsed = false;
    if (!isObj(out.pendingChoices)) {
      out.pendingChoices = { cards: [], relics: [], restActionsLeft: 0 };
    }
    if (typeof out.clearedFloors !== 'number') {
      out.clearedFloors = Math.max(0, (Number(out.floor) || 1) - 1);
    }
    return out;
  }

  function migrateRun_2_to_3(d) {
    var out = clone(d);
    out.version = 3;
    if (typeof out.settlementId !== 'string' || !out.settlementId) {
      out.settlementId = makeSettlementId(out.runId);
    }
    if (typeof out.matchRevision !== 'number' || !isFinite(out.matchRevision) || out.matchRevision < 0) {
      out.matchRevision = 0;
    }
    if (!isObj(out.activeBattle)) {
      out.activeBattle = null;
    }
    if (typeof out.lastCompletedBattleId !== 'string') {
      out.lastCompletedBattleId = null;
    }
    if (!isObj(out.pendingSettlement)) {
      out.pendingSettlement = null;
    }
    if (isObj(out.pendingChoices) && !Array.isArray(out.pendingChoices.cardDetails)) {
      var cards = Array.isArray(out.pendingChoices.cards) ? out.pendingChoices.cards : [];
      out.pendingChoices.cardDetails = cards.map(function (cid) {
        return { cardId: cid, isTrialBoss: false, badgeText: null };
      });
    }
    return out;
  }

  var RUN_MIGRATIONS = {
    1: migrateRun_1_to_2,
    2: migrateRun_2_to_3
  };

  function normalizeCardDetails(pendingCards, rawDetails, cardsById) {
    var detailById = Object.create(null);
    if (Array.isArray(rawDetails)) {
      rawDetails.forEach(function (d) {
        if (isObj(d) && typeof d.cardId === 'string' && has(cardsById, d.cardId)) {
          detailById[d.cardId] = {
            cardId: d.cardId,
            isTrialBoss: d.isTrialBoss === true,
            badgeText: d.isTrialBoss === true ? (typeof d.badgeText === 'string' && d.badgeText ? d.badgeText : '👑 おためしボスカード！') : null
          };
        }
      });
    }
    return pendingCards.map(function (cid) {
      if (has(detailById, cid)) return detailById[cid];
      var isBoss = isBossCard(cardsById[cid]);
      return {
        cardId: cid,
        isTrialBoss: isBoss,
        badgeText: isBoss ? '👑 おためしボスカード！' : null
      };
    });
  }

  function validateAndNormalizeRun(rawData) {
    if (!isObj(rawData)) return { ok: false, reason: 'invalid_shape', run: null };
    var v = rawData.version;
    if (typeof v !== 'number' || !isFinite(v) || Math.floor(v) !== v || v < 1) {
      return { ok: false, reason: 'invalid_version', run: null };
    }
    if (v > RUN_SAVE_VERSION) {
      return { ok: false, reason: 'newer_version', version: v, run: null };
    }

    var data = clone(rawData);
    while (v < RUN_SAVE_VERSION) {
      if (!RUN_MIGRATIONS[v]) return { ok: false, reason: 'missing_migration', run: null };
      data = RUN_MIGRATIONS[v](data);
      v += 1;
      data.version = v;
    }

    if (typeof data.runId !== 'string' || !data.runId) {
      return { ok: false, reason: 'missing_run_id', run: null };
    }
    if (typeof data.seed !== 'string' || !data.seed) {
      return { ok: false, reason: 'missing_seed', run: null };
    }
    if (!Array.isArray(data.deck) || data.deck.length < 1) {
      return { ok: false, reason: 'missing_deck', run: null };
    }

    var cardsById = getCardsById();
    var validDeck = [];
    var maxUidNum = 0;
    var bossCount = 0;
    data.deck.forEach(function (entry, idx) {
      if (!isObj(entry) || typeof entry.cardId !== 'string' || !has(cardsById, entry.cardId)) return;
      var card = cardsById[entry.cardId];
      if (!isDeckableCard(card)) return;
      if (isBossCard(card)) {
        if (bossCount >= BOSS_CARD_DECK_LIMIT) return;
        bossCount += 1;
      }
      var uid = typeof entry.uid === 'string' && entry.uid ? entry.uid : ('t_' + (idx + 1));
      var m = /^t_(\d+)$/.exec(uid);
      if (m) maxUidNum = Math.max(maxUidNum, Number(m[1]));
      var boost = typeof entry.towerBoost === 'number' && isFinite(entry.towerBoost)
        ? clamp(Math.floor(entry.towerBoost), 0, MAX_BOOST)
        : 0;
      var normalizedEntry = { uid: uid, cardId: entry.cardId, towerBoost: boost };
      if (entry.isTrialBoss === true) normalizedEntry.isTrialBoss = true;
      validDeck.push(normalizedEntry);
    });
    if (validDeck.length < DECK_MIN) {
      return { ok: false, reason: 'corrupt_deck', run: null };
    }

    var style = data.style === 'master' ? 'master' : 'hero';
    var styleConf = getStyleConfig(style);
    var maxLife = typeof data.maxLife === 'number' && isFinite(data.maxLife)
      ? Math.max(MIN_MAX_LIFE, Math.floor(data.maxLife))
      : (styleConf.initial_life || 6);
    var life = typeof data.life === 'number' && isFinite(data.life)
      ? clamp(Math.floor(data.life), 0, maxLife)
      : maxLife;
    var floor = typeof data.floor === 'number' && isFinite(data.floor)
      ? Math.max(1, Math.floor(data.floor))
      : 1;
    var stage = VALID_STAGES.indexOf(data.stage) >= 0 ? data.stage : 'pre_battle';

    var relics = [];
    if (Array.isArray(data.relics)) {
      data.relics.forEach(function (rid) {
        if (typeof rid === 'string' && has(RELICS_BY_ID, rid) && relics.indexOf(rid) < 0) {
          relics.push(rid);
        }
      });
    }

    var ownedFusionIds = [];
    if (Array.isArray(data.ownedFusionIds)) {
      data.ownedFusionIds.forEach(function (fid) {
        if (typeof fid === 'string' && has(cardsById, fid) && cardsById[fid].category === 'fusion' && ownedFusionIds.indexOf(fid) < 0) {
          ownedFusionIds.push(fid);
        }
      });
    }

    var pc = isObj(data.pendingChoices) ? data.pendingChoices : {};
    var pendingCards = Array.isArray(pc.cards)
      ? pc.cards.filter(function (cid) { return typeof cid === 'string' && has(cardsById, cid) && isDeckableCard(cardsById[cid]); })
      : [];
    var pendingCardDetails = normalizeCardDetails(pendingCards, pc.cardDetails, cardsById);
    var pendingRelics = Array.isArray(pc.relics)
      ? pc.relics.filter(function (rid) { return typeof rid === 'string' && has(RELICS_BY_ID, rid); })
      : [];
    var restActionsLeft = typeof pc.restActionsLeft === 'number' && isFinite(pc.restActionsLeft)
      ? Math.max(0, Math.floor(pc.restActionsLeft))
      : 0;

    var mode = data.mode === 'daily' ? 'daily' : 'normal';
    var nextUidNum = typeof data.nextUidNum === 'number' && isFinite(data.nextUidNum)
      ? Math.max(maxUidNum + 1, Math.floor(data.nextUidNum))
      : maxUidNum + 1;

    var settlementId = typeof data.settlementId === 'string' && data.settlementId
      ? data.settlementId
      : makeSettlementId(data.runId);

    var matchRevision = typeof data.matchRevision === 'number' && isFinite(data.matchRevision)
      ? Math.max(0, Math.floor(data.matchRevision))
      : 0;

    var activeBattle = null;
    if (isObj(data.activeBattle) && typeof data.activeBattle.battleId === 'string' && data.activeBattle.battleId) {
      activeBattle = {
        battleId: data.activeBattle.battleId,
        runId: typeof data.activeBattle.runId === 'string' ? data.activeBattle.runId : data.runId,
        floor: Math.max(1, Math.floor(Number(data.activeBattle.floor) || floor)),
        matchRevision: Math.max(0, Math.floor(Number(data.activeBattle.matchRevision) || matchRevision))
      };
    }

    var pendingSettlement = null;
    if (isObj(data.pendingSettlement)) {
      pendingSettlement = {
        settlementId: typeof data.pendingSettlement.settlementId === 'string' && data.pendingSettlement.settlementId
          ? data.pendingSettlement.settlementId
          : settlementId,
        reason: typeof data.pendingSettlement.reason === 'string' && data.pendingSettlement.reason
          ? data.pendingSettlement.reason
          : 'defeated',
        clearedFloor: Math.max(0, Math.floor(Number(data.pendingSettlement.clearedFloor !== undefined ? data.pendingSettlement.clearedFloor : (data.clearedFloors || 0)) || 0)),
        attempts: Math.max(1, Math.floor(Number(data.pendingSettlement.attempts) || 1)),
        failedAt: typeof data.pendingSettlement.failedAt === 'string' ? data.pendingSettlement.failedAt : new Date().toISOString(),
        lastError: typeof data.pendingSettlement.lastError === 'string' ? data.pendingSettlement.lastError : null
      };
    }

    var run = {
      version: RUN_SAVE_VERSION,
      runId: data.runId,
      settlementId: settlementId,
      mode: mode,
      dailyDate: mode === 'daily' ? formatDateKey(data.dailyDate) : null,
      playerName: cleanPlayerName(data.playerName),
      style: style,
      seed: String(data.seed),
      floor: floor,
      stage: stage,
      life: life,
      maxLife: maxLife,
      phoenixUsed: data.phoenixUsed === true,
      deck: validDeck,
      ownedFusionIds: ownedFusionIds,
      relics: relics,
      pendingChoices: {
        cards: pendingCards,
        cardDetails: pendingCardDetails,
        relics: pendingRelics,
        restActionsLeft: restActionsLeft
      },
      matchRevision: matchRevision,
      activeBattle: activeBattle,
      lastCompletedBattleId: typeof data.lastCompletedBattleId === 'string' && data.lastCompletedBattleId ? data.lastCompletedBattleId : null,
      pendingSettlement: pendingSettlement,
      earnedJewels: Math.max(0, Math.floor(Number(data.earnedJewels) || 0)),
      earnedTickets: Math.max(0, Math.floor(Number(data.earnedTickets) || 0)),
      clearedFloors: Math.max(0, Math.floor(Number(data.clearedFloors !== undefined ? data.clearedFloors : floor - 1) || 0)),
      towerCleared: data.towerCleared === true,
      clearRecorded: data.clearRecorded === true,
      fusionsUsedTotal: Math.max(0, Math.floor(Number(data.fusionsUsedTotal) || 0)),
      turnsTotal: Math.max(0, Math.floor(Number(data.turnsTotal) || 0)),
      nextUidNum: nextUidNum,
      startedAt: typeof data.startedAt === 'string' && data.startedAt ? data.startedAt : new Date().toISOString()
    };

    return { ok: true, reason: null, run: run };
  }

  /**
   * ランセーブを書き込む（直前有効状態をバックアップ退避しつつ保存）。
   */
  function saveRun(run) {
    var checked = validateAndNormalizeRun(run);
    if (!checked.ok) return false;
    var text = JSON.stringify(checked.run);

    // 書き込み前クラッシュに備え、既存の有効データを先にバックアップへ残す
    var prevDetail = storageGetDetail(RUN_SAVE_KEY);
    var prevRaw = prevDetail.ok ? prevDetail.value : null;
    if (prevRaw) {
      var prevParsed = parseRunJson(prevRaw);
      if (prevParsed.ok && validateAndNormalizeRun(prevParsed.data).ok) {
        storageSet(RUN_BACKUP_KEY, prevRaw);
      }
    }

    var ok = storageSet(RUN_SAVE_KEY, text);
    if (ok) {
      storageSet(RUN_BACKUP_KEY, text);
    }
    return ok;
  }

  /**
   * ランセーブを読み込む（無書込み読込。未作成・読取不能・破損・将来版を区別する）。
   * - 未知の新バージョン（version > RUN_SAVE_VERSION）は上書きせず拒否し null を返す。
   * - primary が破損していれば _backup から自動復旧して返す（元バックアップを壊さない）。
   */
  function loadRun() {
    lastLoadError = null;
    var primaryDetail = storageGetDetail(RUN_SAVE_KEY);
    if (!primaryDetail.ok) {
      lastLoadError = { code: 'storage_read_error', message: 'セーブデータの よみこみに しっぱいしたよ' };
      return null;
    }

    var rawPrimary = primaryDetail.value;
    if (rawPrimary !== null && rawPrimary !== '') {
      var parsed = parseRunJson(rawPrimary);
      if (parsed.ok) {
        var checked = validateAndNormalizeRun(parsed.data);
        if (checked.ok) return checked.run;
        if (checked.reason === 'newer_version') {
          lastLoadError = { code: 'newer_version', version: checked.version, message: 'あたらしい バージョンの データだから よみこめないよ' };
          return null;
        }
      }
    }

    // primary が存在しないか破損している場合はバックアップから復旧を試みる
    var backupDetail = storageGetDetail(RUN_BACKUP_KEY);
    if (!backupDetail.ok) {
      lastLoadError = { code: 'storage_read_error', message: 'ひかえデータの よみこみに しっぱいしたよ' };
      return null;
    }

    var rawBackup = backupDetail.value;
    if (rawBackup !== null && rawBackup !== '') {
      var parsedBak = parseRunJson(rawBackup);
      if (parsedBak.ok) {
        var checkedBak = validateAndNormalizeRun(parsedBak.data);
        if (checkedBak.ok) {
          return checkedBak.run;
        }
        if (checkedBak.reason === 'newer_version') {
          lastLoadError = { code: 'newer_version', version: checkedBak.version, message: 'あたらしい バージョンの データだから よみこめないよ' };
          return null;
        }
      }
    }

    if (rawPrimary !== null && rawPrimary !== '') {
      lastLoadError = { code: 'corrupted', message: 'タワーの セーブデータが こわれていたよ' };
    }
    return null;
  }

  function hasActiveRun() {
    return loadRun() !== null;
  }

  function clearRunStorage() {
    storageRemove(RUN_SAVE_KEY);
    storageRemove(RUN_BACKUP_KEY);
  }

  function getLastLoadError() {
    return lastLoadError ? clone(lastLoadError) : null;
  }

  // ------------------------------------------------------------------
  // 8. 精算履歴管理（二重精算100%防止）＆プロフィール反映
  // ------------------------------------------------------------------
  function loadLocalSettlementHistory() {
    var detail = storageGetDetail(SETTLEMENT_HISTORY_KEY);
    if (!detail.ok || !detail.value) {
      return { ids: Object.keys(fallbackSettledMap), summaries: clone(fallbackSettledMap) };
    }
    var parsed = parseRunJson(detail.value);
    if (!parsed.ok) {
      return { ids: Object.keys(fallbackSettledMap), summaries: clone(fallbackSettledMap) };
    }
    var data = parsed.data;
    var ids = Array.isArray(data.ids) ? data.ids.filter(function (s) { return typeof s === 'string' && s; }) : [];
    var summaries = isObj(data.summaries) ? data.summaries : {};
    return { ids: ids, summaries: summaries };
  }

  function saveLocalSettlementHistory(settlementId, summary) {
    if (!settlementId) return;
    fallbackSettledMap[settlementId] = summary ? clone(summary) : { settlementId: settlementId };
    var hist = loadLocalSettlementHistory();
    if (hist.ids.indexOf(settlementId) < 0) {
      hist.ids.push(settlementId);
    }
    hist.summaries[settlementId] = summary ? clone(summary) : { settlementId: settlementId };
    while (hist.ids.length > MAX_SETTLEMENT_HISTORY) {
      var oldest = hist.ids.shift();
      delete hist.summaries[oldest];
      delete fallbackSettledMap[oldest];
    }
    storageSet(SETTLEMENT_HISTORY_KEY, JSON.stringify(hist));
  }

  function findSettlementInProfile(profile, settlementId) {
    if (!isObj(profile) || !settlementId) return null;
    var recordTag = 'tower_settle:' + settlementId;
    var foundInRecorded = Array.isArray(profile.recorded_match_ids) &&
      (profile.recorded_match_ids.indexOf(recordTag) >= 0 || profile.recorded_match_ids.indexOf(settlementId) >= 0);

    var tp = isObj(profile.tower_profile) ? profile.tower_profile : null;
    var foundInList = !!(tp && Array.isArray(tp.settled_runs) && tp.settled_runs.indexOf(settlementId) >= 0);
    var summaryObj = tp && isObj(tp.settled_summaries) && isObj(tp.settled_summaries[settlementId])
      ? clone(tp.settled_summaries[settlementId])
      : null;

    if (foundInRecorded || foundInList || summaryObj) {
      return { settled: true, summary: summaryObj };
    }
    return null;
  }

  function checkSettlementStatus(settlementId) {
    if (!settlementId) return { settled: false, summary: null, source: null };
    if (BCB.Save && typeof BCB.Save.load === 'function') {
      try {
        var profile = BCB.Save.load();
        var profHit = findSettlementInProfile(profile, settlementId);
        if (profHit) {
          return { settled: true, summary: profHit.summary, source: 'profile' };
        }
      } catch (e) {
        // 読込失敗時はローカル精算履歴へフォールバック確認
      }
    }
    var localHist = loadLocalSettlementHistory();
    if (localHist.ids.indexOf(settlementId) >= 0 || has(fallbackSettledMap, settlementId)) {
      var s = isObj(localHist.summaries[settlementId])
        ? clone(localHist.summaries[settlementId])
        : (isObj(fallbackSettledMap[settlementId]) ? clone(fallbackSettledMap[settlementId]) : null);
      return { settled: true, summary: s, source: 'local' };
    }
    return { settled: false, summary: null, source: null };
  }

  function isRunSettled(runOrSettlementId) {
    var sid = typeof runOrSettlementId === 'string'
      ? runOrSettlementId
      : (isObj(runOrSettlementId) ? (runOrSettlementId.settlementId || makeSettlementId(runOrSettlementId.runId)) : null);
    return checkSettlementStatus(sid).settled;
  }

  function getDailySeed(date) {
    return 'DAILY-' + formatDateKey(date);
  }

  /**
   * デイリースコア式:
   *   Score = とうたつ階 * 1000 + のこりライフ * 200 + ターンこうりつボーナス + ごうたいかいすう * 150
   */
  function calculateDailyScore(run, clearedFloorOverride) {
    var cleared = typeof clearedFloorOverride === 'number'
      ? Math.max(0, Math.floor(clearedFloorOverride))
      : Math.max(0, Math.floor(run.clearedFloors || 0));
    var life = Math.max(0, Math.floor(run.life || 0));
    var turns = Math.max(0, Math.floor(run.turnsTotal || 0));
    var fusions = Math.max(0, Math.floor(run.fusionsUsedTotal || 0));
    var turnEfficiency = cleared > 0 ? Math.max(0, cleared * 6 - turns) * 30 : 0;
    return cleared * 1000 + life * 200 + turnEfficiency + fusions * 150;
  }

  function countDeckHighRarity(run) {
    var cardsById = getCardsById();
    var targetRarities = (RELICS_BY_ID.rel_master_medal && RELICS_BY_ID.rel_master_medal.effect && Array.isArray(RELICS_BY_ID.rel_master_medal.effect.rarities))
      ? RELICS_BY_ID.rel_master_medal.effect.rarities
      : ['UR', 'LR', 'BOSS'];
    var count = 0;
    (run.deck || []).forEach(function (entry) {
      var c = cardsById[entry.cardId];
      if (c && targetRarities.indexOf(c.rarity) >= 0) count += 1;
    });
    return count;
  }

  function applyJewelRelicBonus(run, baseJewels) {
    if (baseJewels <= 0) return 0;
    if ((run.relics || []).indexOf('rel_master_medal') < 0) return baseJewels;
    var highCount = countDeckHighRarity(run);
    if (highCount <= 0) return baseJewels;
    var rate = (RELICS_BY_ID.rel_master_medal && RELICS_BY_ID.rel_master_medal.effect && typeof RELICS_BY_ID.rel_master_medal.effect.jewelBonusPerCard === 'number')
      ? RELICS_BY_ID.rel_master_medal.effect.jewelBonusPerCard
      : 0.1;
    return Math.round(baseJewels * (1 + highCount * rate));
  }

  function notifyMetaEvent(eventType, payload) {
    try {
      if (BCB.Meta && typeof BCB.Meta.recordEvent === 'function') {
        BCB.Meta.recordEvent(eventType, payload);
      }
    } catch (e) {
      // Meta 未読み込み・エラー時は無視してタワー処理を続行
    }
  }

  function buildBaseSummary(run, opts) {
    var clearedFloor = typeof opts.clearedFloor === 'number'
      ? Math.max(0, Math.floor(opts.clearedFloor))
      : Math.max(0, Math.floor(run.clearedFloors || 0));
    var isDaily = run.mode === 'daily';
    var dailyDate = isDaily ? formatDateKey(run.dailyDate) : null;
    var dailyScore = isDaily ? calculateDailyScore(run, clearedFloor) : null;
    var settlementId = run.settlementId || makeSettlementId(run.runId);
    var earnedJewels = Math.max(0, Number(run.earnedJewels) || 0);
    var totalTickets = Math.max(0, Number(run.earnedTickets) || 0);

    return {
      runId: run.runId,
      settlementId: settlementId,
      mode: run.mode,
      seed: run.seed,
      dailyDate: dailyDate,
      playerName: run.playerName,
      clearedFloor: clearedFloor,
      reachedFloor: run.floor,
      towerCleared: run.towerCleared || clearedFloor >= 10,
      earnedJewels: earnedJewels,
      dailyBonusJewels: 0,
      totalJewels: earnedJewels,
      totalTickets: totalTickets,
      dailyScore: dailyScore,
      isFirstDailyToday: false,
      relics: (run.relics || []).slice(),
      newlyDiscoveredRelics: [],
      fusionsUsedTotal: run.fusionsUsedTotal,
      turnsTotal: run.turnsTotal,
      reason: opts.reason || 'ended',
      profileSaved: false,
      alreadySettled: false
    };
  }

  /**
   * ラン終了時（敗北・リタイア・10F撤退・未精算再試行）の原子精算。
   * - 既に settlementId が精算済みなら一切再加算せず alreadySettled: true を返す。
   * - プロフィール複製に対して報酬・到達階・レリック図鑑・デイリー・settlementId を同時反映し保存する。
   * - 保存失敗（例外 / false / {ok:false}）時は profileSaved: false を返し、ランセーブを絶対に消さない。
   */
  function commitRunToProfile(run, options) {
    var opts = isObj(options) ? options : {};
    var settlementId = run.settlementId || makeSettlementId(run.runId);
    var summary = buildBaseSummary(run, opts);

    // 1. 事前二重精算チェック（プロフィール側・ローカル精算履歴）
    var already = checkSettlementStatus(settlementId);
    if (already.settled) {
      var restored = already.summary ? clone(already.summary) : summary;
      restored.settlementId = settlementId;
      restored.profileSaved = true;
      restored.alreadySettled = true;
      return {
        ok: true,
        profileSaved: true,
        alreadySettled: true,
        error: null,
        summary: restored
      };
    }

    var clearedFloor = summary.clearedFloor;
    var isDaily = run.mode === 'daily';
    var dailyDate = summary.dailyDate;
    var dailyScore = summary.dailyScore;

    var hasSaveSystem = !!(BCB.Save && typeof BCB.Save.load === 'function' && typeof BCB.Save.save === 'function');

    if (hasSaveSystem) {
      var loadedProfile;
      try {
        loadedProfile = BCB.Save.load();
      } catch (loadErr) {
        return {
          ok: false,
          profileSaved: false,
          alreadySettled: false,
          error: loadErr && loadErr.message ? String(loadErr.message) : 'PROFILE_LOAD_ERROR',
          summary: summary
        };
      }

      if (!isObj(loadedProfile)) {
        return {
          ok: false,
          profileSaved: false,
          alreadySettled: false,
          error: 'PROFILE_UNAVAILABLE',
          summary: summary
        };
      }

      // プロフィール側に既に記録済みか再確認
      var profHit = findSettlementInProfile(loadedProfile, settlementId);
      if (profHit) {
        var existingSummary = profHit.summary ? clone(profHit.summary) : summary;
        existingSummary.settlementId = settlementId;
        existingSummary.profileSaved = true;
        existingSummary.alreadySettled = true;
        saveLocalSettlementHistory(settlementId, existingSummary);
        return {
          ok: true,
          profileSaved: true,
          alreadySettled: true,
          error: null,
          summary: existingSummary
        };
      }

      // 複製上で更新（保存失敗時にメモリ上の共有プロフィールを汚さない）
      var profileCopy = clone(loadedProfile);
      var tp = isObj(profileCopy.tower_profile)
        ? profileCopy.tower_profile
        : { best_floor: 0, total_clears: 0, discovered_relics: [], daily_history: {}, daily_rankings: [] };

      if (!Array.isArray(tp.discovered_relics)) tp.discovered_relics = [];
      if (!isObj(tp.daily_history)) tp.daily_history = {};
      if (!Array.isArray(tp.daily_rankings)) tp.daily_rankings = [];
      if (!Array.isArray(tp.settled_runs)) tp.settled_runs = [];
      if (!isObj(tp.settled_summaries)) tp.settled_summaries = {};

      if (clearedFloor > (Number(tp.best_floor) || 0)) {
        tp.best_floor = clearedFloor;
      }
      if ((run.towerCleared || clearedFloor >= 10) && !run.clearRecorded) {
        tp.total_clears = (Number(tp.total_clears) || 0) + 1;
      }
      (run.relics || []).forEach(function (rid) {
        if (tp.discovered_relics.indexOf(rid) < 0) {
          tp.discovered_relics.push(rid);
          summary.newlyDiscoveredRelics.push(rid);
        }
      });

      if (isDaily && dailyDate) {
        if (!has(tp.daily_history, dailyDate)) {
          summary.isFirstDailyToday = true;
          summary.dailyBonusJewels = DAILY_PARTICIPATION_JEWELS + clearedFloor * DAILY_FLOOR_JEWELS;
          tp.daily_history[dailyDate] = {
            played: true,
            bestScore: dailyScore,
            bestFloor: clearedFloor,
            attempts: 1
          };
        } else {
          var hist = asObjSafe(tp.daily_history[dailyDate]);
          hist.played = true;
          hist.attempts = (Number(hist.attempts) || 0) + 1;
          hist.bestScore = Math.max(Number(hist.bestScore) || 0, dailyScore);
          hist.bestFloor = Math.max(Number(hist.bestFloor) || 0, clearedFloor);
          tp.daily_history[dailyDate] = hist;
        }

        tp.daily_rankings.push({
          date: dailyDate,
          seed: run.seed,
          settlementId: settlementId,
          playerName: run.playerName,
          style: run.style,
          score: dailyScore,
          floor: clearedFloor,
          lifeLeft: run.life,
          fusionsUsed: run.fusionsUsedTotal,
          turnsTotal: run.turnsTotal,
          relics: (run.relics || []).slice(),
          recordedAt: new Date().toISOString()
        });
        tp.daily_rankings.sort(sortRankingEntry);
        if (tp.daily_rankings.length > MAX_DAILY_RANKINGS) {
          tp.daily_rankings = tp.daily_rankings.slice(0, MAX_DAILY_RANKINGS);
        }
      }

      summary.totalJewels = summary.earnedJewels + summary.dailyBonusJewels;

      // 報酬・称号・精算済み印（settlementId）を同一保存で確定
      if (typeof profileCopy.cross_jewels === 'number' || profileCopy.version >= 2) {
        profileCopy.cross_jewels = Math.max(0, (Number(profileCopy.cross_jewels) || 0) + summary.totalJewels);
      }
      if (isObj(profileCopy.tickets)) {
        profileCopy.tickets.normal = Math.max(0, (Number(profileCopy.tickets.normal) || 0) + summary.totalTickets);
      }
      if (run.towerCleared || clearedFloor >= 10) {
        if (isObj(profileCopy.titles) && Array.isArray(profileCopy.titles.unlocked) &&
            profileCopy.titles.unlocked.indexOf('title_tower_clear') < 0) {
          profileCopy.titles.unlocked.push('title_tower_clear');
        }
      }

      summary.profileSaved = true;
      // data.js の normalizeState で確実に永続化される recorded_match_ids にも同時記録する
      var recordTag = 'tower_settle:' + settlementId;
      if (!Array.isArray(profileCopy.recorded_match_ids)) profileCopy.recorded_match_ids = [];
      if (profileCopy.recorded_match_ids.indexOf(recordTag) < 0) {
        profileCopy.recorded_match_ids.push(recordTag);
      }
      tp.settled_runs.push(settlementId);
      tp.settled_summaries[settlementId] = clone(summary);
      while (tp.settled_runs.length > MAX_SETTLEMENT_HISTORY) {
        var oldId = tp.settled_runs.shift();
        delete tp.settled_summaries[oldId];
      }
      profileCopy.tower_profile = tp;

      var saveRes;
      try {
        saveRes = BCB.Save.save(profileCopy);
      } catch (saveErr) {
        summary.profileSaved = false;
        return {
          ok: false,
          profileSaved: false,
          alreadySettled: false,
          error: saveErr && saveErr.message ? String(saveErr.message) : 'PROFILE_SAVE_EXCEPTION',
          summary: summary
        };
      }

      if (!isSaveResultOk(saveRes)) {
        summary.profileSaved = false;
        var errReason = isObj(saveRes) && saveRes.code ? String(saveRes.code) : 'PROFILE_SAVE_REJECTED';
        return {
          ok: false,
          profileSaved: false,
          alreadySettled: false,
          error: errReason,
          summary: summary
        };
      }

      saveLocalSettlementHistory(settlementId, summary);
    } else {
      // BCB.Save がない単体環境用フォールバック
      if (isDaily && dailyDate) {
        fallbackDailyRankings.push({
          date: dailyDate,
          seed: run.seed,
          settlementId: settlementId,
          playerName: run.playerName,
          style: run.style,
          score: dailyScore,
          floor: clearedFloor,
          lifeLeft: run.life,
          fusionsUsed: run.fusionsUsedTotal,
          turnsTotal: run.turnsTotal,
          relics: (run.relics || []).slice(),
          recordedAt: new Date().toISOString()
        });
        fallbackDailyRankings.sort(sortRankingEntry);
      }
      summary.profileSaved = true;
      saveLocalSettlementHistory(settlementId, summary);
    }

    notifyMetaEvent('tower_run_end', {
      mode: run.mode,
      clearedFloor: clearedFloor,
      towerCleared: run.towerCleared || clearedFloor >= 10,
      relicCount: (run.relics || []).length,
      dailyDate: dailyDate,
      dailyScore: dailyScore
    });

    return {
      ok: true,
      profileSaved: true,
      alreadySettled: false,
      error: null,
      summary: summary
    };
  }

  /**
   * ラン精算を原子的に実行する共通入口。
   * - 保存成功（または既に精算済み）の場合のみランセーブを削除する。
   * - 保存失敗時はランセーブを削除せず pending_settlement 状態として保持し再試行可能にする。
   */
  function settleRunAtomically(run, opts) {
    var r = clone(run);
    var reason = (isObj(opts) && opts.reason) || (r.pendingSettlement && r.pendingSettlement.reason) || 'ended';
    var clearedFloor = isObj(opts) && typeof opts.clearedFloor === 'number'
      ? Math.max(0, Math.floor(opts.clearedFloor))
      : (r.pendingSettlement && typeof r.pendingSettlement.clearedFloor === 'number'
        ? r.pendingSettlement.clearedFloor
        : Math.max(0, Math.floor(r.clearedFloors || 0)));

    var commit = commitRunToProfile(r, { clearedFloor: clearedFloor, reason: reason });

    if (!commit.ok) {
      // プロフィール保存失敗：ランセーブは絶対に消さず未精算状態へ遷移を試行する
      var prevAttempts = r.pendingSettlement ? (Number(r.pendingSettlement.attempts) || 0) : 0;
      r.stage = 'pending_settlement';
      r.activeBattle = null;
      if (reason === 'defeated') r.life = 0;
      r.pendingSettlement = {
        settlementId: r.settlementId || makeSettlementId(r.runId),
        reason: reason,
        clearedFloor: clearedFloor,
        attempts: prevAttempts + 1,
        failedAt: new Date().toISOString(),
        lastError: commit.error || 'PROFILE_SAVE_FAILED'
      };
      // ストレージ自体が書き込み不能でも、既存ランセーブは削除しないため残存し再試行できる
      saveRun(r);
      return {
        ok: false,
        code: 'PROFILE_SAVE_FAILED',
        status: 'pending_settlement',
        settlementPending: true,
        retryable: true,
        alreadySettled: false,
        settlementId: r.pendingSettlement.settlementId,
        run: clone(r),
        summary: commit.summary,
        message: 'データの ほぞんに しっぱいしたよ。もういちど ためしてね'
      };
    }

    // プロフィール保存が確定した（または既に精算済みだった）直後にだけランセーブを削除する
    clearRunStorage();
    return {
      ok: true,
      status: reason === 'defeated' ? 'lost' : 'settled',
      revived: false,
      settlementPending: false,
      retryable: false,
      alreadySettled: commit.alreadySettled === true,
      duplicateBlocked: commit.alreadySettled === true,
      settlementId: commit.summary.settlementId,
      run: null,
      summary: commit.summary
    };
  }

  /**
   * 保存失敗で残っている未精算ラン（または精算途中で中断されたラン）の再精算を実行する。
   */
  function retryPendingSettlement(runOpt, options) {
    var stored = loadRun();
    var target = stored || (isObj(runOpt) ? clone(runOpt) : null);
    if (!target) {
      return fail('NO_ACTIVE_RUN', 'さいせいさん する タワーの ぼうけんが ないよ');
    }
    var opts = isObj(options) ? options : {};
    var reason = opts.reason || (target.pendingSettlement && target.pendingSettlement.reason) || 'defeated';
    var clearedFloor = typeof opts.clearedFloor === 'number'
      ? opts.clearedFloor
      : (target.pendingSettlement && typeof target.pendingSettlement.clearedFloor === 'number'
        ? target.pendingSettlement.clearedFloor
        : target.clearedFloors);
    return settleRunAtomically(target, { clearedFloor: clearedFloor, reason: reason });
  }

  function asObjSafe(v) {
    return isObj(v) ? v : {};
  }

  function sortRankingEntry(a, b) {
    if (b.score !== a.score) return b.score - a.score;
    if (b.floor !== a.floor) return b.floor - a.floor;
    return String(a.recordedAt || '').localeCompare(String(b.recordedAt || ''));
  }

  function getDailyRankings(date) {
    var list = [];
    if (BCB.Save && typeof BCB.Save.load === 'function') {
      try {
        var profile = BCB.Save.load();
        if (isObj(profile) && isObj(profile.tower_profile) && Array.isArray(profile.tower_profile.daily_rankings)) {
          list = profile.tower_profile.daily_rankings.slice();
        }
      } catch (e) {
        list = [];
      }
    } else {
      list = fallbackDailyRankings.slice();
    }

    if (date !== 'all') {
      var targetDate = formatDateKey(date);
      list = list.filter(function (entry) { return entry && entry.date === targetDate; });
    }
    return clone(list.sort(sortRankingEntry));
  }

  // ------------------------------------------------------------------
  // 9. フロア生成（敵・特別ルール・カード報酬・おためしボス報酬・レリック報酬）
  //    すべて用途別サブシードで完全分離する
  // ------------------------------------------------------------------
  var ENEMY_TITLES = {
    teach: ['みならい', 'かけだし', 'ルーキー'],
    combat: ['タワートレーナー', 'バトルチャレンジャー', 'ストームバトラー'],
    elite: ['タワーしゅごしゃ', 'エリートマスター', 'クロスせんし'],
    midboss: ['ちゅうボス', 'まおうぐん しれい', 'タワーのばんにん'],
    climax: ['ちょうじょうボス', 'エンドレスおうじゃ', 'クロスエンペラー']
  };

  function enemyRarityWeightsForFloor(floor) {
    if (floor <= 1) return { N: 45, R: 45, SR: 10, SSR: 0, UR: 0, LR: 0 };
    if (floor <= 2) return { N: 20, R: 45, SR: 30, SSR: 5, UR: 0, LR: 0 };
    if (floor <= 4) return { N: 5, R: 25, SR: 45, SSR: 25, UR: 0, LR: 0 };
    if (floor <= 5) return { N: 0, R: 15, SR: 45, SSR: 35, UR: 5, LR: 0 };
    if (floor <= 7) return { N: 0, R: 10, SR: 35, SSR: 45, UR: 10, LR: 0 };
    if (floor <= 9) return { N: 0, R: 0, SR: 20, SSR: 45, UR: 30, LR: 5 };
    return { N: 0, R: 0, SR: 10, SSR: 35, UR: 35, LR: 20 };
  }

  function rewardRarityWeightsForFloor(floor) {
    if (floor <= 3) return { N: 10, R: 50, SR: 35, SSR: 5, UR: 0, LR: 0 };
    if (floor <= 7) return { N: 0, R: 15, SR: 45, SSR: 32, UR: 8, LR: 0 };
    if (floor <= 10) return { N: 0, R: 0, SR: 20, SSR: 42, UR: 28, LR: 10 };
    return { N: 0, R: 0, SR: 10, SSR: 35, UR: 35, LR: 20 };
  }

  function relicRarityWeightsForFloor(floor) {
    if (floor <= 5) return { common: 55, rare: 35, legend: 10 };
    if (floor <= 8) return { common: 30, rare: 45, legend: 25 };
    return { common: 15, rare: 45, legend: 40 };
  }

  function generateFloorEnemy(seedStr, floor, beat) {
    var subSeed = deriveSubSeed(seedStr, 'floor_enemy', floor);
    if (beat.nodeType === 'rest') {
      return { subSeed: subSeed, rule: null, enemyPreview: null };
    }

    var rng = seededRng(subSeed);
    var normals = getNormalCards();
    var fusions = getFusionCards();
    var tribesMap = getData().TRIBES || {};

    // 特別ルール決定
    var rule = null;
    if (beat.hasRule) {
      var rules = getSpecialRules();
      if (rules.length) {
        var pickedRule = pickOne(rng, rules);
        rule = clone(pickedRule);
      }
    }

    // 敵のテーマ種族を 1〜2 種族選ぶ（実在通常カードにある種族を固定順で抽出）
    var availableTribes = [];
    normals.forEach(function (c) {
      if (availableTribes.indexOf(c.tribe) < 0) availableTribes.push(c.tribe);
    });
    availableTribes.sort();
    var mainTribe = pickOne(rng, availableTribes);
    var subTribes = availableTribes.filter(function (t) { return t !== mainTribe; });
    var partnerTribe = subTribes.length ? pickOne(rng, subTribes) : mainTribe;

    // 敵デッキ10枚を決定論的に選出（重複なし・コスト2以下を最低3枚確保）
    var rWeights = enemyRarityWeightsForFloor(floor);
    var chosen = [];
    var chosenIds = Object.create(null);

    function scoreWeight(card) {
      var w = has(rWeights, card.rarity) ? rWeights[card.rarity] : 1;
      if (w <= 0) w = 0.5;
      if (card.tribe === mainTribe) w *= 2.4;
      else if (card.tribe === partnerTribe) w *= 1.5;
      return w;
    }

    while (chosen.length < 10) {
      var remaining = normals.filter(function (c) { return !chosenIds[c.id]; });
      if (!remaining.length) break;
      var lowCount = chosen.filter(function (c) { return c.cost <= 2; }).length;
      var slotsLeft = 10 - chosen.length;
      var pool = remaining;
      if (lowCount + slotsLeft <= 3) {
        var lowPool = remaining.filter(function (c) { return c.cost <= 2; });
        if (lowPool.length) pool = lowPool;
      }
      var picked = weightedPick(rng, pool, scoreWeight);
      chosen.push(picked);
      chosenIds[picked.id] = true;
    }

    // 敵の合体カード枠
    var enemyFusionIds = [];
    if (beat.fusionSlots > 0 && fusions.length > 0) {
      var deckTribes = chosen.map(function (c) { return c.tribe; });
      var matchingFusions = fusions.filter(function (f) {
        var req = f.fusion_recipe && f.fusion_recipe.required_tribes;
        return Array.isArray(req) && req.every(function (t) { return deckTribes.indexOf(t) >= 0; });
      });
      var fusionPool = matchingFusions.length ? matchingFusions.slice() : fusions.slice();
      while (enemyFusionIds.length < beat.fusionSlots && fusionPool.length > 0) {
        var fPicked = pickOne(rng, fusionPool);
        enemyFusionIds.push(fPicked.id);
        fusionPool = fusionPool.filter(function (f) { return f.id !== fPicked.id; });
      }
    }

    // エースカード（パワー最大）
    var ace = chosen.slice().sort(function (a, b) {
      return b.power - a.power || String(a.id).localeCompare(String(b.id));
    })[0];

    var tribeInfo = tribesMap[mainTribe] || { name: mainTribe, emoji: '⚔️' };
    var titleList = ENEMY_TITLES[beat.nodeType] || ENEMY_TITLES.combat;
    var title = pickOne(rng, titleList);
    var enemyName = title + '・' + tribeInfo.name;

    return {
      subSeed: subSeed,
      rule: rule,
      enemyPreview: {
        name: enemyName,
        title: title,
        tribe: mainTribe,
        partnerTribe: partnerTribe,
        tribeName: tribeInfo.name,
        tribeEmoji: tribeInfo.emoji || '⚔️',
        life: beat.enemyLife,
        powerBonus: beat.enemyPowerBonus,
        cpuLevel: beat.cpuLevel,
        deckIds: chosen.map(function (c) { return c.id; }),
        aceCardId: ace ? ace.id : null,
        ownedFusionIds: enemyFusionIds
      }
    };
  }

  /**
   * 勝利報酬カード3択を生成する。
   * 5F（ちゅうボス）・10F（ちょうじょうボス）でラン内ボスカード枚数が2枚未満なら、
   * 30%の確率で1枠を「👑 おためしボスカード！」（isTrialBoss: true）にする。
   */
  function generateCardRewards(seedStr, floor, beat, deck) {
    var subSeed = deriveSubSeed(seedStr, 'floor_reward', floor);
    var rng = seededRng(subSeed);
    var normals = getNormalCards();
    var minRank = beat && beat.cardMinRarity && has(RARITY_RANK, beat.cardMinRarity)
      ? RARITY_RANK[beat.cardMinRarity]
      : 0;
    var weights = rewardRarityWeightsForFloor(floor);

    var eligible = normals.filter(function (c) {
      return (has(RARITY_RANK, c.rarity) ? RARITY_RANK[c.rarity] : 1) >= minRank;
    });
    if (eligible.length < 3) eligible = normals.slice();

    // 5F / 10F おためしボスカード判定（独立サブシード floor_trial_boss を使用）
    var trialBossCardId = null;
    var isTrialFloor = (floor === 5 || floor === 10);
    var currentBossCount = countDeckBossCards(deck);
    if (isTrialFloor && currentBossCount < BOSS_CARD_DECK_LIMIT) {
      var allBosses = getBossCards();
      if (allBosses.length > 0) {
        var trialRng = seededRng(deriveSubSeed(seedStr, 'floor_trial_boss', floor));
        if (trialRng() < TRIAL_BOSS_CHANCE) {
          var deckCardIds = Array.isArray(deck)
            ? deck.map(function (e) { return typeof e === 'string' ? e : (e && e.cardId); })
            : [];
          var freshBosses = allBosses.filter(function (b) { return deckCardIds.indexOf(b.id) < 0; });
          var bossPool = freshBosses.length > 0 ? freshBosses : allBosses;
          var pickedBoss = pickOne(trialRng, bossPool);
          if (pickedBoss && pickedBoss.id) {
            trialBossCardId = pickedBoss.id;
          }
        }
      }
    }

    var normalCountNeeded = trialBossCardId ? 2 : 3;
    var chosenNormals = [];
    var chosenIds = Object.create(null);
    if (trialBossCardId) chosenIds[trialBossCardId] = true;

    while (chosenNormals.length < normalCountNeeded) {
      var pool = eligible.filter(function (c) { return !chosenIds[c.id]; });
      if (!pool.length) break;
      var card = weightedPick(rng, pool, function (c) {
        var w = has(weights, c.rarity) ? weights[c.rarity] : 1;
        return w > 0 ? w : 0.25;
      });
      chosenNormals.push(card.id);
      chosenIds[card.id] = true;
    }

    var cards = [];
    var cardDetails = [];
    if (trialBossCardId) {
      cards.push(trialBossCardId);
      cardDetails.push({
        cardId: trialBossCardId,
        isTrialBoss: true,
        badgeText: '👑 おためしボスカード！'
      });
    }
    chosenNormals.forEach(function (cid) {
      cards.push(cid);
      cardDetails.push({
        cardId: cid,
        isTrialBoss: false,
        badgeText: null
      });
    });

    return {
      cards: cards,
      cardDetails: cardDetails,
      hasTrialBoss: !!trialBossCardId,
      trialBossCardId: trialBossCardId
    };
  }

  function generateRelicRewards(seedStr, floor, ownedRelicIds) {
    var subSeed = deriveSubSeed(seedStr, 'floor_relic', floor);
    var rng = seededRng(subSeed);
    var owned = Array.isArray(ownedRelicIds) ? ownedRelicIds : [];
    var pool = RELICS.filter(function (r) { return owned.indexOf(r.id) < 0; });
    if (!pool.length) return [];

    var weights = relicRarityWeightsForFloor(floor);
    var chosen = [];
    var chosenIds = Object.create(null);
    var count = Math.min(3, pool.length);

    while (chosen.length < count) {
      var remaining = pool.filter(function (r) { return !chosenIds[r.id]; });
      var relic = weightedPick(rng, remaining, function (r) {
        var rKey = r.rarity === 'legendary' ? 'legend' : r.rarity;
        return has(weights, rKey) ? weights[rKey] : 1;
      });
      chosen.push(relic.id);
      chosenIds[relic.id] = true;
    }
    return chosen;
  }

  // ------------------------------------------------------------------
  // 10. ラン進行 API
  // ------------------------------------------------------------------
  function allocUid(run) {
    var n = Math.max(1, Math.floor(Number(run.nextUidNum) || 1));
    run.nextUidNum = n + 1;
    return 't_' + n;
  }

  function applyRelicAcquisition(run, relicId) {
    if (!has(RELICS_BY_ID, relicId)) return false;
    if (run.relics.indexOf(relicId) >= 0) return false;
    run.relics.push(relicId);

    if (relicId === 'rel_heart_seed') {
      run.maxLife += 1;
      run.life = Math.min(run.maxLife, run.life + 2);
    } else if (relicId === 'rel_double_edge') {
      run.maxLife = Math.max(MIN_MAX_LIFE, run.maxLife - 1);
      run.life = Math.min(run.maxLife, run.life);
    }
    return true;
  }

  function advanceToNextFloor(run) {
    run.floor += 1;
    run.activeBattle = null;
    var nextBeat = getFloorBeat(run.floor);
    if (nextBeat.nodeType === 'rest') {
      run.stage = 'rest';
      run.pendingChoices = {
        cards: [],
        cardDetails: [],
        relics: [],
        restActionsLeft: nextBeat.restActions || 1
      };
    } else {
      run.stage = 'pre_battle';
      run.pendingChoices = {
        cards: [],
        cardDetails: [],
        relics: [],
        restActionsLeft: 0
      };
    }
  }

  /**
   * 新しいタワーランを開始してランセーブに保存する。
   * options: { mode: 'normal'|'daily', style: 'hero'|'master', deckIds?, playerName?, seed?, date?, ownedFusionIds? }
   */
  function startRun(options) {
    var opts = isObj(options) ? options : {};
    var mode = opts.mode === 'daily' ? 'daily' : 'normal';
    var style = opts.style === 'master' ? 'master' : 'hero';
    var styleConf = getStyleConfig(style);
    var dailyDate = mode === 'daily' ? formatDateKey(opts.date) : null;

    var seed;
    if (mode === 'daily') {
      seed = typeof opts.seed === 'string' && opts.seed.trim()
        ? opts.seed.trim()
        : getDailySeed(dailyDate);
    } else if (opts.seed !== undefined && opts.seed !== null && String(opts.seed).trim() !== '') {
      seed = String(opts.seed).trim();
    } else {
      var randPart = Math.floor(10000000 + Math.random() * 90000000);
      seed = 'TOWER-' + randPart;
    }

    // 開始デッキ構築（8〜15枚・通常カード＋ボスカード最大2枚許可。不足や省略時はレンタルおすすめ10枚で補完）
    var cardsById = getCardsById();
    var srcDeck = Array.isArray(opts.deckIds) ? opts.deckIds : [];
    var pickedIds = [];
    var bossCount = 0;
    for (var i = 0; i < srcDeck.length; i++) {
      var id = srcDeck[i];
      if (pickedIds.length >= DECK_MAX) break;
      if (typeof id !== 'string' || !has(cardsById, id)) continue;
      var card = cardsById[id];
      if (!isDeckableCard(card)) continue;
      if (isBossCard(card)) {
        bossCount += 1;
        if (bossCount > BOSS_CARD_DECK_LIMIT) {
          return fail('BOSS_LIMIT_EXCEEDED', 'ボスカードは デッキに ' + BOSS_CARD_DECK_LIMIT + 'まい まで だよ！');
        }
      }
      pickedIds.push(id);
    }

    if (pickedIds.length < DECK_MIN) {
      var rental = getRentalDeckIds();
      rental.forEach(function (rid) {
        if (pickedIds.length < 10 && pickedIds.indexOf(rid) < 0) pickedIds.push(rid);
      });
      if (pickedIds.length < DECK_MIN) {
        getNormalCards().forEach(function (c) {
          if (pickedIds.length < DECK_MIN && pickedIds.indexOf(c.id) < 0) pickedIds.push(c.id);
        });
      }
    }

    var deckEntries = pickedIds.map(function (cardId, idx) {
      return { uid: 't_' + (idx + 1), cardId: cardId, towerBoost: 0 };
    });

    // 合体カード所持一覧
    var ownedFusions = [];
    if (Array.isArray(opts.ownedFusionIds)) {
      ownedFusions = opts.ownedFusionIds.filter(function (fid) {
        return has(cardsById, fid) && cardsById[fid].category === 'fusion';
      });
    } else if (BCB.Save && typeof BCB.Save.getOwnedFusionIds === 'function') {
      try { ownedFusions = BCB.Save.getOwnedFusionIds(); } catch (e) { ownedFusions = []; }
    }

    runIdSeq += 1;
    var nowMs = Date.now();
    var runId = 'run_' + nowMs + '_' + runIdSeq + '_' + (deriveSubSeed(seed, 'run_id', nowMs, runIdSeq) % 10000);
    var settlementId = makeSettlementId(runId);

    var maxLife = styleConf.initial_life || (style === 'master' ? 5 : 6);
    var run = {
      version: RUN_SAVE_VERSION,
      runId: runId,
      settlementId: settlementId,
      mode: mode,
      dailyDate: dailyDate,
      playerName: cleanPlayerName(opts.playerName),
      style: style,
      seed: seed,
      floor: 1,
      stage: 'pre_battle',
      life: maxLife,
      maxLife: maxLife,
      phoenixUsed: false,
      deck: deckEntries,
      ownedFusionIds: ownedFusions,
      relics: [],
      pendingChoices: {
        cards: [],
        cardDetails: [],
        relics: [],
        restActionsLeft: 0
      },
      matchRevision: 0,
      activeBattle: null,
      lastCompletedBattleId: null,
      pendingSettlement: null,
      earnedJewels: 0,
      earnedTickets: 0,
      clearedFloors: 0,
      towerCleared: false,
      clearRecorded: false,
      fusionsUsedTotal: 0,
      turnsTotal: 0,
      nextUidNum: deckEntries.length + 1,
      startedAt: new Date(nowMs).toISOString()
    };

    if (!saveRun(run)) {
      return fail('RUN_SAVE_FAILED', 'ぼうけんの ほぞんに しっぱいしたよ。もういちど ためしてね');
    }

    notifyMetaEvent('tower_start', { mode: mode, seed: seed, dailyDate: dailyDate });
    return { ok: true, run: clone(run) };
  }

  /**
   * 現在の階（または指定階）の情報を返す。敵・ルール生成は floor_enemy サブシードのみに依存する。
   */
  function getFloorInfo(run, floorOverride) {
    var r = run || loadRun();
    if (!r) throw new Error('[BCB.Tower] すすんでいる タワーの ぼうけんが ないよ');
    var floor = typeof floorOverride === 'number' ? Math.max(1, Math.floor(floorOverride)) : r.floor;
    var beat = getFloorBeat(floor);
    var generated = generateFloorEnemy(r.seed, floor, beat);

    return {
      floor: beat.floor,
      nodeType: beat.nodeType,
      label: beat.label,
      intensity: beat.intensity,
      isBoss: beat.isBoss,
      isRest: beat.nodeType === 'rest',
      restActions: beat.restActions,
      enemyLife: beat.enemyLife,
      enemyPowerBonus: beat.enemyPowerBonus,
      cpuLevel: beat.cpuLevel,
      jewelReward: beat.jewelReward,
      ticketReward: beat.ticketReward,
      hasCardReward: beat.hasCardReward,
      hasRelicReward: beat.hasRelicReward,
      cardMinRarity: beat.cardMinRarity,
      rule: generated.rule,
      enemyPreview: generated.enemyPreview,
      subSeed: generated.subSeed
    };
  }

  function buildKiraMap() {
    var map = {};
    if (BCB.Save && typeof BCB.Save.getOwnedMap === 'function') {
      try {
        var owned = BCB.Save.getOwnedMap();
        Object.keys(owned).forEach(function (id) {
          if (owned[id] && typeof owned[id].kira_level === 'number') {
            map[id] = owned[id].kira_level;
          }
        });
      } catch (e) {
        // 読込失敗時は空のまま続行
      }
    }
    return map;
  }

  function buildTowerBoostsMap(run) {
    var byUid = {};
    var byCard = {};
    (run.deck || []).forEach(function (entry) {
      if (entry.towerBoost > 0) {
        byUid[entry.uid] = entry.towerBoost;
        byUid['p1:' + entry.cardId] = Math.max(byUid['p1:' + entry.cardId] || 0, entry.towerBoost);
        byCard[entry.cardId] = Math.max(byCard[entry.cardId] || 0, entry.towerBoost);
      }
    });
    return { byUid: byUid, byCard: byCard };
  }

  function normalizeDeckForV1Fallback(deckIds) {
    var out = [];
    var cardsById = getCardsById();
    deckIds.forEach(function (id) {
      if (out.length < 10 && out.indexOf(id) < 0 && has(cardsById, id) && cardsById[id].category === 'normal') {
        out.push(id);
      }
    });
    if (out.length < 10) {
      getRentalDeckIds().forEach(function (id) {
        if (out.length < 10 && out.indexOf(id) < 0 && has(cardsById, id) && cardsById[id].category === 'normal') {
          out.push(id);
        }
      });
    }
    if (out.length < 10) {
      getNormalCards().forEach(function (c) {
        if (out.length < 10 && out.indexOf(c.id) < 0) out.push(c.id);
      });
    }
    return out;
  }

  /**
   * 現在階のバトルインスタンスを BCB.Engine.createMatch で生成して返す。
   * - matchRevision を進め、battleId / runId / floor / matchRevision をランセーブと試合結果へ固定紐づけする。
   * - battle_deck と battle_ai のサブシードを完全分離し、レリック・強化値・デッキ枚数範囲(8..15)・敵パワー補正を注入する。
   */
  function createFloorBattle(run) {
    var stored = loadRun();
    var r = stored ? clone(stored) : (isObj(run) ? clone(run) : null);
    if (!r) throw new Error('[BCB.Tower] すすんでいる タワーの ぼうけんが ないよ');
    if (isObj(run) && stored && run.runId && run.runId !== stored.runId) {
      throw new Error('[BCB.Tower] ちがう ぼうけんの データだよ');
    }
    if (r.stage !== 'pre_battle') {
      throw new Error('[BCB.Tower] いまは バトルを はじめる タイミングでは ないよ');
    }
    if (!BCB.Engine || typeof BCB.Engine.createMatch !== 'function') {
      throw new Error('[BCB.Tower] window.BCB.Engine.createMatch が みつからないよ');
    }

    var info = getFloorInfo(r);
    if (info.isRest) {
      throw new Error('[BCB.Tower] きゅうけいじょ(' + r.floor + 'F)では バトルを はじめられないよ');
    }

    var nextRevision = Math.max(0, Math.floor(Number(r.matchRevision) || 0)) + 1;
    var battleId = r.runId + '_f' + r.floor + '_rev' + nextRevision;
    r.matchRevision = nextRevision;
    r.activeBattle = {
      battleId: battleId,
      runId: r.runId,
      floor: r.floor,
      matchRevision: nextRevision
    };
    saveRun(r);

    var battleDeckSeed = deriveSubSeed(r.seed, 'battle_deck', r.floor, nextRevision);
    var battleAiSeed = deriveSubSeed(r.seed, 'battle_ai', r.floor, nextRevision);
    var boosts = buildTowerBoostsMap(r);
    var kiraMap = buildKiraMap();
    var p1DeckIds = r.deck.map(function (d) { return d.cardId; });

    var config = {
      mode: 'cpu',
      cpuLevel: info.cpuLevel || 'normal',
      ruleId: info.rule ? info.rule.id : null,
      seed: battleDeckSeed,
      aiSeed: battleAiSeed,
      aiRng: seededRng(battleAiSeed),
      deckSizeRange: { min: DECK_MIN, max: DECK_MAX },
      allowDuplicateDeckCards: true,
      bossCardDeckLimit: BOSS_CARD_DECK_LIMIT,
      tower: {
        runId: r.runId,
        battleId: battleId,
        matchRevision: nextRevision,
        floor: r.floor,
        nodeType: info.nodeType,
        isBoss: info.isBoss,
        enemyPowerBonus: info.enemyPowerBonus,
        enemyLife: info.enemyLife
      },
      players: {
        p1: {
          name: r.playerName,
          style: r.style,
          deck: p1DeckIds,
          deckEntries: clone(r.deck),
          ownedFusionIds: r.ownedFusionIds.slice(),
          life: r.life,
          maxLife: r.maxLife,
          relics: r.relics.slice(),
          towerBoosts: boosts.byUid,
          towerBoostsByCardId: boosts.byCard,
          kiraMap: kiraMap
        },
        p2: {
          name: info.enemyPreview.name,
          style: 'master',
          deck: info.enemyPreview.deckIds.slice(),
          ownedFusionIds: info.enemyPreview.ownedFusionIds.slice(),
          life: info.enemyLife,
          maxLife: info.enemyLife,
          powerBonus: info.enemyPowerBonus,
          enemyPowerBonus: info.enemyPowerBonus,
          relics: [],
          towerBoosts: {},
          kiraMap: {}
        }
      }
    };

    var match;
    try {
      match = BCB.Engine.createMatch(config);
    } catch (err) {
      // v1/v2 エンジン環境（10枚固定・重複不可・ボス未対応）でも安全に動作できるようフォールバック
      if (err && (err.code === 'INVALID_DECK' || err.code === 'UNKNOWN_CARD' || err.code === 'BAD_DECK')) {
        var fallbackConfig = clone(config);
        fallbackConfig.aiRng = seededRng(battleAiSeed);
        fallbackConfig.players.p1.deck = normalizeDeckForV1Fallback(p1DeckIds);
        fallbackConfig.players.p2.deck = normalizeDeckForV1Fallback(info.enemyPreview.deckIds);
        match = BCB.Engine.createMatch(fallbackConfig);
      } else {
        throw err;
      }
    }

    var battleMeta = Object.freeze({
      battleId: battleId,
      runId: r.runId,
      floor: r.floor,
      matchRevision: nextRevision
    });

    function attachMetaToOutput(out) {
      if (!isObj(out)) return out;
      var copy = clone(out);
      copy.battleMeta = clone(battleMeta);
      copy.runId = battleMeta.runId;
      copy.floor = battleMeta.floor;
      copy.matchRevision = battleMeta.matchRevision;
      copy.battleId = battleMeta.battleId;
      if (isObj(copy.result)) {
        copy.result.runId = battleMeta.runId;
        copy.result.floor = battleMeta.floor;
        copy.result.matchRevision = battleMeta.matchRevision;
        copy.result.battleId = battleMeta.battleId;
      }
      return copy;
    }

    // 既存 match と完全同一インターフェースを保ちつつ、結果検証用メタ情報を付与する
    return Object.freeze({
      kind: match.kind,
      mode: match.mode,
      battleId: battleId,
      runId: r.runId,
      matchRevision: nextRevision,
      startTurn: match.startTurn,
      commit: match.commit,
      resolveTurn: function () {
        var out = match.resolveTurn.apply(match, arguments);
        return attachMetaToOutput(out);
      },
      getState: match.getState,
      getView: match.getView,
      getHistory: match.getHistory,
      towerFloor: r.floor,
      towerInfo: clone(info),
      battleMeta: battleMeta,
      towerConfig: clone({
        runId: r.runId,
        battleId: battleId,
        matchRevision: nextRevision,
        deckSizeRange: config.deckSizeRange,
        relics: r.relics,
        towerBoosts: boosts.byUid,
        enemyPowerBonus: info.enemyPowerBonus,
        enemyLife: info.enemyLife,
        battleDeckSeed: battleDeckSeed,
        battleAiSeed: battleAiSeed
      })
    });
  }

  /**
   * 試合結果の厳格検証とメトリクス抽出。
   * - 不完全な結果、未終了（phase !== 'finished' / finished === false / turns <= 0）、
   *   古い戦闘前の写し、runId / floor / matchRevision / battleId の不一致は無変更で拒否する。
   */
  function validateAndExtractBattleResult(run, battleResult) {
    if (!isObj(battleResult)) {
      return fail('INVALID_BATTLE_RESULT', 'バトルの けっかが うまく とれなかったよ');
    }
    if (battleResult.aborted === true) {
      return fail('BATTLE_ABORTED', 'バトルは とちゅうで おわったよ');
    }

    var src = battleResult;
    var res = isObj(src.result) ? src.result : null;
    var st = isObj(src.state) ? src.state : null;
    var meta = isObj(src.battleMeta) ? src.battleMeta : {};

    // 未終了状態（戦闘前の写し・途中ターン状態）の厳格拒否
    if (src.finished === false) {
      return fail('BATTLE_NOT_FINISHED', 'まだ バトルが おわっていないよ');
    }
    if (st && typeof st.phase === 'string' && st.phase !== 'finished') {
      return fail('BATTLE_NOT_FINISHED', 'まだ バトルが おわっていないよ');
    }
    // もし state 自体が直接渡された場合（match.getState() の戦闘前スナップショット等）
    if (typeof src.phase === 'string' && src.phase !== 'finished') {
      return fail('BATTLE_NOT_FINISHED', 'まだ バトルが おわっていないよ');
    }

    // runId / floor / matchRevision / battleId の抽出と照合
    var resRunId = src.runId || meta.runId || (res && res.runId) || (st && st.runId) || null;
    var resFloor = typeof src.floor === 'number' ? src.floor
      : typeof meta.floor === 'number' ? meta.floor
      : (res && typeof res.floor === 'number' ? res.floor : null);
    var resMatchRevision = typeof src.matchRevision === 'number' ? src.matchRevision
      : typeof meta.matchRevision === 'number' ? meta.matchRevision
      : (res && typeof res.matchRevision === 'number' ? res.matchRevision : null);
    var resBattleId = src.battleId || meta.battleId || (res && res.battleId) || null;

    if (resRunId !== null && resRunId !== run.runId) {
      return fail('RUN_ID_MISMATCH', 'ちがう ぼうけんの けっか だよ');
    }
    if (resFloor !== null && Math.floor(resFloor) !== run.floor) {
      return fail('FLOOR_MISMATCH', 'ちがう かいそうの けっか だよ');
    }
    if (resMatchRevision !== null && Math.floor(resMatchRevision) !== run.matchRevision) {
      return fail('MATCH_REVISION_MISMATCH', 'ふるい バトルの けっか だよ');
    }
    if (resBattleId !== null) {
      if (run.lastCompletedBattleId && run.lastCompletedBattleId === resBattleId) {
        return fail('DUPLICATE_BATTLE_RESULT', 'この バトルの けっかは もう ほぞん ずみだよ');
      }
      if (run.activeBattle && run.activeBattle.battleId !== resBattleId) {
        return fail('BATTLE_ID_MISMATCH', 'ふるい バトルの けっか だよ');
      }
    }

    // activeBattle があるのに結果に一致する改訂番号・battleId が無い場合、古い写しでないか追加検査
    if (run.activeBattle && resMatchRevision === null && resBattleId === null) {
      if (resRunId === null && resFloor === null && !st && !res) {
        return fail('INCOMPLETE_BATTLE_RESULT', 'バトルの けっかが たりないよ');
      }
    }

    // ターン数の厳格チェック（0ターン以下は戦闘未完了として拒否）
    var turnsRaw = (res && typeof res.turns === 'number') ? res.turns
      : typeof src.turns === 'number' ? src.turns
      : typeof src.turn === 'number' ? src.turn
      : (st && typeof st.turn === 'number' ? st.turn : null);

    if (turnsRaw === null || !isFinite(turnsRaw) || Math.floor(turnsRaw) < 1) {
      return fail('INCOMPLETE_BATTLE_RESULT', 'まだ バトルが おわっていないよ');
    }
    var turns = Math.floor(turnsRaw);

    // 勝敗・引き分けの厳格判定
    var hasWinnerProp = (res && has(res, 'winner')) || has(src, 'winner');
    var rawWinner = (res && has(res, 'winner')) ? res.winner : (has(src, 'winner') ? src.winner : undefined);
    var explicitDraw = (res && res.isDraw === true) || src.isDraw === true || rawWinner === 'draw';
    var hasFinishedProof = src.finished === true || (st && st.phase === 'finished') || src.phase === 'finished' || !!(res && res.reason);

    if (!hasWinnerProp && !explicitDraw) {
      return fail('INCOMPLETE_BATTLE_RESULT', 'バトルの しょうはいが わからないよ');
    }
    if (rawWinner !== 'p1' && rawWinner !== 'p2' && rawWinner !== 'draw' && rawWinner !== null && rawWinner !== undefined) {
      return fail('INVALID_WINNER', 'バトルの しょうはいが ただしくないよ');
    }
    // winner が null / undefined なのに引き分け証明も終了証明も無い場合は不完全結果として拒否
    if ((rawWinner === null || rawWinner === undefined) && !explicitDraw && !hasFinishedProof) {
      return fail('INCOMPLETE_BATTLE_RESULT', 'バトルの しょうはいが わからないよ');
    }

    var isDraw = explicitDraw || rawWinner === null || rawWinner === undefined;
    var winner = isDraw ? 'draw' : rawWinner;

    // 残ライフ・合体回数抽出
    var p1Life = run.life;
    if (res && isObj(res.life) && typeof res.life.p1 === 'number') {
      p1Life = res.life.p1;
    } else if (isObj(src.life) && typeof src.life.p1 === 'number') {
      p1Life = src.life.p1;
    } else if (st && isObj(st.players) && isObj(st.players.p1) && typeof st.players.p1.life === 'number') {
      p1Life = st.players.p1.life;
    }

    var fusionsUsed = 0;
    if (typeof src.fusionsUsed === 'number') {
      fusionsUsed = src.fusionsUsed;
    } else if (res && typeof res.fusionsUsed === 'number') {
      fusionsUsed = res.fusionsUsed;
    } else if (st && isObj(st.players) && isObj(st.players.p1) && typeof st.players.p1.fusionsUsed === 'number') {
      fusionsUsed = st.players.p1.fusionsUsed;
    }

    return {
      ok: true,
      metrics: {
        winner: winner,
        isDraw: isDraw,
        turns: turns,
        p1Life: Math.max(0, Math.floor(p1Life)),
        fusionsUsed: Math.max(0, Math.floor(fusionsUsed)),
        battleId: resBattleId || (run.activeBattle ? run.activeBattle.battleId : null)
      }
    };
  }

  /**
   * フロアバトル終了結果をランへ反映する。
   * - 不完全な結果・古い写し・階/ラン/改訂不一致は無変更で拒否する。
   * - 引き分け時: 敗北扱いせず羽を消費しない。「ひきわけ！ もういちど ちょうせん できるよ」として同階再戦を許可する。
   * - 敗北時: ふしちょうのはね未発動ならライフ3で復活（ラン継続）。
   *          復活不可なら原子精算し、プロフィール保存成功後にだけランセーブを削除する（失敗時は未精算保持）。
   * - 勝利時: ライフ+1回復・ジュエル/チケット加算・カード3択（5F/10Fは30%でおためしボス）/レリック3択を生成。
   */
  function completeFloorBattle(run, battleResult) {
    var stored = loadRun();
    var r = stored ? clone(stored) : (isObj(run) ? clone(run) : null);
    if (!r) return fail('NO_ACTIVE_RUN', 'すすんでいる タワーの ぼうけんが ないよ');

    // 引数 run が渡された場合、保存済み正本とランID・階層が食い違っていれば古い写しとして拒否
    if (isObj(run) && stored) {
      if (run.runId && run.runId !== stored.runId) {
        return fail('RUN_ID_MISMATCH', 'ちがう ぼうけんの データだよ');
      }
      if (typeof run.floor === 'number' && Math.floor(run.floor) !== stored.floor) {
        return fail('FLOOR_MISMATCH', 'ちがう かいそうの けっか だよ');
      }
    }

    // すでに未精算状態（保存失敗後）なら再精算へ誘導・実行可能
    if (r.stage === 'pending_settlement') {
      return retryPendingSettlement(r);
    }

    if (r.stage !== 'pre_battle') {
      return fail('WRONG_STAGE', 'いまは バトルけっかを ほぞん する タイミングでは ないよ');
    }

    // 厳格な試合結果検証（NGなら無変更で即返却）
    var validated = validateAndExtractBattleResult(r, battleResult);
    if (!validated.ok) return validated;

    var metrics = validated.metrics;
    var info = getFloorInfo(r);

    // 引き分け保護：敗北扱いにせず、ふしちょうのはねを消費せず、同階の再戦を許可する
    if (metrics.isDraw) {
      r.turnsTotal += metrics.turns;
      r.fusionsUsedTotal += metrics.fusionsUsed;
      r.activeBattle = null;
      if (metrics.battleId) r.lastCompletedBattleId = metrics.battleId;
      r.stage = 'pre_battle';
      // 引き分け時はライフを0にせず、最低1（または直前ライフ）を保持する
      if (r.life <= 0) r.life = 1;

      if (!saveRun(r)) {
        return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
      }

      return {
        ok: true,
        status: 'draw',
        isDraw: true,
        revived: false,
        canRematch: true,
        message: 'ひきわけ！ もういちど ちょうせん できるよ',
        run: clone(r),
        summary: {
          floor: r.floor,
          isDraw: true,
          phoenixUsed: r.phoenixUsed,
          lifeAfter: r.life,
          message: 'ひきわけ！ もういちど ちょうせん できるよ'
        }
      };
    }

    r.turnsTotal += metrics.turns;
    r.fusionsUsedTotal += metrics.fusionsUsed;
    r.activeBattle = null;
    if (metrics.battleId) r.lastCompletedBattleId = metrics.battleId;

    var won = metrics.winner === 'p1';

    if (!won) {
      // ふしちょうのはね復活判定（ラン中1回のみ）
      if (r.relics.indexOf('rel_phoenix_plume') >= 0 && !r.phoenixUsed) {
        r.phoenixUsed = true;
        r.life = Math.min(r.maxLife, PHOENIX_REVIVE_LIFE);
        r.stage = 'pre_battle';
        if (!saveRun(r)) {
          return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
        }
        return {
          ok: true,
          status: 'revived',
          revived: true,
          run: clone(r),
          summary: {
            floor: r.floor,
            phoenixRevived: true,
            lifeAfter: r.life
          }
        };
      }

      // パーマデス終了: 原子精算（プロフィール保存成功後にだけランセーブを削除。失敗時は未精算保持）
      r.life = 0;
      return settleRunAtomically(r, { clearedFloor: r.clearedFloors, reason: 'defeated' });
    }

    // 勝利時処理
    r.clearedFloors = Math.max(r.clearedFloors || 0, r.floor);
    r.life = Math.min(r.maxLife, Math.max(1, metrics.p1Life) + 1);

    var jewelsGained = applyJewelRelicBonus(r, info.jewelReward);
    var ticketsGained = info.ticketReward || 0;
    r.earnedJewels += jewelsGained;
    r.earnedTickets += ticketsGained;

    var isTowerCleared = r.floor === 10;
    if (isTowerCleared) {
      r.towerCleared = true;
    }

    // 用途別サブシードで勝利報酬を決定論的に生成（5F/10Fは30%でおためしボスカード）
    var cardRewardPack = info.hasCardReward
      ? generateCardRewards(r.seed, r.floor, info, r.deck)
      : { cards: [], cardDetails: [], hasTrialBoss: false, trialBossCardId: null };
    var relicChoices = info.hasRelicReward ? generateRelicRewards(r.seed, r.floor, r.relics) : [];

    r.pendingChoices = {
      cards: cardRewardPack.cards,
      cardDetails: cardRewardPack.cardDetails,
      relics: relicChoices,
      restActionsLeft: 0
    };

    if (cardRewardPack.cards.length > 0) {
      r.stage = 'reward_card';
    } else if (relicChoices.length > 0) {
      r.stage = 'reward_relic';
    } else {
      advanceToNextFloor(r);
    }

    if (!saveRun(r)) {
      return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
    }

    notifyMetaEvent('tower_floor', {
      floor: r.clearedFloors,
      isBoss: info.isBoss,
      towerCleared: isTowerCleared,
      mode: r.mode
    });

    return {
      ok: true,
      status: isTowerCleared ? 'tower_cleared' : 'won',
      revived: false,
      run: clone(r),
      summary: {
        floor: info.floor,
        nodeType: info.nodeType,
        jewelsGained: jewelsGained,
        ticketsGained: ticketsGained,
        earnedJewelsTotal: r.earnedJewels,
        earnedTicketsTotal: r.earnedTickets,
        lifeAfter: r.life,
        maxLife: r.maxLife,
        isTowerCleared: isTowerCleared,
        cardChoices: cardRewardPack.cards.slice(),
        cardChoiceDetails: clone(cardRewardPack.cardDetails),
        hasTrialBoss: cardRewardPack.hasTrialBoss,
        trialBossCardId: cardRewardPack.trialBossCardId,
        relicChoices: relicChoices.slice()
      }
    };
  }

  /**
   * 勝利後のカード3択報酬を選ぶ。null/未指定ならスキップ（+30ジュエル）。
   */
  function chooseCardReward(run, cardIdOrNull) {
    var stored = loadRun();
    var r = stored ? clone(stored) : (isObj(run) ? clone(run) : null);
    if (!r) return fail('NO_ACTIVE_RUN', 'すすんでいる タワーの ぼうけんが ないよ');
    if (r.stage !== 'reward_card') {
      return fail('WRONG_STAGE', 'いまは カードほうしゅうを えらぶ じかんでは ないよ');
    }

    var selectedId = isObj(cardIdOrNull) ? cardIdOrNull.cardId : cardIdOrNull;
    var skippedJewels = 0;
    var addedEntry = null;

    if (selectedId === null || selectedId === undefined || selectedId === '') {
      skippedJewels = SKIP_CARD_JEWELS;
      r.earnedJewels += skippedJewels;
    } else {
      var choices = r.pendingChoices && Array.isArray(r.pendingChoices.cards) ? r.pendingChoices.cards : [];
      if (choices.indexOf(selectedId) < 0) {
        return fail('INVALID_CHOICE', 'せんたくしに ない カードだよ');
      }
      if (r.deck.length >= DECK_MAX) {
        return fail('DECK_FULL', 'デッキは 15まいまで！ スキップして 30ジュエルを もらおう');
      }

      var cardsById = getCardsById();
      var chosenCard = cardsById[selectedId];
      if (!chosenCard || !isDeckableCard(chosenCard)) {
        return fail('INVALID_CHOICE', 'この カードは デッキに いれられないよ');
      }
      if (isBossCard(chosenCard) && countDeckBossCards(r.deck) >= BOSS_CARD_DECK_LIMIT) {
        return fail('BOSS_LIMIT_EXCEEDED', 'ボスカードは デッキに ' + BOSS_CARD_DECK_LIMIT + 'まい まで だよ！');
      }

      var details = r.pendingChoices && Array.isArray(r.pendingChoices.cardDetails) ? r.pendingChoices.cardDetails : [];
      var detailHit = details.filter(function (d) { return d && d.cardId === selectedId; })[0];
      var isTrial = !!(detailHit && detailHit.isTrialBoss) || isBossCard(chosenCard);

      addedEntry = { uid: allocUid(r), cardId: selectedId, towerBoost: 0 };
      if (isTrial) addedEntry.isTrialBoss = true;
      r.deck.push(addedEntry);
    }

    r.pendingChoices.cards = [];
    r.pendingChoices.cardDetails = [];
    if (r.pendingChoices.relics && r.pendingChoices.relics.length > 0) {
      r.stage = 'reward_relic';
    } else {
      advanceToNextFloor(r);
    }

    if (!saveRun(r)) {
      return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
    }
    return {
      ok: true,
      run: clone(r),
      skippedJewels: skippedJewels,
      addedCard: addedEntry ? clone(addedEntry) : null
    };
  }

  /**
   * 強敵・ボス勝利後のレリック3択報酬を選ぶ。
   */
  function chooseRelicReward(run, relicId) {
    var stored = loadRun();
    var r = stored ? clone(stored) : (isObj(run) ? clone(run) : null);
    if (!r) return fail('NO_ACTIVE_RUN', 'すすんでいる タワーの ぼうけんが ないよ');
    if (r.stage !== 'reward_relic') {
      return fail('WRONG_STAGE', 'いまは おまもりを えらぶ じかんでは ないよ');
    }

    var choices = r.pendingChoices && Array.isArray(r.pendingChoices.relics) ? r.pendingChoices.relics : [];
    var acquiredRelic = null;

    if (relicId !== null && relicId !== undefined && relicId !== '') {
      if (choices.indexOf(relicId) < 0 || !has(RELICS_BY_ID, relicId)) {
        return fail('INVALID_CHOICE', 'せんたくしに ない おまもりだよ');
      }
      applyRelicAcquisition(r, relicId);
      acquiredRelic = clone(RELICS_BY_ID[relicId]);
    }

    r.pendingChoices.relics = [];
    advanceToNextFloor(r);
    if (!saveRun(r)) {
      return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
    }

    return {
      ok: true,
      run: clone(r),
      relic: acquiredRelic
    };
  }

  /**
   * きゅうけいじょ（3F / 6F / 9F / 13F...）のこうどうを実行する。
   * action: 'heal'（ぜんかいふく） | 'boost'（targetUid +200、さいだい+400） | 'remove'（targetUid はずす、さいしょう8まい） | 'relic'（9Fなどのランダムおまもり）
   */
  function chooseRestAction(run, payload) {
    var stored = loadRun();
    var r = stored ? clone(stored) : (isObj(run) ? clone(run) : null);
    if (!r) return fail('NO_ACTIVE_RUN', 'すすんでいる タワーの ぼうけんが ないよ');
    if (r.stage !== 'rest') {
      return fail('WRONG_STAGE', 'ここは きゅうけいじょ では ないよ');
    }
    var actionsLeft = r.pendingChoices ? (Number(r.pendingChoices.restActionsLeft) || 0) : 0;
    if (actionsLeft <= 0) {
      return fail('NO_REST_ACTIONS', 'きゅうけいじょの こうどうは おわっているよ');
    }

    var opts = isObj(payload) ? payload : {};
    var action = opts.action;
    var detail = {};

    if (action === 'heal') {
      var beforeLife = r.life;
      r.life = r.maxLife;
      detail = { beforeLife: beforeLife, afterLife: r.life, healed: r.life - beforeLife };
    } else if (action === 'boost') {
      var target = r.deck.filter(function (d) { return d.uid === opts.targetUid; })[0];
      if (!target) return fail('CARD_NOT_FOUND', 'つよくする カードが みつからないよ');
      if (target.towerBoost >= MAX_BOOST) {
        return fail('MAX_BOOSTED', 'このカードは さいだい(+400)まで つよくなっているよ！');
      }
      target.towerBoost = Math.min(MAX_BOOST, target.towerBoost + BOOST_STEP);
      detail = { uid: target.uid, cardId: target.cardId, towerBoost: target.towerBoost };
    } else if (action === 'remove') {
      if (r.deck.length <= DECK_MIN) {
        return fail('DECK_MIN_SIZE', 'デッキは 8まい いじょう ひつようだよ！');
      }
      var idx = -1;
      for (var i = 0; i < r.deck.length; i++) {
        if (r.deck[i].uid === opts.targetUid) { idx = i; break; }
      }
      if (idx < 0) return fail('CARD_NOT_FOUND', 'はずす カードが みつからないよ');
      var removed = r.deck.splice(idx, 1)[0];
      detail = { removed: clone(removed), deckCount: r.deck.length };
    } else if (action === 'relic') {
      var restRng = seededRng(deriveSubSeed(r.seed, 'floor_rest_relic', r.floor, actionsLeft));
      var unowned = RELICS.filter(function (rel) { return r.relics.indexOf(rel.id) < 0; });
      if (unowned.length > 0) {
        var pickedRelic = pickOne(restRng, unowned);
        applyRelicAcquisition(r, pickedRelic.id);
        detail = { relic: clone(pickedRelic) };
      } else {
        r.earnedJewels += 100;
        detail = { relic: null, bonusJewels: 100 };
      }
    } else {
      return fail('UNKNOWN_ACTION', 'しらない きゅうけいこうどう だよ');
    }

    r.pendingChoices.restActionsLeft = actionsLeft - 1;
    if (r.pendingChoices.restActionsLeft <= 0) {
      advanceToNextFloor(r);
    }

    if (!saveRun(r)) {
      return fail('RUN_SAVE_FAILED', 'データの ほぞんに しっぱいしたよ。もういちど ためしてね');
    }
    return {
      ok: true,
      run: clone(r),
      action: action,
      detail: detail
    };
  }

  /**
   * ランをリタイア／10F撤退する。
   * - skipProfileCommit !== true なら原子精算を実行し、プロフィール保存成功後にのみランセーブを削除する。
   * - プロフィール保存失敗時はランセーブを残し、再試行可能なエラー応答を返す。
   */
  function abandonRun(options) {
    var opts = isObj(options) ? options : {};
    var current = loadRun();
    if (!current) {
      clearRunStorage();
      return {
        ok: true,
        abandoned: false,
        summary: null
      };
    }

    if (opts.skipProfileCommit === true) {
      clearRunStorage();
      return {
        ok: true,
        abandoned: true,
        summary: null
      };
    }

    var reason = opts.reason ||
      (current.pendingSettlement && current.pendingSettlement.reason) ||
      (current.towerCleared ? 'retreat_after_clear' : 'abandoned');

    var settled = settleRunAtomically(current, {
      clearedFloor: current.clearedFloors,
      reason: reason
    });

    if (!settled.ok) {
      return {
        ok: false,
        code: settled.code,
        abandoned: false,
        settlementPending: true,
        retryable: true,
        settlementId: settled.settlementId,
        run: settled.run,
        summary: settled.summary,
        message: settled.message
      };
    }

    return {
      ok: true,
      abandoned: true,
      alreadySettled: settled.alreadySettled === true,
      duplicateBlocked: settled.duplicateBlocked === true,
      settlementId: settled.settlementId,
      summary: settled.summary
    };
  }

  function getRelicById(id) {
    return typeof id === 'string' && has(RELICS_BY_ID, id) ? RELICS_BY_ID[id] : null;
  }

  function getRunSummary(run) {
    var r = isObj(run) ? run : loadRun();
    if (!r) return null;
    return {
      runId: r.runId,
      settlementId: r.settlementId,
      mode: r.mode,
      dailyDate: r.dailyDate,
      seed: r.seed,
      playerName: r.playerName,
      style: r.style,
      floor: r.floor,
      clearedFloors: r.clearedFloors,
      stage: r.stage,
      life: r.life,
      maxLife: r.maxLife,
      deckSize: r.deck.length,
      bossCardCount: countDeckBossCards(r.deck),
      relicCount: r.relics.length,
      earnedJewels: r.earnedJewels,
      earnedTickets: r.earnedTickets,
      matchRevision: r.matchRevision,
      settlementPending: r.stage === 'pending_settlement',
      dailyScore: r.mode === 'daily' ? calculateDailyScore(r) : null
    };
  }

  // ------------------------------------------------------------------
  // 11. 公開
  // ------------------------------------------------------------------
  BCB.Tower = deepFreeze({
    version: VERSION,
    RUN_SAVE_KEY: RUN_SAVE_KEY,
    RUN_BACKUP_KEY: RUN_BACKUP_KEY,
    SETTLEMENT_HISTORY_KEY: SETTLEMENT_HISTORY_KEY,
    RUN_SAVE_VERSION: RUN_SAVE_VERSION,
    DECK_MIN: DECK_MIN,
    DECK_MAX: DECK_MAX,
    BOSS_CARD_DECK_LIMIT: BOSS_CARD_DECK_LIMIT,
    TRIAL_BOSS_CHANCE: TRIAL_BOSS_CHANCE,
    MAX_BOOST: MAX_BOOST,
    BOOST_STEP: BOOST_STEP,
    SKIP_CARD_JEWELS: SKIP_CARD_JEWELS,
    RARITY_ORDER: RARITY_ORDER,
    RARITY_RANK: RARITY_RANK,
    RELICS: RELICS,
    RELICS_BY_ID: RELICS_BY_ID,
    FLOOR_BEATS: FLOOR_BEATS,
    getFloorBeat: getFloorBeat,
    pacingProblems: pacingProblems,
    deriveSubSeed: deriveSubSeed,
    seededRng: seededRng,
    hasActiveRun: hasActiveRun,
    loadRun: loadRun,
    saveRun: saveRun,
    abandonRun: abandonRun,
    retryPendingSettlement: retryPendingSettlement,
    isRunSettled: isRunSettled,
    getLastLoadError: getLastLoadError,
    startRun: startRun,
    getFloorInfo: getFloorInfo,
    createFloorBattle: createFloorBattle,
    completeFloorBattle: completeFloorBattle,
    chooseCardReward: chooseCardReward,
    chooseRelicReward: chooseRelicReward,
    chooseRestAction: chooseRestAction,
    getDailySeed: getDailySeed,
    getDailyRankings: getDailyRankings,
    calculateDailyScore: calculateDailyScore,
    getRelicById: getRelicById,
    getRunSummary: getRunSummary,
    getRentalDeck: getRentalDeckIds,
    getBossCards: getBossCards,
    countDeckBossCards: countDeckBossCards
  });
})(typeof window !== 'undefined' ? window : globalThis);
