/* 竜の星庭 Service Worker (サブパス完全対応・オフライン完結) */
"use strict";

const APP_VERSION = "1.1.0";
const CACHE_PREFIX = "dragon-saikyo-3d-";
const CACHE_NAME = `${CACHE_PREFIX}v${APP_VERSION}`;
const SAFE_VERSION_RE = /^[A-Za-z0-9._-]{1,32}$/;

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/main.css",
  "./assets/app-icon.png",
  "./assets/app-icon-192.png",
  "./assets/title-emblem.png",
  "./vendor/three/three.module.min.js",
  "./src/main.js",
  "./src/pwa/offlineManager.js",
  "./src/state/gameStore.js",
  "./src/data/dragons.js",
  "./src/data/skills.js",
  "./src/engine/battleEngine.js",
  "./src/three/colosseumScene.js",
  "./src/three/dragonRig.js",
  "./src/three/vfxSystem.js",
  "./src/audio/soundEngine.js",
  "./src/ui/uiScreens.js",
  "./src/ui/battleHud.js",
];

// REFRESH_CACHE / PRECACHE_ALL 成功時に更新する現在アクティブなキャッシュ名
let activeCacheName = null;

function getScopeHref() {
  return self.registration.scope;
}

function tryResolveScopeUrl(relPath) {
  if (typeof relPath !== "string") {
    return null;
  }
  const trimmed = relPath.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return new URL(trimmed, getScopeHref()).href;
  } catch (_error) {
    return null;
  }
}

function isWithinScope(urlHref) {
  if (typeof urlHref !== "string" || !urlHref) {
    return false;
  }
  try {
    const normalized = new URL(urlHref).href;
    return normalized.startsWith(getScopeHref());
  } catch (_error) {
    return false;
  }
}

function isVersionJsonRequest(url) {
  return url.pathname.split("/").pop() === "version.json";
}

function isCacheableResponse(response) {
  if (!response || response.status !== 200) {
    return false;
  }
  if (response.url && !isWithinScope(response.url)) {
    return false;
  }
  return (
    response.type === "basic" ||
    response.type === "cors" ||
    response.type === "default"
  );
}

function buildSafeCacheName(safeVersion) {
  return `${CACHE_PREFIX}v${safeVersion}`;
}

function parseRequestedVersion(rawVersion) {
  if (rawVersion === undefined || rawVersion === null) {
    return { provided: false, valid: true, version: null };
  }
  if (typeof rawVersion !== "string") {
    return { provided: true, valid: false, version: null };
  }
  const trimmed = rawVersion.trim();
  if (!SAFE_VERSION_RE.test(trimmed)) {
    return { provided: true, valid: false, version: null };
  }
  return { provided: true, valid: true, version: trimmed };
}

function extractVersionFromCacheName(cacheName) {
  if (typeof cacheName !== "string" || !cacheName.startsWith(CACHE_PREFIX)) {
    return APP_VERSION;
  }
  const suffix = cacheName.slice(CACHE_PREFIX.length);
  if (suffix.startsWith("v") && suffix.length > 1) {
    const candidate = suffix.slice(1);
    if (SAFE_VERSION_RE.test(candidate)) {
      return candidate;
    }
  }
  if (SAFE_VERSION_RE.test(suffix)) {
    return suffix;
  }
  return APP_VERSION;
}

function validateAndNormalizeAssets(rawAssets) {
  if (rawAssets === undefined || rawAssets === null) {
    return validateAndNormalizeAssets(PRECACHE_ASSETS);
  }
  if (!Array.isArray(rawAssets)) {
    return {
      ok: false,
      error: "INVALID_ASSETS",
      assets: [],
      rejected: [],
    };
  }
  if (rawAssets.length === 0) {
    return validateAndNormalizeAssets(PRECACHE_ASSETS);
  }

  const seenUrls = new Set();
  const assets = [];
  const rejected = [];

  for (const item of rawAssets) {
    if (typeof item !== "string") {
      rejected.push(String(item));
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      rejected.push(item);
      continue;
    }
    const resolvedUrl = tryResolveScopeUrl(trimmed);
    if (!resolvedUrl || !isWithinScope(resolvedUrl)) {
      rejected.push(trimmed);
      continue;
    }
    if (seenUrls.has(resolvedUrl)) {
      continue;
    }
    seenUrls.add(resolvedUrl);
    assets.push({ relPath: trimmed, url: resolvedUrl });
  }

  if (rejected.length > 0) {
    return {
      ok: false,
      error: "OUT_OF_SCOPE_ASSET",
      assets: [],
      rejected,
    };
  }

  return {
    ok: true,
    error: null,
    assets,
    rejected: [],
  };
}

