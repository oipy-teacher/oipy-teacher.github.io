import * as THREE from "three";

/**
 * 竜の星庭 — 3DバトルVFXシステム
 *
 * Three.js r169 互換。カスタム GLSL ShaderMaterial・GPU Points・InstancedMesh・
 * 光柱/魔法陣/斬撃メッシュを組み合わせたアニメ＆コンソール品質の3Dエフェクト群。
 *
 * 契約メソッド:
 * - constructor(sceneRoot, options = {})
 * - setQuality({ lowPowerMode, reduceMotion })
 * - playBreath({ fromPos, fromPosProvider, toPos, element, isUltimate = false, duration = 0.85, skipImpactBurst = false })
 * - playMeleeSlash({ targetPos, element, style = 'claw' })
 * - playImpactBurst({ targetPos, element, powerTier = 'medium' })
 * - playBuffAura({ targetPos, element, type = 'power' })
 * - playUltimateField({ casterPos, targetPos, element })
 * - clearAll()
 * - update(dt)
 * - dispose()
 */

// ---------------------------------------------------------------------------
// 7属性＋無属性のカラーパレット定義
// ---------------------------------------------------------------------------
const ELEMENT_PALETTES = {
  fire: {
    core: 0xfff8dc,
    main: 0xff4d2e,
    sub: 0xffa62b,
    dark: 0x6b0f05,
    light: 0xff6a33,
    invertCore: false,
  },
  water: {
    core: 0xe8fbff,
    main: 0x26a6ff,
    sub: 0x0058d4,
    dark: 0x06214a,
    light: 0x38b6ff,
    invertCore: false,
  },
  ice: {
    core: 0xffffff,
    main: 0x66e6ff,
    sub: 0xb6f4ff,
    dark: 0x0e446b,
    light: 0x7deeff,
    invertCore: false,
  },
  thunder: {
    core: 0xffffff,
    main: 0xffd43b,
    sub: 0x4de8ff,
    dark: 0x5c4100,
    light: 0xffe066,
    invertCore: false,
  },
  wind: {
    core: 0xeefff4,
    main: 0x4cd964,
    sub: 0x99ffb5,
    dark: 0x0b4a22,
    light: 0x5ef078,
    invertCore: false,
  },
  light: {
    core: 0xffffff,
    main: 0xffe57f,
    sub: 0xffc845,
    dark: 0x6e4e00,
    light: 0xfff0a6,
    invertCore: false,
  },
  dark: {
    core: 0x160326,
    main: 0xa855f7,
    sub: 0xe040fb,
    dark: 0x0b0214,
    light: 0xb366ff,
    invertCore: true,
  },
  neutral: {
    core: 0xffffff,
    main: 0xdbeafe,
    sub: 0x93c5fd,
    dark: 0x1e293b,
    light: 0xe2e8f0,
    invertCore: false,
  },
};

function getPalette(element) {
  if (!element || typeof element !== "string") return ELEMENT_PALETTES.fire;
  return ELEMENT_PALETTES[element.toLowerCase()] || ELEMENT_PALETTES.neutral;
}

// ---------------------------------------------------------------------------
// 数学・ベクトル・イージングヘルパー
// ---------------------------------------------------------------------------
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const RIGHT_AXIS = new THREE.Vector3(1, 0, 0);
const FORWARD_AXIS = new THREE.Vector3(0, 0, 1);

