/**
 * 竜の星庭 — 画面コントローラー (UIScreens)
 *
 * 契約:
 *   - index.html / styles/main.css の実DOM ID・クラス完全準拠
 */

import { ELEMENTS, DRAGONS, getDragonById } from '../data/dragons.js';
import { TRAININGS, FOODS, TOURNAMENTS, getSkillById } from '../data/skills.js';

const SCREEN_LABELS = {
  title: 'タイトル',
  home: '闘技場ロビー',
  'training-select': '育てるドラゴンえらび',
  training: 'ドラゴン育成',
  tournament: '天空杯トーナメント',
  versus: 'フリー / 2人対戦',
  battle: '天空の対戦場',
  dex: '3D観察室',
};

const STAT_META = [
  { key: 'hp', label: 'たいりょく', short: 'HP' },
  { key: 'atk', label: 'こうげき', short: 'こうげき' },
  { key: 'def', label: 'ぼうぎょ', short: 'ぼうぎょ' },
  { key: 'spd', label: 'すばやさ', short: 'すばやさ' },
  { key: 'mag', label: 'ブレス力', short: 'ブレス' },
];

const BASE_STAT_MAX = { hp: 580, atk: 145, def: 135, spd: 145, mag: 145 };
const TRAIN_STAT_MAX = { hp: 1100, atk: 280, def: 280, spd: 280, mag: 280 };

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getElInfo(elementId) {
  return ELEMENTS[elementId] || { id: 'fire', name: '無', color: '#d8a23f' };
}

function getMoodLabel(mood) {
  const m = Number(mood) || 0;
  if (m >= 85) return '絶好調';
  if (m >= 65) return '好調';
  if (m >= 40) return 'ふつう';
  if (m >= 20) return 'つかれ気味';
  return 'ヘトヘト';
}

function formatGainsBrief(statGains = {}) {
  const parts = [];
  for (const m of STAT_META) {
    const val = Number(statGains[m.key] || 0);
    if (val > 0) {
      parts.push(`${m.short}+${val}`);
    }
  }
  return parts.slice(0, 3).join(' / ') || 'バランス成長';
}

function $(id) {
  return typeof document !== 'undefined' ? document.getElementById(id) : null;
}

function setText(id, text) {
  const el = $(id);
  if (el) el.textContent = String(text ?? '');
}

function setHidden(idOrEl, hidden) {
  const el = typeof idOrEl === 'string' ? $(idOrEl) : idOrEl;
  if (el) el.classList.toggle('is-hidden', Boolean(hidden));
}

function setElementBadge(id, elementId) {
  const el = $(id);
  if (!el) return;
  const info = getElInfo(elementId);
  el.dataset.element = info.id;
  el.textContent = info.name;
}

function updateStatBars(prefix, stats, maxTable) {
  if (!stats) return;
  for (const m of STAT_META) {
    const val = Math.round(Number(stats[m.key] || 0));
    const maxVal = maxTable[m.key] || 150;
    const pct = clamp((val / maxVal) * 100, 6, 100);
    const bar = $(`${prefix}-bar-${m.key}`);
    const num = $(`${prefix}-val-${m.key}`);
    if (bar) bar.style.width = `${pct.toFixed(1)}%`;
    if (num) num.textContent = String(val);
  }
}

export class UIScreens {
  constructor(store, callbacks = {}) {
    this.store = store;
    this._cb = callbacks || {};

    this._currentScreen = 'title';
    this._selectedHomeRosterUid = null;

    // 育成パートナー選択状態
    this._trainingSelectFilter = 'all';
    this._selectedTrainingDragonId = DRAGONS[0]?.id || 'oryu';

    // 育成画面メッセージ・モーダル状態
    this._trainingMessage = '';
    this._trainingModalOnOk = null;
    this._skillSwapSlotIndex = 0;
    this._skillSwapHighlightId = null;

    // トーナメント画面状態
    this._selectedTournamentId = TOURNAMENTS[0]?.id || 'bronze';
    this._selectedTournamentFighterKey = null;
    this._selectedTournamentRoundIndex = null;

    // フリー/2P/観戦画面状態
    this._versusMode = 'cpu';
    this._versusSources = ['species', 'species'];
    this._versusPicks = [
      { source: 'species', id: DRAGONS[0]?.id || 'oryu' },
      { source: 'species', id: 'crimson_flame' },
    ];

    // 観察室状態
    this._dexFilter = 'all';
    this._selectedDexDragonId = DRAGONS[0]?.id || 'oryu';

    // リセット2段階確認タイマー
    this._resetConfirmArmed = false;
    this._resetConfirmTimer = null;

    this._bindEvents();
    this.syncTopbar();
  }

  // =========================================================================
  // 共通ナビゲーション・トップバー・トースト
  // =========================================================================

  showScreen(screenId) {
    if (!screenId) return;
    this._currentScreen = screenId;

    if (typeof document !== 'undefined') {
      const screens = document.querySelectorAll('.screen');
      screens.forEach((sec) => {
        const isTarget = sec.id === `screen-${screenId}` || sec.dataset.screen === screenId;
        sec.classList.toggle('is-active', isTarget);
      });

      if (document.body) {
        document.body.dataset.activeScreen = screenId;
        document.body.dataset.screen = screenId;
      }
    }

    setText('topbar-screen-label', SCREEN_LABELS[screenId] || '闘技場');
    this.syncTopbar();
  }

  getCurrentScreen() {
    return this._currentScreen;
  }

