/* ブレイブ・クロス・バトル v3.0 : プレイアブル・ボスカード全10体＆BOSSレアリティ定義
 * 通常の <script src="app/cards_boss_v3.js"></script> で data.js より前に読み込む。
 * 通常の <script>・file://・Node.js CommonJS のいずれでも安全に読み込める IIFE + UMD 形式。
 * 公開するもの: window.BCB_CARDS_V3_BOSS（既存306枚と結合して全316枚・図鑑番号001〜316を構成）
 * 外部通信・SVG文字列ゼロ。既存 assets/bosses/boss_01.jpg〜boss_10.jpg を100%再利用。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BCB_CARDS_V3_BOSS = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var RARITY_BOSS = {
    id: 'BOSS',
    label: 'BOSS',
    name: 'ボスレジェンド',
    color: '#FF1E56',
    accentColor: '#FFD700',
    pack_weight: 0,
    rank: 6,
    emoji: '👑'
  };

  var RARITIES = {
    BOSS: RARITY_BOSS
  };

  var RARITY_RANK = {
    N: 0,
    R: 1,
    SR: 2,
    SSR: 3,
    UR: 4,
    LR: 5,
    BOSS: 6
  };

  var RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS'];

  var RULES_V3 = {
    BOSS_CARD_DECK_LIMIT: 2,
    OVERDRIVE_FULL: 200,
    OVERDRIVE_POWER: 700,
    DOUBLE_OVERDRIVE_BONUS: 800,
    BOSS_KIRA_POWER_BONUS: [0, 40, 80, 120, 180]
  };

  // 16:9 横長ボス画像を 5:7 縦長カードへ顔中心で収めるクロップ設定（全10体）
  var BOSS_FOCUS_MAP = {
    boss_01: { pos: '40% 34%', zoom: 1.06, tint: 'rgba(255, 68, 28, 0.16)' },
    boss_02: { pos: '39% 30%', zoom: 1.08, tint: 'rgba(64, 196, 255, 0.16)' },
    boss_03: { pos: '50% 24%', zoom: 1.24, tint: 'rgba(156, 77, 255, 0.20)' },
    boss_04: { pos: '50% 32%', zoom: 1.05, tint: 'rgba(255, 224, 102, 0.18)' },
    boss_05: { pos: '50% 28%', zoom: 1.08, tint: 'rgba(255, 196, 38, 0.18)' },
    boss_06: { pos: '33% 36%', zoom: 1.06, tint: 'rgba(255, 84, 34, 0.18)' },
    boss_07: { pos: '50% 28%', zoom: 1.08, tint: 'rgba(46, 229, 157, 0.16)' },
    boss_08: { pos: '50% 34%', zoom: 1.06, tint: 'rgba(53, 214, 255, 0.18)' },
    boss_09: { pos: '50% 24%', zoom: 1.24, tint: 'rgba(180, 60, 255, 0.20)' },
    boss_10: { pos: '43% 30%', zoom: 1.06, tint: 'rgba(80, 240, 170, 0.16)' }
  };

  // 全10種の専用ボススキル定義
  var BOSS_SKILLS = {
    boss_dark_flare: {
      id: 'boss_dark_flare',
      name: 'ギガ・ダークフレア',
      label: 'ギガ・ダークフレア',
      timing: 'on_open_and_win',
      short_text: 'バリアやぶり＆2ダメージ！ ピンチ（ライフ2いか）で パワー+300！',
      description_template: 'バリアやぶり＆2ダメージ！ ピンチ（ライフ2いか）で パワー+300！',
      params: { ignore_barrier: true, damage: 2, pinch_bonus: 300, life_threshold: 2 },
      emoji: '🔥⚔️',
      color: '#FF1E56'
    },
    boss_iron_barrier: {
      id: 'boss_iron_barrier',
      name: 'アイアン・デストロイ',
      label: 'アイアン・デストロイ',
      timing: 'on_lose_and_win',
      short_text: 'まけても ダメージ0！ かったら あいての つぎのたま -1！',
      description_template: 'まけても ダメージ0！ かったら あいての つぎのたま -1！',
      params: { block_damage: true, enemy_next_energy_delta: -1 },
      emoji: '🛡️⚡',
      color: '#F5C400'
    },
    boss_abyss_drain: {
      id: 'boss_abyss_drain',
      name: 'やみのきゅうしゅう',
      label: 'やみのきゅうしゅう',
      timing: 'on_open',
      short_text: 'あいての パワー -350！ じぶんの ゲージ +34！',
      description_template: 'あいての パワー -350！ じぶんの ゲージ +34！',
      params: { enemy_power_delta: -350, burst_gain: 34 },
      emoji: '🌑🌀',
      color: '#9B59B6'
    },
    boss_omega_bigbang: {
      id: 'boss_omega_bigbang',
      name: 'オメガ・ビッグバン',
      label: 'オメガ・ビッグバン',
      timing: 'on_open_early_and_win',
      short_text: 'ふりな ぞくせいを けす！ かったら 2ダメージ＋1まい ひく！',
      description_template: 'ふりな ぞくせいを けす！ かったら 2ダメージ＋1まい ひく！',
      params: { nullify_disadvantage: true, damage: 2, win_draw_cards: 1 },
      emoji: '✨☄️',
      color: '#FFE066'
    },
    boss_kaiser_jam: {
      id: 'boss_kaiser_jam',
      name: 'でんじジャミングほう',
      label: 'でんじジャミングほう',
      timing: 'on_open_and_win',
      short_text: 'つぎのたま +2！ かったら 2ダメージ＋あいての つぎのたま -1！',
      description_template: 'つぎのたま +2！ かったら 2ダメージ＋あいての つぎのたま -1！',
      params: { next_turn_energy: 2, damage: 2, enemy_next_energy_delta: -1 },
      emoji: '⚡🔵',
      color: '#FFB300'
    },
    boss_volcano_fang: {
      id: 'boss_volcano_fang',
      name: 'キング・ボルケーノ',
      label: 'キング・ボルケーノ',
      timing: 'on_open_and_win',
      short_text: 'パワー +200！ かったら 2ダメージ（あいてが みず なら 1ダメージ）！',
      description_template: 'パワー +200！ かったら 2ダメージ（あいてが みず なら 1ダメージ）！',
      params: { bonus_power: 200, damage: 2, dampened_by_element: 'water' },
      emoji: '🌋⚔️',
      color: '#FF4D2E'
    },
    boss_shadow_clone: {
      id: 'boss_shadow_clone',
      name: 'かげぶんしんおうぎ',
      label: 'かげぶんしんおうぎ',
      timing: 'on_open_and_win',
      short_text: '1まい ひく！ まけても ダメージ -1！ かったら 2ダメージ！',
      description_template: '1まい ひく！ まけても ダメージ -1！ かったら 2ダメージ！',
      params: { draw_cards: 1, damage_reduction: 1, damage: 2 },
      emoji: '🥷🌪️',
      color: '#2ECC71'
    },
    boss_absolute_zero: {
      id: 'boss_absolute_zero',
      name: 'ぜったいれいど',
      label: 'ぜったいれいど',
      timing: 'on_open_and_win',
      short_text: 'あいてが ほのお いがいなら パワー -250！ かったら ライフ +1！',
      description_template: 'あいてが ほのお いがいなら パワー -250！ かったら ライフ +1！',
      params: { enemy_power_delta: -250, immune_element: 'fire', heal_life: 1 },
      emoji: '❄️💖',
      color: '#1E90FF'
    },
    boss_dark_judgement: {
      id: 'boss_dark_judgement',
      name: 'あんこくカウンター',
      label: 'あんこくカウンター',
      timing: 'on_open_late_and_win',
      short_text: 'あいてが 200いじょう つよいと パワー +600！ バリアやぶり＆2ダメージ！',
      description_template: 'あいてが 200いじょう つよいと パワー +600！ バリアやぶり＆2ダメージ！',
      params: { threshold_diff: 200, counter_bonus: 600, ignore_barrier: true, damage: 2 },
      emoji: '⚔️🔄',
      color: '#6C5CE7'
    },
    boss_tempest_roar: {
      id: 'boss_tempest_roar',
      name: 'しっぷうの けっかい',
      label: 'しっぷうの けっかい',
      timing: 'on_open_and_win',
      short_text: 'なかまが いると パワー +350！ かったら 2ダメージ＋ゲージ +25！',
      description_template: 'なかまが いると パワー +350！ かったら 2ダメージ＋ゲージ +25！',
      params: { bond_bonus: 350, min_count: 1, damage: 2, win_burst_gain: 25 },
      emoji: '🌪️🤝',
      color: '#00D2D3'
    }
  };

  function parseFocusPair(posStr) {
    var parts = String(posStr || '50% 34%').trim().split(/\s+/);
    var x = parseFloat(parts[0]);
    var y = parseFloat(parts[1]);
    return [isNaN(x) ? 50 : x, isNaN(y) ? 34 : y];
  }

  function cloneSkillForCard(skillId) {
    var def = BOSS_SKILLS[skillId];
    return {
      id: def.id,
      name: def.name,
      short_text: def.short_text,
      params: Object.assign({}, def.params),
      emoji: def.emoji,
      color: def.color
    };
  }

  function buildArtVariant(bossId, imagePath, opts) {
    var fm = BOSS_FOCUS_MAP[bossId];
    return {
      baseImage: imagePath,
      hueRotate: 0,
      saturate: opts.saturate,
      brightness: opts.brightness,
      contrast: opts.contrast,
      flipX: false,
      zoom: fm.zoom,
      focus: parseFocusPair(fm.pos),
      tint: { color: fm.tint, blend: 'screen' },
      frameStyle: 'boss_crimson_gold',
      overlayFx: 'boss_aura',
      emblemText: opts.emblemText
    };
  }

  function cloneBossFocus(bossId) {
    var fm = BOSS_FOCUS_MAP[bossId];
    return {
      pos: fm.pos,
      zoom: fm.zoom,
      tint: fm.tint
    };
  }

  // プレイアブル・ボスカード全10枚（図鑑番号 307〜316）
  var BOSS_CARDS = [
    {
      id: 'boss_card_01',
      source_boss_id: 'boss_01',
      number: '307',
      name: 'ギガ・ダークドラゴン',
      category: 'boss',
      tribe: 'dragon',
      rarity: 'BOSS',
      element: 'fire',
      cost: 5,
      power: 2000,
      starter_owned: false,
      evolution: null,
      weak_elements: ['light', 'water'],
      image: 'assets/bosses/boss_01.jpg',
      skill: cloneSkillForCard('boss_dark_flare'),
      boss_cry: 'やみの ほのおよ、すべてを やきつくせ！ ギガ・ダークフレア！！',
      flavor_text: 'やみの ほのおを まとった きょだいドラゴン。ピンチで ほんきの いかりが ばくはつする！',
      visual_spec: { image_path: 'assets/bosses/boss_01.jpg', vfx_type: 'boss_fire_flare' },
      bossFocus: cloneBossFocus('boss_01'),
      artVariant: buildArtVariant('boss_01', 'assets/bosses/boss_01.jpg', {
        saturate: 1.12,
        brightness: 1.04,
        contrast: 1.1,
        emblemText: '闇竜'
      })
    },
    {
      id: 'boss_card_02',
      source_boss_id: 'boss_02',
      number: '308',
      name: 'デストロイ・メカスカル',
      category: 'boss',
      tribe: 'robo',
      rarity: 'BOSS',
      element: 'thunder',
      cost: 4,
      power: 1700,
      starter_owned: false,
      evolution: null,
      weak_elements: ['light', 'fire'],
      image: 'assets/bosses/boss_02.jpg',
      skill: cloneSkillForCard('boss_iron_barrier'),
      boss_cry: 'てっぺきの バリアで はじき、レーザーで うちぬく！ デストロイ・キャノン！！',
      flavor_text: 'さいきょうの てっぺきメカボス。こうげきを ふせぎつつ あいての エネルギーを くるわせる！',
      visual_spec: { image_path: 'assets/bosses/boss_02.jpg', vfx_type: 'boss_thunder_cannon' },
      bossFocus: cloneBossFocus('boss_02'),
      artVariant: buildArtVariant('boss_02', 'assets/bosses/boss_02.jpg', {
        saturate: 1.1,
        brightness: 1.04,
        contrast: 1.12,
        emblemText: '骸機'
      })
    },
    {
      id: 'boss_card_03',
      source_boss_id: 'boss_03',
      number: '309',
      name: 'アビス・エンペラー',
      category: 'boss',
      tribe: 'mage',
      rarity: 'BOSS',
      element: 'dark',
      cost: 4,
      power: 1650,
      starter_owned: false,
      evolution: null,
      weak_elements: ['light', 'thunder'],
      image: 'assets/bosses/boss_03.jpg',
      skill: cloneSkillForCard('boss_abyss_drain'),
      boss_cry: 'おまえの ちから、しんえんへ のみこんで やろう… アビス・メテオノヴァ！！',
      flavor_text: 'しんえんの まほうじんで あいての パワーを うばい、じぶんの ゲージに かえる まどうてい！',
      visual_spec: { image_path: 'assets/bosses/boss_03.jpg', vfx_type: 'boss_dark_abyss' },
      bossFocus: cloneBossFocus('boss_03'),
      artVariant: buildArtVariant('boss_03', 'assets/bosses/boss_03.jpg', {
        saturate: 1.14,
        brightness: 1.02,
        contrast: 1.12,
        emblemText: '深淵'
      })
    },
    {
      id: 'boss_card_04',
      source_boss_id: 'boss_04',
      number: '310',
      name: 'ギャラクシー・オメガドラゴン',
      category: 'boss',
      tribe: 'space',
      rarity: 'BOSS',
      element: 'light',
      cost: 5,
      power: 2050,
      starter_owned: false,
      evolution: null,
      weak_elements: ['dark', 'thunder'],
      image: 'assets/bosses/boss_04.jpg',
      skill: cloneSkillForCard('boss_omega_bigbang'),
      boss_cry: 'ぎんがの はてまで とどろけ！ きゅうきょくの ひかり、オメガ・ビッグバン！！',
      flavor_text: 'ぎんがを のみこむ さいきょうの きかいしんりゅう。じゃくてんを うちけし 2れんげきを はなつ！',
      visual_spec: { image_path: 'assets/bosses/boss_04.jpg', vfx_type: 'boss_light_bigbang' },
      bossFocus: cloneBossFocus('boss_04'),
      artVariant: buildArtVariant('boss_04', 'assets/bosses/boss_04.jpg', {
        saturate: 1.15,
        brightness: 1.06,
        contrast: 1.12,
        emblemText: '銀神'
      })
    },
    {
      id: 'boss_card_05',
      source_boss_id: 'boss_05',
      number: '311',
      name: 'エンペラー・ギガカイザー',
      category: 'boss',
      tribe: 'robo',
      rarity: 'BOSS',
      element: 'thunder',
      cost: 5,
      power: 1950,
      starter_owned: false,
      evolution: null,
      weak_elements: ['wind', 'dark'],
      image: 'assets/bosses/boss_05.jpg',
      skill: cloneSkillForCard('boss_kaiser_jam'),
      boss_cry: 'おうごんの いかづちで うごきを とめろ！ ギガ・エンペラーキャノン！！',
      flavor_text: 'おうごんの よろいを まとう ロボこうてい。じぶんの たまを ふやして あいての たまを けずる！',
      visual_spec: { image_path: 'assets/bosses/boss_05.jpg', vfx_type: 'boss_thunder_kaiser' },
      bossFocus: cloneBossFocus('boss_05'),
      artVariant: buildArtVariant('boss_05', 'assets/bosses/boss_05.jpg', {
        saturate: 1.12,
        brightness: 1.05,
        contrast: 1.1,
        emblemText: '雷帝'
      })
    },
    {
      id: 'boss_card_06',
      source_boss_id: 'boss_06',
      number: '312',
      name: 'マグマ・ティラノキング',
      category: 'boss',
      tribe: 'dino',
      rarity: 'BOSS',
      element: 'fire',
      cost: 5,
      power: 2000,
      starter_owned: false,
      evolution: null,
      weak_elements: ['water', 'light'],
      image: 'assets/bosses/boss_06.jpg',
      skill: cloneSkillForCard('boss_volcano_fang'),
      boss_cry: 'かざんの いかりを おもいしれ！ しゃくねつの キング・ボルケーノ！！',
      flavor_text: 'かざんの ほのおを まとう きょうりゅうまおう。あっとうてきな パワー2200 で すべてを かみくだく！',
      visual_spec: { image_path: 'assets/bosses/boss_06.jpg', vfx_type: 'boss_fire_volcano' },
      bossFocus: cloneBossFocus('boss_06'),
      artVariant: buildArtVariant('boss_06', 'assets/bosses/boss_06.jpg', {
        saturate: 1.14,
        brightness: 1.04,
        contrast: 1.12,
        emblemText: '熔王'
      })
    },
    {
      id: 'boss_card_07',
      source_boss_id: 'boss_07',
      number: '313',
      name: 'カゲロウ・ヤミしょうぐん',
      category: 'boss',
      tribe: 'ninja',
      rarity: 'BOSS',
      element: 'wind',
      cost: 4,
      power: 1650,
      starter_owned: false,
      evolution: null,
      weak_elements: ['fire', 'light'],
      image: 'assets/bosses/boss_07.jpg',
      skill: cloneSkillForCard('boss_shadow_clone'),
      boss_cry: 'みえるか、この ぶんしんが！ むそう・やみかぜ おうぎ！！',
      flavor_text: 'かげぶんしんで ダメージを かわし、にとうりゅうの 2れんげきで きりさく にんじゃしょうぐん！',
      visual_spec: { image_path: 'assets/bosses/boss_07.jpg', vfx_type: 'boss_wind_shadow' },
      bossFocus: cloneBossFocus('boss_07'),
      artVariant: buildArtVariant('boss_07', 'assets/bosses/boss_07.jpg', {
        saturate: 1.12,
        brightness: 1.04,
        contrast: 1.1,
        emblemText: '影将'
      })
    },
    {
      id: 'boss_card_08',
      source_boss_id: 'boss_08',
      number: '314',
      name: 'フロスト・リヴァイアサン',
      category: 'boss',
      tribe: 'dragon',
      rarity: 'BOSS',
      element: 'water',
      cost: 4,
      power: 1700,
      starter_owned: false,
      evolution: null,
      weak_elements: ['thunder', 'fire'],
      image: 'assets/bosses/boss_08.jpg',
      skill: cloneSkillForCard('boss_absolute_zero'),
      boss_cry: 'すべてを こおらせる ふぶきよ！ ブリザード・テンペスト！！',
      flavor_text: 'ぜったいれいどの ふぶきで てきを こおらせ、しょうりと ともに ライフを とりもどす こおりりゅうじん！',
      visual_spec: { image_path: 'assets/bosses/boss_08.jpg', vfx_type: 'boss_water_blizzard' },
      bossFocus: cloneBossFocus('boss_08'),
      artVariant: buildArtVariant('boss_08', 'assets/bosses/boss_08.jpg', {
        saturate: 1.12,
        brightness: 1.06,
        contrast: 1.1,
        emblemText: '氷竜'
      })
    },
    {
      id: 'boss_card_09',
      source_boss_id: 'boss_09',
      number: '315',
      name: 'ブラック・ナイトロード',
      category: 'boss',
      tribe: 'knight',
      rarity: 'BOSS',
      element: 'dark',
      cost: 5,
      power: 1950,
      starter_owned: false,
      evolution: null,
      weak_elements: ['light', 'fire'],
      image: 'assets/bosses/boss_09.jpg',
      skill: cloneSkillForCard('boss_dark_judgement'),
      boss_cry: 'つよい やつほど もえるぜ！ くらえ、ナイトロード・ジャッジメント！！',
      flavor_text: 'あんこくの まけんを ふるう くろき きしおう。きょうてきの いちげきを +600 で はねかえす！',
      visual_spec: { image_path: 'assets/bosses/boss_09.jpg', vfx_type: 'boss_dark_judgement' },
      bossFocus: cloneBossFocus('boss_09'),
      artVariant: buildArtVariant('boss_09', 'assets/bosses/boss_09.jpg', {
        saturate: 1.12,
        brightness: 1.02,
        contrast: 1.14,
        emblemText: '黒騎'
      })
    },
    {
      id: 'boss_card_10',
      source_boss_id: 'boss_10',
      number: '316',
      name: 'テンペスト・ビーストゴッド',
      category: 'boss',
      tribe: 'beast',
      rarity: 'BOSS',
      element: 'wind',
      cost: 5,
      power: 1950,
      starter_owned: false,
      evolution: null,
      weak_elements: ['fire', 'dark'],
      image: 'assets/bosses/boss_10.jpg',
      skill: cloneSkillForCard('boss_tempest_roar'),
      boss_cry: 'あらしと いかづちの しんじゅうおう！ ゴッド・テンペストローア！！',
      flavor_text: 'てんくうの しししんじゅう。なかまの きずなで パワー2300に とうたつし あらしを まきおこす！',
      visual_spec: { image_path: 'assets/bosses/boss_10.jpg', vfx_type: 'boss_wind_tempest' },
      bossFocus: cloneBossFocus('boss_10'),
      artVariant: buildArtVariant('boss_10', 'assets/bosses/boss_10.jpg', {
        saturate: 1.15,
        brightness: 1.05,
        contrast: 1.1,
        emblemText: '嵐神'
      })
    }
  ];

  var BOSS_TO_CARD_MAP = {};
  var CARD_TO_BOSS_MAP = {};
  for (var i = 0; i < BOSS_CARDS.length; i++) {
    var bc = BOSS_CARDS[i];
    BOSS_TO_CARD_MAP[bc.source_boss_id] = bc.id;
    CARD_TO_BOSS_MAP[bc.id] = bc.source_boss_id;
  }

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.keys(value).forEach(function (key) {
        deepFreeze(value[key]);
      });
    }
    return value;
  }

  return deepFreeze({
    VERSION: 3,
    RARITY_BOSS: RARITY_BOSS,
    RARITIES: RARITIES,
    RARITY_RANK: RARITY_RANK,
    RARITY_ORDER: RARITY_ORDER,
    BOSS_FOCUS_MAP: BOSS_FOCUS_MAP,
    BOSS_SKILLS: BOSS_SKILLS,
    SKILLS: BOSS_SKILLS,
    BOSS_CARDS: BOSS_CARDS,
    CARDS: BOSS_CARDS,
    BOSS_TO_CARD_MAP: BOSS_TO_CARD_MAP,
    CARD_TO_BOSS_MAP: CARD_TO_BOSS_MAP,
    RULES_V3: RULES_V3
  });
});
