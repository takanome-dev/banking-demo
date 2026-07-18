/* ============================================================
   How Banking Really Works — app.js
   Alpine store + components. Everything registers on alpine:init
   so this file loads before the Alpine core script.
   ============================================================ */

document.addEventListener('alpine:init', () => {

  /* ----------------------------------------------------------
     store('app') — global state
     chapters: fetched copy/config from the Go server
     active:   id of the chapter currently in view (drives rail)
     progress: 0..1 scroll fraction (drives the top bar)
     ---------------------------------------------------------- */
  Alpine.store('app', {
    chapters: [],
    active: '',
    progress: 0,
    error: false,

    async init() {
      // Fetch the chapter copy once; the whole page renders from it.
      // Fall back to a static copy so the site also works on any static host.
      try {
        let res = await fetch('/api/chapters');
        if (!res.ok) res = await fetch('./content/chapters.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        this.chapters = data.chapters.slice().sort((a, b) => a.order - b.order);

        // Deep links: sections only exist after this fetch, so the
        // browser's own anchor jump has already failed — redo it now.
        if (location.hash) {
          Alpine.nextTick(() => {
            document.getElementById(location.hash.slice(1))
              ?.scrollIntoView({ behavior: 'instant' });
          });
        }
      } catch (err) {
        console.error('failed to load chapters:', err);
        this.error = true;
      }

      // Top progress bar: recompute scroll fraction on scroll (rAF-throttled).
      let ticking = false;
      const update = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        this.progress = max > 0 ? Math.min(1, window.scrollY / max) : 1;
        ticking = false;
      };
      window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
      }, { passive: true });
      update();

      // Keyboard navigation: j/k or arrows move between chapters.
      window.addEventListener('keydown', (e) => {
        if (e.target.matches('input, textarea, select')) return;
        const next = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        this.step(next);
      });
    },

    // Index of the active chapter in the sorted list (-1 before any activates).
    get activeIndex() {
      return this.chapters.findIndex((c) => c.id === this.active);
    },

    // Jump `delta` chapters forward/back from the current position.
    step(delta) {
      const i = this.activeIndex === -1 ? 0 : this.activeIndex;
      const target = this.chapters[Math.max(0, Math.min(this.chapters.length - 1, i + delta))];
      if (target) document.getElementById(target.id)?.scrollIntoView({ behavior: 'smooth' });
    },
  });

  /* ----------------------------------------------------------
     progressRail — the chapter dot navigation.
     ---------------------------------------------------------- */
  Alpine.data('progressRail', () => ({
    go(id) {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      history.replaceState(null, '', `#${id}`);
    },
  }));

  /* ----------------------------------------------------------
     typewriter — Ch.0 hero terminal. Types the scene line by line
     once scrolled into view. Click / Enter skips to the end.
     Honors prefers-reduced-motion by rendering instantly.
     ---------------------------------------------------------- */
  Alpine.data('typewriter', (config = {}) => ({
    lines: config.lines || [],
    rendered: [],   // fully typed lines
    current: '',    // the line currently being typed
    lineIdx: 0,
    started: false,
    done: false,
    _timer: null,

    start() {
      if (this.started) return;
      this.started = true;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.finish();
        return;
      }
      this._typeLine();
    },

    _typeLine() {
      const line = this.lines[this.lineIdx];
      if (line === undefined) { this.done = true; return; }
      const speed = line.startsWith('>') ? 10 : 30; // output lines type faster
      let i = 0;
      const tick = () => {
        if (this.done) return; // finish() was called mid-typing
        this.current = line.slice(0, ++i);
        if (i < line.length) {
          this._timer = setTimeout(tick, speed);
        } else {
          this.rendered.push(line);
          this.current = '';
          this.lineIdx++;
          this._timer = setTimeout(() => this._typeLine(), line.startsWith('>') ? 200 : 400);
        }
      };
      tick();
    },

    finish() {
      clearTimeout(this._timer);
      this.rendered = [...this.lines];
      this.current = '';
      this.done = true;
    },

    lineClass(line) {
      return line.startsWith('>') ? 'terminal__line--out' : 'terminal__line--cmd';
    },
  }));

  /* ----------------------------------------------------------
     ratioBar — Ch.1. Animates the 3%/97% split on entry; hover,
     focus, or tap a segment to read its definition.
     ---------------------------------------------------------- */
  Alpine.data('ratioBar', (config = {}) => ({
    segments: config.segments || [],
    shown: false,
    hover: null,

    get note() {
      if (this.hover === null) return 'Hover or tap a segment →';
      const s = this.segments[this.hover];
      return `${s.label} — ${s.note}`;
    },
  }));

  /* ----------------------------------------------------------
     poll — Ch.1 mini-poll. One guess, then the 84% stat reveals.
     ---------------------------------------------------------- */
  Alpine.data('poll', (config = {}) => ({
    question: config.question || '',
    options: config.options || [],
    answer: config.answer ?? -1,
    revealText: config.reveal || '',
    picked: null,

    get revealed() { return this.picked !== null; },

    pick(i) {
      if (!this.revealed) this.picked = i;
    },

    optClass(i) {
      if (!this.revealed) return '';
      if (i === this.answer) return 'poll__opt--correct';
      if (i === this.picked) return 'poll__opt--wrong';
      return 'poll__opt--dim';
    },
  }));

  /* ----------------------------------------------------------
     mythcards — Ch.2. Textbook money-multiplier card gets stamped
     OUTDATED on entry and flips to the debunk on click.
     ---------------------------------------------------------- */
  Alpine.data('mythcards', (config = {}) => ({
    steps: config.steps || [],
    debunk: config.debunk || '',
    reality: config.reality || '',
    stamped: false,
    flipped: false,
  }));

});
