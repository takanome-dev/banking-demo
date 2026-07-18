# How Banking Really Works — Interactive Walkthrough

A single-page scrollytelling site that teaches how money is actually created
in the modern banking system. Dark-ledger aesthetic, eight chapters, four
interactive set-pieces.

**Stack:** Go (stdlib only) + Alpine.js + hand-rolled CSS/SVG. Ships as one
binary — all assets embedded with `go:embed`.

## Run

```sh
go run . -dev        # dev mode: serve from disk, edits visible on refresh
go build -o banking-walkthrough . && ./banking-walkthrough
```

Open http://localhost:8080 — set `PORT` to change it.

## Test

```sh
go test ./...
```

## Layout

| Path | What |
|---|---|
| `main.go` | server: embed FS, routes, timeouts, graceful shutdown |
| `content/chapters.json` | all chapter copy + interactive configs |
| `public/index.html` | the whole page (semantic sections per chapter) |
| `public/css/app.css` | "Dark Ledger" design tokens + components |
| `public/js/app.js` | Alpine store + components, scroll logic |
| `main_test.go` | handler smoke tests (`httptest`) |

See `spec.md` for the full product & architecture contract.
