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
     lendingChart - Ch.5 time exploration over years 1997..2011.
     Series data and copy templates come from block.config.
     ---------------------------------------------------------- */
  Alpine.data('lendingChart', (config = {}) => ({
    config,
    from: Number.isFinite(config.from) ? config.from : 1997,
    to: Number.isFinite(config.to) ? config.to : 2011,
    year: Number.isFinite(config.from) ? config.from : 1997,
    overlay: false,
    drawn: false,
    playing: false,
    _timer: null,
    compact: false,
    _ro: null,
    _winResize: null,
    ymax: 300,

    get n() { return this.to - this.from + 1; },
    get idx() { return Math.max(0, Math.min(this.n - 1, Number(this.year) - this.from)); },
    get viewW() { return this.compact ? 340 : 720; },
    get viewH() { return this.compact ? 230 : 330; },
    get leftPad() { return this.compact ? 34 : 44; },
    get rightPad() { return this.compact ? 16 : 24; },
    get topPad() { return 18; },
    get bottomPad() { return this.compact ? 32 : 34; },
    get midIndex() { return Math.floor((this.n - 1) / 2); },
    get mid() { return this.from + this.midIndex; },
    get yearPresets() { return [this.from, Math.round((this.from + this.to) / 2), this.to]; },
    get series() {
      return [
        { id: 'mortgage', data: this.arr('mortgage') },
        { id: 'business', data: this.arr('business') },
      ];
    },
    get prices() { return { data: this.arr('prices') }; },
    get currentValues() {
      return {
        mortgage: this.val('mortgage', this.idx),
        business: this.val('business', this.idx),
        prices: this.val('prices', this.idx),
      };
    },
    get templateValues() {
      const m0 = this.val('mortgage', 0);
      const b0 = this.val('business', 0);
      const p0 = this.val('prices', 0);
      return {
        year: this.year,
        baseYear: this.from,
        mortgage: this.currentValues.mortgage,
        business: this.currentValues.business,
        prices: this.currentValues.prices,
        mortgageDelta: this.signed(this.currentValues.mortgage - m0),
        businessDelta: this.signed(this.currentValues.business - b0),
        priceDelta: this.signed(this.currentValues.prices - p0),
      };
    },
    get caption() {
      if (this.year === this.from && !this.playing) return this.config.promptCaption || '';
      const tpl = this.overlay ? this.config.pricesCaptionTemplate : this.config.captionTemplate;
      return BankingModel.formatTemplate(tpl, this.templateValues);
    },
    get ariaSummary() {
      const base = BankingModel.formatTemplate(this.config.ariaTemplate, this.templateValues);
      return this.overlay
        ? base + BankingModel.formatTemplate(this.config.ariaPricesSuffix, this.templateValues)
        : base;
    },
    get deltaLabel() {
      return BankingModel.formatTemplate(this.config.deltaLabelTemplate, { baseYear: this.from });
    },
    get mortgagePath() { return this.linePath(this.series[0].data.slice(0, this.idx + 1)); },
    get businessPath() { return this.linePath(this.series[1].data.slice(0, this.idx + 1)); },
    get pricesPath() { return this.linePath(this.prices.data.slice(0, this.idx + 1)); },

    arr(key) {
      const a = this.config.data?.[key];
      return Array.isArray(a) ? a : [];
    },
    val(key, i) {
      const a = this.arr(key);
      return typeof a[i] === 'number' ? a[i] : 0;
    },
    signed(n) { return n > 0 ? `+${n}` : String(n); },
    kpiVal(key) { return String(this.currentValues[key]); },
    kpiDelta(key) { return this.signed(this.currentValues[key] - this.val(key, 0)); },

    init() {
      this.updateGeometry();
      this.$nextTick(() => {
        this.updateGeometry();
        this.drawn = true;
      });
      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => this.updateGeometry());
        this._ro.observe(this.$el);
      } else {
        this._winResize = () => this.updateGeometry();
        window.addEventListener('resize', this._winResize);
      }
    },
    updateGeometry() {
      const w = this.$el?.clientWidth || window.innerWidth;
      const nextCompact = w < 560;
      const changed = nextCompact !== this.compact;
      this.compact = nextCompact;
      const apply = () => {
        this.$refs.svg?.setAttribute('viewBox', `0 0 ${this.viewW} ${this.viewH}`);
      };
      if (changed) this.$nextTick(apply);
      else apply();
    },
    destroy() {
      this.pause();
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
      if (this._winResize) { window.removeEventListener('resize', this._winResize); this._winResize = null; }
    },

    x(i) {
      const span = Math.max(1, this.n - 1);
      return this.leftPad + (i * (this.viewW - this.leftPad - this.rightPad)) / span;
    },
    y(v) {
      const spanY = this.viewH - this.topPad - this.bottomPad;
      return this.topPad + (1 - v / this.ymax) * spanY;
    },
    linePath(data) {
      const pts = (data || []).map((v, i) => [this.x(i), this.y(v)]);
      if (!pts.length) return '';
      const r = (v) => Math.round(v * 10) / 10;
      let d = `M${r(pts[0][0])},${r(pts[0][1])}`;
      if (pts.length === 1) return d;
      for (let i = 1; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        d += ` Q${r(x0)},${r(y0)} ${r((x0 + x1) / 2)},${r((y0 + y1) / 2)}`;
      }
      const [lx, ly] = pts[pts.length - 1];
      return `${d} L${r(lx)},${r(ly)}`;
    },

    setYear(value) {
      const num = Number(value);
      if (!Number.isFinite(num)) return;
      this.year = Math.max(this.from, Math.min(this.to, Math.round(num)));
      if (this.year === this.to) {
        this.pause();
        this.$store.app.completeMission('money-flows');
      }
    },
    play() {
      if (this.playing) { this.pause(); return; }
      if (this.$store.app.reducedMotion()) {
        this.pause();
        this.setYear(this.to);
        return;
      }
      if (this.year >= this.to) this.year = this.from;
      this.playing = true;
      this._timer = setInterval(() => {
        this.setYear(this.year + 1);
      }, 450);
    },
    pause() {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
      this.playing = false;
    },
    toggleOverlay() { this.overlay = !this.overlay; },
    onGlobalReset() {
      this.pause();
      this.year = this.from;
      this.overlay = false;
    },
  }));

  /* ----------------------------------------------------------
     flowDiagram - Ch.6 credit allocation exploration.
     Local state is businessShare and which scenario routes tested.
     ---------------------------------------------------------- */
  Alpine.data('flowDiagram', (config = {}) => ({
    config,
    amount: Number.isFinite(config.amount) && config.amount > 0 ? config.amount : 1000000,
    initialShare: typeof config.businessShare === 'number' ? config.businessShare : 50,
    businessShare: typeof config.businessShare === 'number' ? config.businessShare : 50,
    tested: {},

    get scenarios() { return this.config.scenarios || []; },
    get presets() { return this.config.presets || []; },
    get jobsPerMillion() {
      return Number.isFinite(this.config.jobsPerMillion) ? this.config.jobsPerMillion : 10;
    },
    get pressureLabels() { return this.config.pressureLabels || {}; },
    get alloc() {
      return BankingModel.allocationView(this.businessShare, this.amount, this.jobsPerMillion);
    },
    get statusText() {
      const a = this.alloc;
      return BankingModel.formatTemplate(this.config.srStatusTemplate, {
        businessPct: a.businessShare,
        housePct: a.houseShare,
        businessAmount: this.fmt(a.businessAmount),
        houseAmount: this.fmt(a.houseAmount),
        jobs: a.illustrativeJobs,
      });
    },
    get shareOutput() {
      return BankingModel.formatTemplate(this.config.shareOutputTemplate, {
        businessPct: this.alloc.businessShare,
        housePct: this.alloc.houseShare,
      });
    },

    fmt(n) {
      const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
      return '$' + v.toLocaleString('en-US');
    },
    choosePreset(preset) {
      if (!preset) return;
      this.setShare(preset.share);
      if (preset.id && this.scenarios.some((s) => s.id === preset.id)) {
        this.tested = { ...this.tested, [preset.id]: true };
        this.checkComplete();
      }
    },
    isPreset(p) { return !!p && this.businessShare === p.share; },
    setShare(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return;
      this.businessShare = Math.max(0, Math.min(100, Math.round(n)));
      const next = { ...this.tested };
      if (this.businessShare === 0) next['existing-house'] = true;
      if (this.businessShare === 100) next['small-business'] = true;
      this.tested = next;
      this.checkComplete();
    },
    scenarioView(s) {
      const a = this.alloc;
      const isBusiness = s.side === 'business';
      return {
        ...a,
        amount: isBusiness ? a.businessAmount : a.houseAmount,
        indicatorLabel: isBusiness ? (this.config.illustrativeJobsLabel || '') : (this.config.pricePressureLabel || ''),
        indicatorValue: isBusiness ? `~${a.illustrativeJobs}` : (this.pressureLabels[a.pressureKey] || ''),
      };
    },
    checkComplete() {
      if (this.tested['existing-house'] && this.tested['small-business']) {
        this.$store.app.completeMission('the-fix');
      }
    },
    onGlobalReset() {
      this.businessShare = this.initialShare;
      this.tested = {};
    },
  }));

  /* ----------------------------------------------------------
     quizCard - Ch.7 transfer mastery backed by $store.app.quiz.
     Local state is only inline replay open/close overrides.
     ---------------------------------------------------------- */
  Alpine.data('quizCard', (config = {}) => ({
    config,
    questions: config.questions || [],
    title: config.title || '',
    replayOpen: {},

    init() {
      this.$store.app.ensureQuiz(
        this.questions.length,
        this.questions.map((q) => (q.options || []).length),
      );
    },

    qState(qi) { return this.$store.app.quizState(qi); },
    isWrong(qi) {
      const st = this.qState(qi);
      return st.picked !== null && !st.solved && !st.revealed;
    },
    get score() {
      return this.questions.reduce((sum, _, qi) => sum + (this.qState(qi).solved ? 1 : 0), 0);
    },
    get firstTryScore() {
      return this.questions.reduce((sum, _, qi) => {
        const st = this.qState(qi);
        return sum + (st.solved && st.firstTry === true ? 1 : 0);
      }, 0);
    },
    get answered() {
      return this.questions.reduce((sum, _, qi) => {
        const st = this.qState(qi);
        return sum + (st.solved || st.revealed ? 1 : 0);
      }, 0);
    },
    get complete() {
      return this.questions.length > 0 && this.score === this.questions.length;
    },
    get showPartial() {
      return !this.complete && this.questions.length > 0 &&
        this.questions.every((_, qi) => {
          const st = this.qState(qi);
          return st.solved || st.revealed;
        });
    },
    get progressText() {
      return BankingModel.formatTemplate(this.config.progressTemplate, {
        score: this.score,
        total: this.questions.length,
        firstTry: this.firstTryScore,
      });
    },
    get finalScoreText() {
      return BankingModel.formatTemplate(this.config.finalScoreTemplate, {
        score: this.score,
        total: this.questions.length,
        firstTry: this.firstTryScore,
      });
    },
    get partialText() {
      return BankingModel.formatTemplate(this.config.partialTemplate, {
        answered: this.answered,
        score: this.score,
        total: this.questions.length,
      });
    },

    pick(qi, oi) {
      const q = this.questions[qi];
      if (!q) return;
      this.$store.app.pickQuiz(qi, oi, q.answer, (q.options || []).length);
      this.checkComplete();
    },
    reveal(qi) {
      const q = this.questions[qi];
      if (!q) return;
      this.$store.app.revealQuiz(qi, q.answer, (q.options || []).length);
      this.checkComplete();
    },
    resetQuestion(qi) {
      this.$store.app.resetQuiz(qi);
      this.replayOpen = { ...this.replayOpen, [qi]: false };
    },
    toggleReplay(qi) {
      this.replayOpen = { ...this.replayOpen, [qi]: !this.isReplayOpen(qi) };
    },
    isReplayOpen(qi) {
      if (Object.prototype.hasOwnProperty.call(this.replayOpen, qi)) {
        return this.replayOpen[qi] === true;
      }
      return this.isWrong(qi);
    },

    optClass(qi, oi) {
      const st = this.qState(qi);
      const answer = this.questions[qi]?.answer;
      if (st.revealed && oi === answer) return 'quiz__opt--correct';
      if (st.picked === oi && !st.revealed && !st.solved) return 'quiz__opt--wrong';
      if (st.revealed && oi !== answer) return 'quiz__opt--dim';
      return '';
    },
    cardClass(qi) {
      const st = this.qState(qi);
      if (st.solved) return 'quiz__card--correct';
      if (st.picked !== null || st.revealed) return 'quiz__card--review';
      return '';
    },
    tagFor(qi, oi) {
      const st = this.qState(qi);
      const answer = this.questions[qi]?.answer;
      if (st.revealed && oi === answer) return this.config.correctLabel || '';
      if (st.picked === oi && !st.revealed) return this.config.yourAnswerLabel || '';
      return '';
    },
    optionFeedback(qi) {
      const st = this.qState(qi);
      const opt = this.questions[qi]?.options?.[st.picked];
      return opt ? opt.feedback || '' : '';
    },
    caseTag(qi) {
      return BankingModel.formatTemplate(this.config.caseTagTemplate, { n: qi + 1 });
    },
    checkComplete() {
      if (this.complete) {
        this.$store.app.completeMission(this.config.missionId || 'the-takeaway');
      }
    },
    verdict() {
      const n = this.questions.length;
      if (this.score === n) return '- you can operate and transfer the mechanism now.';
      if (this.score === n - 1) return '- one mechanism left. Replay it inline and try again.';
      return '- use the clues and inline ledgers to master each case.';
    },
    onGlobalReset() { this.replayOpen = {}; },
  }));

  /* ----------------------------------------------------------
     mechanismReplay - purely local Ch.7 inline review simulator.
     Never calls store loanAction or mission methods.
     ---------------------------------------------------------- */
  Alpine.data('mechanismReplay', (config = {}) => {
    const freshLoan = () => config.kind === 'repay'
      ? BankingModel.transitionLoan(BankingModel.initialLoanState(), 'approve')
      : BankingModel.initialLoanState();

    return {
      config,
      kind: config.kind || 'create',
      loan: freshLoan(),
      flowShare: 50,

      get view() {
        return BankingModel.loanView(this.loan, {
          principal: 24000, interest: 1200, years: 1, ...this.config,
        });
      },
      get allocation() {
        const total = this.config.amount || 1000000;
        const jobsPerMillion = Number.isFinite(this.config.jobsPerMillion)
          ? this.config.jobsPerMillion
          : 10 * (total / 1000000);
        return BankingModel.allocationView(this.flowShare, total, jobsPerMillion);
      },
      get primaryLabel() {
        const p = this.view.phase;
        if (this.kind === 'repay') {
          if (p === 'approved' || p === 'spent') return this.config.repayLabel;
          if (p === 'principalRepaid') return this.config.interestLabel;
          if (p === 'repaid') return this.config.resetLabel;
          return this.config.approveLabel;
        }
        if (p === 'idle') return this.config.approveLabel;
        if (p === 'approved') return this.config.spendLabel;
        return this.config.resetLabel;
      },

      act(action) {
        this.loan = BankingModel.transitionLoan(this.loan, action);
      },
      primary() {
        const p = this.view.phase;
        if (this.kind === 'repay') {
          if (p === 'approved' || p === 'spent') this.act('repay-principal');
          else if (p === 'principalRepaid') this.act('pay-interest');
          else if (p === 'repaid') this.reset();
          else this.act('approve');
          return;
        }
        if (p === 'idle') this.act('approve');
        else if (p === 'approved') this.act('spend');
        else this.reset();
      },
      setFlowShare(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return;
        this.flowShare = Math.max(0, Math.min(100, Math.round(n)));
      },
      reset() {
        this.loan = freshLoan();
        this.flowShare = 50;
      },
      fmtSigned(n) { return BankingModel.formatSignedCurrency(n); },
      fmt(n) {
        const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
        return '$' + v.toLocaleString('en-US');
      },
    };
  });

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
