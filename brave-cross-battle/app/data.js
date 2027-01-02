/* ブレイブ・クロス・バトル v3.0 : データ定義 ＆ セーブ管理
 * 通常の <script src="app/cards_v2.js"></script> → <script src="app/cards_boss_v3.js"></script>
 * の後に <script src="app/data.js"></script> で読み込む
 * （ファイルを直接開いても、サーバー経由でも動く。cards_v2.js / cards_boss_v3.js 不在時も安全起動）。
 * 公開するもの: window.BCB.Data / window.BCB.Save
 * 画像パスは「assets フォルダと同じ階層に置いた HTML」から見た相対パス。
 */
(function (root) {
  'use strict';
  const BCB = root.BCB = root.BCB || {};
  const APP_VERSION = 'v3.1.1';
  root.BCB_APP_VERSION = APP_VERSION;
  const V2 = root.BCB_CARDS_V2 && typeof root.BCB_CARDS_V2 === 'object' ? root.BCB_CARDS_V2 : null;
  const V3_BOSS = root.BCB_CARDS_V3_BOSS && typeof root.BCB_CARDS_V3_BOSS === 'object' ? root.BCB_CARDS_V3_BOSS : null;

  /* =========================================================
   * 1. データ定義 window.BCB.Data（書き換え不可。試合中の値は写しに持つ）
   * =======================================================*/
  const BASE_ELEMENTS = {
    "fire": {"id": "fire", "name": "ほのお", "color": "#FF4D2E", "strong_against": "wind", "weak_against": "water", "advantage_bonus": 300, "emoji": "🔥"},
    "wind": {"id": "wind", "name": "かぜ", "color": "#2ECC71", "strong_against": "thunder", "weak_against": "fire", "advantage_bonus": 300, "emoji": "🍃"},
    "thunder": {"id": "thunder", "name": "かみなり", "color": "#F5C400", "strong_against": "water", "weak_against": "wind", "advantage_bonus": 300, "emoji": "⚡"},
    "water": {"id": "water", "name": "みず", "color": "#1E90FF", "strong_against": "fire", "weak_against": "thunder", "advantage_bonus": 300, "emoji": "💧"},
    "light": {"id": "light", "name": "ひかり", "color": "#FFE066", "strong_against": null, "weak_against": null, "advantage_bonus": 0, "boss_bonus": 400, "emoji": "✨"}
  };

  const BASE_TRIBES = {
    "robo": {"id": "robo", "name": "ロボ", "emoji": "🤖", "color": "#5B8DEF"},
    "dragon": {"id": "dragon", "name": "ドラゴン", "emoji": "🐉", "color": "#E0483E"},
    "knight": {"id": "knight", "name": "ナイト", "emoji": "🛡️", "color": "#8FA3BF"},
    "dino": {"id": "dino", "name": "きょうりゅう", "emoji": "🦖", "color": "#5FAE3B"},
    "ninja": {"id": "ninja", "name": "にんじゃ", "emoji": "🥷", "color": "#7A5CC7"},
    "space": {"id": "space", "name": "うちゅうせんし", "emoji": "🚀", "color": "#22B8CF"},
    "fusion": {"id": "fusion", "name": "クロスごうたい", "emoji": "🌈", "color": "#FF66CC"}
  };

  const BASE_SKILLS = {
    "double_strike": {"id": "double_strike", "name": "2れんげき", "label": "2れんげき", "timing": "on_win", "description_template": "かったとき あいてに 2ダメージ！", "emoji": "⚔️", "color": "#FF5A36"},
    "barrier": {"id": "barrier", "name": "バリア", "label": "バリア", "timing": "on_lose", "description_template": "まけても ダメージを 0にする！", "emoji": "🛡️", "color": "#3FA9F5"},
    "counter": {"id": "counter", "name": "カウンター", "label": "カウンター", "timing": "on_open_late", "description_template": "あいてが 300いじょう つよいと パワー+500！", "emoji": "🔄", "color": "#FF9F1C"},
    "energy_boost": {"id": "energy_boost", "name": "パワーたま+1", "label": "パワーたま+1", "timing": "on_open", "description_template": "つぎのターン パワーたま+1！", "emoji": "🔵", "color": "#2D7FF9"},
    "draw_plus": {"id": "draw_plus", "name": "ドロー+1", "label": "ドロー+1", "timing": "on_open", "description_template": "カードを 1まいひく＋パワー+100！", "emoji": "🃏", "color": "#2ECC71"},
    "absorb": {"id": "absorb", "name": "きゅうしゅう", "label": "きゅうしゅう", "timing": "on_win", "description_template": "かったとき ライフを 1かいふく！", "emoji": "💖", "color": "#FF6FA5"},
    "power_burst": {"id": "power_burst", "name": "パワーアップ", "label": "パワーアップ", "timing": "on_open", "description_template": "バトルのとき パワー+150！", "emoji": "💪", "color": "#FF7A00"},
    "pierce": {"id": "pierce", "name": "バリアやぶり", "label": "バリアやぶり", "timing": "on_open", "description_template": "あいての バリアを こわして こうげき！", "emoji": "🔨", "color": "#B0683A"},
    "double_strike_pierce": {"id": "double_strike_pierce", "name": "バリアやぶり＆2れんげき", "label": "バリアやぶり＆2れんげき", "timing": "on_open_and_win", "description_template": "バリアを こわし かったら 2ダメージ！", "emoji": "🔨⚔️", "color": "#FF3D7F"},
    "double_strike_absorb": {"id": "double_strike_absorb", "name": "2れんげき＆きゅうしゅう", "label": "2れんげき＆きゅうしゅう", "timing": "on_win", "description_template": "かったら 2ダメージ＋ライフ1かいふく！", "emoji": "⚔️💖", "color": "#FF4FA0"},
    "double_strike_energy": {"id": "double_strike_energy", "name": "2れんげき＆パワーたま+2", "label": "2れんげき＆パワーたま+2", "timing": "on_open_and_win", "description_template": "かったら 2ダメージ＋つぎのたま+2！", "emoji": "⚔️🔵", "color": "#7C5CFF"}
  };

  const BASE_RARITIES = {
    "R": {"id": "R", "label": "R", "color": "#4DA6FF", "pack_weight": 55, "name": "レア", "emoji": "🔹"},
    "SR": {"id": "SR", "label": "SR", "color": "#B366FF", "pack_weight": 27, "name": "スーパーレア", "emoji": "🟣"},
    "SSR": {"id": "SSR", "label": "SSR", "color": "#FFC83D", "pack_weight": 13, "name": "ダブルスーパーレア", "emoji": "🌟"},
    "UR": {"id": "UR", "label": "UR", "color": "#FF66CC", "pack_weight": 5, "name": "ウルトラレア", "emoji": "🌈"}
  };

  const STYLES = {
    "hero": {"id": "hero", "name": "ヒーロー", "subtitle": "5さい おすすめ！ ぎゃくてんがつよい", "initial_life": 6, "initial_energy": 3, "max_energy": 5, "burst_charge_multiplier": 1.5, "recommend_glow_default": true, "master_pack_bonus": false, "emoji": "🦸", "color": "#FF7A1A"},
    "master": {"id": "master", "name": "マスター", "subtitle": "9さい おすすめ！ ほうしゅうアップ", "initial_life": 5, "initial_energy": 2, "max_energy": 5, "burst_charge_multiplier": 1.0, "recommend_glow_default": false, "master_pack_bonus": true, "master_upgrade_rate_bonus": 0.1, "master_extra_cross_stars": 1, "emoji": "👑", "color": "#7A5CC7"}
  };

  const SPECIAL_RULES = [
    {"id": "rule_fire_thunder", "name": "ほのお・かみなり フェス！", "short_text": "ほのお と かみなり が パワー+200！", "effects": {"element_power_bonus": {"fire": 200, "thunder": 200}}, "emoji": "🎆", "color": "#FF7A1A"},
    {"id": "rule_full_energy", "name": "パワーたま まんたん！", "short_text": "1ターンめから ずっと パワーたま5こ！", "effects": {"fixed_energy_per_turn": 5}, "emoji": "🔋", "color": "#2D7FF9"},
    {"id": "rule_double_element", "name": "ぞくせい ばいぞう！", "short_text": "あいしょう ボーナスが +600 に！", "effects": {"element_advantage_override": 600}, "emoji": "🌀", "color": "#2ECC71"},
    {"id": "rule_speed_3", "name": "スピード 3ライフ！", "short_text": "ライフ3こ！ 3ぷんで けっちゃく！", "effects": {"life_override": {"master": 3, "hero": 4}}, "emoji": "⏱️", "color": "#FF4D6D"},
    {"id": "rule_easy_fusion", "name": "ちょうごうたい まつり！", "short_text": "パワーたま3で クロスごうたい チャンス！", "effects": {"fusion_cost_override": 3, "easy_fusion_mode": true}, "emoji": "🌈", "color": "#FF66CC"},
    {"id": "rule_start_burst", "name": "ぎゃくてん バースト！", "short_text": "バーストゲージ 2めもりから スタート！", "effects": {"initial_burst_gauge": 68}, "emoji": "💥", "color": "#FFB300"}
  ];

  // 既存21枚（1文字も変更せず完全維持）
  const BASE_CARDS = [
    {
      "id": "robo_01", "number": "001", "name": "ブレイズ・ロボ", "category": "normal", "tribe": "robo", "rarity": "R", "element": "fire", "cost": 1, "power": 650, "starter_owned": true, "image": "assets/cards/robo_01.jpg",
      "skill": {"id": "energy_boost", "name": "チャージブースト", "short_text": "つぎのターン パワーたま+1！", "params": {"next_turn_energy": 1}, "emoji": "🔵", "color": "#2D7FF9"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "robo_02"},
      "flavor_text": "ほのおの エンジン ぜんかい！ パワーを ためろ！",
      "visual_spec": {"image_path": "assets/cards/robo_01.jpg", "vfx_type": "fire_boost"}
    },
    {
      "id": "robo_02", "number": "002", "name": "サンダー・ギガロボ", "category": "normal", "tribe": "robo", "rarity": "SR", "element": "thunder", "cost": 3, "power": 1100, "starter_owned": true, "image": "assets/cards/robo_02.jpg",
      "skill": {"id": "barrier", "name": "でんじバリア", "short_text": "まけても ダメージを 0にする！", "params": {"block_damage": true}, "emoji": "🛡️", "color": "#3FA9F5"},
      "evolution": {"stage": 2, "prev_id": "robo_01", "next_id": "robo_03"},
      "flavor_text": "ビリビリ バリアで どんな こうげきも はじくぜ！",
      "visual_spec": {"image_path": "assets/cards/robo_02.jpg", "vfx_type": "thunder_shield"}
    },
    {
      "id": "robo_03", "number": "003", "name": "シャイニング・カイザーロボ", "category": "normal", "tribe": "robo", "rarity": "SSR", "element": "light", "cost": 5, "power": 1600, "starter_owned": false, "image": "assets/cards/robo_03.jpg",
      "skill": {"id": "pierce", "name": "ハイパーキャノン", "short_text": "バリアを こわし パワー+100！", "params": {"ignore_barrier": true, "bonus_power": 100}, "emoji": "🔨", "color": "#B0683A"},
      "evolution": {"stage": 3, "prev_id": "robo_02", "next_id": null},
      "flavor_text": "ひかりの キャノンで すべてを つらぬく さいきょうロボ！",
      "visual_spec": {"image_path": "assets/cards/robo_03.jpg", "vfx_type": "light_cannon"}
    },
    {
      "id": "dragon_01", "number": "004", "name": "フレイム・ドレイク", "category": "normal", "tribe": "dragon", "rarity": "R", "element": "fire", "cost": 2, "power": 850, "starter_owned": true, "image": "assets/cards/dragon_01.jpg",
      "skill": {"id": "power_burst", "name": "ほのおのいぶき", "short_text": "バトルのとき パワー+150！", "params": {"bonus_power": 150}, "emoji": "💪", "color": "#FF7A00"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "dragon_02"},
      "flavor_text": "あつい ほのおで まえへ とびだす ゆうかんな ドラゴン！",
      "visual_spec": {"image_path": "assets/cards/dragon_01.jpg", "vfx_type": "fire_breath"}
    },
    {
      "id": "dragon_02", "number": "005", "name": "アクア・リヴァイア", "category": "normal", "tribe": "dragon", "rarity": "SR", "element": "water", "cost": 3, "power": 1100, "starter_owned": true, "image": "assets/cards/dragon_02.jpg",
      "skill": {"id": "absorb", "name": "みずのいやし", "short_text": "かったとき ライフを 1かいふく！", "params": {"heal_life": 1}, "emoji": "💖", "color": "#FF6FA5"},
      "evolution": {"stage": 2, "prev_id": "dragon_01", "next_id": "dragon_03"},
      "flavor_text": "うみの ちからで じぶんの ライフを とりもどす！",
      "visual_spec": {"image_path": "assets/cards/dragon_02.jpg", "vfx_type": "water_heal"}
    },
    {
      "id": "dragon_03", "number": "006", "name": "ライジング・サンダードラゴン", "category": "normal", "tribe": "dragon", "rarity": "SSR", "element": "thunder", "cost": 5, "power": 1600, "starter_owned": false, "image": "assets/cards/dragon_03.jpg",
      "skill": {"id": "double_strike", "name": "らいめい2れんげき", "short_text": "かったとき あいてに 2ダメージ！", "params": {"damage": 2}, "emoji": "⚔️", "color": "#FF5A36"},
      "evolution": {"stage": 3, "prev_id": "dragon_02", "next_id": null},
      "flavor_text": "いなずまの 2れんげきで いっきに けっちゃく だ！",
      "visual_spec": {"image_path": "assets/cards/dragon_03.jpg", "vfx_type": "thunder_double"}
    },
    {
      "id": "knight_01", "number": "007", "name": "ウインド・ナイト", "category": "normal", "tribe": "knight", "rarity": "R", "element": "wind", "cost": 1, "power": 650, "starter_owned": true, "image": "assets/cards/knight_01.jpg",
      "skill": {"id": "draw_plus", "name": "はやてのけん", "short_text": "カードを 1まいひく＋パワー+100！", "params": {"draw_cards": 1, "bonus_power": 100}, "emoji": "🃏", "color": "#2ECC71"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "knight_02"},
      "flavor_text": "かぜのように すばやく けんを ふるう きし！",
      "visual_spec": {"image_path": "assets/cards/knight_01.jpg", "vfx_type": "wind_slash"}
    },
    {
      "id": "knight_02", "number": "008", "name": "アクア・シールドナイト", "category": "normal", "tribe": "knight", "rarity": "SR", "element": "water", "cost": 2, "power": 900, "starter_owned": true, "image": "assets/cards/knight_02.jpg",
      "skill": {"id": "barrier", "name": "せいなるたて", "short_text": "まけても ダメージを 0にする！", "params": {"block_damage": true}, "emoji": "🛡️", "color": "#3FA9F5"},
      "evolution": {"stage": 2, "prev_id": "knight_01", "next_id": "knight_03"},
      "flavor_text": "おおきな みずの たてで なかまを まもりぬく！",
      "visual_spec": {"image_path": "assets/cards/knight_02.jpg", "vfx_type": "water_shield"}
    },
    {
      "id": "knight_03", "number": "009", "name": "ブレイブ・ブレイズナイト", "category": "normal", "tribe": "knight", "rarity": "SSR", "element": "fire", "cost": 4, "power": 1400, "starter_owned": false, "image": "assets/cards/knight_03.jpg",
      "skill": {"id": "counter", "name": "ぎゃくてんスラッシュ", "short_text": "あいてが 300いじょう つよいと パワー+500！", "params": {"threshold_diff": 300, "counter_bonus": 500}, "emoji": "🔄", "color": "#FF9F1C"},
      "evolution": {"stage": 3, "prev_id": "knight_02", "next_id": null},
      "flavor_text": "つよい てきほど もえる！ ぎゃくてんの ほのおけん！",
      "visual_spec": {"image_path": "assets/cards/knight_03.jpg", "vfx_type": "fire_counter"}
    },
    {
      "id": "dino_01", "number": "010", "name": "ストーム・ラプトル", "category": "normal", "tribe": "dino", "rarity": "R", "element": "wind", "cost": 2, "power": 850, "starter_owned": true, "image": "assets/cards/dino_01.jpg",
      "skill": {"id": "draw_plus", "name": "はやわざアタック", "short_text": "カードを 1まいひく＋パワー+100！", "params": {"draw_cards": 1, "bonus_power": 100}, "emoji": "🃏", "color": "#2ECC71"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "dino_02"},
      "flavor_text": "たつまきみたいに はやい！ かぜの ラプトル！",
      "visual_spec": {"image_path": "assets/cards/dino_01.jpg", "vfx_type": "wind_dash"}
    },
    {
      "id": "dino_02", "number": "011", "name": "マグマ・ティラノ", "category": "normal", "tribe": "dino", "rarity": "SR", "element": "fire", "cost": 3, "power": 1150, "starter_owned": true, "image": "assets/cards/dino_02.jpg",
      "skill": {"id": "double_strike", "name": "ティラノ2れんげき", "short_text": "かったとき あいてに 2ダメージ！", "params": {"damage": 2}, "emoji": "⚔️", "color": "#FF5A36"},
      "evolution": {"stage": 2, "prev_id": "dino_01", "next_id": "dino_03"},
      "flavor_text": "おおきな あごで ガブリ！ 2れんげきの おうじゃ！",
      "visual_spec": {"image_path": "assets/cards/dino_02.jpg", "vfx_type": "fire_double"}
    },
    {
      "id": "dino_03", "number": "012", "name": "ボルト・トリケラ", "category": "normal", "tribe": "dino", "rarity": "SSR", "element": "thunder", "cost": 4, "power": 1450, "starter_owned": false, "image": "assets/cards/dino_03.jpg",
      "skill": {"id": "pierce", "name": "いかづちとっしん", "short_text": "あいての バリアを こわして こうげき！", "params": {"ignore_barrier": true}, "emoji": "🔨", "color": "#B0683A"},
      "evolution": {"stage": 3, "prev_id": "dino_02", "next_id": null},
      "flavor_text": "3ぼんの いかづちヅノで バリアを ぶちやぶる！",
      "visual_spec": {"image_path": "assets/cards/dino_03.jpg", "vfx_type": "thunder_pierce"}
    },
    {
      "id": "ninja_01", "number": "013", "name": "はやてのにんじゃ", "category": "normal", "tribe": "ninja", "rarity": "R", "element": "wind", "cost": 1, "power": 650, "starter_owned": true, "image": "assets/cards/ninja_01.jpg",
      "skill": {"id": "energy_boost", "name": "しのびのたま", "short_text": "つぎのターン パワーたま+1！", "params": {"next_turn_energy": 1}, "emoji": "🔵", "color": "#2D7FF9"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "ninja_02"},
      "flavor_text": "シュッと かけぬけて パワーたまを あつめる しのび！",
      "visual_spec": {"image_path": "assets/cards/ninja_01.jpg", "vfx_type": "wind_energy"}
    },
    {
      "id": "ninja_02", "number": "014", "name": "きりかげのにんじゃ", "category": "normal", "tribe": "ninja", "rarity": "SR", "element": "water", "cost": 2, "power": 900, "starter_owned": true, "image": "assets/cards/ninja_02.jpg",
      "skill": {"id": "counter", "name": "かわりみがえし", "short_text": "あいてが 300いじょう つよいと パワー+500！", "params": {"threshold_diff": 300, "counter_bonus": 500}, "emoji": "🔄", "color": "#FF9F1C"},
      "evolution": {"stage": 2, "prev_id": "ninja_01", "next_id": "ninja_03"},
      "flavor_text": "みずの じゅつで かわして ぎゃくてんの いちげき！",
      "visual_spec": {"image_path": "assets/cards/ninja_02.jpg", "vfx_type": "water_counter"}
    },
    {
      "id": "ninja_03", "number": "015", "name": "らいじん・マスターにんじゃ", "category": "normal", "tribe": "ninja", "rarity": "SSR", "element": "thunder", "cost": 4, "power": 1400, "starter_owned": false, "image": "assets/cards/ninja_03.jpg",
      "skill": {"id": "double_strike", "name": "ぶんしん2れんげき", "short_text": "かったとき あいてに 2ダメージ！", "params": {"damage": 2}, "emoji": "⚔️", "color": "#FF5A36"},
      "evolution": {"stage": 3, "prev_id": "ninja_02", "next_id": null},
      "flavor_text": "かみなり ぶんしんで 2かい まとめて きりぬける！",
      "visual_spec": {"image_path": "assets/cards/ninja_03.jpg", "vfx_type": "thunder_double"}
    },
    {
      "id": "space_01", "number": "016", "name": "スター・レンジャー", "category": "normal", "tribe": "space", "rarity": "R", "element": "water", "cost": 2, "power": 800, "starter_owned": true, "image": "assets/cards/space_01.jpg",
      "skill": {"id": "absorb", "name": "ほしのちから", "short_text": "かったとき ライフを 1かいふく！", "params": {"heal_life": 1}, "emoji": "💖", "color": "#FF6FA5"},
      "evolution": {"stage": 1, "prev_id": null, "next_id": "space_02"},
      "flavor_text": "うちゅうを パトロール！ ほしの ひかりで げんきに！",
      "visual_spec": {"image_path": "assets/cards/space_01.jpg", "vfx_type": "water_heal"}
    },
    {
      "id": "space_02", "number": "017", "name": "ギャラクシー・ウイング", "category": "normal", "tribe": "space", "rarity": "SR", "element": "wind", "cost": 3, "power": 1100, "starter_owned": true, "image": "assets/cards/space_02.jpg",
      "skill": {"id": "energy_boost", "name": "ワープチャージ", "short_text": "つぎのたま+1 ＋ パワー+100！", "params": {"next_turn_energy": 1, "bonus_power": 100}, "emoji": "🔵", "color": "#2D7FF9"},
      "evolution": {"stage": 2, "prev_id": "space_01", "next_id": "space_03"},
      "flavor_text": "ぎんがを ワープして パワーたまを ためるぞ！",
      "visual_spec": {"image_path": "assets/cards/space_02.jpg", "vfx_type": "wind_energy"}
    },
    {
      "id": "space_03", "number": "018", "name": "コスモ・セイバー", "category": "normal", "tribe": "space", "rarity": "SSR", "element": "light", "cost": 4, "power": 1450, "starter_owned": false, "image": "assets/cards/space_03.jpg",
      "skill": {"id": "barrier", "name": "ぎんがバリア", "short_text": "まけても ダメージ0 ＋ つぎのたま+1！", "params": {"block_damage": true, "next_turn_energy": 1}, "emoji": "🛡️", "color": "#3FA9F5"},
      "evolution": {"stage": 3, "prev_id": "space_02", "next_id": null},
      "flavor_text": "ぎんがを まもる ひかりの せんし！ どんな てきも へっちゃら！",
      "visual_spec": {"image_path": "assets/cards/space_03.jpg", "vfx_type": "light_shield"}
    },
    {
      "id": "fusion_01", "number": "019", "name": "ギガ・メカティラノ X", "category": "fusion", "tribe": "fusion", "rarity": "UR", "element": "light", "cost": 0, "fusion_cost": 4, "power": 1900, "starter_owned": false, "evolution": null, "image": "assets/cards/fusion_01.jpg",
      "fusion_recipe": {"required_tribes": ["robo", "dino"], "recipe_text": "ロボ ＋ きょうりゅう"},
      "skill": {"id": "double_strike_pierce", "name": "クロス・メテオキャノン", "short_text": "バリアを こわし かったら 2ダメージ！", "params": {"ignore_barrier": true, "damage": 2}, "emoji": "🔨⚔️", "color": "#FF3D7F"},
      "flavor_text": "ロボと きょうりゅうが クロスごうたい！ さいきょうの メカきょうりゅう！",
      "visual_spec": {"image_path": "assets/cards/fusion_01.jpg", "vfx_type": "ur_cross_cannon"}
    },
    {
      "id": "fusion_02", "number": "020", "name": "ブレイブ・ドラゴンナイト X", "category": "fusion", "tribe": "fusion", "rarity": "UR", "element": "light", "cost": 0, "fusion_cost": 4, "power": 1900, "starter_owned": false, "evolution": null, "image": "assets/cards/fusion_02.jpg",
      "fusion_recipe": {"required_tribes": ["dragon", "knight"], "recipe_text": "ドラゴン ＋ ナイト"},
      "skill": {"id": "double_strike_absorb", "name": "クロス・セイバーフレア", "short_text": "かったら 2ダメージ ＋ ライフ1かいふく！", "params": {"damage": 2, "heal_life": 1}, "emoji": "⚔️💖", "color": "#FF4FA0"},
      "flavor_text": "ドラゴンと ナイトが ひとつに！ ひかりの つばさで しょうりを つかめ！",
      "visual_spec": {"image_path": "assets/cards/fusion_02.jpg", "vfx_type": "ur_cross_saber"}
    },
    {
      "id": "fusion_03", "number": "021", "name": "ギャラクシー・シン・にんじゃ X", "category": "fusion", "tribe": "fusion", "rarity": "UR", "element": "light", "cost": 0, "fusion_cost": 4, "power": 1850, "starter_owned": false, "evolution": null, "image": "assets/cards/fusion_03.jpg",
      "fusion_recipe": {"required_tribes": ["ninja", "space"], "recipe_text": "にんじゃ ＋ うちゅうせんし"},
      "skill": {"id": "double_strike_energy", "name": "クロス・コスモしゅりけん", "short_text": "かったら 2ダメージ ＋ つぎのたま+2！", "params": {"damage": 2, "next_turn_energy": 2}, "emoji": "⚔️🔵", "color": "#7C5CFF"},
      "flavor_text": "にんじゃと うちゅうせんしが クロスごうたい！ ぎんが さいそくの いちげき！",
      "visual_spec": {"image_path": "assets/cards/fusion_03.jpg", "vfx_type": "ur_cross_shuriken"}
    }
  ];

  // cards_v2.js / cards_boss_v3.js が先行読み込みされていれば自動統合（不在時も安全にフォールバック）
  const ELEMENTS = Object.assign({}, BASE_ELEMENTS);
  if (V2 && V2.ELEMENTS) {
    Object.keys(V2.ELEMENTS).forEach((k) => { ELEMENTS[k] = Object.assign({}, V2.ELEMENTS[k]); });
  }

  const TRIBES = {};
  ['robo', 'dragon', 'knight', 'dino', 'ninja', 'space'].forEach((k) => { TRIBES[k] = BASE_TRIBES[k]; });
  if (V2 && V2.TRIBES) {
    Object.keys(V2.TRIBES).forEach((k) => {
      if (k !== 'fusion') TRIBES[k] = Object.assign({}, V2.TRIBES[k]);
    });
  }
  TRIBES.fusion = BASE_TRIBES.fusion;

  const SKILLS = Object.assign({}, BASE_SKILLS);
  if (V2 && V2.SKILLS) {
    Object.keys(V2.SKILLS).forEach((k) => { SKILLS[k] = Object.assign({}, V2.SKILLS[k]); });
  }
  if (V3_BOSS) {
    const v3Skills = V3_BOSS.BOSS_SKILLS || V3_BOSS.SKILLS;
    if (v3Skills && typeof v3Skills === 'object') {
      Object.keys(v3Skills).forEach((k) => { SKILLS[k] = Object.assign({}, v3Skills[k]); });
    }
  }

  const RARITIES = {};
  if (V2 && V2.RARITIES && V2.RARITIES.N) {
    RARITIES.N = Object.assign({}, V2.RARITIES.N);
  }
  Object.keys(BASE_RARITIES).forEach((k) => {
    RARITIES[k] = Object.assign({}, BASE_RARITIES[k]);
  });
  if (V2 && V2.RARITIES) {
    Object.keys(V2.RARITIES).forEach((k) => {
      if (k !== 'N') RARITIES[k] = Object.assign({}, V2.RARITIES[k]);
    });
  }
  if (V3_BOSS) {
    const v3BossRarity = (V3_BOSS.RARITIES && V3_BOSS.RARITIES.BOSS) || V3_BOSS.RARITY_BOSS;
    if (v3BossRarity && typeof v3BossRarity === 'object') {
      RARITIES.BOSS = Object.assign({}, v3BossRarity);
    }
  }

  const RARITY_RANK = (V2 && V2.RARITY_RANK)
    ? Object.assign({}, V2.RARITY_RANK)
    : { "R": 1, "SR": 2, "SSR": 3, "UR": 4 };
  const RARITY_ORDER = (V2 && Array.isArray(V2.RARITY_ORDER))
    ? V2.RARITY_ORDER.slice()
    : ["R", "SR", "SSR", "UR"];
  if (V3_BOSS) {
    RARITY_RANK.BOSS = (V3_BOSS.RARITY_RANK && typeof V3_BOSS.RARITY_RANK.BOSS === 'number')
      ? V3_BOSS.RARITY_RANK.BOSS
      : 6;
    if (RARITY_ORDER.indexOf('BOSS') < 0) {
      RARITY_ORDER.push('BOSS');
    }
  }
  const BASE_ARTS_NEW = (V2 && Array.isArray(V2.BASE_ARTS_NEW)) ? V2.BASE_ARTS_NEW.slice() : [];

  const CARDS = BASE_CARDS.slice();
  const existingCardIds = new Set(BASE_CARDS.map((c) => c.id));
  if (V2 && Array.isArray(V2.CARDS)) {
    V2.CARDS.forEach((c) => {
      if (c && typeof c.id === 'string' && !existingCardIds.has(c.id)) {
        existingCardIds.add(c.id);
        CARDS.push(c);
      }
    });
  }
  if (V3_BOSS) {
    const v3BossCards = Array.isArray(V3_BOSS.BOSS_CARDS)
      ? V3_BOSS.BOSS_CARDS
      : (Array.isArray(V3_BOSS.CARDS) ? V3_BOSS.CARDS : []);
    v3BossCards.forEach((c) => {
      if (c && typeof c.id === 'string' && !existingCardIds.has(c.id)) {
        existingCardIds.add(c.id);
        CARDS.push(c);
      }
    });
  }

  const DEFAULT_RULES_V3 = {
    BOSS_CARD_DECK_LIMIT: 2,
    OVERDRIVE_FULL: 200,
    OVERDRIVE_POWER: 700,
    DOUBLE_OVERDRIVE_BONUS: 800,
    BOSS_KIRA_POWER_BONUS: [0, 40, 80, 120, 180]
  };
  const RULES_V3 = Object.assign(
    {},
    DEFAULT_RULES_V3,
    (V3_BOSS && V3_BOSS.RULES_V3 && typeof V3_BOSS.RULES_V3 === 'object')
      ? JSON.parse(JSON.stringify(V3_BOSS.RULES_V3))
      : {}
  );
  const BOSS_FOCUS_MAP = (V3_BOSS && V3_BOSS.BOSS_FOCUS_MAP && typeof V3_BOSS.BOSS_FOCUS_MAP === 'object')
    ? JSON.parse(JSON.stringify(V3_BOSS.BOSS_FOCUS_MAP))
    : {};
  const BOSS_TO_CARD_MAP = (V3_BOSS && V3_BOSS.BOSS_TO_CARD_MAP && typeof V3_BOSS.BOSS_TO_CARD_MAP === 'object')
    ? Object.assign({}, V3_BOSS.BOSS_TO_CARD_MAP)
    : {};
  const CARD_TO_BOSS_MAP = (V3_BOSS && V3_BOSS.CARD_TO_BOSS_MAP && typeof V3_BOSS.CARD_TO_BOSS_MAP === 'object')
    ? Object.assign({}, V3_BOSS.CARD_TO_BOSS_MAP)
    : {};
  CARDS.forEach((c) => {
    if (c && c.category === 'boss' && typeof c.source_boss_id === 'string' && c.source_boss_id) {
      BOSS_TO_CARD_MAP[c.source_boss_id] = c.id;
      CARD_TO_BOSS_MAP[c.id] = c.source_boss_id;
    }
  });

  const BOSS_LEVELS = ["normal", "hard", "extreme"];

  // 協力ボス全10体（boss_01 / boss_02 の normal・hard は既存値を1文字も変えず維持＋extreme追加）
  // 数値は v2_boss_spec.md および _作業用/balance/sim.js に準拠
  const BOSSES = [
    {
      "id": "boss_01", "number": "B01", "name": "ギガ・ダークドラゴン", "subtitle": "やみの ほのおを はなつ きょだいドラゴン", "max_hp": 13000, "enrage_hp_threshold": 5200, "element": "fire", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 300, "image": "assets/bosses/boss_01.jpg",
      "weak_elements": ["light", "water"],
      "pattern": [{"turn_mod": 1, "name": "ダーククロウ", "required_power": 2300, "damage_to_team": 1, "telegraph_text": "いま：パワー2300 の つめこうげき！", "special": null}, {"turn_mod": 2, "name": "やみのブレス", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の やみブレス！", "special": null}, {"turn_mod": 0, "name": "ギガ・ダークフレア", "required_power": 3800, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 3800！ バリアの カードで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 16000, "enrage_hp_threshold": 6400, "enrage_power_bonus": 400, "pattern": [{"turn_mod": 1, "name": "ダーククロウ", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "いま：パワー2800 の つめこうげき！", "special": null}, {"turn_mod": 2, "name": "やみのブレス", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "いま：パワー3500 の やみブレス！", "special": null}, {"turn_mod": 0, "name": "ギガ・ダークフレア", "required_power": 4600, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4600！ バリアの カードで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 20000, "enrage_hp_threshold": 8000, "enrage_power_bonus": 550, "pattern": [{"turn_mod": 1, "name": "ダーククロウ", "required_power": 3300, "damage_to_team": 2, "telegraph_text": "いま：パワー3300 の つめこうげき！", "special": null}, {"turn_mod": 2, "name": "やみのブレス", "required_power": 4100, "damage_to_team": 2, "telegraph_text": "🔥4100！ まけると ほのおの ついかダメージ！", "special": "boss_magma_burn"}, {"turn_mod": 0, "name": "ギガ・ダークフレア", "required_power": 5400, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5400！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "ドラゴンバスター", "titleId": "title_dragon_buster", "jewels": 300},
      "visual_spec": {"image_path": "assets/bosses/boss_01.jpg"}
    },
    {
      "id": "boss_02", "number": "B02", "name": "デストロイ・メカスカル", "subtitle": "バリアと ビームをあやつる さいきょうメカボス", "max_hp": 13000, "enrage_hp_threshold": 5200, "element": "thunder", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_02.jpg",
      "weak_elements": ["light", "fire"],
      "pattern": [{"turn_mod": 1, "name": "メカレーザー", "required_power": 2300, "damage_to_team": 1, "telegraph_text": "いま：パワー2300 の レーザー！", "special": null}, {"turn_mod": 2, "name": "アイアン・バリア", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "🛡️2800！ バリアちゅうは ダメージ はんぶん！", "special": "boss_barrier_half_damage"}, {"turn_mod": 0, "name": "デストロイ・キャノン", "required_power": 4000, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4000！ バリアの カードで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 16000, "enrage_hp_threshold": 6400, "enrage_power_bonus": 400, "pattern": [{"turn_mod": 1, "name": "メカレーザー", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の レーザー！", "special": null}, {"turn_mod": 2, "name": "アイアン・バリア", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "🛡️3400！ バリアちゅうは ダメージ はんぶん！", "special": "boss_barrier_half_damage"}, {"turn_mod": 0, "name": "デストロイ・キャノン", "required_power": 4800, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4800！ バリアの カードで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 20000, "enrage_hp_threshold": 8000, "enrage_power_bonus": 550, "pattern": [{"turn_mod": 1, "name": "メカレーザー", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "⚡3400！ まけると つぎの パワーたま-1！", "special": "boss_energy_jam"}, {"turn_mod": 2, "name": "アイアン・バリア", "required_power": 4000, "damage_to_team": 2, "telegraph_text": "🛡️4000！ バリアちゅうは ダメージ はんぶん！", "special": "boss_barrier_half_damage"}, {"turn_mod": 0, "name": "デストロイ・キャノン", "required_power": 5600, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5600！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "UR", "title": "メカブレイカー", "titleId": "title_mecha_breaker", "jewels": 300},
      "visual_spec": {"image_path": "assets/bosses/boss_02.jpg"}
    },
    {
      "id": "boss_03", "number": "B03", "name": "アビス・エンペラー", "subtitle": "しんえんの まほうじんを あやつる やみの まどうてい", "max_hp": 13500, "enrage_hp_threshold": 5400, "element": "dark", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_03.jpg",
      "weak_elements": ["light", "thunder"],
      "pattern": [{"turn_mod": 1, "name": "アビスボルト", "required_power": 2300, "damage_to_team": 1, "telegraph_text": "いま：パワー2300 の やみまほう！", "special": null}, {"turn_mod": 2, "name": "やみのきゅうしゅう", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "🌑2800！ パワー-400！ ひかりぞくせいで ふせげる！", "special": "boss_drain_power"}, {"turn_mod": 0, "name": "アビス・メテオノヴァ", "required_power": 3900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 3900！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 16500, "enrage_hp_threshold": 6600, "enrage_power_bonus": 450, "pattern": [{"turn_mod": 1, "name": "アビスボルト", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の やみまほう！", "special": null}, {"turn_mod": 2, "name": "やみのきゅうしゅう", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "🌑3500！ パワー-400！ ひかりぞくせいで ふせげる！", "special": "boss_drain_power"}, {"turn_mod": 0, "name": "アビス・メテオノヴァ", "required_power": 4700, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4700！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 21000, "enrage_hp_threshold": 8400, "enrage_power_bonus": 600, "pattern": [{"turn_mod": 1, "name": "アビスボルト", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "いま：パワー3400 の やみまほう！", "special": null}, {"turn_mod": 2, "name": "やみのきゅうしゅう", "required_power": 4200, "damage_to_team": 2, "telegraph_text": "🌑4200！ パワー-400！ ひかりぞくせいで ふせげる！", "special": "boss_drain_power"}, {"turn_mod": 0, "name": "アビス・メテオノヴァ", "required_power": 5500, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5500！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "アビススレイヤー", "titleId": "title_boss_03", "jewels": 320},
      "visual_spec": {"image_path": "assets/bosses/boss_03.jpg"}
    },
    {
      "id": "boss_04", "number": "B04", "name": "ギャラクシー・オメガドラゴン", "subtitle": "ぎんがを のみこむ さいきょうの きかいしんりゅう", "max_hp": 15000, "enrage_hp_threshold": 6000, "element": "light", "team_initial_life": 6, "coop_pair_bonus": 550, "enrage_power_bonus": 400, "image": "assets/bosses/boss_04.jpg",
      "weak_elements": ["dark", "thunder"],
      "pattern": [{"turn_mod": 1, "name": "コスモビーム", "required_power": 2500, "damage_to_team": 1, "telegraph_text": "いま：パワー2500 の ぎんがビーム！", "special": null}, {"turn_mod": 2, "name": "メテオ・ストリーム", "required_power": 3100, "damage_to_team": 2, "telegraph_text": "☄️3100！ おしかえせば +600 だいチャンス！", "special": "boss_meteor_barrage"}, {"turn_mod": 0, "name": "オメガ・ビッグバン", "required_power": 4200, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4200！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 18500, "enrage_hp_threshold": 7400, "enrage_power_bonus": 500, "pattern": [{"turn_mod": 1, "name": "コスモビーム", "required_power": 3100, "damage_to_team": 2, "telegraph_text": "いま：パワー3100 の ぎんがビーム！", "special": null}, {"turn_mod": 2, "name": "メテオ・ストリーム", "required_power": 3800, "damage_to_team": 2, "telegraph_text": "☄️3800！ おしかえせば +600 だいチャンス！", "special": "boss_meteor_barrage"}, {"turn_mod": 0, "name": "オメガ・ビッグバン", "required_power": 5000, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5000！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 23000, "enrage_hp_threshold": 9200, "enrage_power_bonus": 650, "pattern": [{"turn_mod": 1, "name": "コスモビーム", "required_power": 3600, "damage_to_team": 2, "telegraph_text": "いま：パワー3600 の ぎんがビーム！", "special": null}, {"turn_mod": 2, "name": "メテオ・ストリーム", "required_power": 4500, "damage_to_team": 3, "telegraph_text": "☄️4500！ おしかえせば +600 だいチャンス！", "special": "boss_meteor_barrage"}, {"turn_mod": 0, "name": "オメガ・ビッグバン", "required_power": 5900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5900！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 3, "guaranteed_min_rarity": "UR", "title": "ぎんがの えいゆうおう", "titleId": "title_boss_04", "jewels": 400},
      "visual_spec": {"image_path": "assets/bosses/boss_04.jpg"}
    },
    {
      "id": "boss_05", "number": "B05", "name": "エンペラー・ギガカイザー", "subtitle": "おうごんの よろいに いかづちを やどす きょだいロボこうてい", "max_hp": 13500, "enrage_hp_threshold": 5400, "element": "thunder", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_05.jpg",
      "weak_elements": ["wind", "dark"],
      "pattern": [{"turn_mod": 1, "name": "カイザーナックル", "required_power": 2300, "damage_to_team": 1, "telegraph_text": "いま：パワー2300 の きょだいパンチ！", "special": null}, {"turn_mod": 2, "name": "でんじジャミング", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "⚡2900！ まけると つぎの パワーたま-1！", "special": "boss_energy_jam"}, {"turn_mod": 0, "name": "ギガ・エンペラーキャノン", "required_power": 4000, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4000！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 16800, "enrage_hp_threshold": 6700, "enrage_power_bonus": 450, "pattern": [{"turn_mod": 1, "name": "カイザーナックル", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の きょだいパンチ！", "special": null}, {"turn_mod": 2, "name": "でんじジャミング", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "⚡3500！ まけると つぎの パワーたま-1！", "special": "boss_energy_jam"}, {"turn_mod": 0, "name": "ギガ・エンペラーキャノン", "required_power": 4800, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4800！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 21000, "enrage_hp_threshold": 8400, "enrage_power_bonus": 580, "pattern": [{"turn_mod": 1, "name": "カイザーナックル", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "いま：パワー3400 の きょだいパンチ！", "special": null}, {"turn_mod": 2, "name": "でんじジャミング", "required_power": 4100, "damage_to_team": 2, "telegraph_text": "⚡4100！ まけると つぎの パワーたま-1！", "special": "boss_energy_jam"}, {"turn_mod": 0, "name": "ギガ・エンペラーキャノン", "required_power": 5600, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5600！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "エンペラークラッシャー", "titleId": "title_boss_05", "jewels": 320},
      "visual_spec": {"image_path": "assets/bosses/boss_05.jpg"}
    },
    {
      "id": "boss_06", "number": "B06", "name": "マグマ・ティラノキング", "subtitle": "かざんの ほのおを まとう こだいきょうりゅうの まおう", "max_hp": 14000, "enrage_hp_threshold": 6300, "element": "fire", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_06.jpg",
      "weak_elements": ["water", "light"],
      "pattern": [{"turn_mod": 1, "name": "ティラノバイト", "required_power": 2400, "damage_to_team": 1, "telegraph_text": "いま：パワー2400 の きょだいアゴ！", "special": null}, {"turn_mod": 2, "name": "マグマ・イラプション", "required_power": 2900, "damage_to_team": 1, "telegraph_text": "🔥2900！ まけると ほのおで +1ダメージ！ みずで けせ！", "special": "boss_magma_burn"}, {"turn_mod": 0, "name": "キング・ボルケーノ", "required_power": 4000, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4000！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 17200, "enrage_hp_threshold": 7600, "enrage_power_bonus": 450, "pattern": [{"turn_mod": 1, "name": "ティラノバイト", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の きょだいアゴ！", "special": null}, {"turn_mod": 2, "name": "マグマ・イラプション", "required_power": 3600, "damage_to_team": 2, "telegraph_text": "🔥3600！ まけると ほのおで +1ダメージ！ みずで けせ！", "special": "boss_magma_burn"}, {"turn_mod": 0, "name": "キング・ボルケーノ", "required_power": 4800, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4800！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 21500, "enrage_hp_threshold": 9500, "enrage_power_bonus": 600, "pattern": [{"turn_mod": 1, "name": "ティラノバイト", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "いま：パワー3500 の きょだいアゴ！", "special": null}, {"turn_mod": 2, "name": "マグマ・イラプション", "required_power": 4200, "damage_to_team": 2, "telegraph_text": "🔥4200！ まけると ほのおで +1ダメージ！ みずで けせ！", "special": "boss_magma_burn"}, {"turn_mod": 0, "name": "キング・ボルケーノ", "required_power": 5600, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5600！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "きょうりゅう まおうげきは", "titleId": "title_boss_06", "jewels": 320},
      "visual_spec": {"image_path": "assets/bosses/boss_06.jpg"}
    },
    {
      "id": "boss_07", "number": "B07", "name": "カゲロウ・ヤミしょうぐん", "subtitle": "ぶんしんと にとうりゅうで ほんろうする やみの にんじゃしょうぐん", "max_hp": 12800, "enrage_hp_threshold": 5100, "element": "wind", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_07.jpg",
      "weak_elements": ["fire", "light"],
      "pattern": [{"turn_mod": 1, "name": "しっぷう にとうざん", "required_power": 2200, "damage_to_team": 1, "telegraph_text": "いま：パワー2200 の はやぎり！", "special": null}, {"turn_mod": 2, "name": "かげぶんしんの じゅつ", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "🥷2800！ ぶんしんちゅう！ ごうたいか バリアやぶりで ひっちゅう！", "special": "boss_shadow_dodge"}, {"turn_mod": 0, "name": "むそう・やみかぜ おうぎ", "required_power": 3900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 3900！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 15800, "enrage_hp_threshold": 6300, "enrage_power_bonus": 450, "pattern": [{"turn_mod": 1, "name": "しっぷう にとうざん", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "いま：パワー2800 の はやぎり！", "special": null}, {"turn_mod": 2, "name": "かげぶんしんの じゅつ", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "🥷3400！ ぶんしんちゅう！ ごうたいか バリアやぶりで ひっちゅう！", "special": "boss_shadow_dodge"}, {"turn_mod": 0, "name": "むそう・やみかぜ おうぎ", "required_power": 4700, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4700！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 19800, "enrage_hp_threshold": 7900, "enrage_power_bonus": 580, "pattern": [{"turn_mod": 1, "name": "しっぷう にとうざん", "required_power": 3300, "damage_to_team": 2, "telegraph_text": "いま：パワー3300 の はやぎり！", "special": null}, {"turn_mod": 2, "name": "かげぶんしんの じゅつ", "required_power": 4000, "damage_to_team": 2, "telegraph_text": "🥷4000！ ぶんしんちゅう！ ごうたいか バリアやぶりで ひっちゅう！", "special": "boss_shadow_dodge"}, {"turn_mod": 0, "name": "むそう・やみかぜ おうぎ", "required_power": 5500, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5500！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "かげうち マスター", "titleId": "title_boss_07", "jewels": 320},
      "visual_spec": {"image_path": "assets/bosses/boss_07.jpg"}
    },
    {
      "id": "boss_08", "number": "B08", "name": "フロスト・リヴァイアサン", "subtitle": "ぜったいれいどの ふぶきを まとう きょだい こおりりゅうじん", "max_hp": 13800, "enrage_hp_threshold": 5500, "element": "water", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 350, "image": "assets/bosses/boss_08.jpg",
      "weak_elements": ["thunder", "fire"],
      "pattern": [{"turn_mod": 1, "name": "アイシクル・ファング", "required_power": 2300, "damage_to_team": 1, "telegraph_text": "いま：パワー2300 の こおりのキバ！", "special": null}, {"turn_mod": 2, "name": "ぜったいれいど", "required_power": 2800, "damage_to_team": 2, "telegraph_text": "❄️2800！ こごえるぞ！ ほのおカードは パワー+200！", "special": "boss_frost_chill"}, {"turn_mod": 0, "name": "ブリザード・テンペスト", "required_power": 3900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 3900！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 17000, "enrage_hp_threshold": 6800, "enrage_power_bonus": 450, "pattern": [{"turn_mod": 1, "name": "アイシクル・ファング", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "いま：パワー2900 の こおりのキバ！", "special": null}, {"turn_mod": 2, "name": "ぜったいれいど", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "❄️3500！ こごえるぞ！ ほのおカードは パワー+200！", "special": "boss_frost_chill"}, {"turn_mod": 0, "name": "ブリザード・テンペスト", "required_power": 4700, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4700！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 21200, "enrage_hp_threshold": 8500, "enrage_power_bonus": 580, "pattern": [{"turn_mod": 1, "name": "アイシクル・ファング", "required_power": 3400, "damage_to_team": 2, "telegraph_text": "いま：パワー3400 の こおりのキバ！", "special": null}, {"turn_mod": 2, "name": "ぜったいれいど", "required_power": 4100, "damage_to_team": 2, "telegraph_text": "❄️4100！ こごえるぞ！ ほのおカードは パワー+200！", "special": "boss_frost_chill"}, {"turn_mod": 0, "name": "ブリザード・テンペスト", "required_power": 5500, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5500！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "SSR", "title": "ひょうりゅう げきは", "titleId": "title_boss_08", "jewels": 320},
      "visual_spec": {"image_path": "assets/bosses/boss_08.jpg"}
    },
    {
      "id": "boss_09", "number": "B09", "name": "ブラック・ナイトロード", "subtitle": "あんこくの まけんと てっぺきの たてを もつ くろき きしおう", "max_hp": 14200, "enrage_hp_threshold": 5700, "element": "dark", "team_initial_life": 6, "coop_pair_bonus": 500, "enrage_power_bonus": 380, "image": "assets/bosses/boss_09.jpg",
      "weak_elements": ["light", "fire"],
      "pattern": [{"turn_mod": 1, "name": "ダークスラッシュ", "required_power": 2400, "damage_to_team": 1, "telegraph_text": "いま：パワー2400 の まけんぎり！", "special": null}, {"turn_mod": 2, "name": "あんこくの たてがまえ", "required_power": 2900, "damage_to_team": 2, "telegraph_text": "⚔️2900！ おこりちゅうは はんげき！ バリアか かいふくを！", "special": "boss_iron_counter"}, {"turn_mod": 0, "name": "ナイトロード・ジャッジメント", "required_power": 4100, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4100！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 17500, "enrage_hp_threshold": 7000, "enrage_power_bonus": 480, "pattern": [{"turn_mod": 1, "name": "ダークスラッシュ", "required_power": 3000, "damage_to_team": 2, "telegraph_text": "いま：パワー3000 の まけんぎり！", "special": null}, {"turn_mod": 2, "name": "あんこくの たてがまえ", "required_power": 3600, "damage_to_team": 2, "telegraph_text": "⚔️3600！ おこりちゅうは はんげき！ バリアか かいふくを！", "special": "boss_iron_counter"}, {"turn_mod": 0, "name": "ナイトロード・ジャッジメント", "required_power": 4900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4900！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 22000, "enrage_hp_threshold": 8800, "enrage_power_bonus": 620, "pattern": [{"turn_mod": 1, "name": "ダークスラッシュ", "required_power": 3500, "damage_to_team": 2, "telegraph_text": "いま：パワー3500 の まけんぎり！", "special": null}, {"turn_mod": 2, "name": "あんこくの たてがまえ", "required_power": 4300, "damage_to_team": 2, "telegraph_text": "⚔️4300！ おこりちゅうは はんげき！ バリアか かいふくを！", "special": "boss_iron_counter"}, {"turn_mod": 0, "name": "ナイトロード・ジャッジメント", "required_power": 5700, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5700！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 2, "guaranteed_min_rarity": "UR", "title": "あんこく きしおうげきは", "titleId": "title_boss_09", "jewels": 350},
      "visual_spec": {"image_path": "assets/bosses/boss_09.jpg"}
    },
    {
      "id": "boss_10", "number": "B10", "name": "テンペスト・ビーストゴッド", "subtitle": "たつまきと いかづちを まとう てんくうの しししんじゅう", "max_hp": 14500, "enrage_hp_threshold": 5800, "element": "wind", "team_initial_life": 6, "coop_pair_bonus": 600, "enrage_power_bonus": 380, "image": "assets/bosses/boss_10.jpg",
      "weak_elements": ["fire", "dark"],
      "pattern": [{"turn_mod": 1, "name": "サンダー・クロー", "required_power": 2400, "damage_to_team": 1, "telegraph_text": "いま：パワー2400 の いかづちヅメ！", "special": null}, {"turn_mod": 2, "name": "しっぷうの けっかい", "required_power": 3000, "damage_to_team": 2, "telegraph_text": "🌪️3000！ ふたりで ぞくせいか しゅぞくを そろえると +700！", "special": "boss_storm_gale"}, {"turn_mod": 0, "name": "ゴッド・テンペストローア", "required_power": 4100, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4100！ バリアで ふせげ！", "special": "heavy_attack"}],
      "hard": {"max_hp": 18000, "enrage_hp_threshold": 7200, "enrage_power_bonus": 480, "pattern": [{"turn_mod": 1, "name": "サンダー・クロー", "required_power": 3000, "damage_to_team": 2, "telegraph_text": "いま：パワー3000 の いかづちヅメ！", "special": null}, {"turn_mod": 2, "name": "しっぷうの けっかい", "required_power": 3700, "damage_to_team": 2, "telegraph_text": "🌪️3700！ ふたりで ぞくせいか しゅぞくを そろえると +700！", "special": "boss_storm_gale"}, {"turn_mod": 0, "name": "ゴッド・テンペストローア", "required_power": 4900, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 4900！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "extreme": {"max_hp": 22500, "enrage_hp_threshold": 9000, "enrage_power_bonus": 620, "pattern": [{"turn_mod": 1, "name": "サンダー・クロー", "required_power": 3600, "damage_to_team": 2, "telegraph_text": "いま：パワー3600 の いかづちヅメ！", "special": null}, {"turn_mod": 2, "name": "しっぷうの けっかい", "required_power": 4400, "damage_to_team": 3, "telegraph_text": "🌪️4400！ ふたりで ぞくせいか しゅぞくを そろえると +700！", "special": "boss_storm_gale"}, {"turn_mod": 0, "name": "ゴッド・テンペストローア", "required_power": 5800, "damage_to_team": 3, "telegraph_text": "⚠️ひっさつ！ 5800！ バリアで ふせげ！", "special": "heavy_attack"}]},
      "reward": {"packs": 3, "guaranteed_min_rarity": "UR", "title": "あらしの かみげきは", "titleId": "title_boss_10", "jewels": 380},
      "visual_spec": {"image_path": "assets/bosses/boss_10.jpg"}
    }
  ];

  const PRESET_DECKS = {
    "balance": {"id": "balance", "name": "おすすめバランス", "cards": ["robo_01", "robo_02", "dragon_01", "dragon_02", "knight_01", "knight_02", "dino_01", "dino_02", "ninja_01", "space_01"]},
    "fusion_focus": {"id": "fusion_focus", "name": "ごうたいねらい", "cards": ["robo_01", "robo_02", "dino_01", "dino_02", "dragon_01", "dragon_02", "knight_01", "knight_02", "ninja_01", "space_02"]},
    "power_rush": {"id": "power_rush", "name": "パワーごりおし", "cards": ["robo_01", "dragon_01", "dragon_02", "dino_01", "dino_02", "robo_02", "space_02", "knight_02", "ninja_02", "space_01"]},
    "trick_guard": {"id": "trick_guard", "name": "まもり＆ぎゃくてん", "cards": ["robo_01", "robo_02", "knight_01", "knight_02", "ninja_01", "ninja_02", "dragon_02", "space_01", "space_02", "dino_01"]}
  };

  const DECK_PRESET_NAMES = [
    "バランスデッキ",
    "ごうたいデッキ",
    "パワーデッキ",
    "まもりデッキ",
    "ほのおデッキ",
    "かぜデッキ",
    "かみなりデッキ",
    "みずデッキ",
    "ひかりデッキ",
    "ロボデッキ",
    "ドラゴンデッキ",
    "ナイトデッキ",
    "きょうりゅうデッキ",
    "にんじゃデッキ",
    "うちゅうデッキ",
    "さいきょうデッキ",
    "やみデッキ",
    "けものデッキ",
    "まほうデッキ",
    "げんじゅうデッキ",
    "タワーちょうせんデッキ",
    "レジェンドデッキ",
    "ボスきりふだデッキ"
  ];

  const UI_ASSETS = {
    "app_icon": "assets/ui/app_icon.jpg",
    "card_back": "assets/ui/card_back.jpg",
    "arena_bg": "assets/ui/arena_bg.jpg"
  };

  const indexById = (list) => list.reduce((map, item) => { map[item.id] = item; return map; }, {});
  const CARDS_BY_ID = indexById(CARDS);
  const BOSSES_BY_ID = indexById(BOSSES);

  const NORMAL_IDS = CARDS.filter((c) => c.category === 'normal').map((c) => c.id);
  const BOSS_CARD_IDS = CARDS.filter((c) => c.category === 'boss').map((c) => c.id);
  const DECKABLE_IDS = CARDS.filter((c) => c.category === 'normal' || c.category === 'boss').map((c) => c.id);
  const FUSION_IDS = CARDS.filter((c) => c.category === 'fusion').map((c) => c.id);

  function isDeckableCard(cardOrId) {
    const c = typeof cardOrId === 'string' ? CARDS_BY_ID[cardOrId] : cardOrId;
    return Boolean(c && (c.category === 'normal' || c.category === 'boss'));
  }

  function isBossCard(cardOrId) {
    const c = typeof cardOrId === 'string' ? CARDS_BY_ID[cardOrId] : cardOrId;
    return Boolean(c && c.category === 'boss');
  }

  function getExtremeTitleId(bossId) {
    if (typeof bossId !== 'string') return null;
    const m = /^boss_(\d+)$/.exec(bossId);
    if (!m) return null;
    return 'title_boss_ex_' + m[1];
  }

  /** きょうのおすすめルール。端末の日付で毎日1つずつ順に変わる（date は省略可）。 */
  function getTodaysRecommendedRule(date) {
    const d = Object.prototype.toString.call(date) === '[object Date]' && !isNaN(date) ? date : new Date();
    const dayNumber = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    const n = SPECIAL_RULES.length;
    return SPECIAL_RULES[((dayNumber % n) + n) % n];
  }

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.keys(value).forEach((key) => deepFreeze(value[key]));
    }
    return value;
  }

  BCB.Data = deepFreeze({
    APP_VERSION,
    CARDS, CARDS_BY_ID, BOSSES, BOSSES_BY_ID, BOSS_LEVELS,
    ELEMENTS, TRIBES, SKILLS, RARITIES, RARITY_RANK, RARITY_ORDER, STYLES,
    SPECIAL_RULES, PRESET_DECKS, UI_ASSETS, DECK_PRESET_NAMES, BASE_ARTS_NEW,
    NORMAL_IDS, FUSION_IDS, BOSS_CARD_IDS, DECKABLE_IDS,
    BOSS_TO_CARD_MAP, CARD_TO_BOSS_MAP, BOSS_FOCUS_MAP, RULES_V3,
    DATA_VERSION: V3_BOSS ? 3 : (V2 ? 2 : 1),
    HAS_V2_CARDS: Boolean(V2),
    HAS_V3_BOSS_CARDS: Boolean(V3_BOSS),
    isDeckableCard,
    isBossCard,
    getExtremeTitleId,
    getTodaysRecommendedRule
  });

  /* =========================================================
   * 2. セーブ管理 window.BCB.Save（v3.0 / v1→2→3自動移行・破損検知＆無書込み読込・ボス対応）
   * =======================================================*/
  const SAVE_KEY = 'brave_cross_battle_save_v3';
  const BACKUP_KEY = 'brave_cross_battle_save_v3_backup';
  const BROKEN_KEY = 'brave_cross_battle_save_v3_broken';
  const V2_SAVE_KEY = 'brave_cross_battle_save_v2';
  const V2_BACKUP_KEY = 'brave_cross_battle_save_v2_backup';
  const V1_SAVE_KEY = 'brave_cross_battle_save_v1';
  const V1_BACKUP_KEY = 'brave_cross_battle_save_v1_backup';
  const SAVE_VERSION = 3;
  const MAX_KIRA = 5;
  const EXCHANGE_COST = 5;
  const DECK_SIZE = 10;
  const DECK_SLOTS = 5;
  const BOSS_CARD_DECK_LIMIT = RULES_V3.BOSS_CARD_DECK_LIMIT || 2;
  const MAX_COUNT = 999999;
  const MAX_RECORDED_MATCH_IDS = 50;
  const MAX_PENDING_REWARD_PACKS = 50;
  const VALID_PACK_RARITIES = new Set(['N', 'R', 'SR', 'SSR', 'UR', 'LR', 'BOSS']);
  const VALID_PACK_PLAYERS = new Set(['p1', 'p2', 'team']);
  const DEFAULT_MAX_HEARTS = 5;
  const DEFAULT_FREE_REROLLS = 3;
  const WELCOME_JEWELS = 1000;
  const WELCOME_TICKETS = 3;
  const V3_CELEBRATION_JEWELS = 500;
  const V3_CELEBRATION_TICKETS = 2;

  const SHARD_GAIN_ON_DUPE = Object.freeze({
    N: 5, R: 15, SR: 40, SSR: 100, UR: 250, LR: 500, BOSS: 800
  });
  const SHARD_OVERFLOW_ON_DUPE = Object.freeze({
    N: 10, R: 30, SR: 80, SSR: 200, UR: 500, LR: 1000, BOSS: 1600
  });

  const NORMAL_ID_SET = new Set(NORMAL_IDS);
  const BOSS_CARD_ID_SET = new Set(BOSS_CARD_IDS);
  const DECKABLE_ID_SET = new Set(DECKABLE_IDS);
  const STARTER_IDS = CARDS.filter((c) => c.starter_owned).map((c) => c.id);

  // 初期デッキ5枠（どれも初期所持カードだけで組めるので、全スロットがすぐ遊べる）
  const P2_FIRST_DECK = ['robo_01', 'robo_02', 'dragon_01', 'dragon_02', 'knight_01',
    'knight_02', 'dino_01', 'dino_02', 'ninja_02', 'space_02'];
  const NEW_TRIBES_DEFAULT_DECK = (CARDS_BY_ID.beast_01 && CARDS_BY_ID.mage_01 && CARDS_BY_ID.phantom_01)
    ? ['beast_01', 'mage_01', 'phantom_01', 'robo_01', 'dragon_01', 'knight_01', 'dino_02', 'ninja_02', 'space_01', 'space_02']
    : PRESET_DECKS.balance.cards;
  const TOWER_DEFAULT_DECK = ['robo_01', 'robo_02', 'dragon_02', 'knight_01', 'knight_02',
    'dino_02', 'ninja_01', 'ninja_02', 'space_01', 'space_02'];

  const DEFAULT_DECKS = {
    p1: [
      { name: 'バランスデッキ', cards: PRESET_DECKS.balance.cards },
      { name: 'ごうたいデッキ', cards: PRESET_DECKS.fusion_focus.cards },
      { name: 'パワーデッキ', cards: PRESET_DECKS.power_rush.cards },
      { name: 'しんぞくせいデッキ', cards: NEW_TRIBES_DEFAULT_DECK },
      { name: 'タワーちょうせんデッキ', cards: TOWER_DEFAULT_DECK }
    ],
    p2: [
      { name: 'バランスデッキ', cards: P2_FIRST_DECK },
      { name: 'ごうたいデッキ', cards: PRESET_DECKS.fusion_focus.cards },
      { name: 'まもりデッキ', cards: PRESET_DECKS.trick_guard.cards },
      { name: 'しんぞくせいデッキ', cards: NEW_TRIBES_DEFAULT_DECK },
      { name: 'タワーちょうせんデッキ', cards: TOWER_DEFAULT_DECK }
    ]
  };

  const VALID_BATTLE_SPEEDS = ['normal', 'fast'];
  const VALID_HANDICAP_PRESETS = ['none', 'light', 'super'];

  const DEFAULT_SETTINGS = {
    bgm_volume: 0.6,
    se_volume: 0.9,
    muted: false,
    battle_speed: 'normal',
    favorite_card_id: null,
    handicap_preset: 'none',
    hand_privacy_guard: false,
    hero_guide_glow: true,
    reduced_flash: false,
    flat_pvp_mode: false
  };

  const STAT_KEYS = [
    'matches_played', 'p1_wins', 'p2_wins', 'coop_wins', 'cpu_wins', 'cpu_hard_wins',
    'fusions_summoned', 'evolutions_done', 'burst_wins',
    'boss_cards_summoned', 'boss_clashes', 'overdrives_used', 'giant_killings', 'extreme_boss_clears'
  ];

  const BOSS_REPEAT_SHARDS = Object.freeze({ normal: 30, hard: 60, extreme: 120 });
  const BOSS_REPEAT_DROP_RATE = Object.freeze({ normal: 0.10, hard: 0.20, extreme: 0.35 });

  let cache = null; // 読み込み済みのセーブデータ
  let lastCommittedSnapshot = null; // 最後に確定した正常状態のスナップショット（書込失敗時ロールバック用）
  let refusedNewerSave = false; // 未知の新バージョンを保護するため上書き・初期化を拒否するロック
  let lastLoadError = null;
  let lastSaveError = null;
  let lastLoadStatus = {
    source: 'none',
    status: 'none',
    migratedFromV1: false,
    migratedFromV2: false,
    recoveredFromBackup: false,
    primaryCorrupted: false,
    corruptionReason: null,
    storageReadable: true,
    error: null
  };

  /* ---------- 小さな道具 ---------- */
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const asObj = (v) => (isObj(v) ? v : {});
  const cardOf = (id) => (typeof id === 'string' && has(CARDS_BY_ID, id) ? CARDS_BY_ID[id] : null);
  const toCount = (v, min) => {
    const n = typeof v === 'number' && isFinite(v) ? Math.floor(v) : min;
    return Math.min(MAX_COUNT, Math.max(min, n));
  };
  const deepClone = (v) => {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; }
  };
  const isFiniteIntInRange = (v, min, max) =>
    typeof v === 'number' && isFinite(v) && v >= min && v <= max;

  function formatDateKey(date) {
    const d = Object.prototype.toString.call(date) === '[object Date]' && !isNaN(date) ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function createNewerSaveError(foundVersion) {
    const err = new Error(
      'あたらしい バージョンの セーブデータ (v' + foundVersion + ') のため よみこめません。アプリを こうしんしてください。'
    );
    err.name = 'NewerSaveError';
    err.code = 'NEWER_SAVE_VERSION';
    err.saveVersion = foundVersion;
    err.supportedVersion = SAVE_VERSION;
    return err;
  }

  /* ---------- 保存領域（未作成・読取不能・破損・書込失敗を厳密に区別） ---------- */
  function getStorageSafe() {
    try {
      const s = root.localStorage || null;
      if (!s) return { ok: false, storage: null, error: 'storage_unavailable', message: 'ほぞん領域が つかえません' };
      return { ok: true, storage: s, error: null, message: null };
    } catch (e) {
      return {
        ok: false,
        storage: null,
        error: 'storage_access_denied',
        message: String((e && e.message) || 'ほぞん領域に アクセスできません')
      };
    }
  }

  function storageReadSafe(key) {
    const sRes = getStorageSafe();
    if (!sRes.ok) {
      return { ok: false, raw: null, error: sRes.error, message: sRes.message };
    }
    try {
      const raw = sRes.storage.getItem(key);
      return { ok: true, raw: typeof raw === 'string' ? raw : null, error: null, message: null };
    } catch (e) {
      return {
        ok: false,
        raw: null,
        error: 'storage_read_failed',
        message: String((e && e.message) || 'セーブデータの よみだしに しっぱいしました')
      };
    }
  }

  function storageWriteSafe(key, text) {
    const sRes = getStorageSafe();
    if (!sRes.ok) {
      return { ok: false, error: sRes.error, message: sRes.message };
    }
    try {
      sRes.storage.setItem(key, text);
      return { ok: true, error: null, message: null };
    } catch (e) {
      const msg = String((e && e.message) || 'ほぞんに しっぱいしました');
      const isQuota = Boolean(
        e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota/i.test(msg))
      );
      return {
        ok: false,
        error: isQuota ? 'quota_exceeded' : 'storage_write_failed',
        message: msg
      };
    }
  }

  function storageRemoveSafe(key) {
    const sRes = getStorageSafe();
    if (!sRes.ok) return false;
    try {
      sRes.storage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  function parseState(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const value = JSON.parse(raw);
      return isObj(value) ? value : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- 厳格バリデーション（補完前に必須構造・数値範囲・参照を検査） ---------- */
  function validateRawSave(rawObj) {
    const fail = (reason, version, isNewer) => ({
      valid: false,
      reason: reason,
      version: version === undefined ? null : version,
      isNewer: Boolean(isNewer)
    });

    if (!isObj(rawObj)) return fail('not_an_object', null, false);

    // 1. 版番号チェック
    let version = 1;
    if (rawObj.version !== undefined && rawObj.version !== null) {
      if (typeof rawObj.version !== 'number' || !isFinite(rawObj.version) || Math.floor(rawObj.version) !== rawObj.version) {
        return fail('bad_version', null, false);
      }
      version = rawObj.version;
    }
    if (version < 1) return fail('bad_version', version, false);
    if (version > SAVE_VERSION) return fail('newer_version', version, true);

    // 2. collection 必須・非空・型/範囲チェック
    if (!isObj(rawObj.collection)) return fail('missing_collection', version, false);
    const colKeys = Object.keys(rawObj.collection);
    let ownedKnownCount = 0;
    for (let i = 0; i < colKeys.length; i++) {
      const id = colKeys[i];
      const entry = rawObj.collection[id];
      if (!isObj(entry)) return fail('corrupt_collection_entry', version, false);
      if (entry.owned !== undefined && typeof entry.owned !== 'boolean') {
        return fail('invalid_collection_owned', version, false);
      }
      if (entry.kira_level !== undefined && !isFiniteIntInRange(entry.kira_level, 1, MAX_KIRA)) {
        return fail('invalid_kira_level', version, false);
      }
      if (entry.count !== undefined && !isFiniteIntInRange(entry.count, 0, MAX_COUNT)) {
        return fail('invalid_card_count', version, false);
      }
      if (entry.owned === true && has(CARDS_BY_ID, id)) {
        ownedKnownCount += 1;
      }
    }
    if (ownedKnownCount === 0) return fail('empty_collection', version, false);

    // 3. decks 必須・配列・先頭デッキ有効性チェック
    if (!isObj(rawObj.decks)) return fail('missing_decks', version, false);
    const sides = ['p1', 'p2'];
    for (let s = 0; s < sides.length; s++) {
      const list = rawObj.decks[sides[s]];
      if (!Array.isArray(list) || list.length === 0) return fail('invalid_decks', version, false);
      for (let d = 0; d < list.length; d++) {
        const deck = list[d];
        if (!isObj(deck) || !Array.isArray(deck.cards)) return fail('invalid_deck_entry', version, false);
        if (d === 0 && deck.cards.length !== DECK_SIZE) return fail('invalid_deck_size', version, false);
        for (let c = 0; c < deck.cards.length; c++) {
          if (typeof deck.cards[c] !== 'string' || !deck.cards[c]) {
            return fail('invalid_deck_card_id', version, false);
          }
        }
      }
    }

    // 4. クロススター範囲
    if (rawObj.cross_stars !== undefined) {
      if (!isFiniteIntInRange(rawObj.cross_stars, 0, MAX_COUNT)) {
        return fail('invalid_cross_stars', version, false);
      }
    } else if (version >= 2) {
      return fail('missing_cross_stars', version, false);
    }

    // 5. v2 以降の必須構造・数値範囲チェック
    if (version >= 2) {
      if (!isFiniteIntInRange(rawObj.cross_jewels, 0, MAX_COUNT)) {
        return fail('invalid_cross_jewels', version, false);
      }
      if (!isFiniteIntInRange(rawObj.cross_shards, 0, MAX_COUNT)) {
        return fail('invalid_cross_shards', version, false);
      }
      if (!isObj(rawObj.tickets)) return fail('missing_tickets', version, false);
      const tKeys = ['normal', 'ten', 'ssr', 'ur'];
      for (let i = 0; i < tKeys.length; i++) {
        const tk = tKeys[i];
        if (rawObj.tickets[tk] !== undefined && !isFiniteIntInRange(rawObj.tickets[tk], 0, MAX_COUNT)) {
          return fail('invalid_tickets', version, false);
        }
      }
      if (!isObj(rawObj.boss_defeated)) return fail('missing_boss_defeated', version, false);
      if (!isObj(rawObj.settings)) return fail('missing_settings', version, false);
      if (!isObj(rawObj.stats)) return fail('missing_stats', version, false);
      if (!isObj(rawObj.gacha)) return fail('missing_gacha', version, false);
      if (rawObj.gacha.pity_ur !== undefined && !isFiniteIntInRange(rawObj.gacha.pity_ur, 0, 50)) {
        return fail('invalid_pity_ur', version, false);
      }
      if (rawObj.gacha.pity_lr !== undefined && !isFiniteIntInRange(rawObj.gacha.pity_lr, 0, 80)) {
        return fail('invalid_pity_lr', version, false);
      }
      if (rawObj.titles !== undefined && (!isObj(rawObj.titles) || !Array.isArray(rawObj.titles.unlocked))) {
        return fail('invalid_titles', version, false);
      }
    }

    // 6. v3 固有のチェック
    if (version >= 3) {
      if (rawObj.gacha.pity_boss !== undefined && !isFiniteIntInRange(rawObj.gacha.pity_boss, 0, 40)) {
        return fail('invalid_pity_boss', version, false);
      }
      if (rawObj.pending_v3_boss_gifts !== undefined && !Array.isArray(rawObj.pending_v3_boss_gifts)) {
        return fail('invalid_pending_gifts', version, false);
      }
      if (rawObj.pending_reward_packs !== undefined) {
        if (!Array.isArray(rawObj.pending_reward_packs) || rawObj.pending_reward_packs.length > MAX_PENDING_REWARD_PACKS) {
          return fail('invalid_pending_reward_packs', version, false);
        }
        for (let i = 0; i < rawObj.pending_reward_packs.length; i++) {
          const p = rawObj.pending_reward_packs[i];
          if (!isObj(p) || typeof p.id !== 'string' || !p.id.trim()) {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.reason !== undefined && p.reason !== null && typeof p.reason !== 'string') {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.mode !== undefined && p.mode !== null && typeof p.mode !== 'string') {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.guaranteedMinRarity !== undefined && p.guaranteedMinRarity !== null &&
              (typeof p.guaranteedMinRarity !== 'string' || !VALID_PACK_RARITIES.has(p.guaranteedMinRarity))) {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.createdAt !== undefined && p.createdAt !== null &&
              typeof p.createdAt !== 'number' && typeof p.createdAt !== 'string') {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.player !== undefined && p.player !== null &&
              (typeof p.player !== 'string' || !VALID_PACK_PLAYERS.has(p.player.trim()))) {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.rotate !== undefined && p.rotate !== null && typeof p.rotate !== 'boolean') {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
          if (p.layout !== undefined && p.layout !== null && typeof p.layout !== 'string') {
            return fail('invalid_pending_reward_pack_entry', version, false);
          }
        }
      }
      if (rawObj.boss_first_grants !== undefined && !isObj(rawObj.boss_first_grants)) {
        return fail('invalid_boss_first_grants', version, false);
      }
    }

    return { valid: true, reason: null, version: version, isNewer: false };
  }

  /* ---------- 純関数マイグレーション（save-systems 準拠） ---------- */
  /**
   * v1 セーブデータから v2 スキーマへの純関数マイグレーション。
   * 入力オブジェクトは変更しない。v1の元キー削除も行わない。
   */
  function migrate_1_to_2(v1Raw, date) {
    const src = isObj(v1Raw) ? (deepClone(v1Raw) || {}) : {};
    const today = formatDateKey(date);

    // 1. 所持カード完全コピー ＋ 新3種族初期所持（starter_owned）追加
    const rawCol = asObj(src.collection);
    const collection = {};
    Object.keys(rawCol).forEach((id) => {
      const entry = asObj(rawCol[id]);
      if (entry.owned === true) {
        collection[id] = {
          owned: true,
          kira_level: Math.min(MAX_KIRA, toCount(entry.kira_level, 1)),
          count: toCount(entry.count, 1)
        };
      }
    });
    STARTER_IDS.forEach((id) => {
      if (!has(collection, id)) {
        collection[id] = { owned: true, kira_level: 1, count: 1 };
      }
    });

    // 2. ボス撃破記録引き継ぎ（初回撃破フラグを正として維持）＋ 撃破済みボス称号の自動解放
    const rawBosses = asObj(src.boss_defeated);
    const bossDefeated = {};
    const unlockedTitles = ['title_rookie'];
    BOSSES.forEach((boss) => {
      const entry = asObj(rawBosses[boss.id]);
      const hardCleared = entry.hard_cleared === true;
      const extremeCleared = entry.extreme_cleared === true;
      const cleared = entry.cleared === true || hardCleared || extremeCleared;
      const clearCount = toCount(entry.clear_count, cleared ? 1 : 0);
      bossDefeated[boss.id] = {
        cleared: cleared,
        clear_count: clearCount,
        hard_cleared: hardCleared,
        hard_clear_count: toCount(entry.hard_clear_count, hardCleared ? 1 : 0),
        extreme_cleared: extremeCleared,
        extreme_clear_count: toCount(entry.extreme_clear_count, extremeCleared ? 1 : 0)
      };
      if (cleared && boss.reward && boss.reward.titleId && unlockedTitles.indexOf(boss.reward.titleId) < 0) {
        unlockedTitles.push(boss.reward.titleId);
      }
    });

    // 3. 既存3枠デッキを維持し、枠3・枠4を追加
    const rawDecks = asObj(src.decks);
    const decks = {};
    ['p1', 'p2'].forEach((side) => {
      const list = Array.isArray(rawDecks[side]) ? rawDecks[side] : [];
      decks[side] = DEFAULT_DECKS[side].map((fallback, idx) => {
        if (idx < 3 && list[idx]) {
          return {
            name: typeof list[idx].name === 'string' ? list[idx].name : fallback.name,
            cards: Array.isArray(list[idx].cards) ? list[idx].cards.slice() : fallback.cards.slice()
          };
        }
        return { name: fallback.name, cards: fallback.cards.slice() };
      });
    });

    // 4. クロススター維持 ＋ 移行お祝いボーナス（1000J + 通常チケ3 + かけら cross_stars*20）
    const crossStars = toCount(src.cross_stars, 0);
    const bonusShards = toCount(crossStars * 20, 0);

    // 5. 設定・統計引き継ぎ
    const rawSettings = asObj(src.settings);
    const settings = Object.assign({}, DEFAULT_SETTINGS, rawSettings, {
      flat_pvp_mode: typeof rawSettings.flat_pvp_mode === 'boolean' ? rawSettings.flat_pvp_mode : false
    });

    const rawStats = asObj(src.stats);
    const stats = {};
    STAT_KEYS.forEach((k) => { stats[k] = toCount(rawStats[k], 0); });

    return {
      version: 2,
      collection: collection,
      boss_defeated: bossDefeated,
      cross_stars: crossStars,
      cross_jewels: WELCOME_JEWELS,
      cross_shards: bonusShards,
      tickets: { normal: WELCOME_TICKETS, ten: 0, ssr: 0, ur: 0 },
      packs_opened: toCount(src.packs_opened, 0),
      gacha: {
        total_pulls: 0,
        pity_ur: 0,
        pity_lr: 0,
        lr_obtained: 0,
        two_stage_upgrades: 0
      },
      lucky_shuffle: {
        hearts: DEFAULT_MAX_HEARTS,
        max_hearts: DEFAULT_MAX_HEARTS,
        last_heart_reset_date: today,
        miss_streak: 0,
        free_rerolls_left: DEFAULT_FREE_REROLLS,
        total_plays: 0,
        ur_plus_hits: 0,
        boards: []
      },
      login_bonus: {
        total_days: 0,
        cycle_day: 0,
        last_claim_date: null
      },
      missions: {
        daily_date: today,
        daily_progress: {},
        daily_claimed: {},
        achievement_progress: {},
        achievement_claimed: {},
        dex_milestones_claimed: {}
      },
      titles: {
        unlocked: unlockedTitles,
        equipped: { p1: 'title_rookie', p2: 'title_rookie' }
      },
      tower_profile: {
        best_floor: 0,
        total_clears: 0,
        discovered_relics: [],
        daily_history: {},
        daily_rankings: []
      },
      decks: decks,
      settings: settings,
      stats: stats
    };
  }

  /**
   * v2 セーブデータから v3 スキーマへの純関数マイグレーション。
   * - 入力オブジェクトは絶対に変更しない（deepClone上で構築）。
   * - v2 / v1 キーの削除は絶対に行わない。
   * - 旧版 boss_defeated[bossId].cleared（初回撃破フラグ。討伐回数は使わない）が true のボスについて、
   *   対応する boss_card_XX を一度だけ付与し、boss_first_grants / pending_v3_boss_gifts へ記録する。
   * - 再移行されても boss_first_grants / v3_celebration_granted により重複付与しない。
   */
  function migrate_2_to_3(v2Raw, date) {
    const src = isObj(v2Raw) ? (deepClone(v2Raw) || {}) : {};
    const today = formatDateKey(date);

    // 1. collection を100%無損失コピー
    const rawCol = asObj(src.collection);
    const collection = {};
    Object.keys(rawCol).forEach((id) => {
      const entry = asObj(rawCol[id]);
      if (entry.owned === true) {
        collection[id] = {
          owned: true,
          kira_level: Math.min(MAX_KIRA, toCount(entry.kira_level, 1)),
          count: toCount(entry.count, 1)
        };
      }
    });
    STARTER_IDS.forEach((id) => {
      if (!has(collection, id)) {
        collection[id] = { owned: true, kira_level: 1, count: 1 };
      }
    });

    // 2. boss_defeated 無損失コピー（初回撃破フラグを厳格維持）
    const rawBosses = asObj(src.boss_defeated);
    const bossDefeated = {};
    BOSSES.forEach((boss) => {
      const entry = asObj(rawBosses[boss.id]);
      const cleared = entry.cleared === true;
      const hardCleared = entry.hard_cleared === true;
      const extremeCleared = entry.extreme_cleared === true;
      bossDefeated[boss.id] = {
        cleared: cleared,
        clear_count: toCount(entry.clear_count, cleared ? 1 : 0),
        hard_cleared: hardCleared,
        hard_clear_count: toCount(entry.hard_clear_count, hardCleared ? 1 : 0),
        extreme_cleared: extremeCleared,
        extreme_clear_count: toCount(entry.extreme_clear_count, extremeCleared ? 1 : 0)
      };
    });

    // 3. titles コピー
    const rawTitles = asObj(src.titles);
    const unlockedSet = new Set(['title_rookie']);
    if (Array.isArray(rawTitles.unlocked)) {
      rawTitles.unlocked.forEach((t) => {
        if (typeof t === 'string' && t.trim()) unlockedSet.add(t.trim());
      });
    }

    // 4. 撃破済みボスのプレイアブルカード自動解放（初回撃破フラグ cleared のみ使用・重複付与防止）
    const rawGrants = asObj(src.boss_first_grants);
    const bossFirstGrants = {};
    Object.keys(rawGrants).forEach((bid) => {
      const g = asObj(rawGrants[bid]);
      bossFirstGrants[bid] = {
        normal: g.normal === true,
        hard: g.hard === true,
        extreme: g.extreme === true,
        migrated_grant: g.migrated_grant === true
      };
    });

    const pendingGifts = Array.isArray(src.pending_v3_boss_gifts)
      ? (deepClone(src.pending_v3_boss_gifts) || [])
      : [];

    BOSSES.forEach((boss) => {
      const rec = bossDefeated[boss.id];
      const grantRec = bossFirstGrants[boss.id] || {
        normal: false,
        hard: false,
        extreme: false,
        migrated_grant: false
      };

      // 極称号は extreme_cleared === true なら確実に解放
      if (rec.extreme_cleared === true) {
        const exTitleId = getExtremeTitleId(boss.id);
        if (exTitleId) unlockedSet.add(exTitleId);
      }

      // 初回撃破フラグ cleared === true のみでカード付与判定（clear_count は使わない）
      if (rec.cleared === true && !grantRec.migrated_grant && !grantRec.normal) {
        const cardId = BOSS_TO_CARD_MAP[boss.id];
        if (cardId && has(CARDS_BY_ID, cardId)) {
          const targetLevel = rec.extreme_cleared === true
            ? 3
            : (rec.hard_cleared === true ? 2 : 1);
          if (!has(collection, cardId)) {
            collection[cardId] = { owned: true, kira_level: targetLevel, count: 1 };
          } else {
            collection[cardId].kira_level = Math.min(
              MAX_KIRA,
              Math.max(collection[cardId].kira_level, targetLevel)
            );
          }
          grantRec.normal = true;
          if (rec.hard_cleared === true) grantRec.hard = true;
          if (rec.extreme_cleared === true) grantRec.extreme = true;
          grantRec.migrated_grant = true;

          const alreadyInPending = pendingGifts.some((g) => isObj(g) && g.cardId === cardId);
          if (!alreadyInPending) {
            pendingGifts.push({
              cardId: cardId,
              bossId: boss.id,
              kiraLevel: targetLevel,
              reason: rec.extreme_cleared === true
                ? 'v2_extreme_cleared'
                : (rec.hard_cleared === true ? 'v2_hard_cleared' : 'v2_cleared')
            });
          }
        }
      }
      bossFirstGrants[boss.id] = grantRec;
    });

    const rawEquipped = asObj(rawTitles.equipped);
    const titles = {
      unlocked: Array.from(unlockedSet),
      equipped: {
        p1: typeof rawEquipped.p1 === 'string' && unlockedSet.has(rawEquipped.p1) ? rawEquipped.p1 : 'title_rookie',
        p2: typeof rawEquipped.p2 === 'string' && unlockedSet.has(rawEquipped.p2) ? rawEquipped.p2 : 'title_rookie'
      }
    };

    // 5. 通貨・チケット引き継ぎ ＋ v3お祝いボーナス（+500ジュエル, +2ガチャチケット：一度だけ）
    const alreadyCelebrated = src.v3_celebration_granted === true;
    const rawTickets = asObj(src.tickets);
    const tickets = {
      normal: toCount(rawTickets.normal, 0) + (alreadyCelebrated ? 0 : V3_CELEBRATION_TICKETS),
      ten: toCount(rawTickets.ten, 0),
      ssr: toCount(rawTickets.ssr, 0),
      ur: toCount(rawTickets.ur, 0)
    };
    const crossJewels = toCount(
      toCount(src.cross_jewels, 0) + (alreadyCelebrated ? 0 : V3_CELEBRATION_JEWELS),
      0
    );

    // 6. gacha / lucky_shuffle / login_bonus / missions / tower_profile / decks / settings / stats 無損失コピー
    const rawGacha = asObj(src.gacha);
    const gacha = {
      total_pulls: toCount(rawGacha.total_pulls, 0),
      pity_ur: Math.min(50, toCount(rawGacha.pity_ur, 0)),
      pity_lr: Math.min(80, toCount(rawGacha.pity_lr, 0)),
      pity_boss: Math.min(40, toCount(rawGacha.pity_boss, 0)),
      lr_obtained: toCount(rawGacha.lr_obtained, 0),
      boss_obtained: toCount(rawGacha.boss_obtained, 0),
      two_stage_upgrades: toCount(rawGacha.two_stage_upgrades, 0)
    };

    const rawShuffle = asObj(src.lucky_shuffle);
    const maxHearts = Math.max(1, Math.min(20, toCount(rawShuffle.max_hearts, DEFAULT_MAX_HEARTS)));
    const luckyShuffle = {
      hearts: has(rawShuffle, 'hearts') && typeof rawShuffle.hearts === 'number'
        ? Math.min(maxHearts, toCount(rawShuffle.hearts, 0))
        : maxHearts,
      max_hearts: maxHearts,
      last_heart_reset_date: typeof rawShuffle.last_heart_reset_date === 'string' && rawShuffle.last_heart_reset_date
        ? rawShuffle.last_heart_reset_date
        : today,
      miss_streak: toCount(rawShuffle.miss_streak, 0),
      free_rerolls_left: has(rawShuffle, 'free_rerolls_left') && typeof rawShuffle.free_rerolls_left === 'number'
        ? Math.min(20, toCount(rawShuffle.free_rerolls_left, 0))
        : DEFAULT_FREE_REROLLS,
      total_plays: toCount(rawShuffle.total_plays, 0),
      ur_plus_hits: toCount(rawShuffle.ur_plus_hits, 0),
      boards: Array.isArray(rawShuffle.boards) ? (deepClone(rawShuffle.boards) || []) : []
    };

    const rawLogin = asObj(src.login_bonus);
    const loginBonus = {
      total_days: toCount(rawLogin.total_days, 0),
      cycle_day: Math.min(7, toCount(rawLogin.cycle_day, 0)),
      last_claim_date: typeof rawLogin.last_claim_date === 'string' && rawLogin.last_claim_date
        ? rawLogin.last_claim_date
        : null
    };

    const rawMissions = asObj(src.missions);
    const missions = {
      daily_date: typeof rawMissions.daily_date === 'string' && rawMissions.daily_date
        ? rawMissions.daily_date
        : today,
      daily_progress: normalizeNumberMap(rawMissions.daily_progress),
      daily_claimed: normalizeBoolMap(rawMissions.daily_claimed),
      achievement_progress: normalizeNumberMap(rawMissions.achievement_progress),
      achievement_claimed: normalizeBoolMap(rawMissions.achievement_claimed),
      dex_milestones_claimed: normalizeBoolMap(rawMissions.dex_milestones_claimed)
    };

    const rawTower = asObj(src.tower_profile);
    const towerProfile = {
      best_floor: toCount(rawTower.best_floor, 0),
      total_clears: toCount(rawTower.total_clears, 0),
      discovered_relics: Array.isArray(rawTower.discovered_relics) ? rawTower.discovered_relics.slice() : [],
      daily_history: isObj(rawTower.daily_history) ? (deepClone(rawTower.daily_history) || {}) : {},
      daily_rankings: Array.isArray(rawTower.daily_rankings) ? (deepClone(rawTower.daily_rankings) || []) : []
    };

    const rawDecks = asObj(src.decks);
    const decks = {};
    ['p1', 'p2'].forEach((side) => {
      const list = Array.isArray(rawDecks[side]) ? rawDecks[side] : [];
      decks[side] = DEFAULT_DECKS[side].map((fallback, idx) => {
        if (list[idx] && isObj(list[idx])) {
          return {
            name: typeof list[idx].name === 'string' ? list[idx].name : fallback.name,
            cards: Array.isArray(list[idx].cards) ? list[idx].cards.slice() : fallback.cards.slice()
          };
        }
        return { name: fallback.name, cards: fallback.cards.slice() };
      });
    });

    const settings = normalizeSettings(src.settings, DEFAULT_SETTINGS);

    const rawStats = asObj(src.stats);
    const stats = {};
    STAT_KEYS.forEach((k) => { stats[k] = toCount(rawStats[k], 0); });

    const recordedMatchIds = Array.isArray(src.recorded_match_ids)
      ? src.recorded_match_ids.filter((x) => typeof x === 'string' && x).slice(-MAX_RECORDED_MATCH_IDS)
      : [];
    const pendingRewardPacks = normalizePendingRewardPacks(src.pending_reward_packs);

    return {
      version: 3,
      collection: collection,
      boss_defeated: bossDefeated,
      boss_first_grants: bossFirstGrants,
      pending_v3_boss_gifts: pendingGifts,
      pending_reward_packs: pendingRewardPacks,
      v3_celebration_granted: true,
      recorded_match_ids: recordedMatchIds,
      cross_stars: toCount(src.cross_stars, 0),
      cross_jewels: crossJewels,
      cross_shards: toCount(src.cross_shards, 0),
      tickets: tickets,
      packs_opened: toCount(src.packs_opened, 0),
      gacha: gacha,
      lucky_shuffle: luckyShuffle,
      login_bonus: loginBonus,
      missions: missions,
      titles: titles,
      tower_profile: towerProfile,
      decks: decks,
      settings: settings,
      stats: stats
    };
  }

  const MIGRATIONS = {
    1: migrate_1_to_2,
    2: migrate_2_to_3
  };

  function runMigrationChain(rawObj, date) {
    if (!isObj(rawObj)) return null;
    let v = rawObj.version === undefined || rawObj.version === null ? 1 : Math.floor(Number(rawObj.version));
    if (!isFinite(v) || v < 1) v = 1;
    if (v > SAVE_VERSION) {
      throw createNewerSaveError(v);
    }
    let data = deepClone(rawObj) || {};
    data.version = v;
    while (v < SAVE_VERSION) {
      const fn = MIGRATIONS[v];
      if (typeof fn !== 'function') {
        throw new Error('セーブデータの 移行手順 (v' + v + ') が みつかりません');
      }
      data = fn(data, date);
      v += 1;
      data.version = v;
    }
    return data;
  }

  /* ---------- 整形（欠けた所だけ安全に補う） ---------- */
  function cleanDeckName(name, fallback) {
    const text = typeof name === 'string' ? name.trim() : '';
    return text ? Array.from(text).slice(0, 12).join('') : fallback;
  }

  function normalizeDeck(rawDeck, fallback, collection) {
    const src = asObj(rawDeck);
    const picked = [];
    let bossCount = 0;
    const add = (id) => {
      if (picked.length >= DECK_SIZE) return;
      if (!DECKABLE_ID_SET.has(id) || !has(collection, id) || picked.indexOf(id) >= 0) return;
      const isBoss = BOSS_CARD_ID_SET.has(id);
      if (isBoss && bossCount >= BOSS_CARD_DECK_LIMIT) return;
      picked.push(id);
      if (isBoss) bossCount += 1;
    };
    if (Array.isArray(src.cards)) src.cards.forEach(add);
    fallback.cards.forEach(add);
    STARTER_IDS.forEach(add);
    return { name: cleanDeckName(src.name, fallback.name), cards: picked };
  }

  function normalizeSettings(rawSettings, base) {
    const src = asObj(rawSettings);
    const out = {};
    Object.keys(DEFAULT_SETTINGS).forEach((key) => {
      const value = src[key];
      const def = DEFAULT_SETTINGS[key];
      out[key] = has(base, key) ? base[key] : def;

      if (key === 'battle_speed') {
        if (typeof value === 'string' && VALID_BATTLE_SPEEDS.indexOf(value) >= 0) {
          out[key] = value;
        }
      } else if (key === 'handicap_preset') {
        if (typeof value === 'string' && VALID_HANDICAP_PRESETS.indexOf(value) >= 0) {
          out[key] = value;
        }
      } else if (key === 'favorite_card_id') {
        if (value === null || value === '') {
          out[key] = null;
        } else if (typeof value === 'string' && has(CARDS_BY_ID, value)) {
          out[key] = value;
        }
      } else if (typeof def === 'boolean') {
        if (typeof value === 'boolean') out[key] = value;
      } else if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
        const n = Number(value); // スライダーの値は文字で届くので数に直す
        if (isFinite(n)) out[key] = Math.min(1, Math.max(0, n));
      }
    });
    return out;
  }

  function normalizeNumberMap(rawMap) {
    const src = asObj(rawMap);
    const out = {};
    Object.keys(src).forEach((k) => {
      const n = Number(src[k]);
      if (isFinite(n)) out[k] = toCount(n, 0);
    });
    return out;
  }

  function normalizeBoolMap(rawMap) {
    const src = asObj(rawMap);
    const out = {};
    Object.keys(src).forEach((k) => {
      if (src[k] === true) out[k] = true;
    });
    return out;
  }

  function normalizePackPlayer(rawPlayer, fallbackSide) {
    const candidate = rawPlayer !== undefined && rawPlayer !== null ? rawPlayer : fallbackSide;
    if (candidate === 1) return 'p1';
    if (candidate === 2) return 'p2';
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (VALID_PACK_PLAYERS.has(trimmed)) return trimmed;
    }
    return 'p1';
  }

  function normalizePackLayout(rawLayout) {
    if (typeof rawLayout !== 'string') return null;
    const trimmed = rawLayout.trim();
    return trimmed ? trimmed : null;
  }

  function resolvePackRotate(rawRotate, player, layout) {
    if (typeof rawRotate === 'boolean') return rawRotate;
    return layout === 'face' && player === 'p2';
  }

  function normalizePendingRewardPackEntry(raw, fallbackIdx) {
    if (!isObj(raw)) return null;
    const id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : ('pack_norm_' + (fallbackIdx || 0));
    const reason = typeof raw.reason === 'string' && raw.reason.trim()
      ? raw.reason.trim()
      : 'reward';
    const mode = typeof raw.mode === 'string' && raw.mode.trim()
      ? raw.mode.trim()
      : null;
    const rawMinRarity = typeof raw.guaranteedMinRarity === 'string' ? raw.guaranteedMinRarity.trim() : '';
    const guaranteedMinRarity = VALID_PACK_RARITIES.has(rawMinRarity) ? rawMinRarity : null;
    const player = normalizePackPlayer(raw.player, raw.side);
    const layout = normalizePackLayout(raw.layout);
    const rotate = resolvePackRotate(raw.rotate, player, layout);
    let createdAt;
    if (typeof raw.createdAt === 'number' && isFinite(raw.createdAt) && raw.createdAt >= 0) {
      createdAt = Math.floor(raw.createdAt);
    } else if (typeof raw.createdAt === 'string' && raw.createdAt.trim()) {
      createdAt = raw.createdAt.trim();
    } else {
      createdAt = Date.now();
    }
    return {
      id: id,
      reason: reason,
      mode: mode,
      guaranteedMinRarity: guaranteedMinRarity,
      player: player,
      rotate: rotate,
      layout: layout,
      createdAt: createdAt
    };
  }

  function normalizePendingRewardPacks(rawList) {
    if (!Array.isArray(rawList)) return [];
    const out = [];
    const seen = new Set();
    for (let i = 0; i < rawList.length && out.length < MAX_PENDING_REWARD_PACKS; i++) {
      const item = normalizePendingRewardPackEntry(rawList[i], i);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  function normalizePendingGifts(rawList) {
    if (!Array.isArray(rawList)) return [];
    const out = [];
    const seen = new Set();
    rawList.forEach((item) => {
      if (!isObj(item)) return;
      const cardId = typeof item.cardId === 'string' ? item.cardId : '';
      const bossId = typeof item.bossId === 'string' ? item.bossId : '';
      if (!cardId || !has(CARDS_BY_ID, cardId) || seen.has(cardId)) return;
      seen.add(cardId);
      out.push({
        cardId: cardId,
        bossId: bossId || CARD_TO_BOSS_MAP[cardId] || null,
        kiraLevel: Math.min(MAX_KIRA, toCount(item.kiraLevel, 1)),
        reason: typeof item.reason === 'string' && item.reason ? item.reason : 'v2_cleared'
      });
    });
    return out;
  }

  function normalizeBossFirstGrants(rawGrants) {
    const src = asObj(rawGrants);
    const out = {};
    BOSSES.forEach((boss) => {
      const g = asObj(src[boss.id]);
      out[boss.id] = {
        normal: g.normal === true,
        hard: g.hard === true,
        extreme: g.extreme === true,
        migrated_grant: g.migrated_grant === true
      };
    });
    return out;
  }

  function normalizeState(rawState, isFresh) {
    const fresh = isFresh === true || !isObj(rawState);
    const src = asObj(rawState);
    const today = formatDateKey();

    const rawCollection = asObj(src.collection);
    const collection = {};
    CARDS.forEach((card) => {
      const entry = has(rawCollection, card.id) ? asObj(rawCollection[card.id]) : {};
      if (entry.owned !== true && !card.starter_owned) return;
      collection[card.id] = {
        owned: true,
        kira_level: Math.min(MAX_KIRA, toCount(entry.kira_level, 1)),
        count: toCount(entry.count, 1)
      };
    });

    const rawBosses = asObj(src.boss_defeated);
    const bossDefeated = {};
    BOSSES.forEach((boss) => {
      const entry = asObj(rawBosses[boss.id]);
      const hardCleared = entry.hard_cleared === true;
      const extremeCleared = entry.extreme_cleared === true;
      const cleared = entry.cleared === true || hardCleared || extremeCleared;
      const hardClearCount = toCount(entry.hard_clear_count, hardCleared ? 1 : 0);
      const extremeClearCount = toCount(entry.extreme_clear_count, extremeCleared ? 1 : 0);
      const clearCount = toCount(entry.clear_count, cleared ? 1 : 0);
      bossDefeated[boss.id] = {
        cleared: cleared,
        clear_count: clearCount,
        hard_cleared: hardCleared,
        hard_clear_count: hardClearCount,
        extreme_cleared: extremeCleared,
        extreme_clear_count: extremeClearCount
      };
    });

    const bossFirstGrants = normalizeBossFirstGrants(src.boss_first_grants);
    const pendingV3BossGifts = normalizePendingGifts(src.pending_v3_boss_gifts);
    const pendingRewardPacks = normalizePendingRewardPacks(src.pending_reward_packs);
    const recordedMatchIds = Array.isArray(src.recorded_match_ids)
      ? src.recorded_match_ids.filter((x) => typeof x === 'string' && x).slice(-MAX_RECORDED_MATCH_IDS)
      : [];

    const rawDecks = asObj(src.decks);
    const decks = {};
    ['p1', 'p2'].forEach((key) => {
      const list = Array.isArray(rawDecks[key]) ? rawDecks[key] : [];
      decks[key] = DEFAULT_DECKS[key].map((fallback, i) => normalizeDeck(list[i], fallback, collection));
    });

    const rawTickets = asObj(src.tickets);
    const freshNormalTickets = WELCOME_TICKETS + V3_CELEBRATION_TICKETS;
    const tickets = {
      normal: has(rawTickets, 'normal') && typeof rawTickets.normal === 'number'
        ? toCount(rawTickets.normal, 0)
        : (fresh ? freshNormalTickets : 0),
      ten: toCount(rawTickets.ten, 0),
      ssr: toCount(rawTickets.ssr, 0),
      ur: toCount(rawTickets.ur, 0)
    };

    const rawGacha = asObj(src.gacha);
    const gacha = {
      total_pulls: toCount(rawGacha.total_pulls, 0),
      pity_ur: Math.min(50, toCount(rawGacha.pity_ur, 0)),
      pity_lr: Math.min(80, toCount(rawGacha.pity_lr, 0)),
      pity_boss: Math.min(40, toCount(rawGacha.pity_boss, 0)),
      lr_obtained: toCount(rawGacha.lr_obtained, 0),
      boss_obtained: toCount(rawGacha.boss_obtained, 0),
      two_stage_upgrades: toCount(rawGacha.two_stage_upgrades, 0)
    };

    const rawShuffle = asObj(src.lucky_shuffle);
    const maxHearts = Math.max(1, Math.min(20, toCount(rawShuffle.max_hearts, DEFAULT_MAX_HEARTS)));
    const heartsVal = has(rawShuffle, 'hearts') && typeof rawShuffle.hearts === 'number'
      ? Math.min(maxHearts, toCount(rawShuffle.hearts, 0))
      : maxHearts;
    const freeRerollsVal = has(rawShuffle, 'free_rerolls_left') && typeof rawShuffle.free_rerolls_left === 'number'
      ? Math.min(20, toCount(rawShuffle.free_rerolls_left, 0))
      : DEFAULT_FREE_REROLLS;
    const luckyShuffle = {
      hearts: heartsVal,
      max_hearts: maxHearts,
      last_heart_reset_date: typeof rawShuffle.last_heart_reset_date === 'string' && rawShuffle.last_heart_reset_date
        ? rawShuffle.last_heart_reset_date
        : today,
      miss_streak: toCount(rawShuffle.miss_streak, 0),
      free_rerolls_left: freeRerollsVal,
      total_plays: toCount(rawShuffle.total_plays, 0),
      ur_plus_hits: toCount(rawShuffle.ur_plus_hits, 0),
      boards: Array.isArray(rawShuffle.boards) ? (deepClone(rawShuffle.boards) || []) : []
    };

    const rawLogin = asObj(src.login_bonus);
    const loginBonus = {
      total_days: toCount(rawLogin.total_days, 0),
      cycle_day: Math.min(7, toCount(rawLogin.cycle_day, 0)),
      last_claim_date: typeof rawLogin.last_claim_date === 'string' && rawLogin.last_claim_date
        ? rawLogin.last_claim_date
        : null
    };

    const rawMissions = asObj(src.missions);
    const missions = {
      daily_date: typeof rawMissions.daily_date === 'string' && rawMissions.daily_date
        ? rawMissions.daily_date
        : today,
      daily_progress: normalizeNumberMap(rawMissions.daily_progress),
      daily_claimed: normalizeBoolMap(rawMissions.daily_claimed),
      achievement_progress: normalizeNumberMap(rawMissions.achievement_progress),
      achievement_claimed: normalizeBoolMap(rawMissions.achievement_claimed),
      dex_milestones_claimed: normalizeBoolMap(rawMissions.dex_milestones_claimed)
    };

    const rawTitles = asObj(src.titles);
    const unlockedSet = new Set(['title_rookie']);
    if (Array.isArray(rawTitles.unlocked)) {
      rawTitles.unlocked.forEach((id) => {
        if (typeof id === 'string' && id.trim()) unlockedSet.add(id.trim());
      });
    }
    const rawEquipped = asObj(rawTitles.equipped);
    const equippedP1 = typeof rawEquipped.p1 === 'string' && unlockedSet.has(rawEquipped.p1)
      ? rawEquipped.p1
      : 'title_rookie';
    const equippedP2 = typeof rawEquipped.p2 === 'string' && unlockedSet.has(rawEquipped.p2)
      ? rawEquipped.p2
      : 'title_rookie';
    const titles = {
      unlocked: Array.from(unlockedSet),
      equipped: { p1: equippedP1, p2: equippedP2 }
    };

    const rawTower = asObj(src.tower_profile);
    const relicSet = new Set();
    if (Array.isArray(rawTower.discovered_relics)) {
      rawTower.discovered_relics.forEach((rid) => {
        if (typeof rid === 'string' && rid.trim()) relicSet.add(rid.trim());
      });
    }
    const towerProfile = {
      best_floor: toCount(rawTower.best_floor, 0),
      total_clears: toCount(rawTower.total_clears, 0),
      discovered_relics: Array.from(relicSet),
      daily_history: isObj(rawTower.daily_history) ? (deepClone(rawTower.daily_history) || {}) : {},
      daily_rankings: Array.isArray(rawTower.daily_rankings) ? (deepClone(rawTower.daily_rankings) || []) : []
    };

    const rawStats = asObj(src.stats);
    const stats = {};
    STAT_KEYS.forEach((key) => { stats[key] = toCount(rawStats[key], 0); });

    const freshJewels = WELCOME_JEWELS + V3_CELEBRATION_JEWELS;
    const jewelsVal = has(src, 'cross_jewels') && typeof src.cross_jewels === 'number'
      ? toCount(src.cross_jewels, 0)
      : (fresh ? freshJewels : 0);

    return {
      version: SAVE_VERSION,
      collection: collection,
      boss_defeated: bossDefeated,
      boss_first_grants: bossFirstGrants,
      pending_v3_boss_gifts: pendingV3BossGifts,
      pending_reward_packs: pendingRewardPacks,
      v3_celebration_granted: true,
      recorded_match_ids: recordedMatchIds,
      cross_stars: toCount(src.cross_stars, 0),
      cross_jewels: jewelsVal,
      cross_shards: toCount(src.cross_shards, 0),
      tickets: tickets,
      packs_opened: toCount(src.packs_opened, 0),
      gacha: gacha,
      lucky_shuffle: luckyShuffle,
      login_bonus: loginBonus,
      missions: missions,
      titles: titles,
      tower_profile: towerProfile,
      decks: decks,
      settings: normalizeSettings(src.settings, DEFAULT_SETTINGS),
      stats: stats
    };
  }

  /* ---------- 読み書き（無書込み読込・破損復旧・クローン更新＆永続化後反映） ---------- */
  function persistSnapshot(stateObj) {
    let text;
    try {
      text = JSON.stringify(stateObj);
    } catch (e) {
      const res = {
        ok: false,
        error: 'serialize_failed',
        message: String((e && e.message) || 'セーブデータの 変換に しっぱいしました')
      };
      lastSaveError = res;
      return res;
    }

    // 既存のプライマリが「厳格検査を通る正常データ」のときだけバックアップへ退避（壊れたデータで上書きしない）
    const prevRead = storageReadSafe(SAVE_KEY);
    if (prevRead.ok && prevRead.raw && prevRead.raw !== text) {
      const prevParsed = parseState(prevRead.raw);
      if (prevParsed && validateRawSave(prevParsed).valid) {
        storageWriteSafe(BACKUP_KEY, prevRead.raw);
      }
    }

    const writeMain = storageWriteSafe(SAVE_KEY, text);
    if (!writeMain.ok) {
      lastSaveError = writeMain;
      return writeMain;
    }

    // プライマリ書込成功後にバックアップも最新正常スナップショットへ同期
    const writeBak = storageWriteSafe(BACKUP_KEY, text);
    if (!writeBak.ok) {
      lastSaveError = { ok: true, error: null, backupWarning: writeBak.error };
    } else {
      lastSaveError = null;
    }
    return { ok: true, error: null, message: null };
  }

  function rollbackMemoryCache() {
    if (cache && lastCommittedSnapshot) {
      const restored = deepClone(lastCommittedSnapshot);
      if (restored) {
        Object.keys(cache).forEach((k) => { delete cache[k]; });
        Object.assign(cache, restored);
      }
    }
  }

  function commitState(mutator, baseOverride) {
    if (refusedNewerSave) {
      const errObj = {
        ok: false,
        error: 'newer_save_locked',
        message: lastLoadError ? lastLoadError.message : 'あたらしい バージョンの セーブデータのため ほぞんできません'
      };
      lastSaveError = errObj;
      return errObj;
    }
    const current = load();
    const draftSource = isObj(baseOverride) ? baseOverride : (lastCommittedSnapshot || current);
    const draft = deepClone(draftSource);
    if (!draft) {
      const errObj = { ok: false, error: 'clone_failed', message: 'セーブデータの 複製に しっぱいしました' };
      lastSaveError = errObj;
      return errObj;
    }

    let outcome = null;
    if (typeof mutator === 'function') {
      outcome = mutator(draft);
      if (outcome && outcome.abort) {
        return outcome.result;
      }
    }

    const normalized = normalizeState(draft, false);
    const check = validateRawSave(normalized);
    if (!check.valid) {
      rollbackMemoryCache();
      const errObj = {
        ok: false,
        error: 'invalid_state',
        reason: check.reason,
        message: 'ふせいな セーブデータのため ほぞんを ちゅうししました'
      };
      lastSaveError = errObj;
      return errObj;
    }

    const writeRes = persistSnapshot(normalized);
    if (!writeRes.ok) {
      // 永続化失敗時はメモリ状態も直前の正常スナップショットへ戻す
      rollbackMemoryCache();
      return { ok: false, error: writeRes.error, message: writeRes.message };
    }

    // 永続化成功後にのみメモリ状態を反映（オブジェクト参照を維持して既存画面互換を保つ）
    Object.keys(current).forEach((k) => { delete current[k]; });
    Object.assign(current, normalized);
    lastCommittedSnapshot = deepClone(normalized);
    return {
      ok: true,
      error: null,
      message: null,
      data: outcome && has(outcome, 'result') ? outcome.result : null
    };
  }

  /**
   * 候補キーから厳格検査済みの正常データを取り出す（無書込み）。
   * 未知の新バージョンを検知したら即 NewerSaveError を投げる。
   */
  function tryLoadCandidate(key) {
    const readRes = storageReadSafe(key);
    if (!readRes.ok) {
      return { found: false, valid: false, readError: readRes.error, raw: null, parsed: null, reason: readRes.error };
    }
    if (!readRes.raw) {
      return { found: false, valid: false, readError: null, raw: null, parsed: null, reason: 'empty' };
    }
    const parsed = parseState(readRes.raw);
    if (!parsed) {
      return { found: true, valid: false, readError: null, raw: readRes.raw, parsed: null, reason: 'invalid_json' };
    }
    const check = validateRawSave(parsed);
    if (check.isNewer) {
      throw createNewerSaveError(check.version);
    }
    if (!check.valid) {
      return { found: true, valid: false, readError: null, raw: readRes.raw, parsed: parsed, reason: check.reason };
    }
    return { found: true, valid: true, readError: null, raw: readRes.raw, parsed: parsed, version: check.version, reason: null };
  }

  /**
   * セーブデータを返す（原則「無書込み」）。
   * - 補完前に必須構造・数値範囲・参照を厳格検査し、破損していたらバックアップから自動復元する。
   * - 未知の新バージョン（version > 3）を検知した場合は上書きせず NewerSaveError を投げる。
   * - v1 / v2 キーは移行後も絶対に削除・上書きしない。
   */
  function load() {
    if (refusedNewerSave && lastLoadError) {
      throw lastLoadError;
    }
    if (cache) return cache;

    let loadedRaw = null;
    let source = 'fresh';
    let status = 'fresh';
    let migratedFromV1 = false;
    let migratedFromV2 = false;
    let recoveredFromBackup = false;
    let primaryCorrupted = false;
    let corruptionReason = null;
    let storageReadable = true;
    let readErr = null;

    try {
      // 1. v3 本体
      const cV3 = tryLoadCandidate(SAVE_KEY);
      if (cV3.readError) {
        storageReadable = false;
        readErr = cV3.readError;
      } else if (cV3.valid) {
        loadedRaw = cV3.parsed;
        source = 'v3_primary';
        status = 'ok';
      } else if (cV3.found) {
        primaryCorrupted = true;
        corruptionReason = cV3.reason;
      }

      // 2. v3 バックアップ（本体が無い、または破損していた場合）
      if (!loadedRaw && storageReadable) {
        const cV3Bak = tryLoadCandidate(BACKUP_KEY);
        if (cV3Bak.readError) {
          storageReadable = false;
          readErr = cV3Bak.readError;
        } else if (cV3Bak.valid) {
          loadedRaw = cV3Bak.parsed;
          source = 'v3_backup';
          status = 'recovered';
          recoveredFromBackup = true;
        }
      }

      // 3. v2 本体 → v2 バックアップ（読み取り専用で移行）
      if (!loadedRaw && storageReadable) {
        const cV2 = tryLoadCandidate(V2_SAVE_KEY);
        if (cV2.valid) {
          loadedRaw = cV2.parsed;
          source = 'v2_migrated';
          status = 'migrated';
          migratedFromV2 = true;
        } else {
          if (cV2.found && !primaryCorrupted) {
            primaryCorrupted = true;
            corruptionReason = cV2.reason;
          }
          const cV2Bak = tryLoadCandidate(V2_BACKUP_KEY);
          if (cV2Bak.valid) {
            loadedRaw = cV2Bak.parsed;
            source = 'v2_backup_migrated';
            status = 'recovered';
            migratedFromV2 = true;
            recoveredFromBackup = true;
          }
        }
      }

      // 4. v1 本体 → v1 バックアップ（1→2→3 チェーン移行）
      if (!loadedRaw && storageReadable) {
        const cV1 = tryLoadCandidate(V1_SAVE_KEY);
        if (cV1.valid) {
          loadedRaw = cV1.parsed;
          source = 'v1_migrated';
          status = 'migrated';
          migratedFromV1 = true;
        } else {
          const cV1Bak = tryLoadCandidate(V1_BACKUP_KEY);
          if (cV1Bak.valid) {
            loadedRaw = cV1Bak.parsed;
            source = 'v1_backup_migrated';
            status = 'recovered';
            migratedFromV1 = true;
            recoveredFromBackup = true;
          }
        }
      }

      if (loadedRaw) {
        loadedRaw = runMigrationChain(loadedRaw);
      }
    } catch (err) {
      if (err && err.code === 'NEWER_SAVE_VERSION') {
        refusedNewerSave = true;
        lastLoadError = err;
        lastLoadStatus = {
          source: source,
          status: 'newer_version',
          migratedFromV1: false,
          migratedFromV2: false,
          recoveredFromBackup: false,
          primaryCorrupted: false,
          corruptionReason: null,
          storageReadable: storageReadable,
          error: err
        };
        throw err;
      }
      throw err;
    }

    if (!storageReadable) {
      source = 'unreadable';
      status = 'storage_error';
    }

    lastLoadError = null;
    lastLoadStatus = {
      source: source,
      status: status,
      migratedFromV1: migratedFromV1,
      migratedFromV2: migratedFromV2,
      recoveredFromBackup: recoveredFromBackup,
      primaryCorrupted: primaryCorrupted,
      corruptionReason: corruptionReason,
      storageReadable: storageReadable,
      error: readErr
    };

    // 原則「無書込み」：正常なバックアップ・前世代データを絶対に汚さない
    cache = normalizeState(loadedRaw, !loadedRaw);
    lastCommittedSnapshot = deepClone(cache);
    return cache;
  }

  /** メモリキャッシュを破棄して保存領域から読み直す（再起動相当の検証にも使える）。 */
  function reload() {
    cache = null;
    lastCommittedSnapshot = null;
    refusedNewerSave = false;
    lastLoadError = null;
    return load();
  }

  /**
   * セーブデータを永続化する。
   * クローン上で検証・更新し、localStorage.setItem 成功後にメモリ状態を反映する。
   * 成功時: { ok: true, error: null }
   * 失敗時（容量不足・書込例外等）: { ok: false, error, message }
   */
  function save(state) {
    if (refusedNewerSave) {
      return {
        ok: false,
        error: 'newer_save_locked',
        message: lastLoadError ? lastLoadError.message : 'あたらしい バージョンの セーブデータのため ほぞんできません'
      };
    }
    const current = load();
    const target = isObj(state) ? state : current;
    const res = commitState(null, target);
    return {
      ok: Boolean(res && res.ok),
      error: res && res.error ? res.error : null,
      message: res && res.message ? res.message : null
    };
  }

  /** ぜんぶ最初にもどす（v1・v2キーは保険のため絶対に消さない）。 */
  function reset() {
    if (refusedNewerSave) {
      return {
        ok: false,
        error: 'newer_save_locked',
        message: lastLoadError ? lastLoadError.message : 'あたらしい バージョンの セーブデータのため 初期化できません'
      };
    }
    const fresh = normalizeState(null, true);
    const writeRes = persistSnapshot(fresh);
    if (!writeRes.ok) {
      return { ok: false, error: writeRes.error, message: writeRes.message };
    }
    storageRemoveSafe(BROKEN_KEY);
    refusedNewerSave = false;
    lastLoadError = null;
    lastLoadStatus = {
      source: 'reset',
      status: 'fresh',
      migratedFromV1: false,
      migratedFromV2: false,
      recoveredFromBackup: false,
      primaryCorrupted: false,
      corruptionReason: null,
      storageReadable: true,
      error: null
    };
    if (cache) {
      Object.keys(cache).forEach((k) => { delete cache[k]; });
      Object.assign(cache, fresh);
    } else {
      cache = fresh;
    }
    lastCommittedSnapshot = deepClone(fresh);
    return cache;
  }

  function getLastError() { return lastLoadError; }
  function getLastSaveError() { return lastSaveError ? Object.assign({}, lastSaveError) : null; }
  function getLastLoadStatus() { return Object.assign({}, lastLoadStatus); }

  /* ---------- 未開封ごほうびパック箱（あとであける箱・上限50件） ---------- */
  let pendingPackSeq = 0;
  function generatePendingPackId(existingList) {
    const used = new Set((existingList || []).map((p) => p && p.id));
    let id = '';
    do {
      pendingPackSeq += 1;
      id = 'pack_' + Date.now() + '_' + pendingPackSeq + '_' + Math.floor(Math.random() * 100000);
    } while (used.has(id));
    return id;
  }

  /** 未開封のごほうびパックを「あとであける」箱に追加保存する（上限50件）。 */
  function addPendingPack(packSpec) {
    const spec = asObj(packSpec);
    const res = commitState((draft) => {
      if (!Array.isArray(draft.pending_reward_packs)) {
        draft.pending_reward_packs = [];
      }
      if (draft.pending_reward_packs.length >= MAX_PENDING_REWARD_PACKS) {
        return {
          abort: true,
          result: {
            ok: false,
            error: 'pending_packs_full',
            reason: 'pending_packs_full',
            message: 'あけていない パックが いっぱいだよ！（さいだい ' + MAX_PENDING_REWARD_PACKS + 'こ）',
            count: draft.pending_reward_packs.length,
            pack: null
          }
        };
      }
      const usedIds = new Set(draft.pending_reward_packs.map((p) => p && p.id));
      let id = typeof spec.id === 'string' && spec.id.trim() ? spec.id.trim() : '';
      if (!id || usedIds.has(id)) {
        id = generatePendingPackId(draft.pending_reward_packs);
      }
      const rawMinRarity = typeof spec.guaranteedMinRarity === 'string' ? spec.guaranteedMinRarity.trim() : '';
      const guaranteedMinRarity = VALID_PACK_RARITIES.has(rawMinRarity) ? rawMinRarity : null;
      const player = normalizePackPlayer(spec.player, spec.side);
      const layout = normalizePackLayout(spec.layout);
      const rotate = resolvePackRotate(spec.rotate, player, layout);
      const createdAt = (typeof spec.createdAt === 'number' && isFinite(spec.createdAt) && spec.createdAt >= 0)
        ? Math.floor(spec.createdAt)
        : ((typeof spec.createdAt === 'string' && spec.createdAt.trim()) ? spec.createdAt.trim() : Date.now());
      const pack = {
        id: id,
        reason: typeof spec.reason === 'string' && spec.reason.trim() ? spec.reason.trim() : 'reward',
        mode: typeof spec.mode === 'string' && spec.mode.trim() ? spec.mode.trim() : null,
        guaranteedMinRarity: guaranteedMinRarity,
        player: player,
        rotate: rotate,
        layout: layout,
        createdAt: createdAt
      };
      draft.pending_reward_packs.push(pack);
      return {
        result: {
          count: draft.pending_reward_packs.length,
          pack: deepClone(pack)
        }
      };
    });
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || res.reason || 'save_failed',
        message: res.message || null,
        count: load().pending_reward_packs.length,
        pack: null
      };
    }
    return {
      ok: true,
      error: null,
      count: res.data.count,
      pack: res.data.pack
    };
  }

  /** 未開封のごほうびパック一覧のコピーを返す。 */
  function getPendingPacks() {
    const list = load().pending_reward_packs;
    return Array.isArray(list) ? (deepClone(list) || []) : [];
  }

  /** 指定ID（省略時は先頭）の未開封パックを1件取り出して保存する。 */
  function consumePendingPack(packId) {
    const targetId = typeof packId === 'string' && packId.trim() ? packId.trim() : null;
    const res = commitState((draft) => {
      const list = Array.isArray(draft.pending_reward_packs) ? draft.pending_reward_packs : [];
      if (!list.length) {
        return {
          abort: true,
          result: {
            ok: false,
            error: 'no_pending_packs',
            reason: 'no_pending_packs',
            pack: null,
            remaining: 0
          }
        };
      }
      let idx = 0;
      if (targetId !== null) {
        idx = list.findIndex((p) => p && p.id === targetId);
        if (idx < 0) {
          return {
            abort: true,
            result: {
              ok: false,
              error: 'pack_not_found',
              reason: 'pack_not_found',
              pack: null,
              remaining: list.length
            }
          };
        }
      }
      const removed = list.splice(idx, 1)[0];
      draft.pending_reward_packs = list;
      return {
        result: {
          pack: deepClone(removed),
          remaining: list.length
        }
      };
    });
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || res.reason || 'save_failed',
        message: res.message || null,
        pack: null,
        remaining: load().pending_reward_packs.length
      };
    }
    return {
      ok: true,
      error: null,
      pack: res.data.pack,
      remaining: res.data.remaining
    };
  }

  /* ---------- v3 移行お祝いギフトの参照・消費 ---------- */
  function getPendingV3BossGifts() {
    const list = load().pending_v3_boss_gifts;
    return Array.isArray(list) ? (deepClone(list) || []) : [];
  }

  function consumePendingV3BossGifts() {
    const current = load();
    const gifts = Array.isArray(current.pending_v3_boss_gifts) ? (deepClone(current.pending_v3_boss_gifts) || []) : [];
    if (!gifts.length) {
      return { ok: true, error: null, gifts: [] };
    }
    const res = commitState((draft) => {
      draft.pending_v3_boss_gifts = [];
      return { result: gifts };
    });
    if (!res.ok) {
      return { ok: false, error: res.error, message: res.message, gifts: [] };
    }
    return { ok: true, error: null, gifts: gifts };
  }

  /* ---------- 所持カード ---------- */
  /** 持っているカードだけの { id: { owned, kira_level, count } }（写し）。 */
  function getOwnedMap() {
    const collection = load().collection;
    const out = {};
    CARDS.forEach((card) => {
      if (has(collection, card.id)) out[card.id] = Object.assign({}, collection[card.id]);
    });
    return out;
  }
  function getOwnedNormalIds() {
    const collection = load().collection;
    return NORMAL_IDS.filter((id) => has(collection, id));
  }
  function getOwnedBossIds() {
    const collection = load().collection;
    return BOSS_CARD_IDS.filter((id) => has(collection, id));
  }
  function getOwnedDeckableIds() {
    const collection = load().collection;
    return DECKABLE_IDS.filter((id) => has(collection, id));
  }
  function getOwnedFusionIds() {
    const collection = load().collection;
    return FUSION_IDS.filter((id) => has(collection, id));
  }

  /** カードを1枚手に入れる。ダブりはキラレベル+1（上限5）・クロススター+1・かけら付与（完凸超過は2倍）。 */
  function addCard(cardId) {
    const card = cardOf(cardId);
    if (!card) {
      return { ok: false, isNew: false, kiraLevel: 0, crossStarsAdded: 0, shardsAdded: 0, error: 'unknown_card' };
    }
    const res = commitState((draft) => {
      if (!has(draft.collection, cardId)) {
        draft.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
        return { result: { isNew: true, kiraLevel: 1, crossStarsAdded: 0, shardsAdded: 0 } };
      }
      const entry = draft.collection[cardId];
      const wasMax = entry.kira_level >= MAX_KIRA;
      entry.kira_level = Math.min(MAX_KIRA, entry.kira_level + 1);
      entry.count = toCount(entry.count + 1, 1);
      draft.cross_stars = toCount(draft.cross_stars + 1, 0);
      const shardsAdded = wasMax
        ? (has(SHARD_OVERFLOW_ON_DUPE, card.rarity) ? SHARD_OVERFLOW_ON_DUPE[card.rarity] : 30)
        : (has(SHARD_GAIN_ON_DUPE, card.rarity) ? SHARD_GAIN_ON_DUPE[card.rarity] : 15);
      draft.cross_shards = toCount(draft.cross_shards + shardsAdded, 0);
      return { result: { isNew: false, kiraLevel: entry.kira_level, crossStarsAdded: 1, shardsAdded: shardsAdded } };
    });
    if (!res.ok) {
      return { ok: false, isNew: false, kiraLevel: 0, crossStarsAdded: 0, shardsAdded: 0, error: res.error, message: res.message };
    }
    return Object.assign({ ok: true, error: null }, res.data);
  }

  /** ⭐5個で未所持カードを1枚解放（ボスカードは対象外）。{ ok, reason, crossStars } を返す。 */
  function exchangeCrossStar(cardId) {
    const state = load();
    const fail = (reason, err) => ({
      ok: false,
      reason: reason,
      error: err || reason,
      crossStars: state.cross_stars
    });
    const card = cardOf(cardId);
    if (!card) return fail('unknown_card');
    if (card.category === 'boss') return fail('boss_not_exchangeable');
    if (has(state.collection, cardId)) return fail('already_owned');
    if (state.cross_stars < EXCHANGE_COST) return fail('not_enough_stars');

    const res = commitState((draft) => {
      draft.cross_stars -= EXCHANGE_COST;
      draft.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
      return { result: { crossStars: draft.cross_stars } };
    });
    if (!res.ok) {
      return { ok: false, reason: res.error, error: res.error, message: res.message, crossStars: load().cross_stars };
    }
    return { ok: true, reason: null, error: null, crossStars: res.data.crossStars };
  }

  /* ---------- 通貨・ハート・称号の便利ヘルパ ---------- */
  /** ジュエル・かけら・スター・チケットをまとめて加算する。 */
  function addCurrency(delta) {
    const d = asObj(delta);
    const res = commitState((draft) => {
      if (typeof d.jewels === 'number' && isFinite(d.jewels) && d.jewels > 0) {
        draft.cross_jewels = toCount(draft.cross_jewels + Math.floor(d.jewels), 0);
      }
      if (typeof d.shards === 'number' && isFinite(d.shards) && d.shards > 0) {
        draft.cross_shards = toCount(draft.cross_shards + Math.floor(d.shards), 0);
      }
      if (typeof d.stars === 'number' && isFinite(d.stars) && d.stars > 0) {
        draft.cross_stars = toCount(draft.cross_stars + Math.floor(d.stars), 0);
      }
      if (typeof d.tickets === 'number' && isFinite(d.tickets) && d.tickets > 0) {
        draft.tickets.normal = toCount(draft.tickets.normal + Math.floor(d.tickets), 0);
      } else if (isObj(d.tickets)) {
        ['normal', 'ten', 'ssr', 'ur'].forEach((tk) => {
          if (typeof d.tickets[tk] === 'number' && isFinite(d.tickets[tk]) && d.tickets[tk] > 0) {
            draft.tickets[tk] = toCount(draft.tickets[tk] + Math.floor(d.tickets[tk]), 0);
          }
        });
      }
      return {
        result: {
          cross_jewels: draft.cross_jewels,
          cross_shards: draft.cross_shards,
          cross_stars: draft.cross_stars,
          tickets: Object.assign({}, draft.tickets)
        }
      };
    });
    if (!res.ok) {
      return { ok: false, error: res.error, message: res.message };
    }
    return Object.assign({ ok: true, error: null }, res.data);
  }

  /** 通貨を消費する。いずれかが不足・保存失敗していれば一切減らさず { ok: false, reason, error } を返す。 */
  function spendCurrency(cost) {
    const c = asObj(cost);
    const needJewels = typeof c.jewels === 'number' && isFinite(c.jewels) && c.jewels > 0 ? Math.floor(c.jewels) : 0;
    const needShards = typeof c.shards === 'number' && isFinite(c.shards) && c.shards > 0 ? Math.floor(c.shards) : 0;
    const needStars = typeof c.stars === 'number' && isFinite(c.stars) && c.stars > 0 ? Math.floor(c.stars) : 0;
    const needTickets = { normal: 0, ten: 0, ssr: 0, ur: 0 };
    if (typeof c.tickets === 'number' && isFinite(c.tickets) && c.tickets > 0) {
      needTickets.normal = Math.floor(c.tickets);
    } else if (isObj(c.tickets)) {
      ['normal', 'ten', 'ssr', 'ur'].forEach((tk) => {
        if (typeof c.tickets[tk] === 'number' && isFinite(c.tickets[tk]) && c.tickets[tk] > 0) {
          needTickets[tk] = Math.floor(c.tickets[tk]);
        }
      });
    }

    const res = commitState((draft) => {
      if (draft.cross_jewels < needJewels) return { abort: true, result: { ok: false, reason: 'not_enough_jewels', error: 'not_enough_jewels' } };
      if (draft.cross_shards < needShards) return { abort: true, result: { ok: false, reason: 'not_enough_shards', error: 'not_enough_shards' } };
      if (draft.cross_stars < needStars) return { abort: true, result: { ok: false, reason: 'not_enough_stars', error: 'not_enough_stars' } };
      const tKeys = ['normal', 'ten', 'ssr', 'ur'];
      for (let i = 0; i < tKeys.length; i++) {
        const tk = tKeys[i];
        if (draft.tickets[tk] < needTickets[tk]) {
          return { abort: true, result: { ok: false, reason: 'not_enough_tickets_' + tk, error: 'not_enough_tickets_' + tk } };
        }
      }
      draft.cross_jewels -= needJewels;
      draft.cross_shards -= needShards;
      draft.cross_stars -= needStars;
      tKeys.forEach((tk) => { draft.tickets[tk] -= needTickets[tk]; });
      return {
        result: {
          cross_jewels: draft.cross_jewels,
          cross_shards: draft.cross_shards,
          cross_stars: draft.cross_stars,
          tickets: Object.assign({}, draft.tickets)
        }
      };
    });
    if (!res.ok) {
      return { ok: false, reason: res.reason || res.error, error: res.error || res.reason, message: res.message || null };
    }
    return Object.assign({ ok: true, reason: null, error: null }, res.data);
  }

  /** ラッキーハートを回復する（日付変更時は全回復＆無料更新3回リセット）。 */
  function recoverLuckyHeart(amount, date) {
    const today = formatDateKey(date);
    const res = commitState((draft) => {
      const ls = draft.lucky_shuffle;
      if (ls.last_heart_reset_date !== today) {
        ls.last_heart_reset_date = today;
        ls.hearts = ls.max_hearts;
        ls.free_rerolls_left = DEFAULT_FREE_REROLLS;
      } else {
        const add = typeof amount === 'number' && isFinite(amount) ? Math.max(0, Math.floor(amount)) : 1;
        ls.hearts = Math.min(ls.max_hearts, ls.hearts + add);
      }
      return { result: Object.assign({}, ls, { boards: ls.boards.slice() }) };
    });
    if (!res.ok) {
      return { ok: false, error: res.error, message: res.message };
    }
    return Object.assign({ ok: true, error: null }, res.data);
  }

  /** 称号を解放する（重複無視）。 */
  function unlockTitle(titleId) {
    if (typeof titleId !== 'string' || !titleId.trim()) return { ok: false, isNew: false, error: 'invalid_title_id' };
    const id = titleId.trim();
    const state = load();
    if (state.titles.unlocked.indexOf(id) >= 0) return { ok: true, isNew: false, error: null };
    const res = commitState((draft) => {
      if (draft.titles.unlocked.indexOf(id) < 0) {
        draft.titles.unlocked.push(id);
      }
      return { result: { isNew: true } };
    });
    if (!res.ok) {
      return { ok: false, isNew: false, error: res.error, message: res.message };
    }
    return { ok: true, isNew: true, error: null };
  }

  /* ---------- デッキ検証・保存（5枠・ボスカード上限2枚対応） ---------- */
  const isSlot = (i) => Number.isInteger(i) && i >= 0 && i < DECK_SLOTS;
  const copyDeck = (deck) => ({ name: deck.name, cards: deck.cards.slice() });

  /**
   * デッキの整合性を検証する（通常カード＋ボスカード最大2枚）。
   * options: { deckSize, deckSizeRange, allowDuplicates, bossLimit }
   * ownedCardIds: Array<string> | Object (collection map) | null（省略時は所持チェックなし）
   */
  function validateDeck(cardIds, ownedCardIds, options) {
    const opts = asObj(options);
    const allowDuplicates = opts.allowDuplicates === true;
    const bossLimit = typeof opts.bossLimit === 'number' && isFinite(opts.bossLimit) && opts.bossLimit >= 0
      ? Math.floor(opts.bossLimit)
      : BOSS_CARD_DECK_LIMIT;

    if (!Array.isArray(cardIds)) {
      return { ok: false, error: 'INVALID_DECK_SIZE', reason: 'need_10_cards', message: 'カードは 10まい えらんでね！', bossCount: 0, bossLimit: bossLimit };
    }
    if (Array.isArray(opts.deckSizeRange) && opts.deckSizeRange.length === 2) {
      const minS = opts.deckSizeRange[0];
      const maxS = opts.deckSizeRange[1];
      if (cardIds.length < minS || cardIds.length > maxS) {
        return {
          ok: false,
          error: 'INVALID_DECK_SIZE',
          reason: 'invalid_deck_size',
          message: 'カードは ' + minS + '〜' + maxS + 'まい えらんでね！',
          bossCount: 0,
          bossLimit: bossLimit
        };
      }
    } else {
      const expectedSize = typeof opts.deckSize === 'number' && isFinite(opts.deckSize) ? Math.floor(opts.deckSize) : DECK_SIZE;
      if (cardIds.length !== expectedSize) {
        return {
          ok: false,
          error: 'INVALID_DECK_SIZE',
          reason: 'need_10_cards',
          message: 'カードは ' + expectedSize + 'まい えらんでね！',
          bossCount: 0,
          bossLimit: bossLimit
        };
      }
    }

    if (!allowDuplicates && new Set(cardIds).size !== cardIds.length) {
      return {
        ok: false,
        error: 'DUPLICATE_CARD',
        reason: 'duplicate_card',
        message: 'おなじ カードは 1まい まで だよ！',
        bossCount: 0,
        bossLimit: bossLimit
      };
    }

    let bossCount = 0;
    for (let i = 0; i < cardIds.length; i++) {
      const id = cardIds[i];
      const c = cardOf(id);
      if (!c || (c.category !== 'normal' && c.category !== 'boss')) {
        return {
          ok: false,
          error: 'NOT_DECKABLE_CARD',
          reason: 'not_normal_card',
          message: 'ごうたいカードは デッキに いれられないよ！',
          bossCount: bossCount,
          bossLimit: bossLimit
        };
      }
      if (c.category === 'boss') bossCount += 1;
    }

    if (bossCount > bossLimit) {
      return {
        ok: false,
        error: 'BOSS_LIMIT_EXCEEDED',
        reason: 'boss_limit_exceeded',
        message: 'ボスカードは デッキに ' + bossLimit + 'まい まで だよ！',
        bossCount: bossCount,
        bossLimit: bossLimit
      };
    }

    if (ownedCardIds !== undefined && ownedCardIds !== null) {
      let isOwned;
      if (Array.isArray(ownedCardIds)) {
        const ownedSet = new Set(ownedCardIds);
        isOwned = (id) => ownedSet.has(id);
      } else if (isObj(ownedCardIds)) {
        isOwned = (id) => has(ownedCardIds, id) && asObj(ownedCardIds[id]).owned === true;
      } else {
        isOwned = () => false;
      }
      if (!cardIds.every(isOwned)) {
        return {
          ok: false,
          error: 'NOT_OWNED',
          reason: 'not_owned',
          message: 'もっていない カードが はいっているよ！',
          bossCount: bossCount,
          bossLimit: bossLimit
        };
      }
    }

    return { ok: true, error: null, reason: null, message: null, bossCount: bossCount, bossLimit: bossLimit };
  }

  /** { name, cards } の写し。指定がおかしいときは p1・0番を使い、必ず10枚を返す。 */
  function getDeck(playerKey, slotIdx) {
    const key = playerKey === 'p2' ? 'p2' : 'p1';
    return copyDeck(load().decks[key][isSlot(slotIdx) ? slotIdx : 0]);
  }

  /** デッキ保存（通常＋ボス上限2枚）。{ ok, error, reason, message, deck } を返し、条件外は元を残す。 */
  function saveDeck(playerKey, slotIdx, name, cardIds) {
    const fail = (error, reason, message) => ({
      ok: false,
      error: error,
      reason: reason || error,
      message: message || null,
      deck: null
    });
    if (playerKey !== 'p1' && playerKey !== 'p2') return fail('BAD_PLAYER', 'bad_player', 'プレイヤーの していが ただしくありません');
    if (!isSlot(slotIdx)) return fail('BAD_SLOT', 'bad_slot', 'デッキわくの していが ただしくありません');
    const state = load();
    const check = validateDeck(cardIds, state.collection, { bossLimit: BOSS_CARD_DECK_LIMIT });
    if (!check.ok) {
      return fail(check.error, check.reason, check.message);
    }

    const res = commitState((draft) => {
      const deck = {
        name: cleanDeckName(name, draft.decks[playerKey][slotIdx].name),
        cards: cardIds.slice()
      };
      draft.decks[playerKey][slotIdx] = deck;
      return { result: copyDeck(deck) };
    });
    if (!res.ok) {
      return fail(res.error, res.error, res.message);
    }
    return { ok: true, error: null, reason: null, message: null, deck: res.data };
  }

  /* おまかせ編成（v3 ボスカード自動対応＋boss_kings追加）:
   * コスト2以下を4枚以上、コスト4以上を上限まで、ボスカードを上限2枚までにして手札事故を防ぐ。 */
  const AUTO_LOW_COST_MIN = 4;
  const countBy = (deck, test) => deck.filter(test).length;
  const hasEvoLink = (c, deck) => deck.some((d) =>
    d.evolution && (d.evolution.next_id === c.id || d.evolution.prev_id === c.id)
  );
  const bossAceBonus = (c, deck, firstBonus, secondBonus) => {
    if (c.category !== 'boss') return 0;
    const bossesInDeck = countBy(deck, (d) => d.category === 'boss');
    return bossesInDeck === 0 ? firstBonus : secondBonus;
  };

  const AUTO_DECK_MODES = Object.freeze({
    balance: { id: 'balance', name: 'おすすめバランス', emoji: '⚖️' },
    fusion_focus: { id: 'fusion_focus', name: 'ごうたいねらい', emoji: '🌈' },
    power_rush: { id: 'power_rush', name: 'パワーごりおし', emoji: '💪' },
    trick_guard: { id: 'trick_guard', name: 'まもり＆ぎゃくてん', emoji: '🛡️' },
    new_tribes: { id: 'new_tribes', name: 'しんしゅぞく', emoji: '✨' },
    tower_endurance: { id: 'tower_endurance', name: 'タワーたいきゅう', emoji: '🗼' },
    boss_kings: { id: 'boss_kings', name: '👑 ボスきりふだ デッキ', emoji: '👑' }
  });

  const AUTO_MODES = {
    balance: {
      maxHeavy: 3,
      score: (c, deck) => c.power / 400 +
        bossAceBonus(c, deck, 8, 3) -
        4 * countBy(deck, (d) => d.element === c.element) -
        1.5 * countBy(deck, (d) => d.skill.id === c.skill.id) +
        (hasEvoLink(c, deck) ? 3 : 0)
    },
    fusion_focus: {
      maxHeavy: 3,
      score: (c, deck, targetTribes) => c.power / 1000 +
        bossAceBonus(c, deck, 18, 6) +
        (targetTribes.indexOf(c.tribe) >= 0 ? 20 : 0) -
        3 * countBy(deck, (d) => d.tribe === c.tribe)
    },
    power_rush: {
      maxHeavy: 5,
      score: (c, deck) => (c.power + (c.skill.params.bonus_power || 0)) / 100 +
        bossAceBonus(c, deck, 12, 8) +
        (c.skill.id === 'double_strike' ? 4 : 0)
    },
    trick_guard: {
      maxHeavy: 3,
      score: (c, deck) => c.power / 500 +
        bossAceBonus(c, deck, 12, 5) +
        (['barrier', 'counter', 'absorb', 'element_shift', 'power_drain',
          'boss_iron_barrier', 'boss_abyss_drain', 'boss_absolute_zero', 'boss_dark_judgement', 'boss_shadow_clone'].indexOf(c.skill.id) >= 0 ? 12 : 0) +
        (['energy_boost', 'draw_plus', 'phantom_echo', 'boss_kaiser_jam'].indexOf(c.skill.id) >= 0 ? 3 : 0) -
        countBy(deck, (d) => d.element === c.element)
    },
    new_tribes: {
      maxHeavy: 3,
      score: (c, deck) => c.power / 450 +
        bossAceBonus(c, deck, 14, 5) +
        (['beast', 'mage', 'phantom'].indexOf(c.tribe) >= 0 ? 18 : 0) +
        (['tribe_bond', 'element_shift', 'burst_charge', 'power_drain', 'revenge_strike', 'phantom_echo',
          'boss_abyss_drain', 'boss_tempest_roar'].indexOf(c.skill.id) >= 0 ? 4 : 0) +
        (hasEvoLink(c, deck) ? 4 : 0) -
        2 * countBy(deck, (d) => d.element === c.element) -
        1.5 * countBy(deck, (d) => d.tribe === c.tribe)
    },
    tower_endurance: {
      maxHeavy: 3,
      score: (c, deck) => c.power / 450 +
        bossAceBonus(c, deck, 14, 7) +
        (c.skill.id === 'absorb' || c.skill.id === 'boss_absolute_zero' ? 16 : 0) +
        (c.skill.id === 'barrier' || c.skill.id === 'boss_iron_barrier' ? 14 : 0) +
        (['counter', 'revenge_strike', 'element_shift', 'power_drain',
          'boss_abyss_drain', 'boss_shadow_clone', 'boss_dark_judgement', 'boss_omega_bigbang'].indexOf(c.skill.id) >= 0 ? 10 : 0) +
        (['draw_plus', 'energy_boost', 'burst_charge', 'phantom_echo', 'boss_kaiser_jam'].indexOf(c.skill.id) >= 0 ? 6 : 0) +
        (hasEvoLink(c, deck) ? 4 : 0) -
        1.5 * countBy(deck, (d) => d.element === c.element)
    },
    boss_kings: {
      maxHeavy: 4,
      score: (c, deck) => {
        if (c.category === 'boss') {
          return 100 + c.power / 100 - 4 * countBy(deck, (d) => d.element === c.element);
        }
        const bossTribes = deck.filter((d) => d.category === 'boss').map((d) => d.tribe);
        let s = c.power / 500;
        if (c.cost <= 2) s += 10;
        if (c.skill.id === 'energy_boost') s += 22;
        else if (c.skill.id === 'draw_plus') s += 18;
        else if (c.skill.id === 'burst_charge' || c.skill.id === 'phantom_echo') s += 16;
        else if (c.skill.id === 'barrier' || c.skill.id === 'absorb') s += 8;
        if (bossTribes.indexOf(c.tribe) >= 0 && c.cost <= 3) s += 10;
        if (hasEvoLink(c, deck)) s += 3;
        s -= 2 * countBy(deck, (d) => d.element === c.element);
        return s;
      }
    }
  };

  /** ごうたいねらいで厚くする種族。未解放なら、最初に手に入りやすい2組を使う。 */
  function fusionTargetTribes() {
    const owned = getOwnedFusionIds();
    const ids = owned.length ? owned : ['fusion_01', 'fusion_02'];
    return ids.reduce((list, id) => list.concat(CARDS_BY_ID[id].fusion_recipe.required_tribes), []);
  }

  /**
   * 必ず10枚のカードID配列を返す（通常＋ボス上限2枚・低コスト4枚以上維持）。
   * ownedIds 省略時は所持している通常＋ボスカードすべてを候補にする。
   */
  function buildAutoDeck(mode, ownedIds) {
    const rule = has(AUTO_MODES, mode) ? AUTO_MODES[mode] : AUTO_MODES.balance;
    const source = Array.isArray(ownedIds) ? ownedIds : getOwnedDeckableIds();
    const sourceSet = new Set(source);
    const poolIds = DECKABLE_IDS.filter((id) => sourceSet.has(id));
    STARTER_IDS.forEach((id) => {
      if (poolIds.length < DECK_SIZE && poolIds.indexOf(id) < 0) poolIds.push(id);
    });

    const targets = fusionTargetTribes();
    const rest = poolIds.map((id) => CARDS_BY_ID[id]);
    const deck = [];
    while (deck.length < DECK_SIZE && rest.length > 0) {
      const slotsLeft = DECK_SIZE - deck.length;
      const lowNeeded = AUTO_LOW_COST_MIN - countBy(deck, (d) => d.cost <= 2);
      const heavyFull = countBy(deck, (d) => d.cost >= 4) >= rule.maxHeavy;
      const bossFull = countBy(deck, (d) => d.category === 'boss') >= BOSS_CARD_DECK_LIMIT;

      let candidates = rest.filter((c) => {
        if (bossFull && c.category === 'boss') return false;
        if (lowNeeded >= slotsLeft && c.cost > 2) return false;
        if (heavyFull && c.cost >= 4) return false;
        return true;
      });
      if (!candidates.length) {
        // ボス上限だけは最後まで厳守しつつ残枠を埋める
        candidates = rest.filter((c) => !(bossFull && c.category === 'boss'));
      }
      if (!candidates.length) candidates = rest;

      let best = candidates[0];
      let bestScore = -Infinity;
      candidates.forEach((c) => {
        const score = rule.score(c, deck, targets);
        if (score > bestScore) { best = c; bestScore = score; }
      });
      deck.push(best);
      rest.splice(rest.indexOf(best), 1);
    }
    return deck.sort((a, b) => a.number.localeCompare(b.number)).map((c) => c.id);
  }

  /* ---------- 試合結果・ボスドロップ・設定 ---------- */
  /**
   * 1試合につき1回呼ぶ（戦績・ボス討伐数の単一更新点）。
   * summary:
   *   matchId（任意・同じIDの二重記録を防止）,
   *   mode: 'versus' | 'coop' | 'cpu'
   *   winner: 'p1' | 'p2' | 'draw'（cpu は p1 が人間）、coop は 'team' | 'boss'
   *   bossId, bossLevel ('normal'|'hard'|'extreme'), cpuLevel ('easy'|'normal'|'hard'),
   *   fusionsSummoned, evolutionsDone, burstWin, bossCardsSummoned, bossClashes,
   *   overdrivesUsed, giantKillings, crossStars, jewels, shards, tickets,
   *   packsOpened, recoverHeart（省略時は true で1回復）, dropRoll（テスト用 0..1 乱数上書き）
   * 戻り値: { ok, error, duplicate, stats, bossFirstClear, title, titleId, jewelsAdded, heartsAfter, bossCardDrop }
   */
  function recordMatchResult(summary) {
    const src = asObj(summary);
    const matchId = (typeof src.matchId === 'string' || typeof src.matchId === 'number') && String(src.matchId).trim()
      ? String(src.matchId).trim()
      : null;

    const res = commitState((draft) => {
      // 同一 matchId の重複適用防止（冪等性）
      if (matchId && Array.isArray(draft.recorded_match_ids) && draft.recorded_match_ids.indexOf(matchId) >= 0) {
        return {
          abort: true,
          result: {
            ok: true,
            error: null,
            duplicate: true,
            stats: Object.assign({}, draft.stats),
            bossFirstClear: false,
            title: null,
            titleId: null,
            jewelsAdded: 0,
            heartsAfter: draft.lucky_shuffle.hearts,
            bossCardDrop: null
          }
        };
      }

      const stats = draft.stats;
      const bump = (key, n) => { stats[key] = toCount((stats[key] || 0) + n, 0); };
      let bossFirstClear = false;
      let title = null;
      let titleId = null;
      let bossCardDrop = null;

      bump('matches_played', 1);
      bump('fusions_summoned', toCount(src.fusionsSummoned, 0));
      bump('evolutions_done', toCount(src.evolutionsDone, 0));
      bump('boss_cards_summoned', toCount(src.bossCardsSummoned, 0));
      bump('boss_clashes', toCount(src.bossClashes, 0));
      bump('overdrives_used', toCount(src.overdrivesUsed, 0));
      bump('giant_killings', toCount(src.giantKillings, 0));
      if (src.burstWin === true) bump('burst_wins', 1);

      if (src.mode === 'coop') {
        if (src.winner === 'team') {
          bump('coop_wins', 1);
          if (typeof src.bossId === 'string' && has(BOSSES_BY_ID, src.bossId)) {
            const boss = BOSSES_BY_ID[src.bossId];
            const bossLevel = (src.bossLevel === 'hard' || src.bossLevel === 'extreme') ? src.bossLevel : 'normal';
            const record = draft.boss_defeated[src.bossId];
            const grants = draft.boss_first_grants[src.bossId] || {
              normal: false, hard: false, extreme: false, migrated_grant: false
            };

            const wasCleared = record.cleared === true;
            const wasHardCleared = record.hard_cleared === true;
            const wasExtremeCleared = record.extreme_cleared === true;

            bossFirstClear = !wasCleared;

            // 難度別カウントを正確に1回だけ加算（extreme で hard_clear_count を増やさない）
            record.cleared = true;
            record.clear_count = toCount(record.clear_count + 1, 1);
            if (bossLevel === 'hard') {
              record.hard_cleared = true;
              record.hard_clear_count = toCount(record.hard_clear_count + 1, 1);
            } else if (bossLevel === 'extreme') {
              record.extreme_cleared = true;
              record.extreme_clear_count = toCount(record.extreme_clear_count + 1, 1);
              bump('extreme_boss_clears', 1);
            }

            if (bossFirstClear && boss.reward) {
              title = boss.reward.title || null;
              titleId = boss.reward.titleId || null;
              if (titleId && draft.titles.unlocked.indexOf(titleId) < 0) {
                draft.titles.unlocked.push(titleId);
              }
            }

            // プレイアブル・ボスカード ドロップ＆覚醒処理
            const cardId = BOSS_TO_CARD_MAP[src.bossId];
            if (cardId && has(CARDS_BY_ID, cardId)) {
              const isFirstForLevel = !grants[bossLevel] && (
                bossLevel === 'normal' ? !wasCleared
                  : (bossLevel === 'hard' ? !wasHardCleared : !wasExtremeCleared)
              );

              const existing = has(draft.collection, cardId) ? draft.collection[cardId] : null;
              const prevLevel = existing ? existing.kira_level : 0;
              let newLevel = prevLevel;
              let isNew = false;
              let dropped = false;
              let dropShards = 0;
              let extremeTitleId = null;

              if (isFirstForLevel) {
                dropped = true;
                grants[bossLevel] = true;
                if (bossLevel === 'normal') {
                  if (!existing) {
                    draft.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
                    isNew = true;
                    newLevel = 1;
                    dropShards = 0;
                  } else {
                    newLevel = Math.min(MAX_KIRA, prevLevel + 1);
                    existing.kira_level = newLevel;
                    existing.count = toCount(existing.count + 1, 1);
                    dropShards = 200;
                  }
                } else if (bossLevel === 'hard') {
                  if (!existing) {
                    draft.collection[cardId] = { owned: true, kira_level: 2, count: 1 };
                    isNew = true;
                    newLevel = 2;
                  } else {
                    newLevel = Math.min(MAX_KIRA, prevLevel + 1);
                    existing.kira_level = newLevel;
                    existing.count = toCount(existing.count + 1, 1);
                  }
                  dropShards = 100;
                } else {
                  // extreme 初撃破：覚醒Lv+2（未所持ならLv3解放・上限5）＋極称号＋かけら200
                  if (!existing) {
                    draft.collection[cardId] = { owned: true, kira_level: 3, count: 1 };
                    isNew = true;
                    newLevel = 3;
                  } else {
                    newLevel = Math.min(MAX_KIRA, prevLevel + 2);
                    existing.kira_level = newLevel;
                    existing.count = toCount(existing.count + 1, 1);
                  }
                  dropShards = 200;
                  extremeTitleId = getExtremeTitleId(src.bossId);
                  if (extremeTitleId && draft.titles.unlocked.indexOf(extremeTitleId) < 0) {
                    draft.titles.unlocked.push(extremeTitleId);
                  }
                }
              } else {
                // 2回目以降：かけら（30/60/120）＋確率ドロップ（10%/20%/35%で覚醒Lv+1）
                dropShards = BOSS_REPEAT_SHARDS[bossLevel] || 30;
                const dropRate = BOSS_REPEAT_DROP_RATE[bossLevel] || 0.10;
                const roll = typeof src.dropRoll === 'number' && isFinite(src.dropRoll)
                  ? src.dropRoll
                  : Math.random();
                if (roll < dropRate) {
                  dropped = true;
                  if (!existing) {
                    draft.collection[cardId] = { owned: true, kira_level: 1, count: 1 };
                    isNew = true;
                    newLevel = 1;
                  } else {
                    newLevel = Math.min(MAX_KIRA, prevLevel + 1);
                    existing.kira_level = newLevel;
                    existing.count = toCount(existing.count + 1, 1);
                  }
                }
              }

              if (dropShards > 0) {
                draft.cross_shards = toCount(draft.cross_shards + dropShards, 0);
              }
              draft.boss_first_grants[src.bossId] = grants;

              bossCardDrop = {
                cardId: cardId,
                bossId: src.bossId,
                bossLevel: bossLevel,
                isFirstForLevel: isFirstForLevel,
                isNew: isNew,
                dropped: dropped,
                prevLevel: prevLevel,
                newLevel: newLevel,
                shards: dropShards,
                extremeTitleId: extremeTitleId
              };
            }
          }
        }
      } else if (src.mode === 'cpu') {
        if (src.winner === 'p1') {
          bump('cpu_wins', 1);
          if (src.cpuLevel === 'hard') bump('cpu_hard_wins', 1);
        }
      } else if (src.winner === 'p1' || src.winner === 'p2') {
        bump(src.winner + '_wins', 1);
      }

      draft.cross_stars = toCount(draft.cross_stars + toCount(src.crossStars, 0), 0);
      const jewelsAdded = toCount(src.jewels, 0);
      if (jewelsAdded > 0) {
        draft.cross_jewels = toCount(draft.cross_jewels + jewelsAdded, 0);
      }
      const shardsAdded = toCount(src.shards, 0);
      if (shardsAdded > 0) {
        draft.cross_shards = toCount(draft.cross_shards + shardsAdded, 0);
      }
      if (typeof src.tickets === 'number' && isFinite(src.tickets) && src.tickets > 0) {
        draft.tickets.normal = toCount(draft.tickets.normal + Math.floor(src.tickets), 0);
      } else if (isObj(src.tickets)) {
        ['normal', 'ten', 'ssr', 'ur'].forEach((tk) => {
          if (typeof src.tickets[tk] === 'number' && isFinite(src.tickets[tk]) && src.tickets[tk] > 0) {
            draft.tickets[tk] = toCount(draft.tickets[tk] + Math.floor(src.tickets[tk]), 0);
          }
        });
      }
      draft.packs_opened = toCount(draft.packs_opened + toCount(src.packsOpened, 0), 0);

      // 1試合遊ぶごとにラッキーハートを+1回復（最大 max_hearts）
      if (src.recoverHeart !== false) {
        draft.lucky_shuffle.hearts = Math.min(
          draft.lucky_shuffle.max_hearts,
          draft.lucky_shuffle.hearts + 1
        );
      }

      if (matchId) {
        draft.recorded_match_ids = (draft.recorded_match_ids || []).concat([matchId]).slice(-MAX_RECORDED_MATCH_IDS);
      }

      return {
        result: {
          duplicate: false,
          stats: Object.assign({}, stats),
          bossFirstClear: bossFirstClear,
          title: title,
          titleId: titleId,
          jewelsAdded: jewelsAdded,
          heartsAfter: draft.lucky_shuffle.hearts,
          bossCardDrop: bossCardDrop
        }
      };
    });

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        message: res.message,
        duplicate: false,
        stats: null,
        bossFirstClear: false,
        title: null,
        titleId: null,
        jewelsAdded: 0,
        heartsAfter: load().lucky_shuffle.hearts,
        bossCardDrop: null
      };
    }
    if (res.duplicate) {
      return res;
    }
    return Object.assign({ ok: true, error: null }, res.data);
  }

  /** 渡した項目だけ変える。知らない項目・型違いは無視。変更後の設定（写し）を返す。 */
  function updateSettings(partial) {
    const res = commitState((draft) => {
      draft.settings = normalizeSettings(partial, draft.settings);
      return { result: Object.assign({}, draft.settings) };
    });
    if (!res.ok) {
      return { ok: false, error: res.error, message: res.message };
    }
    return Object.assign({ ok: true, error: null }, res.data);
  }

  BCB.Save = Object.freeze({
    // 定数
    SAVE_KEY, BACKUP_KEY, V2_SAVE_KEY, V1_SAVE_KEY, SAVE_VERSION,
    MAX_KIRA, DECK_SLOTS, DECK_SIZE, BOSS_CARD_DECK_LIMIT, MAX_PENDING_REWARD_PACKS,
    SHARD_GAIN_ON_DUPE, SHARD_OVERFLOW_ON_DUPE, AUTO_DECK_MODES,
    // 既存公開API（100%後方互換）
    load, save, reset,
    getOwnedMap, getOwnedNormalIds, getOwnedFusionIds,
    addCard, exchangeCrossStar,
    getDeck, saveDeck, buildAutoDeck,
    recordMatchResult, updateSettings,
    // v2 拡張＆便利ヘルパ
    reload, migrate_1_to_2, getLastError, getLastLoadStatus,
    addCurrency, spendCurrency, recoverLuckyHeart, unlockTitle,
    // v3 拡張API
    migrate_2_to_3, validateRawSave, validateDeck,
    getOwnedBossIds, getOwnedDeckableIds,
    getPendingV3BossGifts, consumePendingV3BossGifts,
    addPendingPack, getPendingPacks, consumePendingPack,
    getLastSaveError
  });
})(typeof window !== 'undefined' ? window : globalThis);
