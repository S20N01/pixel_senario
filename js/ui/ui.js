// DOM wiring for the interface: chrome, poem card, time bar, hover label, intro. No scene logic.
const $ = (id) => document.getElementById(id);

// 16x16 pixel icons as rect lists [x, y, w, h].
const SPEAKER = [
  [2, 6, 3, 4],
  [5, 5, 1, 6],
  [6, 4, 1, 8],
  [7, 3, 1, 10],
];
const ICONS = {
  pause: [
    [4, 3, 3, 10],
    [9, 3, 3, 10],
  ],
  play: [
    [5, 3, 2, 10],
    [7, 4, 2, 8],
    [9, 5, 2, 6],
    [11, 6, 2, 4],
    [13, 7, 1, 2],
  ],
  soundOn: [...SPEAKER, [9, 6, 1, 4], [11, 4, 1, 8], [13, 2, 1, 12]],
  soundOff: [
    ...SPEAKER,
    ...[
      [10, 5],
      [11, 6],
      [12, 7],
      [13, 8],
      [14, 9],
      [14, 5],
      [13, 6],
      [11, 8],
      [10, 9],
    ].map(([x, y]) => [x, y, 1, 1]),
  ],
  fullEnter: [
    [2, 2, 4, 1],
    [2, 2, 1, 4],
    [10, 2, 4, 1],
    [13, 2, 1, 4],
    [2, 13, 4, 1],
    [2, 10, 1, 4],
    [10, 13, 4, 1],
    [13, 10, 1, 4],
  ],
  fullExit: [
    [2, 5, 4, 1],
    [5, 2, 1, 4],
    [10, 5, 4, 1],
    [10, 2, 1, 4],
    [2, 10, 4, 1],
    [5, 10, 1, 4],
    [10, 10, 4, 1],
    [10, 10, 1, 4],
  ],
};
function icon(name) {
  const rects = ICONS[name].map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('');
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" shape-rendering="crispEdges" fill="currentColor">${rects}</svg>`;
}

const STAGGER = 450; // ms between poem sentences
const SWAP_FADE = 300; // ms fade-out when the poem changes in place

function sentences(text) {
  const parts = text.match(/[^.!?]+(?:[.!?]+|$)\s*/g);
  return parts ? parts.map((s) => s.trim()) : [text];
}

