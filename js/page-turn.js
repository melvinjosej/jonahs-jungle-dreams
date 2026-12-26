/**
 * Physical 3D Page-Turn Engine for Jonah's Jungle Dreams
 * - Stacked .book-sheet elements with rotateY around left spine
 * - Dynamic front/back paper shading and sweeping cast shadow underneath
 * - Keeps only current - 1, current, current + 1 visible for 60fps iOS Safari
 * - Tap left ~28% (back) / right ~72% (next) + interactive pointer drag/swipe
 * - Respects prefers-reduced-motion with a gentle opacity crossfade
 */

const FLIP_DURATION_MS = 620;
const FADE_DURATION_MS = 320;
const DRAG_THRESHOLD_PX = 10;
const COMMIT_PROGRESS = 0.22;
const COMMIT_VELOCITY_PX_MS = 0.45;
const LEFT_TAP_RATIO = 0.28;
const NO_FLIP_SELECTOR = '[data-no-flip], button, a, input, select, textarea, [role="dialog"]';

/** Smooth physical ease-out (approximates cubic-bezier(0.22, 0.61, 0.36, 1)). */
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export class PageTurnEngine {
  constructor({ stage, sheets, onTurnStart, onPageChange, onFirstGesture }) {
    this.stage = stage;
    this.sheets = Array.from(sheets);
    this.total = this.sheets.length;
    this.onTurnStart = onTurnStart || (() => {});
    this.onPageChange = onPageChange || (() => {});
    this.onFirstGesture = onFirstGesture || (() => {});

    this.current = 0;
    this.animRaf = null;
    this.activeSheetIndex = null;
    this.activeProgress = 0;

    // Cache overlay nodes per sheet for zero-query 60fps rAF updates
    this.meta = this.sheets.map((el) => ({
      el,
      frontShade: el.querySelector('.page-shade'),
      backShade: el.querySelector('.back-shade'),
      castShadow: el.querySelector('.cast-shadow'),
      img: el.querySelector('img'),
    }));

    this.reducedMotionQuery = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : { matches: false };

    this.drag = null;
    this._bindEvents();
    this._syncRestState();
    this._preloadNeighbors(0);
  }

  get prefersReducedMotion() {
    return Boolean(this.reducedMotionQuery.matches);
  }

  getCurrent() {
    return this.current;
  }

  next() {
    if (this.current >= this.total - 1) return false;
    this.goTo(this.current + 1, false);
    return true;
  }

  prev() {
    if (this.current <= 0) return false;
    this.goTo(this.current - 1, false);
    return true;
  }

  /**
   * Navigate to page index `target`.
   * Single-step transitions animate a full 3D page flip (unless `instant` or reduced motion).
   * Multi-step jumps (e.g. "Read again") crossfade cleanly unless `instant`.
   */
  goTo(target, instant = false) {
    const clamped = Math.max(0, Math.min(this.total - 1, Math.round(target)));
    this._cancelAnimation();

    if (clamped === this.current) {
      this._syncRestState();
      return;
    }

    const from = this.current;
    if (instant) {
      this.current = clamped;
      this._syncRestState();
      this._preloadNeighbors(clamped);
      this.onPageChange(clamped, from);
      return;
    }

    this.onTurnStart(from, clamped);

    if (this.prefersReducedMotion || Math.abs(clamped - from) > 1) {
      this._animateCrossfade(from, clamped);
      return;
    }

    if (clamped === from + 1) {
      this._animateFlip(from, 0, 1, FLIP_DURATION_MS, clamped);
    } else {
      this._animateFlip(from - 1, 1, 0, FLIP_DURATION_MS, clamped);
    }
  }

  /**
   * Debug/QA hook: synchronously position a sheet at flip progress `p` in [0, 1].
   * Positive `p` flips the current sheet forward (or previous sheet if on last page).
   * Negative `p` pulls the previous sheet back by `|p|`.
   */
  setFlipProgress(p) {
    this._cancelAnimation();
    this._syncRestState();

    let sheetIndex = this.current;
    let progress = Number(p) || 0;

    if (progress < 0 && this.current > 0) {
      sheetIndex = this.current - 1;
      progress = 1 - Math.min(1, Math.abs(progress));
    } else {
      if (sheetIndex >= this.total - 1) {
        sheetIndex = Math.max(0, this.total - 2);
      }
      progress = Math.max(0, Math.min(1, progress));
    }

    if (progress === 0 || progress === 1) {
      this._syncRestState();
      return;
    }

    this._prepareTurningSheet(sheetIndex);
    this._applySheetProgress(sheetIndex, progress);
  }

  _syncRestState() {
    this.activeSheetIndex = null;
    this.activeProgress = 0;

    for (let i = 0; i < this.total; i++) {
      const m = this.meta[i];
      // Keep only current and next visible at rest so flipped sheets don't
      // protrude off the left side of the centered book on desktop.
      const isVisible = i === this.current || i === this.current + 1;
      const isFlipped = i < this.current;

      m.el.style.visibility = isVisible ? 'visible' : 'hidden';
      m.el.style.willChange = 'auto';
      m.el.style.opacity = '1';
      m.el.style.transform = isFlipped ? 'rotateY(-180deg)' : 'rotateY(0deg)';
      m.el.style.zIndex = String(isFlipped ? i + 1 : this.total - i);
      m.el.style.pointerEvents = i === this.current ? 'auto' : 'none';
      m.el.classList.toggle('is-active', i === this.current);
      m.el.classList.remove('is-turning');
      m.el.setAttribute('aria-hidden', i === this.current ? 'false' : 'true');

      if (m.frontShade) m.frontShade.style.opacity = '0';
      if (m.backShade) m.backShade.style.opacity = '0';
      if (m.castShadow) {
        m.castShadow.style.opacity = '0';
        m.castShadow.style.transform = 'translateX(0%)';
      }
    }
  }

  _prepareTurningSheet(sheetIndex) {
    this.activeSheetIndex = sheetIndex;
    const m = this.meta[sheetIndex];
    const under = this.meta[sheetIndex + 1];

    m.el.style.visibility = 'visible';
    m.el.style.willChange = 'transform';
    m.el.style.zIndex = String(this.total + 10);
    m.el.classList.add('is-turning');

    if (under) {
      under.el.style.visibility = 'visible';
      under.el.style.zIndex = String(this.total - (sheetIndex + 1));
    }
  }

  _applySheetProgress(sheetIndex, progress) {
    const p = Math.max(0, Math.min(1, progress));
    this.activeProgress = p;

    const m = this.meta[sheetIndex];
    const angle = -p * 180;
    m.el.style.transform = `rotateY(${angle.toFixed(2)}deg)`;

    // Dynamic lighting: front darkens/catches fold sheen as it lifts toward 90°
    if (m.frontShade) {
      const frontOpacity = p <= 0.5 ? Math.sin(p * Math.PI) * 0.48 : 0.48;
      m.frontShade.style.opacity = frontOpacity.toFixed(3);
    }

    // Back side brightens softly as it settles past 90° toward 180°
    if (m.backShade) {
      const backOpacity = p >= 0.5 ? Math.sin(p * Math.PI) * 0.42 : 0.42;
      m.backShade.style.opacity = backOpacity.toFixed(3);
    }

    // Sweeping cast shadow on the page immediately underneath
    const under = this.meta[sheetIndex + 1];
    if (under && under.castShadow) {
      const shadowOpacity = Math.min(1, p * 4.5) * (1 - p) * 0.72;
      const shiftX = -p * 38;
      under.castShadow.style.opacity = shadowOpacity.toFixed(3);
      under.castShadow.style.transform = `translateX(${shiftX.toFixed(1)}%)`;
    }
  }

  _animateFlip(sheetIndex, fromP, toP, durationMs, targetPage) {
    this._cancelAnimation();
    this._prepareTurningSheet(sheetIndex);

    const startPage = this.current;
    const startTime = performance.now();
    const dur = Math.max(120, durationMs);

    const step = (now) => {
      const raw = Math.min(1, (now - startTime) / dur);
      const eased = easeOutCubic(raw);
      const p = fromP + (toP - fromP) * eased;
      this._applySheetProgress(sheetIndex, p);

      if (raw < 1) {
        this.animRaf = requestAnimationFrame(step);
      } else {
        this.animRaf = null;
        this.current = targetPage;
        this._syncRestState();
        this._preloadNeighbors(targetPage);
        if (targetPage !== startPage) {
          this.onPageChange(targetPage, startPage);
        }
      }
    };

    this.animRaf = requestAnimationFrame(step);
  }

  _animateCrossfade(from, to) {
    this._cancelAnimation();
    const fromMeta = this.meta[from];
    const toMeta = this.meta[to];

    toMeta.el.style.visibility = 'visible';
    toMeta.el.style.transform = 'rotateY(0deg)';
    toMeta.el.style.zIndex = String(this.total + 12);
    toMeta.el.style.opacity = '0';
    toMeta.el.style.willChange = 'opacity';

    fromMeta.el.style.visibility = 'visible';
    fromMeta.el.style.zIndex = String(this.total + 11);

    const startTime = performance.now();
    const step = (now) => {
      const raw = Math.min(1, (now - startTime) / FADE_DURATION_MS);
      const eased = easeOutCubic(raw);
      toMeta.el.style.opacity = eased.toFixed(3);
      if (raw < 1) {
        this.animRaf = requestAnimationFrame(step);
      } else {
        this.animRaf = null;
        this.current = to;
        this._syncRestState();
        this._preloadNeighbors(to);
        this.onPageChange(to, from);
      }
    };
    this.animRaf = requestAnimationFrame(step);
  }

  _cancelAnimation() {
    if (this.animRaf !== null) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }
  }

  _preloadNeighbors(index) {
    const candidates = [index, index + 1, index - 1, index + 2];
    for (const idx of candidates) {
      if (idx < 0 || idx >= this.total) continue;
      const img = this.meta[idx].img;
      if (!img) continue;
      if (img.loading === 'lazy') {
        img.loading = 'eager';
      }
      if (typeof img.decode === 'function' && !img.dataset.decoded) {
        img.dataset.decoded = '1';
        img.decode().catch(() => {});
      }
    }
  }

  _bindEvents() {
    this.stage.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    this.stage.addEventListener('pointermove', (e) => this._onPointerMove(e));
    this.stage.addEventListener('pointerup', (e) => this._onPointerUp(e));
    this.stage.addEventListener('pointercancel', (e) => this._onPointerCancel(e));
  }

  _onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (this.drag) return;
    if (e.target && e.target.closest(NO_FLIP_SELECTOR)) return;

    this.onFirstGesture();

    // If an animation is currently running, ignore new drags cleanly
    if (this.animRaf !== null) return;

    const rect = this.stage.getBoundingClientRect();
    const now = performance.now();

    this.drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      velocityX: 0,
      width: Math.max(200, rect.width),
      left: rect.left,
      direction: null, // 'forward' | 'backward'
      sheetIndex: null,
      progress: 0, // 0..1 in the drag's own direction
      moved: false,
    };

    try {
      this.stage.setPointerCapture(e.pointerId);
    } catch {}
  }

  _onPointerMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;

    const now = performance.now();
    const dx = e.clientX - d.startX;
    const dt = now - d.lastTime;
    if (dt > 4) {
      const instantV = (e.clientX - d.lastX) / dt;
      d.velocityX = d.velocityX * 0.4 + instantV * 0.6;
      d.lastX = e.clientX;
      d.lastTime = now;
    }

    if (!d.direction) {
      if (Math.abs(dx) <= DRAG_THRESHOLD_PX) return;
      d.moved = true;
      if (dx < 0 && this.current < this.total - 1) {
        d.direction = 'forward';
        d.sheetIndex = this.current;
        if (!this.prefersReducedMotion) {
          this._prepareTurningSheet(d.sheetIndex);
        }
      } else if (dx > 0 && this.current > 0) {
        d.direction = 'backward';
        d.sheetIndex = this.current - 1;
        if (!this.prefersReducedMotion) {
          this._prepareTurningSheet(d.sheetIndex);
        }
      } else {
        return;
      }
    }

    const span = d.width * 0.88;
    if (d.direction === 'forward') {
      d.progress = Math.max(0, Math.min(1, -dx / span));
      if (!this.prefersReducedMotion) {
        this._applySheetProgress(d.sheetIndex, d.progress);
      }
    } else {
      d.progress = Math.max(0, Math.min(1, dx / span));
      if (!this.prefersReducedMotion) {
        this._applySheetProgress(d.sheetIndex, 1 - d.progress);
      }
    }
  }

  _onPointerUp(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;

    try {
      if (this.stage.hasPointerCapture(e.pointerId)) {
        this.stage.releasePointerCapture(e.pointerId);
      }
    } catch {}

    // Tap (no drag locked)
    if (!d.direction) {
      if (d.moved) return;
      const relX = (e.clientX - d.left) / d.width;
      if (relX < LEFT_TAP_RATIO) {
        if (this.current > 0) {
          this.prev();
        }
      } else {
        this.next();
      }
      return;
    }

    // Release from interactive drag
    const flickSpeed = d.direction === 'forward' ? -d.velocityX : d.velocityX;
    const shouldCommit =
      d.progress > COMMIT_PROGRESS || flickSpeed > COMMIT_VELOCITY_PX_MS;

    if (this.prefersReducedMotion) {
      if (shouldCommit) {
        const target = d.direction === 'forward' ? this.current + 1 : this.current - 1;
        this.goTo(target, false);
      }
      return;
    }

    if (d.direction === 'forward') {
      if (shouldCommit) {
        const target = this.current + 1;
        const remaining = 1 - d.progress;
        this.onTurnStart(this.current, target);
        this._animateFlip(
          d.sheetIndex,
          d.progress,
          1,
          Math.max(220, FLIP_DURATION_MS * remaining),
          target
        );
      } else {
        this._animateFlip(
          d.sheetIndex,
          d.progress,
          0,
          Math.max(180, FLIP_DURATION_MS * d.progress * 0.9),
          this.current
        );
      }
    } else {
      const sheetP = 1 - d.progress;
      if (shouldCommit) {
        const target = this.current - 1;
        const remaining = 1 - d.progress;
        this.onTurnStart(this.current, target);
        this._animateFlip(
          d.sheetIndex,
          sheetP,
          0,
          Math.max(220, FLIP_DURATION_MS * remaining),
          target
        );
      } else {
        this._animateFlip(
          d.sheetIndex,
          sheetP,
          1,
          Math.max(180, FLIP_DURATION_MS * d.progress * 0.9),
          this.current
        );
      }
    }
  }

  _onPointerCancel(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;
    if (d.direction && !this.prefersReducedMotion) {
      const restP = d.direction === 'forward' ? 0 : 1;
      const curP = d.direction === 'forward' ? d.progress : 1 - d.progress;
      this._animateFlip(d.sheetIndex, curP, restP, 220, this.current);
    } else {
      this._syncRestState();
    }
  }
}
