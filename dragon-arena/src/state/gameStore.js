import * as dragonsData from '../data/dragons.js';
import * as skillsData from '../data/skills.js';

export const SAVE_KEY = 'dragon_saikyo_3d_save_v1';
export const MAX_TRAINING_TURNS = 12;
export const MAX_ROSTER_SIZE = 12;

const DEFAULT_SETTINGS = {
  muted: false,
  bgmVolume: 0.55,
  sfxVolume: 0.8,
  lowPowerMode: false,
  reduceMotion: false,
  autoBattle: false,
  battleSpeed: 1,
};

// dragons.js と skills.js 間でスキルIDの表記ゆれがある場合の安全な正規化マップ
export const SKILL_ID_ALIASES = {
  abyss_burst: 'dark_pulse',
  blaze_rush: 'blaze_fang',
  chaos_charge: 'berserk_aura',
  dark_breath: 'dark_pulse',
  fang_crush: 'crushing_jaw',
  frost_fang: 'frost_lance',
  gale_breath: 'wind_slash',
  glacier_nova: 'glacier_spike',
  holy_ray: 'holy_beam',
  hydra_regen: 'dragon_heal',
  inferno_flare: 'magma_burst',
  iron_scale: 'guard_scale',
  sky_dive: 'storm_dive',
  spark_breath: 'thunder_breath',
  storm_bolt: 'plasma_bolt',
  tempest_blade: 'gale_wing',
  tyranno_bite: 'crushing_jaw',
  ult_gale_cyclone: 'ult_wyvern_storm',
  ult_glacier_zero: 'ult_frost_zero',
  ult_holy_judgment: 'ult_holy_sanctuary',
  ult_kuzuryu_deluge: 'ult_kuzuryu_flood',
  ult_shadow_eclipse: 'ult_shadow_abyss',
  ult_suiryu_cascade: 'ult_suiryu_maelstrom',
  ult_thunder_emperor: 'ult_thunder_judgment',
  ult_tyranno_meteor: 'ult_rex_cataclysm',
  ult_venom_cataclysm: 'ult_hydra_venom',
};

const FALLBACK_DRAGON = {
  id: 'oryu',
  number: '01',
  name: '応龍',
  kana: 'おうりゅう',
  title: '蒼天を統べる神話の頂点',
  origin: 'myth',
  rarity: 'DIVINE',
  element: 'water',
  subElement: 'thunder',
  archetype: 'eastern_winged',
  headCount: 1,
  scale: 1.15,
  wingSpan: 1.2,
  hasWings: true,
  baseStats: { hp: 520, atk: 118, def: 105, spd: 115, mag: 128 },
  growthRate: { hp: 1.15, atk: 1.1, def: 1.05, spd: 1.12, mag: 1.2 },
  initialSkills: ['dragon_claw', 'aqua_breath', 'sky_dance', 'ult_oryu_tempest'],
  learnableSkills: ['thunder_lance', 'tidal_crush', 'dragon_roar'],
  ultimateSkill: 'ult_oryu_tempest',
  unlockCost: 0,
};

const FALLBACK_TRAININGS = [
  {
    id: 'power',
    name: 'パワー特訓',
    desc: '巨岩を砕き、攻撃力とHPを鍛える。',
    staminaCost: 22,
    statGains: { hp: 20, atk: 18, def: 4, spd: 2, mag: 2 },
    moodDelta: 3,
    animType: 'train_power',
    riskFailBase: 0.06,
    skillLearnChance: 0.22,
  },
  {
    id: 'guard',
    name: 'ガード特訓',
    desc: '滝と落石に耐え抜き、HPと防御力を鍛える。',
    staminaCost: 20,
    statGains: { hp: 32, atk: 4, def: 18, spd: 0, mag: 4 },
    moodDelta: 3,
    animType: 'train_guard',
    riskFailBase: 0.05,
    skillLearnChance: 0.2,
  },
  {
    id: 'speed',
    name: 'スピード特訓',
    desc: '闘技場の上空を全力飛行し、素早さを鍛える。',
    staminaCost: 20,
    statGains: { hp: 14, atk: 6, def: 3, spd: 18, mag: 5 },
    moodDelta: 4,
    animType: 'train_speed',
    riskFailBase: 0.06,
    skillLearnChance: 0.24,
  },
  {
    id: 'breath',
    name: 'ブレス特訓',
    desc: '属性エネルギーを集中させ、ブレスと奥義の威力を鍛える。',
    staminaCost: 22,
    statGains: { hp: 15, atk: 3, def: 4, spd: 4, mag: 20 },
    moodDelta: 4,
    animType: 'train_breath',
    riskFailBase: 0.07,
    skillLearnChance: 0.28,
  },
  {
    id: 'sparring',
    name: '実戦スパーリング',
    desc: '本気の模擬戦で全能力を一気に鍛え上げる。',
    staminaCost: 32,
    statGains: { hp: 28, atk: 14, def: 12, spd: 12, mag: 14 },
    moodDelta: 8,
    animType: 'bite',
    riskFailBase: 0.12,
    skillLearnChance: 0.45,
  },
];

const FALLBACK_FOODS = [
  {
    id: 'normal_meat',
    name: 'ふつうのお肉',
    icon: '🍖',
    desc: 'いつでも無料で食べられる定番のお肉。体力と調子をほどよく回復。',
    cost: 0,
    staminaRecover: 25,
    moodDelta: 10,
    statGains: { hp: 6, atk: 2, def: 2, spd: 2, mag: 2 },
  },
  {
    id: 'prime_steak',
    name: '特上こんがりステーキ',
    icon: '🥩',
    desc: '体力と攻撃力がぐんと伸びるごちそう。',
    cost: 30,
    staminaRecover: 42,
    moodDelta: 18,
    statGains: { hp: 18, atk: 8, def: 6, spd: 4, mag: 4 },
  },
  {
    id: 'element_fruit',
    name: '秘境の属性フルーツ',
    icon: '🍎',
    desc: '魔力と素早さが大きくアップする果実。',
    cost: 60,
    staminaRecover: 38,
    moodDelta: 24,
    statGains: { hp: 14, atk: 5, def: 5, spd: 10, mag: 12 },
  },
  {
    id: 'legend_dragon_meat',
    name: '伝説の竜肉',
    icon: '👑',
    desc: '体力大幅回復＆全能力が劇的に成長する幻の食材！',
    cost: 120,
    staminaRecover: 65,
    moodDelta: 35,
    statGains: { hp: 36, atk: 14, def: 14, spd: 14, mag: 14 },
  },
];

