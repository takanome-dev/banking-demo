# How Banking Really Works - Interactive Guided Missions

A single-page guided mission walkthrough that teaches how money is created and
destroyed in a modern banking system: banks create deposits when they lend,
delete deposit money on principal repayment, earn separate interest income, and
shape housing and jobs by where credit flows.

Eight chapters, dark-ledger aesthetic, about 10 minutes start to finish. You
predict before answers appear, operate the ledgers yourself, and test what you
learned on new scenarios at the end.

**Stack:** Go stdlib only + vendored Alpine 3 (with Intersect) + hand-rolled
CSS and inline SVG. One binary with all assets and content embedded via
`go:embed`. No npm packages, bundler, webfonts, external images, analytics,
accounts, or backend storage. No XP, streaks, lives, timers, or locked chapters.

## Run

```sh
go run . -dev        # dev mode: serve from disk, edits visible on refresh
go build -o banking-walkthrough . && ./banking-walkthrough
```

Open http://localhost:8080 and set `PORT` to change the port.

## Docker

Build and run a production image (embedded assets, non-root user, read-only root
filesystem compatible, healthcheck on `/healthz`):

```sh
docker build -t banking-walkthrough .
docker run --rm -p 8080:8080 banking-walkthrough
```

Or run with Docker Compose:

```sh
docker compose up -d --build
docker compose ps
```

By default Compose binds to `127.0.0.1:8080` on the host. For a full VPS setup
with HTTPS using Caddy or Nginx, firewall rules, and update steps, see
[`docs/deploy-vps.md`](docs/deploy-vps.md).

## Test

```sh
go test ./... -v             # httptest handlers, ETag 304, and per-chapter JSON schema/order tests
go vet ./...                 # Go static analysis
gofmt -l .                   # must print nothing
node --test tests/model.test.js  # pure model state machines, templates, and persistence sanitizer
git diff --check             # whitespace/diff hygiene
```

No `npm install` or browser download is needed for these commands. Automated
browser passes (Chrome DevTools Protocol) exercise the full 8-mission flow,
keyboard navigation, reduced motion, and 360px/1024px/1629px layouts; human QA
and source-verification items still open are tracked in `DECISIONS.md`.

## What's inside

| Chapter | Mission and interactive set-pieces |
|---|---|
| 0 - The Hook | Typewriter scene with `Skip typing` / `Replay scene`, then `hook-prediction` gates the sourced explanation |
| 1 - Three Kinds of Money | `kinds-prediction` first (84% survey context on reveal), then 97/3 ratio bar with tap-pinned legend definitions |
| 2 - The Myth | Incentive prediction gates a single-card flip (`mythcards`); flipping reveals the 10-15% vs ~0% rate contrast |
| 3 - The Machine | Shared loan simulator (`tAccount`, create): non-blocking hypothesis, aggregate banking-system columns, borrower/seller deposit strip, money-created meter, capital/profitability footnote |
| 4 - The Delete Key | Same shared loan carried into repayment: strike principal to $0 first, then separate $2,000 interest income; user-driven 4-panel imaginary-car comic |
| 5 - Money Flows | `flows-prediction` gates an explorable 1997-2011 SVG chart: year slider, presets, Play/Pause, house-price overlay, deltas, compact mobile viewBox |
| 6 - The Fix | `fix-prediction` gates credit allocation: preset routes or slider over $1M, both scenario panels always populated, two-extreme-route mastery, China timeline |
| 7 - The Takeaway | 3 new transfer cases with per-option clues and local inline mechanism replay (`create` / `repay` / `flows`), then takeaway paragraph and further reading |

## How missions and controls work

- **Predict before explain:** wrong guesses give option-specific clues and never
  lock you out. `Try again` or picking another option keeps working.
- **`Show answer` is honest:** it reveals explanation and interactive blocks
  immediately, but never awards mission mastery (`solved` stays false). Use
  `Try it yourself` to earn mastery afterward; practice after seeing an answer
  never counts as a first-try solve.
- **One shared loan in Chapters 3 and 4:** spending the loan in Chapter 3 earns
  `the-machine`; repaying principal and then interest in Chapter 4 earns
  `the-delete-key`. `Reset loan` resets only the loan, keeping earned mission
  checks.
