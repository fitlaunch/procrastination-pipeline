from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


app = FastAPI(title="Project Management MVP")
static_dir = Path(__file__).resolve().parent.parent / "static"


@app.get("/", response_class=FileResponse)
async def root() -> FileResponse:
    return FileResponse(static_dir / "index.html")


@app.get("/api/status")
async def status() -> dict[str, str]:
    return {"status": "ok"}


app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
