import { AUDIO_PREFS_KEY } from '../shared/constants';
import { clamp, rand } from '../shared/isoMath';

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export const Sound: any = {
  enabled: true,
  volume: 0.75,
  ctx: null,
  masterGain: null,
  bgmGain: null,
  noiseBuffer: null,
  activeVoices: 0,
  maxVoices: 6,
  bgmTimer: null,
  bgmBossMode: false,
  bgmStep: 0,
  loadPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.enabled === 'boolean') this.enabled = p.enabled;
      if (typeof p.volume === 'number') this.volume = clamp(p.volume, 0, 1);
    } catch (_) {}
  },
  savePrefs() {
    try {
      localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify({
        enabled: this.enabled,
        volume: Math.round(this.volume * 100) / 100
      }));
    } catch (_) {}
  },
  syncMasterGain() {
    if (this.masterGain && this.ctx) {
      const target = this.enabled ? this.volume : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  },
  init() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      // Dedicated Wuxia Pentatonic BGM bus routed into masterGain
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.24;
      this.bgmGain.connect(this.masterGain);

      // Pre-generate 1.2s white noise buffer once (zero GC during gameplay)
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.startBgm();
  },
  // Procedural Wuxia Pentatonic BGM (Guzheng plucks + Bamboo Flute + Martial Drum in Hắc Phong Trại)
  playBgmPluck(freq, dur, vol, isTense = false) {
    if (!this.ctx || !this.bgmGain || !this.enabled || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + 0.01;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = isTense ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freq * (isTense ? 0.996 : 0.998), t0 + dur);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(isTense ? 1800 : 2100, t0);
    filt.frequency.exponentialRampToValueAtTime(420, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this.bgmGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  },
  playBgmFlute(freq, dur, vol) {
    if (!this.ctx || !this.bgmGain || !this.enabled || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + 0.01;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    lfo.frequency.value = 5.2;
    lfoGain.gain.value = freq * 0.009;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.bgmGain);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.04);
    lfo.stop(t0 + dur + 0.04);
  },
  playBgmDrum(accent = false) {
    if (!this.ctx || !this.bgmGain || !this.enabled || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + 0.01;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 102 : 84, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.19);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(accent ? 0.34 : 0.20, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    osc.connect(g);
    g.connect(this.bgmGain);
    osc.start(t0);
    osc.stop(t0 + 0.24);
  },
  scheduleBgmTick() {
    if (!this.ctx) return;
    const bossMode = this.bgmBossMode;
    const stepMs = bossMode ? 215 : 330;
    if (this.enabled && this.volume > 0.001 && this.ctx.state === 'running') {
      if (!bossMode) {
        // Serene D-Major Pentatonic (D4, E4, F#4, A4, B4, D5, E5, F#5, A5)
        const calmScale = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99, 880.00];
        const motif = [0, 2, 3, -1, 5, 4, 3, 2, 3, -1, 6, 5, 4, 2, 0, -1, 2, 3, 5, 7, 6, 5, 3, -1, 4, 3, 2, 1, 0, -1, 3, -1];
        const noteIdx = motif[this.bgmStep % motif.length];
        if (noteIdx >= 0) {
          this.playBgmPluck(calmScale[noteIdx], 0.95, 0.16, false);
        }
        // Gentle bass drone pluck every 8 steps
        if (this.bgmStep % 8 === 0) {
          const bass = (this.bgmStep % 16 === 0) ? 146.83 : 220.00;
          this.playBgmPluck(bass, 1.85, 0.12, false);
        }
        // Airy bamboo flute phrase every 16 steps
        if (this.bgmStep % 16 === 4) {
          const flNote = (this.bgmStep % 32 === 4) ? 587.33 : 739.99;
          this.playBgmFlute(flNote, 1.5, 0.085);
        }
      } else {
        // Urgent Hắc Phong Trại D-Minor Pentatonic (D4, F4, G4, A4, C5, D5, F5, G5)
        const bossScale = [293.66, 349.23, 392.00, 440.00, 523.25, 587.33, 698.46, 783.99];
        const motif = [0, 0, 3, 2, 1, 3, 4, 3, 5, 4, 3, 1, 2, 1, 0, -1, 0, 3, 5, 6, 5, 4, 3, 2, 3, 5, 4, 3, 1, 2, 0, 3];
        const noteIdx = motif[this.bgmStep % motif.length];
        if (noteIdx >= 0) {
          this.playBgmPluck(bossScale[noteIdx], 0.52, 0.19, true);
        }
        // Driving martial war-drum rhythm
        const beat = this.bgmStep % 8;
        if (beat === 0 || beat === 4) {
          this.playBgmDrum(beat === 0);
        } else if (beat === 6) {
          this.playBgmDrum(false);
        }
        if (this.bgmStep % 8 === 0) {
          const bass = (this.bgmStep % 16 === 0) ? 146.83 : 174.61;
          this.playBgmPluck(bass, 0.85, 0.18, true);
        }
        if (this.bgmStep % 16 === 8) {
          this.playBgmFlute(698.46, 0.92, 0.08);
        }
      }
      this.bgmStep = (this.bgmStep + 1) % 64;
    }
    this.bgmTimer = setTimeout(() => this.scheduleBgmTick(), stepMs);
  },
  startBgm() {
    if (this.bgmTimer) return;
    this.scheduleBgmTick();
  },
  setBgmIntensity(isBossZone) {
    const next = !!isBossZone;
    if (this.bgmBossMode !== next) {
      this.bgmBossMode = next;
      this.bgmStep = 0;
    }
  },
  acquireVoice(durationSec) {
    if (!this.enabled || this.volume <= 0.001) return false;
    this.init();
    if (!this.ctx || !this.masterGain || this.ctx.state === 'suspended') return false;
    if (this.activeVoices >= this.maxVoices) return false;
    this.activeVoices++;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.max(60, Math.ceil(durationSec * 1000) + 45));
    return true;
  },
  playTone(freqStart, freqEnd, duration, type, gainPeak, delay = 0) {
    if (!this.acquireVoice(duration + delay)) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  },
  // HERO FRAME 1 (Tụ khí): Soft rising fire hiss (bandpass noise sweeping upward)
  heroGatherFire() {
    const dur = 0.16;
    if (!this.acquireVoice(dur) || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;
    const jitter = rand(0.94, 1.06);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(520 * jitter, t0);
    bp.frequency.exponentialRampToValueAtTime(1680 * jitter, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.11, t0 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(t0, Math.random() * 0.4, dur + 0.02);
  },
  // HERO FRAME 3 (Phóng chiêu tại swordTipOffsets): Sharp sword-qi whoosh + warm fire burst (±6% pitch jitter)
  heroCastFireSlash(skillKey = 'q') {
    const dur = skillKey === 'r' ? 0.34 : (skillKey === 'w' ? 0.26 : 0.20);
    if (!this.acquireVoice(dur) || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;
    const jitter = rand(0.94, 1.06);
    const intensity = skillKey === 'r' ? 1.25 : (skillKey === 'w' ? 1.1 : 0.92);

    // 1. Crisp Sword-Qi Whoosh (swept bandpass noise + metallic blade harmonic)
    const whooshSrc = this.ctx.createBufferSource();
    whooshSrc.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(2200 * jitter, t0);
    bp.frequency.exponentialRampToValueAtTime(640 * jitter, t0 + dur * 0.72);
    const wGain = this.ctx.createGain();
    wGain.gain.setValueAtTime(0.0001, t0);
    wGain.gain.linearRampToValueAtTime(0.16 * intensity, t0 + 0.014);
    wGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.78);
    whooshSrc.connect(bp);
    bp.connect(wGain);
    wGain.connect(this.masterGain);
    whooshSrc.start(t0, Math.random() * 0.35, dur);

    // Metallic qi ring
    const bladeOsc = this.ctx.createOscillator();
    bladeOsc.type = 'triangle';
    bladeOsc.frequency.setValueAtTime(980 * jitter, t0);
    bladeOsc.frequency.exponentialRampToValueAtTime(340 * jitter, t0 + 0.11);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.0001, t0);
    bGain.gain.linearRampToValueAtTime(0.065 * intensity, t0 + 0.008);
    bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    bladeOsc.connect(bGain);
    bGain.connect(this.masterGain);
    bladeOsc.start(t0);
    bladeOsc.stop(t0 + 0.13);

    // 2. Warm Fire Burst (lowpass noise + punchy sub frequency drop)
    const fireSrc = this.ctx.createBufferSource();
    fireSrc.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1450 * jitter, t0);
    lp.frequency.exponentialRampToValueAtTime(220 * jitter, t0 + dur);
    const fGain = this.ctx.createGain();
    fGain.gain.setValueAtTime(0.0001, t0);
    fGain.gain.linearRampToValueAtTime(0.20 * intensity, t0 + 0.02);
    fGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    fireSrc.connect(lp);
    lp.connect(fGain);
    fGain.connect(this.masterGain);
    fireSrc.start(t0, Math.random() * 0.4, dur + 0.02);

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(168 * jitter, t0);
    subOsc.frequency.exponentialRampToValueAtTime(52 * jitter, t0 + 0.14);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.0001, t0);
    sGain.gain.linearRampToValueAtTime(0.16 * intensity, t0 + 0.01);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    subOsc.connect(sGain);
    sGain.connect(this.masterGain);
    subOsc.start(t0);
    subOsc.stop(t0 + 0.16);
  },
  // BOSS FRAME 1 (Giơ đao cao): Heavy deep wind whoosh attenuated by Boss-Hero distance
  bossWindupWhoosh(distToHero = 2) {
    const atten = clamp(1 - distToHero / 16, 0.12, 1.0);
    const dur = 0.28;
    if (!this.acquireVoice(dur) || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.9;
    bp.frequency.setValueAtTime(380, t0);
    bp.frequency.exponentialRampToValueAtTime(145, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.24 * atten, t0 + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(t0, Math.random() * 0.4, dur + 0.02);
  },
  // BOSS FRAME 3 (Lưỡi đao chạm đáy tại halberdTipOffsets): Metal clang + 130->32Hz sub thud + rock burst
  bossGroundCleave(distToHero = 2) {
    const atten = clamp(1 - distToHero / 16, 0.12, 1.0);
    const dur = 0.42;
    if (!this.acquireVoice(dur) || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;

    // 1. Ultra-low seismic earth thud (130 Hz -> 32 Hz sine drop)
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, t0);
    sub.frequency.exponentialRampToValueAtTime(32, t0 + 0.34);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, t0);
    subGain.gain.linearRampToValueAtTime(0.36 * atten, t0 + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(t0);
    sub.stop(t0 + 0.40);

    // 2. Heavy iron blade clang harmonics
    [540, 815].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, t0 + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime((idx === 0 ? 0.11 : 0.08) * atten, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.20);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    });

    // 3. Short stone-shatter crackle burst
    const rockSrc = this.ctx.createBufferSource();
    rockSrc.buffer = this.noiseBuffer;
    const rockFilter = this.ctx.createBiquadFilter();
    rockFilter.type = 'bandpass';
    rockFilter.Q.value = 1.2;
    rockFilter.frequency.setValueAtTime(920, t0);
    rockFilter.frequency.exponentialRampToValueAtTime(260, t0 + 0.22);
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.0001, t0);
    rGain.gain.linearRampToValueAtTime(0.24 * atten, t0 + 0.01);
    rGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
    rockSrc.connect(rockFilter);
    rockFilter.connect(rGain);
    rGain.connect(this.masterGain);
    rockSrc.start(t0, Math.random() * 0.3, 0.26);
  },
  fireball() {
    this.playTone(340, 120, 0.14, 'sawtooth', 0.07);
  },
  dragon() {
    this.playTone(210, 88, 0.32, 'sawtooth', 0.10);
    this.playTone(480, 190, 0.24, 'triangle', 0.06, 0.04);
  },
  lotus() {
    this.playTone(160, 460, 0.24, 'sawtooth', 0.08);
    this.playTone(320, 90, 0.28, 'triangle', 0.07, 0.05);
  },
  hit(isCrit) {
    if (isCrit) {
      this.playTone(620, 980, 0.11, 'triangle', 0.085);
      this.playTone(220, 75, 0.14, 'sawtooth', 0.075);
    } else {
      this.playTone(240, 95, 0.09, 'triangle', 0.055);
    }
  },
  dropBlue() {
    this.playTone(880, 1320, 0.22, 'sine', 0.095);
    this.playTone(1320, 1760, 0.32, 'triangle', 0.075, 0.09);
  },
  dropGold() {
    const notes = [659.25, 880, 1174.66, 1567.98];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.32, idx % 2 === 0 ? 'triangle' : 'sine', 0.09, idx * 0.07);
    });
  },
  coin() {
    this.playTone(1240, 1680, 0.08, 'sine', 0.06);
    this.playTone(1680, 2100, 0.1, 'sine', 0.05, 0.06);
  },
  potion() {
    this.playTone(420, 760, 0.14, 'sine', 0.06);
    this.playTone(620, 920, 0.12, 'triangle', 0.04, 0.07);
  },
  equip() {
    this.playTone(320, 540, 0.09, 'triangle', 0.07);
  },
  levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.28, 'triangle', 0.085, idx * 0.085);
    });
  },
  buff() {
    this.playTone(392, 587.33, 0.18, 'triangle', 0.08);
    this.playTone(587.33, 880, 0.26, 'sine', 0.07, 0.07);
  },
  meteor() {
    this.playTone(130, 48, 0.38, 'sawtooth', 0.11);
    this.playTone(280, 72, 0.32, 'triangle', 0.08, 0.05);
  }
};
Sound.loadPrefs();

// Auto-unlock Web Audio API on first click / touch / key press
const unlockAudioOnce = () => {
  Sound.init();
  if (Sound.ctx && Sound.ctx.state === 'running') {
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('touchstart', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
  }
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
window.addEventListener('keydown', unlockAudioOnce, { passive: true });

