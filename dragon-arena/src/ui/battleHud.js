/**
 * 竜の星庭 — バトルHUD & リザルトモーダルコントローラー
 *
 * 契約:
 * - index.html (#screen-battle, #modal-result) & styles/main.css
 */

import { ELEMENTS } from '../data/dragons.js';
import { getElementMultiplier, getEffectivenessLabel } from '../data/skills.js';

const STATUS_DISPLAY = {
  burn:     { icon: '🔥', label: 'やけど' },
  poison:   { icon: '☠️', label: 'どく' },
  freeze:   { icon: '❄️', label: 'こおり' },
  paralyze: { icon: '⚡', label: 'まひ' },
  atkUp:    { icon: '⬆️', label: 'こうげきUP' },
  defUp:    { icon: '🛡️', label: 'ぼうぎょUP' },
  spdUp:    { icon: '💨', label: 'すばやさUP' },
  heal:     { icon: '💚', label: 'リジェネ' },
};

const CATEGORY_LABEL = {
  physical: '近接',
  breath:   'ブレス',
  buff:     '補助',
  ultimate: '超必殺',
};

const EFFECT_BUFF_DESC = {
  atkUp: '自分のこうげきUP',
  defUp: '自分のぼうぎょUP',
  spdUp: '自分のすばやさUP',
};

function buildShortSkillDesc(skill) {
  if (!skill) return '';
  const eff = skill.statusEffect;
  const isUlt = Boolean(skill.isUltimate || skill.category === 'ultimate');

  if (skill.category === 'buff' || Number(skill.power || 0) <= 0) {
    if (eff?.type === 'heal') {
      const pct = Math.round(Number(eff.value || 0.25) * 100);
      return `たいりょくを約${pct}%かいふく`;
    }
    if (eff?.type && EFFECT_BUFF_DESC[eff.type]) {
      const turns = Math.floor(Number(eff.turns || 0));
      const turnsPart = turns > 0 ? `${turns}ターン ` : '';
      return `${turnsPart}${EFFECT_BUFF_DESC[eff.type]}`;
    }
    return skill.description || 'じぶんを強化するサポート技';
  }

  if (eff?.type) {
    const chance = Number(eff.chance ?? 1);
    const prefix = chance >= 0.99 ? '相手を' : '確率で';
    const selfPrefix = chance >= 0.99 ? '追加で' : '確率で';
    switch (eff.type) {
      case 'burn':
        return `${prefix}やけどにする`;
      case 'poison':
        return `${prefix}どく状態にする`;
      case 'freeze':
        return `${prefix}こおりで動きを止める`;
      case 'paralyze':
        return `${prefix}まひ状態にする`;
      case 'atkUp':
        return `${selfPrefix}自分のこうげきUP`;
      case 'defUp':
        return `${selfPrefix}自分のぼうぎょUP`;
      case 'spdUp':
        return `${selfPrefix}自分のすばやさUP`;
      case 'heal':
        return '攻撃しながらHPをかいふく';
      default:
        break;
    }
  }

  if (isUlt) {
    return 'ゲージ100%で放つ最強の超必殺！';
  }

  const acc = Math.round(Number(skill.accuracy ?? 95));
  const power = Math.round(Number(skill.power ?? 0));
  const cd = Math.floor(Number(skill.cooldown ?? 0));
  if (power >= 95 && cd > 0) {
    return `一撃が大威力（使用後${cd}ターン休み）`;
  }
  if (acc >= 96) {
    return '命中が高くて当てやすい安定技';
  }
  return skill.description || `命中${acc}%の攻撃技`;
}

// タイミングリング寸法比: target(118px) / shrinking(190px) ≈ 0.621
const TIMING_SCALE_START = 1.12;
const TIMING_SCALE_END = 0.38;
const TIMING_TARGET_SCALE = 118 / 190;
const TIMING_PERFECT_TOLERANCE = 0.085;
const TIMING_GREAT_TOLERANCE = 0.175;
const TIMING_DURATION_MS = 950;
const TIMING_FEEDBACK_MS = 260;
const CUTIN_DURATION_MS = 1100;
const MAX_ACTIVE_POPUPS = 24;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getElementInfo(elementId) {
  if (elementId && ELEMENTS[elementId]) {
    return ELEMENTS[elementId];
  }
  return null;
}

