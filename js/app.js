/**
 * Main application controller for "Jonah's Jungle Dreams".
 */
import { BOOK_PAGES, TOTAL_FRIENDS, FALLBACK_CREDITS } from './book-data.js';
import { AudioEngine } from './audio-engine.js';
import { PageTurnEngine } from './page-turn.js';

const STORAGE_THEME_KEY = 'jjd-theme';
const STORAGE_HINT_KEY = 'jjd-hint-seen';

const BOTANICAL_WATERMARK_SVG = `
  <svg class="sheet-back-leaf" viewBox="0 0 120 180" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M60 165 C58 120, 62 72, 60 18"/>
    <path d="M60 138 C32 132, 18 112, 22 92 C40 96, 52 114, 60 138 Z"/>
    <path d="M60 132 C88 126, 102 106, 98 86 C80 90, 68 108, 60 132 Z"/>
    <path d="M60 100 C36 94, 24 76, 28 58 C44 62, 54 78, 60 100 Z"/>
    <path d="M60 94 C84 88, 96 70, 92 52 C76 56, 66 72, 60 94 Z"/>
    <path d="M60 62 C44 56, 38 42, 42 28 C52 32, 57 45, 60 62 Z"/>
    <path d="M60 58 C76 52, 82 38, 78 24 C68 28, 63 41, 60 58 Z"/>
  </svg>
`;

