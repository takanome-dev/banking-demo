'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/js/model.js');

const cfg = { principal: 10000, interest: 2000, years: 5 };

test('formatSignedCurrency formats positive, zero, and negative amounts', () => {
  assert.equal(M.formatSignedCurrency(10000), '+$10,000');
  assert.equal(M.formatSignedCurrency(0), '$0');
  assert.equal(M.formatSignedCurrency(-1200), '-$1,200');
  assert.equal(M.formatSignedCurrency(Number.NaN), '$0');
});

test('formatTemplate removes missing tokens, repeats known ones, and keeps falsy values', () => {
  assert.equal(M.formatTemplate('A {x} B {missing} C {x}', { x: 5 }), 'A 5 B  C 5');
  assert.equal(M.formatTemplate('{n}/{n}/{flag}/{zero}', { n: 7, flag: false, zero: 0 }), '7/7/false/0');
  assert.equal(M.formatTemplate('{constructor}|{toString}|{year}', { year: 2004 }), '||2004');
  assert.equal(M.formatTemplate(null, { year: 2004 }), '');
});

test('loan lifecycle creates, moves, and deletes principal separately from interest', () => {
  let s = M.initialLoanState();
  assert.deepEqual(s, { phase: 'idle', repayFrom: null });
  assert.deepEqual(M.loanView(s, cfg), {
    phase: 'idle', showEntries: false, principalDeleted: false,
    loanOnBooks: 0, assetDelta: 0, liabilityDelta: 0, depositMoneyCreated: 0,
    interestIncome: 0, borrowerDeposit: 0, sellerDeposit: 0,
    principal: 10000, interest: 2000, years: 5,
  });

  s = M.transitionLoan(s, 'approve');
  const approved = M.loanView(s, cfg);
  assert.equal(approved.phase, 'approved');
  assert.equal(approved.showEntries, true);
  assert.equal(approved.loanOnBooks, 10000);
  assert.equal(approved.assetDelta, 10000);
  assert.equal(approved.liabilityDelta, 10000);
  assert.equal(approved.borrowerDeposit, 10000);
  assert.equal(approved.sellerDeposit, 0);
  assert.equal(approved.interestIncome, 0);

  s = M.transitionLoan(s, 'spend');
  const spent = M.loanView(s, cfg);
  assert.equal(spent.phase, 'spent');
  assert.equal(spent.borrowerDeposit, 0);
  assert.equal(spent.sellerDeposit, 10000);
  assert.equal(spent.loanOnBooks, 10000);
  assert.equal(spent.assetDelta, 10000);
  assert.equal(spent.liabilityDelta, 10000);
  assert.equal(spent.depositMoneyCreated, 10000);

  s = M.transitionLoan(s, 'repay-principal');
  const principalRepaid = M.loanView(s, cfg);
  assert.equal(principalRepaid.phase, 'principalRepaid');
  assert.equal(principalRepaid.principalDeleted, true);
  assert.equal(principalRepaid.loanOnBooks, 0);
  assert.equal(principalRepaid.assetDelta, 0);
  assert.equal(principalRepaid.liabilityDelta, 0);
  assert.equal(principalRepaid.depositMoneyCreated, 0);
  assert.equal(principalRepaid.interestIncome, 0);

  s = M.transitionLoan(s, 'pay-interest');
  const repaid = M.loanView(s, cfg);
  assert.equal(repaid.phase, 'repaid');
  assert.equal(repaid.principalDeleted, true);
  assert.equal(repaid.loanOnBooks, 0);
  assert.equal(repaid.interestIncome, 2000);
  assert.equal(repaid.assetDelta, 0);
  assert.equal(repaid.liabilityDelta, 0);
});

