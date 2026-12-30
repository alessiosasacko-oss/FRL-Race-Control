# Self-Hosting (Coolify auf eigenem Server)

Die App läuft als normaler Docker-Container (`Dockerfile` im Repo). Daten liegen weiter in Supabase.

## Coolify-Anwendung
- Quelle: GitHub-Repo `alessiosasacko-oss/frl-race-control`, Branch `main`, Build-Pack **Dockerfile**.
- Port: `3000`.
- Build-Variable (öffentlich): `SUPABASE_URL`.
- Laufzeit-Variablen: alle Werte aus Vercel → Settings → Environment Variables (Production) übernehmen,
  `AUTH_URL` auf die neue Adresse setzen (z. B. `https://app.example.de`).
- Discord-Entwicklerportal → OAuth2 → Redirects: `https://<neue-adresse>/api/auth/callback/discord` ergänzen.

## Zeitpläne (früher `vercel.json`, Zeiten in UTC)
Coolify → Anwendung → Scheduled Tasks, Zeitzone UTC:

| Cron (UTC) | Befehl |
|---|---|
| `17 5 * * *` | `node scripts/run-cron.mjs /api/cron/discord-members` |
| `43 6 * * *` | `node scripts/run-cron.mjs /api/cron/automation` |
| `2 13 * * 3` | `node scripts/run-cron.mjs /api/cron/signups` |
| `2 14 * * 3` | `node scripts/run-cron.mjs /api/cron/signups/late` |

`vercel.json` bleibt für einen möglichen Rückweg zu Vercel erhalten.
