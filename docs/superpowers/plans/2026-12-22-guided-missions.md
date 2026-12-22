# Guided Missions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the banking walkthrough into Option A, one connected eight-mission experience where learners predict, operate, carry state forward, recover from wrong guesses, and master new transfer scenarios.

**Architecture:** Pure state reducers and sanitizers live in a build-free browser/CommonJS-compatible `public/js/model.js` and are unit-tested with Node's built-in test runner. `Alpine.store('app')` in `public/js/app.js` owns shared mission, loan, prediction, and quiz state and persists only sanitized data to `localStorage`. `content/chapters.json` supplies mission prompts, option-specific clues, hypotheses, chart data/templates, incentives, and quiz/replay copy; `public/index.html` and `public/css/app.css` render accessible controls and breakout set-pieces.

**Tech Stack:** Go 1.22+ stdlib (`net/http`, `embed`, `encoding/json`, `testing`), Alpine.js 3 with vendored Intersect plugin, hand-rolled CSS, inline SVG, Node 22 built-in `node:test` and `assert/strict`.

## Global Constraints

- Direct execution on `main` with `git commit` and `git push origin main` after every checkpoint, explicitly requested by the owner. Do not create a worktree or pause for execution-mode choices.
- Announce inline execution with `executing-plans`; execute all five milestones continuously without stopping for review gates that the owner already pre-authorized.
- Keep Go stdlib only, vendored Alpine 3, no npm packages, no bundler, no webfonts, no raster images, no analytics, no accounts, and no backend persistence.
- Every chapter stays reachable by scrolling, rail links, and `j`/`k`. `Show answer` always exposes answer copy. Never lock content behind mastery.
- No XP, levels, lives, streaks, countdowns, leaderboards, or chapter lock icons.
- All new mission, feedback, hypothesis, chart, flow, and replay copy goes in `content/chapters.json`. Avoid em dash characters in new copy and code strings.
- Every control is a native `button`, `input[type="range"]`, or link. Preserve visible focus, `inert`/`aria-hidden` on inactive flip faces, and `prefers-reduced-motion` instant state changes.
- TDD rule for non-trivial logic: add tests first, run and observe expected failure, write minimal implementation, run and observe pass. For JSON configuration additions, write Go schema tests first and watch them fail before editing JSON.
- Before every commit run `gofmt` on changed Go files, `go vet ./...`, `go test ./...`, `node --test tests/model.test.js`, and the milestone's browser check. Confirm `git diff --check` is clean.
- Push check before finishing each milestone: `git status --short --branch` is clean and local `HEAD` equals `origin/main`.

## File Map and Responsibilities

- Create `public/js/model.js`: pure loan lifecycle reducer/view, prediction reducer, hypothesis result helper, allocation view, template formatter, wide-block classifier, and persisted-state sanitizer. Exposes `globalThis.BankingModel` and `module.exports`.
- Create `tests/model.test.js`: `node:test` behavior tests for `model.js`, including corrupted persistence inputs and prototype-pollution keys.
- Create `content_test.go`: `httptest`/filesystem content-schema and HTML asset-order tests added per milestone.
- Modify `public/index.html`: mission HUD, completed rail states, wide/gated block bindings, `prediction` template, accessible myth faces, shared loan simulator, interactive comic, time-exploration chart, allocation flow, and transfer quiz/replay templates. Load `model.js` before `app.js`.
- Modify `public/js/app.js`: expand `store('app')` with mission/persistence/loan/prediction/quiz/navigation APIs and register Alpine components using `BankingModel`.
- Modify `public/css/app.css`: mission HUD and rail states, prediction cards, wide-block breakout, rail overlap breakpoints, shared loan location and money-stock strips, interactive comic, compact chart, allocation bars, replay cards, and reduced-motion rules. Remove superseded poll/dim-flow CSS when replaced.
- Modify `content/chapters.json`: milestone-by-milestone block order, configs, feedback, series data, hypotheses, incentives, and transfer questions.
- Modify `main_test.go` only if a shared test helper is needed; otherwise keep handler tests untouched.
- Modify `spec.md`, `README.md`, and `DECISIONS.md` in M5 to document the implemented mission loop, updated Ch.1 timing acceptance, shared state contracts, local-only persistence, controls, and test commands.
- Temporary outside repo: `$JCODE_SCRATCH_DIR/banking-review/verify-milestone.mjs`, a CDP harness using Chrome headless with wall-clock waits and screenshots.

---

### Task 0: Design and Plan Baseline

**Files:**
- Create: `docs/superpowers/specs/2026-12-22-guided-missions-design.md`
- Create: `docs/superpowers/plans/2026-12-22-guided-missions.md`

- [x] Self-review both docs for missing interfaces, contradictions, placeholders (`TBD`, `TODO`, `implement later`), and inconsistent method names. Fix inline.
- [x] Run baseline checks and commit/push checkpoint 0.

```bash
python3 -c "from pathlib import Path; bad=[(p,i) for p in ['docs/superpowers/specs/2026-12-22-guided-missions-design.md','docs/superpowers/plans/2026-12-22-guided-missions.md'] for i,l in enumerate(Path(p).read_text().splitlines(),1) if 'python3 -c' not in l and any(t in l for t in ('TODO'+':','TBD'+':','FIX'+'ME','<place'+'holder>'))]; print(bad); assert not bad"
go test ./... && go vet ./...
git add docs/superpowers/specs/2026-12-22-guided-missions-design.md docs/superpowers/plans/2026-12-22-guided-missions.md
git commit -m "docs: design guided mission walkthrough"
git push origin main
```

---

### Task 1 (M1): Mission Shell, Pure Model, and Interaction Guardrails

**Files:**
- Create: `public/js/model.js`
- Create: `tests/model.test.js`
- Create: `content_test.go`
- Modify: `public/index.html`
- Modify: `public/js/app.js`
- Modify: `public/css/app.css`

**Interfaces produced for later tasks:**

```js
// window.BankingModel and module.exports
LOAN_PHASES // ['idle', 'approved', 'spent', 'principalRepaid', 'repaid']
initialLoanState() // { phase: 'idle', repayFrom: null }
transitionLoan(state, action) // action: 'approve'|'spend'|'repay-principal'|'pay-interest'|'back'|'reset'
loanView(state, config) // { phase, showEntries, principalDeleted, loanOnBooks, assetDelta, liabilityDelta, depositMoneyCreated, interestIncome, borrowerDeposit, sellerDeposit, principal, interest, years }
formatSignedCurrency(n) // '+$10,000', '$0', '-$1,200' (implemented in M3 by TDD)
initialPredictionState() // { picked: null, attempts: 0, firstTry: null, solved: false, revealed: false }
pickPrediction(state, index, answer, optionCount)
revealPrediction(state, answer, optionCount)
resetPrediction(state)
hypothesisFeedback(options, picked, tested) // { tested, matches, feedback }
allocationView(businessShare, amount, jobsPerMillion) // { businessShare, houseShare, businessAmount, houseAmount, illustrativeJobs, pressureKey }
formatTemplate(template, values)
isWideBlock(type) // true for typewriter, ratioBar, prediction, mythcards, taccount, comic, chart, flow, timeline, quiz
sanitizeProgress(raw, validChapterIds) // { version: 1, completed, loan, predictions, quiz }
```

Store APIs on `Alpine.store('app')`:

```js
// State fields: chapters, active, progress, error, completed, loan, predictions, quiz
// Methods:
completeMission(id)                  // sets completed[id] = true immutably, saves
resetProgress()                      // resets maps/loan and removes storage key
ensurePrediction(id)                 // non-rendering initializer, safe if already present
predictionState(id)                  // pure read with fallback initialPredictionState()
predictionRevealed(id)               // boolean read of revealed flag
pickPrediction(id, index, answer, optionCount, missionId)
revealPrediction(id, answer, optionCount)
resetPrediction(id)                  // clears current pick/reveal, preserves attempts/firstTry
blockVisible(block)                  // checks afterPrediction and afterMission
isWideBlock(type)                    // delegates to BankingModel.isWideBlock
loanAction(action)                   // transitionLoan; spent masters 'the-machine', repaid masters 'the-delete-key'; saves
ensureQuiz(count)                    // called only in component init(), never inside render getter
quizState(qi)                        // pure read
pickQuiz(qi, index, answer, optionCount)
revealQuiz(qi, answer, optionCount)
resetQuiz(qi)
reducedMotion()                      // matchMedia boolean
goToChapter(id, focusHeading = false) // smooth unless reduced motion; updates hash; focuses heading if requested
step(delta)                          // chapter relative to activeIndex, calls goToChapter(target.id, true)
```

