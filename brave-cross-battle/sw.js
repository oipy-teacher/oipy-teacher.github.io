/* ブレイブ・クロス・バトル v3.1.3-fix：完全オフライン用。中身を直したら VERSION を上げる */
'use strict';
var VERSION = 'v3.1.3-fix';
var PREFIX = 'brave-cross-battle-';
var CACHE = PREFIX + VERSION;

var CARDS = ['robo', 'dragon', 'knight', 'dino', 'ninja', 'space', 'beast', 'mage', 'phantom'].reduce(function (list, t) {
  return list.concat(['01', '02', '03'].map(function (n) { return 'assets/cards/' + t + '_' + n + '.jpg'; }));
}, []).concat(['01', '02', '03', '04', '05', '06'].map(function (n) { return 'assets/cards/fusion_' + n + '.jpg'; }));

var LR_CARDS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'].map(function (n) {
  return 'assets/cards/lr_' + n + '.jpg';
});

var BOSSES = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'].map(function (n) {
  return 'assets/bosses/boss_' + n + '.jpg';
});

var AUDIO = ['title', 'battle', 'boss', 'pack'].map(function (n) { return 'assets/audio/' + n + '.m4a'; });

var SFX_IDS = [
  /* カテゴリA：UI・操作・カード捌き（11本） */
  'title_chime', 'tap', 'select', 'ui_cancel', 'card_flip', 'card_slide',
  'lock', 'burst_toggle', 'count_tick', 'roulette_tick', 'roulette_stop',
  /* カテゴリB：バトル打撃・斬撃・属性・演出（16本） */
  'hit_contact', 'hit_normal', 'hit_weak', 'hit_critical', 'hit_overdrive',
  'clash', 'hit_heavy', 'fire', 'water', 'thunder', 'wind', 'light', 'dark',
  'shield', 'heal', 'camera_whoosh',
  /* カテゴリC：ガチャ・パック・キラキラ・ごほうび（12本） */
  'pack_tear_grain', 'pack_rip', 'gacha_roll', 'gacha_upgrade',
  'rarity_sr', 'rarity_ssr', 'rarity_ur', 'lr_blackout',
  'kira_up', 'kira_sparkle', 'reward', 'mission_claim',
  /* カテゴリD：大技・ボス・勝敗ファンファーレ（15本） */
  'burst', 'fusion', 'od_charge', 'overdrive_activate', 'overdrive_finish',
  'finish_boom', 'boss_roar', 'boss_gimmick', 'boss_summon', 'boss_clash',
  'boss_clear', 'boss_first_get', 'win', 'lose', 'tower_clear'
];
var SFX_ASSETS = SFX_IDS.map(function (n) { return 'assets/audio/sfx/' + n + '.m4a'; });

var UI_ASSETS = [
  'assets/ui/app_icon.jpg',
  'assets/ui/app_icon_192.png',
  'assets/ui/app_icon_512.png',
  'assets/ui/card_back.jpg',
  'assets/ui/arena_bg.jpg',
  'assets/ui/boss_arena_bg.jpg',
  'assets/ui/boss_pack.jpg',
  'assets/ui/title_hero_bg.jpg',
  'assets/ui/pack_standard.jpg',
  'assets/ui/pack_fusion.jpg'
];

var SCRIPTS = [
  'app/cards_v2.js', 'app/cards_boss_v3.js', 'app/data.js', 'app/engine.js',
  'app/gacha.js', 'app/tower.js', 'app/meta.js',
  'app/audio.js', 'app/vfx.js',
  'app/ui_gacha.js', 'app/ui_tower.js', 'app/ui_meta.js', 'app/ui.js'
];

var ASSETS = [
  'index.html', 'app/style.css', 'manifest.webmanifest'
].concat(UI_ASSETS, SCRIPTS, CARDS, LR_CARDS, BOSSES, AUDIO, SFX_ASSETS);

/* ゲーム範囲内のエントリのみ index.html へフォールバックする（未知パスへの誤フォールバックを防ぐ） */
var ENTRY_PATHS = { '': true, 'index.html': true };

function getScopePath() {
  try {
    var base = (self.registration && self.registration.scope) || self.location.href;
    var p = new URL(base).pathname;
    return p.charAt(p.length - 1) === '/' ? p : p.replace(/[^/]*$/, '');
  } catch (_) {
    return '/';
  }
}

/* 1つでも欠けたら導入を失敗させる。「オフラインで一部だけ動かない」状態を作らないため */
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var reqUrl;
  try {
    reqUrl = new URL(e.request.url);
  } catch (_) {
    return;
  }
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') return;

  var scopePath = getScopePath();
  if (reqUrl.pathname.indexOf(scopePath) !== 0) return;

  var relPath = reqUrl.pathname.slice(scopePath.length);
  var isGameEntry = !!ENTRY_PATHS[relPath];

  e.respondWith(caches.open(CACHE).then(function (c) {
    if (e.request.mode === 'navigate' && isGameEntry) {
      return c.match('index.html', { ignoreSearch: true }).then(function (idxHit) {
        if (idxHit) return idxHit;
        return fetch(e.request).catch(function () { return Response.error(); });
      });
    }
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).catch(function () {
        if (e.request.mode === 'navigate' && isGameEntry) {
          return c.match('index.html', { ignoreSearch: true });
        }
        return Response.error();
      });
    });
  }));
});