  syncTopbar() {
    const state = this._getSafeState();
    const settings = state.settings || {};

    setText('topbar-medal-count', Number(state.medals || 0).toLocaleString('ja-JP'));

    const muteBtn = $('btn-mute');
    if (muteBtn) {
      const muted = Boolean(settings.muted);
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      const iconEl = muteBtn.querySelector('[data-mute-icon]');
      if (iconEl) iconEl.textContent = muted ? '🔇' : '🔊';
    }

    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('low-power', Boolean(settings.lowPowerMode));
      document.body.classList.toggle('reduce-motion', Boolean(settings.reduceMotion));
    }
  }

  showToast(message, type = 'info') {
    const container = $('toast-container');
    if (!container || !message) return;

    while (container.children.length >= 4) {
      container.removeChild(container.firstElementChild);
    }

    const item = document.createElement('div');
    item.className = 'toast-item';
    item.dataset.toastType = type;
    if (type === 'success') {
      item.style.borderColor = '#4ade80';
      item.style.color = '#bbf7d0';
    } else if (type === 'warn') {
      item.style.borderColor = '#fb7185';
      item.style.color = '#fecdd3';
    }
    item.textContent = String(message);
    container.appendChild(item);

    if (typeof setTimeout === 'function') {
      setTimeout(() => {
        item.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        item.style.opacity = '0';
        item.style.transform = 'translateY(-8px)';
        setTimeout(() => {
          if (item.parentNode === container) {
            container.removeChild(item);
          }
        }, 260);
      }, 2600);
    }
  }

  // =========================================================================
  // 1. ホーム画面 (#screen-home)
  // =========================================================================

  renderHome() {
    const state = this._getSafeState();
    const roster = Array.isArray(state.roster) ? state.roster : [];
    const unlockedCount = this._countUnlockedDragons(state);

    const byDragon = state.records?.byDragon || {};
    const trainedTotal = Object.values(byDragon).reduce(
      (sum, rec) => sum + (Number(rec?.trainedCount) || 0),
      0,
    );
    const raisedCount = Math.max(roster.length, trainedTotal);

    const tournamentClears = state.tournamentClears || {};
    const crowns = Object.values(tournamentClears).reduce(
      (sum, entry) => sum + (Number(entry?.clears) || 0),
      0,
    );

    setText('home-stat-wins', Number(state.records?.wins || 0));
    setText('home-stat-raised', raisedCount);
    setText('home-stat-unlocked', `${unlockedCount} / ${DRAGONS.length}`);
    setText('home-stat-crowns', `${crowns}冠`);

    // 育成中バナー
    const tr = state.activeTraining;
    if (tr) {
      setHidden('home-active-training-banner', false);
      const maxTurns = Math.max(1, Number(tr.maxTurns || 12));
      const currentTurn = clamp(Number(tr.turn || 1), 1, maxTurns);
      const remaining = Math.max(0, maxTurns - (currentTurn - 1));
      const statusText = tr.finished
        ? `${tr.nickname}（殿堂入りまち！）`
        : `${tr.nickname}（あと ${remaining} 回・${currentTurn}/${maxTurns}）`;
      setText('home-resume-text', statusText);
    } else {
      setHidden('home-active-training-banner', true);
    }

    // マイドラゴンドック
    setText('home-roster-count', `${roster.length} / 12`);
    const listEl = $('home-roster-list');
    if (listEl) {
      if (roster.length === 0) {
        this._selectedHomeRosterUid = null;
        listEl.innerHTML =
          '<div class="roster-empty">まだマイドラゴンがいないよ。「ドラゴン育成」で最初の1体をそだてよう！</div>';
      } else {
        if (
          this._selectedHomeRosterUid &&
          !roster.some((r) => r.uid === this._selectedHomeRosterUid)
        ) {
          this._selectedHomeRosterUid = null;
        }
        listEl.innerHTML = roster
          .map((item) => {
            const spec = getDragonById(item.dragonId) || DRAGONS[0];
            const el = getElInfo(item.element || spec?.element);
            const selected = item.uid === this._selectedHomeRosterUid;
            const power = item.powerScore || Math.round(
              (item.stats?.hp || 0) * 0.35 +
              (item.stats?.atk || 0) +
              (item.stats?.def || 0) +
              (item.stats?.spd || 0) +
              (item.stats?.mag || 0),
            );
            return `
              <button
                type="button"
                class="roster-card${selected ? ' is-selected' : ''}"
                role="listitem"
                data-roster-uid="${escapeHtml(item.uid)}"
                data-dragon-id="${escapeHtml(item.dragonId)}"
                data-element="${escapeHtml(el.id)}"
              >
                <span class="roster-card-info">
                  <span class="roster-card-name">${escapeHtml(item.name || spec?.name)}</span>
                  <span class="roster-card-meta">${escapeHtml(spec?.name || '')}・${escapeHtml(el.name)}・総合${escapeHtml(power)}</span>
                </span>
                <span class="rank-badge">${escapeHtml(item.rank || 'C')}</span>
              </button>
            `;
          })
          .join('');
      }
    }

    // ステージキャプション更新
    const selectedRoster = roster.find((r) => r.uid === this._selectedHomeRosterUid);
    if (selectedRoster) {
      const spec = getDragonById(selectedRoster.dragonId);
      setText(
        'home-showcase-name',
        `${selectedRoster.name}（${spec?.name || ''}・ランク ${selectedRoster.rank || 'C'}）`,
      );
    } else {
      const lead = DRAGONS[0];
      if (lead) {
        setText('home-showcase-name', `${lead.name} — ${lead.title}`);
      }
    }

    this.syncTopbar();
  }

  // =========================================================================
  // 2. 育成パートナー選択画面 (#screen-training-select)
  // =========================================================================

  renderTrainingSelect(selectedDragonId = null) {
    if (selectedDragonId && getDragonById(selectedDragonId)) {
      this._selectedTrainingDragonId = selectedDragonId;
    }

    const state = this._getSafeState();
    const filter = this._trainingSelectFilter;

    // フィルタタブ同期
    const filterWrap = $('training-select-filters');
    if (filterWrap) {
      filterWrap.querySelectorAll('.filter-pill').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.filter === filter);
      });
    }

    const filtered = DRAGONS.filter((d) => {
      if (filter === 'myth') return d.origin === 'myth';
      if (filter === 'royal') return d.origin === 'royal';
      return true;
    });

    if (!filtered.some((d) => d.id === this._selectedTrainingDragonId) && filtered[0]) {
      this._selectedTrainingDragonId = filtered[0].id;
    }

    const grid = $('training-dragon-grid');
    if (grid) {
      grid.innerHTML = filtered
        .map((d) => {
          const unlocked = this._isUnlocked(d.id, state);
          const selected = d.id === this._selectedTrainingDragonId;
          const el = getElInfo(d.element);
          return `
            <button
              type="button"
              class="dragon-tile${selected ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}"
              role="listitem"
              data-dragon-id="${escapeHtml(d.id)}"
              data-element="${escapeHtml(el.id)}"
            >
              <span class="dragon-tile-top">
                <span class="dragon-tile-num">No.${escapeHtml(d.number)}</span>
                ${
                  unlocked
                    ? `<span class="element-badge" data-element="${escapeHtml(el.id)}">${escapeHtml(el.name)}</span>`
                    : `<span class="dragon-tile-lock">🔒 ${escapeHtml(d.unlockCost)}</span>`
                }
              </span>
              <span class="dragon-tile-name">${escapeHtml(d.name)}</span>
            </button>
          `;
        })
        .join('');
    }

    const active = getDragonById(this._selectedTrainingDragonId) || DRAGONS[0];
    if (!active) return;

    const unlocked = this._isUnlocked(active.id, state);
    setText('select-preview-number', `No.${active.number}`);
    const rarityEl = $('select-preview-rarity');
    if (rarityEl) {
      rarityEl.textContent = active.rarity;
      rarityEl.dataset.rarity = active.rarity;
    }

    setText('select-dragon-name', active.name);
    setElementBadge('select-dragon-element', active.element);
    setText('select-dragon-title', active.title);
    updateStatBars('select', active.baseStats, BASE_STAT_MAX);
    setText('select-dragon-lore', active.lore);

    const nickInput = $('input-dragon-nickname');
    if (nickInput) {
      nickInput.placeholder = `例：${active.name}`;
    }

    if (unlocked) {
      setHidden('btn-unlock-selected', true);
      setHidden('btn-start-training', false);
    } else {
      setHidden('btn-unlock-selected', false);
      setText('btn-unlock-selected-label', `メダル ${active.unlockCost} で解放する`);
      setHidden('btn-start-training', true);
    }

    this.syncTopbar();
  }

  // =========================================================================
  // 3. 育成画面 (#screen-training)
  // =========================================================================

  renderTraining() {
    const state = this._getSafeState();
    const tr = state.activeTraining;
    if (!tr) {
      setText('train-message', '育成中のドラゴンがいません。「ドラゴン育成」から選んで始めよう！');
      const cmdList = $('train-commands-list');
      if (cmdList) cmdList.innerHTML = '';
      setHidden('btn-train-finish', true);
      return;
    }

    const spec = getDragonById(tr.dragonId) || DRAGONS[0];
    const elId = spec?.element || 'fire';

    setText('train-dragon-name', tr.nickname || spec?.name || 'ドラゴン');
    setElementBadge('train-dragon-element', elId);

    const rankEl = $('train-dragon-rank');
    if (rankEl) {
      rankEl.textContent = `ランク ${tr.rank || 'C'}`;
      rankEl.dataset.rank = tr.rank || 'C';
    }

    const maxTurns = Math.max(1, Number(tr.maxTurns || 12));
    const currentTurn = clamp(Number(tr.turn || 1), 1, maxTurns);
    const completedTurns = tr.finished ? maxTurns : Math.max(0, currentTurn - 1);
    const remaining = Math.max(0, maxTurns - completedTurns);
    setText(
      'train-turn-display',
      tr.finished ? '完了！' : `あと ${remaining} 回（${currentTurn}/${maxTurns}）`,
    );

    const maxStamina = Math.max(1, Number(tr.maxStamina || 100));
    const stamina = clamp(Number(tr.stamina || 0), 0, maxStamina);
    setText('train-stamina-text', `${stamina} / ${maxStamina}`);
    const staminaBar = $('train-stamina-bar');
    if (staminaBar) {
      staminaBar.style.width = `${((stamina / maxStamina) * 100).toFixed(1)}%`;
    }

    const mood = clamp(Number(tr.mood || 0), 0, 100);
    setText('train-mood-text', getMoodLabel(mood));
    const moodBar = $('train-mood-bar');
    if (moodBar) {
      moodBar.style.width = `${mood}%`;
    }

    updateStatBars('train', tr.stats, TRAIN_STAT_MAX);

    // 覚えている技4枠（通常枠をタップして習得済み技と入れ替え可能）
    const skillsEl = $('train-skills-list');
    if (skillsEl) {
      const skillIds = Array.isArray(tr.skills) ? tr.skills : [];
      const knownPool = this._getTrainingKnownSkillIds(tr);
      const reserveCount = knownPool.filter((id) => !skillIds.includes(id)).length;
      skillsEl.dataset.reserveCount = String(reserveCount);
      skillsEl.innerHTML = skillIds
        .map((sid, idx) => {
          const sk = getSkillById(sid);
          const skEl =
            !sk?.element || sk.element === 'self' || sk.element === 'neutral'
              ? elId
              : sk.element;
          const isUlt = Boolean(sk?.isUltimate || (tr.ultimateSkill && sid === tr.ultimateSkill));
          const prefix = isUlt ? '⚡' : '';
          const swapHint = isUlt
            ? ''
            : `<span aria-hidden="true" style="flex-shrink:0;font-size:10px;opacity:${reserveCount > 0 ? '0.95' : '0.6'};color:${reserveCount > 0 ? '#ffe28a' : 'inherit'};">⇄</span>`;
          const tooltip = isUlt
            ? `${sk?.description || ''}（超必殺奥義枠は固定）`
            : `${sk?.description || ''}（タップでわざ入れ替え）`;
          return `
            <button
              type="button"
              class="mini-skill-chip mini-skill-btn${isUlt ? ' is-ultimate-slot' : ' is-swappable'}"
              data-element="${escapeHtml(skEl)}"
              data-skill-slot="${idx}"
              data-skill-id="${escapeHtml(sid)}"
              data-is-ultimate="${isUlt ? '1' : '0'}"
              title="${escapeHtml(tooltip)}"
              style="display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%;text-align:left;color:inherit;cursor:${isUlt ? 'default' : 'pointer'};"
            >
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(prefix + (sk?.name || sid))}</span>
              ${swapHint}
            </button>
          `;
        })
        .join('');
    }

    // 実況メッセージ
    const defaultMsg = tr.finished
      ? `12ターンの育成が完了！ランク ${tr.rank} の${tr.nickname}を殿堂入り登録しよう！`
      : this._trainingMessage || '特訓をえらんで、最強のドラゴンへ育て上げよう！';
    setText('train-message', defaultMsg);

    // 特訓5種コマンド
    const cmdList = $('train-commands-list');
    if (cmdList) {
      cmdList.innerHTML = TRAININGS.map((t) => {
        const gainsText = formatGainsBrief(t.statGains);
        const lowWarning = stamina < Number(t.staminaCost || 0) ? ' ⚠' : '';
        return `
          <button
            type="button"
            class="train-cmd-btn"
            data-training-id="${escapeHtml(t.id)}"
            title="${escapeHtml(t.desc || '')}"
            ${tr.finished ? 'disabled' : ''}
          >
            <span class="train-cmd-ico" aria-hidden="true">${escapeHtml(t.icon || '🔥')}</span>
            <span class="train-cmd-body">
              <span class="train-cmd-name">${escapeHtml(t.name)}</span>
              <span class="train-cmd-gains">${escapeHtml(gainsText)}</span>
            </span>
            <span class="train-cmd-cost">⚡-${escapeHtml(t.staminaCost)}${lowWarning}</span>
          </button>
        `;
      }).join('');
    }

    const restBtn = $('btn-train-rest');
    if (restBtn) restBtn.disabled = Boolean(tr.finished);
    const feedBtn = $('btn-train-feed');
    if (feedBtn) feedBtn.disabled = Boolean(tr.finished);
    setHidden('btn-train-finish', !tr.finished);

    this.syncTopbar();
  }

  setTrainingMessage(message) {
    this._trainingMessage = String(message || '');
    setText('train-message', this._trainingMessage);
  }

  showTrainingStatPopups(gains) {
    const layer = $('training-popups');
    if (!layer || !gains || typeof gains !== 'object') return;

    const entries = STAT_META.map((m) => ({
      label: m.short,
      val: Math.round(Number(gains[m.key] || 0)),
    })).filter((e) => e.val !== 0);

    if (entries.length === 0) return;

    entries.forEach((entry, idx) => {
      const pop = document.createElement('div');
      pop.className = 'train-popup';
      const sign = entry.val > 0 ? '+' : '';
      pop.textContent = `${entry.label} ${sign}${entry.val}`;
      pop.style.top = `${36 + idx * 8}%`;
      pop.style.animationDelay = `${idx * 0.11}s`;
      if (entry.val < 0) {
        pop.style.borderColor = '#fb7185';
        pop.style.color = '#fecdd3';
      }
      layer.appendChild(pop);

      if (typeof setTimeout === 'function') {
        setTimeout(() => {
          if (pop.parentNode === layer) layer.removeChild(pop);
        }, 1550 + idx * 120);
      }
    });
  }

  showTrainingResultModal({ title = '特訓レポート', bodyHtml = '', onOk = null } = {}) {
    const modal = $('modal-training-overlay');
    if (!modal) {
      if (typeof onOk === 'function') onOk();
      return;
    }

    setText('training-modal-title', title);
    const bodyEl = $('training-modal-body');
    if (bodyEl) bodyEl.innerHTML = bodyHtml;

    const okBtn = $('btn-training-modal-ok');
    if (okBtn) okBtn.textContent = 'OK';
    setHidden('training-modal-footer', false);

    this._trainingModalOnOk = typeof onOk === 'function' ? onOk : null;
    setHidden(modal, false);
  }

  openFeedModal() {
    const modal = $('modal-training-overlay');
    if (!modal) return;

    const state = this._getSafeState();
    const medals = Number(state.medals || 0);

    setText('training-modal-title', `🍖 エサをえらぶ（所持 ${medals} メダル）`);

    const bodyEl = $('training-modal-body');
    if (bodyEl) {
      const itemsHtml = FOODS.map((food) => {
        const cost = Number(food.cost || 0);
        const canAfford = cost <= 0 || medals >= cost;
        const recover = Number(food.staminaRecover ?? food.staminaRestore ?? 25);
        const mood = Number(food.moodDelta ?? 10);
        const costLabel = cost <= 0 ? '無料' : `🏅 ${cost}`;
        return `
          <button
            type="button"
            class="food-item-btn"
            data-food-id="${escapeHtml(food.id)}"
            ${canAfford ? '' : 'disabled'}
          >
            <span class="train-cmd-ico" aria-hidden="true">${escapeHtml(food.icon || '🍖')}</span>
            <span class="train-cmd-body">
              <span class="train-cmd-name">${escapeHtml(food.name)}</span>
              <span class="train-cmd-gains">⚡+${escapeHtml(recover)} / 🔥調子+${escapeHtml(mood)} / ${escapeHtml(formatGainsBrief(food.statGains))}</span>
            </span>
            <span class="rank-badge">${escapeHtml(costLabel)}</span>
          </button>
        `;
      }).join('');

      bodyEl.innerHTML = `<div class="food-list">${itemsHtml}</div>`;
    }

    const okBtn = $('btn-training-modal-ok');
    if (okBtn) okBtn.textContent = 'とじる';
    setHidden('training-modal-footer', false);
    this._trainingModalOnOk = null;
    setHidden(modal, false);
  }

  closeTrainingModal(invokeCallback = true) {
    setHidden('modal-training-overlay', true);
    const cb = this._trainingModalOnOk;
    this._trainingModalOnOk = null;
    if (invokeCallback && typeof cb === 'function') {
      cb();
    }
  }

  _getTrainingKnownSkillIds(tr) {
    if (!tr) return [];
    const ids = [];
    const pushUnique = (id) => {
      if (typeof id === 'string' && id && !ids.includes(id)) {
        ids.push(id);
      }
    };
    if (Array.isArray(tr.skills)) tr.skills.forEach(pushUnique);
    if (Array.isArray(tr.knownSkills)) tr.knownSkills.forEach(pushUnique);
    if (Array.isArray(tr.learnedSkills)) tr.learnedSkills.forEach(pushUnique);
    return ids;
  }

  _getSwappableSkillSlots(tr) {
    const skills = Array.isArray(tr?.skills) ? tr.skills : [];
    const slots = [];
    for (let i = 0; i < Math.min(4, skills.length); i++) {
      const sid = skills[i];
      const sk = getSkillById(sid);
      const isUlt = Boolean(sk?.isUltimate || (tr.ultimateSkill && sid === tr.ultimateSkill));
      if (!isUlt) slots.push(i);
    }
    return slots.length > 0 ? slots : [0, 1, 2];
  }

  openSkillSwapModal(slotIndex = null, highlightSkillId = null, onAfterClose = null) {
    const modal = $('modal-training-overlay');
    const state = this._getSafeState();
    const tr = state.activeTraining;
    if (!modal || !tr) return;

    const swappableSlots = this._getSwappableSkillSlots(tr);
    const targetSlot =
      Number.isInteger(slotIndex) && swappableSlots.includes(slotIndex)
        ? slotIndex
        : swappableSlots[swappableSlots.length - 1] ?? 0;

    this._skillSwapSlotIndex = targetSlot;
    this._skillSwapHighlightId = highlightSkillId || null;

    this._renderSkillSwapModalContent();

    const okBtn = $('btn-training-modal-ok');
    if (okBtn) okBtn.textContent = 'とじる';
    setHidden('training-modal-footer', false);
    this._trainingModalOnOk = typeof onAfterClose === 'function' ? onAfterClose : null;
    setHidden(modal, false);
  }

  _renderSkillSwapModalContent() {
    const state = this._getSafeState();
    const tr = state.activeTraining;
    if (!tr) return;

    const spec = getDragonById(tr.dragonId) || DRAGONS[0];
    const dragonElId = spec?.element || 'fire';
    const equipped = Array.isArray(tr.skills) ? tr.skills : [];
    const swappableSlots = this._getSwappableSkillSlots(tr);
    if (!swappableSlots.includes(this._skillSwapSlotIndex)) {
      this._skillSwapSlotIndex = swappableSlots[0] ?? 0;
    }

    const activeSlot = this._skillSwapSlotIndex;
    const currentSlotSkillId = equipped[activeSlot] || null;
    const currentSlotSkill = currentSlotSkillId ? getSkillById(currentSlotSkillId) : null;

    setText(
      'training-modal-title',
      `🔄 わざ入れ替え（枠${activeSlot + 1}：${currentSlotSkill?.name || 'えらぶ'}）`,
    );

    const bodyEl = $('training-modal-body');
    if (!bodyEl) return;

    const knownIds = this._getTrainingKnownSkillIds(tr);
    const candidateIds = knownIds.filter((sid) => {
      const sk = getSkillById(sid);
      const isUlt = Boolean(sk?.isUltimate || (tr.ultimateSkill && sid === tr.ultimateSkill));
      return !isUlt;
    });

    // 控え技（未装備）と新習得ハイライト技を上に並べる
    const sortedCandidates = [...candidateIds].sort((a, b) => {
      const aHi = a === this._skillSwapHighlightId ? -2 : 0;
      const bHi = b === this._skillSwapHighlightId ? -2 : 0;
      if (aHi !== bHi) return aHi - bHi;
      const aEq = equipped.includes(a) ? 1 : 0;
      const bEq = equipped.includes(b) ? 1 : 0;
      return aEq - bEq;
    });

    const slotTabsHtml = swappableSlots
      .map((sIdx) => {
        const sid = equipped[sIdx];
        const sk = getSkillById(sid);
        const active = sIdx === activeSlot;
        return `
          <button
            type="button"
            class="filter-pill${active ? ' is-active' : ''}"
            data-swap-slot-tab="${sIdx}"
            style="flex:1;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
          >枠${sIdx + 1}: ${escapeHtml(sk?.name || '空き')}</button>
        `;
      })
      .join('');

    const reserveCount = sortedCandidates.filter((id) => !equipped.includes(id)).length;
    const guideText =
      reserveCount > 0
        ? `いれかえ先の枠をえらんで、習得済みのわざをタップしよう（ひかえ技 ${reserveCount}こ）`
        : '今の3つの枠のならび替えができるよ。特訓やイベントで新技をおぼえると候補がふえるよ！';

    const itemsHtml = sortedCandidates
      .map((sid) => {
        const sk = getSkillById(sid);
        const skEl =
          !sk?.element || sk.element === 'self' || sk.element === 'neutral'
            ? dragonElId
            : sk.element;
        const elInfo = getElInfo(skEl);
        const eqIdx = equipped.indexOf(sid);
        const isInTargetSlot = eqIdx === activeSlot;
        const isNewHighlight = sid === this._skillSwapHighlightId;

        const powerText =
          sk?.category === 'buff' || Number(sk?.power || 0) <= 0
            ? '補助・サポート'
            : `${sk?.category === 'breath' ? 'ブレス' : '近接'}・威力${Math.round(Number(sk?.power || 0))}`;
        const descText = sk?.description ? ` / ${sk.description}` : '';

        let statusLabel = 'セットする';
        let badgeStyle = '';
        if (isInTargetSlot) {
          statusLabel = 'セット中';
          badgeStyle = 'opacity:0.7;';
        } else if (eqIdx !== -1) {
          statusLabel = `枠${eqIdx + 1}と入替`;
        } else if (isNewHighlight) {
          statusLabel = '✨ NEW!';
          badgeStyle = 'background:rgba(56,189,248,0.28);border-color:#7dd3fc;color:#e0f2fe;';
        }

        return `
          <button
            type="button"
            class="food-item-btn skill-swap-item-btn"
            data-swap-skill-id="${escapeHtml(sid)}"
            data-swap-target-slot="${activeSlot}"
            ${isInTargetSlot ? 'disabled' : ''}
            style="${isNewHighlight ? 'border-color:#7dd3fc;box-shadow:0 0 12px rgba(56,189,248,0.28);' : ''}"
          >
            <span class="element-badge" data-element="${escapeHtml(elInfo.id)}" style="flex-shrink:0;">${escapeHtml(elInfo.name)}</span>
            <span class="train-cmd-body" style="min-width:0;flex:1;">
              <span class="train-cmd-name">${escapeHtml(sk?.name || sid)}</span>
              <span class="train-cmd-gains" style="white-space:normal;line-height:1.35;">${escapeHtml(powerText + descText)}</span>
            </span>
            <span class="rank-badge" style="flex-shrink:0;${badgeStyle}">${escapeHtml(statusLabel)}</span>
          </button>
        `;
      })
      .join('');

    bodyEl.innerHTML = `
      <div style="display:flex;gap:6px;margin-bottom:8px;">${slotTabsHtml}</div>
      <p style="margin:0 0 10px;font-size:12px;color:#cbd5e1;line-height:1.45;">${escapeHtml(guideText)}</p>
      <div class="food-list">${itemsHtml}</div>
    `;
  }

  // =========================================================================
  // 4. 天空杯トーナメント画面 (#screen-tournament)
  // =========================================================================

  renderTournament(selectedTournamentId = null, selectedFighterKey = null, _preserveRound = false) {
    const state = this._getSafeState();

    if (
      selectedTournamentId &&
      TOURNAMENTS.some((t) => t.id === selectedTournamentId)
    ) {
      if (this._selectedTournamentId !== selectedTournamentId) {
        this._selectedTournamentRoundIndex = null;
      }
      this._selectedTournamentId = selectedTournamentId;
    }

    const tourney =
      TOURNAMENTS.find((t) => t.id === this._selectedTournamentId) || TOURNAMENTS[0];
    if (!tourney) return;

    // タブ状態
    const tabsEl = $('tournament-tabs');
    if (tabsEl) {
      tabsEl.querySelectorAll('.tourney-tab').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.tournament === tourney.id);
      });
    }

    // 出撃候補リスト作成（マイドラゴン優先 + 解放済みドラゴン）
    const fighters = this._buildTournamentFighterCandidates(state);
    if (selectedFighterKey && fighters.some((f) => f.key === selectedFighterKey)) {
      this._selectedTournamentFighterKey = selectedFighterKey;
    } else if (
      !this._selectedTournamentFighterKey ||
      !fighters.some((f) => f.key === this._selectedTournamentFighterKey)
    ) {
      this._selectedTournamentFighterKey = fighters[0]?.key || null;
    }

    const fighterListEl = $('tournament-fighter-list');
    if (fighterListEl) {
      fighterListEl.innerHTML = fighters
        .map((f) => {
          const el = getElInfo(f.element);
          const selected = f.key === this._selectedTournamentFighterKey;
          const badgeText = f.source === 'roster' ? `👑 ${f.rank}` : f.rank;
          return `
            <button
              type="button"
              class="fighter-pick-item${selected ? ' is-selected' : ''}"
              role="listitem"
              data-fighter-key="${escapeHtml(f.key)}"
              data-dragon-id="${escapeHtml(f.dragonId)}"
              data-element="${escapeHtml(el.id)}"
            >
              <span class="roster-card-info">
                <span class="roster-card-name">${escapeHtml(f.name)}</span>
                <span class="roster-card-meta">${escapeHtml(f.meta)}</span>
              </span>
              <span class="rank-badge">${escapeHtml(badgeText)}</span>
            </button>
          `;
        })
        .join('');
    }

    // 進行状況＆ラウンド計算
    const clearInfo = state.tournamentClears?.[tourney.id] || { clears: 0, bestRound: -1 };
    const rounds = Array.isArray(tourney.rounds) ? tourney.rounds : [];
    const clears = Number(clearInfo.clears || 0);
    const bestRound = Number.isFinite(Number(clearInfo.bestRound))
      ? Number(clearInfo.bestRound)
      : -1;

    const defaultNextIdx =
      bestRound >= rounds.length - 1 ? 0 : clamp(bestRound + 1, 0, Math.max(0, rounds.length - 1));

    if (
      !_preserveRound ||
      this._selectedTournamentRoundIndex === null ||
      this._selectedTournamentRoundIndex < 0 ||
      this._selectedTournamentRoundIndex >= rounds.length
    ) {
      this._selectedTournamentRoundIndex = defaultNextIdx;
    }

    setText(
      'tournament-subtitle',
      `${tourney.name}（${tourney.difficulty}・推奨 ${tourney.recommendedRank}）`,
    );
    setText('tournament-title', '勝ち上がり表');

    const clearBadge = $('tournament-clear-badge');
    if (clearBadge) {
      clearBadge.classList.toggle('is-hidden', clears <= 0);
      clearBadge.textContent = clears > 1 ? `優勝 ${clears}回👑` : '優勝ずみ👑';
    }

    const roundsEl = $('tournament-rounds-list');
    if (roundsEl) {
      roundsEl.innerHTML = rounds
        .map((r, idx) => {
          const enemySpec = getDragonById(r.enemyDragonId || r.dragonId) || DRAGONS[0];
          const enemyName = r.customName || enemySpec?.name || 'なぞの竜';
          const el = getElInfo(enemySpec?.element);
          const isCleared = idx <= bestRound;
          const isCurrent = idx === this._selectedTournamentRoundIndex;
          const canSelect = clears > 0 || idx <= bestRound + 1;
          return `
            <button
              type="button"
              class="round-card${isCurrent ? ' is-current' : ''}${isCleared ? ' is-cleared' : ''}"
              data-round-index="${idx}"
              ${canSelect ? '' : 'disabled'}
            >
              <span class="round-card-left">
                <span class="round-label">${escapeHtml(r.label)} ${isCleared ? '✅' : ''}</span>
                <span class="round-enemy-name">${escapeHtml(enemyName)}</span>
                <span class="roster-card-meta">${escapeHtml(r.title || '')}・🏅${escapeHtml(r.rewardMedals)}</span>
              </span>
              <span class="element-badge" data-element="${escapeHtml(el.id)}">${escapeHtml(el.name)}</span>
            </button>
          `;
        })
        .join('');
    }

    const currentRound = rounds[this._selectedTournamentRoundIndex] || rounds[0];
    if (currentRound) {
      const enemySpec =
        getDragonById(currentRound.enemyDragonId || currentRound.dragonId) || DRAGONS[0];
      const enemyName = currentRound.customName || enemySpec?.name || 'なぞの竜';
      setText('tournament-enemy-name', enemyName);
      setElementBadge('tournament-enemy-element', enemySpec?.element || 'fire');
      setText(
        'tournament-enemy-info',
        `${currentRound.label}・${currentRound.title || ''}・賞金 ${currentRound.rewardMedals}メダル`,
      );
      setText('btn-tournament-start-label', `${currentRound.label}へ出撃する！`);
    }

    const startBtn = $('btn-tournament-start');
    if (startBtn) {
      startBtn.disabled = !this._selectedTournamentFighterKey || !currentRound;
    }

    this.syncTopbar();
  }

  // =========================================================================
  // 5. フリー対戦 / 2人対戦 / AI観戦画面 (#screen-versus)
  // =========================================================================

  renderVersus() {
    const state = this._getSafeState();

    // ルールタブ
    const modeTabs = $('versus-mode-tabs');
    if (modeTabs) {
      modeTabs.querySelectorAll('.seg-tab').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.battleMode === this._versusMode);
      });
    }

    // P1/P2タグ表記をモードに合わせて最適化
    if (typeof document !== 'undefined') {
      const p1Tag = document.querySelector('#screen-versus .tag-p1');
      const p2Tag = document.querySelector('#screen-versus .tag-p2');
      if (p1Tag) {
        p1Tag.textContent = this._versusMode === 'spectate' ? 'AI-1（ひだり）' : '1P（ひだり）';
      }
      if (p2Tag) {
        p2Tag.textContent =
          this._versusMode === 'pvp'
            ? '2P（みぎ）'
            : this._versusMode === 'spectate'
              ? 'AI-2（みぎ）'
              : 'CPU（みぎ）';
      }
    }

    this._renderVersusSide(0, state);
    this._renderVersusSide(1, state);

    this.syncTopbar();
  }

  _renderVersusSide(sideIndex, state) {
    const source = this._versusSources[sideIndex] || 'species';
    const pick = this._versusPicks[sideIndex];
    const sideNum = sideIndex === 0 ? 'p1' : 'p2';

    // ソースタブ同期
    if (typeof document !== 'undefined') {
      document
        .querySelectorAll(`#screen-versus .source-tab[data-side="${sideIndex}"]`)
        .forEach((btn) => {
          btn.classList.toggle('is-active', btn.dataset.source === source);
        });
    }

    // 選択中カード同期
    const resolved = this._resolveVersusPickInfo(pick, state);
    setText(`versus-${sideNum}-name`, resolved.name);
    setText(`versus-${sideNum}-meta`, resolved.meta);

    const listEl = $(`versus-${sideNum}-list`);
    if (!listEl) return;

    if (source === 'roster') {
      const roster = Array.isArray(state.roster) ? state.roster : [];
      if (roster.length === 0) {
        listEl.innerHTML =
          '<div class="roster-empty" style="grid-column: 1 / -1;">マイドラゴンがまだいません。「ドラゴン育成」で育てるとここで使えるよ！</div>';
        return;
      }

      listEl.innerHTML = roster
        .map((r) => {
          const spec = getDragonById(r.dragonId) || DRAGONS[0];
          const el = getElInfo(r.element || spec?.element);
          const selected = pick?.source === 'roster' && pick?.id === r.uid;
          return `
            <button
              type="button"
              class="dragon-tile${selected ? ' is-selected' : ''}"
              role="listitem"
              data-side="${sideIndex}"
              data-pick-source="roster"
              data-pick-id="${escapeHtml(r.uid)}"
              data-dragon-id="${escapeHtml(r.dragonId)}"
              data-element="${escapeHtml(el.id)}"
            >
              <span class="dragon-tile-top">
                <span class="rank-badge">${escapeHtml(r.rank || 'C')}</span>
                <span class="element-badge" data-element="${escapeHtml(el.id)}">${escapeHtml(el.name)}</span>
              </span>
              <span class="dragon-tile-name">${escapeHtml(r.name || spec?.name)}</span>
            </button>
          `;
        })
        .join('');
    } else {
      listEl.innerHTML = DRAGONS.map((d) => {
        const unlocked = this._isUnlocked(d.id, state);
        const el = getElInfo(d.element);
        const selected = pick?.source === 'species' && pick?.id === d.id;
        return `
          <button
            type="button"
            class="dragon-tile${selected ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}"
            role="listitem"
            data-side="${sideIndex}"
            data-pick-source="species"
            data-pick-id="${escapeHtml(d.id)}"
            data-dragon-id="${escapeHtml(d.id)}"
            data-element="${escapeHtml(el.id)}"
          >
            <span class="dragon-tile-top">
              <span class="dragon-tile-num">No.${escapeHtml(d.number)}</span>
              ${
                unlocked
                  ? `<span class="element-badge" data-element="${escapeHtml(el.id)}">${escapeHtml(el.name)}</span>`
                  : `<span class="dragon-tile-lock">🔒</span>`
              }
            </span>
            <span class="dragon-tile-name">${escapeHtml(d.name)}</span>
          </button>
        `;
      }).join('');
    }
  }

  // =========================================================================
  // 6. 3D観察室画面 (#screen-dex)
  // =========================================================================

  renderDex(selectedDragonId = null) {
    if (selectedDragonId && getDragonById(selectedDragonId)) {
      this._selectedDexDragonId = selectedDragonId;
    }

    const state = this._getSafeState();
    const unlockedCount = this._countUnlockedDragons(state);
    setText('dex-progress-badge', `${unlockedCount} / ${DRAGONS.length}`);

    const filter = this._dexFilter;
    const filtersEl = $('dex-filters');
    if (filtersEl) {
      filtersEl.querySelectorAll('.filter-pill').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.dexFilter === filter);
      });
    }

    const filtered = DRAGONS.filter((d) => {
      if (filter === 'all') return true;
      if (filter === 'myth' || filter === 'royal') return d.origin === filter;
      return d.element === filter;
    });

    if (!filtered.some((d) => d.id === this._selectedDexDragonId) && filtered[0]) {
      this._selectedDexDragonId = filtered[0].id;
    }

    const listEl = $('dex-dragon-list');
    if (listEl) {
      listEl.innerHTML = filtered
        .map((d) => {
          const unlocked = this._isUnlocked(d.id, state);
          const selected = d.id === this._selectedDexDragonId;
          const el = getElInfo(d.element);
          return `
            <button
              type="button"
              class="dex-list-item${selected ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}"
              role="listitem"
              data-dragon-id="${escapeHtml(d.id)}"
              data-element="${escapeHtml(el.id)}"
            >
              <span class="dex-item-left">
                <span class="dragon-tile-num">No.${escapeHtml(d.number)}</span>
                <span class="dex-item-name">${escapeHtml(d.name)}</span>
              </span>
              ${
                unlocked
                  ? `<span class="element-badge" data-element="${escapeHtml(el.id)}">${escapeHtml(el.name)}</span>`
                  : `<span class="dragon-tile-lock">🔒 ${escapeHtml(d.unlockCost)}</span>`
              }
            </button>
          `;
        })
        .join('');
    }

    const active = getDragonById(this._selectedDexDragonId) || DRAGONS[0];
    if (!active) return;

    const unlocked = this._isUnlocked(active.id, state);
    setText('dex-dragon-number', `No.${active.number}`);
    const rarityEl = $('dex-dragon-rarity');
    if (rarityEl) {
      rarityEl.textContent = active.rarity;
      rarityEl.dataset.rarity = active.rarity;
    }
    setElementBadge('dex-dragon-element', active.element);
    setText('dex-dragon-name', active.name);
    setText('dex-dragon-kana', active.kana || '');
    setText('dex-dragon-title', active.title || '');
    setText('dex-dragon-length', active.lengthText || '全長 不明');
    setText('dex-dragon-weight', active.weightText || '体重 不明');

    updateStatBars('dex', active.baseStats, BASE_STAT_MAX);

    const ultSkill = getSkillById(active.ultimateSkill);
    setText('dex-dragon-ult-name', ultSkill?.name || 'ドラゴン奥義');
    setText('dex-dragon-lore', active.lore || '');

    const dRec = state.records?.byDragon?.[active.id] || {};
    setText('dex-record-wins', Number(dRec.wins || 0));
    setText('dex-record-trained', Number(dRec.trainedCount || 0));

    if (unlocked) {
      setHidden('btn-dex-unlock', true);
      setHidden('btn-dex-train', false);
    } else {
      setHidden('btn-dex-unlock', false);
      setText('btn-dex-unlock-label', `🔓 ${active.unlockCost}メダルで解放`);
      setHidden('btn-dex-train', true);
    }

    this.syncTopbar();
  }

  // =========================================================================
  // 7. 設定モーダル (#modal-settings)
  // =========================================================================

  openSettingsModal() {
    const state = this._getSafeState();
    const s = state.settings || {};

    const bgmPct = Math.round(clamp(Number(s.bgmVolume ?? 0.55), 0, 1) * 100);
    const sfxPct = Math.round(clamp(Number(s.sfxVolume ?? 0.8), 0, 1) * 100);

    const bgmInput = $('setting-bgm-volume');
    if (bgmInput) bgmInput.value = String(bgmPct);
    setText('setting-bgm-val', `${bgmPct}%`);

    const sfxInput = $('setting-sfx-volume');
    if (sfxInput) sfxInput.value = String(sfxPct);
    setText('setting-sfx-val', `${sfxPct}%`);

    const lowPowerInput = $('setting-low-power');
    if (lowPowerInput) lowPowerInput.checked = Boolean(s.lowPowerMode);

    const reduceMotionInput = $('setting-reduce-motion');
    if (reduceMotionInput) reduceMotionInput.checked = Boolean(s.reduceMotion);

    this._disarmResetButton();
    setHidden('modal-settings', false);
    this._cb.onRefreshOfflineStatus?.();
  }

  closeSettingsModal() {
    this._disarmResetButton();
    setHidden('modal-settings', true);
  }

  updateOfflineStatus(status = {}) {
    const s = status && typeof status === 'object' ? status : {};
    const isReady = Boolean(s.ready);
    const isBusy = Boolean(s.busy);
    const isUnsupported = s.supported === false;
    const isFileProtocol =
      typeof window !== 'undefined' && window.location?.protocol === 'file:';

    const cachedCount = Number.isFinite(Number(s.cachedCount)) ? Number(s.cachedCount) : 0;
    const totalCount = Number.isFinite(Number(s.totalCount)) ? Number(s.totalCount) : 0;
    const versionText = `v${s.version || '1.1.0'}`;
    const customMessage = typeof s.message === 'string' ? s.message.trim() : '';

    // アプリバージョン表示
    setText('settings-app-version', versionText);

    // 設定モーダル内のオフライン状態テキスト
    const statusText = customMessage
      ? customMessage
      : isReady
        ? `そとであそぶ じゅんび：OK（全${totalCount}ファイル保存ずみ）`
        : `そとであそぶ じゅんび：まだ（${cachedCount}/${totalCount}）`;

    const settingsStatusEl = $('settings-offline-status');
    if (settingsStatusEl) {
      settingsStatusEl.textContent = statusText;
      settingsStatusEl.classList.toggle('is-ready', isReady);
      settingsStatusEl.classList.toggle('is-busy', isBusy);
      settingsStatusEl.classList.toggle('is-unsupported', isUnsupported);
    }

    // 準備ボタン（ホーム・設定）の ready 状態とラベル
    const prepButtons = [
      {
        btnId: 'btn-home-offline-prep',
        labelId: 'home-offline-prep-label',
        readyLabel: 'そとOK（保存ずみ）',
        fallbackLabel: 'そとであそぶ じゅんび',
      },
      {
        btnId: 'btn-settings-offline-prep',
        labelId: 'settings-offline-prep-label',
        readyLabel: 'そとで あそぶ じゅんび OK',
        fallbackLabel: 'そとで あそぶ じゅんび',
      },
    ];

    for (const item of prepButtons) {
      const btn = $(item.btnId);
      if (btn) {
        btn.classList.toggle('is-ready', isReady);
      }
      const labelEl = $(item.labelId);
      if (labelEl) {
        if (!labelEl.dataset.defaultLabel) {
          labelEl.dataset.defaultLabel = labelEl.textContent?.trim() || item.fallbackLabel;
        }
        labelEl.textContent = isReady ? item.readyLabel : labelEl.dataset.defaultLabel;
      }
    }

    // busy 時は計4つのボタンを一括で無効化＆ .is-busy 付与、解除時は戻す
    const offlineActionBtnIds = [
      'btn-home-offline-prep',
      'btn-settings-offline-prep',
      'btn-home-update-app',
      'btn-settings-update-app',
    ];
    for (const btnId of offlineActionBtnIds) {
      const btn = $(btnId);
      if (!btn) continue;
      btn.disabled = isBusy;
      btn.classList.toggle('is-busy', isBusy);
    }

    // ホームのオフラインバー：非対応（file: 等）でもボタンを残し、案内メッセージを表示可能にする
    const homeBar = $('home-offline-bar');
    if (homeBar) {
      homeBar.classList.remove('is-hidden');
      homeBar.classList.toggle('is-ready', isReady);
      homeBar.classList.toggle('is-busy', isBusy);
      homeBar.classList.toggle('is-unsupported', isUnsupported);

      const barMsg =
        customMessage ||
        (isUnsupported
          ? isFileProtocol
            ? 'そとであそぶ保存はホーム画面追加またはWeb配信から使えます'
            : 'このブラウザではオフライン保存が使えません（くわしくはボタンを押してね）'
          : '');

      if (barMsg) {
        homeBar.dataset.offlineMessage = barMsg;
        homeBar.title = barMsg;
      } else {
        delete homeBar.dataset.offlineMessage;
        homeBar.removeAttribute('title');
      }

      const existingMsgEl =
        $('home-offline-status') ||
        $('home-offline-message') ||
        homeBar.querySelector('[data-offline-message]');

      if (existingMsgEl) {
        existingMsgEl.textContent = barMsg || (isReady ? statusText : '');
        existingMsgEl.classList.toggle('is-hidden', !existingMsgEl.textContent);
      } else if (typeof document !== 'undefined') {
        let noteEl = homeBar.querySelector('[data-offline-note]');
        if (isUnsupported && barMsg) {
          if (!noteEl) {
            noteEl = document.createElement('span');
            noteEl.className = 'home-offline-note';
            noteEl.dataset.offlineNote = '1';
            noteEl.style.fontSize = '11px';
            noteEl.style.color = '#cbd5e1';
            noteEl.style.lineHeight = '1.35';
            homeBar.appendChild(noteEl);
          }
          noteEl.textContent = barMsg;
          noteEl.classList.remove('is-hidden');
        } else if (noteEl) {
          noteEl.textContent = '';
          noteEl.classList.add('is-hidden');
        }
      }
    }
  }

  // =========================================================================
  // イベントバインド（全画面・モーダルを1回だけ安全に登録）
  // =========================================================================

  _bindEvents() {
    if (typeof document === 'undefined') return;

    // --- トップバー ---
    $('btn-home')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this._navigate('home');
    });

    $('btn-mute')?.addEventListener('click', () => {
      if (typeof this._cb.onToggleMute === 'function') {
        this._cb.onToggleMute();
      } else if (this.store?.updateSettings) {
        const cur = Boolean(this._getSafeState().settings?.muted);
        const next = this.store.updateSettings({ muted: !cur });
        this._cb.onSettingsChanged?.(next);
      }
      this.syncTopbar();
    });

    $('btn-settings')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this.openSettingsModal();
    });

    // --- タイトル画面 ---
    $('btn-title-start')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('home');
    });
    $('btn-title-quick-battle')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('versus');
    });
    $('btn-title-dex')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('dex');
    });

    // --- ホーム画面 ---
    $('btn-mode-training')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('training-select');
    });
    $('btn-mode-tournament')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('tournament');
    });
    $('btn-mode-versus')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('versus');
    });
    $('btn-mode-dex')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('dex');
    });
    $('btn-home-resume-training')?.addEventListener('click', () => {
      this._sfx('ui_confirm');
      this._navigate('training');
    });

    $('btn-home-offline-prep')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this._cb.onPrepareOffline?.();
    });

    $('btn-home-update-app')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this._cb.onUpdateApp?.();
    });

    $('home-roster-list')?.addEventListener('click', (e) => {
      const card = e.target.closest('.roster-card[data-roster-uid]');
      if (!card) return;
      this._selectedHomeRosterUid = card.dataset.rosterUid;
      const dragonId = card.dataset.dragonId;
      this._sfx('ui_click');
      this.renderHome();
      if (dragonId) {
        this._cb.onPreviewDragon?.(dragonId, 'home');
      }
    });

    // --- 育成パートナー選択画面 ---
    $('btn-select-unlock-all')?.addEventListener('click', () => {
      this._handleUnlockAllFree();
    });

    $('training-select-filters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill[data-filter]');
      if (!btn) return;
      this._trainingSelectFilter = btn.dataset.filter || 'all';
      this._sfx('ui_click');
      this.renderTrainingSelect();
      if (this._selectedTrainingDragonId) {
        this._cb.onPreviewDragon?.(this._selectedTrainingDragonId, 'training-select');
      }
    });

    $('training-dragon-grid')?.addEventListener('click', (e) => {
      const tile = e.target.closest('.dragon-tile[data-dragon-id]');
      if (!tile) return;
      const id = tile.dataset.dragonId;
      if (!id) return;
      this._selectedTrainingDragonId = id;
      this._sfx('ui_click');
      this.renderTrainingSelect(id);
      this._cb.onPreviewDragon?.(id, 'training-select');
    });

    $('btn-unlock-selected')?.addEventListener('click', () => {
      this._handleUnlockDragon(this._selectedTrainingDragonId, 'training-select');
    });

    $('btn-start-training')?.addEventListener('click', () => {
      const id = this._selectedTrainingDragonId;
      const state = this._getSafeState();
      if (!this._isUnlocked(id, state)) {
        this._sfx('ui_cancel');
        this.showToast('このドラゴンはメダル解放またはお試し全開放で使えるよ！', 'warn');
        return;
      }
      const nickInput = $('input-dragon-nickname');
      const nickname = nickInput ? nickInput.value.trim() : '';
      if (this.store?.startTraining) {
        this.store.startTraining(id, nickname);
      }
      if (nickInput) nickInput.value = '';
      this._trainingMessage = '';
      this._sfx('ui_confirm');
      this._navigate('training', { dragonId: id, started: true });
    });

    // --- 育成画面 ---
    $('train-commands-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.train-cmd-btn[data-training-id]');
      if (!btn || btn.disabled) return;
      const trainingId = btn.dataset.trainingId;
      this._sfx('ui_click');
      this._cb.onTrainingAction?.('train', { trainingId });
    });

    $('btn-train-rest')?.addEventListener('click', () => {
      const btn = $('btn-train-rest');
      if (btn?.disabled) return;
      this._sfx('ui_click');
      this._cb.onTrainingAction?.('rest', {});
    });

    $('btn-train-feed')?.addEventListener('click', () => {
      const btn = $('btn-train-feed');
      if (btn?.disabled) return;
      this._sfx('ui_click');
      this.openFeedModal();
    });

    $('btn-train-finish')?.addEventListener('click', () => {
      this._sfx('ui_fanfare');
      this._cb.onTrainingAction?.('finish', {});
    });

    // 覚えている技スロットタップ → 技入れ替えモーダル
    $('train-skills-list')?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-skill-slot]');
      if (!chip) return;
      if (chip.dataset.isUltimate === '1') {
        this._sfx('ui_cancel');
        this.showToast('超必殺奥義の枠は固定だよ！ほかの3つのわざをタップして入れ替えよう', 'info');
        return;
      }
      const slotIndex = Number(chip.dataset.skillSlot);
      if (!Number.isInteger(slotIndex)) return;
      this._sfx('ui_click');
      this.openSkillSwapModal(slotIndex);
    });

    // 育成エサ＆結果＆技入れ替えモーダル
    $('training-modal-body')?.addEventListener('click', (e) => {
      const openSwapBtn = e.target.closest('[data-action="open-skill-swap"]');
      if (openSwapBtn) {
        const learnedSkillId = openSwapBtn.dataset.learnedSkillId || null;
        const preservedOnOk = this._trainingModalOnOk;
        this._trainingModalOnOk = null;
        this._sfx('ui_click');
        this.openSkillSwapModal(null, learnedSkillId, preservedOnOk);
        return;
      }

      const slotTab = e.target.closest('[data-swap-slot-tab]');
      if (slotTab) {
        const nextSlot = Number(slotTab.dataset.swapSlotTab);
        if (Number.isInteger(nextSlot)) {
          this._skillSwapSlotIndex = nextSlot;
          this._sfx('ui_click');
          this._renderSkillSwapModalContent();
        }
        return;
      }

      const swapSkillBtn = e.target.closest('.skill-swap-item-btn[data-swap-skill-id]');
      if (swapSkillBtn && !swapSkillBtn.disabled) {
        const skillId = swapSkillBtn.dataset.swapSkillId;
        const targetSlot = Number(swapSkillBtn.dataset.swapTargetSlot);
        if (skillId && Number.isInteger(targetSlot) && this.store?.equipSkill) {
          const res = this.store.equipSkill(targetSlot, skillId);
          if (res?.ok) {
            const sk = getSkillById(skillId);
            this._sfx('ui_confirm');
            this.renderTraining();
            this.showToast(`「${sk?.name || skillId}」を枠${targetSlot + 1}にセットしたよ！`, 'success');
            this.closeTrainingModal(true);
          } else {
            this._sfx('ui_cancel');
            this.showToast(res?.message || 'わざの入れ替えに失敗しました', 'warn');
          }
        }
        return;
      }

      const foodBtn = e.target.closest('.food-item-btn[data-food-id]');
      if (!foodBtn || foodBtn.disabled) return;
      const foodId = foodBtn.dataset.foodId;
      this.closeTrainingModal(false);
      this._sfx('ui_confirm');
      this._cb.onTrainingAction?.('feed', { foodId });
    });

    $('btn-close-training-modal')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this.closeTrainingModal(true);
    });
    $('btn-training-modal-ok')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this.closeTrainingModal(true);
    });
    $('modal-training-overlay')?.addEventListener('click', (e) => {
      if (e.target === $('modal-training-overlay')) {
        this.closeTrainingModal(true);
      }
    });

    // --- トーナメント画面 ---
    $('tournament-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('.tourney-tab[data-tournament]');
      if (!tab) return;
      const tid = tab.dataset.tournament;
      if (!tid) return;
      this._sfx('ui_click');
      this.renderTournament(tid, this._selectedTournamentFighterKey);
    });

    $('tournament-fighter-list')?.addEventListener('click', (e) => {
      const item = e.target.closest('.fighter-pick-item[data-fighter-key]');
      if (!item) return;
      this._selectedTournamentFighterKey = item.dataset.fighterKey;
      const dragonId = item.dataset.dragonId;
      this._sfx('ui_click');
      this.renderTournament(this._selectedTournamentId, this._selectedTournamentFighterKey, true);
      if (dragonId) {
        this._cb.onPreviewDragon?.(dragonId, 'tournament');
      }
    });

    $('tournament-rounds-list')?.addEventListener('click', (e) => {
      const card = e.target.closest('.round-card[data-round-index]');
      if (!card || card.disabled) return;
      const idx = Number(card.dataset.roundIndex);
      if (Number.isInteger(idx)) {
        this._selectedTournamentRoundIndex = idx;
        this._sfx('ui_click');
        this.renderTournament(this._selectedTournamentId, this._selectedTournamentFighterKey, true);
      }
    });

    $('btn-tournament-start')?.addEventListener('click', () => {
      this._handleStartTournamentBattle();
    });

    // --- フリー/2P/観戦画面 ---
    $('versus-mode-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('.seg-tab[data-battle-mode]');
      if (!tab) return;
      this._versusMode = tab.dataset.battleMode || 'cpu';
      this._sfx('ui_click');
      this.renderVersus();
    });

    const screenVersus = $('screen-versus');
    screenVersus?.addEventListener('click', (e) => {
      const srcTab = e.target.closest('.source-tab[data-side][data-source]');
      if (srcTab) {
        const side = Number(srcTab.dataset.side);
        const source = srcTab.dataset.source;
        if (side === 0 || side === 1) {
          this._versusSources[side] = source === 'roster' ? 'roster' : 'species';
          this._sfx('ui_click');
          this.renderVersus();
        }
        return;
      }

      const pickBtn = e.target.closest('.dragon-tile[data-side][data-pick-id]');
      if (pickBtn) {
        const side = Number(pickBtn.dataset.side);
        const pickSource = pickBtn.dataset.pickSource;
        const pickId = pickBtn.dataset.pickId;
        const dragonId = pickBtn.dataset.dragonId;
        if (pickSource === 'species' && !this._isUnlocked(pickId, this._getSafeState())) {
          this._sfx('ui_cancel');
          this.showToast('未解放のドラゴンだよ！設定の「お試し全開放」で今すぐ使えるよ', 'warn');
          return;
        }
        if (side === 0 || side === 1) {
          this._versusPicks[side] = { source: pickSource, id: pickId };
          this._sfx('ui_click');
          this.renderVersus();
          if (dragonId) {
            this._cb.onPreviewDragon?.(dragonId, side === 0 ? 'versus-p1' : 'versus-p2');
          }
        }
      }
    });

    $('btn-versus-random')?.addEventListener('click', () => {
      this._handleVersusRandom();
    });

    $('btn-versus-start')?.addEventListener('click', () => {
      this._handleStartVersusBattle();
    });

    // --- 3D観察室画面 ---
    $('dex-filters')?.addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill[data-dex-filter]');
      if (!pill) return;
      this._dexFilter = pill.dataset.dexFilter || 'all';
      this._sfx('ui_click');
      this.renderDex();
      if (this._selectedDexDragonId) {
        this._cb.onPreviewDragon?.(this._selectedDexDragonId, 'dex');
      }
    });

    $('dex-dragon-list')?.addEventListener('click', (e) => {
      const item = e.target.closest('.dex-list-item[data-dragon-id]');
      if (!item) return;
      const id = item.dataset.dragonId;
      if (!id) return;
      this._selectedDexDragonId = id;
      this._sfx('ui_click');
      this.renderDex(id);
      this._cb.onPreviewDragon?.(id, 'dex');
    });

    $('dex-motion-controls')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-motion[data-dex-motion]');
      if (!btn) return;
      const action = btn.dataset.dexMotion;
      if (!action) return;
      this._sfx('ui_click');
      this._cb.onDexMotion?.(action);
    });

    $('btn-dex-unlock')?.addEventListener('click', () => {
      this._handleUnlockDragon(this._selectedDexDragonId, 'dex');
    });

    $('btn-dex-train')?.addEventListener('click', () => {
      const id = this._selectedDexDragonId;
      if (!this._isUnlocked(id, this._getSafeState())) {
        this._sfx('ui_cancel');
        this.showToast('先にこのドラゴンを解放しよう！', 'warn');
        return;
      }
      this._selectedTrainingDragonId = id;
      this._sfx('ui_confirm');
      this._navigate('training-select', { dragonId: id });
    });

    // --- 設定モーダル ---
    $('btn-close-settings')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this.closeSettingsModal();
    });
    $('btn-settings-done')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this.closeSettingsModal();
    });
    $('modal-settings')?.addEventListener('click', (e) => {
      if (e.target === $('modal-settings')) {
        this.closeSettingsModal();
      }
    });

    $('setting-bgm-volume')?.addEventListener('input', (e) => {
      const pct = clamp(Number(e.target.value || 0), 0, 100);
      setText('setting-bgm-val', `${Math.round(pct)}%`);
      this._patchSettings({ bgmVolume: pct / 100 });
    });

    $('setting-sfx-volume')?.addEventListener('input', (e) => {
      const pct = clamp(Number(e.target.value || 0), 0, 100);
      setText('setting-sfx-val', `${Math.round(pct)}%`);
      this._patchSettings({ sfxVolume: pct / 100 });
    });

    $('setting-sfx-volume')?.addEventListener('change', () => {
      this._sfx('ui_click');
    });

    $('setting-low-power')?.addEventListener('change', (e) => {
      this._sfx('ui_click');
      this._patchSettings({ lowPowerMode: Boolean(e.target.checked) });
    });

    $('setting-reduce-motion')?.addEventListener('change', (e) => {
      this._sfx('ui_click');
      this._patchSettings({ reduceMotion: Boolean(e.target.checked) });
    });

    $('btn-settings-offline-prep')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this._cb.onPrepareOffline?.();
    });

    $('btn-settings-update-app')?.addEventListener('click', () => {
      this._sfx('ui_click');
      this._cb.onUpdateApp?.();
    });

    $('btn-settings-unlock-all')?.addEventListener('click', () => {
      this._handleUnlockAllFree();
    });

    $('btn-settings-reset')?.addEventListener('click', () => {
      this._handleResetSaveClick();
    });

    // Escapeキーで開いているモーダルを閉じる
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const settingsModal = $('modal-settings');
      if (settingsModal && !settingsModal.classList.contains('is-hidden')) {
        this.closeSettingsModal();
        return;
      }
      const trainModal = $('modal-training-overlay');
      if (trainModal && !trainModal.classList.contains('is-hidden')) {
        this.closeTrainingModal(true);
      }
    });
  }

  // =========================================================================
  // 内部アクションハンドラ・ヘルパー
  // =========================================================================

  _getSafeState() {
    if (this.store && typeof this.store.getState === 'function') {
      return this.store.getState() || {};
    }
    return {
      medals: 0,
      unlockedIds: DRAGONS.filter((d) => Number(d.unlockCost || 0) <= 0).map((d) => d.id),
      roster: [],
      activeTraining: null,
      records: { wins: 0, byDragon: {} },
      tournamentClears: {},
      settings: {},
    };
  }

  _isUnlocked(dragonId, state) {
    if (this.store && typeof this.store.isDragonUnlocked === 'function') {
      return this.store.isDragonUnlocked(dragonId);
    }
    const spec = getDragonById(dragonId);
    if (!spec) return false;
    if (Number(spec.unlockCost || 0) <= 0) return true;
    return Array.isArray(state?.unlockedIds) && state.unlockedIds.includes(dragonId);
  }

  _countUnlockedDragons(state) {
    return DRAGONS.filter((d) => this._isUnlocked(d.id, state)).length;
  }

  _sfx(name) {
    this._cb.onPlaySfx?.(name);
  }

  _navigate(screenId, payload = {}) {
    this._cb.onNavigate?.(screenId, payload);
  }

  _patchSettings(patch) {
    if (!this.store?.updateSettings) return;
    const next = this.store.updateSettings(patch);
    this.syncTopbar();
    this._cb.onSettingsChanged?.(next);
  }

  _handleUnlockDragon(dragonId, originScreen) {
    if (!dragonId || !this.store?.unlockDragon) return;
    const res = this.store.unlockDragon(dragonId);
    if (res?.ok) {
      this._sfx('ui_fanfare');
      this.showToast(res.message || 'ドラゴンを解放した！', 'success');
      this.syncTopbar();
      if (originScreen === 'dex') {
        this.renderDex(dragonId);
      } else {
        this.renderTrainingSelect(dragonId);
      }
    } else {
      this._sfx('ui_cancel');
      this.showToast(res?.message || 'メダルが足りないよ！', 'warn');
    }
  }

  _handleUnlockAllFree() {
    if (!this.store?.unlockAllForFree) return;
    const res = this.store.unlockAllForFree();
    this._sfx('ui_fanfare');
    this.showToast(res?.message || '全21体をお試し解放したよ！', 'success');
    this.syncTopbar();
    this._rerenderCurrentScreen();
  }

  _handleResetSaveClick() {
    const btn = $('btn-settings-reset');
    if (!this._resetConfirmArmed) {
      this._resetConfirmArmed = true;
      if (btn) {
        btn.innerHTML = '<span>⚠️ もう1回押すと初期化されます</span>';
      }
      this._sfx('ui_cancel');
      this.showToast('セーブを初期化するには、もう1回タップしてね', 'warn');
      if (this._resetConfirmTimer && typeof clearTimeout === 'function') {
        clearTimeout(this._resetConfirmTimer);
      }
      if (typeof setTimeout === 'function') {
        this._resetConfirmTimer = setTimeout(() => {
          this._disarmResetButton();
        }, 5000);
      }
      return;
    }

    this._disarmResetButton();
    if (this.store?.resetSave) {
      const freshState = this.store.resetSave();
      this._selectedHomeRosterUid = null;
      this._selectedTournamentFighterKey = null;
      this._selectedTournamentRoundIndex = null;
      this._trainingMessage = '';
      this.syncTopbar();
      this._cb.onSettingsChanged?.(freshState.settings);
    }
    this._sfx('ui_confirm');
    this.closeSettingsModal();
    this.showToast('セーブデータをはじめからにしました', 'info');
    this._navigate('home');
  }

  _disarmResetButton() {
    this._resetConfirmArmed = false;
    if (this._resetConfirmTimer && typeof clearTimeout === 'function') {
      clearTimeout(this._resetConfirmTimer);
    }
    this._resetConfirmTimer = null;
    const btn = $('btn-settings-reset');
    if (btn) {
      btn.innerHTML = '<span>🗑️ セーブデータをはじめから</span>';
    }
  }

  _rerenderCurrentScreen() {
    switch (this._currentScreen) {
      case 'home':
        this.renderHome();
        break;
      case 'training-select':
        this.renderTrainingSelect();
        break;
      case 'training':
        this.renderTraining();
        break;
      case 'tournament':
        this.renderTournament();
        break;
      case 'versus':
        this.renderVersus();
        break;
      case 'dex':
        this.renderDex();
        break;
      default:
        break;
    }
  }

  _buildTournamentFighterCandidates(state) {
    const candidates = [];
    const roster = Array.isArray(state.roster) ? state.roster : [];

    for (const r of roster) {
      const spec = getDragonById(r.dragonId) || DRAGONS[0];
      const el = getElInfo(r.element || spec?.element);
      candidates.push({
        key: `roster:${r.uid}`,
        source: 'roster',
        uid: r.uid,
        dragonId: r.dragonId,
        name: r.name || spec?.name || 'マイドラゴン',
        element: el.id,
        rank: r.rank || 'C',
        meta: `マイドラゴン・${el.name}属性`,
      });
    }

    for (const d of DRAGONS) {
      if (!this._isUnlocked(d.id, state)) continue;
      const el = getElInfo(d.element);
      const rank = this.store?.computeRank ? this.store.computeRank(d.baseStats) : 'C';
      candidates.push({
        key: `species:${d.id}`,
        source: 'species',
        uid: null,
        dragonId: d.id,
        name: d.name,
        element: el.id,
        rank,
        meta: `竜番号${d.number}・${el.name}属性`,
      });
    }

    return candidates;
  }

  _handleStartTournamentBattle() {
    const state = this._getSafeState();
    const tourney =
      TOURNAMENTS.find((t) => t.id === this._selectedTournamentId) || TOURNAMENTS[0];
    if (!tourney) return;

    const rounds = Array.isArray(tourney.rounds) ? tourney.rounds : [];
    const round = rounds[this._selectedTournamentRoundIndex] || rounds[0];
    if (!round) return;

    const key = this._selectedTournamentFighterKey || '';
    let p1Fighter = null;
    if (key.startsWith('roster:')) {
      const uid = key.slice('roster:'.length);
      p1Fighter = this.store?.createFighterFromRoster?.(uid);
    } else if (key.startsWith('species:')) {
      const did = key.slice('species:'.length);
      p1Fighter = this.store?.createFighterFromSpecies?.(did, 1.0);
    }
    if (!p1Fighter) {
      p1Fighter = this.store?.createFighterFromSpecies?.(DRAGONS[0]?.id || 'oryu', 1.0);
    }

    const enemyId = round.enemyDragonId || round.dragonId || 'wyvern';
    const p2Fighter = this.store?.createFighterFromSpecies?.(
      enemyId,
      round.powerScale || 1.0,
      round.customName || null,
    );
    if (p2Fighter) {
      p2Fighter.isBoss = Boolean(round.isBoss || round.isTrueBoss);
    }

    if (!p1Fighter || !p2Fighter) {
      this.showToast('出撃するドラゴンの準備に失敗しました', 'warn');
      return;
    }

    this._sfx('ui_confirm');
    this._cb.onStartBattle?.({
      mode: 'tournament',
      p1Fighter,
      p2Fighter,
      tournamentId: tourney.id,
      roundIndex: Number.isInteger(round.roundIndex)
        ? round.roundIndex
        : this._selectedTournamentRoundIndex,
      rewardMedals: Number(round.rewardMedals || 40),
      clearBonusMedals: Number(tourney.clearBonusMedals || 0),
      tournamentName: tourney.name,
      roundName: round.label || '試合',
      isBoss: Boolean(round.isBoss || round.isTrueBoss),
      bgm: round.bgm || (round.isTrueBoss ? 'boss' : 'battle'),
      introLine: round.introLine || '',
      rosterUid: key.startsWith('roster:') ? key.slice('roster:'.length) : null,
      stateSnapshot: state,
    });
  }

  _resolveVersusPickInfo(pick, state) {
    if (pick?.source === 'roster') {
      const found = (state.roster || []).find((r) => r.uid === pick.id);
      if (found) {
        const el = getElInfo(found.element);
        return {
          name: found.name,
          meta: `マイドラゴン・${el.name}属性・ランク ${found.rank || 'C'}`,
          dragonId: found.dragonId,
        };
      }
    }
    const spec = getDragonById(pick?.id) || DRAGONS[0];
    const el = getElInfo(spec?.element);
    const rank = this.store?.computeRank ? this.store.computeRank(spec?.baseStats) : 'C';
    return {
      name: spec?.name || '応龍',
      meta: `${el.name}属性・ランク ${rank}`,
      dragonId: spec?.id || 'oryu',
    };
  }

  _handleVersusRandom() {
    const state = this._getSafeState();
    const unlockedDragons = DRAGONS.filter((d) => this._isUnlocked(d.id, state));
    const pool = unlockedDragons.length > 0 ? unlockedDragons : DRAGONS;

    const pickRandomForSide = (sideIndex, excludeId = null) => {
      const source = this._versusSources[sideIndex];
      if (source === 'roster' && Array.isArray(state.roster) && state.roster.length > 0) {
        const r = state.roster[Math.floor(Math.random() * state.roster.length)];
        return { source: 'roster', id: r.uid, dragonId: r.dragonId };
      }
      const candidates =
        excludeId && pool.length > 1 ? pool.filter((d) => d.id !== excludeId) : pool;
      const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
      return { source: 'species', id: chosen.id, dragonId: chosen.id };
    };

    const p1 = pickRandomForSide(0);
    const p2 = pickRandomForSide(1, p1.dragonId);
    this._versusPicks = [
      { source: p1.source, id: p1.id },
      { source: p2.source, id: p2.id },
    ];

    this._sfx('ui_click');
    this.renderVersus();
    this._cb.onPreviewDragon?.(p1.dragonId, 'versus-p1');
    this._cb.onPreviewDragon?.(p2.dragonId, 'versus-p2');
  }

  _handleStartVersusBattle() {
    const state = this._getSafeState();
    const createForSide = (sideIndex) => {
      const pick = this._versusPicks[sideIndex];
      if (pick?.source === 'roster') {
        const exists = (state.roster || []).some((r) => r.uid === pick.id);
        if (exists) {
          return {
            fighter: this.store?.createFighterFromRoster?.(pick.id),
            rosterUid: pick.id,
          };
        }
      }
      const fallbackId = sideIndex === 0 ? DRAGONS[0]?.id || 'oryu' : 'crimson_flame';
      const did = getDragonById(pick?.id) ? pick.id : fallbackId;
      return {
        fighter: this.store?.createFighterFromSpecies?.(did, 1.0),
        rosterUid: null,
      };
    };

    const p1 = createForSide(0);
    const p2 = createForSide(1);
    if (!p1.fighter || !p2.fighter) {
      this.showToast('対戦ドラゴンの準備に失敗しました', 'warn');
      return;
    }

    const mode = this._versusMode || 'cpu';
    const rewardMedals = mode === 'cpu' ? 40 : mode === 'pvp' ? 30 : 15;

    this._sfx('ui_confirm');
    this._cb.onStartBattle?.({
      mode,
      p1Fighter: p1.fighter,
      p2Fighter: p2.fighter,
      tournamentId: null,
      roundIndex: null,
      rewardMedals,
      tournamentName: '',
      roundName: mode === 'pvp' ? '2人対戦' : mode === 'spectate' ? 'AI観戦バトル' : 'フリー対戦',
      rosterUid: p1.rosterUid,
    });
  }
}

export default UIScreens;