- [x] **Step 1: Write failing Node model tests and run RED.**

Create `tests/model.test.js` with `node:test` covering:
- Full loan path `idle -> approved -> spent -> principalRepaid -> repaid`, with `assetDelta`, `liabilityDelta`, `borrowerDeposit`, `sellerDeposit`, and `interestIncome` exact at each phase. Specifically assert `interestIncome === 0` after principal deletion and `2000` only after `pay-interest`.
- `back` from `principalRepaid` after spending returns to `spent`; after direct repayment from `approved` returns to `approved`. `back` from `repaid` returns to `principalRepaid`.
- Invalid transitions (`spend` from idle, `pay-interest` before principal repayment) return unchanged state; custom principal/interest works.
- Wrong prediction pick leaves `revealed` and `solved` false and increments `attempts`; subsequent correct pick sets `solved` and `revealed` with `firstTry === false`; first-attempt correct has `firstTry === true`.
- Explicit `revealPrediction` sets `revealed: true`, `solved: false`, and leaves `firstTry` null before any guess. `resetPrediction` preserves `attempts` and `firstTry`.
- Out-of-range `index`, `answer`, or negative `optionCount` inputs are ignored safely.
- `allocationView(50, 1000000, 10)` returns equal $500,000 amounts, 5 illustrative jobs, and `pressureKey: 'medium'`; out-of-range shares clamp to 0 and 100.
- `hypothesisFeedback(options, picked, tested)` returns `{ tested: false, matches: null, feedback: '' }` before outcome and option-specific `matches`/`feedback` after outcome.
- `formatTemplate('At {year}: {value}', { year: 2011, value: 280 })` returns `'At 2011: 280'`.
- `isWideBlock('taccount')` true and `isWideBlock('paragraph')` false.
- `sanitizeProgress` rejects non-objects, wrong versions, prototype-pollution keys, invalid phases, out-of-range `picked` with `revealed: true`, unknown chapter IDs when `validChapterIds` supplied, and extreme `attempts`. A valid round trip preserves state.

Run and verify RED (module missing):

```bash
node --test tests/model.test.js
# Expected: FAIL, Cannot find module '../public/js/model.js'
```

- [x] **Step 2: Implement `public/js/model.js` minimally and run GREEN.**

Use an IIFE with UMD-style export:

```js
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BankingModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const LOAN_PHASES = Object.freeze(['idle', 'approved', 'spent', 'principalRepaid', 'repaid']);
  // Implement exact interfaces above using immutable returns.
  // Reserved keys '__proto__', 'constructor', 'prototype' are never copied.
  return { LOAN_PHASES, initialLoanState, transitionLoan, loanView,
    initialPredictionState, pickPrediction, revealPrediction, resetPrediction,
    hypothesisFeedback, formatSignedCurrency, allocationView, formatTemplate, isWideBlock, sanitizeProgress };
});
```

Run:

```bash
node --test tests/model.test.js
# Expected: all tests pass, 0 failures
```

- [x] **Step 3: Write failing Go HTML asset-order test and run RED.**

In `content_test.go`, add `TestMissionScriptOrder` using `testServer(t)` and `get(t, srv, "/")`. Read body as string and assert `strings.Index(html, "/static/js/model.js")` is non-negative and less than `strings.Index(html, "/static/js/app.js")`. Also `GET /static/js/model.js` must return 200.

Run `go test ./... -run TestMissionScriptOrder -v`. Expected: FAIL because `index.html` has no `model.js` script tag.

- [x] **Step 4: Expand `store('app')` and add the mission shell and guardrails.**

In `index.html`:
- Add `model.js` with `defer` before `app.js`.
- Add a `.mission-hud` fixed top-right containing `<span>` bound to `$store.app.masteredCount` (getter `Object.values(this.completed).filter(Boolean).length` over `chapters.length || 8`), text `Missions mastered`, and a real `Reset` button calling `$store.app.resetProgress()`.
- Add rail header summary visible when rail labels show, check mark span inside each `.rail__dot`, `rail__item--done` class binding, and `:aria-label` on rail link combining `chapter.kicker` and mastered status.
- Give chapter `<h2 class="chapter__title">` `tabindex="-1"`.
- Bind outer chapter block classes/visibility:

```html
<div class="block"
     :data-wide="$store.app.isWideBlock(block.type) ? 'true' : 'false'"
     :data-gated="(block.afterPrediction || block.afterMission) ? 'true' : 'false'"
     x-show="$store.app.blockVisible(block)"
     x-transition.opacity.duration.250ms
     x-intersect.once.threshold.25="$el.classList.add('is-revealed')">
```

- Add a complete `prediction` template block (`x-data="prediction(block.config)"`) with prompt heading, option buttons (`:disabled="state.solved || state.revealed"`), per-option tag and class, `aria-live="polite"` short status, option feedback paragraph when `state.picked !== null`, reveal box when `state.revealed`, `Try again` button on wrong state (`reset()`), `Try it yourself` button after unresolved reveal, and `Show answer` button before resolution.
- Update `mythcards` markup now: remove `.myth__truth` sibling card, move `reality` inside `.myth__face--back`, and bind both faces with `:inert`, `:tabindex`, and `:aria-hidden` based on `flipped`. Replace inline clicks with `showBack()` and `showFront()` methods in the `mythcards` component so first `showBack()` calls `this.$store.app.completeMission('the-myth')`.
- Temporarily wire mission completion to existing actions so all eight rail checks are exercisable in M1: correct poll guess -> `three-kinds`, myth `showBack` -> `the-myth`, create `tAccount` reaching `spent` -> `the-machine`, repay `tAccount` reaching `repaid` -> `the-delete-key`, chart `toggleOverlay` turning on -> `money-flows`, flow `choose` -> `the-fix`, complete quiz -> `the-takeaway`. Ch.0 M1 hook: an explicit terminal click on the pre-M2 card runs `skipAndMark()`, which calls `finish()` and `completeMission('the-hook')`; automatic `finish()` under reduced motion does not self-award mastery (M2 replaces this hook with prediction mastery).

In `app.js`:
- Implement store state/methods per interface list. Load raw JSON in `restoreProgress()` inside `try/catch`, pass through `BankingModel.sanitizeProgress(raw, this.chapters.map(c => c.id))`, restore `completed`, `loan`, `predictions`, and `quiz`, then validate restored prediction `picked` indices against actual option counts lazily in `ensurePrediction` (reset invalid entry if out of bounds). Save via `localStorage.setItem('banking-demo-missions-v1', JSON.stringify(...))` inside `try/catch`.
- Move deep-link scrolling after `restoreProgress()` and `Alpine.nextTick`.
- Replace global keydown handler with: return if `e.metaKey || e.ctrlKey || e.altKey || e.repeat` or `e.target.closest('input, textarea, select, [contenteditable="true"]')`; only map `j` and `k` to `this.step(...)` and `e.preventDefault()`. Do not intercept ArrowUp/ArrowDown.
- `goToChapter` uses `scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'start' })`, `history.replaceState`, and if `focusHeading` focuses `.chapter__title` with `{ preventScroll: true }`.
- Implement `Alpine.data('prediction', ...)` delegating to store methods. `optClass(i)` returns `prediction__opt--correct` only when `state.revealed && i === answer`, `prediction__opt--wrong` when `state.picked === i && !state.revealed` (and also when explicitly revealed keep non-answer dim), and `prediction__opt--dim` for non-answer options when resolved. Wrong options never get line-through.

In `app.css`:
- `.chapter { scroll-margin-top: 3.5rem; max-width: 68ch; }` stays prose width.
- `.block` keeps `translate` reveal animation. `.block[data-wide="true"]` uses `position: relative; left: 50%; width: min(var(--setpiece-w), calc(100vw - 30rem)); transform: translateX(-50%);` and does not use `translate` for centering.
- `.block[data-gated="true"]` uses `opacity: 1; translate: none;`.
- Media `@media (max-width: 1180px)`: `.rail__label, .rail__summary` use `display: none;` and `.block[data-wide="true"]` uses `width: min(var(--setpiece-w), calc(100vw - 7rem));`.
- Media `@media (max-width: 640px)`: `.block[data-wide="true"]` uses `width: calc(100vw - 2rem);`, set-piece card horizontal padding drops to `1rem` so inner width is >=290px at 360px, and mission HUD stays compact at top right without covering the hero heading.
- Add `.rail__item--done .rail__dot` green fill with dark check, `.rail__dot` grid centering, `.mission-hud`, `.prediction` card/option/feedback/reveal/action styles with minimum 40px option height and 44px primary buttons. Style `.myth` as a single-card layout (`grid-template-columns: minmax(0, 760px); justify-content: center`) and `.myth__face[aria-hidden="true"] { pointer-events: none; }`.

