# Deploying to a VPS

This guide deploys the app to a Linux VPS with Docker Compose and puts HTTPS in
front of it. Examples target Ubuntu 24.04 or Debian 12, a domain such as
`money.example.com`, and a user with `sudo` access over SSH.

Replace `money.example.com` with your own domain or subdomain. The app must be
served from the root of a domain or subdomain, not a subpath like `/banking/`.
Its asset and API URLs are root-relative (`/static/...`, `/api/chapters`).

## What gets deployed

- A small container running one self-contained Go binary. All HTML, CSS, JS,
  and JSON content are embedded into the binary at build time. There are no
  runtime files to mount and no database. Measured uncompressed image size on
  `linux/amd64`: about 15 MB (14.3 MiB).
- The binary listens on `0.0.0.0:8080` inside the container (`PORT=8080`).
- Compose publishes it on `127.0.0.1:8080` on the VPS by default. Only services
  on the VPS (such as Caddy or Nginx) can reach it. The public internet reaches
  ports 80 and 443 through your reverse proxy.
- Healthcheck: every container health probe calls `GET /healthz`, which returns
  `{"status":"ok"}`. Compose marks the container healthy after the probe passes.
- Hardening in `docker-compose.yml` and `Dockerfile`:
  - Runs as numeric non-root user `10001:10001`.
  - Read-only container root filesystem (`read_only: true`) and
    `no-new-privileges:true`.
  - `restart: unless-stopped` starts the container again after reboots and
    crashes (as long as the Docker daemon itself starts on boot).
  - `stop_grace_period: 15s` gives the binary room to finish its 10-second
    graceful shutdown drain on `SIGTERM` before Docker sends `SIGKILL`.
- Server state: the app stores no user data on the server. Visitor progress is
  stored only in each visitor's own browser `localStorage`. Rebuilding or
  restarting containers never wipes visitor progress.

## 1. Point DNS at your VPS

Create an `A` record for `money.example.com` pointing to your VPS's public IPv4
address. Add an `AAAA` record only if your VPS has a working public IPv6 address.

Check from your own computer that DNS has propagated before requesting a TLS
certificate. Let's Encrypt HTTP-01 validation needs DNS to resolve to the VPS.

```sh
dig +short money.example.com
```

## 2. Install Docker and the Compose plugin

SSH into the VPS as root or a `sudo` user:

```sh
ssh root@YOUR_VPS_IP
```

Docker's official convenience script installs Docker Engine and the `docker
compose` plugin on Ubuntu and Debian:

```sh
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
rm get-docker.sh
sudo systemctl enable --now docker
```

If you logged in as a non-root user, allow that user to run Docker without `sudo`
and then log out and back in:

```sh
sudo usermod -aG docker "$USER"
exit
```

Log back in and verify both binaries work. The rest of this guide uses plain
`docker compose` commands. If you added yourself to the `docker` group, run them
without `sudo`.

```sh
docker --version
docker compose version
```

Prefer the official apt repository over the script? Follow Docker's manual
Debian or Ubuntu steps at <https://docs.docker.com/engine/install/> and install
the `docker-compose-plugin` package.

## 3. Configure the firewall

If you use UFW, allow SSH before enabling the firewall so you do not lock
yourself out. Allow 80 and 443 for HTTP and HTTPS. Keep port 8080 closed to the
public internet because Caddy or Nginx proxies to it over localhost.

```sh
sudo apt update
sudo apt install -y ufw
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

If your provider also has a cloud firewall panel, open the same ports (22, 80,
443) there.

## 4. Put the code and Compose file on the VPS

### Option A: clone the repository on the VPS

```sh
sudo apt install -y git
sudo mkdir -p /opt/banking-walkthrough
sudo chown "$USER":"$USER" /opt/banking-walkthrough
git clone https://github.com/takanome-dev/banking-demo.git /opt/banking-walkthrough
cd /opt/banking-walkthrough
```

