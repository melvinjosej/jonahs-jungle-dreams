/**
 * Audio Engine for Jonah's Jungle Dreams
 * - Graceful Web AudioContext unlock on first user gesture (iOS Safari)
 * - HTML5 Audio for animal calls with lazy preloading & ~250ms fade-out
 * - Looping ambient rainforest track (0.22 vol, 800ms fade, ducks to 0.10)
 * - Soft synthesized paper-rustle SFX (~260ms filtered noise burst)
 */

const ANIMAL_VOLUME = 0.88;
const ANIMAL_FADE_OUT_MS = 250;
const AMBIENT_VOLUME = 0.22;
const AMBIENT_DUCK_VOLUME = 0.10;
const AMBIENT_FADE_MS = 800;
const AMBIENT_DUCK_MS = 320;
const AUDIO_BASE = './assets/audio/';

export class AudioEngine {
  constructor({ onAnimalStateChange, onAmbientStateChange, onMuteStateChange } = {}) {
    this.onAnimalStateChange = onAnimalStateChange || (() => {});
    this.onAmbientStateChange = onAmbientStateChange || (() => {});
    this.onMuteStateChange = onMuteStateChange || (() => {});

    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = false;

    /** @type {Map<string, HTMLAudioElement>} */
    this.animalCache = new Map();
    this.activeAnimalFile = null;
    this.activeAnimalEl = null;
    this.animalFadeRaf = null;

    this.ambientEl = null;
    this.ambientEnabled = false;
    this.ambientFadeRaf = null;
  }

  /** Unlock Web AudioContext on the first user gesture. */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Lazily prepare/preload an animal MP3 (current & next page). */
  preload(filename) {
    if (!filename) return;
    const el = this._getOrCreateAnimal(filename);
    if (el.preload === 'none') {
      el.preload = 'auto';
      try {
        el.load();
      } catch {
        // Ignore network/offline errors gracefully
      }
    }
  }

  _getOrCreateAnimal(filename) {
    let el = this.animalCache.get(filename);
    if (!el) {
      el = new Audio(`${AUDIO_BASE}${filename}`);
      el.preload = 'none';
      el.playsInline = true;
      el.addEventListener('ended', () => {
        if (this.activeAnimalFile === filename) {
          this._clearActiveAnimal();
        }
      });
      el.addEventListener('error', () => {
        if (this.activeAnimalFile === filename) {
          this._clearActiveAnimal();
        }
      });
      this.animalCache.set(filename, el);
    }
    return el;
  }

  /** Toggle playback of an animal sound file. */
  async toggleAnimal(filename) {
    if (!filename) return;
    this.unlock();

    if (this.activeAnimalFile === filename) {
      this.stopAnimal(ANIMAL_FADE_OUT_MS);
      return;
    }

    // If user explicitly taps a Listen button while muted, unmute so it responds kindly
    if (this.muted) {
      this.setMuted(false);
    }

    // Stop any previous animal immediately before starting the new one
    if (this.activeAnimalEl) {
      this._stopAnimalImmediate();
    }

    const el = this._getOrCreateAnimal(filename);
    this.activeAnimalFile = filename;
    this.activeAnimalEl = el;

    try {
      el.currentTime = 0;
    } catch {
      // Metadata may not be loaded yet
    }
    el.muted = this.muted;
    el.volume = ANIMAL_VOLUME;

    this.onAnimalStateChange(filename, true);
    this._syncAmbientVolume(AMBIENT_DUCK_MS);

    try {
      await el.play();
    } catch {
      if (this.activeAnimalFile === filename) {
        this._clearActiveAnimal();
      }
    }
  }

