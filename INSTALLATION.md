# Installing NEXUS

Two pieces:

- **the server**, on your computer: keeps a copy of your data, syncs the phone and runs the AI jobs;
- **the Android app**, which also works on its own when the server is off.

## 0. Requirements

- Linux, or Windows 10/11 with WSL 2; 8 GB of RAM and 15 GB free.
- Docker, Git, Node 20 (`.nvmrc`) and pnpm 9.
- A free **Gemini API key** (<https://aistudio.google.com>). The API does not start without it.
- Optional: a **Claude** subscription. Without it Gemini does everything except the journal's AI.
- To build the app: JDK 17 and the Android SDK.

## 1. Configure

```bash
git clone <this repository> nexus && cd nexus
cp .env.example .env
```

| Variable | Value |
| --- | --- |
| `NEXUS_POSTGRES_PASSWORD` | a password you invent (letters and digits) |
| `NEXUS_DATABASE_URL` | replace `yourpassword` with the same one |
| `NEXUS_NEO4J_PASSWORD` | another one, 8 characters or more |
| `NEXUS_JWT_SECRET`, `NEXUS_JWT_REFRESH_SECRET`, `NEXUS_TOTP_ENCRYPTION_KEY` | three different `openssl rand -hex 32` |
| `NEXUS_GEMINI_API_KEY` | your Gemini key |
| `NEXUS_CLAUDE_OAUTH_TOKEN` | optional: output of `claude setup-token` |
| `NEXUS_DIGEST_*` | leave empty unless you want the e-mail digest |

Never commit or share `.env`.

## 2. Start the server

```bash
cd infrastructure
docker compose --env-file ../.env up -d --build
docker compose --env-file ../.env exec api sh -c "cd apps/api && npx prisma migrate deploy"
docker compose --env-file ../.env restart api
curl http://localhost:3001/health          # {"status":"ok"}
```

Always pass `--env-file ../.env`. The API listens on port 3001 of every network interface; the databases only on
`127.0.0.1`. To change the API address, set `NEXUS_API_BIND` (for example `127.0.0.1:3001`).

This setup serves plain HTTP: keep it on your home network or a VPN. For a public server with HTTPS, see
`docker-compose.oracle.yml`, `.env.oracle.example` and `Caddyfile`.

## 3. Create your account

```bash
docker compose --env-file ../.env exec api node apps/api/dist/apps/api/src/scripts/create-user.js you@example.com YourName
```

It asks for a password (12 characters or more) twice. The prompts are in French. The first name is the one the AI
uses for you. Running it again changes the password without erasing anything.

## 4. Build the Android app

```bash
pnpm install
pnpm --filter @nexus/types build
cd apps/mobile
CI=1 npx expo prebuild --platform android
cd android && ./gradlew assembleDebug      # NEXUS Dev: then run `npx expo start` in apps/mobile
```

A release build (`assembleRelease`) needs your own signing key, declared as `NEXUS_UPLOAD_STORE_FILE`,
`NEXUS_UPLOAD_STORE_PASSWORD`, `NEXUS_UPLOAD_KEY_ALIAS` and `NEXUS_UPLOAD_KEY_PASSWORD` in
`~/.gradle/gradle.properties`.

Optional build variables, in `apps/mobile/.env`: `EXPO_PUBLIC_NEXUS_SERVER` (server address built into the app),
`EXPO_PUBLIC_FEEDBACK_EMAIL` (where in-app feedback goes),
`EXPO_PUBLIC_NEXUS_RESUME_URL` (shows a QR-code button to your résumé) and `EXPO_PUBLIC_NEXUS_SITE_URL` (link in the
web demo's banner).

## 5. Connect the phone

Find the computer's local address (`ip addr`, or `ipconfig` on Windows), allow inbound port 3001 on a private network,
then enter `http://<address>:3001` in the app and sign in. Away from home, a VPN such as Tailscale works: add its
address as a second line in Settings → Server.

For watch and health data, grant NEXUS read access in Android's Health Connect.

## Updating

```bash
git pull
cd infrastructure
docker compose --env-file ../.env up -d --build
docker compose --env-file ../.env exec api sh -c "cd apps/api && npx prisma migrate deploy"
docker compose --env-file ../.env restart api
```

## Troubleshooting

`docker compose --env-file ../.env logs --tail 50 api`. A VPN on the computer may block the local network.
