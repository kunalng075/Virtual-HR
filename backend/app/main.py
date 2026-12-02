import asyncio
from contextlib import asynccontextmanager
import logging

import jwt
from fastapi import Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

if __package__:
    from .config import BASE_DIR, get_settings
    from .database import get_connection, get_db, init_db
    from .realtime import ws_manager
    from .routes import auth, candidates, interviews, tasks, users
    from .security import decode_token_user_id
else:
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.config import BASE_DIR, get_settings
    from app.database import get_connection, get_db, init_db
    from app.realtime import ws_manager
    from app.routes import auth, candidates, interviews, tasks, users
    from app.security import decode_token_user_id

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
DEV_DEFAULT_JWT_SECRET = "dev-only-change-in-production-virtualhr-key"
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    ws_manager.set_loop(asyncio.get_running_loop())
    if get_settings().jwt_secret_key == DEV_DEFAULT_JWT_SECRET:
        logger.warning("Using local-dev-only JWT_SECRET_KEY fallback; set JWT_SECRET_KEY in production.")
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Virtual HR + ATS API", version="1.0.0", lifespan=lifespan)

    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Unable to process request right now. Please try again."},
        )

    @app.get("/api/health", tags=["health"])
    def health_check(db=Depends(get_db)):
        db.execute("SELECT 1").fetchone()
        return {"status": "ok"}

    @app.websocket("/api/ws")
    async def websocket_updates(websocket: WebSocket, token: str = Query(default="")):
        try:
            user_id = decode_token_user_id(token)
        except (jwt.PyJWTError, KeyError, ValueError):
            await websocket.close(code=4401)
            return

        conn = get_connection()
        try:
            user = conn.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        finally:
            conn.close()

        if not user:
            await websocket.close(code=4401)
            return

        await ws_manager.connect(websocket)
        try:
            while True:
                await websocket.receive_text()
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket)
        except Exception:
            ws_manager.disconnect(websocket)

    app.include_router(auth.router, prefix="/api")
    app.include_router(users.router, prefix="/api")
    app.include_router(tasks.router, prefix="/api")
    app.include_router(candidates.router, prefix="/api")
    app.include_router(interviews.router, prefix="/api")

    if FRONTEND_DIST.is_dir():
        assets_dir = FRONTEND_DIST / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        dist_root = FRONTEND_DIST.resolve()
        index_file = dist_root / "index.html"

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str):
            if full_path == "api" or full_path.startswith("api/"):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Endpoint not found.")

            if full_path:
                candidate = (dist_root / full_path).resolve()
                if candidate.is_relative_to(dist_root) and candidate.is_file():
                    return FileResponse(str(candidate))

            return FileResponse(str(index_file))

    return app


app = create_app()
