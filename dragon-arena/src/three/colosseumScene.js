import * as THREE from "three";

const MAX_DT = 0.05;
const TWO_PI = Math.PI * 2;

const SLOT_TRANSFORMS = {
  p1: { x: -4.2, y: 0, z: 0, rotationY: Math.PI / 2 },
  p2: { x: 4.2, y: 0, z: 0, rotationY: -Math.PI / 2 },
  center: { x: 0, y: 0, z: 0, rotationY: 0.35 },
};

const MODE_PRESETS = {
  title: {
    camPos: new THREE.Vector3(0, 5.8, 15.2),
    camTarget: new THREE.Vector3(0, 2.3, 0),
    fov: 44,
    fogColor: new THREE.Color(0x090e20),
    fogDensity: 0.0112,
    exposure: 1.14,
    keyColor: new THREE.Color(0xdbeafe),
    keyIntensity: 2.35,
    hemiSky: new THREE.Color(0x6d8cff),
    hemiGround: new THREE.Color(0x3b2418),
    hemiIntensity: 0.88,
    rimColor: new THREE.Color(0x67e8f9),
    rimIntensity: 1.75,
    torchScale: 1.05,
    runeColor: new THREE.Color(0x4fc3ff),
    runeOpacity: 0.42,
    skyTop: new THREE.Color(0x040817),
    skyMid: new THREE.Color(0x111d3f),
    skyHorizon: new THREE.Color(0x281e42),
    auroraOpacity: 0.42,
  },
  training: {
    camPos: new THREE.Vector3(3.5, 4.15, 12.6),
    camTarget: new THREE.Vector3(0, 2.45, 0),
    fov: 42,
    fogColor: new THREE.Color(0x101830),
    fogDensity: 0.0095,
    exposure: 1.2,
    keyColor: new THREE.Color(0xfff1dc),
    keyIntensity: 2.6,
    hemiSky: new THREE.Color(0x8bb4ff),
    hemiGround: new THREE.Color(0x4a3322),
    hemiIntensity: 1.0,
    rimColor: new THREE.Color(0xffca6b),
    rimIntensity: 1.6,
    torchScale: 0.9,
    runeColor: new THREE.Color(0x6ce8a0),
    runeOpacity: 0.36,
    skyTop: new THREE.Color(0x09132b),
    skyMid: new THREE.Color(0x1b2f58),
    skyHorizon: new THREE.Color(0x40314b),
    auroraOpacity: 0.34,
  },
  battle: {
    camPos: new THREE.Vector3(0, 4.45, 14.8),
    camTarget: new THREE.Vector3(0, 2.2, 0),
    fov: 42,
    fogColor: new THREE.Color(0x0a0d1c),
    fogDensity: 0.0118,
    exposure: 1.15,
    keyColor: new THREE.Color(0xe2eeff),
    keyIntensity: 2.55,
    hemiSky: new THREE.Color(0x6b86f2),
    hemiGround: new THREE.Color(0x442416),
    hemiIntensity: 0.85,
    rimColor: new THREE.Color(0xff9c4a),
    rimIntensity: 1.85,
    torchScale: 1.2,
    runeColor: new THREE.Color(0xff7b36),
    runeOpacity: 0.52,
    skyTop: new THREE.Color(0x050714),
    skyMid: new THREE.Color(0x151835),
    skyHorizon: new THREE.Color(0x3a1e2e),
    auroraOpacity: 0.38,
  },
  dex: {
    camPos: new THREE.Vector3(5.34, 6.09, 11.96),
    camTarget: new THREE.Vector3(0, 2.45, 0),
    fov: 40,
    fogColor: new THREE.Color(0x0c1328),
    fogDensity: 0.0088,
    exposure: 1.22,
    keyColor: new THREE.Color(0xf4f8ff),
    keyIntensity: 2.7,
    hemiSky: new THREE.Color(0x90b8ff),
    hemiGround: new THREE.Color(0x44352a),
    hemiIntensity: 1.05,
    rimColor: new THREE.Color(0x74dcff),
    rimIntensity: 1.9,
    torchScale: 0.85,
    runeColor: new THREE.Color(0x67e8f9),
    runeOpacity: 0.45,
    skyTop: new THREE.Color(0x060b1d),
    skyMid: new THREE.Color(0x13264d),
    skyHorizon: new THREE.Color(0x232d4c),
    auroraOpacity: 0.44,
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dampFactor(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
}

function toVec3(input, fallback) {
  if (!input) return fallback.clone();
  if (input.isVector3) return input.clone();
  return new THREE.Vector3(
    Number.isFinite(input.x) ? input.x : fallback.x,
    Number.isFinite(input.y) ? input.y : fallback.y,
    Number.isFinite(input.z) ? input.z : fallback.z
  );
}

/**
 * 疑似乱数生成器（毎回安定した美しい石畳・ひび割れ・星空を生成）
 */
function createSeededRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 闘技場フロア用の高精細プロシージャルテクスチャ（カラー・バンプ・ラフネス）を生成
 */
function createArenaFloorTextures(maxAnisotropy) {
  const size = 1024;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rng = createSeededRng(202701);

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d");

  // ベース砂岩・暗石カラー
  const baseGrad = cCtx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  baseGrad.addColorStop(0.0, "#4c4844");
  baseGrad.addColorStop(0.45, "#3e3a38");
  baseGrad.addColorStop(0.82, "#322e2d");
  baseGrad.addColorStop(1.0, "#242122");
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#8a8a8a";
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = "#d8d8d8";
  rCtx.fillRect(0, 0, size, size);

  // 同心円状の古代石畳ブロック
  const rings = [
    { r0: 70, r1: 125, count: 16 },
    { r0: 125, r1: 185, count: 24 },
    { r0: 185, r1: 250, count: 32 },
    { r0: 250, r1: 315, count: 40 },
    { r0: 315, r1: 382, count: 48 },
    { r0: 382, r1: 448, count: 56 },
    { r0: 448, r1: 506, count: 64 },
  ];

  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri];
    const angleStep = TWO_PI / ring.count;
    const phase = (ri % 2) * (angleStep * 0.5);

    for (let i = 0; i < ring.count; i++) {
      const a0 = phase + i * angleStep;
      const a1 = a0 + angleStep;
      const shade = 0.86 + rng() * 0.26;
      const warm = (rng() - 0.5) * 14;
      const rCol = clamp(Math.round(72 * shade + warm), 36, 118);
      const gCol = clamp(Math.round(67 * shade + warm * 0.5), 34, 112);
      const bCol = clamp(Math.round(64 * shade - warm * 0.3), 34, 110);

      const drawSector = (ctx, fill, stroke, lineW) => {
        ctx.beginPath();
        ctx.arc(cx, cy, ring.r1 - 1.5, a0 + 0.004, a1 - 0.004);
        ctx.arc(cx, cy, ring.r0 + 1.5, a1 - 0.004, a0 + 0.004, true);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lineW;
          ctx.stroke();
        }
      };

      drawSector(cCtx, `rgb(${rCol},${gCol},${bCol})`, "rgba(18,16,17,0.85)", 3.2);

      const bVal = clamp(Math.round(135 + (rng() - 0.5) * 34), 95, 185);
      drawSector(bCtx, `rgb(${bVal},${bVal},${bVal})`, "#242424", 4.2);

      const rVal = clamp(Math.round(205 + (rng() - 0.5) * 36), 160, 245);
      drawSector(rCtx, `rgb(${rVal},${rVal},${rVal})`, "#f2f2f2", 4.0);
    }
  }

  // 中央メダリオン石板
  cCtx.beginPath();
  cCtx.arc(cx, cy, 68, 0, TWO_PI);
  cCtx.fillStyle = "#48444a";
  cCtx.fill();
  cCtx.lineWidth = 4;
  cCtx.strokeStyle = "#19171a";
  cCtx.stroke();

  bCtx.beginPath();
  bCtx.arc(cx, cy, 68, 0, TWO_PI);
  bCtx.fillStyle = "#a2a2a2";
  bCtx.fill();
  bCtx.lineWidth = 5;
  bCtx.strokeStyle = "#202020";
  bCtx.stroke();

  // 石の細かい粒子ノイズ・砂埃
  for (let i = 0; i < 4200; i++) {
    const rad = Math.sqrt(rng()) * 505;
    const ang = rng() * TWO_PI;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    const sz = 1 + rng() * 3.2;
    const light = rng() > 0.5;
    cCtx.fillStyle = light ? "rgba(185,172,155,0.09)" : "rgba(14,12,14,0.14)";
    cCtx.fillRect(x, y, sz, sz);
    bCtx.fillStyle = light ? "rgba(210,210,210,0.12)" : "rgba(40,40,40,0.15)";
    bCtx.fillRect(x, y, sz, sz);
  }

  // 戦いの歴史を刻む分岐ひび割れ
  const drawCrack = (startX, startY, angle, length, depth) => {
    if (depth <= 0 || length < 10) return;
    let x = startX;
    let y = startY;
    let a = angle;
    const steps = Math.max(4, Math.floor(length / 9));
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    bCtx.beginPath();
    bCtx.moveTo(x, y);

    for (let s = 0; s < steps; s++) {
      a += (rng() - 0.5) * 0.52;
      x += Math.cos(a) * (length / steps);
      y += Math.sin(a) * (length / steps);
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);

      if (depth > 1 && s > 1 && rng() < 0.22) {
        drawCrack(x, y, a + (rng() > 0.5 ? 0.65 : -0.65), length * 0.45, depth - 1);
      }
    }
    cCtx.strokeStyle = `rgba(12, 10, 11, ${0.42 + depth * 0.16})`;
    cCtx.lineWidth = 0.8 + depth * 0.85;
    cCtx.stroke();

    bCtx.strokeStyle = "#101010";
    bCtx.lineWidth = 1.1 + depth * 1.05;
    bCtx.stroke();
  };

  for (let k = 0; k < 22; k++) {
    const ang = rng() * TWO_PI;
    const dist = 55 + rng() * 380;
    drawCrack(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, ang + (rng() - 0.5) * 1.6, 45 + rng() * 95, 2);
  }

  // ブロンズ＆黄金の闘技場紋章リング・バトルライン象嵌
  const inlaidCircles = [
    { r: 69, w: 6, col: "#b9934c" },
    { r: 125, w: 3.5, col: "#8d6f3b" },
    { r: 250, w: 5.5, col: "#c29b50" },
    { r: 382, w: 4, col: "#9a7840" },
    { r: 472, w: 8, col: "#caa255" },
    { r: 492, w: 3, col: "#7a5e32" },
  ];

  for (const ic of inlaidCircles) {
    cCtx.beginPath();
    cCtx.arc(cx, cy, ic.r, 0, TWO_PI);
    cCtx.strokeStyle = ic.col;
    cCtx.lineWidth = ic.w;
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.arc(cx, cy, ic.r, 0, TWO_PI);
    bCtx.strokeStyle = "#c8c8c8";
    bCtx.lineWidth = ic.w;
    bCtx.stroke();

    // 金属象嵌は光沢強め（ラフネス低め）
    rCtx.beginPath();
    rCtx.arc(cx, cy, ic.r, 0, TWO_PI);
    rCtx.strokeStyle = "#484848";
    rCtx.lineWidth = ic.w + 1;
    rCtx.stroke();
  }

  // 東西南北のバトルライン＋P1/P2立ち位置紋章（x = ±4.2 は半径 13.5 に対して約 31% → 約 158px）
  cCtx.save();
  cCtx.strokeStyle = "rgba(196, 155, 82, 0.72)";
  cCtx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    cCtx.beginPath();
    cCtx.moveTo(cx + Math.cos(a) * 74, cy + Math.sin(a) * 74);
    cCtx.lineTo(cx + Math.cos(a) * 468, cy + Math.sin(a) * 468);
    cCtx.stroke();
  }
  cCtx.restore();

  // P1(-4.2,0) と P2(+4.2,0) の足元リング装飾
  const slotPixelOffset = (4.2 / 13.5) * 512;
  for (const sign of [-1, 1]) {
    const sx = cx + sign * slotPixelOffset;
    const sy = cy;
    cCtx.beginPath();
    cCtx.arc(sx, sy, 48, 0, TWO_PI);
    cCtx.strokeStyle = sign < 0 ? "rgba(86, 178, 255, 0.55)" : "rgba(255, 118, 72, 0.55)";
    cCtx.lineWidth = 5;
    cCtx.stroke();

    cCtx.beginPath();
    cCtx.arc(sx, sy, 38, 0, TWO_PI);
    cCtx.strokeStyle = "rgba(218, 178, 96, 0.7)";
    cCtx.lineWidth = 2.5;
    cCtx.stroke();

    rCtx.beginPath();
    rCtx.arc(sx, sy, 48, 0, TWO_PI);
    rCtx.strokeStyle = "#555555";
    rCtx.lineWidth = 6;
    rCtx.stroke();
  }

  // 中央8芒星エンブレム
  cCtx.save();
  cCtx.translate(cx, cy);
  cCtx.beginPath();
  for (let i = 0; i < 16; i++) {
    const ang = (i * Math.PI) / 8;
    const rad = i % 2 === 0 ? 58 : 24;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) cCtx.moveTo(px, py);
    else cCtx.lineTo(px, py);
  }
  cCtx.closePath();
  cCtx.fillStyle = "rgba(182, 142, 70, 0.36)";
  cCtx.fill();
  cCtx.strokeStyle = "#d8b468";
  cCtx.lineWidth = 3;
  cCtx.stroke();
  cCtx.restore();

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * 闘技場フロア上の発光魔法陣テクスチャ（内環・外環の独立2種）を生成
 */
