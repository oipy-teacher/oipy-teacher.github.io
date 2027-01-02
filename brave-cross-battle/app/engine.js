/*
 * ブレイブ・クロス・バトル v3.0 — ゲームエンジン（画面に依存しない純ロジック）
 *
 * 読み込み順: (cards_v2.js) → data.js（window.BCB.Data） → engine.js（window.BCB.Engine）
 *
 * 対戦の流れ（createMatch / createCoopMatch 共通）
 *   phase: 'charge' --startTurn()--> 'select' --commit(p1), commit(p2)--> 'ready'
 *          --resolveTurn()--> 'charge'（つぎのターンへ） または 'finished'
 *
 * v2.0 拡張要点
 *   - 既存21枚＋既存ボス2体（normal/hard）＋既存公開APIの100%後方互換を維持。
 *   - 単一効果インタプリタ compileSkillOps(card) と決定論FIFOキュー（MAX_OPS_PER_TURN=64）。
 *   - limbo ゾーン分離により、ドロー・リシャッフル時のプレイ中カード自己混入を完全防止。
 *   - 6属性（dark⇔light相互有利+300）、6レアリティ（N:0〜LR:5）、直系進化パーフェクトしんか（+10ゲージ）、
 *     キラLv1〜5パワー補正（0/20/40/70/100、flatPvp時0）。
 *   - createMatch 拡張（kiraMap, relics全18種, towerBoosts, enemyPowerBonus, enemyLifeOverride,
 *     deckSizeRange, fixedRule, seed/rng分離）で tower.js と完全連携。
 *   - createCoopMatch を全10体ボス・3段階難易度（normal/hard/extreme）＋新規8種ギミック＋STEP.BOSS_GIMMICK に対応。
 *   - deriveSubSeed / createSeededRng を公開。
 *
 * v3.0 拡張要点（cards_boss_v3.js と連携。ボスカードが無いデータでもそのまま動く）
 *   - category:'boss' のカード（デッキに最大2枚）、覚醒ボーナス、専用スキル10種、EffectOp 3種（全13種）。
 *   - ボス・クラッシュ / ジャイアント・キリング / ミラー・ボス共鳴 / 200%オーバードライブ。
 *   - 協力コンボは最大1つ（ダブル・ボス・リンク > パーフェクト・タッグ > ダブル・クロスアタック）。
 *   - プレイヤー別ハンデ conf.handicap、サドンデスは決着まで（30ターンで判定）。
 */
