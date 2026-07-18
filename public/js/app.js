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
     tAccount — Ch.3–4 centerpiece. A two-column ledger.
     create mode: idle → approved → spent  (both sides grow at once)
     repay  mode: approved → repaid        (both sides are deleted)
     The user drives: action button, ◀ ▶ steppers, ▶▶ autoplay.
     ---------------------------------------------------------- */
  Alpine.data('tAccount', (config = {}) => ({
    principal: config.principal ?? 10000,
    interest: config.interest ?? 2000,
    years: config.years ?? 5,
    mode: config.mode || 'create',
    step: config.mode === 'repay' ? 'approved' : 'idle',
    autoplay: null,

    fmt(n) { return '$' + n.toLocaleString('en-US'); },

    get steps() {
      return this.mode === 'repay' ? ['approved', 'repaid'] : ['idle', 'approved', 'spent'];
    },
    get isFirst() { return this.step === this.steps[0]; },
    get isLast()  { return this.step === this.steps[this.steps.length - 1]; },

    get depositLabel() {
      return this.step === 'spent' ? 'Deposit — moved out' : 'Your deposit';
    },

    // The big contextual button for the current step.
    get action() {
      const go = () => this.next();
      const replay = () => this.reset();
      if (this.mode === 'repay') {
        return this.step === 'repaid'
          ? { label: 'Replay', act: replay }
          : { label: 'Repay the loan', act: go };
      }
      return {
        idle:     { label: `Approve ${this.fmt(this.principal)} loan`, act: go },
        approved: { label: 'Spend it', act: go },
        spent:    { label: 'Replay', act: replay },
      }[this.step];
    },

    get caption() {
      if (this.mode === 'repay') {
        return this.step === 'repaid'
          ? `Principal repaid: both entries are deleted — the money is gone. The bank keeps the ${this.fmt(this.interest)} interest.`
          : 'Same ledger, five years later. The loan is still on the books.';
      }
      return {
        idle: 'A blank ledger. Both columns start empty.',
        approved: 'Both sides grow at the same time — new money appears. Nothing moved from anywhere.',
        spent: 'You spend the deposit: it moves to the seller’s bank. Your loan stays on the books.',
      }[this.step];
    },

    next() { if (!this.isLast) this.step = this.steps[this.steps.indexOf(this.step) + 1]; },
    prev() { if (!this.isFirst) this.step = this.steps[this.steps.indexOf(this.step) - 1]; },
    reset() { this.pause(); this.step = this.steps[0]; },

    play() {
      if (this.autoplay) { this.pause(); return; }
      if (this.isLast) this.reset();
      this.next();
      this.autoplay = setInterval(() => {
        if (this.isLast) { this.pause(); return; }
        this.next();
      }, 2400);
    },
    pause() { clearInterval(this.autoplay); this.autoplay = null; },
  }));

  /* ----------------------------------------------------------
     lendingChart — Ch.5. Stylized SVG line chart, 1997→2011.
     Lines draw on entry (stroke-dashoffset); house prices are an
     optional overlay. Data is illustrative, indexed 1997 = 100.
     ---------------------------------------------------------- */
  Alpine.data('lendingChart', (config = {}) => {
    const from = config.from ?? 1997;
    const to = config.to ?? 2011;
    const n = to - from + 1;
    // Illustrative index values (1997 = 100), after NEF/BoE data.
    const DATA = {
      mortgage: [100, 112, 128, 145, 165, 185, 205, 225, 240, 255, 265, 270, 272, 275, 280],
      business: [100, 102, 104, 105, 107, 108, 110, 111, 112, 113, 113, 112, 110, 109, 110],
      prices:   [100, 108, 120, 135, 152, 170, 190, 210, 228, 240, 232, 225, 228, 235, 240],
    };
    const round = (v) => Math.round(v * 10) / 10;

    return {
      from, to, n,
      mid: Math.round((from + to) / 2),
      // SVG geometry; R is wide enough to hold the end-of-line labels.
      W: 720, H: 340, L: 44, R: 150, T: 16, B: 30,
      ymax: 300,
      drawn: false,
      overlay: false,
      series: [
        { id: 'mortgage', label: 'Mortgage', tone: 'amber', data: DATA.mortgage.slice(0, n) },
        { id: 'business', label: 'Business', tone: 'green', data: DATA.business.slice(0, n) },
      ],
      prices: { label: 'Prices', data: DATA.prices.slice(0, n) },

      x(i) { return this.L + (i * (this.W - this.L - this.R)) / (n - 1); },
      y(v) { return this.T + (1 - v / this.ymax) * (this.H - this.T - this.B); },

      // Smooth path through the points (quadratic via midpoints).
      linePath(data) {
        const pts = data.map((v, i) => [this.x(i), this.y(v)]);
        if (pts.length < 2) return '';
        let d = `M${round(pts[0][0])},${round(pts[0][1])}`;
        for (let i = 1; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          d += ` Q${round(x0)},${round(y0)} ${round((x0 + x1) / 2)},${round((y0 + y1) / 2)}`;
        }
        const [lx, ly] = pts[pts.length - 1];
        return d + ` L${round(lx)},${round(ly)}`;
      },
    };
  });

  /* ----------------------------------------------------------
     flowDiagram — Ch.6. Route the $1M: existing house vs. small
     business. One click routes; clicking the other side reroutes.
     ---------------------------------------------------------- */
  Alpine.data('flowDiagram', (config = {}) => ({
    amount: config.amount ?? 1000000,
    scenarios: config.scenarios || [],
    route: null,

    fmt(n) { return '$' + n.toLocaleString('en-US'); },

    choose(id) {
      this.route = this.route === id ? null : id;
    },

    panelClass(s) {
      if (this.route === null) return '';
      return this.route === s.id ? 'flow__panel--active' : 'flow__panel--dim';
    },
  }));

  /* ----------------------------------------------------------
     quizCard — Ch.7 recap. Instant green/amber feedback with a
     one-line explanation per question; keyboard-first (buttons).
     ---------------------------------------------------------- */
  Alpine.data('quizCard', (config = {}) => ({
    questions: config.questions || [],
    picked: {}, // question index -> chosen option index

    get answered() { return Object.keys(this.picked).length; },
    get complete() { return this.answered === this.questions.length; },
    get score() {
      return this.questions.reduce((s, q, i) => s + (this.picked[i] === q.answer ? 1 : 0), 0);
    },

    pick(qi, oi) {
      if (this.picked[qi] === undefined) this.picked[qi] = oi;
    },

    optClass(qi, oi) {
      if (this.picked[qi] === undefined) return '';
      if (oi === this.questions[qi].answer) return 'quiz__opt--correct';
      if (oi === this.picked[qi]) return 'quiz__opt--wrong';
      return 'quiz__opt--dim';
    },

    verdict() {
      const n = this.questions.length;
      if (this.score === n) return '— you see the machine now.';
      if (this.score >= n - 1) return '— solid. One detail to revisit.';
      return '— worth a re-scroll. The machine will wait.';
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
