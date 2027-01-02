/**
 * dragonRig.js — 竜の星庭 本格3Dドラゴン関節リグ
 *
 * - import * as THREE from "three" (r169 互換)
 * - 6種の骨格アーキタイプ:
 *     western_quad / wyvern / eastern_winged / multi_head / serpent_claw / rex_heavy
 * - 6種の角スタイル: curved / straight / crown / antler / crest / crystal
 * - 6種の尾先スタイル: blade / club / flame / fin / stinger / crystal
 * - 全17種のプロシージャルアニメーション + 滑らかなブレンド・踏み込み・onImpactコールバック
 * - プロシージャル CanvasTexture (鱗bump/roughness, 腹甲, 翼膜脈, 魔法陣オーラ) をモジュールキャッシュ共有
 */
import * as THREE from "three";

// ============================================================================
// 1. 共有プロシージャルテクスチャキャッシュ（軽量＆高精細）
// ============================================================================
const TEXTURE_CACHE = {
  initialized: false,
  scaleBump: null,
  scaleRoughness: null,
  bellyBump: null,
  wingAlpha: null,
  wingEmissive: null,
  auraRing: null,
  auraOuter: null,
};

function createOffscreenCanvas(size) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function getSharedTextures() {
  if (TEXTURE_CACHE.initialized) return TEXTURE_CACHE;
  TEXTURE_CACHE.initialized = true;

  if (typeof document === "undefined") {
    return TEXTURE_CACHE;
  }

  // --- 1) 竜鱗 bumpMap & roughnessMap (256x256 シームレスリピート) ---
  const size = 256;
  const bumpCanvas = createOffscreenCanvas(size);
  const roughCanvas = createOffscreenCanvas(size);
  if (bumpCanvas && roughCanvas) {
    const bCtx = bumpCanvas.getContext("2d");
    const rCtx = roughCanvas.getContext("2d");

    // 背景は鱗の深い溝（暗＝低い、roughnessは高＝白寄り）
    bCtx.fillStyle = "#181818";
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#d8d8d8";
    rCtx.fillRect(0, 0, size, size);

    const cols = 8;
    const rows = 8;
    const cellW = size / cols;
    const cellH = size / rows;

    // タイル境界をシームレスにするため -1 .. rows+1 まで描画
    for (let row = -1; row <= rows + 1; row++) {
      const offsetX = (row & 1) ? cellW * 0.5 : 0;
      for (let col = -1; col <= cols + 1; col++) {
        const cx = col * cellW + offsetX;
        const cy = row * cellH;
        const rx = cellW * 0.54;
        const ry = cellH * 0.68;

        // ダイヤ〜シールド形の竜鱗パス
        const drawScalePath = (ctx, shrink = 1.0) => {
          const sx = rx * shrink;
          const sy = ry * shrink;
          ctx.beginPath();
          ctx.moveTo(cx, cy - sy * 0.85);
          ctx.quadraticCurveTo(cx + sx * 1.05, cy - sy * 0.15, cx + sx * 0.78, cy + sy * 0.45);
          ctx.quadraticCurveTo(cx + sx * 0.25, cy + sy * 0.92, cx, cy + sy);
          ctx.quadraticCurveTo(cx - sx * 0.25, cy + sy * 0.92, cx - sx * 0.78, cy + sy * 0.45);
          ctx.quadraticCurveTo(cx - sx * 1.05, cy - sy * 0.15, cx, cy - sy * 0.85);
          ctx.closePath();
        };

        // bumpMap: 中央の稜線が高く、縁が沈む
        const bGrad = bCtx.createRadialGradient(
          cx,
          cy + ry * 0.08,
          cellW * 0.05,
          cx,
          cy + ry * 0.05,
          ry * 1.02
        );
        bGrad.addColorStop(0.0, "#f5f5f5");
        bGrad.addColorStop(0.45, "#b8b8b8");
        bGrad.addColorStop(0.82, "#555555");
        bGrad.addColorStop(1.0, "#141414");

        drawScalePath(bCtx, 1.0);
        bCtx.fillStyle = bGrad;
        bCtx.fill();
        bCtx.strokeStyle = "#101010";
        bCtx.lineWidth = 1.6;
        bCtx.stroke();

        // 中央のキール（竜鱗の鋭い縦稜線）
        bCtx.beginPath();
        bCtx.moveTo(cx, cy - ry * 0.55);
        bCtx.lineTo(cx, cy + ry * 0.82);
        bCtx.strokeStyle = "rgba(255,255,255,0.6)";
        bCtx.lineWidth = 1.8;
        bCtx.stroke();

        // roughnessMap: 鱗中央は艶やか（暗い＝低roughness）、縁はマット
        const rGrad = rCtx.createRadialGradient(cx, cy, cellW * 0.04, cx, cy, ry);
        rGrad.addColorStop(0.0, "#484848");
        rGrad.addColorStop(0.55, "#787878");
        rGrad.addColorStop(0.9, "#c4c4c4");
        rGrad.addColorStop(1.0, "#e5e5e5");

        drawScalePath(rCtx, 0.96);
        rCtx.fillStyle = rGrad;
        rCtx.fill();
      }
    }

    const scaleBump = new THREE.CanvasTexture(bumpCanvas);
    scaleBump.wrapS = THREE.RepeatWrapping;
    scaleBump.wrapT = THREE.RepeatWrapping;
    scaleBump.repeat.set(3, 3);
    scaleBump.needsUpdate = true;
    TEXTURE_CACHE.scaleBump = scaleBump;

    const scaleRough = new THREE.CanvasTexture(roughCanvas);
    scaleRough.wrapS = THREE.RepeatWrapping;
    scaleRough.wrapT = THREE.RepeatWrapping;
    scaleRough.repeat.set(3, 3);
    scaleRough.needsUpdate = true;
    TEXTURE_CACHE.scaleRoughness = scaleRough;
  }

  // --- 2) 腹甲・蛇腹プレート bumpMap (256x256) ---
  const bellyCanvas = createOffscreenCanvas(size);
  if (bellyCanvas) {
    const ctx = bellyCanvas.getContext("2d");
    ctx.fillStyle = "#303030";
    ctx.fillRect(0, 0, size, size);

    const bands = 10;
    const bandH = size / bands;
    for (let i = 0; i < bands; i++) {
      const y = i * bandH;
      const g = ctx.createLinearGradient(0, y, 0, y + bandH);
      g.addColorStop(0.0, "#1c1c1c");
      g.addColorStop(0.18, "#d4d4d4");
      g.addColorStop(0.55, "#ececec");
      g.addColorStop(0.86, "#888888");
      g.addColorStop(1.0, "#161616");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, size, bandH);

      // プレートの微細な縦筋
      ctx.strokeStyle = "rgba(0,0,0,0.16)";
      ctx.lineWidth = 1;
      for (let x = 8; x < size; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, y + 3);
        ctx.lineTo(x, y + bandH - 3);
        ctx.stroke();
      }
    }

    const bellyBump = new THREE.CanvasTexture(bellyCanvas);
    bellyBump.wrapS = THREE.RepeatWrapping;
    bellyBump.wrapT = THREE.RepeatWrapping;
    bellyBump.repeat.set(1, 3);
    bellyBump.needsUpdate = true;
    TEXTURE_CACHE.bellyBump = bellyBump;
  }

  // --- 3) 翼膜の発光脈＆質感マップ (256x256) ---
  const wingCanvas = createOffscreenCanvas(size);
  if (wingCanvas) {
    const ctx = wingCanvas.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0.0, "#ffffff");
    g.addColorStop(0.45, "#9c9c9c");
    g.addColorStop(1.0, "#404040");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // 放射状に広がる翼膜の血管・エネルギー脈
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 1.2 + (i % 3) * 0.7;
      ctx.beginPath();
      const startY = (i / 13) * size;
      ctx.moveTo(0, startY * 0.35);
      ctx.bezierCurveTo(
        size * 0.35,
        startY * 0.75 + Math.sin(i * 1.7) * 18,
        size * 0.7,
        startY * 0.95 + Math.cos(i * 1.3) * 22,
        size,
        startY
      );
      ctx.stroke();
    }
    // 細かな網目リブ
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      const r = (k / 8) * size * 1.15;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 0.55);
      ctx.stroke();
    }

    const wingEmissive = new THREE.CanvasTexture(wingCanvas);
    wingEmissive.wrapS = THREE.ClampToEdgeWrapping;
    wingEmissive.wrapT = THREE.ClampToEdgeWrapping;
    wingEmissive.needsUpdate = true;
    TEXTURE_CACHE.wingEmissive = wingEmissive;
  }

  // --- 4) 足元属性オーラリング (256x256 AdditiveBlending用) ---
  const auraCanvas = createOffscreenCanvas(size);
  if (auraCanvas) {
    const ctx = auraCanvas.getContext("2d");
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // 柔らかい放射グロー
    const rad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.49);
    rad.addColorStop(0.0, "rgba(255,255,255,0.0)");
    rad.addColorStop(0.52, "rgba(255,255,255,0.16)");
    rad.addColorStop(0.74, "rgba(255,255,255,0.75)");
    rad.addColorStop(0.84, "rgba(255,255,255,0.95)");
    rad.addColorStop(0.92, "rgba(255,255,255,0.22)");
    rad.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, size, size);

    // 鋭い魔法陣二重リング＋幾何学刻印
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.41, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
    ctx.stroke();

    // 12方位の鋭い竜紋トゲ＆ルーン線
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r1 = size * 0.34;
      const r2 = size * 0.41;
      const r3 = size * 0.47;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r3, cy + Math.sin(a) * r3);
      ctx.strokeStyle = i % 3 === 0 ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.55)";
      ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.3;
      ctx.stroke();

      // 小さなダイヤ紋様
      const am = a + Math.PI / 12;
      const rm = (r1 + r2) * 0.5;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fill();
    }

    // 内側の六芒星風ライン
    ctx.strokeStyle = "rgba(255,255,255,0.38)";
    ctx.lineWidth = 1.3;
    for (let offset = 0; offset < 2; offset++) {
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a = ((i * 2 + offset) / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * size * 0.335;
        const py = cy + Math.sin(a) * size * 0.335;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    const auraRing = new THREE.CanvasTexture(auraCanvas);
    auraRing.colorSpace = THREE.SRGBColorSpace;
    auraRing.needsUpdate = true;
    TEXTURE_CACHE.auraRing = auraRing;
  }

  return TEXTURE_CACHE;
}

