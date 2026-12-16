# Runbook — Migrating NEXUS to Oracle Cloud Always Free

Companion to `hosting-comparison-2026-07-23.md` (the research/decision) — this is the
step-by-step to actually execute it. Prepared 2026-07-23, revised 2026-09-27 for the current
stack (Gemini instead of Ollama, no web app, mobile reachability probe, systemd backup timer).
Infra files: `infrastructure/docker-compose.oracle.yml`, `infrastructure/Caddyfile`,
`.env.oracle.example`, `infrastructure/scripts/{start-oracle,backup,restore-test}.sh`.

The API has rate-limiting (`apps/api/src/plugins/rate-limit.ts`) and 2FA, the prerequisites
for exposing it on the public internet.

Throughout, `dc` is this shorthand — define it on the VM once you're in the repo (step 7):
```bash
alias dc='docker compose --env-file ~/Second-BRAIN-/.env -f ~/Second-BRAIN-/infrastructure/docker-compose.oracle.yml'
```
(Without `--env-file`, Compose looks for `.env` next to the compose file, in `infrastructure/`,
and every `${NEXUS_…}` comes out empty.)

---

## 1. Create the Oracle Cloud account

1. Sign up at oracle.com/cloud/free — requires a credit card for identity verification, never
   charged while you stay within Always Free limits.
2. Everything must tell one consistent story: name and billing address exactly as the bank
   has them, no VPN (commercial VPN IPs are flagged as masking your location). From abroad,
   tethering over a French SIM's mobile data usually exits through the French carrier.
3. Oracle's fraud check answers with one generic error ("We're unable to complete your sign
   up…") and does not say which field. After a couple of failures, retries are refused
   regardless of what you enter — stop and ask Oracle support (chat on the Free Tier page)
   for a manual review instead.
4. **Home region**: chosen at signup, permanent, and Always Free resources exist only there —
   France Central (Paris) or France South (Marseille).

## 2. Create the VM

1. Compute → Instances → Create Instance.
2. **Image**: Canonical Ubuntu (22.04 or 24.04 LTS), aarch64 (ARM) build.
3. **Shape**: "Ampere" → `VM.Standard.A1.Flex` → set to the Always Free allotment currently
   shown in your console (Oracle has changed this figure before without notice, so use
   whatever the console currently offers as "Always Free eligible").
   - If ARM capacity is unavailable in your region at creation time (a known, reported Oracle
     Always Free friction point), retry over the next hours/days.
4. **Networking**: use the default VCN, "Assign a public IPv4 address" checked.
5. **SSH keys**: upload your public key (or generate a new pair and download the private key —
   you cannot recover it later if you don't).
6. Create. Note the instance's public IP once it's running.

## 3. Open the required ports

Two separate firewalls both need opening (a very common first-time trap — one alone isn't
enough):

1. **Oracle's Security List** (VCN → your VCN → Security Lists → default): add ingress rules
   for TCP 80 and TCP 443 from `0.0.0.0/0`.
2. **The VM's own firewall** (Ubuntu images ship `iptables`/`netfilter` rules that also block
   these ports by default):
   ```bash
   sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save   # or: sudo apt install iptables-persistent
   ```

## 4. Point a domain at the VM

Any of these work — pick whichever you already have or find simplest:
- A domain you own: add an `A` record to the VM's public IP.
- Free subdomain: DuckDNS (`yourname.duckdns.org`) or a free Cloudflare-managed domain.

Caddy (step 8) needs this to resolve **before** it first starts, so it can request the Let's
Encrypt certificate successfully.

## 5. Install Docker on the VM

```bash
ssh ubuntu@<vm-public-ip>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# log out and back in for the group change to take effect
```

## 6. Create the Neo4j AuraDB Free instance

1. console.neo4j.io → sign up (free, no card required) → "New Instance" → **AuraDB Free**.
2. Aura shows the **connection URI, username, and password exactly once** at creation — copy
   all three immediately into a password manager. You'll paste them into `.env` (step 7).
