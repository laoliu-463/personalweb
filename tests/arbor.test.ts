import { describe, expect, it } from 'vitest';
import {
  computeIdleDriftDelta,
  computeScrollRange,
  wrapProgress,
} from '../src/lib/virtual-scroll';
import {
  computePetalCount,
  pickBlurLevelIndex,
} from '../src/lib/petals-canvas';
import {
  computeChromaticIntensity,
  computeVignetteShrink,
  smoothstep01,
} from '../src/lib/arbor-engine';

describe('virtual-scroll 数学契约', () => {
  it('按规范限制滚动范围在 20000 以内', () => {
    expect(computeScrollRange(1440, 900)).toBe(20000);
    expect(computeScrollRange(800, 600)).toBe(12000);
    expect(computeScrollRange(390, 844)).toBe(12660);
  });

  it('进度循环包裹始终落在 [0, 1)', () => {
    expect(wrapProgress(0)).toBe(0);
    expect(wrapProgress(1.25)).toBeCloseTo(0.25);
    expect(wrapProgress(-0.2)).toBeCloseTo(0.8);
    expect(wrapProgress(-2.75)).toBeCloseTo(0.25);
  });

  it('空闲前向缓漂按帧率比值计算且对大 dt 封顶 10 倍', () => {
    expect(computeIdleDriftDelta(1, 16.67, 1)).toBeCloseTo(-5, 2);
    expect(computeIdleDriftDelta(0, 16.67, 1)).toBeCloseTo(0, 5);
    expect(computeIdleDriftDelta(1, 1000, 1)).toBe(-50);
  });
});

describe('petals-canvas 花瓣分布契约', () => {
  it('桌面端与移动端花瓣数量落在规范 [30, 80] 区间', () => {
    expect(computePetalCount(1440, 900)).toBe(72);
    expect(computePetalCount(2560, 1440)).toBe(80);
    expect(computePetalCount(390, 844)).toBe(30);
  });

  it('按深度 z 正确映射四档预模糊等级', () => {
    expect(pickBlurLevelIndex(0.95)).toBe(3); // 8px
    expect(pickBlurLevelIndex(0.8)).toBe(2); // 4px
    expect(pickBlurLevelIndex(0.08)).toBe(1); // 1.5px
    expect(pickBlurLevelIndex(0.5)).toBe(0); // sharp
  });
});

describe('arbor-engine 后处理与四散缓动契约', () => {
  it('色散强度随视口宽度落在 [0.4, 1]', () => {
    expect(computeChromaticIntensity(1440)).toBeCloseTo(1, 5);
    expect(computeChromaticIntensity(768)).toBeCloseTo(0.4, 5);
    expect(computeChromaticIntensity(390)).toBe(0.4);
  });

  it('速度暗角收缩把 |velocity| 0..10 映射到 0..0.5', () => {
    expect(computeVignetteShrink(0)).toBe(0);
    expect(computeVignetteShrink(5)).toBeCloseTo(0.25);
    expect(computeVignetteShrink(-10)).toBe(0.5);
    expect(computeVignetteShrink(30)).toBe(0.5);
  });

  it('smoothstep01 满足端点与中点平滑对称', () => {
    expect(smoothstep01(-0.2)).toBe(0);
    expect(smoothstep01(0)).toBe(0);
    expect(smoothstep01(0.5)).toBe(0.5);
    expect(smoothstep01(1)).toBe(1);
    expect(smoothstep01(1.5)).toBe(1);
  });
});
