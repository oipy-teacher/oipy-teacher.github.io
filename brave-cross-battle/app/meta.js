/* ブレイブ・クロス・バトル v3.0 : メタ継続・ミッション・図鑑報酬・称号・強化・デッキコード
 * 通常の <script src="app/meta.js"></script> で読み込む（完全オフライン・ビルド不要）。
 * 公開するもの: window.BCB.Meta
 * 依存: window.BCB.Data / window.BCB.Save（呼び出し時に参照するため読み込み順の変化にも耐える）
 */
window.BCB = window.BCB || {};
(function () {
  'use strict';
  const BCB = window.BCB;

  /* =========================================================
   * 0. 共通ユーティリティ・定数
   * =======================================================*/
  const MAX_COUNT = 999999;
  const DECK_SIZE = 10;
  const DECK_CODE_VERSION = 2;
  const DECK_CODE_PREFIX = 'BCB2';
  // 読み間違い防止32文字（0/O, 1/I を除外）
  const DECK_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const DECK_CODE_CHAR_MAP = Object.create(null);
  for (let i = 0; i < DECK_CODE_ALPHABET.length; i++) {
    DECK_CODE_CHAR_MAP[DECK_CODE_ALPHABET[i]] = i;
  }

  const RARITY_RANK = Object.freeze({
    N: 0, R: 1, SR: 2, SSR: 3, UR: 4, LR: 5, BOSS: 6
  });

  // キラLv1〜5 のバトルパワー補正（§3.5 / v3 ボス覚醒補正）
  const KIRA_POWER_BONUS = Object.freeze({
    1: 0, 2: 20, 3: 40, 4: 70, 5: 100
  });
  const BOSS_KIRA_POWER_BONUS = Object.freeze({
    1: 0, 2: 40, 3: 80, 4: 120, 5: 180
  });

  const NORMAL_TRIBE_IDS = Object.freeze([
    'robo', 'dragon', 'knight', 'dino', 'ninja', 'space', 'beast', 'mage', 'phantom'
  ]);
  const NEW_TRIBE_IDS = Object.freeze(['beast', 'mage', 'phantom']);
  const ALL_BOSS_IDS = Object.freeze([
    'boss_01', 'boss_02', 'boss_03', 'boss_04', 'boss_05',
    'boss_06', 'boss_07', 'boss_08', 'boss_09', 'boss_10'
  ]);

  const has = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.keys(value).forEach((key) => deepFreeze(value[key]));
    }
    return value;
  }

  function toNonNegInt(v, fallback) {
    const n = typeof v === 'number' && isFinite(v) ? Math.floor(v) : (fallback || 0);
    return Math.min(MAX_COUNT, Math.max(0, n));
  }

  /** ローカル日付を YYYY-MM-DD 形式で返す。文字列が YYYY-MM-DD ならそのまま使用。 */
  function formatDateKey(date) {
    if (typeof date === 'string') {
      const trimmed = date.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        return formatDateKey(parsed);
      }
    }
    const d = (date instanceof Date && !isNaN(date.getTime())) ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getCards() {
    const cards = BCB.Data?.CARDS || [];
    const extra = window.BCB_CARDS_V3_BOSS?.BOSS_CARDS || [];
    if (!extra.length || cards.some(c => c.category === 'boss')) return cards;
    return cards.concat(extra);
  }

  function getCardsById() {

    const map = Object.create(null);
    getCards().forEach((c) => { map[c.id] = c; });
    return map;
  }

  function getCardsByNumber() {
    const map = Object.create(null);
    getCards().forEach((c) => {
      const num = parseInt(c.number, 10);
      if (Number.isInteger(num) && num > 0) map[num] = c;
    });
    return map;
  }


  /* =========================================================
   * 1. ログインボーナス定義（途切れない7日循環：§6.1）
   * =======================================================*/
  const LOGIN_REWARDS = deepFreeze([
    {
      day: 1,
      jewels: 300, tickets: 0, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0,
      refillHearts: false,
      label: '300 ジュエル',
      message: 'きょうも バトルしよう！',
      icon: '💎'
    },
    {
      day: 2,
      jewels: 0, tickets: 2, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0,
      refillHearts: false,
      label: 'ガチャチケット ×2',
      message: 'ガチャで なかまを ふやそう！',
      icon: '🎫'
    },
    {
      day: 3,
      jewels: 500, tickets: 0, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0,
      refillHearts: false,
      label: '500 ジュエル',
      message: 'どんどん つよくなってるね！',
      icon: '💎'
    },
    {
      day: 4,
      jewels: 0, tickets: 0, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 150,
      refillHearts: false,
      label: 'クロスのかけら ×150',
      message: 'ほしい カードと こうかん できるよ！',
      icon: '✨'
    },
    {
      day: 5,
      jewels: 0, tickets: 3, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0,
      refillHearts: true,
      label: 'ガチャチケット ×3 ＋ ラッキーハート ぜんかいふく',
      message: '5まいシャッフルにも ちょうせんだ！',
      icon: '💖'
    },
    {
      day: 6,
      jewels: 700, tickets: 0, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0,
      refillHearts: false,
      label: '700 ジュエル',
      message: 'あしたは ちょうごうか ほうしゅう！！',
      icon: '💎'
    },
    {
      day: 7,
      jewels: 1000, tickets: 0, tenTickets: 0, ssrTickets: 1, urTickets: 0, shards: 0,
      refillHearts: false,
      label: 'SSRいじょう かくていチケット ×1 ＋ 1,000 ジュエル',
      message: '7にちめ たっせい！！ さいこうの 1まいを ひこう！',
      icon: '🌟'
    }
  ]);

  /* =========================================================
   * 2. 称号 全54種
   * =======================================================*/
  const TITLES = deepFreeze([
    // --- 基本32種（§6.4 準拠） ---
    { id: 'title_rookie',          name: 'はじまりの ゆうしゃ',       condition: 'さいしょから もってるよ！',              category: 'starter', icon: '🔰', rarity: 'N' },
    { id: 'title_first_win',       name: 'はつしょうり！',            condition: 'バトルで 1かい かとう',                          category: 'battle',  icon: '🏆', rarity: 'R' },
    { id: 'title_evolve_pro',      name: 'ちょうしんか たつじん',         condition: 'ちょうしんかを 10かい きめよう',              category: 'battle',  icon: '⚡', rarity: 'SR' },
    { id: 'title_burst_hero',      name: 'ぎゃくてん ヒーロー',       condition: 'バーストで 5かい かとう',               category: 'battle',  icon: '💥', rarity: 'SR' },
    { id: 'title_dragon_buster',   name: 'ドラゴンバスター',          condition: 'ギガ・ダークドラゴンを たおそう',   category: 'boss',    bossId: 'boss_01', icon: '🐉', rarity: 'SSR' },
    { id: 'title_mecha_breaker',   name: 'メカブレイカー',            condition: 'デストロイ・メカスカルを たおそう', category: 'boss',    bossId: 'boss_02', icon: '🤖', rarity: 'SSR' },
    { id: 'title_hard_slayer',     name: 'さいきょう ボスハンター',   condition: 'つよいか げきむずの ボスを たおそう',                  category: 'boss',    icon: '🔥', rarity: 'UR' },
    { id: 'title_coop_bros',       name: 'さいきょう コンビ',         condition: 'きょうりょくで 10かい かとう',                      category: 'boss',    icon: '🤝', rarity: 'SSR' },
    { id: 'title_cpu_king',        name: 'コンピューター チャンピオン',          condition: 'つよい コンピューターに 5かい かとう',                        category: 'battle',  icon: '👑', rarity: 'SR' },
    { id: 'title_battle_50',       name: 'バトル マスター',           condition: 'バトルを 50かい あそぼう',                          category: 'battle',  icon: '⚔️', rarity: 'SSR' },
    { id: 'title_fusion_debut',    name: 'クロス ごうたいし',         condition: 'クロスごうたいを きめよう',                    category: 'fusion',  icon: '🌈', rarity: 'R' },
    { id: 'title_fusion_20',       name: 'れんぞく クロスおう',         condition: 'クロスごうたいを 20かい きめよう',                  category: 'fusion',  icon: '✨', rarity: 'SSR' },
    { id: 'title_fusion_all',      name: 'ごうたいの おうじゃ',              condition: 'クロスごうたいを 36まい あつめよう',                category: 'dex',     icon: '👑', rarity: 'LR' },
    { id: 'title_gacha_lucky',     name: 'ゴッドハンド',              condition: 'レジェンドレアを ゲットしよう',                        category: 'gacha',   icon: '🌟', rarity: 'LR' },
    { id: 'title_upgrade_star',    name: 'ミラクル しょうかく',       condition: 'ガチャで レアどが 2つ あがるのを みよう',                      category: 'gacha',   icon: '🌠', rarity: 'UR' },
    { id: 'title_shuffle_ace',     name: 'シャッフル めいじん',       condition: 'シャッフルで ウルトラレアか レジェンドレアを あてよう',     category: 'gacha',   icon: '🃏', rarity: 'UR' },
    { id: 'title_kira_max',        name: 'キラキラ レジェンド',       condition: 'カードを キラレベル5に しよう',       category: 'growth',  icon: '💎', rarity: 'UR' },
    { id: 'title_tower_clear',     name: 'クロスタワー せいは！',     condition: 'タワーの 10かいまで いこう',           category: 'tower',   icon: '🗼', rarity: 'SSR' },
    { id: 'title_tower_20',        name: 'てんくうの ちょうせんしゃ', condition: 'タワーの 20かいまで いこう',                             category: 'tower',   icon: '☁️', rarity: 'UR' },
    { id: 'title_tower_30',        name: 'むげんの おうじゃ',         condition: 'タワーの 30かいまで いこう',                             category: 'tower',   icon: '🌌', rarity: 'LR' },
    { id: 'title_daily_hero',      name: 'デイリー ランナー',         condition: 'デイリータワーで 3にち あそぼう',                 category: 'tower',   icon: '📅', rarity: 'SR' },
    { id: 'title_relic_collector', name: 'おまもり コレクター',       condition: 'おまもりを 12しゅるい みつけよう',          category: 'tower',   icon: '🧿', rarity: 'SSR' },
    { id: 'title_dex_100',         name: 'カード はかせ',               condition: 'カードを 100まい あつめよう',                             category: 'dex',     icon: '📖', rarity: 'SSR' },
    { id: 'title_dex_200',         name: 'だいずかん マスター',       condition: 'カードを 200まい あつめよう',                             category: 'dex',     icon: '📚', rarity: 'UR' },
    { id: 'title_dex_306',         name: 'クロス・マスター306',       condition: 'ずかんの 1ばんから 306ばんまで あつめよう',                     category: 'dex',     icon: '👑', rarity: 'LR' },
    { id: 'title_tribe_robo',      name: 'てっこうの しれいかん',     condition: 'ロボを 30まい あつめよう',                            category: 'tribe',   icon: '🤖', rarity: 'UR' },
    { id: 'title_tribe_dragon',    name: 'ドラゴン ロード',           condition: 'ドラゴンを 30まい あつめよう',                        category: 'tribe',   icon: '🐉', rarity: 'UR' },
    { id: 'title_tribe_knight',    name: 'せいなる きしおう',         condition: 'ナイトを 30まい あつめよう',                          category: 'tribe',   icon: '🛡️', rarity: 'UR' },
    { id: 'title_tribe_dino',      name: 'ジュラシック キング',       condition: 'きょうりゅうを 30まい あつめよう',                    category: 'tribe',   icon: '🦖', rarity: 'UR' },
    { id: 'title_tribe_ninja',     name: 'でんせつの しのび',         condition: 'にんじゃを 30まい あつめよう',                        category: 'tribe',   icon: '🥷', rarity: 'UR' },
    { id: 'title_tribe_space',     name: 'ぎんがの えいゆう',         condition: 'うちゅうせんしを 30まい あつめよう',                  category: 'tribe',   icon: '🚀', rarity: 'UR' },
    { id: 'title_tribe_new3',      name: 'しんせかいの ぼうけんか', condition: 'けもの、まほうつかい、げんじゅうの どれかを 30まい あつめよう', category: 'tribe', icon: '🐺', rarity: 'UR' },

    // --- 新ボス8体撃破称号（boss_03〜boss_10：計40種） ---
    { id: 'title_boss_03', name: 'アビス ハンター',       condition: 'アビス・エンペラーを たおそう', category: 'boss', bossId: 'boss_03', icon: '🌑', rarity: 'SSR' },
    { id: 'title_boss_04', name: 'グラビティ ブレイカー', condition: 'ギャラクシー・オメガドラゴンを たおそう', category: 'boss', bossId: 'boss_04', icon: '✨', rarity: 'SSR' },
    { id: 'title_boss_05', name: 'サンダー ジャマー',     condition: 'エンペラー・ギガカイザーを たおそう', category: 'boss', bossId: 'boss_05', icon: '⚡', rarity: 'SSR' },
    { id: 'title_boss_06', name: 'マグマ スレイヤー',     condition: 'マグマ・ティラノキングを たおそう', category: 'boss', bossId: 'boss_06', icon: '🌋', rarity: 'SSR' },
    { id: 'title_boss_07', name: 'シャドウ キラー',       condition: 'カゲロウ・ヤミしょうぐんを たおそう', category: 'boss', bossId: 'boss_07', icon: '🌪️', rarity: 'SSR' },
    { id: 'title_boss_08', name: 'フロスト バスター',     condition: 'フロスト・リヴァイアサンを たおそう', category: 'boss', bossId: 'boss_08', icon: '❄️', rarity: 'SSR' },
    { id: 'title_boss_09', name: 'アイアン クラッシャー', condition: 'ブラック・ナイトロードを たおそう', category: 'boss', bossId: 'boss_09', icon: '🛡️', rarity: 'UR' },
    { id: 'title_boss_10', name: 'テンペスト マスター',   condition: 'テンペスト・ビーストゴッドを たおそう', category: 'boss', bossId: 'boss_10', icon: '🌀', rarity: 'UR' },
    ...['やみりゅうおう','メカスカル','しんかいおう','ぎんがりゅう','いかずちおう',
      'マグマおう','かげしょうぐん','こおりりゅう','くろきしおう','あらしのかみ'].map((name, i) => ({
      id: 'title_boss_ex_' + ALL_BOSS_IDS[i].slice(-2), name: 'きわみ・' + name,
      condition: 'げきむずの ' + ['ギガ・ダークドラゴン','デストロイ・メカスカル','アビス・エンペラー','ギャラクシー・オメガドラゴン','エンペラー・ギガカイザー','マグマ・ティラノキング','カゲロウ・ヤミしょうぐん','フロスト・リヴァイアサン','ブラック・ナイトロード','テンペスト・ビーストゴッド'][i] + 'を たおそう',
      category: 'boss', icon: '👑', rarity: 'BOSS'
    })),
    { id: 'title_boss_cards_all', name: 'ボス・マスター', condition: 'ボスカードを 10まい あつめよう', category: 'boss', icon: '🐲', rarity: 'BOSS' },
    { id: 'title_boss_clash', name: 'だいかいじゅう けっせん', condition: 'ボス・クラッシュを 3かい きめよう', category: 'boss', icon: '💥', rarity: 'UR' },
    { id: 'title_overdrive_king', name: 'オーバードライブおう', condition: 'オーバードライブを 5かい きめよう', category: 'battle', icon: '⚡', rarity: 'UR' },
    { id: 'title_dex_316', name: 'しん・クロスゴッド316', condition: 'カードを ぜんぶで 316まい あつめよう', category: 'dex', icon: '🌈', rarity: 'BOSS' }
  ]);

  const TITLES_BY_ID = deepFreeze(TITLES.reduce((map, t) => {
    map[t.id] = t;
    return map;
  }, {}));

  const BOSS_TITLE_MAP = deepFreeze(TITLES.reduce((map, t) => {
    if (t.bossId) map[t.bossId] = t.id;
    return map;
  }, {}));

  /** ボスデータ側に reward.title がある場合はそれを優先して表示名を返す。 */
  function getTitleName(titleId) {
    const t = has(TITLES_BY_ID, titleId) ? TITLES_BY_ID[titleId] : null;
    if (!t) return '';

    return t.name;
  }

  /* =========================================================
   * 3. デイリーミッション（6種）・実績（40種）・図鑑マイルストーン
   * =======================================================*/
  const specialOptions = deepFreeze([
    ['boss_summon_1', 'ボスカードを 1かい しょうかんしよう！'],
    ['overdrive_1', 'バーストか オーバードライブを 1かい つかおう！'],
    ['coop_play_1', 'きょうりょく ボスせんに 1かい ちょうせんしよう！'],
    ['giant_kill_1', 'じゃくてんを 1かい つこう！']
  ]);
  const prize = (jewels, tickets = 0, ssrTickets = 0, urTickets = 0) =>
    ({ jewels, tickets, ssrTickets, urTickets, shards: 0 });

  const DAILY_MISSIONS = deepFreeze([
    {
      id: 'daily_play_1',
      name: 'バトルを 1かい あそぼう',
      target: 1,
      icon: '⚔️',
      reward: { jewels: 100, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 }
    },
    {
      id: 'daily_evolve_1',
      name: 'ちょうしんかを 1かい きめよう',
      target: 1,
      icon: '⚡',
      reward: { jewels: 100, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 }
    },
    {
      id: 'daily_gacha_1',
      name: 'ガチャ または シャッフルを 1かい ひこう',
      target: 1,
      icon: '🎁',
      reward: { jewels: 80, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 }
    },
    {
      id: 'daily_tower_1',
      name: 'クロスタワーに 1かい ちょうせんしよう',
      target: 1,
      icon: '🗼',
      reward: { jewels: 120, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 }
    },
    {
      id: 'daily_all_3',
      name: 'きょうの ミッションを 3こ クリアしよう',
      target: 3,
      icon: '🌟',
      isMetaDaily: true,
      reward: { jewels: 100, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 }
    },
    { id: 'daily_special', name: 'きょうの スペシャル', target: 1, icon: '🎯', reward: prize(150) }
  ]);

  // 常設実績ミッション 全40種（バトル/合体/ボス10体/タワー/コレクション/ガチャ）
  const ACHIEVEMENTS = deepFreeze([
    // バトル累計（6種）
    { id: 'ach_win_1',       category: 'battle', metric: 'total_wins',       name: 'バトルで 1かい かとう',                 target: 1,   icon: '🏆', titleId: 'title_first_win',       reward: { jewels: 150, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_win_5',       category: 'battle', metric: 'total_wins',       name: 'バトルで 5かい かとう',                 target: 5,   icon: '🏆', titleId: null,                    reward: { jewels: 250, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_win_15',      category: 'battle', metric: 'total_wins',       name: 'バトルで 15かい かとう',                target: 15,  icon: '🏆', titleId: null,                    reward: { jewels: 400, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_win_30',      category: 'battle', metric: 'total_wins',       name: 'バトルで 30かい かとう',                target: 30,  icon: '🏆', titleId: null,                    reward: { jewels: 500, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_win_50',      category: 'battle', metric: 'total_wins',       name: 'バトルで 50かい かとう',                target: 50,  icon: '🏆', titleId: null,                    reward: { jewels: 700, tickets: 2, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_win_100',     category: 'battle', metric: 'total_wins',       name: 'バトルで 100かい かとう',               target: 100, icon: '👑', titleId: null,                    reward: { jewels: 1000, tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },

    // バトル技・特殊勝利（4種）
    { id: 'ach_match_50',    category: 'battle', metric: 'matches_played',   name: 'バトルを 50かい あそぶ',     target: 50,  icon: '⚔️', titleId: 'title_battle_50',       reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_evolve_10',   category: 'battle', metric: 'evolutions_done',  name: 'ちょうしんかを 10かい きめる', target: 10,  icon: '⚡', titleId: 'title_evolve_pro',      reward: { jewels: 300, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_burst_win_5', category: 'battle', metric: 'burst_wins',       name: 'バーストかくせいで 5かい かとう',       target: 5,   icon: '💥', titleId: 'title_burst_hero',      reward: { jewels: 350, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_cpu_hard_5',  category: 'battle', metric: 'cpu_hard_wins',    name: 'コンピューター「つよい」に 5かい かとう',          target: 5,   icon: '👑', titleId: 'title_cpu_king',        reward: { jewels: 450, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },

    // クロス合体（4種）
    { id: 'ach_fusion_1',    category: 'fusion', metric: 'fusions_summoned', name: 'クロスごうたいを はじめて はつどう',    target: 1,   icon: '🌈', titleId: 'title_fusion_debut',    reward: { jewels: 200, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_fusion_5',    category: 'fusion', metric: 'fusions_summoned', name: 'クロスごうたいを 5かい はつどう',       target: 5,   icon: '🌈', titleId: null,                    reward: { jewels: 300, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_fusion_20',   category: 'fusion', metric: 'fusions_summoned', name: 'クロスごうたいを 20かい はつどう',      target: 20,  icon: '✨', titleId: 'title_fusion_20',       reward: { jewels: 500, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_fusion_50',   category: 'fusion', metric: 'fusions_summoned', name: 'クロスごうたいを 50かい はつどう',      target: 50,  icon: '🌟', titleId: null,                    reward: { jewels: 800, tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },

    // 協力ボス撃破（4種：全10体撃破実績を含む）
    { id: 'ach_boss_any_1',  category: 'boss',   metric: 'unique_boss_clears', name: 'きょうりょくボスを はじめて たおす',  target: 1,   icon: '🐉', titleId: null,                    reward: { jewels: 300, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_boss_hard_1', category: 'boss',   metric: 'hard_boss_clears',   name: 'きょうりょくボスの つよいか げきむずを たおそう', target: 1,   icon: '🔥', titleId: 'title_hard_slayer',     reward: { jewels: 500, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_coop_10',     category: 'boss',   metric: 'coop_wins',          name: 'きょうりょくボスせんで 10かい かとう', target: 10, icon: '🤝', titleId: 'title_coop_bros',    reward: { jewels: 600, tickets: 2, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_boss_all_10', category: 'boss',   metric: 'unique_boss_clears', name: 'ボス 10たい すべてを げきは！',       target: 10,  icon: '👑', titleId: null,                    reward: { jewels: 1000, tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },

    // クロスタワー（6種）
    { id: 'ach_tower_3',       category: 'tower', metric: 'tower_best_floor', name: 'クロスタワー 3かい に とうたつ',         target: 3,   icon: '🗼', titleId: null,                    reward: { jewels: 200, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_tower_5',       category: 'tower', metric: 'tower_best_floor', name: 'クロスタワー 5かい ちゅうボス げきは',   target: 5,   icon: '🗼', titleId: null,                    reward: { jewels: 300, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_tower_10',      category: 'tower', metric: 'tower_best_floor', name: 'クロスタワー 10かい せいは！',           target: 10,  icon: '🏰', titleId: 'title_tower_clear',     reward: { jewels: 600, tickets: 2, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_tower_20',      category: 'tower', metric: 'tower_best_floor', name: 'クロスタワー 20かい に とうたつ',        target: 20,  icon: '☁️', titleId: 'title_tower_20',        reward: { jewels: 800, tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },
    { id: 'ach_tower_30',      category: 'tower', metric: 'tower_best_floor', name: 'クロスタワー 30かい に とうたつ',        target: 30,  icon: '🌌', titleId: 'title_tower_30',        reward: { jewels: 1000, tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },
    { id: 'ach_tower_daily_3', category: 'tower', metric: 'daily_tower_days', name: 'デイリータワーを 3にち あそぶ',       target: 3,   icon: '📅', titleId: 'title_daily_hero',      reward: { jewels: 400, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },

    // コレクション＆育成（4種）
    { id: 'ach_first_ur',    category: 'collection', metric: 'owned_ur_plus', name: 'ウルトラレアか レジェンドレアを はじめて てにいれる',      target: 1,   icon: '🌈', titleId: null,                    reward: { jewels: 300, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_first_lr',    category: 'collection', metric: 'owned_lr',      name: 'レジェンドレアを はじめて てにいれる',      target: 1,   icon: '👑', titleId: 'title_gacha_lucky',     reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_kira_max_1',  category: 'collection', metric: 'kira_max_count', name: 'キラレベル5を はじめて つくる', target: 1, icon: '💎', titleId: 'title_kira_max',        reward: { jewels: 400, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 100 } },
    { id: 'ach_kira_max_10', category: 'collection', metric: 'kira_max_count', name: 'キラレベル5を 10まい つくる', target: 10, icon: '💎', titleId: null,                   reward: { jewels: 1000, tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },

    // ガチャ・シャッフル・おまもり（4種）
    { id: 'ach_gacha_ten_1', category: 'gacha', metric: 'gacha_ten_pulls',    name: '10れんガチャを はじめて ひく',        target: 1,   icon: '🎁', titleId: null,                    reward: { jewels: 200, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_gacha_50',    category: 'gacha', metric: 'gacha_total_pulls',  name: 'ガチャを 50れん ひく',       target: 50,  icon: '🎫', titleId: null,                    reward: { jewels: 500, tickets: 2, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_shuffle_10',  category: 'gacha', metric: 'shuffle_plays',      name: 'ラッキー5まいシャッフルを 10かい あそぶ', target: 10, icon: '🃏', titleId: null,                  reward: { jewels: 400, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'ach_relic_12',    category: 'tower', metric: 'discovered_relics',  name: 'タワーのおまもりを 12しゅ はっけん',  target: 12,  icon: '🧿', titleId: 'title_relic_collector', reward: { jewels: 500, tickets: 1, ssrTickets: 0, urTickets: 0, shards: 0 } },
    ...[1, 5, 10].map(target => ({
      id: 'ach_boss_card_' + target, category: 'boss', metric: 'boss_cards', target,
      name: 'ボスカードを ' + target + 'まい あつめよう！', icon: '🐲', titleId: null, reward: prize(100 * target)
    })),
    ...[
      ['boss_summon', 10, 'ボスカードを 10かい しょうかんしよう！', '🐲', null],
      ['boss_clash', 3, 'ボス・クラッシュを 3かい きめよう！', '💥', 'title_boss_clash'],
      ['overdrive', 5, 'オーバードライブを 5かい きめよう！', '⚡', 'title_overdrive_king'],
      ['giant_kill', 5, 'じゃくてんを ついて ボスに 5かい かとう！', '🎯', null],
      ['boss_extreme', 1, 'げきむずの ボスを 1たい たおそう！', '👑', null]
    ].map(([metric, target, name, icon, titleId]) => ({
      id: 'ach_' + metric + '_' + target, category: 'boss', metric, target, name, icon, titleId, reward: prize(500)
    }))
  ]);

  // 図鑑マイルストーン（全体15段階 + 9種族コンプ + 合体コンプ + ボス10体撃破図鑑）
  const DEX_MILESTONES = deepFreeze([
    // 全体収集（15段階：§6.3 厳密準拠）
    { id: 'dex_total_15',  type: 'total', target: 15,  name: 'ずかん 15まい たっせい！',  icon: '📘', titleId: null,            reward: { jewels: 300,  tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_30',  type: 'total', target: 30,  name: 'ずかん 30まい たっせい！',  icon: '📘', titleId: null,            reward: { jewels: 400,  tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_50',  type: 'total', target: 50,  name: 'ずかん 50まい たっせい！',  icon: '📘', titleId: null,            reward: { jewels: 500,  tickets: 2, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_75',  type: 'total', target: 75,  name: 'ずかん 75まい たっせい！',  icon: '📘', titleId: null,            reward: { jewels: 600,  tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_100', type: 'total', target: 100, name: 'ずかん 100まい たっせい！', icon: '📖', titleId: 'title_dex_100', reward: { jewels: 800,  tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },
    { id: 'dex_total_125', type: 'total', target: 125, name: 'ずかん 125まい たっせい！', icon: '📖', titleId: null,            reward: { jewels: 800,  tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_150', type: 'total', target: 150, name: 'ずかん 150まい たっせい！', icon: '📖', titleId: null,            reward: { jewels: 1000, tickets: 3, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_175', type: 'total', target: 175, name: 'ずかん 175まい たっせい！', icon: '📖', titleId: null,            reward: { jewels: 1000, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_200', type: 'total', target: 200, name: 'ずかん 200まい たっせい！', icon: '📚', titleId: 'title_dex_200', reward: { jewels: 1000, tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },
    { id: 'dex_total_225', type: 'total', target: 225, name: 'ずかん 225まい たっせい！', icon: '📚', titleId: null,            reward: { jewels: 1200, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_250', type: 'total', target: 250, name: 'ずかん 250まい たっせい！', icon: '📚', titleId: null,            reward: { jewels: 1500, tickets: 0, ssrTickets: 1, urTickets: 0, shards: 0 } },
    { id: 'dex_total_275', type: 'total', target: 275, name: 'ずかん 275まい たっせい！', icon: '📚', titleId: null,            reward: { jewels: 1500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_290', type: 'total', target: 290, name: 'ずかん 290まい たっせい！', icon: '🌟', titleId: null,            reward: { jewels: 0,    tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },
    { id: 'dex_total_300', type: 'total', target: 300, name: 'ずかん 300まい たっせい！', icon: '🌟', titleId: null,            reward: { jewels: 2000, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },
    { id: 'dex_total_306', type: 'total', target: 306, name: 'ずかん 1ばんから 306ばんまで コンプリート！！', icon: '👑', titleId: 'title_dex_306', reward: { jewels: 3000, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 } },

    // 種族別コンプ（9種族：各30枚）
    { id: 'dex_tribe_robo',    type: 'tribe', tribe: 'robo',    target: 30, name: 'ロボ 30まい コンプリート！',         icon: '🤖', titleId: 'title_tribe_robo',   reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_dragon',  type: 'tribe', tribe: 'dragon',  target: 30, name: 'ドラゴン 30まい コンプリート！',     icon: '🐉', titleId: 'title_tribe_dragon', reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_knight',  type: 'tribe', tribe: 'knight',  target: 30, name: 'ナイト 30まい コンプリート！',       icon: '🛡️', titleId: 'title_tribe_knight', reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_dino',    type: 'tribe', tribe: 'dino',    target: 30, name: 'きょうりゅう 30まい コンプリート！', icon: '🦖', titleId: 'title_tribe_dino',   reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_ninja',   type: 'tribe', tribe: 'ninja',   target: 30, name: 'にんじゃ 30まい コンプリート！',     icon: '🥷', titleId: 'title_tribe_ninja',  reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_space',   type: 'tribe', tribe: 'space',   target: 30, name: 'うちゅうせんし 30まい コンプリート！', icon: '🚀', titleId: 'title_tribe_space', reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_beast',   type: 'tribe', tribe: 'beast',   target: 30, name: 'けもの 30まい コンプリート！',       icon: '🐺', titleId: 'title_tribe_new3',   reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_mage',    type: 'tribe', tribe: 'mage',    target: 30, name: 'まほうつかい 30まい コンプリート！', icon: '🧙', titleId: 'title_tribe_new3',   reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },
    { id: 'dex_tribe_phantom', type: 'tribe', tribe: 'phantom', target: 30, name: 'げんじゅう 30まい コンプリート！',   icon: '👻', titleId: 'title_tribe_new3',   reward: { jewels: 500, tickets: 0, ssrTickets: 0, urTickets: 0, shards: 200 } },

    // 合体コンプ（36枚）
    { id: 'dex_fusion_all', type: 'fusion', tribe: 'fusion', target: 36, name: 'クロスごうたい 36まい コンプリート！', icon: '🌈', titleId: 'title_fusion_all', reward: { jewels: 2000, tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },

    // ボス10体撃破図鑑コンプ
    { id: 'dex_boss_10', type: 'boss', target: 10, name: 'ボスずかん 10たい げきは コンプリート！', icon: '🐉', titleId: null, reward: { jewels: 1500, tickets: 0, ssrTickets: 0, urTickets: 1, shards: 0 } },
    ...[[3, prize(500, 2)], [5, prize(800, 0, 1)], [10, prize(2000, 0, 0, 1)]].map(([target, reward]) => ({
      id: 'dex_boss_cards_' + target, type: 'boss_cards', target, reward, icon: '🐲',
      name: 'ボスカード ' + target + 'まい ゲット！', titleId: target === 10 ? 'title_boss_cards_all' : null
    })),
    { id: 'dex_total_316', type: 'total', target: 316, name: 'ずかん 316まい コンプリート！！', icon: '🌈', titleId: 'title_dex_316', reward: prize(5000) }
  ]);

  /* =========================================================
   * 4. セーブ状態アクセス＆防御的補完（§7.1 準拠）
   * =======================================================*/
  let fallbackState = null;

  function loadState() {
    if (BCB.Save && typeof BCB.Save.load === 'function') {
      return ensureMetaState(BCB.Save.load());
    }
    if (!fallbackState) fallbackState = {};
    return ensureMetaState(fallbackState);
  }

  function persistState(state) {
    if (BCB.Save && typeof BCB.Save.save === 'function') {
      return BCB.Save.save(state);
    }
    fallbackState = state;
    return true;
  }

  function ensureMetaState(state, date) {
    const s = isObj(state) ? state : {};
    const today = formatDateKey(date);

    if (!isObj(s.collection)) s.collection = {};

    if (typeof s.cross_stars !== 'number' || !isFinite(s.cross_stars)) s.cross_stars = 0;
    if (typeof s.cross_jewels !== 'number' || !isFinite(s.cross_jewels)) s.cross_jewels = 1000;
    if (typeof s.cross_shards !== 'number' || !isFinite(s.cross_shards)) s.cross_shards = 0;

    if (!isObj(s.tickets)) s.tickets = { normal: 3, ten: 0, ssr: 0, ur: 0 };
    s.tickets.normal = toNonNegInt(s.tickets.normal, 0);
    s.tickets.ten = toNonNegInt(s.tickets.ten, 0);
    s.tickets.ssr = toNonNegInt(s.tickets.ssr, 0);
    s.tickets.ur = toNonNegInt(s.tickets.ur, 0);

    if (!isObj(s.gacha)) {
      s.gacha = { total_pulls: 0, pity_ur: 0, pity_lr: 0, lr_obtained: 0, two_stage_upgrades: 0 };
    } else {
      s.gacha.total_pulls = toNonNegInt(s.gacha.total_pulls, 0);
      s.gacha.lr_obtained = toNonNegInt(s.gacha.lr_obtained, 0);
      s.gacha.two_stage_upgrades = toNonNegInt(s.gacha.two_stage_upgrades, 0);
    }

    if (!isObj(s.lucky_shuffle)) {
      s.lucky_shuffle = {
        hearts: 5, max_hearts: 5, last_heart_reset_date: today,
        miss_streak: 0, free_rerolls_left: 3, total_plays: 0, ur_plus_hits: 0, boards: []
      };
    } else {
      s.lucky_shuffle.max_hearts = toNonNegInt(s.lucky_shuffle.max_hearts, 5) || 5;
      s.lucky_shuffle.hearts = Math.min(s.lucky_shuffle.max_hearts, toNonNegInt(s.lucky_shuffle.hearts, 5));
      s.lucky_shuffle.total_plays = toNonNegInt(s.lucky_shuffle.total_plays, 0);
      s.lucky_shuffle.ur_plus_hits = toNonNegInt(s.lucky_shuffle.ur_plus_hits, 0);
    }

    if (!isObj(s.login_bonus)) {
      s.login_bonus = { total_days: 0, cycle_day: 0, last_claim_date: null };
    } else {
      s.login_bonus.total_days = toNonNegInt(s.login_bonus.total_days, 0);
      s.login_bonus.cycle_day = Math.min(7, toNonNegInt(s.login_bonus.cycle_day, 0));
      if (typeof s.login_bonus.last_claim_date !== 'string') s.login_bonus.last_claim_date = null;
    }

    if (!isObj(s.missions)) {
      s.missions = {
        daily_date: today,
        daily_progress: {},
        daily_claimed: {},
        achievement_progress: {},
        achievement_claimed: {},
        dex_milestones_claimed: {}
      };
    } else {
      if (typeof s.missions.daily_date !== 'string') s.missions.daily_date = today;
      if (!isObj(s.missions.daily_progress)) s.missions.daily_progress = {};
      if (!isObj(s.missions.daily_claimed)) s.missions.daily_claimed = {};
      if (!isObj(s.missions.achievement_progress)) s.missions.achievement_progress = {};
      if (!isObj(s.missions.achievement_claimed)) s.missions.achievement_claimed = {};
      if (!isObj(s.missions.dex_milestones_claimed)) s.missions.dex_milestones_claimed = {};
    }

    if (!isObj(s.titles)) {
      s.titles = { unlocked: ['title_rookie'], equipped: { p1: 'title_rookie', p2: 'title_rookie' } };
    } else {
      if (!Array.isArray(s.titles.unlocked)) s.titles.unlocked = ['title_rookie'];
      if (!s.titles.unlocked.includes('title_rookie')) s.titles.unlocked.unshift('title_rookie');
      if (!isObj(s.titles.equipped)) s.titles.equipped = { p1: 'title_rookie', p2: 'title_rookie' };
      if (!has(TITLES_BY_ID, s.titles.equipped.p1)) s.titles.equipped.p1 = 'title_rookie';
      if (!has(TITLES_BY_ID, s.titles.equipped.p2)) s.titles.equipped.p2 = 'title_rookie';
    }

    if (!isObj(s.tower_profile)) {
      s.tower_profile = { best_floor: 0, total_clears: 0, discovered_relics: [], daily_history: {}, daily_rankings: [] };
    } else {
      s.tower_profile.best_floor = toNonNegInt(s.tower_profile.best_floor, 0);
      s.tower_profile.total_clears = toNonNegInt(s.tower_profile.total_clears, 0);
      if (!Array.isArray(s.tower_profile.discovered_relics)) s.tower_profile.discovered_relics = [];
      if (!isObj(s.tower_profile.daily_history)) s.tower_profile.daily_history = {};
      if (!Array.isArray(s.tower_profile.daily_rankings)) s.tower_profile.daily_rankings = [];
    }

    return s;
  }

  /** 日付が変わっていたらデイリーミッションを自動リセットする。変更があれば true。 */
  function syncDailyDate(state, date) {
    const today = formatDateKey(date);
    let changed = false;
    if (state.missions.daily_date !== today) {
      state.missions.daily_date = today;
      state.missions.daily_progress = {};
      state.missions.daily_claimed = {};
      changed = true;
    }
    // 当日の最初に選んだお題を固定する。保存形式は数値のみ。
    const progress = state.missions.daily_progress;
    if (!specialOptions[progress.specialIndex]) {
      const day = Math.floor(Date.parse(today + 'T00:00:00Z') / 86400000);
      const idx = ((day % specialOptions.length) + specialOptions.length) % specialOptions.length;
      progress.specialIndex = computeCollectionStats(state).bossCards ? idx : 2;
      changed = true;
    }

    if (state.lucky_shuffle.last_heart_reset_date !== today) {
      state.lucky_shuffle.last_heart_reset_date = today;
      state.lucky_shuffle.hearts = state.lucky_shuffle.max_hearts || 5;
      state.lucky_shuffle.free_rerolls_left = 3;
      changed = true;
    }
    return changed;
  }

  /** 報酬オブジェクトを state に加算（トランザクションの一部として保存は呼び出し側で行う）。 */
  function applyRewardToState(state, reward) {
    if (!isObj(reward)) return;
    if (reward.jewels) state.cross_jewels = toNonNegInt(state.cross_jewels + reward.jewels, 0);
    if (reward.tickets) state.tickets.normal = toNonNegInt(state.tickets.normal + reward.tickets, 0);
    if (reward.tenTickets) state.tickets.ten = toNonNegInt(state.tickets.ten + reward.tenTickets, 0);
    if (reward.ssrTickets) state.tickets.ssr = toNonNegInt(state.tickets.ssr + reward.ssrTickets, 0);
    if (reward.urTickets) state.tickets.ur = toNonNegInt(state.tickets.ur + reward.urTickets, 0);
    if (reward.shards) state.cross_shards = toNonNegInt(state.cross_shards + reward.shards, 0);
    if (reward.refillHearts) {
      state.lucky_shuffle.hearts = state.lucky_shuffle.max_hearts || 5;
    }
  }

  /** 称号を state.titles.unlocked に追加。新規解放なら true を返す。 */
  function grantTitleInState(state, titleId) {
    if (!titleId || !has(TITLES_BY_ID, titleId)) return false;
    if (state.titles.unlocked.includes(titleId)) return false;
    state.titles.unlocked.push(titleId);
    return true;
  }

  /* =========================================================
   * 5. ログインボーナス API: checkDailyLogin / claimDailyLogin
   * =======================================================*/
  function checkDailyLogin(date) {
    const state = loadState();
    const today = formatDateKey(date);
    const lb = state.login_bonus;
    const alreadyClaimedToday = lb.last_claim_date === today;
    const canClaim = !alreadyClaimedToday;
    const nextDay = (lb.cycle_day % 7) + 1;
    const reward = LOGIN_REWARDS[nextDay - 1];

    return {
      canClaim: canClaim,
      nextDay: nextDay,
      currentCycleDay: lb.cycle_day,
      totalDays: lb.total_days,
      lastClaimDate: lb.last_claim_date,
      reward: reward,
      alreadyClaimedToday: alreadyClaimedToday,
      date: today
    };
  }

  function claimDailyLogin(date) {
    const state = loadState();
    const today = formatDateKey(date);
    syncDailyDate(state, today);

    const lb = state.login_bonus;
    if (lb.last_claim_date === today) {
      return {
        ok: false,
        reason: 'already_claimed_today',
        day: lb.cycle_day,
        totalDays: lb.total_days,
        reward: null,
        state: {
          total_days: lb.total_days,
          cycle_day: lb.cycle_day,
          last_claim_date: lb.last_claim_date,
          cross_jewels: state.cross_jewels,
          cross_shards: state.cross_shards,
          tickets: Object.assign({}, state.tickets),
          hearts: state.lucky_shuffle.hearts
        }
      };
    }

    const day = (lb.cycle_day % 7) + 1;
    const reward = LOGIN_REWARDS[day - 1];
    lb.total_days = toNonNegInt(lb.total_days + 1, 1);
    lb.cycle_day = day;
    lb.last_claim_date = today;

    applyRewardToState(state, reward);
    persistState(state);

    return {
      ok: true,
      day: day,
      totalDays: lb.total_days,
      reward: reward,
      state: {
        total_days: lb.total_days,
        cycle_day: lb.cycle_day,
        last_claim_date: lb.last_claim_date,
        cross_jewels: state.cross_jewels,
        cross_shards: state.cross_shards,
        tickets: Object.assign({}, state.tickets),
        hearts: state.lucky_shuffle.hearts
      }
    };
  }

  /* =========================================================
   * 6. 進捗集計・称号自動判定
   * =======================================================*/
  function computeCollectionStats(state) {
    const collection = state.collection || {};
    const cardsById = getCardsById();
    const tribeCounts = Object.create(null);
    NORMAL_TRIBE_IDS.forEach((t) => { tribeCounts[t] = 0; });
    tribeCounts.fusion = 0;

    let totalOwned = 0;
    let legacyOwned = 0;
    let bossCards = 0;
    let urPlusOwned = 0;
    let lrOwned = 0;
    let kiraMaxCount = 0;

    Object.keys(collection).forEach((cardId) => {
      const entry = collection[cardId];
      if (!entry || entry.owned !== true) return;

      if (toNonNegInt(entry.kira_level, 1) >= 5) kiraMaxCount += 1;
      const card = has(cardsById, cardId) ? cardsById[cardId] : null;
      if (!card) return;
      const number = Number(card.number);
      if (!Number.isInteger(number) || number < 1 || number > 316) return;
      totalOwned++;
      if (number <= 306) legacyOwned++;
      if (card.category === 'boss') {
        bossCards++;
        return;
      }
      if (card.category === 'fusion' || card.tribe === 'fusion') {
        tribeCounts.fusion += 1;
      } else if (has(tribeCounts, card.tribe)) {
        tribeCounts[card.tribe] += 1;
      }
      if (card.rarity === 'UR' || card.rarity === 'LR') urPlusOwned += 1;
      if (card.rarity === 'LR') lrOwned += 1;
    });

    const bosses = state.boss_defeated || {};
    let uniqueBossClears = 0;
    let hardBossClears = 0;
    let extremeClears = 0;
    ALL_BOSS_IDS.forEach((bossId) => {
      const rec = bosses[bossId];
      if (!isObj(rec)) return;
      if (rec.cleared === true || toNonNegInt(rec.clear_count, 0) > 0) uniqueBossClears += 1;
      if (isExtreme(rec)) extremeClears++;
      if (isExtreme(rec) || rec.hard_cleared === true || toNonNegInt(rec.hard_clear_count, 0) > 0) hardBossClears += 1;
    });

    return {
      totalOwned, legacyOwned, bossCards, extremeClears,
      urPlusOwned: urPlusOwned,
      lrOwned: lrOwned,
      kiraMaxCount: kiraMaxCount,
      tribeCounts: tribeCounts,
      uniqueBossClears: uniqueBossClears,
      hardBossClears: hardBossClears
    };
  }

  function computeMetrics(state, colStats) {
    const ap = state.missions.achievement_progress || {};
    const st = state.stats || {};
    const tp = state.tower_profile || {};
    const ga = state.gacha || {};
    const ls = state.lucky_shuffle || {};

    const statWins = toNonNegInt(st.p1_wins, 0) + toNonNegInt(st.p2_wins, 0) +
      toNonNegInt(st.cpu_wins, 0) + toNonNegInt(st.coop_wins, 0);
    const dailyTowerDays = isObj(tp.daily_history) ? Object.keys(tp.daily_history).length : 0;
    const discoveredRelics = Array.isArray(tp.discovered_relics) ? new Set(tp.discovered_relics).size : 0;

    return {
      total_wins:         Math.max(toNonNegInt(ap.total_wins, 0), statWins),
      matches_played:     Math.max(toNonNegInt(ap.matches_played, 0), toNonNegInt(st.matches_played, 0)),
      evolutions_done:    Math.max(toNonNegInt(ap.evolutions_done, 0), toNonNegInt(st.evolutions_done, 0)),
      burst_wins:         Math.max(toNonNegInt(ap.burst_wins, 0), toNonNegInt(st.burst_wins, 0)),
      cpu_hard_wins:      Math.max(toNonNegInt(ap.cpu_hard_wins, 0), toNonNegInt(st.cpu_hard_wins, 0)),
      fusions_summoned:   Math.max(toNonNegInt(ap.fusions_summoned, 0), toNonNegInt(st.fusions_summoned, 0)),
      coop_wins:          Math.max(toNonNegInt(ap.coop_wins, 0), toNonNegInt(st.coop_wins, 0)),
      unique_boss_clears: colStats.uniqueBossClears,
      hard_boss_clears:   colStats.hardBossClears,
      boss_extreme:       Math.max(colStats.extremeClears, toNonNegInt(st.extreme_boss_clears, 0)),
      boss_cards:         colStats.bossCards,
      boss_summon:        Math.max(toNonNegInt(ap.boss_summon, 0), toNonNegInt(st.boss_cards_summoned, 0)),
      boss_clash:         Math.max(toNonNegInt(ap.boss_clash, 0), toNonNegInt(st.boss_clashes, 0)),
      overdrive:          Math.max(toNonNegInt(ap.overdrive, 0), toNonNegInt(st.overdrives_used, 0)),
      giant_kill:         Math.max(toNonNegInt(ap.giant_kill, 0), toNonNegInt(st.giant_killings, 0)),
      tower_best_floor:   Math.max(toNonNegInt(ap.tower_best_floor, 0), toNonNegInt(tp.best_floor, 0)),
      daily_tower_days:   Math.max(toNonNegInt(ap.daily_tower_days, 0), dailyTowerDays),
      discovered_relics:  Math.max(toNonNegInt(ap.discovered_relics, 0), discoveredRelics),
      owned_ur_plus:      Math.max(toNonNegInt(ap.owned_ur_plus, 0), colStats.urPlusOwned),
      owned_lr:           Math.max(toNonNegInt(ap.owned_lr, 0), colStats.lrOwned, toNonNegInt(ga.lr_obtained, 0)),
      kira_max_count:     Math.max(toNonNegInt(ap.kira_max_count, 0), colStats.kiraMaxCount),
      gacha_ten_pulls:    toNonNegInt(ap.gacha_ten_pulls, 0),
      gacha_total_pulls:  Math.max(toNonNegInt(ap.gacha_total_pulls, 0), toNonNegInt(ga.total_pulls, 0)),
      shuffle_plays:      Math.max(toNonNegInt(ap.shuffle_plays, 0), toNonNegInt(ls.total_plays, 0)),
      two_stage_upgrades: Math.max(toNonNegInt(ap.two_stage_upgrades, 0), toNonNegInt(ga.two_stage_upgrades, 0)),
      shuffle_ur_hits:    Math.max(toNonNegInt(ap.shuffle_ur_hits, 0), toNonNegInt(ls.ur_plus_hits, 0))
    };
  }

  /** 状態から条件を満たしている称号（特にボス撃破・演出・収集系）を解放し新規リストを返す。 */
  function evaluateAndUnlockTitles(state, colStats, metrics) {
    const newly = [];
    const unlock = (id) => {
      if (grantTitleInState(state, id)) newly.push(id);
    };

    // ボス撃破称号（boss_01〜boss_10 全10体）
    const bosses = state.boss_defeated || {};
    ALL_BOSS_IDS.forEach((bossId) => {
      const rec = bosses[bossId];
      if (isExtreme(rec)) unlock('title_boss_ex_' + bossId.slice(-2));
      if (isObj(rec) && (rec.cleared === true || toNonNegInt(rec.clear_count, 0) > 0)) {
        if (has(BOSS_TITLE_MAP, bossId)) unlock(BOSS_TITLE_MAP[bossId]);
      }
    });

    // 実績・演出直結称号
    if (metrics.total_wins >= 1) unlock('title_first_win');
    if (metrics.evolutions_done >= 10) unlock('title_evolve_pro');
    if (metrics.burst_wins >= 5) unlock('title_burst_hero');
    if (metrics.hard_boss_clears >= 1) unlock('title_hard_slayer');
    if (metrics.coop_wins >= 10) unlock('title_coop_bros');
    if (metrics.cpu_hard_wins >= 5) unlock('title_cpu_king');
    if (metrics.matches_played >= 50) unlock('title_battle_50');
    if (metrics.fusions_summoned >= 1) unlock('title_fusion_debut');
    if (metrics.fusions_summoned >= 20) unlock('title_fusion_20');
    if (colStats.tribeCounts.fusion >= 36) unlock('title_fusion_all');
    if (metrics.owned_lr >= 1) unlock('title_gacha_lucky');
    if (metrics.two_stage_upgrades >= 1) unlock('title_upgrade_star');
    if (metrics.shuffle_ur_hits >= 1) unlock('title_shuffle_ace');
    if (metrics.kira_max_count >= 1) unlock('title_kira_max');
    if (metrics.tower_best_floor >= 10) unlock('title_tower_clear');
    if (metrics.tower_best_floor >= 20) unlock('title_tower_20');
    if (metrics.tower_best_floor >= 30) unlock('title_tower_30');
    if (metrics.daily_tower_days >= 3) unlock('title_daily_hero');
    if (metrics.discovered_relics >= 12) unlock('title_relic_collector');
    if (colStats.totalOwned >= 100) unlock('title_dex_100');
    if (colStats.totalOwned >= 200) unlock('title_dex_200');
    if (colStats.totalOwned >= 316) unlock('title_dex_316');
    if (colStats.bossCards >= 10) unlock('title_boss_cards_all');
    if (metrics.boss_clash >= 3) unlock('title_boss_clash');
    if (metrics.overdrive >= 5) unlock('title_overdrive_king');
    if (colStats.legacyOwned >= 306) unlock('title_dex_306');

    if (colStats.tribeCounts.robo >= 30) unlock('title_tribe_robo');
    if (colStats.tribeCounts.dragon >= 30) unlock('title_tribe_dragon');
    if (colStats.tribeCounts.knight >= 30) unlock('title_tribe_knight');
    if (colStats.tribeCounts.dino >= 30) unlock('title_tribe_dino');
    if (colStats.tribeCounts.ninja >= 30) unlock('title_tribe_ninja');
    if (colStats.tribeCounts.space >= 30) unlock('title_tribe_space');
    if (NEW_TRIBE_IDS.some((t) => colStats.tribeCounts[t] >= 30)) unlock('title_tribe_new3');

    return newly;
  }

  function buildMissionSummaryFromState(state, date) {
    const today = formatDateKey(date);
    const colStats = computeCollectionStats(state);
    const metrics = computeMetrics(state, colStats);
    const dp = state.missions.daily_progress;
    const dc = state.missions.daily_claimed;
    const ac = state.missions.achievement_claimed;
    const dmc = state.missions.dex_milestones_claimed;

    // 1) デイリー（まず通常4件を評価し、達成数で daily_all_3 を自動計算）
    let otherCompletedCount = 0;
    const dailies = DAILY_MISSIONS.map((m) => {
      if (m.isMetaDaily) return null;
      const option = m.id === 'daily_special' ? specialOptions[dp.specialIndex] : null;
      const progress = Math.min(m.target, toNonNegInt(dp[m.id], 0));
      const completed = progress >= m.target;
      if (completed) otherCompletedCount += 1;
      const claimed = dc[m.id] === true;
      return {
        id: m.id,
        name: option ? option[1] : m.name,
        ...(option ? { variant: option[0] } : {}),
        icon: m.icon,
        progress: progress,
        target: m.target,
        completed: completed,
        claimed: claimed,
        claimable: completed && !claimed,
        reward: m.reward,
        titleId: null
      };
    });

    DAILY_MISSIONS.forEach((m, idx) => {
      if (!m.isMetaDaily) return;
      const progress = Math.min(m.target, Math.max(otherCompletedCount, toNonNegInt(dp[m.id], 0)));
      const completed = progress >= m.target;
      const claimed = dc[m.id] === true;
      dailies[idx] = {
        id: m.id,
        name: m.name,
        icon: m.icon,
        progress: progress,
        target: m.target,
        completed: completed,
        claimed: claimed,
        claimable: completed && !claimed,
        reward: m.reward,
        titleId: null
      };
    });

    // 2) 実績40種
    const achievements = ACHIEVEMENTS.map((a) => {
      const raw = toNonNegInt(metrics[a.metric], 0);
      const progress = Math.min(a.target, raw);
      const completed = raw >= a.target;
      const claimed = ac[a.id] === true;
      return {
        id: a.id,
        category: a.category,
        name: a.name,
        icon: a.icon,
        progress: progress,
        rawProgress: raw,
        target: a.target,
        completed: completed,
        claimed: claimed,
        claimable: completed && !claimed,
        reward: a.reward,
        titleId: a.titleId || null
      };
    });

    // 3) 図鑑マイルストーン
    const dexMilestones = DEX_MILESTONES.map((dm) => {
      let raw = 0;
      if (dm.id === 'dex_total_306') raw = colStats.legacyOwned;
      else if (dm.type === 'boss_cards') raw = colStats.bossCards;
      else if (dm.type === 'total') raw = colStats.totalOwned;
      else if (dm.type === 'tribe') raw = colStats.tribeCounts[dm.tribe] || 0;
      else if (dm.type === 'fusion') raw = colStats.tribeCounts.fusion || 0;
      else if (dm.type === 'boss') raw = colStats.uniqueBossClears;
      const progress = Math.min(dm.target, raw);
      const completed = raw >= dm.target;
      const claimed = dmc[dm.id] === true;
      return {
        id: dm.id,
        type: dm.type,
        tribe: dm.tribe || null,
        name: dm.name,
        icon: dm.icon,
        progress: progress,
        rawProgress: raw,
        target: dm.target,
        completed: completed,
        claimed: claimed,
        claimable: completed && !claimed,
        reward: dm.reward,
        titleId: dm.titleId || null
      };
    });

    const dailyClaimableCount = dailies.filter((x) => x.claimable).length;
    const achievementClaimableCount = achievements.filter((x) => x.claimable).length;
    const dexClaimableCount = dexMilestones.filter((x) => x.claimable).length;

    return {
      date: today,
      claimableCount: dailyClaimableCount + achievementClaimableCount + dexClaimableCount,
      dailyClaimableCount: dailyClaimableCount,
      achievementClaimableCount: achievementClaimableCount,
      dexClaimableCount: dexClaimableCount,
      dailies: dailies,
      achievements: achievements,
      dexMilestones: dexMilestones
    };
  }

  /* =========================================================
   * 7. ミッション・イベント記録 API
   *    recordEvent / getMissionSummary / claimAllMissions
   * =======================================================*/
  function bumpDaily(state, id, delta) {
    const dp = state.missions.daily_progress;
    dp[id] = toNonNegInt((dp[id] || 0) + (delta || 1), 0);
  }

  function bumpAch(state, key, delta) {
    const ap = state.missions.achievement_progress;
    ap[key] = toNonNegInt((ap[key] || 0) + (delta || 1), 0);
  }

  function setAchMax(state, key, value) {
    const ap = state.missions.achievement_progress;
    ap[key] = Math.max(toNonNegInt(ap[key], 0), toNonNegInt(value, 0));
  }

  function isExtreme(rec) {
    return rec && (rec.extreme_cleared || rec.extreme_clear_count > 0);
  }

  /**
   * 各種ゲーム内イベントを記録し、デイリー・実績・称号を更新して保存する。
   * 対応 eventType:
   *   battle_end, evolve, fusion, gacha_pull, lucky_shuffle,
   *   tower_floor, card_acquired, kira_up, boss_clear
   */
  function recordEvent(eventType, payload) {
    const p = isObj(payload) ? payload : {};
    const state = loadState();
    const today = formatDateKey(p.date);
    syncDailyDate(state, today);

    const ap = state.missions.achievement_progress;
    const before = buildMissionSummaryFromState(state, today);
    const special = specialOptions[state.missions.daily_progress.specialIndex][0];
    const advance = (kind, count) => {
      if (!count) return;
      bumpAch(state, kind, count);
      if (special === kind + '_1') bumpDaily(state, 'daily_special', count);
    };

    // 戦績は記録済み。ここではミッション専用の進み具合だけを更新する。
    switch (eventType) {
      case 'battle_end':
        bumpDaily(state, 'daily_play_1', 1);
        if (p.mode === 'tower') bumpDaily(state, 'daily_tower_1', 1);
        if (p.mode === 'coop' && special === 'coop_play_1') bumpDaily(state, 'daily_special', 1);
        if (p.evolutions > 0) bumpDaily(state, 'daily_evolve_1', toNonNegInt(Number(p.evolutions), 0));
        advance('boss_summon', toNonNegInt(Number(p.bossSummons ?? p.bossCardsSummoned ?? p.bossSummoned), 0));
        advance('boss_clash', toNonNegInt(Number(p.bossClashes ?? p.bossClash), 0));
        advance('overdrive', toNonNegInt(Number(p.overdrives ?? p.overdrivesUsed ?? p.usedOverdrive ?? p.overdrive), 0));
        advance('giant_kill', toNonNegInt(Number(p.giantKills ?? p.giantKillings ?? p.giantKill), 0));
        if (special === 'overdrive_1' && (p.usedBurst || p.burstWin || p.usedOverdrive)) bumpDaily(state, 'daily_special', 1);
        break;
      case 'boss_summon':
      case 'boss_clash':
      case 'overdrive':
      case 'giant_kill':
      case 'giant_killing':
        advance(eventType === 'giant_killing' ? 'giant_kill' : eventType, Math.max(1, toNonNegInt(p.count, 1)));
        break;
      case 'burst':
        if (special === 'overdrive_1') bumpDaily(state, 'daily_special', 1);
        break;
      case 'evolve':
        bumpDaily(state, 'daily_evolve_1', Math.max(1, toNonNegInt(p.count, 1)));
        break;
      case 'fusion':
      case 'boss_clear':
        break;

      case 'gacha_pull': {
        const count = Math.max(1, toNonNegInt(p.count, 1));
        bumpDaily(state, 'daily_gacha_1', 1);
        const nextPulls = Math.max(toNonNegInt(ap.gacha_total_pulls, 0) + count, toNonNegInt(state.gacha.total_pulls, 0));
        ap.gacha_total_pulls = nextPulls;
        if (state.gacha.total_pulls < nextPulls) state.gacha.total_pulls = nextPulls;
        if (p.isTenPull === true || count >= 10) {
          bumpAch(state, 'gacha_ten_pulls', 1);
        }

        let gotLr = p.gotLr === true;
        let gotUr = p.gotUr === true;
        let twoStage = p.twoStageUpgrade === true;
        if (Array.isArray(p.pulledCards)) {
          p.pulledCards.forEach((item) => {
            if (!isObj(item)) return;
            const r = item.rarity || item.actualRarity;
            if (r === 'LR') gotLr = true;
            if (r === 'UR' || r === 'LR') gotUr = true;
            if (item.presentation && item.presentation.upgradeSteps >= 2) twoStage = true;
          });
        }
        if (gotUr) setAchMax(state, 'owned_ur_plus', 1);
        if (gotLr) {
          setAchMax(state, 'owned_lr', 1);
          state.gacha.lr_obtained = Math.max(1, toNonNegInt(state.gacha.lr_obtained, 0));
        }
        if (twoStage) {
          bumpAch(state, 'two_stage_upgrades', 1);
          state.gacha.two_stage_upgrades = Math.max(
            toNonNegInt(ap.two_stage_upgrades, 0),
            toNonNegInt(state.gacha.two_stage_upgrades, 0)
          );
        }
        break;
      }

      case 'lucky_shuffle': {
        bumpDaily(state, 'daily_gacha_1', 1);
        const nextPlays = Math.max(toNonNegInt(ap.shuffle_plays, 0) + 1, toNonNegInt(state.lucky_shuffle.total_plays, 0));
        ap.shuffle_plays = nextPlays;
        if (state.lucky_shuffle.total_plays < nextPlays) state.lucky_shuffle.total_plays = nextPlays;

        const r = p.pickedRarity || p.rarity;
        if (p.gotUrPlus === true || r === 'UR' || r === 'LR') {
          bumpAch(state, 'shuffle_ur_hits', 1);
          state.lucky_shuffle.ur_plus_hits = Math.max(
            toNonNegInt(ap.shuffle_ur_hits, 0),
            toNonNegInt(state.lucky_shuffle.ur_plus_hits, 0)
          );
          setAchMax(state, 'owned_ur_plus', 1);
          if (r === 'LR') setAchMax(state, 'owned_lr', 1);
        }
        break;
      }

      case 'tower_floor': {
        bumpDaily(state, 'daily_tower_1', 1);
        const floor = toNonNegInt(p.floor, 0);
        if (floor > 0) {
          setAchMax(state, 'tower_best_floor', floor);
          if (state.tower_profile.best_floor < floor) state.tower_profile.best_floor = floor;
        }
        if (p.cleared === true && floor >= 10) {
          state.tower_profile.total_clears = toNonNegInt(state.tower_profile.total_clears + 1, 1);
        }
        if (p.isDaily === true) {
          const dayKey = formatDateKey(p.dailyDate || p.date);
          if (!state.tower_profile.daily_history[dayKey]) {
            state.tower_profile.daily_history[dayKey] = { played: true, bestFloor: floor };
          } else if (isObj(state.tower_profile.daily_history[dayKey])) {
            state.tower_profile.daily_history[dayKey].bestFloor = Math.max(
              toNonNegInt(state.tower_profile.daily_history[dayKey].bestFloor, 0),
              floor
            );
          }
          setAchMax(state, 'daily_tower_days', Object.keys(state.tower_profile.daily_history).length);
        }
        const addRelic = (rid) => {
          if (typeof rid === 'string' && rid && !state.tower_profile.discovered_relics.includes(rid)) {
            state.tower_profile.discovered_relics.push(rid);
          }
        };
        if (typeof p.relicId === 'string') addRelic(p.relicId);
        if (Array.isArray(p.discoveredRelics)) p.discoveredRelics.forEach(addRelic);
        setAchMax(state, 'discovered_relics', state.tower_profile.discovered_relics.length);
        break;
      }

      case 'card_acquired': {
        const cardsById = getCardsById();
        const card = (typeof p.cardId === 'string' && has(cardsById, p.cardId)) ? cardsById[p.cardId] : null;
        const rarity = p.rarity || (card ? card.rarity : null);
        if (rarity === 'UR' || rarity === 'LR') setAchMax(state, 'owned_ur_plus', 1);
        if (rarity === 'LR') setAchMax(state, 'owned_lr', 1);
        if (toNonNegInt(p.kiraLevel, 0) >= 5) {
          setAchMax(state, 'kira_max_count', Math.max(1, toNonNegInt(ap.kira_max_count, 0)));
        }
        break;
      }

      case 'kira_up': {
        const lv = toNonNegInt(p.newKiraLevel != null ? p.newKiraLevel : p.kiraLevel, 0);
        if (lv >= 5) {
          const colNow = computeCollectionStats(state);
          setAchMax(state, 'kira_max_count', Math.max(1, colNow.kiraMaxCount));
        }
        break;
      }

      default:
        return { ok: false, reason: 'unknown_event', eventType: eventType, newlyUnlockedTitles: [], newlyCompletedMissions: [], claimableCount: 0 };
    }

    const colStats = computeCollectionStats(state);
    const metrics = computeMetrics(state, colStats);
    const newlyUnlockedTitles = evaluateAndUnlockTitles(state, colStats, metrics);
    const summary = buildMissionSummaryFromState(state, today);
    const newlyCompletedMissions = [];
    for (const group of ['dailies', 'achievements', 'dexMilestones']) {
      summary[group].forEach(({ id, name, icon, reward, claimable }, index) => {
        if (claimable && !before[group][index].completed) {
          newlyCompletedMissions.push({ id, name, icon, reward });
        }
      });
    }
    persistState(state);
    return {
      ok: true,
      eventType: eventType,
      newlyUnlockedTitles: newlyUnlockedTitles,
      newlyCompletedMissions,
      claimableCount: summary.claimableCount
    };
  }

  function getMissionSummary(date) {
    const state = loadState();
    const changed = syncDailyDate(state, date);
    if (changed) persistState(state);
    return buildMissionSummaryFromState(state, date);
  }

  /**
   * デイリー・実績・図鑑マイルストーンの未受取を1回のトランザクションで一括付与・称号解放・保存。
   */
  function claimAllMissions(date) {
    const state = loadState();
    const today = formatDateKey(date);
    syncDailyDate(state, today);

    const summary = buildMissionSummaryFromState(state, today);
    const totals = { jewels: 0, tickets: 0, tenTickets: 0, ssrTickets: 0, urTickets: 0, shards: 0 };
    const claimedIds = [];
    const newlyUnlockedTitles = [];

    const addReward = (reward) => {
      if (!isObj(reward)) return;
      totals.jewels += toNonNegInt(reward.jewels, 0);
      totals.tickets += toNonNegInt(reward.tickets, 0);
      totals.tenTickets += toNonNegInt(reward.tenTickets, 0);
      totals.ssrTickets += toNonNegInt(reward.ssrTickets, 0);
      totals.urTickets += toNonNegInt(reward.urTickets, 0);
      totals.shards += toNonNegInt(reward.shards, 0);
    };

    const claimList = (items, claimedMap) => {
      items.forEach((item) => {
        if (!item.claimable) return;
        claimedMap[item.id] = true;
        claimedIds.push(item.id);
        addReward(item.reward);
        if (item.titleId && grantTitleInState(state, item.titleId)) {
          newlyUnlockedTitles.push(item.titleId);
        }
      });
    };

    claimList(summary.dailies, state.missions.daily_claimed);
    claimList(summary.achievements, state.missions.achievement_claimed);
    claimList(summary.dexMilestones, state.missions.dex_milestones_claimed);

    // 状態全体から取りこぼし称号があれば同時解放
    const colStats = computeCollectionStats(state);
    const metrics = computeMetrics(state, colStats);
    evaluateAndUnlockTitles(state, colStats, metrics).forEach((tid) => {
      if (!newlyUnlockedTitles.includes(tid)) newlyUnlockedTitles.push(tid);
    });

    if (claimedIds.length > 0 || newlyUnlockedTitles.length > 0) {
      applyRewardToState(state, totals);
      persistState(state);
    }

    return {
      ok: true,
      claimedCount: claimedIds.length,
      claimedIds: claimedIds,
      totalRewards: Object.assign({}, totals),
      newlyUnlockedTitles: newlyUnlockedTitles,
      // §6.2 互換のフラット参照
      jewels: totals.jewels,
      tickets: totals.tickets,
      ssrTickets: totals.ssrTickets,
      urTickets: totals.urTickets,
      shards: totals.shards,
      unlockedTitles: newlyUnlockedTitles.slice()
    };
  }

  /* =========================================================
   * 8. 称号装備 API: equipTitle / unlockTitle / getTitlesState
   * =======================================================*/
  function equipTitle(side, titleId) {
    if (side !== 'p1' && side !== 'p2') {
      return { ok: false, reason: 'invalid_side' };
    }
    if (typeof titleId !== 'string' || !has(TITLES_BY_ID, titleId)) {
      return { ok: false, reason: 'unknown_title' };
    }
    const state = loadState();
    if (!state.titles.unlocked.includes(titleId)) {
      return { ok: false, reason: 'title_locked' };
    }
    state.titles.equipped[side] = titleId;
    persistState(state);
    return {
      ok: true,
      side: side,
      titleId: titleId,
      title: TITLES_BY_ID[titleId],
      displayName: getTitleName(titleId),
      equipped: Object.assign({}, state.titles.equipped)
    };
  }

  function unlockTitle(titleId) {
    if (typeof titleId !== 'string' || !has(TITLES_BY_ID, titleId)) {
      return { ok: false, reason: 'unknown_title', isNew: false };
    }
    const state = loadState();
    const isNew = grantTitleInState(state, titleId);
    if (isNew) persistState(state);
    return { ok: true, isNew: isNew, titleId: titleId, displayName: getTitleName(titleId) };
  }

  function getTitlesState() {
    const state = loadState();
    const col = computeCollectionStats(state);
    if (evaluateAndUnlockTitles(state, col, computeMetrics(state, col)).length) persistState(state);
    const unlockedSet = new Set(state.titles.unlocked);
    return {
      unlocked: state.titles.unlocked.slice(),
      equipped: Object.assign({}, state.titles.equipped),
      items: TITLES.map((t) => Object.assign({}, t, {
        displayName: getTitleName(t.id),
        unlocked: unlockedSet.has(t.id),
        equippedP1: state.titles.equipped.p1 === t.id,
        equippedP2: state.titles.equipped.p2 === t.id
      }))
    };
  }

  /* =========================================================
   * 9. 1タップ「おまかせ強化」: upgradeDeck(cardIds, ownedMap)
   * =======================================================*/
  function normalizeOwnedMap(ownedMap) {
    if (isObj(ownedMap)) return ownedMap;
    if (Array.isArray(ownedMap)) {
      const out = {};
      ownedMap.forEach((id) => {
        if (typeof id === 'string') out[id] = { owned: true, kira_level: 1, count: 1 };
      });
      return out;
    }
    if (BCB.Save && typeof BCB.Save.getOwnedMap === 'function') {
      return BCB.Save.getOwnedMap();
    }
    return loadState().collection || {};
  }

  function getKiraLevel(cardId, owned) {
    const entry = has(owned, cardId) ? owned[cardId] : null;
    if (!isObj(entry)) return 1;
    const lv = Math.floor(Number(entry.kira_level) || 1);
    return Math.min(5, Math.max(1, lv));
  }

  function getDisplayPowerWithKira(card, owned) {
    const lv = getKiraLevel(card.id, owned);
    const bonusTable = (card && card.category === 'boss') ? BOSS_KIRA_POWER_BONUS : KIRA_POWER_BONUS;
    return (card.power || 0) + (bonusTable[lv] || 0);
  }

  function estimateSkillBonus(card) {
    if (!card || !isObj(card.skill)) return 0;
    const sid = card.skill.id;
    const params = isObj(card.skill.params) ? card.skill.params : {};
    let score = 0;
    if (typeof params.bonus_power === 'number') score += params.bonus_power * 0.7;
    switch (sid) {
      case 'double_strike':
      case 'double_strike_pierce':
      case 'double_strike_absorb':
      case 'double_strike_energy':
        score += 110;
        break;
      case 'barrier':
      case 'counter':
      case 'absorb':
      case 'pierce':
      case 'tribe_bond':
      case 'element_shift':
      case 'power_drain':
      case 'revenge_strike':
      case 'phantom_echo':
        score += 80;
        break;
      case 'energy_boost':
      case 'draw_plus':
      case 'burst_charge':
        score += 65;
        break;
      case 'power_burst':
        if (typeof params.bonus_power !== 'number') score += 105;
        break;
      default:
        break;
    }
    return score;
  }

  function costBucket(cost) {
    if (cost <= 2) return 'low';
    if (cost === 3) return 'mid';
    return 'high';
  }

  /** デッキ内の進化つながり（直系ペア数 + 種族内レアリティ段数）を計測。 */
  function analyzeEvolutionLinks(cards) {
    const idSet = new Set(cards.map((c) => c.id));
    let directPairs = 0;
    const tribeRanks = Object.create(null);

    cards.forEach((c) => {
      if (c.evolution && c.evolution.next_id && idSet.has(c.evolution.next_id)) {
        directPairs += 1;
      }
      if (!tribeRanks[c.tribe]) tribeRanks[c.tribe] = new Set();
      const rank = has(RARITY_RANK, c.rarity) ? RARITY_RANK[c.rarity] : 0;
      tribeRanks[c.tribe].add(rank);
    });

    let tribeSteps = 0;
    Object.keys(tribeRanks).forEach((t) => {
      if (tribeRanks[t].size > 1) tribeSteps += tribeRanks[t].size - 1;
    });

    return {
      directPairs: directPairs,
      tribeSteps: tribeSteps,
      totalLinks: directPairs + tribeSteps
    };
  }

  function evaluateDeckForUpgrade(cards, owned, coreTribes) {
    const evo = analyzeEvolutionLinks(cards);
    const elementCounts = Object.create(null);
    let powerSum = 0;
    let skillSum = 0;
    let coreTribeCount = 0;

    cards.forEach((c) => {
      powerSum += getDisplayPowerWithKira(c, owned);
      skillSum += estimateSkillBonus(c);
      if (coreTribes.includes(c.tribe)) coreTribeCount += 1;
      elementCounts[c.element] = (elementCounts[c.element] || 0) + 1;
    });

    // 極端な単色偏りだけ軽く抑える
    let elementPenalty = 0;
    Object.keys(elementCounts).forEach((el) => {
      if (elementCounts[el] > 5) elementPenalty += (elementCounts[el] - 5) * 35;
    });

    return powerSum + skillSum + evo.directPairs * 180 + evo.tribeSteps * 90 + coreTribeCount * 55 - elementPenalty;
  }

  function avgDisplayPower(cards, owned) {
    if (!cards.length) return 0;
    const total = cards.reduce((sum, c) => sum + getDisplayPowerWithKira(c, owned), 0);
    return Math.round(total / cards.length);
  }

  function avgKira(cards, owned) {
    if (!cards.length) return 1;
    const total = cards.reduce((sum, c) => sum + getKiraLevel(c.id, owned), 0);
    return Math.round((total / cards.length) * 10) / 10;
  }

  const playable = c => c && (c.category === 'normal' || c.category === 'boss');
  const isBoss = c => c.category === 'boss';
  const bossLimitMessage = 'ボスカードは 2まい まで だよ！';

  function upgradeDeck(cardIds, ownedMap) {
    const cardsById = getCardsById();
    if (!Array.isArray(cardIds) || cardIds.length === 0) {
      return {
        ok: false,
        reason: 'invalid_deck',
        changed: false,
        beforeAvgPower: 0,
        afterAvgPower: 0,
        changes: [],
        upgradedCards: []
      };
    }

    const baseCards = cardIds
      .map((id) => (has(cardsById, id) ? cardsById[id] : null))
      .filter(playable);

    if (baseCards.length === 0) {
      return {
        ok: false,
        reason: 'no_valid_cards',
        changed: false,
        beforeAvgPower: 0,
        afterAvgPower: 0,
        changes: [],
        upgradedCards: cardIds.slice()
      };
    }

    if (baseCards.filter(isBoss).length > 2) {
      return {
        ok: false,
        reason: 'too_many_boss_cards',
        message: bossLimitMessage,
        changed: false,
        beforeAvgPower: 0,
        afterAvgPower: 0,
        changes: [],
        upgradedCards: []
      };
    }
    const owned = normalizeOwnedMap(ownedMap);
    const ownedPool = getCards().filter((c) =>
      playable(c) && has(owned, c.id) && owned[c.id] && owned[c.id].owned !== false
    );

    // 主力種族 TOP2 を抽出
    const tribeCounts = Object.create(null);
    baseCards.forEach((c) => {
      tribeCounts[c.tribe] = (tribeCounts[c.tribe] || 0) + 1;
    });
    const coreTribes = Object.keys(tribeCounts)
      .sort((a, b) => tribeCounts[b] - tribeCounts[a])
      .slice(0, 2);

    const initialLowCount = baseCards.filter((c) => c.cost <= 2).length;
    const minLowRequired = Math.min(baseCards.length, Math.max(4, initialLowCount));
    const initialHighCount = baseCards.filter((c) => c.cost >= 4).length;
    const initialCoreCount = baseCards.filter((c) => coreTribes.includes(c.tribe)).length;

    const beforeAvgPower = avgDisplayPower(baseCards, owned);
    const beforeEvo = analyzeEvolutionLinks(baseCards);
    const beforeAvgKira = avgKira(baseCards, owned);

    const working = baseCards.slice();
    const workingBossIds = new Set(working.map((c) => c.id));
    const bosses = ownedPool.filter((c) => isBoss(c) && !workingBossIds.has(c.id))
      .sort((a, b) => getDisplayPowerWithKira(b, owned) - getDisplayPowerWithKira(a, owned));
    const bossSlotsLeft = Math.max(0, 2 - working.filter(isBoss).length);
    const replaceOrder = (c) => (c.cost >= 4 ? 0 : (c.cost === 3 ? 1 : 2));
    for (const boss of bosses.slice(0, bossSlotsLeft)) {
      const choices = working.filter((c) => !isBoss(c));
      if (!choices.length) break;
      choices.sort((a, b) => replaceOrder(a) - replaceOrder(b) ||
        getDisplayPowerWithKira(a, owned) - getDisplayPowerWithKira(b, owned));
      working[working.indexOf(choices[0])] = boss;
    }

    const lowAfterBoss = working.filter((c) => c.cost <= 2).length;
    const minLowAfterBoss = Math.min(lowAfterBoss, Math.min(initialLowCount, minLowRequired));
    const maxHighAllowed = Math.max(3, initialHighCount, working.filter((c) => c.cost >= 4).length);
    const minCoreAfterBoss = Math.min(initialCoreCount, working.filter((c) => coreTribes.includes(c.tribe)).length);
    let currentScore = evaluateDeckForUpgrade(working, owned, coreTribes);

    // 最大デッキ枚数回、最も評価を上げる1枚差し替えを反復適用
    for (let iter = 0; iter < working.length; iter++) {
      const inDeckIds = new Set(working.map((c) => c.id));
      const candidates = ownedPool.filter((c) => !isBoss(c) && !inDeckIds.has(c.id));
      if (candidates.length === 0) break;

      let bestMove = null;
      let bestScore = currentScore;

      for (let idx = 0; idx < working.length; idx++) {
        const oldCard = working[idx];
        if (isBoss(oldCard)) continue;
        const oldBucket = costBucket(oldCard.cost);

        for (let j = 0; j < candidates.length; j++) {
          const cand = candidates[j];

          // コスト帯を保つ（同バケットまたはコスト差1以内）
          const candBucket = costBucket(cand.cost);
          if (candBucket !== oldBucket && Math.abs(cand.cost - oldCard.cost) > 1) continue;

          // 低コスト枚数・高コスト上限の保護
          const next = working.slice();
          next[idx] = cand;
          const nextLow = next.filter((c) => c.cost <= 2).length;
          const nextHigh = next.filter((c) => c.cost >= 4).length;
          if (nextLow < minLowAfterBoss) continue;
          if (lowAfterBoss >= 4 && nextLow < 4) continue;
          if (nextHigh > maxHighAllowed) continue;

          // 主力種族TOP2の維持（元より減らさない）
          const nextCore = next.filter((c) => coreTribes.includes(c.tribe)).length;
          if (nextCore < minCoreAfterBoss) continue;

          const score = evaluateDeckForUpgrade(next, owned, coreTribes);
          if (score > bestScore + 1) {
            bestScore = score;
            bestMove = { idx: idx, cand: cand };
          }
        }
      }

      if (!bestMove) break;
      working[bestMove.idx] = bestMove.cand;
      currentScore = bestScore;
    }

    // 元デッキとの正味差分を抽出
    const changes = [];
    for (let i = 0; i < baseCards.length; i++) {
      if (baseCards[i].id === working[i].id) continue;
      const beforeCard = baseCards[i];
      const afterCard = working[i];
      const beforePow = getDisplayPowerWithKira(beforeCard, owned);
      const afterPow = getDisplayPowerWithKira(afterCard, owned);
      const beforeKira = getKiraLevel(beforeCard.id, owned);
      const afterKira = getKiraLevel(afterCard.id, owned);

      let reason = 'パワーアップ';
      if (isBoss(afterCard) && !isBoss(beforeCard)) {
        reason = 'ボスカード とうにゅう！';
      } else if (afterKira > beforeKira && afterPow - beforePow <= 100) {
        reason = 'キラレベルアップ';
      } else if (afterPow <= beforePow) {
        reason = 'しんかつながりアップ';
      }

      changes.push({
        index: i,
        removedId: beforeCard.id,
        removedName: beforeCard.name,
        removedPower: beforePow,
        removedKira: beforeKira,
        addedId: afterCard.id,
        addedName: afterCard.name,
        addedPower: afterPow,
        addedKira: afterKira,
        powerDelta: afterPow - beforePow,
        reason: reason
      });
    }

    const afterAvgPower = avgDisplayPower(working, owned);
    const afterEvo = analyzeEvolutionLinks(working);
    const afterAvgKira = avgKira(working, owned);
    const powerDiff = afterAvgPower - beforeAvgPower;
    const evoDiff = afterEvo.totalLinks - beforeEvo.totalLinks;

    const parts = [];
    if (powerDiff > 0) parts.push('パワーへいきん +' + powerDiff + '！');
    if (evoDiff > 0) parts.push('しんかつながり +' + evoDiff + '！');
    if (afterAvgKira > beforeAvgKira) parts.push('キラレベルアップ！');
    const summaryText = changes.length === 0
      ? 'いまの デッキが ばっちり さいきょう だよ！'
      : (parts.length ? parts.join(' ') : changes.length + 'まいを つよく したよ！');

    return {
      ok: true,
      changed: changes.length > 0,
      beforeAvgPower: beforeAvgPower,
      afterAvgPower: afterAvgPower,
      powerDiff: powerDiff,
      beforeEvoLinks: beforeEvo.totalLinks,
      afterEvoLinks: afterEvo.totalLinks,
      evoDiff: evoDiff,
      beforeAvgKira: beforeAvgKira,
      afterAvgKira: afterAvgKira,
      coreTribes: coreTribes,
      changes: changes,
      upgradedCards: working.map((c) => c.id),
      summaryText: summaryText
    };
  }

  /* =========================================================
   * 10. オフライン共有用デッキコード
   *     encodeDeckCode / decodeDeckCode
   *     形式: BCB2-XXXX-XXXX-XXXX-XXXX-XXXX
   *     100bit = バージョン4bit(2) + 9bit×10枚(昇順) + CRC-6(6bit)
   * =======================================================*/

  /** CRC-6-ITU（生成多項式 x^6 + x + 1 = 0x03、非ゼロ初期値 0x2A）。6bit以下のバースト誤りを100%検出。 */
  function computeCrc6(bits, length) {
    let crc = 0x2A; // 101010b（全0ペイロードや先頭0抜けの検出性を高める）
    for (let i = 0; i < length; i++) {
      const msb = (crc >> 5) & 1;
      const bit = bits[i] & 1;
      crc = ((crc << 1) & 0x3F) ^ ((msb ^ bit) ? 0x03 : 0);
    }
    return crc & 0x3F;
  }

  function writeBits(bits, offset, value, width) {
    for (let i = width - 1; i >= 0; i--) {
      bits[offset + (width - 1 - i)] = (value >> i) & 1;
    }
  }

  function readBits(bits, offset, width) {
    let val = 0;
    for (let i = 0; i < width; i++) {
      val = (val << 1) | (bits[offset + i] & 1);
    }
    return val;
  }

  /** 全角英数→半角、大文字化、ハイフン・空白類除去 */
  function normalizeDeckCodeInput(raw) {
    if (typeof raw !== 'string') return '';
    // 全角英数字を半角へ
    let s = raw.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)
    );
    s = s.toUpperCase();
    // 空白・各種ハイフン・ダッシュ・長音を除去
    s = s.replace(/[\s\-‐‑‒–—―−－ー_]/g, '');
    return s;
  }

  function encodeDeckCode(cardIds) {
    const fail = (reason, message) => ({ ok: false, reason: reason, message: message, code: null });
    if (!Array.isArray(cardIds) || cardIds.length !== DECK_SIZE) {
      return fail('need_10_cards', 'カードが 10まい そろっていないよ！');
    }
    if (new Set(cardIds).size !== DECK_SIZE) {
      return fail('duplicate_card', 'おなじ カードは 2まい いれられないよ！');
    }

    const cardsById = getCardsById();
    let bossCount = 0;
    const pairs = [];
    for (let i = 0; i < cardIds.length; i++) {
      const id = cardIds[i];
      if (typeof id !== 'string' || !has(cardsById, id)) {
        return fail('unknown_card', 'しらない カードが まじっているよ！');
      }
      const card = cardsById[id];
      if (isBoss(card) && ++bossCount > 2) return fail('too_many_boss_cards', bossLimitMessage);
      if (!playable(card)) {
        return fail('not_normal_card', 'ごうたいカードは デッキコードに いれられないよ！');
      }
      const num = parseInt(card.number, 10);
      if (!Number.isInteger(num) || num < 1 || num > 511) {
        return fail('invalid_card_number', 'カードばんごうが ただしくないよ！');
      }
      pairs.push({ id: id, num: num });
    }

    // 図鑑番号で昇順ソート
    pairs.sort((a, b) => a.num - b.num);

    // 100ビット配列を構築（4 + 9*10 + 6 = 100）
    const bits = new Uint8Array(100);
    writeBits(bits, 0, DECK_CODE_VERSION, 4);
    for (let i = 0; i < DECK_SIZE; i++) {
      writeBits(bits, 4 + i * 9, pairs[i].num, 9);
    }
    const crc = computeCrc6(bits, 94);
    writeBits(bits, 94, crc, 6);

    // 5ビット×20文字にエンコード
    let body = '';
    for (let i = 0; i < 20; i++) {
      const idx = readBits(bits, i * 5, 5);
      body += DECK_CODE_ALPHABET[idx];
    }

    const grouped = [
      DECK_CODE_PREFIX,
      body.slice(0, 4),
      body.slice(4, 8),
      body.slice(8, 12),
      body.slice(12, 16),
      body.slice(16, 20)
    ].join('-');

    return {
      ok: true,
      code: grouped,
      normalizedCardIds: pairs.map((p) => p.id)
    };
  }

  /** 未所持カードを同コスト帯・同種族/属性優先の所持カードで代替して10枚デッキを作る。 */
  function buildSuggestedCards(decodedIds, ownedNormalIds) {
    const cardsById = getCardsById();
    const ownedList = Array.isArray(ownedNormalIds)
      ? ownedNormalIds
      : (BCB.Save && typeof BCB.Save.getOwnedDeckableIds === 'function'
        ? BCB.Save.getOwnedDeckableIds()
        : (BCB.Save && typeof BCB.Save.getOwnedNormalIds === 'function'
          ? BCB.Save.getOwnedNormalIds()
          : getCards().filter((c) => c.category === 'normal' && c.starter_owned).map((c) => c.id)));
    const ownedSet = new Set(ownedList);

    const missingIds = decodedIds.filter((id) => !ownedSet.has(id));
    if (missingIds.length === 0) {
      return { missingIds: [], suggestedCards: decodedIds.slice() };
    }

    const result = [];
    const used = new Set();

    // まず所持しているカードを確定
    decodedIds.forEach((id) => {
      if (ownedSet.has(id) && !used.has(id)) {
        result.push(id);
        used.add(id);
      }
    });

    // 所持カード候補プール
    const ownedCards = ownedList
      .map((id) => (has(cardsById, id) ? cardsById[id] : null))
      .filter(playable);

    // 未所持枠ごとに最も近い所持カードを選出
    missingIds.forEach((missId) => {
      const target = has(cardsById, missId) ? cardsById[missId] : null;
      const full = result.filter(id => isBoss(cardsById[id])).length >= 2;
      const available = ownedCards.filter(c => !used.has(c.id) && !(full && isBoss(c)));
      if (available.length === 0) return;

      let best = available[0];
      let bestScore = -Infinity;
      available.forEach((cand) => {
        let score = 0;
        if (target) {
          const costDiff = Math.abs(cand.cost - target.cost);
          score -= costDiff * 400;
          if (costBucket(cand.cost) === costBucket(target.cost)) score += 200;
          if (cand.tribe === target.tribe) score += 260;
          if (cand.element === target.element) score += 120;
          score -= Math.abs((cand.power || 0) - (target.power || 0)) * 0.25;
        }
        score += (cand.power || 0) * 0.1;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      });

      result.push(best.id);
      used.add(best.id);
    });

    return {
      missingIds: missingIds,
      suggestedCards: result
    };
  }

  function decodeDeckCode(codeStr, ownedNormalIds) {
    const fail = (reason, message) => ({
      ok: false,
      reason: reason,
      message: message,
      cards: [],
      missingIds: [],
      suggestedCards: []
    });

    const cleaned = normalizeDeckCodeInput(codeStr);
    if (!cleaned) {
      return fail('empty_code', 'デッキコードを いれてね！');
    }

    let body = '';
    if (cleaned.length === 24) {
      const prefix = cleaned.slice(0, 4);
      if (prefix !== DECK_CODE_PREFIX) {
        return fail('invalid_prefix', 'コードの はじめは「BCB2」だよ！');
      }
      body = cleaned.slice(4);
    } else if (cleaned.length === 20) {
      body = cleaned;
    } else {
      return fail('invalid_length', 'コードの ながさが ちがうよ！（BCB2 + 20もじ）');
    }

    const bits = new Uint8Array(100);
    for (let i = 0; i < 20; i++) {
      const ch = body[i];
      if (!has(DECK_CODE_CHAR_MAP, ch)) {
        return fail('invalid_char', 'つかえない もじ「' + ch + '」が はいっているよ！');
      }
      writeBits(bits, i * 5, DECK_CODE_CHAR_MAP[ch], 5);
    }

    const version = readBits(bits, 0, 4);
    if (version !== DECK_CODE_VERSION) {
      return fail('unsupported_version', 'この バージョンの デッキコードには たいおう していないよ！');
    }

    const expectedCrc = computeCrc6(bits, 94);
    const actualCrc = readBits(bits, 94, 6);
    if (actualCrc !== expectedCrc) {
      return fail('checksum_mismatch', 'コードが まちがっているよ！ もういちど たしかめてね！');
    }

    const cardsByNumber = getCardsByNumber();
    let bossCount = 0;
    const decodedIds = [];
    const seen = new Set();

    for (let i = 0; i < DECK_SIZE; i++) {
      const num = readBits(bits, 4 + i * 9, 9);
      const card = cardsByNumber[num];
      if (!card) {
        return fail('unknown_card', 'しらない カードばんごう（' + num + '）が はいっているよ！');
      }
      if (isBoss(card) && ++bossCount > 2) return fail('too_many_boss_cards', bossLimitMessage);
      if (!playable(card)) {
        return fail('fusion_card_not_allowed', 'ごうたいカードは デッキに いれられないよ！');
      }
      if (seen.has(card.id)) {
        return fail('duplicate_card', 'おなじ カードが 2まい はいっているよ！');
      }
      seen.add(card.id);
      decodedIds.push(card.id);
    }

    const suggestion = buildSuggestedCards(decodedIds, ownedNormalIds);
    return {
      ok: true,
      version: version,
      cards: decodedIds,
      missingIds: suggestion.missingIds,
      suggestedCards: suggestion.suggestedCards,
      completeOwned: suggestion.missingIds.length === 0
    };
  }

  /* =========================================================
   * 11. 公開インターフェース window.BCB.Meta
   * =======================================================*/
  BCB.Meta = Object.freeze({
    // 定数（凍結済み）
    RARITY_RANK,
    LOGIN_REWARDS: LOGIN_REWARDS,
    DAILY_MISSIONS: DAILY_MISSIONS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    DEX_MILESTONES: DEX_MILESTONES,
    TITLES: TITLES,
    TITLES_BY_ID: TITLES_BY_ID,
    BOSS_TITLE_MAP: BOSS_TITLE_MAP,
    DECK_CODE_ALPHABET: DECK_CODE_ALPHABET,
    KIRA_POWER_BONUS: KIRA_POWER_BONUS,

    // ログインボーナス
    formatDateKey: formatDateKey,
    checkDailyLogin: checkDailyLogin,
    claimDailyLogin: claimDailyLogin,

    // ミッション＆イベント記録
    recordEvent: recordEvent,
    getMissionSummary: getMissionSummary,
    claimAllMissions: claimAllMissions,

    // 称号
    equipTitle: equipTitle,
    unlockTitle: unlockTitle,
    getTitlesState: getTitlesState,
    getTitleName: getTitleName,

    // 1タップおまかせ強化
    upgradeDeck: upgradeDeck,

    // デッキコード
    encodeDeckCode: encodeDeckCode,
    decodeDeckCode: decodeDeckCode
  });
})();
