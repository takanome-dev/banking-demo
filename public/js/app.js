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
  const STORAGE_KEY = 'banking-demo-missions-v1';

  Alpine.store('app', {
    chapters: [],
    ui: {},
    active: '',
    progress: 0,
    error: false,
    completed: {},
    loan: BankingModel.initialLoanState(),
    predictions: {},
    quiz: {},

    get activeIndex() {
      return this.chapters.findIndex((c) => c.id === this.active);
    },

    get masteredCount() {
      const known = new Set(this.chapters.map((c) => c.id));
      return Object.keys(this.completed)
        .filter((id) => known.has(id) && this.completed[id] === true).length;
    },

    get activeShortLabel() {
      if (this.activeIndex < 0 || !this.chapters[this.activeIndex]) return this.ui.introLabel || '';
      const order = String(this.chapters[this.activeIndex].order).padStart(2, '0');
      return `${this.ui.chapterPrefix || ''}${order}`;
    },

    async init() {
      try {
        let res = await fetch('/api/chapters');
        if (!res.ok) res = await fetch('./content/chapters.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        this.chapters = data.chapters.slice().sort((a, b) => a.order - b.order);
        this.ui = data.ui || {};
      } catch (err) {
        console.error('failed to load chapters:', err);
        this.error = true;
      }

      this.restoreProgress();
      this.validateRestoredEntries();

      if (location.hash) {
        Alpine.nextTick(() => {
          const target = document.getElementById(location.hash.slice(1));
          if (target) this.jumpInstant(target);
        });
      }

      let ticking = false;
      const update = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        this.progress = max > 0 ? Math.min(1, window.scrollY / max) : 1;
        const line = window.innerHeight * 0.3;
        let current = '';
        for (const el of document.querySelectorAll('.chapter')) {
          if (el.getBoundingClientRect().top <= line) current = el.id;
          else break;
        }
        this.active = current;
        ticking = false;
      };
      window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
      }, { passive: true });
      update();

      // Only j/k jump chapters; arrow keys keep native scroll and widget behavior.
      window.addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        if (e.target instanceof Element &&
            e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (e.key !== 'j' && e.key !== 'k') return;
        e.preventDefault();
        this.step(e.key === 'j' ? 1 : -1);
      });
    },

    reducedMotion() {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    },

    jumpInstant(el) {
      const root = document.documentElement;
      const previous = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      el.scrollIntoView({ block: 'start' });
      root.style.scrollBehavior = previous;
    },

    saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          version: 1,
          completed: this.completed,
          loan: this.loan,
          predictions: this.predictions,
          quiz: this.quiz,
        }));
      } catch (_) {
        // Storage can be unavailable or full; in-memory play still works.
      }
    },

    restoreProgress() {
      let raw = null;
      try {
        const text = localStorage.getItem(STORAGE_KEY);
        if (!text) return;
        raw = JSON.parse(text);
      } catch (_) {
        try { localStorage.removeItem(STORAGE_KEY); } catch (__) {}
        return;
      }
      const clean = BankingModel.sanitizeProgress(raw, this.chapters.map((c) => c.id));
      this.completed = clean.completed;
      this.loan = clean.loan;
      this.predictions = clean.predictions;
      this.quiz = clean.quiz;
    },

    validateRestoredEntries() {
      for (const chapter of this.chapters) {
        for (const block of chapter.blocks || []) {
          if (block.type === 'prediction' && block.config) {
            this.ensurePrediction(block.config.id, (block.config.options || []).length);
          }
          if (block.type === 'quiz' && block.config) {
            const qs = block.config.questions || [];
            this.ensureQuiz(qs.length, qs.map((q) => (q.options || []).length));
          }
        }
      }
    },

    resetProgress() {
      this.completed = {};
      this.loan = BankingModel.initialLoanState();
      this.predictions = {};
      this.quiz = {};
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      window.dispatchEvent(new CustomEvent('banking:reset'));
    },

    completeMission(id) {
      if (!id || this.completed[id] === true) return;
      this.completed = { ...this.completed, [id]: true };
      this.saveProgress();
    },

    railAria(chapter) {
      const suffix = this.completed[chapter.id]
        ? this.ui.masteredSuffix : this.ui.notMasteredSuffix;
      return `${chapter.kicker} - ${suffix || ''}`;
    },

    loanView(config) {
      return BankingModel.loanView(this.loan, config || {});
    },

    loanAction(action) {
      this.loan = BankingModel.transitionLoan(this.loan, action);
      if (this.loan.phase === 'spent') this.completeMission('the-machine');
      if (this.loan.phase === 'repaid') this.completeMission('the-delete-key');
      this.saveProgress();
    },

    ensurePrediction(id, optionCount = 0) {
      if (!id) return;
      const current = this.predictions[id];
      if (!current) {
        this.predictions = { ...this.predictions, [id]: BankingModel.initialPredictionState() };
        return;
      }
      if (optionCount > 0 && current.picked !== null && current.picked >= optionCount) {
        this.predictions = { ...this.predictions, [id]: BankingModel.resetPrediction(current) };
        this.saveProgress();
      }
    },

    predictionState(id) {
      return this.predictions[id] || BankingModel.initialPredictionState();
    },

    predictionRevealed(id) {
      return this.predictions[id]?.revealed === true;
    },

    pickPrediction(id, index, answer, optionCount, missionId = '') {
      const next = BankingModel.pickPrediction(this.predictionState(id), index, answer, optionCount);
      this.predictions = { ...this.predictions, [id]: next };
      if (next.solved && missionId) this.completeMission(missionId);
      this.saveProgress();
    },

    revealPrediction(id, answer, optionCount) {
      const next = BankingModel.revealPrediction(this.predictionState(id), answer, optionCount);
      this.predictions = { ...this.predictions, [id]: next };
      this.saveProgress();
    },

    resetPrediction(id) {
      const next = BankingModel.resetPrediction(this.predictionState(id));
      this.predictions = { ...this.predictions, [id]: next };
      this.saveProgress();
    },

    blockVisible(block) {
      if (block.afterPrediction && !this.predictionRevealed(block.afterPrediction)) return false;
      if (block.afterMission && this.completed[block.afterMission] !== true) return false;
      return true;
    },

    isWideBlock(type) {
      return BankingModel.isWideBlock(type);
    },

    ensureQuiz(count, optionCounts = []) {
      const next = { ...this.quiz };
      let changed = false;
      for (let i = 0; i < count; i++) {
        const key = String(i);
        if (!next[key]) {
          next[key] = BankingModel.initialPredictionState();
          changed = true;
          continue;
        }
        const max = optionCounts[i];
        if (Number.isInteger(max) && next[key].picked !== null && next[key].picked >= max) {
          next[key] = BankingModel.resetPrediction(next[key]);
          changed = true;
        }
      }
      if (changed) {
        this.quiz = next;
        this.saveProgress();
      }
    },

    quizState(qi) {
      return this.quiz[String(qi)] || BankingModel.initialPredictionState();
    },

    pickQuiz(qi, index, answer, optionCount) {
      const key = String(qi);
      const next = BankingModel.pickPrediction(this.quizState(qi), index, answer, optionCount);
      this.quiz = { ...this.quiz, [key]: next };
      this.saveProgress();
      return next;
    },

    revealQuiz(qi, answer, optionCount) {
      const key = String(qi);
      const next = BankingModel.revealPrediction(this.quizState(qi), answer, optionCount);
      this.quiz = { ...this.quiz, [key]: next };
      this.saveProgress();
    },

    resetQuiz(qi) {
      const key = String(qi);
      const next = BankingModel.resetPrediction(this.quizState(qi));
      this.quiz = { ...this.quiz, [key]: next };
      this.saveProgress();
    },

    goToChapter(id, focusHeading = false) {
      const target = document.getElementById(id);
      if (!target) return;
      target.scrollIntoView({
        behavior: this.reducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      history.replaceState(null, '', `#${id}`);
      if (focusHeading) {
        target.querySelector('.chapter__title')?.focus({ preventScroll: true });
      }
    },

    step(delta) {
      let nextIndex;
      if (this.activeIndex === -1) {
        if (delta < 0) return;
        nextIndex = 0;
      } else {
        nextIndex = Math.max(0, Math.min(this.chapters.length - 1, this.activeIndex + delta));
      }
      const target = this.chapters[nextIndex];
      if (target) this.goToChapter(target.id, true);
    },
  });

  Alpine.data('progressRail', () => ({
    go(id) {
      this.$store.app.goToChapter(id, false);
    },
  }));

  Alpine.data('prediction', (config = {}) => ({
    config,
    id: config.id || '',
    init() {
      this.$store.app.ensurePrediction(this.id, this.options.length);
    },
    get options() { return this.config.options || []; },
    get answer() { return this.config.answer ?? -1; },
    get state() { return this.$store.app.predictionState(this.id); },
    get wrong() { return this.state.picked !== null && !this.state.solved && !this.state.revealed; },
    get feedback() {
      const opt = this.options[this.state.picked];
      return opt ? opt.feedback : '';
    },
    get statusText() {
      const ui = this.$store.app.ui;
      if (this.state.solved) return ui.statusSolved || '';
      if (this.state.revealed) return ui.statusRevealed || '';
      if (this.state.picked !== null) return ui.statusWrong || '';
      return ui.statusReady || '';
    },
    pick(i) {
      this.$store.app.pickPrediction(
        this.id, i, this.answer, this.options.length, this.config.missionId || '',
      );
    },
    reveal() {
      this.$store.app.revealPrediction(this.id, this.answer, this.options.length);
    },
    reset() {
      this.$store.app.resetPrediction(this.id);
    },
    tagFor(i) {
      const ui = this.$store.app.ui;
      if (this.state.revealed && i === this.answer) return ui.answerTag || '';
      if (this.state.picked === i && !this.state.revealed) return ui.predictedTag || '';
      return '';
    },
    optClass(i) {
      if (this.state.revealed && i === this.answer) return 'prediction__opt--correct';
      if (this.state.picked === i && !this.state.revealed) return 'prediction__opt--wrong';
      if (this.state.revealed) return 'prediction__opt--dim';
      return '';
    },
  }));

  /* ----------------------------------------------------------
     typewriter — Ch.0 hero terminal. Types the scene line by line
     once scrolled into view. Click / Enter skips to the end.
     Honors prefers-reduced-motion by rendering instantly.
     ---------------------------------------------------------- */
  Alpine.data('typewriter', (config = {}) => ({
    config,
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

    replay() {
      clearTimeout(this._timer);
      this.rendered = [];
      this.current = '';
      this.lineIdx = 0;
      this.started = false;
      this.done = false;
      this.start();
    },

    destroy() {
      clearTimeout(this._timer);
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
    config,
    segments: config.segments || [],
    shown: false,
    hover: null,
    selected: null,

    get activeIndex() {
      return this.hover !== null ? this.hover : this.selected;
    },

    get note() {
      const i = this.activeIndex;
      if (i === null || !this.segments[i]) return this.config.idleNote || '';
      const s = this.segments[i];
      return `${s.label} - ${s.note}`;
    },

    toggle(i) {
      this.selected = this.selected === i ? null : i;
    },
  }));

  /* ----------------------------------------------------------
     tAccount - view/controller over the one shared $store.app.loan.
     Local state is only the learner's hypothesis and auto timer.
     ---------------------------------------------------------- */
  Alpine.data('tAccount', (config = {}) => ({
    config,
    mode: config.mode || 'create',
    hypothesis: null,
    autoplay: null,

    get view() { return this.$store.app.loanView(this.config); },
    get hypothesisOptions() { return this.config.hypothesis?.options || []; },
    get tested() {
      return this.mode === 'repay' ? this.view.principalDeleted : this.view.phase !== 'idle';
    },
    get hyp() {
      return BankingModel.hypothesisFeedback(this.hypothesisOptions, this.hypothesis, this.tested);
    },
    get caption() {
      return this.config.captions?.[this.view.phase] || '';
    },
    get actionLabel() {
      const c = this.config;
      const p = this.view.phase;
      if (this.mode === 'repay') {
        return {
          idle: c.setupApproveLabel,
          approved: c.repayPrincipalLabel,
          spent: c.repayPrincipalLabel,
          principalRepaid: c.payInterestLabel,
          repaid: c.replayLabel,
        }[p] || c.resetLabel;
      }
      return {
        idle: c.approveLabel,
        approved: c.spendLabel,
        spent: c.carryLabel,
      }[p] || c.resetLabel;
    },

    fmt(n) {
      const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
      return '$' + v.toLocaleString('en-US');
    },
    fmtSigned(n) { return BankingModel.formatSignedCurrency(n); },
    entryAria(label) {
      return [label, this.fmtSigned(this.view.principal), this.view.principalDeleted ? this.config.moneyDeletedTag : '']
        .filter(Boolean).join(', ');
    },
    pickHypothesis(i) { this.hypothesis = i; },

    act(action) {
      this.pause();
      this.$store.app.loanAction(action);
    },

    primary() {
      const p = this.view.phase;
      if (this.mode === 'create') {
        if (p === 'idle') this.act('approve');
        else if (p === 'approved') this.act('spend');
        else if (p === 'spent') this.goTo('the-delete-key', '.tacct');
        return;
      }
      if (p === 'idle') this.act('approve');
      else if (p === 'approved' || p === 'spent') this.act('repay-principal');
      else if (p === 'principalRepaid') this.act('pay-interest');
      else if (p === 'repaid') { this.act('reset'); this.act('approve'); }
    },

    goTo(id, selector = '.tacct') {
      this.pause();
      this.$store.app.goToChapter(id, false);
      const section = document.getElementById(id);
      if (!section) return;
      const scope = section.querySelector(selector) || section;
      const target = scope.querySelector('[data-tacct-primary]:not(:disabled)') || scope.querySelector('button:not(:disabled)');
      target?.focus({ preventScroll: true });
    },

    toggleAuto() {
      if (this.autoplay) { this.pause(); return; }
      if (this.mode !== 'create' || (this.view.phase !== 'idle' && this.view.phase !== 'approved')) return;
      const advance = () => {
        if (this.view.phase === 'idle') this.$store.app.loanAction('approve');
        else if (this.view.phase === 'approved') this.$store.app.loanAction('spend');
        if (this.view.phase !== 'idle' && this.view.phase !== 'approved') this.pause();
      };
      if (this.$store.app.reducedMotion()) {
        advance();
        advance();
        return;
      }
      advance();
      if (this.view.phase === 'idle' || this.view.phase === 'approved') {
        this.autoplay = setInterval(advance, 2400);
      }
    },

    pause() {
      if (this.autoplay) clearInterval(this.autoplay);
      this.autoplay = null;
    },
    onGlobalReset() {
      this.pause();
      this.hypothesis = null;
    },
    destroy() { this.pause(); },
  }));

  Alpine.data('comic', (config = {}) => ({
    config,
    active: 0,
    get panels() { return this.config.panels || []; },
    get panelLabels() {
      return this.config.panelLabels || this.panels.map((_, i) => String(i + 1));
    },
    get currentPanel() { return this.panels[this.active] || ''; },
    get isFirst() { return this.active <= 0; },
    get isLast() { return this.active >= this.panels.length - 1; },
    get stepLabel() {
      const cur = String(this.active + 1).padStart(2, '0');
      const total = String(this.panels.length).padStart(2, '0');
      return `${cur} / ${total}`;
    },
    get progressPct() {
      return this.panels.length ? ((this.active + 1) / this.panels.length) * 100 : 0;
    },
    select(i) {
      if (Number.isInteger(i) && i >= 0 && i < this.panels.length) this.active = i;
    },
    next() { if (!this.isLast) this.active += 1; },
    prev() { if (!this.isFirst) this.active -= 1; },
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
      toggleOverlay() {
        this.overlay = !this.overlay;
        if (this.overlay) this.$store.app.completeMission('money-flows');
      },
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
      if (this.route !== null) this.$store.app.completeMission('the-fix');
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
      if (this.picked[qi] === undefined) {
        this.picked[qi] = oi;
        if (this.complete) this.$store.app.completeMission('the-takeaway');
      }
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
    showBack() {
      this.flipped = true;
      this.$store.app.completeMission('the-myth');
    },
    showFront() {
      this.flipped = false;
    },
    resetCard() {
      this.flipped = false;
    },
  }));

});