  /** Smoothly fade out the currently playing animal sound. */
  stopAnimal(durationMs = ANIMAL_FADE_OUT_MS) {
    if (!this.activeAnimalEl) return;
    const el = this.activeAnimalEl;
    const file = this.activeAnimalFile;

    this._cancelAnimalFade();
    this.activeAnimalFile = null;
    this.activeAnimalEl = null;
    this.onAnimalStateChange(file, false);
    this._syncAmbientVolume(AMBIENT_DUCK_MS);

    if (durationMs <= 0 || el.paused) {
      el.pause();
      try {
        el.currentTime = 0;
      } catch {}
      return;
    }

    const startVol = el.volume;
    const startTime = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      el.volume = Math.max(0, startVol * (1 - t));
      if (t < 1) {
        this.animalFadeRaf = requestAnimationFrame(step);
      } else {
        this.animalFadeRaf = null;
        // Only pause if it wasn't restarted as the active element
        if (this.activeAnimalEl !== el) {
          el.pause();
          try {
            el.currentTime = 0;
          } catch {}
          el.volume = ANIMAL_VOLUME;
        }
      }
    };
    this.animalFadeRaf = requestAnimationFrame(step);
  }

  _stopAnimalImmediate() {
    this._cancelAnimalFade();
    const el = this.activeAnimalEl;
    const file = this.activeAnimalFile;
    this.activeAnimalFile = null;
    this.activeAnimalEl = null;
    if (el) {
      el.pause();
      try {
        el.currentTime = 0;
      } catch {}
      el.volume = ANIMAL_VOLUME;
    }
    if (file) {
      this.onAnimalStateChange(file, false);
    }
  }

  _clearActiveAnimal() {
    const file = this.activeAnimalFile;
    this.activeAnimalFile = null;
    this.activeAnimalEl = null;
    if (file) {
      this.onAnimalStateChange(file, false);
    }
    this._syncAmbientVolume(AMBIENT_DUCK_MS);
  }

  _cancelAnimalFade() {
    if (this.animalFadeRaf !== null) {
      cancelAnimationFrame(this.animalFadeRaf);
      this.animalFadeRaf = null;
    }
  }

  /** Toggle the gentle looping rainforest background track. */
  async toggleAmbient() {
    this.unlock();
    if (this.ambientEnabled) {
      this.setAmbient(false);
    } else {
      if (this.muted) {
        this.setMuted(false);
      }
      await this.setAmbient(true);
    }
  }

  async setAmbient(enabled) {
    this.ambientEnabled = Boolean(enabled);
    this.onAmbientStateChange(this.ambientEnabled);

    if (this.ambientEnabled) {
      if (!this.ambientEl) {
        this.ambientEl = new Audio(`${AUDIO_BASE}ambient-rainforest.mp3`);
        this.ambientEl.loop = true;
        this.ambientEl.preload = 'auto';
        this.ambientEl.playsInline = true;
        this.ambientEl.volume = 0;
      }
      this.ambientEl.muted = this.muted;
      try {
        await this.ambientEl.play();
        const target = this.activeAnimalFile ? AMBIENT_DUCK_VOLUME : AMBIENT_VOLUME;
        this._fadeAmbientTo(target, AMBIENT_FADE_MS, false);
      } catch {
        this.ambientEnabled = false;
        this.onAmbientStateChange(false);
      }
    } else if (this.ambientEl) {
      this._fadeAmbientTo(0, AMBIENT_FADE_MS, true);
    }
  }

  _syncAmbientVolume(durationMs) {
    if (!this.ambientEnabled || !this.ambientEl || this.ambientEl.paused) return;
    const target = this.activeAnimalFile ? AMBIENT_DUCK_VOLUME : AMBIENT_VOLUME;
    this._fadeAmbientTo(target, durationMs, false);
  }

  _fadeAmbientTo(targetVol, durationMs, pauseAtEnd) {
    if (!this.ambientEl) return;
    if (this.ambientFadeRaf !== null) {
      cancelAnimationFrame(this.ambientFadeRaf);
      this.ambientFadeRaf = null;
    }
    const el = this.ambientEl;
    const startVol = el.volume;
    const startTime = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      el.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
      if (t < 1) {
        this.ambientFadeRaf = requestAnimationFrame(step);
      } else {
        this.ambientFadeRaf = null;
        if (pauseAtEnd && !this.ambientEnabled) {
          el.pause();
        }
      }
    };
    this.ambientFadeRaf = requestAnimationFrame(step);
  }

  /** Mute or unmute all sounds (animal calls, ambient rain, paper rustle). */
  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.activeAnimalEl) {
      this.activeAnimalEl.muted = this.muted;
    }
    if (this.ambientEl) {
      this.ambientEl.muted = this.muted;
    }
    this.onMuteStateChange(this.muted);
  }

  toggleMute() {
    this.unlock();
    this.setMuted(!this.muted);
  }

  /** Very soft synthesized paper-rustle SFX (~260ms, bandpass ~1100Hz, gain 0.045). */
  playPaperRustle() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const duration = 0.26;
      const now = this.ctx.currentTime;

      if (!this.noiseBuffer) {
        const length = Math.floor(this.ctx.sampleRate * duration);
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.15, now);
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(1420, now + duration * 0.45);
      filter.frequency.exponentialRampToValueAtTime(860, now + duration);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.055);
      gain.gain.exponentialRampToValueAtTime(0.018, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      source.start(now);
      source.stop(now + duration + 0.01);
    } catch {
      // Fail silently if audio hardware is unavailable
    }
  }
}
