// 2D 飘落花瓣画布层（位于 3D 紫藤花棚之上、UI 排版之下）
// 严格复刻规范：水滴缺口花瓣、5 组渐配色、4 档预模糊缓存、3D 翻转、光标排斥视差、悬停强风吹散。

const PETAL_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['#c93a7c', '#ffc2de'],
  ['#d8466e', '#ffd0d9'],
  ['#7c4ad0', '#e0cbff'],
  ['#e2804a', '#ffdcb4'],
  ['#b0378f', '#ffb3e0'],
];

const BLUR_LEVELS = [0, 1.5, 4, 8] as const;

interface Petal {
  x: number;
  y: number;
  z: number;
  size: number;
  fallSpeed: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  rot: number;
  spin: number;
  flip: number;
  flipSpeed: number;
  colorIndex: number;
  blurIndex: number;
  vx: number;
  vy: number;
}

export interface PetalsOptions {
  canvas: HTMLCanvasElement;
  mode?: 'hero' | 'ambient';
  densityScale?: number;
}

export function computePetalCount(width: number, height: number, scale = 1): number {
  const base = Math.max(30, Math.min(80, Math.round((width * height) / 18000)));
  return Math.max(14, Math.round(base * scale));
}

export function pickBlurLevelIndex(z: number): number {
  if (z > 0.88) return 3; // 8px
  if (z > 0.72) return 2; // 4px
  if (z < 0.12) return 1; // 1.5px
  return 0; // sharp
}

function createPetalSprite(deep: string, light: string, blurPx: number): HTMLCanvasElement {
  const s = 64;
  const pad = 20;
  const full = s + pad * 2;
  const off = document.createElement('canvas');
  off.width = full;
  off.height = full;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.save();
  ctx.translate(full / 2, full / 2);
  if (blurPx > 0) {
    ctx.filter = `blur(${blurPx}px)`;
  }

  // 带顶端微缺口的水滴花瓣：lineTo(0, -0.38s) 夹在 ±0.04s, -0.44s 之间
  ctx.beginPath();
  ctx.moveTo(0, 0.44 * s);
  ctx.bezierCurveTo(-0.38 * s, 0.22 * s, -0.34 * s, -0.26 * s, -0.04 * s, -0.44 * s);
  ctx.lineTo(0, -0.38 * s);
  ctx.lineTo(0.04 * s, -0.44 * s);
  ctx.bezierCurveTo(0.34 * s, -0.26 * s, 0.38 * s, 0.22 * s, 0, 0.44 * s);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -0.44 * s, 0, 0.44 * s);
  grad.addColorStop(0, light);
  grad.addColorStop(1, deep);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  return off;
}