test('loan back, invalid actions, and reset follow deterministic transitions', () => {
  const idle = M.initialLoanState();
  assert.equal(M.transitionLoan(idle, 'spend'), idle);
  assert.equal(M.transitionLoan(idle, 'pay-interest'), idle);
  assert.equal(M.transitionLoan(idle, 'repay-principal'), idle);
  assert.equal(M.transitionLoan(idle, 'back'), idle);
  assert.equal(M.transitionLoan(idle, 'unknown'), idle);

  const spent = { phase: 'spent', repayFrom: null };
  assert.deepEqual(M.transitionLoan(spent, 'back'), { phase: 'approved', repayFrom: null });

  const principalRepaid = M.transitionLoan(spent, 'repay-principal');
  assert.deepEqual(principalRepaid, { phase: 'principalRepaid', repayFrom: 'spent' });
  assert.deepEqual(M.transitionLoan(principalRepaid, 'repay-principal'), principalRepaid);
  assert.deepEqual(M.transitionLoan(principalRepaid, 'back'), { phase: 'spent', repayFrom: null });

  const repaid = M.transitionLoan(principalRepaid, 'pay-interest');
  assert.deepEqual(M.transitionLoan(repaid, 'back'), { phase: 'principalRepaid', repayFrom: 'spent' });

  const directRepaid = M.transitionLoan(M.transitionLoan(idle, 'approve'), 'repay-principal');
  assert.deepEqual(directRepaid, { phase: 'principalRepaid', repayFrom: 'approved' });
  assert.deepEqual(M.transitionLoan(directRepaid, 'back'), { phase: 'approved', repayFrom: null });
  assert.deepEqual(M.transitionLoan(repaid, 'reset'), idle);
});

test('loanView uses configured amounts and safe numeric defaults', () => {
  const custom = M.loanView({ phase: 'repaid', repayFrom: 'approved' }, { principal: 24000, interest: 1200, years: 3 });
  assert.equal(custom.principal, 24000);
  assert.equal(custom.interest, 1200);
  assert.equal(custom.years, 3);
  assert.equal(custom.interestIncome, 1200);
  const fallback = M.loanView({ phase: 'approved' }, { principal: -5, interest: NaN });
  assert.equal(fallback.principal, 10000);
  assert.equal(fallback.interest, 2000);
  assert.equal(fallback.years, 5);
});

test('prediction reducer hides answer on wrong guesses and supports informed retries', () => {
  const start = M.initialPredictionState();
  assert.deepEqual(start, { picked: null, attempts: 0, firstTry: null, solved: false, revealed: false });

  const wrong = M.pickPrediction(start, 0, 2, 3);
  assert.deepEqual(wrong, { picked: 0, attempts: 1, firstTry: false, solved: false, revealed: false });
  const wrongAgain = M.pickPrediction(wrong, 1, 2, 3);
  assert.deepEqual(wrongAgain, { picked: 1, attempts: 2, firstTry: false, solved: false, revealed: false });
  const solved = M.pickPrediction(wrongAgain, 2, 2, 3);
  assert.deepEqual(solved, { picked: 2, attempts: 3, firstTry: false, solved: true, revealed: true });
  assert.equal(M.pickPrediction(solved, 0, 2, 3), solved);

  const firstTry = M.pickPrediction(start, 2, 2, 3);
  assert.equal(firstTry.firstTry, true);
  assert.equal(firstTry.solved, true);
});

test('prediction explicit reveal, reset, and invalid indices behave honestly', () => {
  const start = M.initialPredictionState();
  const revealed = M.revealPrediction(start, 2, 3);
  assert.deepEqual(revealed, { picked: 2, attempts: 0, firstTry: null, solved: false, revealed: true });
  assert.equal(M.pickPrediction(revealed, 1, 2, 3), revealed);

  const afterWrong = M.pickPrediction(start, 0, 2, 3);
  const retried = M.resetPrediction(afterWrong);
  assert.deepEqual(retried, { picked: null, attempts: 1, firstTry: false, solved: false, revealed: false });

  const retriedFromReveal = M.resetPrediction(revealed);
  // Seeing the answer without solving disqualifies a later first-try claim.
  assert.deepEqual(retriedFromReveal, { picked: null, attempts: 1, firstTry: false, solved: false, revealed: false });

  assert.equal(M.pickPrediction(start, -1, 2, 3), start);
  assert.equal(M.pickPrediction(start, 3, 2, 3), start);
  assert.equal(M.pickPrediction(start, 1.5, 2, 3), start);
  assert.equal(M.pickPrediction(start, 1, 9, 3), start);
  assert.equal(M.pickPrediction(start, 1, 1, 0), start);
  assert.equal(M.revealPrediction(start, 3, 3), start);
});

