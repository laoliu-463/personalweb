// Lilac Arbor 3D 倒置垂吊紫藤花棚 WebGL 引擎（Three.js r154）
// 特性：
// - 100x129 RGB 地形驱动的拱形点云（两侧与顶棚繁盛垂挂，中央深邃暗色开放）
// - 8x7 双精灵图集（Sheet A / 水平镜像 Sheet B）+ Sigmoid 混合 + 倒置镜像 scaleY(-1)
// - 花朵绝不乱转只微风轻摆；藤叶与顶棚随机角度 + 暖紫高度晕染（零绿色）
// - 光标精准排斥与发亮 + 虚拟滚轮/触摸/键盘无缝循环漫游 + 自动前向缓漂
// - 悬停 #go 按钮粒子四散成暖色散景光斑、FOV 拓宽、叶片渐隐；移开平滑重组
// - EffectComposer 后处理：UnrealBloom + 响应式色散 + 速度感应暗角 + 胶片颗粒 + 丁达尔光束 + 浮尘

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {
  VirtualScroll,
  computeIdleDriftDelta,
  computeScrollRange,
  wrapProgress,
} from './virtual-scroll';

export interface ArborEngineOptions {
  container: HTMLElement;
  mode?: 'hero' | 'ambient';
  enableVirtualScroll?: boolean;
  onReady?: () => void;
  onIntroShown?: () => void;
  onHoverChange?: (hovering: boolean) => void;
}

export interface ArborEngineState {
  ready: boolean;
  introShown: boolean;
  hovering: boolean;
  hoverProgress: number;
  scrollProgress: number;
  running: boolean;
  webgl: boolean;
}

const CORRIDOR_LEN = 128;
const BASE_FOV = 27;
const FOV_MULTIPLIER = 1.2;

export function computeChromaticIntensity(width: number): number {
  return Math.max(0.4, Math.min(1, 1 - (1 - (width - 768) / 672) * 0.6));
}

export function computeVignetteShrink(velocity: number): number {
  return Math.min(0.5, (Math.min(10, Math.abs(velocity)) / 10) * 0.5);
}

export function smoothstep01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}

function classifyTerrainPool(r: number, g: number, b: number): number {
  const dist = (tr: number, tg: number, tb: number) =>
    Math.hypot(r - tr, g - tg, b - tb);
  const d0 = dist(216, 176, 88);
  const d1 = dist(210, 190, 201);
  const d2 = dist(152, 190, 190);
  const minD = Math.min(d0, d1, d2);
  if (minD < 52) {
    if (minD === d0) return 0; // 蜜桃葡萄 + 粉花
    if (minD === d1) return 1; // 淡紫藤（主区）
    return 2; // 深紫藤 + 混合花穗
  }
  if (r < 28 && g < 20 && b < 34) return 4; // floor -> 翻转后成为顶部花棚穹顶
  return 3; // leaves（无绿酒红/古铜/梅紫藤叶 + 星芒）
}

