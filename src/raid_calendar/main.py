import asyncio
import mimetypes
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from raid_calendar.api.deps import require_invite
from raid_calendar.api.routes import (
    guilds,
    invite,
    pictures,
    players,
    raids,
    schedules,
    sheets,
    special_days,
    weeks,
)
from raid_calendar.core.config import settings
from raid_calendar.services import guild, kills, raid_helper

mimetypes.add_type("font/woff2", ".woff2")

CHECK_EVERY = 5 * 60  # seconds


async def keep_up() -> None:
    """Look for new logs and keep Discord up to date, even if nobody visits the website."""
    while True:
        await asyncio.sleep(CHECK_EVERY)
        await run_in_threadpool(guild.refresh)
        await run_in_threadpool(kills.refresh_kills)
        await run_in_threadpool(raid_helper.refresh)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    task = asyncio.create_task(keep_up())
    yield
    task.cancel()


app = FastAPI(
    lifespan=lifespan,
    title=settings.app_name,
    version="0.1.0",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


def frontend_version() -> str:
    """Identify the front end being served. It changes with every build."""
    index = Path(settings.frontend_dir) / "index.html"
    return sha256(index.read_bytes()).hexdigest()[:12] if index.is_file() else "dev"


VERSION = frontend_version()


@app.middleware("http")
async def private_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers["X-Robots-Tag"] = "noindex"  # keep the site out of search engines
    response.headers["X-App-Version"] = VERSION  # open tabs notice when it changes
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


api = APIRouter(prefix="/api", dependencies=[Depends(require_invite)])
api.include_router(guilds.router)
api.include_router(players.router)
api.include_router(raids.router)
api.include_router(schedules.router)
api.include_router(sheets.router)
api.include_router(special_days.router)
api.include_router(weeks.router)
app.include_router(api)
# These two answer without the invite key
app.include_router(invite.router, prefix="/api")
app.include_router(pictures.router, prefix="/api")


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str) -> FileResponse:
    """Serve the built front end. Unknown paths get index.html: React decides what to show."""
    root = Path(settings.frontend_dir).resolve()
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    file = (root / path).resolve()
    if path and file.is_relative_to(root) and file.is_file():
        # Built assets have a hash in their name, so browsers can keep them forever
        cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return FileResponse(file, headers={"Cache-Control": cache})
    if path.startswith("assets/") or not (root / "index.html").is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})