test('hypothesisFeedback withholds verdict until outcome is observed', () => {
  const options = [
    { label: 'A', matches: false, feedback: 'Actual: both sides grew.' },
    { label: 'B', matches: true, feedback: 'Actual: both sides grew, matching you.' },
  ];
  assert.deepEqual(M.hypothesisFeedback(options, 1, false), { tested: false, matches: null, feedback: '' });
  assert.deepEqual(M.hypothesisFeedback(options, 0, true), { tested: true, matches: false, feedback: 'Actual: both sides grew.' });
  assert.deepEqual(M.hypothesisFeedback(options, 1, true), { tested: true, matches: true, feedback: 'Actual: both sides grew, matching you.' });
  assert.deepEqual(M.hypothesisFeedback(options, null, true), { tested: true, matches: false, feedback: '' });
  assert.deepEqual(M.hypothesisFeedback(options, 9, true), { tested: true, matches: false, feedback: '' });
});

test('allocationView computes shares, amounts, illustrative jobs, and pressure buckets', () => {
  assert.deepEqual(M.allocationView(50, 1000000, 10), {
    businessShare: 50, houseShare: 50, businessAmount: 500000, houseAmount: 500000,
    illustrativeJobs: 5, pressureKey: 'medium',
  });
  assert.deepEqual(M.allocationView(0, 1000000, 10), {
    businessShare: 0, houseShare: 100, businessAmount: 0, houseAmount: 1000000,
    illustrativeJobs: 0, pressureKey: 'high',
  });
  assert.deepEqual(M.allocationView(100, 1000000, 10), {
    businessShare: 100, houseShare: 0, businessAmount: 1000000, houseAmount: 0,
    illustrativeJobs: 10, pressureKey: 'low',
  });
  assert.equal(M.allocationView(-20, 1000000, 10).businessShare, 0);
  assert.equal(M.allocationView(150, 1000000, 10).businessShare, 100);
  assert.equal(M.allocationView('bad', 1000000, 10).businessShare, 0);
});

test('formatTemplate and isWideBlock behave predictably', () => {
  assert.equal(M.formatTemplate('At {year}: {value}', { year: 2011, value: 280 }), 'At 2011: 280');
  assert.equal(M.formatTemplate('{year}/{missing}/{year}', { year: 2004 }), '2004//2004');
  assert.equal(M.formatTemplate(null, {}), '');
  for (const type of ['typewriter', 'ratioBar', 'prediction', 'mythcards', 'taccount', 'comic', 'chart', 'flow', 'timeline', 'quiz']) {
    assert.equal(M.isWideBlock(type), true, type);
  }
  for (const type of ['paragraph', 'stat', 'quote', 'links', 'unknown']) {
    assert.equal(M.isWideBlock(type), false, type);
  }
});