const CANOPY_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uCameraZ;
  uniform float uCorridorLen;
  uniform float uViewportHeight;
  uniform float uPixelRatio;
  uniform float uFlowerBaseScale;
  uniform float uLeavesBaseScale;
  uniform float uFlowerBloomDistance;
  uniform float uLeafGrowDistance;
  uniform float uNegativeSpaceDeepness;
  uniform vec2 uTerrainOffset;
  uniform float uCamNear;
  uniform float uCamFar;
  uniform vec2 uMouse;
  uniform float uMouseActive;
  uniform float uRepulsionStrength;
  uniform float uInteractionPositionOffset;
  uniform float uHoverProgress;
  uniform float uIntroProgress;
  uniform float uAspect;

  attribute float aSeed;
  attribute float aNoise;
  attribute float aPool;
  attribute float aScale;
  attribute vec3 aDispersal;

  varying float vSeed;
  varying float vNoise;
  varying float vPool;
  varying float vHover;
  varying float vGrowAnim;
  varying float vFogFactor;
  varying float vWorldY;
  varying float vDispersal;

  void main() {
    vSeed = aSeed;
    vNoise = aNoise;
    vPool = aPool;

    float isLeaf = step(2.5, aPool) * step(aPool, 3.5);
    float smoothHover = uHoverProgress * uHoverProgress * (3.0 - 2.0 * uHoverProgress);
    vDispersal = smoothHover;

    // 沿 Z 轴无缝循环包装到相机前方可视深度 [uCameraZ - 76, uCameraZ + 8]
    vec3 pos = position;
    float relZ = mod(pos.z - (uCameraZ - 76.0), uCorridorLen) - 76.0;
    pos.z = uCameraZ + relZ;

    // 柔和微风起伏与负空间景深偏移
    float breeze = sin(uTime * (0.55 + aSeed * 0.5) + pos.z * 0.14 + aNoise * 6.2831);
    pos.x += breeze * (0.28 + 0.18 * (1.0 - isLeaf)) + (uTerrainOffset.x - 1.0);
    pos.y += cos(uTime * 0.42 + aSeed * 6.2831) * 0.16 - uNegativeSpaceDeepness * (1.0 - abs(pos.x) * 0.04) + (uTerrainOffset.y - 0.33);

    // 距离驱动的生长开花动画
    float distToCam = max(0.0, uCameraZ - pos.z);
    float growDist = mix(uFlowerBloomDistance, uLeafGrowDistance, isLeaf);
    float distGrow = smoothstep(uCamFar, growDist, distToCam);
    float introGrow = smoothstep(0.0, 1.0, clamp(uIntroProgress * 1.35 - aSeed * 0.35, 0.0, 1.0));
    float growAnim = clamp(distGrow * 0.72 + 0.28, 0.0, 1.0) * introGrow;
    vGrowAnim = growAnim;

    // 悬停 #go 粒子四散飞向周围空间形成满屏浮游光斑（dispersalAmountMultiplier = 1.334）
    vec3 dispersedOffset = aDispersal * (smoothHover * 1.334);
    pos += dispersedOffset;

    // 计算当前投影以精确匹配镜像画布下的真实鼠标光标
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;
    vec2 ndc = clipPos.xy / max(0.0001, clipPos.w);

    // 因为 canvas 使用 CSS transform: scaleY(-1)，屏幕顶部(uMouse.y=1) 对应 WebGL ndc.y=-1
    vec2 mouseNdc = vec2(uMouse.x * 2.0 - 1.0, 1.0 - uMouse.y * 2.0);
    vec2 delta = ndc - mouseNdc;
    delta.x *= uAspect;
    float mouseDist = length(delta);

    float nearMask = smoothstep(68.0, 6.0, -mvPos.z);
    float hover = smoothstep(0.36, 0.0, mouseDist) * uMouseActive * nearMask * (1.0 - smoothHover * 0.85);
    vHover = hover;

    // 光标排斥推开（在视图空间沿远离光标方向推开，形成跟随鼠标的发光花洞）
    if (hover > 0.001) {
      vec2 pushDir = normalize(delta + vec2(0.0001, 0.0001));
      pushDir.x /= max(0.4, uAspect);
      float pushMag = hover * uRepulsionStrength * (3.2 + uInteractionPositionOffset * 4.5);
      mvPos.xy += pushDir * pushMag;
      mvPos.z -= hover * uInteractionPositionOffset * 1.2;
    }

    vWorldY = pos.y + 4.0;

    // 雾效：uCamNear 10 到 uCamFar 77 柔和融入暗夜背景
    float depth = -mvPos.z;
    vFogFactor = clamp((depth - uCamNear) / max(1.0, uCamFar - uCamNear), 0.0, 1.0);

    gl_Position = projectionMatrix * mvPos;

    // 精灵像素尺寸：兼顾垂吊紫藤的清晰细节、纵深层次与低 overdraw 的 60fps 流畅性能
    float baseScale = mix(uFlowerBaseScale, uLeavesBaseScale, isLeaf);
    float viewportScale = (uViewportHeight / 900.0) * uPixelRatio;
    float rawSize = (baseScale / 1.95) * aScale * viewportScale * growAnim / max(8.5, depth);
    float orbSize = (135.0 + aSeed * 360.0) * viewportScale / max(7.0, depth);
    float finalSize = mix(rawSize, orbSize, smoothHover);

    // 靠近光标的花朵略微放大呼吸
    finalSize *= 1.0 + hover * (1.0 - isLeaf) * 0.24;

    gl_PointSize = clamp(finalSize, 2.0, 148.0 * uPixelRatio);
  }
