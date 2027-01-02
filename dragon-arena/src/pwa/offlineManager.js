// オフライン再生・キャッシュ管理・最新版アップデート制御（外部依存なし）

export const APP_VERSION = '1.1.0';
export const CACHE_PREFIX = 'dragon-saikyo-3d-';
export const VERSION_STORAGE_KEY = 'dragon_saikyo_3d_app_version';

export const DEFAULT_ASSETS = Object.freeze([
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/main.css',
  './assets/app-icon.png',
  './assets/app-icon-192.png',
  './assets/title-emblem.png',
  './vendor/three/three.module.min.js',
  './src/main.js',
  './src/pwa/offlineManager.js',
  './src/state/gameStore.js',
  './src/data/dragons.js',
  './src/data/skills.js',
  './src/engine/battleEngine.js',
  './src/three/colosseumScene.js',
  './src/three/dragonRig.js',
  './src/three/vfxSystem.js',
  './src/audio/soundEngine.js',
  './src/ui/uiScreens.js',
  './src/ui/battleHud.js',
]);

const SW_SCRIPT_PATH = './sw.js';
const SW_SCOPE = './';
const VERSION_MANIFEST_PATH = './version.json';
const SW_MESSAGE_TIMEOUT_MS = 20000;
const SW_ACTIVATION_WAIT_MS = 5000;
const FETCH_TIMEOUT_MS = 10000;
const CACHE_CONCURRENCY = 4;

const OFFLINE_UPDATE_ERROR_MESSAGE =
  'ネットにつながっていないため更新できません。いまのまま遊べます！';

const NUMERIC_VERSION_RE = /^[vV]?(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?$/;

function isHttpEnvironment() {
  if (typeof window === 'undefined' || !window.location) {
    return false;
  }
  const protocol = window.location.protocol;
  return protocol === 'http:' || protocol === 'https:';
}

function isServiceWorkerSupported() {
  return (
    isHttpEnvironment() &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  );
}

function isCacheStorageSupported() {
  return (
    isHttpEnvironment() &&
    typeof globalThis !== 'undefined' &&
    'caches' in globalThis &&
    typeof globalThis.caches?.open === 'function'
  );
}

function getOnlineState() {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true;
  }
  return navigator.onLine;
}

function readStoredVersion() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(VERSION_STORAGE_KEY);
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  } catch {
    // ストレージ利用不可環境では既定バージョンを使う
  }
  return null;
}

function writeStoredVersion(version) {
  if (typeof version !== 'string' || version.trim().length === 0) {
    return;
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(VERSION_STORAGE_KEY, version.trim());
  } catch {
    // ストレージ書き込み不可環境でも処理は継続する
  }
}

function getAppScopeUrl() {
  if (!isHttpEnvironment() || !window.location?.href) {
    return null;
  }
  try {
    const scopeUrl = new URL(SW_SCOPE, window.location.href);
    if (scopeUrl.protocol !== 'http:' && scopeUrl.protocol !== 'https:') {
      return null;
    }
    return scopeUrl.href;
  } catch {
    return null;
  }
}

function isUrlWithinAppScope(urlHref, appScope) {
  if (
    typeof urlHref !== 'string' ||
    !urlHref ||
    typeof appScope !== 'string' ||
    !appScope
  ) {
    return false;
  }
  try {
    const targetUrl = new URL(urlHref);
    const scopeUrl = new URL(appScope);
    if (targetUrl.origin !== scopeUrl.origin) {
      return false;
    }
    return targetUrl.href.startsWith(scopeUrl.href);
  } catch {
    return false;
  }
}

