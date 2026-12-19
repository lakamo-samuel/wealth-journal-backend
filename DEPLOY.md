# Deploying the backend

The backend is ready for any host that runs Node.js 22+ with a PostgreSQL 17 database, such as Railway, Render or
Fly.io. Nothing here is tied to one host.

## What happens on deploy

| Step | Command | What it does |
|---|---|---|
| Install | `pnpm install --frozen-lockfile` | Exactly the versions in `pnpm-lock.yaml` |
| Build | `pnpm build` | Compiles TypeScript into `dist/` |
| Start | `pnpm start` | Applies any new database migrations, then starts the server |

Migrations run on every start (`dist/database/migrate.js`). Each is applied once, in order, so a release never
runs against tables it doesn't expect. If a migration fails, the server does not start and the previous release
keeps running.

## Settings

Set these as environment variables on the host. Never commit them.

| Setting | Required | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `DATABASE_URL` | yes | The host's PostgreSQL connection string |
| `ACCESS_TOKEN_SECRET` | yes | A random string (at least 32 characters; 64 is better), e.g. `openssl rand -base64 48` |
| `REFRESH_TOKEN_SECRET` | yes | A different random string of the same length |
| `PASSWORD_RESET_SECRET` | recommended | A third random string; without it, reset codes are signed with `ACCESS_TOKEN_SECRET` |
| `RESEND_API_KEY`, `EMAIL_FROM` | yes in production | From Resend, for password reset codes; `EMAIL_FROM` like `Wealth Journal <no-reply@yourdomain>` |
| `CORS_ORIGINS` | yes | The website's address, e.g. `https://wealthjournal.pages.dev`, so its invite page can read challenge details |
| `TRUST_PROXY_HOPS` | yes on most hosts | `1` behind the host's proxy, so sign-in limits see each visitor, not the proxy |
| `PORT` | no | Most hosts set this themselves |
| `SENTRY_DSN` | no | From Sentry, to receive error reports |

The app needs no CORS entry: phones don't use it.

## Health check

Point the host's health check at `GET /api/v1/health`. It answers 200 only while the database is reachable,
and 503 otherwise, so the host can restart or hold back a broken release.

## Backups

The database holds everyone's records, so before inviting anyone:

1. Use a database plan with **automatic daily backups and point-in-time recovery**.
2. Restore one backup into a spare database once, to prove it works.
3. Put the backup retention period (for example "7 days") into the website's Privacy Policy, where it currently says
   "a short time" (`website/content/legal.ts`).

## After the first deploy

1. Open `https://<your-api>/api/v1/health` and check it says `ok`.
2. Build the website with `NEXT_PUBLIC_API_URL=https://<your-api>/api/v1`.
3. Build the app with `EXPO_PUBLIC_API_URL` set to the same address (see `frontend/docs/launch.md`).
4. Create featured challenges with `pnpm challenges:public` from a machine that has the production `DATABASE_URL`.

## The website's waitlist

People who join the waitlist on the website are kept in the `waitlist_signups` table. From a machine with the
production `DATABASE_URL`:

- `pnpm waitlist:export > waitlist.csv` downloads everyone, oldest first, for your launch email.
- `pnpm waitlist:remove --email someone@example.com` takes someone off when they ask.

The Privacy Policy promises to delete these addresses once people have been told the app is available, so clear the
table after the launch email has gone out.
