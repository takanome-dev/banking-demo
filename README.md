# How Banking Really Works — Interactive Walkthrough

A single-page scrollytelling site that teaches how money is actually created
in the modern banking system: banks create deposits when they lend, destroy
them on repayment, and steer the economy by where credit flows.

Eight chapters, dark-ledger aesthetic, ~10 minutes start to finish.

**Stack:** Go (stdlib only) + Alpine.js + hand-rolled CSS/SVG. Ships as one
binary (~9MB) — all assets embedded with `go:embed`. No build step, no
runtime dependencies, no tracking.

## Run

```sh
go run . -dev        # dev mode: serve from disk, edits visible on refresh
go build -o banking-walkthrough . && ./banking-walkthrough
```

Open http://localhost:8080 — set `PORT` to change it.

## Test

```sh
go test ./...        # handler smoke tests (httptest)
go vet ./... && gofmt -l .
```

## What's inside

| Chapter | Set-piece |
|---|---|
| 0 · The Hook | auto-typing terminal (Werner, 2014) |
| 1 · Three Kinds of Money | animated 97/3 ratio bar + mini-poll |
| 2 · The Myth | OUTDATED-stamped fractional-reserve flip card |
| 3 · The Machine | **T-account simulator**: approve → spend |
| 4 · The Delete Key | T-account: repay → strike-through + profit box; 4-panel comic |
| 5 · Money Flows | SVG line chart 1997–2011 + house-price overlay |
| 6 · The Fix | route-the-$1M flow comparison + China timeline |
| 7 · The Takeaway | 3-question recap quiz + further reading |

Keyboard: `j`/`k` or ↑/↓ jump between chapters; every control is a real
button. `prefers-reduced-motion` turns all animation into instant state
changes. Payload: Alpine 16KB gz + our CSS/JS ~10KB gz, zero webfonts,
zero images (all SVG).

## Layout

| Path | What |
|---|---|
| `main.go` | server: embed FS, routes, ETag, timeouts, graceful shutdown |
| `content/chapters.json` | all chapter copy + interactive configs |
| `public/index.html` | the whole page (semantic sections per chapter) |
| `public/css/app.css` | "Dark Ledger" design tokens + components |
| `public/js/app.js` | Alpine store + 9 components, scroll logic |
| `main_test.go` | handler smoke tests (`httptest`) |

See `spec.md` for the full product & architecture contract, including the
facts & sources register (§15).
