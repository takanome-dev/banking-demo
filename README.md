# The Invisible Mint

**Money isn't printed. It's written.**

[Live demo](https://banking.takanomedev.com) · [MIT License](LICENSE)

The Invisible Mint is an interactive storybook about how money is created,
erased, and steered by banks. Scroll through short notes on the left while seven
hand-built SVG plates animate beside them: loans writing deposits into
existence, repayments deleting principal while interest stays as income, and
credit choosing between house prices and jobs.

Ambient drone and chimes are synthesized live with the Web Audio API. Sound
never plays on its own; click `Begin with sound` if you want it. The app ships as
one self-contained Go binary. There is no tracking, no account system, and no
server-side storage.

This repository started as an 8-chapter guided-missions edition (`b79a860` and
earlier, with `public/js/app.js` and `public/css/app.css`) and became the
storybook landing page now served at `/`.

## Run locally

Requires Go 1.26 or newer (see `go.mod`). No npm install and no external Go
modules are needed.

```sh
# Serve from disk (refresh browser to see file edits immediately)
go run . -dev
```

Or build and run a standalone binary with all assets and content embedded:

```sh
go build -o banking-walkthrough .
./banking-walkthrough
```

Open http://localhost:8080. Set `PORT` to use a different port:

```sh
PORT=3000 go run . -dev
```

## Run with Docker

With Docker and Docker Compose installed:

```sh
docker compose up -d --build
```

Open http://localhost:8080. Stop it with `docker compose down`.

Compose binds to `127.0.0.1:8080` by default. To deploy it on a VPS with HTTPS
(Caddy or Nginx), firewall rules, and updates, follow
[docs/deploy-vps.md](docs/deploy-vps.md).

## Run tests

```sh
go test ./...
node --test tests/model.test.js tests/soundscape.test.js
```

## Where things live

- `content/chapters.json` - story copy, labels, and configuration
- `public/index.html` and `public/css/story.css` - page shell and SVG plates
- `public/js/story.js` - scroll steps and scene animations
- `public/js/soundscape.js` - Web Audio drone, air, and chimes
- `public/js/model.js` - banking balance-sheet math
- `spec.md` and `DECISIONS.md` - product spec, source register, and design notes

## Sources

Built around the ideas and figures in:

- [Money creation in the modern economy](https://www.bankofengland.co.uk/quarterly-bulletin/2014/q1/money-creation-in-the-modern-economy) - Bank of England (2014)
- [Where Does Money Come From?](https://neweconomics.org/2012/12/where-does-money-come-from/) - New Economics Foundation
- [Source video: LITTLE BIT BETTER](https://www.youtube.com/watch?v=yon5fqz6-v8) - originally titled "If you Don't Understand CREDIT, You Don't Understand Money" (later retitled on YouTube)

## License

MIT. See [LICENSE](LICENSE).