Run checks and browser verification:

```bash
go test ./... -v && go vet ./... && gofmt -l . && node --test tests/model.test.js
```

CDP browser check at `http://localhost:8080`:
- Rail renders 8 items and HUD reads 0/8 on clean localStorage; clicking existing actions increments mastered count and persists across reload; Reset returns 0/8 and clears loan/prediction maps.
- Pressing ArrowDown with body focused changes `scrollY` normally and does not jump chapter via `step`. Pressing `j` moves exactly one chapter and focus lands on target `.chapter__title`.
- At 1024px rail label is hidden (`display:none`) and no overlap occurs. At 1629px a `[data-wide="true"]` block (chart) measures >=950px wide. Inactive myth back face has `tabIndex === -1` and `aria-hidden === "true"`; flipping makes front inactive and reveals Ch.2 completion.
- Inject a temporary `prediction` block plus an `afterPrediction` paragraph into `Alpine.store('app').chapters[0].blocks` via main-world `Runtime.evaluate`. Verify wrong pick leaves paragraph hidden and correct option unhighlighted, shows chosen feedback, retry works, correct pick reveals paragraph and masters the passed `missionId`, and `Show answer` after reload/retry reveals paragraph without falsely setting `solved`.

- [x] **Step 5: Commit and push checkpoint 1.**

```bash
git diff --check
gofmt -w content_test.go
go vet ./... && go test ./... && node --test tests/model.test.js
git add public/js/model.js public/js/app.js public/index.html public/css/app.css tests/model.test.js content_test.go
git commit -m "feat: add mission state shell and interaction guardrails"
git push origin main
```

---

### Task 2 (M2): Chapters 0-2 Predict Before Reveal

**Files:**
- Modify: `content/chapters.json`
- Modify: `public/index.html`
- Modify: `public/js/app.js`
- Modify: `public/css/app.css`
- Modify: `tests/model.test.js`
- Modify: `content_test.go`

**Interfaces:**
- `prediction` config schema:
  ```json
  {
    "id": "unique-kebab-id",
    "missionId": "optional-chapter-id-or-empty",
    "kicker": "MAKE A PREDICTION",
    "prompt": "Question text",
    "options": [{ "label": "Choice", "feedback": "Specific clue for this choice" }],
    "answer": 1,
    "revealLabel": "WHAT HAPPENED",
    "revealText": "One-sentence takeaway shown after correct guess or Show answer."
  }
  ```
  Shared button labels, tags, and status strings live once in the root `ui` object in `content/chapters.json` and are served by `store('app').ui` (`missionsLabel`, `resetLabel`, `showAnswerLabel`, `retryLabel`, `practiceLabel`, `predictedTag`, `answerTag`, `statusReady`, `statusWrong`, `statusSolved`, `statusRevealed`).
- Block gates `afterPrediction: "<prediction id>"` and `afterMission: "<chapter id>"` already work from M1.
- Remove `poll` block/component/CSS entirely. Chapter 1 uses `prediction` with `missionId: "three-kinds"` and reveals the 84% note via `revealText` plus sibling creator stat/bar.

- [x] **Step 1: Write failing Go content tests for Ch.0-2 and run RED.**
  - Test `the-hook` contains a `prediction` block with `id: "hook-prediction"`, `missionId: "the-hook"`, valid answer and 3 options with non-empty `feedback`, and every copy block after it (`paragraph`, `quote`) carries `afterPrediction: "hook-prediction"`.
  - Test `three-kinds` first block after lede ordering is `prediction` (`id: "kinds-prediction"`, `missionId: "three-kinds"`), has no `poll` blocks anywhere, and `ratioBar`, creator `stat`, and explanatory `paragraph` all have `afterPrediction: "kinds-prediction"`.
  - Test `the-myth` contains `prediction` `id: "myth-prediction"` before `mythcards`; `mythcards` comes before the 10-15% deposit-rate paragraph and that paragraph has `afterMission: "the-myth"`. Validate all `prediction` blocks generically with a helper `validatePredictionConfig` checking non-empty strings, `answer` in range, and distinct non-empty option labels.

Run `go test ./... -run 'TestHook|TestKinds|TestMyth' -v`. Expected: FAIL on missing `prediction` blocks / old `poll`.

- [x] **Step 2: Update `content/chapters.json` Ch.0-2 and run content tests GREEN.**