If the repository is private, use SSH with a read-only GitHub deploy key
(`git clone git@github.com:takanome-dev/banking-demo.git ...`) or use Option B so
you never need Git credentials on the VPS.

### Option B: build on your computer and ship only the image

This avoids installing Git or Go build tools on the VPS. It also works for
private repositories without credentials on the server.

On your computer, build an image for the VPS architecture (`linux/amd64` for most
x86 VPSs, `linux/arm64` for ARM VPSs) and stream it over SSH:

```sh
# On your computer, from the repository root:
docker buildx build --platform linux/amd64 -t banking-walkthrough:latest --load .
docker save banking-walkthrough:latest | gzip -1 | ssh root@YOUR_VPS_IP 'gunzip | docker load'

# Copy only the Compose file to a deploy folder on the VPS:
ssh root@YOUR_VPS_IP 'mkdir -p /opt/banking-walkthrough'
scp docker-compose.yml root@YOUR_VPS_IP:/opt/banking-walkthrough/docker-compose.yml
```

On the VPS, `docker compose up -d` (without `--build`) uses the loaded
`banking-walkthrough:latest` image directly. Use `cd /opt/banking-walkthrough`
before running Compose commands on the VPS.

## 5. Run with Docker Compose

From the folder containing `docker-compose.yml` (`cd /opt/banking-walkthrough`):

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail=30
```

Skip `--build` if you loaded a prebuilt image with Option B.

Verify locally on the VPS. Because the default bind address is `127.0.0.1`, this
works from the VPS itself, not from the public internet.

```sh
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/
docker compose port web 8080
```

The last command should print `127.0.0.1:8080`. `docker compose ps` should show
`healthy` in the `STATUS` column after a few seconds.

### Compose environment variables

The Compose file reads two optional variables from a `.env` file in the same
folder (or from the shell environment):

| Variable | Default | Meaning |
|---|---|---|
| `BIND_ADDR` | `127.0.0.1` | Host IP address the published port binds to |
| `HOST_PORT` | `8080` | Port on the VPS host mapped to container port 8080 |

The container always listens on internal port `8080`. Only host binding and host
port change.

For example, if port 8080 is already taken on the VPS, create
`/opt/banking-walkthrough/.env` with:

```dotenv
BIND_ADDR=127.0.0.1
HOST_PORT=18080
```

Then run `docker compose up -d`. If you change `HOST_PORT`, update your reverse
proxy target to `127.0.0.1:18080` as well. `.env` is already in `.gitignore` and
`.dockerignore`, so it is never committed or baked into an image.

## 6. Put HTTPS in front with Caddy (recommended)

Caddy obtains and renews a free Let's Encrypt certificate automatically. It only
needs DNS pointing to the VPS (step 1) and ports 80 and 443 open (step 3).

Install Caddy from its official apt repository:

```sh
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg
sudo chmod o+r /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
sudo systemctl enable --now caddy
```

Write `/etc/caddy/Caddyfile`:

```sh
sudo tee /etc/caddy/Caddyfile > /dev/null <<'EOF'
money.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8080
}
EOF

sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo systemctl status caddy --no-pager
```

Open `https://money.example.com` in a browser. The first HTTPS request triggers
certificate issuance, which usually takes a few seconds.

If you set `HOST_PORT` to something other than `8080` in `.env`, change
`reverse_proxy 127.0.0.1:8080` to match that host port and reload Caddy.

To check certificate issuance problems, read Caddy's logs:

```sh
sudo journalctl -u caddy -n 100 --no-pager
```

## 7. Alternative: Nginx and Certbot

Skip this section if you used Caddy. Use it if Nginx already runs on your VPS.

Install Nginx and Certbot, create a server block, then let Certbot add TLS:

```sh
sudo apt install -y nginx certbot python3-certbot-nginx

sudo tee /etc/nginx/sites-available/banking-walkthrough > /dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name money.example.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/banking-walkthrough /etc/nginx/sites-enabled/banking-walkthrough
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d money.example.com --agree-tos -m you@example.com --redirect
```