function createMagicCircleTexture(variant = "outer") {
  const size = 1024;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = 12;

  if (variant === "outer") {
    // 二重外周リング＋幾何学ルーン記号
    const drawCircle = (r, w, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    };

    drawCircle(478, 5, 0.95);
    drawCircle(460, 2.5, 0.7);
    drawCircle(418, 3.5, 0.85);
    drawCircle(340, 2.5, 0.55);

    // 32個の古代幾何学ルーン・グリフ
    const runeCount = 32;
    ctx.lineWidth = 3.2;
    for (let i = 0; i < runeCount; i++) {
      const a = (i / runeCount) * TWO_PI;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 439, cy + Math.sin(a) * 439);
      ctx.rotate(a + Math.PI / 2);
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      const pattern = i % 4;
      if (pattern === 0) {
        ctx.moveTo(0, -13);
        ctx.lineTo(0, 13);
        ctx.moveTo(-8, -4);
        ctx.lineTo(0, -13);
        ctx.lineTo(8, -4);
        ctx.moveTo(-7, 6);
        ctx.lineTo(7, 6);
      } else if (pattern === 1) {
        ctx.moveTo(-8, -11);
        ctx.lineTo(8, 11);
        ctx.moveTo(8, -11);
        ctx.lineTo(-8, 11);
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
      } else if (pattern === 2) {
        ctx.moveTo(0, -12);
        ctx.lineTo(9, 0);
        ctx.lineTo(0, 12);
        ctx.lineTo(-9, 0);
        ctx.closePath();
      } else {
        ctx.moveTo(-7, -12);
        ctx.lineTo(-7, 12);
        ctx.moveTo(-7, -4);
        ctx.lineTo(7, -11);
        ctx.moveTo(-7, 4);
        ctx.lineTo(7, 11);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 8方向の星頂点ダイヤモンド
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 380, cy + Math.sin(a) * 380);
      ctx.rotate(a);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-22, 0);
      ctx.lineTo(0, -10);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // 内環：二重六芒星・八角幾何学
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 265, 0, TWO_PI);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(cx, cy, 245, 0, TWO_PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 132, 0, TWO_PI);
    ctx.stroke();

    // 2つの正方形を重ねた八芒星
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = s * (Math.PI / 4) + i * (Math.PI / 2);
        const px = cx + Math.cos(a) * 245;
        const py = cy + Math.sin(a) * 245;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // 中心コアリング
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(cx, cy, 70, 0, TWO_PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 古代石壁・石柱・観客席用のタイル石材テクスチャ（カラー＋バンプ）
 */
function createAncientStoneTextures(maxAnisotropy) {
  const size = 512;
  const rng = createSeededRng(7741);

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  cCtx.fillStyle = "#4b4540";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const cols = 4;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 0.84 + rng() * 0.3;
      const tint = (rng() - 0.5) * 12;
      const rr = clamp(Math.round(92 * shade + tint), 48, 142);
      const gg = clamp(Math.round(84 * shade + tint * 0.6), 44, 134);
      const bb = clamp(Math.round(76 * shade - tint * 0.2), 40, 124);

      cCtx.fillStyle = `rgb(${rr},${gg},${bb})`;
      cCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      cCtx.strokeStyle = "rgba(18,16,15,0.85)";
      cCtx.lineWidth = 3;
      cCtx.strokeRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);

      const bv = clamp(Math.round(138 + (rng() - 0.5) * 34), 92, 185);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      bCtx.strokeStyle = "#202020";
      bCtx.lineWidth = 4;
      bCtx.strokeRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);
    }
  }

  // 風化の縦筋＆細かい粒子
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1 + rng() * 2.5;
    const h = 1 + rng() * 6;
    cCtx.fillStyle = rng() > 0.45 ? "rgba(20,17,15,0.12)" : "rgba(210,198,180,0.08)";
    cCtx.fillRect(x, y, w, h);
    bCtx.fillStyle = rng() > 0.5 ? "rgba(220,220,220,0.1)" : "rgba(30,30,30,0.14)";
    bCtx.fillRect(x, y, w, h);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

/**
 * 放射状ソフトグロー・パーティクルテクスチャ
 */
function createGlowSpriteTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.24, "rgba(255, 232, 180, 0.85)");
  grad.addColorStop(0.55, "rgba(255, 145, 55, 0.32)");
  grad.addColorStop(1.0, "rgba(255, 80, 0, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 巨大な満月用テクスチャ
 */
function createMoonTexture() {
  const size = 256;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rng = createSeededRng(9901);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, TWO_PI);
  ctx.clip();

  const grad = ctx.createRadialGradient(cx - 26, cy - 26, 12, cx, cy, 118);
  grad.addColorStop(0.0, "#ffffff");
  grad.addColorStop(0.52, "#e8f2ff");
  grad.addColorStop(0.84, "#b6d2f8");
  grad.addColorStop(1.0, "#7ea3d8");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 月の海・クレーター模様
  for (let i = 0; i < 28; i++) {
    const rad = 6 + rng() * 24;
    const x = cx + (rng() - 0.5) * 185;
    const y = cy + (rng() - 0.5) * 185;
    const cGrad = ctx.createRadialGradient(x, y, rad * 0.1, x, y, rad);
    cGrad.addColorStop(0.0, "rgba(110, 138, 178, 0.24)");
    cGrad.addColorStop(0.72, "rgba(128, 156, 194, 0.14)");
    cGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ColosseumScene {
  constructor(canvas, options = {}) {
    this.canvas = canvas || document.createElement("canvas");
    this.lowPowerMode = Boolean(options.lowPowerMode);
    this.reduceMotion = Boolean(options.reduceMotion);
    this.isDisposed = false;

    this._ownedTextures = [];
    this._ownedGeometries = [];
    this._ownedMaterials = [];

    // レンダラー初期化（Three.js r169互換）
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() || 4);

    // シーン＆フォグ
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a18);
    this.fog = new THREE.FogExp2(0x0a0e20, 0.0112);
    this.scene.fog = this.fog;

    // カメラ
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 280);
    this.camera.position.set(0, 5.8, 15.2);
    this.camera.lookAt(0, 2.3, 0);

    // ルートグループ
    this.colosseumRoot = new THREE.Group();
    this.colosseumRoot.name = "ColosseumEnvironment";
    this.scene.add(this.colosseumRoot);

    this.stageRoot = new THREE.Group();
    this.stageRoot.name = "StageRoot";
    this.scene.add(this.stageRoot);

    // モード＆カメラ状態
    this.mode = "title";
    this.activeCue = null;
    this.cueElapsed = 0;
    this.cueFocusPos = null;
    this.cueTargetPos = null;
    this.titleOrbitAngle = 0;

    this.camPos = this.camera.position.clone();
    this.camTarget = new THREE.Vector3(0, 2.3, 0);
    this.camFov = 44;

    this.goalPos = this.camPos.clone();
    this.goalTarget = this.camTarget.clone();
    this.goalFov = 44;

    // 観察室360度手動オービット状態
    this.orbitAzimuth = 0.42;
    this.orbitPolar = 1.3;
    this.orbitDistance = 18.4;
    this.targetOrbitAzimuth = 0.42;
    this.targetOrbitPolar = 1.3;
    this.targetOrbitDistance = 18.4;
    this.orbitIdleTimer = 0;

    // 時間＆ゲームフィール（game-feel スキル準拠）
    this._lastPerfNow = performance.now();
    this.elapsedReal = 0;
    this.elapsedSim = 0;
    this.trauma = 0;
    this.traumaDecay = 1.45;
    this.shakeClock = 0;
    this.hitStopRemaining = 0;
    this.timeScale = 1.0;
    this.targetTimeScale = 1.0;
    this.slowMoRemaining = 0;

    // 作業用一時ベクトル（GC防止）
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpForward = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();

    // 動的参照コレクション
    this.torches = [];
    this.emberData = null;
    this.starPoints = null;
    this.skyUniforms = null;
    this.auroraUniforms = null;
    this.runeOuterMesh = null;
    this.runeInnerMesh = null;
    this.moodBoost = {
      darkness: 0, // 必殺技・KO時の周囲減光 (0..1)
      runeBoost: 0, // 魔法陣の発光ブースト
    };

    // 空間構築
    this._buildLighting();
    this._buildSkyAndAurora();
    this._buildArenaFloor();
    this._buildColosseumArchitecture();
    this._buildTorches();

    // 初期品質・モード・サイズ適用
    this.setQuality({
      lowPowerMode: this.lowPowerMode,
      reduceMotion: this.reduceMotion,
    });
    this.setMode("title");
    this.resize();

    // リサイズ・タブ復帰監視
    this._onWindowResize = () => this.resize();
    this._onVisibilityChange = () => {
      if (!document.hidden) {
        this._lastPerfNow = performance.now();
      }
    };
    window.addEventListener("resize", this._onWindowResize);
    document.addEventListener("visibilitychange", this._onVisibilityChange);

    this._resizeObserver = null;
    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.canvas.parentElement);
    }
  }

  _trackGeo(geo) {
    this._ownedGeometries.push(geo);
    return geo;
  }

  _trackMat(mat) {
    this._ownedMaterials.push(mat);
    return mat;
  }

  _trackTex(tex) {
    this._ownedTextures.push(tex);
    return tex;
  }

  /**
   * 3点照明（キー＋半球＋リム）セットアップ
   */
  _buildLighting() {
    // 1. 環境半球ライト（空の青＋石畳と松明の暖かな跳ね返り）
    this.hemiLight = new THREE.HemisphereLight(0x6d8cff, 0x3b2418, 0.88);
    this.hemiLight.position.set(0, 35, 0);
    this.scene.add(this.hemiLight);

    // 2. メインキーライト（月光＆天頂からの方向光＋PCFソフトシャドウ）
    this.keyLight = new THREE.DirectionalLight(0xdbeafe, 2.45);
    this.keyLight.position.set(-13, 25, 15);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 68;
    const d = 17.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.032;
    this.keyLight.shadow.radius = 2.6;
    this.keyLight.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // 3. リムライト（背面からのエッジハイライトでドラゴンの輪郭と翼を際立たせる）
    this.rimLight = new THREE.DirectionalLight(0x67e8f9, 1.75);
    this.rimLight.position.set(11, 13.5, -21);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);
  }

  /**
   * 夜空ドーム＋星々＋巨大な満月＋オーロラリング
   */
  _buildSkyAndAurora() {
    // 1. カスタムシェーダー夜空ドーム
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x040817) },
      uMidColor: { value: new THREE.Color(0x111d3f) },
      uHorizonColor: { value: new THREE.Color(0x281e42) },
      uTime: { value: 0 },
    };
    const skyMat = this._trackMat(
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform float uTime;
          varying vec3 vWorldDir;
          void main() {
            float h = clamp(vWorldDir.y, 0.0, 1.0);
            vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
            col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));
            // 地平線付近のほのかな星雲帯
            float band = exp(-pow((h - 0.22) * 5.2, 2.0));
            float shimmer = 0.5 + 0.5 * sin(vWorldDir.x * 4.5 + vWorldDir.z * 3.2 + uTime * 0.12);
            col += vec3(0.06, 0.09, 0.18) * band * shimmer;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    const skyDome = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(140, 32, 24)), skyMat);
    this.colosseumRoot.add(skyDome);

    // 2. 星フィールド
    const rng = createSeededRng(4049);
    const starCount = 920;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xc7e2ff),
      new THREE.Color(0xffe8b5),
      new THREE.Color(0xd2c4ff),
    ];

    for (let i = 0; i < starCount; i++) {
      const theta = rng() * TWO_PI;
      const phi = Math.acos(0.08 + rng() * 0.92); // 上半球中心
      const radius = 96 + rng() * 32;
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi) + 4;
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      const c = palette[Math.floor(rng() * palette.length)];
      const bright = 0.55 + rng() * 0.45;
      starColors[i * 3] = c.r * bright;
      starColors[i * 3 + 1] = c.g * bright;
      starColors[i * 3 + 2] = c.b * bright;
    }

    const starGeo = this._trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
    this.glowTex = this._trackTex(createGlowSpriteTexture());

    this.starMat = this._trackMat(
      new THREE.PointsMaterial({
        size: 1.45,
        map: this.glowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.colosseumRoot.add(this.starPoints);

    // 3. 巨大な満月＋二重の月光ハロー
    const moonGroup = new THREE.Group();
    moonGroup.position.set(-34, 42, -92);
    this.colosseumRoot.add(moonGroup);

    const moonTex = this._trackTex(createMoonTexture());
    const moonMat = this._trackMat(
      new THREE.SpriteMaterial({
        map: moonTex,
        color: 0xf4f9ff,
        transparent: true,
        depthWrite: false,
        fog: false,
      })
    );
    const moonSprite = new THREE.Sprite(moonMat);
    moonSprite.scale.set(22, 22, 1);
    moonGroup.add(moonSprite);

    const moonHaloMat = this._trackMat(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0x6ea8ff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    const moonHalo = new THREE.Sprite(moonHaloMat);
    moonHalo.scale.set(56, 56, 1);
    moonGroup.add(moonHalo);

    // 4. 上空を舞うオーロラリング（カスタムGLSLシェーダー）
    this.auroraUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.42 },
      uColorA: { value: new THREE.Color(0x2cf2d6) },
      uColorB: { value: new THREE.Color(0x7c5cff) },
    };
    const auroraGeo = this._trackGeo(new THREE.CylinderGeometry(54, 62, 22, 96, 12, true));
    const auroraMat = this._trackMat(
      new THREE.ShaderMaterial({
        uniforms: this.auroraUniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
        vertexShader: `
          uniform float uTime;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            vUv = uv;
            vec3 p = position;
            float angle = atan(p.z, p.x);
            float wave = sin(angle * 4.0 + uTime * 0.45) * 2.8 + cos(angle * 7.0 - uTime * 0.3) * 1.6;
            p.x += normalize(p.xz).x * wave * uv.y;
            p.z += normalize(p.xz).y * wave * uv.y;
            p.y += sin(angle * 3.0 + uTime * 0.35) * 2.4;
            vWave = wave;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            float verticalMask = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
            float curtain = 0.5 + 0.5 * sin(vUv.x * 56.0 + uTime * 0.7 + sin(vUv.x * 19.0 - uTime * 0.4) * 2.0);
            curtain = pow(curtain, 1.65);
            float sweep = 0.45 + 0.55 * sin(vUv.x * 12.566 + uTime * 0.25);
            vec3 col = mix(uColorA, uColorB, clamp(vUv.y * 1.25 + 0.2 * sin(vUv.x * 18.0 + uTime * 0.3), 0.0, 1.0));
            float alpha = verticalMask * (0.3 + 0.7 * curtain) * sweep * uOpacity;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      })
    );
    const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
    auroraMesh.position.set(0, 34, 0);
    auroraMesh.frustumCulled = false; // 頂点変位するためカリング無効化
    this.colosseumRoot.add(auroraMesh);
  }

  /**
   * 円形闘技場フロア（石畳・ひび割れ・紋章リング・二重魔法陣）
   */
  _buildArenaFloor() {
    const floorTex = createArenaFloorTextures(this.maxAnisotropy);
    this._trackTex(floorTex.colorMap);
    this._trackTex(floorTex.bumpMap);
    this._trackTex(floorTex.roughnessMap);

    // メイン闘技場フロア円盤（半径 13.5）
    const floorGeo = this._trackGeo(new THREE.CylinderGeometry(13.55, 13.85, 0.8, 72));
    const floorMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        map: floorTex.colorMap,
        bumpMap: floorTex.bumpMap,
        bumpScale: 0.14,
        roughnessMap: floorTex.roughnessMap,
        roughness: 0.92,
        metalness: 0.14,
      })
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.4;
    floorMesh.receiveShadow = true;
    this.colosseumRoot.add(floorMesh);

    // 金属の闘技場外周リング（立体的なブロンズ縁取り）
    const bronzeTrimMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb68d46,
        roughness: 0.34,
        metalness: 0.78,
      })
    );
    const arenaRingGeo = this._trackGeo(new THREE.TorusGeometry(13.48, 0.14, 12, 96));
    const arenaRing = new THREE.Mesh(arenaRingGeo, bronzeTrimMat);
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.y = 0.03;
    arenaRing.receiveShadow = true;
    this.colosseumRoot.add(arenaRing);

    // 発光する二重古代魔法陣オーバーレイ（逆回転＋脈動）
    const outerRuneTex = this._trackTex(createMagicCircleTexture("outer"));
    const innerRuneTex = this._trackTex(createMagicCircleTexture("inner"));

    this.runeOuterMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: outerRuneTex,
        color: 0x4fc3ff,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.runeOuterMesh = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(25.8, 25.8)),
      this.runeOuterMat
    );
    this.runeOuterMesh.rotation.x = -Math.PI / 2;
    this.runeOuterMesh.position.y = 0.022;
    this.colosseumRoot.add(this.runeOuterMesh);

    this.runeInnerMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        map: innerRuneTex,
        color: 0x8be4ff,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.runeInnerMesh = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(17.5, 17.5)),
      this.runeInnerMat
    );
    this.runeInnerMesh.rotation.x = -Math.PI / 2;
    this.runeInnerMesh.position.y = 0.03;
    this.colosseumRoot.add(this.runeInnerMesh);

    // 暗闇の奈落ベース（外周の隙間から地面が抜けないように）
    const underGeo = this._trackGeo(new THREE.CylinderGeometry(36, 36, 0.5, 48));
    const underMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16141a,
        roughness: 0.96,
        metalness: 0.05,
      })
    );
    const underMesh = new THREE.Mesh(underGeo, underMat);
    underMesh.position.y = -0.85;
    this.colosseumRoot.add(underMesh);
  }

  /**
   * 外周の石壁・階段状観客席・2層アーチ列柱・古代バナー
   */
  _buildColosseumArchitecture() {
    const stoneTex = createAncientStoneTextures(this.maxAnisotropy);
    this._trackTex(stoneTex.colorMap);
    this._trackTex(stoneTex.bumpMap);

    // 観客席＆外壁用の石材マテリアル（リピート違い）
    const wallColorMap = this._trackTex(stoneTex.colorMap.clone());
    wallColorMap.needsUpdate = true;
    wallColorMap.repeat.set(14, 2.5);
    const wallBumpMap = this._trackTex(stoneTex.bumpMap.clone());
    wallBumpMap.needsUpdate = true;
    wallBumpMap.repeat.set(14, 2.5);

    const wallStoneMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        map: wallColorMap,
        bumpMap: wallBumpMap,
        bumpScale: 0.16,
        color: 0xb7a998,
        roughness: 0.88,
        metalness: 0.08,
      })
    );

    const pillarColorMap = this._trackTex(stoneTex.colorMap.clone());
    pillarColorMap.needsUpdate = true;
    pillarColorMap.repeat.set(2, 3);
    const pillarBumpMap = this._trackTex(stoneTex.bumpMap.clone());
    pillarBumpMap.needsUpdate = true;
    pillarBumpMap.repeat.set(2, 3);

    const pillarStoneMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        map: pillarColorMap,
        bumpMap: pillarBumpMap,
        bumpScale: 0.12,
        color: 0xc8bba8,
        roughness: 0.82,
        metalness: 0.08,
      })
    );

    const darkStoneMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        map: stoneTex.colorMap,
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.14,
        color: 0x7f756b,
        roughness: 0.9,
        metalness: 0.08,
      })
    );

    const goldAccentMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc99c49,
        roughness: 0.36,
        metalness: 0.76,
      })
    );

    // 1. アリーナ外周の防護石垣（ポディウム壁）
    const podiumInnerR = 13.65;
    const podiumOuterR = 15.15;
    const podiumH = 0.95;
    const podiumShape = new THREE.Shape();
    podiumShape.absarc(0, 0, podiumOuterR, 0, TWO_PI, false);
    const podiumHole = new THREE.Path();
    podiumHole.absarc(0, 0, podiumInnerR, 0, TWO_PI, true);
    podiumShape.holes.push(podiumHole);

    const podiumGeo = this._trackGeo(
      new THREE.ExtrudeGeometry(podiumShape, {
        depth: podiumH,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.08,
        bevelSegments: 2,
        curveSegments: 64,
      })
    );
    podiumGeo.rotateX(-Math.PI / 2);
    const podiumMesh = new THREE.Mesh(podiumGeo, darkStoneMat);
    podiumMesh.position.y = -0.05;
    podiumMesh.receiveShadow = true;
    podiumMesh.castShadow = true;
    this.colosseumRoot.add(podiumMesh);

    // 2. 階段状観客席（6段ティアー）
    const tierCount = 6;
    const tierStartR = 15.1;
    const tierDepth = 1.5;
    const tierStepH = 0.88;
    const tierBaseY = 0.85;

    for (let t = 0; t < tierCount; t++) {
      const rIn = tierStartR + t * tierDepth;
      const rOut = rIn + tierDepth + 0.15;
      const h = tierBaseY + (t + 1) * tierStepH;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, rOut, 0, TWO_PI, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, rIn, 0, TWO_PI, true);
      shape.holes.push(hole);

      const geo = this._trackGeo(
        new THREE.ExtrudeGeometry(shape, {
          depth: tierStepH,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.04,
          bevelSegments: 1,
          curveSegments: 56,
        })
      );
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, t % 2 === 0 ? wallStoneMat : darkStoneMat);
      mesh.position.y = h - tierStepH;
      mesh.receiveShadow = true;
      this.colosseumRoot.add(mesh);
    }

    // 観客席を区切る8本のラジアル階段・仕切り石段（InstancedMesh）
    const aisleBlockGeo = this._trackGeo(new THREE.BoxGeometry(1.15, 0.35, 0.72));
    const aisleStepsPerLane = 12;
    const aisleLanes = 8;
    const aisleInst = new THREE.InstancedMesh(
      aisleBlockGeo,
      pillarStoneMat,
      aisleStepsPerLane * aisleLanes
    );
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let lane = 0; lane < aisleLanes; lane++) {
      const ang = (lane / aisleLanes) * TWO_PI;
      for (let s = 0; s < aisleStepsPerLane; s++) {
        const ratio = s / (aisleStepsPerLane - 1);
        const rad = 15.25 + ratio * 8.6;
        const y = 1.0 + ratio * (tierCount * tierStepH - 0.25);
        dummy.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        dummy.rotation.set(0, -ang + Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        aisleInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    aisleInst.instanceMatrix.needsUpdate = true;
    aisleInst.computeBoundingSphere();
    aisleInst.receiveShadow = true;
    this.colosseumRoot.add(aisleInst);

    // 3. 外周の石壁と2層アーチ列柱（24スパン）
    const colCount = 24;
    const wallRadius = 24.4;
    const lowerBaseY = tierBaseY + tierCount * tierStepH - 0.1; // 約 6.03
    const lowerColH = 6.2;

    // 外周背面の重厚な石壁ベース（1層目腰壁＋外郭壁）
    const outerWallGeo = this._trackGeo(
      new THREE.CylinderGeometry(wallRadius + 1.35, wallRadius + 1.65, 12.2, 48, 1, true)
    );
    const outerWallMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        map: wallColorMap,
        bumpMap: wallBumpMap,
        bumpScale: 0.18,
        color: 0x736962,
        roughness: 0.92,
        metalness: 0.05,
        side: THREE.DoubleSide,
      })
    );
    const outerWall = new THREE.Mesh(outerWallGeo, outerWallMat);
    outerWall.position.y = lowerBaseY + 3.2;
    this.colosseumRoot.add(outerWall);

    // 1層目：柱身・台座・柱頭・半円アーチ（InstancedMesh で超高速描画）
    const colShaftGeo = this._trackGeo(new THREE.CylinderGeometry(0.54, 0.64, lowerColH, 14));
    const colBaseGeo = this._trackGeo(new THREE.BoxGeometry(1.65, 0.72, 1.65));
    const colCapGeo = this._trackGeo(new THREE.BoxGeometry(1.78, 0.56, 1.78));

    const spanChord = 2 * wallRadius * Math.sin(Math.PI / colCount);
    const archRadius = spanChord * 0.44;
    const archGeo = this._trackGeo(new THREE.TorusGeometry(archRadius, 0.44, 10, 18, Math.PI));
    const keystoneGeo = this._trackGeo(new THREE.BoxGeometry(0.68, 1.05, 0.98));

    const lowerShafts = new THREE.InstancedMesh(colShaftGeo, pillarStoneMat, colCount);
    const lowerBases = new THREE.InstancedMesh(colBaseGeo, darkStoneMat, colCount);
    const lowerCaps = new THREE.InstancedMesh(colCapGeo, pillarStoneMat, colCount);
    const lowerArches = new THREE.InstancedMesh(archGeo, wallStoneMat, colCount);
    const lowerKeystones = new THREE.InstancedMesh(keystoneGeo, goldAccentMat, colCount);

    for (let i = 0; i < colCount; i++) {
      const ang = (i / colCount) * TWO_PI;
      const cx = Math.cos(ang) * wallRadius;
      const cz = Math.sin(ang) * wallRadius;

      dummy.position.set(cx, lowerBaseY + lowerColH * 0.5, cz);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lowerShafts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, lowerBaseY + 0.28, cz);
      dummy.updateMatrix();
      lowerBases.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, lowerBaseY + lowerColH - 0.12, cz);
      dummy.updateMatrix();
      lowerCaps.setMatrixAt(i, dummy.matrix);

      // 隣り合う柱の中間に半円アーチを架ける
      const midAng = ((i + 0.5) / colCount) * TWO_PI;
      const ax = Math.cos(midAng) * wallRadius;
      const az = Math.sin(midAng) * wallRadius;
      dummy.position.set(ax, lowerBaseY + lowerColH - 0.35, az);
      dummy.rotation.set(0, -midAng + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lowerArches.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ax, lowerBaseY + lowerColH - 0.35 + archRadius, az);
      dummy.updateMatrix();
      lowerKeystones.setMatrixAt(i, dummy.matrix);
    }

    for (const im of [lowerShafts, lowerBases, lowerCaps, lowerArches, lowerKeystones]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = true;
      this.colosseumRoot.add(im);
    }

    // 1層と2層を繋ぐ重厚な水平エンタブラチュア（コーニス帯）
    const corniceY = lowerBaseY + lowerColH + archRadius + 0.35;
    const corniceGeo = this._trackGeo(new THREE.TorusGeometry(wallRadius, 0.72, 10, 72));
    const corniceMesh = new THREE.Mesh(corniceGeo, pillarStoneMat);
    corniceMesh.rotation.x = Math.PI / 2;
    corniceMesh.scale.set(1, 1, 1.35);
    corniceMesh.position.y = corniceY;
    this.colosseumRoot.add(corniceMesh);

    const goldRingGeo = this._trackGeo(new THREE.TorusGeometry(wallRadius - 0.68, 0.14, 8, 72));
    const goldRing = new THREE.Mesh(goldRingGeo, goldAccentMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = corniceY - 0.35;
    this.colosseumRoot.add(goldRing);

    // 2層目ギャラリー（古代遺跡らしい風格：一部をわずかに欠けさせた壮麗な上層アーチ）
    const upperSlots = [];
    for (let i = 0; i < colCount; i++) {
      // 正面カメラ背後側ではなく、左右と奥のシルエットが映えるよう数スパンだけ古代崩壊アクセント
      const isRuinedGap = i === 4 || i === 5 || i === 15;
      if (!isRuinedGap) upperSlots.push(i);
    }

    const upperBaseY = corniceY + 0.45;
    const upperColH = 4.6;
    const upperShaftGeo = this._trackGeo(new THREE.CylinderGeometry(0.42, 0.5, upperColH, 12));
    const upperArchGeo = this._trackGeo(new THREE.TorusGeometry(archRadius * 0.96, 0.36, 8, 16, Math.PI));

    const upperArchIndices = [];
    for (const i of upperSlots) {
      if (upperSlots.includes((i + 1) % colCount)) {
        upperArchIndices.push(i);
      }
    }

    const upperShafts = new THREE.InstancedMesh(upperShaftGeo, pillarStoneMat, upperSlots.length);
    const upperCaps = new THREE.InstancedMesh(colCapGeo, darkStoneMat, upperSlots.length);
    const upperArches = new THREE.InstancedMesh(upperArchGeo, wallStoneMat, upperArchIndices.length);

    let ui = 0;
    for (const i of upperSlots) {
      const ang = (i / colCount) * TWO_PI;
      const cx = Math.cos(ang) * wallRadius;
      const cz = Math.sin(ang) * wallRadius;

      dummy.position.set(cx, upperBaseY + upperColH * 0.5, cz);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      upperShafts.setMatrixAt(ui, dummy.matrix);

      dummy.position.set(cx, upperBaseY + upperColH, cz);
      dummy.scale.set(0.82, 0.82, 0.82);
      dummy.updateMatrix();
      upperCaps.setMatrixAt(ui, dummy.matrix);
      ui++;
    }

    for (let ai = 0; ai < upperArchIndices.length; ai++) {
      const i = upperArchIndices[ai];
      const midAng = ((i + 0.5) / colCount) * TWO_PI;
      dummy.position.set(
        Math.cos(midAng) * wallRadius,
        upperBaseY + upperColH - 0.15,
        Math.sin(midAng) * wallRadius
      );
      dummy.rotation.set(0, -midAng + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      upperArches.setMatrixAt(ai, dummy.matrix);
    }

    for (const im of [upperShafts, upperCaps, upperArches]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.colosseumRoot.add(im);
    }

    // 4. 闘技場外周を飾る古代の深紅＆蒼金バナー（8本、列柱に懸垂）
    const bannerGeo = this._trackGeo(new THREE.PlaneGeometry(1.75, 4.4, 2, 6));
    const bannerRedMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9e1b2e,
        emissive: 0x2a050b,
        roughness: 0.72,
        metalness: 0.15,
        side: THREE.DoubleSide,
      })
    );
    const bannerBlueMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x184b96,
        emissive: 0x051430,
        roughness: 0.72,
        metalness: 0.15,
        side: THREE.DoubleSide,
      })
    );
    this.banners = [];
    for (let b = 0; b < 8; b++) {
      const ang = ((b * 3 + 1.5) / colCount) * TWO_PI;
      const r = wallRadius - 0.85;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(ang) * r, lowerBaseY + 6.0, Math.sin(ang) * r);
      pivot.rotation.y = -ang - Math.PI / 2;
      this.colosseumRoot.add(pivot);

      const mesh = new THREE.Mesh(bannerGeo, b % 2 === 0 ? bannerRedMat : bannerBlueMat);
      mesh.position.y = -2.2;
      pivot.add(mesh);
      this.banners.push({ pivot, phase: b * 0.9 });
    }
  }

  /**
   * 8本の燃え上がる松明（ブロンズ篝火台＋3層揺らぎ炎メッシュ＋PointLight＋舞い上がる火の粉）
   */
  _buildTorches() {
    const torchCount = 8;
    const torchRadius = 14.35;

    const bronzeMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c4632,
        roughness: 0.42,
        metalness: 0.78,
      })
    );
    const goldBandMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4a44a,
        roughness: 0.3,
        metalness: 0.85,
      })
    );
    const coalMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2b120a,
        emissive: 0xff4510,
        emissiveIntensity: 1.9,
        roughness: 0.85,
      })
    );

    const baseGeo = this._trackGeo(new THREE.CylinderGeometry(0.46, 0.62, 0.55, 8));
    const poleGeo = this._trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 2.75, 10));
    const ringGeo = this._trackGeo(new THREE.TorusGeometry(0.32, 0.06, 8, 16));
    const bowlGeo = this._trackGeo(new THREE.CylinderGeometry(0.68, 0.28, 0.52, 12));
    const coalGeo = this._trackGeo(new THREE.DodecahedronGeometry(0.44, 1));

    // 炎メッシュ（外炎・内炎・コアの3層）
    const outerFlameGeo = this._trackGeo(new THREE.ConeGeometry(0.48, 1.55, 10, 4));
    outerFlameGeo.translate(0, 0.68, 0);
    const innerFlameGeo = this._trackGeo(new THREE.ConeGeometry(0.28, 1.12, 8, 3));
    innerFlameGeo.translate(0, 0.5, 0);

    const outerFlameMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff5a18,
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const innerFlameMat = this._trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffdf6b,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );

    for (let i = 0; i < torchCount; i++) {
      // カメラ正面（z軸）を遮らないよう 22.5度（PI/8）オフセットして美しい左右対称フレーミング
      const angle = (i / torchCount) * TWO_PI + Math.PI / 8;
      const tx = Math.cos(angle) * torchRadius;
      const tz = Math.sin(angle) * torchRadius;
      const ty = 0.85;

      const group = new THREE.Group();
      group.position.set(tx, ty, tz);
      this.colosseumRoot.add(group);

      const base = new THREE.Mesh(baseGeo, bronzeMat);
      base.position.y = 0.25;
      base.castShadow = false;
      base.receiveShadow = true;
      group.add(base);

      const pole = new THREE.Mesh(poleGeo, bronzeMat);
      pole.position.y = 1.85;
      group.add(pole);

      const band = new THREE.Mesh(ringGeo, goldBandMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 2.95;
      group.add(band);

      const bowl = new THREE.Mesh(bowlGeo, bronzeMat);
      bowl.position.y = 3.32;
      group.add(bowl);

      const coal = new THREE.Mesh(coalGeo, coalMat);
      coal.scale.set(1.15, 0.45, 1.15);
      coal.position.y = 3.55;
      group.add(coal);

      // 揺らぐ炎メッシュ
      const flamePivot = new THREE.Group();
      flamePivot.position.y = 3.58;
      group.add(flamePivot);

      const outerFlame = new THREE.Mesh(outerFlameGeo, outerFlameMat);
      const innerFlame = new THREE.Mesh(innerFlameGeo, innerFlameMat);
      flamePivot.add(outerFlame);
      flamePivot.add(innerFlame);

      // 炎の柔らかいハロー・スプライト
      const haloMat = this._trackMat(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xff8c30,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(0, 0.65, 0);
      halo.scale.set(2.8, 2.8, 1);
      flamePivot.add(halo);

      // 松明のポイントライト（物理減衰 decay=2 に合わせた candela 強度）
      const light = new THREE.PointLight(0xff7d2b, 36, 22, 2);
      light.position.set(0, 4.45, 0);
      light.castShadow = false;
      group.add(light);

      this.torches.push({
        index: i,
        position: new THREE.Vector3(tx, ty + 3.8, tz),
        flamePivot,
        outerFlame,
        innerFlame,
        halo,
        light,
        phase: i * 1.37 + 0.4,
        baseIntensity: 36,
      });
    }

    // 8本の松明から舞い上がる火の粉パーティクル
    const emberCount = 160;
    const positions = new Float32Array(emberCount * 3);
    const velocities = new Float32Array(emberCount * 3);
    const ages = new Float32Array(emberCount);
    const lifetimes = new Float32Array(emberCount);
    const owners = new Uint8Array(emberCount);
    const rng = createSeededRng(8821);

    for (let i = 0; i < emberCount; i++) {
      const owner = i % torchCount;
      owners[i] = owner;
      lifetimes[i] = 1.6 + rng() * 2.2;
      ages[i] = rng() * lifetimes[i];
      const origin = this.torches[owner].position;
      positions[i * 3] = origin.x + (rng() - 0.5) * 0.6;
      positions[i * 3 + 1] = origin.y + ages[i] * 1.8;
      positions[i * 3 + 2] = origin.z + (rng() - 0.5) * 0.6;
      velocities[i * 3] = (rng() - 0.5) * 0.45;
      velocities[i * 3 + 1] = 1.3 + rng() * 1.5;
      velocities[i * 3 + 2] = (rng() - 0.5) * 0.45;
    }

    const emberGeo = this._trackGeo(new THREE.BufferGeometry());
    emberGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const emberMat = this._trackMat(
      new THREE.PointsMaterial({
        size: 0.38,
        map: this.glowTex,
        color: 0xffaa44,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const emberPoints = new THREE.Points(emberGeo, emberMat);
    emberPoints.frustumCulled = false;
    this.colosseumRoot.add(emberPoints);

    this.emberData = {
      points: emberPoints,
      geometry: emberGeo,
      positions,
      velocities,
      ages,
      lifetimes,
      owners,
      count: emberCount,
    };
  }

  /**
   * 軽量モード・揺れ軽減の動的切替
   */
  setQuality({ lowPowerMode, reduceMotion } = {}) {
    if (typeof lowPowerMode === "boolean") {
      this.lowPowerMode = lowPowerMode;
    }
    if (typeof reduceMotion === "boolean") {
      this.reduceMotion = reduceMotion;
    }

    const maxDpr = this.lowPowerMode ? 1.0 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    // 影解像度を安全に再設定
    const shadowSize = this.lowPowerMode ? 1024 : 2048;
    if (this.keyLight && this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.radius = this.lowPowerMode ? 1.8 : 2.6;
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
      this.keyLight.shadow.needsUpdate = true;
    }

    // 軽量モードでは火の粉描画数を抑える（drawRange でゼロコスト調整）
    if (this.emberData) {
      this.emberData.geometry.setDrawRange(
        0,
        this.lowPowerMode ? Math.floor(this.emberData.count * 0.4) : this.emberData.count
      );
    }

    // 星の数も軽量時は控えめに
    if (this.starPoints) {
      const totalStars = this.starPoints.geometry.attributes.position.count;
      this.starPoints.geometry.setDrawRange(
        0,
        this.lowPowerMode ? Math.floor(totalStars * 0.5) : totalStars
      );
    }

    this.resize();
  }

  /**
   * 画面モード切替（'title' | 'training' | 'battle' | 'dex' / home・tournament・training-select も training へ正規化）
   */
  setMode(mode) {
    const alias =
      mode === "home" || mode === "tournament" || mode === "training-select"
        ? "training"
        : mode;
    const normalized = MODE_PRESETS[alias] ? alias : "title";
    this.mode = normalized;
    this.activeCue = null;
    this.cueElapsed = 0;
    this.cueFocusPos = null;
    this.cueTargetPos = null;

    // モード切替時はスローモーションやヒットストップを安全に解除
    this.hitStopRemaining = 0;
    this.slowMoRemaining = 0;
    this.targetTimeScale = 1.0;

    if (normalized === "dex") {
      this.targetOrbitAzimuth = 0.42;
      this.targetOrbitPolar = 1.3;
      this.targetOrbitDistance = 18.4;
      this.orbitIdleTimer = 0;
    }
  }

  getStageRoot() {
    return this.stageRoot;
  }

  getScene() {
    return this.scene;
  }

  getCamera() {
    return this.camera;
  }

  getRenderer() {
    return this.renderer;
  }

  /**
   * 定位置スロットの座標＆向きを返す
   */
  getSlotTransform(slot) {
    const spec = SLOT_TRANSFORMS[slot] || SLOT_TRANSFORMS.center;
    return {
      position: new THREE.Vector3(spec.x, spec.y, spec.z),
      rotationY: spec.rotationY,
      rotation: new THREE.Euler(0, spec.rotationY, 0),
    };
  }

  /**
   * トラウマ加算（0..1、二乗減衰シェイク）
   */
  addTrauma(amount) {
    const add = Number(amount);
    if (!Number.isFinite(add) || add <= 0) return;
    this.trauma = clamp(this.trauma + add, 0, 1);
  }

  /**
   * ヒットストップ発動（重複ヒットでも最長期限を維持、simDt=0でもシェイクは実時間で動作）
   */
  triggerHitStop(durationSec = 0.08) {
    const d = Number(durationSec);
    if (!Number.isFinite(d) || d <= 0) return;
    const clamped = clamp(d, 0, 0.35);
    this.hitStopRemaining = Math.max(this.hitStopRemaining, clamped);
  }

  /**
   * シネマティックカメラ演出キュー
   */
  playCameraCue(cueName, focusPos = null, targetPos = null) {
    this.activeCue = cueName || null;
    this.cueElapsed = 0;
    this.cueFocusPos = focusPos ? toVec3(focusPos, new THREE.Vector3(0, 2, 0)) : null;
    this.cueTargetPos = targetPos ? toVec3(targetPos, new THREE.Vector3(0, 2, 0)) : null;

    if (cueName === "idle_battle") {
      this.activeCue = null;
      this.slowMoRemaining = 0;
      this.targetTimeScale = 1.0;
    } else if (cueName === "ko_slowmo") {
      this.targetTimeScale = 0.24;
      this.timeScale = 0.24;
      this.slowMoRemaining = 1.55;
      this.addTrauma(0.55);
    } else if (cueName === "ult_p1" || cueName === "ult_p2") {
      this.slowMoRemaining = 0;
      this.targetTimeScale = 1.0;
    } else if (cueName === "victory_p1" || cueName === "victory_p2") {
      this.slowMoRemaining = 0;
      this.targetTimeScale = 1.0;
    } else if (cueName === "dex_orbit") {
      this.mode = "dex";
      this.activeCue = null;
    }
  }

  /**
   * 観察室モードの360度手動オービット＆ズーム
   */
  setOrbitDelta(dx, dy, zoomDelta = 0) {
    const ndx = Number.isFinite(dx) ? dx : 0;
    const ndy = Number.isFinite(dy) ? dy : 0;
    const nzoom = Number.isFinite(zoomDelta) ? zoomDelta : 0;

    this.targetOrbitAzimuth -= ndx * 0.0085;
    this.targetOrbitPolar = clamp(this.targetOrbitPolar - ndy * 0.0068, 0.24, 1.44);
    this.targetOrbitDistance = clamp(this.targetOrbitDistance + nzoom * 0.008, 5.8, 22.0);
    this.orbitIdleTimer = 3.2; // ドラッグ直後は自動回転を一時停止
  }

  /**
   * 画面縦横比に応じたバトルカメラの引き補正（縦画面や狭いタブレットでもP1/P2が見切れない）
   */
  _getAspectPullback() {
    const aspect = this.camera.aspect || 16 / 9;
    if (aspect >= 1.35) return 0;
    return clamp((1.35 - aspect) * 9.5, 0, 7.5);
  }

  /**
   * 目標カメラ位置・注視点・FOVを算出して滑らかに追従＋トラウマシェイク適用
   */
  _updateCamera(realDt) {
    const preset = MODE_PRESETS[this.mode] || MODE_PRESETS.title;
    const pullback = this._getAspectPullback();
    const motionScale = this.reduceMotion ? 0.15 : 1.0;

    let lerpSpeed = 4.5;
    let targetDarkness = 0;
    let targetRuneBoost = 0;

    // 1. モードごとのデフォルト構図
    if (this.mode === "title") {
      if (!this.reduceMotion) {
        this.titleOrbitAngle += realDt * 0.11;
      }
      const rad = 14.8 + pullback * 0.6;
      this.goalPos.set(
        Math.sin(this.titleOrbitAngle) * rad,
        5.5 + Math.sin(this.titleOrbitAngle * 1.4) * 0.55 * motionScale,
        Math.cos(this.titleOrbitAngle) * rad
      );
      this.goalTarget.set(0, 2.25, 0);
      this.goalFov = preset.fov;
      lerpSpeed = 3.0;
    } else if (this.mode === "training") {
      const swayX = Math.sin(this.elapsedReal * 0.45) * 0.35 * motionScale;
      const swayY = Math.cos(this.elapsedReal * 0.38) * 0.14 * motionScale;
      this.goalPos.set(
        preset.camPos.x + swayX,
        preset.camPos.y + swayY,
        preset.camPos.z + pullback * 0.45
      );
      this.goalTarget.copy(preset.camTarget);
      this.goalFov = preset.fov;
      lerpSpeed = 4.2;
    } else if (this.mode === "dex") {
      if (this.orbitIdleTimer > 0) {
        this.orbitIdleTimer = Math.max(0, this.orbitIdleTimer - realDt);
      } else if (!this.reduceMotion) {
        this.targetOrbitAzimuth += realDt * 0.14;
      }
      const od = dampFactor(9.5, realDt);
      this.orbitAzimuth += (this.targetOrbitAzimuth - this.orbitAzimuth) * od;
      this.orbitPolar += (this.targetOrbitPolar - this.orbitPolar) * od;
      this.orbitDistance += (this.targetOrbitDistance - this.orbitDistance) * od;

      const sinP = Math.sin(this.orbitPolar);
      const dist = this.orbitDistance + pullback * 0.5;
      this.goalTarget.copy(preset.camTarget);
      this.goalPos.set(
        this.goalTarget.x + dist * sinP * Math.sin(this.orbitAzimuth),
        Math.max(0.85, this.goalTarget.y + dist * Math.cos(this.orbitPolar)),
        this.goalTarget.z + dist * sinP * Math.cos(this.orbitAzimuth)
      );
      this.goalFov = preset.fov;
      lerpSpeed = 12.0;
    } else {
      // battle 基準構図
      const swayX = Math.sin(this.elapsedReal * 0.52) * 0.42 * motionScale;
      const swayY = Math.cos(this.elapsedReal * 0.41) * 0.18 * motionScale;
      this.goalPos.set(swayX, preset.camPos.y + swayY, preset.camPos.z + pullback);
      this.goalTarget.copy(preset.camTarget);
      this.goalFov = preset.fov;
      lerpSpeed = 4.6;
    }

    // 2. アクティブなカメラキューの上書き演出
    if (this.activeCue) {
      this.cueElapsed += realDt;
      const t = this.cueElapsed;

      if (this.activeCue === "attack_p1" || this.activeCue === "attack_p2") {
        const isP1 = this.activeCue === "attack_p1";
        const sign = isP1 ? -1 : 1;
        const focus = this.cueFocusPos || new THREE.Vector3(sign * 3.8, 2.2, 0);
        const target = this.cueTargetPos || new THREE.Vector3(-sign * 3.8, 2.2, 0);
        this._tmpVecA.copy(focus).lerp(target, 0.52);

        this.goalPos.set(
          this._tmpVecA.x * 0.35 + sign * 1.45,
          3.45,
          10.4 + pullback * 0.65
        );
        this.goalTarget.set(this._tmpVecA.x, Math.max(1.8, this._tmpVecA.y), this._tmpVecA.z);
        this.goalFov = 37;
        lerpSpeed = 7.2;
        targetRuneBoost = 0.25;
      } else if (this.activeCue === "ult_p1" || this.activeCue === "ult_p2") {
        const isP1 = this.activeCue === "ult_p1";
        const sign = isP1 ? -1 : 1;
        const caster = this.cueFocusPos || new THREE.Vector3(sign * 4.2, 2.3, 0);
        if (t < 0.72) {
          // 発動前半：発動者を斜め前からダイナミックにアップ
          const sweep = this.reduceMotion ? 0.12 : Math.min(t * 0.45, 0.35);
          const angle = (isP1 ? 0.42 : -0.42) - sign * sweep;
          const radius = 9.2 + pullback * 0.5;
          this.goalPos.set(
            caster.x + Math.sin(angle) * radius,
            2.65 + Math.min(t * 0.35, 0.55),
            caster.z + Math.cos(angle) * radius
          );
          this.goalTarget.set(caster.x * 0.55, 2.55, caster.z);
          this.goalFov = 36;
          lerpSpeed = 6.8;
        } else {
          // 発射・着弾フェーズ：両ドラゴンと必殺エフェクト全体が見える側面引き
          const wideZ = 14.6 + pullback * 0.65;
          this.goalPos.set(sign * -0.8, 4.35, wideZ);
          this.goalTarget.set(0, 2.35, 0);
          this.goalFov = 42;
          lerpSpeed = 5.4;
        }
        targetDarkness = 0.42;
        targetRuneBoost = 0.85;
      } else if (this.activeCue === "ko_slowmo") {
        const focus = this.cueFocusPos || new THREE.Vector3(0, 2.1, 0);
        const orbit = this.reduceMotion ? 0.1 : t * 0.42;
        const dist = 8.8 + pullback * 0.45;
        this.goalPos.set(
          focus.x + Math.sin(orbit) * dist,
          3.15,
          focus.z + Math.cos(orbit) * dist
        );
        this.goalTarget.set(focus.x, Math.max(1.5, focus.y), focus.z);
        this.goalFov = 35;
        lerpSpeed = 6.0;
        targetDarkness = 0.35;
        targetRuneBoost = 0.55;
      } else if (this.activeCue === "victory_p1" || this.activeCue === "victory_p2") {
        const isP1 = this.activeCue === "victory_p1";
        const winner = this.cueFocusPos || new THREE.Vector3(isP1 ? -4.2 : 4.2, 2.3, 0);
        const orbit = this.reduceMotion ? (isP1 ? 0.35 : -0.35) : (isP1 ? 0.25 : -0.25) + t * 0.38;
        const dist = 7.6 + pullback * 0.4;
        this.goalPos.set(
          winner.x + Math.sin(orbit) * dist,
          2.55 + Math.sin(t * 0.7) * 0.2 * motionScale,
          winner.z + Math.cos(orbit) * dist
        );
        this.goalTarget.set(winner.x, 2.45, winner.z);
        this.goalFov = 36;
        lerpSpeed = 4.2;
        targetRuneBoost = 0.65;
      } else if (this.activeCue === "training_focus") {
        const focus = this.cueFocusPos || new THREE.Vector3(0, 2.45, 0);
        this.goalPos.set(2.2, 3.55, 10.2 + pullback * 0.4);
        this.goalTarget.set(focus.x, Math.max(2.35, focus.y), focus.z);
        this.goalFov = 40;
        lerpSpeed = 5.5;
        targetRuneBoost = 0.45;
      }
    }

    // 3. フレームレート非依存の指数ダンピング追従
    const k = dampFactor(lerpSpeed, realDt);
    this.camPos.lerp(this.goalPos, k);
    this.camTarget.lerp(this.goalTarget, k);
    this.camFov += (this.goalFov - this.camFov) * k;

    if (Math.abs(this.camera.fov - this.camFov) > 0.01) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    // 照明演出ブースト値の補間
    const mk = dampFactor(4.5, realDt);
    this.moodBoost.darkness += (targetDarkness - this.moodBoost.darkness) * mk;
    this.moodBoost.runeBoost += (targetRuneBoost - this.moodBoost.runeBoost) * mk;

    // 4. ベース姿勢を適用したあと、実時間トラウマ二乗減衰シェイクを上乗せ
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    this._applyTraumaShake(realDt);
  }

  /**
   * game-feel 準拠：トラウマ二乗減衰カメラシェイク（実時間で減衰・静止時は完全に 0 へ復帰）
   */
  _applyTraumaShake(realDt) {
    if (this.trauma <= 0) return;

    this.trauma = Math.max(0, this.trauma - this.traumaDecay * realDt);
    const strength = this.reduceMotion ? 0.14 : 1.0;
    const shake = this.trauma * this.trauma * strength;
    if (shake <= 0.00005) {
      this.trauma = 0;
      return;
    }

    this.shakeClock += realDt * 36.0;
    const t = this.shakeClock;

    // ランダム雑音ではなく滑らかな非調和サイン合成
    const nx = Math.sin(t * 1.73) * 0.65 + Math.cos(t * 3.11) * 0.35;
    const ny = Math.sin(t * 2.29) * 0.65 + Math.cos(t * 3.83) * 0.35;
    const nz = Math.sin(t * 1.41) * 0.5;
    const nRoll = Math.sin(t * 1.97) * 0.7 + Math.cos(t * 2.81) * 0.3;

    const maxPosOffset = 0.62;
    const maxRollRad = this.reduceMotion ? 0.0 : 0.045;

    this.camera.updateMatrixWorld();
    this._tmpRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    this._tmpUp.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
    this._tmpForward.setFromMatrixColumn(this.camera.matrixWorld, 2).normalize();

    this.camera.position.addScaledVector(this._tmpRight, nx * maxPosOffset * shake);
    this.camera.position.addScaledVector(this._tmpUp, ny * maxPosOffset * 0.85 * shake);
    this.camera.position.addScaledVector(this._tmpForward, nz * maxPosOffset * 0.35 * shake);

    if (maxRollRad > 0) {
      this.camera.rotateZ(nRoll * maxRollRad * shake);
    }
  }

  /**
   * 照明・フォグ・8本の松明・火の粉・魔法陣・夜空＆オーロラのアニメーション更新
   */
  _updateEnvironment(envDt, realDt) {
    const preset = MODE_PRESETS[this.mode] || MODE_PRESETS.title;
    const lk = dampFactor(3.2, realDt);
    const darkMul = 1.0 - this.moodBoost.darkness * 0.55;

    // ライティング＆フォグの滑らかなモード遷移
    this.fog.color.lerp(preset.fogColor, lk);
    this.fog.density += (preset.fogDensity * (1 + this.moodBoost.darkness * 0.45) - this.fog.density) * lk;

    this.renderer.toneMappingExposure += (preset.exposure - this.renderer.toneMappingExposure) * lk;

    this.keyLight.color.lerp(preset.keyColor, lk);
    this.keyLight.intensity += (preset.keyIntensity * darkMul - this.keyLight.intensity) * lk;

    this.hemiLight.color.lerp(preset.hemiSky, lk);
    this.hemiLight.groundColor.lerp(preset.hemiGround, lk);
    this.hemiLight.intensity += (preset.hemiIntensity * darkMul - this.hemiLight.intensity) * lk;

    this.rimLight.color.lerp(preset.rimColor, lk);
    this.rimLight.intensity += (preset.rimIntensity * (1 + this.moodBoost.runeBoost * 0.45) - this.rimLight.intensity) * lk;

    // 夜空シェーダー＆オーロラの更新
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value = this.elapsedSim;
      this.skyUniforms.uTopColor.value.lerp(preset.skyTop, lk);
      this.skyUniforms.uMidColor.value.lerp(preset.skyMid, lk);
      this.skyUniforms.uHorizonColor.value.lerp(preset.skyHorizon, lk);
    }
    if (this.auroraUniforms) {
      this.auroraUniforms.uTime.value = this.elapsedSim * (this.reduceMotion ? 0.35 : 1.0);
      const targetAuroraOp = preset.auroraOpacity + this.moodBoost.runeBoost * 0.25;
      this.auroraUniforms.uOpacity.value += (targetAuroraOp - this.auroraUniforms.uOpacity.value) * lk;
    }

    // 星々のゆっくりとした周回
    if (this.starPoints && !this.reduceMotion) {
      this.starPoints.rotation.y += envDt * 0.008;
    }

    // 闘技場魔法陣の逆回転＆脈動
    if (this.runeOuterMesh && this.runeInnerMesh) {
      const spinScale = this.reduceMotion ? 0.25 : 1.0;
      const boost = this.moodBoost.runeBoost;
      this.runeOuterMesh.rotation.z += envDt * (0.045 + boost * 0.18) * spinScale;
      this.runeInnerMesh.rotation.z -= envDt * (0.075 + boost * 0.26) * spinScale;

      const pulse = 0.88 + 0.12 * Math.sin(this.elapsedSim * 2.4);
      this.runeOuterMat.color.lerp(preset.runeColor, lk);
      this.runeInnerMat.color.lerp(preset.runeColor, lk);
      this.runeOuterMat.opacity = clamp((preset.runeOpacity + boost * 0.42) * pulse, 0.1, 0.95);
      this.runeInnerMat.opacity = clamp((preset.runeOpacity * 0.85 + boost * 0.48) * (1.06 - pulse * 0.1), 0.1, 0.95);
    }

    // 8本の燃え上がる松明（炎メッシュ揺らぎ＋PointLightフリッカー）
    const t = this.elapsedSim;
    const flameMotion = this.reduceMotion ? 0.35 : 1.0;
    for (let i = 0; i < this.torches.length; i++) {
      const torch = this.torches[i];
      const p = torch.phase;
      const flicker =
        Math.sin(t * 9.3 + p) * 0.5 +
        Math.sin(t * 15.7 + p * 1.9) * 0.3 +
        Math.cos(t * 23.1 + p * 0.7) * 0.2;

      const swayX = Math.sin(t * 6.4 + p) * 0.11 * flameMotion;
      const swayZ = Math.cos(t * 5.8 + p * 1.3) * 0.11 * flameMotion;

      torch.outerFlame.scale.set(
        1.0 + flicker * 0.12 * flameMotion,
        1.0 + flicker * 0.24 * flameMotion,
        1.0 - flicker * 0.1 * flameMotion
      );
      torch.outerFlame.rotation.set(swayX, t * 0.8 + p, swayZ);

      torch.innerFlame.scale.set(
        1.0 - flicker * 0.08 * flameMotion,
        1.0 + flicker * 0.18 * flameMotion,
        1.0 + flicker * 0.08 * flameMotion
      );
      torch.innerFlame.rotation.set(-swayX * 0.8, -t * 1.1 + p, swayZ * 0.8);

      const haloScale = 2.65 + flicker * 0.38 * flameMotion;
      torch.halo.scale.set(haloScale, haloScale, 1);

      // 軽量モード時は偶数番の4本のみライト点灯（シェーダー再コンパイルを避けるため intensity=0 で切替）
      if (this.lowPowerMode && i % 2 === 1) {
        torch.light.intensity = 0;
      } else {
        const powerBoost = this.lowPowerMode ? 1.35 : 1.0;
        torch.light.intensity =
          (torch.baseIntensity * preset.torchScale * powerBoost + flicker * 7.5 * flameMotion) *
          (1.0 + this.moodBoost.runeBoost * 0.2);
      }
    }

    // 舞い上がる火の粉パーティクル更新
    if (this.emberData && envDt > 0) {
      const ed = this.emberData;
      const activeCount = this.lowPowerMode ? Math.floor(ed.count * 0.4) : ed.count;
      for (let i = 0; i < activeCount; i++) {
        ed.ages[i] += envDt;
        const i3 = i * 3;
        if (ed.ages[i] >= ed.lifetimes[i]) {
          ed.ages[i] = 0;
          const origin = this.torches[ed.owners[i]].position;
          ed.positions[i3] = origin.x + (Math.sin(t * 13.1 + i) * 0.32);
          ed.positions[i3 + 1] = origin.y + 0.15;
          ed.positions[i3 + 2] = origin.z + (Math.cos(t * 11.7 + i) * 0.32);
        } else {
          const swirl = Math.sin(t * 3.2 + i * 0.7) * 0.35;
          ed.positions[i3] += (ed.velocities[i3] + swirl) * envDt;
          ed.positions[i3 + 1] += ed.velocities[i3 + 1] * envDt;
          ed.positions[i3 + 2] += (ed.velocities[i3 + 2] - swirl * 0.7) * envDt;
        }
      }
      ed.geometry.attributes.position.needsUpdate = true;
    }

    // 古代バナーの穏やかな風揺れ（上端ピボットから自然に揺れる）
    if (this.banners && !this.reduceMotion) {
      for (let i = 0; i < this.banners.length; i++) {
        const b = this.banners[i];
        b.pivot.rotation.x = Math.sin(t * 1.65 + b.phase) * 0.05;
        b.pivot.rotation.z = Math.cos(t * 1.25 + b.phase) * 0.025;
      }
    }
  }

  /**
   * 毎フレーム更新
   * @param {number} [realDt] 秒単位の経過時間（未指定時は performance.now() から安全計算）
   * @returns {number} simDt ヒットストップ・スローモーション適用後のシミュレーションdt
   */
  update(realDt) {
    if (this.isDisposed) return 0;

    const now = performance.now();
    let rawDt;
    if (typeof realDt === "number" && Number.isFinite(realDt) && realDt >= 0) {
      rawDt = realDt;
    } else {
      rawDt = (now - this._lastPerfNow) * 0.001;
    }
    this._lastPerfNow = now;

    // タブ非表示復帰などの巨大 dt を 0.05s に安全クランプ
    const clampedRealDt = clamp(rawDt, 0, MAX_DT);
    this.elapsedReal += clampedRealDt;

    // ヒットストップ＆スローモーション計算
    let simDt;
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - clampedRealDt);
      simDt = 0;
    } else {
      if (this.slowMoRemaining > 0) {
        this.slowMoRemaining = Math.max(0, this.slowMoRemaining - clampedRealDt);
        if (this.slowMoRemaining <= 0) {
          this.targetTimeScale = 1.0;
        }
      }
      this.timeScale += (this.targetTimeScale - this.timeScale) * dampFactor(7.0, clampedRealDt);
      if (Math.abs(this.timeScale - this.targetTimeScale) < 0.002) {
        this.timeScale = this.targetTimeScale;
      }
      simDt = clampedRealDt * this.timeScale;
    }

    this.elapsedSim += simDt;

    // カメラ＆トラウマシェイクは実時間で動作（simDt === 0 でも滑らかに揺れる）
    this._updateCamera(clampedRealDt);
    // 闘技場環境（炎・火の粉・オーロラ）は simDt に連動し、照明補間は realDt で滑らかに追従
    this._updateEnvironment(simDt, clampedRealDt);

    return simDt;
  }

  render() {
    if (this.isDisposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    if (this.isDisposed) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(
      1,
      Math.floor((parent && parent.clientWidth) || this.canvas.clientWidth || window.innerWidth || 1280)
    );
    const height = Math.max(
      1,
      Math.floor((parent && parent.clientHeight) || this.canvas.clientHeight || window.innerHeight || 720)
    );

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  /**
   * メモリリーク防止の完全解放
   */
  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;

    window.removeEventListener("resize", this._onWindowResize);
    document.removeEventListener("visibilitychange", this._onVisibilityChange);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    const geometries = new Set(this._ownedGeometries);
    const materials = new Set(this._ownedMaterials);
    const textures = new Set(this._ownedTextures);

    this.scene.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          materials.add(m);
          for (const key of Object.keys(m)) {
            const val = m[key];
            if (val && val.isTexture) textures.add(val);
          }
        }
      }
      if (obj.isInstancedMesh && typeof obj.dispose === "function") {
        obj.dispose();
      }
    });

    if (this.keyLight && this.keyLight.shadow && this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }

    for (const tex of textures) {
      if (typeof tex.dispose === "function") tex.dispose();
    }
    for (const mat of materials) {
      if (typeof mat.dispose === "function") mat.dispose();
    }
    for (const geo of geometries) {
      if (typeof geo.dispose === "function") geo.dispose();
    }

    this._ownedTextures.length = 0;
    this._ownedMaterials.length = 0;
    this._ownedGeometries.length = 0;
    this.torches.length = 0;

    this.scene.clear();
    this.renderer.dispose();
  }
}