- **Keyboard:**
  - `j` / `k` jump one chapter forward/back and focus the target chapter heading.
  - `ArrowUp` / `ArrowDown` are never hijacked: they scroll natively and adjust
    focused range sliders. Chapter shortcuts ignore modifiers, key repeat,
    inputs, textareas, selects, and contenteditable elements.
  - `Tab` / `Shift+Tab` and `Space` / `Enter` reach and operate all real buttons,
    sliders, and links. Inactive flip-card faces are `inert` and untabbable.
- **Reduced motion:** `prefers-reduced-motion: reduce` makes typewriter replay,
  chart Play, reveals, and smooth scrolling instant.
- **Chrome and progress:** an opaque top bar shows the 2px scroll-progress line,
  current chapter tag (`CH. 01`), `Missions mastered N/8`, and `Reset`. The left
  rail has 8 dots with mastery checkmarks and labels on hover/focus.

## Local persistence and privacy

- Progress saves only in your browser's `localStorage` under
  `banking-demo-missions-v1` (`version: 1`): mission completion flags, shared
  loan phase, prediction states, and quiz states.
- On load, saved JSON is validated and sanitized: unknown chapter IDs,
  malformed entries, invalid loan phases, and `__proto__`/`constructor` keys are
  dropped or rejected, and `attempts` is clamped to `0..100`.
- Clicking `Reset` in the top bar removes the stored key and resets in-memory
  mission, loan, prediction, and quiz state immediately.
- Nothing is sent to a server or third party. The Go binary serves static assets
  and `GET /api/chapters`; it has no tracking or storage endpoints.

## Measured payload

Measured with `gzip -c` per file (default gzip level, each file compressed separately as served; `-9` gives 20,250 B own CSS+JS):

| Asset group | Bytes (gzipped) |
|---|---|
| Our CSS + JS (`app.css` 8,524 + `app.js` 9,078 + `model.js` 2,794) | **20,396** (budget: 122,880 = 120 KiB) |
| Vendored Alpine + Intersect (`alpine.min.js` 16,237 + `alpine-intersect.min.js` 581) | **16,818** |
| All CSS + JS combined | **37,214** |
| `index.html` | 7,943 |

Zero webfont requests and zero image requests (all graphics are inline SVG and
CSS). Raw HTML is a static Alpine template shell filled from `/api/chapters`.

## Layout

| Path | What |
|---|---|
| `main.go` | server: `go:embed` FS, routes, ETag on `/api/chapters`, timeouts, graceful shutdown |
| `Dockerfile` | multi-stage static Go build on Alpine with non-root `USER` and `/healthz` healthcheck |
| `docker-compose.yml` | single-service Compose setup with localhost bind, healthcheck, and restart policy |
| `.dockerignore` | excludes `.git`, docs, tests, and `.env*` from Docker build context |
| `docs/deploy-vps.md` | VPS deployment guide (Docker Compose, Caddy, Nginx, updates, operations) |
| `main_test.go` | `httptest` handler smoke tests, JSON validity, ETag 304, 404 |
| `content/chapters.json` | all user-facing copy, `ui` labels, predictions, mission configs, series data |
| `content_test.go` | content schema and mission script/gating tests per chapter |
| `public/index.html` | semantic sections, Alpine `x-for`/`x-if` templates, inline SVG |
| `public/css/app.css` | "Dark Ledger" design tokens, mission HUD, set-piece and quiz styles |
| `public/js/model.js` | pure shared model (`BankingModel` in browser, `module.exports` in Node) |
| `public/js/app.js` | `Alpine.store('app')`, keyboard guardrails, and all interactive components |
| `public/js/vendor/` | vendored `alpine.min.js` and `alpine-intersect.min.js` |
| `tests/model.test.js` | Node `node:test` unit tests for `public/js/model.js` |
| `spec.md` | product and architecture spec (v0.2 guided missions) |
| `DECISIONS.md` | open owner decisions, source verification, and human QA checklist |
| `docs/superpowers/specs/` | guided-missions design reference |
| `docs/superpowers/plans/` | guided-missions implementation plan |

See `spec.md` (§15 facts & sources register) and `DECISIONS.md` (§2) for
attribution and the facts still awaiting verbatim/source confirmation.