(function (root) {
  'use strict';

  var BCB = root.BCB = root.BCB || {};

  // ------------------------------------------------------------------
  // 1. 定数
  // ------------------------------------------------------------------
  var KIRA_POWER_BONUS = Object.freeze({ 1: 0, 2: 20, 3: 40, 4: 70, 5: 100 });

  /** ボスカードの覚醒Lv1〜5パワー補正（添字は kiraLevel - 1）。 */
  var BOSS_KIRA_POWER_BONUS = Object.freeze([0, 40, 80, 120, 180]);

  var RULES = Object.freeze({
    DECK_SIZE: 10,
    HAND_SIZE: 4,
    HAND_MAX: 5,
    ENERGY_MAX: 5,
    ENERGY_MAX_WITH_BONUS: 6,
    OPENING_LOW_COST: 2,
    OPENING_LOW_COUNT: 2,
    TURN_LIMIT: 15,
    EVOLUTION_POWER: 250,
    EVOLUTION_DISCOUNT: 1,
    PERFECT_EVOLUTION_BURST: 10,
    BURST_POWER: 400,
    BURST_FULL: 100,
    BURST_SEGMENT: 34,
    BURST_ON_LOSE: 35,
    BURST_ON_DRAW: 20,
    BURST_ON_PINCH: 35,
    PINCH_LIFE: 2,
    ELEMENT_BONUS: 300,
    COUNTER_THRESHOLD: 300,
    COUNTER_POWER: 500,
    POWER_FLOOR: 500,
    MAX_DAMAGE: 3,
    MAX_OPS_PER_TURN: 64,
    FUSION_COST: 4,
    FUSION_LIMIT: 2,
    COOP_PAIR_POWER: 500,
    COOP_LIGHT_POWER: 400,
    COOP_WEAK_POWER: 300,
    TEAM_LIFE: 6,
    PACK_SIZE: 3,
    SURPRISE_RATE: 0.2,
    KIRA_MAX: 5,
    KIRA_POWER_BONUS: KIRA_POWER_BONUS,
    BOSS_CARD_DECK_LIMIT: 2,
    BOSS_KIRA_POWER_BONUS: BOSS_KIRA_POWER_BONUS,
    BOSS_DESCENT_BURST: 20,
    BOSS_CLASH_ELEMENT_RATE: 1.5,
    BOSS_CLASH_DAMAGE: 1,
    GIANT_KILLING_POWER: 200,
    GIANT_KILLING_BURST: 30,
    BOSS_MIRROR_POWER: 200,
    ELEMENT_HIT_BURST: 15,
    WIN_STREAK_MIN: 2,
    WIN_STREAK_BURST: 20,
    OVERDRIVE_FULL: 200,
    OVERDRIVE_POWER: 700,
    DOUBLE_OVERDRIVE_BONUS: 800,
    COOP_PERFECT_TAG_POWER: 600,
    COOP_DOUBLE_BOSS_POWER: 700,
    BOSS_NEXT_POWER_PER_ENERGY: 200,
    SUDDEN_DEATH_TURN_LIMIT: 30
  });

  var SIDES = ['p1', 'p2'];
  var MODES = ['vs_face', 'vs_side', 'cpu'];
  var CPU_LEVELS = ['easy', 'normal', 'hard'];
  var BOSS_LEVELS = ['normal', 'hard', 'extreme'];
  var RARITY_RANK = Object.freeze({ N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6 });
  var RARITY_ORDER = Object.freeze(['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS']);
  var CPU_NAMES = { easy: 'れんしゅうロボ', normal: 'ライバルナイト', hard: 'チャンピオン・ドラゴン' };
  var CPU_DECKS = { easy: 'balance', normal: 'power_rush', hard: 'fusion_focus' };

  /** ログ1件の種類。画面側はこの文字列で演出を切り替える。 */
  var STEP = Object.freeze({
    TURN_START: 'turn_start', ENERGY: 'energy', DRAW: 'draw', RESHUFFLE: 'reshuffle', CHEER: 'cheer_orb',
    BOSS_TELEGRAPH: 'boss_telegraph',
    REVEAL: 'reveal', COST: 'cost', FUSION: 'fusion', BASE: 'base_power', KIRA: 'kira_bonus',
    TOWER_BOOST: 'tower_boost', ENEMY_BONUS: 'enemy_power_bonus', RULE: 'rule_bonus', RELIC: 'relic_effect',
    EVOLUTION: 'evolution', PERFECT_EVOLUTION: 'perfect_evolution', BURST: 'burst',
    ELEMENT: 'element_advantage', ELEMENT_NULL: 'element_nullified',
    BOSS_WEAK: 'boss_weakness', SKILL: 'skill_open', POWER_DRAIN: 'power_drain',
    PAIR: 'double_cross', COUNTER: 'counter', BOSS_GIMMICK: 'boss_gimmick',
    CLASH: 'clash', DRAW_CLASH: 'draw_clash', DAMAGE: 'damage', BARRIER: 'barrier_block',
    PIERCE: 'barrier_break', ABSORB: 'absorb', REVIVE: 'revive',
    GAUGE: 'burst_gauge', PINCH: 'pinch', CHARGE: 'charge',
    BOSS_BARRIER: 'boss_barrier', BOSS_BARRIER_BREAK: 'boss_barrier_break', BOSS_DAMAGE: 'boss_damage',
    BOSS_ENRAGE: 'boss_enrage', OP_LIMIT: 'op_limit_reached',
    SUDDEN_DEATH: 'sudden_death', FINISH: 'finish',
    BOSS_DESCENT: 'boss_descent', BOSS_CLASH: 'boss_clash', GIANT_KILLING: 'giant_killing',
    BOSS_MIRROR: 'boss_mirror', OVERDRIVE: 'overdrive', DOUBLE_OVERDRIVE: 'double_overdrive',
    ENERGY_JAM: 'energy_jam', DAMAGE_REDUCE: 'damage_reduce'
  });

  // ------------------------------------------------------------------
  // 2. 小道具・決定論 PRNG / サブシード
  // ------------------------------------------------------------------
  function EngineError(code, message) {
    var e = new Error('[BCB.Engine] ' + message);
    e.name = 'BCBEngineError';
    e.code = code;
    return e;
  }

  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function other(side) { return side === 'p1' ? 'p2' : 'p1'; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function num(v, d) { return Number.isFinite(v) ? v : d; }
  /** 先頭から見て最初の「数値」を返す。0 も有効な指定として扱う（|| で既定値に戻さない）。 */
  function firstNum() {
    for (var i = 0; i < arguments.length; i++) {
      if (typeof arguments[i] === 'number' && Number.isFinite(arguments[i])) return arguments[i];
    }
    return 0;
  }
  function isBossCard(card) { return !!card && card.category === 'boss'; }

  /**
   * FNV-1a 32bit + Murmur3 finalizer による決定論的サブシード導出（uint32）。
   * tower.js の deriveSubSeed と完全同一アルゴリズム。
   */
  function deriveSubSeed(seedStr) {
    var h = 2166136261 >>> 0;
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
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  /** Mulberry32 決定論的乱数生成器（数値または文字列シードに対応）。 */
  function createSeededRng(seed) {
    var a = typeof seed === 'string' ? deriveSubSeed(seed) : (seed >>> 0);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function validateSeedValue(seed) {
    if (typeof seed === 'string' && seed.length > 0) return seed;
    if (Number.isFinite(seed)) return seed;
    throw EngineError('BAD_SEED', 'seed は数値または文字列で指定してください');
  }

  function makeRng(config) {
    if (typeof config.deckRng === 'function') return config.deckRng;
    if (typeof config.rng === 'function') return config.rng;
    if (config.deckSeed !== undefined && config.deckSeed !== null) {
      return createSeededRng(validateSeedValue(config.deckSeed));
    }
    if (config.seed !== undefined && config.seed !== null) {
      return createSeededRng(validateSeedValue(config.seed));
    }
    return Math.random;
  }

  function makeAiRng(config, baseRng) {
    if (typeof config.aiRng === 'function') return config.aiRng;
    if (config.aiSeed !== undefined && config.aiSeed !== null) {
      return createSeededRng(validateSeedValue(config.aiSeed));
    }
    if (typeof config.rng === 'function') return config.rng;
    if (config.seed !== undefined && config.seed !== null) {
      return createSeededRng(deriveSubSeed(String(config.seed), 'battle_ai'));
    }
    return baseRng;
  }

  function randInt(rng, n) {
    if (n <= 1) return 0;
    return Math.min(n - 1, Math.floor(rng() * n));
  }
  function pickOne(rng, list) { return list[randInt(rng, list.length)]; }
  function shuffle(rng, list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = randInt(rng, i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ------------------------------------------------------------------
  // 3. データの読み取り（data.js の CARDS / STYLES … と cards_data_spec.json の両方に対応）
  // ------------------------------------------------------------------
  var cachedSource = null;
  var cachedData = null;

  function toList(v) {
    if (Array.isArray(v)) return v;
    return isObject(v) ? Object.keys(v).map(function (k) { return v[k]; }) : [];
  }
  function indexById(list) {
    var map = Object.create(null);
    list.forEach(function (x) { if (x && x.id) map[x.id] = x; });
    return map;
  }
  /** special_rules / specialRules / SPECIAL_RULES のどの書き方でも読む。 */
  function field(source, snake) {
    var camel = snake.replace(/_([a-z])/g, function (_, c) { return c.toUpperCase(); });
    var keys = [snake, camel, snake.toUpperCase()];
    for (var i = 0; i < keys.length; i++) if (source[keys[i]]) return source[keys[i]];
    return null;
  }

  function data() {
    var source = BCB.Data;
    if (!source) throw EngineError('NO_DATA', 'window.BCB.Data がありません。data.js を先に読み込んでください');
    if (source === cachedSource) return cachedData;
    var cards = toList(field(source, 'cards'));
    if (!cards.length) throw EngineError('NO_CARDS', 'BCB.Data.cards が空です');
    cards.forEach(function (c) {
      if (!c.id || !c.tribe || !c.element || !has(RARITY_RANK, c.rarity) || !Number.isFinite(c.power)) {
        throw EngineError('BAD_CARD', 'カードデータが不正です: ' + (c && c.id));
      }
    });
    var fusions = cards.filter(function (c) { return c.category === 'fusion'; });
    fusions.forEach(function (f) {
      if (!f.fusion_recipe || !Array.isArray(f.fusion_recipe.required_tribes) || f.fusion_recipe.required_tribes.length !== 2) {
        throw EngineError('BAD_CARD', '合体レシピが不正です: ' + f.id);
      }
    });
    var rarities = indexById(toList(field(source, 'rarities')));
    var isV2Data = cards.length > 21 || has(rarities, 'LR') || has(rarities, 'N') ||
      cards.some(function (c) { return c.rarity === 'N' || c.rarity === 'LR'; });

    cachedData = {
      cards: cards,
      card: indexById(cards),
      normals: cards.filter(function (c) { return c.category !== 'fusion' && c.category !== 'boss'; }),
      bossCards: cards.filter(isBossCard),
      fusions: fusions,
      element: indexById(toList(field(source, 'elements'))),
      rarity: rarities,
      style: indexById(toList(field(source, 'player_styles') || field(source, 'styles'))),
      rule: indexById(toList(field(source, 'special_rules'))),
      boss: indexById(toList(field(source, 'bosses'))),
      preset: indexById(toList(field(source, 'preset_decks'))),
      isV2Data: isV2Data
    };
    cachedSource = source;
    return cachedData;
  }

  function getCard(id) {
    var c = data().card[id];
    if (!c) throw EngineError('UNKNOWN_CARD', 'カードIDが見つかりません: ' + id);
    return c;
  }

  // ------------------------------------------------------------------
  // 4. 単一効果インタプリタ（compileSkillOps + 決定論FIFOキュー）
  // ------------------------------------------------------------------
  /**
   * カードのスキル定義（通常17種＋専用ボススキル10種、またはカスタム card.ops）を
   * 統一 EffectOp[] へコンパイルする。
   *
   * Op 語彙（13種）:
   *   1. add_power
   *   2. debuff_enemy_power（immune_element: 相手がその属性なら無効）
   *   3. nullify_enemy_element
   *   4. set_flag
   *   5. add_next_energy
   *   6. draw_cards
   *   7. add_burst
   *   8. heal_life
   *   9. conditional_power
   *  10. modify_damage（dampened_by_element: 相手がその属性なら追加ダメージ0）
   *  11. drain_enemy_next_energy（対戦: 敗者の次ターン玉を減らす / 協力: ボスの次ターン必要パワー減）
   *  12. reduce_incoming_damage（貫通されない被ダメージ軽減）
   *  13. win_draw_cards（勝利・押し返し成功時のドロー）
   */
  function compileSkillOps(cardOrId) {
    var card = typeof cardOrId === 'string' ? getCard(cardOrId) : cardOrId;
    if (!card || !isObject(card)) return [];
    if (Array.isArray(card.ops)) return card.ops.slice();

    var s = card.skill || {};
    var id = s.id || '';
    var p = s.params || {};
    var label = s.name || id || '';
    var ops = [];

    var pushBonusPower = function (defaultVal) {
      var val = num(p.bonus_power, defaultVal);
      if (val) {
        ops.push({
          op: 'add_power',
          phase: 'open',
          part: 'skill',
          delta: val,
          stepType: STEP.SKILL,
          label: label,
          skillId: id
        });
      }
    };

    // --- 専用ボススキルの組み立て部品 ---
    var pushFlag = function (flag) {
      ops.push({ op: 'set_flag', phase: 'flag', flag: flag, label: label, skillId: id });
    };
    var pushExtraDamage = function (defaultDamage, dampenedBy) {
      var op = {
        op: 'modify_damage', phase: 'damage_calc', delta: Math.max(0, num(p.damage, defaultDamage) - 1),
        min: 0, max: RULES.MAX_DAMAGE, label: label, skillId: id
      };
      if (dampenedBy) op.dampened_by_element = dampenedBy;
      ops.push(op);
    };
    var pushDebuff = function (defaultDelta, immuneElement) {
      var op = {
        op: 'debuff_enemy_power', phase: 'open', delta: num(p.enemy_power_delta, defaultDelta),
        minFloor: RULES.POWER_FLOOR, label: label, skillId: id
      };
      if (immuneElement) op.immune_element = immuneElement;
      ops.push(op);
    };
    var pushAmount = function (opName, phase, amount) {
      if (amount) ops.push({ op: opName, phase: phase, amount: amount, label: label, skillId: id });
    };
    var pushConditional = function (phase, condition, params) {
      ops.push({ op: 'conditional_power', phase: phase, condition: condition, params: params, label: label, skillId: id });
    };

    switch (id) {
      case 'double_strike':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'double_strike', label: label, skillId: id });
        ops.push({ op: 'modify_damage', phase: 'damage_calc', delta: Math.max(0, num(p.damage, 2) - 1), min: 0, max: RULES.MAX_DAMAGE, label: label, skillId: id });
        pushBonusPower(0);
        break;

      case 'barrier':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'barrier', label: label, skillId: id });
        pushBonusPower(0);
        if (num(p.next_turn_energy, 0)) {
          ops.push({ op: 'add_next_energy', phase: 'post_open', amount: num(p.next_turn_energy, 0), label: label, skillId: id });
        }
        break;

      case 'counter':
        pushBonusPower(0);
        ops.push({
          op: 'conditional_power',
          phase: 'counter',
          condition: 'counter',
          params: {
            threshold_diff: num(p.threshold_diff, RULES.COUNTER_THRESHOLD),
            counter_bonus: num(p.counter_bonus, RULES.COUNTER_POWER)
          },
          label: label,
          skillId: id
        });
        break;

      case 'energy_boost':
        pushBonusPower(0);
        ops.push({ op: 'add_next_energy', phase: 'post_open', amount: num(p.next_turn_energy, 1), label: label, skillId: id });
        break;

      case 'draw_plus':
        pushBonusPower(100);
        ops.push({ op: 'draw_cards', phase: 'post_open', amount: num(p.draw_cards, 1), label: label, skillId: id });
        break;

      case 'absorb':
        pushBonusPower(0);
        ops.push({ op: 'heal_life', phase: 'on_win', amount: num(p.heal_life, 1), label: label, skillId: id });
        break;

      case 'power_burst':
        pushBonusPower(150);
        break;

      case 'pierce':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'pierce', label: label, skillId: id });
        pushBonusPower(0);
        break;

      case 'double_strike_pierce':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'pierce', label: label, skillId: id });
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'double_strike', label: label, skillId: id });
        ops.push({ op: 'modify_damage', phase: 'damage_calc', delta: Math.max(0, num(p.damage, 2) - 1), min: 0, max: RULES.MAX_DAMAGE, label: label, skillId: id });
        pushBonusPower(0);
        break;

      case 'double_strike_absorb':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'double_strike', label: label, skillId: id });
        ops.push({ op: 'modify_damage', phase: 'damage_calc', delta: Math.max(0, num(p.damage, 2) - 1), min: 0, max: RULES.MAX_DAMAGE, label: label, skillId: id });
        ops.push({ op: 'heal_life', phase: 'on_win', amount: num(p.heal_life, 1), label: label, skillId: id });
        pushBonusPower(0);
        break;

      case 'double_strike_energy':
        ops.push({ op: 'set_flag', phase: 'flag', flag: 'double_strike', label: label, skillId: id });
        ops.push({ op: 'modify_damage', phase: 'damage_calc', delta: Math.max(0, num(p.damage, 2) - 1), min: 0, max: RULES.MAX_DAMAGE, label: label, skillId: id });
        ops.push({ op: 'add_next_energy', phase: 'post_open', amount: num(p.next_turn_energy, 2), label: label, skillId: id });
        pushBonusPower(0);
        break;

      // --- 新規6スキル ---
      case 'tribe_bond':
        ops.push({
          op: 'conditional_power',
          phase: 'open',
          condition: 'tribe_bond',
          params: {
            bond_bonus: num(p.bond_bonus, 250),
            min_count: num(p.min_count, 1)
          },
          label: label,
          skillId: id
        });
        pushBonusPower(0);
        break;

      case 'element_shift':
        if (p.nullify_disadvantage !== false) {
          ops.push({ op: 'nullify_enemy_element', phase: 'pre_element', label: label, skillId: id });
        }
        pushBonusPower(150);
        break;

      case 'burst_charge':
        pushBonusPower(0);
        ops.push({ op: 'add_burst', phase: 'post_open', amount: num(p.burst_gain, 34), label: label, skillId: id });
        break;

      case 'power_drain':
        pushBonusPower(0);
        ops.push({
          op: 'debuff_enemy_power',
          phase: 'open',
          delta: num(p.enemy_power_delta, -200),
          minFloor: RULES.POWER_FLOOR,
          label: label,
          skillId: id
        });
        break;

      case 'revenge_strike':
        ops.push({
          op: 'conditional_power',
          phase: 'open',
          condition: 'revenge',
          params: {
            pinch_bonus: num(p.pinch_bonus, 350),
            life_threshold: num(p.life_threshold, RULES.PINCH_LIFE)
          },
          label: label,
          skillId: id
        });
        pushBonusPower(0);
        break;

      case 'phantom_echo':
        pushBonusPower(0);
        ops.push({ op: 'draw_cards', phase: 'post_open', amount: num(p.draw_cards, 1), label: label, skillId: id });
        ops.push({ op: 'add_next_energy', phase: 'on_win', amount: num(p.win_next_energy, 1), label: label, skillId: id });
        ops.push({ op: 'add_burst', phase: 'on_win', amount: num(p.win_burst_gain, 20), label: label, skillId: id });
        break;

      // --- v3.0 専用ボススキル10種 ---
      case 'boss_dark_flare':
        if (p.ignore_barrier !== false) pushFlag('pierce');
        pushExtraDamage(2);
        pushConditional('open', 'revenge', {
          pinch_bonus: num(p.pinch_bonus, 300),
          life_threshold: num(p.life_threshold, RULES.PINCH_LIFE),
          threshold_only: true
        });
        pushBonusPower(0);
        break;

      case 'boss_iron_barrier':
        if (p.block_damage !== false) pushFlag('barrier');
        pushBonusPower(0);
        pushAmount('drain_enemy_next_energy', 'on_win', num(p.enemy_next_energy_delta, -1));
        break;

      case 'boss_abyss_drain':
        pushBonusPower(0);
        pushDebuff(-350, p.immune_element);
        pushAmount('add_burst', 'post_open', num(p.burst_gain, 34));
        break;

      case 'boss_omega_bigbang':
        if (p.nullify_disadvantage !== false) {
          ops.push({ op: 'nullify_enemy_element', phase: 'pre_element', label: label, skillId: id });
        }
        pushExtraDamage(2);
        pushBonusPower(0);
        pushAmount('win_draw_cards', 'on_win', num(p.win_draw_cards, 1));
        break;

      case 'boss_kaiser_jam':
        pushBonusPower(0);
        pushExtraDamage(2);
        pushAmount('add_next_energy', 'post_open', num(p.next_turn_energy, 2));
        pushAmount('drain_enemy_next_energy', 'on_win', num(p.enemy_next_energy_delta, -1));
        break;

      case 'boss_volcano_fang':
        pushBonusPower(200);
        pushExtraDamage(2, p.dampened_by_element === undefined ? 'water' : p.dampened_by_element);
        break;

      case 'boss_shadow_clone':
        pushBonusPower(0);
        pushExtraDamage(2);
        pushAmount('draw_cards', 'post_open', num(p.draw_cards, 1));
        if (num(p.damage_reduction, 1) > 0) {
          ops.push({
            op: 'reduce_incoming_damage', phase: 'damage_calc', amount: num(p.damage_reduction, 1), min: 0,
            label: label, skillId: id
          });
        }
        break;

      case 'boss_absolute_zero':
        pushBonusPower(0);
        pushDebuff(-250, p.immune_element === undefined ? 'fire' : p.immune_element);
        if (num(p.heal_life, 1)) {
          // 「かったら ライフ+1」なので、協力戦でも押し返したときだけ回復する
          ops.push({ op: 'heal_life', phase: 'on_win', amount: num(p.heal_life, 1), requires_win: true, label: label, skillId: id });
        }
        break;

      case 'boss_dark_judgement':
        if (p.ignore_barrier !== false) pushFlag('pierce');
        pushExtraDamage(2);
        pushBonusPower(0);
        pushConditional('counter', 'counter', {
          threshold_diff: num(p.threshold_diff, 200),
          counter_bonus: num(p.counter_bonus, 600)
        });
        break;

      case 'boss_tempest_roar':
        // なかま＝同じ種族のマーク・捨て札、または協力戦のあいぼう
        pushConditional('open', 'tribe_bond', {
          bond_bonus: num(p.bond_bonus, 350),
          min_count: num(p.min_count, 1),
          count_partner: true
        });
        pushExtraDamage(2);
        pushBonusPower(0);
        pushAmount('add_burst', 'on_win', num(p.win_burst_gain, 25));
        break;

      default:
        pushBonusPower(0);
        break;
    }

    return ops;
  }

  /**
   * 決定論 FIFO キュー。
   * 1ターン内の Op 実行上限（MAX_OPS_PER_TURN = 64）を超えた場合、警告ログを残して安全停止する。
   */
  function createOpQueue(maxOps) {
    var limit = Number.isInteger(maxOps) && maxOps > 0 ? maxOps : RULES.MAX_OPS_PER_TURN;
    var queue = [];
    var executed = 0;
    var halted = false;
    return {
      enqueue: function (entry) {
        if (!halted && entry) queue.push(entry);
      },
      size: function () { return queue.length; },
      executed: function () { return executed; },
      halted: function () { return halted; },
      drain: function (executor, log) {
        while (queue.length > 0) {
          if (executed >= limit) {
            var dropped = queue.length;
            queue.length = 0;
            halted = true;
            if (typeof log === 'function') {
              log(STEP.OP_LIMIT, null, 'こうかの れんさが じょうげん(' + limit + ')に たっしたため とめました', {
                limit: limit, executed: executed, dropped: dropped
              });
            }
            return false;
          }
          var item = queue.shift();
          executed += 1;
          executor(item);
        }
        return true;
      }
    };
  }

  /** コンパイル済み Op 列から手札予想・CPU評価・互換参照用の要約を導く。 */
  function summarizeOps(card, ops) {
    ops = ops || compileSkillOps(card);
    var s = card.skill || {};
    var summary = {
      id: s.id || '',
      name: s.name || '',
      ops: ops,
      openPower: 0,
      nextEnergy: 0,
      winNextEnergy: 0,
      draw: 0,
      burstGain: 0,
      winBurstGain: 0,
      drain: 0,
      pierce: false,
      barrier: false,
      doubleStrike: false,
      nullifyElement: false,
      extraDamage: 0,
      damageOps: [],
      reduceOps: [],
      winDraw: 0,
      enemyNextEnergy: 0,
      heal: 0,
      healRequiresWin: false,
      counter: null,
      hasOpenSkillLog: false
    };
    ops.forEach(function (o) {
      if (o.op === 'add_power' && o.phase === 'open') {
        summary.openPower += o.delta || 0;
      } else if (o.op === 'add_next_energy') {
        if (o.phase === 'on_win') summary.winNextEnergy += o.amount || 0;
        else summary.nextEnergy += o.amount || 0;
      } else if (o.op === 'draw_cards') {
        summary.draw += o.amount || 0;
      } else if (o.op === 'add_burst') {
        if (o.phase === 'on_win') summary.winBurstGain += o.amount || 0;
        else summary.burstGain += o.amount || 0;
      } else if (o.op === 'debuff_enemy_power') {
        summary.drain += o.delta || 0;
      } else if (o.op === 'nullify_enemy_element') {
        summary.nullifyElement = true;
      } else if (o.op === 'set_flag') {
        if (o.flag === 'pierce') summary.pierce = true;
        if (o.flag === 'barrier') summary.barrier = true;
        if (o.flag === 'double_strike') summary.doubleStrike = true;
      } else if (o.op === 'modify_damage') {
        summary.extraDamage += o.delta || 0;
        summary.damageOps.push(o);
      } else if (o.op === 'reduce_incoming_damage') {
        summary.reduceOps.push(o);
      } else if (o.op === 'win_draw_cards') {
        summary.winDraw += o.amount || 0;
      } else if (o.op === 'drain_enemy_next_energy') {
        summary.enemyNextEnergy += o.amount || 0;
      } else if (o.op === 'heal_life') {
        summary.heal += o.amount || 0;
        if (o.requires_win) summary.healRequiresWin = true;
      } else if (o.op === 'conditional_power' && o.condition === 'counter') {
        summary.counter = {
          threshold: num(o.params && o.params.threshold_diff, RULES.COUNTER_THRESHOLD),
          power: num(o.params && o.params.counter_bonus, RULES.COUNTER_POWER)
        };
      }
    });
    summary.hasOpenSkillLog = !!(
      summary.openPower || summary.nextEnergy || summary.draw || summary.pierce ||
      summary.burstGain || summary.nullifyElement || summary.drain
    );
    return summary;
  }

  function skillEffects(card) {
    return summarizeOps(card, compileSkillOps(card));
  }

  /** 2連撃などの追加ダメージ。相手の属性で弱まる Op（dampened_by_element）は除いて合計する。 */
  function extraDamageAgainst(fx, foeElement) {
    // 旗だけのカスタム2連撃は +1。damage が明示されていれば 0 もそのまま尊重する
    if (!fx.damageOps.length) return fx.doubleStrike ? 1 : 0;
    return fx.damageOps.reduce(function (total, op) {
      return op.dampened_by_element && op.dampened_by_element === foeElement ? total : total + (op.delta || 0);
    }, 0);
  }

  /** 被ダメージ軽減 Op を順に適用した後のダメージ。 */
  function reducedDamage(fx, amount) {
    return fx.reduceOps.reduce(function (left, op) {
      return Math.min(left, Math.max(num(op.min, 0), left - Math.max(0, num(op.amount, 0))));
    }, amount);
  }

  // ------------------------------------------------------------------
  // 5. ルール・属性・キラ・レリック・タワー強化ヘルパ
  // ------------------------------------------------------------------
  function resolveRule(ruleIdOrObj) {
    if (ruleIdOrObj === undefined || ruleIdOrObj === null || ruleIdOrObj === '' || ruleIdOrObj === 'normal') {
      return { id: null, name: 'ノーマル', effects: {} };
    }
    if (isObject(ruleIdOrObj)) {
      return {
        id: ruleIdOrObj.id || 'custom_rule',
        name: ruleIdOrObj.name || 'とくべつルール',
        effects: clone(ruleIdOrObj.effects || {})
      };
    }
    var r = data().rule[ruleIdOrObj];
    if (!r) throw EngineError('UNKNOWN_RULE', '特別ルールが見つかりません: ' + ruleIdOrObj);
    return { id: r.id, name: r.name, effects: r.effects || {} };
  }

  function rulePower(rule, card) {
    var table = (rule && rule.effects && rule.effects.element_power_bonus) || {};
    return has(table, card.element) ? table[card.element] : 0;
  }

  function hasRelic(relics, id) {
    return Array.isArray(relics) && relics.indexOf(id) >= 0;
  }

  /** レベル → パワー補正。ボスカードは覚醒ボーナス表を使う。 */
  function kiraBonusFor(card, level) {
    return isBossCard(card) ? BOSS_KIRA_POWER_BONUS[level - 1] || 0 : KIRA_POWER_BONUS[level] || 0;
  }

  /** キラLv1〜5パワー補正（flatPvp:true時は常に0）。 */
  function kiraPowerBonus(cardId, kiraMap, flatPvp) {
    if (flatPvp === true || !isObject(kiraMap)) return 0;
    var raw = kiraMap[cardId];
    if (raw === undefined || raw === null) return 0;
    var lv = clamp(Math.floor(Number(raw) || 1), 1, 5);
    return kiraBonusFor(data().card[cardId], lv);
  }

  function getKiraLevel(cardId, kiraMap) {
    if (!isObject(kiraMap) || kiraMap[cardId] === undefined || kiraMap[cardId] === null) return 1;
    return clamp(Math.floor(Number(kiraMap[cardId]) || 1), 1, 5);
  }

  /** タワー休憩強化値（uid優先、なければcardId）。 */
  function getTowerBoost(player, uid, cardId) {
    if (!player) return 0;
    if (isObject(player.towerBoosts)) {
      if (uid && has(player.towerBoosts, uid) && Number.isFinite(player.towerBoosts[uid])) {
        return player.towerBoosts[uid];
      }
      if (cardId && has(player.towerBoosts, cardId) && Number.isFinite(player.towerBoosts[cardId])) {
        return player.towerBoosts[cardId];
      }
    }
    if (isObject(player.towerBoostsByCardId) && cardId &&
        has(player.towerBoostsByCardId, cardId) && Number.isFinite(player.towerBoostsByCardId[cardId])) {
      return player.towerBoostsByCardId[cardId];
    }
    return 0;
  }

  /** 属性だけを見た有利判定（6属性）。加算値が0のルールでも有利かどうかは変わらない。 */
  function isElementStrong(aEl, dEl) {
    var e = data().element[aEl];
    return !!(e && e.strong_against === dEl) ||
      (aEl === 'dark' && dEl === 'light') || (aEl === 'light' && dEl === 'dark');
  }

  /** 挑戦側 card が、相手のボスカードの弱点を突いているか（属性有利 または weak_elements 一致）。 */
  function isGiantKilling(card, foeCard) {
    if (isBossCard(card) || !isBossCard(foeCard)) return false;
    return isElementStrong(card.element, foeCard.element) ||
      (foeCard.weak_elements || []).indexOf(card.element) >= 0;
  }

  /**
   * attacker が defender に属性有利なら加算値、そうでなければ 0。
   * 6属性対応：fire>wind>thunder>water>fire、および dark⇔light 相互有利+300。
   * レリック rel_rainbow_prism 保有時は +300 → +500（特別ルール +600 がある場合は大きい方）。
   */
  function elementAdvantage(attacker, defender, rule, attackerRelics) {
    var aEl = attacker.element;
    var dEl = defender.element;
    var e = data().element[aEl];
    if (!isElementStrong(aEl, dEl)) return 0;
    var base = firstNum(rule && rule.effects && rule.effects.element_advantage_override,
      e && e.advantage_bonus, RULES.ELEMENT_BONUS);
    if (hasRelic(attackerRelics, 'rel_rainbow_prism')) {
      return Math.max(base, 500);
    }
    return base;
  }

  function fusionLimitFor(player) {
    return hasRelic(player && player.relics, 'rel_cross_reactor') ? 3 : RULES.FUSION_LIMIT;
  }

  function fusionCost(fusion, rule, playerRelics) {
    var base = firstNum(rule && rule.effects && rule.effects.fusion_cost_override, fusion.fusion_cost, RULES.FUSION_COST);
    if (hasRelic(playerRelics, 'rel_cross_reactor')) {
      return Math.min(base, Math.max(2, base - 1));
    }
    return base;
  }

  /** 常駐系レリックによるパワー加算リストを返す。 */
  function collectRelicPowerBonuses(card, relics, charges, luckyDiceActive) {
    var out = [];
    if (!Array.isArray(relics) || !relics.length) return out;
    if (hasRelic(relics, 'rel_ember_charm') && card.element === 'fire') {
      out.push({ relicId: 'rel_ember_charm', delta: 150, text: 'ほのおのおまもり +150！' });
    }
    if (hasRelic(relics, 'rel_gale_feather') && (card.element === 'wind' || card.element === 'thunder')) {
      out.push({ relicId: 'rel_gale_feather', delta: 120, text: 'はやてのはね +120！' });
    }
    if (hasRelic(relics, 'rel_aqua_drop') && (card.element === 'water' || card.element === 'light')) {
      out.push({ relicId: 'rel_aqua_drop', delta: 120, text: 'みずのしずく +120！' });
    }
    if (hasRelic(relics, 'rel_shadow_orb') && card.element === 'dark') {
      out.push({ relicId: 'rel_shadow_orb', delta: 180, text: 'やみのまがたま +180！' });
    }
    if (hasRelic(relics, 'rel_tribe_banner') && Array.isArray(charges) && charges.length > 0) {
      var bannerDelta = charges.length * 60;
      out.push({ relicId: 'rel_tribe_banner', delta: bannerDelta, text: 'なかまのはた +' + bannerDelta + '！' });
    }
    if (hasRelic(relics, 'rel_double_edge')) {
      out.push({ relicId: 'rel_double_edge', delta: 200, text: 'げきりんのつるぎ +200！' });
    }
    if (hasRelic(relics, 'rel_master_medal') && RARITY_RANK[card.rarity] >= RARITY_RANK.UR) {
      out.push({ relicId: 'rel_master_medal', delta: 250, text: 'チャンピオンメダル +250！' });
    }
    if (hasRelic(relics, 'rel_boss_crown') && isBossCard(card)) {
      out.push({ relicId: 'rel_boss_crown', delta: 200, text: 'ボスのおうかん +200！' });
    }
    if (hasRelic(relics, 'rel_lucky_dice') && luckyDiceActive) {
      out.push({ relicId: 'rel_lucky_dice', delta: 150, text: 'ラッキーダイス +150！' });
    }
    return out;
  }

  function overdrivePowerFor(relics) {
    return RULES.OVERDRIVE_POWER + (hasRelic(relics, 'rel_overdrive_core') ? 200 : 0);
  }

  /** tribe_bond（なかまパワー）の対象種族カウント。合体カードは素材の2種族を参照。 */
  function countTribeBondAllies(card, charges, discard) {
    var targetTribes = (card.category === 'fusion' && card.fusion_recipe && Array.isArray(card.fusion_recipe.required_tribes))
      ? card.fusion_recipe.required_tribes
      : [card.tribe];
    var count = 0;
    if (Array.isArray(charges)) {
      charges.forEach(function (t) {
        if (targetTribes.indexOf(t) >= 0) count += 1;
      });
    }
    if (Array.isArray(discard)) {
      discard.forEach(function (entry) {
        var cid = typeof entry === 'string' ? entry : (entry && entry.cardId);
        var c = cid && data().card[cid];
        if (c && targetTribes.indexOf(c.tribe) >= 0) count += 1;
      });
    }
    return count;
  }

  // ------------------------------------------------------------------
  // 6. デッキ検証・合体チェッカー
  // ------------------------------------------------------------------
  /**
   * options: { deckSizeRange?: { min, max }, allowDuplicates?: boolean, bossLimit?: number }
   * （省略時は厳密10枚・重複不可・ボスカード2枚まで）
   */
  function validateDeck(cardIds, ownedCardIds, options) {
    var errors = [];
    if (!Array.isArray(cardIds)) return { ok: false, errors: [{ code: 'NOT_ARRAY', message: 'デッキが ありません' }] };
    var opts = isObject(options) ? options : {};
    var range = isObject(opts.deckSizeRange) ? opts.deckSizeRange : null;
    if (range) {
      var min = Number.isInteger(range.min) ? range.min : RULES.DECK_SIZE;
      var max = Number.isInteger(range.max) ? range.max : RULES.DECK_SIZE;
      if (cardIds.length < min || cardIds.length > max) {
        errors.push({
          code: 'DECK_SIZE',
          message: 'カードは ' + min + '〜' + max + 'まいに してね（いま ' + cardIds.length + 'まい）'
        });
      }
    } else if (cardIds.length !== RULES.DECK_SIZE) {
      errors.push({ code: 'DECK_SIZE', message: 'カードを ' + RULES.DECK_SIZE + 'まい えらんでね（いま ' + cardIds.length + 'まい）' });
    }
    var bossLimit = Number.isInteger(opts.bossLimit) && opts.bossLimit >= 0 ? opts.bossLimit : RULES.BOSS_CARD_DECK_LIMIT;
    var bossCount = cardIds.filter(function (id) { return isBossCard(data().card[id]); }).length;
    if (bossCount > bossLimit) {
      errors.push({
        code: 'BOSS_LIMIT_EXCEEDED', limit: bossLimit, count: bossCount,
        message: 'ボスカードは デッキに ' + bossLimit + 'まい まで だよ！'
      });
    }
    var seen = Object.create(null);
    cardIds.forEach(function (id) {
      var c = data().card[id];
      if (!c) errors.push({ code: 'UNKNOWN_CARD', cardId: id, message: 'しらない カードが はいっているよ' });
      else if (c.category === 'fusion') errors.push({ code: 'FUSION_IN_DECK', cardId: id, message: 'がったいカードは デッキに いれなくて だいじょうぶ！' });
      else if (c.category && c.category !== 'normal' && c.category !== 'boss') errors.push({ code: 'NOT_DECKABLE', cardId: id, message: 'この カードは デッキに いれられないよ' });
      else if (!opts.allowDuplicates && seen[id]) errors.push({ code: 'DUPLICATE', cardId: id, message: 'おなじ カードは 1まいまで だよ' });
      else if (Array.isArray(ownedCardIds) && ownedCardIds.indexOf(id) < 0) errors.push({ code: 'NOT_OWNED', cardId: id, message: 'まだ もっていない カードだよ' });
      seen[id] = true;
    });
    return { ok: errors.length === 0, errors: errors };
  }

  function normalizeFusionIds(ids) {
    if (ids === undefined || ids === null) return [];
    if (!Array.isArray(ids)) throw EngineError('BAD_FUSIONS', 'ownedFusionIds は配列で指定してください');
    return data().fusions.filter(function (f) { return ids.indexOf(f.id) >= 0; }).map(function (f) { return f.id; });
  }

  /** デッキ編成画面の「クロス合体チェッカー」。合体カード全種について結果を返す。 */
  function checkDeckFusions(cardIds, ownedFusionIds) {
    var owned = normalizeFusionIds(ownedFusionIds);
    var cards = (Array.isArray(cardIds) ? cardIds : []).filter(function (id, i, a) {
      return data().card[id] && a.indexOf(id) === i;
    }).map(getCard);
    return data().fusions.map(function (f) {
      var tribes = f.fusion_recipe.required_tribes;
      var materials = {};
      tribes.forEach(function (t) {
        materials[t] = cards.filter(function (c) { return c.tribe === t; }).map(function (c) { return c.id; });
      });
      var missing = tribes.filter(function (t) { return materials[t].length === 0; });
      var isOwned = owned.indexOf(f.id) >= 0;
      return {
        fusionId: f.id,
        name: f.name,
        requiredTribes: tribes.slice(),
        materials: materials,
        missingTribes: missing,
        hasMaterials: missing.length === 0,
        owned: isOwned,
        available: isOwned && missing.length === 0
      };
    });
  }

  /**
   * 最初の手札に低コストが2枚以上（デッキにあるだけ）入る山札を作る。先頭が一番上。
   * deckEntries があればその uid を維持し、重複カードがあっても全 uid を一意にする。
   * guaranteeBoss なら、デッキにボスカードがあるとき最初の手札へ1枚入れる（低コスト2枚は守る）。
   */
  function buildOpeningDeck(ids, side, rng, deckEntries, guaranteeBoss) {
    var items;
    if (Array.isArray(deckEntries) && deckEntries.length === ids.length) {
      var usedUids = Object.create(null);
      items = deckEntries.map(function (entry, idx) {
        var baseUid = (entry && entry.uid) ? String(entry.uid) : (side + ':' + ids[idx]);
        var uid = usedUids[baseUid] ? (baseUid + '#' + (idx + 1)) : baseUid;
        usedUids[uid] = true;
        return { uid: uid, cardId: ids[idx] };
      });
    } else {
      var counts = Object.create(null);
      items = ids.map(function (id) {
        counts[id] = (counts[id] || 0) + 1;
        var uid = counts[id] === 1 ? (side + ':' + id) : (side + ':' + id + '#' + counts[id]);
        return { uid: uid, cardId: id };
      });
    }

    var deck = shuffle(rng, items);
    var isLow = function (x) { return getCard(x.cardId).cost <= RULES.OPENING_LOW_COST; };
    var hand = deck.slice(0, RULES.HAND_SIZE);
    var rest = deck.slice(RULES.HAND_SIZE);
    while (hand.filter(isLow).length < RULES.OPENING_LOW_COUNT && rest.some(isLow)) {
      var from = rest.findIndex(isLow);
      var highs = hand.map(function (x, i) { return isLow(x) ? -1 : i; }).filter(function (i) { return i >= 0; });
      if (!highs.length) break;
      var to = pickOne(rng, highs);
      var t = hand[to]; hand[to] = rest[from]; rest[from] = t;
    }
    if (guaranteeBoss) {
      var isBossItem = function (x) { return isBossCard(getCard(x.cardId)); };
      var bossAt = rest.findIndex(isBossItem);
      if (!hand.some(isBossItem) && bossAt >= 0) {
        var spare = hand.findIndex(function (x) { return !isLow(x); });
        if (spare < 0) spare = hand.length - 1;
        var swapped = hand[spare]; hand[spare] = rest[bossAt]; rest[bossAt] = swapped;
      }
    }
    return hand.concat(shuffle(rng, rest));
  }

  /** ハンデ設定を安全な範囲の数値へそろえる。未指定はすべて「補助なし」。 */
  function normalizeHandicap(raw) {
    var h = isObject(raw) ? raw : {};
    return {
      extraLife: clamp(Math.floor(num(h.extraLife, 0)), 0, 10),
      powerBonus: clamp(Math.round(num(h.powerBonus, 0)), 0, 1000),
      bossCostDiscount: clamp(Math.floor(num(h.bossCostDiscount, 0)), 0, 4),
      guaranteeOpeningBoss: h.guaranteeOpeningBoss === true
    };
  }

  // ------------------------------------------------------------------
  // 7. プレイヤーの状態と「できること」の計算（対戦・協力で共通）
  // ------------------------------------------------------------------
  function createPlayer(side, conf, rule, rng, defaults, matchOpts) {
    conf = conf || {};
    matchOpts = matchOpts || {};
    var styleId = conf.style || defaults.style;
    var style = data().style[styleId];
    if (!style) throw EngineError('UNKNOWN_STYLE', 'プレイスタイルが見つかりません: ' + styleId);
    var preset = data().preset[defaults.preset];
    var deckIds = conf.deck || (preset && preset.cards);
    var deckRange = matchOpts.deckSizeRange || null;
    var allowDup = !!matchOpts.allowDuplicateDeckCards || !!deckRange;
    var check = validateDeck(deckIds, null, { deckSizeRange: deckRange, allowDuplicates: allowDup, bossLimit: matchOpts.bossLimit });
    if (!check.ok) throw EngineError('INVALID_DECK', side + ' のデッキが不正です: ' + check.errors.map(function (e) { return e.code; }).join(','));

    var relics = Array.isArray(conf.relics) ? conf.relics.slice() : [];
    var handicap = normalizeHandicap(conf.handicap);
    var lifeTable = rule.effects.life_override || {};
    var baseLife = has(lifeTable, styleId) ? lifeTable[styleId] : style.initial_life;
    var hasExplicitLife = Number.isFinite(conf.life) && conf.life > 0;
    var hasExplicitMaxLife = Number.isFinite(conf.maxLife) && conf.maxLife > 0;

    var maxLife = hasExplicitMaxLife ? Math.floor(conf.maxLife) : (hasExplicitLife ? Math.max(baseLife, Math.floor(conf.life)) : baseLife);
    var life = hasExplicitLife ? Math.floor(conf.life) : maxLife;

    // 敵ライフ上書き（enemyLifeOverride / tower.enemyLife）
    if (side === 'p2' && Number.isFinite(matchOpts.enemyLifeOverride) && matchOpts.enemyLifeOverride > 0 && !hasExplicitLife) {
      life = Math.floor(matchOpts.enemyLifeOverride);
      maxLife = life;
    }

    // 単体 createMatch で life 未指定時のみ、ライフ変動レリックを自動適用（tower.js からの引き継ぎ時は二重適用しない）
    if (!hasExplicitLife && !hasExplicitMaxLife && !matchOpts.tower) {
      if (hasRelic(relics, 'rel_heart_seed')) {
        maxLife += 1;
        life = Math.min(maxLife, life + 1);
      }
      if (hasRelic(relics, 'rel_double_edge')) {
        maxLife = Math.max(3, maxLife - 1);
        life = Math.min(maxLife, life);
      }
    }
    // ハンデのライフ追加（協力戦はチームライフ制なので対象外）
    if (handicap.extraLife && !matchOpts.coop) {
      maxLife += handicap.extraLife;
      life += handicap.extraLife;
    }
    life = clamp(life, 1, maxLife);

    var initialBurst = clamp(firstNum(rule.effects.initial_burst_gauge, 0), 0, RULES.OVERDRIVE_FULL);
    if (hasRelic(relics, 'rel_burst_battery')) {
      initialBurst = clamp(initialBurst + 34, 0, RULES.OVERDRIVE_FULL);
    }

    var powerBonus = 0;
    if (Number.isFinite(conf.powerBonus)) powerBonus = conf.powerBonus;
    else if (Number.isFinite(conf.enemyPowerBonus)) powerBonus = conf.enemyPowerBonus;
    else if (side === 'p2' && Number.isFinite(matchOpts.enemyPowerBonus)) powerBonus = matchOpts.enemyPowerBonus;

    var towerBoosts = isObject(conf.towerBoosts) ? clone(conf.towerBoosts) : {};
    var towerBoostsByCardId = isObject(conf.towerBoostsByCardId) ? clone(conf.towerBoostsByCardId) : {};
    if (Array.isArray(conf.deckEntries)) {
      conf.deckEntries.forEach(function (entry) {
        if (entry && entry.uid && Number.isFinite(entry.towerBoost) && entry.towerBoost !== 0 && !has(towerBoosts, entry.uid)) {
          towerBoosts[entry.uid] = entry.towerBoost;
        }
      });
    }

    var deck = buildOpeningDeck(deckIds, side, rng, conf.deckEntries, handicap.guaranteeOpeningBoss);

    return {
      side: side,
      name: conf.name || defaults.name,
      style: styleId,
      isCpu: !!defaults.isCpu,
      life: life,
      maxLife: maxLife,
      energy: 0,
      baseEnergy: 0,
      bonusEnergy: 0,
      cheerEnergy: 0,
      nextTurnEnergy: 0,
      nextTurnEnergyPenalty: 0,
      nextHandSize: RULES.HAND_SIZE,
      startEnergy: style.initial_energy,
      energyCap: firstNum(style.max_energy, RULES.ENERGY_MAX),
      burst: initialBurst,
      burstRate: firstNum(style.burst_charge_multiplier, 1),
      deck: deck,
      hand: [],
      limbo: [],
      discard: [],
      initialDeckSize: deck.length,
      charges: [],
      lastPlayed: null,
      ownedFusionIds: normalizeFusionIds(conf.ownedFusionIds || defaults.ownedFusionIds),
      fusionsUsed: 0,
      recommend: typeof conf.recommendGlow === 'boolean' ? conf.recommendGlow : !!style.recommend_glow_default,
      kiraMap: isObject(conf.kiraMap) ? clone(conf.kiraMap) : {},
      flatPvp: matchOpts.flatPvp === true,
      relics: relics,
      towerBoosts: towerBoosts,
      towerBoostsByCardId: towerBoostsByCardId,
      powerBonus: powerBonus,
      handicap: handicap,
      bossSlots: deckIds.filter(function (id) { return isBossCard(getCard(id)); }).length,
      winStreak: 0,
      damageDealt: 0,
      luckyDiceActive: false,
      aegisUsed: false,
      vampireUsed: false,
      phoenixUsed: conf.phoenixUsed === true,
      phoenixInBattle: matchOpts.tower ? (conf.phoenixInBattle === true) : true,
      commit: null
    };
  }

  /**
   * 山札から count 枚引く（手札上限 HAND_MAX）。
   * プレイ中カードは limbo にあるため、リシャッフル時に山札へ自己混入することは絶対に起きない。
   */
  function drawCards(player, count, rng, log) {
    var drawn = [];
    while (drawn.length < count && player.hand.length < RULES.HAND_MAX) {
      if (!player.deck.length) {
        if (!player.discard.length) break;
        player.deck = shuffle(rng, player.discard);
        player.discard = [];
        log(STEP.RESHUFFLE, player.side, 'やまふだを シャッフル！', { deckCount: player.deck.length });
      }
      var x = player.deck.shift();
      player.hand.push(x);
      drawn.push(x);
    }
    return drawn;
  }

  /** 直前に出したカードと同じ種族で、レアリティが上なら「ちょうしんか」。ボスは完全体なので進化しない。 */
  function canEvolve(player, card) {
    if (!player.lastPlayed || card.category === 'fusion' || isBossCard(card)) return false;
    var last = getCard(player.lastPlayed);
    return last.category !== 'fusion' && last.tribe === card.tribe && RARITY_RANK[card.rarity] > RARITY_RANK[last.rarity];
  }

  /** 直系進化（パーフェクトしんか！）：ちょうしんか成立かつ evolution.prev_id === lastPlayed。 */
  function isPerfectEvolution(player, card) {
    if (!canEvolve(player, card)) return false;
    return !!(card.evolution && card.evolution.prev_id && card.evolution.prev_id === player.lastPlayed);
  }

  function evolutionPowerFor(player) {
    return hasRelic(player && player.relics, 'rel_evo_crown') ? 400 : RULES.EVOLUTION_POWER;
  }

  function estimateSelfPower(player, card, uid, evolves, rule) {
    var relicSum = collectRelicPowerBonuses(card, player.relics, player.charges, player.luckyDiceActive)
      .reduce(function (s, b) { return s + b.delta; }, 0);
    return Math.max(0,
      card.power +
      kiraPowerBonus(card.id, player.kiraMap, player.flatPvp) +
      getTowerBoost(player, uid, card.id) +
      (player.powerBonus || 0) +
      player.handicap.powerBonus +
      rulePower(rule, card) +
      relicSum +
      (evolves ? evolutionPowerFor(player) : 0) +
      skillEffects(card).openPower
    );
  }

  function handOption(player, item, rule) {
    var card = getCard(item.cardId);
    var evolves = canEvolve(player, card);
    var perfectEvolves = isPerfectEvolution(player, card);
    var cost = evolves ? Math.max(1, card.cost - RULES.EVOLUTION_DISCOUNT) : card.cost;
    if (isBossCard(card) && player.handicap.bossCostDiscount) {
      cost = Math.max(1, cost - player.handicap.bossCostDiscount);
    }
    return {
      uid: item.uid,
      cardId: card.id,
      baseCost: card.cost,
      cost: cost,
      evolves: evolves,
      perfectEvolves: perfectEvolves,
      evolvesFrom: evolves ? player.lastPlayed : null,
      playable: cost <= player.energy,
      towerBoost: getTowerBoost(player, item.uid, card.id),
      isBoss: isBossCard(card),
      kiraBonus: kiraPowerBonus(card.id, player.kiraMap, player.flatPvp),
      estimatedPower: estimateSelfPower(player, card, item.uid, evolves, rule)
    };
  }

  /**
   * 今できるクロス合体をすべて列挙する。
   * route: 'charge'（ルートA 点灯マーク＋手札1枚） / 'hand'（ルートB 手札2枚） / 'easy'（特別ルール 手札1枚）
   */
  function fusionOptions(player, rule) {
    if (player.fusionsUsed >= fusionLimitFor(player)) return [];
    var out = [];
    player.ownedFusionIds.forEach(function (fid) {
      var f = getCard(fid);
      var cost = fusionCost(f, rule, player.relics);
      if (player.energy < cost) return;
      var tribes = f.fusion_recipe.required_tribes;
      var inHand = tribes.map(function (t) {
        return player.hand.filter(function (x) { return getCard(x.cardId).tribe === t; });
      });
      var add = function (route, items, usedCharge) {
        out.push({
          fusionId: fid,
          name: f.name,
          route: route,
          cost: cost,
          materialUids: items.map(function (x) { return x.uid; }),
          materialCardIds: items.map(function (x) { return x.cardId; }),
          usedCharge: usedCharge,
          materialPower: items.reduce(function (s, x) { return s + getCard(x.cardId).power; }, 0),
          estimatedPower: estimateSelfPower(player, f, null, false, rule)
        });
      };
      tribes.forEach(function (t, i) {
        var partner = tribes[1 - i];
        if (player.charges.indexOf(partner) >= 0) inHand[i].forEach(function (x) { add('charge', [x], partner); });
      });
      if (rule.effects.easy_fusion_mode) {
        inHand[0].concat(inHand[1]).forEach(function (x) { add('easy', [x], null); });
      }
      inHand[0].forEach(function (a) { inHand[1].forEach(function (b) { add('hand', [a, b], null); }); });
    });
    return out;
  }

  /** 指定に合う合体のうち、弱い素材で済むもの（ルートA→かんたん→ルートBの順）を選ぶ。 */
  function chooseFusion(options, action) {
    var priority = { charge: 0, easy: 1, hand: 2 };
    return options.filter(function (o) {
      return o.fusionId === action.fusionId &&
        (!action.route || o.route === action.route) &&
        (!action.uid || o.materialUids.indexOf(action.uid) >= 0);
    }).sort(function (a, b) {
      return priority[a.route] - priority[b.route] || a.materialPower - b.materialPower;
    })[0] || null;
  }

  /** 「おすすめ」発光。reasons は 'strongest' / 'evolution' / 'fusion'。 */
  function recommendation(player, rule) {
    var hand = player.hand.map(function (x) { return handOption(player, x, rule); });
    var glow = {};
    var mark = function (uid, reason) {
      if (!glow[uid]) glow[uid] = [];
      if (glow[uid].indexOf(reason) < 0) glow[uid].push(reason);
    };
    var playable = hand.filter(function (o) { return o.playable; });
    var best = playable.slice().sort(function (a, b) {
      return b.estimatedPower - a.estimatedPower || a.cost - b.cost;
    })[0] || null;
    if (best) mark(best.uid, 'strongest');
    playable.forEach(function (o) { if (o.evolves) mark(o.uid, 'evolution'); });
    var fusions = fusionOptions(player, rule);
    fusions.forEach(function (o) { o.materialUids.forEach(function (uid) { mark(uid, 'fusion'); }); });
    return {
      enabled: player.recommend,
      bestUid: player.recommend && best ? best.uid : null,
      glow: player.recommend ? glow : {},
      fusionButton: player.recommend && fusions.length > 0,
      burstButton: player.recommend && player.burst >= RULES.BURST_FULL,
      overdriveButton: player.recommend && player.burst >= RULES.OVERDRIVE_FULL
    };
  }

  /** ターンはじめの処理：玉の回復（＋レリック＋ジャミング反映） → 補充 → おうえん玉。 */
  function chargePlayer(player, turn, rule, rng, log) {
    var fixed = rule.effects.fixed_energy_per_turn;
    player.baseEnergy = firstNum(fixed, Math.min(player.energyCap, player.startEnergy + turn - 1));
    var extraTurnEnergy = player.nextTurnEnergy;

    // レリック: パワーけっしょう（1ターン目初期玉+1）
    if (turn === 1 && hasRelic(player.relics, 'rel_energy_crystal')) {
      extraTurnEnergy += 1;
      log(STEP.RELIC, player.side, 'パワーけっしょう！ パワーたま +1！', { relicId: 'rel_energy_crystal', energyBonus: 1 });
    }
    // レリック: ときのすなどけい（3の倍数ターンに玉+1＆1枚追加ドロー）
    var hourglassDraw = 0;
    if (turn > 0 && turn % 3 === 0 && hasRelic(player.relics, 'rel_time_hourglass')) {
      extraTurnEnergy += 1;
      hourglassDraw = 1;
      log(STEP.RELIC, player.side, 'ときのすなどけい！ ドロー+1＆パワーたま+1！', { relicId: 'rel_time_hourglass', energyBonus: 1, drawBonus: 1 });
    }

    // レリック: ラッキーダイス（偶数ターンに50%で+150）
    player.luckyDiceActive = false;
    if (turn > 0 && turn % 2 === 0 && hasRelic(player.relics, 'rel_lucky_dice')) {
      if (rng() < 0.5) {
        player.luckyDiceActive = true;
        log(STEP.RELIC, player.side, 'ラッキーダイス大当たり！ このターン パワー+150！', { relicId: 'rel_lucky_dice', active: true });
      }
    }

    player.bonusEnergy = Math.max(0, Math.min(extraTurnEnergy, RULES.ENERGY_MAX_WITH_BONUS - player.baseEnergy));
    player.cheerEnergy = 0;
    var rawEnergy = player.baseEnergy + player.bonusEnergy;
    if (player.nextTurnEnergyPenalty < 0) {
      rawEnergy = Math.max(1, rawEnergy + player.nextTurnEnergyPenalty);
      player.nextTurnEnergyPenalty = 0;
    }
    player.energy = rawEnergy;
    player.nextTurnEnergy = 0;
    log(STEP.ENERGY, player.side, 'パワーたま ' + player.energy + 'こ！', { energy: player.energy, bonus: player.bonusEnergy });

    var targetHand = Math.min(RULES.HAND_MAX, player.nextHandSize + hourglassDraw);
    var drawn = drawCards(player, Math.max(0, targetHand - player.hand.length), rng, log);
    player.nextHandSize = RULES.HAND_SIZE;
    if (drawn.length) log(STEP.DRAW, player.side, 'カードを ' + drawn.length + 'まい ひいた！', { count: drawn.length });

    if (player.hand.length > 0) {
      var minCost = Math.min.apply(null, player.hand.map(function (x) { return handOption(player, x, rule).cost; }));
      while (player.energy < minCost) {
        player.energy += 1;
        player.cheerEnergy += 1;
        log(STEP.CHEER, player.side, 'おうえんたま +1！', { energy: player.energy });
      }
    }
  }

  /** 操作を検査して「予約」を作る。不正なら { ok:false }。 */
  function planAction(player, action, rule) {
    if (!isObject(action)) return fail('BAD_ACTION', 'カードを えらんでね');
    var burst = action.burst === true;
    if (burst && player.burst < RULES.BURST_FULL) return fail('BURST_NOT_READY', 'バーストゲージが まだ たりないよ');
    // ゲージが200まで溜まっていれば、同じボタンで自動的にオーバードライブになる
    var overdrive = burst && player.burst >= RULES.OVERDRIVE_FULL;
    if (action.fusionId) {
      var f = data().card[action.fusionId];
      if (!f || f.category !== 'fusion') return fail('UNKNOWN_FUSION', 'その がったいは ないよ');
      if (player.ownedFusionIds.indexOf(f.id) < 0) return fail('FUSION_NOT_OWNED', 'まだ もっていない がったいカードだよ');
      var limit = fusionLimitFor(player);
      if (player.fusionsUsed >= limit) return fail('FUSION_LIMIT', 'がったいは 1しあい ' + limit + 'かい まで！');
      if (player.energy < fusionCost(f, rule, player.relics)) return fail('NOT_ENOUGH_ENERGY', 'パワーたまが たりないよ');
      var o = chooseFusion(fusionOptions(player, rule), action);
      if (!o) return fail('FUSION_MATERIAL', 'がったいの なかまが そろっていないよ');
      return {
        ok: true,
        plan: {
          cardId: f.id, uids: o.materialUids, cost: o.cost, burst: burst, overdrive: overdrive,
          evolved: false, perfectEvolved: false, evolvedFrom: null,
          fusion: { route: o.route, materialCardIds: o.materialCardIds, usedCharge: o.usedCharge }
        }
      };
    }
    var item = player.hand.filter(function (x) { return x.uid === action.uid; })[0];
    if (!item) return fail('NOT_IN_HAND', 'その カードは てふだに ないよ');
    var opt = handOption(player, item, rule);
    if (!opt.playable) return fail('NOT_ENOUGH_ENERGY', 'パワーたまが たりないよ');
    return {
      ok: true,
      plan: {
        cardId: opt.cardId, uids: [opt.uid], cost: opt.cost, burst: burst, overdrive: overdrive,
        evolved: opt.evolves, perfectEvolved: opt.perfectEvolves, evolvedFrom: opt.evolvesFrom, fusion: null
      }
    };
  }

  /**
   * 予約の実行：玉を払い、手札から limbo ゾーンへ移動し、合体とバーストの消費を行う。
   * プレイ中カードは limbo に隔離されるため、解決中のドロー/リシャッフルで山札に混入しない。
   */
  function payPlan(player, plan, log) {
    var card = getCard(plan.cardId);
    log(STEP.REVEAL, player.side, card.name + '！', {
      cardId: card.id, element: card.element, tribe: card.tribe, rarity: card.rarity,
      skillId: skillEffects(card).id, fusion: !!plan.fusion, evolved: plan.evolved,
      perfectEvolved: !!plan.perfectEvolved, burst: plan.burst, overdrive: !!plan.overdrive
    });
    player.energy -= plan.cost;
    log(STEP.COST, player.side, 'パワーたまを ' + plan.cost + 'こ つかった！', { cost: plan.cost, energy: player.energy });
    var used = player.hand.filter(function (x) { return plan.uids.indexOf(x.uid) >= 0; });
    player.hand = player.hand.filter(function (x) { return plan.uids.indexOf(x.uid) < 0; });
    player.limbo = player.limbo.concat(used);
    if (plan.fusion) {
      player.fusionsUsed += 1;
      if (plan.fusion.usedCharge) {
        player.charges = player.charges.filter(function (t) { return t !== plan.fusion.usedCharge; });
      }
      log(STEP.FUSION, player.side, 'クロスごうたい！！', {
        cardId: card.id, route: plan.fusion.route, materialCardIds: plan.fusion.materialCardIds,
        usedCharge: plan.fusion.usedCharge, fusionsUsed: player.fusionsUsed
      });
    }
    if (plan.burst) player.burst = 0;
    // ゲージ消費の後に加算するので、バーストと同時に召喚しても +20 は残る
    if (isBossCard(card)) {
      log(STEP.BOSS_DESCENT, player.side, 'ボスこうりん！！ ' + card.name + '！', {
        cardId: card.id, bossId: card.source_boss_id || null, bossCry: card.boss_cry || '',
        kiraLevel: getKiraLevel(card.id, player.kiraMap), element: card.element
      });
      addGaugeFixed(player, RULES.BOSS_DESCENT_BURST, 'boss_descent', log);
      if (hasRelic(player.relics, 'rel_boss_crown')) {
        addGaugeFixed(player, 20, 'rel_boss_crown', log, null, 'ボスのおうかん！ ゲージ アップ！');
      }
    }
    return used;
  }

  function gaugeText(player, normalText) {
    if (player.burst >= RULES.OVERDRIVE_FULL) return 'オーバードライブ まんタン！！';
    return player.burst >= RULES.BURST_FULL ? 'バースト まんタン！！' : normalText;
  }

  /** オーバードライブ・コア：ゲージのたまりかた +30%（整数に丸める）。 */
  function coreGaugeGain(player, amount) {
    return hasRelic(player.relics, 'rel_overdrive_core') ? Math.round(amount * 1.3) : amount;
  }

  function addGauge(player, base, reason, log) {
    var before = player.burst;
    player.burst = Math.min(RULES.OVERDRIVE_FULL, before + coreGaugeGain(player, base * player.burstRate));
    if (player.burst === before) return;
    log(STEP.GAUGE, player.side, gaugeText(player, 'バーストゲージ アップ！'), {
      reason: reason, before: before, after: player.burst,
      ready: player.burst >= RULES.BURST_FULL, overdriveReady: player.burst >= RULES.OVERDRIVE_FULL
    });
  }

  /** スキル・直系進化・ボス召喚などの固定値ゲージ加算（スタイル倍率なし・上限200）。 */
  function addGaugeFixed(player, amount, reason, log, stepType, customText) {
    if (!amount || amount <= 0) return 0;
    var gain = coreGaugeGain(player, amount);
    var before = player.burst;
    player.burst = Math.min(RULES.OVERDRIVE_FULL, before + gain);
    var gained = player.burst - before;
    if (gained <= 0 && !stepType) return 0;
    log(stepType || STEP.GAUGE, player.side,
      customText || gaugeText(player, 'バーストゲージ +' + gain + '！'),
      {
        reason: reason, amount: gain, before: before, after: player.burst,
        ready: player.burst >= RULES.BURST_FULL, overdriveReady: player.burst >= RULES.OVERDRIVE_FULL
      }
    );
    return gained;
  }

  /**
   * 決定論 FIFO キュー経由で post_open 効果（つぎの玉・ドロー・バーストチャージ）を実行する。
   * カードは limbo にあるためリシャッフル時の自己混入ゼロ。
   */
  function runPostOpenOps(opQueue, players, plans, rng, log) {
    SIDES.forEach(function (s) {
      var card = getCard(plans[s].cardId);
      var ops = compileSkillOps(card);
      ops.forEach(function (op) {
        if (op.phase === 'post_open') {
          opQueue.enqueue({ side: s, card: card, op: op });
        }
      });
    });

    opQueue.drain(function (entry) {
      var player = players[entry.side];
      var op = entry.op;
      if (op.op === 'add_next_energy' && op.amount) {
        player.nextTurnEnergy += op.amount;
        log(STEP.ENERGY, player.side, 'つぎの ターン パワーたま +' + op.amount + '！', { nextTurnEnergy: player.nextTurnEnergy });
      } else if (op.op === 'draw_cards' && op.amount) {
        var drawn = drawCards(player, op.amount, rng, log);
        player.nextHandSize = Math.min(RULES.HAND_MAX, Math.max(player.nextHandSize, RULES.HAND_SIZE + op.amount));
        log(STEP.DRAW, player.side, 'カードを ' + drawn.length + 'まい ひいた！', { count: drawn.length });
        if (Array.isArray(op.onTriggerOps)) {
          op.onTriggerOps.forEach(function (nextOp) {
            opQueue.enqueue({ side: entry.side, card: entry.card, op: nextOp });
          });
        }
      } else if (op.op === 'add_burst' && op.amount) {
        addGaugeFixed(player, op.amount, 'skill_burst_charge', log);
      }
    }, log);
  }

  /**
   * 決定論 FIFO キュー経由で勝利時効果（次玉・ゲージ・ドロー・相手の玉ジャミング）を実行する。
   * heal_life はライフ反映フェーズで一括処理する。
   * jamEnemy(op) は「相手の次ターンを弱める」処理で、対戦（敗者の玉）と協力（ボスの必要パワー）で差し替える。
   */
  function runWinExtraOps(opQueue, winnerPlayer, winnerCard, rng, jamEnemy, log) {
    var winOps = ['add_next_energy', 'add_burst', 'win_draw_cards', 'drain_enemy_next_energy'];
    var ops = compileSkillOps(winnerCard);
    ops.forEach(function (op) {
      if (op.phase === 'on_win' && winOps.indexOf(op.op) >= 0) {
        opQueue.enqueue({ side: winnerPlayer.side, card: winnerCard, op: op });
      }
    });
    opQueue.drain(function (entry) {
      var player = winnerPlayer;
      var op = entry.op;
      if (op.op === 'add_next_energy' && op.amount) {
        player.nextTurnEnergy += op.amount;
        log(STEP.ENERGY, player.side, 'しょうりボーナス！ つぎの ターン パワーたま +' + op.amount + '！', { nextTurnEnergy: player.nextTurnEnergy });
      } else if (op.op === 'add_burst' && op.amount) {
        addGaugeFixed(player, op.amount, 'skill_win_burst', log);
      } else if (op.op === 'win_draw_cards' && op.amount > 0) {
        var drawn = drawCards(player, op.amount, rng, log);
        player.nextHandSize = Math.min(RULES.HAND_MAX, Math.max(player.nextHandSize, RULES.HAND_SIZE + op.amount));
        log(STEP.DRAW, player.side, 'しょうりボーナス！ カードを ' + drawn.length + 'まい ひいた！', {
          count: drawn.length, reason: 'win_draw_cards', skillId: op.skillId || null
        });
      } else if (op.op === 'drain_enemy_next_energy' && op.amount < 0) {
        jamEnemy(op);
      }
    }, log);
  }

  /** 使ったカードを limbo から discard へ移し、種族マークを点灯する。 */
  function finishPlay(player, plan, log) {
    var card = getCard(plan.cardId);
    if (player.limbo.length > 0) {
      player.discard = player.discard.concat(player.limbo);
      player.limbo = [];
    }
    player.lastPlayed = card.id;
    player.commit = null;
    if (card.category === 'fusion') return;
    var isNew = player.charges.indexOf(card.tribe) < 0;
    player.charges = player.charges.filter(function (t) { return t !== card.tribe; }).concat(card.tribe);
    log(STEP.CHARGE, player.side, 'クロス・チャージ！', { tribe: card.tribe, isNew: isNew, charges: player.charges.slice() });
  }

  function publicPlayer(player) {
    var fLimit = fusionLimitFor(player);
    return {
      side: player.side, name: player.name, style: player.style, isCpu: player.isCpu,
      life: player.life, maxLife: player.maxLife,
      energy: player.energy, baseEnergy: player.baseEnergy, bonusEnergy: player.bonusEnergy,
      cheerEnergy: player.cheerEnergy, nextTurnEnergy: player.nextTurnEnergy,
      burstGauge: player.burst,
      burstSegments: player.burst >= RULES.BURST_FULL ? 3 : Math.floor(player.burst / RULES.BURST_SEGMENT),
      burstReady: player.burst >= RULES.BURST_FULL,
      burstMax: RULES.OVERDRIVE_FULL, overdriveReady: player.burst >= RULES.OVERDRIVE_FULL,
      nextTurnEnergyPenalty: player.nextTurnEnergyPenalty,
      bossSlots: player.bossSlots, winStreak: player.winStreak, damageDealt: player.damageDealt,
      handicap: Object.assign({}, player.handicap),
      charges: player.charges.slice(), lastPlayed: player.lastPlayed,
      ownedFusionIds: player.ownedFusionIds.slice(),
      fusionsUsed: player.fusionsUsed, fusionsLeft: Math.max(0, fLimit - player.fusionsUsed),
      relics: player.relics.slice(),
      handCount: player.hand.length, deckCount: player.deck.length, limboCount: player.limbo.length,
      discard: player.discard.map(function (x) { return x.cardId; }),
      committed: !!player.commit
    };
  }

  function privatePlayer(player, rule) {
    var v = publicPlayer(player);
    v.hand = player.hand.map(function (x) {
      var o = handOption(player, x, rule);
      o.isCommitted = !!player.commit && player.commit.uids.indexOf(x.uid) >= 0;
      return o;
    });
    v.fusionOptions = fusionOptions(player, rule);
    v.recommendation = recommendation(player, rule);
    v.commit = player.commit;
    return clone(v);
  }

  // ------------------------------------------------------------------
  // 8. ログ・パワー計算シート
  // ------------------------------------------------------------------
  function createLog(powers) {
    var steps = [];
    var log = function (type, side, text, extra) {
      var step = { seq: steps.length + 1, type: type, side: side || null, text: text };
      if (powers) step.power = { p1: powers.p1, p2: powers.p2 };
      Object.keys(extra || {}).forEach(function (k) { step[k] = extra[k]; });
      steps.push(step);
    };
    log.steps = steps;
    return log;
  }

  function emptyBreakdown() {
    return {
      base: 0, kira: 0, towerBoost: 0, enemyBonus: 0, rule: 0, relic: 0,
      evolution: 0, burst: 0, element: 0, skill: 0, drain: 0, counter: 0, gimmick: 0,
      handicap: 0, giantKilling: 0, bossMirror: 0, final: 0
    };
  }

  /**
   * パワー計算の道具一式。add() が「内訳・合計・ログ」を必ず同時に更新する。
   */
  function createPowerSheet() {
    var totals = { p1: 0, p2: 0 };
    var parts = { p1: emptyBreakdown(), p2: emptyBreakdown() };
    var log = createLog(totals);
    return {
      totals: totals,
      parts: parts,
      log: log,
      add: function (side, part, delta, type, text, extra) {
        totals[side] += delta;
        parts[side][part] += delta;
        parts[side].final = totals[side];
        log(type, side, text, Object.assign({ delta: delta }, extra || {}));
      }
    };
  }

  /** 計算順 1〜5（基礎＋キラ＋タワー強化＋敵補正 → 特別ルール → レリック → ちょうしんか → バースト）。 */
  function addSelfPower(sheet, plays, rule) {
    // 1. 基礎パワー＋キラLv＋タワー強化＋敵パワー補正
    SIDES.forEach(function (s) {
      var pl = plays[s];
      sheet.add(s, 'base', pl.card.power, STEP.BASE, 'パワー ' + pl.card.power, { cardId: pl.card.id });
      var kBonus = pl.kiraBonus || 0;
      if (kBonus) {
        sheet.add(s, 'kira', kBonus, STEP.KIRA, 'キラLv' + (pl.kiraLevel || 2) + ' +' + kBonus + '！', {
          kiraLevel: pl.kiraLevel || 2, cardId: pl.card.id
        });
      }
      var tBoost = pl.towerBoost || 0;
      if (tBoost) {
        sheet.add(s, 'towerBoost', tBoost, STEP.TOWER_BOOST, 'タワーきょうか +' + tBoost + '！', { cardId: pl.card.id });
      }
      var eBonus = pl.powerBonus || 0;
      if (eBonus) {
        var clampedBonus = Math.max(-sheet.totals[s], eBonus);
        if (clampedBonus) {
          sheet.add(s, 'enemyBonus', clampedBonus, STEP.ENEMY_BONUS,
            'タワーほせい ' + (clampedBonus > 0 ? '+' : '') + clampedBonus, { rawBonus: eBonus });
        }
      }
      var hBonus = pl.handicapPower || 0;
      if (hBonus) {
        sheet.add(s, 'handicap', hBonus, STEP.ENEMY_BONUS, 'おたすけパワー +' + hBonus + '！', { rawBonus: hBonus, handicap: true });
      }
    });

    // 2. 特別ルール
    SIDES.forEach(function (s) {
      var b = rulePower(rule, plays[s].card);
      if (b) sheet.add(s, 'rule', b, STEP.RULE, 'とくべつルール +' + b + '！', { ruleId: rule.id, element: plays[s].card.element });
    });

    // 3. タワーレリック常駐加算
    SIDES.forEach(function (s) {
      var pl = plays[s];
      var bonuses = collectRelicPowerBonuses(pl.card, pl.relics, pl.charges, pl.luckyDiceActive);
      bonuses.forEach(function (rb) {
        sheet.add(s, 'relic', rb.delta, STEP.RELIC, rb.text, { relicId: rb.relicId });
      });
    });

    // 4. ちょうしんか（rel_evo_crown 保有時は +400）
    SIDES.forEach(function (s) {
      var pl = plays[s];
      if (pl.evolved) {
        var evoPow = hasRelic(pl.relics, 'rel_evo_crown') ? 400 : RULES.EVOLUTION_POWER;
        sheet.add(s, 'evolution', evoPow, STEP.EVOLUTION,
          (pl.perfectEvolved ? 'パーフェクトしんか！！ +' : 'ちょうしんか！！ +') + evoPow,
          { from: pl.evolvedFrom || null, to: pl.card.id, perfect: !!pl.perfectEvolved }
        );
      }
    });

    // 5. バースト覚醒（100%）またはオーバードライブ（200%）
    SIDES.forEach(function (s) {
      if (plays[s].overdrive) {
        var odPower = overdrivePowerFor(plays[s].relics);
        sheet.add(s, 'burst', odPower, STEP.OVERDRIVE, 'オーバードライブ！！ +' + odPower, { pierceBarrier: true });
      } else if (plays[s].burst) sheet.add(s, 'burst', RULES.BURST_POWER, STEP.BURST, 'バーストかくせい！！ +' + RULES.BURST_POWER);
    });
  }

  /**
   * 決定論 FIFO キューを使って pre_element → open フェーズのスキル Op を実行する。
   * 対戦・協力で共通利用する。
   */
  function resolveOpenOps(opQueue, sheet, plays, fx, flags, modeInfo) {
    var log = sheet.log;
    var totals = sheet.totals;
    var loggedSkill = { p1: false, p2: false };
    var pendingDrains = [];

    // 8. open フェーズの非デバフ Op を p1 → p2 順でエンキュー
    SIDES.forEach(function (s) {
      var card = plays[s].card;
      var ops = fx[s].ops;
      ops.forEach(function (op) {
        if (op.phase === 'open' && op.op !== 'debuff_enemy_power') {
          opQueue.enqueue({ side: s, card: card, op: op });
        } else if (op.phase === 'open' && op.op === 'debuff_enemy_power') {
          pendingDrains.push({ side: s, card: card, op: op });
        }
      });
      // パワー加算を伴わない既存オープン系スキル（energy_boost / pierce / burst_charge 等）の演出ログ
      var hasOpenPowerOp = ops.some(function (o) {
        return o.phase === 'open' && (o.op === 'add_power' || o.op === 'conditional_power' || o.op === 'debuff_enemy_power');
      });
      if (!hasOpenPowerOp && fx[s].hasOpenSkillLog) {
        opQueue.enqueue({
          side: s,
          card: card,
          op: { op: 'announce_skill', phase: 'open', skillId: fx[s].id, label: fx[s].name }
        });
      }
    });

    opQueue.drain(function (entry) {
      var s = entry.side;
      var pl = plays[s];
      var op = entry.op;
      var f = fx[s];

      if (op.op === 'add_power') {
        loggedSkill[s] = true;
        sheet.add(s, op.part || 'skill', op.delta, op.stepType || STEP.SKILL,
          (op.label || f.name) + ' +' + op.delta + '！',
          { skillId: op.skillId || f.id, nextEnergy: f.nextEnergy, draw: f.draw, pierce: f.pierce }
        );
        if (Array.isArray(op.onTriggerOps)) {
          op.onTriggerOps.forEach(function (nextOp) {
            opQueue.enqueue({ side: s, card: entry.card, op: nextOp });
          });
        }
      } else if (op.op === 'conditional_power') {
        if (op.condition === 'tribe_bond') {
          var allies = countTribeBondAllies(pl.card, pl.charges, pl.discard);
          if (modeInfo.kind === 'coop' && op.params && op.params.count_partner) allies += 1;
          var minCount = num(op.params && op.params.min_count, 1);
          var bonus = num(op.params && op.params.bond_bonus, 250);
          if (allies >= minCount && bonus) {
            loggedSkill[s] = true;
            flags[s].tribeBond = true;
            sheet.add(s, 'skill', bonus, STEP.SKILL, (op.label || 'なかまパワー') + ' +' + bonus + '！', {
              skillId: op.skillId || 'tribe_bond', allies: allies
            });
          }
        } else if (op.condition === 'revenge') {
          var thr = num(op.params && op.params.life_threshold, RULES.PINCH_LIFE);
          var pinchBonus = num(op.params && op.params.pinch_bonus, 350);
          var isPinch = false;
          if (op.params && op.params.threshold_only) {
            // ギガ・ダークフレア用：ライフ差は見ず、決まったライフ以下のときだけ発動
            var checkLife = modeInfo.kind === 'coop' ? modeInfo.teamLife : pl.life;
            isPinch = Number.isFinite(checkLife) && checkLife <= thr;
          } else if (modeInfo.kind === 'coop') {
            if (Number.isFinite(modeInfo.teamLife)) {
              isPinch = modeInfo.teamLife <= thr ||
                (Number.isFinite(modeInfo.teamMaxLife) && Number.isFinite(modeInfo.bossHp) && Number.isFinite(modeInfo.bossMaxHp) &&
                  modeInfo.teamMaxLife > 0 && modeInfo.bossMaxHp > 0 &&
                  (modeInfo.teamLife / modeInfo.teamMaxLife) < (modeInfo.bossHp / modeInfo.bossMaxHp));
            }
          } else {
            var myLife = pl.life;
            var foeLife = plays[other(s)].life;
            if (Number.isFinite(myLife)) {
              isPinch = myLife <= thr || (Number.isFinite(foeLife) && myLife < foeLife);
            }
          }
          if (isPinch && pinchBonus) {
            loggedSkill[s] = true;
            flags[s].revenge = true;
            sheet.add(s, 'skill', pinchBonus, STEP.SKILL, (op.label || 'ピンチパワー') + ' +' + pinchBonus + '！', {
              skillId: op.skillId || 'revenge_strike', life: pl.life
            });
          }
        }
      } else if (op.op === 'announce_skill') {
        if (!loggedSkill[s]) {
          loggedSkill[s] = true;
          sheet.add(s, 'skill', 0, STEP.SKILL, (op.label || f.name) + '！', {
            skillId: f.id, nextEnergy: f.nextEnergy, draw: f.draw, pierce: f.pierce, burstGain: f.burstGain
          });
        }
      }
    }, log);

    // debuff_enemy_power（power_drain）を p1 → p2 順で解決（同時基準で完全左右対称）
    if (pendingDrains.length > 0) {
      var snapshotTotals = { p1: totals.p1, p2: totals.p2 };
      pendingDrains.forEach(function (d) { opQueue.enqueue(d); });
      opQueue.drain(function (entry) {
        var s = entry.side;
        var op = entry.op;
        var minFloor = num(op.minFloor, RULES.POWER_FLOOR);
        var foeElement = modeInfo.kind === 'coop' ? modeInfo.bossElement : plays[other(s)].card.element;
        if (op.immune_element && op.immune_element === foeElement) {
          flags[s].drainImmune = true;
          log(STEP.POWER_DRAIN, s, (op.label || 'パワーダウン') + '！ でも あいてには きかなかった！', {
            skillId: op.skillId || 'power_drain', source: s, delta: 0, immune: true, immuneElement: foeElement
          });
        } else if (modeInfo.kind === 'coop') {
          var beforeReq = modeInfo.effectiveRequiredPower;
          modeInfo.effectiveRequiredPower = Math.max(minFloor, beforeReq + op.delta);
          var actualReqDelta = modeInfo.effectiveRequiredPower - beforeReq;
          flags[s].powerDrain = actualReqDelta !== 0;
          log(STEP.POWER_DRAIN, s, (op.label || 'パワーダウン') + '！ ボスの ひつようパワー ' + actualReqDelta + '！', {
            skillId: op.skillId || 'power_drain', powerDelta: actualReqDelta, before: beforeReq, after: modeInfo.effectiveRequiredPower
          });
        } else {
          var foe = other(s);
          var baseTarget = snapshotTotals[foe];
          var clampedDelta = baseTarget <= minFloor ? 0 : Math.max(minFloor - baseTarget, op.delta);
          if (clampedDelta < 0) {
            flags[s].powerDrain = true;
            sheet.add(foe, 'drain', clampedDelta, STEP.POWER_DRAIN,
              (op.label || 'パワーダウン') + '！ あいての パワー ' + clampedDelta + '！',
              { skillId: op.skillId || 'power_drain', source: s, floor: minFloor }
            );
          } else {
            log(STEP.POWER_DRAIN, s, (op.label || 'パワーダウン') + '！（これいじょう さがらない）', {
              skillId: op.skillId || 'power_drain', source: s, floor: minFloor
            });
          }
        }
      }, log);
    }
  }

  // ------------------------------------------------------------------
  // 9. 対戦の1ターン計算（純粋関数。本番の解決とCPUの読みが同じ式を使う）
  // ------------------------------------------------------------------
  /**
   * plays: { p1:{ card, evolved, perfectEvolved, evolvedFrom, burst, kiraBonus, kiraLevel, towerBoost, powerBonus, relics, charges, discard, life, luckyDiceActive }, p2:{...} }
   * 状態は変えず、勝敗・ダメージ・回復量・内訳・ログだけを返す。
   */
  function calcBattle(plays, rule, sheet, opQueue) {
    sheet = sheet || createPowerSheet();
    opQueue = opQueue || createOpQueue(RULES.MAX_OPS_PER_TURN);
    var log = sheet.log;
    var totals = sheet.totals;
    var flags = { p1: {}, p2: {} };
    var fx = { p1: skillEffects(plays.p1.card), p2: skillEffects(plays.p2.card) };

    // 1〜5. 基礎・キラ・タワー強化・敵補正 → 特別ルール → レリック → 進化 → バースト
    addSelfPower(sheet, plays, rule);

    // 6. pre_element（element_shift による相手有利無効化フラグ立て）
    var nullifyEnemyEl = { p1: false, p2: false };
    SIDES.forEach(function (s) {
      fx[s].ops.forEach(function (op) {
        if (op.phase === 'pre_element' && op.op === 'nullify_enemy_element') {
          opQueue.enqueue({ side: s, card: plays[s].card, op: op });
        }
      });
    });
    opQueue.drain(function (entry) {
      if (entry.op.op === 'nullify_enemy_element') {
        nullifyEnemyEl[entry.side] = true;
      }
    }, log);

    // ボス・クラッシュ（両者ボス）：属性ボーナス1.5倍＋勝者ダメージ+1
    var bossClash = isBossCard(plays.p1.card) && isBossCard(plays.p2.card);
    if (bossClash) {
      log(STEP.BOSS_CLASH, null, 'ボス・クラッシュ！！', {
        elementMultiplier: RULES.BOSS_CLASH_ELEMENT_RATE, extraDamage: RULES.BOSS_CLASH_DAMAGE,
        cardIds: { p1: plays.p1.card.id, p2: plays.p2.card.id }
      });
    }

    // 7. 属性相性（相手がバースト中または element_shift 中なら有利が付かない）
    SIDES.forEach(function (s) {
      var foe = other(s);
      var bonus = elementAdvantage(plays[s].card, plays[foe].card, rule, plays[s].relics);
      if (bossClash) bonus = Math.round(bonus * RULES.BOSS_CLASH_ELEMENT_RATE);
      flags[s].elementAdvantage = false;
      if (!bonus) return;
      var info = { element: plays[s].card.element, versus: plays[foe].card.element };
      if (plays[foe].burst) {
        flags[foe].elementNullified = true;
        log(STEP.ELEMENT_NULL, foe, (plays[foe].overdrive ? 'オーバードライブで' : 'バーストで') + ' ふりを けした！', info);
      } else if (nullifyEnemyEl[foe]) {
        flags[foe].elementNullified = true;
        flags[foe].elementShift = true;
        log(STEP.ELEMENT_NULL, foe, 'ぞくせいガードで ふりを けした！', Object.assign({ skillId: 'element_shift' }, info));
      } else {
        flags[s].elementAdvantage = true;
        sheet.add(s, 'element', bonus, STEP.ELEMENT, 'こうかばつぐん！ +' + bonus, info);
      }
    });

    // ジャイアント・キリング：ボスでない側がボスの弱点を突いた（属性ボーナスが消されていても +200 は残る）
    SIDES.forEach(function (s) {
      var foeCard = plays[other(s)].card;
      flags[s].giantKilling = isGiantKilling(plays[s].card, foeCard);
      if (!flags[s].giantKilling) return;
      sheet.add(s, 'giantKilling', RULES.GIANT_KILLING_POWER, STEP.GIANT_KILLING,
        'ジャイアント・キリング！ +' + RULES.GIANT_KILLING_POWER,
        { element: plays[s].card.element, versus: foeCard.element, targetCardId: foeCard.id });
    });

    // 8. open フェーズスキル（単一インタプリタ＋FIFOキュー）
    resolveOpenOps(opQueue, sheet, plays, fx, flags, { kind: 'versus' });

    // 9. counter フェーズ（両者の差は加算前の値で同時判定）
    var gap = { p1: totals.p2 - totals.p1, p2: totals.p1 - totals.p2 };
    SIDES.forEach(function (s) {
      flags[s].counter = false;
      fx[s].ops.forEach(function (op) {
        if (op.phase === 'counter' && op.op === 'conditional_power' && op.condition === 'counter') {
          opQueue.enqueue({ side: s, card: plays[s].card, op: op });
        }
      });
    });
    opQueue.drain(function (entry) {
      var s = entry.side;
      var op = entry.op;
      var thr = num(op.params && op.params.threshold_diff, RULES.COUNTER_THRESHOLD);
      var bonus = num(op.params && op.params.counter_bonus, RULES.COUNTER_POWER);
      if (gap[s] >= thr) {
        flags[s].counter = true;
        sheet.add(s, 'counter', bonus, STEP.COUNTER, 'ぎゃくてんカウンター！！ +' + bonus, { skillId: op.skillId || 'counter', gap: gap[s] });
      }
    }, log);

    // 10. 勝敗とダメージ
    var winner = totals.p1 === totals.p2 ? null : totals.p1 > totals.p2 ? 'p1' : 'p2';
    var damage = null;
    var heal = null;
    if (!winner) {
      log(STEP.DRAW_CLASH, null, 'ドロー・クラッシュ！');
    } else {
      var loser = other(winner);
      log(STEP.CLASH, winner, 'クラッシュ！', { loser: loser, diff: Math.abs(totals.p1 - totals.p2) });
      var parts = {
        base: 1, doubleStrike: extraDamageAgainst(fx[winner], plays[loser].card.element),
        burst: plays[winner].burst ? 1 : 0, bossClash: bossClash ? RULES.BOSS_CLASH_DAMAGE : 0
      };
      var raw = clamp(parts.base + parts.doubleStrike + parts.burst + parts.bossClash, 0, RULES.MAX_DAMAGE);
      // オーバードライブは「バリアやぶり」が無いカードでもバリアを貫通する
      var pierces = fx[winner].pierce || !!plays[winner].overdrive;
      var broken = fx[loser].barrier && pierces;
      var blocked = fx[loser].barrier && !pierces;
      var finalAmount = blocked ? 0 : raw;
      // かげぶんしん等の軽減は貫通されない
      var skillReduced = finalAmount - reducedDamage(fx[loser], finalAmount);
      if (skillReduced > 0) {
        finalAmount -= skillReduced;
        log(STEP.DAMAGE_REDUCE, loser, fx[loser].name + '！ ダメージ -' + skillReduced + '！', {
          skillId: fx[loser].id, reduced: skillReduced, amount: finalAmount
        });
      }
      var aegisReduced = false;
      // レリック: てっぺきのたて（各バトル最初の敗北ダメージを1軽減、最小0）
      if (!blocked && finalAmount > 0 && hasRelic(plays[loser].relics, 'rel_iron_aegis') && !plays[loser].aegisUsed) {
        finalAmount = Math.max(0, finalAmount - 1);
        aegisReduced = true;
        log(STEP.RELIC, loser, 'てっぺきのたて！ ダメージ -1！', { relicId: 'rel_iron_aegis', reduced: 1 });
      }
      damage = {
        target: loser, raw: raw, amount: finalAmount,
        blocked: blocked, barrierBroken: broken, aegisReduced: aegisReduced, skillReduced: skillReduced, breakdown: parts
      };
      if (broken) log(STEP.PIERCE, winner, 'バリアを こわした！', { skillId: fx[winner].id, overdrive: !!plays[winner].overdrive });
      if (blocked) log(STEP.BARRIER, loser, 'バリアで ふせいだ！', { skillId: 'barrier', prevented: raw });
      if (fx[winner].heal) heal = { side: winner, amount: fx[winner].heal };
    }

    SIDES.forEach(function (s) {
      flags[s].evolved = !!plays[s].evolved;
      flags[s].perfectEvolved = !!plays[s].perfectEvolved;
      flags[s].burst = !!plays[s].burst;
      flags[s].overdrive = !!plays[s].overdrive;
      flags[s].boss = isBossCard(plays[s].card);
      flags[s].bossClash = bossClash;
      flags[s].damageReduced = !!damage && damage.target === s && damage.skillReduced > 0;
      flags[s].fusion = plays[s].card.category === 'fusion';
      flags[s].elementNullified = !!flags[s].elementNullified;
      flags[s].barrier = !!damage && damage.target === s && damage.blocked;
      flags[s].barrierBreak = winner === s && !!damage && damage.barrierBroken;
      flags[s].doubleStrike = winner === s && !!damage && damage.breakdown.doubleStrike >= 1;
      flags[s].absorb = false;
    });
    return {
      winner: winner, isDraw: !winner, damage: damage, heal: heal, bossClash: bossClash,
      power: sheet.parts, flags: flags, steps: log.steps, opLimitReached: opQueue.halted()
    };
  }

  function describePlay(plan) {
    var c = getCard(plan.cardId);
    return {
      cardId: c.id, name: c.name, element: c.element, tribe: c.tribe, rarity: c.rarity, skillId: skillEffects(c).id,
      cost: plan.cost, burst: plan.burst, overdrive: !!plan.overdrive, isBoss: isBossCard(c),
      evolved: plan.evolved, perfectEvolved: !!plan.perfectEvolved,
      evolvedFrom: plan.evolvedFrom, isFusion: !!plan.fusion, fusion: clone(plan.fusion)
    };
  }

  function toPlay(plan, player) {
    var card = getCard(plan.cardId);
    var uid = plan.uids && plan.uids.length === 1 && !plan.fusion ? plan.uids[0] : null;
    return {
      card: card,
      evolved: plan.evolved,
      perfectEvolved: !!plan.perfectEvolved,
      evolvedFrom: plan.evolvedFrom,
      burst: plan.burst,
      overdrive: !!plan.overdrive,
      handicapPower: player.handicap.powerBonus,
      kiraBonus: kiraPowerBonus(card.id, player.kiraMap, player.flatPvp),
      kiraLevel: getKiraLevel(card.id, player.kiraMap),
      towerBoost: getTowerBoost(player, uid, card.id),
      powerBonus: player.powerBonus || 0,
      relics: player.relics.slice(),
      charges: player.charges.slice(),
      discard: player.discard.map(function (x) { return x.cardId; }),
      life: player.life,
      luckyDiceActive: !!player.luckyDiceActive,
      aegisUsed: !!player.aegisUsed
    };
  }

  // ------------------------------------------------------------------
  // 10. CPU（getView と同じ「見えている情報」だけで考える）
  // ------------------------------------------------------------------
  function cpuCandidates(me) {
    var list = me.hand.filter(function (o) { return o.playable; }).map(function (o) {
      return {
        action: { uid: o.uid, burst: false },
        card: getCard(o.cardId),
        evolved: o.evolves,
        perfectEvolved: !!o.perfectEvolves,
        towerBoost: o.towerBoost || 0,
        kiraBonus: o.isBoss ? o.kiraBonus || 0 : 0,
        power: o.estimatedPower,
        cost: o.cost,
        fusion: false
      };
    });
    var seen = {};
    me.fusionOptions.slice().sort(function (a, b) { return a.materialPower - b.materialPower; }).forEach(function (o) {
      var key = o.fusionId + o.route;
      if (seen[key]) return;
      seen[key] = true;
      list.push({
        action: { fusionId: o.fusionId, route: o.route, uid: o.materialUids[0], burst: false },
        card: getCard(o.fusionId),
        evolved: false,
        perfectEvolved: false,
        towerBoost: 0,
        power: o.estimatedPower,
        cost: o.cost,
        fusion: true
      });
    });
    return list;
  }

  /**
   * 相手が出してきそうなカードと重み（公開情報：玉・種族マーク・捨て札・ゲージから推定）。
   * 306枚環境でも高速動作するよう、通常カードが多いときは代表24枚へ決定論的にサンプリングする。
   */
  function predictFoe(foe, rule) {
    var probe = { lastPlayed: foe.lastPlayed };
    var list = [];
    var normals = data().normals;

    // 306枚環境向けの軽量化：相手エネルギー以下で出せる候補から属性・パワー帯代表を最大24枚に絞る
    var pool = normals;
    if (normals.length > 30) {
      var playablePool = normals.filter(function (c) {
        if (foe.discard.indexOf(c.id) >= 0) return false;
        var evolves = canEvolve(probe, c);
        return (evolves ? Math.max(1, c.cost - 1) : c.cost) <= foe.energy;
      });
      if (playablePool.length > 24) {
        var byEl = Object.create(null);
        playablePool.forEach(function (c) {
          if (!byEl[c.element]) byEl[c.element] = [];
          byEl[c.element].push(c);
        });
        pool = [];
        Object.keys(byEl).sort().forEach(function (el) {
          var arr = byEl[el].sort(function (a, b) { return b.power - a.power || a.id.localeCompare(b.id); });
          var step = Math.max(1, Math.floor(arr.length / 4));
          for (var i = 0; i < arr.length && i < step * 4; i += step) {
            pool.push(arr[i]);
          }
        });
        pool = pool.slice(0, 24);
      } else {
        pool = playablePool;
      }
    }

    pool.forEach(function (c) {
      if (foe.discard.indexOf(c.id) >= 0) return;
      var evolves = canEvolve(probe, c);
      if ((evolves ? Math.max(1, c.cost - 1) : c.cost) > foe.energy) return;
      list.push({
        card: c, evolved: evolves, burst: false,
        relics: foe.relics || [], charges: foe.charges || [], discard: foe.discard || [], life: foe.life,
        weight: Math.pow(c.power / 1000, 2) * (evolves ? 3 : 1)
      });
    });

    if (foe.fusionsLeft > 0) {
      var fusionIds = foe.ownedFusionIds || [];
      var maxFusions = fusionIds.length > 6 ? 6 : fusionIds.length;
      for (var fi = 0; fi < maxFusions; fi++) {
        var f = getCard(fusionIds[fi]);
        if (foe.energy < fusionCost(f, rule, foe.relics)) continue;
        var lit = f.fusion_recipe.required_tribes.some(function (t) { return foe.charges.indexOf(t) >= 0; });
        list.push({
          card: f, evolved: false, burst: false,
          relics: foe.relics || [], charges: foe.charges || [], discard: foe.discard || [], life: foe.life,
          weight: lit ? 6 : 1.5
        });
      }
    }
    // ボス枠（デッキのボス枚数は公開情報）：まだ捨て札に見えていないぶんだけ警戒する
    var usedBosses = foe.discard.filter(function (id) { return isBossCard(data().card[id]); }).length;
    var bossesLeft = Math.max(0, (foe.bossSlots || 0) - usedBosses);
    if (bossesLeft > 0) {
      var discount = (foe.handicap && foe.handicap.bossCostDiscount) || 0;
      var bosses = data().bossCards.filter(function (c) {
        return foe.discard.indexOf(c.id) < 0 && Math.max(1, c.cost - discount) <= foe.energy;
      });
      bosses.forEach(function (c) {
        list.push({
          card: c, evolved: false, burst: false,
          relics: foe.relics || [], charges: foe.charges || [], discard: foe.discard || [], life: foe.life,
          weight: 6 * bossesLeft / bosses.length
        });
      });
    }
    if (!list.length) {
      list = normals.slice(0, 12).map(function (c) {
        return { card: c, evolved: false, burst: false, relics: foe.relics || [], charges: foe.charges || [], discard: foe.discard || [], life: foe.life, weight: 1 };
      });
    }
    var foeAid = (foe.handicap && foe.handicap.powerBonus) || 0;
    if (foeAid) list.forEach(function (x) { x.handicapPower = foeAid; });
    if (foe.burstReady) {
      list = list.concat(list.map(function (x) {
        return Object.assign({}, x, { burst: true, overdrive: !!foe.overdriveReady, weight: x.weight * 1.5 });
      }));
    }
    return list;
  }

  function expectedValue(cand, burst, view, predicted) {
    var me = view.me, foe = view.opponent;
    var sum = 0, total = 0;
    var mine = {
      card: cand.card, evolved: cand.evolved, burst: burst, overdrive: burst && !!me.overdriveReady,
      towerBoost: cand.towerBoost || 0,
      kiraBonus: cand.kiraBonus || 0,
      handicapPower: (me.handicap && me.handicap.powerBonus) || 0,
      relics: me.relics || [], charges: me.charges || [], discard: me.discard || [], life: me.life
    };
    predicted.forEach(function (p) {
      var r = calcBattle({ p1: mine, p2: p }, view.rule);
      var v = 0;
      if (r.winner === 'p1') {
        v += r.damage.amount >= foe.life ? 10 : r.damage.amount;
        if (r.heal && me.life < me.maxLife) v += 0.7;
      } else if (r.winner === 'p2') {
        v -= r.damage.amount >= me.life ? 10 : r.damage.amount;
      }
      sum += v * p.weight;
      total += p.weight;
    });
    return sum / total;
  }

  /** ボススキルのうち「パワーの数字に出ない強さ」をパワー換算した目安（ふつうCPU用）。通常カードは0。 */
  function bossSkillValue(card) {
    if (!isBossCard(card)) return 0;
    var fx = skillEffects(card);
    return -fx.drain * 0.6 + fx.extraDamage * 100 + (fx.barrier ? 120 : 0) + (fx.pierce ? 60 : 0) +
      fx.heal * 100 + fx.nextEnergy * 40 - fx.enemyNextEnergy * 60;
  }

  /** つよいCPUは、おたがいライフ3以上なら100%バーストを使わず200%オーバードライブまで溜める。 */
  function shouldSaveForOverdrive(me, foe) {
    return me.burstReady && !me.overdriveReady && me.life >= 3 && foe.life >= 3;
  }

  /** view = getView(side)。必ず出せる操作を返す（手札は常に1枚以上出せる）。 */
  function chooseCpuAction(view, level, rng) {
    if (CPU_LEVELS.indexOf(level) < 0) throw EngineError('BAD_CPU_LEVEL', 'CPUの強さが不正です: ' + level);
    rng = rng || Math.random;
    var me = view.me, foe = view.opponent;
    var cands = cpuCandidates(me);
    if (!cands.length) throw EngineError('CPU_NO_MOVE', 'CPUの出せるカードがありません');

    if (level === 'easy') {
      var normals = cands.filter(function (c) { return !c.fusion; });
      var fus = cands.filter(function (c) { return c.fusion; });
      var e = (fus.length && rng() < 0.2) || !normals.length ? pickOne(rng, fus) : pickOne(rng, normals);
      return Object.assign({}, e.action, { burst: me.burstReady && rng() < 0.4 });
    }

    if (level === 'normal') {
      var last = foe.lastPlayed ? getCard(foe.lastPlayed) : null;
      var n = cands.map(function (c) {
        var adv = last
          ? elementAdvantage(c.card, last, view.rule, me.relics) - elementAdvantage(last, c.card, view.rule, foe.relics)
          : 0;
        return { c: c, score: c.power + bossSkillValue(c.card) + adv * 0.4 + rng() * 350 };
      }).sort(function (a, b) { return b.score - a.score; })[0].c;
      return Object.assign({}, n.action, { burst: me.burstReady && (me.overdriveReady || rng() < 0.6) });
    }

    var predicted = predictFoe(foe, view.rule);
    var saveGauge = shouldSaveForOverdrive(me, foe);
    var burstCost = me.overdriveReady ? 0.1 : 0.4; // 200は上限なので、溜め続ける得がない
    var bestAction = null, bestScore = -Infinity;
    cands.forEach(function (c) {
      var fx = skillEffects(c.card);
      var setup = fx.nextEnergy * (me.baseEnergy < RULES.ENERGY_MAX ? 0.15 : 0.03) +
        fx.draw * 0.05 +
        (fx.burstGain > 0 ? 0.12 : 0) +
        (c.perfectEvolved ? 0.08 : 0) +
        (isBossCard(c.card) ? 0.06 + fx.winDraw * 0.03 - fx.enemyNextEnergy * 0.08 : 0);
      if (!c.fusion) {
        if (me.hand.some(function (o) {
          var h = getCard(o.cardId);
          return o.uid !== c.action.uid && h.tribe === c.card.tribe && RARITY_RANK[h.rarity] > RARITY_RANK[c.card.rarity];
        })) setup += 0.2;
        if (me.fusionsLeft > 0 && me.charges.indexOf(c.card.tribe) < 0 && me.ownedFusionIds.some(function (fid) {
          return getCard(fid).fusion_recipe.required_tribes.indexOf(c.card.tribe) >= 0;
        })) setup += 0.1;
      }
      var plain = expectedValue(c, false, view, predicted) + setup;
      if (plain > bestScore) { bestScore = plain; bestAction = Object.assign({}, c.action, { burst: false }); }
      if (me.burstReady && !saveGauge) {
        var hot = expectedValue(c, true, view, predicted) + setup - burstCost;
        if (hot > bestScore) { bestScore = hot; bestAction = Object.assign({}, c.action, { burst: true }); }
      }
    });
    return bestAction;
  }

  // ------------------------------------------------------------------
  // 11. 試合の共通部分（順番の管理・確定）
  // ------------------------------------------------------------------
  function readConfig(config) {
    if (config === undefined) config = {};
    if (!isObject(config)) throw EngineError('BAD_CONFIG', '設定はオブジェクトで指定してください');
    var players = config.players || {};
    var baseRng = makeRng(config);
    var aiRng = makeAiRng(config, baseRng);
    var ruleSource = config.fixedRule !== undefined && config.fixedRule !== null ? config.fixedRule : config.ruleId;
    return {
      raw: config,
      rng: baseRng,
      aiRng: aiRng,
      rule: resolveRule(ruleSource),
      p1: players.p1 || config.p1 || {},
      p2: players.p2 || config.p2 || {}
    };
  }

  function createTable(players, rule, rng) {
    var table = { phase: 'charge', turn: 0, players: players, rule: rule, rng: rng, result: null, history: [] };

    table.begin = function () {
      if (table.phase === 'finished') return fail('FINISHED', 'しあいは おわっているよ');
      if (table.phase !== 'charge') return fail('WRONG_PHASE', 'いまは カードを えらぶ じかんだよ');
      table.turn += 1;
      return { ok: true };
    };
    table.commit = function (side, action) {
      if (SIDES.indexOf(side) < 0) return fail('BAD_SIDE', 'プレイヤーが まちがっているよ');
      if (table.phase === 'finished') return fail('FINISHED', 'しあいは おわっているよ');
      var player = players[side];
      if (player.commit) return fail('ALREADY_COMMITTED', 'もう じゅんび OK！ だよ');
      if (table.phase !== 'select') return fail('WRONG_PHASE', 'いまは カードを だせないよ');
      var planned = planAction(player, action, rule);
      if (!planned.ok) return planned;
      player.commit = planned.plan;
      if (players.p1.commit && players.p2.commit) table.phase = 'ready';
      return { ok: true, side: side, phase: table.phase, play: describePlay(planned.plan) };
    };
    table.canResolve = function () {
      if (table.phase === 'finished') return fail('FINISHED', 'しあいは おわっているよ');
      if (table.phase !== 'ready') return fail('NOT_READY', 'ふたりとも カードを えらんでね');
      return { ok: true };
    };
    return table;
  }

  // ------------------------------------------------------------------
  // 12. 対戦（たいめん / ならんで / CPU / タワー）
  // ------------------------------------------------------------------
  function createMatch(config) {
    var c = readConfig(config);
    var mode = c.raw.mode || 'vs_face';
    if (MODES.indexOf(mode) < 0) throw EngineError('BAD_MODE', 'mode が不正です: ' + mode);
    var cpuLevel = null;
    if (mode === 'cpu') {
      cpuLevel = c.raw.cpuLevel || 'normal';
      if (CPU_LEVELS.indexOf(cpuLevel) < 0) throw EngineError('BAD_CPU_LEVEL', 'CPUの強さが不正です: ' + cpuLevel);
    }

    var towerCfg = isObject(c.raw.tower) ? c.raw.tower : null;
    var matchOpts = {
      flatPvp: c.raw.flatPvp === true,
      deckSizeRange: isObject(c.raw.deckSizeRange) ? c.raw.deckSizeRange : null,
      allowDuplicateDeckCards: c.raw.allowDuplicateDeckCards === true,
      enemyPowerBonus: Number.isFinite(c.raw.enemyPowerBonus) ? c.raw.enemyPowerBonus
        : (towerCfg && Number.isFinite(towerCfg.enemyPowerBonus) ? towerCfg.enemyPowerBonus : 0),
      enemyLifeOverride: Number.isFinite(c.raw.enemyLifeOverride) ? c.raw.enemyLifeOverride
        : (towerCfg && Number.isFinite(towerCfg.enemyLife) ? towerCfg.enemyLife : null),
      bossLimit: c.raw.bossLimit,
      tower: towerCfg
    };

    var players = {
      p1: createPlayer('p1', c.p1, c.rule, c.rng, { name: 'プレイヤー1', style: 'master', preset: 'balance' }, matchOpts),
      p2: createPlayer('p2', c.p2, c.rule, c.rng, cpuLevel
        ? {
          name: CPU_NAMES[cpuLevel], style: 'master', preset: CPU_DECKS[cpuLevel], isCpu: true,
          ownedFusionIds: cpuLevel === 'hard' ? data().fusions.map(function (f) { return f.id; }) : []
        }
        : { name: 'プレイヤー2', style: 'hero', preset: 'balance' }, matchOpts)
    };
    var table = createTable(players, c.rule, c.rng);
    var suddenDeath = false;

    function getView(side) {
      if (SIDES.indexOf(side) < 0) throw EngineError('BAD_SIDE', 'side は p1 か p2 です: ' + side);
      return {
        mode: mode, phase: table.phase, turn: table.turn, suddenDeath: suddenDeath, rule: clone(c.rule),
        me: privatePlayer(players[side], c.rule),
        opponent: clone(publicPlayer(players[other(side)])),
        result: clone(table.result)
      };
    }

    function getState() {
      return {
        mode: mode, cpuLevel: cpuLevel, phase: table.phase, turn: table.turn, turnLimit: RULES.TURN_LIMIT,
        suddenDeath: suddenDeath, rule: clone(c.rule),
        players: { p1: clone(publicPlayer(players.p1)), p2: clone(publicPlayer(players.p2)) },
        result: clone(table.result)
      };
    }

    function startTurn() {
      var ok = table.begin();
      if (!ok.ok) return ok;
      var log = createLog();
      log(STEP.TURN_START, null, 'ターン ' + table.turn, { turn: table.turn, suddenDeath: suddenDeath });
      SIDES.forEach(function (s) { chargePlayer(players[s], table.turn, c.rule, c.rng, log); });
      table.phase = 'select';
      if (cpuLevel) {
        var r = table.commit('p2', chooseCpuAction(getView('p2'), cpuLevel, c.aiRng));
        if (!r.ok) throw EngineError('CPU_ILLEGAL', 'CPUの操作が不正です: ' + r.code);
      }
      return { ok: true, turn: table.turn, steps: clone(log.steps), state: getState() };
    }

    function commit(side, action) {
      if (cpuLevel && side === 'p2') return fail('CPU_SIDE', 'こっちは CPUが うごかすよ');
      return table.commit(side, action);
    }

    function finish(winner, reason, log) {
      table.phase = 'finished';
      var humans = SIDES.filter(function (s) { return !players[s].isCpu; });
      table.result = {
        winner: winner, loser: winner ? other(winner) : null, isDraw: !winner, reason: reason, turns: table.turn,
        life: { p1: players.p1.life, p2: players.p2.life },
        rewards: humans.map(function (s) {
          return { side: s, packs: [{ player: s, masterBonus: winner === s && data().style[players[s].style].master_pack_bonus === true }] };
        })
      };
      log(STEP.FINISH, winner, winner ? (reason === 'ko' ? 'K.O.！ フィニッシュ！' : 'しょうぶ あり！') : 'ひきわけ！ ふたりとも つよい！', { winner: winner, reason: reason });
    }

    function resolveTurn() {
      var ok = table.canResolve();
      if (!ok.ok) return ok;
      var plans = { p1: players.p1.commit, p2: players.p2.commit };
      var sheet = createPowerSheet();
      var log = sheet.log;
      var opQueue = createOpQueue(RULES.MAX_OPS_PER_TURN);

      SIDES.forEach(function (s) { payPlan(players[s], plans[s], log); });
      var battle = calcBattle({ p1: toPlay(plans.p1, players.p1), p2: toPlay(plans.p2, players.p2) }, c.rule, sheet, opQueue);

      // 直系進化（パーフェクトしんか！）バーストゲージ +10（v2新要素）
      SIDES.forEach(function (s) {
        if (plans[s].perfectEvolved) {
          addGaugeFixed(players[s], RULES.PERFECT_EVOLUTION_BURST, 'perfect_evolution', log, STEP.PERFECT_EVOLUTION, 'パーフェクトしんか！ バーストゲージ +10！');
        }
      });

      // オープン時付帯効果（limbo 分離のまま FIFO 実行）
      runPostOpenOps(opQueue, players, plans, c.rng, log);

      var healed = 0;
      if (battle.winner) {
        var loser = players[battle.damage.target];
        var winnerPlayer = players[battle.winner];
        if (battle.damage.aegisReduced) loser.aegisUsed = true;

        var before = loser.life;
        loser.life = Math.max(0, before - battle.damage.amount);
        winnerPlayer.damageDealt += before - loser.life;
        if (battle.damage.amount) {
          log(STEP.DAMAGE, loser.side, battle.damage.amount + ' ダメージ！', {
            amount: battle.damage.amount, before: before, after: loser.life, breakdown: battle.damage.breakdown
          });
        }

        // レリック: ふしちょうのはね（致命ダメージ時、ライフ3で復活）
        if (loser.life <= 0 && loser.phoenixInBattle && hasRelic(loser.relics, 'rel_phoenix_plume') && !loser.phoenixUsed) {
          loser.phoenixUsed = true;
          loser.life = Math.min(loser.maxLife, 3);
          battle.flags[loser.side].revived = true;
          log(STEP.REVIVE, loser.side, 'ふしちょうのはね！ ライフ' + loser.life + 'で ふっかつ！！', {
            relicId: 'rel_phoenix_plume', after: loser.life
          });
        }

        if (battle.heal) {
          var h = Math.min(battle.heal.amount, winnerPlayer.maxLife - winnerPlayer.life);
          winnerPlayer.life += h;
          healed += h;
          battle.flags[winnerPlayer.side].absorb = h > 0;
          if (h) log(STEP.ABSORB, winnerPlayer.side, 'ライフ +' + h + '！', { skillId: 'absorb', amount: h, after: winnerPlayer.life });
        }

        // レリック: きゅうしゅうのキバ（2ダメージ以上与えて勝つとライフ+1、1バトル1回）
        if (battle.damage.amount >= 2 && hasRelic(winnerPlayer.relics, 'rel_vampire_fang') && !winnerPlayer.vampireUsed) {
          winnerPlayer.vampireUsed = true;
          var vh = Math.min(1, winnerPlayer.maxLife - winnerPlayer.life);
          if (vh > 0) {
            winnerPlayer.life += vh;
            healed += vh;
            log(STEP.RELIC, winnerPlayer.side, 'きゅうしゅうのキバ！ ライフ +' + vh + '！', {
              relicId: 'rel_vampire_fang', amount: vh, after: winnerPlayer.life
            });
          }
        }

        // 勝利時追加 Op（phantom_echo・ボススキル等）
        runWinExtraOps(opQueue, winnerPlayer, getCard(plans[battle.winner].cardId), c.rng, function (op) {
          loser.nextTurnEnergyPenalty += op.amount;
          log(STEP.ENERGY_JAM, loser.side, (op.label || 'ジャミング') + '！ つぎの パワーたま ' + op.amount + '！', {
            source: winnerPlayer.side, amount: op.amount, skillId: op.skillId || null, nextTurnEnergyPenalty: loser.nextTurnEnergyPenalty
          });
        }, log);

        // 連勝・ジャイアント・キリング勝利のゲージボーナス
        winnerPlayer.winStreak += 1;
        loser.winStreak = 0;
        if (winnerPlayer.winStreak >= RULES.WIN_STREAK_MIN) {
          addGaugeFixed(winnerPlayer, RULES.WIN_STREAK_BURST, 'win_streak', log);
        }
        if (battle.flags[winnerPlayer.side].giantKilling) {
          addGaugeFixed(winnerPlayer, RULES.GIANT_KILLING_BURST, 'giant_killing', log, null, 'ぎゃくてん 大きんぼし！ ゲージ アップ！');
        }

        addGauge(loser, RULES.BURST_ON_LOSE, battle.damage.blocked ? 'barrier' : 'lose', log);
        if (before > RULES.PINCH_LIFE && loser.life <= RULES.PINCH_LIFE && loser.life > 0) {
          log(STEP.PINCH, loser.side, 'ピンチは チャンス！', { life: loser.life });
          addGauge(loser, RULES.BURST_ON_PINCH, 'pinch', log);
        }
      } else {
        SIDES.forEach(function (s) {
          players[s].winStreak = 0;
          addGauge(players[s], RULES.BURST_ON_DRAW, 'draw', log);
        });
      }
      // 属性有利・ボス弱点を突いた側のゲージ（勝敗は問わない）
      SIDES.forEach(function (s) {
        if (battle.flags[s].elementAdvantage || battle.flags[s].giantKilling) {
          addGaugeFixed(players[s], RULES.ELEMENT_HIT_BURST, 'element_hit', log);
        }
      });

      // 11. limbo → discard 移動＆チャージ点灯
      SIDES.forEach(function (s) { finishPlay(players[s], plans[s], log); });

      table.phase = 'charge';
      var a = players.p1.life, b = players.p2.life;
      if (a <= 0 || b <= 0) finish(a > 0 ? 'p1' : 'p2', 'ko', log);
      else if (suddenDeath) {
        if (battle.winner) finish(battle.winner, 'sudden_death', log);
        else if (table.turn >= RULES.SUDDEN_DEATH_TURN_LIMIT) {
          // 安全上限：のこりライフ → 与えたダメージ合計 → ひきわけ
          var gap = a - b || players.p1.damageDealt - players.p2.damageDealt;
          finish(gap > 0 ? 'p1' : gap < 0 ? 'p2' : null, 'sudden_death_limit', log);
        } else log(STEP.SUDDEN_DEATH, null, 'まだ きまらない！ つぎに かった ほうが かち！', { continued: true });
      }
      else if (table.turn >= RULES.TURN_LIMIT) {
        if (a !== b) finish(a > b ? 'p1' : 'p2', 'turn_limit', log);
        else {
          suddenDeath = true;
          log(STEP.SUDDEN_DEATH, null, 'サドンデス！ つぎに かった ほうが かち！');
        }
      }

      var out = {
        ok: true, kind: 'versus', turn: table.turn,
        cards: { p1: describePlay(plans.p1), p2: describePlay(plans.p2) },
        power: battle.power, winner: battle.winner, isDraw: battle.isDraw,
        damage: battle.damage, healed: healed, flags: battle.flags, steps: log.steps,
        opLimitReached: opQueue.halted(),
        finished: table.phase === 'finished', result: table.result, state: getState()
      };
      out = clone(out);
      table.history.push(out);
      return clone(out);
    }

    return Object.freeze({
      kind: 'versus', mode: mode,
      startTurn: startTurn, commit: commit, resolveTurn: resolveTurn,
      getState: getState, getView: getView,
      getHistory: function () { return clone(table.history); }
    });
  }

  // ------------------------------------------------------------------
  // 13. 2人協力 巨大ボス戦（全10体・3段階難易度・全10種ギミック）
  // ------------------------------------------------------------------
  /** 合体データが少ない v1 環境でも残す基本ペア。全36組は data().fusions のレシピから判定する。 */
  var COOP_TRIBE_PAIRS = [
    ['robo', 'dino'],       // fusion_01 (v1互換)
    ['dragon', 'knight'],   // fusion_02 (v1互換)
    ['ninja', 'space'],     // fusion_03 (v1互換)
    ['beast', 'mage'],      // fusion_34 (v2新3種族ペア)
    ['mage', 'phantom'],    // fusion_36 (v2新3種族ペア)
    ['beast', 'phantom']    // fusion_35 (v2新3種族ペア)
  ];

  function isTribePair(a, b) {
    var matches = function (t) {
      return (t[0] === a.tribe && t[1] === b.tribe) || (t[1] === a.tribe && t[0] === b.tribe);
    };
    return COOP_TRIBE_PAIRS.some(matches) ||
      data().fusions.some(function (f) { return matches(f.fusion_recipe.required_tribes); });
  }

  /**
   * ふたりコンボ。a, b は plays（{ card, evolved }）。成立した中で一番高い1つだけを返す（なければ null）。
   * type: 'double_boss' / 'perfect_tag' / 'element'（同じ属性） / 'tribe'（合体ペア）
   */
  function coopPair(a, b, boss) {
    var combos = [];
    if (isBossCard(a.card) && isBossCard(b.card)) {
      combos.push({ type: 'double_boss', bonus: RULES.COOP_DOUBLE_BOSS_POWER, label: 'ダブル・ボス・リンク！！' });
    }
    var poweredUp = function (p) { return !!p.evolved || p.card.category === 'fusion'; };
    if (poweredUp(a) && poweredUp(b)) {
      combos.push({ type: 'perfect_tag', bonus: RULES.COOP_PERFECT_TAG_POWER, label: 'パーフェクト・タッグ！' });
    }
    var sameElement = a.card.element === b.card.element;
    if (sameElement || isTribePair(a.card, b.card)) {
      combos.push({
        type: sameElement ? 'element' : 'tribe',
        bonus: firstNum(boss.coop_pair_bonus, RULES.COOP_PAIR_POWER), label: 'ダブル・クロスアタック！'
      });
    }
    return combos.reduce(function (best, combo) {
      return !best || combo.bonus > best.bonus ? combo : best;
    }, null);
  }

  /** 弱点ボーナス。ひかりは+400固定、ほかの弱点は+300（ぞくせいばいぞう時+600）。 */
  function bossWeakBonus(card, boss, rule) {
    if ((boss.weak_elements || []).indexOf(card.element) < 0) return 0;
    var e = data().element[card.element] || {};
    if (card.element === 'light') return firstNum(e.boss_bonus, RULES.COOP_LIGHT_POWER);
    return firstNum(rule.effects.element_advantage_override, RULES.COOP_WEAK_POWER);
  }

  /**
   * 協力戦の1ターン計算（純粋関数）。
   * 既存2ギミック＋新規8ギミック（boss_drain_power / boss_meteor_barrage / boss_energy_jam /
   * boss_magma_burn / boss_shadow_dodge / boss_frost_chill / boss_iron_counter / boss_storm_gale）完全対応。
   */
  function calcCoop(plays, boss, attack, rule, sheet, opQueue, coopCtx) {
    sheet = sheet || createPowerSheet();
    opQueue = opQueue || createOpQueue(RULES.MAX_OPS_PER_TURN);
    coopCtx = coopCtx || {};
    var log = sheet.log, totals = sheet.totals;
    var fx = { p1: skillEffects(plays.p1.card), p2: skillEffects(plays.p2.card) };
    var flags = { p1: {}, p2: {} };
    var special = attack.special || null;

    // 1〜5. 基礎・キラ・ルール・レリック・進化・バースト
    addSelfPower(sheet, plays, rule);

    // ボス弱点
    SIDES.forEach(function (s) {
      var b = bossWeakBonus(plays[s].card, boss, rule);
      flags[s].weakness = b > 0;
      if (b) {
        sheet.add(s, 'element', b, STEP.BOSS_WEAK,
          (plays[s].card.element === 'light' ? 'せいなる ひかり！ +' : 'じゃくてん！ +') + b,
          { element: plays[s].card.element }
        );
      }
      // ミラー・ボス共鳴：敵と同じボスを召喚した
      flags[s].bossMirror = isBossCard(plays[s].card) && plays[s].card.source_boss_id === boss.id;
      if (flags[s].bossMirror) {
        sheet.add(s, 'bossMirror', RULES.BOSS_MIRROR_POWER, STEP.BOSS_MIRROR,
          'おれこそが ほんものの おうじゃだ！！ +' + RULES.BOSS_MIRROR_POWER, { bossId: boss.id, cardId: plays[s].card.id });
      }
    });
    // ダブル・オーバードライブ：2人同時バースト以上で、ボスの守りとドレインをまとめて粉砕
    var doubleOverdrive = !!plays.p1.burst && !!plays.p2.burst;
    var doubleOverdriveBonus = doubleOverdrive ? RULES.DOUBLE_OVERDRIVE_BONUS : 0;

    // ギミック: boss_frost_chill（ぜったいれいど：fire以外 -150、fireは+200）
    if (special === 'boss_frost_chill') {
      SIDES.forEach(function (s) {
        var isFire = plays[s].card.element === 'fire';
        var delta = isFire ? 200 : Math.max(-totals[s], -150);
        sheet.add(s, 'gimmick', delta, STEP.BOSS_GIMMICK,
          isFire ? '❄️ぜったいれいどを ほのおで とかした！ +200！' : '❄️ぜったいれいど！ パワー ' + delta + '！',
          { gimmick: 'boss_frost_chill', melted: isFire }
        );
      });
    }

    // 8. open フェーズスキル（power_drain はボス必要パワー減・下限500）
    var modeInfo = {
      kind: 'coop',
      bossElement: boss.element,
      effectiveRequiredPower: attack.requiredPower,
      teamLife: coopCtx.teamLife,
      teamMaxLife: coopCtx.teamMaxLife,
      bossHp: coopCtx.bossHp,
      bossMaxHp: boss.max_hp
    };
    resolveOpenOps(opQueue, sheet, plays, fx, flags, modeInfo);
    var effectiveRequiredPower = modeInfo.effectiveRequiredPower;

    // ふたりコンボ（最大1つ）
    var combo = coopPair(plays.p1, plays.p2, boss);
    var pair = combo ? combo.type : null;
    var pairBonus = combo ? combo.bonus : 0;

    if (doubleOverdrive) {
      log(STEP.DOUBLE_OVERDRIVE, null, 'ダブル・オーバードライブ！！ +' + doubleOverdriveBonus, {
        delta: doubleOverdriveBonus, crushGimmick: true
      });
    }

    // ギミック: boss_drain_power（やみドレイン：合計-400、lightがいれば無効）
    var drainPenalty = 0;
    if (special === 'boss_drain_power' && doubleOverdrive) {
      log(STEP.BOSS_GIMMICK, 'team', '🌑やみドレインを ダブル・オーバードライブで ふきとばした！', {
        gimmick: 'boss_drain_power', nullified: true, crushed: true, powerPenalty: 0
      });
    } else if (special === 'boss_drain_power') {
      var hasLight = plays.p1.card.element === 'light' || plays.p2.card.element === 'light';
      if (hasLight) {
        log(STEP.BOSS_GIMMICK, 'team', '🌑やみドレインを ひかりの ちからで うちけした！', {
          gimmick: 'boss_drain_power', nullified: true, powerPenalty: 0
        });
      } else {
        drainPenalty = -400;
        log(STEP.BOSS_GIMMICK, 'boss', '🌑やみドレイン！ チーム合計パワー -400！', {
          gimmick: 'boss_drain_power', nullified: false, powerPenalty: -400
        });
      }
    }

    var total = function () { return Math.max(0, totals.p1 + totals.p2 + pairBonus + doubleOverdriveBonus + drainPenalty); };
    if (pair) log(STEP.PAIR, null, combo.label + ' +' + pairBonus, { delta: pairBonus, pairType: pair, total: total() });

    // 9. カウンター（チーム合計が実効必要パワーに threshold 以上負けているとき）
    SIDES.forEach(function (s) {
      flags[s].counter = false;
      fx[s].ops.forEach(function (op) {
        if (op.phase === 'counter' && op.op === 'conditional_power' && op.condition === 'counter') {
          var thr = num(op.params && op.params.threshold_diff, RULES.COUNTER_THRESHOLD);
          var bonus = num(op.params && op.params.counter_bonus, RULES.COUNTER_POWER);
          var gap = effectiveRequiredPower - total();
          if (gap >= thr) {
            flags[s].counter = true;
            sheet.add(s, 'counter', bonus, STEP.COUNTER, 'ぎゃくてんカウンター！！ +' + bonus, { skillId: op.skillId || 'counter', gap: gap });
          }
        }
      });
    });

    var teamPower = total();
    var pushedBack = teamPower >= effectiveRequiredPower;
    var breaksBarrier = {
      p1: fx.p1.pierce || !!plays.p1.overdrive || doubleOverdrive,
      p2: fx.p2.pierce || !!plays.p2.overdrive || doubleOverdrive
    };
    var pierced = attack.barrier && (breaksBarrier.p1 || breaksBarrier.p2);
    var bossDamage = pushedBack ? teamPower : Math.floor(teamPower / 2);
    var incoming = pushedBack ? 0 : attack.damage;
    var energyJamPenalty = 0;
    var ironCounterDamage = 0;

    log(STEP.CLASH, pushedBack ? 'team' : 'boss', pushedBack ? 'おしかえした！！' : 'おしきられた！', {
      total: teamPower, requiredPower: effectiveRequiredPower
    });

    // 既存バリアギミック
    if (pierced) log(STEP.BOSS_BARRIER_BREAK, breaksBarrier.p1 ? 'p1' : 'p2', 'ボスの バリアを こわした！');
    else if (attack.barrier) {
      bossDamage = Math.floor(bossDamage / 2);
      log(STEP.BOSS_BARRIER, 'boss', 'ボスの バリア！ ダメージ はんぶん！');
    }

    // 新規ギミック処理（ダメージ・反撃・妨害）
    if (special === 'boss_meteor_barrage') {
      if (pushedBack) {
        bossDamage += 600;
        log(STEP.BOSS_GIMMICK, 'team', '☄️メテオを おしかえした！ はんげき +600 ダメージ！', {
          gimmick: 'boss_meteor_barrage', pushedBack: true, bonusBossDamage: 600, extraTeamDamage: 0
        });
      } else {
        var beforeMeteor = incoming;
        incoming = Math.min(RULES.MAX_DAMAGE, incoming + 1);
        log(STEP.BOSS_GIMMICK, 'boss', '☄️メテオれんげき！ ついかダメージ！', {
          gimmick: 'boss_meteor_barrage', pushedBack: false, bonusBossDamage: 0, extraTeamDamage: incoming - beforeMeteor
        });
      }
    } else if (special === 'boss_energy_jam') {
      if (pushedBack) {
        log(STEP.BOSS_GIMMICK, 'team', '⚡でんじジャミングを おしかえした！', {
          gimmick: 'boss_energy_jam', pushedBack: true, energyPenalty: 0
        });
      } else {
        energyJamPenalty = -1;
        log(STEP.BOSS_GIMMICK, 'boss', '⚡でんじジャミング！ つぎのターン パワーたま -1！', {
          gimmick: 'boss_energy_jam', pushedBack: false, energyPenalty: -1
        });
      }
    } else if (special === 'boss_magma_burn') {
      if (!pushedBack) {
        var hasWater = plays.p1.card.element === 'water' || plays.p2.card.element === 'water';
        var extraBurn = hasWater ? 0 : 1;
        incoming = Math.max(0, incoming + extraBurn);
        log(STEP.BOSS_GIMMICK, hasWater ? 'team' : 'boss',
          hasWater ? '🔥マグマバーンを みずの ちからで けした！' : '🔥マグマバーン！ ほのおの ついか +1ダメージ！',
          { gimmick: 'boss_magma_burn', pushedBack: false, hasWater: hasWater, extraTeamDamage: extraBurn }
        );
      } else {
        log(STEP.BOSS_GIMMICK, 'team', '🔥マグマバーンを おしかえした！', {
          gimmick: 'boss_magma_burn', pushedBack: true, hasWater: false, extraTeamDamage: 0
        });
      }
    } else if (special === 'boss_shadow_dodge') {
      var hasTrueStrike = doubleOverdrive || fx.p1.pierce || fx.p2.pierce ||
        plays.p1.card.category === 'fusion' || plays.p2.card.category === 'fusion';
      var dodged = !hasTrueStrike && teamPower < effectiveRequiredPower + 600;
      if (dodged) {
        bossDamage = Math.floor(bossDamage / 2);
        log(STEP.BOSS_GIMMICK, 'boss', '🥷かげぶんしんに かわされた！ ダメージ はんぶん！', {
          gimmick: 'boss_shadow_dodge', dodged: true, trueStrike: false
        });
      } else {
        log(STEP.BOSS_GIMMICK, 'team',
          hasTrueStrike ? '🥷ひっちゅう！ かげぶんしんを うちぬいた！' : '🥷だいパワーで かげぶんしんごと ヒット！',
          { gimmick: 'boss_shadow_dodge', dodged: false, trueStrike: hasTrueStrike }
        );
      }
    } else if (special === 'boss_frost_chill' && pushedBack) {
      log(STEP.BOSS_GIMMICK, 'team', '❄️こおりが くだけた！！', {
        gimmick: 'boss_frost_chill', shattered: true
      });
    } else if (special === 'boss_storm_gale') {
      var sameTribe = plays.p1.card.tribe === plays.p2.card.tribe && plays.p1.card.tribe !== 'fusion';
      var stormBreak = !!pair || sameTribe;
      if (stormBreak) {
        bossDamage += 700;
        log(STEP.BOSS_GIMMICK, 'team', '🌪️しっぷうガードを とくだいブレイク！ +700 ダメージ！', {
          gimmick: 'boss_storm_gale', pairBroken: true, bossDamageDelta: 700
        });
      } else {
        var beforeStorm = bossDamage;
        bossDamage = Math.max(0, bossDamage - 300);
        log(STEP.BOSS_GIMMICK, 'boss', '🌪️しっぷうガード！ ボスへの ダメージ -300！', {
          gimmick: 'boss_storm_gale', pairBroken: false, bossDamageDelta: bossDamage - beforeStorm
        });
      }
    } else if (special === 'boss_iron_counter') {
      var hpAfterHit = Number.isFinite(coopCtx.bossHp) ? Math.max(0, coopCtx.bossHp - bossDamage) : 1;
      var isHalfOrEnraged = !!attack.enraged || (hpAfterHit > 0 && hpAfterHit <= Math.floor(boss.max_hp / 2));
      if (pushedBack && hpAfterHit > 0 && isHalfOrEnraged) {
        ironCounterDamage = 1;
        incoming += 1;
        log(STEP.BOSS_GIMMICK, 'boss', '⚔️あんこくカウンター！ ボスから 1ダメージの はんげき！', {
          gimmick: 'boss_iron_counter', triggered: true, counterDamage: 1
        });
      } else {
        log(STEP.BOSS_GIMMICK, 'team', '⚔️あんこくカウンターは はつどう しなかった！', {
          gimmick: 'boss_iron_counter', triggered: false, counterDamage: 0
        });
      }
    }

    // かげぶんしん等の被ダメージ軽減（ボスを倒した・バリアで全部防ぐ場合は使わない）
    var incomingBeforeReduce = incoming;
    var barrierSides = SIDES.filter(function (s) { return fx[s].barrier; });
    var bossDown = Number.isFinite(coopCtx.bossHp) && bossDamage >= coopCtx.bossHp;
    if (!bossDown && !barrierSides.length) {
      SIDES.forEach(function (s) {
        var cut = incoming - reducedDamage(fx[s], incoming);
        flags[s].damageReduced = cut > 0;
        if (cut <= 0) return;
        incoming -= cut;
        log(STEP.DAMAGE_REDUCE, s, fx[s].name + '！ ダメージ -' + cut + '！', { skillId: fx[s].id, reduced: cut, amount: incoming });
      });
    }

    SIDES.forEach(function (s) {
      flags[s].evolved = !!plays[s].evolved;
      flags[s].perfectEvolved = !!plays[s].perfectEvolved;
      flags[s].burst = !!plays[s].burst;
      flags[s].overdrive = !!plays[s].overdrive;
      flags[s].doubleOverdrive = doubleOverdrive;
      flags[s].boss = isBossCard(plays[s].card);
      flags[s].damageReduced = !!flags[s].damageReduced;
      flags[s].fusion = plays[s].card.category === 'fusion';
      flags[s].barrierBreak = pierced && breaksBarrier[s];
      flags[s].barrier = false;
      flags[s].absorb = false;
    });

    return {
      power: sheet.parts,
      pairBonus: pairBonus,
      pairType: pair,
      doubleOverdrive: doubleOverdrive,
      doubleOverdriveBonus: doubleOverdriveBonus,
      drainPenalty: drainPenalty,
      teamPower: teamPower,
      effectiveRequiredPower: effectiveRequiredPower,
      pushedBack: pushedBack,
      bossDamage: bossDamage,
      bossBarrier: !!attack.barrier,
      bossBarrierBroken: pierced,
      gimmick: special,
      energyJamPenalty: energyJamPenalty,
      ironCounterDamage: ironCounterDamage,
      incoming: incoming,
      incomingBeforeReduce: incomingBeforeReduce,
      barrierSides: barrierSides,
      heals: {
        p1: fx.p1.healRequiresWin && !pushedBack ? 0 : fx.p1.heal,
        p2: fx.p2.healRequiresWin && !pushedBack ? 0 : fx.p2.heal
      },
      flags: flags,
      steps: log.steps
    };
  }

  /**
   * config = { bossId:'boss_01'..'boss_10', bossLevel:'normal'|'hard'|'extreme', ruleId, fixedRule, players:{p1,p2}, seed|rng, flatPvp }
   */
  function createCoopMatch(config) {
    var c = readConfig(config);
    var boss = data().boss[c.raw.bossId || 'boss_01'];
    if (!boss) throw EngineError('UNKNOWN_BOSS', 'ボスが見つかりません: ' + c.raw.bossId);
    var level = c.raw.bossLevel || 'normal';
    if (BOSS_LEVELS.indexOf(level) < 0) throw EngineError('BAD_BOSS_LEVEL', 'ボスの強さが不正です: ' + level);

    if (level === 'hard' && boss.hard) {
      boss = Object.assign({}, boss, boss.hard);
    } else if (level === 'extreme') {
      if (boss.extreme) {
        boss = Object.assign({}, boss, boss.extreme);
      } else if (boss.hard) {
        boss = Object.assign({}, boss, boss.hard, {
          max_hp: Math.round((boss.hard.max_hp || boss.max_hp) * 1.25),
          enrage_hp_threshold: Math.round(firstNum(boss.hard.enrage_hp_threshold, boss.enrage_hp_threshold) * 1.25),
          enrage_power_bonus: firstNum(boss.hard.enrage_power_bonus, boss.enrage_power_bonus, 400) + 150
        });
      }
    }

    if (!Array.isArray(boss.pattern) || !boss.pattern.length) throw EngineError('BAD_BOSS', 'ボスの行動データがありません: ' + boss.id);

    var matchOpts = {
      flatPvp: c.raw.flatPvp === true,
      deckSizeRange: isObject(c.raw.deckSizeRange) ? c.raw.deckSizeRange : null,
      allowDuplicateDeckCards: c.raw.allowDuplicateDeckCards === true,
      bossLimit: c.raw.bossLimit,
      coop: true
    };
    var players = {
      p1: createPlayer('p1', c.p1, c.rule, c.rng, { name: 'プレイヤー1', style: 'master', preset: 'balance' }, matchOpts),
      p2: createPlayer('p2', c.p2, c.rule, c.rng, { name: 'プレイヤー2', style: 'hero', preset: 'balance' }, matchOpts)
    };
    var table = createTable(players, c.rule, c.rng);
    var teamMax = c.rule.effects.life_override
      ? Math.max(players.p1.maxLife, players.p2.maxLife)
      : boss.team_initial_life || RULES.TEAM_LIFE;
    var team = { life: teamMax, maxLife: teamMax };
    var foe = { hp: boss.max_hp, enraged: false };
    var jammedPower = {}; // ターン番号 → drain_enemy_next_energy による必要パワー減（そのターンだけ有効）

    function attackFor(turn) {
      var mod = turn % boss.pattern.length;
      var p = boss.pattern.filter(function (x) { return x.turn_mod === mod; })[0] || boss.pattern[(turn - 1) % boss.pattern.length];
      var need = p.required_power + (foe.enraged ? boss.enrage_power_bonus || 0 : 0);
      if (jammedPower[turn]) need = Math.max(RULES.POWER_FLOOR, need - jammedPower[turn]);
      return {
        name: p.name, requiredPower: need, damage: p.damage_to_team, special: p.special || null,
        barrier: p.special === 'boss_barrier_half_damage', heavy: p.special === 'heavy_attack', enraged: foe.enraged,
        telegraph: (p.telegraph_text || '').split(String(p.required_power)).join(String(need))
      };
    }

    function bossView() {
      return {
        id: boss.id, name: boss.name, element: boss.element, weakElements: (boss.weak_elements || []).slice(),
        hp: foe.hp, maxHp: boss.max_hp, enraged: foe.enraged, enrageThreshold: boss.enrage_hp_threshold,
        attack: table.phase === 'finished' ? null : attackFor(table.phase === 'charge' ? table.turn + 1 : table.turn),
        nextAttack: table.phase === 'finished' ? null : attackFor(table.phase === 'charge' ? table.turn + 2 : table.turn + 1)
      };
    }
    function teamPublic(side) {
      var v = publicPlayer(players[side]);
      v.life = team.life; v.maxLife = team.maxLife;
      return v;
    }
    function getState() {
      return clone({
        mode: 'coop', bossLevel: level, phase: table.phase, turn: table.turn, rule: c.rule, team: team, boss: bossView(),
        players: { p1: teamPublic('p1'), p2: teamPublic('p2') }, result: table.result
      });
    }
    function getView(side) {
      if (SIDES.indexOf(side) < 0) throw EngineError('BAD_SIDE', 'side は p1 か p2 です: ' + side);
      var me = privatePlayer(players[side], c.rule);
      me.life = team.life; me.maxLife = team.maxLife;
      return clone({
        mode: 'coop', bossLevel: level, phase: table.phase, turn: table.turn, rule: c.rule, team: team, boss: bossView(),
        me: me, partner: teamPublic(other(side)), result: table.result
      });
    }

    function previewTeam(actions) {
      if (table.phase !== 'select') return fail('WRONG_PHASE', 'いまは カードを だせないよ');
      var plays = {};
      for (var i = 0; i < SIDES.length; i++) {
        var side = SIDES[i];
        var plan = players[side].commit;
        if (!plan) {
          var planned = planAction(players[side], actions && actions[side], c.rule);
          if (!planned.ok) return planned;
          plan = planned.plan;
        }
        plays[side] = toPlay(plan, players[side]);
      }
      var attack = attackFor(table.turn);
      var r = calcCoop(plays, boss, attack, c.rule, null, null, {
        teamLife: team.life, teamMaxLife: team.maxLife, bossHp: foe.hp
      });
      var defeated = r.bossDamage >= foe.hp;
      var blocked = !defeated && r.incoming > 0 && r.barrierSides.length > 0;
      return {
        ok: true, teamPower: r.teamPower, requiredPower: r.effectiveRequiredPower, pairType: r.pairType,
        pairBonus: r.pairBonus, doubleOverdrive: r.doubleOverdrive, doubleOverdriveBonus: r.doubleOverdriveBonus,
        pushedBack: r.pushedBack, bossDamage: r.bossDamage, bossBarrierBroken: r.bossBarrierBroken,
        gimmick: r.gimmick,
        defeated: defeated, blocked: blocked, teamDamage: defeated || blocked ? 0 : Math.min(team.life, r.incoming)
      };
    }

    function startTurn() {
      var ok = table.begin();
      if (!ok.ok) return ok;
      var log = createLog();
      log(STEP.TURN_START, null, 'ターン ' + table.turn, { turn: table.turn });
      var attack = attackFor(table.turn);
      log(STEP.BOSS_TELEGRAPH, 'boss', attack.telegraph, { attack: attack });
      SIDES.forEach(function (s) { chargePlayer(players[s], table.turn, c.rule, c.rng, log); });
      table.phase = 'select';
      return { ok: true, turn: table.turn, steps: clone(log.steps), state: getState() };
    }

    function finish(won, log) {
      table.phase = 'finished';
      var packs = [];
      var reward = boss.reward || {};
      var jewels = won
        ? (level === 'extreme' ? 700 : level === 'hard' ? 450 : firstNum(reward.jewels, 300))
        : 100;
      if (won) {
        for (var i = 0; i < firstNum(reward.packs, 1); i++) {
          packs.push({ player: 'team', coop: true, isBoss: true, bossBonus: true, guaranteedMinRarity: i === 0 ? reward.guaranteed_min_rarity || null : null });
        }
      } else {
        packs.push({ player: 'team', coop: true, isBoss: false, bossBonus: false });
      }
      table.result = {
        winner: won ? 'team' : 'boss', reason: won ? 'boss_defeated' : 'team_ko', bossId: boss.id, bossLevel: level, turns: table.turn,
        teamLife: team.life, bossHp: foe.hp,
        title: won ? (reward.title || null) : null,
        titleId: won ? (reward.titleId || null) : null,
        jewels: jewels,
        rewards: [{ side: 'team', packs: packs }]
      };
      log(STEP.FINISH, won ? 'team' : 'boss', won ? 'ボスを たおした！！' : 'つぎは かてる！ もういっかい！', { winner: table.result.winner });
    }

    function resolveTurn() {
      var ok = table.canResolve();
      if (!ok.ok) return ok;
      var attack = attackFor(table.turn);
      var plans = { p1: players.p1.commit, p2: players.p2.commit };
      var sheet = createPowerSheet();
      var log = sheet.log;
      var opQueue = createOpQueue(RULES.MAX_OPS_PER_TURN);

      SIDES.forEach(function (s) { payPlan(players[s], plans[s], log); });
      var r = calcCoop(
        { p1: toPlay(plans.p1, players.p1), p2: toPlay(plans.p2, players.p2) },
        boss, attack, c.rule, sheet, opQueue,
        { teamLife: team.life, teamMaxLife: team.maxLife, bossHp: foe.hp }
      );

      // 直系進化（パーフェクトしんか！）バーストゲージ +10
      SIDES.forEach(function (s) {
        if (plans[s].perfectEvolved) {
          addGaugeFixed(players[s], RULES.PERFECT_EVOLUTION_BURST, 'perfect_evolution', log, STEP.PERFECT_EVOLUTION, 'パーフェクトしんか！ バーストゲージ +10！');
        }
      });

      // オープン時付帯効果（limbo 分離のまま FIFO 実行）
      runPostOpenOps(opQueue, players, plans, c.rng, log);

      // 押し返し成功時、phantom_echo 等の on_win 追加効果を発動
      if (r.pushedBack) {
        SIDES.forEach(function (s) {
          runWinExtraOps(opQueue, players[s], getCard(plans[s].cardId), c.rng, function (op) {
            var cut = -op.amount * RULES.BOSS_NEXT_POWER_PER_ENERGY;
            jammedPower[table.turn + 1] = (jammedPower[table.turn + 1] || 0) + cut;
            log(STEP.ENERGY_JAM, 'boss', (op.label || 'ジャミング') + '！ ボスの つぎの ひつようパワー -' + cut + '！', {
              source: s, amount: op.amount, powerDelta: -cut, skillId: op.skillId || null
            });
          }, log);
        });
      }
      // 弱点を突いた人のゲージ
      SIDES.forEach(function (s) {
        if (r.flags[s].weakness) addGaugeFixed(players[s], RULES.ELEMENT_HIT_BURST, 'element_hit', log);
      });

      // ギミック: boss_energy_jam（押し返せないと次ターン2人のパワー玉 -1）
      if (r.energyJamPenalty < 0) {
        SIDES.forEach(function (s) {
          players[s].nextTurnEnergyPenalty += r.energyJamPenalty;
        });
      }

      var hpBefore = foe.hp;
      foe.hp = Math.max(0, hpBefore - r.bossDamage);
      log(STEP.BOSS_DAMAGE, 'boss', 'ボスに ' + r.bossDamage + ' ダメージ！', { amount: r.bossDamage, before: hpBefore, after: foe.hp });
      var defeated = foe.hp === 0;

      var lifeBefore = team.life;
      var taken = 0, healed = 0, blocked = false;
      if (!defeated && r.incoming > 0) {
        blocked = r.barrierSides.length > 0;
        if (blocked) {
          r.barrierSides.forEach(function (s) { r.flags[s].barrier = true; });
          log(STEP.BARRIER, r.barrierSides[0], 'チームバリアで ふせいだ！', { sides: r.barrierSides, prevented: r.incoming });
        } else {
          taken = Math.min(team.life, r.incoming);
          team.life -= taken;
          log(STEP.DAMAGE, 'team', r.incoming + ' ダメージ！', { amount: r.incoming, before: lifeBefore, after: team.life });
        }
      }
      SIDES.forEach(function (s) {
        var h = Math.min(r.heals[s], team.maxLife - team.life);
        if (h <= 0) return;
        team.life += h;
        healed += h;
        r.flags[s].absorb = true;
        log(STEP.ABSORB, s, 'チームライフ +' + h + '！', { skillId: 'absorb', amount: h, after: team.life });
      });

      if (!defeated && r.incomingBeforeReduce > 0) {
        SIDES.forEach(function (s) { addGauge(players[s], RULES.BURST_ON_LOSE, blocked ? 'barrier' : 'lose', log); });
        if (lifeBefore > RULES.PINCH_LIFE && team.life <= RULES.PINCH_LIFE && team.life > 0) {
          log(STEP.PINCH, 'team', 'ピンチは チャンス！', { life: team.life });
          SIDES.forEach(function (s) { addGauge(players[s], RULES.BURST_ON_PINCH, 'pinch', log); });
        }
      }
      var becameEnraged = !defeated && !foe.enraged && foe.hp <= boss.enrage_hp_threshold;
      if (becameEnraged) {
        foe.enraged = true;
        log(STEP.BOSS_ENRAGE, 'boss', 'ボスが おこった！！ パワー +' + (boss.enrage_power_bonus || 0), { powerBonus: boss.enrage_power_bonus || 0 });
      }
      SIDES.forEach(function (s) { finishPlay(players[s], plans[s], log); });

      table.phase = 'charge';
      if (defeated) finish(true, log);
      else if (team.life <= 0) finish(false, log);

      var out = clone({
        ok: true, kind: 'coop', turn: table.turn, attack: attack,
        cards: { p1: describePlay(plans.p1), p2: describePlay(plans.p2) },
        power: r.power, pairBonus: r.pairBonus, pairType: r.pairType, teamPower: r.teamPower,
        doubleOverdrive: r.doubleOverdrive, doubleOverdriveBonus: r.doubleOverdriveBonus,
        opLimitReached: opQueue.halted(),
        effectiveRequiredPower: r.effectiveRequiredPower, pushedBack: r.pushedBack,
        bossDamage: r.bossDamage, bossBarrier: r.bossBarrier, bossBarrierBroken: r.bossBarrierBroken,
        gimmick: r.gimmick, becameEnraged: becameEnraged, teamDamage: taken, teamBlocked: blocked, healed: healed,
        flags: r.flags, steps: log.steps,
        finished: table.phase === 'finished', result: table.result, state: getState()
      });
      table.history.push(out);
      return clone(out);
    }

    return Object.freeze({
      kind: 'coop', mode: 'coop', bossId: boss.id, bossLevel: level,
      startTurn: startTurn, commit: table.commit, previewTeam: previewTeam, resolveTurn: resolveTurn,
      getState: getState, getView: getView,
      getHistory: function () { return clone(table.history); }
    });
  }

  // ------------------------------------------------------------------
  // 14. パック開封（v1 4レアリティ完全互換＋v2 6レアリティ対応）
  // ------------------------------------------------------------------
  function activeRarityOrder() {
    var d = data();
    var list = RARITY_ORDER.filter(function (r) {
      // ボスカードは通常パックから出ない（協力ボス撃破・ボスガチャ・交換専用）
      return r !== 'BOSS' && d.cards.some(function (c) { return c.rarity === r; });
    });
    return list.length ? list : ['R', 'SR', 'SSR', 'UR'];
  }

  /** 排出率。boosted なら上位レア（SSR/UR/LR）を2倍にし、増えたぶんを下位レアから比例で引く。 */
  function packRates(boosted) {
    var d = data();
    var order = activeRarityOrder();
    var defaults = { N: 38, R: 55, SR: 27, SSR: 13, UR: 5, LR: 0.7 };
    var w = {}, total = 0;
    order.forEach(function (r) {
      var conf = d.rarity[r];
      w[r] = conf && Number.isFinite(conf.pack_weight) ? conf.pack_weight : defaults[r];
      total += w[r];
    });
    order.forEach(function (r) { w[r] /= total; });
    if (boosted) {
      var highKeys = order.filter(function (r) { return RARITY_RANK[r] >= RARITY_RANK.SSR; });
      var lowKeys = order.filter(function (r) { return RARITY_RANK[r] < RARITY_RANK.SSR; });
      var highSum = highKeys.reduce(function (s, r) { return s + w[r]; }, 0);
      var lowSum = lowKeys.reduce(function (s, r) { return s + w[r]; }, 0);
      var boostedHigh = Math.min(0.95, highSum * 2);
      var scaleHigh = highSum > 0 ? boostedHigh / highSum : 1;
      var scaleLow = lowSum > 0 ? (1 - boostedHigh) / lowSum : 0;
      var next = {};
      order.forEach(function (r) {
        next[r] = RARITY_RANK[r] >= RARITY_RANK.SSR ? w[r] * scaleHigh : w[r] * scaleLow;
      });
      w = next;
    }
    return w;
  }

  function rollRarity(rng, rates, minRank) {
    var order = activeRarityOrder();
    var floorRank = minRank === undefined || minRank === null ? 0 : minRank;
    var list = order.filter(function (r) { return RARITY_RANK[r] >= floorRank && (rates[r] || 0) > 0; });
    if (!list.length) list = order.filter(function (r) { return RARITY_RANK[r] >= floorRank; });
    if (!list.length) return order[order.length - 1]; // 'BOSS' 保証を指定された場合はパック内の最高レア
    var x = rng() * list.reduce(function (s, r) { return s + (rates[r] || 0); }, 0);
    for (var i = 0; i < list.length; i++) {
      x -= (rates[list[i]] || 0);
      if (x < 0) return list[i];
    }
    return list[list.length - 1];
  }

  function openPack(options) {
    if (!isObject(options)) throw EngineError('BAD_CONFIG', 'openPack には設定が必要です');
    var rng = makeRng(options);
    var save = options.save || {};
    var source = options.collection || save.collection;
    var opened = options.packsOpened !== undefined ? options.packsOpened : save.packs_opened;
    var stars = options.crossStars !== undefined ? options.crossStars : save.cross_stars || 0;
    if (!source || typeof source !== 'object') throw EngineError('NO_COLLECTION', 'collection が必要です');
    if (!Number.isInteger(opened) || opened < 0) throw EngineError('BAD_PACK_COUNT', 'packsOpened は0以上の整数で指定してください');
    if (!Number.isInteger(stars) || stars < 0) throw EngineError('BAD_STARS', 'crossStars は0以上の整数で指定してください');
    var minRarity = options.guaranteedMinRarity || null;
    if (minRarity && !has(RARITY_RANK, minRarity)) throw EngineError('BAD_RARITY', 'レアリティが不正です: ' + minRarity);

    var collection = {};
    if (Array.isArray(source)) source.forEach(function (id) { collection[id] = { owned: true, kira_level: 1, count: 1 }; });
    else collection = clone(source);
    var isOwned = function (id) { return !!collection[id] && collection[id].owned === true; };

    var boosted = options.masterBonus === true || options.bossBonus === true;
    var rates = packRates(boosted);
    var picked = [];
    var taken = function (id) { return picked.some(function (p) { return p.card.id === id; }); };
    var poolOf = function (rarity) { return data().cards.filter(function (c) { return c.rarity === rarity; }); };
    var take = function (rarity, preferNew, guarantee) {
      var pool = poolOf(rarity).filter(function (c) { return !taken(c.id); });
      if (!pool.length) pool = data().cards.filter(function (c) { return !taken(c.id) && !isBossCard(c); });
      var fresh = preferNew ? pool.filter(function (c) { return !isOwned(c.id); }) : [];
      picked.push({ card: pickOne(rng, fresh.length ? fresh : pool), guarantee: guarantee });
    };

    var firstUr = data().card.fusion_01;
    var hasSsr = poolOf('SSR').some(function (c) { return isOwned(c.id); });
    if (opened === 0 || (opened === 2 && !hasSsr)) take('SSR', true, 'first_ssr');
    if (opened === 1 || (opened === 2 && !isOwned('fusion_01'))) {
      if (firstUr && !isOwned('fusion_01')) picked.push({ card: firstUr, guarantee: 'first_ur' });
      else take('UR', true, 'first_ur');
    }
    if (minRarity && !picked.some(function (p) { return RARITY_RANK[p.card.rarity] >= RARITY_RANK[minRarity]; })) {
      take(rollRarity(rng, rates, RARITY_RANK[minRarity]), true, 'min_rarity');
    }
    while (picked.length < RULES.PACK_SIZE) take(rollRarity(rng, rates), false, null);

    var masterStyle = data().style.master || {};
    var surpriseRate = RULES.SURPRISE_RATE + (options.masterBonus === true ? masterStyle.master_upgrade_rate_bonus || 0 : 0);
    var starsGained = options.masterBonus === true ? masterStyle.master_extra_cross_stars || 0 : 0;
    var kiraCap = Number.isInteger(options.kiraMax) ? options.kiraMax : (data().isV2Data ? RULES.KIRA_MAX : 3);

    var cards = shuffle(rng, picked).map(function (p, i) {
      var c = p.card;
      var before = isOwned(c.id) ? collection[c.id] : null;
      var kiraBefore = before ? before.kira_level || 1 : 0;
      var kiraAfter = before ? Math.min(kiraCap, kiraBefore + 1) : 1;
      collection[c.id] = { owned: true, kira_level: kiraAfter, count: before ? (before.count || 1) + 1 : 1 };
      if (before) starsGained += 1;
      var surprise = RARITY_RANK[c.rarity] >= RARITY_RANK.SSR && rng() < surpriseRate;
      return {
        index: i, cardId: c.id, name: c.name,
        actualRarity: c.rarity, shownRarity: surprise ? pickOne(rng, ['R', 'SR']) : c.rarity, isSurprise: surprise,
        isNew: !before, kiraBefore: kiraBefore, kiraAfter: kiraAfter, starsGained: before ? 1 : 0, guarantee: p.guarantee
      };
    });

    return {
      cards: cards,
      packNumber: opened + 1,
      boosted: boosted,
      rates: rates,
      starsGained: starsGained,
      updates: { collection: collection, packs_opened: opened + 1, cross_stars: stars + starsGained }
    };
  }

  // ------------------------------------------------------------------
  // 15. 公開
  // ------------------------------------------------------------------
  BCB.Engine = Object.freeze({
    version: '3.0.0',
    RULES: RULES,
    STEP: STEP,
    RARITY_RANK: RARITY_RANK,
    RARITY_ORDER: RARITY_ORDER,
    createMatch: createMatch,
    createCoopMatch: createCoopMatch,
    openPack: openPack,
    checkDeckFusions: checkDeckFusions,
    validateDeck: validateDeck,
    getPackRates: function (options) { return packRates(!!options && (options.masterBonus === true || options.bossBonus === true)); },
    compileSkillOps: compileSkillOps,
    deriveSubSeed: deriveSubSeed,
    createSeededRng: createSeededRng,
    previewBattle: function (plays, ruleId) {
      var p = {};
      SIDES.forEach(function (s) {
        var src = plays[s] || {};
        var card = typeof src.cardId === 'string' ? getCard(src.cardId) : src.card;
        var flatPvp = src.flatPvp === true;
        var kLv = Number.isFinite(src.kiraLevel) ? clamp(Math.floor(src.kiraLevel), 1, 5) : 1;
        var kBonus = flatPvp ? 0 : kiraBonusFor(card, kLv);
        p[s] = {
          card: card,
          evolved: !!src.evolved,
          perfectEvolved: !!src.perfectEvolved,
          evolvedFrom: src.evolvedFrom || null,
          burst: !!src.burst || !!src.overdrive,
          overdrive: !!src.overdrive,
          handicapPower: num(src.handicapPower, 0),
          kiraBonus: kBonus,
          kiraLevel: kLv,
          towerBoost: num(src.towerBoost, 0),
          powerBonus: num(src.powerBonus, 0),
          relics: Array.isArray(src.relics) ? src.relics.slice() : [],
          charges: Array.isArray(src.charges) ? src.charges.slice() : [],
          discard: Array.isArray(src.discard) ? src.discard.slice() : [],
          life: Number.isFinite(src.life) ? src.life : undefined,
          luckyDiceActive: !!src.luckyDiceActive,
          aegisUsed: !!src.aegisUsed
        };
      });
      return clone(calcBattle(p, resolveRule(ruleId)));
    },
    chooseCpuAction: chooseCpuAction
  });
})(typeof window !== 'undefined' ? window : globalThis);