function toVec3(input, fallbackY = 1.2) {
  if (input instanceof THREE.Vector3) return input.clone();
  if (input && typeof input === "object") {
    return new THREE.Vector3(
      Number.isFinite(input.x) ? input.x : 0,
      Number.isFinite(input.y) ? input.y : fallbackY,
      Number.isFinite(input.z) ? input.z : 0
    );
  }
  return new THREE.Vector3(0, fallbackY, 0);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t) {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

function easeOutExpo(t) {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function easeInQuad(t) {
  const c = clamp01(t);
  return c * c;
}

function easeOutBack(t) {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// 共通 GLSL ノイズ関数スニペット
// ---------------------------------------------------------------------------
const GLSL_NOISE_CHUNK = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float val = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    val += amp * vnoise(p);
    p = rot * p * 2.05;
    amp *= 0.5;
  }
  return val;
}
`;

// ---------------------------------------------------------------------------
// カスタム GLSL シェーダー生成群
// ---------------------------------------------------------------------------

/** 1. 極太ブレスビーム／エネルギー流シェーダー（ノイズスクロール＋螺旋脈動） */
function createBeamShaderMaterial(palette, opts = {}) {
  const {
    scrollSpeed = 6.5,
    twist = 3.2,
    intensity = 2.0,
    isOuter = false,
    blending = null,
  } = opts;

  const useNormal = blending === THREE.NormalBlending || (palette.invertCore && !isOuter);

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: blending || (useNormal ? THREE.NormalBlending : THREE.AdditiveBlending),
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uTailProgress: { value: 0 },
      uOpacity: { value: 1 },
      uScrollSpeed: { value: scrollSpeed },
      uTwist: { value: twist },
      uIntensity: { value: intensity },
      uInvertCore: { value: palette.invertCore ? 1.0 : 0.0 },
      uIsOuter: { value: isOuter ? 1.0 : 0.0 },
      uColorCore: { value: new THREE.Color(palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uScrollSpeed;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // 発射口(uv.y=0)は引き締め、中央〜先端は脈動しながら膨張
        float pulse = sin(uv.y * 14.0 - uTime * uScrollSpeed * 2.2) * 0.14
                    + cos(uv.x * 18.8495 + uv.y * 8.0 - uTime * 10.0) * 0.08;
        float profile = smoothstep(0.0, 0.12, uv.y) * (1.0 - 0.18 * smoothstep(0.85, 1.0, uv.y));
        float radialScale = mix(0.45, 1.0 + pulse, profile);
        pos.xz *= radialScale;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uTailProgress;
      uniform float uOpacity;
      uniform float uScrollSpeed;
      uniform float uTwist;
      uniform float uIntensity;
      uniform float uInvertCore;
      uniform float uIsOuter;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;

      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      ${GLSL_NOISE_CHUNK}

      void main() {
        // 先端伸長マスク＋後端駆け抜けマスク（uTailProgress > 0 のとき尾が前方へ抜ける）
        float headMask = 1.0 - smoothstep(uProgress - 0.12, uProgress + 0.02, vUv.y);
        float tailMask = mix(
          1.0,
          smoothstep(uTailProgress - 0.18, uTailProgress + 0.02, vUv.y),
          step(0.001, uTailProgress)
        );
        float spanMask = headMask * tailMask;
        if (spanMask <= 0.001) discard;

        // 2層スクロール＋螺旋ノイズ
        vec2 flowUv1 = vec2(vUv.x * 4.0 + vUv.y * uTwist, vUv.y * 3.5 - uTime * uScrollSpeed);
        vec2 flowUv2 = vec2(vUv.x * 7.0 - vUv.y * uTwist * 0.6, vUv.y * 6.0 - uTime * uScrollSpeed * 1.45);
        float n1 = fbm(flowUv1);
        float n2 = fbm(flowUv2);
        float energy = clamp(n1 * 0.65 + n2 * 0.55, 0.0, 1.0);

        // 視線角度による中心コア・外縁リム計算
        float ndotv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
        float coreMask = pow(ndotv, 1.85);
        float rimMask = pow(1.0 - ndotv, 1.8);

        // 先端の明るいフラッシュ帯
        float tipGlow = smoothstep(uProgress - 0.2, uProgress, vUv.y) * spanMask;

        vec3 col;
        float alpha;

        if (uInvertCore > 0.5 && uIsOuter < 0.5) {
          // 闇属性コア：漆黒の中心と紫マゼンタの炎縁取り
          col = mix(uColorSub, uColorMain, smoothstep(0.25, 0.8, energy));
          col = mix(col * uIntensity, uColorCore, smoothstep(0.35, 0.82, coreMask));
          col += uColorSub * rimMask * 1.35;
          alpha = smoothstep(0.08, 0.55, energy + coreMask * 0.65);
        } else if (uIsOuter > 0.5) {
          // 外層エネルギーシース：ノイズで裂ける炎/雷/風の外皮
          float streaks = smoothstep(0.34, 0.82, energy + rimMask * 0.35);
          col = mix(uColorSub, uColorMain, energy) * uIntensity;
          col += uColorCore * tipGlow * 0.58;
          alpha = streaks * (0.36 + 0.48 * rimMask);
        } else {
          // 内層極太コアビーム（白飛びを避け属性色の階調を残す）
          col = mix(uColorSub, uColorMain, smoothstep(0.2, 0.7, energy));
          col = mix(col, uColorCore, clamp(coreMask * 0.62 + tipGlow * 0.42, 0.0, 0.88));
          col *= uIntensity;
          alpha = smoothstep(0.06, 0.48, energy + coreMask * 0.52);
        }

        // 根元・終端フェード
        float endFade = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
        float finalAlpha = clamp(alpha * spanMask * endFade * uOpacity, 0.0, 0.9);
        if (finalAlpha <= 0.004) discard;

        gl_FragColor = vec4(col, finalAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 2. エネルギー球・口元チャージ・メテオ・特異点コアシェーダー */
function createOrbChargeShaderMaterial(palette, opts = {}) {
  const { intensity = 2.2, displace = 0.14, speed = 5.0, invertCore = null } = opts;
  const inv = invertCore !== null ? invertCore : palette.invertCore;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: inv ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uIntensity: { value: intensity },
      uDisplace: { value: displace },
      uSpeed: { value: speed },
      uInvertCore: { value: inv ? 1.0 : 0.0 },
      uColorCore: { value: new THREE.Color(palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uDisplace;
      uniform float uSpeed;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying float vWave;

      void main() {
        vUv = uv;
        float w = sin(position.x * 7.0 + uTime * uSpeed)
                * cos(position.y * 7.0 - uTime * uSpeed * 1.2)
                * sin(position.z * 7.0 + uTime * uSpeed * 0.8);
        vWave = w;
        vec3 displaced = position + normal * (w * uDisplace);
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uSpeed;
      uniform float uInvertCore;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;

      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying float vWave;

      ${GLSL_NOISE_CHUNK}

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.0);
        float n = fbm(vUv * 5.0 + vec2(uTime * uSpeed * 0.35, -uTime * uSpeed * 0.45));

        vec3 col;
        float alpha;
        if (uInvertCore > 0.5) {
          col = mix(uColorCore, uColorMain * uIntensity, smoothstep(0.25, 0.8, fresnel + n * 0.35));
          col += uColorSub * pow(fresnel, 2.6) * 2.0;
          alpha = smoothstep(0.05, 0.35, 1.0 - fresnel * 0.25 + n * 0.2);
        } else {
          col = mix(uColorSub, uColorMain, smoothstep(0.2, 0.75, n + vWave * 0.25));
          col = mix(col, uColorCore, pow(ndotv, 2.2) * 0.62);
          col += uColorMain * fresnel * 0.95;
          col *= uIntensity;
          alpha = clamp(0.26 + ndotv * 0.50 + fresnel * 0.34, 0.0, 0.86);
        }

        float a = clamp(alpha * uOpacity, 0.0, 0.86);
        if (a <= 0.004) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 3. 立体3D弧状斬撃シェーダー（claw 3本爪・bite 牙衝撃・tail 水平なぎ払い用） */
function createSlashArcShaderMaterial(palette, opts = {}) {
  const { intensity = 2.5 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uIntensity: { value: intensity },
      uColorCore: { value: new THREE.Color(palette.invertCore ? 0xf5d0fe : palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;
      varying vec2 vUv;

      ${GLSL_NOISE_CHUNK}

      void main() {
        // vUv.x = 弧に沿った進行 (0..1), vUv.y = 幅方向 (0=内側エッジ, 1=刃先エッジ)
        float lead = clamp(uProgress * 1.45, 0.0, 1.2);
        float tail = clamp((uProgress - 0.28) * 1.55, 0.0, 1.05);

        float sweepHead = 1.0 - smoothstep(lead - 0.14, lead + 0.02, vUv.x);
        float sweepTail = smoothstep(tail - 0.22, tail + 0.06, vUv.x);
        float arcMask = sweepHead * sweepTail;
        if (arcMask <= 0.002) discard;

        // 両端を鋭く尖らせる三日月プロファイル
        float taper = sin(vUv.x * 3.14159265);
        float n = fbm(vec2(vUv.x * 8.0 - uTime * 7.0, vUv.y * 5.0));

        // 外側（刃先 vUv.y ≈ 0.78）に強烈な白熱エッジ
        float bladeLine = exp(-pow((vUv.y - 0.78) * 6.5, 2.0));
        float bodyFade = smoothstep(0.0, 0.45, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        float dissolve = smoothstep(max(0.0, uProgress - 0.42) * 1.25, 0.95, n * 0.65 + bodyFade * 0.65);

        vec3 col = mix(uColorSub, uColorMain, clamp(vUv.y + n * 0.3, 0.0, 1.0));
        col = mix(col, uColorCore, clamp(bladeLine * 0.95, 0.0, 1.0));
        col *= uIntensity;

        float alpha = arcMask * pow(taper, 0.55) * (bodyFade * 0.85 + bladeLine * 0.9) * dissolve * uOpacity;
        if (alpha <= 0.004) discard;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 4. 膨張ショックウェーブリング・回復リング・気迫波シェーダー */
function createShockwaveRingShaderMaterial(palette, opts = {}) {
  const { intensity = 2.1, ringWidth = 0.24, streakCount = 18.0 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uIntensity: { value: intensity },
      uRingWidth: { value: ringWidth },
      uStreakCount: { value: streakCount },
      uColorCore: { value: new THREE.Color(palette.invertCore ? 0xf3d4ff : palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uRingWidth;
      uniform float uStreakCount;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;
      varying vec2 vUv;

      ${GLSL_NOISE_CHUNK}

      void main() {
        vec2 centered = vUv * 2.0 - 1.0;
        float r = length(centered);
        if (r > 1.0) discard;

        float angle = atan(centered.y, centered.x);
        float radius = mix(0.18, 0.94, uProgress);
        float dist = abs(r - radius);
        float width = uRingWidth * (1.0 - uProgress * 0.45);

        float ring = 1.0 - smoothstep(0.0, width, dist);
        float innerCore = exp(-pow(dist / max(width * 0.35, 0.01), 2.0));

        float streaks = vnoise(vec2(angle * uStreakCount / 6.283185 + uTime * 0.6, r * 4.5 - uTime * 4.0));
        float radialRay = 0.6 + 0.65 * streaks;

        vec3 col = mix(uColorSub, uColorMain, clamp(ring + streaks * 0.3, 0.0, 1.0));
        col = mix(col, uColorCore, innerCore * 0.62);
        col *= uIntensity;

        float alpha = ring * radialRay * (1.0 - smoothstep(0.72, 1.0, uProgress)) * uOpacity;
        if (alpha <= 0.004) discard;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 5. 防御六角バリアドームシェーダー（プロシージャル六角ハニカム） */
function createHexBarrierShaderMaterial(palette) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uColorCore: { value: new THREE.Color(palette.invertCore ? 0xf5d0fe : palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;

      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      // 六角形グリッドの辺までの距離
      float hexDist(vec2 p) {
        p = abs(p);
        float c = dot(p, normalize(vec2(1.0, 1.7320508)));
        return max(c, p.x);
      }

      float hexEdge(vec2 uv, float scale) {
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 p = uv * scale;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float d = 0.5 - hexDist(gv);
        return smoothstep(0.085, 0.015, d);
      }

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 1.85);

        vec2 hexUv = vec2(vUv.x * 2.2, vUv.y * 1.15);
        float grid = hexEdge(hexUv, 9.5);

        // 下から上へ走るスキャンパルス波
        float scan = exp(-pow((vUv.y - fract(uTime * 1.35)) * 7.5, 2.0));
        // 展開時の高さワイプ
        float reveal = smoothstep(vUv.y - 0.15, vUv.y + 0.05, uProgress * 1.35);

        vec3 col = mix(uColorSub, uColorMain, clamp(fresnel + grid * 0.6, 0.0, 1.0));
        col += uColorCore * (grid * 0.55 + scan * 0.7 + fresnel * 0.8);
        col *= 1.65;

        float baseAlpha = 0.16 + fresnel * 0.65 + grid * 0.55 + scan * 0.35;
        float bottomFade = smoothstep(0.0, 0.08, vUv.y);
        float alpha = clamp(baseAlpha * reveal * bottomFade * uOpacity, 0.0, 1.0);
        if (alpha <= 0.004) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 6. 必殺奥義用の巨大プロシージャル魔法陣シェーダー */
function createMagicCircleShaderMaterial(palette, opts = {}) {
  const { spinSpeed = 1.1, stars = 6.0, intensity = 2.0 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uSpinSpeed: { value: spinSpeed },
      uStars: { value: stars },
      uIntensity: { value: intensity },
      uColorCore: { value: new THREE.Color(palette.invertCore ? 0xf5d0fe : palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uSpinSpeed;
      uniform float uStars;
      uniform float uIntensity;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;
      varying vec2 vUv;

      ${GLSL_NOISE_CHUNK}

      float ringLine(float r, float target, float w) {
        return smoothstep(w, 0.0, abs(r - target));
      }

      // 正多角形ライン（2個重ねて星形魔法陣にする）
      float polyLine(vec2 p, float sides, float radius, float thickness) {
        float a = atan(p.y, p.x);
        float seg = 6.2831853 / sides;
        float d = cos(floor(0.5 + a / seg) * seg - a) * length(p);
        return smoothstep(thickness, 0.0, abs(d - radius));
      }

      mat2 rot2d(float a) {
        float s = sin(a);
        float c = cos(a);
        return mat2(c, -s, s, c);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);

        // 外周・中周・内周リング
        float outer1 = ringLine(r, 0.94, 0.025);
        float outer2 = ringLine(r, 0.84, 0.018);
        float midRing = ringLine(r, 0.56, 0.018);
        float innerRing = ringLine(r, 0.28, 0.018);

        // 外周ルーン刻み（回転）
        float runeBand = smoothstep(0.055, 0.02, abs(r - 0.89));
        float runeTick = step(0.35, fract((angle + uTime * uSpinSpeed * 0.7) * 16.0 / 6.2831853));
        float runeGlyph = runeBand * runeTick * (0.5 + 0.5 * sin((angle - uTime * 2.0) * 32.0));

        // 逆回転する星形多角形（六芒星/八芒星）
        vec2 p1 = rot2d(uTime * uSpinSpeed) * p;
        vec2 p2 = rot2d(-uTime * uSpinSpeed + 3.14159265 / uStars) * p;
        float poly1 = polyLine(p1, max(3.0, floor(uStars * 0.5)), 0.58, 0.024);
        float poly2 = polyLine(p2, max(3.0, floor(uStars * 0.5)), 0.58, 0.024);

        // 放射状エネルギー光条
        float spokes = smoothstep(0.92, 0.99, cos((angle + uTime * uSpinSpeed * 0.5) * uStars)) * smoothstep(0.26, 0.84, r) * (1.0 - smoothstep(0.84, 0.92, r));

        // 中心コア渦＋脈動
        float swirl = fbm(vec2(angle * 3.0 + r * 5.0 - uTime * 3.0, r * 4.0 - uTime * 2.5));
        float coreGlow = exp(-r * 3.6) * (0.8 + 0.35 * sin(uTime * 8.0));

        float pattern = outer1 + outer2 + midRing + innerRing + runeGlyph * 0.85 + poly1 + poly2 + spokes * 0.8 + coreGlow * 1.1;
        float ambientFill = (1.0 - smoothstep(0.15, 0.95, r)) * swirl * 0.38;

        vec3 col = mix(uColorSub, uColorMain, clamp(pattern * 0.65 + ambientFill, 0.0, 1.0));
        col += uColorCore * clamp(pattern * 0.55 + coreGlow * 0.7, 0.0, 1.4);
        col *= uIntensity;

        float alpha = clamp((pattern * 0.85 + ambientFill) * uOpacity, 0.0, 1.0);
        if (alpha <= 0.004) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 7. 上昇光柱・聖光柱・竜巻渦シェーダー */
function createPillarShaderMaterial(palette, opts = {}) {
  const { scrollSpeed = 3.8, twist = 2.4, intensity = 1.9, invertCore = null } = opts;
  const inv = invertCore !== null ? invertCore : palette.invertCore;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: inv ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uScrollSpeed: { value: scrollSpeed },
      uTwist: { value: twist },
      uIntensity: { value: intensity },
      uInvertCore: { value: inv ? 1.0 : 0.0 },
      uColorCore: { value: new THREE.Color(palette.core) },
      uColorMain: { value: new THREE.Color(palette.main) },
      uColorSub: { value: new THREE.Color(palette.sub) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScrollSpeed;
      uniform float uTwist;
      uniform float uIntensity;
      uniform float uInvertCore;
      uniform vec3 uColorCore;
      uniform vec3 uColorMain;
      uniform vec3 uColorSub;

      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      ${GLSL_NOISE_CHUNK}

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
        vec2 uv1 = vec2(vUv.x * 5.0 + vUv.y * uTwist, vUv.y * 2.5 - uTime * uScrollSpeed);
        vec2 uv2 = vec2(vUv.x * 9.0 - vUv.y * uTwist * 0.5, vUv.y * 4.0 - uTime * uScrollSpeed * 1.4);
        float n = fbm(uv1) * 0.65 + fbm(uv2) * 0.45;

        // 上下端を滑らかに消す
        float vFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.76, 1.0, vUv.y));
        // 縦ストライプ光条
        float stripe = smoothstep(0.28, 0.85, n);

        vec3 col;
        float alpha;
        if (uInvertCore > 0.5) {
          float rim = pow(1.0 - ndotv, 1.5);
          col = mix(uColorCore, uColorMain * uIntensity, clamp(rim + stripe * 0.65, 0.0, 1.0));
          col += uColorSub * rim * 1.5;
          alpha = (0.32 + stripe * 0.58) * vFade * uOpacity;
        } else {
          col = mix(uColorSub, uColorMain, stripe);
          col = mix(col, uColorCore, pow(ndotv, 2.2) * stripe * 0.58);
          col *= uIntensity;
          alpha = stripe * (0.25 + ndotv * 0.50) * vFade * uOpacity;
        }

        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 8. GPU 3Dパーティクル（Points）シェーダー（ソフトグロー／星スパーク切替対応） */
function createParticleShaderMaterial(opts = {}) {
  const { shape = 0, intensity = 1.65, blending = THREE.AdditiveBlending } = opts;
  // shape: 0 = ソフトグロー丸, 1 = 十字星スパーク, 2 = 中空リング泡
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending,
    uniforms: {
      uOpacity: { value: 1.0 },
      uIntensity: { value: intensity },
      uShape: { value: shape },
      uPixelRatio: { value: Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPosition.z, 0.5);
        gl_PointSize = clamp(aSize * uPixelRatio * (240.0 / dist), 1.5, 68.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uShape;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float mask = 0.0;
        if (uShape < 0.5) {
          // ソフトグロー丸（中心白熱＋滑らかな減衰）
          mask = pow(1.0 - r, 2.1);
        } else if (uShape < 1.5) {
          // シャープな4方向星形スパーク
          float crossStar = exp(-abs(p.x) * 8.0) * exp(-abs(p.y) * 2.2)
                          + exp(-abs(p.y) * 8.0) * exp(-abs(p.x) * 2.2);
          float core = exp(-r * r * 6.5);
          mask = clamp(crossStar * 0.75 + core, 0.0, 1.0) * (1.0 - smoothstep(0.8, 1.0, r));
        } else {
          // 水しぶき・泡リング
          float ring = exp(-pow((r - 0.65) * 6.5, 2.0));
          float fill = (1.0 - r) * 0.35;
          mask = clamp(ring + fill, 0.0, 1.0);
        }

        float alpha = clamp(mask * vAlpha * uOpacity, 0.0, 0.88);
        if (alpha <= 0.004) discard;

        vec3 col = mix(vColor, vec3(1.0), pow(mask, 3.0) * 0.30) * uIntensity;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// 3D ジオメトリ生成ヘルパー
// ---------------------------------------------------------------------------

/** 立体的な3D弧状斬撃リボンジオメトリ（曲率付き・刃先テーパー） */
function createSlashArcGeometry(radius = 1.9, arcAngle = Math.PI * 0.78, width = 0.65, segs = 28) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const angle = (u - 0.5) * arcAngle;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    // 両端に向かって細くなり、中央が一番厚い三日月形
    const w = width * (0.18 + 0.82 * Math.sin(u * Math.PI));
    // わずかな3Dうねり
    const zLift = Math.sin(u * Math.PI) * 0.16;

    const rInner = radius - w * 0.55;
    const rOuter = radius + w * 0.45;

    positions.push(cosA * rInner, sinA * rInner, -zLift * 0.35);
    uvs.push(u, 0);

    positions.push(cosA * rOuter, sinA * rOuter, zLift);
    uvs.push(u, 1);

    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 螺旋エネルギーリボンジオメトリ（Y軸 0→1 方向に巻き上がる） */
function createHelixRibbonGeometry(radius = 0.55, turns = 2.6, width = 0.22, segs = 44) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * Math.PI * 2 * turns;
    const r = radius * (0.45 + 0.65 * Math.sin(u * Math.PI * 0.85 + 0.2));
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    const hw = width * 0.5 * Math.sin(u * Math.PI);

    positions.push(cx - nx * hw, u, cz - nz * hw);
    uvs.push(0, u);
    positions.push(cx + nx * hw, u, cz + nz * hw);
    uvs.push(1, u);

    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2);
      indices.push(b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 2点間のジグザグ稲妻ボルトの頂点配列を構築（TubeGeometry / Line 用） */
function buildLightningPoints(from, to, segments = 12, jitter = 0.45) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = Math.max(dir.length(), 0.01);
  dir.divideScalar(len);

  const upRef = Math.abs(dir.y) > 0.9 ? RIGHT_AXIS : UP_AXIS;
  const sideA = new THREE.Vector3().crossVectors(dir, upRef).normalize();
  const sideB = new THREE.Vector3().crossVectors(dir, sideA).normalize();

  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = new THREE.Vector3().lerpVectors(from, to, t);
    if (i > 0 && i < segments) {
      const env = Math.sin(t * Math.PI);
      const offA = (Math.random() - 0.5) * 2 * jitter * env;
      const offB = (Math.random() - 0.5) * 2 * jitter * env;
      p.addScaledVector(sideA, offA);
      p.addScaledVector(sideB, offB);
    }
    pts.push(p);
  }
  return pts;
}

/** 共有リソースを傷つけずに Object3D 配下のジオメトリ＆マテリアルを重複なく確実に解放 */
function disposeObjectTree(root) {
  if (!root) return;
  const disposedGeos = new Set();
  const disposedMats = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !obj.geometry.userData?.__vfxShared && !disposedGeos.has(obj.geometry)) {
      disposedGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !m.userData?.__vfxShared && !disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 汎用 GPU パーティクルクラウドビルダー（1回のドローコールで高速描画）
// ---------------------------------------------------------------------------
function createParticleCloud({
  count,
  palette,
  shape = 0,
  intensity = 1.7,
  blending = THREE.AdditiveBlending,
  initParticle,
}) {
  const safeCount = Math.max(1, Math.floor(count));
  const positions = new Float32Array(safeCount * 3);
  const sizes = new Float32Array(safeCount);
  const alphas = new Float32Array(safeCount);
  const colors = new Float32Array(safeCount * 3);
  const velocities = new Float32Array(safeCount * 3);
  const meta = new Float32Array(safeCount * 4); // [ageOffset, lifeScale, baseSize, extra]

  const cCore = new THREE.Color(palette.invertCore ? 0xf5d0fe : palette.core);
  const cMain = new THREE.Color(palette.main);
  const cSub = new THREE.Color(palette.sub);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < safeCount; i++) {
    const r = Math.random();
    if (r < 0.25) tmpCol.copy(cCore);
    else if (r < 0.72) tmpCol.copy(cMain);
    else tmpCol.copy(cSub);

    const state = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.35,
      alpha: 1.0,
      delay: 0,
      life: 1.0,
      extra: Math.random(),
      color: tmpCol,
    };
    initParticle(i, safeCount, state);

    const i3 = i * 3;
    const i4 = i * 4;
    positions[i3] = state.x;
    positions[i3 + 1] = state.y;
    positions[i3 + 2] = state.z;
    velocities[i3] = state.vx;
    velocities[i3 + 1] = state.vy;
    velocities[i3 + 2] = state.vz;
    sizes[i] = state.size;
    alphas[i] = state.alpha;
    colors[i3] = state.color.r;
    colors[i3 + 1] = state.color.g;
    colors[i3 + 2] = state.color.b;
    meta[i4] = state.delay;
    meta[i4 + 1] = Math.max(0.08, state.life);
    meta[i4 + 2] = state.size;
    meta[i4 + 3] = state.extra;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const colorAttr = new THREE.BufferAttribute(colors, 3);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("aSize", sizeAttr);
  geometry.setAttribute("aAlpha", alphaAttr);
  geometry.setAttribute("aColor", colorAttr);

  const material = createParticleShaderMaterial({ shape, intensity, blending });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    geometry,
    material,
    count: safeCount,
    positions,
    velocities,
    sizes,
    alphas,
    meta,
    posAttr,
    sizeAttr,
    alphaAttr,
  };
}

// ---------------------------------------------------------------------------
// メインクラス: VFXSystem
// ---------------------------------------------------------------------------
export class VFXSystem {
  constructor(sceneRoot, options = {}) {
    if (!sceneRoot) {
      throw new Error("VFXSystem requires a valid THREE.Object3D / THREE.Scene as sceneRoot.");
    }
    this.sceneRoot = sceneRoot;
    this.lowPowerMode = Boolean(options.lowPowerMode);
    this.reduceMotion = Boolean(options.reduceMotion);

    this._vfxRoot = new THREE.Group();
    this._vfxRoot.name = "VFXSystemRoot";
    this.sceneRoot.add(this._vfxRoot);

    this._activeEffects = [];
    this._dummy = new THREE.Object3D();
    this._disposed = false;

    this._initSharedGeometries();
  }

  _initSharedGeometries() {
    // 毎回のエフェクト生成で使い回す共有ジオメトリ群（GCスパイク防止）
    const markShared = (geo) => {
      geo.userData.__vfxShared = true;
      return geo;
    };

    // 円柱：Y軸 0..1 に配置して先端伸長・向き合わせを容易にする
    const beamCyl = new THREE.CylinderGeometry(1, 1, 1, 20, 16, true);
    beamCyl.translate(0, 0.5, 0);

    const beamCylLow = new THREE.CylinderGeometry(1, 1, 1, 12, 8, true);
    beamCylLow.translate(0, 0.5, 0);

    // 竜巻・暴風用の円錐（根元細く・先端広がる）
    const vortexCone = new THREE.CylinderGeometry(1.5, 0.22, 1, 24, 14, true);
    vortexCone.translate(0, 0.5, 0);

    // 氷槍・クリスタル柱（Y軸向き、先端尖り）
    const iceSpear = new THREE.ConeGeometry(0.18, 1.4, 6);
    iceSpear.rotateX(Math.PI * 0.5); // +Z方向へ尖らせる

    // 牙（噛みつき用コーン）
    const fangCone = new THREE.ConeGeometry(0.16, 0.78, 5);

    // 風刃カッター（薄い菱形ブレード）
    const windBlade = new THREE.OctahedronGeometry(0.42, 0);
    windBlade.scale(1.6, 0.14, 0.7);

    // 破片・岩石・結晶片
    const shard = new THREE.OctahedronGeometry(0.22, 0);

    // バリア半球ドーム
    const domeGeo = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const domeGeoLow = new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);

    this._shared = {
      beamCyl: markShared(beamCyl),
      beamCylLow: markShared(beamCylLow),
      vortexCone: markShared(vortexCone),
      sphere: markShared(new THREE.SphereGeometry(1, 22, 16)),
      sphereLow: markShared(new THREE.SphereGeometry(1, 12, 10)),
      plane: markShared(new THREE.PlaneGeometry(2, 2)),
      ringFlat: markShared(new THREE.PlaneGeometry(2, 2)),
      slashArc: markShared(createSlashArcGeometry(1.9, Math.PI * 0.78, 0.68, 26)),
      tailArc: markShared(createSlashArcGeometry(2.55, Math.PI * 1.48, 0.85, 36)),
      helixRibbon: markShared(createHelixRibbonGeometry(0.55, 2.6, 0.24, 42)),
      iceSpear: markShared(iceSpear),
      fangCone: markShared(fangCone),
      windBlade: markShared(windBlade),
      shard: markShared(shard),
      dome: markShared(domeGeo),
      domeLow: markShared(domeGeoLow),
      pillarCyl: markShared(beamCyl),
      torusThin: markShared(new THREE.TorusGeometry(1, 0.045, 8, 32)),
      crystalCol: markShared(new THREE.ConeGeometry(0.45, 2.8, 6)),
    };
  }

  setQuality({ lowPowerMode, reduceMotion } = {}) {
    if (typeof lowPowerMode === "boolean") {
      this.lowPowerMode = lowPowerMode;
    }
    if (typeof reduceMotion === "boolean") {
      this.reduceMotion = reduceMotion;
    }
  }

  _countScale() {
    return this.lowPowerMode ? 0.45 : 1.0;
  }

  _flashScale() {
    return this.reduceMotion ? 0.52 : 1.0;
  }

  _registerEffect(effect) {
    if (this._disposed) {
      effect.dispose?.();
      return null;
    }
    const maxEffects = this.lowPowerMode ? 22 : 52;
    while (this._activeEffects.length >= maxEffects) {
      const oldest = this._activeEffects.shift();
      this._removeEffect(oldest);
    }
    this._vfxRoot.add(effect.group);
    this._activeEffects.push(effect);
    return effect;
  }

  _removeEffect(effect) {
    if (!effect) return;
    if (effect.group && effect.group.parent) {
      effect.group.parent.remove(effect.group);
    }
    try {
      effect.dispose?.();
    } catch {
      // 安全ガード
    }
  }

  // =========================================================================
  // 1. playBreath: 口元チャージ球＋ノイズスクロールGLSLビーム／属性固有演出＋進行粒子＋着弾爆発
  // =========================================================================
  playBreath({
    fromPos,
    fromPosProvider = null,
    toPos,
    element = "fire",
    isUltimate = false,
    duration = 0.85,
    skipImpactBurst = false,
  } = {}) {
    if (this._disposed) return;

    const hasFromProvider = typeof fromPosProvider === "function";
    const readProviderPos = () => {
      if (!hasFromProvider) return null;
      try {
        const provided = fromPosProvider();
        if (
          provided &&
          typeof provided === "object" &&
          Number.isFinite(provided.x) &&
          Number.isFinite(provided.y) &&
          Number.isFinite(provided.z)
        ) {
          return provided;
        }
      } catch {
        // プロバイダ取得失敗時は直前位置へフォールバック
      }
      return null;
    };

    const initialProvided = readProviderPos();
    const start = initialProvided ? toVec3(initialProvided, 2.0) : toVec3(fromPos, 2.0);
    const end = toVec3(toPos, 1.5);
    const prevStart = start.clone();
    const startDelta = new THREE.Vector3();
    const delta = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, 1);
    const quatY = new THREE.Quaternion();
    const quatZ = new THREE.Quaternion();
    const basisA = new THREE.Vector3(1, 0, 0);
    const basisB = new THREE.Vector3(0, 1, 0);
    const passEnd = new THREE.Vector3();
    let dist = 1.2;
    let beamDist = 1.2;

    const syncBeamGeometryFrame = () => {
      delta.subVectors(end, start);
      const rawLen = delta.length();
      dist = Math.max(rawLen, 1.2);
      if (rawLen > 1e-4) {
        dir.copy(delta).divideScalar(rawLen);
      }
      // 攻撃ミス時はターゲットを通り抜けて奥へ駆け抜ける長さにする
      beamDist = skipImpactBurst ? dist * 1.42 : dist;
      passEnd.copy(start).addScaledVector(dir, beamDist);
      quatY.setFromUnitVectors(UP_AXIS, dir);
      quatZ.setFromUnitVectors(FORWARD_AXIS, dir);

      const upRef = Math.abs(dir.y) > 0.9 ? RIGHT_AXIS : UP_AXIS;
      basisA.crossVectors(dir, upRef).normalize();
      basisB.crossVectors(dir, basisA).normalize();
    };
    syncBeamGeometryFrame();

    const palette = getPalette(element);
    const elKey = (element || "fire").toLowerCase();
    // 必殺奥義時でも3Dドラゴンとダメージ数字が白飛びで見えなくならないシネマティック比率
    const ultMul = isUltimate ? 1.32 : 1.0;
    const totalDur = Math.max(0.45, duration);
    const chargeEnd = 0.22; // 0..22%: 口元チャージ
    const impactAt = 0.34;  // 34%: 着弾爆発トリガー

    const group = new THREE.Group();
    group.name = `VFX_Breath_${elKey}`;

    // --- (A) 口元チャージ球 + 発射ゲートリング ---
    const chargeMat = createOrbChargeShaderMaterial(palette, {
      intensity: (isUltimate ? 1.75 : 1.45) * this._flashScale(),
      displace: 0.14,
      speed: 7.5,
    });
    const chargeMesh = new THREE.Mesh(
      this.lowPowerMode ? this._shared.sphereLow : this._shared.sphere,
      chargeMat
    );
    chargeMesh.position.copy(start);
    group.add(chargeMesh);

    const muzzleRingMat = createShockwaveRingShaderMaterial(palette, {
      intensity: 1.4 * this._flashScale(),
      ringWidth: 0.26,
      streakCount: 16,
    });
    const muzzleRing = new THREE.Mesh(this._shared.ringFlat, muzzleRingMat);
    muzzleRing.position.copy(start).addScaledVector(dir, 0.25);
    muzzleRing.quaternion.copy(quatZ);
    group.add(muzzleRing);

    // --- (B) メインビーム（属性ごとに太さ・渦・シェーダー調整） ---
    const beamGroup = new THREE.Group();
    beamGroup.position.copy(start);
    beamGroup.quaternion.copy(quatY);
    group.add(beamGroup);

    const cylGeo = this.lowPowerMode ? this._shared.beamCylLow : this._shared.beamCyl;
    const baseRadius = (elKey === "light" ? 0.48 : elKey === "wind" ? 0.38 : 0.42) * ultMul;

    const coreBeamMat = createBeamShaderMaterial(palette, {
      scrollSpeed: elKey === "thunder" ? 11.0 : elKey === "light" ? 8.5 : 6.8,
      twist: elKey === "water" || elKey === "wind" ? 5.2 : 2.8,
      intensity: (isUltimate ? 1.72 : 1.42) * this._flashScale(),
      isOuter: false,
    });
    const coreBeam = new THREE.Mesh(cylGeo, coreBeamMat);
    coreBeam.scale.set(baseRadius, beamDist, baseRadius);
    beamGroup.add(coreBeam);

    let outerBeam = null;
    let outerBeamMat = null;
    if (!this.lowPowerMode || isUltimate) {
      outerBeamMat = createBeamShaderMaterial(palette, {
        scrollSpeed: elKey === "fire" ? 8.5 : 7.0,
        twist: elKey === "wind" ? -6.5 : -3.8,
        intensity: 1.22 * this._flashScale(),
        isOuter: true,
      });
      const outerGeo = elKey === "wind" ? this._shared.vortexCone : cylGeo;
      outerBeam = new THREE.Mesh(outerGeo, outerBeamMat);
      outerBeam.scale.set(
        baseRadius * (elKey === "wind" ? 1.38 : 1.6),
        beamDist,
        baseRadius * (elKey === "wind" ? 1.38 : 1.6)
      );
      beamGroup.add(outerBeam);
    }

    // --- (C) 属性専用 3D ギミック ---
    const extraUpdaters = [];
    const disposableExtras = [];

    if (elKey === "fire") {
      // 炎流：螺旋炎リボン＋燃え盛る火球群（InstancedMesh）
      const ribbonMat = createBeamShaderMaterial(palette, {
        scrollSpeed: 9.0,
        twist: 4.0,
        intensity: 1.45 * this._flashScale(),
        isOuter: true,
      });
      const ribbon = new THREE.Mesh(this._shared.helixRibbon, ribbonMat);
      ribbon.scale.set(baseRadius * 2.0, beamDist, baseRadius * 2.0);
      beamGroup.add(ribbon);

      const fireBallCount = Math.max(6, Math.floor((isUltimate ? 18 : 11) * this._countScale()));
      const fbMat = new THREE.MeshBasicMaterial({
        color: palette.sub,
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const fbInst = new THREE.InstancedMesh(this._shared.shard, fbMat, fireBallCount);
      fbInst.frustumCulled = false;
      beamGroup.add(fbInst);

      const seeds = Array.from({ length: fireBallCount }, (_, i) => ({
        phase: i / fireBallCount,
        radius: baseRadius * (0.85 + Math.random() * 1.15),
        angle: Math.random() * Math.PI * 2,
        scale: (0.42 + Math.random() * 0.5) * ultMul,
      }));

      extraUpdaters.push((t, elapsed, beamActive, widthShrink, tailProgress) => {
        const reach = clamp01((t - 0.14) / 0.24);
        ribbon.scale.set(baseRadius * 2.0 * widthShrink, beamDist, baseRadius * 2.0 * widthShrink);
        ribbonMat.uniforms.uTime.value = elapsed;
        ribbonMat.uniforms.uProgress.value = reach;
        ribbonMat.uniforms.uTailProgress.value = tailProgress;
        ribbonMat.uniforms.uOpacity.value = beamActive * 0.72;
        ribbon.rotation.y = elapsed * 11.0;

        fbMat.opacity = beamActive * 0.62;
        for (let i = 0; i < fireBallCount; i++) {
          const s = seeds[i];
          const prog = (elapsed * 2.8 + s.phase) % 1.0;
          const visibleSpan = prog <= reach && prog >= tailProgress;
          const a = s.angle + prog * 10.0;
          const rad = s.radius * (0.5 + 0.6 * prog);
          this._dummy.position.set(Math.cos(a) * rad, prog * beamDist, Math.sin(a) * rad);
          this._dummy.rotation.set(elapsed * 5 + i, elapsed * 7, i);
          const sc = visibleSpan ? s.scale * Math.sin(prog * Math.PI) * beamActive : 0.001;
          this._dummy.scale.setScalar(Math.max(0.001, sc));
          this._dummy.updateMatrix();
          fbInst.setMatrixAt(i, this._dummy.matrix);
        }
        fbInst.instanceMatrix.needsUpdate = true;
      });
    } else if (elKey === "water") {
      // 水流：二重螺旋の水龍リボン＋泡リング
      const rMat1 = createBeamShaderMaterial(palette, {
        scrollSpeed: 8.0,
        twist: 5.0,
        intensity: 1.32 * this._flashScale(),
        isOuter: true,
      });
      const r1 = new THREE.Mesh(this._shared.helixRibbon, rMat1);
      r1.scale.set(baseRadius * 1.9, beamDist, baseRadius * 1.9);
      beamGroup.add(r1);

      const r2 = new THREE.Mesh(this._shared.helixRibbon, rMat1);
      r2.scale.set(baseRadius * 2.15, beamDist, baseRadius * 2.15);
      r2.rotation.y = Math.PI;
      beamGroup.add(r2);

      extraUpdaters.push((t, elapsed, beamActive, widthShrink, tailProgress) => {
        r1.scale.set(baseRadius * 1.9 * widthShrink, beamDist, baseRadius * 1.9 * widthShrink);
        r2.scale.set(baseRadius * 2.15 * widthShrink, beamDist, baseRadius * 2.15 * widthShrink);
        rMat1.uniforms.uTime.value = elapsed;
        rMat1.uniforms.uProgress.value = clamp01((t - 0.14) / 0.24);
        rMat1.uniforms.uTailProgress.value = tailProgress;
        rMat1.uniforms.uOpacity.value = beamActive * 0.66;
        r1.rotation.y = elapsed * 8.5;
        r2.rotation.y = Math.PI - elapsed * 7.5;
      });
    } else if (elKey === "ice") {
      // 氷槍群：鋭いクリスタル氷槍（InstancedMesh）がフォーメーション展開→連射
      const spearCount = Math.max(8, Math.floor((isUltimate ? 28 : 16) * this._countScale()));
      const spearMat = new THREE.MeshBasicMaterial({
        color: palette.main,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spears = new THREE.InstancedMesh(this._shared.iceSpear, spearMat, spearCount);
      spears.frustumCulled = false;
      group.add(spears);

      const spearData = Array.from({ length: spearCount }, (_, i) => {
        const ringA = (i / spearCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const rad = (0.55 + Math.random() * 1.1) * ultMul;
        return {
          ringA,
          rad,
          endJitter: new THREE.Vector3(
            (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 1.1,
            (Math.random() - 0.5) * 1.2
          ),
          launchAt: 0.14 + (i / spearCount) * 0.34,
          flightDur: 0.24 + Math.random() * 0.12,
          scale: (0.65 + Math.random() * 0.55) * ultMul,
        };
      });

      const tmpPos = new THREE.Vector3();
      const tmpStart = new THREE.Vector3();
      const tmpEnd = new THREE.Vector3();

      extraUpdaters.push((t, elapsed) => {
        const fadeOut = 1.0 - smoothstepJS(skipImpactBurst ? 0.68 : 0.8, 1.0, t);
        spearMat.opacity = 0.68 * fadeOut;

        for (let i = 0; i < spearCount; i++) {
          const sd = spearData[i];
          tmpStart
            .copy(start)
            .addScaledVector(basisA, Math.cos(sd.ringA) * sd.rad)
            .addScaledVector(basisB, Math.sin(sd.ringA) * sd.rad);
          tmpEnd.copy(skipImpactBurst ? passEnd : end).add(sd.endJitter);

          let sc = 0.001;
          if (t < sd.launchAt) {
            // 口元周囲で氷槍が結晶化・チャージ
            const formT = clamp01(t / sd.launchAt);
            tmpPos.copy(tmpStart).addScaledVector(dir, -0.4 * (1 - formT));
            sc = sd.scale * easeOutBack(formT);
          } else {
            const flyT = clamp01((t - sd.launchAt) / sd.flightDur);
            tmpPos.lerpVectors(tmpStart, tmpEnd, easeInQuad(flyT));
            sc = sd.scale * (flyT >= 1.0 ? (skipImpactBurst ? 0.001 : 0.78 * fadeOut) : 1.0);
          }

          this._dummy.position.copy(tmpPos);
          this._dummy.quaternion.copy(quatZ);
          this._dummy.rotateZ(elapsed * 4.0 + i);
          this._dummy.scale.set(sc * 0.75, sc * 0.75, sc * 1.35);
          this._dummy.updateMatrix();
          spears.setMatrixAt(i, this._dummy.matrix);
        }
        spears.instanceMatrix.needsUpdate = true;
      });
    } else if (elKey === "thunder") {
      // 落雷アーク：3Dジグザグ稲妻チューブ複数本を定期リビルド
      const boltCount = this.lowPowerMode ? 2 : isUltimate ? 5 : 3;
      const boltMats = [];
      const boltMeshes = [];

      for (let i = 0; i < boltCount; i++) {
        const isMain = i === 0;
        const bMat = new THREE.MeshBasicMaterial({
          color: isMain ? palette.core : i % 2 === 1 ? palette.main : palette.sub,
          transparent: true,
          opacity: 0.74,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const pts = buildLightningPoints(start, skipImpactBurst ? passEnd : end, 11, (isMain ? 0.42 : 0.9) * ultMul);
        const curve = new THREE.CatmullRomCurve3(pts);
        const geo = new THREE.TubeGeometry(curve, 22, (isMain ? 0.12 : 0.06) * ultMul, 5, false);
        const mesh = new THREE.Mesh(geo, bMat);
        group.add(mesh);
        boltMats.push(bMat);
        boltMeshes.push({ mesh, isMain });
      }

      let lastJitterTime = -1;
      const lastBoltStart = start.clone();
      const curStartVec = new THREE.Vector3();
      const curEndVec = new THREE.Vector3();
      const jitterInterval = this.reduceMotion ? 0.14 : 0.055;

      extraUpdaters.push((t, elapsed, beamActive, _widthShrink, tailProgress) => {
        const needsRebuild =
          beamActive > 0.05 &&
          (elapsed - lastJitterTime >= jitterInterval ||
            (hasFromProvider && start.distanceToSquared(lastBoltStart) > 0.015));

        const targetEnd = skipImpactBurst ? passEnd : end;
        const reach = clamp01((t - 0.14) / 0.22);
        curStartVec.lerpVectors(start, targetEnd, skipImpactBurst ? clamp01(tailProgress) : 0);
        curEndVec.lerpVectors(start, targetEnd, reach);
        const spanValid = curStartVec.distanceToSquared(curEndVec) > 0.04 && reach > (skipImpactBurst ? tailProgress : 0);

        if (needsRebuild && spanValid) {
          lastJitterTime = elapsed;
          lastBoltStart.copy(start);
          for (const b of boltMeshes) {
            const oldGeo = b.mesh.geometry;
            const pts = buildLightningPoints(curStartVec, curEndVec, 11, (b.isMain ? 0.45 : 0.95) * ultMul);
            const curve = new THREE.CatmullRomCurve3(pts);
            b.mesh.geometry = new THREE.TubeGeometry(
              curve,
              20,
              (b.isMain ? 0.13 : 0.065) * ultMul,
              5,
              false
            );
            oldGeo.dispose();
          }
        }
        const flicker = this.reduceMotion ? 0.85 : 0.68 + Math.random() * 0.3;
        for (let i = 0; i < boltMats.length; i++) {
          boltMeshes[i].mesh.visible = spanValid && beamActive > 0.01;
          boltMats[i].opacity = clamp01(beamActive * flicker * 0.74 * this._flashScale());
        }
      });
    } else if (elKey === "wind") {
      // 暴風渦：高速回転しながら飛ぶ風刃カッター群（InstancedMesh）
      const bladeCount = Math.max(8, Math.floor((isUltimate ? 22 : 14) * this._countScale()));
      const bladeMat = new THREE.MeshBasicMaterial({
        color: palette.sub,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const blades = new THREE.InstancedMesh(this._shared.windBlade, bladeMat, bladeCount);
      blades.frustumCulled = false;
      beamGroup.add(blades);

      const bSeeds = Array.from({ length: bladeCount }, (_, i) => ({
        phase: i / bladeCount,
        angle: (i / bladeCount) * Math.PI * 2,
        scale: (0.6 + Math.random() * 0.5) * ultMul,
      }));

      extraUpdaters.push((t, elapsed, beamActive, _widthShrink, tailProgress) => {
        const reach = clamp01((t - 0.12) / 0.24);
        bladeMat.opacity = beamActive * 0.62;
        for (let i = 0; i < bladeCount; i++) {
          const s = bSeeds[i];
          const p = (elapsed * 2.6 + s.phase) % 1.0;
          const visibleSpan = p <= reach && p >= tailProgress;
          const r = (0.35 + p * 1.35) * ultMul;
          const a = s.angle + p * 14.0;
          this._dummy.position.set(Math.cos(a) * r, p * beamDist, Math.sin(a) * r);
          this._dummy.rotation.set(elapsed * 12 + i, a, elapsed * 9);
          const sc = visibleSpan ? s.scale * Math.sin(p * Math.PI) * beamActive : 0.001;
          this._dummy.scale.setScalar(Math.max(0.001, sc));
          this._dummy.updateMatrix();
          blades.setMatrixAt(i, this._dummy.matrix);
        }
        blades.instanceMatrix.needsUpdate = true;
      });
    } else if (elKey === "light") {
      // 聖光柱：ビーム軸上に並ぶ聖光リングゲート（3〜5枚）
      const gateCount = this.lowPowerMode ? 2 : isUltimate ? 5 : 3;
      const gates = [];
      for (let i = 0; i < gateCount; i++) {
        const gMat = createMagicCircleShaderMaterial(palette, {
          spinSpeed: (i % 2 === 0 ? 1 : -1) * 2.2,
          stars: 6.0,
          intensity: 1.38 * this._flashScale(),
        });
        const gMesh = new THREE.Mesh(this._shared.ringFlat, gMat);
        const frac = 0.14 + (i / Math.max(1, gateCount - 1)) * 0.65;
        gMesh.position.set(0, beamDist * frac, 0);
        gMesh.rotation.x = Math.PI * 0.5;
        beamGroup.add(gMesh);
        gates.push({ mesh: gMesh, mat: gMat, frac, baseScale: (0.85 + i * 0.18) * ultMul });
      }
      extraUpdaters.push((t, elapsed, beamActive, _widthShrink, tailProgress) => {
        for (const g of gates) {
          g.mesh.position.set(0, beamDist * g.frac, 0);
          g.mat.uniforms.uTime.value = elapsed;
          const appear = clamp01((t - 0.12 - g.frac * 0.18) / 0.14);
          const tailFade = skipImpactBurst
            ? 1.0 - smoothstepJS(g.frac - 0.08, g.frac + 0.12, tailProgress)
            : 1.0;
          const sc = g.baseScale * easeOutBack(appear);
          g.mesh.scale.setScalar(Math.max(0.001, sc));
          g.mat.uniforms.uOpacity.value = beamActive * appear * tailFade * 0.7;
        }
      });
    } else if (elKey === "dark") {
      // 闇の波動：逆回転する歪みエネルギーオーブ群＋波動リング
      const orbCount = Math.max(6, Math.floor((isUltimate ? 16 : 10) * this._countScale()));
      const orbMat = new THREE.MeshBasicMaterial({
        color: palette.sub,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const orbs = new THREE.InstancedMesh(this._shared.sphereLow, orbMat, orbCount);
      orbs.frustumCulled = false;
      beamGroup.add(orbs);

      const oSeeds = Array.from({ length: orbCount }, (_, i) => ({
        phase: i / orbCount,
        angle: (i / orbCount) * Math.PI * 2,
        rad: (0.55 + Math.random() * 0.8) * ultMul,
        scale: (0.15 + Math.random() * 0.18) * ultMul,
      }));

      extraUpdaters.push((t, elapsed, beamActive, _widthShrink, tailProgress) => {
        const reach = clamp01((t - 0.12) / 0.24);
        orbMat.opacity = beamActive * 0.68;
        for (let i = 0; i < orbCount; i++) {
          const s = oSeeds[i];
          const p = (elapsed * 2.2 + s.phase) % 1.0;
          const visibleSpan = p <= reach && p >= tailProgress;
          const a = s.angle - p * 12.0;
          this._dummy.position.set(Math.cos(a) * s.rad, p * beamDist, Math.sin(a) * s.rad);
          const sc = visibleSpan ? s.scale * Math.sin(p * Math.PI) * beamActive : 0.001;
          this._dummy.scale.setScalar(Math.max(0.001, sc));
          this._dummy.updateMatrix();
          orbs.setMatrixAt(i, this._dummy.matrix);
        }
        orbs.instanceMatrix.needsUpdate = true;
      });
    }

    // --- (D) 進行ストリームパーティクル（口元吸引 → ビーム並走スパーク） ---
    const pCount = Math.max(24, Math.floor((isUltimate ? 130 : 75) * this._countScale()));
    const streamLaunched = new Uint8Array(pCount);
    const streamSpeeds = new Float32Array(pCount);
    const streamJitter = new Float32Array(pCount * 3);

    const pShape = elKey === "water" ? 2 : elKey === "thunder" || elKey === "light" ? 1 : 0;
    const cloud = createParticleCloud({
      count: pCount,
      palette,
      shape: pShape,
      intensity: 1.32 * this._flashScale(),
      initParticle: (i, n, st) => {
        const isInward = i < n * 0.28;
        const a = Math.random() * Math.PI * 2;
        if (isInward) {
          // チャージ時に口元へ吸い込まれる粒子
          const rad = (1.0 + Math.random() * 1.25) * ultMul;
          st.x = start.x + basisA.x * Math.cos(a) * rad + basisB.x * Math.sin(a) * rad;
          st.y = start.y + basisA.y * Math.cos(a) * rad + basisB.y * Math.sin(a) * rad;
          st.z = start.z + basisA.z * Math.cos(a) * rad + basisB.z * Math.sin(a) * rad;
          st.vx = (start.x - st.x) * 4.5;
          st.vy = (start.y - st.y) * 4.5;
          st.vz = (start.z - st.z) * 4.5;
          st.size = (0.24 + Math.random() * 0.3) * ultMul;
          st.delay = 0;
          st.life = chargeEnd + 0.08;
          st.extra = 0; // inward flag
        } else {
          // ビームに沿って螺旋飛翔する粒子
          const rad = (0.22 + Math.random() * 0.78) * ultMul;
          st.x = start.x + basisA.x * Math.cos(a) * rad + basisB.x * Math.sin(a) * rad;
          st.y = start.y + basisA.y * Math.cos(a) * rad + basisB.y * Math.sin(a) * rad;
          st.z = start.z + basisA.z * Math.cos(a) * rad + basisB.z * Math.sin(a) * rad;
          const speed =
            (beamDist / Math.max(0.28, totalDur * 0.52)) * (0.75 + Math.random() * 0.65);
          const jx = (Math.random() - 0.5) * 1.6;
          const jy = (Math.random() - 0.5) * 1.6;
          const jz = (Math.random() - 0.5) * 1.6;
          streamSpeeds[i] = speed;
          streamJitter[i * 3] = jx;
          streamJitter[i * 3 + 1] = jy;
          streamJitter[i * 3 + 2] = jz;
          st.vx = dir.x * speed + jx;
          st.vy = dir.y * speed + jy;
          st.vz = dir.z * speed + jz;
          st.size = (0.26 + Math.random() * 0.38) * ultMul;
          st.delay = 0.14 + Math.random() * 0.32;
          st.life = 0.42 + Math.random() * 0.34;
          st.extra = 1; // stream flag
        }
      },
    });
    group.add(cloud.points);

    // --- (E) 動的照明（lowPowerMode・攻撃ミス時 skipImpactBurst では省略） ---
    let beamLight = null;
    if (!this.lowPowerMode && !skipImpactBurst) {
      beamLight = new THREE.PointLight(palette.light, 0, 13, 1.8);
      beamLight.position.copy(start);
      group.add(beamLight);
    }

    let impactTriggered = false;

    const effect = {
      elapsed: 0,
      duration: totalDur,
      group,
      update: (dt, t, elapsed) => {
        // 0. fromPosProvider が指定されていれば毎フレーム最新の口位置へ追従
        prevStart.copy(start);
        if (hasFromProvider) {
          const provided = readProviderPos();
          if (provided) {
            start.set(provided.x, provided.y, provided.z);
          }
        }
        startDelta.subVectors(start, prevStart);
        const startMoved = startDelta.lengthSq() > 1e-8;
        if (startMoved) {
          syncBeamGeometryFrame();
        }

        chargeMesh.position.copy(start);
        muzzleRing.position.copy(start).addScaledVector(dir, 0.25);
        muzzleRing.quaternion.copy(quatZ);
        beamGroup.position.copy(start);
        beamGroup.quaternion.copy(quatY);

        // 1. チャージ球アニメーション（白飛び防止のためスケール・不透明度を抑制）
        let chargeScale = 0.001;
        let chargeOpacity = 0;
        if (t < chargeEnd) {
          const ct = t / chargeEnd;
          chargeScale = (0.16 + 0.72 * easeOutBack(ct)) * ultMul;
          chargeOpacity = 0.72;
        } else {
          const ft = (t - chargeEnd) / (1.0 - chargeEnd);
          chargeScale = lerp(0.78 * ultMul, 0.22 * ultMul, easeOutCubic(ft));
          const fadeStart = skipImpactBurst ? 0.34 : 0.62;
          const fadeEnd = skipImpactBurst ? 0.58 : 0.92;
          chargeOpacity = (1.0 - smoothstepJS(fadeStart, fadeEnd, t)) * 0.72;
        }
        chargeMesh.scale.setScalar(Math.max(0.001, chargeScale));
        chargeMat.uniforms.uTime.value = elapsed;
        chargeMat.uniforms.uOpacity.value = chargeOpacity;

        // 口元リング
        const ringT = clamp01((t - 0.12) / 0.42);
        muzzleRingMat.uniforms.uTime.value = elapsed;
        muzzleRingMat.uniforms.uProgress.value = ringT;
        muzzleRingMat.uniforms.uOpacity.value = t >= 0.12 ? (1.0 - ringT) * 0.68 : 0;
        muzzleRing.scale.setScalar(lerp(0.5, 2.0 * ultMul, easeOutCubic(ringT)));

        // 2. ビーム本体伸長＆消滅（ミス時はターゲットを通り抜けて尾が駆け抜ける）
        const beamExtend = skipImpactBurst
          ? clamp01((t - 0.12) / 0.26)
          : clamp01((t - 0.14) / 0.22);
        const tailProgress = skipImpactBurst
          ? clamp01((t - 0.30) / 0.56) * 1.18
          : 0.0;
        const beamFadeIn = smoothstepJS(0.11, 0.19, t);
        const beamFadeOut = 1.0 - smoothstepJS(skipImpactBurst ? 0.66 : 0.72, 0.96, t);
        const beamActive = beamFadeIn * beamFadeOut;

        const widthShrink = lerp(
          skipImpactBurst ? 0.92 : 1.0,
          0.24,
          smoothstepJS(skipImpactBurst ? 0.46 : 0.74, 0.98, t)
        );
        coreBeam.scale.set(baseRadius * widthShrink, beamDist, baseRadius * widthShrink);
        coreBeamMat.uniforms.uTime.value = elapsed;
        coreBeamMat.uniforms.uProgress.value = easeOutCubic(beamExtend);
        coreBeamMat.uniforms.uTailProgress.value = tailProgress;
        coreBeamMat.uniforms.uOpacity.value = beamActive * 0.76;

        if (outerBeam && outerBeamMat) {
          const ow = baseRadius * (elKey === "wind" ? 1.38 : 1.6) * widthShrink;
          outerBeam.scale.set(ow, beamDist, ow);
          outerBeamMat.uniforms.uTime.value = elapsed;
          outerBeamMat.uniforms.uProgress.value = easeOutCubic(beamExtend);
          outerBeamMat.uniforms.uTailProgress.value = tailProgress;
          outerBeamMat.uniforms.uOpacity.value = beamActive * 0.6;
        }

        // 3. 属性専用アップデータ
        for (const fn of extraUpdaters) {
          fn(t, elapsed, beamActive, widthShrink, tailProgress);
        }

        // 4. 着弾爆発トリガー（skipImpactBurst: true のミス時は着弾爆発を起こさない）
        if (!skipImpactBurst && !impactTriggered && t >= impactAt) {
          impactTriggered = true;
          this.playImpactBurst({
            targetPos: end,
            element,
            powerTier: isUltimate ? "large" : "medium",
          });
        }

        // 5. パーティクル更新（口元追従＋発射時の最新方向反映）
        const pos = cloud.positions;
        const vel = cloud.velocities;
        const alp = cloud.alphas;
        const sz = cloud.sizes;
        const meta = cloud.meta;

        for (let i = 0; i < cloud.count; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          const delay = meta[i4];
          const life = meta[i4 + 1];
          const baseSize = meta[i4 + 2];
          const isStream = meta[i4 + 3] >= 0.5;

          const localT = (t - delay) / life;
          if (localT < 0) {
            if (startMoved) {
              pos[i3] += startDelta.x;
              pos[i3 + 1] += startDelta.y;
              pos[i3 + 2] += startDelta.z;
            }
            alp[i] = 0;
            continue;
          }
          if (localT > 1) {
            alp[i] = 0;
            continue;
          }

          if (!isStream && startMoved) {
            // チャージ吸引粒子は口元移動へ追従
            pos[i3] += startDelta.x;
            pos[i3 + 1] += startDelta.y;
            pos[i3 + 2] += startDelta.z;
          } else if (isStream && !streamLaunched[i]) {
            streamLaunched[i] = 1;
            const spd = streamSpeeds[i];
            vel[i3] = dir.x * spd + streamJitter[i3];
            vel[i3 + 1] = dir.y * spd + streamJitter[i3 + 1];
            vel[i3 + 2] = dir.z * spd + streamJitter[i3 + 2];
          }

          pos[i3] += vel[i3] * dt;
          pos[i3 + 1] += vel[i3 + 1] * dt;
          pos[i3 + 2] += vel[i3 + 2] * dt;

          const fade = Math.sin(localT * Math.PI);
          alp[i] = fade * 0.74;
          sz[i] = baseSize * (0.6 + 0.55 * fade);
        }
        cloud.posAttr.needsUpdate = true;
        cloud.alphaAttr.needsUpdate = true;
        cloud.sizeAttr.needsUpdate = true;

        // 6. 動的ライト（口元→着弾点へ移動しながらシネマティック発光）
        if (beamLight) {
          beamLight.position.lerpVectors(start, end, easeOutCubic(beamExtend));
          beamLight.intensity = (isUltimate ? 4.4 : 2.9) * beamActive * this._flashScale();
        }
      },
      dispose: () => {
        for (const d of disposableExtras) d.dispose?.();
        disposeObjectTree(group);
      },
    };

    return this._registerEffect(effect);
  }

  // =========================================================================
  // 2. playMeleeSlash: 立体3D弧状斬撃シェーダー（claw 3本爪／bite 牙衝撃／tail 水平リング）
  // =========================================================================
  playMeleeSlash({ targetPos, element = "fire", style = "claw" } = {}) {
    if (this._disposed) return;

    const center = toVec3(targetPos, 1.5);
    const palette = getPalette(element);
    const slashStyle = (style || "claw").toLowerCase();
    const group = new THREE.Group();
    group.name = `VFX_MeleeSlash_${slashStyle}`;
    group.position.copy(center);

    const updaters = [];
    let duration = 0.52;

    if (slashStyle === "bite") {
      // --- BITE: 上下のエネルギー牙が噛み砕く＋中央クラッシュ衝撃 ---
      duration = 0.55;
      const fangMat = new THREE.MeshBasicMaterial({
        color: palette.invertCore ? palette.sub : palette.core,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const upperJaw = new THREE.Group();
      const lowerJaw = new THREE.Group();
      group.add(upperJaw, lowerJaw);

      const fangCountPerJaw = this.lowPowerMode ? 4 : 6;
      const fangInstUp = new THREE.InstancedMesh(this._shared.fangCone, fangMat, fangCountPerJaw);
      const fangInstLow = new THREE.InstancedMesh(this._shared.fangCone, fangMat, fangCountPerJaw);

      for (let i = 0; i < fangCountPerJaw; i++) {
        const u = i / Math.max(1, fangCountPerJaw - 1) - 0.5; // -0.5..0.5
        const ang = u * Math.PI * 0.95;
        const rx = Math.sin(ang) * 1.15;
        const rz = Math.cos(ang) * 0.95;
        const scaleH = 1.05 - Math.abs(u) * 0.35;

        // 上牙（下向きに尖る）
        this._dummy.position.set(rx, 0, rz);
        this._dummy.rotation.set(Math.PI, 0, u * 0.25);
        this._dummy.scale.set(0.95, scaleH * 1.35, 0.95);
        this._dummy.updateMatrix();
        fangInstUp.setMatrixAt(i, this._dummy.matrix);

        // 下牙（上向きに尖る）
        this._dummy.position.set(rx, 0, rz);
        this._dummy.rotation.set(0, 0, -u * 0.25);
        this._dummy.scale.set(0.95, scaleH * 1.25, 0.95);
        this._dummy.updateMatrix();
        fangInstLow.setMatrixAt(i, this._dummy.matrix);
      }
      fangInstUp.instanceMatrix.needsUpdate = true;
      fangInstLow.instanceMatrix.needsUpdate = true;
      upperJaw.add(fangInstUp);
      lowerJaw.add(fangInstLow);

      // 上下噛みつき弧状アーク2枚
      const arcMatTop = createSlashArcShaderMaterial(palette, { intensity: 2.4 * this._flashScale() });
      const arcTop = new THREE.Mesh(this._shared.slashArc, arcMatTop);
      arcTop.rotation.set(0.25, 0.2, Math.PI * 0.5);
      arcTop.scale.setScalar(0.85);
      group.add(arcTop);

      const arcMatBot = createSlashArcShaderMaterial(palette, { intensity: 2.4 * this._flashScale() });
      const arcBot = new THREE.Mesh(this._shared.slashArc, arcMatBot);
      arcBot.rotation.set(-0.25, -0.2, -Math.PI * 0.5);
      arcBot.scale.setScalar(0.85);
      group.add(arcBot);

      // 噛み合わせ時の衝撃リング
      const ringMat = createShockwaveRingShaderMaterial(palette, { intensity: 2.3 * this._flashScale() });
      const ring = new THREE.Mesh(this._shared.ringFlat, ringMat);
      ring.rotation.x = Math.PI * 0.5;
      group.add(ring);

      updaters.push((t, elapsed) => {
        // 0..0.32 で急速に噛み合わさり、0.32..1.0 で残光消滅
        const snap = easeInQuad(clamp01(t / 0.28));
        const openGap = lerp(1.55, 0.16, snap);
        upperJaw.position.y = openGap;
        lowerJaw.position.y = -openGap;

        const fade = 1.0 - smoothstepJS(0.45, 0.96, t);
        fangMat.opacity = fade * 0.95;

        const arcT = clamp01((t - 0.16) / 0.62);
        arcMatTop.uniforms.uTime.value = elapsed;
        arcMatTop.uniforms.uProgress.value = arcT;
        arcMatTop.uniforms.uOpacity.value = t >= 0.16 ? 1.0 - arcT * 0.4 : 0;

        arcMatBot.uniforms.uTime.value = elapsed;
        arcMatBot.uniforms.uProgress.value = arcT;
        arcMatBot.uniforms.uOpacity.value = t >= 0.16 ? 1.0 - arcT * 0.4 : 0;

        const ringT = clamp01((t - 0.24) / 0.56);
        ringMat.uniforms.uTime.value = elapsed;
        ringMat.uniforms.uProgress.value = ringT;
        ringMat.uniforms.uOpacity.value = t >= 0.24 ? 1.0 : 0;
        ring.scale.setScalar(lerp(0.6, 3.4, easeOutCubic(ringT)));
      });
    } else if (slashStyle === "tail") {
      // --- TAIL: 水平360度近くなぎ払い3D斬撃＋二重水平衝撃リング ---
      duration = 0.58;
      const tailMat = createSlashArcShaderMaterial(palette, { intensity: 2.6 * this._flashScale() });
      const tailSlash = new THREE.Mesh(this._shared.tailArc, tailMat);
      tailSlash.rotation.x = Math.PI * 0.5 + 0.12;
      group.add(tailSlash);

      const ring1Mat = createShockwaveRingShaderMaterial(palette, {
        intensity: 2.2 * this._flashScale(),
        ringWidth: 0.22,
        streakCount: 24,
      });
      const ring1 = new THREE.Mesh(this._shared.ringFlat, ring1Mat);
      ring1.rotation.x = Math.PI * 0.5;
      group.add(ring1);

      const ring2Mat = createShockwaveRingShaderMaterial(palette, {
        intensity: 1.8 * this._flashScale(),
        ringWidth: 0.18,
        streakCount: 16,
      });
      const ring2 = new THREE.Mesh(this._shared.ringFlat, ring2Mat);
      ring2.rotation.x = Math.PI * 0.5 - 0.18;
      ring2.position.y = 0.35;
      group.add(ring2);

      updaters.push((t, elapsed) => {
        tailMat.uniforms.uTime.value = elapsed;
        tailMat.uniforms.uProgress.value = easeOutCubic(clamp01(t / 0.85));
        tailMat.uniforms.uOpacity.value = 1.0 - smoothstepJS(0.62, 1.0, t);
        tailSlash.rotation.z = -0.6 + easeOutCubic(t) * 2.2;

        const r1 = easeOutCubic(clamp01(t / 0.82));
        ring1Mat.uniforms.uTime.value = elapsed;
        ring1Mat.uniforms.uProgress.value = r1;
        ring1Mat.uniforms.uOpacity.value = 1.0;
        ring1.scale.setScalar(lerp(0.8, 4.4, r1));

        const r2 = easeOutCubic(clamp01((t - 0.1) / 0.82));
        ring2Mat.uniforms.uTime.value = elapsed;
        ring2Mat.uniforms.uProgress.value = r2;
        ring2Mat.uniforms.uOpacity.value = t >= 0.1 ? 0.9 : 0;
        ring2.scale.setScalar(lerp(0.6, 3.6, r2));
      });
    } else {
      // --- CLAW: 3本平行爪痕の立体3D弧状斬撃（時間差スラッシュ） ---
      duration = 0.5;
      const claws = [];
      const offsets = [
        { dy: 0.52, dz: 0.25, delay: 0.0, scale: 1.04 },
        { dy: 0.0, dz: 0.0, delay: 0.06, scale: 1.15 },
        { dy: -0.52, dz: -0.25, delay: 0.12, scale: 1.0 },
      ];
      const baseTiltZ = -0.45 + (Math.random() - 0.5) * 0.3;
      const baseYawY = (Math.random() - 0.5) * 0.55;

      for (const cfg of offsets) {
        const mat = createSlashArcShaderMaterial(palette, { intensity: 2.6 * this._flashScale() });
        const mesh = new THREE.Mesh(this._shared.slashArc, mat);
        mesh.position.set(0, cfg.dy, cfg.dz);
        mesh.rotation.set(0.22, baseYawY, baseTiltZ);
        mesh.scale.setScalar(cfg.scale);
        group.add(mesh);
        claws.push({ mesh, mat, delay: cfg.delay });
      }

      const hitRingMat = createShockwaveRingShaderMaterial(palette, { intensity: 1.9 * this._flashScale() });
      const hitRing = new THREE.Mesh(this._shared.ringFlat, hitRingMat);
      hitRing.rotation.set(0.3, baseYawY, 0);
      group.add(hitRing);

      updaters.push((t, elapsed) => {
        for (const c of claws) {
          const ct = clamp01((t - c.delay) / (1.0 - c.delay));
          c.mat.uniforms.uTime.value = elapsed;
          c.mat.uniforms.uProgress.value = easeOutCubic(ct);
          c.mat.uniforms.uOpacity.value = t >= c.delay ? 1.0 - smoothstepJS(0.68, 1.0, ct) : 0;
        }
        const rt = easeOutCubic(clamp01((t - 0.06) / 0.72));
        hitRingMat.uniforms.uTime.value = elapsed;
        hitRingMat.uniforms.uProgress.value = rt;
        hitRingMat.uniforms.uOpacity.value = t >= 0.06 ? 0.9 : 0;
        hitRing.scale.setScalar(lerp(0.5, 2.8, rt));
      });
    }

    // 斬撃に沿った火花パーティクル
    const sparkCount = Math.max(12, Math.floor((slashStyle === "tail" ? 38 : 26) * this._countScale()));
    const sparks = createParticleCloud({
      count: sparkCount,
      palette,
      shape: 1,
      intensity: 2.1 * this._flashScale(),
      initParticle: (_i, _n, st) => {
        const a = Math.random() * Math.PI * 2;
        const elev = slashStyle === "tail" ? (Math.random() - 0.5) * 0.45 : (Math.random() - 0.5) * 1.4;
        const spd = 4.5 + Math.random() * 6.5;
        st.x = (Math.random() - 0.5) * 0.6;
        st.y = (Math.random() - 0.5) * 0.6;
        st.z = (Math.random() - 0.5) * 0.6;
        st.vx = Math.cos(a) * spd;
        st.vy = elev * spd;
        st.vz = Math.sin(a) * spd;
        st.size = 0.34 + Math.random() * 0.38;
        st.delay = 0.06;
        st.life = 0.55 + Math.random() * 0.35;
      },
    });
    group.add(sparks.points);

    const effect = {
      elapsed: 0,
      duration,
      group,
      update: (dt, t, elapsed) => {
        for (const fn of updaters) fn(t, elapsed);

        const pos = sparks.positions;
        const vel = sparks.velocities;
        const alp = sparks.alphas;
        const meta = sparks.meta;

        for (let i = 0; i < sparks.count; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          const lt = (t - meta[i4]) / meta[i4 + 1];
          if (lt < 0 || lt > 1) {
            alp[i] = 0;
            continue;
          }
          const drag = Math.pow(0.18, dt);
          vel[i3] *= drag;
          vel[i3 + 1] = vel[i3 + 1] * drag - 4.0 * dt;
          vel[i3 + 2] *= drag;
          pos[i3] += vel[i3] * dt;
          pos[i3 + 1] += vel[i3 + 1] * dt;
          pos[i3 + 2] += vel[i3 + 2] * dt;
          alp[i] = 1.0 - easeInQuad(lt);
        }
        sparks.posAttr.needsUpdate = true;
        sparks.alphaAttr.needsUpdate = true;
      },
      dispose: () => disposeObjectTree(group),
    };

    return this._registerEffect(effect);
  }

  // =========================================================================
  // 3. playImpactBurst: 放射状火花パーティクル＋膨張ショックウェーブリング（small/medium/large）
  // =========================================================================
  playImpactBurst({ targetPos, element = "fire", powerTier = "medium" } = {}) {
    if (this._disposed) return;

    const center = toVec3(targetPos, 1.4);
    const elKey = (element || "fire").toLowerCase();
    const palette = getPalette(elKey);
    const tier = (powerTier || "medium").toLowerCase();

    const cfg =
      tier === "large"
        ? { dur: 0.92, scale: 1.55, sparks: 92, shards: 20, rings: 3, lightPow: 4.9 }
        : tier === "small"
          ? { dur: 0.42, scale: 0.64, sparks: 22, shards: 0, rings: 1, lightPow: 1.5 }
          : { dur: 0.64, scale: 1.05, sparks: 48, shards: 10, rings: 2, lightPow: 3.0 };

    const group = new THREE.Group();
    group.name = `VFX_Impact_${tier}`;
    group.position.copy(center);

    // 1. 中心プラズマフラッシュ球（白飛びを抑えドラゴンとダメージ数字が映えるシネマティック発光）
    const coreMat = createOrbChargeShaderMaterial(palette, {
      intensity: (tier === "large" ? 1.85 : 1.48) * this._flashScale(),
      displace: tier === "large" ? 0.2 : 0.12,
      speed: 9.0,
    });
    const coreSphere = new THREE.Mesh(
      this.lowPowerMode ? this._shared.sphereLow : this._shared.sphere,
      coreMat
    );
    group.add(coreSphere);

    // 2. 多角度ショックウェーブリング群
    const rings = [];
    const ringConfigs = [
      { rx: Math.PI * 0.5, ry: 0, rz: 0, delay: 0.0, maxScale: 2.75 * cfg.scale },
      { rx: Math.PI * 0.22, ry: 0.6, rz: 0.4, delay: 0.05, maxScale: 2.35 * cfg.scale },
      { rx: -Math.PI * 0.3, ry: -0.7, rz: -0.35, delay: 0.1, maxScale: 3.35 * cfg.scale },
    ];
    for (let i = 0; i < cfg.rings; i++) {
      const rc = ringConfigs[i];
      const rMat = createShockwaveRingShaderMaterial(palette, {
        intensity: (i === 0 ? 1.65 : 1.32) * this._flashScale(),
        ringWidth: tier === "large" ? 0.24 : 0.2,
        streakCount: tier === "large" ? 24 : 16,
      });
      const rMesh = new THREE.Mesh(this._shared.ringFlat, rMat);
      rMesh.rotation.set(rc.rx, rc.ry, rc.rz);
      group.add(rMesh);
      rings.push({ mesh: rMesh, mat: rMat, delay: rc.delay, maxScale: rc.maxScale });
    }

    // 3. 放射状火花パーティクル
    const sparkCount = Math.max(10, Math.floor(cfg.sparks * this._countScale()));
    const sparks = createParticleCloud({
      count: sparkCount,
      palette,
      shape: elKey === "water" ? 2 : 1,
      intensity: 1.48 * this._flashScale(),
      initParticle: (_i, _n, st) => {
        // 球面均等分布
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.max(0, 1 - u * u));
        const spd = (3.5 + Math.random() * 8.5) * cfg.scale;
        st.x = 0;
        st.y = 0;
        st.z = 0;
        st.vx = r * Math.cos(theta) * spd;
        st.vy = u * spd + 1.8 * cfg.scale;
        st.vz = r * Math.sin(theta) * spd;
        st.size = (0.25 + Math.random() * 0.38) * cfg.scale;
        st.delay = 0;
        st.life = 0.55 + Math.random() * 0.45;
      },
    });
    group.add(sparks.points);

    // 4. 立体破片／結晶破片（medium・large）
    let shardInst = null;
    let shardMat = null;
    let shardData = [];
    const shardCount = Math.floor(cfg.shards * this._countScale());
    if (shardCount > 0) {
      shardMat = new THREE.MeshBasicMaterial({
        color: palette.main,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      shardInst = new THREE.InstancedMesh(this._shared.shard, shardMat, shardCount);
      shardInst.frustumCulled = false;
      group.add(shardInst);

      shardData = Array.from({ length: shardCount }, () => {
        const a = Math.random() * Math.PI * 2;
        const spd = (3.2 + Math.random() * 6.8) * cfg.scale;
        return {
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(Math.cos(a) * spd, (2.2 + Math.random() * 5.2) * cfg.scale, Math.sin(a) * spd),
          rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          rotSpd: new THREE.Vector3(
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14
          ),
          scale: (0.42 + Math.random() * 0.55) * cfg.scale,
        };
      });
    }

    // 5. 瞬間属性ライト
    let flashLight = null;
    if (!this.lowPowerMode) {
      flashLight = new THREE.PointLight(palette.light, cfg.lightPow * this._flashScale(), 12 * cfg.scale, 1.8);
      group.add(flashLight);
    }

    const effect = {
      elapsed: 0,
      duration: cfg.dur,
      group,
      update: (dt, t, elapsed) => {
        // コアフラッシュ（スケールと不透明度を約0.68〜0.72倍に抑え画面白飛びを防止）
        const coreT = clamp01(t / 0.45);
        const coreSc = lerp(0.25, 1.02 * cfg.scale, easeOutExpo(coreT));
        coreSphere.scale.setScalar(coreSc);
        coreMat.uniforms.uTime.value = elapsed;
        coreMat.uniforms.uOpacity.value = (1.0 - smoothstepJS(0.14, 0.46, t)) * 0.68;

        // ショックウェーブリング
        for (const r of rings) {
          const rt = clamp01((t - r.delay) / (1.0 - r.delay));
          r.mat.uniforms.uTime.value = elapsed;
          r.mat.uniforms.uProgress.value = easeOutCubic(rt);
          r.mat.uniforms.uOpacity.value = t >= r.delay ? 0.72 : 0;
          r.mesh.scale.setScalar(lerp(0.28, r.maxScale, easeOutCubic(rt)));
        }

        // 放射火花
        const pos = sparks.positions;
        const vel = sparks.velocities;
        const alp = sparks.alphas;
        const sz = sparks.sizes;
        const meta = sparks.meta;

        for (let i = 0; i < sparks.count; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          const lt = t / meta[i4 + 1];
          if (lt > 1.0) {
            alp[i] = 0;
            continue;
          }
          const drag = Math.pow(0.22, dt);
          vel[i3] *= drag;
          vel[i3 + 1] = vel[i3 + 1] * drag - 9.8 * dt;
          vel[i3 + 2] *= drag;
          pos[i3] += vel[i3] * dt;
          pos[i3 + 1] += vel[i3 + 1] * dt;
          pos[i3 + 2] += vel[i3 + 2] * dt;
          // 地面バウンド
          if (center.y + pos[i3 + 1] < 0.06) {
            pos[i3 + 1] = 0.06 - center.y;
            vel[i3 + 1] *= -0.45;
          }
          alp[i] = (1.0 - easeInQuad(lt)) * 0.76;
          sz[i] = meta[i4 + 2] * (1.0 - lt * 0.55);
        }
        sparks.posAttr.needsUpdate = true;
        sparks.alphaAttr.needsUpdate = true;
        sparks.sizeAttr.needsUpdate = true;

        // 破片更新
        if (shardInst && shardMat) {
          shardMat.opacity = (1.0 - smoothstepJS(0.55, 1.0, t)) * 0.72;
          for (let i = 0; i < shardData.length; i++) {
            const s = shardData[i];
            s.vel.y -= 14.0 * dt;
            s.pos.addScaledVector(s.vel, dt);
            if (center.y + s.pos.y < 0.08) {
              s.pos.y = 0.08 - center.y;
              s.vel.y *= -0.4;
              s.vel.x *= 0.72;
              s.vel.z *= 0.72;
            }
            s.rot.x += s.rotSpd.x * dt;
            s.rot.y += s.rotSpd.y * dt;
            s.rot.z += s.rotSpd.z * dt;

            this._dummy.position.copy(s.pos);
            this._dummy.rotation.copy(s.rot);
            const sc = s.scale * (1.0 - smoothstepJS(0.65, 1.0, t));
            this._dummy.scale.setScalar(Math.max(0.001, sc));
            this._dummy.updateMatrix();
            shardInst.setMatrixAt(i, this._dummy.matrix);
          }
          shardInst.instanceMatrix.needsUpdate = true;
        }

        if (flashLight) {
          flashLight.intensity = cfg.lightPow * Math.pow(1.0 - t, 2.5) * this._flashScale();
        }
      },
      dispose: () => disposeObjectTree(group),
    };

    return this._registerEffect(effect);
  }

  // =========================================================================
  // 4. playBuffAura: 上昇光柱・回復リング・防御六角バリアドーム・特訓気迫波
  // =========================================================================
  playBuffAura({ targetPos, element = "light", type = "power" } = {}) {
    if (this._disposed) return;

    const base = toVec3(targetPos, 0);
    // 足元ベースに揃える（胴体高さが渡されても地面基準で美しく展開）
    const groundPos = new THREE.Vector3(base.x, Math.min(base.y, 0.08), base.z);
    const auraType = (type || "power").toLowerCase();

    // heal はエメラルド＋黄金寄りの専用癒しパレットをブレンド
    const palette =
      auraType === "heal"
        ? {
            core: 0xf0fff4,
            main: 0x34d399,
            sub: 0xa7f3d0,
            dark: 0x064e3b,
            light: 0x4ade80,
            invertCore: false,
          }
        : getPalette(element);

    const group = new THREE.Group();
    group.name = `VFX_BuffAura_${auraType}`;
    group.position.copy(groundPos);

    const updaters = [];
    let duration = 1.25;

    if (auraType === "guard") {
      // --- GUARD: 防御六角バリアドーム ---
      duration = 1.3;
      const domeMat = createHexBarrierShaderMaterial(palette);
      const dome = new THREE.Mesh(
        this.lowPowerMode ? this._shared.domeLow : this._shared.dome,
        domeMat
      );
      dome.position.y = 0.05;
      group.add(dome);

      const baseRingMat = createMagicCircleShaderMaterial(palette, {
        spinSpeed: 1.4,
        stars: 6.0,
        intensity: 1.75 * this._flashScale(),
      });
      const baseRing = new THREE.Mesh(this._shared.ringFlat, baseRingMat);
      baseRing.rotation.x = -Math.PI * 0.5;
      baseRing.position.y = 0.06;
      group.add(baseRing);

      const haloMat = new THREE.MeshBasicMaterial({
        color: palette.main,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(this._shared.torusThin, haloMat);
      halo.rotation.x = Math.PI * 0.5;
      halo.position.y = 1.4;
      group.add(halo);

      updaters.push((t, elapsed) => {
        const openT = clamp01(t / 0.25);
        const fadeOut = 1.0 - smoothstepJS(0.72, 1.0, t);
        const sc = lerp(0.55, 2.35, easeOutBack(openT));
        dome.scale.set(sc, sc * 1.15, sc);
        dome.rotation.y = elapsed * 0.55;
        domeMat.uniforms.uTime.value = elapsed;
        domeMat.uniforms.uProgress.value = openT;
        domeMat.uniforms.uOpacity.value = fadeOut * 0.95;

        baseRingMat.uniforms.uTime.value = elapsed;
        baseRingMat.uniforms.uOpacity.value = fadeOut * 0.85;
        baseRing.scale.setScalar(lerp(0.5, 2.65, easeOutCubic(openT)));

        halo.scale.setScalar(sc * 1.04);
        halo.position.y = 0.35 + Math.sin(elapsed * 4.5) * 0.7 + 0.7;
        halo.rotation.z = elapsed * 2.0;
        haloMat.opacity = fadeOut * 0.7;
      });
    } else if (auraType === "heal") {
      // --- HEAL: 3連上昇回復リング＋癒し光柱＋星粒 ---
      duration = 1.35;
      const pillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 2.2,
        twist: 1.5,
        intensity: 1.35 * this._flashScale(),
      });
      const pillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        pillarMat
      );
      pillar.scale.set(1.55, 4.6, 1.55);
      group.add(pillar);

      const rings = [];
      for (let i = 0; i < 3; i++) {
        const rMat = createShockwaveRingShaderMaterial(palette, {
          intensity: 2.0 * this._flashScale(),
          ringWidth: 0.25,
          streakCount: 12,
        });
        const rMesh = new THREE.Mesh(this._shared.ringFlat, rMat);
        rMesh.rotation.x = -Math.PI * 0.5;
        group.add(rMesh);
        rings.push({ mesh: rMesh, mat: rMat, delay: i * 0.16 });
      }

      updaters.push((t, elapsed) => {
        const fade = smoothstepJS(0.0, 0.18, t) * (1.0 - smoothstepJS(0.7, 1.0, t));
        pillarMat.uniforms.uTime.value = elapsed;
        pillarMat.uniforms.uOpacity.value = fade * 0.65;

        for (const r of rings) {
          const rt = clamp01((t - r.delay) / 0.65);
          r.mat.uniforms.uTime.value = elapsed;
          r.mat.uniforms.uProgress.value = rt * 0.75;
          r.mat.uniforms.uOpacity.value = t >= r.delay ? Math.sin(rt * Math.PI) : 0;
          r.mesh.position.y = 0.15 + easeOutCubic(rt) * 3.8;
          r.mesh.scale.setScalar(lerp(1.4, 2.35, rt));
        }
      });
    } else if (auraType === "train") {
      // --- TRAIN: 特訓気迫波（地面気迫衝撃波＋二重上昇オーラ柱＋螺旋リボン） ---
      duration = 1.2;
      const waveMat = createShockwaveRingShaderMaterial(palette, {
        intensity: 2.4 * this._flashScale(),
        ringWidth: 0.28,
        streakCount: 24,
      });
      const wave = new THREE.Mesh(this._shared.ringFlat, waveMat);
      wave.rotation.x = -Math.PI * 0.5;
      wave.position.y = 0.08;
      group.add(wave);

      const wave2Mat = createShockwaveRingShaderMaterial(palette, {
        intensity: 2.0 * this._flashScale(),
        ringWidth: 0.22,
        streakCount: 18,
      });
      const wave2 = new THREE.Mesh(this._shared.ringFlat, wave2Mat);
      wave2.rotation.x = -Math.PI * 0.5;
      wave2.position.y = 0.14;
      group.add(wave2);

      const pillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 5.5,
        twist: 3.4,
        intensity: 2.0 * this._flashScale(),
      });
      const pillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        pillarMat
      );
      pillar.scale.set(1.65, 5.5, 1.65);
      group.add(pillar);

      const helixMat = createBeamShaderMaterial(palette, {
        scrollSpeed: 7.0,
        twist: 4.0,
        intensity: 2.0 * this._flashScale(),
        isOuter: true,
      });
      const helix = new THREE.Mesh(this._shared.helixRibbon, helixMat);
      helix.scale.set(2.3, 4.8, 2.3);
      group.add(helix);

      updaters.push((t, elapsed) => {
        const w1 = easeOutCubic(clamp01(t / 0.65));
        waveMat.uniforms.uTime.value = elapsed;
        waveMat.uniforms.uProgress.value = w1;
        waveMat.uniforms.uOpacity.value = 1.0;
        wave.scale.setScalar(lerp(0.8, 4.8, w1));

        const w2 = easeOutCubic(clamp01((t - 0.18) / 0.65));
        wave2Mat.uniforms.uTime.value = elapsed;
        wave2Mat.uniforms.uProgress.value = w2;
        wave2Mat.uniforms.uOpacity.value = t >= 0.18 ? 0.9 : 0;
        wave2.scale.setScalar(lerp(0.7, 4.2, w2));

        const fade = smoothstepJS(0.0, 0.14, t) * (1.0 - smoothstepJS(0.65, 1.0, t));
        pillarMat.uniforms.uTime.value = elapsed;
        pillarMat.uniforms.uOpacity.value = fade * 0.85;
        pillar.scale.set(lerp(1.2, 2.0, t), 5.5, lerp(1.2, 2.0, t));

        helixMat.uniforms.uTime.value = elapsed;
        helixMat.uniforms.uProgress.value = clamp01(t / 0.35);
        helixMat.uniforms.uOpacity.value = fade;
        helix.rotation.y = elapsed * 6.5;
      });
    } else {
      // --- POWER（デフォルト）: 上昇光柱＋足元魔法陣＋上昇リング ---
      duration = 1.25;
      const circleMat = createMagicCircleShaderMaterial(palette, {
        spinSpeed: 1.8,
        stars: 6.0,
        intensity: 1.9 * this._flashScale(),
      });
      const circle = new THREE.Mesh(this._shared.ringFlat, circleMat);
      circle.rotation.x = -Math.PI * 0.5;
      circle.position.y = 0.06;
      group.add(circle);

      const pillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 4.8,
        twist: 2.8,
        intensity: 2.0 * this._flashScale(),
      });
      const pillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        pillarMat
      );
      pillar.scale.set(1.5, 6.2, 1.5);
      group.add(pillar);

      const ringMat = createShockwaveRingShaderMaterial(palette, {
        intensity: 2.1 * this._flashScale(),
      });
      const ring = new THREE.Mesh(this._shared.ringFlat, ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      group.add(ring);

      updaters.push((t, elapsed) => {
        const open = easeOutBack(clamp01(t / 0.24));
        const fade = smoothstepJS(0.0, 0.14, t) * (1.0 - smoothstepJS(0.68, 1.0, t));

        circleMat.uniforms.uTime.value = elapsed;
        circleMat.uniforms.uOpacity.value = fade;
        circle.scale.setScalar(2.45 * open);

        pillarMat.uniforms.uTime.value = elapsed;
        pillarMat.uniforms.uOpacity.value = fade * 0.9;
        pillar.scale.set(1.45 * open, 6.2, 1.45 * open);

        const rt = clamp01((t - 0.08) / 0.75);
        ringMat.uniforms.uTime.value = elapsed;
        ringMat.uniforms.uProgress.value = rt * 0.8;
        ringMat.uniforms.uOpacity.value = t >= 0.08 ? Math.sin(rt * Math.PI) : 0;
        ring.position.y = 0.1 + easeOutCubic(rt) * 4.5;
        ring.scale.setScalar(lerp(1.2, 3.0, rt));
      });
    }

    // 共通：螺旋上昇オーラ粒子
    const pCount = Math.max(16, Math.floor(46 * this._countScale()));
    const auraParticles = createParticleCloud({
      count: pCount,
      palette,
      shape: auraType === "heal" || auraType === "train" ? 1 : 0,
      intensity: 1.95 * this._flashScale(),
      initParticle: (_i, _n, st) => {
        const a = Math.random() * Math.PI * 2;
        const rad = 0.65 + Math.random() * 1.45;
        st.x = Math.cos(a) * rad;
        st.y = Math.random() * 0.8;
        st.z = Math.sin(a) * rad;
        st.vx = a; // 角度を保持して螺旋回転に使用
        st.vy = 2.4 + Math.random() * 3.2;
        st.vz = rad; // 半径を保持
        st.size = 0.28 + Math.random() * 0.36;
        st.delay = Math.random() * 0.25;
        st.life = 0.65 + Math.random() * 0.35;
      },
    });
    group.add(auraParticles.points);

    let auraLight = null;
    if (!this.lowPowerMode) {
      auraLight = new THREE.PointLight(palette.light, 0, 10, 1.8);
      auraLight.position.set(0, 1.8, 0);
      group.add(auraLight);
    }

    const effect = {
      elapsed: 0,
      duration,
      group,
      update: (dt, t, elapsed) => {
        for (const fn of updaters) fn(t, elapsed);

        const pos = auraParticles.positions;
        const vel = auraParticles.velocities;
        const alp = auraParticles.alphas;
        const meta = auraParticles.meta;

        for (let i = 0; i < auraParticles.count; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          const lt = (t - meta[i4]) / meta[i4 + 1];
          if (lt < 0 || lt > 1) {
            alp[i] = 0;
            continue;
          }
          vel[i3] += dt * (auraType === "heal" ? 1.8 : 3.6);
          const ang = vel[i3];
          const rad = vel[i3 + 2] * (auraType === "train" ? 1.0 + lt * 0.45 : 1.0 - lt * 0.22);
          pos[i3] = Math.cos(ang) * rad;
          pos[i3 + 1] += vel[i3 + 1] * dt;
          pos[i3 + 2] = Math.sin(ang) * rad;
          alp[i] = Math.sin(lt * Math.PI);
        }
        auraParticles.posAttr.needsUpdate = true;
        auraParticles.alphaAttr.needsUpdate = true;

        if (auraLight) {
          const fade = smoothstepJS(0.0, 0.16, t) * (1.0 - smoothstepJS(0.68, 1.0, t));
          auraLight.intensity = 3.8 * fade * this._flashScale();
        }
      },
      dispose: () => disposeObjectTree(group),
    };

    return this._registerEffect(effect);
  }

  // =========================================================================
  // 5. playUltimateField: 必殺奥義用の巨大魔法陣展開＋天からの光柱/メテオ/嵐の大演出
  // =========================================================================
  playUltimateField({ casterPos, targetPos, element = "fire" } = {}) {
    if (this._disposed) return;

    const caster = toVec3(casterPos, 0);
    const target = toVec3(targetPos, 0);
    const casterGround = new THREE.Vector3(caster.x, 0.06, caster.z);
    const targetGround = new THREE.Vector3(target.x, 0.06, target.z);
    const targetCenter = new THREE.Vector3(target.x, Math.max(1.4, target.y), target.z);

    const palette = getPalette(element);
    const elKey = (element || "fire").toLowerCase();
    const duration = 2.35;

    const group = new THREE.Group();
    group.name = `VFX_UltimateField_${elKey}`;

    // --- (A) 発動者＆着弾ターゲットの巨大二重魔法陣 ---
    const casterCircleMat = createMagicCircleShaderMaterial(palette, {
      spinSpeed: 1.4,
      stars: 6.0,
      intensity: 1.45 * this._flashScale(),
    });
    const casterCircle = new THREE.Mesh(this._shared.ringFlat, casterCircleMat);
    casterCircle.position.copy(casterGround);
    casterCircle.rotation.x = -Math.PI * 0.5;
    group.add(casterCircle);

    const targetCircleMat = createMagicCircleShaderMaterial(palette, {
      spinSpeed: -1.8,
      stars: elKey === "light" ? 8.0 : 6.0,
      intensity: 1.6 * this._flashScale(),
    });
    const targetCircle = new THREE.Mesh(this._shared.ringFlat, targetCircleMat);
    targetCircle.position.copy(targetGround);
    targetCircle.rotation.x = -Math.PI * 0.5;
    group.add(targetCircle);

    // ターゲット上空の天空ゲート魔法陣
    const skyGateMat = createMagicCircleShaderMaterial(palette, {
      spinSpeed: 2.2,
      stars: 8.0,
      intensity: 1.5 * this._flashScale(),
    });
    const skyGate = new THREE.Mesh(this._shared.ringFlat, skyGateMat);
    skyGate.position.set(targetGround.x, 9.2, targetGround.z);
    skyGate.rotation.x = Math.PI * 0.5;
    group.add(skyGate);

    // フィニッシュ巨大地面ショックウェーブ
    const megaWaveMat = createShockwaveRingShaderMaterial(palette, {
      intensity: 1.75 * this._flashScale(),
      ringWidth: 0.25,
      streakCount: 32,
    });
    const megaWave = new THREE.Mesh(this._shared.ringFlat, megaWaveMat);
    megaWave.position.set(targetGround.x, 0.14, targetGround.z);
    megaWave.rotation.x = -Math.PI * 0.5;
    group.add(megaWave);

    // --- (B) 属性別クライマックス3D大演出 ---
    const climaxUpdaters = [];
    let climaxBurstFired = false;

    if (elKey === "fire") {
      // 炎奥義：天空から巨大メテオ群が連続落下＋大炎柱爆発
      const meteorCount = this.lowPowerMode ? 4 : 7;
      const meteors = [];
      for (let i = 0; i < meteorCount; i++) {
        const mMat = createOrbChargeShaderMaterial(palette, {
          intensity: 1.75 * this._flashScale(),
          displace: 0.22,
          speed: 8.0,
        });
        const mMesh = new THREE.Mesh(
          this.lowPowerMode ? this._shared.sphereLow : this._shared.sphere,
          mMat
        );
        const tailMat = createPillarShaderMaterial(palette, {
          scrollSpeed: 9.0,
          twist: 3.0,
          intensity: 1.38 * this._flashScale(),
        });
        const tail = new THREE.Mesh(this._shared.vortexCone, tailMat);
        tail.scale.set(0.72, 3.2, 0.72);
        tail.position.y = 0.2;

        const pivot = new THREE.Group();
        pivot.add(mMesh, tail);
        group.add(pivot);

        const isMain = i === meteorCount - 1;
        const angle = (i / Math.max(1, meteorCount - 1)) * Math.PI * 2;
        const spread = isMain ? 0 : 1.4 + Math.random() * 1.4;
        const endPos = new THREE.Vector3(
          targetGround.x + Math.cos(angle) * spread,
          0.3,
          targetGround.z + Math.sin(angle) * spread
        );
        const startPos = endPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3.0, 11.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.0));
        const fallDir = new THREE.Vector3().subVectors(startPos, endPos).normalize();
        pivot.quaternion.setFromUnitVectors(UP_AXIS, fallDir);

        meteors.push({
          pivot,
          mMat,
          tailMat,
          startPos,
          endPos,
          startAt: isMain ? 0.34 : 0.16 + i * 0.06,
          fallDur: isMain ? 0.26 : 0.22,
          scale: isMain ? 1.15 : 0.58 + Math.random() * 0.28,
          exploded: false,
          isMain,
        });
      }

      const firePillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 7.5,
        twist: 4.5,
        intensity: 1.62 * this._flashScale(),
      });
      const firePillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        firePillarMat
      );
      firePillar.position.copy(targetGround);
      group.add(firePillar);

      climaxUpdaters.push((t, elapsed) => {
        for (const m of meteors) {
          m.mMat.uniforms.uTime.value = elapsed;
          m.tailMat.uniforms.uTime.value = elapsed;
          if (t < m.startAt) {
            m.pivot.visible = false;
            continue;
          }
          const ft = clamp01((t - m.startAt) / m.fallDur);
          if (ft < 1.0) {
            m.pivot.visible = true;
            m.pivot.position.lerpVectors(m.startPos, m.endPos, easeInQuad(ft));
            m.pivot.scale.setScalar(m.scale);
            m.mMat.uniforms.uOpacity.value = 0.74;
            m.tailMat.uniforms.uOpacity.value = 0.65;
          } else {
            m.pivot.visible = false;
            if (!m.exploded) {
              m.exploded = true;
              this.playImpactBurst({
                targetPos: m.endPos,
                element: "fire",
                powerTier: m.isMain ? "large" : "small",
              });
            }
          }
        }

        const pT = clamp01((t - 0.56) / 0.42);
        const pFade = smoothstepJS(0.55, 0.62, t) * (1.0 - smoothstepJS(0.76, 1.0, t));
        firePillar.visible = t >= 0.55;
        firePillarMat.uniforms.uTime.value = elapsed;
        firePillarMat.uniforms.uOpacity.value = pFade * 0.68;
        const rad = lerp(0.75, 2.45, easeOutCubic(pT));
        firePillar.scale.set(rad, 11.0, rad);
      });
    } else if (elKey === "thunder") {
      // 雷奥義：天空から神雷光柱＋極太ジグザグ稲妻3連撃
      const pillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 12.0,
        twist: 2.0,
        intensity: 1.85 * this._flashScale(),
      });
      const pillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        pillarMat
      );
      pillar.position.copy(targetGround);
      group.add(pillar);

      const boltCount = this.lowPowerMode ? 3 : 6;
      const skyTop = new THREE.Vector3(targetGround.x, 10.5, targetGround.z);
      const bolts = [];
      for (let i = 0; i < boltCount; i++) {
        const bMat = new THREE.MeshBasicMaterial({
          color: i < 2 ? palette.core : i % 2 === 0 ? palette.main : palette.sub,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const pts = buildLightningPoints(skyTop, targetGround, 14, i < 2 ? 0.65 : 1.7);
        const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, i < 2 ? 0.2 : 0.085, 5, false);
        const mesh = new THREE.Mesh(geo, bMat);
        group.add(mesh);
        bolts.push({ mesh, mat: bMat, isMain: i < 2 });
      }

      let lastRebuild = -1;
      const interval = this.reduceMotion ? 0.14 : 0.055;

      climaxUpdaters.push((t, elapsed) => {
        const active = smoothstepJS(0.26, 0.32, t) * (1.0 - smoothstepJS(0.76, 0.96, t));
        pillarMat.uniforms.uTime.value = elapsed;
        pillarMat.uniforms.uOpacity.value = active * 0.65;
        const rad = lerp(1.65, 0.5, smoothstepJS(0.68, 0.96, t));
        pillar.scale.set(rad, 11.0, rad);

        if (active > 0.05 && elapsed - lastRebuild >= interval) {
          lastRebuild = elapsed;
          for (const b of bolts) {
            const oldGeo = b.mesh.geometry;
            const offset = b.isMain
              ? new THREE.Vector3()
              : new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, (Math.random() - 0.5) * 3.0);
            const pts = buildLightningPoints(
              skyTop.clone().add(offset),
              targetGround.clone().addScaledVector(offset, 0.65),
              14,
              b.isMain ? 0.72 : 1.8
            );
            b.mesh.geometry = new THREE.TubeGeometry(
              new THREE.CatmullRomCurve3(pts),
              22,
              b.isMain ? 0.2 : 0.085,
              5,
              false
            );
            oldGeo.dispose();
          }
        }
        const flicker = this.reduceMotion ? 0.85 : 0.66 + Math.random() * 0.3;
        for (const b of bolts) {
          b.mat.opacity = clamp01(active * flicker * 0.72 * this._flashScale());
        }
      });
    } else if (elKey === "ice") {
      // 氷奥義：地面から突き上がる巨大氷結晶監獄＋天空からの極大氷塊落着
      const crystalCount = this.lowPowerMode ? 7 : 12;
      const crystalMat = new THREE.MeshBasicMaterial({
        color: palette.main,
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const crystals = new THREE.InstancedMesh(this._shared.crystalCol, crystalMat, crystalCount);
      crystals.frustumCulled = false;
      group.add(crystals);

      const cSeeds = Array.from({ length: crystalCount }, (_, i) => {
        const a = (i / crystalCount) * Math.PI * 2;
        const rad = 1.65 + (i % 2) * 0.95;
        return {
          x: targetGround.x + Math.cos(a) * rad,
          z: targetGround.z + Math.sin(a) * rad,
          tiltX: Math.sin(a) * 0.28,
          tiltZ: -Math.cos(a) * 0.28,
          scaleY: 1.2 + Math.random() * 1.1,
          delay: 0.2 + (i / crystalCount) * 0.16,
        };
      });

      const megaIceMat = createOrbChargeShaderMaterial(palette, {
        intensity: 1.7 * this._flashScale(),
        displace: 0.08,
        speed: 4.0,
      });
      const megaIce = new THREE.Mesh(this._shared.shard, megaIceMat);
      megaIce.position.set(targetGround.x, 10.0, targetGround.z);
      group.add(megaIce);

      climaxUpdaters.push((t, elapsed) => {
        const fadeOut = 1.0 - smoothstepJS(0.75, 1.0, t);
        crystalMat.opacity = 0.64 * fadeOut;

        for (let i = 0; i < crystalCount; i++) {
          const s = cSeeds[i];
          const grow = easeOutBack(clamp01((t - s.delay) / 0.18));
          this._dummy.position.set(s.x, grow * s.scaleY * 0.85, s.z);
          this._dummy.rotation.set(s.tiltX, i * 0.7, s.tiltZ);
          this._dummy.scale.set(0.95, Math.max(0.001, grow * s.scaleY), 0.95);
          this._dummy.updateMatrix();
          crystals.setMatrixAt(i, this._dummy.matrix);
        }
        crystals.instanceMatrix.needsUpdate = true;

        // 上空からの極大氷塊降下
        const dropT = clamp01((t - 0.34) / 0.24);
        megaIceMat.uniforms.uTime.value = elapsed;
        megaIce.position.y = lerp(10.5, 1.6, easeInQuad(dropT));
        megaIce.rotation.set(elapsed * 2.5, elapsed * 3.8, 0);
        const iceSc = t < 0.34 ? 0.001 : lerp(3.5, 4.6, dropT) * (1.0 - smoothstepJS(0.62, 0.82, t));
        megaIce.scale.setScalar(Math.max(0.001, iceSc));
        megaIceMat.uniforms.uOpacity.value = (1.0 - smoothstepJS(0.6, 0.8, t)) * 0.72;
      });
    } else if (elKey === "wind") {
      // 風奥義：超巨大二重逆回転トルネード竜巻＋旋回風刃群
      const innerMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 7.5,
        twist: 6.5,
        intensity: 1.45 * this._flashScale(),
      });
      const innerVortex = new THREE.Mesh(this._shared.vortexCone, innerMat);
      innerVortex.position.copy(targetGround);
      group.add(innerVortex);

      const outerMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 5.2,
        twist: -5.0,
        intensity: 1.12 * this._flashScale(),
      });
      const outerVortex = new THREE.Mesh(this._shared.vortexCone, outerMat);
      outerVortex.position.copy(targetGround);
      group.add(outerVortex);

      const bladeCount = Math.max(12, Math.floor(28 * this._countScale()));
      const bladeMat = new THREE.MeshBasicMaterial({
        color: palette.core,
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const blades = new THREE.InstancedMesh(this._shared.windBlade, bladeMat, bladeCount);
      blades.frustumCulled = false;
      group.add(blades);

      climaxUpdaters.push((t, elapsed) => {
        const active = smoothstepJS(0.18, 0.34, t) * (1.0 - smoothstepJS(0.75, 1.0, t));
        innerMat.uniforms.uTime.value = elapsed;
        innerMat.uniforms.uOpacity.value = active * 0.68;
        innerVortex.scale.set(1.7 * (0.4 + 0.6 * active), 10.2, 1.7 * (0.4 + 0.6 * active));
        innerVortex.rotation.y = elapsed * 9.0;

        outerMat.uniforms.uTime.value = elapsed;
        outerMat.uniforms.uOpacity.value = active * 0.48;
        outerVortex.scale.set(2.6 * (0.5 + 0.5 * active), 9.6, 2.6 * (0.5 + 0.5 * active));
        outerVortex.rotation.y = -elapsed * 6.5;

        bladeMat.opacity = active * 0.64;
        for (let i = 0; i < bladeCount; i++) {
          const u = (i / bladeCount + elapsed * 0.7) % 1.0;
          const a = i * 1.1 + elapsed * 10.5;
          const rad = 1.3 + u * 3.2;
          this._dummy.position.set(
            targetGround.x + Math.cos(a) * rad,
            0.3 + u * 8.5,
            targetGround.z + Math.sin(a) * rad
          );
          this._dummy.rotation.set(elapsed * 12, a, elapsed * 8);
          this._dummy.scale.setScalar(Math.max(0.001, (0.75 + u * 0.6) * active));
          this._dummy.updateMatrix();
          blades.setMatrixAt(i, this._dummy.matrix);
        }
        blades.instanceMatrix.needsUpdate = true;
      });
    } else if (elKey === "dark") {
      // 闇奥義：ブラックホール特異点＋紫降着円盤＋暗黒波動柱崩壊
      const bhMat = createOrbChargeShaderMaterial(palette, {
        intensity: 1.95 * this._flashScale(),
        displace: 0.14,
        speed: 6.5,
        invertCore: true,
      });
      const bh = new THREE.Mesh(
        this.lowPowerMode ? this._shared.sphereLow : this._shared.sphere,
        bhMat
      );
      bh.position.set(targetGround.x, 3.2, targetGround.z);
      group.add(bh);

      const diskMat = createMagicCircleShaderMaterial(palette, {
        spinSpeed: 3.6,
        stars: 6.0,
        intensity: 1.7 * this._flashScale(),
      });
      const disk = new THREE.Mesh(this._shared.ringFlat, diskMat);
      disk.position.copy(bh.position);
      disk.rotation.set(Math.PI * 0.36, 0.25, 0);
      group.add(disk);

      const darkPillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: 7.0,
        twist: -4.2,
        intensity: 1.68 * this._flashScale(),
        invertCore: true,
      });
      const darkPillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        darkPillarMat
      );
      darkPillar.position.copy(targetGround);
      group.add(darkPillar);

      climaxUpdaters.push((t, elapsed) => {
        const grow = easeOutBack(clamp01((t - 0.12) / 0.36));
        const collapse = 1.0 - smoothstepJS(0.56, 0.72, t);
        const bhScale = lerp(0.1, 1.75, grow) * (0.2 + 0.8 * collapse);
        bh.scale.setScalar(Math.max(0.001, bhScale));
        bhMat.uniforms.uTime.value = elapsed;
        bhMat.uniforms.uOpacity.value = t >= 0.12 ? (1.0 - smoothstepJS(0.68, 0.88, t)) * 0.85 : 0;

        diskMat.uniforms.uTime.value = elapsed;
        diskMat.uniforms.uOpacity.value = t >= 0.12 ? (1.0 - smoothstepJS(0.64, 0.88, t)) * 0.72 : 0;
        disk.scale.setScalar(Math.max(0.001, bhScale * 2.25));

        const pFade = smoothstepJS(0.52, 0.6, t) * (1.0 - smoothstepJS(0.76, 1.0, t));
        darkPillarMat.uniforms.uTime.value = elapsed;
        darkPillarMat.uniforms.uOpacity.value = pFade * 0.72;
        const pRad = lerp(0.68, 2.4, clamp01((t - 0.52) / 0.25));
        darkPillar.scale.set(pRad, 11.5, pRad);
      });
    } else {
      // 光奥義・水奥義・その他：天空からの極大聖光柱／3連激流ウォーターピラー＋聖光リング群
      const pillarMat = createPillarShaderMaterial(palette, {
        scrollSpeed: elKey === "water" ? 6.5 : 8.2,
        twist: elKey === "water" ? 5.2 : 2.2,
        intensity: 1.72 * this._flashScale(),
      });
      const mainPillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        pillarMat
      );
      mainPillar.position.copy(targetGround);
      group.add(mainPillar);

      const outerMat = createPillarShaderMaterial(palette, {
        scrollSpeed: -4.5,
        twist: -3.2,
        intensity: 1.18 * this._flashScale(),
      });
      const outerPillar = new THREE.Mesh(
        this.lowPowerMode ? this._shared.beamCylLow : this._shared.pillarCyl,
        outerMat
      );
      outerPillar.position.copy(targetGround);
      group.add(outerPillar);

      const haloCount = this.lowPowerMode ? 2 : 4;
      const halos = [];
      for (let i = 0; i < haloCount; i++) {
        const hMat = createShockwaveRingShaderMaterial(palette, {
          intensity: 1.5 * this._flashScale(),
          ringWidth: 0.22,
        });
        const hMesh = new THREE.Mesh(this._shared.ringFlat, hMat);
        hMesh.rotation.x = -Math.PI * 0.5;
        hMesh.position.set(targetGround.x, 1.0 + i * 2.1, targetGround.z);
        group.add(hMesh);
        halos.push({ mesh: hMesh, mat: hMat, yBase: 1.0 + i * 2.1, idx: i });
      }

      climaxUpdaters.push((t, elapsed) => {
        const active = smoothstepJS(0.24, 0.34, t) * (1.0 - smoothstepJS(0.75, 1.0, t));
        const rad = lerp(0.45, 2.05, easeOutExpo(clamp01((t - 0.24) / 0.22))) * (0.35 + 0.65 * active);
        pillarMat.uniforms.uTime.value = elapsed;
        pillarMat.uniforms.uOpacity.value = active * 0.66;
        mainPillar.scale.set(Math.max(0.001, rad), 12.0, Math.max(0.001, rad));

        outerMat.uniforms.uTime.value = elapsed;
        outerMat.uniforms.uOpacity.value = active * 0.46;
        outerPillar.scale.set(Math.max(0.001, rad * 1.5), 11.5, Math.max(0.001, rad * 1.5));

        for (const h of halos) {
          const ht = (elapsed * 1.5 + h.idx * 0.25) % 1.0;
          h.mat.uniforms.uTime.value = elapsed;
          h.mat.uniforms.uProgress.value = ht;
          h.mat.uniforms.uOpacity.value = active * 0.64;
          h.mesh.position.y = elKey === "water" ? 0.3 + ht * 7.5 : 8.5 - ht * 8.2;
          h.mesh.scale.setScalar(lerp(1.5, 3.8, ht));
        }
      });
    }

    // --- (C) フィールド全体に舞う奥義パーティクル ---
    const fieldCount = Math.max(36, Math.floor(130 * this._countScale()));
    const fieldParticles = createParticleCloud({
      count: fieldCount,
      palette,
      shape: elKey === "water" ? 2 : 1,
      intensity: 1.45 * this._flashScale(),
      initParticle: (_i, _n, st) => {
        const a = Math.random() * Math.PI * 2;
        const rad = 0.8 + Math.random() * 6.5;
        st.x = targetGround.x + Math.cos(a) * rad;
        st.y = Math.random() * 1.8;
        st.z = targetGround.z + Math.sin(a) * rad;
        st.vx = (Math.random() - 0.5) * 1.5;
        st.vy = 2.6 + Math.random() * 5.2;
        st.vz = (Math.random() - 0.5) * 1.5;
        st.size = 0.28 + Math.random() * 0.45;
        st.delay = Math.random() * 0.38;
        st.life = 0.55 + Math.random() * 0.45;
      },
    });
    group.add(fieldParticles.points);

    // フィールド全体照明（lowPowerMode 時は省略）
    let ultLight = null;
    if (!this.lowPowerMode) {
      ultLight = new THREE.PointLight(palette.light, 0, 24, 1.6);
      ultLight.position.set(targetGround.x, 4.2, targetGround.z);
      group.add(ultLight);
    }

    const effect = {
      elapsed: 0,
      duration,
      group,
      update: (dt, t, elapsed) => {
        // 魔法陣の展開・維持・霧散
        const openT = easeOutBack(clamp01(t / 0.22));
        const fadeOut = 1.0 - smoothstepJS(0.76, 1.0, t);

        casterCircleMat.uniforms.uTime.value = elapsed;
        casterCircleMat.uniforms.uOpacity.value = fadeOut * 0.66;
        casterCircle.scale.setScalar(3.1 * openT);

        targetCircleMat.uniforms.uTime.value = elapsed;
        targetCircleMat.uniforms.uOpacity.value = fadeOut * 0.7;
        targetCircle.scale.setScalar(4.1 * openT);

        const skyOpen = easeOutCubic(clamp01((t - 0.1) / 0.24));
        skyGateMat.uniforms.uTime.value = elapsed;
        skyGateMat.uniforms.uOpacity.value = t >= 0.1 ? fadeOut * 0.64 : 0;
        skyGate.scale.setScalar(4.8 * skyOpen);

        // クライマックス属性大演出
        for (const fn of climaxUpdaters) fn(t, elapsed);

        // クライマックス着弾大爆発（約55%地点）
        if (!climaxBurstFired && t >= 0.55) {
          climaxBurstFired = true;
          this.playImpactBurst({
            targetPos: targetCenter,
            element,
            powerTier: "large",
          });
        }

        // フィニッシュ巨大地面ショックウェーブ
        const waveT = clamp01((t - 0.54) / 0.42);
        megaWaveMat.uniforms.uTime.value = elapsed;
        megaWaveMat.uniforms.uProgress.value = easeOutCubic(waveT);
        megaWaveMat.uniforms.uOpacity.value = t >= 0.54 ? 0.72 : 0;
        megaWave.scale.setScalar(lerp(1.0, 7.6, easeOutCubic(waveT)));

        // フィールドパーティクル
        const pos = fieldParticles.positions;
        const vel = fieldParticles.velocities;
        const alp = fieldParticles.alphas;
        const meta = fieldParticles.meta;

        for (let i = 0; i < fieldParticles.count; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          const lt = (t - meta[i4]) / meta[i4 + 1];
          if (lt < 0 || lt > 1) {
            alp[i] = 0;
            continue;
          }
          pos[i3] += vel[i3] * dt;
          pos[i3 + 1] += vel[i3 + 1] * dt;
          pos[i3 + 2] += vel[i3 + 2] * dt;
          alp[i] = Math.sin(lt * Math.PI) * 0.74;
        }
        fieldParticles.posAttr.needsUpdate = true;
        fieldParticles.alphaAttr.needsUpdate = true;

        if (ultLight) {
          const pulse = 0.8 + 0.22 * Math.sin(elapsed * 12.0);
          ultLight.intensity = 5.5 * smoothstepJS(0.1, 0.35, t) * fadeOut * pulse * this._flashScale();
        }
      },
      dispose: () => disposeObjectTree(group),
    };

    return this._registerEffect(effect);
  }

  // =========================================================================
  // 毎フレーム更新・一括クリア・完全破棄
  // =========================================================================
  update(dt) {
    if (this._disposed || this._activeEffects.length === 0) return;
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    if (safeDt <= 0) return;

    for (let i = this._activeEffects.length - 1; i >= 0; i--) {
      const fx = this._activeEffects[i];
      fx.elapsed += safeDt;
      const t = clamp01(fx.elapsed / fx.duration);
      try {
        fx.update(safeDt, t, fx.elapsed);
      } catch (err) {
        // 1エフェクトの異常で60fpsループを止めない
        console.warn("[VFXSystem] effect update error:", err);
        this._activeEffects.splice(i, 1);
        this._removeEffect(fx);
        continue;
      }

      if (fx.elapsed >= fx.duration) {
        this._activeEffects.splice(i, 1);
        this._removeEffect(fx);
      }
    }
  }

  clearAll() {
    while (this._activeEffects.length > 0) {
      const fx = this._activeEffects.pop();
      this._removeEffect(fx);
    }
  }

  dispose() {
    if (this._disposed) return;
    this.clearAll();
    this._disposed = true;

    if (this._vfxRoot && this._vfxRoot.parent) {
      this._vfxRoot.parent.remove(this._vfxRoot);
    }

    if (this._shared) {
      const seen = new Set();
      for (const key of Object.keys(this._shared)) {
        const geo = this._shared[key];
        if (geo && !seen.has(geo)) {
          seen.add(geo);
          geo.dispose();
        }
      }
      this._shared = null;
    }
  }
}

// JS版 smoothstep
function smoothstepJS(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
