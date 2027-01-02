/**
 * 竜の星庭 — 統合メインエントリーポイント (main.js)
 *
 * 全モジュール（データ・セーブ・バトルエンジン・3D空間・ドラゴンリグ・VFX・サウンド・UI・バトルHUD）を
 * 単一のゲームループと明確な画面／バトルセッション管理で結線する。
 */

import * as THREE from 'three';
import { DRAGONS, ELEMENTS, getDragonById } from './data/dragons.js';
import { TOURNAMENTS, getSkillById } from './data/skills.js';
import { GameStore } from './state/gameStore.js';
import { BattleEngine } from './engine/battleEngine.js';
import { ColosseumScene } from './three/colosseumScene.js';
import { DragonRig } from './three/dragonRig.js';
import { VFXSystem } from './three/vfxSystem.js';
import { SoundEngine } from './audio/soundEngine.js';
import { UIScreens } from './ui/uiScreens.js';
import { BattleHud } from './ui/battleHud.js';
import { OfflineManager } from "./pwa/offlineManager.js";

// ============================================================================
// ユーティリティ
// ============================================================================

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

function resolveDragonSpec(dragonId) {
  return getDragonById(dragonId) || getDragonById('oryu') || DRAGONS[0];
}

function formatGainsSummaryHtml(gains) {
  if (!gains || typeof gains !== 'object') return '';
  const labels = [
    ['hp', 'たいりょく'],
    ['atk', 'こうげき'],
    ['def', 'ぼうぎょ'],
    ['spd', 'すばやさ'],
    ['mag', 'ブレス力'],
  ];
  const chips = [];
  for (const [key, label] of labels) {
    const val = Math.round(Number(gains[key] || 0));
    if (val === 0) continue;
    const sign = val > 0 ? '+' : '';
    const color = val > 0 ? '#ffe28a' : '#fca5a5';
    chips.push(
      `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);color:${color};font-weight:800;font-size:13px;">${escapeHtml(label)} ${sign}${val}</span>`,
    );
  }
  if (chips.length === 0) return '';
  return `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;">${chips.join('')}</div>`;
}

// ============================================================================
// 統合アプリケーションクラス
// ============================================================================

class DragonColosseumApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    if (!this.canvas) {
      throw new Error('#game-canvas が見つかりません');
    }

    // 1. コアシステム初期化
    this.store = new GameStore();
    this.sound = new SoundEngine();
    this.offline = new OfflineManager({
      onStatusChange: (st) => this.ui?.updateOfflineStatus?.(st),
    });
    this._reloadTimerId = null;

    const initialSettings = this.store.getState().settings || {};
    this.colosseum = new ColosseumScene(this.canvas, {
      lowPowerMode: Boolean(initialSettings.lowPowerMode),
      reduceMotion: Boolean(initialSettings.reduceMotion),
    });
    this.vfx = new VFXSystem(this.colosseum.getStageRoot(), {
      lowPowerMode: Boolean(initialSettings.lowPowerMode),
      reduceMotion: Boolean(initialSettings.reduceMotion),
    });

    // サウンド初期設定同期
    this.sound.setMuted(Boolean(initialSettings.muted));
    this.sound.setVolumes({
      bgm: Number(initialSettings.bgmVolume ?? 0.55),
      sfx: Number(initialSettings.sfxVolume ?? 0.8),
    });

    // 2. ステージ上の3Dドラゴン管理
    this.stageRigs = {
      center: null,
      p1: null,
      p2: null,
    };
    this.stageDragonIds = {
      center: null,
      p1: null,
      p2: null,
    };

    // 3. 状態＆タイマー管理
    this.currentScreen = 'title';
    this.audioUnlocked = false;
    this.isDisposed = false;
    this.rafId = 0;
    this.lastFrameTime = performance.now();
    this.simElapsed = 0;
    this.frameCount = 0;

    // タイトル画面の定期咆哮用
    this._titleRoarCooldown = 2.8;
    this._titleRoarNextSide = 0;

    // 育成アクション多重実行ガード
    this._isTrainingBusy = false;
    this._trainingTimers = new Set();

    // バトルセッション管理（途中離脱時の二重進行を世代トークンで完全遮断）
    this.battleSessionId = 0;
    this.battleEngine = null;
    this.activeBattleConfig = null;
    this.battleAuto = false;
    this._isAwaitingPlayerInput = false;
    this._isAnimatingTurn = false;
    this._pendingTimeouts = new Set();

    // 30分プレイタイマー＆休憩お知らせ管理
    this._sessionStartMs = Date.now();
    this._playtimeMinutes = 0;
    this._playtimeIntervalId = null;
    this._playtimeNotifiedMarks = new Set();

    // 観察室オービット操作管理
    this._dexDragState = {
      active: false,
      pointerId: null,
      lastX: 0,
      lastY: 0,
    };

    // 投影用スクラッチベクトル
    this._projVec = new THREE.Vector3();

    // 4. UIコントローラー＆バトルHUD初期化
    this.ui = new UIScreens(this.store, {
      onNavigate: (screenId, payload) => this.navigateTo(screenId, payload),
      onPreviewDragon: (dragonId, mode) => this.handlePreviewDragon(dragonId, mode),
      onDexMotion: (actionName) => this.playDexMotion(actionName),
      onTrainingAction: (type, payload) => this.handleTrainingAction(type, payload),
      onStartBattle: (battleConfig) => this.startBattle(battleConfig),
      onSettingsChanged: (settings) => this.applySettings(settings),
      onToggleMute: () => this.handleToggleMute(),
      onPlaySfx: (sfxName) => this.playSfxSafe(sfxName),
      onPrepareOffline: () => this.handlePrepareOffline(),
      onUpdateApp: () => this.handleUpdateApp(),
      onRefreshOfflineStatus: () => this.offline?.refreshStatus?.(),
    });

    this.battleHud = new BattleHud({
      onSelectSkill: (skillId) => this.handlePlayerSelectSkill(skillId),
      onToggleAuto: () => this.handleToggleAuto(),
      onToggleSpeed: () => this.handleToggleSpeed(),
      onSurrender: () => this.handleSurrender(),
      onResultNext: () => this.handleResultNext(),
      onResultRetry: () => this.handleResultRetry(),
      onResultHome: () => this.handleResultHome(),
      onPlaySfx: (sfxName) => this.playSfxSafe(sfxName),
    });

    // 5. 各種グローバル入力・観察室オービット・解放フック・プレイタイマー登録
    this._bindAudioUnlock();
    this._bindDexOrbitControls();
    this._bindLifecycleHooks();
    this._startPlaytimeMonitor();

    // 6. タイトル画面を即座に立ち上げ＆レンダリングループ開始
    this.navigateTo('title');
    this._startLoop();

    // 7. オフライン・PWA管理の非同期初期化（失敗してもゲーム起動を止めない）
    try {
      void this.offline.init()?.catch?.((err) => {
        console.warn('[main] OfflineManager init error:', err);
      });
    } catch (err) {
      console.warn('[main] OfflineManager init error:', err);
    }
  }

  // ==========================================================================
  // 30分プレイタイマー＆休憩お知らせ（#topbar-playtime 表示＋30分/60分トースト）
  // ==========================================================================

  _startPlaytimeMonitor() {
    this._updatePlaytimeDisplay();
    if (this._playtimeIntervalId) {
      clearInterval(this._playtimeIntervalId);
    }
    this._playtimeIntervalId = setInterval(() => {
      this._tickPlaytime();
    }, 60 * 1000);

    this._onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        this._tickPlaytime();
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _updatePlaytimeDisplay() {
    const el = document.getElementById('topbar-playtime');
    if (el) {
      el.textContent = `⏱ ${this._playtimeMinutes}分`;
    }
  }

  _tickPlaytime() {
    if (this.isDisposed) return;
    const elapsedMin = Math.max(0, Math.floor((Date.now() - this._sessionStartMs) / 60000));
    this._playtimeMinutes = elapsedMin;
    this._updatePlaytimeDisplay();

    if (elapsedMin >= 60 && !this._playtimeNotifiedMarks.has(60)) {
      this._playtimeNotifiedMarks.add(30);
      this._playtimeNotifiedMarks.add(60);
      this.ui.showToast('60分たったよ！区切りのいいところで休憩しよう（自動セーブ済み）', 'info');
    } else if (elapsedMin >= 30 && !this._playtimeNotifiedMarks.has(30)) {
      this._playtimeNotifiedMarks.add(30);
      this.ui.showToast('30分たったよ！区切りのいいところで休憩しよう（自動セーブ済み）', 'info');
    }
  }

  // ==========================================================================
  // 多頭竜ブレス全首同時発射＆口追従VFXヘルパー
  // ==========================================================================

  _computeBreathMissPosition(fromPos, targetPos, attackerSide = 0) {
    const start = fromPos || new THREE.Vector3(attackerSide === 0 ? -4.2 : 4.2, 2.0, 0);
    const target = targetPos || new THREE.Vector3(attackerSide === 0 ? 4.2 : -4.2, 2.0, 0);
    const dir = new THREE.Vector3().subVectors(target, start);
    dir.y = 0;
    if (dir.lengthSq() < 0.0001) {
      dir.set(attackerSide === 0 ? 1 : -1, 0, 0);
    } else {
      dir.normalize();
    }
    const sideSign = attackerSide === 0 ? 1 : -1;
    return new THREE.Vector3(
      target.x + dir.x * 2.4,
      target.y + 1.65,
      target.z + dir.z * 2.4 + sideSign * 2.1,
    );
  }

  _playRigBreathVfx(
    rig,
    {
      toPos,
      element = 'fire',
      isUltimate = false,
      duration = 0.85,
      skipImpactBurst = false,
      fallbackFromPos = null,
    } = {},
  ) {
    const fallback = fallbackFromPos?.clone
      ? fallbackFromPos.clone()
      : rig
        ? rig.getCenterWorldPosition()
        : new THREE.Vector3(0, 2, 0);
    const dest = toPos?.clone ? toPos.clone() : new THREE.Vector3(0, 1.5, 0);

    const allMouths =
      rig && typeof rig.getAllMouthWorldPositions === 'function'
        ? rig.getAllMouthWorldPositions()
        : null;

    if (Array.isArray(allMouths) && allMouths.length > 0) {
      for (let i = 0; i < allMouths.length; i++) {
        const headIdx = i;
        const initialPos = allMouths[headIdx]?.clone ? allMouths[headIdx].clone() : fallback.clone();
        this.vfx.playBreath({
          fromPos: initialPos,
          fromPosProvider: () => {
            const currentMouths = rig?.getAllMouthWorldPositions?.();
            if (Array.isArray(currentMouths) && currentMouths[headIdx]) {
              return currentMouths[headIdx];
            }
            return rig ? rig.getMouthWorldPosition() : fallback.clone();
          },
          toPos: dest.clone(),
          element,
          isUltimate: Boolean(isUltimate),
          duration,
          skipImpactBurst: Boolean(skipImpactBurst),
        });
      }
      return;
    }

    const singleMouth = rig ? rig.getMouthWorldPosition() : fallback.clone();
    this.vfx.playBreath({
      fromPos: singleMouth,
      fromPosProvider: () => (rig ? rig.getMouthWorldPosition() : fallback.clone()),
      toPos: dest,
      element,
      isUltimate: Boolean(isUltimate),
      duration,
      skipImpactBurst: Boolean(skipImpactBurst),
    });
  }

  // ==========================================================================
  // 音声アンロック＆設定同期
  // ==========================================================================

  _bindAudioUnlock() {
    const unlockOnce = () => {
      if (this.audioUnlocked) return;
      this.audioUnlocked = true;
      this.sound.unlock();
      this._syncBgmForCurrentState();
    };

    window.addEventListener('pointerdown', unlockOnce, { passive: true, capture: true });
    window.addEventListener('keydown', unlockOnce, { passive: true, capture: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true, capture: true });

    this._unbindAudioUnlock = () => {
      window.removeEventListener('pointerdown', unlockOnce, { capture: true });
      window.removeEventListener('keydown', unlockOnce, { capture: true });
      window.removeEventListener('touchstart', unlockOnce, { capture: true });
    };
  }

  playSfxSafe(sfxName, options = {}) {
    if (!sfxName) return;
    if (!this.audioUnlocked) {
      this.audioUnlocked = true;
      this.sound.unlock();
    }
    this.sound.playSfx(sfxName, options);
  }

  applySettings(settings) {
    if (!settings) return;
    this.sound.setMuted(Boolean(settings.muted));
    this.sound.setVolumes({
      bgm: Number(settings.bgmVolume ?? 0.55),
      sfx: Number(settings.sfxVolume ?? 0.8),
    });
    this.colosseum.setQuality({
      lowPowerMode: Boolean(settings.lowPowerMode),
      reduceMotion: Boolean(settings.reduceMotion),
    });
    this.vfx.setQuality({
      lowPowerMode: Boolean(settings.lowPowerMode),
      reduceMotion: Boolean(settings.reduceMotion),
    });
    this.ui.syncTopbar();
  }

  handleToggleMute() {
    const cur = Boolean(this.store.getState().settings?.muted);
    const next = this.store.updateSettings({ muted: !cur });
    this.applySettings(next);
    if (!next.muted) {
      this.playSfxSafe('ui_click');
      this._syncBgmForCurrentState();
    }
  }

  async handlePrepareOffline() {
    if (!this.offline) return;
    try {
      const res = await this.offline.prepareOffline();
      const ok = Boolean(res?.ok);
      const message =
        res?.message || (ok ? 'オフライン準備が完了しました！' : 'オフライン準備を確認してください');
      this.ui.showToast(message, ok ? 'success' : 'info');
      if (ok) {
        this.playSfxSafe('ui_confirm');
      }
    } catch (err) {
      console.warn('[main] prepareOffline error:', err);
      this.ui.showToast('オフライン準備に失敗しました。つうしん状態を確認してください', 'warn');
    }
  }

  async handleUpdateApp() {
    if (!this.offline) return;
    try {
      const res = await this.offline.checkAndUpdate();
      if (res?.shouldReload === true) {
        this.playSfxSafe('ui_confirm');
        this.ui.showToast(
          res.message || 'さいしんばんに 更新します！セーブデータはそのままです',
          'success',
        );
        if (this._reloadTimerId) {
          clearTimeout(this._reloadTimerId);
        }
        this._reloadTimerId = setTimeout(() => {
          this._reloadTimerId = null;
          window.location.reload();
        }, 900);
        return;
      }
      const message = res?.message || 'いまのバージョンが さいしんばんです！';
      this.ui.showToast(message, res?.ok ? 'success' : 'info');
    } catch (err) {
      console.warn('[main] checkAndUpdate error:', err);
      this.ui.showToast('こうしん確認に失敗しました。つうしん状態を確認してください', 'warn');
    }
  }

  _syncBgmForCurrentState() {
    if (this.currentScreen === 'battle') {
      if (this.battleEngine?.phase === 'ended') {
        this.sound.playBgm('victory');
      } else {
        const isBoss = Boolean(
          this.activeBattleConfig?.isBoss ||
          this.activeBattleConfig?.bgm === 'boss' ||
          this.activeBattleConfig?.p2Fighter?.isBoss,
        );
        this.sound.playBgm(isBoss ? 'boss' : 'battle');
      }
      return;
    }

    if (this.currentScreen === 'training' || this.currentScreen === 'training-select') {
      this.sound.playBgm('training');
      return;
    }

    this.sound.playBgm('title');
  }

  // ==========================================================================
  // 3Dステージ上のドラゴン配置・破棄（メモリリークゼロ管理）
  // ==========================================================================

  _disposeRigSlot(slotName) {
    const existing = this.stageRigs[slotName];
    if (existing) {
      try {
        existing.dispose();
      } catch (err) {
        console.warn('[main] DragonRig dispose error:', err);
      }
      this.stageRigs[slotName] = null;
      this.stageDragonIds[slotName] = null;
    }
  }

  _clearAllStageRigs() {
    this._disposeRigSlot('center');
    this._disposeRigSlot('p1');
    this._disposeRigSlot('p2');
    this.vfx.clearAll();
  }

  _spawnRigInSlot(slotName, dragonId, { forceRebuild = false, aura = 0.35 } = {}) {
    const spec = resolveDragonSpec(dragonId);
    if (!spec) return null;

    if (!forceRebuild && this.stageRigs[slotName] && this.stageDragonIds[slotName] === spec.id) {
      this.stageRigs[slotName].setAuraIntensity(aura);
      return this.stageRigs[slotName];
    }

    this._disposeRigSlot(slotName);

    const rig = new DragonRig(spec);
    const slotTransform = this.colosseum.getSlotTransform(slotName);
    rig.setHomeTransform(slotTransform.position, slotTransform.rotationY);
    rig.setAuraIntensity(aura);
    this.colosseum.getStageRoot().add(rig.getRoot());

    this.stageRigs[slotName] = rig;
    this.stageDragonIds[slotName] = spec.id;
    return rig;
  }

  _setupSingleShowcase(dragonId, { aura = 0.4, greet = false } = {}) {
    this._disposeRigSlot('p1');
    this._disposeRigSlot('p2');
    this.vfx.clearAll();

    const prevId = this.stageDragonIds.center;
    const rig = this._spawnRigInSlot('center', dragonId, { aura });
    if (rig && greet && prevId !== rig.spec.id) {
      rig.playAction('roar', { duration: 1.05 });
    }
    return rig;
  }

  _setupDualShowcase(p1DragonId, p2DragonId, { forceRebuild = false, aura = 0.45 } = {}) {
    this._disposeRigSlot('center');
    this.vfx.clearAll();

    const p1Rig = this._spawnRigInSlot('p1', p1DragonId, { forceRebuild, aura });
    const p2Rig = this._spawnRigInSlot('p2', p2DragonId, { forceRebuild, aura });
    return { p1Rig, p2Rig };
  }

  _getAllActiveRigs() {
    const list = [];
    if (this.stageRigs.center) list.push(this.stageRigs.center);
    if (this.stageRigs.p1) list.push(this.stageRigs.p1);
    if (this.stageRigs.p2) list.push(this.stageRigs.p2);
    return list;
  }

  _getRigForwardTargetPos(rig, distance = 5.4, heightOffset = 1.8) {
    const pos = rig ? rig.homePos : new THREE.Vector3(0, 0, 0);
    const rotY = rig ? rig.homeRotY : 0.35;
    return new THREE.Vector3(
      pos.x + Math.sin(rotY) * distance,
      pos.y + heightOffset,
      pos.z + Math.cos(rotY) * distance,
    );
  }

  // ==========================================================================
  // 画面ナビゲーション＆3Dプレビュー連動
  // ==========================================================================

  _invalidateBattleSession() {
    this.battleSessionId += 1;
    this._isAwaitingPlayerInput = false;
    this._isAnimatingTurn = false;
    this.battleEngine = null;
    if (typeof this.battleHud._cancelPendingEffects === 'function') {
      this.battleHud._cancelPendingEffects();
    }
    this.battleHud.hideResultModal();
    document.getElementById('timing-ring-wrap')?.classList.add('is-hidden');
    document.getElementById('battle-cutin')?.classList.add('is-hidden');

    for (const timerId of this._pendingTimeouts) {
      clearTimeout(timerId);
    }
    this._pendingTimeouts.clear();
  }

  _clearTrainingTimers() {
    for (const timerId of this._trainingTimers) {
      clearTimeout(timerId);
    }
    this._trainingTimers.clear();
    this._isTrainingBusy = false;
  }

  navigateTo(screenId, payload = {}) {
    const target = screenId || 'home';

    // バトル画面から他画面へ移動する際は進行中の非同期バトルシーケンスを完全遮断
    if (this.currentScreen === 'battle' && target !== 'battle') {
      this._invalidateBattleSession();
    }

    // 育成画面を離れるときは育成演出タイマーを整理
    if (this.currentScreen === 'training' && target !== 'training') {
      this._clearTrainingTimers();
      this.ui.closeTrainingModal(false);
    }

    // 育成画面へ行く際に育成データが無ければパートナー選択画面へ安全誘導
    if (target === 'training' && !this.store.getState().activeTraining) {
      this.navigateTo('training-select', payload);
      return;
    }

    this.currentScreen = target;
    this.ui.showScreen(target);

    switch (target) {
      case 'title': {
        this.colosseum.setMode('title');
        this._setupDualShowcase('oryu', 'crimson_flame', { aura: 0.48 });
        this._titleRoarCooldown = 2.6;
        this._titleRoarNextSide = 0;
        break;
      }

      case 'home': {
        this.ui.renderHome();
        this.colosseum.setMode('training');
        const homeDragonId = this._resolveHomeShowcaseDragonId();
        this._setupSingleShowcase(homeDragonId, { aura: 0.42 });
        break;
      }

      case 'training-select': {
        const pickId = payload?.dragonId || this.ui._selectedTrainingDragonId || 'oryu';
        this.ui.renderTrainingSelect(pickId);
        this.colosseum.setMode('training');
        this._setupSingleShowcase(this.ui._selectedTrainingDragonId || pickId, { aura: 0.42, greet: true });
        break;
      }

      case 'training': {
        this.ui.renderTraining();
        this.colosseum.setMode('training');
        const tr = this.store.getState().activeTraining;
        const rig = this._setupSingleShowcase(tr?.dragonId || 'oryu', { aura: 0.45 });
        if (payload?.started && rig) {
          rig.playAction('roar', { duration: 1.15 });
          this.vfx.playBuffAura({
            targetPos: rig.homePos,
            element: rig.spec.element,
            type: 'train',
          });
          this.playSfxSafe('roar');
        }
        break;
      }

      case 'tournament': {
        this.ui.renderTournament();
        this.colosseum.setMode('training');
        const tourneyDragonId = this._resolveSelectedTournamentDragonId();
        this._setupSingleShowcase(tourneyDragonId, { aura: 0.46 });
        break;
      }

      case 'versus': {
        this.ui.renderVersus();
        this.colosseum.setMode('battle');
        this.colosseum.playCameraCue('idle_battle');
        const [p1Id, p2Id] = this._resolveVersusDragonIds();
        this._setupDualShowcase(p1Id, p2Id, { aura: 0.42 });
        break;
      }

      case 'dex': {
        const pickId = payload?.dragonId || this.ui._selectedDexDragonId || 'oryu';
        this.ui.renderDex(pickId);
        this.colosseum.setMode('dex');
        this._setupSingleShowcase(this.ui._selectedDexDragonId || pickId, { aura: 0.4, greet: true });
        break;
      }

      case 'battle': {
        // startBattle() から呼ばれる
        this.colosseum.setMode('battle');
        break;
      }

      default: {
        this.colosseum.setMode('title');
        break;
      }
    }

    this._syncBgmForCurrentState();
  }

  _resolveHomeShowcaseDragonId() {
    const state = this.store.getState();
    if (this.ui._selectedHomeRosterUid) {
      const found = (state.roster || []).find((r) => r.uid === this.ui._selectedHomeRosterUid);
      if (found?.dragonId) return found.dragonId;
    }
    if (state.roster && state.roster.length > 0) {
      return state.roster[0].dragonId;
    }
    if (state.activeTraining?.dragonId) {
      return state.activeTraining.dragonId;
    }
    return 'oryu';
  }

  _resolveSelectedTournamentDragonId() {
    const state = this.store.getState();
    const key = this.ui._selectedTournamentFighterKey || '';
    if (key.startsWith('roster:')) {
      const uid = key.slice('roster:'.length);
      const found = (state.roster || []).find((r) => r.uid === uid);
      if (found?.dragonId) return found.dragonId;
    } else if (key.startsWith('species:')) {
      return key.slice('species:'.length);
    }
    return state.roster?.[0]?.dragonId || 'oryu';
  }

  _resolveVersusDragonIds() {
    const state = this.store.getState();
    const picks = this.ui._versusPicks || [];
    const resolveSide = (idx, fallbackId) => {
      const pick = picks[idx];
      if (pick?.source === 'roster') {
        const found = (state.roster || []).find((r) => r.uid === pick.id);
        if (found?.dragonId) return found.dragonId;
      }
      if (pick?.id && getDragonById(pick.id)) return pick.id;
      return fallbackId;
    };
    return [resolveSide(0, 'oryu'), resolveSide(1, 'crimson_flame')];
  }

  handlePreviewDragon(dragonId, mode) {
    if (!dragonId) return;
    if (mode === 'versus-p1') {
      const rig = this._spawnRigInSlot('p1', dragonId, { aura: 0.45 });
      if (rig) rig.playAction('roar', { duration: 0.95 });
      return;
    }
    if (mode === 'versus-p2') {
      const rig = this._spawnRigInSlot('p2', dragonId, { aura: 0.45 });
      if (rig) rig.playAction('roar', { duration: 0.95 });
      return;
    }

    const rig = this._setupSingleShowcase(dragonId, { aura: 0.44, greet: true });
    if (rig && (mode === 'dex' || mode === 'training-select')) {
      this.vfx.playBuffAura({
        targetPos: rig.homePos,
        element: rig.spec.element,
        type: 'power',
      });
    }
  }

  // ==========================================================================
  // 観察室：360度ドラッグ回転＆ホイールズーム + 5種モーション＆VFX/SEテスト
  // ==========================================================================

  _bindDexOrbitControls() {
    const hitArea = document.getElementById('dex-stage-hitarea');
    if (!hitArea) return;

    const onPointerDown = (e) => {
      if (this.currentScreen !== 'dex') return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this._dexDragState.active = true;
      this._dexDragState.pointerId = e.pointerId;
      this._dexDragState.lastX = e.clientX;
      this._dexDragState.lastY = e.clientY;
      hitArea.style.cursor = 'grabbing';
      try {
        hitArea.setPointerCapture(e.pointerId);
      } catch {
        // 未対応環境は無視
      }
    };

    const onPointerMove = (e) => {
      if (!this._dexDragState.active || e.pointerId !== this._dexDragState.pointerId) return;
      const dx = e.clientX - this._dexDragState.lastX;
      const dy = e.clientY - this._dexDragState.lastY;
      this._dexDragState.lastX = e.clientX;
      this._dexDragState.lastY = e.clientY;
      this.colosseum.setOrbitDelta(dx, dy, 0);
    };

    const endDrag = (e) => {
      if (!this._dexDragState.active) return;
      if (e.pointerId !== undefined && e.pointerId !== this._dexDragState.pointerId) return;
      this._dexDragState.active = false;
      this._dexDragState.pointerId = null;
      hitArea.style.cursor = '';
      try {
        if (e.pointerId !== undefined) hitArea.releasePointerCapture(e.pointerId);
      } catch {
        // 無視
      }
    };

    const onWheel = (e) => {
      if (this.currentScreen !== 'dex') return;
      e.preventDefault();
      this.colosseum.setOrbitDelta(0, 0, e.deltaY);
    };

    hitArea.addEventListener('pointerdown', onPointerDown);
    hitArea.addEventListener('pointermove', onPointerMove);
    hitArea.addEventListener('pointerup', endDrag);
    hitArea.addEventListener('pointercancel', endDrag);
    hitArea.addEventListener('wheel', onWheel, { passive: false });

    this._unbindDexControls = () => {
      hitArea.removeEventListener('pointerdown', onPointerDown);
      hitArea.removeEventListener('pointermove', onPointerMove);
      hitArea.removeEventListener('pointerup', endDrag);
      hitArea.removeEventListener('pointercancel', endDrag);
      hitArea.removeEventListener('wheel', onWheel);
    };
  }

  playDexMotion(actionName) {
    const rig = this.stageRigs.center;
    if (!rig) return;

    const el = rig.spec.element || 'fire';
    const centerPos = rig.getCenterWorldPosition();
    const frontPos = this._getRigForwardTargetPos(rig, 5.2, 1.75);

    if (actionName === 'roar') {
      rig.playAction('roar', {
        onImpact: () => {
          this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: 'power' });
          this.colosseum.addTrauma(0.2);
          this.playSfxSafe('roar');
        },
      });
    } else if (actionName === 'bite' || actionName === 'claw' || actionName === 'tail') {
      const style = actionName === 'claw' ? 'claw' : actionName === 'tail' ? 'tail' : 'bite';
      rig.playAction(style, {
        targetPos: frontPos,
        onImpact: () => {
          this.vfx.playMeleeSlash({ targetPos: frontPos, element: el, style });
          this.vfx.playImpactBurst({ targetPos: frontPos, element: el, powerTier: 'medium' });
          this.colosseum.addTrauma(0.24);
          this.playSfxSafe(style === 'claw' ? 'claw' : style === 'bite' ? 'bite' : 'hit_heavy');
        },
      });
    } else if (actionName === 'breath') {
      rig.playAction('breath', {
        targetPos: frontPos,
        onImpact: () => {
          this._playRigBreathVfx(rig, {
            toPos: frontPos,
            element: el,
            isUltimate: false,
            duration: 0.9,
            fallbackFromPos: centerPos,
          });
          this.colosseum.addTrauma(0.26);
          this.playSfxSafe('breath', { element: el });
        },
      });
    } else if (actionName === 'ultimate') {
      this.playSfxSafe('ult_charge');
      rig.setAuraIntensity(1.0);
      rig.playAction('ultimate', {
        targetPos: frontPos,
        onImpact: () => {
          this.vfx.playUltimateField({
            casterPos: rig.homePos,
            targetPos: frontPos,
            element: el,
          });
          this._playRigBreathVfx(rig, {
            toPos: frontPos,
            element: el,
            isUltimate: true,
            duration: 1.05,
            fallbackFromPos: centerPos,
          });
          this.colosseum.addTrauma(0.48);
          this.playSfxSafe('ult_impact');
        },
        onComplete: () => {
          rig.setAuraIntensity(0.4);
        },
      });
    } else if (actionName === 'victory') {
      // 観察室テストでは再生後に待機モーションへ自動復帰させるため loop: false を指定
      rig.playAction('victory', {
        loop: false,
        onImpact: () => {
          this.vfx.playBuffAura({ targetPos: centerPos, element: el, type: 'train' });
          this.playSfxSafe('roar', { pitch: 1.08 });
        },
      });
      this.playSfxSafe('wing');
    } else {
      rig.playAction(actionName);
    }
  }

  // ==========================================================================
  // 育成アクション完全連動（特訓5種・休息・エサ・イベント/習得・12ターン殿堂入り）
  // ==========================================================================

  _scheduleTrainingTimer(fn, ms) {
    const id = setTimeout(() => {
      this._trainingTimers.delete(id);
      if (this.currentScreen !== 'training') return;
      fn();
    }, ms);
    this._trainingTimers.add(id);
    return id;
  }

  handleTrainingAction(type, payload = {}) {
    if (this._isTrainingBusy) return;

    if (type === 'finish') {
      this._handleFinishTraining();
      return;
    }

    const rig = this.stageRigs.center;
    const el = rig?.spec?.element || 'fire';
    const frontPos = this._getRigForwardTargetPos(rig, 4.6, 1.65);

    let res = null;
    if (type === 'train') {
      res = this.store.performTraining(payload.trainingId);
    } else if (type === 'rest') {
      res = this.store.performRest();
    } else if (type === 'feed') {
      res = this.store.performFeed(payload.foodId);
    } else {
      return;
    }

    if (!res || !res.ok) {
      this.playSfxSafe('ui_cancel');
      this.ui.showToast(res?.message || '今は実行できないよ', 'warn');
      this.ui.renderTraining();
      return;
    }

    this._isTrainingBusy = true;
    this.ui.setTrainingMessage(res.message);
    this.ui.renderTraining();
    if (res.gains) {
      this.ui.showTrainingStatPopups(res.gains);
    }

    // 3Dアクション＋VFX＋SE連動
    if (rig) {
      const centerPos = rig.getCenterWorldPosition();
      this.colosseum.playCameraCue('training_focus', centerPos);

      if (type === 'rest') {
        rig.playAction('rest');
        this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: 'heal' });
        this.playSfxSafe('heal');
      } else if (type === 'feed') {
        rig.playAction('happy');
        const auraType = res.resultType === 'great' ? 'power' : 'heal';
        this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: auraType });
        this.playSfxSafe(res.resultType === 'great' ? 'train_great' : 'heal');
      } else {
        // 特訓5種
        const anim = res.animType || 'train_power';
        rig.setAuraIntensity(res.resultType === 'great' ? 0.95 : 0.65);
        rig.playAction(anim, {
          targetPos: frontPos,
          onImpact: () => {
            if (this.currentScreen !== 'training') return;
            if (res.resultType === 'fail') {
              rig.playAction('hit');
              this.colosseum.addTrauma(0.18);
              this.playSfxSafe('train_fail');
              return;
            }

            if (anim === 'train_breath') {
              this._playRigBreathVfx(rig, {
                toPos: frontPos,
                element: el,
                isUltimate: res.resultType === 'great',
                duration: 0.78,
                fallbackFromPos: centerPos,
              });
              this.playSfxSafe('breath', { element: el });
            } else if (anim === 'train_guard') {
              this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: 'guard' });
              this.playSfxSafe('guard');
            } else if (anim === 'bite') {
              this.vfx.playMeleeSlash({ targetPos: frontPos, element: el, style: 'bite' });
              this.vfx.playImpactBurst({
                targetPos: frontPos,
                element: el,
                powerTier: res.resultType === 'great' ? 'large' : 'medium',
              });
              this.playSfxSafe('hit_heavy');
            } else {
              this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: 'train' });
              this.playSfxSafe(anim === 'train_speed' ? 'wing' : 'hit_light');
            }

            if (res.resultType === 'great') {
              this.vfx.playBuffAura({ targetPos: rig.homePos, element: el, type: 'power' });
              this.colosseum.addTrauma(0.3);
              this.playSfxSafe('train_great');
            } else {
              this.colosseum.addTrauma(0.14);
            }
          },
          onComplete: () => {
            rig.setAuraIntensity(0.45);
          },
        });
      }
    }

    // イベント・新技習得・12ターン完了のモーダル表示
    const hasEvent = Boolean(res.event);
    const hasLearned = Boolean(res.learnedSkill);

    this._scheduleTrainingTimer(() => {
      this._isTrainingBusy = false;

      if (hasEvent || hasLearned) {
        const blocks = [];
        let modalTitle = '✨ 育成レポート';

        if (res.event) {
          modalTitle = `${res.event.icon || '✨'} ${res.event.title || '特訓イベント発生！'}`;
          blocks.push(
            `<p style="font-size:15px;line-height:1.65;color:#eef3ff;margin:0 0 8px;">${escapeHtml(res.event.text || res.event.description || '')}</p>`,
          );
          const evGainsHtml = formatGainsSummaryHtml(res.event.gains);
          if (evGainsHtml) blocks.push(evGainsHtml);

          const extras = [];
          if (res.event.staminaDelta) {
            const sign = res.event.staminaDelta > 0 ? '+' : '';
            extras.push(`⚡スタミナ ${sign}${res.event.staminaDelta}`);
          }
          if (res.event.moodDelta) {
            const sign = res.event.moodDelta > 0 ? '+' : '';
            extras.push(`🔥調子 ${sign}${res.event.moodDelta}`);
          }
          if (res.event.medalsDelta > 0) {
            extras.push(`🏅メダル +${res.event.medalsDelta}`);
          }
          if (extras.length > 0) {
            blocks.push(
              `<p style="margin:10px 0 0;font-size:13px;font-weight:700;color:#ffe28a;">${escapeHtml(extras.join(' ／ '))}</p>`,
            );
          }
        }

        if (res.learnedSkill) {
          if (!res.event) modalTitle = '⚡ 新しい技をひらめいた！';
          const sk = getSkillById(res.learnedSkill.id);
          const skName = res.learnedSkill.name || sk?.name || res.learnedSkill.id;
          const skDesc = res.learnedSkill.description || sk?.description || '';
          const equipNote = res.learnedSkill.autoEquipped
            ? 'わざスロットに自動でセットされたよ！'
            : 'おぼえた技リストに記録されたよ！下のボタンからすぐ入れ替えられるよ！';
          blocks.push(`
            <div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(56,189,248,0.14);border:1px solid rgba(125,211,252,0.45);">
              <div style="font-size:12px;font-weight:800;color:#7dd3fc;">✨ 新技習得！</div>
              <div style="font-size:18px;font-weight:900;color:#ffffff;margin-top:2px;">${escapeHtml(skName)}</div>
              <div style="font-size:13px;color:#dbeafe;margin-top:4px;">${escapeHtml(skDesc)}</div>
              <div style="font-size:12px;color:#ffe28a;margin-top:6px;">${escapeHtml(equipNote)}</div>
              <button
                type="button"
                class="btn-colosseum btn-gold"
                data-action="open-skill-swap"
                data-learned-skill-id="${escapeHtml(res.learnedSkill.id)}"
                style="margin-top:10px;width:100%;"
              >🔄 わざをいれかえる</button>
            </div>
          `);
          this.playSfxSafe('ui_fanfare');
        }

        this.ui.showTrainingResultModal({
          title: modalTitle,
          bodyHtml: blocks.join(''),
          onOk: () => {
            this.colosseum.playCameraCue(null);
            this.ui.renderTraining();
            if (res.finished) {
              this._celebrateTrainingComplete();
            }
          },
        });
      } else {
        this.colosseum.playCameraCue(null);
        if (res.finished) {
          this._celebrateTrainingComplete();
        }
      }
    }, 640);
  }

  _celebrateTrainingComplete() {
    const rig = this.stageRigs.center;
    if (rig) {
      rig.playAction('victory', { loop: false });
      this.vfx.playBuffAura({
        targetPos: rig.homePos,
        element: rig.spec.element,
        type: 'power',
      });
    }
    this.playSfxSafe('ui_fanfare');
    this.ui.showToast('12ターンの育成が完了！「殿堂入りして登録する！」を押そう！', 'success');
    this.ui.renderTraining();
  }

  _handleFinishTraining() {
    const registered = this.store.finishTrainingAndRegister();
    if (!registered) {
      this.ui.showToast('登録できる育成データがありません', 'warn');
      return;
    }

    const rig = this.stageRigs.center;
    if (rig) {
      rig.setAuraIntensity(1.0);
      rig.playAction('victory', { loop: false });
      this.vfx.playBuffAura({
        targetPos: rig.homePos,
        element: registered.element || rig.spec.element,
        type: 'power',
      });
    }
    this.playSfxSafe('victory');

    const spec = resolveDragonSpec(registered.dragonId);
    const elName = ELEMENTS[registered.element]?.name || '竜';
    const bodyHtml = `
      <div style="text-align:center;margin-bottom:12px;">
        <div style="font-size:34px;line-height:1.1;">👑</div>
        <div style="font-size:22px;font-weight:900;color:#ffe28a;margin-top:4px;">${escapeHtml(registered.name)}</div>
        <div style="font-size:13px;color:#cbd5e1;margin-top:2px;">${escapeHtml(spec.name)}・${escapeHtml(elName)}属性・総合力 ${escapeHtml(registered.powerScore)}</div>
        <div style="display:inline-block;margin-top:8px;padding:4px 14px;border-radius:999px;background:rgba(216,162,63,0.25);border:1px solid #ffe28a;color:#fff4c4;font-weight:900;font-size:15px;">最終ランク：${escapeHtml(registered.rank)}</div>
      </div>
      ${formatGainsSummaryHtml(registered.stats)}
      <p style="margin:12px 0 0;font-size:13px;color:#bbf7d0;text-align:center;">マイドラゴンに殿堂入り登録しました！トーナメントや対戦で活躍させよう！</p>
    `;

    this.ui.showTrainingResultModal({
      title: '🏆 殿堂入りおめでとう！！',
      bodyHtml,
      onOk: () => {
        this.ui._selectedHomeRosterUid = registered.uid;
        this.navigateTo('home');
      },
    });
  }

  // ==========================================================================
  // 3Dバトルシーケンス（世代トークン付き非同期演出パイプライン）
  // ==========================================================================

  _getBattleSpeed() {
    const sp = Number(this.store.getState().settings?.battleSpeed ?? 1);
    return Number.isFinite(sp) && sp > 0 ? sp : 1;
  }

  _sleepBattle(ms, sessionId) {
    const speed = this._getBattleSpeed();
    const scaledMs = Math.max(40, Math.round(ms / speed));
    return new Promise((resolve) => {
      if (sessionId !== this.battleSessionId) {
        resolve(false);
        return;
      }
      const timerId = setTimeout(() => {
        this._pendingTimeouts.delete(timerId);
        resolve(sessionId === this.battleSessionId);
      }, scaledMs);
      this._pendingTimeouts.add(timerId);
    });
  }

  _projectWorldToScreen(worldPos, fallbackSide = 0) {
    const fallback = fallbackSide === 0 ? { x: 0.28, y: 0.4 } : { x: 0.72, y: 0.4 };
    if (!worldPos) return fallback;

    const camera = this.colosseum.getCamera();
    if (!camera) return fallback;

    camera.updateMatrixWorld();
    this._projVec.set(worldPos.x, worldPos.y + 0.9, worldPos.z).project(camera);

    if (
      !Number.isFinite(this._projVec.x) ||
      !Number.isFinite(this._projVec.y) ||
      this._projVec.z > 1.05
    ) {
      return fallback;
    }

    return {
      x: clamp(this._projVec.x * 0.5 + 0.5, 0.1, 0.9),
      y: clamp(-this._projVec.y * 0.5 + 0.5, 0.16, 0.78),
    };
  }

  async startBattle(battleConfig) {
    if (!battleConfig || !battleConfig.p1Fighter || !battleConfig.p2Fighter) {
      this.ui.showToast('バトルの開始データが不完全です', 'warn');
      return;
    }

    // 既存セッションを完全に無効化して新世代トークンを発行
    this._invalidateBattleSession();
    const sessionId = this.battleSessionId;

    this.activeBattleConfig = {
      ...battleConfig,
      mode: battleConfig.mode || 'cpu',
      rewardMedals: Number(battleConfig.rewardMedals ?? 40),
    };

    this.currentScreen = 'battle';
    this.ui.showScreen('battle');
    this.colosseum.setMode('battle');
    this.colosseum.playCameraCue('idle_battle');

    // 3Dドラゴン2体を闘技場定位置へ配置
    const { p1Rig, p2Rig } = this._setupDualShowcase(
      battleConfig.p1Fighter.dragonId,
      battleConfig.p2Fighter.dragonId,
      { forceRebuild: true, aura: 0.25 },
    );

    // バトルエンジン初期化＆スタート
    this.battleEngine = new BattleEngine({
      p1: battleConfig.p1Fighter,
      p2: battleConfig.p2Fighter,
      mode: this.activeBattleConfig.mode,
    });
    const initSnap = this.battleEngine.start();

    const settings = this.store.getState().settings || {};
    const isPvp = this.activeBattleConfig.mode === 'pvp';
    this.battleAuto = isPvp ? false : Boolean(settings.autoBattle);
    this.battleHud.initBattle(initSnap, {
      mode: this.activeBattleConfig.mode,
      tournamentName: this.activeBattleConfig.tournamentName || '',
      roundName: this.activeBattleConfig.roundName || '',
      autoBattle: this.battleAuto,
      battleSpeed: Number(settings.battleSpeed || 1),
    });

    this._syncBgmForCurrentState();

    // 開幕咆哮演出
    if (this.activeBattleConfig.introLine) {
      this.battleHud.setTicker(`「${this.activeBattleConfig.introLine}」`);
    }
    if (p1Rig) p1Rig.playAction('roar', { duration: 0.95 });
    this.playSfxSafe('roar', { pan: -0.35 });

    if (!(await this._sleepBattle(280, sessionId))) return;
    if (p2Rig) p2Rig.playAction('roar', { duration: 0.95 });
    this.playSfxSafe('roar', { pan: 0.35, pitch: 0.92 });

    if (!(await this._sleepBattle(560, sessionId))) return;
    this._beginBattleTurn(sessionId);
  }

  _updateBattleAuras(snapshot) {
    if (!snapshot?.fighters) return;
    const rigs = [this.stageRigs.p1, this.stageRigs.p2];
    snapshot.fighters.forEach((f, idx) => {
      const rig = rigs[idx];
      if (!rig || !f) return;
      const ratio = clamp((Number(f.ultGauge || 0)) / 100, 0, 1);
      rig.setAuraIntensity(0.22 + ratio * 0.78);
    });
  }

  _isSideAutoOrAi(side) {
    if (!this.battleEngine) return true;
    if (this.battleEngine.mode === 'pvp' || this.activeBattleConfig?.mode === 'pvp') {
      return false;
    }
    if (this.battleEngine.isAiControlled(side)) return true;
    return Boolean(this.battleAuto);
  }

  async _beginBattleTurn(sessionId) {
    if (sessionId !== this.battleSessionId || !this.battleEngine) return;

    const snap = this.battleEngine.getSnapshot();
    this.battleHud.updateFromSnapshot(snap);
    this._updateBattleAuras(snap);

    if (snap.phase === 'ended') {
      await this._handleBattleEnd(sessionId, snap);
      return;
    }

    const side = snap.activeSide;
    const activeFighter = snap.fighters[side];
    const available = this.battleEngine.getAvailableSkills(side);
    const isAiOrAuto = this._isSideAutoOrAi(side);

    if (isAiOrAuto) {
      this._isAwaitingPlayerInput = false;
      this.battleHud.renderCommands(activeFighter, available, { interactive: false });
      this.battleHud.setTicker(`${activeFighter.name}が動き出す…`);

      if (!(await this._sleepBattle(420, sessionId))) return;
      if (sessionId !== this.battleSessionId || !this.battleEngine) return;

      const chosenId = this.battleEngine.chooseCpuSkill(side);
      const isPlayerAutoBonus = !this.battleEngine.isAiControlled(side);
      await this._executeBattleAction(sessionId, side, chosenId, {
        isAi: true,
        isPlayerAutoBonus,
      });
    } else {
      this._isAwaitingPlayerInput = true;
      const label =
        this.battleEngine.mode === 'pvp'
          ? side === 0
            ? '1Pのターン'
            : '2Pのターン'
          : '1Pのターン';
      this.battleHud.renderCommands(activeFighter, available, {
        interactive: true,
        playerLabel: label,
      });
      this.battleHud.setTicker(`${activeFighter.name}のターン！わざをえらんで攻撃しよう！`);
    }
  }

  handlePlayerSelectSkill(skillId) {
    if (!this._isAwaitingPlayerInput || this._isAnimatingTurn || !this.battleEngine) return;
    const sessionId = this.battleSessionId;
    const side = this.battleEngine.activeSide;
    this._executeBattleAction(sessionId, side, skillId, {
      isAi: false,
      isPlayerAutoBonus: false,
    });
  }

  handleToggleAuto() {
    const isPvp =
      this.battleEngine?.mode === 'pvp' || this.activeBattleConfig?.mode === 'pvp';
    if (isPvp) {
      this.battleAuto = false;
      this.battleHud.setAutoState(false);
      this.playSfxSafe('ui_cancel');
      this.ui.showToast('2人対戦ではオートにできません', 'warn');
      return;
    }

    const cur = Boolean(this.battleAuto);
    const next = this.store.updateSettings({ autoBattle: !cur });
    this.battleAuto = Boolean(next.autoBattle);
    this.battleHud.setAutoState(this.battleAuto);

    // プレイヤー入力待ち中にオートONにされたら即座に自動でターンを進める
    if (
      this.battleAuto &&
      this._isAwaitingPlayerInput &&
      !this._isAnimatingTurn &&
      this.battleEngine &&
      this.battleEngine.phase !== 'ended'
    ) {
      const sessionId = this.battleSessionId;
      const side = this.battleEngine.activeSide;
      const chosenId = this.battleEngine.chooseCpuSkill(side);
      this._executeBattleAction(sessionId, side, chosenId, {
        isAi: true,
        isPlayerAutoBonus: true,
      });
    }
  }

  handleToggleSpeed() {
    const cur = this._getBattleSpeed();
    const nextSpeed = cur > 1 ? 1 : 1.5;
    const next = this.store.updateSettings({ battleSpeed: nextSpeed });
    this.battleHud.setSpeedState(next.battleSpeed);
  }

  handleSurrender() {
    const prevMode = this.activeBattleConfig?.mode || 'cpu';
    this._invalidateBattleSession();
    this.ui.showToast('バトルから撤退しました', 'info');
    if (prevMode === 'tournament') {
      this.navigateTo('tournament');
    } else if (prevMode === 'pvp' || prevMode === 'spectate' || prevMode === 'cpu') {
      this.navigateTo('versus');
    } else {
      this.navigateTo('home');
    }
  }

  async _executeBattleAction(sessionId, side, skillId, { isAi = false, isPlayerAutoBonus = false } = {}) {
    if (sessionId !== this.battleSessionId || !this.battleEngine) return;

    this._isAwaitingPlayerInput = false;
    this._isAnimatingTurn = true;
    this.battleHud.setCommandsEnabled(false);

    const snapBefore = this.battleEngine.getSnapshot();
    const actorBefore = snapBefore.fighters[side];
    const targetBefore = snapBefore.fighters[1 - side];
    const preSkill =
      actorBefore.skills.find((s) => s.id === skillId) ||
      actorBefore.skills[0];

    // 1. タイミングリング目押し（手動攻撃技＆非凍結時）
    let timingMult = 1.0;
    const isFrozen = actorBefore.statuses.some((s) => s.type === 'freeze');
    const isAttackSkill = preSkill && preSkill.category !== 'buff' && Number(preSkill.power || 0) > 0;

    if (!isFrozen && isAttackSkill) {
      if (!isAi) {
        timingMult = await this.battleHud.runTimingChallenge({
          auto: false,
          skillName: preSkill.name,
        });
        if (sessionId !== this.battleSessionId || !this.battleEngine) return;
      } else if (isPlayerAutoBonus) {
        timingMult = await this.battleHud.runTimingChallenge({
          auto: true,
          skillName: preSkill.name,
        });
      }
    }

    // 2. バトルエンジンで結果計算
    const res = this.battleEngine.executeAction(side, skillId, timingMult);
    if (sessionId !== this.battleSessionId || !this.battleEngine) return;
    if (!res || !res.ok) {
      this._isAnimatingTurn = false;
      return;
    }

    const snapAfter = this.battleEngine.getSnapshot();
    const rigs = [this.stageRigs.p1, this.stageRigs.p2];
    const atkRig = rigs[res.attackerSide];
    const defRig = rigs[res.defenderSide];

    // 3. 状態異常（こおり／まひ）で行動不能だった場合
    if (res.blockedByStatus) {
      this.battleHud.setTicker(res.message);
      this.battleHud.updateFromSnapshot(snapAfter);
      if (atkRig) {
        const scr = this._projectWorldToScreen(atkRig.getCenterWorldPosition(), res.attackerSide);
        const statusText = res.blockedByStatus === 'freeze' ? '❄️ こおり！' : '⚡ まひ！';
        this.battleHud.spawnDamagePopup({
          x: scr.x,
          y: scr.y,
          text: statusText,
          kind: 'status',
          subText: '動けない！',
        });
        atkRig.setFlash(0.7, res.blockedByStatus === 'freeze' ? 0x66e6ff : 0xffd43b);
      }
      this.playSfxSafe('ui_cancel');
      if (!(await this._sleepBattle(720, sessionId))) return;
      await this._finishTurnAndAdvance(sessionId);
      return;
    }

    const skill = res.skill;
    const skillElement =
      !skill.element || skill.element === 'neutral' || skill.element === 'self'
        ? actorBefore.element
        : skill.element;

    const atkCenter = atkRig ? atkRig.getCenterWorldPosition() : new THREE.Vector3(-4.2, 2, 0);
    const defCenter = defRig ? defRig.getCenterWorldPosition() : new THREE.Vector3(4.2, 2, 0);
    const speedScale = this._getBattleSpeed();

    // 4. 必殺奥義シネマティックカメラ＆カットイン＆フィールド演出
    if (skill.isUltimate) {
      this.playSfxSafe('ult_charge');
      this.colosseum.playCameraCue(
        res.attackerSide === 0 ? 'ult_p1' : 'ult_p2',
        atkCenter,
        defCenter,
      );
      if (atkRig) atkRig.setAuraIntensity(1.0);
      this.battleHud.setTicker(`⚡ ${actorBefore.name}の超必殺奥義「${skill.name}」発動！！`);

      await this.battleHud.showCutin({
        actorName: actorBefore.name,
        skillName: skill.name,
        element: skillElement,
        kicker: '竜の奥義 発動！',
      });
      if (sessionId !== this.battleSessionId || !this.battleEngine) return;

      this.vfx.playUltimateField({
        casterPos: atkRig ? atkRig.homePos : atkCenter,
        targetPos: defCenter,
        element: skillElement,
      });
    } else if (skill.category === 'buff') {
      this.battleHud.setTicker(`${actorBefore.name}の「${skill.name}」！`);
      this.colosseum.playCameraCue(
        res.attackerSide === 0 ? 'victory_p1' : 'victory_p2',
        atkCenter,
      );
    } else {
      this.battleHud.setTicker(`${actorBefore.name}の「${skill.name}」！`);
      this.colosseum.playCameraCue(
        res.attackerSide === 0 ? 'attack_p1' : 'attack_p2',
        atkCenter,
        defCenter,
      );
    }

    // 5. DragonRig アニメーション実行＋onImpact連動（VFX・SE・ヒットストップ・シェイク・ダメージ数字）
    const actionName = skill.isUltimate
      ? 'ultimate'
      : skill.animType ||
        (skill.category === 'breath' ? 'breath' : skill.category === 'buff' ? 'roar' : 'claw');

    const baseDurationMap = {
      roar: 1.05,
      bite: 0.9,
      claw: 0.92,
      tail: 0.98,
      breath: 1.32,
      ultimate: 1.85,
    };
    const actionDuration = (baseDurationMap[actionName] || 1.0) / speedScale;

    let impactHandled = false;
    const triggerImpact = () => {
      if (impactHandled || sessionId !== this.battleSessionId) return;
      impactHandled = true;

      if (skill.category === 'buff') {
        const stType = skill.statusEffect?.type;
        const auraType = stType === 'heal' ? 'heal' : stType === 'defUp' ? 'guard' : 'power';
        this.vfx.playBuffAura({
          targetPos: atkRig ? atkRig.homePos : atkCenter,
          element: skillElement,
          type: auraType,
        });
        this.playSfxSafe(auraType === 'heal' ? 'heal' : auraType === 'guard' ? 'guard' : 'roar');
        this.colosseum.addTrauma(0.18);

        const scr = this._projectWorldToScreen(atkCenter, res.attackerSide);
        if (res.healAmount > 0) {
          this.battleHud.spawnDamagePopup({
            x: scr.x,
            y: scr.y,
            text: `+${res.healAmount}`,
            kind: 'heal',
            subText: 'HP回復',
          });
        } else {
          this.battleHud.spawnDamagePopup({
            x: scr.x,
            y: scr.y,
            text: res.appliedStatus?.name || 'パワーUP!',
            kind: 'status',
            subText: skill.name,
          });
        }
        this.battleHud.updateFromSnapshot(snapAfter);
        this.battleHud.setTicker(res.message);
        this._updateBattleAuras(snapAfter);
        return;
      }

      // 攻撃技の発動VFX・SE
      const isRanged =
        skill.isUltimate ||
        skill.category === 'breath' ||
        actionName === 'breath' ||
        actionName === 'ultimate';

      if (isRanged) {
        const targetPos = defRig ? defRig.getCenterWorldPosition() : defCenter.clone();
        const missPos = this._computeBreathMissPosition(atkCenter, targetPos, res.attackerSide);
        this._playRigBreathVfx(atkRig, {
          toPos: res.hit ? targetPos : missPos,
          element: skillElement,
          isUltimate: Boolean(skill.isUltimate),
          duration: (skill.isUltimate ? 1.05 : 0.85) / speedScale,
          skipImpactBurst: !res.hit,
          fallbackFromPos: atkCenter,
        });
        this.playSfxSafe(skill.isUltimate ? 'ult_impact' : 'breath', {
          element: skillElement,
          pan: res.attackerSide === 0 ? -0.25 : 0.25,
        });
      } else {
        const slashStyle =
          actionName === 'bite' ? 'bite' : actionName === 'tail' ? 'tail' : 'claw';
        this.vfx.playMeleeSlash({
          targetPos: defCenter,
          element: skillElement,
          style: slashStyle,
        });
        this.playSfxSafe(
          slashStyle === 'bite' ? 'bite' : slashStyle === 'claw' ? 'claw' : 'hit_heavy',
          { pan: res.defenderSide === 0 ? -0.25 : 0.25 },
        );
      }

      // 着弾リアクション適用（ブレスはビーム到達に少し合わせて210ms遅延、近接は即時）
      const applyHitLanding = () => {
        if (sessionId !== this.battleSessionId) return;

        const targetPosNow = defRig ? defRig.getCenterWorldPosition() : defCenter;
        const scr = this._projectWorldToScreen(targetPosNow, res.defenderSide);

        if (!res.hit) {
          this.playSfxSafe('wing');
          if (defRig) defRig.playAction('guard', { duration: 0.65 });
          this.battleHud.spawnDamagePopup({
            x: scr.x,
            y: scr.y,
            text: 'MISS!',
            kind: 'miss',
            subText: 'かわした！',
          });
          this.battleHud.updateFromSnapshot(snapAfter);
          this.battleHud.setTicker(res.message);
          this._updateBattleAuras(snapAfter);
          return;
        }

        // 命中時の衝撃VFX・ヒットストップ・トラウマシェイク
        const powerTier =
          skill.isUltimate || res.isCrit
            ? 'large'
            : res.effectivenessMult >= 1.2 || Number(skill.power || 0) >= 90
              ? 'medium'
              : 'small';

        this.vfx.playImpactBurst({
          targetPos: targetPosNow,
          element: skillElement,
          powerTier,
        });

        if (skill.isUltimate) {
          this.colosseum.triggerHitStop(0.14);
          this.colosseum.addTrauma(0.85);
          this.playSfxSafe('ult_impact', { pan: res.defenderSide === 0 ? -0.3 : 0.3 });
        } else if (res.isCrit || res.effectivenessMult >= 1.2) {
          this.colosseum.triggerHitStop(0.09);
          this.colosseum.addTrauma(0.54);
          this.playSfxSafe(res.isCrit ? 'hit_crit' : 'hit_heavy', {
            pan: res.defenderSide === 0 ? -0.3 : 0.3,
          });
        } else {
          this.colosseum.triggerHitStop(0.055);
          this.colosseum.addTrauma(0.32);
          this.playSfxSafe(res.damage >= 85 ? 'hit_heavy' : 'hit_light', {
            pan: res.defenderSide === 0 ? -0.3 : 0.3,
          });
        }

        // 防御側リアクション（KOスローモーション or 被弾）
        if (res.ko) {
          if (defRig) {
            defRig.setFlash(1.35, 0xffffff);
            defRig.playAction('ko');
          }
          this.colosseum.playCameraCue('ko_slowmo', targetPosNow);
          this.playSfxSafe('ko');
        } else if (defRig) {
          defRig.playAction('hit');
        }

        // ダメージ数字ポップアップ
        const popupKind = res.isCrit
          ? 'crit'
          : res.effectivenessMult >= 1.2
            ? 'effective'
            : res.effectivenessMult > 0 && res.effectivenessMult <= 0.85
              ? 'resist'
              : 'normal';

        const subParts = [];
        if (res.timingMult >= 1.25) subParts.push('PERFECT!!');
        else if (res.timingMult >= 1.1 && !isAi) subParts.push('GREAT!');
        if (res.isCrit) subParts.push('急所ヒット！');
        if (res.effectivenessLabel) subParts.push(res.effectivenessLabel);

        this.battleHud.spawnDamagePopup({
          x: scr.x,
          y: scr.y,
          text: `-${res.damage}`,
          kind: popupKind,
          subText: subParts.join(' '),
        });

        // 状態異常付与・追加回復ポップアップ
        if (res.appliedStatus) {
          const stSide = res.appliedStatus.targetSide;
          const stRig = rigs[stSide];
          const stScr = this._projectWorldToScreen(
            stRig ? stRig.getCenterWorldPosition() : targetPosNow,
            stSide,
          );
          const isHeal = res.appliedStatus.type === 'heal';
          this.battleHud.spawnDamagePopup({
            x: stScr.x,
            y: Math.max(0.14, stScr.y - 0.09),
            text: isHeal && res.healAmount > 0 ? `+${res.healAmount}` : res.appliedStatus.name,
            kind: isHeal ? 'heal' : 'status',
            subText: isHeal ? 'HP回復' : '',
          });
        }

        this.battleHud.updateFromSnapshot(snapAfter);
        this.battleHud.setTicker(res.message);
        this._updateBattleAuras(snapAfter);
      };

      if (isRanged) {
        const delayMs = Math.round(210 / speedScale);
        const timerId = setTimeout(() => {
          this._pendingTimeouts.delete(timerId);
          applyHitLanding();
        }, delayMs);
        this._pendingTimeouts.add(timerId);
      } else {
        applyHitLanding();
      }
    };

    // アニメーション完了を待機（onComplete ＋ 独立フェイルセーフタイマー）
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(guardTimer);
        this._pendingTimeouts.delete(guardTimer);
        resolve();
      };

      const guardTimer = setTimeout(() => {
        if (!impactHandled) triggerImpact();
        finish();
      }, Math.round((actionDuration + 0.45) * 1000));
      this._pendingTimeouts.add(guardTimer);

      if (atkRig) {
        atkRig.playAction(actionName, {
          targetPos: defCenter,
          duration: actionDuration,
          onImpact: triggerImpact,
          onComplete: finish,
        });
      } else {
        triggerImpact();
        finish();
      }
    });

    if (sessionId !== this.battleSessionId || !this.battleEngine) return;

    // 6. KO決着チェック
    if (res.ko || snapAfter.phase === 'ended') {
      await this._handleBattleEnd(sessionId, snapAfter);
      return;
    }

    // 7. 通常カメラへ戻してターン終了・状態異常ティック・次の手番へ
    this.colosseum.playCameraCue('idle_battle');
    if (!(await this._sleepBattle(340, sessionId))) return;
    await this._finishTurnAndAdvance(sessionId);
  }

  async _finishTurnAndAdvance(sessionId) {
    if (sessionId !== this.battleSessionId || !this.battleEngine) return;

    const adv = this.battleEngine.advanceTurn();
    if (sessionId !== this.battleSessionId || !this.battleEngine) return;

    const rigs = [this.stageRigs.p1, this.stageRigs.p2];
    const logs = Array.isArray(adv.statusTickLogs) ? adv.statusTickLogs : [];

    // やけど・どく・リジェネなどのターン終了時状態ティック演出
    if (logs.length > 0) {
      let hadVisibleTick = false;
      for (const entry of logs) {
        if (!entry) continue;
        const targetRig = rigs[entry.side];
        const scr = this._projectWorldToScreen(
          targetRig ? targetRig.getCenterWorldPosition() : null,
          entry.side,
        );

        if (entry.damage > 0) {
          hadVisibleTick = true;
          this.battleHud.setTicker(entry.message);
          this.battleHud.spawnDamagePopup({
            x: scr.x,
            y: scr.y,
            text: `-${entry.damage}`,
            kind: 'status',
            subText: entry.type === 'burn' ? '🔥 やけど' : '☠️ どく',
          });
          if (targetRig) {
            targetRig.setFlash(0.85, entry.type === 'burn' ? 0xff4d2e : 0xa855f7);
          }
          this.playSfxSafe('hit_light');
        } else if (entry.healAmount > 0) {
          hadVisibleTick = true;
          this.battleHud.setTicker(entry.message);
          this.battleHud.spawnDamagePopup({
            x: scr.x,
            y: scr.y,
            text: `+${entry.healAmount}`,
            kind: 'heal',
            subText: '💚 再生',
          });
          this.playSfxSafe('heal');
        }
      }

      this.battleHud.updateFromSnapshot(adv.snapshot);
      if (hadVisibleTick) {
        if (!(await this._sleepBattle(520, sessionId))) return;
      }
    }

    if (adv.ended || adv.snapshot?.phase === 'ended') {
      const loserSide = 1 - (adv.winner === 1 ? 1 : 0);
      const loserRig = rigs[loserSide];
      if (loserRig) {
        loserRig.playAction('ko');
        this.colosseum.playCameraCue('ko_slowmo', loserRig.getCenterWorldPosition());
        this.playSfxSafe('ko');
      }
      await this._handleBattleEnd(sessionId, adv.snapshot);
      return;
    }

    this._isAnimatingTurn = false;
    this._beginBattleTurn(sessionId);
  }

  async _handleBattleEnd(sessionId, snapshot) {
    if (sessionId !== this.battleSessionId) return;

    this._isAnimatingTurn = false;
    this._isAwaitingPlayerInput = false;
    this.battleHud.setCommandsEnabled(false);
    this.battleHud.updateFromSnapshot(snapshot);

    const winnerSide = snapshot.winner === 1 ? 1 : 0;
    const loserSide = 1 - winnerSide;
    const winner = snapshot.fighters[winnerSide];
    const loser = snapshot.fighters[loserSide];
    const cfg = this.activeBattleConfig || {};
    const mode = cfg.mode || 'cpu';

    // KOスローモーションの余韻を見せる
    if (!(await this._sleepBattle(980, sessionId))) return;

    // 勝者クローズアップ＆勝利咆哮
    const rigs = [this.stageRigs.p1, this.stageRigs.p2];
    const winRig = rigs[winnerSide];
    if (winRig) {
      const winCenter = winRig.getCenterWorldPosition();
      this.colosseum.playCameraCue(
        winnerSide === 0 ? 'victory_p1' : 'victory_p2',
        winCenter,
      );
      winRig.setAuraIntensity(1.0);
      winRig.playAction('victory');
      this.vfx.playBuffAura({
        targetPos: winRig.homePos,
        element: winner.element,
        type: 'power',
      });
    }

    const playerWon = mode === 'pvp' || mode === 'spectate' ? true : winnerSide === 0;
    this.playSfxSafe('victory');
    this.playSfxSafe('roar', { pitch: 1.06 });
    this.sound.playBgm('victory');

    // 報酬＆トーナメント進行計算
    let rewardMedals = 0;
    let extraNote = '';
    let showNext = false;
    let nextLabel = 'つぎの試合へ！';

    if (mode === 'tournament') {
      const tourney = TOURNAMENTS.find((t) => t.id === cfg.tournamentId);
      const rounds = Array.isArray(tourney?.rounds) ? tourney.rounds : [];
      const curRoundIdx = Number(cfg.roundIndex ?? 0);

      if (playerWon) {
        rewardMedals = Number(cfg.rewardMedals || 40);
        if (curRoundIdx < rounds.length - 1) {
          showNext = true;
          const nextRound = rounds[curRoundIdx + 1];
          nextLabel = `${nextRound?.label || 'つぎの試合'}へ！`;
          extraNote = `${cfg.roundName || '試合'}突破！つぎは「${nextRound?.label}」だ！`;
        } else {
          const clearBonus = Number(cfg.clearBonusMedals ?? tourney?.clearBonusMedals ?? 0);
          rewardMedals += clearBonus;
          extraNote = `🏆 ${cfg.tournamentName || 'トーナメント'} 完全優勝！！優勝ボーナス +${clearBonus}メダル獲得！`;
        }
      } else {
        rewardMedals = 10;
        extraNote = 'あと一歩！育成でステータスを伸ばしてリベンジしよう！';
      }
    } else if (mode === 'cpu') {
      rewardMedals = playerWon ? Number(cfg.rewardMedals || 40) : 10;
    } else if (mode === 'pvp') {
      rewardMedals = Number(cfg.rewardMedals || 30);
    } else {
      rewardMedals = Number(cfg.rewardMedals || 15);
    }

    // 自動セーブ＆戦績記録
    this.store.recordBattleResult({
      mode,
      won: winnerSide === 0,
      playerDragonId: snapshot.fighters[0]?.dragonId,
      enemyDragonId: snapshot.fighters[1]?.dragonId,
      tournamentId: mode === 'tournament' ? cfg.tournamentId : null,
      roundIndex: mode === 'tournament' ? cfg.roundIndex : null,
      rewardMedals,
      rosterUid: cfg.rosterUid || null,
    });
    this.ui.syncTopbar();

    if (!(await this._sleepBattle(900, sessionId))) return;

    // リザルトモーダル文言組み立て
    let kicker = 'BATTLE RESULT';
    let title = playerWon ? 'しょうり！！' : 'ざんねん…';
    let subtitle = `${winner.name}が${loser.name}との激闘を制した！`;

    if (mode === 'pvp') {
      kicker = '2P BATTLE RESULT';
      title = winnerSide === 0 ? '1P のしょうり！！' : '2P のしょうり！！';
    } else if (mode === 'spectate') {
      kicker = 'AI SPECTATE RESULT';
      title = `${winner.name} の勝利！`;
    } else if (mode === 'tournament') {
      kicker = `${cfg.tournamentName || 'TOURNAMENT'} ${cfg.roundName || ''}`.trim();
      title = playerWon ? (showNext ? 'しょうり！！' : '🏆 ゆうしょう！！') : 'はいぼく…';
    }

    this.battleHud.showResultModal({
      won: playerWon,
      kicker,
      title,
      subtitle,
      rewardMedals,
      summary: `${snapshot.turn}ターンで決着（残りHP ${winner.hp}/${winner.maxHp}）`,
      extraNote,
      showNext,
      nextLabel,
    });
  }

  handleResultNext() {
    const cfg = this.activeBattleConfig;
    if (!cfg || cfg.mode !== 'tournament') {
      this.handleResultHome();
      return;
    }

    const tourney = TOURNAMENTS.find((t) => t.id === cfg.tournamentId);
    const rounds = Array.isArray(tourney?.rounds) ? tourney.rounds : [];
    const nextIdx = Number(cfg.roundIndex ?? 0) + 1;
    const nextRound = rounds[nextIdx];
    if (!tourney || !nextRound) {
      this.navigateTo('tournament');
      return;
    }

    const enemyId = nextRound.enemyDragonId || nextRound.dragonId || 'firedrake';
    const nextEnemy = this.store.createFighterFromSpecies(
      enemyId,
      nextRound.powerScale || 1.0,
      nextRound.customName || null,
    );
    if (nextEnemy) {
      nextEnemy.isBoss = Boolean(nextRound.isBoss || nextRound.isTrueBoss);
    }

    // プレイヤーファイターは全回復状態で次戦へ
    const nextP1 = cfg.rosterUid
      ? this.store.createFighterFromRoster(cfg.rosterUid)
      : this.store.createFighterFromSpecies(cfg.p1Fighter.dragonId, 1.0, cfg.p1Fighter.name);

    this.startBattle({
      ...cfg,
      p1Fighter: nextP1,
      p2Fighter: nextEnemy,
      roundIndex: Number.isInteger(nextRound.roundIndex) ? nextRound.roundIndex : nextIdx,
      roundName: nextRound.label || `第${nextIdx + 1}戦`,
      rewardMedals: Number(nextRound.rewardMedals || 50),
      clearBonusMedals: Number(tourney.clearBonusMedals || 0),
      isBoss: Boolean(nextRound.isBoss || nextRound.isTrueBoss),
      bgm: nextRound.bgm || (nextRound.isTrueBoss ? 'boss' : 'battle'),
      introLine: nextRound.introLine || '',
    });
  }

  handleResultRetry() {
    if (!this.activeBattleConfig) {
      this.navigateTo('home');
      return;
    }
    this.startBattle(this.activeBattleConfig);
  }

  handleResultHome() {
    this._invalidateBattleSession();
    this.navigateTo('home');
  }

  // ==========================================================================
  // メイン 3D アニメーションループ＆ライフサイクル管理
  // ==========================================================================

  _startLoop() {
    this.lastFrameTime = performance.now();

    const tick = (now) => {
      if (this.isDisposed) return;
      this.rafId = requestAnimationFrame(tick);

      const realDt = clamp((now - this.lastFrameTime) * 0.001, 0, 0.05);
      this.lastFrameTime = now;

      const simDt = this.colosseum.update(realDt);
      this.simElapsed += simDt;
      this.frameCount += 1;

      // タイトル画面：2体の対峙ドラゴンが時々交互に咆哮して迫力を演出
      if (this.currentScreen === 'title' && simDt > 0) {
        this._titleRoarCooldown -= simDt;
        if (this._titleRoarCooldown <= 0) {
          this._titleRoarCooldown = 4.6 + Math.random() * 2.2;
          const rig = this._titleRoarNextSide === 0 ? this.stageRigs.p1 : this.stageRigs.p2;
          this._titleRoarNextSide = 1 - this._titleRoarNextSide;
          if (rig) {
            rig.playAction('roar', {
              duration: 1.25,
              onImpact: () => {
                if (this.currentScreen !== 'title') return;
                this.vfx.playBuffAura({
                  targetPos: rig.homePos,
                  element: rig.spec.element,
                  type: 'power',
                });
                this.colosseum.addTrauma(0.14);
              },
            });
          }
        }
      }

      // ステージ上の全3Dドラゴンを更新（ヒットストップ時は simDt === 0 で静止）
      const rigs = this._getAllActiveRigs();
      for (let i = 0; i < rigs.length; i++) {
        rigs[i].update(simDt, this.simElapsed);
      }

      // 3D VFX 更新＆レンダリング
      this.vfx.update(simDt);
      this.colosseum.render();
    };

    this.rafId = requestAnimationFrame(tick);
  }

  _bindLifecycleHooks() {
    this._onBeforeUnload = () => {
      this.dispose();
    };
    window.addEventListener('beforeunload', this._onBeforeUnload);
  }

  getDebugState() {
    return {
      currentScreen: this.currentScreen,
      frameCount: this.frameCount,
      battleSessionId: this.battleSessionId,
      battleAuto: this.battleAuto,
      playtimeMinutes: this._playtimeMinutes,
      audioUnlocked: this.audioUnlocked,
      stageDragons: { ...this.stageDragonIds },
      battleSnapshot: this.battleEngine ? this.battleEngine.getSnapshot() : null,
      medals: this.store.getState().medals,
      rosterCount: this.store.getState().roster.length,
      hasActiveTraining: Boolean(this.store.getState().activeTraining),
      offline: this.offline ? this.offline.getStatus() : null,
    };
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this._playtimeIntervalId) {
      clearInterval(this._playtimeIntervalId);
      this._playtimeIntervalId = null;
    }
    if (this._reloadTimerId) {
      clearTimeout(this._reloadTimerId);
      this._reloadTimerId = null;
    }

    this._invalidateBattleSession();
    this._clearTrainingTimers();
    this._clearAllStageRigs();

    if (this._unbindAudioUnlock) this._unbindAudioUnlock();
    if (this._unbindDexControls) this._unbindDexControls();
    if (this._onVisibilityChange) {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
    if (this._onBeforeUnload) {
      window.removeEventListener('beforeunload', this._onBeforeUnload);
    }

    try {
      this.sound.stopBgm();
    } catch {
      // 無視
    }
    try {
      this.vfx.dispose();
    } catch {
      // 無視
    }
    try {
      this.colosseum.dispose();
    } catch {
      // 無視
    }
    try {
      this.offline?.dispose?.();
    } catch {
      // 無視
    }
  }
}

// ============================================================================
// ブートストラップ＆デバッグハンドル公開 (window.__DRAGON_GAME__)
// ============================================================================

function boot() {
  try {
    const app = new DragonColosseumApp();
    window.__DRAGON_GAME__ = {
      app,
      store: app.store,
      sound: app.sound,
      offline: app.offline,
      colosseum: app.colosseum,
      vfx: app.vfx,
      ui: app.ui,
      battleHud: app.battleHud,
      get battleEngine() {
        return app.battleEngine;
      },
      get currentScreen() {
        return app.currentScreen;
      },
      get activeRigs() {
        return app._getAllActiveRigs();
      },
      get battleSessionId() {
        return app.battleSessionId;
      },
      navigateTo: (screenId, payload) => app.navigateTo(screenId, payload),
      startBattle: (config) => app.startBattle(config),
      playDexMotion: (actionName) => app.playDexMotion(actionName),
      getDebugState: () => app.getDebugState(),
    };
  } catch (err) {
    console.error('[DragonColosseum] 起動エラー:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