function isAllowedMessageSource(event) {
  if (
    typeof event.origin === "string" &&
    event.origin.length > 0 &&
    self.location &&
    self.location.origin &&
    event.origin !== self.location.origin
  ) {
    return false;
  }
  const sourceUrl =
    event.source && typeof event.source.url === "string"
      ? event.source.url
      : "";
  if (sourceUrl) {
    return isWithinScope(sourceUrl);
  }
  return true;
}

async function resolveActiveCacheInfo() {
  const keys = await caches.keys();
  const ownKeys = keys.filter(
    (key) => typeof key === "string" && key.startsWith(CACHE_PREFIX)
  );

  let chosenName = CACHE_NAME;
  if (activeCacheName && ownKeys.includes(activeCacheName)) {
    chosenName = activeCacheName;
  } else if (ownKeys.length > 0) {
    // CacheStorage.keys() は作成順のため、複数ある場合は最後に作成されたものを採用
    chosenName = ownKeys[ownKeys.length - 1];
    if (activeCacheName && !ownKeys.includes(activeCacheName)) {
      activeCacheName = null;
    }
  } else {
    activeCacheName = null;
    chosenName = CACHE_NAME;
  }

  return {
    cacheName: chosenName,
    version: extractVersionFromCacheName(chosenName),
    exists: ownKeys.includes(chosenName),
  };
}

async function cleanupOldCaches(keepCacheName) {
  const keys = await caches.keys();
  const targets = keys.filter(
    (key) => key.startsWith(CACHE_PREFIX) && key !== keepCacheName
  );
  await Promise.all(targets.map((key) => caches.delete(key)));
  return targets;
}

async function fetchAndCacheAsset(cache, asset, fetchOptions) {
  if (!asset || !isWithinScope(asset.url)) {
    throw new Error(`Out of scope asset: ${asset ? asset.relPath : "unknown"}`);
  }
  const response = await fetch(asset.url, fetchOptions);
  if (!isCacheableResponse(response)) {
    throw new Error(
      `Failed to cache ${asset.relPath}: HTTP ${response ? response.status : "unknown"}`
    );
  }
  await cache.put(asset.url, response);
}

async function precacheAssets(cacheName, assetEntries, options = {}) {
  const { forceReload = false, skipExisting = false } = options;
  const cache = await caches.open(cacheName);
  const failed = [];
  const fetchOptions = forceReload ? { cache: "reload" } : undefined;

  await Promise.all(
    assetEntries.map(async (asset) => {
      try {
        if (!isWithinScope(asset.url)) {
          failed.push(asset.relPath);
          return;
        }
        if (skipExisting) {
          const existing = await cache.match(asset.url);
          if (existing) {
            return;
          }
        }
        await fetchAndCacheAsset(cache, asset, fetchOptions);
      } catch (_error) {
        failed.push(asset.relPath);
      }
    })
  );

  let cachedCount = 0;
  for (const asset of assetEntries) {
    if (isWithinScope(asset.url) && (await cache.match(asset.url))) {
      cachedCount += 1;
    }
  }

  const totalCount = assetEntries.length;
  const ready =
    totalCount > 0 && cachedCount === totalCount && failed.length === 0;

  return {
    ok: failed.length === 0,
    cacheName,
    cachedCount,
    totalCount,
    ready,
    failed,
  };
}