Replace `you@example.com` with your email for Let's Encrypt expiry notices.
Certbot also installs a systemd timer to renew certificates automatically.
Check it with `systemctl list-timers | grep certbot`.

## 8. Quick HTTP test by IP (no domain, no reverse proxy)

For a temporary test over plain HTTP on port 8080, create a `.env` file next to
`docker-compose.yml` with:

```dotenv
BIND_ADDR=0.0.0.0
HOST_PORT=8080
```

Then apply it and open the port:

```sh
docker compose up -d
sudo ufw allow 8080/tcp
```

Visit `http://YOUR_VPS_IP:8080`. When the test is done, switch back to localhost
binding and close 8080:

```sh
rm .env
docker compose up -d
sudo ufw delete allow 8080/tcp
```

Plain HTTP is unencrypted. Use a reverse proxy with HTTPS for any real audience.

## 9. Updating to a new version

With a Git clone on the VPS (Option A):

```sh
cd /opt/banking-walkthrough
git pull --ff-only
docker compose up -d --build
docker compose ps
```

With a prebuilt image shipped from your computer (Option B):

```sh
# On your computer:
docker buildx build --platform linux/amd64 -t banking-walkthrough:latest --load .
docker save banking-walkthrough:latest | gzip -1 | ssh root@YOUR_VPS_IP 'gunzip | docker load'

# On the VPS:
cd /opt/banking-walkthrough
docker compose up -d
```

Notes for updates and rollbacks:

- Replacing one container has a short restart window, usually one to two
  seconds. `docker compose up -d --build` recreates the container only when the
  image or config changed.
- To roll back a source build, check out the previous commit and rebuild:

  ```sh
  cd /opt/banking-walkthrough
  git log --oneline -5
  git checkout PREVIOUS_COMMIT_SHA
  docker compose up -d --build
  ```

  Return to the branch tip later with `git checkout main`.
- **Browser cache caveat after frontend updates:** the server sends
  `Cache-Control: public, max-age=31536000, immutable` for `/static/*` files,
  and their filenames (`story.js`, `story.css`, etc.) do not change between
  releases. Browsers of returning visitors can keep using old cached CSS or JS
  even after you deploy new code. After updating a release that changes CSS or
  JS, test with a hard refresh (`Ctrl+Shift+R` on Windows/Linux,
  `Cmd+Shift+R` on macOS) or a private window, and tell returning users to do
  the same. `/` and `/api/chapters` are not served with `immutable` caching.
- Clean old dangling build images occasionally so disk space does not fill up:

  ```sh
  docker image prune -f
  ```

## 10. Day-to-day operations

Run these from `/opt/banking-walkthrough`:

```sh
docker compose ps                 # container status and health
docker compose logs -f --tail=100  # follow logs (Ctrl+C stops following)
docker compose restart web        # restart the app container
docker compose stop               # stop container without removing it
docker compose start              # start a stopped container
docker compose down               # stop and remove container and network (image stays)
docker stats banking-walkthrough-web-1   # live CPU/memory use (Ctrl+C to exit)
```

To stop auto-start on reboot, change `restart: unless-stopped` in
`docker-compose.yml` to `restart: "no"` and run `docker compose up -d`.

## How the pieces fit together

| File | Role |
|---|---|
| `Dockerfile` | Multi-stage build: `golang:1.26-alpine` compiles the static binary, `alpine:3.25` runs it as UID `10001` with a BusyBox `wget` healthcheck |
| `docker-compose.yml` | Runs one `web` service from the image `banking-walkthrough:latest` with safe localhost binding, restart policy, read-only rootfs, and healthcheck |
| `.dockerignore` | Keeps `.git`, docs, tests, and `.env*` files out of the build context |
| `main.go` | Serves `/`, `/static/...`, `/api/chapters`, and `/healthz` on `PORT` (default `8080`) and drains on `SIGTERM` |
