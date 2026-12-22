/* Pure mission, loan, prediction, and persistence logic.
   Works as a classic browser script (window.BankingModel) and in Node (module.exports). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BankingModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LOAN_PHASES = Object.freeze(['idle', 'approved', 'spent', 'principalRepaid', 'repaid']);
  const WIDE_BLOCKS = new Set([
    'typewriter', 'ratioBar', 'prediction', 'mythcards', 'taccount',
    'comic', 'chart', 'flow', 'timeline', 'quiz',
  ]);
  const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function safeKey(key) {
    return typeof key === 'string' && !RESERVED.has(key) && /^[a-z0-9-]{1,80}$/.test(key);
  }

  function positive(value, fallback) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
  }

  function initialLoanState() {
    return { phase: 'idle', repayFrom: null };
  }

  function validRepayFrom(value) {
    return value === 'approved' || value === 'spent' ? value : null;
  }

  function transitionLoan(state, action) {
    if (!isRecord(state) || !LOAN_PHASES.includes(state.phase)) return initialLoanState();
    const phase = state.phase;
    switch (action) {
      case 'approve':
        return phase === 'idle' ? { phase: 'approved', repayFrom: null } : state;
      case 'spend':
        return phase === 'approved' ? { phase: 'spent', repayFrom: null } : state;
      case 'repay-principal':
        return phase === 'approved' || phase === 'spent'
          ? { phase: 'principalRepaid', repayFrom: phase }
          : state;
      case 'pay-interest':
        return phase === 'principalRepaid'
          ? { phase: 'repaid', repayFrom: validRepayFrom(state.repayFrom) || 'approved' }
          : state;
      case 'back':
        if (phase === 'approved') return { phase: 'idle', repayFrom: null };
        if (phase === 'spent') return { phase: 'approved', repayFrom: null };
        if (phase === 'principalRepaid') {
          return { phase: validRepayFrom(state.repayFrom) || 'approved', repayFrom: null };
        }
        if (phase === 'repaid') {
          return { phase: 'principalRepaid', repayFrom: validRepayFrom(state.repayFrom) || 'approved' };
        }
        return state;
      case 'reset':
        return initialLoanState();
      default:
        return state;
    }
  }

  function loanView(state, config = {}) {
    const phase = isRecord(state) && LOAN_PHASES.includes(state.phase) ? state.phase : 'idle';
    const principal = positive(config.principal, 10000);
    const interest = positive(config.interest, 2000);
    const years = positive(config.years, 5);
    const active = phase === 'approved' || phase === 'spent';
    const principalDeleted = phase === 'principalRepaid' || phase === 'repaid';
    const livePrincipal = active ? principal : 0;
    return {
      phase,
      showEntries: phase !== 'idle',
      principalDeleted,
      loanOnBooks: livePrincipal,
      assetDelta: livePrincipal,
      liabilityDelta: livePrincipal,
      depositMoneyCreated: livePrincipal,
      interestIncome: phase === 'repaid' ? interest : 0,
      borrowerDeposit: phase === 'approved' ? principal : 0,
      sellerDeposit: phase === 'spent' ? principal : 0,
      principal,
      interest,
      years,
    };
  }

  function initialPredictionState() {
    return { picked: null, attempts: 0, firstTry: null, solved: false, revealed: false };
  }

  function validChoice(state, index, answer, optionCount) {
    return Number.isInteger(optionCount) && optionCount > 0 &&
      Number.isInteger(answer) && answer >= 0 && answer < optionCount &&
      Number.isInteger(index) && index >= 0 && index < optionCount &&
      isRecord(state);
  }

  function pickPrediction(state, index, answer, optionCount) {
    if (!validChoice(state, index, answer, optionCount)) return state;
    if (state.solved || state.revealed) return state;
    const solved = index === answer;
    return {
      picked: index,
      attempts: state.attempts + 1,
      firstTry: state.attempts === 0 ? solved : state.firstTry,
      solved,
      revealed: solved,
    };
  }

  function revealPrediction(state, answer, optionCount) {
    if (!validChoice(state, answer, answer, optionCount)) return state;
    if (state.solved || state.revealed) return state;
    return {
      picked: answer,
      attempts: state.attempts,
      firstTry: state.firstTry,
      solved: false,
      revealed: true,
    };
  }

  function resetPrediction(state) {
    if (!isRecord(state)) return initialPredictionState();
    const seenUnsolvedAnswer = state.revealed === true && state.solved !== true;
    const attempts = typeof state.attempts === 'number' ? state.attempts : 0;
    return {
      picked: null,
      attempts: seenUnsolvedAnswer ? Math.max(1, attempts) : attempts,
      firstTry: seenUnsolvedAnswer ? false : (typeof state.firstTry === 'boolean' ? state.firstTry : null),
      solved: false,
      revealed: false,
    };
  }

  function hypothesisFeedback(options, picked, tested) {
    if (!tested) return { tested: false, matches: null, feedback: '' };
    if (!Array.isArray(options) || !Number.isInteger(picked) || !options[picked]) {
      return { tested: true, matches: false, feedback: '' };
    }
    const opt = options[picked];
    return {
      tested: true,
      matches: opt.matches === true,
      feedback: typeof opt.feedback === 'string' ? opt.feedback : '',
    };
  }

  function allocationView(businessShare, amount, jobsPerMillion) {
    const rawShare = typeof businessShare === 'number' && Number.isFinite(businessShare) ? businessShare : 0;
    const share = Math.max(0, Math.min(100, Math.round(rawShare)));
    const total = typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 ? amount : 0;
    const jobs = typeof jobsPerMillion === 'number' && Number.isFinite(jobsPerMillion) && jobsPerMillion >= 0
      ? jobsPerMillion : 10;
    const houseShare = 100 - share;
    return {
      businessShare: share,
      houseShare,
      businessAmount: Math.round(total * share / 100),
      houseAmount: Math.round(total * houseShare / 100),
      illustrativeJobs: Math.round(jobs * share / 100),
      pressureKey: houseShare >= 67 ? 'high' : houseShare >= 34 ? 'medium' : 'low',
    };
  }

  function formatSignedCurrency(value) {
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
    const abs = Math.abs(n).toLocaleString('en-US');
    if (n > 0) return `+$${abs}`;
    if (n < 0) return `-$${abs}`;
    return '$0';
  }

  function formatTemplate(template, values) {
    if (typeof template !== 'string') return '';
    const data = isRecord(values) ? values : {};
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
      Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined ? String(data[key]) : '');
  }

  function isWideBlock(type) {
    return WIDE_BLOCKS.has(type);
  }

  function emptyProgress() {
    return {
      version: 1,
      completed: {},
      loan: initialLoanState(),
      predictions: {},
      quiz: {},
    };
  }

  function cleanPrediction(value) {
    if (!isRecord(value)) return null;
    const rawAttempts = value.attempts === undefined ? 0 : value.attempts;
    if (typeof rawAttempts !== 'number' || !Number.isFinite(rawAttempts)) return null;
    const picked = value.picked === undefined ? null : value.picked;
    if (picked !== null && (!Number.isInteger(picked) || picked < 0 || picked > 50)) return null;
    if (value.solved !== undefined && typeof value.solved !== 'boolean') return null;
    if (value.revealed !== undefined && typeof value.revealed !== 'boolean') return null;
    const solved = value.solved === true;
    const revealed = solved || value.revealed === true;
    if ((solved || revealed) && picked === null) return null;
    const firstTry = typeof value.firstTry === 'boolean' ? value.firstTry : null;
    return {
      picked,
      attempts: Math.max(0, Math.min(100, Math.floor(rawAttempts))),
      firstTry,
      solved,
      revealed,
    };
  }

  function cleanPredictionMap(raw, keyPattern) {
    const out = {};
    if (!isRecord(raw)) return out;
    for (const key of Object.keys(raw)) {
      if (!keyPattern.test(key) || RESERVED.has(key)) continue;
      const entry = cleanPrediction(raw[key]);
      if (entry) out[key] = entry;
    }
    return out;
  }

  function sanitizeProgress(raw, validChapterIds = []) {
    const base = emptyProgress();
    if (!isRecord(raw) || raw.version !== 1) return base;

    if (isRecord(raw.completed)) {
      const known = Array.isArray(validChapterIds) && validChapterIds.length ? new Set(validChapterIds) : null;
      for (const key of Object.keys(raw.completed)) {
        if (!safeKey(key) || raw.completed[key] !== true) continue;
        if (known && !known.has(key)) continue;
        base.completed[key] = true;
      }
    }

    if (isRecord(raw.loan) && LOAN_PHASES.includes(raw.loan.phase)) {
      const phase = raw.loan.phase;
      const canHaveRepayFrom = phase === 'principalRepaid' || phase === 'repaid';
      base.loan = { phase, repayFrom: canHaveRepayFrom ? validRepayFrom(raw.loan.repayFrom) : null };
    }

    base.predictions = cleanPredictionMap(raw.predictions, /^[a-z0-9-]{1,80}$/);
    base.quiz = cleanPredictionMap(raw.quiz, /^(0|[1-9]\d{0,2})$/);
    return base;
  }

  return {
    LOAN_PHASES,
    initialLoanState,
    transitionLoan,
    loanView,
    initialPredictionState,
    pickPrediction,
    revealPrediction,
    resetPrediction,
    hypothesisFeedback,
    allocationView,
    formatSignedCurrency,
    formatTemplate,
    isWideBlock,
    sanitizeProgress,
  };
});
