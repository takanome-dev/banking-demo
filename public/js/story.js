/*
 * The Invisible Mint - scrollytelling controller.
 * All copy comes from content/chapters.json (story root). No store coupling with mission mode.
 */
(function () {
  'use strict';

  const MODEL = () => window.BankingModel;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function smoothstep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  // Polar guilloche rosette used on hero seal and closing emblem.
  function polarRosette(baseR, amp, petals, phase, cx, cy) {
    const points = [];
    const steps = petals * 48;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const r = baseR + amp * Math.sin(petals * t + phase);
      points.push((cx + r * Math.cos(t)).toFixed(2) + ',' + (cy + r * Math.sin(t)).toFixed(2));
    }
    return 'M' + points.join('L') + 'Z';
  }

  function radialTicks(count, rInner, rOuter, rLong, cx, cy) {
    const segs = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      const ro = i % 6 === 0 ? rLong : rOuter;
      segs.push(
        'M' + (cx + rInner * Math.cos(a)).toFixed(2) + ' ' + (cy + rInner * Math.sin(a)).toFixed(2) +
        'L' + (cx + ro * Math.cos(a)).toFixed(2) + ' ' + (cy + ro * Math.sin(a)).toFixed(2),
      );
    }
    return segs.join('');
  }

  function gearPath(outerR, innerR, rootR, teeth, cx, cy) {
    const pts = [];
    const total = teeth * 4;
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2;
      const r = i % 4 === 0 || i % 4 === 3 ? rootR : outerR;
      pts.push((cx + r * Math.cos(a)).toFixed(2) + ',' + (cy + r * Math.sin(a)).toFixed(2));
    }
    let d = 'M' + pts.join('L') + 'Z';
    d += 'M' + (cx + innerR) + ' ' + cy +
      'A' + innerR + ' ' + innerR + ' 0 1 0 ' + (cx - innerR) + ' ' + cy +
      'A' + innerR + ' ' + innerR + ' 0 1 0 ' + (cx + innerR) + ' ' + cy + 'Z';
    return d;
  }

  // Smooth midpoint quadratic commands for interior points (excludes first point).
  function smoothSegs(pts) {
    let d = '';
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += 'Q' + pts[i][0].toFixed(1) + ' ' + pts[i][1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
    }
    const last = pts[pts.length - 1];
    return d + 'L' + last[0].toFixed(1) + ' ' + last[1].toFixed(1);
  }

  // Closed smooth ribbon between two y(x) curves sampled across x.
  function ribbonPath(samples, topFn, botFn) {
    const top = samples.map((x) => [x, topFn(x)]);
    const botRev = samples.slice().reverse().map((x) => [x, botFn(x)]);
    return 'M' + top[0][0].toFixed(1) + ' ' + top[0][1].toFixed(1) +
      smoothSegs(top) + 'L' + botRev[0][0].toFixed(1) + ' ' + botRev[0][1].toFixed(1) +
      smoothSegs(botRev) + 'Z';
  }

  function centerLinePath(samples, yFn) {
    const pts = samples.map((x) => [x, yFn(x)]);
    let d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += 'Q' + pts[i][0].toFixed(1) + ' ' + pts[i][1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
    }
    const last = pts[pts.length - 1];
    return d + 'L' + last[0].toFixed(1) + ' ' + last[1].toFixed(1);
  }

  document.addEventListener('alpine:init', () => {
    Alpine.data('storyPage', () => ({
      config: null,
      plates: [],
      ready: false,
      loadFailed: false,
      reducedMotion: false,

      soundOn: false,
      notesPlayed: 0,
      soundErr: null,

      readProgress: 0,
      activePlateId: '',
      clock: 0,
      scrollStep: {},
      sceneProg: {},
      lastScrollIdx: {},
      overrides: {},
      coachT: 0.12,
      keyAngleCur: 0,
      strikeScaleCur: 0,
      stampScaleCur: 1.35,

      ciPaid: false,
      riverYearManual: null,
      riverOverlayManual: null,
      destShareManual: null,

      scrollQueued: false,
      lastFrameTs: 0,
      lastScrolledAt: 0,

      init() {
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mq.addEventListener) mq.addEventListener('change', (e) => { this.reducedMotion = e.matches; });

        window.addEventListener('scroll', () => this.queueScroll(), { passive: true });
        window.addEventListener('resize', () => this.queueScroll(), { passive: true });
        document.addEventListener('visibilitychange', () => { this.lastFrameTs = 0; });

        fetch('/api/chapters')
          .then((r) => {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then((data) => {
            this.config = data.story;
            if (!this.config || !Array.isArray(this.config.plates)) throw new Error('Missing story config');
            this.plates = this.config.plates;
            for (const p of this.plates) {
              this.scrollStep[p.id] = 0;
              this.sceneProg[p.id] = 0;
              this.lastScrollIdx[p.id] = 0;
            }
            document.title = this.config.ui.bookTitle;
            this.syncSound();
            this.ready = true;
            this.$nextTick(() => {
              this.measureScroll(false);
              this.lastFrameTs = 0;
              requestAnimationFrame((ts) => this.loop(ts));
            });
          })
          .catch(() => { this.loadFailed = true; });

        // Keep sound UI state in sync with async AudioContext state transitions.
        setInterval(() => this.syncSound(), 700);
      },

      loop(ts) {
        if (!this.lastFrameTs) this.lastFrameTs = ts;
        const dt = Math.min(0.06, Math.max(0, (ts - this.lastFrameTs) / 1000));
        this.lastFrameTs = ts;
        if (!this.reducedMotion && !document.hidden) {
          this.clock += dt;
        }
        const target = this.coachTarget();
        const diff = target - this.coachT;
        if (Math.abs(diff) > 0.0008) {
          this.coachT = this.reducedMotion ? target : this.coachT + diff * Math.min(1, dt * 6.5);
        }
        const kTarget = this.eraseView.principalDeleted ? 108 : 0;
        const sTarget = this.eraseView.principalDeleted ? 1 : 0;
        const stTarget = this.eraseView.principalDeleted ? 1 : 1.35;
        const k = this.reducedMotion ? 1 : Math.min(1, dt * 5.5);
        this.keyAngleCur += (kTarget - this.keyAngleCur) * k;
        this.strikeScaleCur += (sTarget - this.strikeScaleCur) * k;
        this.stampScaleCur += (stTarget - this.stampScaleCur) * Math.min(1, dt * 8);
        if (this.scrollQueued) {
          this.scrollQueued = false;
          this.measureScroll(true);
        }
        requestAnimationFrame((next) => this.loop(next));
      },

      queueScroll() {
        this.scrollQueued = true;
        // Also run immediately via rAF without waiting for next animation frame slot conflicts.
        if (!this._scrollRaf) {
          this._scrollRaf = requestAnimationFrame(() => {
            this._scrollRaf = null;
            this.measureScroll(true);
          });
        }
      },

      measureScroll(allowSound) {
        const vh = window.innerHeight || 800;
        const sy = window.scrollY || window.pageYOffset || 0;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
        this.readProgress = clamp(sy / maxScroll, 0, 1);

        const focusDesktop = sy + vh * 0.42;
        let currentId = '';
        for (let pi = 0; pi < this.plates.length; pi++) {
          const p = this.plates[pi];
          const sec = document.getElementById(p.id);
          if (!sec) continue;
          const secRect = sec.getBoundingClientRect();
          const focusY = focusDesktop;
          if (secRect.top + sy <= focusY + 40) currentId = p.id;
          if (secRect.bottom + sy < focusY - vh * 0.5) continue;

          const els = sec.querySelectorAll('.story-step');
          if (!els.length) continue;
          let idx = 0;
          let local = 0;

          const stageWrap = sec.querySelector('.plate-stage-wrap');
          const frameEl = sec.querySelector('.plate-frame');
          const mobileSticky = window.innerWidth <= 960 && frameEl && getComputedStyle(frameEl).position === 'sticky';

          if (mobileSticky) {
            const tops = Array.from(els, (el) => el.getBoundingClientRect().top);
            const stride = els.length > 1 ? Math.max(80, tops[1] - tops[0]) : 205;
            const frameBottom = frameEl.getBoundingClientRect().bottom;
            // Choose switch line so active card top stays in [frameBottom + 14, switchY],
            // keeping active text strictly below the pinned illustration for the whole step.
            let switchY = frameBottom + 14 + stride;
            const maxSwitch = vh - 135;
            if (switchY > maxSwitch && maxSwitch > frameBottom + 14 + Math.min(stride, 120)) {
              switchY = maxSwitch;
            }
            for (let j = 0; j < tops.length; j++) {
              if (tops[j] <= switchY) idx = j;
            }
            idx = clamp(idx, 0, els.length - 1);
            local = clamp((switchY - tops[idx]) / stride, 0, 1);
          } else {
            for (let j = 0; j < els.length; j++) {
              if (els[j].getBoundingClientRect().top + sy <= focusY) idx = j;
            }
            idx = clamp(idx, 0, els.length - 1);
            const r = els[idx].getBoundingClientRect();
            local = clamp((focusY - (r.top + sy)) / Math.max(1, r.height), 0, 1);
          }

          this.sceneProg[p.id] = clamp((idx + local) / els.length, 0, 1);

          if (this.lastScrollIdx[p.id] !== idx) {
            this.lastScrollIdx[p.id] = idx;
            this.clearOverridesForKind(p.kind);
            this.scrollStep = { ...this.scrollStep, [p.id]: idx };
            if (allowSound && this.soundOn) {
              window.StorySound.chime(pi, idx);
              this.syncSound();
            }
          }
        }
        const epEl = document.getElementById('epilogue');
        if (epEl && epEl.getBoundingClientRect().top + sy <= focusDesktop) currentId = '__epilogue';
        this.activePlateId = currentId;
      },

      idForKind(kind) {
        const p = this.plates.find((pl) => pl.kind === kind);
        return p ? p.id : '';
      },

      stepOf(kind) {
        const ov = this.overrides[kind];
        if (typeof ov === 'number') return ov;
        return this.scrollStep[this.idForKind(kind)] || 0;
      },

      plateForKind(kind) {
        return this.plates.find((pl) => pl.kind === kind) || { numeral: '', steps: [] };
      },

      stepClass(kind, i) {
        const cur = this.stepOf(kind);
        if (i === cur) return 'is-active';
        if (i < cur) return 'is-past';
        return '';
      },

      stepCounter(kind) {
        const p = this.plateForKind(kind);
        return MODEL().formatTemplate(this.ui.stepCounterTemplate, {
          numeral: p.numeral || '',
          step: this.stepOf(kind) + 1,
          total: (p.steps || []).length,
        });
      },

      captionOf(kind) {
        const p = this.plateForKind(kind);
        const s = (p.steps || [])[this.stepOf(kind)];
        return s ? s.caption : '';
      },

      setStepOverride(kind, idx) {
        this.overrides = { ...this.overrides, [kind]: idx };
      },

      clearOverridesForKind(kind) {
        if (Object.prototype.hasOwnProperty.call(this.overrides, kind)) {
          const next = { ...this.overrides };
          delete next[kind];
          this.overrides = next;
        }
        if (kind === 'river') {
          this.riverYearManual = null;
          this.riverOverlayManual = null;
        }
        if (kind === 'destinations') {
          this.destShareManual = null;
        }
      },

      syncSound() {
        const S = window.StorySound;
        if (!S) return;
        this.soundOn = !!S.enabled;
        this.notesPlayed = S.notesPlayed || 0;
        this.soundErr = S.lastError || null;
      },

      get ui() { return (this.config && this.config.ui) || {}; },
      get soundLabel() { return this.soundOn ? this.ui.soundOnLabel : this.ui.soundOffLabel; },
      get activePlate() { return this.plates.find((p) => p.id === this.activePlateId) || null; },
      get activePlateLabel() {
        if (this.activePlateId === '__epilogue') return this.ep.eyebrow || '';
        if (!this.activePlate) return this.ui.prologueLabel || '';
        return (this.ui.platePrefix || 'Plate') + ' ' + this.activePlate.numeral;
      },

      pCash() { return this.plates[0] || { id: 'cash-and-ink', steps: [] }; },
      pBirth() { return this.plates[1] || { id: 'birth-of-money', steps: [] }; },
      pJourney() { return this.plates[2] || { id: 'behind-the-curtain', steps: [] }; },
      pErase() { return this.plates[3] || { id: 'the-delete-key', steps: [] }; },
      pRiver() { return this.plates[4] || { id: 'the-river-of-credit', steps: [] }; },
      pDest() { return this.plates[5] || { id: 'two-destinations', steps: [] }; },
      pTime() { return this.plates[6] || { id: 'stored-time', steps: [] }; },
      get cCash() { return this.config.cashInk; },
      get cBirth() { return this.config.birth; },
      get cJourney() { return this.config.journey; },
      get cErase() { return this.config.erasure; },
      get cRiver() { return this.config.river; },
      get cDest() { return this.config.destinations; },
      get cTime() { return this.config.time; },
      get ep() { return this.config.epilogue; },

      async toggleSound() {
        if (!window.StorySound) return;
        await window.StorySound.toggle();
        this.syncSound();
      },

      async enterStory(withSound) {
        if (withSound && window.StorySound) {
          // Must run synchronously in click handler so AudioContext gets user activation.
          const p = window.StorySound.start();
          this.syncSound();
          await p;
          this.syncSound();
        }
        this.jumpTo(this.plates[0] ? this.plates[0].id : 'epilogue');
      },

      jumpTo(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.scrollIntoView({ behavior: this.reducedMotion ? 'auto' : 'smooth', block: 'start' });
      },

      // ---------- Shared formatting ----------
      fmtMoney(n) { return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); },
      fmtSigned(n) { return MODEL().formatSignedCurrency(n); },

      // ---------- Hero seal ----------
      heroOuterRosette: polarRosette(158, 22, 13, 0, 240, 240),
      heroMidRosette: polarRosette(128, 16, 21, 0.6, 240, 240),
      heroInnerRosette: polarRosette(88, 9, 34, 0.2, 240, 240),
      heroTicks: radialTicks(72, 188, 196, 208, 240, 240),
      get heroOuterRot() { return this.reducedMotion ? 0 : this.clock * 2.4; },
      get heroInnerRot() { return this.reducedMotion ? 0 : -this.clock * 3.2; },

      // ---------- Plate I: cash and ink ----------
      get ciStep() { return this.stepOf('cashInk'); },
      get ciCashOpacity() { return this.ciStep === 0 ? 1 : 0.55; },
      get ciBankOpacity() { return this.ciStep === 0 ? 0.72 : 1; },
      get ciSealScale() { return this.ciStep >= 1 ? 1 : 0.82; },
      get ciSealOpacity() { return this.ciStep >= 1 ? 1 : 0.35; },
      toggleCiPayment() {
        this.ciPaid = !this.ciPaid;
        if (window.StorySound) window.StorySound.tick(this.ciPaid ? 1.2 : 0.9);
      },
      ciBalance(i) {
        const a = this.cCash.accounts[i];
        let bal = a.start;
        if (this.ciPaid && i === 0) bal -= this.cCash.paymentAmount;
        if (this.ciPaid && i === 1) bal += this.cCash.paymentAmount;
        return bal;
      },
      ciBalanceText(i) { return this.fmtMoney(this.ciBalance(i)); },
      ciDeltaText(i) {
        if (!this.ciPaid) return this.fmtSigned(0);
        if (i === 0) return this.fmtSigned(-this.cCash.paymentAmount);
        if (i === 1) return this.fmtSigned(this.cCash.paymentAmount);
        return this.fmtSigned(0);
      },
      ciRowFill(i) {
        if (this.ciPaid && (i === 0 || i === 1)) return 'rgba(33, 102, 94, 0.12)';
        return 'rgba(255, 255, 255, 0.55)';
      },
      get ciTotalText() { return this.fmtMoney(this.ciBalance(0) + this.ciBalance(1) + this.ciBalance(2)); },
      get ciNoteText() {
        if (!this.ciPaid) return this.cCash.paymentHintLabel;
        return MODEL().formatTemplate(this.cCash.paymentNoteTemplate, {
          youDelta: this.fmtSigned(-this.cCash.paymentAmount),
          bakerDelta: this.fmtSigned(this.cCash.paymentAmount),
          total: this.ciTotalText,
        });
      },
      get ciPayButtonLabel() { return this.ciPaid ? this.cCash.undoPaymentLabel : this.cCash.paymentButtonLabel; },

      // ---------- Plate II: birth of money ----------
      get birthStep() { return this.stepOf('birth'); },
      get birthPhase() { return ['idle', 'approved', 'spent'][this.birthStep] || 'idle'; },
      get birthView() {
        return MODEL().loanView({ phase: this.birthPhase }, {
          principal: this.cBirth.principal, interest: this.cBirth.interest, years: 1,
        });
      },
      setBirthStep(i) {
        this.setStepOverride('birth', i);
        if (window.StorySound) window.StorySound.tick(1 + i * 0.25);
      },
      get birthNote() {
        const c = this.cBirth;
        return this.birthStep === 0 ? c.noteIdle : this.birthStep === 1 ? c.noteApproved : c.noteSpent;
      },
      get birthEntryOpacity() { return this.birthView.showEntries ? 1 : 0.28; },
      get birthEntryOffset() { return this.birthView.showEntries ? 0 : 8; },
      get birthMeterWidth() { return (this.birthView.depositMoneyCreated / this.cBirth.principal) * 480; },
      get quillX() { return this.birthStep === 0 ? 160 : 515; },
      get quillOpacity() { return this.birthStep === 2 ? 0 : 0.95; },

      // ---------- Plate III: journey and settlement ----------
      roadPathD: 'M 126 348 C 270 404 490 334 634 348',
      coachTarget() {
        const st = this.stepOf('journey');
        if (st === 0) return 0.08;
        if (st === 2) return 0.86;
        const local = this.sceneProg[this.pJourney().id] || 0.5;
        return clamp(0.3 + local * 1.2, 0.3, 0.76);
      },
      bezier(t) {
        const p0 = [126, 348], p1 = [270, 404], p2 = [490, 334], p3 = [634, 348];
        const u = 1 - t;
        const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
        const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
        return { x, y };
      },
      get coachPoint() { return this.bezier(clamp(this.coachT, 0, 1)); },
      get coachTransform() {
        const p = this.coachPoint;
        return 'translate(' + p.x.toFixed(1) + ' ' + (p.y - 18).toFixed(1) + ')';
      },
      advanceJourney() {
        const next = (this.stepOf('journey') + 1) % 3;
        this.setStepOverride('journey', next);
        if (window.StorySound) window.StorySound.chime(2, next);
      },
      get journeyStep() { return this.stepOf('journey'); },
      get jBankADep() { return this.journeyStep === 0 ? this.cJourney.principal : 0; },
      get jBankBDep() { return this.journeyStep === 0 ? 0 : this.cJourney.principal; },
      get jTotalCreated() { return this.cJourney.principal; },
      get jSystemRingOpacity() { return this.journeyStep === 2 ? 0.95 : 0.12; },
      get windmillAngle() { return (this.reducedMotion ? 15 : this.clock * 24) + (this.sceneProg[this.pJourney().id] || 0) * 160; },
      get smokeOffset() { return this.reducedMotion ? 0 : -this.clock * 12; },
      get journeyBtnLabel() { return this.journeyStep === 0 ? this.cJourney.sendLabel : this.cJourney.recallLabel; },

      // ---------- Plate IV: the erasure ----------
      get eraseStep() { return this.stepOf('erasure'); },
      get erasePhase() { return ['spent', 'principalRepaid', 'repaid'][this.eraseStep] || 'spent'; },
      get eraseView() {
        return MODEL().loanView({ phase: this.erasePhase }, {
          principal: this.cErase.principal, interest: this.cErase.interest, years: 5,
        });
      },
      get eraseStampOpacity() { return this.eraseView.principalDeleted ? 1 : 0; },
      get eraseMeterWidth() { return (this.eraseView.depositMoneyCreated / this.cErase.principal) * 480; },
      get eraseInterestOpacity() { return this.eraseView.interestIncome > 0 ? 1 : 0.22; },
      get erasePrimaryLabel() {
        const c = this.cErase;
        return this.eraseStep === 0 ? c.keyButtonLabel : this.eraseStep === 1 ? c.interestButtonLabel : c.replayButtonLabel;
      },
      get eraseNote() {
        const c = this.cErase;
        return this.eraseStep === 0 ? c.noteIdle : this.eraseStep === 1 ? c.noteDeleted : c.noteInterest;
      },
      eraseAdvance() {
        const next = (this.eraseStep + 1) % 3;
        this.setStepOverride('erasure', next);
        if (window.StorySound) window.StorySound.chime(3, next + 1);
      },
      setEraseStep(i) { this.setStepOverride('erasure', i); },

      // ---------- Plate V: river of credit ----------
      riverSamples: [60, 110, 160, 210, 260, 310, 360, 410, 460, 510, 560, 610, 660, 700],
      get riverYear() {
        if (typeof this.riverYearManual === 'number') return this.riverYearManual;
        return [1997, 2004, 2011][this.stepOf('river')] || 1997;
      },
      setRiverYear(v) {
        const n = Math.round(Number(v));
        if (!Number.isFinite(n)) return;
        this.riverYearManual = clamp(n, this.cRiver.series.from, this.cRiver.series.to);
      },
      setRiverPreset(y) {
        this.setRiverYear(y);
        if (window.StorySound) window.StorySound.tick(1.1);
      },
      get riverOverlayVisible() {
        return typeof this.riverOverlayManual === 'boolean' ? this.riverOverlayManual : this.stepOf('river') >= 2;
      },
      toggleRiverOverlay() { this.riverOverlayManual = !this.riverOverlayVisible; },
      get riverValues() {
        const s = this.cRiver.series;
        const i = clamp(this.riverYear - s.from, 0, s.mortgage.length - 1);
        const lo = Math.floor(i), hi = Math.min(s.mortgage.length - 1, lo + 1), f = i - lo;
        const lerp = (arr) => arr[lo] * (1 - f) + arr[hi] * f;
        return { m: lerp(s.mortgage), b: lerp(s.business), p: lerp(s.prices) };
      },
      mCenterY(x) {
        const t = smoothstep((x - 64) / 150);
        return 251 - 101 * t + 10 * Math.sin(t * Math.PI);
      },
      bCenterY(x) {
        const t = smoothstep((x - 64) / 150);
        return 251 + 101 * t - 10 * Math.sin(t * Math.PI);
      },
      mHalfW(x) {
        const t = smoothstep((x - 64) / 380);
        return 15 + (this.riverValues.m / 280) * 39 * t;
      },
      bHalfW(x) {
        const t = smoothstep((x - 64) / 380);
        return 15 + (this.riverValues.b / 280) * 39 * t;
      },
      get mRibbonD() {
        const s = this.riverSamples;
        return ribbonPath(s, (x) => this.mCenterY(x) - this.mHalfW(x), (x) => this.mCenterY(x) + this.mHalfW(x));
      },
      get bRibbonD() {
        const s = this.riverSamples;
        return ribbonPath(s, (x) => this.bCenterY(x) - this.bHalfW(x), (x) => this.bCenterY(x) + this.bHalfW(x));
      },
      get mCenterD() { return centerLinePath(this.riverSamples, (x) => this.mCenterY(x)); },
      get bCenterD() { return centerLinePath(this.riverSamples, (x) => this.bCenterY(x)); },
      get mOffset2() { return this.mOffset + 26; },
      get mOffset() { return this.reducedMotion ? 0 : -(this.clock * 36) % 52; },
      get bOffset() { return this.reducedMotion ? 0 : -(this.clock * 26) % 52; },
      get bOffset2() { return this.bOffset + 26; },
      get riverCursorX() {
        const t = (this.riverYear - this.cRiver.series.from) / (this.cRiver.series.to - this.cRiver.series.from);
        return 120 + t * 520;
      },
      get pricePathD() {
        const v = this.riverValues.p;
        const endY = 96 - (v - 100) * 0.42;
        return 'M110 96 C 270 94 430 ' + endY.toFixed(1) + ' 650 ' + endY.toFixed(1);
      },
      get priceDotY() { return 96 - (this.riverValues.p - 100) * 0.42; },
      riverYearTicks: (() => {
        const segs = [];
        for (let i = 0; i <= 14; i++) {
          const x = 120 + (i / 14) * 520;
          const y0 = i % 7 === 0 ? 452 : 460;
          segs.push('M' + x.toFixed(1) + ' ' + y0 + 'L' + x.toFixed(1) + ' 480');
        }
        return segs.join('');
      })(),

      // ---------- Plate VI: destinations ----------
      get destShare() {
        if (typeof this.destShareManual === 'number') return this.destShareManual;
        const v = [0, 50, 100][this.stepOf('destinations')];
        return typeof v === 'number' ? v : 50;
      },
      setDestShare(v) {
        const n = Math.round(Number(v));
        if (!Number.isFinite(n)) return;
        this.destShareManual = clamp(n, 0, 100);
      },
      setDestPreset(v) {
        this.setDestShare(v);
        if (window.StorySound) window.StorySound.tick(1.15);
      },
      get destView() {
        return MODEL().allocationView(this.destShare, this.cDest.amount, this.cDest.jobsPerMillion);
      },
      get destTiltDeg() { return (this.destShare - 50) * 0.34; },
      get leftPanX() { return 380 - 208 * Math.cos((this.destTiltDeg * Math.PI) / 180); },
      get leftPanY() { return 180 - 208 * Math.sin((this.destTiltDeg * Math.PI) / 180); },
      get rightPanX() { return 380 + 208 * Math.cos((this.destTiltDeg * Math.PI) / 180); },
      get rightPanY() { return 180 + 208 * Math.sin((this.destTiltDeg * Math.PI) / 180); },
      get leftPanTransform() { return 'translate(' + this.leftPanX.toFixed(1) + ' ' + this.leftPanY.toFixed(1) + ')'; },
      get rightPanTransform() { return 'translate(' + this.rightPanX.toFixed(1) + ' ' + this.rightPanY.toFixed(1) + ')'; },
      get beamTransform() { return 'rotate(' + this.destTiltDeg.toFixed(2) + ' 380 180)'; },
      get houseGlowOpacity() { return (this.destView.houseShare / 100) * 0.9; },
      get businessGlowOpacity() { return (this.destView.businessShare / 100) * 0.9; },
      get destPressureText() { return this.cDest.pressureLabels[this.destView.pressureKey] || ''; },
      get destJobsText() { return String(this.destView.illustrativeJobs); },

      // ---------- Plate VII: time ----------
      get timeStep() { return this.stepOf('time'); },
      get outerGearRot() {
        const prog = this.sceneProg[this.pTime().id] || 0;
        return (this.reducedMotion ? 0 : this.clock * 2.5) + prog * 120;
      },
      get innerGearRot() {
        const prog = this.sceneProg[this.pTime().id] || 0;
        return (this.reducedMotion ? 0 : -this.clock * 3.5) - prog * 160;
      },
      get sandTopScale() { return [1, 0.58, 0.16][this.timeStep] || 0.16; },
      get sandBotScale() { return [0.12, 0.55, 0.96][this.timeStep] || 0.12; },
      get sandStreamOpacity() { return this.timeStep === 2 ? 0.15 : 0.85; },
      get coinRingOpacity() { return this.timeStep >= 1 ? 1 : 0.2; },
      get timeTriadOpacity() { return this.timeStep >= 2 ? 1 : 0; },
      outerGearD: gearPath(206, 176, 194, 36, 380, 268),
      innerGearD: gearPath(116, 92, 108, 24, 380, 268),
      romanAngles: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330],
      romanX(deg, r) { return 380 + r * Math.sin((deg * Math.PI) / 180); },
      romanY(deg, r) { return 268 - r * Math.cos((deg * Math.PI) / 180); },
      get sandBotD() {
        const s = [0.12, 0.55, 0.96][this.timeStep] || 0.12;
        const half = 42 * s;
        const peakY = 346 - 66 * s;
        return 'M' + (380 - half).toFixed(1) + ' 346L380 ' + peakY.toFixed(1) + 'L' + (380 + half).toFixed(1) + ' 346Z';
      },
      coinAngle(i) { return ((i + 0.5) / 8) * Math.PI * 2; },
      coinX(i) { return 380 + 134 * Math.cos(this.coinAngle(i)); },
      coinY(i) { return 268 + 134 * Math.sin(this.coinAngle(i)); },
    }));
  });
})();
