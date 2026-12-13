// 环境音控制器：使用本地 /bgm.mp3 循环播放，
// 默认静音，支持右下角开关切换以及悬停 #go 按钮时的低通闷柔过渡。

export class ArborAudioStore {
  private readonly audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private muted = true;
  private muffled = false;
  private graphReady = false;

  constructor(src = '/bgm.mp3') {
    this.audio = document.createElement('audio');
    this.audio.src = src;
    this.audio.loop = true;
    this.audio.preload = 'none';
    this.audio.volume = 0.42;
    this.audio.crossOrigin = 'anonymous';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isPaused(): boolean {
    return this.audio.paused;
  }

  private ensureAudioGraph(): void {
    if (this.graphReady) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      const source = this.ctx.createMediaElementSource(this.audio);
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = this.muffled ? 460 : 18000;
      this.filter.Q.value = 0.85;

      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0.42;

      source.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      // 接入 Web Audio 图后由 GainNode 统一控音，避免双重衰减
      this.audio.volume = 1;
      this.graphReady = true;
    } catch {
      // 某些受限环境无法创建 MediaElementSource，静默回退直接播放 audio 元素
      this.ctx = null;
      this.filter = null;
      this.gain = null;
    }
  }

  async toggleMute(): Promise<boolean> {
    if (this.muted) {
      this.ensureAudioGraph();
      if (this.ctx && this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // 忽略自动播放限制
        }
      }
      try {
        await this.audio.play();
        this.muted = false;
        this.applyMuffle();
      } catch {
        this.muted = true;
      }
    } else {
      this.audio.pause();
      this.muted = true;
    }
    return !this.muted;
  }

  setMuffled(muffled: boolean): void {
    if (this.muffled === muffled) return;
    this.muffled = muffled;
    this.applyMuffle();
  }

  private applyMuffle(): void {
    if (this.ctx && this.filter && this.gain) {
      const now = this.ctx.currentTime;
      const targetFreq = this.muffled ? 420 : 18000;
      const targetGain = this.muffled ? 0.28 : 0.42;
      this.filter.frequency.cancelScheduledValues(now);
      this.filter.frequency.setTargetAtTime(targetFreq, now, 0.16);
      this.gain.gain.cancelScheduledValues(now);
      this.gain.gain.setTargetAtTime(targetGain, now, 0.16);
    } else {
      this.audio.volume = this.muffled ? 0.22 : 0.42;
    }
  }

  destroy(): void {
    this.audio.pause();
    this.audio.src = '';
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
  }
}