3. Note: this instance auto-pauses and is **deleted after 30 days of total inactivity** — see
   the "Ongoing maintenance" section below.

## 7. Clone the repo and prepare the environment

```bash
git clone <your-repo-url> ~/Second-BRAIN-
cd ~/Second-BRAIN-
cp .env.oracle.example .env
chmod 600 .env
nano .env   # fill in every value — see the comments in the file itself
```

Which values come from where:
- `NEXUS_JWT_SECRET`, `NEXUS_JWT_REFRESH_SECRET`: **new** — `openssl rand -hex 32` twice. (The
  only effect is that the phone has to log in again.)
- `NEXUS_TOTP_ENCRYPTION_KEY`: **copied from the PC's `.env`**. `users.totpSecret` is stored
  encrypted with it; a new key makes the restored 2FA secret unreadable and locks you out.
- `NEXUS_GEMINI_API_KEY`: the PC's key — the API refuses to start without it.
- `NEXUS_DIGEST_IMAP_*`, `NEXUS_DIGEST_SENDER`: the PC's values, or empty to leave the digest off.
- Neo4j: the three Aura values from step 6.

Then add the `dc` alias from the top of this runbook to `~/.bashrc`.

## 8. First deploy

```bash
./infrastructure/scripts/start-oracle.sh
```

It builds the API image, starts postgres and redis, applies the Prisma migrations (the
production image has no pnpm — the script calls `./node_modules/.bin/prisma` directly), then
starts the API and Caddy and waits for them to be healthy. Re-run it after every `git pull`:
a migration with nothing to apply is a no-op.

Whisper is not started: dictations go to Gemini (`NEXUS_TRANSCRIPTION_PROVIDER=gemini`). To
switch back, set `NEXUS_TRANSCRIPTION_PROVIDER=whisper` in `.env` and start with
`COMPOSE_PROFILES=whisper ./infrastructure/scripts/start-oracle.sh`.

Check it end to end — Caddy's first request triggers the Let's Encrypt certificate issuance
(a few seconds):
```bash
curl https://<your-domain>/health   # → {"status":"ok"}, answered by the API itself
```
If it fails, double check step 4 (DNS must already resolve) and step 3 (both firewalls open);
`dc logs caddy api` shows why.

## 9. Move the PC's data to the VM

The VM starts empty. The PC's latest backup archive (`postgres.dump` + `uploads/`) carries
everything; Neo4j is rebuilt from Postgres afterwards.

1. **On the PC** — take a fresh archive (a second run the same day keeps the earlier one in
   `backups/manual/`), then copy it over:
   ```bash
   ./infrastructure/scripts/backup.sh
   scp backups/daily/nexus-$(date +%F).tar.gz ubuntu@<vm-public-ip>:~/
   ```
   From here on, don't add anything in the app until step 10 — it would land on the PC only.
2. **On the VM** — restore with the API stopped, so no worker writes mid-restore:
   ```bash
   dc stop caddy api
   mkdir -p ~/nexus-restore && tar -xzf ~/nexus-*.tar.gz -C ~/nexus-restore
   dc exec -T postgres pg_restore -U nexus -d nexus --clean --if-exists --no-owner --exit-on-error \
     < ~/nexus-restore/postgres.dump
   cp -a ~/nexus-restore/uploads/. ~/Second-BRAIN-/apps/api/uploads/
   ./infrastructure/scripts/start-oracle.sh   # applies any migration newer than the dump
   ```
   `--clean --if-exists` replaces the empty schema step 8 created with the PC's.
3. **Rebuild the Idea Graph on Aura** — Aura is empty; this queues every note and dream, and
   the embedding worker re-syncs the graph edges (pacing itself on Gemini's free-tier quota,
   so a large base takes a while):
   ```bash
   dc exec api node apps/api/dist/apps/api/src/scripts/reembed.js
   ```
4. **Retire the PC stack** once step 10 works, so there is only one source of truth:
   ```bash
   # on the PC — `down` WITHOUT -v: keep the PC's volumes as a fallback copy
   docker compose --env-file .env -f infrastructure/docker-compose.yml down
   systemctl --user disable --now nexus-backup.timer
   ```