export class PetalsCanvasController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly mode: 'hero' | 'ambient';
  private readonly densityScale: number;
  private readonly reducedMotionMedia: MediaQueryList | null;
  private reducedMotion = false;
  private readonly sprites: HTMLCanvasElement[][] = [];
  private petals: Petal[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private targetMx = 0.5;
  private targetMy = 0.5;
  private mx = 0.5;
  private my = 0.5;
  private gustTarget = 0;
  private gust = 0;
  private visible = false;
  private layerAlpha = 0;
  private paused = false;
  private disposed = false;

  constructor(options: PetalsOptions) {
    this.canvas = options.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.mode = options.mode ?? 'hero';
    this.densityScale = options.densityScale ?? (this.mode === 'ambient' ? 0.45 : 1);
    this.reducedMotionMedia = typeof window !== 'undefined' && 'matchMedia' in window
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this.reducedMotion = this.reducedMotionMedia?.matches ?? false;
    this.reducedMotionMedia?.addEventListener('change', this.onReducedMotionChange);
    if (this.mode === 'ambient') {
      this.visible = true;
      this.layerAlpha = 0.72;
    }

    for (const [deep, light] of PETAL_COLORS) {
      const row: HTMLCanvasElement[] = [];
      for (const blur of BLUR_LEVELS) {
        row.push(createPetalSprite(deep, light, blur));
      }
      this.sprites.push(row);
    }

    this.resize();
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  setVisible(show: boolean): void {
    this.visible = show;
  }

  setGust(active: boolean): void {
    this.gustTarget = active ? 1 : 0;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused || this.disposed) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private spawnPetal(randomY: boolean): Petal {
    const z = Math.random();
    const size = 9 + z * z * 44;
    const x = Math.random() * (this.width + 160) - 80;
    const y = randomY
      ? Math.random() * (this.height + 240) - 180
      : -(60 + Math.random() * 270);

    return {
      x,
      y,
      z,
      size,
      fallSpeed: 18 + z * 46 + Math.random() * 10,
      swayAmp: 14 + Math.random() * 30,
      swayFreq: 0.5 + Math.random() * 0.9,
      swayPhase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() * 1.6 - 0.8),
      flip: Math.random() * Math.PI * 2,
      flipSpeed: 1.2 + Math.random() * 2.2,
      colorIndex: Math.floor(Math.random() * PETAL_COLORS.length),
      blurIndex: pickBlurLevelIndex(z),
      vx: 0,
      vy: 0,
    };
  }

  private resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    const desired = computePetalCount(this.width, this.height, this.densityScale);
    if (this.petals.length < desired) {
      const need = desired - this.petals.length;
      for (let i = 0; i < need; i++) {
        this.petals.push(this.spawnPetal(true));
      }
    } else if (this.petals.length > desired) {
      this.petals.length = desired;
    }
  }

  private readonly onResize = (): void => {
    this.resize();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.width <= 0 || this.height <= 0) return;
    this.targetMx = Math.max(0, Math.min(1, event.clientX / this.width));
    this.targetMy = Math.max(0, Math.min(1, event.clientY / this.height));
  };

  private readonly onReducedMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
  };

  private readonly tick = (now: number): void => {
    if (this.disposed) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    const dt = this.reducedMotion ? rawDt * 0.2 : rawDt;
    this.lastTime = now;
    this.elapsed += dt;

    // 光标平滑缓动（dt * 3）
    const mouseLerp = Math.min(1, dt * 3);
    this.mx += (this.targetMx - this.mx) * mouseLerp;
    this.my += (this.targetMy - this.my) * mouseLerp;

    // 悬停强风缓动（dt * 2.5）
    const gustLerp = Math.min(1, dt * 2.5);
    this.gust += (this.gustTarget - this.gust) * gustLerp;

    // 图层随 .ui.on 淡入（dt * 1.2）
    const targetAlpha = this.visible ? (this.mode === 'ambient' ? 0.52 : 1) : 0;
    this.layerAlpha += (targetAlpha - this.layerAlpha) * Math.min(1, dt * 1.2);

    const ctx = this.ctx;
    if (ctx) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      if (this.layerAlpha > 0.004) {
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;

        for (let i = 0; i < this.petals.length; i++) {
          const p = this.petals[i];
          if (!p) continue;
          const depthScale = 0.2 + p.z;

          // 悬停强风从屏幕中心向外推开（水平最高 260px/s，垂直最高 160px/s，带阻尼）
          if (this.gust > 0.005) {
            const dx = p.x - cx;
            const dy = p.y - cy;
            const len = Math.hypot(dx, dy) || 1;
            const nx = dx / len;
            const ny = dy / len;
            const targetVx = nx * 260 * depthScale * this.gust;
            const targetVy = ny * 160 * depthScale * this.gust;
            p.vx += (targetVx - p.vx) * Math.min(1, dt * 4.5);
            p.vy += (targetVy - p.vy) * Math.min(1, dt * 4.5);
          } else {
            const damp = Math.exp(-dt * 3.8);
            p.vx *= damp;
            p.vy *= damp;
          }

          // 下落（强风时加速 60%）
          const fallBoost = 1 + this.gust * 0.6;
          p.y += (p.fallSpeed * fallBoost + p.vy) * dt;
          p.x += p.vx * dt;
          p.rot += p.spin * (1 + this.gust * 1.2) * dt;
          p.flip += p.flipSpeed * dt;

          // 光标排斥视差 + 摇曳偏移
          const swayX = Math.sin(this.elapsed * p.swayFreq + p.swayPhase) * p.swayAmp;
          const parallaxX = -(this.mx - 0.5) * 60 * depthScale;
          const parallaxY = -(this.my - 0.5) * 34 * depthScale;

          const drawX = p.x + swayX + parallaxX;
          const drawY = p.y + parallaxY;

          // 越界回收（离开底部或左右两侧则从顶部 60-330px 以上重生）
          if (
            drawY > this.height + 120 ||
            drawX < -180 ||
            drawX > this.width + 180
          ) {
            const fresh = this.spawnPetal(false);
            this.petals[i] = fresh;
            continue;
          }

          const cosFlip = Math.abs(Math.cos(p.flip));
          const flipScaleX = 0.25 + 0.75 * cosFlip;
          const alpha = (0.6 + p.z * 0.4) * (0.55 + 0.45 * cosFlip) * this.layerAlpha;
          const sprite = this.sprites[p.colorIndex]?.[p.blurIndex];
          if (!sprite) continue;
          // 按 64px 主体 + 20px padding 比例还原真实视觉尺寸
          const drawSize = p.size * (104 / 64);

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.translate(drawX, drawY);
          ctx.rotate(p.rot);
          ctx.scale(flipScaleX, 1);
          ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
          ctx.restore();
        }
      }
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.reducedMotionMedia?.removeEventListener('change', this.onReducedMotionChange);
  }
}
