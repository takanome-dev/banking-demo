# How Banking Really Works — Interactive Walkthrough
## Product & Architecture Spec

| | |
|---|---|
| **Status** | Spec approved direction — ready for build |
| **Version** | 0.1 — 2026-07-18 |
| **Format** | Single-page scrollytelling website |
| **Visual direction** | Dark ledger / terminal |
| **Stack** | Go (stdlib only) + Alpine.js + hand-rolled CSS/SVG |
| **Source material** | "If you Don't Understand CREDIT, You Don't Understand Money" — LITTLE BIT BETTER, 16:48, 2026-07-04 (https://www.youtube.com/watch?v=yon5fqz6-v8). Full transcript stored at `work/banking-walkthrough/transcript-source.txt` |

---

## 1. Product overview

A guided, chapter-based scroll experience that teaches a general audience how money is actually created in the modern banking system — banks create deposits when they lend, money is destroyed on repayment, and the *direction* of credit shapes housing prices and the real economy.

**Experience principles**
1. **Reveal, don't lecture.** Each chapter makes one point, visually, before moving on.
2. **The user operates the machine.** Key mechanics (loan approval, repayment) are things the user *does*, not just reads.
3. **Every claim has a face.** Named sources (Bank of England 2014, Werner 2014) shown inline where the claim lands.
4. **Ten minutes, start to finish.** No dead ends, no accounts, no ads.

**Audience:** curious non-economists. Tone: revelatory, plain-spoken, factual — provocative questions, sober answers.

## 2. Goals / non-goals

**Goals**
- One continuous scroll through 8 chapters with a persistent progress rail.
- 4 interactive set-pieces (ratio bar, T-account simulator, lending chart, flow comparison) + recap quiz.
- Deployable as a **single Go binary** (all assets embedded).
- Learning-grade Go and Alpine code: readable, commented, idiomatic — this is also a study artifact.

**Non-goals (v1)**
- No backend database, accounts, comments, or CMS.
- No frontend build step (no npm/bundler) — Alpine via vendored file or CDN.
- No analytics/tracking (optional local visit counter is a stretch goal only).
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

- The site is **fully functional as static files**; the JSON is also served as a static asset so any static host works. Go is the dev/delivery server, not a hard dependency of the frontend.
- **Dev mode** flag (`-dev`): serve from disk instead of embed for live editing.

## 5. Repository layout

```
banking-walkthrough/
├── go.mod
├── main.go                 # server: embed FS, routes, timeouts, shutdown
├── content/
│   └── chapters.json       # all chapter copy + interactive configs
├── public/
│   ├── index.html          # the whole page (semantic sections per chapter)
│   ├── css/app.css         # design tokens + components
│   ├── js/app.js           # Alpine store + components, scroll logic
│   ├── js/vendor/alpine.min.js
│   └── assets/             # inline-svg partials if they grow too big
├── main_test.go            # handler smoke tests (httptest)
└── README.md               # run: `go run . -dev` / build: `go build`
```

## 6. Server contract

| Route | Serves | Notes |
|---|---|---|
| `GET /` | `public/index.html` | |
| `GET /static/*` | `public/*` | immutable cache headers for css/js |
| `GET /api/chapters` | `content/chapters.json` | ETag; `Cache-Control: no-cache` |
| `GET /healthz` | `200 ok` | for deploys |

- Config via env: `PORT` (default `8080`).
- `http.Server` with read/write/idle timeouts; `signal.NotifyContext` graceful shutdown.
- Stretch (learning exercise, off by default): `POST /api/visit` in-memory counter with mutex + JSON file persistence.

## 7. Content pipeline — `chapters.json` schema

All copy lives outside the HTML so the Go/JSON boundary stays real and editing content never touches markup.

```jsonc
{
  "id": "the-machine",            // anchor id
  "order": 4,
  "kicker": "CHAPTER 04",
  "title": "The Machine",
  "lede": "One paragraph hook.",
  "blocks": [
    { "type": "paragraph", "text": "…" },
    { "type": "stat", "value": "97%", "label": "of money is created by private banks" },
    { "type": "quote", "text": "…", "cite": "Bank of England, 2014" },
    { "type": "taccount",  "config": { "principal": 10000, "interest": 2000, "years": 5 } },
    { "type": "chart",     "config": { "series": ["mortgage", "business"], "from": 1997, "to": 2011 } },
    { "type": "flow",      "config": { "scenarios": ["existing-house", "small-business"] } }
  ],
  "source": "BoE Quarterly Bulletin 2014 Q1"
}
```

`app.js` fetches once, stores in `Alpine.store('chapters')`, renders with `x-for` over blocks and `x-if`/`template` per block type.

## 8. Scrollytelling system

- **Progress rail** (left, desktop / top bar, mobile): 8 dots + labels; active chapter from IntersectionObserver via Alpine's Intersect plugin; click to jump; `j`/`k` and arrow keys move between chapters.
- **Top progress bar**: scroll fraction, 2px phosphor-green line.
- **Reveal pattern**: each block fades/slides in on intersect (CSS class toggled by Alpine); respects `prefers-reduced-motion`.
- Each chapter is a `<section>` of ~100–140vh so the story has room to breathe.

## 9. Chapter specs

All narrative beats below are drawn from the transcript; factual claims carry sources per §15.

### Ch.0 — The Hook: "The Man Who Watched Money Being Born"
- **Beats:** 2014 → economics professor walks into a small German bank → watches a loan approval with the books open → first empirical proof banks create money → Richard Werner; Bank of England confirms same year.
- **Interactive:** auto-typing terminal card that "types" the scene open (sets the terminal motif). User scrolls to arm it.
- **Acceptance:** user can answer "who proved money creation, and when?" before scrolling on.

### Ch.1 — Three Kinds of Money
- **Beats:** central-bank reserves (banks only) / cash (<3%) / commercial-bank money (97%). 84% of surveyed people think government/central bank creates the money — wrong.
- **Interactive:** `ratioBar` — horizontal bar animating to 3% / 97% on entry; hovering each segment shows definition; a mini-poll element ("Who creates money?") reveals the 84% stat after the user guesses.
- **Acceptance:** creator copy, stat, and ratio bar stay hidden before the prediction resolves or `Show answer`; after reveal the 97/3 split animates in and is legible within 5 seconds of entering view; wrong guesses give option-specific feedback without locking options or revealing the answer.

### Ch.2 — The Myth: Fractional Reserve
- **Beats:** the textbook story (deposit → keep 10% → lend 90%) → if banks needed deposits they'd pay 10–15% for yours → they pay ~0% → they don't need your money.
- **Interactive:** "myth vs. reality" flip cards: left the familiar money-multiplier diagram (dimmed, stamped `OUTDATED`), right the one-line truth.
- **Acceptance:** user can state why the deposit-interest rate disproves the myth.

### Ch.3 — The Machine: Double-Entry Creation *(centerpiece)*
- **Beats:** banks don't lend reserves or other people's deposits — they type the loan into existence; both sides of the balance sheet grow: asset = your loan contract, liability = your new deposit; reserve requirement is **zero** in most Western countries.
- **Interactive:** `tAccount` — a glowing two-column ledger. States: `idle → approved → spent`. User clicks **"Approve $10,000 loan"** → `+$10,000` appears on *both* columns simultaneously with a paired-entry animation; click **"Spend it"** → deposit flows to a seller's bank. Step-forward/back buttons + auto-play.
- **Acceptance:** animation makes "both sides grow at once" unmissable; zero-reserve fact appears as a ledger footnote with BoE citation.

### Ch.4 — The Delete Key: Repayment Destroys Money
- **Beats:** principal repaid → money vanishes (same keyboard that made it deletes it); interest (~$2,000 on $10,000/5y) is what the bank keeps; imaginary-car thought experiment: sign → car exists → pay real rent for 5 years → return → car vanishes.
- **Interactive:** continue the same `tAccount`: **"Repay"** button → both entries strike through and fade (ledger shows balance sheet *shrinking*); the $2,000 interest line slides into a green "bank profit" box. Car-rental analogy as a 4-panel mini-comic strip.
- **Acceptance:** user can complete "Banks don't just create money, they also __ it."

### Ch.5 — Where the Money Flows
- **Beats:** the only real limit is *who* banks choose to lend to → business lending is ~3x riskier than mortgage lending → credit floods into property → UK 1997–2011: mortgage lending explodes, business lending nearly flat → same houses + more money = prices up → "your parents bought at 24; you're 30 and renting — the rules changed and nobody told you."
- **Interactive:** `lendingChart` — SVG line chart 1997→2011, two series (mortgage amber, business green), lines draw on entry; toggle to overlay "house prices" curve. Stylized/illustrative scaling with source note.
- **Acceptance:** chart readable on mobile; the "more money chasing same houses" caption animates as the lines diverge.

### Ch.6 — The Fix: Point the Firehose
- **Beats:** $1M to buy an existing house = nothing created, prices up vs. $1M to a small business = 10 jobs, equipment, output — same system, different outcome → big banks won't: processing a $50k loan costs the same effort as a $50M one → need many small local banks ("manager knows owners by name") → ~2/3 of jobs come from small businesses → it has worked: Deng, 1978, after visiting Japan, seeded thousands of small/village banks → four decades of growth.
- **Interactive:** `flowDiagram` — split-screen comparison; user drags a slider (or toggles) to route the $1M left or right and watches outcomes populate (houses ↑ price vs. +10 jobs). China timeline as a minimal horizontal strip: 1978 → thousands of local banks → 4 decades of growth.
- **Acceptance:** comparison completes in ≤2 interactions; no claim without a source tag.

### Ch.7 — The Takeaway: Money Is Stored Time
- **Beats:** we sell hours of our lives for money → money = your time stored in a computer → creating money to push prices up devalues hours already worked → "we cannot change a system we don't understand."
- **Interactive:** `quizCard` — 3-question recap (Who creates most money? What happens to principal on repayment? Where did new money flow?) with instant green/amber feedback and one-line explanations; then a closing ledger: **"Your time → stored → devalued?"** + further-reading links (the book *Where Does Money Come From?*; the companion documentary *The Age of Easy Money*).
- **Acceptance:** quiz works keyboard-only; final screen links out.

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

| Component | State (contract) | Key behavior |
|---|---|---|
| `store('app')` | `chapters[], active, progress` | fetch JSON, track scroll |
| `progressRail` | `active` | intersect-driven, click/keyboard nav |
| `ratioBar` | `shown, hover` | animate to 97/3 on entry |
| `tAccount` | `step: idle/approved/spent/repaid`, `principal, interest` | paired-entry animation, strike-through destruction |
| `lendingChart` | `series[], drawn, overlay` | SVG path draw animation, toggles |
| `flowDiagram` | `route: house/business` | outcome panels populate |
| `quizCard` | `answers{}, score` | instant feedback, keyboard-first |
| `typewriter` | `text, pos` | hero terminal typing, respects reduced-motion |

## 12. Accessibility & performance budgets

- Semantic sections with headings; every interactive element keyboard-operable with visible focus.
- `prefers-reduced-motion`: all animations become instant state changes.
- Color contrast ≥ 4.5:1 for text; green/amber never the *only* signal (icons/labels too).
- Budgets: Alpine ≈ 15KB gz; our CSS+JS ≤ 120KB gz; zero webfonts; no images (all SVG); Lighthouse ≥ 95 across the board.

## 13. QA & testing

- `main_test.go`: `httptest` smoke tests — `/` 200, `/api/chapters` 200 + valid JSON, 404 handling, `-dev` parity.
- `go vet` + `gofmt` clean.
- Manual checklist: keyboard-only full pass, reduced-motion pass, mobile 360px pass, slow-3G pass.

## 14. Milestones

| # | Scope | Done when |
|---|---|---|
| M1 | Skeleton | Go server + embed + `-dev`; design tokens; rail + progress bar; chapters render from JSON |
| M2 | Ch.0–2 | typewriter, ratio bar, myth cards live with final copy |
| M3 | Set-pieces | `tAccount` (Ch.3–4) + `lendingChart` (Ch.5) working end-to-end |
| M4 | Ch.6–7 + quiz | full walkthrough complete; a11y + budgets pass |
| M5 | Package | README, handler tests, single-binary build, preview link |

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

- **Fact risk:** video simplifies (e.g., ignores bank capital constraints, payment-system settlement). → Mitigate with precise wording ("the *only legal reserve* limit is zero; banks are still constrained by capital rules and profitability") and a "go deeper" footnote per chapter.
- **Scope creep on set-pieces:** T-account and chart are the two that must be great; the rest degrade gracefully to static cards if cut.
- **Single-page weight:** 8 chapters + SVG in one file → keep assets inline-SVG, no images, no fonts; lazy-init charts on intersect.

## 17. Open questions for the build round

1. Project/repo name — default: `banking-walkthrough`. OK?
2. Deploy target later: your own VPS / Fly.io / just local `go run`? (Affects nothing in v1, single binary either way.)
3. Include the optional `POST /api/visit` counter as a Go learning exercise, or keep the server pure-static?
4. Keep the mini-poll in Ch.1 (user guesses first, stat reveals) — extra delight, tiny extra work. In or out?

---

*Next step: say "build" and I start at M1 with this spec as the contract.*
