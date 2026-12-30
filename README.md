# Raid Calendar

A small web app to organize the weekly raids of a group of friends in WoW Forever: who is coming,
which characters are still free this week, what died and who got the loot.

- **Week view** from reset to reset (Wednesday 05:00 CET), with signups by character and role
  (tank, healer, DPS or flex) and a countdown to the next reset.
- **Raids over several days:** an unfinished raid continues in a second part that keeps the bosses
  already dead.
- **Saves**, worked out from the bosses killed in each raid and from anyone's public logs, so raids
  done elsewhere show up too.
- **Character sheets:** gear, enchants, item level, talent trees and stats from the Blizzard API.
- **Group picture** of every raid, frozen with the clothes of that day once it is over.
- **Warcraft Logs import:** paste a report link to fill in the bosses killed, wipes, kill times
  and who came, after checking a preview.
- **Boss pages:** how each fight goes, how it went with us, what it drops and who got it.
- **Raids that add themselves:** when three or more of the group are in the same public log, the raid
  appears while it is still going on, takes the date proposed for that night and closes by itself.
- **Progress:** first kill, number of kills and best time of every boss.
- **Loot import** from the [Gargul](https://github.com/papa-smurf/Gargul) addon, safe to repeat.
- **Invite link** instead of accounts.

**Stack:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL, React, TypeScript, Tailwind,
Docker, GitHub Actions.

## Run it locally

```bash
cp .env.example .env     # set POSTGRES_PASSWORD and INVITE_KEY (openssl rand -hex 16)
docker compose up -d --build
```

Open `http://localhost:8001/#k=<your INVITE_KEY>`, or `http://localhost:8001/<your INVITE_WORD>` if
you set one. The API docs are at `/api/docs`.

### Development

```bash
docker compose exec db createdb -U raids raids_test   # only the first time
uv run pytest
uv run ruff check . && uv run ruff format .
cd frontend && npm install && npm run dev             # live reload, uses the API on port 8001
```

## Admin mode

Set `ADMIN_KEY` in `.env` and open `https://your-domain/#admin=<ADMIN_KEY>` once. The admin can edit
any player and is the only one who can delete players and raids.

## Reading logs

Create a client at [warcraftlogs.com/api/clients](https://www.warcraftlogs.com/api/clients) and set
`WCL_CLIENT_ID` and `WCL_CLIENT_SECRET` in `.env`. Without them, logs are only linked.

Character sheets need a client from the
[Battle.net developer portal](https://community.developer.battle.net) in `BLIZZARD_CLIENT_ID` and
`BLIZZARD_CLIENT_SECRET`. Without them, the sheets are hidden. With the name of
your guild in `GUILD_NAME`, all its characters are added too, and anyone can say which ones are theirs.

## Design decisions

- **Logs are matched by encounter ID,** because boss names differ slightly between sites. Only the
  report code is taken from the pasted link, so the server never opens an arbitrary address.
- **Saves are derived, not stored.** They come from joining signups and boss kills, so correcting a
  raid corrects the saves. Only kills from outside the group have a table.
- **The reset is fixed in UTC** (04:00). A raid at 00:30 on Wednesday belongs to the previous week.
- **Trust instead of accounts.** One shared key gives access, and anyone inside can edit anything.
  Deleting needs a second key, checked by the API. Each device can create one player, which stops
  jokes but not someone determined.
  The key travels in the URL fragment, which browsers never send to servers, so it stays out of logs.
- **Loot imports are idempotent.** Gargul gives every award an ID, and a unique constraint per raid
  makes pasting the same export twice harmless.
- **One process serves the API and the front end**, to save memory on a 1 GB server.

## Credits

Class icons from [game-icons.net](https://game-icons.net), under CC BY 3.0.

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

Data and pictures from other projects are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