const FALLBACK_EVENTS = [
  {
    id: 'colosseum_cheer',
    title: '観客からの大声援！',
    text: '見学に来たお客さんから大歓声！やる気が最高潮に！',
    icon: '📣',
    type: 'positive',
    weight: 10,
    statGains: { hp: 14, atk: 6, def: 6, spd: 6, mag: 6 },
    staminaDelta: 8,
    moodDelta: 22,
    medalsDelta: 10,
    learnSkill: false,
  },
  {
    id: 'ancient_monolith',
    title: '古代竜の石碑を発見！',
    text: '訓練場の奥で光る石碑を見つけた！古の技のヒントをつかんだぞ！',
    icon: '🪨',
    type: 'rare',
    weight: 7,
    statGains: { hp: 8, atk: 8, def: 4, spd: 4, mag: 10 },
    staminaDelta: 0,
    moodDelta: 12,
    medalsDelta: 0,
    learnSkill: true,
  },
  {
    id: 'secret_hot_spring',
    title: 'ひみつの竜の温泉',
    text: 'ほかほかの温泉で体力も気分もスッキリ回復！',
    icon: '♨️',
    type: 'positive',
    weight: 10,
    statGains: { hp: 24, atk: 0, def: 6, spd: 0, mag: 4 },
    staminaDelta: 28,
    moodDelta: 18,
    medalsDelta: 0,
    learnSkill: false,
  },
];

const STAT_KEYS = ['hp', 'atk', 'def', 'spd', 'mag'];
const STAT_CAPS = { hp: 2600, atk: 520, def: 520, spd: 520, mag: 520 };
const STAT_MINS = { hp: 120, atk: 20, def: 20, spd: 20, mag: 20 };

function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepClone);
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = deepClone(value[key]);
  }
  return out;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function makeUid(prefix = 'drg') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getSafeStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const testKey = '__dragon_store_probe__';
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    // プライベートブラウズやNode実行環境ではインメモリにフォールバック
  }
  return null;
}

function getAllDragonsSafe() {
  if (typeof dragonsData.getAllDragons === 'function') {
    const list = dragonsData.getAllDragons();
    if (Array.isArray(list) && list.length > 0) return list;
  }
  if (Array.isArray(dragonsData.DRAGONS) && dragonsData.DRAGONS.length > 0) {
    return dragonsData.DRAGONS;
  }
  return [FALLBACK_DRAGON];
}

function getDragonSafe(dragonId) {
  if (dragonId && typeof dragonsData.getDragonById === 'function') {
    const found = dragonsData.getDragonById(dragonId);
    if (found) return found;
  }
  const all = getAllDragonsSafe();
  if (dragonId) {
    const byId = all.find((d) => d && d.id === dragonId);
    if (byId) return byId;
  }
  return all[0] || FALLBACK_DRAGON;
}

function hasExactSkill(skillId) {
  if (!skillId || typeof skillId !== 'string') return false;
  return Boolean(skillsData.SKILLS && Object.prototype.hasOwnProperty.call(skillsData.SKILLS, skillId));
}

export function normalizeSkillId(rawId, dragonElement = 'fire') {
  if (!rawId || typeof rawId !== 'string') return 'dragon_claw';
  if (hasExactSkill(rawId)) return rawId;

  const aliased = SKILL_ID_ALIASES[rawId];
  if (aliased && hasExactSkill(aliased)) return aliased;

  // skills.js に完全一致が無い未知IDでも、ID名が奥義/ブレス/バフを示していれば最も近い実在技へ寄せるかそのまま保持
  const skillsMap = skillsData.SKILLS || {};
  const lower = rawId.toLowerCase();
  if (lower.startsWith('ult_')) {
    const byElUlt = Object.values(skillsMap).find((s) => s && s.isUltimate && s.element === dragonElement);
    if (byElUlt) return byElUlt.id;
    if (hasExactSkill('ult_dragon_meteor')) return 'ult_dragon_meteor';
  }
  return rawId;
}

function getSkillObjectSafe(skillId) {
  if (!skillId || typeof skillId !== 'string') return null;
  if (hasExactSkill(skillId)) return skillsData.SKILLS[skillId];
  const aliased = SKILL_ID_ALIASES[skillId];
  if (aliased && hasExactSkill(aliased)) return skillsData.SKILLS[aliased];
  return null;
}

function resolveSkillIdList(rawIds, ultimateId, dragonElement = 'fire') {
  const skillsMap = skillsData.SKILLS || {};
  const knownIds = Object.keys(skillsMap);
  const result = [];

  const pushUnique = (id) => {
    if (!id || typeof id !== 'string') return;
    const norm = normalizeSkillId(id, dragonElement);
    if (!result.includes(norm)) result.push(norm);
  };

  if (Array.isArray(rawIds)) {
    for (const id of rawIds) {
      pushUnique(id);
    }
  }

  const normUlt = ultimateId ? normalizeSkillId(ultimateId, dragonElement) : null;
  if (normUlt && !result.includes(normUlt)) {
    if (result.length >= 4) {
      result[3] = normUlt;
    } else {
      result.push(normUlt);
    }
  }

  // 4枠に満たない場合の安全な補完（属性一致ブレス・基本物理・補助技を優先）
  const elementBreathMap = {
    fire: 'fire_breath',
    water: 'aqua_breath',
    ice: 'ice_breath',
    thunder: 'thunder_breath',
    wind: 'wind_slash',
    light: 'holy_beam',
    dark: 'dark_pulse',
  };
  const fallbackPool = [
    'dragon_claw',
    elementBreathMap[dragonElement] || 'fire_breath',
    'dragon_roar',
    'guard_scale',
    'dragon_bite',
    'ult_dragon_meteor',
  ];
  for (const id of fallbackPool) {
    if (result.length >= 4) break;
    if (knownIds.length === 0 || hasExactSkill(id)) {
      pushUnique(id);
    }
  }
  for (const id of knownIds) {
    if (result.length >= 4) break;
    const sk = skillsMap[id];
    if (sk && !sk.isUltimate) pushUnique(id);
  }
  if (result.length === 0) {
    result.push('dragon_claw', 'fire_breath', 'dragon_roar', 'ult_dragon_meteor');
  }

  return result.slice(0, 4);
}