`;

const CANOPY_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlasA;
  uniform sampler2D uAtlasB;
  uniform float uTime;
  uniform float uSpriteSheetMix;
  uniform float uSigmoidSteepness;
  uniform float uBrightnessOnTouch;
  uniform float uHoverProgress;
  uniform float uAmbientDim;

  varying float vSeed;
  varying float vNoise;
  varying float vPool;
  varying float vHover;
  varying float vGrowAnim;
  varying float vFogFactor;
  varying float vWorldY;
  varying float vDispersal;

  void main() {
    float isLeaf = step(2.5, vPool) * step(vPool, 3.5);
    float isFloorPool = step(3.5, vPool);

    // 四散为散景光斑时的圆形渐变
    vec2 centered = gl_PointCoord - 0.5;
    float radialDist = length(centered);

    // 决定行号（0..6）与列号（0..7）
    float row = 2.0;
    if (vPool < 0.5) {
      // pool 0 -> rows 0-1（蜜桃葡萄 + 粉花）
      row = step(0.45, vSeed);
    } else if (vPool < 1.5) {
      // pool 1 -> row 2（淡紫藤，最大区域）
      row = 2.0;
    } else if (vPool < 2.5) {
      // pool 2 -> rows 3-4（深紫藤 + 混合花穗）
      row = 3.0 + step(0.52, vSeed);
    } else if (vPool < 3.5) {
      // leaves -> row 5
      row = 5.0;
    } else {
      // floor/ceiling -> row 6
      row = 6.0;
    }

    float col = mix(
      clamp(ceil(vNoise * 8.0) - 1.0, 0.0, 7.0),
      clamp(ceil(vSeed * 8.0) - 1.0, 0.0, 7.0),
      isLeaf
    );
    float isSparkle = isLeaf * step(6.5, col);

    // 花朵绝不乱转：仅藤叶与顶棚有随机旋转角度，紫藤只做轻柔微风摆动
    float randomAngle = (vSeed * 6.2831853 * 2.0 - 6.2831853) * max(floor(isLeaf + 0.5), isFloorPool);
    float rotAngle = randomAngle * vGrowAnim + sin(vSeed * 12.566 + uTime * (0.45 + vSeed * 0.65)) * 0.3;

    float c = cos(rotAngle);
    float s = sin(rotAngle);
    vec2 localUv = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) - 0.5;
    vec2 rotUv = vec2(localUv.x * c - localUv.y * s, localUv.x * s + localUv.y * c) + 0.5;

    // 防止旋转越界串采相邻格
    float inBounds = step(0.015, rotUv.x) * step(rotUv.x, 0.985) * step(0.015, rotUv.y) * step(rotUv.y, 0.985);

    // 纹理坐标系：flipY=true，row=0 在图片顶部(v in [6/7, 1])，row=6 在底部(v in [0, 1/7])
    vec2 cellUv = vec2(
      (col + clamp(rotUv.x, 0.015, 0.985)) / 8.0,
      ((6.0 - row) + clamp(rotUv.y, 0.015, 0.985)) / 7.0
    );

    vec4 texA = texture2D(uAtlasA, cellUv);
    vec4 texB = texture2D(uAtlasB, cellUv);
    float sheetMix = 1.0 / (1.0 + exp(-uSigmoidSteepness * (vSeed - uSpriteSheetMix)));
    vec4 sprite = mix(texA, texB, sheetMix);
    sprite.a *= inBounds;

    // 叶片高度暖紫晕染（绝无青绿）；花朵保留丰富立体色阶，避免 bloom 过曝泛白
    vec4 leafSheen = mix(vec4(1.0), vec4(0.92, 0.78, 0.98, 1.0) * 1.5, clamp(vWorldY, 0.0, 2.0) * 0.5);
    sprite.rgb *= mix(vec3(0.84), leafSheen.rgb * 0.65, isLeaf * (1.0 - isSparkle));

    // 光标附近花朵增亮：rgb *= 1 + (1 - isLeaf) * uBrightnessOnTouch * hover * 10
    float touchBoost = 1.0 + (1.0 - isLeaf) * uBrightnessOnTouch * vHover * 10.0;
    // 柔和非线性增益，让光标周围花朵璀璨发光但不丢失花瓣纹理
    sprite.rgb *= 1.0 + min(touchBoost - 1.0, 1.55);

    // 四散态：柔和发光的黄金、粉红、淡紫散景光斑
    vec3 orbColor = vec3(0.86, 0.74, 1.0); // lilac
    if (vPool < 0.5) {
      orbColor = vec3(1.0, 0.78, 0.54); // golden peach
    } else if (vPool > 1.5 && vPool < 2.5) {
      orbColor = vec3(1.0, 0.56, 0.78); // rose pink
    } else if (isSparkle > 0.5) {
      orbColor = vec3(1.0, 0.88, 0.66); // warm sparkle
    } else if (vPool > 3.5) {
      orbColor = vec3(1.0, 0.74, 0.90);
    }

    float orbCore = exp(-radialDist * radialDist * 11.0);
    float orbHalo = exp(-radialDist * radialDist * 3.4) * 0.62;
    float orbAlpha = clamp((orbCore + orbHalo) * smoothstep(0.5, 0.32, radialDist), 0.0, 1.0);
    // 四散时叶片渐隐，仅留暖星芒与花朵化作光斑
    float leafFade = mix(1.0, isSparkle, smoothstep(0.08, 0.72, vDispersal));
    orbAlpha *= leafFade;

    vec3 finalRgb = mix(sprite.rgb, orbColor * (1.35 + orbCore * 0.95), smoothstep(0.15, 0.85, vDispersal));
    float finalAlpha = mix(sprite.a, orbAlpha, smoothstep(0.12, 0.78, vDispersal));

    // 远景雾化至暗夜舞台
    float fogKeep = 1.0 - smoothstep(0.0, 1.0, vFogFactor);
    finalRgb *= mix(pow(fogKeep, 0.85), mix(fogKeep, 1.0, 0.68), vDispersal);
    finalAlpha *= mix(pow(fogKeep, 0.75), mix(fogKeep, 0.95, 0.72), vDispersal);

    // 内页轻量氛围模式柔和降低亮度，保护正文阅读对比度
    finalRgb *= uAmbientDim;

    if (finalAlpha < 0.015) discard;
    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

const DUST_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uCameraZ;
  uniform float uCorridorLen;
  uniform float uDustSize;
  uniform float uPixelRatio;

  attribute float aPhase;
  attribute float aSpeed;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float relZ = mod(pos.z - (uCameraZ - 64.0), uCorridorLen) - 64.0;
    pos.z = uCameraZ + relZ;
    pos.x += sin(uTime * 0.35 * aSpeed + aPhase) * 0.85;
    pos.y += cos(uTime * 0.28 * aSpeed + aPhase * 1.7) * 0.65;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float depth = max(2.0, -mvPos.z);
    // max alpha 0.05, fade speed 1.3
    float twinkle = 0.5 + 0.5 * sin(uTime * 1.3 + aPhase * 6.2831);
    float depthFade = smoothstep(64.0, 16.0, depth) * smoothstep(2.0, 8.0, depth);
    vAlpha = 0.05 * twinkle * depthFade;

    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((uDustSize * uPixelRatio) / (depth * 0.16), 2.0, 64.0 * uPixelRatio);
  }
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uDustMap;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uDustMap, gl_PointCoord);
    float a = tex.a * vAlpha;
    if (a < 0.002) discard;
    gl_FragColor = vec4(tex.rgb, a);
  }
`;

const POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSplitIntensity: { value: 0.7 },
    uVignetteShrink: { value: 0 },
    uGrainAlpha: { value: 0.02 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSplitIntensity;
    uniform float uVignetteShrink;
    uniform float uGrainAlpha;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // 响应式色散 split pass（边缘轻微红紫/青蓝分离）
      vec2 offset = centered * dist * 0.0085 * uSplitIntensity;
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 color = vec3(r, g, b);

      // 柔和暗夜舞台基色（约 #0E0E0E 柔灰黑，保留深邃层次）
      vec3 stageBase = vec3(0.055, 0.052, 0.062);
      color = max(color, stageBase * (1.0 - dist * 0.55));

      // 随滚速收缩的暗角（|velocity| 0->10 映射 shrink 0->0.5）
      float outerR = max(0.38, 0.92 - uVignetteShrink * 0.42);
      float innerR = max(0.14, 0.34 - uVignetteShrink * 0.18);
      float vig = 1.0 - smoothstep(innerR, outerR, dist) * (0.48 + uVignetteShrink * 0.45);
      color *= vig;

      // 细腻电影胶片颗粒（alpha 0.02）
      float grain = (hash12(vUv * vec2(1280.0, 720.0) + fract(uTime * 17.3)) - 0.5) * uGrainAlpha;
      color += grain;

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function makeTexture(img: HTMLImageElement, srgb = true): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.needsUpdate = true;
  tex.flipY = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (srgb && 'SRGBColorSpace' in THREE) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

export class ArborEngine {
  private readonly container: HTMLElement;
  private readonly mode: 'hero' | 'ambient';
  private readonly enableVirtualScroll: boolean;
  private readonly onReady: (() => void) | undefined;
  private readonly onIntroShown: (() => void) | undefined;
  private readonly onHoverChange: ((hovering: boolean) => void) | undefined;
  private readonly reducedMotionMedia: MediaQueryList | null;
  private reducedMotion = false;
  private paused = false;
  private nativeScrollOffset = 0;

  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private postPass: ShaderPass | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private breathContainer: THREE.Group | null = null;
  private cameraRig: THREE.Group | null = null;
  private canopyMaterial: THREE.ShaderMaterial | null = null;
  private dustMaterial: THREE.ShaderMaterial | null = null;
  private godRayMeshes: THREE.Mesh[] = [];
  private cameraCurve: THREE.CatmullRomCurve3 | null = null;
  private virtualScroll: VirtualScroll | null = null;

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private disposed = false;

  // 滚动与漫游状态
  private scrollU = 0;
  private scrollProgress = 0;
  private smoothProgress = 0;
  private scrollVelocity = 0;
  private autoScrollTarget = 1;
  private autoScrollFactor = 1;

  // 悬停四散状态
  private buttonHover = false;
  private buttonHoverProgress = 0;

  // 入场动画状态
  private introProgress = 0;
  private introAngle = -0.32;
  private ready = false;
  private introShown = false;
  private webglOk = false;

  // 光标平滑状态（规范：x = pageX/innerWidth, y = 1 - (pageY - scrollY)/innerHeight）
  private mouseTargetX = 0.78;
  private mouseTargetY = 0.22;
  private mouseAnimX = 0.78;
  private mouseAnimY = 0.22;
  private mouseActive = 0.85;

  private disposables: Array<{ dispose(): void }> = [];

  constructor(options: ArborEngineOptions) {
    this.container = options.container;
    this.mode = options.mode ?? 'hero';
    this.enableVirtualScroll = options.enableVirtualScroll ?? (this.mode === 'hero');
    this.onReady = options.onReady;
    this.onIntroShown = options.onIntroShown;
    this.onHoverChange = options.onHoverChange;
    this.reducedMotionMedia = typeof window !== 'undefined' && 'matchMedia' in window
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this.reducedMotion = this.reducedMotionMedia?.matches ?? false;
    this.reducedMotionMedia?.addEventListener('change', this.onReducedMotionChange);
    if (this.mode === 'ambient') {
      this.introProgress = 1;
      this.introAngle = 0;
      this.mouseActive = 0.35;
    }
    void this.init();
  }

  getState(): ArborEngineState {
    return {
      ready: this.ready,
      introShown: this.introShown,
      hovering: this.buttonHover,
      hoverProgress: this.buttonHoverProgress,
      scrollProgress: this.smoothProgress,
      running: !this.disposed && this.rafId !== 0,
      webgl: this.webglOk,
    };
  }

  startHoverTransition(): void {
    if (this.mode !== 'hero') return;
    this.buttonHover = true;
    this.autoScrollTarget = 0;
    this.onHoverChange?.(true);
  }

  stopHoverTransition(): void {
    if (this.mode !== 'hero') return;
    this.buttonHover = false;
    this.autoScrollTarget = 1;
    this.onHoverChange?.(false);
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused || this.disposed) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (this.ready && this.webglOk && !this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  setNativeScrollRatio(ratio: number): void {
    this.nativeScrollOffset = Math.max(0, ratio);
  }

  private async init(): Promise<void> {
    try {
      const [atlasAImg, atlasBImg, terrainImg, dustImg, ray1Img, ray2Img, ray3Img] =
        await Promise.all([
          loadImage('/arbor/atlas-a.png'),
          loadImage('/arbor/atlas-b.png'),
          loadImage('/arbor/terrain.png'),
          loadImage('/arbor/dust.png'),
          loadImage('/arbor/godray-1.png'),
          loadImage('/arbor/godray-2.png'),
          loadImage('/arbor/godray-3.png'),
        ]);

      if (this.disposed) return;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      this.renderer = renderer;
      this.webglOk = true;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setClearColor(0x0a090d, 1);
      if ('SRGBColorSpace' in THREE) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      }

      this.container.innerHTML = '';
      this.container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0a090d);

      const camera = new THREE.PerspectiveCamera(
        BASE_FOV,
        window.innerWidth / Math.max(1, window.innerHeight),
        1,
        77,
      );
      this.camera = camera;

      // 相机容器结构：cameraRig(样条位移) -> breathContainer(呼吸与入场俯仰) -> camera
      const cameraRig = new THREE.Group();
      const breathContainer = new THREE.Group();
      breathContainer.rotation.x = this.introAngle;
      breathContainer.add(camera);
      cameraRig.add(breathContainer);
      scene.add(cameraRig);
      this.cameraRig = cameraRig;
      this.breathContainer = breathContainer;

      // 烘焙闭合样条轨道（平滑蜿蜒穿过紫藤花棚长廊）
      const curvePts: THREE.Vector3[] = [];
      const segments = 16;
      for (let i = 0; i < segments; i++) {
        const t = i / segments;
        const angle = t * Math.PI * 2;
        curvePts.push(
          new THREE.Vector3(
            Math.sin(angle) * 1.45 + Math.sin(angle * 2) * 0.45,
            0.35 + Math.cos(angle) * 0.35,
            -t * CORRIDOR_LEN,
          ),
        );
      }
      this.cameraCurve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal');

      // 创建贴图
      const atlasATex = makeTexture(atlasAImg, true);
      const atlasBTex = makeTexture(atlasBImg, true);
      const dustTex = makeTexture(dustImg, true);
      const rayTextures = [ray1Img, ray2Img, ray3Img].map(img => makeTexture(img, true));
      this.disposables.push(atlasATex, atlasBTex, dustTex, ...rayTextures);

      // 从 100x129 地形图生成垂吊紫藤花棚点云
      const canopyPoints = this.buildCanopyPoints(terrainImg, atlasATex, atlasBTex, dpr);
      scene.add(canopyPoints);

      // 3D 飘浮尘埃粒子
      const dustPoints = this.buildDustPoints(dustTex, dpr);
      scene.add(dustPoints);

      // 3 层柔和丁达尔光束
      this.buildGodRays(scene, rayTextures);

      // 后处理管线：RenderPass -> UnrealBloom(strength .5, radius .2, threshold .4) -> Split+Vignette+Grain
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.44,
        0.2,
        0.44,
      );
      composer.addPass(bloomPass);

      const postPass = new ShaderPass(POST_SHADER);
      if (postPass.uniforms['uSplitIntensity']) {
        postPass.uniforms['uSplitIntensity'].value = computeChromaticIntensity(window.innerWidth);
      }
      composer.addPass(postPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.postPass = postPass;

      // 交互绑定
      window.addEventListener('resize', this.onResize, { passive: true });
      window.addEventListener('pointermove', this.onPointerMove, { passive: true });
      window.addEventListener('pointerleave', this.onPointerLeave, { passive: true });

      if (this.enableVirtualScroll) {
        this.virtualScroll = new VirtualScroll({
          mouseMultiplier: 1,
          touchMultiplier: 20,
          keyStep: 120,
          preventDefault: true,
        });
        this.virtualScroll.on(ev => {
          this.scrollU += ev.deltaY;
        });
      }

      this.ready = true;
      this.onReady?.();

      if (this.mode === 'ambient') {
        this.introShown = true;
        this.onIntroShown?.();
      }

      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    } catch {
      // WebGL 不可用或初始化中途异常时，彻底清理监听、虚拟滚动与部分 WebGL 资源并安全降级
      window.removeEventListener('resize', this.onResize);
      window.removeEventListener('pointermove', this.onPointerMove);
      window.removeEventListener('pointerleave', this.onPointerLeave);
      this.virtualScroll?.destroy();
      this.virtualScroll = null;
      this.cleanupWebGL();
      this.webglOk = false;
      this.ready = true;
      this.introShown = true;
      this.onReady?.();
      this.onIntroShown?.();
    }
  }

  private cleanupWebGL(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.postPass = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.canopyMaterial = null;
    this.dustMaterial = null;
    this.godRayMeshes = [];
    this.container.innerHTML = '';
  }

  private buildCanopyPoints(
    terrainImg: HTMLImageElement,
    atlasA: THREE.Texture,
    atlasB: THREE.Texture,
    dpr: number,
  ): THREE.Points {
    const w = terrainImg.naturalWidth || 100;
    const h = terrainImg.naturalHeight || 129;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    let pixels: Uint8ClampedArray;
    if (ctx) {
      ctx.drawImage(terrainImg, 0, 0, w, h);
      pixels = ctx.getImageData(0, 0, w, h).data;
    } else {
      pixels = new Uint8ClampedArray(w * h * 4);
    }

    const positions: number[] = [];
    const seeds: number[] = [];
    const noises: number[] = [];
    const pools: number[] = [];
    const scales: number[] = [];
    const dispersals: number[] = [];

    // 确定性伪随机，保证画面构图稳定优雅
    let rngState = 133791;
    const rand = () => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 4294967296;
    };

    const strideX = this.mode === 'ambient' ? 3 : 2;
    const strideY = this.mode === 'ambient' ? 3 : 2;

    for (let gy = 0; gy < h; gy += strideY) {
      for (let gx = 0; gx < w; gx += strideX) {
        const idx = (gy * w + gx) * 4;
        const pool = classifyTerrainPool(
          pixels[idx] ?? 0,
          pixels[idx + 1] ?? 0,
          pixels[idx + 2] ?? 0,
        );

        const u = (gx / Math.max(1, w - 1)) * 2 - 1; // -1..1
        const absU = Math.abs(u);
        const zBase = -(gy / h) * CORRIDOR_LEN;

        // 中央区（|u| < 0.28）形成屏幕顶部的拱顶花棚垂帘，正中标题区保持深邃暗色开放
        if (absU < 0.26 && pool === 4 && rand() > 0.55) continue;
        if (absU < 0.16 && pool !== 4 && rand() > 0.48) continue;

        // 拱门截面（精准匹配 FOV 27°：depth=20..45 时 halfH=4.8..10.8, halfW=7.7..17.3）
        // 记住 WebGL 中 y 越小 -> CSS scaleY(-1) 翻转后越靠近屏幕顶部！
        const copies = this.mode === 'hero' && pool !== 4 && absU >= 0.26 ? (rand() < 0.22 ? 2 : 1) : 1;
        for (let c = 0; c < copies; c++) {
          let x: number;
          let y: number;

          if (absU < 0.30) {
            // 顶部拱顶垂帘（翻转后挂满屏幕上沿 26%，居中下方完全留白给主标题）
            const archLift = (0.30 - absU) / 0.30; // 中心更靠近屏幕最顶部
            x = u * 18.0 + (rand() - 0.5) * 1.4;
            y = -3.8 - archLift * 2.2 + (rand() - 0.5) * 1.1;
          } else {
            // 左右拱形垂吊花墙，环抱屏幕顶角与左右两侧，中心留出开阔暗区
            const tWall = (absU - 0.30) / 0.70; // 0..1
            const archAngle = tWall * (Math.PI * 0.54);
            const radiusX = 4.6 + tWall * 6.8 + (rand() - 0.5) * 2.2;
            x = Math.sign(u) * (3.6 + Math.sin(archAngle) * radiusX);
            y = -4.5 + (1.0 - Math.cos(archAngle)) * 10.6 + (rand() - 0.5) * 2.0;
          }

          const z = zBase + (rand() - 0.5) * 1.45;
          const seed = rand();
          const noise = rand();

          // 花朵比藤叶层次更丰富、紫藤更修长垂坠
          let scale = 0.78 + rand() * 0.64;
          if (pool === 1) scale *= 1.24; // 淡紫藤主导视觉
          if (pool === 0) scale *= 1.05; // 蜜桃葡萄与粉花点缀
          if (pool === 3) scale *= 0.88; // 藤叶作暗雅底衬
          if (pool === 4) scale *= 1.12; // 顶棚垂花

          // 悬停四散目标偏移（按 randomnessWeight = 0.53，在宽 FOV 下铺满丰盈的浮游光海）
          const dirX = x / Math.max(1, Math.hypot(x, y));
          const dirY = y / Math.max(1, Math.hypot(x, y));
          const rx = (rand() * 2 - 1) * 24;
          const ry = (rand() * 2 - 1) * 15;
          const rz = (rand() * 2 - 1) * 18;
          const rw = 0.53;
          const dx = rx * rw + dirX * (6 + rand() * 10) * (1 - rw) - x * 0.35;
          const dy = ry * rw + dirY * (4 + rand() * 8) * (1 - rw) - y * 0.25;
          const dz = rz * rw + (rand() - 0.4) * 14 * (1 - rw);

          positions.push(x, y, z);
          seeds.push(seed);
          noises.push(noise);
          pools.push(pool);
          scales.push(scale);
          dispersals.push(dx, dy, dz);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('aNoise', new THREE.Float32BufferAttribute(noises, 1));
    geometry.setAttribute('aPool', new THREE.Float32BufferAttribute(pools, 1));
    geometry.setAttribute('aScale', new THREE.Float32BufferAttribute(scales, 1));
    geometry.setAttribute('aDispersal', new THREE.Float32BufferAttribute(dispersals, 3));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uAtlasA: { value: atlasA },
        uAtlasB: { value: atlasB },
        uTime: { value: 0 },
        uCameraZ: { value: 0 },
        uCorridorLen: { value: CORRIDOR_LEN },
        uViewportHeight: { value: window.innerHeight },
        uPixelRatio: { value: dpr },
        uFlowerBaseScale: { value: 3853 },
        uLeavesBaseScale: { value: 2500 },
        uFlowerBloomDistance: { value: 24 },
        uLeafGrowDistance: { value: 55 },
        uNegativeSpaceDeepness: { value: 0.184 },
        uTerrainOffset: { value: new THREE.Vector2(1, 0.33) },
        uCamNear: { value: 10 },
        uCamFar: { value: 77 },
        uSpriteSheetMix: { value: 0.5 },
        uSigmoidSteepness: { value: 15 },
        uMouse: { value: new THREE.Vector2(this.mouseAnimX, this.mouseAnimY) },
        uMouseActive: { value: this.mouseActive },
        uRepulsionStrength: { value: 0.5 },
        uInteractionPositionOffset: { value: 0.32 },
        uBrightnessOnTouch: { value: 0.5 },
        uHoverProgress: { value: 0 },
        uIntroProgress: { value: this.introProgress },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uAmbientDim: { value: this.mode === 'ambient' ? 0.56 : 1.0 },
      },
      vertexShader: CANOPY_VERTEX_SHADER,
      fragmentShader: CANOPY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });

    this.canopyMaterial = material;
    this.disposables.push(geometry, material);

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  }

  private buildDustPoints(dustTex: THREE.Texture, dpr: number): THREE.Points {
    const count = this.mode === 'ambient' ? 90 : 180;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * 16;
      positions[i * 3 + 1] = (Math.random() * 2 - 1) * 9;
      positions[i * 3 + 2] = -Math.random() * CORRIDOR_LEN;
      phases[i] = Math.random();
      speeds[i] = 0.6 + Math.random() * 0.9;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uDustMap: { value: dustTex },
        uTime: { value: 0 },
        uCameraZ: { value: 0 },
        uCorridorLen: { value: CORRIDOR_LEN },
        uDustSize: { value: 72 },
        uPixelRatio: { value: dpr },
      },
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.dustMaterial = material;
    this.disposables.push(geometry, material);

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  }

  private buildGodRays(scene: THREE.Scene, textures: THREE.Texture[]): void {
    const specs = [
      { x: -5.5, y: -2.2, z: -26, w: 18, h: 18, op: 0.14 },
      { x: 0.8, y: -2.6, z: -38, w: 24, h: 20, op: 0.12 },
      { x: 6.0, y: -2.0, z: -31, w: 19, h: 18, op: 0.13 },
    ];
    const geo = new THREE.PlaneGeometry(1, 1);
    this.disposables.push(geo);

    textures.forEach((tex, i) => {
      const s = specs[i];
      if (!s) return;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: this.mode === 'ambient' ? s.op * 0.55 : s.op,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(s.w, s.h, 1);
      mesh.position.set(s.x, s.y, s.z);
      mesh.userData = { baseX: s.x, baseY: s.y, offsetZ: s.z, phase: i * 2.1 };
      scene.add(mesh);
      this.godRayMeshes.push(mesh);
    });
  }

  private readonly onResize = (): void => {
    if (!this.renderer || !this.camera || !this.composer) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass?.setSize(w, h);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.canopyMaterial) {
      const u = this.canopyMaterial.uniforms;
      if (u['uViewportHeight']) u['uViewportHeight'].value = h;
      if (u['uPixelRatio']) u['uPixelRatio'].value = dpr;
      if (u['uAspect']) u['uAspect'].value = w / h;
    }
    if (this.dustMaterial?.uniforms['uPixelRatio']) {
      this.dustMaterial.uniforms['uPixelRatio'].value = dpr;
    }
    if (this.postPass?.uniforms['uSplitIntensity']) {
      this.postPass.uniforms['uSplitIntensity'].value = computeChromaticIntensity(w);
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    // 严格遵守规范：x = pageX / innerWidth, y = 1 - (pageY - scrollY) / innerHeight
    this.mouseTargetX = Math.max(0, Math.min(1, event.pageX / w));
    this.mouseTargetY = Math.max(0, Math.min(1, 1 - (event.pageY - window.scrollY) / h));
    this.mouseActive = this.mode === 'ambient' ? 0.4 : 1.0;
  };

  private readonly onPointerLeave = (): void => {
    if (this.mode === 'ambient') {
      this.mouseActive = 0.25;
    }
  };

  private readonly onReducedMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
  };

  private readonly tick = (now: number): void => {
    if (this.disposed) return;
    const dtMs = Math.min(50, Math.max(1, now - this.lastTime));
    const dt = dtMs / 1000;
    this.lastTime = now;
    this.elapsed += dt;

    // 1) 入场动画：呼吸容器由初始角度缓动归零，点云绽放并在 ~0.75s 后浮现 UI
    if (this.introProgress < 1) {
      this.introProgress = Math.min(1, this.introProgress + dt * 0.92);
      this.introAngle += (0 - this.introAngle) * Math.min(1, dt * 2.4);
      if (!this.introShown && this.introProgress >= 0.55) {
        this.introShown = true;
        this.onIntroShown?.();
      }
    }

    // 2) 空闲前向缓漂（reduced-motion 时大幅降速保护防眩晕体验）
    this.autoScrollFactor += (this.autoScrollTarget - this.autoScrollFactor) * Math.min(1, 0.25 * (dtMs / 16.67));
    const motionScale = this.reducedMotion ? 0.12 : 1;
    const driftSpeedScale = (this.mode === 'ambient' ? 0.45 : 1) * motionScale;
    this.scrollU += computeIdleDriftDelta(this.autoScrollFactor * driftSpeedScale, dtMs, 1);

    // 3) 虚拟滚动与原生滚动联动进度 + 0.15 柔和阻尼
    const range = computeScrollRange(window.innerWidth, window.innerHeight);
    const prevTarget = this.scrollProgress;
    this.scrollProgress = -this.scrollU / range + this.nativeScrollOffset * 0.35;
    const instantVel = ((this.scrollProgress - prevTarget) / Math.max(0.001, dt)) * 42;
    this.scrollVelocity += (instantVel - this.scrollVelocity) * Math.min(1, dt * 6);

    const cameraEase = 0.15;
    this.smoothProgress += (this.scrollProgress - this.smoothProgress) * Math.min(1, cameraEase * (dtMs / 16.67));

    // 4) 悬停 #go 四散进度：进入 2.5/s，离开 3.0/s
    const hoverTarget = this.buttonHover ? 1 : 0;
    const hoverRate = this.buttonHover ? 2.5 : 3.0;
    this.buttonHoverProgress += (hoverTarget - this.buttonHoverProgress) * Math.min(1, dt * hoverRate);
    if (Math.abs(hoverTarget - this.buttonHoverProgress) < 0.0005) {
      this.buttonHoverProgress = hoverTarget;
    }

    // 5) 光标平滑跟随
    const mLerp = Math.min(1, dt * 8.5);
    this.mouseAnimX += (this.mouseTargetX - this.mouseAnimX) * mLerp;
    this.mouseAnimY += (this.mouseTargetY - this.mouseAnimY) * mLerp;

    // 6) 更新相机沿样条路径的位置、呼吸摆动与 FOV 拓宽
    if (this.camera && this.cameraRig && this.breathContainer && this.cameraCurve) {
      const wrapped = wrapProgress(this.smoothProgress);
      const pos = this.cameraCurve.getPoint(wrapped);
      const ahead = this.cameraCurve.getPoint(wrapProgress(wrapped + 0.03));

      // 保持沿负 Z 轴单调前进的平滑相机坐标，点云着色器自动做 Z 周期循环
      const worldZ = -this.smoothProgress * CORRIDOR_LEN;
      this.cameraRig.position.set(pos.x, pos.y, worldZ);

      // 朝前方花棚柔和凝视，附带轻微光标视差转向（reduced-motion 柔化摆幅）
      const lookYaw = (this.mouseAnimX - 0.5) * -0.045 * motionScale;
      const lookPitch = (this.mouseAnimY - 0.5) * -0.03 * motionScale;
      const breathX = Math.sin(this.elapsed * 0.48) * 0.018 * motionScale;
      this.breathContainer.rotation.x = this.introAngle + breathX + lookPitch;
      this.breathContainer.rotation.y = (pos.x - ahead.x) * 0.04 + lookYaw;

      // 悬停四散时 FOV 拓宽：1 + p * 1.2
      const nextFov = BASE_FOV * (1 + this.buttonHoverProgress * FOV_MULTIPLIER);
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }

      // 更新着色器 uniforms
      if (this.canopyMaterial) {
        const u = this.canopyMaterial.uniforms;
        if (u['uTime']) u['uTime'].value = this.elapsed;
        if (u['uCameraZ']) u['uCameraZ'].value = worldZ;
        if (u['uMouse']) (u['uMouse'].value as THREE.Vector2).set(this.mouseAnimX, this.mouseAnimY);
        if (u['uMouseActive']) u['uMouseActive'].value = this.mouseActive;
        if (u['uHoverProgress']) u['uHoverProgress'].value = this.buttonHoverProgress;
        if (u['uIntroProgress']) u['uIntroProgress'].value = this.introProgress;
      }

      if (this.dustMaterial) {
        const du = this.dustMaterial.uniforms;
        if (du['uTime']) du['uTime'].value = this.elapsed;
        if (du['uCameraZ']) du['uCameraZ'].value = worldZ;
      }

      // 丁达尔光束轻柔伴随相机前行
      for (const ray of this.godRayMeshes) {
        const { baseX, baseY, offsetZ, phase } = ray.userData as {
          baseX: number;
          baseY: number;
          offsetZ: number;
          phase: number;
        };
        ray.position.set(
          pos.x + baseX + Math.sin(this.elapsed * 0.25 + phase) * 1.2,
          pos.y + baseY,
          worldZ + offsetZ,
        );
        const mat = ray.material as THREE.MeshBasicMaterial;
        const baseOp = this.mode === 'ambient' ? 0.07 : 0.13;
        mat.opacity = baseOp * (1 - this.buttonHoverProgress * 0.65) * (0.85 + 0.15 * Math.sin(this.elapsed * 0.5 + phase));
      }
    }

    // 7) 更新后处理：时间与滚速感应暗角
    if (this.postPass) {
      const pu = this.postPass.uniforms;
      if (pu['uTime']) pu['uTime'].value = this.elapsed;
      if (pu['uVignetteShrink']) pu['uVignetteShrink'].value = computeVignetteShrink(this.scrollVelocity);
    }

    // 8) 渲染合成
    this.composer?.render();
    this.rafId = requestAnimationFrame(this.tick);
  };

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    this.reducedMotionMedia?.removeEventListener('change', this.onReducedMotionChange);
    this.virtualScroll?.destroy();
    this.cleanupWebGL();
  }
}