async function getCacheStatus(cacheInfo, assetEntries) {
  const missing = [];
  const hasCache = cacheInfo.exists && (await caches.has(cacheInfo.cacheName));

  if (!hasCache) {
    for (const asset of assetEntries) {
      missing.push(asset.relPath);
    }
  } else {
    const cache = await caches.open(cacheInfo.cacheName);
    for (const asset of assetEntries) {
      if (!isWithinScope(asset.url)) {
        missing.push(asset.relPath);
        continue;
      }
      const matched = await cache.match(asset.url);
      if (!matched) {
        missing.push(asset.relPath);
      }
    }
  }

  const totalCount = assetEntries.length;
  const cachedCount = totalCount - missing.length;
  const ready = totalCount > 0 && missing.length === 0;

  return {
    ok: true,
    version: cacheInfo.version,
    cacheName: cacheInfo.cacheName,
    cachedCount,
    totalCount,
    ready,
    missing,
  };
}

async function handleCacheFirst(request) {
  const { cacheName } = await resolveActiveCacheInfo();
  const cache = await caches.open(cacheName);

  const cachedResponse = await cache.match(request);
  if (cachedResponse) {
    return cachedResponse;
  }

  try {
    const networkResponse = await fetch(request);
    if (isCacheableResponse(networkResponse)) {
      const responseToCache = networkResponse.clone();
      try {
        await cache.put(request, responseToCache);
      } catch (_cacheError) {
        // キャッシュ保存失敗時もネットワーク応答自体は返す
      }
    }
    return networkResponse;
  } catch (networkError) {
    if (request.mode === "navigate") {
      const fallbackIndexUrl = tryResolveScopeUrl("./index.html");
      if (fallbackIndexUrl) {
        const fallbackIndex = await cache.match(fallbackIndexUrl);
        if (fallbackIndex) {
          return fallbackIndex;
        }
      }
      const fallbackRootUrl = tryResolveScopeUrl("./");
      if (fallbackRootUrl) {
        const fallbackRoot = await cache.match(fallbackRootUrl);
        if (fallbackRoot) {
          return fallbackRoot;
        }
      }
    }
    throw networkError;
  }
}