function getTrainingsSafe() {
  if (Array.isArray(skillsData.TRAININGS) && skillsData.TRAININGS.length > 0) {
    return skillsData.TRAININGS;
  }
  return FALLBACK_TRAININGS;
}

function getFoodsSafe() {
  if (Array.isArray(skillsData.FOODS) && skillsData.FOODS.length > 0) {
    return skillsData.FOODS;
  }
  return FALLBACK_FOODS;
}

function getEventsSafe() {
  if (Array.isArray(skillsData.TRAINING_EVENTS) && skillsData.TRAINING_EVENTS.length > 0) {
    return skillsData.TRAINING_EVENTS;
  }
  return FALLBACK_EVENTS;
}

function getTournamentsSafe() {
  if (Array.isArray(skillsData.TOURNAMENTS) && skillsData.TOURNAMENTS.length > 0) {
    return skillsData.TOURNAMENTS;
  }
  if (skillsData.TOURNAMENTS && typeof skillsData.TOURNAMENTS === 'object') {
    return Object.values(skillsData.TOURNAMENTS);
  }
  return [];
}

function normalizeStats(rawStats, fallbackStats = FALLBACK_DRAGON.baseStats) {
  const out = {};
  for (const key of STAT_KEYS) {
    const val = Number(rawStats?.[key]);
    const base = Number(fallbackStats?.[key] ?? (key === 'hp' ? 450 : 95));
    out[key] = clamp(Math.round(Number.isFinite(val) ? val : base), STAT_MINS[key], STAT_CAPS[key]);
  }
  return out;
}

function computePowerScore(stats) {
  const s = normalizeStats(stats);
  return Math.round(s.hp * 0.35 + s.atk + s.def + s.spd + s.mag);
}

const LEGACY_TOP_RANK = '\u6700\u5f37\u738b';

function normalizeRank(rank) {
  if (rank === LEGACY_TOP_RANK || rank === '星冠') return '星冠';
  if (['D', 'C', 'B', 'A', 'S', 'SS'].includes(rank)) return rank;
  return 'D';
}

function rankOrder(rank) {
  const order = ['D', 'C', 'B', 'A', 'S', 'SS', '星冠'];
  const idx = order.indexOf(normalizeRank(rank));
  return idx >= 0 ? idx : 0;
}

