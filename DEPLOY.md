# Deploying to Hetzner Cloud (Docker Compose)

Single VPS running the app + Postgres + Caddy via Docker Compose. **Docker runs
on the server, not your Mac** — your Mac only needs `ssh` (built in) and `git`.

The stack: `Caddy` (reverse proxy, :80) → `app` (Bun) → `postgres` (with a
volume). A one-shot `migrate` service applies migrations before the app starts.

---

## 1. Create the server

In the Hetzner Cloud Console:

1. **Add Server** → Location near you → **Ubuntu 24.04** → type **CX22**
   (2 vCPU / 4 GB, ~€4/mo) is plenty.
2. Under **SSH keys**, add your public key (`cat ~/.ssh/id_ed25519.pub`).
3. Create a **Firewall** (Console → Firewalls) allowing **inbound** `22/tcp`,
   `80/tcp`, `443/tcp`, and apply it to the server.

Note the server's public IP — call it `SERVER_IP` below.

## 2. Install Docker on the server

```bash
ssh root@SERVER_IP
curl -fsSL https://get.docker.com | sh   # installs Docker + the compose plugin
```

(Optional hardening: create a non-root sudo user, add them to the `docker`
group, and disable root SSH login.)

## 3. Get the code onto the server

Either push this repo to GitHub/GitLab and clone it:

```bash
mkdir -p /opt && cd /opt
git clone <your-repo-url> api && cd api
```

…or, with no Git remote yet, rsync from your Mac:

```bash
# from the project root on your Mac
rsync -av --exclude node_modules --exclude .git ./ root@SERVER_IP:/opt/api/
```

## 4. Set secrets

On the server, in `/opt/api`:

```bash
cp .env.production.example .env.production
# generate strong values:
echo "POSTGRES_PASSWORD=$(openssl rand -base64 48)" >  .env.production
echo "JWT_SECRET=$(openssl rand -base64 48)"        >> .env.production
```

`.env.production` is gitignored — keep it only on the server.

## 5. Launch

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

This builds the image, starts Postgres, runs migrations once, then starts the
app behind Caddy.

## 6. Verify

```bash
curl -s -X POST http://SERVER_IP/graphql \
  -H 'content-type: application/json' \
  -d '{"query":"{ __typename }"}'
# -> {"data":{"__typename":"Query"}}
```

GraphiQL is disabled in production, so `/graphql` is a POST-only JSON endpoint.

---

## Operations

**Logs**

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f app
```

**Update / redeploy** (after `git pull` or rsync)

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

Migrations re-run automatically (the migrator is idempotent — already-applied
migrations are skipped).

**Backups** (nightly `pg_dump` via cron)

```bash
crontab -e
# 0 3 * * *  docker exec api-postgres-1 pg_dump -U postgres leo_api_gql | gzip > /opt/backups/db-$(date +\%F).sql.gz
```

(Adjust the container name from `docker compose ps`.)

## Adding a domain + HTTPS later

1. Point a DNS **A record** (e.g. `api.example.com`) at `SERVER_IP`.
2. In `Caddyfile`, replace `:80` with the domain:
   ```
   api.example.com {
       reverse_proxy app:4000
   }
   ```
3. `docker compose --env-file .env.production -f docker-compose.prod.yml up -d`

Caddy fetches and renews a Let's Encrypt certificate automatically — no other
changes needed.
