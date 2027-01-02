import * as skillsData from '../data/skills.js';

const VALID_ELEMENTS = ['fire', 'water', 'ice', 'thunder', 'wind', 'light', 'dark'];

// dragons.js と skills.js 間の未存在・表記ゆれスキルIDを安全に解決するエイリアス表
const SKILL_ID_ALIASES = {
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

// 契約準拠のフォールバック属性相性表:
// 炎 > 氷 > 風 > 雷 > 水 > 炎（5すくみ）＋ 光 ⇔ 闇（相互1.35）
const FALLBACK_ELEMENT_CHART = {
  fire:    { ice: 1.35, water: 0.75 },
  ice:     { wind: 1.35, fire: 0.75 },
  wind:    { thunder: 1.35, ice: 0.75 },
  thunder: { water: 1.35, wind: 0.75 },
  water:   { fire: 1.35, thunder: 0.75 },
  light:   { dark: 1.35 },
  dark:    { light: 1.35 },
};

const STATUS_META = {
  burn:     { name: 'やけど',     isBuff: false, defaultTurns: 2, defaultValue: 0.07 },
  poison:   { name: 'どく',       isBuff: false, defaultTurns: 3, defaultValue: 0.09 },
  freeze:   { name: 'こおり',     isBuff: false, defaultTurns: 1, defaultValue: 1.0 },
  paralyze: { name: 'まひ',       isBuff: false, defaultTurns: 2, defaultValue: 0.25 },
  atkUp:    { name: 'こうげきUP', isBuff: true,  defaultTurns: 3, defaultValue: 0.25 },
  defUp:    { name: 'ぼうぎょUP', isBuff: true,  defaultTurns: 3, defaultValue: 0.25 },
  spdUp:    { name: 'すばやさUP', isBuff: true,  defaultTurns: 3, defaultValue: 0.25 },
  heal:     { name: 'かいふく',   isBuff: true,  defaultTurns: 1, defaultValue: 0.26 },
};

const ELEMENT_JA = {
  fire: '炎',
  water: '水',
  ice: '氷',
  thunder: '雷',
  wind: '風',
  light: '光',
  dark: '闇',
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function normalizeElement(el) {
  if (typeof el === 'string' && VALID_ELEMENTS.includes(el)) return el;
  return 'fire';
}

function getElementMultiplierSafe(atkEl, defEl) {
  if (!atkEl || atkEl === 'neutral' || !defEl) return 1.0;
  if (typeof skillsData.getElementMultiplier === 'function') {
    const m = Number(skillsData.getElementMultiplier(atkEl, defEl));
    if (Number.isFinite(m) && m > 0) return m;
  }
  if (skillsData.ELEMENT_CHART && skillsData.ELEMENT_CHART[atkEl]) {
    const m = Number(skillsData.ELEMENT_CHART[atkEl][defEl]);
    if (Number.isFinite(m) && m > 0) return m;
  }
  return FALLBACK_ELEMENT_CHART[atkEl]?.[defEl] ?? 1.0;
}

function getEffectivenessLabelSafe(mult) {
  if (typeof skillsData.getEffectivenessLabel === 'function') {
    const label = skillsData.getEffectivenessLabel(mult);
    if (typeof label === 'string') return label;
  }
  if (mult >= 1.2) return 'ばつぐん！';
  if (mult > 0 && mult <= 0.85) return 'いまひとつ...';
  return '';
}

function lookupExactSkill(skillId) {
  if (!skillId || typeof skillId !== 'string') return null;
  const map = skillsData.SKILLS;
  if (map && Object.prototype.hasOwnProperty.call(map, skillId)) {
    return map[skillId];
  }
  const aliased = SKILL_ID_ALIASES[skillId];
  if (aliased && map && Object.prototype.hasOwnProperty.call(map, aliased)) {
    return map[aliased];
  }
  return null;
}

function buildFallbackSkill(skillId, ownerElement) {
  const id = typeof skillId === 'string' && skillId.trim() ? skillId.trim() : 'dragon_claw';
  const lower = id.toLowerCase();
  const el = normalizeElement(ownerElement);
  const elJa = ELEMENT_JA[el] || '竜';

  if (lower.startsWith('ult_') || lower.includes('ultimate') || lower.includes('nova') || lower.includes('tempest')) {
    return {
      id,
      name: `${elJa}帝・超必殺奥義`,
      element: el,
      category: 'ultimate',
      power: 165,
      accuracy: 100,
      cooldown: 0,
      isUltimate: true,
      animType: 'ultimate',
      vfxType: 'nova',
      statusEffect: null,
      description: 'すべての竜気を解き放つ究極の一撃！',
    };
  }

  if (lower.includes('heal') || lower.includes('regen') || lower.includes('recover') || lower.includes('bless')) {
    return {
      id,
      name: '竜脈再生',
      element: el,
      category: 'buff',
      power: 0,
      accuracy: 100,
      cooldown: 2,
      isUltimate: false,
      animType: 'roar',
      vfxType: 'buff',
      statusEffect: { type: 'heal', chance: 1.0, turns: 1, value: 0.28 },
      description: '竜の生命力を呼び起こし、HPを大きく回復する。',
    };
  }

  if (lower.includes('roar') || lower.includes('dance') || lower.includes('guard') || lower.includes('aura') || lower.includes('scale') || lower.includes('charge')) {
    const buffType = lower.includes('guard') || lower.includes('scale')
      ? 'defUp'
      : lower.includes('dance') || lower.includes('wind')
        ? 'spdUp'
        : 'atkUp';
    const buffName = buffType === 'defUp' ? '鋼鱗の構え' : buffType === 'spdUp' ? '天翔の舞' : '覇王の咆哮';
    return {
      id,
      name: buffName,
      element: el,
      category: 'buff',
      power: 0,
      accuracy: 100,
      cooldown: 2,
      isUltimate: false,
      animType: 'roar',
      vfxType: 'buff',
      statusEffect: { type: buffType, chance: 1.0, turns: 3, value: 0.25 },
      description: '咆哮で闘気を高め、能力を引き上げる。',
    };
  }

  if (lower.includes('breath') || lower.includes('beam') || lower.includes('storm') || lower.includes('lance') || lower.includes('flame') || lower.includes('frost') || lower.includes('thunder') || lower.includes('ray') || lower.includes('flare') || lower.includes('bolt')) {
    const statusByEl = {
      fire: { type: 'burn', chance: 0.28, turns: 2, value: 0.07 },
      ice: { type: 'freeze', chance: 0.22, turns: 1, value: 1.0 },
      thunder: { type: 'paralyze', chance: 0.28, turns: 2, value: 0.25 },
      dark: { type: 'poison', chance: 0.28, turns: 3, value: 0.09 },
    };
    return {
      id,
      name: `${elJa}のドラゴンブレス`,
      element: el,
      category: 'breath',
      power: 92,
      accuracy: 92,
      cooldown: 1,
      isUltimate: false,
      animType: 'breath',
      vfxType: 'breath',
      statusEffect: statusByEl[el] || null,
      description: `${elJa}のエネルギーを口から放つ強力なブレス攻撃。`,
    };
  }

  const isTail = lower.includes('tail') || lower.includes('crush') || lower.includes('whip');
  const isBite = lower.includes('bite') || lower.includes('fang') || lower.includes('jaw');
  return {
    id,
    name: isTail ? '尾のなぎ払い' : isBite ? 'ドラゴンファング' : '竜爪の一閃',
    element: 'neutral',
    category: 'physical',
    power: 74,
    accuracy: 96,
    cooldown: 0,
    isUltimate: false,
    animType: isTail ? 'tail' : isBite ? 'bite' : 'claw',
    vfxType: isTail ? 'impact' : 'slash',
    statusEffect: null,
    description: '鋭い牙と爪で切り裂く力強い近接攻撃。',
  };
}

function resolveSkillSafe(rawSkill, ownerElement) {
  const skillId = typeof rawSkill === 'string' ? rawSkill : rawSkill?.id;
  let found = null;
  if (typeof rawSkill === 'object' && rawSkill && rawSkill.name && rawSkill.category) {
    found = rawSkill;
  } else if (skillId) {
    // getSkillById は未存在IDを dragon_claw へ落とすため、まず SKILLS 実在定義・エイリアスを優先参照
    found = lookupExactSkill(skillId);
  }

  const base = found ? { ...found } : buildFallbackSkill(skillId, ownerElement);
  const resolvedElement =
    base.element === 'self'
      ? normalizeElement(ownerElement)
      : base.element === 'neutral'
        ? 'neutral'
        : normalizeElement(base.element || ownerElement);

  const isUltimate = Boolean(base.isUltimate || base.category === 'ultimate');
  const category = isUltimate
    ? 'ultimate'
    : ['physical', 'breath', 'buff', 'ultimate'].includes(base.category)
      ? base.category
      : Number(base.power || 0) <= 0
        ? 'buff'
        : 'physical';

  return {
    id: base.id || skillId || 'dragon_claw',
    name: base.name || '竜爪の一閃',
    element: resolvedElement,
    category,
    power: Math.max(0, Number(base.power ?? (category === 'buff' ? 0 : isUltimate ? 165 : 75))),
    accuracy: clamp(Number(base.accuracy ?? (category === 'buff' || isUltimate ? 100 : 95)), 10, 100),
    cooldown: Math.max(0, Math.floor(Number(base.cooldown ?? 0))),
    isUltimate,
    animType:
      base.animType ||
      (isUltimate ? 'ultimate' : category === 'breath' ? 'breath' : category === 'buff' ? 'roar' : 'claw'),
    vfxType:
      base.vfxType ||
      (isUltimate ? 'nova' : category === 'breath' ? 'breath' : category === 'buff' ? 'buff' : 'slash'),
    statusEffect: base.statusEffect ? { ...base.statusEffect } : null,
    description: base.description || '',
    damageType: base.damageType || null,
  };
}

function normalizeFighter(input, side) {
  const f = input && typeof input === 'object' ? input : {};
  const element = normalizeElement(f.element);
  const rawStats = f.stats || {};
  const maxHp = Math.max(100, Math.round(Number(rawStats.hp ?? f.maxHp ?? 460)));
  const atk = Math.max(20, Math.round(Number(rawStats.atk ?? f.atk ?? 100)));
  const def = Math.max(20, Math.round(Number(rawStats.def ?? f.def ?? 95)));
  const spd = Math.max(20, Math.round(Number(rawStats.spd ?? f.spd ?? 95)));
  const mag = Math.max(20, Math.round(Number(rawStats.mag ?? f.mag ?? 100)));

  const rawSkillIds = Array.isArray(f.skills) && f.skills.length > 0
    ? [...f.skills]
    : ['dragon_claw', `${element}_breath`, 'dragon_roar', f.ultimateSkill || 'ult_dragon_meteor'];

  const resolvedSkills = [];
  const seen = new Set();
  for (const s of rawSkillIds) {
    const sk = resolveSkillSafe(s, element);
    if (!seen.has(sk.id)) {
      seen.add(sk.id);
      resolvedSkills.push(sk);
    }
  }

  // 通常攻撃（CD=0かつ非奥義）が最低1つは存在するよう保証（詰み防止）
  const hasAlwaysUsable = resolvedSkills.some((sk) => !sk.isUltimate && sk.cooldown === 0);
  if (!hasAlwaysUsable) {
    resolvedSkills.unshift(resolveSkillSafe('dragon_claw', element));
  }

  // 奥義が1つも無ければ追加
  if (!resolvedSkills.some((sk) => sk.isUltimate)) {
    const ultSkill = resolveSkillSafe(f.ultimateSkill || 'ult_dragon_meteor', element);
    ultSkill.isUltimate = true;
    ultSkill.category = 'ultimate';
    if (resolvedSkills.length >= 4) {
      resolvedSkills[3] = ultSkill;
    } else {
      resolvedSkills.push(ultSkill);
    }
  }

  const finalSkills = resolvedSkills.slice(0, 4);
  const ultObj = finalSkills.find((sk) => sk.isUltimate);

  return {
    side,
    uid: f.uid || `fighter_${side}`,
    dragonId: f.dragonId || 'oryu',
    name: f.name || (side === 0 ? 'プレイヤー1' : 'プレイヤー2'),
    element,
    maxHp,
    hp: maxHp,
    atk,
    def,
    spd,
    mag,
    ultGauge: 0,
    statuses: [],
    cooldowns: {},
    skills: finalSkills,
    ultimateSkill: ultObj ? ultObj.id : 'ult_dragon_meteor',
    rank: f.rank || 'B',
    isBoss: Boolean(f.isBoss),
  };
}

function getEffectiveStats(fighter) {
  let atkMult = 1.0;
  let defMult = 1.0;
  let spdMult = 1.0;

  for (const st of fighter.statuses) {
    const val = Number(st.value ?? STATUS_META[st.type]?.defaultValue ?? 0.25);
    if (st.type === 'atkUp') atkMult += val;
    if (st.type === 'defUp') defMult += val;
    if (st.type === 'spdUp') spdMult += val;
    if (st.type === 'burn') atkMult *= 0.9;
    if (st.type === 'paralyze') spdMult *= 0.75;
  }

  return {
    atk: Math.max(10, fighter.atk * atkMult),
    def: Math.max(10, fighter.def * defMult),
    spd: Math.max(10, fighter.spd * spdMult),
    mag: Math.max(10, fighter.mag * (1 + (atkMult > 1 ? (atkMult - 1) * 0.5 : 0))),
  };
}

function applyOrRefreshStatus(target, effect) {
  if (!effect || !effect.type) return null;
  const meta = STATUS_META[effect.type];
  if (!meta) return null;

  const turns = Math.max(1, Math.floor(Number(effect.turns ?? meta.defaultTurns)));
  const rawValue = Number(effect.value);
  const value = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : meta.defaultValue;

  if (effect.type === 'heal') {
    const healAmount = Math.max(15, Math.round(target.maxHp * clamp(value, 0.05, 0.75)));
    const before = target.hp;
    target.hp = clamp(target.hp + healAmount, 0, target.maxHp);
    const actualHeal = target.hp - before;

    if (turns > 1) {
      const existing = target.statuses.find((s) => s.type === 'heal');
      if (existing) {
        existing.turns = Math.max(existing.turns, turns - 1);
      } else {
        target.statuses.push({
          type: 'heal',
          name: 'リジェネ',
          turns: turns - 1,
          value: Math.min(0.12, value * 0.5),
          isBuff: true,
        });
      }
    }
    return { type: 'heal', name: meta.name, turns, value, healAmount: actualHeal };
  }

  const existing = target.statuses.find((s) => s.type === effect.type);
  if (existing) {
    existing.turns = Math.max(existing.turns, turns);
    existing.value = Math.max(existing.value, value);
  } else {
    target.statuses.push({
      type: effect.type,
      name: meta.name,
      turns,
      value,
      isBuff: meta.isBuff,
    });
  }
  return { type: effect.type, name: meta.name, turns, value, isBuff: meta.isBuff };
}

function cloneFighterState(f) {
  return {
    side: f.side,
    uid: f.uid,
    dragonId: f.dragonId,
    name: f.name,
    element: f.element,
    maxHp: f.maxHp,
    hp: f.hp,
    atk: f.atk,
    def: f.def,
    spd: f.spd,
    mag: f.mag,
    ultGauge: f.ultGauge,
    statuses: f.statuses.map((s) => ({ ...s })),
    cooldowns: { ...f.cooldowns },
    skills: f.skills.map((sk) => ({ ...sk, statusEffect: sk.statusEffect ? { ...sk.statusEffect } : null })),
    ultimateSkill: f.ultimateSkill,
    rank: f.rank,
    isBoss: f.isBoss,
  };
}

export class BattleEngine {
  constructor({ p1, p2, mode = 'cpu', onEvent = () => {} } = {}) {
    this.mode = ['cpu', 'pvp', 'spectate', 'tournament'].includes(mode) ? mode : 'cpu';
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};

    this.fighters = [normalizeFighter(p1, 0), normalizeFighter(p2, 1)];
    this.turn = 0;
    this.activeSide = 0;
    this.phase = 'ready'; // 'ready' | 'select' | 'animating' | 'ended'
    this.winner = null;
    this.log = [];
    this._roundOrder = [0, 1];
    this._roundStep = 0;
  }

  _emit(type, payload = {}) {
    try {
      this.onEvent({ type, ...payload, snapshot: this.getSnapshot() });
    } catch {
      // リスナー側の例外でエンジンを止めない
    }
  }

  _pushLog(text) {
    if (!text) return;
    this.log.push({ turn: this.turn, text, timestamp: Date.now() });
    if (this.log.length > 60) {
      this.log.shift();
    }
  }

  isAiControlled(side) {
    if (this.mode === 'spectate') return true;
    if (this.mode === 'pvp') return false;
    return side === 1;
  }

  getSnapshot() {
    return {
      mode: this.mode,
      turn: this.turn,
      activeSide: this.activeSide,
      phase: this.phase,
      winner: this.winner,
      isAiTurn: this.isAiControlled(this.activeSide),
      fighters: [cloneFighterState(this.fighters[0]), cloneFighterState(this.fighters[1])],
      log: this.log.map((l) => ({ ...l })),
    };
  }

  _computeRoundOrder() {
    const s0 = getEffectiveStats(this.fighters[0]).spd;
    const s1 = getEffectiveStats(this.fighters[1]).spd;
    if (s0 > s1) return [0, 1];
    if (s1 > s0) return [1, 0];
    return Math.random() < 0.5 ? [0, 1] : [1, 0];
  }

  start() {
    this.turn = 1;
    this.winner = null;
    this.log = [];
    this._roundOrder = this._computeRoundOrder();
    this._roundStep = 0;
    this.activeSide = this._roundOrder[0];
    this.phase = 'select';

    const first = this.fighters[this.activeSide];
    this._pushLog(`バトル開始！素早さに勝る${first.name}が先手を取った！`);
    const snap = this.getSnapshot();
    this._emit('battle_start', { firstSide: this.activeSide });
    return snap;
  }

  getAvailableSkills(side) {
    const fighter = this.fighters[side];
    if (!fighter) return [];

    return fighter.skills.map((skill) => {
      const cd = Math.max(0, Math.floor(Number(fighter.cooldowns[skill.id] || 0)));
      let usable = true;
      let reason = '';

      if (skill.isUltimate && fighter.ultGauge < 100) {
        usable = false;
        reason = `奥義ゲージ不足 (${fighter.ultGauge}/100)`;
      } else if (cd > 0) {
        usable = false;
        reason = `再使用まであと${cd}ターン`;
      }

      return {
        ...skill,
        statusEffect: skill.statusEffect ? { ...skill.statusEffect } : null,
        cooldownRemaining: cd,
        usable,
        reason,
      };
    });
  }

  _estimateDamage(attacker, defender, skill, timingMult = 1.0) {
    if (skill.category === 'buff' || skill.power <= 0) {
      return { expectedDamage: 0, effectivenessMult: 1.0 };
    }

    const atkStats = getEffectiveStats(attacker);
    const defStats = getEffectiveStats(defender);
    const skillEl = skill.element === 'self' ? attacker.element : skill.element;
    const effectivenessMult = getElementMultiplierSafe(skillEl, defender.element);
    const stab = skillEl !== 'neutral' && skillEl === attacker.element ? 1.1 : 1.0;

    let ratio = 1.0;
    if (skill.category === 'breath') {
      // ブレス: mag vs def*0.85 + mag*0.2
      const denom = Math.max(25, defStats.def * 0.85 + defStats.mag * 0.2);
      ratio = atkStats.mag / denom;
    } else if (skill.category === 'ultimate') {
      if (skill.damageType === 'physical') {
        const denom = Math.max(25, defStats.def * 0.88);
        ratio = atkStats.atk / denom;
      } else {
        const off = Math.max(atkStats.atk, atkStats.mag);
        const denom = Math.max(25, defStats.def * 0.85 + defStats.mag * 0.2);
        ratio = off / denom;
      }
    } else {
      // 物理: atk vs def
      const denom = Math.max(25, defStats.def * 0.88);
      ratio = atkStats.atk / denom;
    }

    const raw = skill.power * 0.85 * ratio * stab * effectivenessMult * timingMult;
    return {
      expectedDamage: Math.max(12, Math.round(raw)),
      effectivenessMult,
    };
  }

  chooseCpuSkill(side) {
    const attacker = this.fighters[side];
    const defender = this.fighters[1 - side];
    const available = this.getAvailableSkills(side);
    const usableList = available.filter((sk) => sk.usable);

    if (usableList.length === 0) {
      return attacker?.skills?.[0]?.id || 'dragon_claw';
    }

    const hpRatio = attacker.hp / Math.max(1, attacker.maxHp);
    const defHpRatio = defender.hp / Math.max(1, defender.maxHp);

    let bestSkill = usableList[0];
    let bestScore = -Infinity;

    for (const sk of usableList) {
      let score = 0;

      if (sk.category === 'buff') {
        const stType = sk.statusEffect?.type;
        if (stType === 'heal') {
          if (hpRatio <= 0.30) score += 165;
          else if (hpRatio <= 0.45) score += 130;
          else if (hpRatio <= 0.65) score += 65;
          else score -= 60;
        } else if (stType) {
          const alreadyHas = attacker.statuses.some((s) => s.type === stType);
          if (alreadyHas) {
            score -= 55;
          } else if (defHpRatio > 0.45 && this.turn <= 5) {
            score += 62;
          } else {
            score += 22;
          }
        }
      } else {
        const { expectedDamage, effectivenessMult } = this._estimateDamage(attacker, defender, sk, 1.05);
        const accFactor = sk.accuracy / 100;
        score += expectedDamage * accFactor * 0.72;

        if (effectivenessMult >= 1.2) score += 26;
        if (effectivenessMult <= 0.85) score -= 20;

        // トドメを刺せる技を最優先
        if (expectedDamage >= defender.hp) {
          score += 95 * accFactor;
        }

        // 必殺奥義が撃てるなら積極的に撃つ（敵が瀕死過ぎなければ）
        if (sk.isUltimate) {
          score += defender.hp > attacker.maxHp * 0.14 ? 115 : 40;
        }

        // 状態異常付与の戦略ボーナス
        if (sk.statusEffect && sk.statusEffect.type) {
          const stType = sk.statusEffect.type;
          const isBuff = STATUS_META[stType]?.isBuff;
          if (!isBuff && !defender.statuses.some((s) => s.type === stType)) {
            score += (sk.statusEffect.chance ?? 0.25) * 55;
          }
        }
      }

      // 適度なゆらぎで人間らしさを演出
      score += (Math.random() - 0.5) * 14;

      if (score > bestScore) {
        bestScore = score;
        bestSkill = sk;
      }
    }

    return bestSkill.id;
  }

  _decrementCooldownsFor(fighter) {
    for (const id of Object.keys(fighter.cooldowns)) {
      const next = Math.max(0, Math.floor(Number(fighter.cooldowns[id] || 0)) - 1);
      if (next <= 0) {
        delete fighter.cooldowns[id];
      } else {
        fighter.cooldowns[id] = next;
      }
    }
  }

  executeAction(side, skillInput, timingMult = 1.0) {
    if (this.phase === 'ended') {
      return {
        ok: false,
        attackerSide: side,
        defenderSide: 1 - side,
        ko: true,
        winner: this.winner,
        message: 'バトルはすでに終了しています。',
      };
    }

    const attacker = this.fighters[side];
    const defender = this.fighters[1 - side];
    if (!attacker || !defender) {
      return { ok: false, message: 'ファイター指定が不正です。' };
    }

    const safeTiming = clamp(Number(timingMult) || 1.0, 0.8, 1.5);
    const requestedId = typeof skillInput === 'string' ? skillInput : skillInput?.id;

    // 行動前の状態異常チェック（こおり / まひ）
    const frozen = attacker.statuses.find((s) => s.type === 'freeze');
    if (frozen) {
      this._decrementCooldownsFor(attacker);
      this.phase = 'animating';
      const msg = `${attacker.name}はこおりついて動けない！`;
      this._pushLog(msg);
      const res = {
        ok: true,
        attackerSide: side,
        defenderSide: 1 - side,
        skill: resolveSkillSafe(requestedId || attacker.skills[0]?.id, attacker.element),
        hit: false,
        blockedByStatus: 'freeze',
        damage: 0,
        isCrit: false,
        effectivenessMult: 1.0,
        effectivenessLabel: '',
        healAmount: 0,
        appliedStatus: null,
        statusTickLogs: [],
        attackerHpAfter: attacker.hp,
        defenderHpAfter: defender.hp,
        attackerUltAfter: attacker.ultGauge,
        defenderUltAfter: defender.ultGauge,
        ko: false,
        winner: null,
        timingMult: safeTiming,
        message: msg,
      };
      this._emit('action', { result: res });
      return res;
    }

    const paralyzed = attacker.statuses.find((s) => s.type === 'paralyze');
    if (paralyzed && Math.random() < (paralyzed.value ?? 0.25)) {
      this._decrementCooldownsFor(attacker);
      this.phase = 'animating';
      const msg = `${attacker.name}は体がしびれて動けない！`;
      this._pushLog(msg);
      const res = {
        ok: true,
        attackerSide: side,
        defenderSide: 1 - side,
        skill: resolveSkillSafe(requestedId || attacker.skills[0]?.id, attacker.element),
        hit: false,
        blockedByStatus: 'paralyze',
        damage: 0,
        isCrit: false,
        effectivenessMult: 1.0,
        effectivenessLabel: '',
        healAmount: 0,
        appliedStatus: null,
        statusTickLogs: [],
        attackerHpAfter: attacker.hp,
        defenderHpAfter: defender.hp,
        attackerUltAfter: attacker.ultGauge,
        defenderUltAfter: defender.ultGauge,
        ko: false,
        winner: null,
        timingMult: safeTiming,
        message: msg,
      };
      this._emit('action', { result: res });
      return res;
    }

    // スキル解決（未存在ID・エイリアスも安全にフォールバック）
    const normalizedReqId = SKILL_ID_ALIASES[requestedId] || requestedId;
    let skill =
      attacker.skills.find((sk) => sk.id === requestedId || sk.id === normalizedReqId) ||
      resolveSkillSafe(requestedId, attacker.element);

    // ゲージ不足・クールダウン中の場合は使用可能な技へ安全フォールバック（進行不能防止）
    const cdLeft = Math.max(0, Math.floor(Number(attacker.cooldowns[skill.id] || 0)));
    if ((skill.isUltimate && attacker.ultGauge < 100) || cdLeft > 0) {
      const fallbackUsable = this.getAvailableSkills(side).find((sk) => sk.usable);
      skill = fallbackUsable || resolveSkillSafe('dragon_claw', attacker.element);
    }

    // 行動確定：既存クールダウンを1減らし、今回使用技のクールダウンを設定
    this._decrementCooldownsFor(attacker);
    if (skill.cooldown > 0) {
      attacker.cooldowns[skill.id] = skill.cooldown;
    }

    if (skill.isUltimate) {
      attacker.ultGauge = 0;
    }

    let hit = true;
    let damage = 0;
    let isCrit = false;
    let effectivenessMult = 1.0;
    let effectivenessLabel = '';
    let healAmount = 0;
    let appliedStatus = null;
    const statusTickLogs = [];

    if (skill.category === 'buff') {
      hit = true;
      if (skill.statusEffect && skill.statusEffect.type) {
        const applied = applyOrRefreshStatus(attacker, skill.statusEffect);
        if (applied) {
          if (applied.type === 'heal') {
            healAmount = applied.healAmount || 0;
          }
          appliedStatus = { targetSide: side, ...applied };
        }
      } else {
        const applied = applyOrRefreshStatus(attacker, { type: 'atkUp', turns: 3, value: 0.25 });
        appliedStatus = { targetSide: side, ...applied };
      }
      if (!skill.isUltimate) {
        attacker.ultGauge = clamp(attacker.ultGauge + 18, 0, 100);
      }
    } else {
      const effAcc = skill.isUltimate ? 100 : skill.accuracy;
      hit = Math.random() * 100 < effAcc;

      if (hit) {
        const est = this._estimateDamage(attacker, defender, skill, safeTiming);
        effectivenessMult = est.effectivenessMult;
        effectivenessLabel = getEffectivenessLabelSafe(effectivenessMult);

        const atkSpd = getEffectiveStats(attacker).spd;
        const defSpd = getEffectiveStats(defender).spd;
        const spdBonus = clamp((atkSpd - defSpd) / 400, 0, 0.06);
        const critChance = 0.08 + spdBonus + (skill.isUltimate ? 0.04 : 0) + (safeTiming >= 1.25 ? 0.04 : 0);
        isCrit = Math.random() < critChance;

        const randMult = 0.92 + Math.random() * 0.16;
        const critMult = isCrit ? 1.45 : 1.0;
        damage = Math.max(12, Math.round(est.expectedDamage * critMult * randMult));

        defender.hp = clamp(defender.hp - damage, 0, defender.maxHp);

        // こおり状態の相手が被弾すると50%で氷が砕ける（ハメ防止）
        const defFreezeIdx = defender.statuses.findIndex((s) => s.type === 'freeze');
        if (defFreezeIdx !== -1 && defender.hp > 0 && Math.random() < 0.5) {
          defender.statuses.splice(defFreezeIdx, 1);
          statusTickLogs.push({ side: 1 - side, type: 'freeze_break', message: `${defender.name}の氷が衝撃で砕け散った！` });
        }

        // 追加状態異常 / 自己バフ / 回復
        if (skill.statusEffect && skill.statusEffect.type) {
          const chance = clamp(Number(skill.statusEffect.chance ?? 0.3), 0, 1);
          if (Math.random() <= chance) {
            const meta = STATUS_META[skill.statusEffect.type];
            const isSelfTarget = Boolean(meta?.isBuff);
            const target = isSelfTarget ? attacker : defender;
            const targetSide = isSelfTarget ? side : 1 - side;
            if (target.hp > 0) {
              const applied = applyOrRefreshStatus(target, skill.statusEffect);
              if (applied) {
                if (applied.type === 'heal') {
                  healAmount = applied.healAmount || 0;
                }
                appliedStatus = { targetSide, ...applied };
              }
            }
          }
        }

        // 奥義ゲージ蓄積（与ダメ＆被弾）
        if (!skill.isUltimate) {
          const gainAtk = 22 + (isCrit ? 6 : 0) + (safeTiming >= 1.25 ? 5 : safeTiming >= 1.1 ? 2 : 0);
          attacker.ultGauge = clamp(attacker.ultGauge + gainAtk, 0, 100);
        }
        const gainDef = clamp(Math.round((damage / Math.max(1, defender.maxHp)) * 90) + 10, 12, 36);
        defender.ultGauge = clamp(defender.ultGauge + gainDef, 0, 100);
      } else {
        if (!skill.isUltimate) {
          attacker.ultGauge = clamp(attacker.ultGauge + 10, 0, 100);
        }
      }
    }

    let ko = false;
    if (defender.hp <= 0) {
      ko = true;
      this.winner = side;
      this.phase = 'ended';
    } else if (attacker.hp <= 0) {
      ko = true;
      this.winner = 1 - side;
      this.phase = 'ended';
    } else {
      this.phase = 'animating';
    }

    let message = `${attacker.name}の「${skill.name}」！`;
    if (skill.category === 'buff') {
      if (healAmount > 0) {
        message += ` HPが${healAmount}回復した！`;
      } else if (appliedStatus) {
        message += ` ${appliedStatus.name}になった！`;
      }
    } else if (!hit) {
      message += ` しかし${defender.name}にかわされた！`;
    } else {
      if (safeTiming >= 1.25) message += '【PERFECT!!】';
      else if (safeTiming >= 1.1) message += '【GOOD!】';
      if (isCrit) message += ' 急所にヒット！';
      if (effectivenessLabel) message += ` 効果は${effectivenessLabel}`;
      message += ` ${defender.name}に${damage}ダメージ！`;
      if (appliedStatus) {
        const tName = appliedStatus.targetSide === side ? attacker.name : defender.name;
        message += ` ${tName}は${appliedStatus.name}になった！`;
      }
      if (ko) {
        message += ` ${defender.name}は力尽きた！決着！！`;
      }
    }

    this._pushLog(message);

    const result = {
      ok: true,
      attackerSide: side,
      defenderSide: 1 - side,
      skill: { ...skill, statusEffect: skill.statusEffect ? { ...skill.statusEffect } : null },
      hit,
      damage,
      isCrit,
      effectivenessMult,
      effectivenessLabel,
      healAmount,
      appliedStatus,
      statusTickLogs,
      attackerHpAfter: attacker.hp,
      defenderHpAfter: defender.hp,
      attackerUltAfter: attacker.ultGauge,
      defenderUltAfter: defender.ultGauge,
      ko,
      winner: this.winner,
      timingMult: safeTiming,
      message,
    };

    this._emit('action', { result });
    if (ko) {
      this._emit('battle_end', { winner: this.winner, reason: 'ko' });
    }
    return result;
  }

  advanceTurn() {
    if (this.phase === 'ended') {
      return {
        ended: true,
        winner: this.winner,
        turn: this.turn,
        activeSide: this.activeSide,
        statusTickLogs: [],
        snapshot: this.getSnapshot(),
      };
    }

    const currentSide = this.activeSide;
    const current = this.fighters[currentSide];
    const statusTickLogs = [];

    const nextStatuses = [];
    for (const st of current.statuses) {
      if (st.type === 'burn' || st.type === 'poison') {
        const rate = Number(st.value ?? STATUS_META[st.type]?.defaultValue ?? 0.08);
        const dot = Math.max(8, Math.round(current.maxHp * rate));
        current.hp = clamp(current.hp - dot, 0, current.maxHp);
        const label = st.type === 'burn' ? 'やけど' : 'どく';
        const msg = `${current.name}は${label}で${dot}ダメージを受けた！`;
        statusTickLogs.push({ side: currentSide, type: st.type, damage: dot, message: msg });
        this._pushLog(msg);
      } else if (st.type === 'heal') {
        const rate = Number(st.value ?? 0.08);
        const heal = Math.max(10, Math.round(current.maxHp * rate));
        const before = current.hp;
        current.hp = clamp(current.hp + heal, 0, current.maxHp);
        const actual = current.hp - before;
        if (actual > 0) {
          const msg = `${current.name}は再生の力でHPが${actual}回復した！`;
          statusTickLogs.push({ side: currentSide, type: 'heal', healAmount: actual, message: msg });
          this._pushLog(msg);
        }
      }

      const remaining = st.turns - 1;
      if (remaining > 0) {
        nextStatuses.push({ ...st, turns: remaining });
      } else {
        const endMsg = `${current.name}の${st.name}が解除された。`;
        statusTickLogs.push({ side: currentSide, type: `${st.type}_end`, message: endMsg });
      }
    }
    current.statuses = nextStatuses;

    if (current.hp <= 0) {
      this.winner = 1 - currentSide;
      this.phase = 'ended';
      const koMsg = `${current.name}は力尽きた！${this.fighters[this.winner].name}の勝利！`;
      this._pushLog(koMsg);
      statusTickLogs.push({ side: currentSide, type: 'ko', message: koMsg });
      this._emit('battle_end', { winner: this.winner, reason: 'status_ko', statusTickLogs });
      return {
        ended: true,
        winner: this.winner,
        turn: this.turn,
        activeSide: this.activeSide,
        statusTickLogs,
        snapshot: this.getSnapshot(),
      };
    }

    // 次の行動者決定（ラウンド制：各ラウンドで両者1回ずつ、新ラウンドは実効SPDで先手決定）
    this._roundStep += 1;
    if (this._roundStep >= 2) {
      this.turn += 1;
      this._roundOrder = this._computeRoundOrder();
      this._roundStep = 0;
    }
    this.activeSide = this._roundOrder[this._roundStep];
    this.phase = 'select';

    this._emit('turn_start', {
      turn: this.turn,
      activeSide: this.activeSide,
      statusTickLogs,
    });

    return {
      ended: false,
      winner: null,
      turn: this.turn,
      activeSide: this.activeSide,
      statusTickLogs,
      snapshot: this.getSnapshot(),
    };
  }
}

export default BattleEngine;
