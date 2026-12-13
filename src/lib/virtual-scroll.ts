// 虚拟滚动控制器：统一鼠标滚轮、移动端触摸拖动与方向键，
// 保持与提示词一致的灵敏度与循环范围参数，不触发页面原生滚动。

export interface VirtualScrollEvent {
  deltaY: number;
  originalEvent: Event;
}

export interface VirtualScrollOptions {
  el?: HTMLElement | Window;
  mouseMultiplier?: number;
  touchMultiplier?: number;
  keyStep?: number;
  preventDefault?: boolean;
}

export function computeScrollRange(width: number, height: number): number {
  return Math.min(15 * Math.max(width, height), 20000);
}

export function wrapProgress(progress: number): number {
  const mod = progress % 1;
  return mod < 0 ? mod + 1 : mod;
}

export function computeIdleDriftDelta(
  autoScrollFactor: number,
  dtMs: number,
  steps = 1,
): number {
  const clampedFrameRatio = Math.min(Math.max(dtMs, 0) / 16.67, 10);
  return (-5 * autoScrollFactor * clampedFrameRatio) / Math.max(1, steps);
}

export class VirtualScroll {
  private readonly target: HTMLElement | Window;
  private readonly mouseMultiplier: number;
  private readonly touchMultiplier: number;
  private readonly keyStep: number;
  private readonly preventDefault: boolean;
  private readonly listeners = new Set<(event: VirtualScrollEvent) => void>();
  private touchStartY = 0;
  private touching = false;
  private disposed = false;

  constructor(options: VirtualScrollOptions = {}) {
    this.target = options.el ?? window;
    this.mouseMultiplier = options.mouseMultiplier ?? 1;
    this.touchMultiplier = options.touchMultiplier ?? 20;
    this.keyStep = options.keyStep ?? 120;
    this.preventDefault = options.preventDefault ?? true;

    this.target.addEventListener('wheel', this.onWheel as EventListener, { passive: false });
    this.target.addEventListener('touchstart', this.onTouchStart as EventListener, { passive: true });
    this.target.addEventListener('touchmove', this.onTouchMove as EventListener, { passive: false });
    this.target.addEventListener('touchend', this.onTouchEnd as EventListener, { passive: true });
    window.addEventListener('keydown', this.onKeyDown);
  }

  on(listener: (event: VirtualScrollEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(deltaY: number, originalEvent: Event): void {
    if (this.disposed || deltaY === 0) return;
    for (const listener of this.listeners) {
      listener({ deltaY, originalEvent });
    }
  }

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.preventDefault) event.preventDefault();
    let dy = event.deltaY;
    if (event.deltaMode === 1) dy *= 32;
    else if (event.deltaMode === 2) dy *= window.innerHeight;
    // 与 virtual-scroll 约定一致：向下滚轮产生负 deltaY，从而向前推进相机
    this.emit(-dy * this.mouseMultiplier, event);
  };

  private readonly onTouchStart = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch) return;
    this.touching = true;
    this.touchStartY = touch.clientY;
  };

  private readonly onTouchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (!this.touching || event.touches.length !== 1 || !touch) return;
    if (this.preventDefault) event.preventDefault();
    const y = touch.clientY;
    const rawDelta = y - this.touchStartY;
    this.touchStartY = y;
    // 上滑推进，放大 touchMultiplier 并做单帧合理缩放保证手势跟手
    this.emit(rawDelta * (this.touchMultiplier * 0.14), event);
  };

  private readonly onTouchEnd = (): void => {
    this.touching = false;
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLElement &&
      (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(event.target.tagName) ||
        event.target.isContentEditable)
    ) {
      return;
    }
    let deltaY = 0;
    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      deltaY = -this.keyStep;
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      deltaY = this.keyStep;
    }
    if (deltaY !== 0) {
      if (this.preventDefault) event.preventDefault();
      this.emit(deltaY, event);
    }
  };

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.target.removeEventListener('wheel', this.onWheel as EventListener);
    this.target.removeEventListener('touchstart', this.onTouchStart as EventListener);
    this.target.removeEventListener('touchmove', this.onTouchMove as EventListener);
    this.target.removeEventListener('touchend', this.onTouchEnd as EventListener);
    window.removeEventListener('keydown', this.onKeyDown);
    this.listeners.clear();
  }
}