// hooks: onPlace(id) onPrev() onNext() onClose() onWander() onMotion() onSound() onFullscreen() onScrub(value01)
export function createUI(root, hooks, { reduced = false } = {}) {
  const el = {
    clock: $('clock'),
    period: $('period'),
    bubble: $('time-bubble'),
    time: $('time'),
    timebar: root.querySelector('.timebar'),
    sound: $('btn-sound'),
    motion: $('btn-motion'),
    full: $('btn-full'),
    wander: $('btn-wander'),
    card: $('card'),
    n: $('card-n'),
    place: $('card-place'),
    when: $('card-when'),
    title: $('card-title'),
    poem: $('card-poem'),
    prev: $('card-prev'),
    close: $('card-close'),
    next: $('card-next'),
    hover: $('hover-label'),
    intro: $('intro'),
    load: $('intro-load'),
    dock: root.querySelector('.dock'),
  };
  const stops = [...root.querySelectorAll('.stop[data-story]')];
  let scrubbing = false,
    revealTimer = 0,
    swapTimer = 0,
    hoverText = '';

  el.sound.innerHTML = icon('soundOff');
  el.motion.innerHTML = icon('pause');
  el.full.innerHTML = icon('fullEnter');
  el.card.inert = true;
  if (!document.fullscreenEnabled) el.full.hidden = true;

  // Phones held upright see a 'rotate your phone' notice (pure CSS); this lets the visitor stay in portrait for the session.
  try {
    if (sessionStorage.getItem('cove-portrait-ok')) root.classList.add('portrait-ok');
  } catch {
    /* storage blocked */
  }
  $('rotate-skip').addEventListener('click', () => {
    root.classList.add('portrait-ok');
    try {
      sessionStorage.setItem('cove-portrait-ok', '1');
    } catch {
      /* storage blocked */
    }
  });

  /* ---- buttons ---- */
  stops.forEach((b) => b.addEventListener('click', () => hooks.onPlace(b.dataset.story)));
  el.wander.addEventListener('click', () => hooks.onWander());
  el.prev.addEventListener('click', () => hooks.onPrev());
  el.next.addEventListener('click', () => hooks.onNext());
  el.close.addEventListener('click', () => hooks.onClose());
  el.motion.addEventListener('click', () => hooks.onMotion());
  el.sound.addEventListener('click', () => hooks.onSound());
  el.full.addEventListener('click', () => hooks.onFullscreen());

  /* ---- time slider ---- */
  const endScrub = () => {
    scrubbing = false;
    el.timebar.classList.remove('is-scrubbing');
  };
  el.time.addEventListener('pointerdown', () => {
    scrubbing = true;
    el.timebar.classList.add('is-scrubbing');
  });
  window.addEventListener('pointerup', () => {
    if (scrubbing) endScrub();
  });
  window.addEventListener('pointercancel', () => {
    if (scrubbing) endScrub();
  });
  el.time.addEventListener('change', endScrub);
  el.time.addEventListener('input', () => hooks.onScrub(el.time.value / 1000));

  /* ---- poem card ---- */
  function revealPoem(delay) {
    clearTimeout(revealTimer);
    const lines = [...el.poem.querySelectorAll('.ln')];
    if (reduced) {
      lines.forEach((l) => l.classList.add('on'));
      return;
    }
    lines.forEach((l, i) => {
      l.style.transitionDelay = delay + i * STAGGER + 'ms';
    });
    revealTimer = setTimeout(() => lines.forEach((l) => l.classList.add('on')), 40);
  }
  function fill(story, variant) {
    const v = story[variant];
    el.n.textContent = story.n;
    el.place.textContent = story.label;
    el.when.textContent = variant === 'night' ? 'Night' : 'Evening';
    el.title.textContent = v.title;
    el.poem.textContent = '';
    for (const s of sentences(v.poem)) {
      const ln = document.createElement('span');
      ln.className = 'ln';
      ln.textContent = s;
      el.poem.append(ln, ' ');
    }
  }

  const api = {
    /* intro */
    setProgress(n, total) {
      el.load.textContent = `Lighting the lanterns… ${n} / ${total}`;
    },
    markReady() {
      root.classList.add('ready');
    },
    finishIntro() {
      el.intro.classList.add('is-done');
      el.intro.setAttribute('aria-hidden', 'true');
      root.classList.add('is-live');
    },

    /* clock, slider, theme */
    setHud({ clock, period, d, night }) {
      el.clock.textContent = clock;
      el.period.textContent = period;
      el.bubble.textContent = clock;
      el.bubble.style.left = `calc(${d} * (100% - 13px) + 6.5px)`;
      if (!scrubbing) el.time.value = Math.round(d * 1000);
      el.time.setAttribute('aria-valuetext', `${clock}, ${period}`);
      root.classList.toggle('is-night', night);
    },
    get scrubbing() {
      return scrubbing;
    },
    setFallback() {
      el.time.closest('.timebar').hidden = true;
      el.motion.hidden = true;
    },

    /* toolbar state */
    setPlaying(b) {
      el.motion.innerHTML = icon(b ? 'pause' : 'play');
      el.motion.setAttribute('aria-pressed', String(b));
      el.motion.setAttribute('aria-label', b ? 'Pause the scene' : 'Play the scene');
      el.motion.dataset.tip = b ? 'Pause · Space' : 'Play · Space';
    },
    setSound(on) {
      el.sound.innerHTML = icon(on ? 'soundOn' : 'soundOff');
      el.sound.setAttribute('aria-pressed', String(on));
      el.sound.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    },
    hideSound() {
      el.sound.hidden = true;
    },
    setFullscreen(on) {
      el.full.innerHTML = icon(on ? 'fullExit' : 'fullEnter');
      el.full.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
      el.full.dataset.tip = on ? 'Exit fullscreen · F' : 'Fullscreen · F';
    },
    setWander(on) {
      el.wander.setAttribute('aria-pressed', String(on));
    },
    setCurrent(id) {
      stops.forEach((b) => {
        if (b.dataset.story === id) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    },

    /* card */
    showCard(story, variant) {
      clearTimeout(swapTimer);
      el.card.classList.remove('is-swapping');
      fill(story, variant);
      const wasOpen = el.card.classList.contains('is-open');
      el.card.inert = false;
      el.card.classList.add('is-open');
      revealPoem(wasOpen ? 0 : 250);
    },
    swapCard(story, variant) {
      // same place, other time of day: fade, swap, reveal
      clearTimeout(swapTimer);
      if (reduced) {
        fill(story, variant);
        revealPoem(0);
        return;
      }
      el.card.classList.add('is-swapping');
      swapTimer = setTimeout(() => {
        fill(story, variant);
        el.card.classList.remove('is-swapping');
        revealPoem(0);
      }, SWAP_FADE);
    },
    hideCard(focusId) {
      clearTimeout(swapTimer);
      clearTimeout(revealTimer);
      el.card.classList.remove('is-open', 'is-swapping');
      if (el.card.contains(document.activeElement)) {
        // do not lose keyboard focus into the void
        const stop = stops.find((b) => b.dataset.story === focusId);
        (stop || el.wander).focus({ focusVisible: true });
      }
      el.card.inert = true;
    },
    cardBox() {
      return { left: el.card.offsetLeft, right: el.card.offsetLeft + el.card.offsetWidth, top: el.card.offsetTop };
    },

    /* pointer feedback */
    setHover(text, x, y) {
      if (text !== hoverText) {
        hoverText = text;
        el.hover.textContent = text;
      }
      const w = el.hover.offsetWidth,
        h = el.hover.offsetHeight;
      const px = Math.max(6, Math.min(x, window.innerWidth - w - 6)),
        py = Math.max(6, Math.min(y, window.innerHeight - h - 6));
      el.hover.style.transform = `translate(${px}px, ${py}px)`;
      el.hover.classList.add('is-on');
    },
    clearHover() {
      el.hover.classList.remove('is-on');
    },
    setHot(b) {
      root.classList.toggle('is-hot', b);
    },
    setDragging(b) {
      root.classList.toggle('is-dragging', b);
    },
    setIdle(b) {
      root.classList.toggle('is-idle', b);
    },
    chromeFocused() {
      // keyboard focus inside the interface keeps it visible
      const a = document.activeElement;
      return !!(a && a !== document.body && a.closest('.topbar, .dock, .card') && a.matches(':focus-visible'));
    },

    /* layout */
    observeDock(cb) {
      const apply = () => {
        const h = el.dock.offsetHeight;
        root.style.setProperty('--dock-h', h + 'px');
        cb(h);
      };
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(apply).observe(el.dock);
      else apply();
    },
  };
  return api;
}
