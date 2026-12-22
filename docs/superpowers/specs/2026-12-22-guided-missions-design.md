# Guided Missions Design

## Status and approval

The owner selected Option A (connected guided missions) on 2026-12-22 and directed immediate implementation with a commit and push after each small milestone. This document records that approved direction. Execution proceeds inline on `main` and pushes each checkpoint to `origin/main`, per the owner's explicit instruction.

## Product intent

Turn the existing eight-chapter scrollytelling explainer into one connected investigation at First Demo Bank. A curious non-economist should repeatedly predict what the banking machine will do, operate the mechanism, compare the result with their prediction, understand the specific reason, and carry one loan's state forward.

The experience keeps the approved v1 boundaries:

- One continuous scroll through eight chapters, roughly 10 minutes start to finish.
- Chapter navigation stays open. No account, backend database, analytics, build step, webfont, external image, or new JavaScript dependency.
- Reading is never gated permanently. Every answer gate has an immediate `Show answer` path, and all chapters remain reachable by rail, anchor, or `j`/`k`.
- Go stdlib serves static assets and JSON. Alpine 3, hand-rolled CSS, and inline SVG drive the UI.
- Sober dark-ledger tone. No XP, levels, lives, streaks, timers, leaderboards, lock icons on chapters, or casino rewards.

## Learning and game loop

Every chapter has an observable mission condition and a before/after learning beat:

| Chapter | Predict or decide | Operate and observe | Mission mastered when | Answer access without solving |
|---|---|---|---|---|
| 0 Hook | Name the researcher and mechanism after the terminal scene plays | Correct prediction or `Show answer` reveals sourced explanation and quote below the terminal | Correct prediction on researcher and mechanism | `Show answer` |
| 1 Money kinds | Guess who creates most money before creator copy | Correct prediction or `Show answer` reveals 84% survey note, creator stat, paragraph, and ratio bar; ratio legend stays interactive | Correct poll prediction | `Show answer` |
| 2 Myth | Predict the deposit-interest implication | Flip textbook card to debunk it; inactive face is inert; interest-rate evidence follows | Card debunked once | `Show answer` on prediction, one click on card |
| 3 Machine | Record what the loan approval does to both sides | Shared banking-system loan ledger and deposit-location strip run idle to approved to spent | Shared loan reaches `spent` | Hypothesis is optional; Approve works at any time |
| 4 Delete Key | Record what principal repayment deletes | Same loan repays $10,000 principal, then separately pays $2,000 interest; interactive 4-panel analogy | Shared loan reaches `repaid` (principal deleted and interest paid) | Setup path for direct arrivals; Reset always available |
| 5 Money flows | Predict what constrains credit creation and direction | Play or scrub 1997 to 2011, jump years, overlay prices, compare index values | Chart reaches 2011 through slider, preset, or Play | `Show answer` and year buttons |
| 6 The Fix | Predict why banks prefer large or property loans | Slider and presets allocate $1M between existing housing and small business; both outcome panels and bank incentives stay visible | Both routes tested by presets or slider extremes | `Show answer` and both panels always populated |
| 7 Takeaway | Three new transfer scenarios with new amounts | Per-option clues, retry without lockout, inline mechanism replay, first-try and current mastery shown | All 3 transfer questions answered correctly | Per-question `Show answer`, plus always-visible further reading |

Rail dots gain a non-color-only check mark and accessible status when a mission is mastered. A compact top-right ledger HUD shows `Missions mastered N/8` and a `Reset` button. The existing 2px top line remains pixel scroll progress, clearly separated from mastery. Mission state, shared loan state, chapter prediction states, and quiz states persist in `localStorage` under one versioned key with a full reset.

## Shared loan model and accounting view

A pure state machine in `public/js/model.js` owns transitions. `Alpine.store('app')` holds one `loan` state object used by both Chapter 3 and Chapter 4.

### Loan state

```js
{ phase: 'idle' | 'approved' | 'spent' | 'principalRepaid' | 'repaid', repayFrom: null | 'approved' | 'spent' }
```

Actions:

- `approve`: `idle -> approved`.
- `spend`: `approved -> spent`.
- `repay-principal`: `approved` or `spent -> principalRepaid`, recording `repayFrom`.
- `pay-interest`: `principalRepaid -> repaid`.
- `back`: reverses one valid step (`principalRepaid` returns to `repayFrom`; `repaid` returns to `principalRepaid`).
- `reset`: returns to `idle`.

Invalid transitions return the unchanged state.

### Derived values

`loanView(state, config)` derives values from `phase` and configured `principal`, `interest`, and `years`:

- `showEntries`: false only in `idle`.
- `principalDeleted`: true in `principalRepaid` and `repaid`.
- `loanOnBooks`: principal when `approved` or `spent`, otherwise 0.
- `assetDelta` and `liabilityDelta`: principal when `approved` or `spent`, otherwise 0.
- `depositMoneyCreated`: same as `assetDelta` and labeled `Net deposit money created by this loan`.
- `interestIncome`: configured interest only in `repaid`, otherwise 0.
- `borrowerDeposit`: principal in `approved`, otherwise 0.
- `sellerDeposit`: principal in `spent`, otherwise 0.