test('sanitizeProgress validates persistence and blocks prototype pollution', () => {
  const empty = { version: 1, completed: {}, loan: { phase: 'idle', repayFrom: null }, predictions: {}, quiz: {} };
  for (const bad of [null, undefined, 42, 'text', [], { version: 2 }, { version: 1, completed: [] }]) {
    assert.deepEqual(M.sanitizeProgress(bad, ['the-hook']), empty);
  }

  const hostile = JSON.parse(`{
    "version": 1,
    "completed": { "the-hook": true, "unknown-chapter": true, "the-myth": false, "__proto__": true },
    "loan": { "phase": "principalRepaid", "repayFrom": "spent" },
    "predictions": {
      "hook-prediction": { "picked": 1, "attempts": 999999, "firstTry": false, "solved": true, "revealed": true },
      "bad-reveal": { "picked": null, "attempts": 1, "firstTry": null, "solved": false, "revealed": true },
      "__proto__": { "picked": 1, "attempts": 1, "solved": true, "revealed": true }
    },
    "quiz": {
      "0": { "picked": 0, "attempts": 1, "firstTry": false, "solved": false, "revealed": false },
      "constructor": { "picked": 0, "attempts": 1 }
    }
  }`);
  const clean = M.sanitizeProgress(hostile, ['the-hook', 'the-myth']);
  assert.deepEqual(clean.completed, { 'the-hook': true });
  assert.deepEqual(clean.loan, { phase: 'principalRepaid', repayFrom: 'spent' });
  assert.deepEqual(clean.predictions['hook-prediction'], { picked: 1, attempts: 100, firstTry: false, solved: true, revealed: true });
  assert.equal(Object.hasOwn(clean.predictions, 'bad-reveal'), false);
  assert.equal(Object.hasOwn(clean.predictions, '__proto__'), false);
  assert.deepEqual(clean.quiz['0'], { picked: 0, attempts: 1, firstTry: false, solved: false, revealed: false });
  assert.equal(Object.hasOwn(clean.quiz, 'constructor'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(clean)), clean);

  const badLoan = M.sanitizeProgress({ version: 1, loan: { phase: 'hacked', repayFrom: 'spent' } }, ['the-hook']);
  assert.deepEqual(badLoan.loan, { phase: 'idle', repayFrom: null });
  const mismatchedRepayFrom = M.sanitizeProgress({ version: 1, loan: { phase: 'approved', repayFrom: 'spent' } }, ['the-hook']);
  assert.deepEqual(mismatchedRepayFrom.loan, { phase: 'approved', repayFrom: null });
});

test('post-reveal practice never earns first-try credit', () => {
  const answer = 2, count = 3;
  let s = M.initialPredictionState();
  s = M.revealPrediction(s, answer, count);
  assert.equal(s.revealed, true);
  assert.equal(s.solved, false);
  assert.equal(s.firstTry, null);

  s = M.resetPrediction(s);
  s = M.pickPrediction(s, answer, answer, count);
  assert.equal(s.solved, true, 'practice after Show answer still earns solved mastery');
  assert.notEqual(s.firstTry, true, 'practice after seeing answer must not count as first try');

  // Wrong-then-retry without reveal also never counts as first try.
  let w = M.pickPrediction(M.initialPredictionState(), 0, answer, count);
  w = M.resetPrediction(w);
  w = M.pickPrediction(w, answer, answer, count);
  assert.equal(w.solved, true);
  assert.equal(w.firstTry, false);
});

test('sanitizeProgress sanitizes quiz map entries and blocks prototype keys', () => {
  const raw = {
    version: 1,
    completed: { 'the-takeaway': true, bogus: true },
    loan: { phase: 'exploded', repayFrom: 'idle' },
    predictions: {},
    quiz: {
      0: { picked: 2, attempts: 99999, firstTry: false, solved: true, revealed: true },
      1: { picked: 'two', attempts: 'many' },
      __proto__: { picked: 0, attempts: 0, solved: true, revealed: true },
      extraKey: { picked: 0, attempts: 1 },
    },
  };
  const clean = M.sanitizeProgress(JSON.parse(JSON.stringify(raw)), ['the-takeaway', 'the-hook']);
  assert.deepEqual(clean.completed, { 'the-takeaway': true });
  assert.equal(clean.loan.phase, 'idle');
  assert.equal(clean.quiz['0'].picked, 2);
  assert.equal(clean.quiz['0'].attempts, 100, 'attempts clamped to max 100');
  assert.equal(clean.quiz['1'], undefined, 'malformed quiz entry dropped');
  assert.equal(clean.quiz.extraKey, undefined, 'non-numeric quiz key dropped');
  assert.equal(Object.prototype.hasOwnProperty.call(clean.quiz, '__proto__'), false);
});