function resolveScopedAssetUrl(relPath, appScope = getAppScopeUrl()) {
  if (
    typeof relPath !== 'string' ||
    relPath.trim().length === 0 ||
    typeof appScope !== 'string' ||
    !appScope
  ) {
    return null;
  }
  try {
    const resolved = new URL(relPath.trim(), appScope);
    if (!isUrlWithinAppScope(resolved.href, appScope)) {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

function isValidScopedResponse(response, appScope) {
  if (!response || !response.ok) {
    return false;
  }
  if (
    response.type === 'opaque' ||
    response.type === 'opaqueredirect' ||
    response.type === 'error'
  ) {
    return false;
  }
  if (typeof response.url === 'string' && response.url.length > 0) {
    if (!isUrlWithinAppScope(response.url, appScope)) {
      return false;
    }
  }
  return true;
}

function normalizeAssetList(list, appScope = getAppScopeUrl(), { fallbackToDefault = true } = {}) {
  if (!Array.isArray(list)) {
    return fallbackToDefault ? [...DEFAULT_ASSETS] : [];
  }
  const seen = new Set();
  const normalized = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    if (appScope && !resolveScopedAssetUrl(trimmed, appScope)) {
      continue;
    }
    seen.add(trimmed);
    normalized.push(trimmed);
  }
  if (normalized.length > 0) {
    return normalized;
  }
  return fallbackToDefault ? [...DEFAULT_ASSETS] : [];
}

function extractVersionFromCacheName(cacheName) {
  if (typeof cacheName !== 'string') {
    return null;
  }
  const prefix = `${CACHE_PREFIX}v`;
  if (!cacheName.startsWith(prefix)) {
    return null;
  }
  const version = cacheName.slice(prefix.length).trim();
  return version.length > 0 ? version : null;
}

function parseNumericVersion(version) {
  if (typeof version !== 'string') {
    return null;
  }
  const match = NUMERIC_VERSION_RE.exec(version.trim());
  if (!match) {
    return null;
  }
  const nums = match[1].split('.').map((part) => Number.parseInt(part, 10));
  const prerelease = match[2] ? match[2].split('.') : null;
  return { nums, prerelease };
}

function compareVersions(a, b) {
  if (a === b) return 0;
  const pa = parseNumericVersion(a);
  const pb = parseNumericVersion(b);
  if (!pa || !pb) {
    return null;
  }
  const maxLen = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < maxLen; i += 1) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) {
      return na > nb ? 1 : -1;
    }
  }
  if (!pa.prerelease && !pb.prerelease) return 0;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;

  const preLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < preLen; i += 1) {
    const sa = pa.prerelease[i];
    const sb = pb.prerelease[i];
    if (sa === undefined) return -1;
    if (sb === undefined) return 1;
    if (sa === sb) continue;
    const isNumA = /^\d+$/.test(sa);
    const isNumB = /^\d+$/.test(sb);
    if (isNumA && isNumB) {
      const diff = Number.parseInt(sa, 10) - Number.parseInt(sb, 10);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (isNumA !== isNumB) {
      return isNumA ? -1 : 1;
    } else {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

function isPreferredVersion(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;
  if (candidate === current) return false;

  const cmp = compareVersions(candidate, current);
  if (cmp !== null) {
    return cmp > 0;
  }

  // 数値比較できない版同士では既定の APP_VERSION より更新済み版を優先
  if (current === APP_VERSION && candidate !== APP_VERSION) {
    return true;
  }
  return false;
}

function resolveEffectiveVersion({
  storedVersion = null,
  currentVersion = null,
  swVersion = null,
  swCacheName = null,
  cacheVersions = [],
} = {}) {
  const orderedCandidates = [];
  const pushUnique = (value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || orderedCandidates.includes(trimmed)) return;
    orderedCandidates.push(trimmed);
  };

  pushUnique(storedVersion);
  if (Array.isArray(cacheVersions)) {
    for (const v of cacheVersions) {
      pushUnique(v);
    }
  }
  pushUnique(extractVersionFromCacheName(swCacheName));
  pushUnique(swVersion);
  pushUnique(currentVersion);

  if (orderedCandidates.length === 0) {
    return APP_VERSION;
  }

  let best = orderedCandidates[0];
  for (let i = 1; i < orderedCandidates.length; i += 1) {
    const candidate = orderedCandidates[i];
    if (isPreferredVersion(candidate, best)) {
      best = candidate;
    }
  }
  return best;
}

function buildCacheName(version) {
  const safeVersion =
    typeof version === 'string' && version.trim().length > 0
      ? version.trim()
      : APP_VERSION;
  return `${CACHE_PREFIX}v${safeVersion}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  if (typeof fetch !== 'function') {
    throw new Error('fetch is not available');
  }
  const hasAbortController = typeof AbortController === 'function';
  const controller = hasAbortController ? new AbortController() : null;
  let timerId = null;

  if (controller && timeoutMs > 0) {
    timerId = setTimeout(() => controller.abort(), timeoutMs);
  }

  try {
    return await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

function extractCountNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

export class OfflineManager {
  constructor({ onStatusChange } = {}) {
    this._onStatusChange =
      typeof onStatusChange === 'function' ? onStatusChange : null;
    this._registration = null;
    this._initialized = false;
    this._disposed = false;
    this._listenersAttached = false;
    this._assets = [...DEFAULT_ASSETS];
    this._currentVersion = readStoredVersion() || APP_VERSION;

    const supported = isServiceWorkerSupported();
    const online = getOnlineState();

    this._status = {
      supported,
      swRegistered: false,
      online,
      version: this._currentVersion,
      cachedCount: 0,
      totalCount: this._assets.length,
      ready: false,
      busy: false,
      message: supported
        ? online
          ? '「そとで あそぶ じゅんび」でオフライン対応できます'
          : 'ネットにつながっていません（いまあるデータで遊べます）'
        : 'このひらきかたではオフライン保存は不要です。このまま遊べます！',
    };

    this._handleOnline = this._onOnlineEvent.bind(this);
    this._handleOffline = this._onOfflineEvent.bind(this);
    this._handleControllerChange = this._onControllerChangeEvent.bind(this);
  }

  async init() {
    if (this._disposed) {
      return this.getStatus();
    }

    this._attachListeners();

    const supported = isServiceWorkerSupported();
    this._patchStatus({
      supported,
      online: getOnlineState(),
      version: this._currentVersion,
    });

    if (!supported) {
      this._initialized = true;
      this._patchStatus({
        swRegistered: false,
        ready: false,
        message: 'このひらきかたではオフライン保存は不要です。このまま遊べます！',
      });
      return this.getStatus();
    }

    if (!this._initialized) {
      this._initialized = true;
      try {
        const registration = await navigator.serviceWorker.register(
          SW_SCRIPT_PATH,
          { scope: SW_SCOPE }
        );
        if (this._disposed) {
          return this.getStatus();
        }
        if (this._isOwnRegistration(registration)) {
          this._registration = registration;
          this._patchStatus({ swRegistered: true });
        } else {
          this._registration = null;
          this._patchStatus({ swRegistered: false });
        }
      } catch {
        if (this._disposed) {
          return this.getStatus();
        }
        this._registration = null;
        this._patchStatus({ swRegistered: false });
      }
    }

    return await this.refreshStatus();
  }

  getStatus() {
    return {
      supported: this._status.supported,
      swRegistered: this._status.swRegistered,
      online: this._status.online,
      version: this._status.version,
      cachedCount: this._status.cachedCount,
      totalCount: this._status.totalCount,
      ready: this._status.ready,
      busy: this._status.busy,
      message: this._status.message,
    };
  }

  async refreshStatus() {
    if (this._disposed) {
      return this.getStatus();
    }

    const supported = isServiceWorkerSupported();
    const online = getOnlineState();
    const totalFallback = this._assets.length;

    if (!supported && !isCacheStorageSupported()) {
      this._patchStatus({
        supported: false,
        swRegistered: false,
        online,
        version: this._currentVersion,
        cachedCount: 0,
        totalCount: totalFallback,
        ready: false,
      });
      return this.getStatus();
    }

    const storedVersion = readStoredVersion();
    const cacheVersions = await this._listOwnCacheVersions();
    const baseVersion = resolveEffectiveVersion({
      storedVersion,
      currentVersion: this._currentVersion,
      cacheVersions,
    });
    this._currentVersion = baseVersion;

    let cachedCount = null;
    let totalCount = null;
    let ready = null;
    let swVersion = null;
    let swCacheName = null;

    const swTarget = await this._getOwnActiveServiceWorker();
    if (swTarget) {
      const swRes = await this._sendMessageToSW(
        swTarget,
        {
          type: 'GET_CACHE_STATUS',
          assets: this._assets,
          version: this._currentVersion,
          cacheName: buildCacheName(this._currentVersion),
          cachePrefix: CACHE_PREFIX,
        },
        5000
      );

      if (swRes && swRes.ok !== false) {
        const swCached = extractCountNumber(
          swRes.cachedCount ?? swRes.cached ?? swRes.count
        );
        const swTotal = extractCountNumber(swRes.totalCount ?? swRes.total);
        if (swCached !== null && swTotal !== null && swTotal > 0) {
          cachedCount = Math.min(swCached, swTotal);
          totalCount = swTotal;
          ready =
            typeof swRes.ready === 'boolean'
              ? swRes.ready
              : cachedCount >= totalCount;
        }
        if (typeof swRes.version === 'string' && swRes.version.trim()) {
          swVersion = swRes.version.trim();
        }
        if (typeof swRes.cacheName === 'string' && swRes.cacheName.trim()) {
          swCacheName = swRes.cacheName.trim();
        }
      }
    }

    if (cachedCount === null || totalCount === null) {
      const direct = await this._inspectCacheStorageDirect(this._assets);
      cachedCount = direct.cachedCount;
      totalCount = direct.totalCount;
      ready = direct.ready;
    }

    const version = resolveEffectiveVersion({
      storedVersion,
      currentVersion: this._currentVersion,
      swVersion,
      swCacheName,
      cacheVersions,
    });
    this._currentVersion = version;

    // 更新済み版を検出した場合や保存済み版より新しい場合は永続化する（既定版への巻き戻しはしない）
    if (
      version !== APP_VERSION ||
      (storedVersion && isPreferredVersion(version, storedVersion))
    ) {
      if (storedVersion !== version) {
        writeStoredVersion(version);
      }
    }

    const swRegistered = this._isOwnRegistration(this._registration);

    const nextMessage = this._status.busy
      ? this._status.message
      : this._buildIdleMessage({ online, ready, cachedCount, totalCount });

    this._patchStatus({
      supported,
      swRegistered,
      online,
      version,
      cachedCount,
      totalCount,
      ready: Boolean(ready),
      message: nextMessage,
    });

    return this.getStatus();
  }

  async prepareOffline() {
    if (this._disposed) {
      return {
        ok: false,
        ready: false,
        version: this._currentVersion,
        cachedCount: this._status.cachedCount,
        totalCount: this._status.totalCount,
        message: 'オフライン管理が終了しています。',
      };
    }

    if (!isServiceWorkerSupported() && !isCacheStorageSupported()) {
      const msg =
        'このひらきかたではオフライン保存はつかえません。このまま遊べます！';
      this._patchStatus({ message: msg });
      return {
        ok: false,
        supported: false,
        ready: false,
        version: this._currentVersion,
        cachedCount: 0,
        totalCount: this._assets.length,
        message: msg,
      };
    }

    if (this._status.busy) {
      return {
        ok: false,
        busy: true,
        ready: this._status.ready,
        version: this._currentVersion,
        cachedCount: this._status.cachedCount,
        totalCount: this._status.totalCount,
        message: 'いま じゅんび中です。すこし まってね！',
      };
    }

    this._patchStatus({
      busy: true,
      online: getOnlineState(),
      message: 'そとで あそぶ じゅんびをしています…',
    });

    try {
      const storedVersion = readStoredVersion();
      let targetVersion = this._currentVersion;
      let targetAssets = [...this._assets];

      const remote = await this._fetchRemoteVersionManifest();
      if (remote.ok) {
        if (remote.assets.length > 0) {
          this._assets = remote.assets;
          targetAssets = remote.assets;
        }
        if (!storedVersion && remote.version) {
          targetVersion = remote.version;
        }
      }

      const targetCacheName = buildCacheName(targetVersion);
      let swSucceeded = false;
      let failedAssets = [];

      const swTarget = await this._getOwnActiveServiceWorker();
      if (swTarget) {
        const swRes = await this._sendMessageToSW(swTarget, {
          type: 'PRECACHE_ALL',
          assets: targetAssets,
          version: targetVersion,
          cacheName: targetCacheName,
          cachePrefix: CACHE_PREFIX,
        });

        if (swRes && swRes.ok !== false) {
          const swCached = extractCountNumber(
            swRes.cachedCount ?? swRes.cached ?? swRes.count
          );
          const swTotal = extractCountNumber(swRes.totalCount ?? swRes.total);
          if (swCached !== null && swTotal !== null && swCached >= swTotal && swTotal > 0) {
            swSucceeded = true;
          } else if (swRes.ready === true) {
            swSucceeded = true;
          }
        }
      }

      if (!swSucceeded && isCacheStorageSupported()) {
        const directRes = await this._cacheAssetsDirect(
          targetAssets,
          targetCacheName,
          { forceReload: false, pruneOld: false }
        );
        failedAssets = directRes.failedAssets;
      }

      if (!storedVersion) {
        this._currentVersion = targetVersion;
        writeStoredVersion(targetVersion);
      }

      const latest = await this._measureCacheStatus(targetAssets);
      const isComplete = latest.ready;
      const online = getOnlineState();

      const message = isComplete
        ? 'そとで あそぶ じゅんびが できました！オフラインでも遊べます！'
        : !online
          ? 'ネットにつながっていないため、すべてのデータを保存できませんでした。'
          : `一部のデータを保存できませんでした（${latest.cachedCount}/${latest.totalCount}）。もう一度ためしてね！`;

      this._patchStatus({
        busy: false,
        online,
        version: this._currentVersion,
        cachedCount: latest.cachedCount,
        totalCount: latest.totalCount,
        ready: isComplete,
        message,
      });

      return {
        ok: isComplete,
        ready: isComplete,
        offline: !online && !isComplete,
        version: this._currentVersion,
        cachedCount: latest.cachedCount,
        totalCount: latest.totalCount,
        failedAssets,
        message,
      };
    } catch {
      const online = getOnlineState();
      const message = !online
        ? 'ネットにつながっていないため、じゅんびできませんでした。'
        : 'オフラインじゅんび中にエラーが起きました。もう一度ためしてね！';

      this._patchStatus({
        busy: false,
        online,
        message,
      });

      return {
        ok: false,
        ready: this._status.ready,
        offline: !online,
        version: this._currentVersion,
        cachedCount: this._status.cachedCount,
        totalCount: this._status.totalCount,
        message,
      };
    }
  }

  async checkAndUpdate({ force = false } = {}) {
    const currentVersion = readStoredVersion() || this._currentVersion || APP_VERSION;
    this._currentVersion = currentVersion;

    if (this._disposed) {
      return {
        ok: false,
        updated: false,
        shouldReload: false,
        version: currentVersion,
        message: 'オフライン管理が終了しています。',
      };
    }

    if (this._status.busy) {
      return {
        ok: false,
        updated: false,
        shouldReload: false,
        busy: true,
        version: currentVersion,
        message: 'いま しょり中です。すこし まってね！',
      };
    }

    this._patchStatus({
      busy: true,
      online: getOnlineState(),
      message: 'さいしんばんを かくにんしています…',
    });

    try {
      const remote = await this._fetchRemoteVersionManifest();
      if (!remote.ok || !remote.version) {
        this._patchStatus({
          busy: false,
          online: getOnlineState(),
          version: currentVersion,
          message: OFFLINE_UPDATE_ERROR_MESSAGE,
        });
        return {
          ok: false,
          updated: false,
          offline: true,
          version: currentVersion,
          message: OFFLINE_UPDATE_ERROR_MESSAGE,
        };
      }

      const remoteVersion = remote.version;
      if (remote.assets.length > 0) {
        this._assets = remote.assets;
      }

      const currentCache = await this._measureCacheStatus(this._assets);
      const cacheIncomplete = !currentCache.ready;
      const needsUpdate =
        Boolean(force) || remoteVersion !== currentVersion || cacheIncomplete;

      if (!needsUpdate) {
        if (!readStoredVersion()) {
          writeStoredVersion(remoteVersion);
        }
        const alreadyLatestMessage = `すでに さいしんばん（v${remoteVersion}）です！`;
        this._patchStatus({
          busy: false,
          online: getOnlineState(),
          version: remoteVersion,
          cachedCount: currentCache.cachedCount,
          totalCount: currentCache.totalCount,
          ready: true,
          message: alreadyLatestMessage,
        });
        return {
          ok: true,
          updated: false,
          shouldReload: false,
          version: remoteVersion,
          message: alreadyLatestMessage,
        };
      }

      this._patchStatus({
        message: `さいしんばん（v${remoteVersion}）を とりこんでいます…`,
      });

      if (
        this._isOwnRegistration(this._registration) &&
        typeof this._registration.update === 'function'
      ) {
        try {
          await this._registration.update();
          if (
            this._registration.waiting &&
            this._isOwnServiceWorker(this._registration.waiting)
          ) {
            this._registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        } catch {
          // SW更新チェックが失敗してもキャッシュ再構築は継続する
        }
      }

      const nextCacheName = buildCacheName(remoteVersion);
      let refreshedBySW = false;

      const swTarget = await this._getOwnActiveServiceWorker();
      if (swTarget) {
        const swRes = await this._sendMessageToSW(swTarget, {
          type: 'REFRESH_CACHE',
          assets: this._assets,
          version: remoteVersion,
          cacheName: nextCacheName,
          cachePrefix: CACHE_PREFIX,
        });

        if (swRes && swRes.ok !== false) {
          const swCached = extractCountNumber(
            swRes.cachedCount ?? swRes.cached ?? swRes.count
          );
          const swTotal = extractCountNumber(swRes.totalCount ?? swRes.total);
          if (
            swRes.ready === true ||
            (swCached !== null && swTotal !== null && swTotal > 0 && swCached >= swTotal)
          ) {
            refreshedBySW = true;
          }
        }
      }

      if (!refreshedBySW && isCacheStorageSupported()) {
        const directRes = await this._cacheAssetsDirect(
          this._assets,
          nextCacheName,
          { forceReload: true, pruneOld: true }
        );
        if (directRes.cachedCount === 0 && !getOnlineState()) {
          this._patchStatus({
            busy: false,
            online: false,
            message: OFFLINE_UPDATE_ERROR_MESSAGE,
          });
          return {
            ok: false,
            updated: false,
            offline: true,
            version: currentVersion,
            message: OFFLINE_UPDATE_ERROR_MESSAGE,
          };
        }
      }

      const oldVersion = currentVersion;
      this._currentVersion = remoteVersion;
      writeStoredVersion(remoteVersion);

      const finalCache = await this._measureCacheStatus(this._assets);
      const updatedMessage =
        oldVersion !== remoteVersion
          ? `さいしんばん（v${remoteVersion}）に 更新しました！さいきどうします。`
          : `さいしんデータ（v${remoteVersion}）に 更新しました！さいきどうします。`;

      this._patchStatus({
        busy: false,
        online: getOnlineState(),
        version: remoteVersion,
        cachedCount: finalCache.cachedCount,
        totalCount: finalCache.totalCount,
        ready: finalCache.ready,
        message: updatedMessage,
      });

      return {
        ok: true,
        updated: true,
        shouldReload: true,
        oldVersion,
        newVersion: remoteVersion,
        message: updatedMessage,
      };
    } catch {
      this._patchStatus({
        busy: false,
        online: getOnlineState(),
        version: currentVersion,
        message: OFFLINE_UPDATE_ERROR_MESSAGE,
      });
      return {
        ok: false,
        updated: false,
        offline: true,
        version: currentVersion,
        message: OFFLINE_UPDATE_ERROR_MESSAGE,
      };
    }
  }

  dispose() {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._detachListeners();
    this._onStatusChange = null;
  }

  _attachListeners() {
    if (this._listenersAttached || typeof window === 'undefined') {
      return;
    }
    this._listenersAttached = true;
    window.addEventListener('online', this._handleOnline);
    window.addEventListener('offline', this._handleOffline);
    if (
      typeof navigator !== 'undefined' &&
      navigator.serviceWorker &&
      typeof navigator.serviceWorker.addEventListener === 'function'
    ) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        this._handleControllerChange
      );
    }
  }

  _detachListeners() {
    if (!this._listenersAttached || typeof window === 'undefined') {
      return;
    }
    this._listenersAttached = false;
    window.removeEventListener('online', this._handleOnline);
    window.removeEventListener('offline', this._handleOffline);
    if (
      typeof navigator !== 'undefined' &&
      navigator.serviceWorker &&
      typeof navigator.serviceWorker.removeEventListener === 'function'
    ) {
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        this._handleControllerChange
      );
    }
  }

  _onOnlineEvent() {
    if (this._disposed) return;
    const message = this._status.busy
      ? this._status.message
      : this._buildIdleMessage({
          online: true,
          ready: this._status.ready,
          cachedCount: this._status.cachedCount,
          totalCount: this._status.totalCount,
        });
    this._patchStatus({ online: true, message });
  }

  _onOfflineEvent() {
    if (this._disposed) return;
    const message = this._status.busy
      ? this._status.message
      : this._buildIdleMessage({
          online: false,
          ready: this._status.ready,
          cachedCount: this._status.cachedCount,
          totalCount: this._status.totalCount,
        });
    this._patchStatus({ online: false, message });
  }

  _onControllerChangeEvent() {
    if (this._disposed) return;
    const swRegistered = this._isOwnRegistration(this._registration);
    this._patchStatus({ swRegistered });
    this.refreshStatus().catch(() => {});
  }

  _patchStatus(partial) {
    this._status = {
      ...this._status,
      ...partial,
    };
    if (this._onStatusChange && !this._disposed) {
      try {
        this._onStatusChange(this.getStatus());
      } catch {
        // 呼び出し側コールバックの例外で管理処理を止めない
      }
    }
  }

  _buildIdleMessage({ online, ready, cachedCount, totalCount }) {
    if (!this._status.supported && !isCacheStorageSupported()) {
      return 'このひらきかたではオフライン保存は不要です。このまま遊べます！';
    }
    if (ready) {
      return online
        ? 'オフラインでも あそべる じゅんび OK！'
        : 'オフラインモードで あそべます！';
    }
    if (!online) {
      return 'ネットにつながっていません（いまあるデータで遊べます）';
    }
    if (cachedCount > 0 && totalCount > 0) {
      return `オフラインじゅんび中（${cachedCount}/${totalCount}）`;
    }
    return '「そとで あそぶ じゅんび」でオフライン対応できます';
  }

  _getAppScopeUrl() {
    return getAppScopeUrl();
  }

  _isOwnServiceWorker(worker, appScope = this._getAppScopeUrl()) {
    if (!worker || typeof worker.scriptURL !== 'string' || !appScope) {
      return false;
    }
    try {
      const scopeUrl = new URL(appScope);
      const expectedSwUrl = new URL(SW_SCRIPT_PATH, scopeUrl);
      const workerUrl = new URL(worker.scriptURL);
      if (workerUrl.origin !== scopeUrl.origin) {
        return false;
      }
      if (!workerUrl.href.startsWith(scopeUrl.href)) {
        return false;
      }
      return workerUrl.pathname === expectedSwUrl.pathname;
    } catch {
      return false;
    }
  }

  _isOwnRegistration(registration, appScope = this._getAppScopeUrl()) {
    if (!registration || typeof registration.scope !== 'string' || !appScope) {
      return false;
    }
    if (!isUrlWithinAppScope(registration.scope, appScope)) {
      return false;
    }
    const workers = [
      registration.active,
      registration.waiting,
      registration.installing,
    ].filter(Boolean);
    for (const worker of workers) {
      if (!this._isOwnServiceWorker(worker, appScope)) {
        return false;
      }
    }
    return true;
  }

  _waitForWorkerActivation(
    registration,
    worker,
    timeoutMs = SW_ACTIVATION_WAIT_MS
  ) {
    const appScope = this._getAppScopeUrl();
    if (!worker || !this._isOwnServiceWorker(worker, appScope)) {
      return Promise.resolve(null);
    }
    if (worker.state === 'activated') {
      const active = registration?.active;
      if (active && this._isOwnServiceWorker(active, appScope)) {
        return Promise.resolve(active);
      }
      return Promise.resolve(worker);
    }
    if (worker.state === 'redundant') {
      const active = registration?.active;
      if (
        active &&
        active.state !== 'redundant' &&
        this._isOwnServiceWorker(active, appScope)
      ) {
        return Promise.resolve(active);
      }
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        if (typeof worker.removeEventListener === 'function') {
          worker.removeEventListener('statechange', onStateChange);
        }
      };
      const finish = (result) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const pickActiveIfOwn = () => {
        const active = registration?.active;
        if (
          active &&
          active.state !== 'redundant' &&
          this._isOwnServiceWorker(active, appScope)
        ) {
          return active;
        }
        return null;
      };
      const onStateChange = () => {
        if (this._disposed) {
          finish(null);
          return;
        }
        if (worker.state === 'activated') {
          finish(
            pickActiveIfOwn() ||
              (this._isOwnServiceWorker(worker, appScope) ? worker : null)
          );
        } else if (worker.state === 'redundant') {
          finish(pickActiveIfOwn());
        }
      };
      const timer = setTimeout(() => {
        finish(pickActiveIfOwn());
      }, timeoutMs);

      if (typeof worker.addEventListener === 'function') {
        worker.addEventListener('statechange', onStateChange);
      } else {
        finish(pickActiveIfOwn());
      }
    });
  }

  async _getOwnActiveServiceWorker(timeoutMs = SW_ACTIVATION_WAIT_MS) {
    if (!isServiceWorkerSupported() || this._disposed) {
      return null;
    }
    const appScope = this._getAppScopeUrl();
    const reg = this._registration;
    if (!appScope || !this._isOwnRegistration(reg, appScope)) {
      return null;
    }

    if (
      reg.active &&
      reg.active.state !== 'redundant' &&
      this._isOwnServiceWorker(reg.active, appScope)
    ) {
      return reg.active;
    }

    const pendingWorker =
      (reg.waiting && this._isOwnServiceWorker(reg.waiting, appScope)
        ? reg.waiting
        : null) ||
      (reg.installing && this._isOwnServiceWorker(reg.installing, appScope)
        ? reg.installing
        : null);

    if (!pendingWorker) {
      return null;
    }

    return await this._waitForWorkerActivation(reg, pendingWorker, timeoutMs);
  }

  async _listOwnCacheVersions() {
    if (!isCacheStorageSupported()) {
      return [];
    }
    try {
      const keys = await globalThis.caches.keys();
      const versions = [];
      for (const key of keys) {
        const version = extractVersionFromCacheName(key);
        if (version && !versions.includes(version)) {
          versions.push(version);
        }
      }
      return versions;
    } catch {
      return [];
    }
  }

  _sendMessageToSW(worker, payload, timeoutMs = SW_MESSAGE_TIMEOUT_MS) {
    const appScope = this._getAppScopeUrl();
    if (
      !worker ||
      !this._isOwnServiceWorker(worker, appScope) ||
      typeof worker.postMessage !== 'function' ||
      typeof MessageChannel !== 'function'
    ) {
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      let settled = false;
      const channel = new MessageChannel();

      const finish = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        channel.port1.onmessage = null;
        try {
          channel.port1.close();
        } catch {
          // ignore
        }
        resolve(value);
      };

      const timer = setTimeout(() => finish(null), timeoutMs);

      channel.port1.onmessage = (event) => {
        finish(event?.data ?? null);
      };

      try {
        worker.postMessage(payload, [channel.port2]);
      } catch {
        finish(null);
      }
    });
  }

  async _fetchRemoteVersionManifest() {
    try {
      const appScope = this._getAppScopeUrl();
      if (!appScope) {
        return { ok: false, version: null, assets: [] };
      }
      const baseManifestUrl = resolveScopedAssetUrl(
        VERSION_MANIFEST_PATH,
        appScope
      );
      if (!baseManifestUrl) {
        return { ok: false, version: null, assets: [] };
      }
      const manifestUrl = new URL(baseManifestUrl);
      manifestUrl.searchParams.set('t', String(Date.now()));
      if (!isUrlWithinAppScope(manifestUrl.href, appScope)) {
        return { ok: false, version: null, assets: [] };
      }

      const response = await fetchWithTimeout(manifestUrl.href, {
        cache: 'no-store',
      });
      if (!isValidScopedResponse(response, appScope)) {
        return { ok: false, version: null, assets: [] };
      }
      const data = await response.json();
      const version =
        typeof data?.version === 'string' && data.version.trim().length > 0
          ? data.version.trim()
          : null;
      const assets =
        Array.isArray(data?.assets) && data.assets.length > 0
          ? normalizeAssetList(data.assets, appScope, {
              fallbackToDefault: false,
            })
          : [];
      return {
        ok: Boolean(version),
        version,
        assets,
        raw: data,
      };
    } catch {
      return { ok: false, version: null, assets: [] };
    }
  }

  async _measureCacheStatus(assets) {
    const swTarget = await this._getOwnActiveServiceWorker();
    if (swTarget) {
      const swRes = await this._sendMessageToSW(
        swTarget,
        {
          type: 'GET_CACHE_STATUS',
          assets,
          version: this._currentVersion,
          cacheName: buildCacheName(this._currentVersion),
          cachePrefix: CACHE_PREFIX,
        },
        5000
      );
      if (swRes && swRes.ok !== false) {
        const swCached = extractCountNumber(
          swRes.cachedCount ?? swRes.cached ?? swRes.count
        );
        const swTotal = extractCountNumber(swRes.totalCount ?? swRes.total);
        if (swCached !== null && swTotal !== null && swTotal > 0) {
          const clamped = Math.min(swCached, swTotal);
          return {
            cachedCount: clamped,
            totalCount: swTotal,
            ready:
              typeof swRes.ready === 'boolean'
                ? swRes.ready
                : clamped >= swTotal,
          };
        }
      }
    }
    return await this._inspectCacheStorageDirect(assets);
  }

  async _inspectCacheStorageDirect(assets) {
    const appScope = this._getAppScopeUrl();
    const list = normalizeAssetList(assets, null, { fallbackToDefault: true });
    const totalCount = list.length;

    if (!isCacheStorageSupported() || !appScope) {
      return { cachedCount: 0, totalCount, ready: false };
    }

    try {
      const keys = await globalThis.caches.keys();
      const targetKeys = keys.filter((key) => key.startsWith(CACHE_PREFIX));
      if (targetKeys.length === 0) {
        return { cachedCount: 0, totalCount, ready: false };
      }

      const openCaches = await Promise.all(
        targetKeys.map((key) => globalThis.caches.open(key))
      );

      let cachedCount = 0;
      await Promise.all(
        list.map(async (asset) => {
          const resolved = resolveScopedAssetUrl(asset, appScope);
          if (!resolved) {
            return;
          }
          for (const cache of openCaches) {
            const match = await cache.match(resolved, { ignoreSearch: true });
            if (match) {
              cachedCount += 1;
              return;
            }
          }
        })
      );

      return {
        cachedCount,
        totalCount,
        ready: totalCount > 0 && cachedCount >= totalCount,
      };
    } catch {
      return { cachedCount: 0, totalCount, ready: false };
    }
  }

  async _cacheAssetsDirect(
    assets,
    cacheName,
    { forceReload = false, pruneOld = false } = {}
  ) {
    const appScope = this._getAppScopeUrl();
    const list = normalizeAssetList(assets, null, { fallbackToDefault: true });
    const totalCount = list.length;

    if (!isCacheStorageSupported() || !appScope) {
      return {
        cachedCount: 0,
        totalCount,
        failedAssets: [...list],
      };
    }

    const cache = await globalThis.caches.open(cacheName);
    let cachedCount = 0;
    const failedAssets = [];

    let cursor = 0;
    const workerCount = Math.min(CACHE_CONCURRENCY, list.length);

    const runWorker = async () => {
      while (cursor < list.length) {
        const index = cursor;
        cursor += 1;
        const asset = list[index];
        const resolved = resolveScopedAssetUrl(asset, appScope);
        if (!resolved) {
          failedAssets.push(asset);
          continue;
        }

        try {
          if (!forceReload) {
            const existing = await cache.match(resolved, {
              ignoreSearch: true,
            });
            if (existing) {
              cachedCount += 1;
              continue;
            }
          }

          const response = await fetchWithTimeout(resolved, {
            cache: forceReload ? 'no-store' : 'no-cache',
          });

          if (!isValidScopedResponse(response, appScope)) {
            failedAssets.push(asset);
            continue;
          }

          await cache.put(resolved, response.clone());
          cachedCount += 1;
        } catch {
          failedAssets.push(asset);
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (pruneOld && cachedCount > 0) {
      try {
        const keys = await globalThis.caches.keys();
        const oldKeys = keys.filter(
          (key) => key.startsWith(CACHE_PREFIX) && key !== cacheName
        );
        await Promise.all(oldKeys.map((key) => globalThis.caches.delete(key)));
      } catch {
        // 旧キャッシュ削除の失敗で更新完了を妨げない
      }
    }

    return {
      cachedCount,
      totalCount,
      failedAssets,
    };
  }
}

export default OfflineManager;