### Labels and conceptual precision

The two-column centerpiece is explicitly labeled as changes to the **banking system** caused by this loan, not a single bank's unchanged balance sheet:

- Left column (`Assets`): loans on banks' books.
- Right column (`Liabilities`): deposit money in public accounts.

During `approved`, both columns show +principal. During `spent`, the aggregate banking system still has +principal loan assets and +principal public deposits. A separate `Where the deposit sits now` strip shows the borrower's account at $0 and the seller's account at +principal, with a note that First Demo Bank's deposit moved and reserves settled between banks while the loan stayed on First Demo Bank's books. This avoids listing a moved-out deposit as First Demo Bank's liability.

During `principalRepaid`, the original +principal entries strike through and fade, current net change on both sides reads $0, and interest income remains $0. Only the next explicit `Pay interest` action reveals the bank income box. Interest is described as bank income earned from borrower payments, separate from principal cancellation. No unsourced claim is made that paying interest has zero monetary or balance-sheet effects elsewhere.

A compact setup banner appears in Chapter 4 if a visitor arrives while `loan.phase` is `idle`. It states that no shared loan is active and offers `Approve the $10,000 loan first` in place or `Review approval in Chapter 3`. When `approved` in Chapter 4, a secondary `Spend deposit at a seller` action lets visitors reproduce spending before repayment.

A visible footnote states that this is a simplified one-loan view and banks remain constrained by capital rules, settlement needs, and profitability. Source tags remain inline.

## Prediction model

`model.js` also provides pure, reusable prediction reducers:

- State: `{ picked: number|null, attempts: number, firstTry: boolean|null, solved: boolean, revealed: boolean }`.
- Wrong pick: sets `picked` to the chosen option, increments `attempts`, sets `firstTry` to false on attempt 1, and leaves `revealed` and `solved` false. Therefore the correct option is not highlighted and gated answer blocks stay hidden. Option-specific feedback is shown and all options remain enabled.
- Correct pick: sets `solved` and `revealed` true, increments `attempts`, records `firstTry` if this is attempt 1, and reveals explanation and sibling `afterPrediction` blocks.
- `revealPrediction`: explicit `Show answer`. Sets `picked` to `answer` and `revealed` true, leaves `solved` false and `firstTry` unchanged. It reveals all reading content without awarding mission mastery.
- `resetPrediction`: clears `picked`, `solved`, and `revealed` while preserving `attempts` and `firstTry`. A `Try it yourself` control after `Show answer` lets a learner earn mastery honestly.

Option objects in `chapters.json` have `{ label, feedback }`. Wrong options get amber borders and a visible `Your prediction` tag, never a misleading color-only signal or a strike through a hypothesis. Correct answers use a check mark and text label.

## Interactive set-pieces

### Ratio bar

Keep the animated 97/3 bar and hover/focus/tap definitions. Make legend items real buttons with keyboard focus and adequate touch height. Place it after the Chapter 1 prediction with `afterPrediction` so its animation rewards the guess. Update `spec.md` Ch.1 acceptance wording from five seconds after chapter entry to five seconds after guess or answer reveal.

### Myth card

Render one card with front and back faces. Inactive face gets `inert`, `tabindex="-1"`, `aria-hidden="true"`, and disabled pointer events. Put `reality` inside the back face instead of an always-visible side panel. First flip to the debunk side marks `the-myth` complete and reveals the deposit-rate paragraph via `afterMission`.

### Chart

Move the illustrative series arrays into `chapters.json`. Replace passive draw plus overlay-only behavior with:

- Year range input from 1997 to 2011, labeled with the current year.
- Year preset buttons for 1997, 2004, and 2011.
- Play/Pause control that steps annually, stops at 2011, and jumps straight to 2011 under `prefers-reduced-motion`.
- Progressive paths through the selected year plus cursor line and points, avoiding `<template>` inside `<svg>`.
- House-price overlay toggle.
- KPI cards above the chart with current numeric values and changes since 1997, so values never depend on tiny SVG labels.
- `viewBox` and geometry switch to a compact 340x230 layout when the chart container is under 560px. Remove the 540px `min-width` and horizontal pan requirement. Put three year ticks inside bounds and omit SVG end labels in favor of the labeled KPI cards.
- Prompt caption before exploration. Computed conclusion caption only after the selected year advances, formatted from a JSON template via a pure `formatTemplate` helper.

### Credit allocation

Replace mutually exclusive/deselecting flow cards with:

- Split flow bar proportional to housing and business shares.
- Three preset buttons from JSON: all housing, 50/50 split, all business.
- Accessible range slider for business share 0 to 100 in steps of 5.
- Both scenario cards always visible and populated. Each shows its allocated dollar amount, proportional bar, dynamic illustrative indicator, canonical full-$1M bullet points from config, and bank-incentive explanation from config.
- Illustrative dynamic jobs use `Math.round(config.jobsPerMillion * businessShare / 100)` and are labeled illustrative and linearly scaled. Price pressure uses qualitative keys mapped to JSON labels (`high`, `medium`, `low`), avoiding false numeric precision.
- Two route presets or visiting both slider extremes complete the mission, satisfying <=2 interactions for core comparison. Clicking a preset never deselects into an empty state.

