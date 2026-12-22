# How Banking Really Works — Interactive Walkthrough
## Product & Architecture Spec

| | |
|---|---|
| **Status** | Approved and implemented (guided missions) |
| **Version** | 0.2 - 2026-12-22 guided missions revision |
| **Format** | Single-page scrollytelling website |
| **Visual direction** | Dark ledger / terminal |
| **Stack** | Go (stdlib only) + Alpine.js + hand-rolled CSS/SVG |
| **Source material** | "If you Don't Understand CREDIT, You Don't Understand Money" — LITTLE BIT BETTER, 16:48, 2026-07-04 (https://www.youtube.com/watch?v=yon5fqz6-v8). Full transcript stored at `work/banking-walkthrough/transcript-source.txt` |

---

## 1. Product overview

A guided, chapter-based scroll mission experience that teaches a general audience how money is created and destroyed in a modern banking system: banks create deposits when they lend, principal repayment deletes deposit money, interest is separate bank income, and the *direction* of credit shapes housing prices and the real economy.

**Experience principles**
1. **Predict before explain.** Key claims (who creates money, deposit scarcity, credit constraints, bank incentives) open with a prediction the learner commits to before reading the answer.
2. **Recoverable predictions and honest reveal.** Wrong guesses give option-specific clues and never lock options. `Show answer` always opens reading and widgets immediately, but never awards mastery.
3. **The user operates the machine.** Key mechanics (approving, spending, repaying principal, paying interest, scrubbing time, routing credit) are things the user *does*.
4. **One shared loan across Chapters 3 and 4.** The loan created and spent in Chapter 3 is the exact loan carried into Chapter 4 repayment via `store('app').loan`.
5. **Mastery is separate from scroll progress.** Scroll progress is a 2px bar; mission mastery lives in `completed` on the store, renders as rail checkmarks and an `N/8` HUD count, and is never awarded by revealing answers.
6. **Every claim has a face and every case has a source.** Named sources (Bank of England 2014, Werner 2014, NEF) appear inline where claims land, and new Ch.7 cases cite the principle after solve or reveal.

**Audience:** curious non-economists. Tone: revelatory, plain-spoken, factual, sober dark ledger. No XP, levels, lives, streaks, timers, leaderboards, accounts, or locked chapters.

## 2. Goals / non-goals

**Goals**
- One continuous scroll through 8 chapters inside a reusable guided mission shell (`Predict -> Act -> Observe -> Explain -> Carry forward`).
- Reusable store-backed `prediction` cards with wrong-answer clues, retry, `Show answer`, and `Try it yourself`.
- One shared loan lifecycle across creation and repayment with non-blocking hypotheses and explicit capital/settlement caveats.
- Interactive time exploration on the lending chart and two-route allocation exploration where both outcomes stay populated.
- Three new transfer scenarios in Chapter 7 with inline local mechanism replay for remediation.
- Deployable as a **single Go binary** with all assets embedded.
- Pure, Node-testable domain logic in `public/js/model.js` and Go schema tests for user-facing JSON configs.

**Non-goals**
- No backend database, accounts, comments, CMS, or server-side progress storage.
- No frontend build step (no npm/bundler); Alpine 3 and Intersect are vendored locally.
- No game-reward mechanics: no XP, levels, streaks, lives, countdown timers, or leaderboards.
- No analytics/tracking (optional local visit counter remains an owner decision only).
- English only.

## 3. Stack decision record

| Decision | Choice | Why | Rejected alternatives |
|---|---|---|---|
| UI reactivity | **Alpine.js 3** (+ Intersect plugin) | Local UI state is all we need (reveals, steps, quiz). One script tag, declarative in HTML, zero build. | React/Vue (build step, overkill); htmx (server-roundtrip model doesn't fit animations) |
| Backend | **Go stdlib**: `net/http`, `embed`, `encoding/json` | Site needs no backend logic → perfect low-stakes Go learning surface. Single binary via `go:embed`. | chi/gin (framework hides the stdlib you want to learn); Node (no learning goal there) |
| Styling | **Hand-rolled CSS** w/ custom properties | Bespoke "dark ledger" look; keeps stack minimal; no purge/build needed. | Tailwind (build step, generic look) |
| Diagrams/charts | **Inline SVG + CSS transitions**, driven by Alpine state | T-accounts and flow arrows are SVG-native; one small line chart doesn't justify D3. | D3/Chart.js (weight); canvas (worse a11y) |
| Fonts | System stacks only (`ui-monospace` for ledger figures) | Zero download, instant paint, keeps budget. | Webfonts (optional later, ≤1) |

## 4. Architecture

```
┌─────────────┐      GET /              ┌──────────────────────────────┐
│   Browser    │ ──────────────────────▶ │  Go server (single binary)    │
│              │ ◀────────────────────── │  • go:embed public/ content/  │
│  index.html  │   static HTML/CSS/JS    │  • /api/chapters → JSON       │
│  Alpine.js   │ ──────────────────────▶ │  • ETag + timeouts +          │
│  fetches     │   GET /api/chapters     │    graceful shutdown          │
│  chapters    │ ◀────────────────────── │                               │
│  .json       │                         └──────────────────────────────┘
└─────────────┘
```

- The Go server is the single-binary runtime for both static assets and `GET /api/chapters` (read from `go:embed` or disk in `-dev`). The frontend fetches `/api/chapters` at boot and renders once loaded.
- **Dev mode** flag (`-dev`): serve from disk instead of embed for live editing.

## 5. Repository layout

```
banking-walkthrough/
├── go.mod
├── main.go                 # server: embed FS, routes, ETag, timeouts, shutdown
├── main_test.go            # handler smoke tests (httptest) and ETag 304
├── content_test.go         # per-chapter schema and mission script order tests
├── content/
│   └── chapters.json       # ui labels, chapter copy, prediction and widget configs
├── public/
│   ├── index.html          # semantic sections + Alpine templates + literal SVG
│   ├── css/app.css         # Dark Ledger tokens + mission/set-piece/quiz styles
│   └── js/
│       ├── model.js        # pure BankingModel UMD (browser global + Node exports)
│       ├── app.js          # Alpine store('app'), keyboard guardrails, components
│       └── vendor/
│           ├── alpine.min.js
│           └── alpine-intersect.min.js
├── tests/
│   └── model.test.js       # Node node:test unit tests for model.js
├── docs/superpowers/
│   ├── specs/2026-12-22-guided-missions-design.md
│   └── plans/2026-12-22-guided-missions.md
├── DECISIONS.md            # owner decisions, fact checks, human QA checklist
└── README.md               # run, test, controls, persistence, payload numbers
```

## 6. Server contract

| Route | Serves | Notes |
|---|---|---|
| `GET /` | `public/index.html` | `text/html; charset=utf-8` |
| `GET /static/*` | `public/*` | production `Cache-Control: public, max-age=31536000, immutable`; `-dev` `no-store` |
| `GET /api/chapters` | `content/chapters.json` | content-hash `ETag`; `Cache-Control: no-cache`; `If-None-Match` returns `304` |
| `GET /healthz` | `200 ok` JSON | liveness probe |
| anything else | `404` | Go 1.22+ pattern mux `GET /{$}` exact root |

- Config via env: `PORT` (default `8080`); `-dev` flag serves `public/` and `content/` from disk instead of embedded FS.
- `http.Server` with read (5s), write (10s), and idle (60s) timeouts; `signal.NotifyContext` graceful shutdown with a 10s drain window.
- The server exposes only `GET` routes above. There is no `POST /api/visit`, no session cookie, and no server-side persistence.

## 7. Content pipeline - `chapters.json` schema

All user-facing copy, labels, prediction options, captions, and numeric series live in `content/chapters.json` so editing copy never touches markup or JS string literals. A root `ui` object provides shared labels (`missionsLabel`, `resetLabel`, `masteredSuffix`, `notMasteredSuffix`, `showAnswerLabel`, `retryLabel`, `practiceLabel`, `predictedTag`, `answerTag`, `statusReady`, `statusWrong`, `statusSolved`, `statusRevealed`, `mythBackLabel`, `panelPrefix`, `introLabel`, `chapterPrefix`).

Root and chapter block shape:

```jsonc
{
  "ui": { "missionsLabel": "Missions mastered", "showAnswerLabel": "Show answer" },
  "chapters": [
    {
      "id": "the-machine",          // anchor id and mission key
      "order": 4,
      "kicker": "CHAPTER 03 // THE MACHINE",
      "title": "The Machine",
      "lede": "Short chapter hook.",
      "source": "Bank of England, 2014",
      "blocks": [
        {
          "type": "prediction",
          "config": {
            "id": "kinds-prediction",   // key in store.predictions
            "missionId": "three-kinds", // optional: present only when solving prediction owns mastery
            "kicker": "POLL // YOUR GUESS FIRST",
            "prompt": "...",
            "options": [{ "label": "...", "feedback": "Option-specific clue" }],
            "answer": 2,                 // integer index into options
            "revealLabel": "Show answer",
            "revealText": "Shown after solve or Show answer"
          }
        },
        {
          "type": "ratioBar",
          "afterPrediction": "kinds-prediction", // hidden until prediction solved OR explicitly revealed
          "config": { "idleNote": "...", "segments": [ /* ... */ ] }
        },
        {
          "type": "paragraph",
          "afterMission": "the-myth",   // optional: hidden until mission completed; omitted on most copy
          "text": "..."
        },
        {
          "type": "taccount",
          "config": {
            "mode": "create",            // or "repay" in Ch.4; identical principal/interest/years
            "principal": 10000, "interest": 2000, "years": 5,
            "hypothesis": { "prompt": "...", "options": [{ "label": "...", "feedback": "...", "matches": true }] },
            "captions": { "idle": "...", "approved": "...", "spent": "...", "principalRepaid": "...", "repaid": "..." },
            "footnote": "BoE 2014, capital requirements, settlement, and profitability caveat..."
          }
        }
      ]
    }
  ]
}
```

Widget `config` contracts enforced by `content_test.go`:
- `taccount` (Ch.3 `create`, Ch.4 `repay`): matching numeric `principal`, `interest`, `years`; aggregate column labels, location labels and `settlementNote`, money meter labels, button labels, `captions` for all 5 phases, `hypothesis` with exactly one `matches: true` option, and `footnote` mentioning capital, profit, and Bank of England. `taccount` blocks and their explanation paragraphs are ungated (`afterPrediction` and `afterMission` absent).
- `comic` (Ch.4): `title`, `panels` (4 strings), `prevLabel`, `nextLabel`, `panelLabels` array matching `panels.length`.
- `chart` (Ch.5): `from` (1997), `to` (2011), `data` object with `mortgage`, `business`, `prices` numeric arrays of length `to - from + 1` (15), and non-empty labels/templates (`playLabel`, `pauseLabel`, `scrubLabel`, `overlayShowLabel`, `overlayHideLabel`, `presetYearsLabel`, `promptCaption`, `captionTemplate`, `pricesCaptionTemplate`, `ariaTemplate`, `ariaPricesSuffix`, `deltaLabelTemplate`). Templates use `{year}`, `{baseYear}`, `{mortgage}`, `{mortgageDelta}`, `{business}`, `{businessDelta}`, `{prices}`, `{priceDelta}` substituted by `BankingModel.formatTemplate`.
- `flow` (Ch.6): `amount` (1000000), `jobsPerMillion` (10), initial `businessShare` (50), `presets` (3 items with `id`, `label`, `share`: `existing-house` 0, `split` 50, `small-business` 100), `pressureLabels` (`high`, `medium`, `low`), `scenarios` (2 items with `id`, `label`, `tone`, `side` `housing`/`business`, `points` >=3, `incentive`), and label/template strings (`shareOutputTemplate`, `srStatusTemplate`, `fullAmountNote`, `completeNote`, etc.).
- `quiz` (Ch.7): `missionId: "the-takeaway"`, `title`, option tag labels, progress/final/partial templates, and exactly 3 `questions` (`q`, `options` >=3 `{label, feedback}` objects, `answer`, `why`, `replayLabel`, `replay`). `replay.kind` is `create`, `repay`, or `flows` and carries its own amounts and button/row labels (`principal: 24000, interest: 1200` for loans; `amount: 50000` for flows).

### Ownership of state

- `Alpine.store('app')` owns durable mission state: `chapters`, `ui`, `completed` (`{chapterId: true}`), `loan` (`{phase, repayFrom}`), `predictions` (`{id: state}`), and `quiz` (`{"0": state, ...}` where state is `{picked, attempts, firstTry, solved, revealed}`). `masteredCount` and `activeShortLabel` are derived getters.
- Store methods are the only mutators for mission/loan/prediction/quiz state (`loanAction`, `completeMission`, `pickPrediction`/`revealPrediction`/`resetPrediction`, `pickQuiz`/`revealQuiz`/`resetQuiz`, `ensurePrediction`, `ensureQuiz`) and call `saveProgress()`.
- Component-local non-mission state stays local: `tAccount` hypothesis index and auto timer; `lendingChart` `year`, `overlay`, `playing`, `compact`, `drawn`; `flowDiagram` `businessShare` and `tested` map; `comic.active`; `quizCard.replayOpen`; `mechanismReplay` local loan and `flowShare` (never touches store `loan` or missions).
- Persistence is browser `localStorage` key `banking-demo-missions-v1` with `version: 1` only. `BankingModel.sanitizeProgress` validates version, known chapter IDs, safe key patterns, reserved prototype keys, loan phase/repayFrom allowlists, integer `picked` bounds, and clamps `attempts` to `0..100`; `ensureQuiz`/`ensurePrediction` additionally reset out-of-range restored picks against live option counts. HUD `Reset` removes the localStorage key, clears store state, and dispatches `banking:reset` so local component state resets too.

`app.js` fetches `/api/chapters` once at store `init()`, stores chapters in `Alpine.store('app')`, and renders blocks with outer `<template x-for>` plus per-type `<template x-if>`.

## 8. Scrollytelling, chrome, and keyboard system

- **Left progress rail** (desktop >1180px labels available as solid hover/focus tooltips; slim dot strip at smaller widths; hidden <=900px): 8 dots with active glow and green checkmarks once `completed[id]` is true. Accessible link names include mastered/not-yet-mastered suffix; `.rail__summary` shows `N/8`.
- **Opaque mission top bar** (`position: fixed`, height 42px, solid `--bg` and hairline border): 2px phosphor scroll-progress line sits above it; bar left shows current chapter tag (`CH. 01` or `INTRO`) via `activeShortLabel`, right shows `Missions mastered N/8` and `Reset`. Opaque bar prevents text-on-text collision as content scrolls beneath.
- **Keyboard chapter navigation:** only `j` and `k` jump one chapter forward/back (`goToChapter(id, true)`), scrolling to the chapter and focusing `.chapter__title` (`tabindex="-1"`). Shortcuts are ignored with modifier keys (`ctrl`, `meta`, `alt`), `event.repeat`, and when the event target is an `input`, `textarea`, `select`, or contenteditable element. `ArrowUp` and `ArrowDown` are never hijacked: they perform native page scroll and native range-slider adjustment. Rail clicks and `j`/`k` update `location.hash` via `history.replaceState`.
- **Reveal pattern:** `.block` starts with subtle fade/translate and gains `.is-revealed` on `x-intersect.once.threshold.1`; `:data-gated` blocks (`afterPrediction`/`afterMission`) and any `:focus-within` block render `opacity: 1` immediately (`:focus-within` also sets `transition: none`) so keyboard focus can never land inside an invisible block. Outer visibility is controlled by `blockVisible(block)` plus `x-show` with a 250ms opacity transition (`blockVisible` evaluates `afterPrediction` and `afterMission` gates and `x-show` applies the resulting display). Outer `.block` uses `:data-wide` and `:data-gated` attributes rather than `:class` so `x-intersect`'s manual `is-revealed` class is preserved.
- **Wide set-pieces:** `.block[data-wide="true"]` is centered at `width: min(var(--setpiece-w), calc(100vw - 30rem))` (960px on desktop), `calc(100vw - 7rem)` below 1180px, and `calc(100vw - 2rem)` below 640px. Wide types: `typewriter`, `ratioBar`, `prediction`, `mythcards`, `taccount`, `comic`, `chart`, `flow`, `timeline`, `quiz`. Narrow prose (`paragraph`, `quote`, `stat`, `links`) stays 68ch.
- **Flip card focus safety:** myth front and back faces bind `inert` property, `:tabindex` (`0` active, `-1` inactive), and `:aria-hidden` so hidden face controls never receive focus.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` sets transitions/animations to `0.01ms` and `.block` opacity to 1; JS `reducedMotion()` also switches `scrollIntoView` to `auto` and makes typewriter and chart Play finish immediately.

## 9. Chapter specs (implemented v0.2)

All narrative beats derive from the source video and cited literature; factual claims carry sources per §15. Reading and widget use are never locked behind mastery: `afterPrediction` opens on correct guess **or** explicit `Show answer`, and `Show answer` never sets `solved` or `completed`.

### Ch.0 - The Hook ("the-hook", mission `the-hook`)
- **Interactive:** `typewriter` first (non-button terminal container, real footer button toggling `config.skipLabel` "Skip typing" while typing and `config.replayLabel` "Replay scene" once done; replay resets typed lines and restarts; `destroy()` clears timer; reduced motion finishes immediately). Second block is `hook-prediction` (`id: "hook-prediction"`, `answer: 1`, `missionId: "the-hook"`). All following explanatory paragraphs and BoE/Werner quote blocks have `afterPrediction: "hook-prediction"`.
- **Acceptance:** `Skip typing` and `Replay scene` are keyboard buttons inside an accessible terminal (no fake `role="button"` container); explanation and attribution blocks are hidden before `hook-prediction` is solved or revealed and appear afterward; `Show answer` reveals them without marking `the-hook` mastered.

### Ch.1 - Three Kinds of Money (`three-kinds`)
- **Interactive:** `kinds-prediction` is the first block (`answer: 2` Commercial banks, `missionId: "three-kinds"`); options are Government / Central bank / Commercial banks with specific non-revealing wrong feedback. `revealText` carries the 84% survey note ("84% of ~1,000 people surveyed..."). `ratioBar` (97% bank money vs 3% cash with `idleNote` and tap-pinnable legend buttons with `aria-pressed`), creator `stat`, and explanatory paragraph all have `afterPrediction: "kinds-prediction"`. Legacy `poll` block, component, and CSS are removed.
- **Acceptance:** creator copy, 84% note, `stat`, and ratio bar are hidden before prediction solve/reveal; after reveal the 97/3 split is legible well within 5 seconds of reveal (measured ~0.83-0.93s in headless Chrome across runs); wrong guesses keep all options enabled and do not reveal the answer; `Show answer` reveals everything with `completed['three-kinds']` still false; `Try it yourself` re-gates and solving earns mastery; tapping legend buttons pins notes after `mouseleave`.

### Ch.2 - The Myth: Fractional Reserve (`the-myth`)
- **Interactive:** `myth-prediction` (`answer: 1` high interest under scarcity, no `missionId`) is first and gates `mythcards` (`afterPrediction: "myth-prediction"`). Single-card flip: front holds textbook chain steps and `frontTag`/`frontHint`/`stampText` ("OUTDATED"); back holds `backTag`, `debunk`, `truthTag`, `reality`, and `backHint`. The 10-15% vs ~0% deposit-interest paragraph has `afterMission: "the-myth"`.
- **Acceptance:** myth card is hidden before `myth-prediction` solve/reveal; before flip, back face is `inert`, `tabindex="-1"`, `aria-hidden="true"` and rate paragraph is hidden and `the-myth` unmastered; flipping brings back face out of `inert` (front goes `inert`), reveals `reality` inside the card, shows the interest-rate paragraph, and masters `the-myth`.

### Ch.3 - The Machine (`the-machine`, mission `the-machine`)
- **Interactive:** `tAccount` (`mode: "create"`, `principal: 10000`, `interest: 2000`, `years: 5`) is block 0 (ungated), followed immediately by an ungated explanatory paragraph, then the `0%` reserve stat and BoE quote (all ungated).
  - Aggregate ledger header `BANKING SYSTEM // CHANGE FROM THIS LOAN`, columns `LOANS ON BANK BOOKS` and `DEPOSIT MONEY IN PUBLIC ACCOUNTS`, each with entry row when active and equal net-change footer (`fmtSigned(view.assetDelta) === fmtSigned(view.liabilityDelta)`).
  - Deposit-location strip (`approved`/`spent`) shows borrower vs seller balances and `settlementNote` at `spent` explaining bank-to-bank settlement and that the loan stays on First Demo Bank's books.
  - Money-created meter (`moneyStockLabel`, signed `depositMoneyCreated`) and non-blocking hypothesis box (`tested` when `phase !== 'idle'`, tag `Prediction matched`/`Prediction differed` + option feedback, `Change prediction` button; ledger buttons never disabled by hypothesis).
  - Controls: `Back` (`transitionLoan` `back`), contextual primary (`approveLabel` -> `spendLabel` -> `carryLabel` "Carry this loan to Chapter 4"), `Auto create`/`Pause` (auto stops at `spent`; reduced-motion Auto runs approve+spend immediately; manual actions and `destroy()` stop timer), and `Reset loan` (`reset` loan only).
- **Acceptance:** approving creates `+$10,000` on both sides and meter `+$10,000` without mastering `the-machine`; spending moves borrower `$10,000` -> `$0` and seller `$0` -> `$10,000` while aggregate nets and meter stay `+$10,000`, caption states it moved not destroyed, and `the-machine` becomes mastered; Back and `Reset loan` keep earned mastery; `Carry` scrolls to `#the-delete-key` and focuses Ch.4 primary button (focus remains after smooth scroll settles); hypothesis never blocks actions and tests against outcome.

### Ch.4 - The Delete Key (`the-delete-key`, mission `the-delete-key`)
- **Interactive:** `tAccount` (`mode: "repay"`, same amounts) bound to the **same** `$store.app.loan` (no local step state). Order: `taccount` -> user-driven `comic` -> ungated concluding paragraph.
  - Ch.4 hypothesis is untested until `view.principalDeleted`.
  - Idle setup banner (`setupNote`) offers in-place `setupApproveLabel` (`act('approve')`) and `reviewCreateLabel` (`goTo('the-machine', '.tacct')` scrolling to Ch.3 and focusing its enabled primary without changing loan). Primary in repay idle is also `setupApproveLabel`.
  - `approved` primary is `repayPrincipalLabel` and secondary `spendFirstLabel` runs `act('spend')` in place (earning Ch.3 mastery legitimately if user spends the loan); `spent` primary also repays principal.
  - `repay-principal` -> `principalRepaid`: both entries get `.tacct__entry--deleted` and line-through on original `+$10,000`, aria-labels include `moneyDeletedTag` ("Principal cancelled"), both nets `$0`, meter `$0` with `.money-meter--deleted`, hypothesis verdict shown, interest box still hidden, `the-delete-key` **not** yet mastered.
  - `pay-interest` -> `repaid`: `BANK INTEREST EARNED` box appears with `+$2,000` and `interestNote`; `the-delete-key` mastered. Primary becomes `replayLabel` ("Replay repayment from approval": local `reset` then `approve` via store) distinct from `Reset loan` (`act('reset')` to idle).
  - `comic` (`Alpine.data('comic')`): step `01 / 04`, progress bar, active stage card (`comic__stage--final` on panel 4), 4 numbered real buttons with `panelLabels` and `aria-pressed`, Prev/Next buttons with config labels and disabled bounds. Never auto-reveals via scroll only.
- **Acceptance:** loan carried from Ch.3 `spent` displays unchanged in Ch.4 without reset; one principal click deletes entries and meter to `$0` with no interest box and no Ch.4 mastery; interest click reveals `+$2,000` income and masters Ch.4; clean direct entry to Ch.4 shows setup banner and in-place approve works; loan-only Reset leaves both mission checkmarks intact.

### Ch.5 - Where the Money Flows (`money-flows`)
- **Interactive:** `flows-prediction` (`id: "flows-prediction"`, `answer: 1`, no `missionId`) first gates `chart` and summary paragraph (`afterPrediction: "flows-prediction"`). Prediction copy asks what constrains credit creation and direction (not fractional-reserve scarcity); options carry specific feedback and reveal text points to allocation.
- `lendingChart` (`Alpine.data('lendingChart')`): local `year` (starts `from` = 1997), `overlay` (false), `playing`, `drawn`, `compact`; `init()`/`destroy()` manage `ResizeObserver` (window resize fallback) on root `.chart` updating `viewBox` via `$refs.svg.setAttribute`. Desktop `viewBox` `0 0 720 330`; when container width `<560px` `compact` uses `viewBox` `0 0 340 230` (`leftPad` 34, `rightPad` 16, `topPad` 18, `bottomPad` 32 vs desktop 44/24/18/34, `ymax` 300).
  - SVG uses literal elements only (no `<template>` in `<svg>`): 4 y grid lines and labels (`0/100/200/300`), 3 x year labels (`from` anchored `start`, `mid` anchored `middle` at `x(midIndex)`, `to` anchored `end` at `x(n - 1)` so 2011 stays inside SVG), cursor `<line>` at `x(idx)`, progressive paths `linePath(slice(0, idx + 1))` for mortgage/business/prices (prices `x-show="overlay"`), and literal `<circle>` points for current values. Dynamic `:aria-label` summarizes current year and values.
  - Three `.chart__kpi` cards (Mortgage amber, Business green, Prices shown only when `overlay`) show current index and signed delta vs 1997 (`+180`, `0`, etc) plus `deltaLabel` (`since 1997`).
  - Controls: year range input (`:value="year"`, `@input="setYear"`, min/max/step 1) with `<output>` year, three preset buttons `[from, round((from+to)/2), to]` = `1997, 2004, 2011` with `aria-pressed`, Play/Pause button (`play()` toggles; 450ms interval; stops automatically at `to`; reduced motion jumps straight to `to`), and overlay toggle (`toggleOverlay()` only flips `overlay`).
  - `caption` is `promptCaption` at `year === from && !playing`, otherwise `pricesCaptionTemplate` (when overlay on) or `captionTemplate` formatted with signed deltas. Reaching `to` (2011) via slider, preset, or Play calls `pause()` and `completeMission('money-flows')`. `banking:reset` pauses and resets year/overlay.
- **Acceptance:** chart hidden before `flows-prediction` solve/reveal; at 1997 baseline KPIs are 100/100, Prices KPI hidden, prompt caption shown, `money-flows` unmastered; toggling overlay alone does not master it; scrubbing to 2011 shows 280/110 (and 240 prices when overlay on), deltas `+180`, `+10` (`+140` prices), formatted conclusion caption, `money-flows` mastered, and visible 1997/2011 axis labels; Play advances and Pause stops timer; reduced-motion Play sets 2011 immediately; at 360px `.chart__scroll.scrollWidth <= clientWidth + 1`, `viewBox` starts `0 0 340`, `document.documentElement.scrollWidth <= innerWidth`.

### Ch.6 - The Fix: Point the Firehose (`the-fix`, mission `the-fix`)
- **Interactive:** `fix-prediction` (`id: "fix-prediction"`, `answer: 1`, no `missionId`) first gates `flow`, the bank-incentive paragraph (`flow` immediately followed by paragraph), and the `timeline` block (`afterPrediction: "fix-prediction"` on all three).
- `flowDiagram` (`Alpine.data('flowDiagram')`): local `businessShare` (initial `config.businessShare` = 50) and `tested` (`{}` scenarioId -> true). `scenarioView(s)` combines `BankingModel.allocationView(businessShare, amount, jobsPerMillion)` with scenario `side` so allocated amount is `houseAmount` or `businessAmount`, indicator is `pressureLabels[pressureKey]` (housing) or `~illustrativeJobs` (business), plus `incentive`.
  - Split bar (`houseShare%` amber, `businessShare%` green), share legend, 3 preset buttons (`presets` with `data-preset-id`, `aria-pressed="isPreset(p)"`), and range slider `0..100` step 5 with `<output>` `shareOutput` and visible `scenarioNote` explaining two-extreme mastery.
  - Two `.flow__panel` cards are always rendered with class `flow__panel` only (never dimmed, never empty, no "awaiting" placeholder): allocated amount (`data-panel-amount`), dynamic metric (`data-metric-val`), `fullAmountNote` clarifying canonical bullets describe full $1M, always-visible `s.points` bullets, and labeled `BANK INCENTIVE` box (`incentiveLabel` + `s.incentive`).
  - `choosePreset(p)` sets share and marks `tested[p.id] = true` when `p.id` matches a scenario ID; `setShare(v)` clamps 0..100 and marks `existing-house` at share 0 and `small-business` at share 100. `checkComplete()` completes `the-fix` only when both `tested['existing-house']` and `tested['small-business']` are true, showing `completeNote` and a polite `<p class="sr-only" aria-live="polite">` allocation summary. Presets never toggle off to null. Global `banking:reset` restores initial share and clears `tested`.
- **Acceptance:** initial 50/50 state shows two populated panels at `$500,000` each, `~5` business jobs, all bullets visible, `the-fix` unmastered; clicking housing preset then business preset masters `the-fix` on the 2nd click (`$0/$1M` then `$1M/$0` swapped amounts as appropriate), and re-clicking the active preset never deselects; slider to 50 shows `$500,000`/`$500,000` and `~5`; slider 0 then 100 also masters `the-fix`; mobile 360px stacks panels without horizontal overflow and with 44px+ buttons.

### Ch.7 - The Takeaway: Money Is Stored Time (`the-takeaway`, mission `the-takeaway`)
- **Block order (all ungated):** `quiz` -> takeaway `paragraph` (stored-time and purchasing-power explanation) -> `links` (`links` last with no `afterPrediction` or `afterMission`).
- **Quiz config:** `missionId: "the-takeaway"`, `title` `FINAL CHECK // THREE NEW CASES`, 3 new transfer questions (no repeat of Ch.1 poll or old recap strings):
  1. New $24,000 bakery loan approval (`answer: 0`: loan assets and new deposit money both rise $24,000), `replay.kind: "create"`, `principal: 24000, interest: 1200`.
  2. Repaying $6,000 principal plus $1,200 interest (`answer: 2` with wrong options at indices 0 and 1), `replay.kind: "repay"`, `principal: 24000, interest: 1200`.
  3. $50,000 loan to resell existing house vs bakery ovens/hiring (`answer: 1`), `replay.kind: "flows"`, `amount: 50000`.
- **`quizCard` (`Alpine.data('quizCard')`)**: uses store quiz state only (`init()` calls `ensureQuiz(count, optionCounts)` once, never in render getters). Local state is `replayOpen` map.
  - Header shows `config.title` and polite live `progressText` (`{score}/{total} solved - {firstTry} on first try`).
  - Cards carry `quiz__card--correct` when solved and `quiz__card--review` when wrong or explicitly revealed unsolved. Options lock (`disabled`) only when `solved || revealed`. Correct styling (`quiz__opt--correct` + `Correct` tag from `correctLabel`) is applied **only** when `st.revealed` is true; wrong pick gets `quiz__opt--wrong` (amber border, **no line-through**) + `Your answer` tag (`yourAnswerLabel`) without revealing correct option.
  - Feedback: wrong state shows `optionFeedback(qi)` in `.quiz__clue`; revealed or solved state shows sourced `q.why` in `.quiz__why`.
  - Actions: `Try again` (`ui.retryLabel` -> `resetQuestion(qi)`) when wrong; single quiet `Show answer` (`ui.showAnswerLabel` -> `reveal(qi)`) whenever `!solved && !revealed`; `Try it yourself` (`ui.practiceLabel` -> `resetQuestion(qi)`) when `revealed && !solved`; `replayLabel` toggle (`toggleReplay`, `aria-expanded`) always available. Auto-open inline replay on wrong via `isReplayOpen(qi)` derived default unless explicitly toggled.
  - `score` counts solved questions, `firstTryScore` counts solved with `firstTry === true`, `answered` counts solved-or-revealed, `complete` is `score === questions.length`. `checkComplete()` runs after store mutations and completes `config.missionId` (`the-takeaway`) **only** when `complete` is true. `quiz__final` shows only when `complete` (stamp `finalTag`, score, `verdict()` string, first-try score, closing `finalLine`). When all questions are solved-or-revealed but `!complete`, non-blocking `partialTemplate` summary shows above cards and `links` remain visible below.
- **`mechanismReplay` (`Alpine.data('mechanismReplay')`)**: local `loan` (`initialLoanState()` for create; `transitionLoan(initial, 'approve')` active loan for repay), local `flowShare` (initial 50), `view` via `BankingModel.loanView`, `allocation` via `BankingModel.allocationView`, `act`, `primary`, `setFlowShare`, `reset`. Never calls `$store.app.loanAction` or mission methods.
  - `create` branch: two mini net rows (`assetLabel`/`depositLabel`, `data-replay-net` signed `+$24,000` or `$0`, `replay__row--deleted` on deletion), interest line hidden until `interestIncome > 0`, contextual primary (`Approve` -> `Spend` -> `Reset` to local idle) and local `Reset review`, plus `localNote`.
  - `repay` branch: starts at local `approved`, `Repay principal` strikes/cancels principal to `$0` net with interest still hidden and `the-takeaway` unaffected, then `Pay interest` reveals `+$1,200` bank interest income, then `Reset review` returns to active `approved`.
  - `flows` branch: housing (`share 0`) and business (`share 100`) preset buttons and two allocated `$` rows for the `$50,000` pool plus illustrative jobs and `localNote`.
- **Model honesty rule:** `BankingModel.resetPrediction` marks any reset from an unsolved `revealed` state with `firstTry: false` and `attempts >= 1` so post-`Show answer` practice can still earn `solved` mastery (and chapter mission on Ch.0/Ch.1) but never inflates first-try counts.
- **Acceptance:** covered by `m5` browser checks: wrong Q1 shows option-1 clue, leaves options enabled, hides correct tag/class, opens replay; Q1 replay and shared store loan phases move independently; Q2 replay hides interest at principalRepaid and shows `+$1,200` at repaid; Q3 Show answer -> Try it yourself -> correct gives `score` without increasing `firstTryScore`; all 3 solved shows `quiz__final` and masters `the-takeaway`; all-revealed shows partial summary and keeps links visible; reload restores `completed`, `loan`, `predictions`, and `quiz`; HUD Reset clears all; corrupt `localStorage` (`{bad` JSON or `__proto__`/invalid phase/huge attempts) reloads safely with 8 chapters and zero page errors.

## 10. Design system — "Dark Ledger"

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0A0E0D` | page background |
| `--surface` | `#111715` | cards, ledger panels |
| `--ink` | `#E8EDE9` | body text |
| `--muted` | `#8FA39A` | secondary text |
| `--green` | `#3DDC84` | assets, profit, correct answers, progress |
| `--amber` | `#F5B942` | liabilities, warnings, mortgage series |
| `--red` | `#E5594C` | money destruction, strikethroughs |

- **Type:** prose in system sans; all figures, ledger entries, kickers in `ui-monospace`. Chapter kicker format: `CHAPTER 04 // THE MACHINE`.
- **Motifs:** ledger rules (1px hairlines), paired entries always highlighted together, phosphor glow (`text-shadow`) on key numbers only, subtle scanline/noise overlay on hero, strikethrough + fade for destroyed money.
- **Layout:** max content width 68ch; set-pieces full-width up to 960px; sections separated by generous vertical space + a hairline ledger rule.

## 11. Alpine component inventory

All mission-critical domain transitions live in pure `window.BankingModel` (`public/js/model.js`) and are called by store or pure local components.

| Component | Owned state | Store interaction and contract |
|---|---|---|
| `store('app')` | `chapters`, `ui`, `completed`, `loan`, `predictions`, `quiz`, `active`, `activeIndex`, `progress` | Loads `/api/chapters`, sanitizes/restores and saves `banking-demo-missions-v1`; getters `masteredCount`, `activeShortLabel`; methods `completeMission`, `loanView`, `loanAction` (masters `the-machine` at `spent`, `the-delete-key` at `repaid`, saves, never locks reading), prediction/quiz methods, `blockVisible` (`afterPrediction` checks `predictionRevealed` = `solved || revealed`), `isWideBlock`, `goToChapter`, `step`, `reducedMotion`, `resetProgress` (dispatches `banking:reset`). |
| `progressRail` | none (reads store) | `go(id)` calls `goToChapter(id, false)`; template renders 8 dots, checkmarks, `railAria`, hover/focus labels. |
| `prediction(config)` | `config`, `id` | Reads `store.predictionState(id)`; `pick`, `reveal`, `reset` delegate to store; passes optional `config.missionId` to `pickPrediction` only so mastery comes from solving. `statusText`/`tagFor`/`optClass` use `ui` labels. |
| `typewriter(config)` | `lines`, `rendered`, `current`, `lineIdx`, `started`, `done`, `_timer` | Starts on `x-intersect`; `finish()` types full text instantly; `replay()` resets and restarts; `destroy()` clears timer; reduced motion finishes immediately. No mission hook (Ch.0 mastery is on `hook-prediction`). |
| `ratioBar(config)` | `hover`, `selected`, `shown` | `activeIndex` prefers hovered segment else selected; `note` formats label + note; `toggle(i)` pins/unpins on click/tap with `aria-pressed`; survives `mouseleave`. No mission hook. |
| `mythcards(config)` | `steps`, `debunk`, `reality`, `stamped`, `flipped` | `showBack()` flips and calls `completeMission('the-myth')`; `showFront()` returns to front; `resetCard()` resets local flip; `banking:reset` handled by `resetCard()` (unbinds mission state via store Reset). |
| `tAccount(config)` | `hypothesis` (local index/null), `autoplay` timer | Pure view over `$store.app.loanView(config)` (`view` getter) and `loanAction(action)`. Never keeps local `step`. Exposes `tested`, `hyp`, `caption`, `actionLabel`, `primary()`, `act()`, `goTo(id, selector)` (focuses target enabled primary with `preventScroll`), `toggleAuto()` (reduced motion immediate to spent), `pause()`, `onGlobalReset()`, `destroy()`. |
| `comic(config)` | `active` index | `currentPanel`, `isFirst`, `isLast`, `stepLabel` (`01 / 04`), `progressPct`, `select(i)`, `next()`, `prev()`. Local only; `banking:reset` resets `active = 0`. |
| `lendingChart(config)` | `year`, `overlay`, `drawn`, `playing`, `_timer`, `compact` | Getters `idx`, `viewW` (720/340), `viewH` (330/230), `leftPad`, `rightPad`, `topPad`, `bottomPad`, `currentValues`, `caption`, `ariaSummary`; methods `init()`, `updateGeometry()` (ResizeObserver), `destroy()`, `x(i)`, `y(v)`, `linePath(data)` (handles 1-point baseline), `setYear(v)` (masters `money-flows` at `to` and pauses), `play()`, `pause()`, `toggleOverlay()` (no mission hook). |
| `flowDiagram(config)` | `businessShare`, `tested` | `choosePreset(p)`, `isPreset(p)`, `setShare(v)`, `scenarioView(s)` (uses `BankingModel.allocationView`), `statusText`, `shareOutput`, `checkComplete()` (masters `the-fix` only after both extreme scenario IDs tested). Never deselects to null. |
| `quizCard(config)` | `replayOpen` map | Store quiz wrapper (`init` calls `ensureQuiz`, `pick`, `reveal`, `resetQuestion`, `toggleReplay`, `isReplayOpen`, `optClass` gated on `revealed`, `tagFor`, `optionFeedback`, `score`, `firstTryScore`, `answered`, `complete`, `verdict()`). `checkComplete()` masters `the-takeaway` only at `score === questions.length`. |
| `mechanismReplay(config)` | local `loan`, `flowShare` | Pure local `transitionLoan` and `allocationView` calls only. Methods `act`, `primary`, `setFlowShare`, `reset`; getters `view`, `allocation`, `primaryLabel`. Never touches store loan or missions. |

## 12. Accessibility, privacy, and performance budgets

- Semantic `<section>` chapters with real `<h2 class="chapter__title" tabindex="-1">` headings focused on chapter jump; every interactive control is a real `<button type="button">` or native `<input type="range">` or `<a>`. Interactive button heights are 44px or more across widgets.
- Inactive flip faces use `inert`, `tabindex="-1"`, and `aria-hidden`. Blocks with `:focus-within` force opacity 1 and no transition so keyboard focus is never invisible. Rail labels appear on hover/focus as opaque tooltips and never sit permanently over card text.
- `prefers-reduced-motion`: CSS transitions/animations ~0s, block opacity 1, JS instant typewriter, instant chart Play to 2011, and `auto` scroll behavior.
- Color contrast targets >= 4.5:1; correct/wrong/deleted states pair color with text tags (`Correct`, `Your answer`, `Principal cancelled`), strike class + aria-label, or border changes (never color alone and no strike-through on quiz wrong options).
- `aria-live="polite"` on short status regions only (chart caption, flow sr-only summary, quiz progress), keeping live announcements concise; hypothesis feedback sits outside the ledger caption live region.
- Budgets and measured payload (`gzip -c` per file, measured 2026-12-22; `gzip -c -9` gives 20,250 B own CSS+JS):
  - Our CSS + JS (`app.css` + `app.js` + `model.js`): budget `<= 120 * 1024` B gz (122,880 B); measured **20,396 B gz** (`8,524 + 9,078 + 2,794`) - pass.
  - Vendored Alpine + Intersect: measured **16,818 B gz** (`16,237 + 581`); combined CSS+JS + vendor total **37,214 B gz**. `index.html` is 7,943 B gz.
  - Zero webfont requests, zero image requests (inline SVG and CSS only). Lighthouse CLI score (target >= 95) is a budget target, not a measured result in this revision.
- Privacy: progress is stored only in browser `localStorage` (`banking-demo-missions-v1`, schema version 1) and sanitized on load. No cookies, analytics, accounts, external requests, or server storage. HUD `Reset` clears local storage and all in-memory mission state.

## 13. QA & testing

Automated checks that must pass before each guided-mission checkpoint commit:

```sh
gofmt -l .                         # must print nothing
go vet ./...
go test ./... -v                   # handler tests + content schema/order tests
node --test tests/model.test.js    # pure BankingModel unit tests
git diff --check
```

- `main_test.go` (`httptest`): `/` 200 HTML, `/static/css/app.css` 200, `/api/chapters` 200 valid JSON for 8 chapters and non-empty id/title/blocks, ETag present and `If-None-Match` revalidation `304`, `/healthz` 200, unknown path 404.
- `content_test.go` schema tests: `TestMissionScriptOrder` (`model.js` before `app.js` and served), `TestSharedUILabels` (`ui` keys non-empty via `/api/chapters`), `TestHookPredictionGating`, `TestKindsPredictionFirst`, `TestMythPredictionOrder`, `TestSharedLoanConfigs`, `TestFlowExplorationConfigs`, `TestTransferQuiz`. Prediction option checks enforce >=2-3 options, unique non-empty labels, non-empty feedback, valid integer `answer` index.
- `tests/model.test.js` (`node:test`): loan lifecycle and invalid transitions, `loanView`, prediction pick/reveal/reset (including post-reveal practice never earning first-try credit), `hypothesisFeedback` withheld until outcome, `allocationView`, `formatTemplate` (missing tokens, repeats, falsy values, prototype keys), `formatSignedCurrency`, `isWideBlock`, and `sanitizeProgress` (including quiz map, `__proto__`, clamps).
- Browser verification (headless Chrome via CDP against `-dev` on 8080 and the embedded production binary on 8091): complete 8/8 DOM-only mission pass, keyboard Tab/inert/Arrow/`j`/`k` checks, reduced-motion emulation, 360px / 1024px / 1629px layout checks with screenshots inspected, corrupt `localStorage` reloads, routes/statuses/ETag 304/404, and gzipped budget checks.
- Human-only QA (physical device keyboard feel, OS-level Reduce Motion, macOS screen reader/VoiceOver, slow-3G throttling) is tracked in `DECISIONS.md` §3 and is **not** marked complete by automation.

## 14. Guided-mission milestones (v0.2 numbering)

These guided-mission milestones supersede the v0.1 build-phase labels and are committed and pushed individually to `origin main`:

| # | Scope | Checkpoint commit |
|---|---|---|
| M1 | Pure model (`model.js`), Node tests, store mission/loan/prediction/quiz state + persistence, `j`/`k` guardrails, HUD/rail checkmarks, wide blocks, single-card myth inert | `feat: add mission state shell and interaction guardrails` |
| M2 | Ch.0-2 predictions before explanation, remove legacy poll, typewriter real Skip/Replay buttons, ratio tap-pinned legend | `feat: gate chapters 0-2 on predictions before explanation` |
| M3 | One shared loan across Ch.3-4 (`tAccount` over `store.loan`), hypothesis boxes, separate principal deletion and interest, user-driven comic, capital footnote | `feat: share one loan lifecycle across creation and repayment` |
| M4 | Ch.5 `flows-prediction` + explorable chart with JSON data and compact mobile viewBox; Ch.6 `fix-prediction` + always-populated two-route allocation with two-extreme mastery | `feat: make money flows and credit allocation explorable` |
| M5 | Ch.7 three transfer cases + store quiz + local `mechanismReplay`, post-reveal first-try fix, docs (`spec.md`, `README.md`, `DECISIONS.md`), full automated and production QA | `feat: add transfer mastery with inline mechanism replay` |

## 15. Facts & sources register

| Claim used on site | Source | Status |
|---|---|---|
| Banks create deposits when lending; "At that moment, money is created" | BoE Quarterly Bulletin 2014 Q1, *Money creation in the modern economy* (McLeay, Radia, Thomas) — quoted in video | Verified paper exists; quote to be re-checked verbatim in build |
| First empirical proof by Richard Werner in a small German bank | Werner (2014), *Can banks individually create money out of nothing?*, Int. Rev. of Financial Analysis (Raiffeisenbank Wildenberg study) | Verified paper exists; "first in history" kept as video framing |
| ~97% of money is commercial-bank money; cash <3% | *Where Does Money Come From?* (NEF, Ryan-Collins, Greenham, Werner, Jackson) — UK figures | Verified as UK-based; label "UK-style banking systems" |
| 84% believe government/central bank creates money (~1,000 surveyed) | Survey cited in video (likely ICM/Positive Money 2014) | Needs source confirmation in build |
| Reserve requirement is zero in most Western countries | e.g., US Fed reserve requirement = 0% since 2020-03-26; UK/EU practice | Verified; phrase "in most Western countries" kept |
| Business lending ~3x riskier than mortgage lending | As stated in video (risk-weight framing) | Keep attribution "per the video"; soften to "far riskier for the bank" |
| UK 1997–2011: mortgage lending exploded, business lending flat | Chart from *Where Does Money Come From?* | Recreate stylized; label "illustrative, after NEF/BoE data" |
| ~2/3 of jobs in advanced economies from SMEs | OECD SME employment share | Verified figure range (60–70%); keep "~2/3" |
| Deng 1978 Japan visit → thousands of small/local banks | Historical record (Oct 1978 visit); Werner's analysis of East Asian banking | Keep as narrative in video; attribute |

## 16. Risks & mitigations

- **Fact risk:** video simplifies bank mechanics (e.g., implying reserves or capital never constrain lending). Mitigated in product copy: Ch.3 hypothesis tests what constrains credit, simulator footnote explicitly names Bank of England (2014) plus capital requirements, settlement/liquidity needs, funding costs, credit risk, borrower demand, and profitability; Ch.5 prediction asks what constrains credit with capital/settlement/profitability option. Remaining verbatim-quote and survey-source risks stay open in `DECISIONS.md` §2.
- **False mastery or locked reading:** `Show answer` and `Try it yourself` paths are separated in `BankingModel` (`solved` vs `revealed`), post-reveal practice cannot earn false first-try credit, and unit tests assert both.
- **Shared state leakage in Ch.4 or inline replays:** shared loan lives only in `store.loan` (Ch.3-4 carryover verified in browser tests); Ch.7 `mechanismReplay` uses purely local model calls and browser tests assert `store.loan.phase` unchanged while replay advances.
- **Mobile set-piece overflow:** wide blocks use viewport-relative width formulas without fixed inner `min-width`, chart switches to compact `0 0 340 230` viewBox below 560px with `min-width: 0`, and 360px overflow checks run in headless Chrome.

## 17. Open questions for the owner (unchanged; tracked in `DECISIONS.md`)

1. Project/repo name: module `banking-walkthrough`, directory `banking-demo` - keep or rename?
2. Deploy target: VPS, Fly.io, or local `go run` only? (Single binary runs anywhere; nothing in the app depends on this choice.)
3. Optional `POST /api/visit` counter as a Go learning exercise: off and not implemented by default, keeping the server pure GET/static. Include or leave out?

Resolved during v0.2: Ch.1 legacy mini-poll is removed in favor of `kinds-prediction` gating the ratio bar, 84% reveal copy, and creator stat. Guided mission design and plan live in `docs/superpowers/specs/2026-12-22-guided-missions-design.md` and `docs/superpowers/plans/2026-12-22-guided-missions.md`.