function replyToMessage(event, payload) {
  if (event.ports && event.ports[0]) {
    event.ports[0].postMessage(payload);
  } else if (event.source && typeof event.source.postMessage === "function") {
    event.source.postMessage(payload);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const validated = validateAndNormalizeAssets(PRECACHE_ASSETS);
      if (validated.ok) {
        await precacheAssets(CACHE_NAME, validated.assets, {
          forceReload: false,
          skipExisting: false,
        });
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await cleanupOldCaches(CACHE_NAME);
      activeCacheName = null;
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  let requestUrl;
  try {
    requestUrl = new URL(request.url);
  } catch (_error) {
    return;
  }

  if (!isWithinScope(requestUrl.href)) {
    return;
  }

  if (isVersionJsonRequest(requestUrl)) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  event.respondWith(handleCacheFirst(request));
});

self.addEventListener("message", (event) => {
  if (!isAllowedMessageSource(event)) {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({
        ok: false,
        error: "FORBIDDEN_SOURCE",
      });
    }
    return;
  }

  const data = event.data;
  const type = typeof data === "string" ? data : data && data.type;
  const payload = typeof data === "object" && data !== null ? data : {};

  if (!type) {
    return;
  }

  const task = (async () => {
    try {
      const activeInfo = await resolveActiveCacheInfo();

      switch (type) {
        case "SKIP_WAITING": {
          await self.skipWaiting();
          replyToMessage(event, {
            ok: true,
            version: activeInfo.version,
            cacheName: activeInfo.cacheName,
          });
          return;
        }

        case "GET_CACHE_STATUS": {
          const assetCheck = validateAndNormalizeAssets(payload.assets);
          if (!assetCheck.ok) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: assetCheck.error,
              failed: assetCheck.rejected,
            });
            return;
          }
          const status = await getCacheStatus(activeInfo, assetCheck.assets);
          replyToMessage(event, status);
          return;
        }

        case "PRECACHE_ALL": {
          const parsedVersion = parseRequestedVersion(payload.version);
          if (parsedVersion.provided && !parsedVersion.valid) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: "INVALID_VERSION",
            });
            return;
          }

          const assetCheck = validateAndNormalizeAssets(payload.assets);
          if (!assetCheck.ok) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: assetCheck.error,
              failed: assetCheck.rejected,
            });
            return;
          }

          const targetVersion = parsedVersion.provided
            ? parsedVersion.version
            : activeInfo.version;
          const targetCacheName = parsedVersion.provided
            ? buildSafeCacheName(targetVersion)
            : activeInfo.cacheName;

          const result = await precacheAssets(
            targetCacheName,
            assetCheck.assets,
            {
              forceReload: Boolean(payload.force),
              skipExisting: !payload.force,
            }
          );

          if (result.ok) {
            activeCacheName = targetCacheName;
          }

          replyToMessage(event, {
            ok: result.ok,
            version: result.ok ? targetVersion : activeInfo.version,
            cacheName: result.cacheName,
            cachedCount: result.cachedCount,
            totalCount: result.totalCount,
            ready: result.ready,
            failed: result.failed,
          });
          return;
        }

        case "REFRESH_CACHE": {
          const parsedVersion = parseRequestedVersion(payload.version);
          if (parsedVersion.provided && !parsedVersion.valid) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: "INVALID_VERSION",
            });
            return;
          }

          const assetCheck = validateAndNormalizeAssets(payload.assets);
          if (!assetCheck.ok) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: assetCheck.error,
              failed: assetCheck.rejected,
            });
            return;
          }

          const targetVersion = parsedVersion.provided
            ? parsedVersion.version
            : APP_VERSION;
          const targetCacheName = parsedVersion.provided
            ? buildSafeCacheName(targetVersion)
            : CACHE_NAME;

          const hadTargetCacheBefore = await caches.has(targetCacheName);
          const result = await precacheAssets(
            targetCacheName,
            assetCheck.assets,
            {
              forceReload: true,
              skipExisting: false,
            }
          );

          if (result.ok && result.failed.length === 0) {
            activeCacheName = targetCacheName;
            await cleanupOldCaches(targetCacheName);
            replyToMessage(event, {
              ok: true,
              version: targetVersion,
              cacheName: result.cacheName,
              cachedCount: result.cachedCount,
              totalCount: result.totalCount,
              ready: result.ready,
              failed: result.failed,
            });
            return;
          }

          // 1件でも失敗した場合は旧キャッシュを絶対に削除しない。
          // 今回新規に作り始めた不完全キャッシュだけ掃除して旧状態を保つ。
          if (!hadTargetCacheBefore && targetCacheName !== activeInfo.cacheName) {
            try {
              await caches.delete(targetCacheName);
            } catch (_deleteError) {
              // 削除失敗時も旧キャッシュ保持のまま失敗結果を返す
            }
          }

          replyToMessage(event, {
            ok: false,
            version: activeInfo.version,
            cacheName: activeInfo.cacheName,
            cachedCount: result.cachedCount,
            totalCount: result.totalCount,
            ready: false,
            failed: result.failed,
          });
          return;
        }

        default: {
          if (event.ports && event.ports[0]) {
            replyToMessage(event, {
              ok: false,
              version: activeInfo.version,
              cacheName: activeInfo.cacheName,
              error: `UNKNOWN_MESSAGE_TYPE: ${String(type)}`,
            });
          }
        }
      }
    } catch (error) {
      const fallbackInfo = await resolveActiveCacheInfo().catch(() => ({
        cacheName: activeCacheName || CACHE_NAME,
        version: extractVersionFromCacheName(activeCacheName || CACHE_NAME),
      }));
      replyToMessage(event, {
        ok: false,
        version: fallbackInfo.version,
        cacheName: fallbackInfo.cacheName,
        error: error && error.message ? error.message : String(error),
      });
    }
  })();

  if (typeof event.waitUntil === "function") {
    event.waitUntil(task);
  }
});