// ============================================================================
// 2. ユーティリティ＆デフォルト仕様
// ============================================================================
const ELEMENT_DEFAULT_COLORS = {
  fire:    { primary: 0xd9381e, secondary: 0x5c1108, belly: 0xffd29d, wing: 0xff6b35, horn: 0xffc857, eye: 0xffe64d, emissive: 0xff4d2e },
  water:   { primary: 0x1d6fe8, secondary: 0x0d2b6b, belly: 0xdbeeff, wing: 0x38bdf8, horn: 0xf5c542, eye: 0xffe44d, emissive: 0x22aaff },
  ice:     { primary: 0x4fc3f7, secondary: 0x154c79, belly: 0xe6faff, wing: 0x99f6ff, horn: 0xe0fbff, eye: 0xa5f3fc, emissive: 0x66e6ff },
  thunder: { primary: 0xeab308, secondary: 0x422006, belly: 0xfef9c3, wing: 0xfde047, horn: 0xfff3b0, eye: 0xfff9c4, emissive: 0xffd43b },
  wind:    { primary: 0x16a34a, secondary: 0x064e3b, belly: 0xdcfce7, wing: 0x4ade80, horn: 0xd9f99d, eye: 0xfef08a, emissive: 0x4cd964 },
  light:   { primary: 0xf5e6a8, secondary: 0x9a7b2c, belly: 0xffffff, wing: 0xfff4c2, horn: 0xffd700, eye: 0x7dd3fc, emissive: 0xffe57f },
  dark:    { primary: 0x3b1d5e, secondary: 0x160926, belly: 0x6b5b7b, wing: 0x9333ea, horn: 0xc084fc, eye: 0xff3b6b, emissive: 0xb366ff },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeInOutQuad(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

function normalizeSpec(rawSpec) {
  const spec = rawSpec && typeof rawSpec === "object" ? rawSpec : {};
  const element = ELEMENT_DEFAULT_COLORS[spec.element] ? spec.element : "fire";
  const basePal = ELEMENT_DEFAULT_COLORS[element];
  const pal = {
    primary: spec.palette?.primary ?? basePal.primary,
    secondary: spec.palette?.secondary ?? basePal.secondary,
    belly: spec.palette?.belly ?? basePal.belly,
    wing: spec.palette?.wing ?? basePal.wing,
    horn: spec.palette?.horn ?? basePal.horn,
    eye: spec.palette?.eye ?? basePal.eye,
    emissive: spec.palette?.emissive ?? basePal.emissive,
  };

  const validArchetypes = new Set([
    "western_quad",
    "wyvern",
    "eastern_winged",
    "multi_head",
    "serpent_claw",
    "rex_heavy",
  ]);
  const archetype = validArchetypes.has(spec.archetype) ? spec.archetype : "western_quad";

  let headCount = Number.isFinite(spec.headCount) ? Math.round(spec.headCount) : 1;
  if (archetype === "multi_head") {
    headCount = headCount >= 5 ? 5 : 3;
  } else {
    headCount = 1;
  }

  const hasWings = spec.hasWings !== undefined ? Boolean(spec.hasWings) : archetype !== "serpent_claw";
  const wingSpan = hasWings ? clamp(Number.isFinite(spec.wingSpan) ? spec.wingSpan : 1.0, 0.35, 1.55) : 0;

  return {
    id: spec.id || "dragon",
    name: spec.name || "Dragon",
    element,
    archetype,
    headCount,
    scale: clamp(Number.isFinite(spec.scale) ? spec.scale : 1.0, 0.75, 1.38),
    hasWings,
    wingSpan,
    hornStyle: spec.hornStyle || "curved",
    tailTip: spec.tailTip || "blade",
    palette: pal,
  };
}

// ============================================================================
// 3. アーキタイプ別プロポーション定義（6種で圧倒的に異なるシルエット）
// ============================================================================
const ARCHETYPE_PROFILES = {
  western_quad: {
    baseY: 1.50,
    torsoLength: 1.95,
    chestRadius: 0.62,
    waistRadius: 0.44,
    hipRadius: 0.54,
    torsoPitch: -0.06,
    neckSegments: 5,
    neckLen: 0.27,
    neckBaseR: 0.34,
    neckTipR: 0.21,
    neckCurveUp: 0.26,
    headScale: 1.0,
    hasFrontLegs: true,
    hasHindLegs: true,
    frontLegLen: [0.64, 0.60],
    hindLegLen: [0.64, 0.60],
    legSpreadX: 0.52,
    tailSegments: 7,
    tailLen: 0.37,
    tailBaseR: 0.32,
    wingStyle: "bat",
    wingScale: 1.18,
    wingShoulderY: 0.36,
    wingShoulderZ: 0.38,
    hoverAmp: 0.04,
    flapSpeed: 2.3,
    flapAmp: 0.26,
    serpentWave: 0.0,
  },
  wyvern: {
    baseY: 1.90,
    torsoLength: 1.65,
    chestRadius: 0.54,
    waistRadius: 0.36,
    hipRadius: 0.44,
    torsoPitch: -0.34, // 前傾猛禽スタンス
    neckSegments: 5,
    neckLen: 0.26,
    neckBaseR: 0.26,
    neckTipR: 0.17,
    neckCurveUp: 0.18,
    headScale: 0.94,
    hasFrontLegs: false, // 巨大翼腕が前肢を兼ねる
    hasHindLegs: true,
    frontLegLen: [0, 0],
    hindLegLen: [0.68, 0.72],
    legSpreadX: 0.42,
    tailSegments: 8,
    tailLen: 0.39,
    tailBaseR: 0.25,
    wingStyle: "wyvern_arm",
    wingScale: 1.38,
    wingShoulderY: 0.22,
    wingShoulderZ: 0.44,
    hoverAmp: 0.14,
    flapSpeed: 3.1,
    flapAmp: 0.42,
    serpentWave: 0.0,
  },
  eastern_winged: {
    baseY: 1.56,
    torsoLength: 2.55,
    chestRadius: 0.42,
    waistRadius: 0.34,
    hipRadius: 0.36,
    torsoPitch: -0.1,
    neckSegments: 6,
    neckLen: 0.26,
    neckBaseR: 0.27,
    neckTipR: 0.19,
    neckCurveUp: 0.22,
    headScale: 1.02,
    hasFrontLegs: true,
    hasHindLegs: true,
    frontLegLen: [0.38, 0.36],
    hindLegLen: [0.40, 0.38],
    legSpreadX: 0.38,
    tailSegments: 8,
    tailLen: 0.40,
    tailBaseR: 0.28,
    wingStyle: "divine_feather",
    wingScale: 1.15,
    wingShoulderY: 0.26,
    wingShoulderZ: 0.42,
    hoverAmp: 0.22, // 神々しい浮遊感
    flapSpeed: 2.1,
    flapAmp: 0.30,
    serpentWave: 0.24, // 胴体自体がS字にうねる
    hasWhiskers: true,
    hasMane: true,
  },
  multi_head: {
    baseY: 1.62,
    torsoLength: 2.12,
    chestRadius: 0.78, // 多頭を支える圧倒的胸幅
    waistRadius: 0.56,
    hipRadius: 0.64,
    torsoPitch: -0.12,
    neckSegments: 5,
    neckLen: 0.31,
    neckBaseR: 0.26,
    neckTipR: 0.17,
    neckCurveUp: 0.30,
    headScale: 0.84,
    hasFrontLegs: true,
    hasHindLegs: true,
    frontLegLen: [0.72, 0.68],
    hindLegLen: [0.66, 0.62],
    legSpreadX: 0.64,
    tailSegments: 7,
    tailLen: 0.38,
    tailBaseR: 0.38,
    wingStyle: "bat",
    wingScale: 1.24,
    wingShoulderY: 0.42,
    wingShoulderZ: 0.32,
    hoverAmp: 0.05,
    flapSpeed: 2.0,
    flapAmp: 0.24,
    serpentWave: 0.0,
  },
  serpent_claw: {
    baseY: 1.18,
    torsoLength: 2.35,
    chestRadius: 0.52,
    waistRadius: 0.46,
    hipRadius: 0.48,
    torsoPitch: -0.46, // 鎌首をもたげる大蛇姿勢
    neckSegments: 5,
    neckLen: 0.28,
    neckBaseR: 0.34,
    neckTipR: 0.22,
    neckCurveUp: 0.18,
    headScale: 1.06,
    hasFrontLegs: true,
    hasHindLegs: false, // 後ろ脚なし、太い大蛇尾が地面でとぐろを支える
    frontLegLen: [0.54, 0.50],
    hindLegLen: [0, 0],
    legSpreadX: 0.48,
    tailSegments: 8,
    tailLen: 0.44,
    tailBaseR: 0.42,
    wingStyle: "bat",
    wingScale: 0.92,
    wingShoulderY: 0.26,
    wingShoulderZ: 0.36,
    hoverAmp: 0.03,
    flapSpeed: 2.6,
    flapAmp: 0.24,
    serpentWave: 0.32,
    groundTail: true,
  },
  rex_heavy: {
    baseY: 1.78,
    torsoLength: 2.02,
    chestRadius: 0.68,
    waistRadius: 0.54,
    hipRadius: 0.72, // 極太の腰と大腿
    torsoPitch: -0.22,
    neckSegments: 4,
    neckLen: 0.24,
    neckBaseR: 0.44,
    neckTipR: 0.34,
    neckCurveUp: 0.18,
    headScale: 1.34, // 圧倒的なティラノ巨頭＆大顎
    hasFrontLegs: true,
    hasHindLegs: true,
    frontLegLen: [0.34, 0.30], // 鋭くコンパクトな前腕
    hindLegLen: [0.74, 0.68],  // 極太の二足脚
    legSpreadX: 0.56,
    tailSegments: 6,
    tailLen: 0.42,
    tailBaseR: 0.44,
    wingStyle: "armored",
    wingScale: 1.05,
    wingShoulderY: 0.40,
    wingShoulderZ: 0.36,
    hoverAmp: 0.02,
    flapSpeed: 1.9,
    flapAmp: 0.18,
    serpentWave: 0.0,
    bipedRex: true,
  },
};

// ============================================================================
// 4. 翼膜ジオメトリ生成ヘルパー（曲面キャンバー付き多角形メッシュ）
// ============================================================================
function createMembraneGeometry(points, camber = 0.08) {
  // points: 頂点配列 [p0, p1, p2, ...] を中心点からの扇状三角形で構成し、少し膨らみを与える
  const n = points.length;
  const center = new THREE.Vector3();
  for (let i = 0; i < n; i++) center.add(points[i]);
  center.divideScalar(n);
  center.y += camber;

  const positions = [];
  const uvs = [];
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    positions.push(
      center.x, center.y, center.z,
      a.x, a.y, a.z,
      b.x, b.y, b.z
    );
    const ua = i / n;
    const ub = ((i + 1) % n) / n;
    uvs.push(
      0.25, 0.25,
      clamp(ua, 0, 1), 1.0,
      clamp(ub, 0, 1), 1.0
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 5. DragonRig クラス本体
// ============================================================================
export class DragonRig {
  constructor(dragonSpec, options = {}) {
    this.spec = normalizeSpec(dragonSpec);
    this.profile = ARCHETYPE_PROFILES[this.spec.archetype] || ARCHETYPE_PROFILES.western_quad;
    this.options = options;

    this._ownedGeometries = [];
    this._ownedMaterials = [];

    // 外部公開ルート
    this.root = new THREE.Group();
    this.root.name = `DragonRig_${this.spec.id}`;

    // ホーム座標・向き
    this.homePos = new THREE.Vector3(0, 0, 0);
    this.homeRotY = 0;

    // 動的オフセット・演出ステート
    this._auraIntensity = 0.25;
    this._targetAuraIntensity = 0.25;
    this._flashIntensity = 0;
    this._flashColor = new THREE.Color(0xffffff);
    this._internalElapsed = 0;
    this._seed = this._hashString(this.spec.id) * 0.001;

    // アクションステート
    this._action = {
      name: "idle",
      time: 0,
      duration: 1.0,
      loop: true,
      holdAtEnd: false,
      impactTriggered: false,
      impactTime: 0.45,
      targetWorldPos: null,
      onImpact: null,
      onComplete: null,
    };

    // 補間用の現在オフセット（切替時ワープ防止）
    this._curOffset = new THREE.Vector3();
    this._curRotOffset = new THREE.Euler();
    this._curJawFactor = 0.05;
    this._curMouthGlow = 0.15;

    // 毎フレームGCゼロ用のスクラッチベクトル
    this._tmpAxisY = new THREE.Vector3(0, 1, 0);
    this._tmpWorldOffset = new THREE.Vector3();
    this._tmpLungeVec = new THREE.Vector3();
    this._tmpTargetVec = new THREE.Vector3();

    // 主要関節参照
    this.bodyGroup = new THREE.Group();     // スケール＋浮遊・踏み込み
    this.torsoPivot = new THREE.Group();    // 胴体メイン回転
    this.torsoSegments = [];                // 蛇胴用セグメント配列
    this.chestGroup = new THREE.Group();    // 胸郭（首・翼・前脚の親）
    this.neckChains = [];                   // 各首: { joints: [], headPivot, upperJaw, lowerJaw, mouthMarker, mouthGlowMesh, eyes: [], whiskers: [] }
    this.wings = [];                        // { side, shoulder, elbow, wrist, fingers: [], innerMesh, outerMesh }
    this.frontLegs = [];                    // { side, hip, knee, foot }
    this.hindLegs = [];                     // { side, hip, knee, foot }
    this.tailJoints = [];                   // 尻尾関節配列
    this.tailFlameMeshes = [];              // 炎尾の揺らぎ用
    this.centerMarker = new THREE.Object3D();
    this.auraGroup = new THREE.Group();

    // 構築
    this._createMaterials();
    this._buildAuraRings();
    this._buildBody();
    this._buildNecksAndHeads();
    if (this.spec.hasWings && this.spec.wingSpan > 0.05) {
      this._buildWings();
    } else {
      this._buildWinglessShoulders();
    }
    this._buildLegs();
    this._buildTail();

    // スケール反映と足底接地キャリブレーション（全アーキタイプで待機時に床 y=0 めり込み防止）
    this._groundLiftY = 0;
    this.bodyGroup.scale.setScalar(this.spec.scale);
    this.root.add(this.bodyGroup);
    this._calibrateGroundOffset();

    // 初期姿勢を1フレーム反映
    this.update(0.016, 0);
  }

  _calibrateGroundOffset() {
    const minClearance = 0.02;
    const box = new THREE.Box3();
    let lowestY = Infinity;

    // 待機モーション1周期以上を複数位相サンプリングして最下点を計測
    const sampleCount = 12;
    for (let i = 0; i < sampleCount; i++) {
      const sampleT = (i / sampleCount) * 4.8;
      this._groundLiftY = 0;
      this.update(0.016, sampleT);
      this.root.updateMatrixWorld(true);
      box.setFromObject(this.bodyGroup);
      if (Number.isFinite(box.min.y) && box.min.y < lowestY) {
        lowestY = box.min.y;
      }
    }

    // 浮遊型（応龍など）はすでに lowestY >> 0.02 のため 0 のまま自然な浮遊を維持
    this._groundLiftY = lowestY < minClearance ? minClearance - lowestY : 0;

    // 内部タイマーと補間状態を初期化
    this._internalElapsed = 0;
    this._action.time = 0;
    this._curOffset.set(0, 0, 0);
    this._curRotOffset.set(0, 0, 0);
  }

  _hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h % 10000);
  }

  _trackGeo(geo) {
    this._ownedGeometries.push(geo);
    return geo;
  }

  _trackMat(mat) {
    this._ownedMaterials.push(mat);
    return mat;
  }

  _makeMesh(geo, mat, castShadow = true, receiveShadow = true) {
    const mesh = new THREE.Mesh(this._trackGeo(geo), mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }

  // ==========================================================================
  // マテリアル生成
  // ==========================================================================
  _createMaterials() {
    const tex = getSharedTextures();
    const pal = this.spec.palette;

    const primaryColor = new THREE.Color(pal.primary);
    const secondaryColor = new THREE.Color(pal.secondary);
    const bellyColor = new THREE.Color(pal.belly);
    const wingColor = new THREE.Color(pal.wing);
    const hornColor = new THREE.Color(pal.horn);
    const eyeColor = new THREE.Color(pal.eye);
    const emissiveColor = new THREE.Color(pal.emissive);

    this.mats = {
      primary: this._trackMat(new THREE.MeshStandardMaterial({
        color: primaryColor,
        roughness: 0.56,
        metalness: 0.28,
        bumpMap: tex.scaleBump,
        bumpScale: 0.085,
        roughnessMap: tex.scaleRoughness,
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.06,
      })),
      secondary: this._trackMat(new THREE.MeshStandardMaterial({
        color: secondaryColor,
        roughness: 0.42,
        metalness: 0.42,
        bumpMap: tex.scaleBump,
        bumpScale: 0.075,
        roughnessMap: tex.scaleRoughness,
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.04,
      })),
      belly: this._trackMat(new THREE.MeshStandardMaterial({
        color: bellyColor,
        roughness: 0.52,
        metalness: 0.14,
        bumpMap: tex.bellyBump,
        bumpScale: 0.065,
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.02,
      })),
      wing: this._trackMat(new THREE.MeshStandardMaterial({
        color: wingColor,
        roughness: 0.36,
        metalness: 0.12,
        emissive: emissiveColor.clone(),
        emissiveMap: tex.wingEmissive,
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
      })),
      horn: this._trackMat(new THREE.MeshStandardMaterial({
        color: hornColor,
        roughness: 0.28,
        metalness: 0.46,
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.05,
      })),
      crystal: this._trackMat(new THREE.MeshStandardMaterial({
        color: hornColor.clone().lerp(new THREE.Color(0xffffff), 0.35),
        roughness: 0.14,
        metalness: 0.25,
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.92,
      })),
      fang: this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xfbf7eb,
        roughness: 0.22,
        metalness: 0.15,
        emissive: 0x222222,
        emissiveIntensity: 0.05,
      })),
      eye: this._trackMat(new THREE.MeshStandardMaterial({
        color: eyeColor,
        emissive: eyeColor.clone(),
        emissiveIntensity: 1.9,
        roughness: 0.08,
        metalness: 0.1,
      })),
      pupil: this._trackMat(new THREE.MeshBasicMaterial({
        color: 0x060608,
      })),
      mouthGlow: this._trackMat(new THREE.MeshStandardMaterial({
        color: emissiveColor.clone().lerp(new THREE.Color(0xffffff), 0.4),
        emissive: emissiveColor.clone(),
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })),
      flame: this._trackMat(new THREE.MeshBasicMaterial({
        color: emissiveColor.clone().lerp(new THREE.Color(0xffdd66), 0.35),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
      auraInner: this._trackMat(new THREE.MeshBasicMaterial({
        color: emissiveColor.clone(),
        map: tex.auraRing,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })),
      auraOuter: this._trackMat(new THREE.MeshBasicMaterial({
        color: wingColor.clone().lerp(new THREE.Color(0xffffff), 0.25),
        map: tex.auraRing,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })),
    };

    // フラッシュ対象となる本体マテリアル一覧と元の発光色・強度
    this._flashTargets = [
      { mat: this.mats.primary, baseEmissive: emissiveColor.clone(), baseIntensity: 0.06 },
      { mat: this.mats.secondary, baseEmissive: emissiveColor.clone(), baseIntensity: 0.04 },
      { mat: this.mats.belly, baseEmissive: emissiveColor.clone(), baseIntensity: 0.02 },
      { mat: this.mats.horn, baseEmissive: emissiveColor.clone(), baseIntensity: 0.05 },
      { mat: this.mats.wing, baseEmissive: emissiveColor.clone(), baseIntensity: 0.42 },
    ];
  }

  // ==========================================================================
  // 足元属性オーラリング
  // ==========================================================================
  _buildAuraRings() {
    const r = 1.65 * this.spec.scale;
    this.auraGroup.position.set(0, 0.03, 0);

    const innerGeo = new THREE.PlaneGeometry(r * 2.1, r * 2.1);
    const innerMesh = this._makeMesh(innerGeo, this.mats.auraInner, false, false);
    innerMesh.rotation.x = -Math.PI / 2;
    this.auraInnerMesh = innerMesh;
    this.auraGroup.add(innerMesh);

    const outerGeo = new THREE.PlaneGeometry(r * 2.75, r * 2.75);
    const outerMesh = this._makeMesh(outerGeo, this.mats.auraOuter, false, false);
    outerMesh.rotation.x = -Math.PI / 2;
    outerMesh.position.y = 0.015;
    this.auraOuterMesh = outerMesh;
    this.auraGroup.add(outerMesh);

    // 浮遊する属性エネルギーの立体的エッジリング（覚醒時に輝く）
    const torusGeo = new THREE.TorusGeometry(r * 0.92, 0.028, 8, 40);
    this.auraTorusMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.spec.palette.emissive),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.auraTorus = this._makeMesh(torusGeo, this.auraTorusMat, false, false);
    this.auraTorus.rotation.x = Math.PI / 2;
    this.auraTorus.position.y = 0.06;
    this.auraGroup.add(this.auraTorus);

    this.root.add(this.auraGroup);
  }

  // ==========================================================================
  // 胴体（筋肉質な胸郭＋腹甲＋背びれ／背棘＋肩甲アーマー）
  // ==========================================================================
  _buildBody() {
    const p = this.profile;
    this.torsoPivot.position.set(0, p.baseY, 0);
    this.torsoPivot.rotation.x = p.torsoPitch;
    this.bodyGroup.add(this.torsoPivot);

    // 胴体中心マーカー（被弾・VFXターゲット）
    this.centerMarker.position.set(0, 0.15, 0.1);
    this.torsoPivot.add(this.centerMarker);

    const segCount = p.serpentWave > 0 ? 6 : 4;
    const len = p.torsoLength;
    const segLen = len / segCount;

    // 胴体中央から前後へ有機的な筋肉セグメントを配置
    for (let i = 0; i < segCount; i++) {
      const t = i / (segCount - 1); // 0=腰側(-Z), 1=胸側(+Z)
      const z = lerp(-len * 0.46, len * 0.44, t);
      const radius =
        t < 0.45
          ? lerp(p.hipRadius, p.waistRadius, t / 0.45)
          : lerp(p.waistRadius, p.chestRadius, (t - 0.45) / 0.55);

      const segGroup = new THREE.Group();
      segGroup.position.set(0, Math.sin(t * Math.PI) * 0.08, z);

      // 主胴体（彫刻的な10角楕円体）
      const bodyGeo = new THREE.SphereGeometry(radius, 12, 10);
      bodyGeo.scale(0.92, 0.86, Math.max(1.1, (segLen * 0.92) / Math.max(radius, 0.1)));
      const bodyMesh = this._makeMesh(bodyGeo, this.mats.primary);
      segGroup.add(bodyMesh);

      // 背甲プレート（硬質な二重アーマー）
      const backGeo = new THREE.SphereGeometry(radius * 0.88, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
      backGeo.scale(0.84, 0.65, 1.15);
      const backMesh = this._makeMesh(backGeo, this.mats.secondary);
      backMesh.position.y = radius * 0.32;
      segGroup.add(backMesh);

      // 腹甲プレート（蛇腹の立体感）
      const bellyGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.78, segLen * 0.88, 8);
      bellyGeo.rotateX(Math.PI / 2);
      bellyGeo.scale(0.88, 0.48, 1.0);
      const bellyMesh = this._makeMesh(bellyGeo, this.mats.belly);
      bellyMesh.position.y = -radius * 0.52;
      segGroup.add(bellyMesh);

      // 背びれ／鋭い背棘（中央1列＋大型種は左右側棘）
      const spineH = (0.28 + Math.sin(t * Math.PI) * 0.28) * (this.spec.archetype === "rex_heavy" ? 1.25 : 1.0);
      const spineGeo = new THREE.ConeGeometry(radius * 0.16, spineH, 5);
      const spineMat = this.spec.hornStyle === "crystal" ? this.mats.crystal : this.mats.horn;
      const spine = this._makeMesh(spineGeo, spineMat);
      spine.position.set(0, radius * 0.85 + spineH * 0.28, -0.02);
      spine.rotation.x = -0.36;
      segGroup.add(spine);

      // 東洋神龍は背びれに光る鬣フリルを追加
      if (p.hasMane) {
        const finGeo = new THREE.ConeGeometry(radius * 0.12, spineH * 1.35, 4);
        finGeo.scale(0.4, 1.0, 1.6);
        const fin = this._makeMesh(finGeo, this.mats.wing, false, false);
        fin.position.set(0, radius * 0.84 + spineH * 0.32, -0.08);
        fin.rotation.x = -0.58;
        segGroup.add(fin);
      }

      // 脇腹の鎧リッジ（重装竜・西洋竜・多頭竜）
      if (t > 0.35 && (this.spec.archetype === "rex_heavy" || this.spec.archetype === "multi_head" || this.spec.archetype === "western_quad")) {
        for (const side of [-1, 1]) {
          const ridgeGeo = new THREE.ConeGeometry(radius * 0.11, radius * 0.42, 4);
          const ridge = this._makeMesh(ridgeGeo, this.mats.secondary);
          ridge.position.set(side * radius * 0.78, radius * 0.38, 0);
          ridge.rotation.z = -side * 0.85;
          ridge.rotation.x = -0.25;
          segGroup.add(ridge);
        }
      }

      this.torsoSegments.push({ group: segGroup, baseZ: z, baseY: segGroup.position.y, t });
      this.torsoPivot.add(segGroup);
    }

    // 胸郭グループ（首と翼の付け根をまとめる）
    this.chestGroup.position.set(0, p.chestRadius * 0.18, len * 0.46);
    this.torsoPivot.add(this.chestGroup);

    // 胸骨の張り出し（キール胸甲で正面からの迫力を出す）
    const keelGeo = new THREE.ConeGeometry(p.chestRadius * 0.72, p.chestRadius * 1.05, 6);
    keelGeo.rotateX(Math.PI * 0.58);
    keelGeo.scale(0.95, 0.82, 1.0);
    const keelMesh = this._makeMesh(keelGeo, this.mats.belly);
    keelMesh.position.set(0, -p.chestRadius * 0.25, 0.18);
    this.chestGroup.add(keelMesh);

    // 左右肩甲アーマー
    for (const side of [-1, 1]) {
      const pauldronGeo = new THREE.DodecahedronGeometry(p.chestRadius * 0.44, 0);
      pauldronGeo.scale(0.85, 0.75, 1.25);
      const pauldron = this._makeMesh(pauldronGeo, this.mats.secondary);
      pauldron.position.set(side * p.chestRadius * 0.72, p.chestRadius * 0.24, -0.06);
      pauldron.rotation.z = -side * 0.35;
      this.chestGroup.add(pauldron);
    }
  }

  // ==========================================================================
  // 多関節の首＆迫力のドラゴンヘッド（1首 / 3首 / 5首）
  // ==========================================================================
  _buildNecksAndHeads() {
    const p = this.profile;
    const count = this.spec.headCount;

    for (let h = 0; h < count; h++) {
      // 多頭配置：中央(0)が最大、左右へ扇状に広がる
      let normIdx = 0;
      if (count > 1) {
        normIdx = (h - (count - 1) * 0.5) / ((count - 1) * 0.5); // -1 .. +1
      }
      const isCenter = Math.abs(normIdx) < 0.01;
      const headScaleFactor = count > 1 ? (isCenter ? 1.08 : 0.92 - Math.abs(normIdx) * 0.08) : 1.0;
      const neckLenFactor = count > 1 ? (isCenter ? 1.08 : 1.0 + Math.abs(normIdx) * 0.14) : 1.0;

      const rootPivot = new THREE.Group();
      const spreadX = count > 1 ? normIdx * p.chestRadius * 0.95 : 0;
      const spreadY = count > 1 ? (1 - Math.abs(normIdx)) * 0.22 + 0.08 : 0.14;
      const spreadZ = count > 1 ? (1 - Math.abs(normIdx) * 0.35) * 0.2 : 0.16;

      rootPivot.position.set(spreadX, spreadY, spreadZ);
      const baseYaw = count > 1 ? normIdx * (count === 5 ? 0.62 : 0.44) : 0;
      rootPivot.rotation.y = baseYaw;
      this.chestGroup.add(rootPivot);

      const joints = [];
      let parent = rootPivot;

      for (let s = 0; s < p.neckSegments; s++) {
        const u = s / Math.max(1, p.neckSegments - 1);
        const segL = p.neckLen * neckLenFactor;
        const r0 = lerp(p.neckBaseR, p.neckTipR, u) * (count > 1 ? 0.88 : 1.0);
        const r1 = lerp(p.neckBaseR, p.neckTipR, Math.min(1, u + 1 / p.neckSegments)) * (count > 1 ? 0.88 : 1.0);

        const joint = new THREE.Group();
        if (s > 0) {
          joint.position.set(0, 0, segL);
        }

        // 初期S字カーブ（根元で上向き、頭手前で前向きに折り返す）
        const restPitch = s < p.neckSegments * 0.55 ? -p.neckCurveUp : p.neckCurveUp * 0.58;
        joint.rotation.x = restPitch;

        // 首の筋肉セグメント
        const cylGeo = new THREE.CylinderGeometry(r1, r0, segL * 1.18, 9);
        cylGeo.rotateX(Math.PI / 2);
        cylGeo.translate(0, 0, segL * 0.5);
        cylGeo.scale(0.92, 0.96, 1.0);
        const neckMesh = this._makeMesh(cylGeo, this.mats.primary);
        joint.add(neckMesh);

        // 首の腹甲（蛇腹プレート）
        const throatGeo = new THREE.CylinderGeometry(r1 * 0.72, r0 * 0.75, segL * 1.05, 6);
        throatGeo.rotateX(Math.PI / 2);
        throatGeo.translate(0, -r0 * 0.45, segL * 0.5);
        throatGeo.scale(0.84, 0.5, 1.0);
        joint.add(this._makeMesh(throatGeo, this.mats.belly));

        // 首背のトゲ／鬣
        const spikeGeo = new THREE.ConeGeometry(r0 * 0.2, r0 * 0.92, 4);
        const spikeMat = this.spec.hornStyle === "crystal" ? this.mats.crystal : this.mats.horn;
        const spike = this._makeMesh(spikeGeo, spikeMat);
        spike.position.set(0, r0 * 0.95, segL * 0.48);
        spike.rotation.x = -0.45;
        joint.add(spike);

        if (p.hasMane) {
          for (const side of [-1, 1]) {
            const maneGeo = new THREE.ConeGeometry(r0 * 0.16, r0 * 1.35, 4);
            const mane = this._makeMesh(maneGeo, this.mats.wing, false, false);
            mane.position.set(side * r0 * 0.58, r0 * 0.52, segL * 0.42);
            mane.rotation.x = -0.9;
            mane.rotation.z = -side * 0.55;
            joint.add(mane);
          }
        }

        parent.add(joint);
        joints.push({ pivot: joint, restPitch, restYaw: 0, segL });
        parent = joint;
      }

      // 頭部の構築
      const headData = this._buildDragonHead(p.headScale * headScaleFactor);
      headData.headPivot.position.set(0, 0, p.neckLen * neckLenFactor);
      // 頭が水平よりやや威圧的に前を見る角度に補正
      headData.restPitch = 0.24;
      headData.headPivot.rotation.x = headData.restPitch;
      parent.add(headData.headPivot);

      this.neckChains.push({
        index: h,
        normIdx,
        isCenter,
        rootPivot,
        baseYaw,
        phaseOffset: h * 1.45 + this._seed,
        joints,
        ...headData,
      });
    }
  }

  _buildDragonHead(scale) {
    const headPivot = new THREE.Group();
    const headInner = new THREE.Group();
    headInner.scale.setScalar(scale);
    headPivot.add(headInner);

    const hornMat = this.spec.hornStyle === "crystal" ? this.mats.crystal : this.mats.horn;

    // 1) 頭蓋（角張った猛々しい頭骨シルエット）
    const craniumGeo = new THREE.BoxGeometry(0.46, 0.36, 0.48);
    const cranium = this._makeMesh(craniumGeo, this.mats.primary);
    cranium.position.set(0, 0.06, 0.12);
    headInner.add(cranium);

    // 頭頂の装甲クレスト板
    const domeGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.46, 6);
    domeGeo.rotateX(Math.PI / 2);
    domeGeo.scale(1.0, 0.52, 1.0);
    const dome = this._makeMesh(domeGeo, this.mats.secondary);
    dome.position.set(0, 0.21, 0.10);
    headInner.add(dome);

    // 頬の逆棘アーマー（左右3連スパイクで精悍な輪郭）
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const ckGeo = new THREE.ConeGeometry(0.06 - k * 0.012, 0.26 - k * 0.04, 4);
        const ck = this._makeMesh(ckGeo, this.mats.secondary);
        ck.position.set(side * (0.24 + k * 0.02), -0.02 - k * 0.06, 0.02 - k * 0.04);
        ck.rotation.x = -1.15;
        ck.rotation.z = -side * (0.55 + k * 0.22);
        headInner.add(ck);
      }
    }

    // 2) 開閉する上顎（鋭い鼻先＋鼻梁＋鼻角＋上牙列）
    const upperJaw = new THREE.Group();
    upperJaw.position.set(0, 0.04, 0.28);
    headInner.add(upperJaw);

    // テーパーした鋭い鼻先
    const snoutGeo = new THREE.CylinderGeometry(0.11, 0.21, 0.52, 6);
    snoutGeo.rotateX(Math.PI / 2);
    snoutGeo.scale(1.08, 0.72, 1.0);
    const snout = this._makeMesh(snoutGeo, this.mats.primary);
    snout.position.set(0, 0.02, 0.22);
    upperJaw.add(snout);

    // 鼻梁の硬質リッジ
    const bridgeGeo = new THREE.BoxGeometry(0.16, 0.08, 0.44);
    const bridge = this._makeMesh(bridgeGeo, this.mats.secondary);
    bridge.position.set(0, 0.11, 0.18);
    bridge.rotation.x = 0.09;
    upperJaw.add(bridge);

    // 鼻先の鋭いノーズホーン
    const noseHornGeo = new THREE.ConeGeometry(0.042, 0.19, 4);
    const noseHorn = this._makeMesh(noseHornGeo, hornMat);
    noseHorn.position.set(0, 0.14, 0.42);
    noseHorn.rotation.x = 0.32;
    upperJaw.add(noseHorn);

    // 上顎の牙（長大な犬歯2本＋側歯）
    for (const side of [-1, 1]) {
      const mainFangGeo = new THREE.ConeGeometry(0.028, 0.14, 5);
      const mainFang = this._makeMesh(mainFangGeo, this.mats.fang, false, false);
      mainFang.position.set(side * 0.10, -0.09, 0.36);
      mainFang.rotation.x = Math.PI + 0.08;
      upperJaw.add(mainFang);

      for (let f = 0; f < 3; f++) {
        const subFangGeo = new THREE.ConeGeometry(0.02, 0.085, 4);
        const subFang = this._makeMesh(subFangGeo, this.mats.fang, false, false);
        subFang.position.set(side * (0.125 + f * 0.015), -0.07, 0.24 - f * 0.09);
        subFang.rotation.x = Math.PI;
        upperJaw.add(subFang);
      }
    }

    // 3) 開閉する下顎（下牙＋顎先スパイク）
    const lowerJaw = new THREE.Group();
    lowerJaw.position.set(0, -0.08, 0.22);
    headInner.add(lowerJaw);

    const jawGeo = new THREE.CylinderGeometry(0.09, 0.18, 0.48, 6);
    jawGeo.rotateX(Math.PI / 2);
    jawGeo.scale(1.02, 0.56, 1.0);
    const jawMesh = this._makeMesh(jawGeo, this.mats.belly);
    jawMesh.position.set(0, -0.02, 0.22);
    lowerJaw.add(jawMesh);

    // 顎先のトゲ
    const chinGeo = new THREE.ConeGeometry(0.045, 0.16, 4);
    const chin = this._makeMesh(chinGeo, hornMat);
    chin.position.set(0, -0.08, 0.34);
    chin.rotation.x = -2.35;
    lowerJaw.add(chin);

    // 下顎の牙
    for (const side of [-1, 1]) {
      for (let f = 0; f < 3; f++) {
        const lfGeo = new THREE.ConeGeometry(0.02, 0.08, 4);
        const lf = this._makeMesh(lfGeo, this.mats.fang, false, false);
        lf.position.set(side * (0.085 + f * 0.02), 0.045, 0.38 - f * 0.11);
        lowerJaw.add(lf);
      }
    }

    // 4) 口腔内の発光コア＆ブレス発射マーカー
    const mouthGlowGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const mouthGlowMesh = this._makeMesh(mouthGlowGeo, this.mats.mouthGlow, false, false);
    mouthGlowMesh.position.set(0, -0.01, 0.44);
    headInner.add(mouthGlowMesh);

    const mouthMarker = new THREE.Object3D();
    mouthMarker.position.set(0, -0.01, 0.72);
    headInner.add(mouthMarker);

    // 5) 鋭い眉骨＋発光する瞳＋縦スリット瞳孔
    const eyes = [];
    for (const side of [-1, 1]) {
      // 眉骨リッジ（怒り眉のように吊り上げて威厳を出す）
      const browGeo = new THREE.BoxGeometry(0.11, 0.06, 0.26);
      const brow = this._makeMesh(browGeo, this.mats.secondary);
      brow.position.set(side * 0.21, 0.17, 0.25);
      brow.rotation.z = -side * 0.26;
      brow.rotation.y = side * 0.18;
      headInner.add(brow);

      // 発光する眼球
      const eyeGeo = new THREE.SphereGeometry(0.068, 10, 8);
      eyeGeo.scale(0.65, 0.85, 1.15);
      const eyeMesh = this._makeMesh(eyeGeo, this.mats.eye, false, false);
      eyeMesh.position.set(side * 0.205, 0.095, 0.265);
      headInner.add(eyeMesh);
      eyes.push(eyeMesh);

      // 縦長の竜瞳孔スリット
      const pupilGeo = new THREE.BoxGeometry(0.018, 0.088, 0.025);
      const pupil = this._makeMesh(pupilGeo, this.mats.pupil, false, false);
      pupil.position.set(side * 0.244, 0.095, 0.292);
      headInner.add(pupil);
    }

    // 6) 東洋神龍の長い龍髭（whiskers）
    const whiskers = [];
    if (this.profile.hasWhiskers) {
      for (const side of [-1, 1]) {
        const wPivot = new THREE.Group();
        wPivot.position.set(side * 0.14, 0.0, 0.56);
        let wp = wPivot;
        const segs = [];
        for (let k = 0; k < 4; k++) {
          const wg = new THREE.Group();
          if (k > 0) wg.position.set(side * 0.15, -0.02, -0.08);
          const wMeshGeo = new THREE.CylinderGeometry(0.012 * (1 - k * 0.18), 0.018 * (1 - k * 0.18), 0.2, 5);
          wMeshGeo.rotateZ(side * Math.PI * 0.42);
          wMeshGeo.rotateY(side * 0.45);
          const wMesh = this._makeMesh(wMeshGeo, this.mats.horn, false, false);
          wMesh.position.set(side * 0.075, -0.01, -0.04);
          wg.add(wMesh);
          wp.add(wg);
          segs.push(wg);
          wp = wg;
        }
        headInner.add(wPivot);
        whiskers.push({ side, root: wPivot, segs });
      }
    }

    // 7) 6種スタイルの角（curved / straight / crown / antler / crest / crystal）
    this._attachHorns(headInner, this.spec.hornStyle, hornMat);

    return {
      headPivot,
      upperJaw,
      lowerJaw,
      mouthMarker,
      mouthGlowMesh,
      eyes,
      whiskers,
      restPitch: 0.24,
    };
  }

  _attachHorns(headInner, style, mat) {
    if (style === "straight") {
      // 槍のように後方斜め上へ突き抜ける二対の直剣角
      for (const side of [-1, 1]) {
        const mainGeo = new THREE.ConeGeometry(0.068, 0.78, 6);
        const main = this._makeMesh(mainGeo, mat);
        main.position.set(side * 0.17, 0.34, -0.18);
        main.rotation.x = -0.82;
        main.rotation.z = -side * 0.24;
        headInner.add(main);

        const subGeo = new THREE.ConeGeometry(0.042, 0.42, 5);
        const sub = this._makeMesh(subGeo, mat);
        sub.position.set(side * 0.24, 0.16, -0.12);
        sub.rotation.x = -1.05;
        sub.rotation.z = -side * 0.56;
        headInner.add(sub);
      }
    } else if (style === "crown") {
      // 王者の風格：頭頂を取り囲む5本の放射状王冠角
      const angles = [-0.72, -0.36, 0, 0.36, 0.72];
      angles.forEach((ang, idx) => {
        const isMid = idx === 2;
        const h = isMid ? 0.68 : idx === 1 || idx === 3 ? 0.56 : 0.42;
        const r = isMid ? 0.068 : 0.052;
        const geo = new THREE.ConeGeometry(r, h, 5);
        const horn = this._makeMesh(geo, mat);
        horn.position.set(Math.sin(ang) * 0.24, 0.34 + (isMid ? 0.08 : 0), -0.05 - Math.cos(ang) * 0.08);
        horn.rotation.z = -ang * 0.75;
        horn.rotation.x = -0.45 - Math.abs(ang) * 0.25;
        headInner.add(horn);
      });
    } else if (style === "antler") {
      // 東洋神龍の枝分かれ神角（応龍など）
      for (const side of [-1, 1]) {
        const base = new THREE.Group();
        base.position.set(side * 0.14, 0.22, 0.0);
        base.rotation.set(-0.62, side * 0.18, -side * 0.32);

        const stemGeo = new THREE.CylinderGeometry(0.026, 0.052, 0.68, 6);
        stemGeo.translate(0, 0.34, 0);
        base.add(this._makeMesh(stemGeo, mat));

        // 枝角1（前方上へ）
        const b1Geo = new THREE.ConeGeometry(0.028, 0.34, 5);
        b1Geo.translate(0, 0.17, 0);
        const b1 = this._makeMesh(b1Geo, mat);
        b1.position.set(0, 0.26, 0);
        b1.rotation.x = 0.68;
        b1.rotation.z = -side * 0.25;
        base.add(b1);

        // 枝角2（外側上へ）
        const b2Geo = new THREE.ConeGeometry(0.024, 0.36, 5);
        b2Geo.translate(0, 0.18, 0);
        const b2 = this._makeMesh(b2Geo, mat);
        b2.position.set(0, 0.44, 0);
        b2.rotation.z = -side * 0.65;
        b2.rotation.x = -0.18;
        base.add(b2);

        // 先端フォーク
        const tipGeo = new THREE.ConeGeometry(0.022, 0.26, 5);
        tipGeo.translate(0, 0.13, 0);
        const tip = this._makeMesh(tipGeo, mat);
        tip.position.set(0, 0.65, 0);
        tip.rotation.x = 0.25;
        base.add(tip);

        headInner.add(base);
      }
    } else if (style === "crest") {
      // 鋭利な流線トサカ＋左右ヒレ耳（飛竜・水竜）
      const crestGeo = new THREE.ConeGeometry(0.11, 0.72, 4);
      crestGeo.scale(0.32, 1.0, 1.25);
      const crest = this._makeMesh(crestGeo, this.mats.wing, false, false);
      crest.position.set(0, 0.32, -0.16);
      crest.rotation.x = -0.95;
      headInner.add(crest);

      for (const side of [-1, 1]) {
        const earGeo = new THREE.ConeGeometry(0.08, 0.56, 4);
        earGeo.scale(0.28, 1.0, 0.9);
        const ear = this._makeMesh(earGeo, this.mats.wing, false, false);
        ear.position.set(side * 0.23, 0.22, -0.12);
        ear.rotation.x = -1.05;
        ear.rotation.z = -side * 0.65;
        headInner.add(ear);

        const sparGeo = new THREE.ConeGeometry(0.035, 0.58, 5);
        const spar = this._makeMesh(sparGeo, mat);
        spar.position.set(side * 0.21, 0.24, -0.12);
        spar.rotation.x = -1.0;
        spar.rotation.z = -side * 0.58;
        headInner.add(spar);
      }
    } else if (style === "crystal") {
      // 結晶クラスタ角（発光多面体）
      const cMat = this.mats.crystal;
      const centerGeo = new THREE.OctahedronGeometry(0.14, 0);
      centerGeo.scale(0.65, 2.2, 0.65);
      const center = this._makeMesh(centerGeo, cMat);
      center.position.set(0, 0.36, -0.02);
      center.rotation.x = -0.42;
      headInner.add(center);

      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const shardGeo = new THREE.OctahedronGeometry(0.11 - k * 0.025, 0);
          shardGeo.scale(0.6, 2.6 - k * 0.4, 0.6);
          const shard = this._makeMesh(shardGeo, cMat);
          shard.position.set(side * (0.19 + k * 0.07), 0.30 - k * 0.08, -0.12 - k * 0.04);
          shard.rotation.x = -0.72 - k * 0.22;
          shard.rotation.z = -side * (0.36 + k * 0.32);
          headInner.add(shard);
        }
      }
    } else {
      // デフォルト 'curved': 王道西洋ドラゴンの力強く湾曲した双角（3節カーブ）
      for (const side of [-1, 1]) {
        const base = new THREE.Group();
        base.position.set(side * 0.16, 0.21, 0.02);
        base.rotation.set(-0.48, side * 0.12, -side * 0.32);

        const s1Geo = new THREE.CylinderGeometry(0.052, 0.072, 0.30, 6);
        s1Geo.translate(0, 0.15, 0);
        base.add(this._makeMesh(s1Geo, mat));

        const s2Group = new THREE.Group();
        s2Group.position.set(0, 0.28, 0);
        s2Group.rotation.set(-0.34, 0, side * 0.12);
        const s2Geo = new THREE.CylinderGeometry(0.032, 0.052, 0.28, 6);
        s2Geo.translate(0, 0.14, 0);
        s2Group.add(this._makeMesh(s2Geo, mat));

        const s3Group = new THREE.Group();
        s3Group.position.set(0, 0.26, 0);
        s3Group.rotation.set(0.38, 0, side * 0.08); // 先端が鋭く上向きに反る！
        const s3Geo = new THREE.ConeGeometry(0.032, 0.28, 6);
        s3Geo.translate(0, 0.14, 0);
        s3Group.add(this._makeMesh(s3Geo, mat));

        s2Group.add(s3Group);
        base.add(s2Group);
        headInner.add(base);
      }
    }
  }

  // ==========================================================================
  // 翼（肩・肘・手首・4本翼指骨＋半透明発光翼膜）
  // ==========================================================================
  _buildWings() {
    const p = this.profile;
    const span = this.spec.wingSpan * p.wingScale;
    const isDivine = p.wingStyle === "divine_feather";
    const isArmored = p.wingStyle === "armored";
    const isWyvern = p.wingStyle === "wyvern_arm";

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(
        side * (p.chestRadius * 0.72),
        p.wingShoulderY,
        -0.14 + (isWyvern ? 0.22 : 0)
      );
      this.chestGroup.add(shoulder);

      const upperLen = 0.92 * span;
      const foreLen = 1.08 * span;

      // 上腕骨（肩→肘）
      const upperGeo = new THREE.CylinderGeometry(0.075, 0.115, upperLen, 7);
      upperGeo.rotateZ(-side * Math.PI / 2);
      upperGeo.translate(side * upperLen * 0.5, 0, 0);
      shoulder.add(this._makeMesh(upperGeo, this.mats.secondary));

      // 肘関節
      const elbow = new THREE.Group();
      elbow.position.set(side * upperLen, 0, 0);
      shoulder.add(elbow);

      // 肘の関節装甲
      const elbowCap = this._makeMesh(new THREE.DodecahedronGeometry(0.10, 0), this.mats.secondary);
      elbow.add(elbowCap);

      // 前腕骨（肘→手首）
      const foreGeo = new THREE.CylinderGeometry(0.058, 0.082, foreLen, 7);
      foreGeo.rotateZ(-side * Math.PI / 2);
      foreGeo.translate(side * foreLen * 0.5, 0, 0);
      elbow.add(this._makeMesh(foreGeo, this.mats.secondary));

      // 内側翼膜（上腕〜肘〜胴体脇）
      const innerPts = [
        new THREE.Vector3(0, 0, 0.02),
        new THREE.Vector3(side * upperLen, 0, 0.02),
        new THREE.Vector3(side * upperLen * 0.85, -0.18 * span, -0.92 * span),
        new THREE.Vector3(side * 0.08, -0.32 * span, -1.05 * span),
      ];
      const innerMembrane = this._makeMesh(createMembraneGeometry(innerPts, 0.06), this.mats.wing, false, false);
      shoulder.add(innerMembrane);

      // 手首関節＋親指鉤爪＋4本の翼指骨
      const wrist = new THREE.Group();
      wrist.position.set(side * foreLen, 0, 0);
      elbow.add(wrist);

      // 翼爪（ウィングクロウ）
      const thumbGeo = new THREE.ConeGeometry(0.048, 0.34 * Math.min(1.2, span), 5);
      const thumb = this._makeMesh(thumbGeo, this.mats.horn);
      thumb.position.set(side * 0.04, 0.06, 0.14);
      thumb.rotation.x = 0.85;
      thumb.rotation.z = -side * 0.25;
      wrist.add(thumb);

      const fingerConfigs = isDivine
        ? [
            { dx: 1.25, dz: 0.15, dy: 0.14 },
            { dx: 1.38, dz: -0.32, dy: 0.06 },
            { dx: 1.15, dz: -0.78, dy: -0.04 },
            { dx: 0.78, dz: -1.16, dy: -0.14 },
            { dx: 0.28, dz: -1.32, dy: -0.22 },
          ]
        : [
            { dx: 1.32, dz: -0.08, dy: 0.05 },
            { dx: 1.22, dz: -0.68, dy: -0.04 },
            { dx: 0.82, dz: -1.18, dy: -0.12 },
            { dx: 0.22, dz: -1.36, dy: -0.18 },
          ];

      const tipVectors = [];
      for (let f = 0; f < fingerConfigs.length; f++) {
        const cfg = fingerConfigs[f];
        const tip = new THREE.Vector3(side * cfg.dx * span, cfg.dy * span, cfg.dz * span);
        tipVectors.push(tip);

        const fLen = tip.length();
        const boneGeo = new THREE.CylinderGeometry(0.016, 0.042, fLen, 5);
        boneGeo.translate(0, fLen * 0.5, 0);
        const boneMesh = this._makeMesh(boneGeo, isArmored ? this.mats.horn : this.mats.secondary);
        boneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().normalize());
        wrist.add(boneMesh);

        // 東洋神龍の積層フェザー羽根
        if (isDivine) {
          const featherGeo = new THREE.ConeGeometry(0.16 * span, fLen * 0.92, 4);
          featherGeo.scale(1.0, 1.0, 0.18);
          featherGeo.translate(0, fLen * 0.5, 0);
          const feather = this._makeMesh(featherGeo, this.mats.wing, false, false);
          feather.quaternion.copy(boneMesh.quaternion);
          wrist.add(feather);
        }
      }

      // 翼指間の外側翼膜（パネルごとに張って立体的なコウモリ/竜翼の波型エッジを作る）
      for (let f = 0; f < tipVectors.length - 1; f++) {
        const a = tipVectors[f];
        const b = tipVectors[f + 1];
        // スキャロップ（切れ込み）中間点
        const mid = a.clone().lerp(b, 0.5).multiplyScalar(0.84);
        const panelPts = [new THREE.Vector3(0, 0, 0), a, mid, b];
        const panel = this._makeMesh(createMembraneGeometry(panelPts, 0.05), this.mats.wing, false, false);
        wrist.add(panel);
      }

      // 最内翼指〜肘後方をつなぐ翼膜
      const lastTip = tipVectors[tipVectors.length - 1];
      const elbowBack = new THREE.Vector3(-side * foreLen * 0.92, -0.18 * span, -0.92 * span);
      const midBack = lastTip.clone().lerp(elbowBack, 0.5).multiplyScalar(0.86);
      const rearPanel = this._makeMesh(
        createMembraneGeometry([new THREE.Vector3(0, 0, 0), lastTip, midBack, elbowBack], 0.05),
        this.mats.wing,
        false,
        false
      );
      wrist.add(rearPanel);

      // 重装型の肩・前縁ブレード装甲
      if (isArmored) {
        const bladeGeo = new THREE.BoxGeometry(foreLen * 0.85, 0.09, 0.18);
        const blade = this._makeMesh(bladeGeo, this.mats.horn);
        blade.position.set(side * foreLen * 0.45, 0.06, 0.08);
        elbow.add(blade);
      }

      // 初期の堂々たる翼角度
      const restShoulderZ = side * (isWyvern ? 0.45 : isDivine ? 0.32 : 0.42);
      const restShoulderY = -side * (isWyvern ? 0.25 : 0.38);
      const restElbowY = -side * 0.22;
      const restElbowZ = -side * 0.18;
      const restWristZ = -side * 0.12;

      shoulder.rotation.set(0.14, restShoulderY, restShoulderZ);
      elbow.rotation.set(0, restElbowY, restElbowZ);
      wrist.rotation.set(0, 0, restWristZ);

      this.wings.push({
        side,
        shoulder,
        elbow,
        wrist,
        restShoulderZ,
        restShoulderY,
        restElbowY,
        restElbowZ,
        restWristZ,
      });
    }
  }

  // 翼なしドラゴンの肩強化（大蛇竜・ヒュドラー等で貧弱に見せない）
  _buildWinglessShoulders() {
    const p = this.profile;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const geo = new THREE.ConeGeometry(0.11 - k * 0.02, 0.54 - k * 0.08, 5);
        const mat = this.spec.hornStyle === "crystal" ? this.mats.crystal : this.mats.horn;
        const spike = this._makeMesh(geo, mat);
        spike.position.set(side * (p.chestRadius * 0.72), 0.32 - k * 0.08, -0.05 - k * 0.18);
        spike.rotation.z = -side * (0.48 + k * 0.14);
        spike.rotation.x = -0.52 - k * 0.15;
        this.chestGroup.add(spike);
      }
    }
  }

  // ==========================================================================
  // 四肢・二足脚と鉤爪
  // ==========================================================================
  _buildLegs() {
    const p = this.profile;

    // 前脚
    if (p.hasFrontLegs) {
      for (const side of [-1, 1]) {
        const leg = this._createLegRig({
          side,
          upperLen: p.frontLegLen[0],
          lowerLen: p.frontLegLen[1],
          upperR: p.bipedRex ? 0.11 : 0.17,
          lowerR: p.bipedRex ? 0.08 : 0.12,
          isFront: true,
        });
        leg.hip.position.set(
          side * (p.legSpreadX * (p.bipedRex ? 0.76 : 0.92)),
          p.bipedRex ? -0.18 : -0.22,
          p.bipedRex ? 0.06 : -0.04
        );
        // 胸郭または胴体前方へ接続
        this.chestGroup.add(leg.hip);
        this.frontLegs.push(leg);
      }
    }

    // 後脚
    if (p.hasHindLegs) {
      for (const side of [-1, 1]) {
        const leg = this._createLegRig({
          side,
          upperLen: p.hindLegLen[0],
          lowerLen: p.hindLegLen[1],
          upperR: p.bipedRex ? 0.28 : 0.21,
          lowerR: p.bipedRex ? 0.17 : 0.13,
          isFront: false,
        });
        leg.hip.position.set(
          side * p.legSpreadX,
          -0.06,
          -p.torsoLength * 0.34
        );
        this.torsoPivot.add(leg.hip);
        this.hindLegs.push(leg);
      }
    }
  }

  _createLegRig({ side, upperLen, lowerLen, upperR, lowerR, isFront }) {
    const hip = new THREE.Group();

    // 大腿／上腕（筋肉質な膨らみ）
    const thighGeo = new THREE.CylinderGeometry(lowerR * 1.05, upperR, upperLen, 8);
    thighGeo.translate(0, -upperLen * 0.5, 0);
    const thigh = this._makeMesh(thighGeo, this.mats.primary);
    hip.add(thigh);

    // 膝装甲
    const kneeCap = this._makeMesh(new THREE.SphereGeometry(lowerR * 1.15, 7, 6), this.mats.secondary);
    kneeCap.position.y = -upperLen;
    hip.add(kneeCap);

    // 膝関節
    const knee = new THREE.Group();
    knee.position.set(0, -upperLen, 0);
    hip.add(knee);

    // すね／前腕
    const shinGeo = new THREE.CylinderGeometry(lowerR * 0.78, lowerR * 1.05, lowerLen, 7);
    shinGeo.translate(0, -lowerLen * 0.5, 0);
    knee.add(this._makeMesh(shinGeo, this.mats.secondary));

    // 足先＋3本の鋭い鉤爪＋踵爪
    const foot = new THREE.Group();
    foot.position.set(0, -lowerLen, 0);
    knee.add(foot);

    const padGeo = new THREE.BoxGeometry(lowerR * 2.1, lowerR * 0.85, lowerR * 2.3);
    const pad = this._makeMesh(padGeo, this.mats.primary);
    pad.position.set(0, -lowerR * 0.25, lowerR * 0.55);
    foot.add(pad);

    for (let c = -1; c <= 1; c++) {
      const clawGeo = new THREE.ConeGeometry(lowerR * 0.28, lowerR * 1.85, 5);
      const claw = this._makeMesh(clawGeo, this.mats.horn);
      claw.position.set(c * lowerR * 0.65, -lowerR * 0.35, lowerR * 1.85);
      claw.rotation.x = Math.PI * 0.44;
      claw.rotation.z = -c * 0.14;
      foot.add(claw);
    }

    // 後ろ踵の蹴爪
    const spurGeo = new THREE.ConeGeometry(lowerR * 0.22, lowerR * 1.15, 4);
    const spur = this._makeMesh(spurGeo, this.mats.horn);
    spur.position.set(0, -lowerR * 0.2, -lowerR * 0.72);
    spur.rotation.x = -Math.PI * 0.48;
    foot.add(spur);

    // 基準角度（アーキタイプごとの自然な接地・構え）
    const p = this.profile;
    let restHipX = isFront ? 0.18 : -0.28;
    let restKneeX = isFront ? -0.32 : 0.46;
    let restFootX = isFront ? 0.14 : -0.18;

    if (p.bipedRex && isFront) {
      restHipX = -0.58;
      restKneeX = -0.82;
      restFootX = 0.5;
    } else if (this.spec.archetype === "eastern_winged") {
      // 空中を泳ぐ神龍の折り曲げた龍脚
      restHipX = isFront ? -0.35 : 0.32;
      restKneeX = -0.55;
      restFootX = 0.45;
    } else if (this.spec.archetype === "wyvern" && !isFront) {
      restHipX = -0.16;
      restKneeX = 0.52;
      restFootX = -0.05;
    }

    hip.rotation.x = restHipX;
    knee.rotation.x = restKneeX;
    foot.rotation.x = restFootX;

    return {
      side,
      isFront,
      hip,
      knee,
      foot,
      restHipX,
      restKneeX,
      restFootX,
    };
  }

  // ==========================================================================
  // 6〜8関節の波打つ尻尾＋6種の尾先（blade/club/flame/fin/stinger/crystal）
  // ==========================================================================
  _buildTail() {
    const p = this.profile;
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, 0.02, -p.torsoLength * 0.46);
    this.torsoPivot.add(tailRoot);

    let parent = tailRoot;
    const count = p.tailSegments;

    for (let i = 0; i < count; i++) {
      const u = i / count;
      const segL = p.tailLen * lerp(1.05, 0.78, u);
      const r0 = p.tailBaseR * lerp(1.0, 0.18, u);
      const r1 = p.tailBaseR * lerp(1.0, 0.14, (i + 1) / count);

      const joint = new THREE.Group();
      if (i > 0) {
        const prevSegL = p.tailLen * lerp(1.05, 0.78, (i - 1) / count);
        joint.position.set(0, 0, -prevSegL);
      }

      // 尻尾の基準カーブ（大蛇竜は床にめり込まず地面を這い、通常種はわずかに下がってから先が反り上がる）
      let restPitch = 0;
      if (p.groundTail) {
        restPitch = i === 0 ? 0.46 : i === 1 ? 0.04 : 0.02;
      } else {
        restPitch = i < 2 ? -0.14 : 0.08;
      }
      joint.rotation.x = restPitch;

      const cylGeo = new THREE.CylinderGeometry(r1, r0, segL * 1.12, 8);
      cylGeo.rotateX(-Math.PI / 2);
      cylGeo.translate(0, 0, -segL * 0.5);
      const segMesh = this._makeMesh(cylGeo, this.mats.primary);
      joint.add(segMesh);

      // 尾腹プレート
      const underGeo = new THREE.CylinderGeometry(r1 * 0.68, r0 * 0.72, segL * 1.0, 6);
      underGeo.rotateX(-Math.PI / 2);
      underGeo.translate(0, -r0 * 0.42, -segL * 0.5);
      underGeo.scale(0.82, 0.45, 1.0);
      joint.add(this._makeMesh(underGeo, this.mats.belly));

      // 尾背の棘（先に向かって小さく）
      if (i < count - 1) {
        const spGeo = new THREE.ConeGeometry(r0 * 0.22, r0 * 0.95, 4);
        const spMat = this.spec.hornStyle === "crystal" ? this.mats.crystal : this.mats.horn;
        const sp = this._makeMesh(spGeo, spMat);
        sp.position.set(0, r0 * 0.85, -segL * 0.48);
        sp.rotation.x = -0.45;
        joint.add(sp);
      }

      parent.add(joint);
      this.tailJoints.push({ pivot: joint, restPitch, index: i, segL });
      parent = joint;
    }

    // 6種の尾先装飾（blade / club / flame / fin / stinger / crystal）
    const lastSegL = this.tailJoints[this.tailJoints.length - 1].segL;
    const tipHolder = new THREE.Group();
    tipHolder.position.set(0, 0, -lastSegL);
    parent.add(tipHolder);
    this._attachTailTip(tipHolder, this.spec.tailTip);
  }

  _attachTailTip(holder, tipStyle) {
    if (tipStyle === "club") {
      // 重装トゲ鉄球メイス
      const ball = this._makeMesh(new THREE.DodecahedronGeometry(0.24, 0), this.mats.secondary);
      ball.position.z = -0.18;
      holder.add(ball);

      const dirs = [
        [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0],
        [0.7, 0.7, -0.3], [-0.7, 0.7, -0.3], [0, 0, -1],
      ];
      for (const [x, y, z] of dirs) {
        const v = new THREE.Vector3(x, y, z).normalize();
        const spGeo = new THREE.ConeGeometry(0.055, 0.24, 4);
        spGeo.translate(0, 0.12, 0);
        const sp = this._makeMesh(spGeo, this.mats.horn);
        sp.position.copy(v).multiplyScalar(0.18).add(new THREE.Vector3(0, 0, -0.18));
        sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        holder.add(sp);
      }
    } else if (tipStyle === "flame") {
      // 燃え盛る多層エネルギー炎
      for (let i = 0; i < 3; i++) {
        const fGeo = new THREE.ConeGeometry(0.18 - i * 0.035, 0.65 - i * 0.12, 6);
        fGeo.rotateX(-Math.PI / 2);
        const fMesh = this._makeMesh(fGeo, i === 0 ? this.mats.flame : this.mats.mouthGlow, false, false);
        fMesh.position.set(0, 0.04 * i, -0.26 - i * 0.08);
        holder.add(fMesh);
        this.tailFlameMeshes.push(fMesh);
      }
    } else if (tipStyle === "fin") {
      // 神龍・水竜の優雅な大尾びれ
      for (const side of [-1, 1]) {
        const finGeo = new THREE.ConeGeometry(0.24, 0.72, 4);
        finGeo.scale(1.2, 1.0, 0.16);
        finGeo.rotateX(-Math.PI / 2);
        const fin = this._makeMesh(finGeo, this.mats.wing, false, false);
        fin.position.set(side * 0.16, 0.02, -0.28);
        fin.rotation.y = side * 0.36;
        holder.add(fin);
      }
      const dorsalFinGeo = new THREE.ConeGeometry(0.18, 0.68, 4);
      dorsalFinGeo.scale(0.2, 1.0, 1.2);
      dorsalFinGeo.rotateX(-Math.PI / 2);
      const dorsalFin = this._makeMesh(dorsalFinGeo, this.mats.wing, false, false);
      dorsalFin.position.set(0, 0.12, -0.26);
      holder.add(dorsalFin);
    } else if (tipStyle === "stinger") {
      // サソリ毒針（湾曲した鋭い刺針＋毒嚢）
      const bulb = this._makeMesh(new THREE.SphereGeometry(0.15, 8, 7), this.mats.secondary);
      bulb.scale.set(0.9, 0.9, 1.35);
      bulb.position.z = -0.12;
      holder.add(bulb);

      const stingerGeo = new THREE.ConeGeometry(0.068, 0.56, 6);
      stingerGeo.rotateX(-Math.PI * 0.68);
      const stinger = this._makeMesh(stingerGeo, this.mats.crystal);
      stinger.position.set(0, 0.12, -0.34);
      holder.add(stinger);
    } else if (tipStyle === "crystal") {
      // 発光クリスタルクラスター
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const cGeo = new THREE.OctahedronGeometry(0.14 - (i > 0 ? 0.03 : 0), 0);
        cGeo.scale(0.55, 0.55, 2.3);
        const c = this._makeMesh(cGeo, this.mats.crystal);
        c.position.set(Math.cos(ang) * 0.07, Math.sin(ang) * 0.07, -0.24 - (i === 0 ? 0.1 : 0));
        c.rotation.y = Math.cos(ang) * 0.35;
        c.rotation.x = Math.sin(ang) * 0.35;
        holder.add(c);
      }
    } else {
      // デフォルト 'blade': 双刃の大剣テールブレード
      const bladeGeo = new THREE.ConeGeometry(0.24, 0.78, 4);
      bladeGeo.scale(1.35, 1.0, 0.22);
      bladeGeo.rotateX(-Math.PI / 2);
      const blade = this._makeMesh(bladeGeo, this.mats.horn);
      blade.position.set(0, 0, -0.32);
      holder.add(blade);

      const coreGeo = new THREE.BoxGeometry(0.09, 0.07, 0.45);
      const core = this._makeMesh(coreGeo, this.mats.secondary);
      core.position.set(0, 0, -0.18);
      holder.add(core);
    }
  }

  // ==========================================================================
  // 公開契約メソッド
  // ==========================================================================
  getRoot() {
    return this.root;
  }

  getMouthWorldPosition(targetVec3 = new THREE.Vector3()) {
    const out = targetVec3 instanceof THREE.Vector3 ? targetVec3 : new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    // 多頭の場合は中央の首をメイン発射口にする
    const mainChain = this.neckChains.find((c) => c.isCenter) || this.neckChains[0];
    if (mainChain && mainChain.mouthMarker) {
      mainChain.mouthMarker.getWorldPosition(out);
    } else {
      this.root.getWorldPosition(out);
      out.y += 1.8 * this.spec.scale;
    }
    return out;
  }

  getAllMouthWorldPositions() {
    this.root.updateMatrixWorld(true);
    if (!this.neckChains || this.neckChains.length === 0) {
      const fallback = new THREE.Vector3();
      this.root.getWorldPosition(fallback);
      fallback.y += 1.8 * this.spec.scale;
      return [fallback];
    }
    return this.neckChains.map((chain) => {
      const pos = new THREE.Vector3();
      if (chain && chain.mouthMarker) {
        chain.mouthMarker.getWorldPosition(pos);
      } else {
        this.root.getWorldPosition(pos);
        pos.y += 1.8 * this.spec.scale;
      }
      return pos;
    });
  }

  getCenterWorldPosition(targetVec3 = new THREE.Vector3()) {
    const out = targetVec3 instanceof THREE.Vector3 ? targetVec3 : new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    this.centerMarker.getWorldPosition(out);
    return out;
  }

  setHomeTransform(posVec3, rotY = 0) {
    if (posVec3) {
      this.homePos.set(posVec3.x ?? 0, posVec3.y ?? 0, posVec3.z ?? 0);
    }
    if (Number.isFinite(rotY)) {
      this.homeRotY = rotY;
    }
    this._curOffset.set(0, 0, 0);
    this._curRotOffset.set(0, 0, 0);
    this.root.position.copy(this.homePos);
    this.root.rotation.y = this.homeRotY;
  }

  setAuraIntensity(level) {
    this._targetAuraIntensity = clamp(Number.isFinite(level) ? level : 0, 0, 1);
  }

  setFlash(intensity, colorHex = 0xffffff) {
    this._flashIntensity = clamp(Number.isFinite(intensity) ? intensity : 0, 0, 1.0);
    this._flashColor.set(colorHex);
  }

  playAction(actionName, options = {}) {
    // 観察室やUIからのエイリアスも柔軟に吸収
    const aliasMap = {
      flap: "train_speed",
      wing: "train_speed",
      attack: "bite",
      skill: "breath",
      ult: "ultimate",
      win: "victory",
      lose: "ko",
      sleep: "rest",
      eat: "happy",
      feed: "happy",
    };
    const validActions = new Set([
      "idle", "roar", "bite", "claw", "tail", "breath", "ultimate",
      "hit", "guard", "ko", "victory",
      "train_power", "train_speed", "train_breath", "train_guard", "rest", "happy",
    ]);

    const resolved = validActions.has(actionName)
      ? actionName
      : (aliasMap[actionName] || "idle");

    const defaultDurations = {
      idle: 1.0,
      roar: 1.25,
      bite: 0.92,
      claw: 0.96,
      tail: 1.02,
      breath: 1.38,
      ultimate: 1.95,
      hit: 0.62,
      guard: 0.95,
      ko: 1.35,
      victory: 1.8,
      train_power: 1.35,
      train_speed: 1.30,
      train_breath: 1.40,
      train_guard: 1.25,
      rest: 1.60,
      happy: 1.25,
    };

    const impactTimes = {
      roar: 0.30,
      bite: 0.44,
      claw: 0.42,
      tail: 0.46,
      breath: 0.33,
      ultimate: 0.44,
      hit: 0.15,
      guard: 0.28,
      train_power: 0.48,
      train_speed: 0.45,
      train_breath: 0.42,
      train_guard: 0.35,
      happy: 0.4,
    };

    const isLoop = options.loop !== undefined ? Boolean(options.loop) : resolved === "idle";
    const holdAtEnd = resolved === "ko" || (resolved === "victory" && options.loop !== false);

    let targetWorldPos = null;
    if (options.targetPos) {
      targetWorldPos = new THREE.Vector3(
        options.targetPos.x ?? 0,
        options.targetPos.y ?? 0,
        options.targetPos.z ?? 0
      );
    }

    this._action = {
      name: resolved,
      time: 0,
      duration: Math.max(0.2, Number.isFinite(options.duration) ? options.duration : (defaultDurations[resolved] || 1.0)),
      loop: isLoop,
      holdAtEnd,
      impactTriggered: false,
      impactTime: impactTimes[resolved] ?? 0.45,
      targetWorldPos,
      onImpact: typeof options.onImpact === "function" ? options.onImpact : null,
      onComplete: typeof options.onComplete === "function" ? options.onComplete : null,
    };

    // 被弾アクション時は自動で強烈な白フラッシュ
    if (resolved === "hit") {
      this.setFlash(1.0, 0xffffff);
    }
  }

  // ==========================================================================
  // 毎フレーム更新（全17種のプロシージャルアニメーション）
  // ==========================================================================
  update(dt, elapsed) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
    this._internalElapsed += safeDt;
    const tAbs = Number.isFinite(elapsed) ? elapsed : this._internalElapsed;
    const seedT = tAbs + this._seed;

    const act = this._action;
    act.time += safeDt;

    // 進行度 u (0..1)
    let u = act.duration > 0 ? act.time / act.duration : 1;

    // onImpact 発火判定（正確に1回）
    if (!act.impactTriggered && act.onImpact && u >= act.impactTime) {
      act.impactTriggered = true;
      try {
        act.onImpact();
      } catch (err) {
        console.error("[DragonRig] onImpact callback error:", err);
      }
    }

    // 非ループアクション完了時の遷移
    if (!act.loop && u >= 1.0) {
      if (!act.impactTriggered && act.onImpact) {
        act.impactTriggered = true;
        try {
          act.onImpact();
        } catch (err) {
          console.error("[DragonRig] onImpact callback error:", err);
        }
      }
      if (act.onComplete) {
        const doneCb = act.onComplete;
        act.onComplete = null;
        try {
          doneCb();
        } catch (err) {
          console.error("[DragonRig] onComplete callback error:", err);
        }
      }
      if (act.holdAtEnd) {
        u = 1.0;
      } else {
        this._action = {
          name: "idle",
          time: 0,
          duration: 1.0,
          loop: true,
          holdAtEnd: false,
          impactTriggered: false,
          impactTime: 0.5,
          targetWorldPos: null,
          onImpact: null,
          onComplete: null,
        };
        u = 0;
      }
    }

    const name = this._action.name;
    const p = this.profile;

    // --- 踏み込みベクトル計算（ローカル空間基準） ---
    const lungeLocal = this._computeLungeLocalVector();

    // --- フレーム目標姿勢パラメータ ---
    let offX = 0;
    let offY = 0;
    let offZ = 0;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;

    let bodyBobY = Math.sin(seedT * 2.2) * (0.045 + p.hoverAmp);
    let bodyPitchAdd = Math.sin(seedT * 1.9) * 0.03;
    let bodyRollAdd = Math.sin(seedT * 1.3) * 0.025;
    let breathScale = 1 + Math.sin(seedT * 2.2) * 0.028;

    let jawOpen = 0.05 + (Math.sin(seedT * 1.7) * 0.5 + 0.5) * 0.06;
    let mouthGlow = 0.16;
    let eyeMult = 1.0;
    let auraBoost = 0;

    // 首・翼・脚・尾のアクション加算値
    let neckPitchAdd = 0;
    let neckYawAdd = 0;
    let neckConverge = 0; // 1.0 で多頭が前方へ収束
    let headShake = 0;

    let wingFlapSpeed = p.flapSpeed;
    let wingFlapAmp = p.flapAmp;
    let wingSpreadAdd = 0;   // +で大きく展開、-で閉じる
    let wingGuardFold = 0;   // 1.0 で前方へシールド防御
    let wingDroop = 0;       // KO/休息時の垂れ下がり

    let frontPawSlash = 0;   // 引っ掻き
    let legCrouch = 0;       // 踏ん張り/しゃがみ
    let tailWhipAmp = 1.0;
    let tailWhipSpeed = 2.6;
    let tailSweepYaw = 0;

    // --- 全17種のモーション造形 ---
    if (name === "idle") {
      // 生き生きした基本待機（上のベース値そのまま＋軽快な尾うねり）
    } else if (name === "roar") {
      const windup = smoothstep(0, 0.24, u) * (1 - smoothstep(0.24, 0.34, u));
      const roarPeak = smoothstep(0.22, 0.34, u) * (1 - smoothstep(0.74, 0.98, u));
      bodyBobY += -windup * 0.22 + roarPeak * 0.32;
      bodyPitchAdd += windup * 0.22 - roarPeak * 0.36;
      neckPitchAdd += windup * 0.25 - roarPeak * 0.32;
      jawOpen = 0.08 + roarPeak * 0.92;
      mouthGlow = 0.2 + roarPeak * 1.8;
      wingSpreadAdd = -windup * 0.3 + roarPeak * 0.65;
      wingFlapAmp *= 1.3;
      headShake = roarPeak * 0.08;
      auraBoost = roarPeak * 0.55;
      tailWhipAmp = 1.6;
    } else if (name === "bite") {
      const windup = smoothstep(0, 0.22, u) * (1 - smoothstep(0.22, 0.32, u));
      const lunge = smoothstep(0.18, 0.42, u) * (1 - smoothstep(0.62, 0.96, u));
      const snap = smoothstep(0.41, 0.47, u);
      const openPhase = smoothstep(0.18, 0.38, u) * (1 - snap);

      offX = lungeLocal.x * lunge;
      offZ = lungeLocal.z * lunge - windup * 0.42;
      offY = Math.sin(lunge * Math.PI) * 0.28 - windup * 0.12;
      bodyPitchAdd += -windup * 0.15 + lunge * 0.28;
      neckPitchAdd += -windup * 0.28 + lunge * 0.22;
      neckConverge = lunge * 0.85;
      jawOpen = 0.06 + openPhase * 0.95 + (1 - smoothstep(0.46, 0.65, u)) * snap * 0.12;
      mouthGlow = 0.2 + openPhase * 0.8;
      wingSpreadAdd = lunge * 0.5;
      legCrouch = windup * 0.45;
      if (u > 0.44 && u < 0.62) {
        headShake = 0.14;
      }
    } else if (name === "claw") {
      const windup = smoothstep(0, 0.24, u) * (1 - smoothstep(0.24, 0.34, u));
      const lunge = smoothstep(0.18, 0.40, u) * (1 - smoothstep(0.64, 0.96, u));
      const slashWave = Math.sin(clamp((u - 0.24) / 0.38, 0, 1) * Math.PI);

      offX = lungeLocal.x * lunge;
      offZ = lungeLocal.z * lunge - windup * 0.35;
      offY = Math.sin(lunge * Math.PI) * 0.42;
      rotY = -windup * 0.38 + slashWave * 0.52;
      bodyPitchAdd += -windup * 0.28 + slashWave * 0.24;
      frontPawSlash = windup * -0.9 + slashWave * 1.65;
      jawOpen = 0.12 + slashWave * 0.62;
      wingSpreadAdd = 0.48 * lunge;
      legCrouch = windup * 0.35;
    } else if (name === "tail") {
      const lunge = smoothstep(0.06, 0.30, u) * (1 - smoothstep(0.68, 0.96, u));
      const spin = easeInOutQuad(clamp((u - 0.16) / 0.58, 0, 1));
      const hitBurst = Math.sin(clamp((u - 0.24) / 0.42, 0, 1) * Math.PI);

      offX = lungeLocal.x * lunge * 0.82;
      offZ = lungeLocal.z * lunge * 0.82;
      offY = Math.sin(spin * Math.PI) * 0.36;
      rotY = spin * Math.PI * 2;
      tailSweepYaw = hitBurst * 0.85;
      tailWhipAmp = 2.4;
      tailWhipSpeed = 7.0;
      wingSpreadAdd = hitBurst * 0.55;
      jawOpen = 0.1 + hitBurst * 0.45;
    } else if (name === "breath") {
      const charge = smoothstep(0, 0.26, u) * (1 - smoothstep(0.26, 0.35, u));
      const fire = smoothstep(0.28, 0.36, u) * (1 - smoothstep(0.78, 0.98, u));

      bodyBobY += -charge * 0.18 + fire * 0.14;
      offZ = -charge * 0.36 + fire * 0.28;
      bodyPitchAdd += -charge * 0.22 + fire * 0.14;
      neckPitchAdd += -charge * 0.42 + fire * 0.16;
      neckConverge = fire * 0.95;
      jawOpen = 0.15 * charge + fire * 0.98;
      mouthGlow = 0.25 + charge * 1.9 + fire * 2.8;
      wingSpreadAdd = -charge * 0.22 + fire * 0.62;
      wingFlapSpeed = p.flapSpeed * 1.7;
      headShake = charge * 0.06 + fire * 0.05;
      auraBoost = charge * 0.6 + fire * 0.85;
      tailWhipAmp = 1.5;
    } else if (name === "ultimate") {
      const rise = smoothstep(0.0, 0.34, u) * (1 - smoothstep(0.80, 1.0, u));
      const charge = smoothstep(0.05, 0.36, u) * (1 - smoothstep(0.36, 0.45, u));
      const unleash = smoothstep(0.38, 0.46, u) * (1 - smoothstep(0.80, 0.98, u));
      const landDip = Math.sin(clamp((u - 0.84) / 0.16, 0, 1) * Math.PI);

      offY = rise * 1.65 - landDip * 0.24;
      offZ = -charge * 0.45 + unleash * 0.55;
      bodyPitchAdd += -charge * 0.42 + unleash * 0.28;
      neckPitchAdd += -charge * 0.46 + unleash * 0.22;
      neckConverge = unleash * 1.0;
      jawOpen = 0.25 * charge + unleash * 1.0;
      mouthGlow = 0.4 + charge * 2.5 + unleash * 3.4;
      wingSpreadAdd = rise * 0.85;
      wingFlapSpeed = p.flapSpeed * 2.2;
      wingFlapAmp = p.flapAmp * 1.65;
      headShake = charge * 0.08 + unleash * 0.07;
      auraBoost = Math.max(charge, unleash) * 1.0;
      eyeMult = 1.0 + rise * 0.9;
      tailWhipAmp = 2.0;
      legCrouch = landDip * 0.55;
    } else if (name === "hit") {
      const recoil = Math.sin(clamp(u / 0.55, 0, 1) * Math.PI);
      const recover = smoothstep(0.5, 1.0, u);
      offZ = -recoil * 0.72;
      offY = recoil * 0.18;
      bodyPitchAdd += -recoil * 0.42 * (1 - recover * 0.5);
      bodyRollAdd += recoil * 0.22 * (this._seed % 2 > 1 ? 1 : -1);
      neckPitchAdd += -recoil * 0.36;
      jawOpen = 0.12 + recoil * 0.72;
      wingSpreadAdd = -recoil * 0.45;
      headShake = recoil * 0.14;
      legCrouch = recoil * 0.35;
    } else if (name === "guard") {
      const hold = smoothstep(0.0, 0.22, u) * (1 - smoothstep(0.76, 1.0, u));
      offY = -hold * 0.24;
      offZ = -hold * 0.22;
      bodyPitchAdd += hold * 0.22;
      neckPitchAdd += hold * 0.26;
      jawOpen = 0.02;
      wingGuardFold = hold;
      legCrouch = hold * 0.65;
      auraBoost = hold * 0.42;
      wingFlapAmp *= 1 - hold * 0.85;
    } else if (name === "ko") {
      const stagger = smoothstep(0.0, 0.30, u) * (1 - smoothstep(0.30, 0.50, u));
      const fall = easeOutCubic(clamp((u - 0.24) / 0.54, 0, 1));
      const dropY = Math.max(0.52, p.baseY - 0.36);

      offY = stagger * 0.24 - fall * dropY;
      offZ = -fall * 0.55;
      rotZ = fall * 1.18;
      bodyPitchAdd = -stagger * 0.35 + fall * 0.22;
      bodyBobY = (1 - fall) * bodyBobY + fall * Math.sin(seedT * 1.2) * 0.008;
      neckPitchAdd = -stagger * 0.28 + fall * 0.34;
      jawOpen = stagger * 0.75 + fall * 0.38;
      mouthGlow = (1 - fall) * 0.2;
      eyeMult = Math.max(0.04, 1 - fall * 0.96);
      wingDroop = fall;
      wingFlapAmp *= Math.max(0.02, 1 - fall);
      tailWhipAmp = Math.max(0.05, 1 - fall * 0.95);
      auraBoost = -1.0 * fall;
    } else if (name === "victory") {
      const jump = Math.sin(clamp(u / 0.34, 0, 1) * Math.PI);
      const proud = smoothstep(0.26, 0.44, u);
      const roarPulse = Math.sin(clamp((u - 0.34) / 0.42, 0, 1) * Math.PI);

      offY = jump * 0.68 + proud * 0.14;
      bodyPitchAdd += -proud * 0.26 - roarPulse * 0.14;
      neckPitchAdd += -proud * 0.22 - roarPulse * 0.22;
      jawOpen = 0.08 + roarPulse * 0.88 + proud * 0.15;
      mouthGlow = 0.25 + roarPulse * 1.4 + proud * 0.4;
      wingSpreadAdd = proud * 0.72 + jump * 0.35;
      wingFlapSpeed = p.flapSpeed * 1.45;
      wingFlapAmp = p.flapAmp * 1.35;
      auraBoost = proud * 0.75;
      eyeMult = 1.0 + proud * 0.45;
      tailWhipAmp = 1.65;
    } else if (name === "train_power") {
      // 力強い連撃特訓＋フィニッシュ咆哮
      const rep1 = Math.sin(clamp(u / 0.42, 0, 1) * Math.PI);
      const rep2 = Math.sin(clamp((u - 0.42) / 0.48, 0, 1) * Math.PI);
      offZ = (rep1 + rep2 * 1.15) * 0.65;
      offY = rep2 * 0.22;
      rotY = rep1 * 0.34 - rep2 * 0.34;
      frontPawSlash = rep1 * 1.35 - rep2 * 1.45;
      bodyPitchAdd += (rep1 + rep2) * 0.18;
      jawOpen = 0.15 + Math.max(rep1, rep2) * 0.72;
      mouthGlow = 0.3 + rep2 * 0.9;
      wingSpreadAdd = Math.max(rep1, rep2) * 0.55;
      auraBoost = 0.45;
    } else if (name === "train_speed") {
      // 高速羽ばたき＆左右敏捷ステップ
      const env = Math.sin(u * Math.PI);
      offX = Math.sin(u * Math.PI * 4) * 0.85 * env;
      offY = env * 0.58 + Math.abs(Math.sin(u * Math.PI * 4)) * 0.18;
      rotZ = -Math.cos(u * Math.PI * 4) * 0.22 * env;
      wingFlapSpeed = p.flapSpeed * 3.4;
      wingFlapAmp = p.flapAmp * 1.8;
      wingSpreadAdd = 0.42 * env;
      tailWhipSpeed = 7.5;
      tailWhipAmp = 1.8;
      auraBoost = 0.35 * env;
    } else if (name === "train_breath") {
      // 連続ブレス集中特訓
      const pulse = Math.sin(u * Math.PI * 3);
      const env = Math.sin(u * Math.PI);
      const charge = Math.max(0, -pulse) * env;
      const shoot = Math.max(0, pulse) * env;
      neckPitchAdd = -charge * 0.35 + shoot * 0.2;
      neckConverge = shoot * 0.85;
      jawOpen = 0.1 + shoot * 0.9;
      mouthGlow = 0.35 + charge * 1.6 + shoot * 2.4;
      wingSpreadAdd = shoot * 0.48;
      auraBoost = 0.55 * env;
    } else if (name === "train_guard") {
      // 堅牢ガード特訓（構え→耐え→弾き返し）
      const hold = smoothstep(0.05, 0.25, u) * (1 - smoothstep(0.70, 0.84, u));
      const burst = Math.sin(clamp((u - 0.72) / 0.28, 0, 1) * Math.PI);
      offY = -hold * 0.26 + burst * 0.16;
      legCrouch = hold * 0.7;
      wingGuardFold = hold;
      wingSpreadAdd = burst * 0.7;
      jawOpen = burst * 0.65;
      auraBoost = hold * 0.5 + burst * 0.65;
    } else if (name === "rest") {
      // 穏やかな休息（伏せてゆっくり呼吸）
      const env = smoothstep(0.0, 0.24, u) * (1 - smoothstep(0.78, 1.0, u));
      offY = -env * Math.min(0.45, p.baseY * 0.38);
      bodyPitchAdd += env * 0.16;
      neckPitchAdd += env * 0.24;
      jawOpen = 0.02;
      mouthGlow = 0.05;
      eyeMult = 1 - env * 0.55;
      wingDroop = env * 0.65;
      wingFlapAmp *= 1 - env * 0.75;
      legCrouch = env * 0.8;
      tailWhipAmp = 1 - env * 0.6;
      auraBoost = -0.2 * env;
    } else if (name === "happy") {
      // 喜びのジャンプ＆翼パタパタ＆尻尾ぶんぶん
      const hop1 = Math.sin(clamp(u / 0.45, 0, 1) * Math.PI);
      const hop2 = Math.sin(clamp((u - 0.45) / 0.45, 0, 1) * Math.PI);
      const hop = Math.max(hop1, hop2);
      offY = hop * 0.58;
      bodyRollAdd += Math.sin(u * Math.PI * 6) * 0.12;
      neckYawAdd += Math.sin(u * Math.PI * 6) * 0.22;
      jawOpen = 0.22 + hop * 0.42;
      wingFlapSpeed = p.flapSpeed * 3.0;
      wingFlapAmp = p.flapAmp * 1.55;
      wingSpreadAdd = hop * 0.38;
      tailWhipSpeed = 9.0;
      tailWhipAmp = 2.4;
      auraBoost = 0.4 * hop;
    }

    // --- 滑らかなオフセット補間（急激なワープ防止） ---
    const smoothK = 1 - Math.exp(-18 * safeDt);
    this._curOffset.x = lerp(this._curOffset.x, offX, smoothK);
    this._curOffset.y = lerp(this._curOffset.y, offY, smoothK);
    this._curOffset.z = lerp(this._curOffset.z, offZ, smoothK);
    this._curRotOffset.x = lerp(this._curRotOffset.x, rotX, smoothK);
    this._curRotOffset.y = lerp(this._curRotOffset.y, rotY, smoothK);
    this._curRotOffset.z = lerp(this._curRotOffset.z, rotZ, smoothK);
    this._curJawFactor = lerp(this._curJawFactor, jawOpen, smoothK);
    this._curMouthGlow = lerp(this._curMouthGlow, mouthGlow, smoothK);

    // ルート位置（ホーム＋ワールド変換された踏み込みオフセット）
    this._tmpWorldOffset.copy(this._curOffset).applyAxisAngle(this._tmpAxisY, this.homeRotY);
    this.root.position.set(
      this.homePos.x + this._tmpWorldOffset.x,
      this.homePos.y,
      this.homePos.z + this._tmpWorldOffset.z
    );
    this.root.rotation.y = this.homeRotY + this._curRotOffset.y;

    // 本体グループの高さ・ロール（足底接地オフセット _groundLiftY を加算）
    this.bodyGroup.position.y = this._groundLiftY + this._curOffset.y;
    this.bodyGroup.rotation.set(this._curRotOffset.x, 0, this._curRotOffset.z);

    // 胴体ピボットの呼吸＆うねり
    this.torsoPivot.position.y = p.baseY + bodyBobY - legCrouch * 0.22;
    this.torsoPivot.rotation.x = p.torsoPitch + bodyPitchAdd;
    this.torsoPivot.rotation.z = bodyRollAdd;
    this.chestGroup.scale.set(breathScale, breathScale, 1.0);

    // 蛇胴（東洋神龍・大蛇竜）の胴体S字波動
    if (p.serpentWave > 0) {
      for (let i = 0; i < this.torsoSegments.length; i++) {
        const seg = this.torsoSegments[i];
        const phase = seedT * 3.1 - seg.t * 3.6;
        seg.group.position.x = Math.sin(phase) * p.serpentWave * (1 - Math.abs(seg.t - 0.5) * 0.6);
        seg.group.position.y = seg.baseY + Math.cos(phase * 0.8) * p.serpentWave * 0.35;
      }
    }

    // --- 首＆頭＆顎の更新（多頭は独立してうねる！） ---
    for (let c = 0; c < this.neckChains.length; c++) {
      const chain = this.neckChains[c];
      const ph = seedT * (2.3 + (c % 3) * 0.32) + chain.phaseOffset;

      // 多頭収束（ブレス・噛みつき・必殺技で全頭が前方に集中）
      chain.rootPivot.rotation.y = lerp(chain.baseYaw, chain.baseYaw * 0.22, neckConverge);

      const nLen = chain.joints.length;
      for (let j = 0; j < nLen; j++) {
        const jt = chain.joints[j];
        const wave = Math.sin(ph - j * 0.55);
        const sideWave = Math.cos(ph * 0.85 - j * 0.62);
        const mult = 0.055 + (j / nLen) * 0.04;

        jt.pivot.rotation.x = jt.restPitch + wave * mult + neckPitchAdd / nLen;
        jt.pivot.rotation.y = sideWave * (mult * (this.spec.headCount > 1 ? 1.55 : 0.9)) + neckYawAdd / nLen;
        jt.pivot.rotation.z = sideWave * mult * 0.35;
      }

      // 頭部の微振動（咆哮・チャージ・被弾）
      const shakeX = headShake > 0 ? Math.sin(tAbs * 52 + c * 2.1) * headShake : 0;
      const shakeY = headShake > 0 ? Math.cos(tAbs * 47 + c * 1.7) * headShake : 0;
      chain.headPivot.rotation.x = chain.restPitch + shakeX - neckPitchAdd * 0.35;
      chain.headPivot.rotation.y = shakeY;

      // 上顎・下顎の開閉（多頭では非メイン頭も少しずつ独立して開閉）
      const localJaw = clamp(
        this._curJawFactor + (chain.isCenter ? 0 : Math.sin(ph * 1.3) * 0.1),
        0,
        1.1
      );
      chain.upperJaw.rotation.x = -localJaw * 0.26;
      chain.lowerJaw.rotation.x = localJaw * 0.62;

      // 口腔発光コアの脈動
      const glowScale = 0.75 + this._curMouthGlow * 0.38;
      chain.mouthGlowMesh.scale.setScalar(clamp(glowScale, 0.4, 2.2));

      // 東洋龍の髭のゆらぎ
      for (const w of chain.whiskers) {
        for (let k = 0; k < w.segs.length; k++) {
          w.segs[k].rotation.y = Math.sin(seedT * 4.2 - k * 0.8 + w.side) * 0.18;
          w.segs[k].rotation.z = Math.cos(seedT * 3.5 - k * 0.7) * 0.12;
        }
      }
    }

    // --- 翼の羽ばたき＆展開＆防御 ---
    const flapPhase = seedT * wingFlapSpeed;
    for (const w of this.wings) {
      const s = w.side;
      const flap = Math.sin(flapPhase) * wingFlapAmp;
      const lagFlap = Math.sin(flapPhase - 0.55) * wingFlapAmp * 0.75;
      const tipFlap = Math.sin(flapPhase - 1.05) * wingFlapAmp * 0.65;

      // 通常羽ばたき角度
      let shZ = w.restShoulderZ + s * (flap + wingSpreadAdd * 0.45 - wingDroop * 0.95);
      let shY = w.restShoulderY - s * (wingSpreadAdd * 0.28 + wingDroop * 0.25);
      let shX = 0.14 + wingDroop * 0.35;
      let elY = w.restElbowY - s * (wingSpreadAdd * 0.18);
      let elZ = w.restElbowZ + s * (lagFlap - wingDroop * 0.45);
      let wrZ = w.restWristZ + s * tipFlap;

      // ガード時は翼を体の前に大きく抱え込む
      if (wingGuardFold > 0.001) {
        shY = lerp(shY, s * 0.92, wingGuardFold);
        shZ = lerp(shZ, s * 0.12, wingGuardFold);
        shX = lerp(shX, 0.35, wingGuardFold);
        elY = lerp(elY, s * 0.78, wingGuardFold);
        elZ = lerp(elZ, -s * 0.15, wingGuardFold);
      }

      w.shoulder.rotation.set(shX, shY, shZ);
      w.elbow.rotation.set(0, elY, elZ);
      w.wrist.rotation.set(0, 0, wrZ);
    }

    // --- 四肢・二足脚の更新 ---
    for (const leg of this.frontLegs) {
      const slashSide = leg.side === 1 ? frontPawSlash : -frontPawSlash * 0.45;
      const breathe = Math.sin(seedT * 2.2 + leg.side) * 0.04;
      leg.hip.rotation.x = leg.restHipX - legCrouch * 0.35 - slashSide * 0.9 + breathe;
      leg.knee.rotation.x = leg.restKneeX + legCrouch * 0.55 + Math.max(0, slashSide) * 0.45;
      leg.foot.rotation.x = leg.restFootX - legCrouch * 0.2;
    }

    for (const leg of this.hindLegs) {
      const breathe = Math.sin(seedT * 2.2 - leg.side) * 0.03;
      leg.hip.rotation.x = leg.restHipX - legCrouch * 0.42 + breathe;
      leg.knee.rotation.x = leg.restKneeX + legCrouch * 0.78;
      leg.foot.rotation.x = leg.restFootX - legCrouch * 0.35;
    }

    // --- 6〜8関節の波打つ尻尾 ---
    const tailLen = this.tailJoints.length;
    for (let i = 0; i < tailLen; i++) {
      const tj = this.tailJoints[i];
      const factor = 0.08 + (i / tailLen) * 0.16;
      const waveY = Math.sin(seedT * tailWhipSpeed - i * 0.62) * factor * tailWhipAmp;
      const waveX = Math.cos(seedT * (tailWhipSpeed * 0.72) - i * 0.55) * (factor * 0.42) * tailWhipAmp;

      tj.pivot.rotation.y = waveY + tailSweepYaw * (0.28 + (i / tailLen) * 0.35);
      tj.pivot.rotation.x = tj.restPitch + waveX;
    }

    // 炎尾先の揺らぎ
    for (let i = 0; i < this.tailFlameMeshes.length; i++) {
      const fm = this.tailFlameMeshes[i];
      const flicker = 0.88 + Math.sin(tAbs * 19 + i * 2.1) * 0.18;
      fm.scale.set(flicker, flicker, 0.9 + Math.cos(tAbs * 15 + i) * 0.2);
    }

    // --- オーラリング＆発光・被弾フラッシュ更新 ---
    this._auraIntensity = lerp(this._auraIntensity, this._targetAuraIntensity, 1 - Math.exp(-8 * safeDt));
    const effAura = clamp(this._auraIntensity + auraBoost, 0, 1.5);
    const auraVisFactor = name === "ko" ? clamp(1 - u * 1.4, 0, 1) : 1;

    const auraSpeed = 0.45 + effAura * 1.85;
    this.auraInnerMesh.rotation.z += safeDt * auraSpeed;
    this.auraOuterMesh.rotation.z -= safeDt * auraSpeed * 0.72;
    const auraPulse = 1.0 + Math.sin(seedT * (3.2 + effAura * 4)) * (0.04 + effAura * 0.06);
    this.auraGroup.scale.setScalar((0.92 + effAura * 0.28) * auraPulse);
    this.mats.auraInner.opacity = clamp(0.18 + effAura * 0.62, 0, 0.95) * auraVisFactor;
    this.mats.auraOuter.opacity = clamp(0.10 + effAura * 0.45, 0, 0.82) * auraVisFactor;
    this.auraTorusMat.opacity = clamp(0.12 + effAura * 0.72, 0, 0.95) * auraVisFactor;
    this.auraTorus.position.y = 0.05 + Math.sin(seedT * 4.0) * 0.04 * (0.4 + effAura);

    // 瞳＆口内発光
    this.mats.eye.emissiveIntensity = (1.5 + effAura * 1.4) * eyeMult;
    this.mats.mouthGlow.emissiveIntensity = Math.max(0.05, this._curMouthGlow * (1 + effAura * 0.4));

    // 被弾フラッシュ減衰＆マテリアル反映（鱗の立体感を残す上品なフラッシュ）
    if (this._flashIntensity > 0.001) {
      this._flashIntensity = Math.max(0, this._flashIntensity - safeDt * 5.8);
    }
    const f = this._flashIntensity;
    for (const item of this._flashTargets) {
      if (f > 0.001) {
        item.mat.emissive.copy(item.baseEmissive).lerp(this._flashColor, clamp(f * 0.52, 0, 0.52));
        item.mat.emissiveIntensity = item.baseIntensity + effAura * 0.22 + f * 0.62;
      } else {
        item.mat.emissive.copy(item.baseEmissive);
        item.mat.emissiveIntensity = item.baseIntensity + effAura * 0.24;
      }
    }
  }

  _computeLungeLocalVector() {
    const fallbackDist = 2.6 * this.spec.scale;
    const targetW = this._action.targetWorldPos;
    if (!targetW) {
      return this._tmpLungeVec.set(0, 0, fallbackDist);
    }

    // 親グループがある場合は親ローカルへ、なければワールド直計算
    this._tmpTargetVec.copy(targetW);
    if (this.root.parent) {
      this.root.parent.updateMatrixWorld(true);
      this.root.parent.worldToLocal(this._tmpTargetVec);
    }

    const diff = this._tmpLungeVec.copy(this._tmpTargetVec).sub(this.homePos);
    diff.y = 0;
    const dist = diff.length();
    if (dist < 0.2) {
      return this._tmpLungeVec.set(0, 0, fallbackDist);
    }

    // 相手の手前でビシッと止まる適正間合い
    const stopDist = 2.05 * this.spec.scale;
    const travel = clamp(dist - stopDist, 0.8, 6.2);
    diff.normalize().multiplyScalar(travel);

    // ドラゴンのホーム向き基準のローカル空間へ逆回転
    diff.applyAxisAngle(this._tmpAxisY, -this.homeRotY);
    return diff;
  }

  // ==========================================================================
  // リソース解放（共有テクスチャは維持し、インスタンス固有のジオメトリ・マテリアルを破棄）
  // ==========================================================================
  dispose() {
    if (this.root.parent) {
      this.root.parent.remove(this.root);
    }
    for (const geo of this._ownedGeometries) {
      if (geo && typeof geo.dispose === "function") {
        geo.dispose();
      }
    }
    for (const mat of this._ownedMaterials) {
      if (mat && typeof mat.dispose === "function") {
        mat.dispose();
      }
    }
    this._ownedGeometries.length = 0;
    this._ownedMaterials.length = 0;
    this.neckChains.length = 0;
    this.wings.length = 0;
    this.frontLegs.length = 0;
    this.hindLegs.length = 0;
    this.tailJoints.length = 0;
    this.torsoSegments.length = 0;
    this.tailFlameMeshes.length = 0;
  }
}