## 10. Point the mobile app at the new server

No app code change needed — `apps/mobile/src/store/ui.store.ts`'s `pcBaseUrl` accepts any URL.
On the phone: Réglages → adresse du serveur → `https://<your-domain>`, then log in again
(new JWT secrets) with your password and 2FA code.

The reachability probe (`offline/network-monitor.ts`) GETs `<server>/health`; the Caddyfile
routes that path to the API, so the app shows "away" when the API is down, not just Caddy.

(Optional polish, not required: `app/settings/index.tsx`'s placeholder text suggests a LAN IP
format — worth a copy update once this is live.)

## 11. Backups

`backup.sh` archives Postgres (the source of truth, embeddings included — `architecture.md`:
"Neo4j stores topology only") and `apps/api/uploads/`. Its defaults are the PC's, so the VM
overrides two of them in a systemd drop-in — written **before** installing the timer, whose
first run can fire immediately:

```bash
mkdir -p ~/.config/systemd/user/nexus-backup.service.d
cat > ~/.config/systemd/user/nexus-backup.service.d/oracle.conf <<'EOF'
[Service]
Environment=NEXUS_COMPOSE_FILE=%h/Second-BRAIN-/infrastructure/docker-compose.oracle.yml
# No second disk on the VM — empty skips the mirror (unset would mean the PC's /mnt/m path).
Environment=NEXUS_BACKUP_MIRROR_DIR=
EOF
sudo loginctl enable-linger $USER
./infrastructure/scripts/install-backup-timer.sh
systemctl --user start nexus-backup.service && journalctl --user -u nexus-backup.service -n 20
```

A backup that only lives on the machine it protects isn't a real backup — pull the archives
to the PC regularly:
```bash
# on the PC
rsync -rt ubuntu@<vm-public-ip>:Second-BRAIN-/backups/ /mnt/m/Backups/NEXUS-oracle/
```
Restore drill on the VM, monthly:
`NEXUS_COMPOSE_FILE=infrastructure/docker-compose.oracle.yml ./infrastructure/scripts/restore-test.sh`

## Ongoing maintenance (the real trade-off vs. "the PC is already on at home")

- **Updating NEXUS**: `git pull && ./infrastructure/scripts/start-oracle.sh`.
- **OS/Docker updates**: `sudo apt update && sudo apt upgrade` periodically; re-pull images
  (`dc pull`, then `start-oracle.sh`) for security patches.
- **Neo4j Aura inactivity**: normal app usage (any semantic search/graph view) resets Aura's
  30-day inactivity clock — only a genuinely long pause in using NEXUS is a real risk. If it's
  ever deleted: new instance, new values in `.env`, `start-oracle.sh`, then `reembed.js`.
- **Oracle Always Free isn't a contractual SLA**: capacities have changed before without
  notice (see the hosting comparison) and the community reports occasional account
  suspensions. Keep the backups flowing to the PC and know you could redeploy this same
  compose file to any other VM (step 9 works from any archive).
- **Secrets are now internet-adjacent**: the DB/Redis/Neo4j credentials in `.env` protect
  services that sit behind a machine reachable from the internet (even though the DB ports
  themselves aren't published — see below). `.env` is `.gitignore`d and `chmod 600`.

## What's deliberately different from the dev compose (and why)

- **No Neo4j container** — AuraDB Free instead, so the small VM isn't also running a
  memory-hungry graph database alongside everything else.
- **Whisper only on demand** (`--profile whisper`) — Gemini transcribes dictations, so the
  container would hold 1-2 GB of RAM for nothing.
- **Postgres/Redis/Whisper publish no host ports** — dev exposes `5432`/`6379` etc. to the
  host for local debugging convenience; on a publicly-reachable VM those ports are simply not
  exposed at all, reachable only from the `api` container over the internal Docker network.
- **Caddy instead of nginx** — automatic HTTPS certificate issuance and renewal from a short
  Caddyfile, versus nginx needing a separate certbot container/cron to manage Let's Encrypt.