function isReduceMotionActive() {
  if (typeof document === 'undefined') return false;
  if (document.body?.classList.contains('reduce-motion')) return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export class BattleHud {
  constructor(callbacks = {}) {
    this.callbacks = {
      onSelectSkill: typeof callbacks.onSelectSkill === 'function' ? callbacks.onSelectSkill : () => {},
      onToggleAuto: typeof callbacks.onToggleAuto === 'function' ? callbacks.onToggleAuto : () => {},
      onToggleSpeed: typeof callbacks.onToggleSpeed === 'function' ? callbacks.onToggleSpeed : () => {},
      onSurrender: typeof callbacks.onSurrender === 'function' ? callbacks.onSurrender : () => {},
      onResultNext: typeof callbacks.onResultNext === 'function' ? callbacks.onResultNext : () => {},
      onResultRetry: typeof callbacks.onResultRetry === 'function' ? callbacks.onResultRetry : () => {},
      onResultHome: typeof callbacks.onResultHome === 'function' ? callbacks.onResultHome : () => {},
      onPlaySfx: typeof callbacks.onPlaySfx === 'function' ? callbacks.onPlaySfx : () => {},
    };

    this._meta = {
      mode: 'cpu',
      tournamentName: '',
      roundName: '',
      autoBattle: false,
      battleSpeed: 1,
    };
    this._battleSpeed = 1;
    this._isAuto = false;
    this._isAutoDisabled = false;
    this._commandsEnabled = false;
    this._lastSnapshot = null;

    // 各陣営のHPパーセント状態（遅延追従トレイル制御用）
    this._hpState = [
      { pct: 100, trailResetTimer: null },
      { pct: 100, trailResetTimer: null },
    ];

    // 進行中演出の安全キャンセル管理
    this._cutinCleanup = null;
    this._timingCancel = null;
    this._popupTimers = new Set();

    this.dom = this._queryDom();
    this._bindStaticEvents();
  }

  _queryDom() {
    const byId = (id) => document.getElementById(id);
    const p1Hud = byId('battle-hud-p1');
    const p2Hud = byId('battle-hud-p2');

    return {
      screen: byId('screen-battle'),
      sides: [
        {
          hud: p1Hud,
          sidePill: p1Hud?.querySelector('.side-p1') || null,
          name: byId('battle-p1-name'),
          element: byId('battle-p1-element'),
          rank: byId('battle-p1-rank'),
          hpText: byId('battle-p1-hp-text'),
          hpTrail: byId('battle-p1-hp-trail'),
          hpFill: byId('battle-p1-hp-fill'),
          ultFill: byId('battle-p1-ult-fill'),
          ultText: byId('battle-p1-ult-text'),
          statuses: byId('battle-p1-statuses'),
        },
        {
          hud: p2Hud,
          sidePill: p2Hud?.querySelector('.side-p2') || null,
          name: byId('battle-p2-name'),
          element: byId('battle-p2-element'),
          rank: byId('battle-p2-rank'),
          hpText: byId('battle-p2-hp-text'),
          hpTrail: byId('battle-p2-hp-trail'),
          hpFill: byId('battle-p2-hp-fill'),
          ultFill: byId('battle-p2-ult-fill'),
          ultText: byId('battle-p2-ult-text'),
          statuses: byId('battle-p2-statuses'),
        },
      ],
      turnNum: byId('battle-turn-num'),
      activeTurnLabel: byId('battle-active-turn-label'),
      btnAuto: byId('btn-battle-auto'),
      btnSpeed: byId('btn-battle-speed'),
      btnSurrender: byId('btn-battle-surrender'),

      cutin: byId('battle-cutin'),
      cutinKicker: byId('battle-cutin-kicker'),
      cutinTitle: byId('battle-cutin-title'),
      cutinActor: byId('battle-cutin-actor'),

      timingWrap: byId('timing-ring-wrap'),
      timingTargetRing: byId('timing-ring-wrap')?.querySelector('.timing-target-ring') || null,
      timingShrinkingRing: byId('timing-shrinking-ring'),
      timingLabel: byId('timing-ring-label'),
      timingSub: byId('timing-ring-sub'),

      damagePopups: byId('damage-popups'),
      ticker: byId('battle-ticker'),
      tickerText: byId('battle-ticker-text'),
      commands: byId('battle-commands'),

      modalResult: byId('modal-result'),
      resultCrownIco: byId('result-crown-ico'),
      resultKicker: byId('result-kicker'),
      resultTitle: byId('result-modal-title'),
      resultSubtitle: byId('result-subtitle'),
      resultRewardMedals: byId('result-reward-medals'),
      resultMatchSummary: byId('result-match-summary'),
      resultExtraNote: byId('result-extra-note'),
      btnResultNext: byId('btn-result-next'),
      btnResultRetry: byId('btn-result-retry'),
      btnResultHome: byId('btn-result-home'),
    };
  }

  _bindStaticEvents() {
    this.dom.btnAuto?.addEventListener('click', () => {
      if (
        this._isAutoDisabled ||
        this.dom.btnAuto.disabled ||
        this.dom.btnAuto.classList.contains('is-disabled')
      ) {
        return;
      }
      this._playSfx('ui_click');
      this.callbacks.onToggleAuto();
    });

    this.dom.btnSpeed?.addEventListener('click', () => {
      this._playSfx('ui_click');
      this.callbacks.onToggleSpeed();
    });

    this.dom.btnSurrender?.addEventListener('click', () => {
      this._playSfx('ui_cancel');
      this.callbacks.onSurrender();
    });

    this.dom.btnResultNext?.addEventListener('click', () => {
      this._playSfx('ui_confirm');
      this.callbacks.onResultNext();
    });

    this.dom.btnResultRetry?.addEventListener('click', () => {
      this._playSfx('ui_confirm');
      this.callbacks.onResultRetry();
    });

    this.dom.btnResultHome?.addEventListener('click', () => {
      this._playSfx('ui_click');
      this.callbacks.onResultHome();
    });

    this.dom.commands?.addEventListener('click', (event) => {
      const btn = event.target?.closest?.('.skill-cmd-btn');
      if (!btn || btn.disabled || !this._commandsEnabled) return;
      const skillId = btn.dataset.skillId;
      if (!skillId) return;

      this._playSfx('ui_confirm');
      this.callbacks.onSelectSkill(skillId);
    });
  }

  _playSfx(sfxName) {
    try {
      this.callbacks.onPlaySfx(sfxName);
    } catch {
      // 効果音側の例外でHUD進行を止めない
    }
  }

  _cancelPendingEffects() {
    if (this._cutinCleanup) {
      const fn = this._cutinCleanup;
      this._cutinCleanup = null;
      fn();
    }
    if (this._timingCancel) {
      const fn = this._timingCancel;
      this._timingCancel = null;
      fn();
    }
    for (const timer of this._popupTimers) {
      clearTimeout(timer);
    }
    this._popupTimers.clear();
    if (this.dom.damagePopups) {
      this.dom.damagePopups.innerHTML = '';
    }
    for (const state of this._hpState) {
      if (state.trailResetTimer) {
        clearTimeout(state.trailResetTimer);
        state.trailResetTimer = null;
      }
    }
  }

  _getSideTag(side, fighter) {
    const mode = this._meta.mode || 'cpu';
    if (mode === 'spectate') return side === 0 ? 'AI 1' : 'AI 2';
    if (mode === 'pvp') return side === 0 ? '1P' : '2P';
    if (side === 0) return '1P';
    return fighter?.isBoss ? 'BOSS' : 'CPU';
  }

  /**
   * バトル開始時に両陣営の初期表示をセットする
   */
  initBattle(snapshot, meta = {}) {
    this._cancelPendingEffects();
    this.hideResultModal();

    this._meta = {
      mode: meta.mode || snapshot?.mode || 'cpu',
      tournamentName: meta.tournamentName || '',
      roundName: meta.roundName || '',
      autoBattle: Boolean(meta.autoBattle),
      battleSpeed: Number(meta.battleSpeed) || 1,
    };

    const isPvp = this._meta.mode === 'pvp';
    this._isAutoDisabled = isPvp;
    this.setAutoState(isPvp ? false : this._meta.autoBattle, { disabled: isPvp });
    this.setSpeedState(this._meta.battleSpeed);

    // 初期HPバーのトレイルを前回残像なしで即時同期
    if (snapshot?.fighters) {
      snapshot.fighters.forEach((fighter, idx) => {
        if (!fighter || !this.dom.sides[idx]) return;
        const maxHp = Math.max(1, Number(fighter.maxHp || 1));
        const hp = clamp(Number(fighter.hp ?? maxHp), 0, maxHp);
        const pct = clamp((hp / maxHp) * 100, 0, 100);
        this._syncHpBars(idx, pct, { immediate: true });
      });
    }

    this.updateFromSnapshot(snapshot);

    if (this.dom.commands) {
      this.dom.commands.innerHTML = '';
    }
    this._commandsEnabled = false;

    const p1Name = snapshot?.fighters?.[0]?.name || '1P';
    const p2Name = snapshot?.fighters?.[1]?.name || '2P';
    if (this._meta.tournamentName) {
      const roundLabel = this._meta.roundName ? ` ${this._meta.roundName}` : '';
      this.setTicker(`【${this._meta.tournamentName}${roundLabel}】${p1Name} VS ${p2Name} 激闘スタート！`);
    } else {
      this.setTicker(`${p1Name} VS ${p2Name}！激闘スタート！`);
    }
  }

  /**
   * HPバー本体と遅延追従トレイルを更新
   */
  _syncHpBars(sideIndex, nextPct, { immediate = false } = {}) {
    const sideDom = this.dom.sides[sideIndex];
    const hpState = this._hpState[sideIndex];
    if (!sideDom || !hpState) return;

    const pct = clamp(Number(nextPct) || 0, 0, 100);
    const prevPct = hpState.pct;
    const widthStr = `${pct.toFixed(2)}%`;

    if (hpState.trailResetTimer) {
      clearTimeout(hpState.trailResetTimer);
      hpState.trailResetTimer = null;
    }

    if (sideDom.hpFill) {
      if (immediate) {
        sideDom.hpFill.style.transition = 'none';
      }
      sideDom.hpFill.style.width = widthStr;
      sideDom.hpFill.classList.toggle('is-mid', pct <= 50 && pct > 25);
      sideDom.hpFill.classList.toggle('is-low', pct <= 25);
      if (immediate) {
        void sideDom.hpFill.offsetWidth;
        sideDom.hpFill.style.transition = '';
      }
    }

    if (sideDom.hpTrail) {
      if (immediate) {
        sideDom.hpTrail.style.transition = 'none';
        sideDom.hpTrail.style.width = widthStr;
        void sideDom.hpTrail.offsetWidth;
        sideDom.hpTrail.style.transition = '';
      } else if (pct > prevPct) {
        // 回復時はトレイルを遅延させず本体に同時追従させる
        sideDom.hpTrail.style.transitionDelay = '0s';
        sideDom.hpTrail.style.transitionDuration = '0.22s';
        sideDom.hpTrail.style.width = widthStr;
        hpState.trailResetTimer = setTimeout(() => {
          if (sideDom.hpTrail) {
            sideDom.hpTrail.style.transitionDelay = '';
            sideDom.hpTrail.style.transitionDuration = '';
          }
          hpState.trailResetTimer = null;
        }, 260);
      } else if (pct < prevPct) {
        // ダメージ時はCSSの遅延追従トランジション（0.55s ease-out 0.14s）を発動
        sideDom.hpTrail.style.transitionDelay = '';
        sideDom.hpTrail.style.transitionDuration = '';
        sideDom.hpTrail.style.width = widthStr;
      }
    }

    hpState.pct = pct;
  }

  _renderStatuses(container, statuses) {
    if (!container) return;
    container.innerHTML = '';
    if (!Array.isArray(statuses) || statuses.length === 0) return;

    const frag = document.createDocumentFragment();
    for (const st of statuses) {
      if (!st || !st.type) continue;
      const meta = STATUS_DISPLAY[st.type] || { icon: '✦', label: st.name || st.type };
      const pill = document.createElement('span');
      pill.className = 'status-pill';
      pill.dataset.status = st.type;
      const turnsNum = Number(st.turns);
      const turnsSuffix = Number.isFinite(turnsNum) && turnsNum > 0 ? ` ${turnsNum}ターン` : '';
      pill.textContent = `${meta.icon} ${st.name || meta.label}${turnsSuffix}`;
      frag.appendChild(pill);
    }
    container.appendChild(frag);
  }

  /**
   * スナップショットからHP・奥義ゲージ・状態異常・ターン表示を更新する
   */
  updateFromSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.fighters)) return;
    this._lastSnapshot = snapshot;

    const activeSide = snapshot.activeSide === 1 ? 1 : 0;
    const isEnded = snapshot.phase === 'ended';

    snapshot.fighters.forEach((fighter, idx) => {
      const sideDom = this.dom.sides[idx];
      if (!fighter || !sideDom) return;

      const elInfo = getElementInfo(fighter.element);
      const elKey = elInfo ? elInfo.id : 'fire';

      if (sideDom.hud) {
        sideDom.hud.dataset.element = elKey;
        sideDom.hud.classList.toggle('is-active-turn', !isEnded && activeSide === idx);
      }

      if (sideDom.sidePill) {
        sideDom.sidePill.textContent = this._getSideTag(idx, fighter);
      }

      if (sideDom.name) {
        sideDom.name.textContent = fighter.name || (idx === 0 ? '1P' : '2P');
      }

      if (sideDom.element) {
        sideDom.element.dataset.element = elKey;
        sideDom.element.textContent = elInfo ? elInfo.name : '竜';
      }

      if (sideDom.rank) {
        sideDom.rank.textContent = fighter.rank || 'B';
      }

      const maxHp = Math.max(1, Math.round(Number(fighter.maxHp || 1)));
      const hp = clamp(Math.round(Number(fighter.hp ?? maxHp)), 0, maxHp);
      const hpPct = (hp / maxHp) * 100;

      if (sideDom.hpText) {
        sideDom.hpText.textContent = `${hp} / ${maxHp}`;
      }
      this._syncHpBars(idx, hpPct);

      // 奥義ゲージ（100%で .is-ready 強調発光）
      const ult = clamp(Math.round(Number(fighter.ultGauge ?? 0)), 0, 100);
      const ultReady = ult >= 100;
      if (sideDom.ultFill) {
        sideDom.ultFill.style.width = `${ult}%`;
        sideDom.ultFill.classList.toggle('is-ready', ultReady);
      }
      if (sideDom.ultText) {
        sideDom.ultText.textContent = `${ult}%`;
        sideDom.ultText.style.color = ultReady ? '#ffe28a' : '';
        sideDom.ultText.style.textShadow = ultReady ? '0 0 10px rgba(255, 214, 70, 0.9)' : '';
      }

      this._renderStatuses(sideDom.statuses, fighter.statuses);
    });

    if (this.dom.turnNum) {
      this.dom.turnNum.textContent = String(Math.max(1, Math.floor(Number(snapshot.turn || 1))));
    }

    if (this.dom.activeTurnLabel) {
      if (isEnded) {
        this.dom.activeTurnLabel.textContent = 'バトル決着！';
        this.dom.activeTurnLabel.style.background = 'rgba(216, 162, 63, 0.28)';
        this.dom.activeTurnLabel.style.borderColor = '#ffe28a';
        this.dom.activeTurnLabel.style.color = '#fff4c4';
      } else {
        const activeFighter = snapshot.fighters[activeSide];
        const tag = this._getSideTag(activeSide, activeFighter);
        this.dom.activeTurnLabel.textContent = `${tag}のターン`;
        if (activeSide === 0) {
          this.dom.activeTurnLabel.style.background = 'rgba(42, 169, 255, 0.24)';
          this.dom.activeTurnLabel.style.borderColor = '#2aa9ff';
          this.dom.activeTurnLabel.style.color = '#e6f6ff';
        } else {
          this.dom.activeTurnLabel.style.background = 'rgba(239, 59, 45, 0.26)';
          this.dom.activeTurnLabel.style.borderColor = '#ef3b2d';
          this.dom.activeTurnLabel.style.color = '#ffe2df';
        }
      }
    }
  }

  /**
   * 4技コマンドボタンを描画・有効化する
   */
  renderCommands(fighterState, availableSkills, { interactive = true, playerLabel = '' } = {}) {
    if (!this.dom.commands) return;

    if (playerLabel && this.dom.activeTurnLabel) {
      this.dom.activeTurnLabel.textContent = playerLabel;
    }

    const skillsList = Array.isArray(availableSkills) && availableSkills.length > 0
      ? availableSkills
      : Array.isArray(fighterState?.skills)
        ? fighterState.skills
        : [];

    const fighterElement = fighterState?.element || 'fire';
    const ultGauge = clamp(Math.round(Number(fighterState?.ultGauge ?? 0)), 0, 100);
    const fighterSide = fighterState?.side === 1 ? 1 : 0;
    const defender = this._lastSnapshot?.fighters?.[1 - fighterSide] || null;
    const defenderElement = defender?.element || null;

    this._commandsEnabled = Boolean(interactive);
    this.dom.commands.innerHTML = '';

    const frag = document.createDocumentFragment();

    for (const skill of skillsList.slice(0, 4)) {
      if (!skill) continue;

      const isUlt = Boolean(skill.isUltimate || skill.category === 'ultimate');
      const rawEl = skill.element === 'self' ? fighterElement : skill.element;
      const elInfo = rawEl === 'neutral' ? null : getElementInfo(rawEl) || getElementInfo(fighterElement);
      const cdLeft = Math.max(
        0,
        Math.floor(Number(skill.cooldownRemaining ?? fighterState?.cooldowns?.[skill.id] ?? 0)),
      );

      const baseUsable =
        skill.usable !== false &&
        cdLeft <= 0 &&
        (!isUlt || ultGauge >= 100);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skill-cmd-btn';
      if (isUlt) {
        btn.classList.add('is-ultimate');
      }
      if (elInfo) {
        btn.dataset.element = elInfo.id;
      }
      btn.dataset.skillId = skill.id;
      btn.dataset.baseUsable = baseUsable ? '1' : '0';
      btn.disabled = !(interactive && baseUsable);
      if (skill.description) {
        btn.title = skill.description;
      }

      // 上段: 技名 + 属性バッジ
      const topRow = document.createElement('div');
      topRow.className = 'skill-cmd-top';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'skill-cmd-name';
      nameSpan.textContent = isUlt ? `⚡ ${skill.name}` : skill.name;

      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'element-badge';
      if (elInfo) {
        badgeSpan.dataset.element = elInfo.id;
        badgeSpan.textContent = elInfo.name;
      } else {
        badgeSpan.textContent = '無';
        badgeSpan.style.background = '#94a3b8';
        badgeSpan.style.color = '#0f172a';
      }

      topRow.appendChild(nameSpan);
      topRow.appendChild(badgeSpan);

      // 下段: カテゴリ＆威力 + クールダウン/奥義/相性表示
      const metaRow = document.createElement('div');
      metaRow.className = 'skill-cmd-meta';

      const specSpan = document.createElement('span');
      const catText = CATEGORY_LABEL[skill.category] || 'わざ';
      if (skill.category === 'buff' || Number(skill.power || 0) <= 0) {
        specSpan.textContent = `${catText}・サポート`;
      } else {
        specSpan.textContent = `${catText}・威力${Math.round(Number(skill.power))}`;
      }

      const rightSpan = document.createElement('span');
      rightSpan.className = 'skill-cmd-eff';

      if (cdLeft > 0) {
        rightSpan.textContent = `⏳ あと${cdLeft}ターン`;
        rightSpan.style.color = '#f87171';
      } else if (isUlt && ultGauge < 100) {
        rightSpan.textContent = `奥義 ${ultGauge}%`;
        rightSpan.style.color = '#94a3b8';
      } else if (isUlt && ultGauge >= 100) {
        rightSpan.textContent = '✨ 奥義発動OK！';
        rightSpan.style.color = '#ffe28a';
      } else if (skill.category !== 'buff' && elInfo && defenderElement) {
        const mult = getElementMultiplier(elInfo.id, defenderElement);
        const effLabel = getEffectivenessLabel(mult);
        if (effLabel) {
          rightSpan.textContent = effLabel;
          rightSpan.style.color = mult >= 1.2 ? '#ffe28a' : '#93c5fd';
        } else if (Number(skill.cooldown || 0) > 0) {
          rightSpan.textContent = `${skill.cooldown}ターン休み`;
          rightSpan.style.color = '#b9c5d9';
        }
      } else if (Number(skill.cooldown || 0) > 0) {
        rightSpan.textContent = `${skill.cooldown}ターン休み`;
        rightSpan.style.color = '#b9c5d9';
      }

      metaRow.appendChild(specSpan);
      metaRow.appendChild(rightSpan);

      // 3段目: タブレットでもホバー不要で読める1行技説明
      const descRow = document.createElement('div');
      descRow.className = 'skill-cmd-desc';
      descRow.textContent = buildShortSkillDesc(skill);

      btn.appendChild(topRow);
      btn.appendChild(metaRow);
      btn.appendChild(descRow);
      frag.appendChild(btn);
    }

    this.dom.commands.appendChild(frag);
  }

  /**
   * 技コマンド全体の操作可否を切り替える（CD中・ゲージ不足の技は押せないまま維持）
   */
  setCommandsEnabled(enabled) {
    this._commandsEnabled = Boolean(enabled);
    if (!this.dom.commands) return;

    const buttons = this.dom.commands.querySelectorAll('.skill-cmd-btn');
    for (const btn of buttons) {
      const baseUsable = btn.dataset.baseUsable !== '0';
      btn.disabled = !(this._commandsEnabled && baseUsable);
    }
  }

  /**
   * オートボタンの見た目更新（PvP 時は無効状態スタイルを自動維持）
   */
  setAutoState(isAuto, options = {}) {
    const hasDisabledOpt = typeof options.disabled === 'boolean';
    const isDisabled = hasDisabledOpt ? options.disabled : this._meta.mode === 'pvp';
    this._isAutoDisabled = Boolean(isDisabled);
    this._isAuto = this._isAutoDisabled ? false : Boolean(isAuto);
    if (!this.dom.btnAuto) return;

    this.dom.btnAuto.disabled = this._isAutoDisabled;
    this.dom.btnAuto.classList.toggle('is-disabled', this._isAutoDisabled);
    if (this._isAutoDisabled) {
      this.dom.btnAuto.setAttribute('aria-disabled', 'true');
      this.dom.btnAuto.setAttribute('aria-pressed', 'false');
      this.dom.btnAuto.classList.remove('is-active');
      this.dom.btnAuto.textContent = 'オート';
      this.dom.btnAuto.title = '2人対戦ではオートは使えません';
    } else {
      this.dom.btnAuto.removeAttribute('aria-disabled');
      this.dom.btnAuto.setAttribute('aria-pressed', this._isAuto ? 'true' : 'false');
      this.dom.btnAuto.classList.toggle('is-active', this._isAuto);
      this.dom.btnAuto.textContent = this._isAuto ? 'オートON' : 'オート';
      this.dom.btnAuto.title = 'オートバトルのオン・オフ';
    }
  }

  /**
   * オートボタンの無効状態だけを明示的に切り替える
   */
  setAutoDisabled(disabled) {
    this.setAutoState(this._isAuto, { disabled: Boolean(disabled) });
  }

  /**
   * 倍速ボタンの見た目更新
   */
  setSpeedState(speed) {
    const num = Number(speed);
    this._battleSpeed = Number.isFinite(num) && num > 0 ? num : 1;
    if (!this.dom.btnSpeed) return;
    const isFast = this._battleSpeed > 1;
    this.dom.btnSpeed.textContent = `${this._battleSpeed}x`;
    this.dom.btnSpeed.classList.toggle('is-active', isFast);
    this.dom.btnSpeed.setAttribute('aria-pressed', isFast ? 'true' : 'false');
  }

  /**
   * 実況テロップ更新
   */
  setTicker(text) {
    if (!this.dom.tickerText) return;
    this.dom.tickerText.textContent = text ? String(text) : '';
  }

  /**
   * 必殺奥義カットイン演出（Promise を返し、約1.1秒で自動終了）
   */
  showCutin({ actorName = '', skillName = '', element = 'fire', kicker = '竜の奥義 発動！' } = {}) {
    if (this._cutinCleanup) {
      const prev = this._cutinCleanup;
      this._cutinCleanup = null;
      prev();
    }

    const cutinEl = this.dom.cutin;
    if (!cutinEl) {
      return Promise.resolve();
    }

    const elInfo = getElementInfo(element);
    cutinEl.dataset.element = elInfo ? elInfo.id : 'fire';

    if (this.dom.cutinKicker) {
      this.dom.cutinKicker.textContent = kicker || '竜の奥義 発動！';
    }
    if (this.dom.cutinTitle) {
      this.dom.cutinTitle.textContent = skillName || '超必殺奥義';
    }
    if (this.dom.cutinActor) {
      this.dom.cutinActor.textContent = actorName || '';
    }

    // 毎回アニメーションを頭から再生させる
    cutinEl.classList.add('is-hidden');
    void cutinEl.offsetWidth;
    cutinEl.classList.remove('is-hidden');

    const speedFactor = this._battleSpeed > 1 ? 0.78 : 1;
    const durationMs = isReduceMotionActive()
      ? 720
      : Math.round(CUTIN_DURATION_MS * speedFactor);

    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this._cutinCleanup === finish) {
          this._cutinCleanup = null;
        }
        cutinEl.classList.add('is-hidden');
        resolve();
      };

      const timer = setTimeout(finish, durationMs);
      this._cutinCleanup = finish;
    });
  }

  /**
   * タイミングアタック（1タップ目押しリング）
   * - auto=true なら演出なしで即 1.15 を返す
   * - 手動時はリング収縮（約0.95秒）中にクリック/タップ/Spaceで判定し
   *   1.30 (PERFECT) / 1.15 (GREAT) / 1.0 (GOOD) を返す Promise
   * - rAF + 独立タイムアウトの二重ガードで絶対にハングしない
   */
  runTimingChallenge({ auto = false, skillName = '' } = {}) {
    if (auto) {
      return Promise.resolve(1.15);
    }

    if (this._timingCancel) {
      const prevCancel = this._timingCancel;
      this._timingCancel = null;
      prevCancel();
    }

    const wrap = this.dom.timingWrap;
    const ring = this.dom.timingShrinkingRing;
    if (!wrap || !ring) {
      return Promise.resolve(1.0);
    }

    const targetRing = this.dom.timingTargetRing;
    const labelEl = this.dom.timingLabel;
    const subEl = this.dom.timingSub;

    if (labelEl) {
      labelEl.textContent = 'いまタップ！';
      labelEl.style.color = '#ffffff';
    }
    if (subEl) {
      subEl.textContent = skillName ? `${skillName}・金リングを狙え！` : '金リングで超ダメージ';
      subEl.style.color = '#ffe7b3';
    }
    if (targetRing) {
      targetRing.style.borderColor = '';
      targetRing.style.boxShadow = '';
    }

    ring.style.transform = `scale(${TIMING_SCALE_START})`;
    ring.style.borderColor = '#38bdf8';
    ring.style.boxShadow = '0 0 16px rgba(56, 189, 248, 0.85)';
    ring.style.opacity = '1';

    wrap.classList.remove('is-hidden');

    return new Promise((resolve) => {
      let settled = false;
      let rafId = 0;
      let attachRafId = 0;
      let feedbackTimer = null;
      let listenersAttached = false;
      let currentScale = TIMING_SCALE_START;
      const startTime = performance.now();

      const detachListeners = () => {
        if (!listenersAttached) return;
        listenersAttached = false;
        wrap.removeEventListener('pointerdown', onPointerTrigger);
        this.dom.screen?.removeEventListener('pointerdown', onScreenPointerTrigger);
        window.removeEventListener('keydown', onKeyTrigger);
      };

      const hideAndResolve = (mult) => {
        clearTimeout(hardTimeout);
        clearTimeout(feedbackTimer);
        cancelAnimationFrame(rafId);
        cancelAnimationFrame(attachRafId);
        detachListeners();
        if (this._timingCancel === cancelSilently) {
          this._timingCancel = null;
        }
        wrap.classList.add('is-hidden');
        resolve(mult);
      };

      const cancelSilently = () => {
        if (settled) return;
        settled = true;
        hideAndResolve(1.0);
      };

      const commitJudge = (timedOut = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimeout);
        cancelAnimationFrame(rafId);
        cancelAnimationFrame(attachRafId);
        detachListeners();

        const diff = Math.abs(currentScale - TIMING_TARGET_SCALE);
        let mult = 1.0;
        let gradeText = 'GOOD';
        let subText = 'ダメージ 1.00倍';
        let accentColor = '#cbd5e1';

        if (!timedOut && diff <= TIMING_PERFECT_TOLERANCE) {
          mult = 1.30;
          gradeText = 'PERFECT!!';
          subText = '超ダメージ 1.30倍！';
          accentColor = '#ffe28a';
          this._playSfx('ui_confirm');
        } else if (!timedOut && diff <= TIMING_GREAT_TOLERANCE) {
          mult = 1.15;
          gradeText = 'GREAT!';
          subText = 'ダメージ 1.15倍！';
          accentColor = '#38bdf8';
          this._playSfx('ui_confirm');
        } else {
          mult = 1.0;
          gradeText = timedOut ? 'GOOD' : 'GOOD';
          subText = '通常ヒット 1.00倍';
          accentColor = '#cbd5e1';
          if (!timedOut) {
            this._playSfx('ui_click');
          }
        }

        if (labelEl) {
          labelEl.textContent = gradeText;
          labelEl.style.color = accentColor;
        }
        if (subEl) {
          subEl.textContent = subText;
          subEl.style.color = accentColor;
        }
        ring.style.borderColor = accentColor;
        ring.style.boxShadow = `0 0 26px ${accentColor}`;
        if (targetRing && mult >= 1.3) {
          targetRing.style.borderColor = '#fff7cc';
          targetRing.style.boxShadow = '0 0 34px rgba(255, 226, 138, 1), inset 0 0 18px rgba(255, 226, 138, 0.8)';
        }

        const feedbackDelay = timedOut ? 140 : TIMING_FEEDBACK_MS;
        feedbackTimer = setTimeout(() => {
          hideAndResolve(mult);
        }, feedbackDelay);
      };

      const onPointerTrigger = (event) => {
        event.preventDefault();
        event.stopPropagation();
        commitJudge(false);
      };

      // タブレットでリングのすぐ周囲を叩いても反応させる（補助ボタン押下は除外）
      const onScreenPointerTrigger = (event) => {
        const target = event.target;
        if (!target) return;
        if (target.closest?.('.battle-top-hud, .battle-bottom-dock, #topbar-controls, .modal-backdrop')) {
          return;
        }
        if (target.closest?.('#timing-ring-wrap')) {
          return; // wrap側リスナーで処理
        }
        event.preventDefault();
        commitJudge(false);
      };

      const onKeyTrigger = (event) => {
        if (event.code === 'Space' || event.key === ' ' || event.code === 'Enter') {
          event.preventDefault();
          commitJudge(false);
        }
      };

      // 直前の技ボタン押下イベントの誤吸いを防ぐため次フレームでリスナー登録
      attachRafId = requestAnimationFrame(() => {
        if (settled) return;
        listenersAttached = true;
        wrap.addEventListener('pointerdown', onPointerTrigger);
        this.dom.screen?.addEventListener('pointerdown', onScreenPointerTrigger);
        window.addEventListener('keydown', onKeyTrigger);
      });

      const tick = (now) => {
        if (settled) return;
        const elapsed = now - startTime;
        const progress = clamp(elapsed / TIMING_DURATION_MS, 0, 1);
        currentScale = TIMING_SCALE_START - (TIMING_SCALE_START - TIMING_SCALE_END) * progress;

        ring.style.transform = `scale(${currentScale.toFixed(4)})`;

        const diff = Math.abs(currentScale - TIMING_TARGET_SCALE);
        if (diff <= TIMING_PERFECT_TOLERANCE) {
          ring.style.borderColor = '#ffe28a';
          ring.style.boxShadow = '0 0 24px rgba(255, 226, 138, 0.98)';
        } else if (diff <= TIMING_GREAT_TOLERANCE) {
          ring.style.borderColor = '#38bdf8';
          ring.style.boxShadow = '0 0 18px rgba(56, 189, 248, 0.88)';
        } else {
          ring.style.borderColor = 'rgba(186, 230, 253, 0.78)';
          ring.style.boxShadow = '0 0 10px rgba(56, 189, 248, 0.45)';
        }

        if (progress >= 1) {
          commitJudge(true);
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      // バックグラウンドタブ等で rAF が止まっても確実に解決するフェイルセーフタイマー
      const hardTimeout = setTimeout(() => {
        commitJudge(true);
      }, TIMING_DURATION_MS + 180);

      this._timingCancel = cancelSilently;
      rafId = requestAnimationFrame(tick);
    });
  }

  /**
   * 3D画面上の指定正規化座標 (0..1) に立体ダメージ数字ポップアップを表示する
   */
  spawnDamagePopup({ x = 0.5, y = 0.4, text = '', kind = 'normal', subText = '' } = {}) {
    const layer = this.dom.damagePopups;
    if (!layer) return;

    // 同時表示数上限ガード
    while (layer.childElementCount >= MAX_ACTIVE_POPUPS && layer.firstElementChild) {
      layer.firstElementChild.remove();
    }

    const clampedX = clamp(Number(x), 0.08, 0.92);
    const clampedY = clamp(Number(y), 0.14, 0.86);
    const jitterX = (Math.random() - 0.5) * 0.035;
    const jitterY = (Math.random() - 0.5) * 0.025;

    const popup = document.createElement('div');
    popup.className = 'damage-popup';
    popup.dataset.kind = kind;
    popup.style.left = `${clamp(clampedX + jitterX, 0.06, 0.94) * 100}%`;
    popup.style.top = `${clamp(clampedY + jitterY, 0.12, 0.88) * 100}%`;

    if (kind === 'crit') {
      popup.classList.add('is-crit');
    } else if (kind === 'heal') {
      popup.classList.add('is-heal');
    }

    const valEl = document.createElement('span');
    valEl.className = 'damage-popup-val';
    valEl.textContent = String(text);

    // kind 別の立体ポップアップ配色・強調
    if (kind === 'effective') {
      valEl.style.color = '#ffb347';
      valEl.style.textShadow = '0 3px 0 #5c1905, 0 0 18px rgba(255, 136, 36, 0.9)';
      valEl.style.fontSize = 'clamp(32px, 4.3vw, 50px)';
    } else if (kind === 'resist') {
      valEl.style.color = '#93c5fd';
      valEl.style.textShadow = '0 3px 0 #0f172a, 0 0 12px rgba(59, 130, 246, 0.65)';
      valEl.style.fontSize = 'clamp(24px, 3.1vw, 36px)';
    } else if (kind === 'miss') {
      valEl.style.color = '#cbd5e1';
      valEl.style.fontStyle = 'italic';
      valEl.style.fontSize = 'clamp(24px, 3.1vw, 36px)';
    } else if (kind === 'status') {
      valEl.style.color = '#e9d5ff';
      valEl.style.textShadow = '0 3px 0 #2e1065, 0 0 16px rgba(168, 85, 247, 0.85)';
      valEl.style.fontSize = 'clamp(22px, 2.8vw, 32px)';
    }

    popup.appendChild(valEl);

    if (subText) {
      const subEl = document.createElement('span');
      subEl.className = 'damage-popup-sub';
      subEl.textContent = String(subText);
      if (kind === 'effective') {
        subEl.style.color = '#ffe28a';
        subEl.style.border = '1px solid rgba(255, 179, 71, 0.65)';
      } else if (kind === 'resist') {
        subEl.style.color = '#bae6fd';
      } else if (kind === 'heal') {
        subEl.style.color = '#86efac';
      }
      popup.appendChild(subEl);
    }

    layer.appendChild(popup);

    const removeTimer = setTimeout(() => {
      this._popupTimers.delete(removeTimer);
      popup.remove();
    }, 1120);
    this._popupTimers.add(removeTimer);
  }

  /**
   * バトル決着リザルトモーダルを表示する
   */
  showResultModal({
    won = true,
    title = '',
    subtitle = '',
    kicker = '',
    rewardMedals = 0,
    summary = '',
    extraNote = '',
    showNext = false,
    nextLabel = '次の試合へ',
  } = {}) {
    const modal = this.dom.modalResult;
    if (!modal) return;

    this._cancelPendingEffects();
    this.setCommandsEnabled(false);

    if (this.dom.resultCrownIco) {
      this.dom.resultCrownIco.textContent = won ? '🏆' : '🔥';
    }
    if (this.dom.resultKicker) {
      this.dom.resultKicker.textContent = kicker || (won ? 'VICTORY' : 'BATTLE RESULT');
    }
    if (this.dom.resultTitle) {
      this.dom.resultTitle.textContent = title || (won ? 'しょうり！！' : 'ざんねん…');
      this.dom.resultTitle.style.color = won ? '#ffe28a' : '#fca5a5';
    }
    if (this.dom.resultSubtitle) {
      this.dom.resultSubtitle.textContent = subtitle || '';
    }
    if (this.dom.resultRewardMedals) {
      const medalsNum = Math.max(0, Math.round(Number(rewardMedals || 0)));
      this.dom.resultRewardMedals.textContent = medalsNum > 0 ? `+${medalsNum} 🏅` : '0 🏅';
    }
    if (this.dom.resultMatchSummary) {
      this.dom.resultMatchSummary.textContent = summary || 'バトル決着';
    }

    if (this.dom.resultExtraNote) {
      if (extraNote) {
        this.dom.resultExtraNote.textContent = String(extraNote);
        this.dom.resultExtraNote.classList.remove('is-hidden');
      } else {
        this.dom.resultExtraNote.textContent = '';
        this.dom.resultExtraNote.classList.add('is-hidden');
      }
    }

    if (this.dom.btnResultNext) {
      this.dom.btnResultNext.textContent = nextLabel || '次の試合へ';
      this.dom.btnResultNext.classList.toggle('is-hidden', !showNext);
    }

    modal.classList.remove('is-hidden');
  }

  /**
   * バトル決着リザルトモーダルを閉じる
   */
  hideResultModal() {
    this.dom.modalResult?.classList.add('is-hidden');
  }
}