### Transfer quiz and inline replay

Chapter 7 comes before the takeaway paragraph so transfer questions precede the full takeaway copy. Questions use new amounts and contexts:

1. A $24,000 bakery loan and balance-sheet creation.
2. $6,000 principal plus $1,200 interest on that loan and what is cancelled versus earned.
3. Two equal-sized credit flows into existing housing versus business capacity.

The quiz reuses the prediction reducer per question and stores its states in `store('app').quiz`. Wrong picks show chosen-option feedback, keep options live, and automatically open an inline `mechanismReplay` card. Explicit reveal shows the answer and offers `Try it yourself`. Solved cards offer an optional `Replay mechanism` toggle.

`mechanismReplay` has three small local modes using pure model helpers and never overwrites the shared story loan:

- `create`: Approve and Spend a configured review loan, showing both sides and deposit movement.
- `repay`: Separate Repay principal and Pay interest actions on a review loan.
- `flows`: Preset or slider allocation between housing and business outcomes.

Final summary shows current correct score (`score/3`), first-try predictions, mission verdict, mechanism review controls, and the closing `YOUR TIME -> STORED -> devalued?` ledger. Further reading is outside the mastery gate and always visible.

## Layout, navigation, and accessibility fixes

- Keep prose at 68ch while letting interactive `.block--wide` elements center up to 960px without colliding with the rail. Use horizontal viewport-aware widths and keep transform-based centering separate from Alpine's `translate` reveal property.
- Hide rail text labels below 1181px so labels cannot overlap chapter copy. Keep dots visible with 56px+ clear outer gutters on wide blocks until the rail itself hides at 640px.
- Remove global ArrowUp/ArrowDown chapter interception. Keep `j`/`k` for chapter jumps, ignore editable targets and modifier keys, and move focus to the target heading during keyboard chapter jumps so focus never stays offscreen.
- Deep links and chapter jumps account for fixed progress/HUD chrome with `scroll-margin-top`.
- Interactive text controls use minimum 40px height where compact and 44px where primary touch controls, visible `:focus-visible` outlines, icon plus text feedback, and polite live regions limited to short status messages rather than entire changing panels.
- All new user-facing mission copy, option feedback, hypothesis feedback, chart captions/templates, flow incentives, and replay labels live in `content/chapters.json`.

## Persistence and security boundaries

Use one `localStorage` key, `banking-demo-missions-v1`, storing `{ version: 1, completed, loan, predictions, quiz }`.

All reads pass through `sanitizeProgress` in `model.js` before entering Alpine state:

- Require `version === 1` and plain object containers.
- Filter completed chapter keys to known chapter IDs once chapters load; only boolean `true` values survive.
- Allow only the five loan phases and consistent `repayFrom` values.
- Bound integer fields (`attempts`, `picked`) and booleans. Reject prediction entries whose `picked` is invalid while `revealed` or `solved`.
- Ignore reserved object keys (`__proto__`, `constructor`, `prototype`).
- Wrap JSON parsing and storage writes in `try/catch`. Corrupt or unavailable storage never prevents the walkthrough from loading.

A Reset button clears persisted state, mission completions, predictions, quiz answers, and shared loan state after an explicit user click. Replay/reset inside a simulator resets only the loan phase, not mastered rail checks.

## Testing and verification

- Node built-in test runner (`node --test tests/model.test.js`) tests pure state machines, reducers, sanitization, formatting, wide-block classification, and allocation math. No npm packages.
- Go `httptest` and content-schema tests validate script ordering, chapter/block contracts, option feedback completeness, valid answers, chart data lengths, quiz review configs, and source strings. `go vet` and `gofmt` remain clean.
- A temporary CDP harness outside the repo drives real Chrome and the Firefox browser bridge against `localhost:8080`. Each milestone verifies behavior, screenshots desktop/mobile states, and checks console/page errors.
- Final milestone also verifies embedded production build on an alternate port, ETag and static routes, keyboard-only paths, reduced motion, 360px mobile without horizontal page or chart scroll, 1024px tablet without rail overlap, desktop 960px set-pieces, and payload budget (<120KB gz for our CSS/JS).

## Checkpoints and push contract

Each checkpoint ends with tests green, a browser verification of its real behavior, a focused commit, and `git push origin main`:

0. Design and implementation plan docs.
1. M1 pure state model, mission store/persistence, rail/HUD, generic prediction component, keyboard/flip-card/layout guardrails.
2. M2 Chapters 0-2 predict-before-reveal and component fixes.
3. M3 Chapters 3-4 shared loan lifecycle and interactive analogy.
4. M4 Chapters 5-6 time exploration and credit allocation.
5. M5 Chapter 7 transfer mastery with inline replay, spec/README/DECISIONS updates, and full production verification.