const FIREFLY_POSITIONS = [
  { x: 14, y: 18, s: 3.5, d: 7.2, delay: 0.2 },
  { x: 82, y: 14, s: 2.8, d: 8.6, delay: 1.4 },
  { x: 26, y: 34, s: 2.5, d: 6.4, delay: 2.1 },
  { x: 74, y: 38, s: 4.0, d: 9.1, delay: 0.8 },
  { x: 10, y: 56, s: 3.0, d: 7.8, delay: 3.0 },
  { x: 89, y: 58, s: 3.2, d: 6.9, delay: 1.9 },
  { x: 34, y: 66, s: 2.6, d: 8.2, delay: 0.5 },
  { x: 64, y: 72, s: 3.8, d: 7.5, delay: 2.7 },
  { x: 19, y: 79, s: 2.8, d: 9.4, delay: 1.1 },
  { x: 79, y: 81, s: 3.0, d: 6.7, delay: 3.6 },
  { x: 48, y: 12, s: 2.4, d: 8.9, delay: 2.3 },
  { x: 54, y: 60, s: 2.2, d: 7.1, delay: 4.0 },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPicture(name, alt, eager, extraClass = '') {
  const loading = eager ? 'eager' : 'lazy';
  const decoding = eager ? 'sync' : 'async';
  const fetchPriority = name === 'cover' ? ' fetchpriority="high"' : '';
  return `
    <picture class="${extraClass}">
      <source srcset="./assets/images/${name}.webp" type="image/webp">
      <img
        src="./assets/images/${name}.jpg"
        alt="${escapeHtml(alt)}"
        data-image-key="${name}"
        loading="${loading}"
        decoding="${decoding}"${fetchPriority}
        draggable="false"
      >
    </picture>
  `;
}

function renderFireflies() {
  const dots = FIREFLY_POSITIONS.map(
    (f) =>
      `<span class="firefly" style="left:${f.x}%;top:${f.y}%;--ff-size:${f.s}px;--ff-dur:${f.d}s;--ff-delay:-${f.delay}s"></span>`
  ).join('');
  return `<div class="fireflies" aria-hidden="true">${dots}</div>`;
}

function renderPageContent(page, index, credits) {
  const eager = index < 3;

  if (page.type === 'cover') {
    return `
      <article class="page page--cover">
        <div class="fullbleed-media">
          ${renderPicture(page.image, page.imageAlt, eager)}
        </div>
        <div class="cover-scrim" aria-hidden="true"></div>
        ${renderFireflies()}
        <div class="cover-content">
          <div class="cover-title-block">
            <p class="cover-eyebrow">${escapeHtml(page.eyebrow)}</p>
            <h1 class="cover-title">${escapeHtml(page.title)}</h1>
            <div class="gold-rule" aria-hidden="true"></div>
            <p class="cover-subtitle">${escapeHtml(page.subtitle)}</p>
          </div>
          <p class="cover-cta" aria-hidden="true">
            <span>${escapeHtml(page.cta)}</span>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="m9 18 6-6-6-6"/>
            </svg>
          </p>
        </div>
      </article>
    `;
  }

  if (page.type === 'opening') {
    return `
      <article class="page page--paper page--opening">
        <div class="opening-header">
          <p class="page-eyebrow">${escapeHtml(page.eyebrow)}</p>
          <div class="gold-rule gold-rule--small" aria-hidden="true"></div>
        </div>
        <div class="photo-stage photo-stage--opening">
          <div class="photo-frame photo-frame--opening">
            <div class="photo-mat">
              ${renderPicture(page.image, page.imageAlt, eager)}
            </div>
          </div>
        </div>
        <div class="opening-body">
          <p class="story-text story-text--opening">${escapeHtml(page.text)}</p>
        </div>
      </article>
    `;
  }

  if (page.type === 'animal') {
    const credit = credits[page.audio] || FALLBACK_CREDITS[page.audio] || {};
    const buttonLabel = credit.buttonLabel || 'Listen';
    const soundNote = credit.soundNote || '';
    const isLandscape = page.orientation === 'landscape';

    return `
      <article class="page page--paper page--animal${isLandscape ? ' page--landscape' : ''}">
        <header class="animal-header">
          <p class="page-eyebrow">Friend ${page.friend} of ${TOTAL_FRIENDS}</p>
          <h2 class="animal-title">${escapeHtml(page.title)}</h2>
        </header>

        <div class="photo-stage${isLandscape ? ' photo-stage--landscape' : ''}">
          <div class="photo-frame${isLandscape ? ' photo-frame--landscape' : ''}" data-audio-frame="${page.audio}">
            <div class="photo-mat">
              ${renderPicture(page.image, `${page.title} — ${page.caption}`, eager)}
              <button
                type="button"
                class="listen-pill"
                data-no-flip
                data-audio="${page.audio}"
                aria-pressed="false"
                aria-label="${escapeHtml(buttonLabel)} for ${escapeHtml(page.title)}"
              >
                <span class="listen-icon" aria-hidden="true">
                  <svg class="listen-speaker" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M11 5 6 9H3v6h3l5 4V5Z"/>
                    <path d="M15.5 8.5a5 5 0 0 1 0 7"/>
                    <path d="M18.6 6a8.5 8.5 0 0 1 0 12"/>
                  </svg>
                  <span class="eq-bars">
                    <span></span><span></span><span></span><span></span>
                  </span>
                </span>
                <span class="listen-label">${escapeHtml(buttonLabel)}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="animal-meta">
          <p class="photo-caption">${escapeHtml(page.caption)}</p>
          <p class="sound-note" data-sound-note="${page.audio}">${escapeHtml(soundNote)}</p>
        </div>

        <p class="story-text">
          ${escapeHtml(page.text)}
          <span class="goodnight-line">${escapeHtml(page.goodnight)}</span>
        </p>
      </article>
    `;
  }

  // Goodnight page
  return `
    <article class="page page--goodnight">
      <div class="fullbleed-media">
        ${renderPicture(page.image, page.imageAlt, eager)}
      </div>
      <div class="goodnight-scrim" aria-hidden="true"></div>
      ${renderFireflies()}
      <div class="goodnight-content">
        <div class="goodnight-text-block">
          <p class="goodnight-story">${escapeHtml(page.text)}</p>
          <div class="gold-rule" aria-hidden="true"></div>
          <h2 class="goodnight-signoff">${escapeHtml(page.signoff)}</h2>
        </div>
        <div class="goodnight-actions" data-no-flip>
          <button type="button" class="btn-read-again" id="btn-read-again" data-no-flip>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
              <path d="M3 3v5h5"/>
            </svg>
            <span>Read again</span>
          </button>
          <button type="button" class="btn-credits-link" id="btn-open-credits" data-no-flip>
            Sound credits
          </button>
        </div>
      </div>
    </article>
  `;
}

function buildSheets(stage, credits) {
  const frag = document.createDocumentFragment();
  BOOK_PAGES.forEach((page, index) => {
    const sheet = document.createElement('section');
    sheet.className = `book-sheet book-sheet--${page.type}`;
    sheet.dataset.index = String(index);
    sheet.setAttribute('aria-label', page.title || (page.type === 'opening' ? 'Opening' : 'Goodnight'));

    const hasCornerCurl = index < BOOK_PAGES.length - 1;
    sheet.innerHTML = `
      <div class="sheet-front">
        ${renderPageContent(page, index, credits)}
        <div class="spine-crease" aria-hidden="true"></div>
        <div class="page-shade" aria-hidden="true"></div>
        <div class="cast-shadow" aria-hidden="true"></div>
        ${hasCornerCurl ? '<div class="corner-curl" aria-hidden="true"></div>' : ''}
      </div>
      <div class="sheet-back" aria-hidden="true">
        ${BOTANICAL_WATERMARK_SVG}
        <div class="back-shade"></div>
      </div>
    `;
    frag.appendChild(sheet);
  });
  stage.appendChild(frag);
  return stage.querySelectorAll('.book-sheet');
}

function buildProgressDots(container) {
  const frag = document.createDocumentFragment();
  BOOK_PAGES.forEach((page, index) => {
    const dot = document.createElement('span');
    dot.className = 'progress-dot';
    if (page.type === 'cover' || page.type === 'goodnight') {
      dot.classList.add('progress-dot--bookend');
    }
    if (index === 0) dot.classList.add('is-active');
    frag.appendChild(dot);
  });
  container.appendChild(frag);
  return Array.from(container.querySelectorAll('.progress-dot'));
}

function renderCreditsList(container, credits) {
  const orderedKeys = [
    ...BOOK_PAGES.filter((p) => p.audio).map((p) => p.audio),
    'ambient-rainforest.mp3',
  ];

  const items = orderedKeys.map((key) => {
    const c = { ...(FALLBACK_CREDITS[key] || {}), ...(credits[key] || {}) };
    const badge = c.isRealAnimalCall ? 'Real recording' : 'Gentle soundscape';
    const species = c.species ? `<span class="credit-species">${escapeHtml(c.species)}</span>` : '';
    const duration =
      typeof c.durationSec === 'number' && Number.isFinite(c.durationSec)
        ? ` · ${Math.round(c.durationSec)}s`
        : '';
    const sourceHtml =
      c.sourceUrl && /^https?:\/\//i.test(c.sourceUrl)
        ? `<a href="${escapeHtml(c.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.source || 'Source')}</a>`
        : c.source
          ? escapeHtml(c.source)
          : '';
    const licenseHtml = c.license ? ` · <span class="credit-license">${escapeHtml(c.license)}</span>` : '';
    const noteHtml = c.soundNote ? `<p class="credit-note">${escapeHtml(c.soundNote)}</p>` : '';
    const attrHtml = c.attribution ? `<p class="credit-attr">${escapeHtml(c.attribution)}</p>` : '';

    return `
      <div class="credit-item">
        <div class="credit-top">
          <h3 class="credit-title">${escapeHtml(c.title || key)}</h3>
          <span class="credit-badge${c.isRealAnimalCall ? ' credit-badge--real' : ''}">${badge}${duration}</span>
        </div>
        ${species}
        ${noteHtml}
        ${attrHtml}
        ${sourceHtml || licenseHtml ? `<p class="credit-source">${sourceHtml}${licenseHtml}</p>` : ''}
      </div>
    `;
  });

  container.innerHTML = items.join('');
}

function applyCreditsToDom(credits) {
  document.querySelectorAll('.listen-pill[data-audio]').forEach((btn) => {
    const file = btn.dataset.audio;
    const c = credits[file];
    if (!c) return;
    if (c.buttonLabel) {
      const labelEl = btn.querySelector('.listen-label');
      if (labelEl) labelEl.textContent = c.buttonLabel;
      const page = BOOK_PAGES.find((p) => p.audio === file);
      btn.setAttribute('aria-label', `${c.buttonLabel}${page ? ` for ${page.title}` : ''}`);
    }
  });

  document.querySelectorAll('.sound-note[data-sound-note]').forEach((el) => {
    const file = el.dataset.soundNote;
    const c = credits[file];
    if (c && typeof c.soundNote === 'string') {
      el.textContent = c.soundNote;
    }
  });
}

async function loadOptionalJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function init() {
  const shell = document.getElementById('book-shell');
  const stage = document.getElementById('book-stage');
  const dotsContainer = document.getElementById('progress-dots');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnRain = document.getElementById('btn-rain');
  const btnTheme = document.getElementById('btn-theme');
  const btnMute = document.getElementById('btn-mute');
  const tapHint = document.getElementById('tap-hint');
  const announcer = document.getElementById('page-announcer');
  const metaThemeColor = document.getElementById('meta-theme-color');
  const creditsModal = document.getElementById('credits-modal');
  const creditsList = document.getElementById('credits-list');
  const btnCloseCredits = document.getElementById('btn-close-credits');

  let credits = { ...FALLBACK_CREDITS };
  const sheets = buildSheets(stage, credits);
  const dots = buildProgressDots(dotsContainer);
  renderCreditsList(creditsList, credits);

  // Tuck the first-time tap hint inside the Opening page's photo mat so it never overlaps story text
  const openingMat = stage.querySelector('.photo-frame--opening .photo-mat');
  if (openingMat && tapHint) {
    openingMat.appendChild(tapHint);
  }

  // Theme management
  function applyTheme(theme) {
    const next = theme === 'night' ? 'night' : 'warm';
    document.documentElement.setAttribute('data-theme', next);
    const isNight = next === 'night';
    btnTheme.setAttribute('aria-pressed', String(isNight));
    btnTheme.setAttribute(
      'aria-label',
      isNight ? 'Switch to Warm Storybook mode' : 'Switch to Cozy Night mode'
    );
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', isNight ? '#0e1b16' : '#162d24');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, next);
    } catch {}
  }

  applyTheme(document.documentElement.getAttribute('data-theme') || 'warm');

  // Audio engine
  const audio = new AudioEngine({
    onAnimalStateChange(filename, isPlaying) {
      const btn = document.querySelector(`.listen-pill[data-audio="${filename}"]`);
      const frame = document.querySelector(`.photo-frame[data-audio-frame="${filename}"]`);
      if (btn) {
        btn.classList.toggle('is-playing', isPlaying);
        btn.setAttribute('aria-pressed', String(isPlaying));
      }
      if (frame) {
        frame.classList.toggle('is-playing', isPlaying);
      }
    },
    onAmbientStateChange(enabled) {
      btnRain.classList.toggle('is-active', enabled);
      btnRain.setAttribute('aria-pressed', String(enabled));
      btnRain.setAttribute(
        'aria-label',
        enabled ? 'Turn off gentle rainforest rain' : 'Turn on gentle rainforest rain'
      );
    },
    onMuteStateChange(muted) {
      btnMute.classList.toggle('is-muted', muted);
      btnMute.setAttribute('aria-pressed', String(muted));
      btnMute.setAttribute('aria-label', muted ? 'Unmute all sounds' : 'Mute all sounds');
    },
  });

  // First-time tap hint on Opening page (index 1)
  let hintTimer = null;
  function hideHint() {
    if (hintTimer) {
      clearTimeout(hintTimer);
      hintTimer = null;
    }
    tapHint.classList.remove('is-visible');
    tapHint.setAttribute('aria-hidden', 'true');
  }

  function maybeShowHint(pageIndex) {
    if (pageIndex !== 1) {
      hideHint();
      return;
    }
    try {
      if (localStorage.getItem(STORAGE_HINT_KEY) === '1') return;
      localStorage.setItem(STORAGE_HINT_KEY, '1');
    } catch {}
    tapHint.classList.add('is-visible');
    tapHint.setAttribute('aria-hidden', 'false');
    hintTimer = setTimeout(hideHint, 4000);
  }

  function updateChrome(index) {
    const page = BOOK_PAGES[index];
    shell.dataset.pageTone = page.tone || 'paper';
    btnPrev.disabled = index === 0;
    btnNext.disabled = index === BOOK_PAGES.length - 1;
    dots.forEach((dot, i) => dot.classList.toggle('is-active', i === index));

    const label =
      page.type === 'animal'
        ? `Page ${index + 1} of ${BOOK_PAGES.length}: ${page.title}`
        : page.type === 'cover'
          ? `Cover: ${page.title}`
          : page.type === 'opening'
            ? `Page 2 of ${BOOK_PAGES.length}: Opening`
            : `Page ${index + 1} of ${BOOK_PAGES.length}: Goodnight, Jonah`;
    announcer.textContent = label;

    // Lazy preload current & next page's audio
    if (page.audio) audio.preload(page.audio);
    const nextPage = BOOK_PAGES[index + 1];
    if (nextPage && nextPage.audio) audio.preload(nextPage.audio);
  }

  // 3D Page-Turn Engine
  const book = new PageTurnEngine({
    stage,
    sheets,
    onFirstGesture() {
      audio.unlock();
    },
    onTurnStart() {
      hideHint();
      audio.stopAnimal(250);
      audio.playPaperRustle();
    },
    onPageChange(index) {
      updateChrome(index);
      maybeShowHint(index);
    },
  });

  updateChrome(0);

  // Listen pill buttons — prevent pointerdown/click from ever flipping the page
  stage.querySelectorAll('.listen-pill[data-audio]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.toggleAnimal(btn.dataset.audio);
    });
  });

  // Goodnight page actions
  const btnReadAgain = document.getElementById('btn-read-again');
  if (btnReadAgain) {
    btnReadAgain.addEventListener('pointerdown', (e) => e.stopPropagation());
    btnReadAgain.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      book.goTo(0, false);
    });
  }

  function openCredits() {
    creditsModal.hidden = false;
    requestAnimationFrame(() => {
      creditsModal.classList.add('is-open');
      btnCloseCredits.focus();
    });
  }

  function closeCredits() {
    if (creditsModal.hidden) return;
    creditsModal.classList.remove('is-open');
    setTimeout(() => {
      creditsModal.hidden = true;
    }, 220);
  }

  const btnOpenCredits = document.getElementById('btn-open-credits');
  if (btnOpenCredits) {
    btnOpenCredits.addEventListener('pointerdown', (e) => e.stopPropagation());
    btnOpenCredits.addEventListener('click', (e) => {
      e.stopPropagation();
      openCredits();
    });
  }

  btnCloseCredits.addEventListener('click', closeCredits);
  creditsModal.addEventListener('click', (e) => {
    if (e.target === creditsModal) closeCredits();
  });

  // Floating chrome & bottom nav buttons
  btnPrev.addEventListener('click', () => {
    audio.unlock();
    book.prev();
  });
  btnNext.addEventListener('click', () => {
    audio.unlock();
    book.next();
  });
  btnRain.addEventListener('click', () => audio.toggleAmbient());
  btnTheme.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'night' ? 'warm' : 'night');
  });
  btnMute.addEventListener('click', () => audio.toggleMute());

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeCredits();
      return;
    }
    if (!creditsModal.hidden) return;

    const tag = e.target && e.target.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') {
      if (e.key === ' ') return; // Let focused button activate naturally
    }

    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      audio.unlock();
      book.next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      audio.unlock();
      book.prev();
    }
  });

  // Expose clean debug/test hook for QA
  window.__book = {
    goTo: (i, instant = false) => book.goTo(i, instant),
    next: () => book.next(),
    prev: () => book.prev(),
    setFlipProgress: (p) => book.setFlipProgress(p),
    getCurrent: () => book.getCurrent(),
  };

  // Runtime enhancements: photos-manifest.json & credits.json
  loadOptionalJson('./assets/images/photos-manifest.json').then((manifest) => {
    if (!manifest || typeof manifest !== 'object') return;
    document.querySelectorAll('img[data-image-key]').forEach((img) => {
      const entry = manifest[img.dataset.imageKey];
      if (entry && typeof entry.objectPosition === 'string' && entry.objectPosition.trim()) {
        img.style.objectPosition = entry.objectPosition;
      }
    });
  });

  loadOptionalJson('./assets/audio/credits.json').then((loaded) => {
    if (!loaded || typeof loaded !== 'object') return;
    credits = { ...FALLBACK_CREDITS, ...loaded };
    applyCreditsToDom(credits);
    renderCreditsList(creditsList, credits);
  });

  // Register Service Worker for offline reading
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init();
