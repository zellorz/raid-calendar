# Raid Calendar

A small web app to organize the weekly raids of a group of friends in WoW Forever: who is coming,
which characters are still free this week, what died and who got the loot.

- **Week view** from reset to reset (Wednesday 05:00 CET), with signups by character and role.
- **Saves**, worked out from the bosses killed in each raid. Raids done elsewhere are marked by hand.
- **Loot import** from the [Gargul](https://github.com/papa-smurf/Gargul) addon, safe to repeat.
- **Invite link** instead of accounts, and a ready-to-paste summary for the Telegram group.

**Stack:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL, React, TypeScript, Tailwind,
Docker, GitHub Actions.

## Run it locally

```bash
cp .env.example .env     # set POSTGRES_PASSWORD and INVITE_KEY (openssl rand -hex 16)
docker compose up -d --build
```

Open `http://localhost:8001/#k=<your INVITE_KEY>`. The API docs are at `/api/docs`.

### Development

```bash
docker compose exec db createdb -U raids raids_test   # only the first time
uv run pytest
uv run ruff check . && uv run ruff format .
cd frontend && npm install && npm run dev             # live reload, uses the API on port 8001
```

## Design decisions

- **Saves are derived, not stored.** They come from joining signups and boss kills, so correcting a
  raid corrects the saves. Only saves from outside the group have a table.
- **The reset is fixed in UTC** (04:00). A raid at 00:30 on Wednesday belongs to the previous week.
- **Trust instead of accounts.** One shared key gives access, and anyone inside can edit anything.
  The key travels in the URL fragment, which browsers never send to servers, so it stays out of logs.
- **Loot imports are idempotent.** Gargul gives every award an ID, and a unique constraint per raid
  makes pasting the same export twice harmless.
- **One process serves the API and the front end**, to save memory on a 1 GB server.

## Deploy

The app publishes no ports. It joins the `edge` Docker network created by
[service-monitor](https://github.com/zellorz/service-monitor), whose Caddy handles HTTPS.

```bash
docker compose -f compose.prod.yaml up -d --build
```

Database backup:

```bash
docker compose -f compose.prod.yaml exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > backup.sql.gz
```