Exact content direction:
- Ch.0 keep `typewriter` first so the scene still plays on entry. Insert `hook-prediction` immediately after it:
  - Prompt: `Who ran this live-bank experiment, and what happened when the loan was approved?`
  - Options: (0) `Richard Werner in 2014, by moving other savers' deposits to the borrower` (feedback explains the account balances appeared without taking other depositors' balances down); (1) `Richard Werner in 2014, by recording a new loan asset and a new deposit at the same time` (correct, feedback explains paired creation); (2) `A Bank of England research team in 2008, by printing physical notes` (feedback distinguishes central-bank research in 2014 from the filmed German bank experiment in 2014). Set `answer: 1`, `missionId: "the-hook"`.
  - Put existing Werner paragraph, BoE quote, and closing paragraph after it with `afterPrediction: "hook-prediction"`.
- Ch.1 put `kinds-prediction` first in blocks:
  - Prompt `Before you see the chart: who creates most of the money in UK-style banking systems?`
  - Options `The government` (feedback says coins and notes are under 3% in this UK-based split), `The central bank` (feedback distinguishes reserves, which only move between banks, from public deposit money), `Commercial banks` (correct, feedback says lending creates matching deposits and to inspect the 97/3 split below). Set `answer: 2`, `missionId: "three-kinds"`.
  - Set `revealText` to include the existing 84% survey statement and `commercial banks create ~97%` wording, still attributed in chapter source.
  - Move ratioBar next, then creator stat, then explanatory paragraph, all with `afterPrediction: "kinds-prediction"`. Adjust paragraph wording so it now builds on the revealed result rather than repeating it verbatim.
- Ch.2 put `myth-prediction` first:
  - Prompt `If banks truly needed your $1,000 deposit before they could lend it out, what would you expect them to offer savers?`
  - Options `Roughly 0% interest, because deposits are a formality` (wrong feedback says that describes the observed outcome, not what scarcity of deposits would predict), `High interest competing for scarce deposit funding` (correct, feedback says scarcity raises the price of funding and invites checking actual deposit rates), `Exactly the policy rate with zero variation` (wrong feedback says funding competition still matters even if a central-bank policy rate exists). `answer: 1`, no `missionId` (mission is card debunk).
  - Then `mythcards` (`afterPrediction: "myth-prediction"`), then paragraph on 10-15% vs roughly zero with `afterMission: "the-myth"`. Tighten paragraph first sentence to attribute the interest-rate shortcut to the video's argument while keeping the 10-15% vs roughly zero contrast.

Run `go test ./... -v`.

- [x] **Step 3: Upgrade typewriter replay, ratio legend keyboard support, and poll removal.**

Write failing browser assertions first in the temporary CDP script (run against current page to confirm failure):
1. After typewriter finishes, pressing its replay control resets and starts typing or finishes immediately under reduced motion; control has an accurate accessible name.
2. Every `.ratio__legend` item is a `<button>` and responds to Enter/focus with the matching definition.

Then implement:
- `typewriter` template: non-interactive container (remove outer `role="button"`, `tabindex`, click handler). Add real footer control `<button type="button" class="terminal__btn" @click="done ? replay() : finish()" x-text="done ? replayLabel : skipLabel"></button>`. Config defaults in JS fallback to `Skip typing` and `Replay` only if missing (put both in JSON `config` to keep copy in JSON). Add `replay()` that clears `_timer`, resets `rendered`, `current`, `lineIdx`, `started`, `done`, then calls `start()`, and `destroy()` that clears `_timer`. Remove Ch.0 temporary typewriter mission hook (prediction now owns Ch.0 completion).
- Ratio legend spans become `<button type="button" class="ratio__legend-item">` with focus/mouseenter/click handlers and shared `activate(i)` method so tapping/clicking toggles note without `mouseleave` immediately wiping a touch selection. Track `pinned` vs hover or simplify: `@mouseenter="hover = i"`, `@mouseleave="hover = null"` on bar segments; legend buttons use `@click="toggle(i)"` and focus/enter set note. Ensure touch tap note stays visible (also closes DECISIONS small polish item).
- Remove `poll` template, `Alpine.data('poll', ...)`, and `.poll` CSS rules now unused. Add `.terminal__btn` and accessible `.ratio__legend-item` button reset styles.

Run Node, Go, and CDP browser checks for Ch.0-2:
- Fresh load at Ch.0: creator paragraph and quote hidden (`display:none`) before prediction. Wrong choice shows specific feedback, keeps creator paragraph hidden, does not mark `the-hook` mastered. Correct choice reveals paragraph and masters `the-hook`.
- Ch.1 poll is first block, no answer creator stat or ratio visible before prediction. Wrong guess gives its own clue and leaves answer hidden. `Show answer` reveals ratio/stat/paragraph immediately while rail `three-kinds` remains unmastered until `Try it yourself` plus correct pick. After reveal ratio 97/3 is visible and animates; tapping Cash legend button keeps Cash note visible after mouseleave.
- Ch.2 prediction gates myth card; after reveal, truth is not separately visible and back face is inert. Flipping front marks `the-myth` mastered and reveals the deposit-rate paragraph; tab order skips inactive back face.

Also update `spec.md` Ch.1 acceptance now (within same milestone so spec matches shipped behavior): `97/3 split animates in after prediction guess or Show answer and is legible within 5 seconds of reveal; creator answer and stat are hidden before prediction.`

- [x] **Step 4: Commit and push checkpoint 2.**

```bash
git diff --check && gofmt -w content_test.go
go vet ./... && go test ./... && node --test tests/model.test.js
git add content/chapters.json public/index.html public/js/app.js public/css/app.css tests/model.test.js content_test.go spec.md
git commit -m "feat: gate chapters 0-2 on predictions before explanation"
git push origin main
```

---

### Task 3 (M3): Chapters 3-4 One Shared Loan Lifecycle

**Files:**
- Modify: `content/chapters.json`
- Modify: `public/index.html`
- Modify: `public/js/app.js`
- Modify: `public/css/app.css`
- Modify: `tests/model.test.js`
- Modify: `content_test.go`

**Interfaces:**
- `tAccount` Alpine component is a view/controller over `$store.app.loan`, never its own `step`. It calls the store helper `this.$store.app.loanView(this.config)` to derive the current view.
- Store adds `loanView(config)` returning `BankingModel.loanView(this.loan, config)`. `loanAction` from M1 already completes `the-machine` at `spent` and `the-delete-key` at `repaid` and persists.
- Add `Alpine.data('comic', ...)` with `active`, `next()`, `prev()`, `select(i)` and config labels `prevLabel`, `nextLabel`.

- [x] **Step 1: Add failing loan format/store tests and run RED.**
  - Add a Node test for new `formatSignedCurrency(n)` asserting `formatSignedCurrency(10000) === '+$10,000'`, `formatSignedCurrency(0) === '$0'`, and `formatSignedCurrency(-1200) === '-$1,200'`. Run it before implementing `formatSignedCurrency` in `model.js` and verify RED (`TypeError: formatSignedCurrency is not a function`). Then implement it minimally and verify GREEN.
  - Run a CDP RED check before adding the store method asserting `typeof Alpine.store('app').loanView === 'function'` and observe false. Add `loanView(config)` to the store and observe true after reload.
  - Write Go schema test `TestSharedLoanConfigs`:
    - Both `taccount` blocks have `mode` `create` and `repay`, identical numeric `principal`, `interest`, `years`.
    - Each `config.hypothesis` has `prompt`, >=2 options with `label`, `feedback`, and boolean `matches`, and exactly one `matches: true`.
    - Create config has `carryLabel`, `resetLabel`, `backLabel`, `autoLabel`, `pauseLabel`, `locationTitle`, `borrowerLabel`, `sellerLabel`, `settlementNote`, `moneyStockLabel`, `footnote`.
    - Repay config has `setupNote`, `setupApproveLabel`, `reviewCreateLabel`, `spendFirstLabel`, `interestNote`, plus shared labels above.
    - Both chapters place `taccount` before their mechanism-explaining paragraph so the copy explains after operation. Keep the paragraph directly after the simulator in block order (always readable when scrolling below it) with no `afterPrediction` gate.

Run `go test ./... -run TestSharedLoanConfigs -v` and `node --test tests/model.test.js` for any new helper test. Expected: FAIL on missing config fields / helper behavior.

- [x] **Step 2: Replace isolated `tAccount` markup and logic with shared model view.**

Markup sections in `taccount` block:
1. Hypothesis box (`x-data` stays same component):
   - Prompt and option buttons bound `pickHypothesis(i)` (sets local `hypothesis = i`).
   - Neutral status before outcome (`tested` getter: create `view.phase !== 'idle'`, repay `view.principalDeleted`). Once tested, show `hypothesisFeedback(hypothesisOptions, hypothesis, true)` with tag `Prediction matched` when `matches` else `Prediction differed`, plus feedback text. `Change prediction` button resets local `hypothesis = null` when tested (or before) so learners can try a new amount/state. Never disable the ledger action while hypothesis is unanswered.
2. Optional setup banner when `mode === 'repay' && view.phase === 'idle'`:
   - `setupNote` plus two buttons: primary `setupApproveLabel` calling `act('approve')` (explicitly runs shared approval in place) and secondary `reviewCreateLabel` calling `goTo('the-machine', '.tacct')` which scrolls to Chapter 3 simulator and focuses its enabled primary button without leaving focus behind.
3. Ledger header: banking-system label from config (`BANKING SYSTEM // CHANGE FROM THIS LOAN`), two columns side by side on >=640px and compact stacked cards on small screens:
   - Assets title from config (`LOANS ON BANK BOOKS`, sublabel `assets for lenders`).
   - Liabilities title from config (`DEPOSIT MONEY IN PUBLIC ACCOUNTS`, sublabel `liabilities of banks`).
   - Entry rows rendered when `view.showEntries`. When `view.principalDeleted`, add `.tacct__entry--deleted` and strike the original `+$principal` figure; otherwise show `+$principal` in green/amber. Use `:aria-label` including deleted status.
   - Net change footer under both columns: left `Net change: $0` / `+$principal` (`formatSignedCurrency`), right matching value. Assert both net values always equal.
4. Deposit-location strip (`x-show="view.phase === 'approved' || view.phase === 'spent'"`):
   - Three compact pills for `borrowerLabel` value `$10,000` vs `$0`, arrow indicator, `sellerLabel` value `$0` vs `$10,000`.
   - In `spent`, show `settlementNote` explaining the deposit left First Demo Bank to pay the seller, reserves settled between banks, and the loan stays on First Demo Bank's books. This replaces the contradictory single-bank liability row.
5. Money-created meter strip: `moneyStockLabel` plus big mono figure `view.depositMoneyCreated` formatted currency (`+$10,000` or `$0`), with `.money-meter--deleted` red accent when `principalDeleted` and text tag `Principal cancelled` only then.
6. Profit box only when `view.interestIncome > 0` (`view.phase === 'repaid'`): shows `BANK INTEREST EARNED` amount `+$2,000` and `interestNote` explaining interest is bank income separate from deleted principal.
7. Controls:
   - Back button `aria-label` from `backLabel` calling `act('back')`, disabled at `idle` (or for repay at initial borrowed state? Disabled whenever `phase === 'idle'`, allowing back from approved to idle).
   - Contextual primary button calling `primaryAction()` with label from computed `actionLabel` using config values:
     - create idle: `Approve $10,000 loan` (build with `config.approvePrefix + fmt(principal)` or config `approveLabel` exact string from JSON, use exact `approveLabel` and `spendLabel` in config to keep copy in JSON)
     - create approved: `spendLabel` (`Spend $10,000 at a seller`)
     - create spent: `carryLabel` (`Carry this loan to Chapter 4`) calls `goTo('the-delete-key', '.tacct')` without changing the loan.
     - repay idle: `setupApproveLabel`
     - repay approved: `repayPrincipalLabel` (`Repay $10,000 principal`)
     - repay spent: `repayPrincipalLabel`
     - repay principalRepaid: `payInterestLabel` (`Pay $2,000 interest`)
     - repay repaid: `replayLabel` (`Replay this loan from approval` or `Reset loan`) -> calls `act('reset')`.
   - Secondary `Spend deposit at a seller` button in repay mode when `phase === 'approved'` (`spendFirstLabel`) calls `act('spend')` (stays in place in Ch4 so user can watch shared state move; note store `loanAction('spend')` also masters Ch.3, legitimate because user operated spending!).
   - Create mode `Auto`/`Pause` button for idle/approved steps (existing timer stepping via store actions; at `spent` stops; reduced motion jumps straight to `spent` via approve then spend immediately). Pause on `destroy()`.
   - `Reset` button always available calling `act('reset')` (resets loan phase only, does not erase mission checks).
8. Live caption (`<p class="tacct__caption" aria-live="polite">`) from `caption` getter computed from `mode` and `view.phase` using `config.captions` map in JSON (`idle`, `approved`, `spent`, `principalRepaid`, `repaid`), never hardcoded strings in JS. Include hypothesis outcome note in a separate paragraph so live region text does not become excessively long.
9. Footnote (`config.footnote`) below controls with capital rules, settlement needs, profitability, and BoE 2014 attribution.

Update JSON `taccount` configs and paragraph order. In Ch.3 put short paragraph after `taccount` explaining the aggregate ledger view and keep `0%` stat and BoE quote below, with footnote inside simulator covering capital/profitability. In Ch.4 put `taccount` first, then `comic`, then concluding paragraph. Add exact labels and `captions` map and `hypothesis` configs for both modes to JSON.

Implement `tAccount` controller in `app.js` using store `loan` and `loanAction`, local `hypothesis`, `autoplay` timer and `destroy()`, `goTo(id, selector)` helper in component that calls `$store.app.goToChapter(id, false)` and focuses a matching visible button immediately with `{ preventScroll: true }`. Remove old local `steps`/`step`/`play` state machine and temporary local mission hooks. `loanView` and `loanAction` in store mark missions at `spent` and `repaid`.

- [x] **Step 3: Make the Ch.4 analogy user-driven.**

Replace `comic` markup with `x-data="comic(block.config)"` featuring:
- Step progress `0{active+1} / 0{panels.length}` and visual progress bar width.
- Active panel text in a large card (`:key` not needed on one div, bind `currentPanel` text) with tone class on final red-accent panel.
- Four numbered real buttons (`@click="select(i)"`, `:aria-pressed="active === i"`, labels `Panel 1` or config `panelLabels` array from JSON).
- Prev/Next buttons using config labels and disabled bounds.

Update JSON comic config with `panels`, `prevLabel`, `nextLabel`, `panelLabels`, `title` (`THE IMAGINARY-CAR TEST`). Add CSS for `.comic__stage`, `.comic__controls`, `.comic__step` replacing auto-only opacity layout (remove `.comic__panel` rules that are no longer used).

Run tests and CDP E2E:
- Clean localStorage. Complete Ch.3 hypothesis wrong choice and verify before Approve no feedback verdict shown; click Approve and see both +$10,000 entries and money meter +$10,000, hypothesis feedback appears after action. Click Spend: borrower account becomes $0, seller account becomes $10,000, public deposit money stays $10,000, both aggregate sides still +$10,000, `the-machine` mastered, caption says moved not destroyed.
- Scroll to Ch.4 without touching any Ch.4-local reset: same loan still shows loan on books $10,000 and public deposits +$10,000 (state carried). Click primary once: principal entries strike, net change on both sides $0, money meter $0, **no interest box visible**. Click Pay $2,000 interest: interest box appears `+$2,000`, `the-delete-key` mastered.
- Test direct-entry from clean localStorage straight to Ch.4: setup banner is visible because shared phase is `idle`. Click in-place Approve: shared loan moves to `approved` with explicit ledger change. Back returns appropriately. Reset loan in Ch.4 leaves any previously earned rail checkmarks intact.
- Comic Next/Prev and numbered buttons update active panel and wrap disabled state correctly at bounds. Mobile 360px ledger labels do not overflow horizontally.

Run all Go/Node tests and `gofmt`, `go vet`, then commit/push checkpoint 3 (`feat: share one loan lifecycle across creation and repayment`).

---

### Task 4 (M4): Chapters 5-6 Time Exploration and Credit Allocation

**Files:**
- Modify: `content/chapters.json`
- Modify: `public/index.html`
- Modify: `public/js/app.js`
- Modify: `public/css/app.css`
- Modify: `tests/model.test.js`
- Modify: `content_test.go`

**Interfaces:**
- `lendingChart(config)` local state: `year`, `overlay`, `drawn`, `playing`, `_timer`, `compact`. Methods: `init()` (ResizeObserver on root container or window resize fallback), `destroy()`, `x(i)`, `y(v)`, `linePath(data)`, `setYear(value)`, `play()`, `pause()`, `toggleOverlay()`. Getters: `idx`, `viewW`, `viewH`, `leftPad`, `rightPad`, `topPad`, `bottomPad`, `currentValues` (`{ mortgage, business, prices }`), `caption`, `canPause` or `playing`. Store completion call `$store.app.completeMission('money-flows')` when `year === this.to` via user action.
- `flowDiagram(config)` local state: `businessShare` (initial config value, default 50), `tested` (`{}` route id -> true). Methods: `choosePreset(preset)`, `setShare(value)`, `scenarioView(s)` (combines `allocationView` and scenario fields). Getter `statusText` short polite summary. Store completion `completeMission('the-fix')` only when both scenario IDs tested.

- [x] **Step 1: Write failing tests for chart config schema and flow config schema plus `formatTemplate` edge cases.**
  - Go `TestFlowExplorationConfigs`:
    - Ch.5 has `prediction` `id: "flows-prediction"` with no `missionId` (chart mastery owns mission) before `chart`; chart has `afterPrediction: "flows-prediction"` or paragraph after? Choose flow sequence: prediction first, chart after prediction revealed (`afterPrediction: "flows-prediction"`), summary paragraph after chart also `afterPrediction: "flows-prediction"`. Validate `chart.config.data.mortgage`, `.business`, `.prices` each length `to - from + 1`, numbers >= 0, `jobs` not relevant. Assert non-empty `playLabel`, `pauseLabel`, `scrubLabel`, `overlayShowLabel`, `overlayHideLabel`, `promptCaption`, `captionTemplate`, `pricesCaptionTemplate`, `pressureNotUsed` none.
    - Ch.6 has `prediction` `id: "fix-prediction"` before `flow` with no `missionId`; `flow` and its bank-incentive paragraph have `afterPrediction: "fix-prediction"`. Validate `flow.config` has `amount`, `jobsPerMillion`, `businessShare`, `presets` (3 entries, includes shares 0 and 100 with `id` matching scenario IDs for extremes), `pressureLabels` keys `high`, `medium`, `low`, and two `scenarios` each with `label`, `tone`, `incentive`, and >=3 `points`.
  - Node tests for `formatTemplate` already exist from M1; add tests for missing value keys (`{missing}` replaced with `''` so no raw placeholder reaches UI) and repeated tokens. Run RED first, then update `formatTemplate` minimal replacement function `/\{([a-zA-Z0-9_]+)\}/g` returning `values[key] === undefined ? '' : String(values[key])` and watch GREEN.

Run failing Go tests before JSON changes and record failure output.

- [x] **Step 2: Update JSON Ch.5 and Ch.6 and run schema tests GREEN.**

- Ch.5 `flows-prediction`:
  - Prompt: `Banks create deposits when they lend. What actually constrains how much credit they create and where it goes?`
  - Options: `They must first collect an equal amount of savers' deposits` (feedback: that is the fractional-reserve story already debunked), `Capital rules, settlement needs, profitability, and who banks choose to lend to` (correct), `Only a fixed legal cash quota set each January` (feedback: legal reserve requirement is 0% in the US since 2020 and most Western countries, though other constraints remain). `answer: 1`, no `missionId`.
  - Reveal text points to choosing where new credit goes.
  - Chart config: `from: 1997`, `to: 2011`, `series`, `overlay: "house-prices"`, `data` arrays moved verbatim from current `DATA` in `app.js` (length 15), all labels and templates above. Templates:
    - `captionTemplate`: `"At {year}, mortgage lending is {mortgage} ({mortgageDelta} since 1997) while business lending is {business} ({businessDelta}). New credit is flowing mainly into property."`
    - `pricesCaptionTemplate`: `"At {year}: mortgage index {mortgage} ({mortgageDelta}), house-price index {prices} ({priceDelta}), business index {business} ({businessDelta}). More money chasing similar homes pushes prices up."`
  - Move summary paragraph after chart with `afterPrediction` and rewrite so it adds the personal housing/renting consequence rather than repeating the caption verbatim (`"For someone trying to buy a first home, the chart is not an abstraction. Your parents could buy at 24; at 30, you are still renting in a market shaped by where credit went. The rules changed and nobody told you."` or similarly plain copy preserving source attribution).
- Ch.6 `fix-prediction`:
  - Prompt: `If both loans create deposits the same way, why do big banks so often prefer large property loans over small-business loans?`
  - Options: `Business loans never create deposits` (wrong), `Property deals offer steadier collateral and big deals spread underwriting effort over far more dollars` (correct, hedged per video framing), `Central-bank law forbids business lending above $50,000` (wrong). `answer: 1`.
  - Presets: `{ id: "existing-house", label: "All $1M to existing housing", share: 0 }`, `{ id: "split", label: "Split $500k / $500k", share: 50 }`, `{ id: "small-business", label: "All $1M to small business", share: 100 }`.
  - Scenario fields keep original `label`, `tone`, `points` and add `incentive` strings explaining bank risk/effort per deal and add dynamic indicator label strings in config (`pricePressureLabel`, `illustrativeJobsLabel`, `fullAmountNote`, `allocationLabel`, `businessShareLabel`, `scenarioNote`). Add `srStatusTemplate` for polite summary.

Run Go and Node tests to confirm green.

- [x] **Step 3: Implement chart template and controller, test browser behavior and responsive layout.**

SVG requirements:
- Keep no `<template>` inside `<svg>` comment.
- Bind `ref="svg"` on `<svg>`, remove fixed `viewBox` attribute (set in `updateGeometry()` via `$refs.svg.setAttribute('viewBox', ...)` after init/resize), bind grid lines and y labels with `:x1`, `:x2`, `:y1`, `:y2`, `:x`, `:y` as existing, three x labels from/mid/to positioned with `x(0)`, `x((n-1)/2)`, `x(n-1)` and for compact use integer index for midpoint `x(Math.floor((n-1)/2))`.
- Draw progressive paths using `linePath(series[0].data.slice(0, idx + 1))` and same for business and optional prices; transition `d` is not broadly animatable so do not claim path morph animation, update immediately on slider step and use CSS opacity for draw-in. Remove `stroke-dashoffset` path-length draw complexity or apply initial reveal cleanly; progressive path updates work immediately and reliably. Respect reduced motion (all instant).
- Cursor `<line>` at `x(idx)` and literal `<circle>` points for mortgage, business, and prices (`x-show` for prices circle bound overlay) with accessible `<title>`? SVG has overall `role="img"` and `:aria-label` dynamic string summarizing current values (`aria-label` on `<svg>` bound to `ariaSummary` config template).
- Above chart inside card, render three `.chart__kpi` cards (Mortgage amber, Business green, Prices ink with `x-show="overlay"` and a toggle hint card when hidden? Only render/show Prices when overlay is on and leave 2 cards otherwise via CSS grid auto-fit). Each KPI shows label, big value, and delta vs 1997 (`+180` or `0`).
- Controls below SVG:
  - Label + range `<input type="range" :min="from" :max="to" step="1" :value="year" @input="setYear($event.target.value)">` and `<output>` bound `year`. Use `:value` plus `@input` (not `x-model` number lag) and update smoothly.
  - Preset buttons for `from`, `mid` (2004), `to` (2011) generated with literal 3 buttons or non-SVG `<template x-for="yr in yearPresets">` (outside SVG safe). Add getter `yearPresets` `[from, Math.round((from+to)/2), to]`.
  - Play/Pause button (`@click="play()"` text `playing ? pauseLabel : playLabel`, `:aria-pressed="playing"`).
  - Overlay toggle button (`aria-pressed="overlay"`, text uses `overlayShowLabel`/`overlayHideLabel`).
- Caption `<p class="chart__caption" aria-live="polite">` shows `caption` (`promptCaption` when `year === from` and not playing, otherwise computed template with current and delta values, signed with explicit `+` for positive deltas). Once `setYear` reaches `to` (via slider, preset, or play completion), call `completeMission('money-flows')`. Pause timer when reaching `to`. Remove M1 overlay mission hook.

Compact geometry:
- `ResizeObserver` on `this.$el` (root `.chart`) sets `compact = width < 560`.
- `viewW` compact ? 340 : 720; `viewH` compact ? 230 : 330; `leftPad` compact ? 34 : 44; `rightPad` compact ? 16 : 24; `topPad` 18; `bottomPad` compact ? 32 : 34; `ymax` 300. All SVG font sizes via CSS classes `.chart__tick` `font-size: 14px` (scales ~0.8 at 280px width giving ~11px text). CSS `.chart__svg { width:100%; min-width:0; height:auto; display:block; }` and `.chart__scroll { overflow: visible; }`.

Browser RED then GREEN checks:
- Before M4 code, pressing year range input does not exist. After implementation: at Ch.5 prediction reveal, chart shows 1997 baseline values and `promptCaption`, not conclusion. Moving range input to 2011 updates KPI values to 280/110 and prices to 240 once overlay toggled, updates conclusion caption, marks `money-flows` mastered, and never leaves `2011` offscreen. At 360px `.chart__scroll.scrollWidth <= clientWidth + 1`, SVG `viewBox` width is 340, `document.documentElement.scrollWidth <= innerWidth`, and chart KPI values visible without horizontal scroll. Play under emulated `prefers-reduced-motion: reduce` sets year to 2011 immediately with no interval. Normal Play advances year and Pause stops advancing after 1s.

- [x] **Step 4: Implement allocation flow template and controller, test two-click mastery.**

Markup:
- Split bar `.flow__bar` with housing segment width `houseShare%` and business segment width `businessShare%` (`data-tone` amber/green, labels visible above or legend below).
- Preset buttons loop over `presets` (HTML `<div>` not SVG so `template` safe): `@click="choosePreset(p)"`, `:aria-pressed="isPreset(p)"`.
- Range input business share 0..100 step 5 (`:value="businessShare"`, `@input="setShare($event.target.value)"`), label from config and `<output>` showing business percentage and housing percentage.
- Two `.flow__panel` cards looped over `scenarios`, always class `flow__panel` (no dim class), each with `scenarioView(s)`:
  - Amount allocated (`fmt(scenarioView(s).amount)`).
  - Dynamic line: house panel shows `pressureLabels[pressureKey]` next to `pricePressureLabel`; business panel shows `~illustrativeJobs` next to `illustrativeJobsLabel`.
  - `fullAmountNote` label above canonical `s.points` bullets so users know the three bullets describe putting the full $1M into that route while the bar/amount above reflects their allocation. This avoids presenting an unscaled bullet list as belonging to $500k.
  - Bank incentive box labeled `BANK INCENTIVE` with `s.incentive`.
- Short `<p class="sr-only" aria-live="polite" x-text="statusText">` summarizes allocation amounts, not all card text.
- `choosePreset(p)` sets share and if `p.id` matches a scenario ID marks `tested[p.id] = true`; `setShare(v)` updates share and marks scenario tested when `businessShare === 0` or `100`. `checkComplete()` calls `completeMission('the-fix')` only when `tested['existing-house'] && tested['small-business']`. Remove `.flow__idle` and `.flow__panel--dim` rules and unused `choose` toggle-to-null logic.

CDP checks:
- Initial state has two populated panels, no `awaiting your choice` text, and `the-fix` not yet mastered. Click housing preset then business preset (2 clicks): both buttons pressed states reflect current route, share reaches 0 then 100, amounts change $1M/$0 and $0/$1M, neither card becomes empty/dim, mission mastered after second click. Re-clicking active preset keeps outcome visible (never deselects). Moving slider to 50 updates amounts to $500,000 each and illustrative jobs to ~5. Prediction `fix-prediction` gates flow and paragraph until guessed or shown.

Run full Go, Node, vet, gofmt, and browser checks. Commit and push checkpoint 4 (`feat: make money flows and credit allocation explorable`).

---

### Task 5 (M5): Chapter 7 Transfer Mastery, Inline Replay, and Final Verification

**Files:**
- Modify: `content/chapters.json`
- Modify: `public/index.html`
- Modify: `public/js/app.js`
- Modify: `public/css/app.css`
- Modify: `tests/model.test.js`
- Modify: `content_test.go`
- Modify: `spec.md`
- Modify: `README.md`
- Modify: `DECISIONS.md`

**Interfaces:**
- Quiz config:
  ```json
  {
    "missionId": "the-takeaway",
    "title": "FINAL CHECK // THREE NEW CASES",
    "questions": [
      {
        "q": "Scenario question with new amount/context",
        "options": [{ "label": "Option", "feedback": "Specific clue when picked" }],
        "answer": 0,
        "why": "Sourced one-line principle shown after solve or reveal",
        "replayLabel": "Replay mechanism",
        "replay": { "kind": "create" }
      }
    ]
  }
  ```
  All three questions' `options` entries carry non-empty `label` and `feedback`. `answer` is an integer index. `replay.kind` is one of `create`, `repay`, `flows`.
- `quizCard(config)` uses store quiz methods. Local `replayOpen` map `{}` controls inline replay visibility. Methods/getters: `qState(qi)`, `pick(qi, oi)`, `reveal(qi)`, `resetQuestion(qi)`, `toggleReplay(qi)`, `optClass(qi, oi)`, `optionFeedback(qi)`, getters `score`, `firstTryScore`, `answered` (count of solved or revealed states), `complete` (`score === questions.length`), `verdict()`. `checkComplete()` after store mutations calls `completeMission(config.missionId || 'the-takeaway')` only when `complete` true.
- `mechanismReplay(config)` local `loan` (initialized via `BankingModel.initialLoanState()` then `transitionLoan(..., 'approve')` for `repay` mode so review starts with an active loan), `flowShare` (50), methods `act(action)`, `setFlowShare(v)`, `reset()`. Getters `view` (`BankingModel.loanView(this.loan, config)` with `principal` default 24000, `interest` default 1200 for review) and `allocation` (`allocationView(flowShare, config.amount || 1000000, 10)`). Never calls `$store.app.loanAction` or mission methods.

- [ ] **Step 1: Write failing Go quiz/replay schema tests and run RED.**
  - Ch.7 `quiz` block appears before the takeaway `paragraph` and `links`. `links` has no `afterPrediction`/`afterMission` gate.
  - `quiz.config.missionId === "the-takeaway"`, exactly 3 questions, no question string equal to Ch.1 prediction prompt, and all three questions do not use the old `10000` or fixed `$10,000` scenario (`q` strings must include new scenario context; assert first question contains `24,000` and second contains `6,000` and `1,200`).
  - Every question has >=3 option objects with distinct non-empty labels and non-empty unique feedback strings (assert feedback strings across options for a question are not all identical), valid `answer`, non-empty `why`, `replayLabel`, and valid `replay.kind` covering all three kinds `create`, `repay`, `flows` across the 3 questions.

Run `go test ./... -run TestTransferQuiz -v` and confirm RED.

- [ ] **Step 2: Update Chapter 7 JSON and reorder takeaway paragraph after quiz.**

Exact scenarios:
1. `A local bank approves a new $24,000 loan to a bakery. What appears on the banking system's books at that moment?`
   - Correct (`answer: 0`): `Loan assets rise by $24,000 and new deposit money rises by $24,000`.
   - Wrong 1: `$24,000 is moved out of other savers' deposit accounts` with feedback distinguishing transfer from creation (other savers' balances are not debited at loan approval).
   - Wrong 2: `Only cash in the bank vault increases by $24,000` with feedback noting physical cash is not what gets typed into a deposit account.
   - `replay.kind: "create"`, `principal: 24000`, `interest: 1200`.
2. `On that $24,000 bakery loan, the bakery repays $6,000 of principal and pays $1,200 of interest in the first year. Which entry is right?`
   - Correct (`answer: 2` so answer positions vary across quiz): `The $6,000 principal cancels matching loan and deposit entries; the $1,200 is bank interest income` (put at index 2).
   - Wrong 1: `The full $7,200 vanishes from the loan contract` feedback explains interest does not reduce principal and is bank income.
   - Wrong 2: `The $1,200 interest is destroyed while the $6,000 principal becomes bank profit` feedback flips the roles explicitly.
   - Set option array order `[wrong1, wrong2, correct]` and `answer: 2`. `replay.kind: "repay"`, `principal: 24000`, `interest: 1200`.
3. `Two banks each create $50,000 of deposit money. One lends to resell an existing house; the other lends for bakery ovens and hiring. Why do the effects differ?`
   - Correct (`answer: 1`): `Deposit creation works the same way, but the direction of credit changes price pressure, capacity, and jobs` (index 1).
   - Wrong 1: `Only the business loan creates money; the house loan moves existing deposits` feedback reiterates both create deposits and differ in allocation.
   - Wrong 2: `The house loan destroys money when the keys change hands` feedback distinguishes transfer/price effects from principal repayment deletion.
   - `answer: 1`, `replay.kind: "flows"`, `amount: 1000000` (or `50000` for scenario consistency; use `amount: 50000` and display formatted `$50,000` in flow review so numbers match the scenario!). `allocationView` works with any amount.

Move takeaway paragraph after quiz without gate, so quiz challenge precedes explicit takeaway explanation (closing ledger stays inside quiz completion). `links` stays last and always visible. Run Go schema test GREEN.

- [ ] **Step 3: Replace quiz controller/template and build `mechanismReplay`.**

Quiz card template requirements:
- Header `.quiz__title` uses `config.title` (`x-text="title"`), plus small live progress `<p class="quiz__progress" aria-live="polite">` showing `score + '/' + questions.length` correct and `firstTryScore` first-try.
- Each `.quiz__card` has classes `--correct` when solved and `--review` when wrong/revealed unresolved. Option buttons `:disabled="qState(qi).solved || qState(qi).revealed"`, `:class="optClass(qi, oi)"`, visible `<span>` tag for chosen wrong (`Your answer`) and correct (`Correct`) so color/strikethrough are not sole signals. No line-through on wrong answers.
- Feedback area:
  - `st.picked !== null` shows `optionFeedback(qi)` inside a `<p class="quiz__clue">`.
  - When `st.revealed` (correct or explicit reveal) show `q.why` in `.quiz__why`.
  - When wrong (`st.picked !== null && !st.solved && !st.revealed`): buttons `Try again` (`resetQuestion(qi)`) and `Show answer` (`reveal(qi)`). Inline replay renders open automatically.
  - When explicit reveal and not solved (`st.revealed && !st.solved`): button `Try it yourself` (`resetQuestion(qi)`) and replay toggle.
  - When solved: small `Replay mechanism` button toggles inline replay for extra practice.
  - Always before any reveal show a quiet text button `Show answer` so no question is a dead end.
- Inline replay container inside question card: `<div class="replay" x-show="isReplayOpen(qi)" x-data="mechanismReplay(q.replay)" x-transition.opacity.duration.200ms>` with three `x-if` branches on `config.kind`:
  - `create` and `repay`: compact two-column mini rows (`Loan asset` and `Public deposits`) with signed net amounts and strike class when `view.principalDeleted`, separate interest income line shown only when `view.interestIncome > 0`, and primary contextual action button:
    - create mode button label/action derived from phase: idle `Approve` -> `approve`, approved `Spend at a seller` -> `spend`, spent/others `Reset review loan` -> local reset to idle (not global). Labels in `q.replay` config fields (`approveLabel`, `spendLabel`, `resetLabel`, `repayLabel`, `interestLabel`) so all copy in JSON. Include these fields in Go schema validation.
    - repay mode starts active (`loan` initialized `{phase:'approved'}`), primary Repay principal -> `repay-principal`, then Pay interest -> `pay-interest`, then Reset review loan -> local reset to `approved`. Also show plain note that review state is local.
  - `flows`: two preset buttons using config labels (`housingLabel`, `businessLabel`) setting share 0 or 100, plus two side-by-side mini rows with allocated `$` amounts and business illustrative jobs from `allocation`, labeled illustrative.

Store quiz methods in `app.js` wrap `BankingModel.pickPrediction`, `revealPrediction`, `resetPrediction` with immutable `this.quiz = { ...this.quiz, [qi]: next }` and `saveProgress()`. Restore/sanitize quiz states via M1 `sanitizeProgress` and validate in `ensureQuiz(count)` against each question's option counts via `ensureQuizForQuestions(questions)` called in `quizCard.init()` (pass optionCounts array so out-of-range `picked` resets). Extend `sanitizeProgress` tests if needed for quiz map validation (M1 already sanitizes quiz same as predictions; test one corrupt quiz entry in Node first then add support if missing).

Verdict logic (`verdict()`):
- `score === n`: use `'- you can operate and transfer the mechanism now.'`
- `score === n - 1`: `'- one mechanism left. Replay it inline and try again.'`
- otherwise `'- use the clues and inline ledgers to master each case.'`
Final box visible when `answered === questions.length` or `complete`? Show a progress/mastery summary box once `complete` with celebratory stamp `LEDGER RECONCILED // 8 CHAPTER MECHANISMS`, current score, first-try count, and closing ledger line. If all answered via reveal but not all solved, show a non-blocking summary panel above cards with counts and hint to master remaining cards, without hiding links. Keep final `quiz__final` shown when `complete` for clear reward.

Remove old quiz verdict strings with em dash, remove `.quiz__opt--wrong` line-through rule and add `.quiz__opt--correct` etc consistent with prediction. Add CSS for `.replay`, `.replay__grid`, `.replay__flow`, `.quiz__card` state borders, `.quiz__actions` flex wrap, and `x-if` blocks styling.

- [ ] **Step 4: Run Chapter 7 browser tests before docs.**
  - Fresh load: Q1 first option wrong or choose explicit wrong index deterministically (Q1 wrong is index 1). Verify wrong pick shows Q1 option-1-specific feedback, correct option index 0 does NOT get `--correct`, options remain enabled, inline replay opens (`display` not `none`), and `the-takeaway` not mastered.
  - In Q1 replay click Approve then Spend: review ledger changes independently and shared `store('app').loan.phase` remains unchanged (assert via `Alpine.store('app').loan` in CDP main world).
  - Click another option correct in Q1 without reset: `solved` true, score 1, why shown, options lock. Open `Replay mechanism` toggle on solved card still works.
  - Test Q2 wrong option -> `repay` inline replay: click Repay principal and assert interest income remains hidden; click Pay interest and assert it appears.
  - Test Q3 `Show answer` -> why visible, `solved` false, score does not count it; click `Try it yourself`, choose correct -> score updates and `firstTryScore` does not falsely increment.
  - Master all 3 -> `quiz__final` visible, `the-takeaway` mission mastered. Reload page -> persisted `completed`, loan, predictions, and quiz states restore without errors; Reset clears all and returns scrollable chapters still functional.
  - Inject corrupt `localStorage` JSON (`"{bad"`) and valid JSON with `__proto__` / invalid loan phase / huge attempts, reload both times: page renders all 8 chapters, no uncaught page errors, mission state falls back safely.

- [ ] **Step 5: Update `spec.md`, `README.md`, and `DECISIONS.md` to match the shipped product.**

In `spec.md`:
- Bump version note to `0.2 - 2026-12-22 guided missions revision` and status approved/implemented.
- §1 experience principles add predict-before-explain, recoverable predictions, one shared loan across Ch.3-4, mastery tracked separately from scroll progress.
- §2 goals update 4 set-pieces + quiz wording to guided mission shell, reusable predictions, shared loan lifecycle, interactive chart/allocation, transfer quiz with inline replay.
- §7 schema example add `prediction`, `afterPrediction`, `afterMission`, shared `taccount` config notes, option objects `{label, feedback}`. Note `store('app')` owns mission, loan, prediction, quiz state and optional versioned localStorage only (still no backend/analytics/accounts).
- §8 update keyboard navigation to `j`/`k` only (ArrowUp/ArrowDown reserved for native scroll and widget controls), rail mastery checkmarks, and mission HUD.
- §9 update Ch.0-7 interactive descriptions and acceptance criteria to exact implemented behavior, including Ch.1 reveal-timed 5-second legibility, Ch.3/4 shared loan carryover and two-step repayment, Ch.5 year scrub/play compact view, Ch.6 both outcomes visible with <=2 preset comparison, and Ch.7 transfer mastery plus inline replay.
- §11 component inventory update states/contracts for store fields, `prediction`, shared `tAccount`, `comic`, `lendingChart`, `flowDiagram`, `quizCard`, `mechanismReplay`, `typewriter`.
- §12 budgets update our CSS+JS measurement target <=120KB gz and localStorage privacy note; §13 test commands add `node --test tests/model.test.js` and content-schema tests.

In `README.md`:
- Update feature map and What's inside, keyboard controls (`j`/`k`, arrows native/widget-specific), localStorage persistence with Reset and no tracking, test command `node --test tests/model.test.js` alongside `go test ./...` and `go vet ./...`, and file layout including `model.js`, `tests/model.test.js`, `content_test.go`.

In `DECISIONS.md`:
- Check off implemented Ch.3 capital/profitability footnote and ratio-bar touch reveal items with a short note pointing to M3/M2 commits or current code.
- Keep owner decisions (repo name, deploy target, visit counter), transcript/fact verification (84% source and BoE verbatim quote), and human QA items unchecked unless genuinely verified by human. Do not mark human screen-reader or slow-3G QA complete based on automation.

- [ ] **Step 6: Full automated, responsive, accessibility, and production verification.**

Run unit/handler/lint checks:

```bash
gofmt -w main.go main_test.go content_test.go
go vet ./...
go test ./... -v
node --test tests/model.test.js
git diff --check
```

Run comprehensive CDP suite in headless Chrome against live `-dev` server on 8080:
- **Console/page errors**: capture `Runtime.exceptionThrown` and `Log.entryAdded` error events across full session; assert zero application errors (ignore network favicon 404 if browser requests it, better check whether favicon is requested and confirm none in page).
- **Complete mission pass**: from clean localStorage, solve/operate all eight missions through real DOM buttons/sliders (not direct store mutation except setup inspection) and assert rail mastered count reaches 8/8, all 8 dots have visible checks, final reconciliation panel appears, reload preserves 8/8, Reset returns to 0/8.
- **Keyboard-only pass**:
  - Tab reaches prediction options, Show answer, ledger buttons, myth active face only (inactive face never receives focus across 30 Tab presses), chart range/presets/toggles, flow slider/presets, quiz options/replays, further reading.
  - ArrowDown on focused flow preset button does not jump chapter or scroll away leaving focus offscreen; pressing Space/Enter activates it.
  - `j` and `k` from body move one chapter, update active rail, and focus target heading. Editable `<input>` focus plus ArrowDown changes slider normally without chapter jump.
- **Reduced-motion pass**: CDP `Emulation.setEmulatedMedia` features `[{name:'prefers-reduced-motion', value:'reduce'}]`, reload; typewriter completes immediately on intersect (or Skip control finishes instantly), Play chart jumps to 2011, computed styles for `.block` transition duration ~0s, smooth behavior auto.
- **Viewport checks**:
  - 360x800 at Ch.1, Ch.3, Ch.4, Ch.5, Ch.6, Ch.7: `document.documentElement.scrollWidth <= innerWidth`, chart `scrollWidth <= clientWidth + 1` and compact `viewBox` starts `0 0 340`, both ledger columns' text contained in cards, buttons have >=40px heights (range inputs excepted), all interactive controls reachable and clickable. Capture and inspect screenshots.
  - 1024x800: `.rail__label` hidden, no element rect overlap between rail and visible text; capture screenshot and inspect.
  - 1629x984: `.tacct` and `.chart` wide blocks measure ~960px wide, labels wrap cleanly or stay concise; capture screenshots of shared loan approved/spent/repaid and flow comparison.

Run embedded production build and smoke test (do not touch the user's `-dev` process on 8080):
- Build to scratch (`go build -o "$JCODE_SCRATCH_DIR/banking-review/banking-walkthrough" .`).
- Run binary from a different working directory without `-dev` and with `PORT=8091` in background, verify `/`, `/static/js/model.js`, `/static/js/app.js`, `/static/css/app.css`, `/api/chapters`, `/healthz` return 200, revalidation returns 304 with ETag, unknown route returns 404. Open `http://localhost:8091` in headless Chrome once and confirm 8 chapters render and a mission works from embedded assets. Kill only the 8091 test binary via PID and verify port closed.
- Measure gzipped bytes of our own CSS + `app.js` + `model.js` using `gzip -c` sum; verify `< 120 * 1024` bytes and record actual measured byte count for README/final report. Also measure Alpine + Intersect gzipped and report total, confirming zero webfont/image requests.

- [ ] **Step 7: Commit and push checkpoint 5.**

```bash
git status --short
git diff --check
gofmt -l . # must print nothing
go vet ./... && go test ./... && node --test tests/model.test.js
git add content/chapters.json public/index.html public/js/app.js public/css/app.css tests/model.test.js content_test.go spec.md README.md DECISIONS.md
git commit -m "feat: add transfer mastery with inline mechanism replay"
git push origin main
git status --short --branch
git rev-parse HEAD origin/main
```

## Self-Review Notes for Plan

- Spec coverage: shared loan model (M1 model + M3 UI), non-blocking predictions (M1 reducer + M2/M4/M5 placements), rail mastery separate from scroll (M1), localStorage validation/reset (M1), layout/rail/keyboard/inert fixes (M1), touch ratio note (M2), typewriter replay accuracy (M2), chart year exploration and compact SVG (M4), both flow outcomes and <=2 preset comparison (M4), transfer quiz with inline replay (M5), spec/docs sync and production checks (M5).
- Placeholder scan: run a Python line scan that skips shell command lines and reports unfinished marker strings in either doc.
- Type consistency check: `loanView` store helper is explicitly added in Task 3 and used by `tAccount`; `loanAction` exists in Task 1 and used in Tasks 3 and M5 local review intentionally uses `transitionLoan` locally; `formatTemplate` behavior on missing keys is defined in Task 4 and used by chart; prediction/quiz reducers share exact four arguments `(state, index, answer, optionCount)` and store wrappers accept matching parameters. `isWideBlock` includes `prediction` and all set-pieces and excludes copy/stat/quote.