function pickWeighted(items) {
  const total = items.reduce((sum, item) => sum + Math.max(1, Number(item?.weight ?? 10)), 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= Math.max(1, Number(item?.weight ?? 10));
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

export class GameStore {
  constructor() {
    this._storage = getSafeStorage();
    this._memoryBackup = null;
    this.state = this._createDefaultState();
    this.load();
  }

  _getDefaultUnlockedIds() {
    const dragons = getAllDragonsSafe();
    const freeIds = dragons
      .filter((d) => d && d.id && Number(d.unlockCost ?? 0) <= 0)
      .map((d) => d.id);
    if (freeIds.length > 0) return freeIds;
    return [dragons[0]?.id || 'oryu'];
  }

  _createDefaultState() {
    return {
      version: 1,
      medals: 300,
      unlockedIds: this._getDefaultUnlockedIds(),
      roster: [],
      activeTraining: null,
      records: {
        totalBattles: 0,
        wins: 0,
        losses: 0,
        winStreak: 0,
        bestStreak: 0,
        byMode: {
          cpu: { battles: 0, wins: 0 },
          pvp: { battles: 0, wins: 0 },
          spectate: { battles: 0, wins: 0 },
          tournament: { battles: 0, wins: 0 },
        },
        byDragon: {},
      },
      tournamentClears: {},
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  load() {
    const defaults = this._createDefaultState();
    let raw = null;
    try {
      raw = this._storage ? this._storage.getItem(SAVE_KEY) : this._memoryBackup;
    } catch {
      raw = this._memoryBackup;
    }

    if (!raw) {
      this.state = defaults;
      return this.getState();
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        this.state = defaults;
        return this.getState();
      }

      const mergedUnlocked = new Set([
        ...defaults.unlockedIds,
        ...(Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds.filter((id) => typeof id === 'string') : []),
      ]);

      const normalizedByDragon = {};
      if (parsed.records?.byDragon && typeof parsed.records.byDragon === 'object') {
        for (const [dragonId, rec] of Object.entries(parsed.records.byDragon)) {
          if (!rec || typeof rec !== 'object') continue;
          normalizedByDragon[dragonId] = {
            ...rec,
            bestRank: normalizeRank(rec.bestRank),
          };
        }
      }

      const mergedRecords = {
        ...defaults.records,
        ...(parsed.records && typeof parsed.records === 'object' ? parsed.records : {}),
        byMode: {
          ...defaults.records.byMode,
          ...(parsed.records?.byMode && typeof parsed.records.byMode === 'object' ? parsed.records.byMode : {}),
        },
        byDragon: normalizedByDragon,
      };

      const roster = Array.isArray(parsed.roster)
        ? parsed.roster
            .filter((item) => item && typeof item === 'object' && item.dragonId)
            .slice(0, MAX_ROSTER_SIZE)
            .map((item) => this._normalizeRosterEntry(item))
        : [];

      const activeTraining = parsed.activeTraining && typeof parsed.activeTraining === 'object'
        ? this._normalizeActiveTraining(parsed.activeTraining)
        : null;

      this.state = {
        version: 1,
        medals: Math.max(0, Math.floor(Number(parsed.medals ?? defaults.medals) || 0)),
        unlockedIds: Array.from(mergedUnlocked),
        roster,
        activeTraining,
        records: mergedRecords,
        tournamentClears:
          parsed.tournamentClears && typeof parsed.tournamentClears === 'object'
            ? deepClone(parsed.tournamentClears)
            : {},
        settings: this._sanitizeSettings({
          ...DEFAULT_SETTINGS,
          ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        }),
      };
    } catch {
      this.state = defaults;
    }

    return this.getState();
  }

  _normalizeRosterEntry(entry) {
    const dragon = getDragonSafe(entry.dragonId);
    const stats = normalizeStats(entry.stats, dragon.baseStats);
    const ultimateSkill = normalizeSkillId(
      entry.ultimateSkill || dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(entry.skills || dragon.initialSkills, ultimateSkill, dragon.element);
    return {
      uid: entry.uid || makeUid('ros'),
      dragonId: dragon.id,
      name: entry.name || entry.nickname || dragon.name,
      nickname: entry.nickname || entry.name || dragon.name,
      element: entry.element || dragon.element || 'fire',
      subElement: entry.subElement || dragon.subElement || null,
      stats,
      skills,
      ultimateSkill,
      rank: this.computeRank(stats),
      powerScore: computePowerScore(stats),
      turnsCompleted: Number(entry.turnsCompleted ?? MAX_TRAINING_TURNS),
      wins: Math.max(0, Math.floor(Number(entry.wins ?? 0) || 0)),
      losses: Math.max(0, Math.floor(Number(entry.losses ?? 0) || 0)),
      createdAt: Number(entry.createdAt || Date.now()),
    };
  }

  _normalizeActiveTraining(tr) {
    const dragon = getDragonSafe(tr.dragonId);
    const stats = normalizeStats(tr.stats, dragon.baseStats);
    const maxTurns = Math.max(1, Math.floor(Number(tr.maxTurns || MAX_TRAINING_TURNS)));
    const maxStamina = Math.max(50, Math.floor(Number(tr.maxStamina || 100)));
    const ultimateSkill = normalizeSkillId(
      tr.ultimateSkill || dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(tr.skills || dragon.initialSkills, ultimateSkill, dragon.element);
    const rawKnown = Array.isArray(tr.knownSkills)
      ? tr.knownSkills.map((id) => normalizeSkillId(id, dragon.element))
      : [];
    const knownSkills = Array.from(new Set([...rawKnown, ...skills]));
    return {
      uid: tr.uid || makeUid('trn'),
      dragonId: dragon.id,
      nickname: (tr.nickname || '').trim() || dragon.name,
      turn: clamp(Math.floor(Number(tr.turn || 1)), 1, maxTurns),
      maxTurns,
      stamina: clamp(Math.round(Number(tr.stamina ?? maxStamina)), 0, maxStamina),
      maxStamina,
      mood: clamp(Math.round(Number(tr.mood ?? 70)), 0, 100),
      stats,
      skills,
      knownSkills,
      ultimateSkill,
      rank: this.computeRank(stats),
      history: Array.isArray(tr.history) ? tr.history.slice(-30) : [],
      finished: Boolean(tr.finished),
      createdAt: Number(tr.createdAt || Date.now()),
    };
  }

  _sanitizeSettings(raw) {
    const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
    return {
      muted: Boolean(s.muted),
      bgmVolume: clamp(Number(s.bgmVolume ?? DEFAULT_SETTINGS.bgmVolume) || 0, 0, 1),
      sfxVolume: clamp(Number(s.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume) || 0, 0, 1),
      lowPowerMode: Boolean(s.lowPowerMode),
      reduceMotion: Boolean(s.reduceMotion),
      autoBattle: Boolean(s.autoBattle),
      battleSpeed: clamp(Number(s.battleSpeed ?? 1) || 1, 0.5, 3),
    };
  }

  save() {
    const serialized = JSON.stringify(this.state);
    this._memoryBackup = serialized;
    if (!this._storage) return true;
    try {
      this._storage.setItem(SAVE_KEY, serialized);
      return true;
    } catch {
      return false;
    }
  }

  resetSave() {
    this.state = this._createDefaultState();
    this._memoryBackup = null;
    try {
      if (this._storage) this._storage.removeItem(SAVE_KEY);
    } catch {
      // 無視
    }
    this.save();
    return this.getState();
  }

  getState() {
    return deepClone(this.state);
  }

  updateSettings(patch = {}) {
    if (!patch || typeof patch !== 'object') return deepClone(this.state.settings);
    this.state.settings = this._sanitizeSettings({
      ...this.state.settings,
      ...patch,
    });
    this.save();
    return deepClone(this.state.settings);
  }

  isDragonUnlocked(dragonId) {
    const all = getAllDragonsSafe();
    const dragon = all.find((d) => d && d.id === dragonId);
    if (!dragon) return false;
    if (Number(dragon.unlockCost ?? 0) <= 0) return true;
    return this.state.unlockedIds.includes(dragon.id);
  }

  unlockDragon(dragonId) {
    const all = getAllDragonsSafe();
    const dragon = all.find((d) => d && d.id === dragonId);
    if (!dragon) {
      return {
        ok: false,
        reason: 'not_found',
        medals: this.state.medals,
        message: '対象のドラゴンが見つかりません。',
      };
    }

    if (this.state.unlockedIds.includes(dragon.id) || Number(dragon.unlockCost ?? 0) <= 0) {
      if (!this.state.unlockedIds.includes(dragon.id)) {
        this.state.unlockedIds.push(dragon.id);
        this.save();
      }
      return {
        ok: true,
        alreadyUnlocked: true,
        dragonId: dragon.id,
        medals: this.state.medals,
        message: `${dragon.name}はすでに解放済みです！`,
      };
    }

    const cost = Math.max(0, Math.floor(Number(dragon.unlockCost) || 0));
    if (this.state.medals < cost) {
      return {
        ok: false,
        reason: 'insufficient_medals',
        dragonId: dragon.id,
        cost,
        medals: this.state.medals,
        message: `メダルが足りません（必要: ${cost} / 保有: ${this.state.medals}）`,
      };
    }

    this.state.medals -= cost;
    this.state.unlockedIds.push(dragon.id);
    this.save();

    return {
      ok: true,
      unlocked: true,
      dragonId: dragon.id,
      cost,
      medals: this.state.medals,
      message: `${dragon.name}を解放しました！`,
    };
  }

  unlockAllForFree() {
    const all = getAllDragonsSafe();
    const nextSet = new Set(this.state.unlockedIds);
    for (const d of all) {
      if (d && d.id) nextSet.add(d.id);
    }
    this.state.unlockedIds = Array.from(nextSet);
    this.save();
    return {
      ok: true,
      unlockedCount: this.state.unlockedIds.length,
      unlockedIds: [...this.state.unlockedIds],
      message: `全${this.state.unlockedIds.length}体のドラゴンをお試し解放しました！`,
    };
  }

  // ==================== 育成サイクル ====================

  startTraining(dragonId, nickname = '') {
    const dragon = getDragonSafe(dragonId);
    const stats = normalizeStats(dragon.baseStats, FALLBACK_DRAGON.baseStats);
    const ultimateSkill = normalizeSkillId(
      dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(dragon.initialSkills, ultimateSkill, dragon.element);

    const training = {
      uid: makeUid('trn'),
      dragonId: dragon.id,
      nickname: String(nickname || '').trim() || dragon.name,
      turn: 1,
      maxTurns: MAX_TRAINING_TURNS,
      stamina: 100,
      maxStamina: 100,
      mood: 70,
      stats,
      skills,
      knownSkills: [...skills],
      ultimateSkill,
      rank: this.computeRank(stats),
      history: [],
      finished: false,
      createdAt: Date.now(),
    };

    this.state.activeTraining = training;
    this.save();
    return deepClone(training);
  }

  performTraining(trainingId) {
    const tr = this.state.activeTraining;
    if (!tr) {
      return { ok: false, reason: 'no_training', message: '育成中のドラゴンがいません。' };
    }
    if (tr.finished) {
      return {
        ok: false,
        reason: 'already_finished',
        finished: true,
        message: '育成は完了しています！マイドラゴンに登録しよう！',
      };
    }

    if (trainingId === 'rest') {
      return this.performRest();
    }
    if (trainingId === 'feed') {
      return this.performFeed();
    }

    const trainings = getTrainingsSafe();
    const def =
      trainings.find((t) => t && t.id === trainingId) ||
      trainings.find((t) => t && t.id !== 'rest' && t.id !== 'feed') ||
      FALLBACK_TRAININGS[0];

    const dragon = getDragonSafe(tr.dragonId);
    const staminaCost = Math.max(0, Number(def.staminaCost ?? 20));
    const baseFail = clamp(Number(def.riskFailBase ?? 0.08), 0, 0.8);

    // スタミナが低いほど失敗リスク上昇（スタミナ0でも強行自体は可能、休息・無料エサは常に成功）
    let lowStaminaPenalty = 0;
    if (tr.stamina <= 0) {
      lowStaminaPenalty = 0.52;
    } else if (tr.stamina < staminaCost) {
      lowStaminaPenalty = 0.34;
    } else if (tr.stamina < 35) {
      lowStaminaPenalty = 0.16;
    }

    const moodBonus = tr.mood >= 85 ? -0.05 : tr.mood < 35 ? 0.08 : 0;
    const failChance = clamp(baseFail + lowStaminaPenalty + moodBonus, 0.02, 0.78);
    const greatChance = clamp(
      0.16 + (tr.mood >= 80 ? 0.14 : tr.mood >= 60 ? 0.06 : 0) - lowStaminaPenalty * 0.5,
      0.04,
      0.38,
    );

    const roll = Math.random();
    let resultType = 'success';
    if (roll < failChance) {
      resultType = 'fail';
    } else if (roll < failChance + greatChance) {
      resultType = 'great';
    }

    const moodMult = tr.mood >= 85 ? 1.2 : tr.mood >= 60 ? 1.08 : tr.mood >= 35 ? 1.0 : 0.88;
    const resultMult = resultType === 'great' ? 1.45 : resultType === 'success' ? 1.0 : 0;
    const rawGains = def.statGains || { hp: 14, atk: 6, def: 4, spd: 4, mag: 4 };
    const growthRate = dragon.growthRate || {};

    const gains = { hp: 0, atk: 0, def: 0, spd: 0, mag: 0 };
    if (resultType !== 'fail') {
      for (const key of STAT_KEYS) {
        const baseGain = Number(rawGains[key] || 0);
        if (baseGain <= 0) continue;
        const gr = Number(growthRate[key] || 1.0);
        const variance = 0.92 + Math.random() * 0.18;
        const amount = Math.max(1, Math.round(baseGain * gr * moodMult * resultMult * variance));
        const before = tr.stats[key];
        tr.stats[key] = clamp(before + amount, STAT_MINS[key], STAT_CAPS[key]);
        gains[key] = tr.stats[key] - before;
      }
    }

    // スタミナ・調子更新
    const costApplied = resultType === 'fail' ? Math.round(staminaCost * 0.6) : staminaCost;
    tr.stamina = clamp(tr.stamina - costApplied, 0, tr.maxStamina);

    const baseMoodDelta = Number(def.moodDelta ?? 0);
    const moodChange =
      resultType === 'great'
        ? Math.max(8, baseMoodDelta + 8)
        : resultType === 'fail'
          ? -10
          : baseMoodDelta;
    tr.mood = clamp(tr.mood + moodChange, 0, 100);

    // 技習得チェック（成功・大成功時）
    let learnedSkill = null;
    if (resultType !== 'fail') {
      learnedSkill = this._tryLearnSkill(tr, dragon, resultType === 'great', def.skillLearnChance);
    }

    // ランダムイベント発生チェック（イベント経由の技習得にも対応）
    const event = this._tryTriggerTrainingEvent(tr, dragon, 0.28);
    if (!learnedSkill && event?.learnedSkill) {
      learnedSkill = event.learnedSkill;
    }

    const actionTurn = tr.turn;
    const finished = this._advanceTrainingTurn(tr, {
      turn: actionTurn,
      type: 'training',
      id: def.id,
      name: def.name,
      resultType,
      gains: { ...gains },
      learnedSkillId: learnedSkill?.id || null,
      eventId: event?.id || null,
    });

    this.save();

    let message = '';
    if (resultType === 'great') {
      message = `超成功！！「${def.name}」で${tr.nickname}の潜在能力が大きく開花した！`;
    } else if (resultType === 'success') {
      message = `「${def.name}」に成功！${tr.nickname}がたくましく成長した！`;
    } else {
      message =
        tr.stamina <= 10
          ? `つかれて「${def.name}」に失敗…！「きゅうそく」や「無料エサ」で回復しよう！`
          : `惜しくも「${def.name}」に失敗してしまった…次はきっとうまくいく！`;
    }

    return {
      ok: true,
      resultType,
      trainingId: def.id,
      trainingName: def.name,
      animType: def.animType || 'train_power',
      gains,
      staminaAfter: tr.stamina,
      moodAfter: tr.mood,
      learnedSkill,
      event,
      finished,
      message,
      training: deepClone(tr),
    };
  }

  performRest() {
    const tr = this.state.activeTraining;
    if (!tr) {
      return { ok: false, reason: 'no_training', message: '育成中のドラゴンがいません。' };
    }
    if (tr.finished) {
      return {
        ok: false,
        reason: 'already_finished',
        finished: true,
        message: '育成はすでに完了しています！',
      };
    }

    const dragon = getDragonSafe(tr.dragonId);
    const beforeStamina = tr.stamina;
    const recover = 52;
    tr.stamina = clamp(tr.stamina + recover, 0, tr.maxStamina);
    tr.mood = clamp(tr.mood + 14, 0, 100);

    const hpBefore = tr.stats.hp;
    tr.stats.hp = clamp(tr.stats.hp + 10, STAT_MINS.hp, STAT_CAPS.hp);
    const gains = { hp: tr.stats.hp - hpBefore, atk: 0, def: 0, spd: 0, mag: 0 };

    const event = this._tryTriggerTrainingEvent(tr, dragon, 0.16);
    const actionTurn = tr.turn;
    const finished = this._advanceTrainingTurn(tr, {
      turn: actionTurn,
      type: 'rest',
      id: 'rest',
      name: '休息',
      resultType: 'success',
      gains,
      eventId: event?.id || null,
    });

    this.save();

    const restored = tr.stamina - beforeStamina;
    return {
      ok: true,
      resultType: 'success',
      actionType: 'rest',
      animType: 'rest',
      gains,
      staminaRestored: restored,
      staminaAfter: tr.stamina,
      moodAfter: tr.mood,
      learnedSkill: event?.learnedSkill || null,
      event,
      finished,
      message: `${tr.nickname}はゆっくり休んで体力が${restored}回復した！（現在 ${tr.stamina}/${tr.maxStamina}）`,
      training: deepClone(tr),
    };
  }

  performFeed(foodId = null) {
    const tr = this.state.activeTraining;
    if (!tr) {
      return { ok: false, reason: 'no_training', message: '育成中のドラゴンがいません。' };
    }
    if (tr.finished) {
      return {
        ok: false,
        reason: 'already_finished',
        finished: true,
        message: '育成はすでに完了しています！',
      };
    }

    const dragon = getDragonSafe(tr.dragonId);
    const foods = getFoodsSafe();
    const freeFallback =
      foods.find((f) => f && Number(f.cost ?? f.price ?? 0) <= 0) || FALLBACK_FOODS[0];
    const food = (foodId ? foods.find((f) => f && f.id === foodId) : null) || freeFallback;

    const cost = Math.max(0, Math.floor(Number(food.cost ?? food.price ?? 0) || 0));
    if (cost > 0 && this.state.medals < cost) {
      return {
        ok: false,
        reason: 'insufficient_medals',
        cost,
        medals: this.state.medals,
        message: `メダルが足りません（必要: ${cost} / 保有: ${this.state.medals}）。無料エサならいつでもあげられるよ！`,
      };
    }

    if (cost > 0) {
      this.state.medals -= cost;
    }

    // skills.js の staminaRecover を最優先で参照
    const staminaGain = Number(
      food.staminaRecover ?? food.staminaRestore ?? food.staminaGain ?? food.stamina ?? 25,
    );
    const moodGain = Number(food.moodDelta ?? food.moodGain ?? 12);
    const rawGains = food.statGains || food.stats || { hp: 8, atk: 2, def: 2, spd: 2, mag: 2 };

    tr.stamina = clamp(tr.stamina + staminaGain, 0, tr.maxStamina);
    tr.mood = clamp(tr.mood + moodGain, 0, 100);

    const gains = { hp: 0, atk: 0, def: 0, spd: 0, mag: 0 };
    for (const key of STAT_KEYS) {
      const add = Math.round(Number(rawGains[key] || 0));
      if (add <= 0) continue;
      const before = tr.stats[key];
      tr.stats[key] = clamp(before + add, STAT_MINS[key], STAT_CAPS[key]);
      gains[key] = tr.stats[key] - before;
    }

    const event = this._tryTriggerTrainingEvent(tr, dragon, 0.18);
    const actionTurn = tr.turn;
    const finished = this._advanceTrainingTurn(tr, {
      turn: actionTurn,
      type: 'feed',
      id: food.id,
      name: food.name,
      resultType: cost >= 60 ? 'great' : 'success',
      gains,
      cost,
      eventId: event?.id || null,
    });

    this.save();

    return {
      ok: true,
      resultType: cost >= 60 ? 'great' : 'success',
      actionType: 'feed',
      animType: food.animType || 'happy',
      food: deepClone(food),
      cost,
      medalsAfter: this.state.medals,
      gains,
      staminaAfter: tr.stamina,
      moodAfter: tr.mood,
      learnedSkill: event?.learnedSkill || null,
      event,
      finished,
      message: `${tr.nickname}は「${food.name}」をペロリとたいらげた！体力と調子がアップ！`,
      training: deepClone(tr),
    };
  }

  _tryLearnSkill(tr, dragon, isGreat, baseLearnChance = null, forceLearn = false) {
    const rawLearnables = Array.isArray(dragon.learnableSkills) ? dragon.learnableSkills : [];
    const normalized = rawLearnables.map((id) => normalizeSkillId(id, dragon.element));
    const candidates = normalized.filter((id) => id && !tr.knownSkills.includes(id));
    if (candidates.length === 0) return null;

    if (!forceLearn) {
      const milestone = tr.turn === 3 || tr.turn === 6 || tr.turn === 9 || tr.turn === 11;
      const base = Number.isFinite(Number(baseLearnChance)) ? Number(baseLearnChance) : 0.24;
      const chance = clamp(base + (isGreat ? 0.25 : 0) + (milestone ? 0.18 : 0), 0.1, 0.85);
      if (Math.random() > chance) return null;
    }

    const pickedId = candidates[0];
    tr.knownSkills.push(pickedId);
    if (tr.skills.length < 4 && !tr.skills.includes(pickedId)) {
      tr.skills.push(pickedId);
    }

    const skillObj = getSkillObjectSafe(pickedId);
    return {
      id: pickedId,
      name: skillObj?.name || pickedId,
      description: skillObj?.description || '特訓の成果で新たな技を習得した！',
      autoEquipped: tr.skills.includes(pickedId),
    };
  }

  _tryTriggerTrainingEvent(tr, dragon, probability = 0.25) {
    if (Math.random() > probability) return null;
    const events = getEventsSafe();
    if (!events.length) return null;

    const lastEventId = tr.history.length > 0 ? tr.history[tr.history.length - 1].eventId : null;
    const pool = events.length > 1 ? events.filter((e) => e && e.id !== lastEventId) : events;
    const ev = pickWeighted(pool);
    if (!ev) return null;

    const appliedGains = { hp: 0, atk: 0, def: 0, spd: 0, mag: 0 };
    const evStats = ev.statGains || ev.effects?.stats || ev.stats || {};
    for (const key of STAT_KEYS) {
      const delta = Math.round(Number(evStats[key] || 0));
      if (delta === 0) continue;
      const before = tr.stats[key];
      tr.stats[key] = clamp(before + delta, STAT_MINS[key], STAT_CAPS[key]);
      appliedGains[key] = tr.stats[key] - before;
    }

    const stDelta = Math.round(Number(ev.staminaDelta ?? ev.effects?.stamina ?? 0));
    if (stDelta !== 0) {
      tr.stamina = clamp(tr.stamina + stDelta, 0, tr.maxStamina);
    }

    const mdDelta = Math.round(Number(ev.moodDelta ?? ev.effects?.mood ?? 0));
    if (mdDelta !== 0) {
      tr.mood = clamp(tr.mood + mdDelta, 0, 100);
    }

    const medalsDelta = Math.max(
      0,
      Math.round(Number(ev.medalsDelta ?? ev.medalGain ?? ev.effects?.medals ?? 0)),
    );
    if (medalsDelta > 0) {
      this.state.medals += medalsDelta;
    }

    let learnedSkill = null;
    if (ev.learnSkill) {
      learnedSkill = this._tryLearnSkill(tr, dragon, true, 1.0, true);
    }

    const text = ev.text || ev.description || ev.desc || '';
    return {
      id: ev.id || 'event',
      title: ev.title || ev.name || '特訓イベント発生！',
      text,
      description: text,
      icon: ev.icon || '✨',
      type: ev.type || 'positive',
      gains: appliedGains,
      staminaDelta: stDelta,
      moodDelta: mdDelta,
      medalsDelta,
      medalGain: medalsDelta,
      learnedSkill,
    };
  }

  _advanceTrainingTurn(tr, historyEntry) {
    tr.history.push(historyEntry);
    tr.rank = this.computeRank(tr.stats);

    if (tr.turn >= tr.maxTurns) {
      tr.finished = true;
      return true;
    }
    tr.turn += 1;
    return false;
  }

  equipSkill(slotIndex, skillId) {
    const tr = this.state.activeTraining;
    if (!tr) {
      return { ok: false, message: '育成中のドラゴンがいません。' };
    }
    const idx = Number(slotIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
      return { ok: false, message: '技スロットは0〜3を指定してください。' };
    }
    if (!skillId || typeof skillId !== 'string') {
      return { ok: false, message: 'スキルIDが不正です。' };
    }

    const dragon = getDragonSafe(tr.dragonId);
    const normId = normalizeSkillId(skillId, dragon.element);

    const existingIdx = tr.skills.indexOf(normId);
    if (existingIdx !== -1 && existingIdx !== idx) {
      const prev = tr.skills[idx];
      tr.skills[idx] = normId;
      if (prev) {
        tr.skills[existingIdx] = prev;
      } else {
        tr.skills.splice(existingIdx, 1);
      }
    } else {
      tr.skills[idx] = normId;
    }

    if (!tr.knownSkills.includes(normId)) {
      tr.knownSkills.push(normId);
    }

    const skillObj = getSkillObjectSafe(normId);
    if (skillObj?.isUltimate) {
      tr.ultimateSkill = normId;
    }

    this.save();
    return {
      ok: true,
      skills: [...tr.skills],
      training: deepClone(tr),
    };
  }

  finishTrainingAndRegister() {
    const tr = this.state.activeTraining;
    if (!tr) return null;

    const dragon = getDragonSafe(tr.dragonId);
    const rank = this.computeRank(tr.stats);
    const powerScore = computePowerScore(tr.stats);
    const ultimateSkill = normalizeSkillId(
      tr.ultimateSkill || dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );

    const registered = {
      uid: tr.uid || makeUid('ros'),
      dragonId: dragon.id,
      name: tr.nickname || dragon.name,
      nickname: tr.nickname || dragon.name,
      element: dragon.element || 'fire',
      subElement: dragon.subElement || null,
      stats: { ...tr.stats },
      skills: resolveSkillIdList(tr.skills, ultimateSkill, dragon.element),
      ultimateSkill,
      rank,
      powerScore,
      turnsCompleted: tr.history.length,
      wins: 0,
      losses: 0,
      createdAt: Date.now(),
    };

    // 殿堂入りリスト先頭へ登録（上限 MAX_ROSTER_SIZE = 12）
    this.state.roster = [
      registered,
      ...this.state.roster.filter((r) => r.uid !== registered.uid),
    ].slice(0, MAX_ROSTER_SIZE);

    const rec = this._ensureDragonRecord(dragon.id);
    rec.bestRank = normalizeRank(rec.bestRank);
    rec.trainedCount += 1;
    if (rankOrder(rank) > rankOrder(rec.bestRank)) {
      rec.bestRank = rank;
    }
    rec.bestPower = Math.max(rec.bestPower, powerScore);

    const rankMedals = { D: 30, C: 40, B: 50, A: 65, S: 85, SS: 110, 星冠: 150 };
    this.state.medals += rankMedals[rank] || 40;

    this.state.activeTraining = null;
    this.save();
    return deepClone(registered);
  }

  removeRosterDragon(uid) {
    const before = this.state.roster.length;
    this.state.roster = this.state.roster.filter((d) => d.uid !== uid);
    if (this.state.roster.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  // ==================== バトル用ファイター生成 ====================

  createFighterFromSpecies(dragonId, powerScale = 1.0, customName = null) {
    const dragon = getDragonSafe(dragonId);
    const scale = clamp(Number(powerScale) || 1.0, 0.4, 3.0);
    const base = normalizeStats(dragon.baseStats, FALLBACK_DRAGON.baseStats);

    const stats = {};
    for (const key of STAT_KEYS) {
      stats[key] = clamp(Math.round(base[key] * scale), STAT_MINS[key], STAT_CAPS[key]);
    }

    const ultimateSkill = normalizeSkillId(
      dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(dragon.initialSkills, ultimateSkill, dragon.element);

    return {
      uid: makeUid('fgt'),
      dragonId: dragon.id,
      name: customName || dragon.name,
      element: dragon.element || 'fire',
      subElement: dragon.subElement || null,
      stats,
      skills,
      ultimateSkill,
      rank: this.computeRank(stats),
      isBoss: scale >= 1.35,
    };
  }

  createFighterFromRoster(uid) {
    const entry =
      this.state.roster.find((r) => r.uid === uid) ||
      this.state.roster[0] ||
      null;
    if (!entry) {
      return this.createFighterFromSpecies('oryu', 1.0);
    }

    const dragon = getDragonSafe(entry.dragonId);
    const stats = normalizeStats(entry.stats, dragon.baseStats);
    const ultimateSkill = normalizeSkillId(
      entry.ultimateSkill || dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(entry.skills, ultimateSkill, dragon.element);

    return {
      uid: entry.uid,
      dragonId: entry.dragonId,
      name: entry.name || entry.nickname || dragon.name,
      element: entry.element || dragon.element || 'fire',
      subElement: entry.subElement || dragon.subElement || null,
      stats,
      skills,
      ultimateSkill,
      rank: this.computeRank(stats),
      isBoss: false,
    };
  }

  createFighterFromActiveTraining() {
    const tr = this.state.activeTraining;
    if (!tr) {
      if (this.state.roster.length > 0) {
        return this.createFighterFromRoster(this.state.roster[0].uid);
      }
      return this.createFighterFromSpecies('oryu', 1.0);
    }

    const dragon = getDragonSafe(tr.dragonId);
    const stats = normalizeStats(tr.stats, dragon.baseStats);
    const ultimateSkill = normalizeSkillId(
      tr.ultimateSkill || dragon.ultimateSkill || 'ult_dragon_meteor',
      dragon.element,
    );
    const skills = resolveSkillIdList(tr.skills, ultimateSkill, dragon.element);

    return {
      uid: tr.uid,
      dragonId: tr.dragonId,
      name: tr.nickname || dragon.name,
      element: dragon.element || 'fire',
      subElement: dragon.subElement || null,
      stats,
      skills,
      ultimateSkill,
      rank: this.computeRank(stats),
      isBoss: false,
    };
  }

  // ==================== 戦績・トーナメント・ランク ====================

  _ensureDragonRecord(dragonId) {
    if (!this.state.records.byDragon[dragonId]) {
      this.state.records.byDragon[dragonId] = {
        battles: 0,
        wins: 0,
        losses: 0,
        trainedCount: 0,
        bestRank: 'D',
        bestPower: 0,
      };
    }
    return this.state.records.byDragon[dragonId];
  }

  recordBattleResult({
    mode = 'cpu',
    won = false,
    playerDragonId = null,
    enemyDragonId = null,
    tournamentId = null,
    roundIndex = null,
    rewardMedals = 0,
    rosterUid = null,
  } = {}) {
    const safeMode = ['cpu', 'pvp', 'spectate', 'tournament'].includes(mode) ? mode : 'cpu';
    const rec = this.state.records;

    rec.totalBattles += 1;
    if (!rec.byMode[safeMode]) {
      rec.byMode[safeMode] = { battles: 0, wins: 0 };
    }
    rec.byMode[safeMode].battles += 1;

    if (safeMode !== 'spectate') {
      if (won) {
        rec.wins += 1;
        rec.byMode[safeMode].wins += 1;
        rec.winStreak += 1;
        rec.bestStreak = Math.max(rec.bestStreak, rec.winStreak);
      } else {
        rec.losses += 1;
        rec.winStreak = 0;
      }
    } else if (won) {
      rec.byMode[safeMode].wins += 1;
    }

    if (playerDragonId) {
      const dRec = this._ensureDragonRecord(playerDragonId);
      dRec.battles += 1;
      if (won) dRec.wins += 1;
      else dRec.losses += 1;
    }

    if (rosterUid) {
      const target = this.state.roster.find((r) => r.uid === rosterUid);
      if (target) {
        if (won) target.wins = (target.wins || 0) + 1;
        else target.losses = (target.losses || 0) + 1;
      }
    }

    const addMedals = Math.max(0, Math.floor(Number(rewardMedals) || 0));
    if (addMedals > 0) {
      this.state.medals += addMedals;
    }

    if (tournamentId && won) {
      const prev = this.state.tournamentClears[tournamentId] || {
        clears: 0,
        bestRound: -1,
        clearedAt: null,
      };
      const rIdx = Number.isFinite(Number(roundIndex)) ? Math.floor(Number(roundIndex)) : 0;
      prev.bestRound = Math.max(prev.bestRound, rIdx);

      const tournaments = getTournamentsSafe();
      const tDef = tournaments.find((t) => t && t.id === tournamentId);
      const totalRounds = Array.isArray(tDef?.rounds) ? tDef.rounds.length : null;
      if (totalRounds !== null && rIdx >= totalRounds - 1) {
        prev.clears += 1;
        prev.clearedAt = Date.now();
      }
      this.state.tournamentClears[tournamentId] = prev;
    }

    this.save();
    return {
      ok: true,
      mode: safeMode,
      won: Boolean(won),
      enemyDragonId,
      rewardMedals: addMedals,
      medals: this.state.medals,
      records: deepClone(this.state.records),
      tournamentClears: deepClone(this.state.tournamentClears),
    };
  }

  computeRank(stats) {
    const score = computePowerScore(stats);
    if (score >= 1080) return '星冠';
    if (score >= 950) return 'SS';
    if (score >= 830) return 'S';
    if (score >= 720) return 'A';
    if (score >= 620) return 'B';
    if (score >= 530) return 'C';
    return 'D';
  }
}

export default GameStore;
