"""FastAPI backend for Golf Trainer: auth profiles, upload, pose tracking, analysis, and 1080x1350 MP4 export."""

from __future__ import annotations

import json
import os
import shutil
import threading
import time
import uuid
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("MPLCONFIGDIR", str(DATA_DIR / ".mplcache"))

from fastapi import Cookie, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.analyzer import analyze_session
from backend.auth import AuthStore, SESSION_TTL_SECONDS
from backend.demo import generate_demo_session
from backend.renderer import export_verification_frames, render_coach_mp4
from backend.tracker import normalize_video, track_video


FRONTEND_DIR = PROJECT_ROOT / "frontend"
COOKIE_NAME = "gt_session"

app = FastAPI(title="Golf Trainer", version="1.1.0")
auth_store = AuthStore(DATA_DIR / "golf_trainer.db")

# In-memory job state (persisted to data/<job_id>/analysis.json + SQLite on completion)
JOBS: dict[str, dict[str, Any]] = {}
EXPORT_JOBS: dict[str, dict[str, Any]] = {}


def _job_dir(job_id: str) -> Path:
    return DATA_DIR / job_id


def _current_user(request: Request) -> dict[str, Any] | None:
    token = request.cookies.get(COOKIE_NAME)
    return auth_store.get_user_by_token(token)


def _set_auth_cookie(resp: JSONResponse, token: str) -> None:
    resp.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        path="/",
    )


def _load_existing_job(job_id: str) -> dict[str, Any] | None:
    if job_id in JOBS:
        return JOBS[job_id]
    analysis_file = _job_dir(job_id) / "analysis.json"
    if analysis_file.exists():
        data = json.loads(analysis_file.read_text())
        coach_mp4 = _job_dir(job_id) / "coach_1080x1350.mp4"
        rec = {
            "job_id": job_id,
            "user_id": data.get("user_id"),
            "status": "done",
            "progress": 1.0,
            "message": "Complete",
            "created_at": data.get("created_at", analysis_file.stat().st_mtime),
            "title": data.get("title", f"Session {job_id[:6]}"),
            "video_url": f"/media/{job_id}/normalized.mp4",
            "coach_mp4_url": f"/media/{job_id}/coach_1080x1350.mp4" if coach_mp4.exists() else None,
            "check_frames": data.get("check_frames", []),
            "analysis": data,
        }
        JOBS[job_id] = rec
        return rec
    return None


def _run_analysis_pipeline(
    job_id: str,
    raw_path: Path,
    height_inches: float,
    handedness: str,
    camera_view: str,
    gender: str,
    title: str,
    user_id: int | None,
) -> None:
    job = JOBS[job_id]
    jdir = _job_dir(job_id)
    norm_path = jdir / "normalized.mp4"

    try:
        job["status"] = "processing"
        job["progress"] = 0.04
        job["message"] = "Normalizing phone video..."
        normalize_video(raw_path, norm_path)

        def on_prog(p: float, msg: str) -> None:
            job["progress"] = round(p, 3)
            job["message"] = msg

        tracking = track_video(norm_path, handedness=handedness, progress_cb=on_prog)

        job["progress"] = 0.80
        job["message"] = "Measuring swing biomechanics & pro benchmarks..."
        analysis = analyze_session(
            tracking,
            height_inches=height_inches,
            handedness=handedness,
            camera_view=camera_view,
            gender=gender,
        )

        job["progress"] = 0.90
        job["message"] = "Generating verification frames..."
        check_files = export_verification_frames(norm_path, analysis, jdir)
        check_urls = [f"/media/{job_id}/{f}" for f in check_files]

        analysis["created_at"] = time.time()
        analysis["title"] = title
        analysis["user_id"] = user_id
        analysis["check_frames"] = check_urls
        (jdir / "analysis.json").write_text(json.dumps(analysis))
        auth_store.record_swing_session(job_id, user_id, title, analysis)

        job["status"] = "done"
        job["progress"] = 1.0
        job["message"] = "Analysis complete!"
        job["video_url"] = f"/media/{job_id}/normalized.mp4"
        job["check_frames"] = check_urls
        job["analysis"] = analysis
    except Exception as exc:
        job["status"] = "error"
        job["message"] = str(exc)


# --- Auth Models & Routes ---
class RegisterReq(BaseModel):
    username: str
    password: str
    display_name: str = ""
    height_inches: float = 70.0
    handedness: str = "right"
    camera_view: str = "auto"
    gender: str = "male"
    handicap: str = ""


class LoginReq(BaseModel):
    username: str
    password: str


class ProfileUpdateReq(BaseModel):
    display_name: str | None = None
    height_inches: float | None = None
    handedness: str | None = None
    camera_view: str | None = None
    gender: str | None = None
    handicap: str | None = None


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/auth/me")
def auth_me(request: Request) -> JSONResponse:
    user = _current_user(request)
    return JSONResponse({"user": user})


@app.post("/api/auth/register")
def auth_register(body: RegisterReq) -> JSONResponse:
    try:
        user, token = auth_store.register(
            username=body.username,
            password=body.password,
            display_name=body.display_name,
            height_inches=body.height_inches,
            handedness=body.handedness,
            camera_view=body.camera_view,
            gender=body.gender,
            handicap=body.handicap,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    resp = JSONResponse({"user": user})
    _set_auth_cookie(resp, token)
    return resp


@app.post("/api/auth/login")
def auth_login(body: LoginReq) -> JSONResponse:
    try:
        user, token = auth_store.login(body.username, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))
    resp = JSONResponse({"user": user})
    _set_auth_cookie(resp, token)
    return resp


@app.post("/api/auth/logout")
def auth_logout(request: Request) -> JSONResponse:
    token = request.cookies.get(COOKIE_NAME)
    auth_store.logout(token)
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(COOKIE_NAME, path="/")
    return resp


@app.patch("/api/auth/profile")
def auth_update_profile(body: ProfileUpdateReq, request: Request) -> JSONResponse:
    user = _current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Not signed in")
    updated = auth_store.update_profile(
        user_id=int(user["id"]),
        display_name=body.display_name,
        height_inches=body.height_inches,
        handedness=body.handedness,
        camera_view=body.camera_view,
        gender=body.gender,
        handicap=body.handicap,
    )
    return JSONResponse({"user": updated})


# --- Sessions & Analysis Routes ---
@app.get("/api/sessions")
def list_sessions(request: Request) -> list[dict[str, Any]]:
    user = _current_user(request)
    user_id = int(user["id"]) if user else None
    items = auth_store.list_sessions_for_user(user_id)
    for it in items:
        it["has_coach_mp4"] = (_job_dir(it["job_id"]) / "coach_1080x1350.mp4").exists()
    return items


@app.post("/api/analyze")
async def analyze_upload(
    request: Request,
    file: UploadFile = File(...),
    height_inches: float = Form(70.0),
    handedness: str = Form("right"),
    camera_view: str = Form("auto"),
    gender: str = Form("male"),
) -> JSONResponse:
    user = _current_user(request)
    user_id = int(user["id"]) if user else None
    norm_gender = "female" if str(gender).lower() == "female" else "male"

    job_id = uuid.uuid4().hex[:10]
    jdir = _job_dir(job_id)
    jdir.mkdir(parents=True, exist_ok=True)

    orig_name = Path(file.filename or "swing.mp4").name
    ext = Path(orig_name).suffix.lower() or ".mp4"
    raw_path = jdir / f"upload{ext}"

    with raw_path.open("wb") as out_f:
        shutil.copyfileobj(file.file, out_f)

    title = Path(orig_name).stem or f"Swing {job_id[:6]}"
    JOBS[job_id] = {
        "job_id": job_id,
        "user_id": user_id,
        "status": "queued",
        "progress": 0.01,
        "message": "Upload received, starting...",
        "created_at": time.time(),
        "title": title,
        "video_url": None,
        "coach_mp4_url": None,
        "check_frames": [],
        "analysis": None,
    }

    t = threading.Thread(
        target=_run_analysis_pipeline,
        args=(job_id, raw_path, float(height_inches), handedness, camera_view, norm_gender, title, user_id),
        daemon=True,
    )
    t.start()
    return JSONResponse({"job_id": job_id})


@app.post("/api/demo")
def create_demo(
    request: Request,
    height_inches: float = Form(70.0),
    handedness: str = Form("right"),
    gender: str = Form("male"),
) -> JSONResponse:
    user = _current_user(request)
    user_id = int(user["id"]) if user else None
    norm_gender = "female" if str(gender).lower() == "female" else "male"

    job_id = f"demo-{uuid.uuid4().hex[:6]}"
    jdir = _job_dir(job_id)
    jdir.mkdir(parents=True, exist_ok=True)
    norm_path = jdir / "normalized.mp4"

    tracking = generate_demo_session(norm_path, num_swings=3)
    analysis = analyze_session(
        tracking,
        height_inches=float(height_inches),
        handedness=handedness,
        camera_view="dtl",
        gender=norm_gender,
    )
    check_files = export_verification_frames(norm_path, analysis, jdir)
    check_urls = [f"/media/{job_id}/{f}" for f in check_files]

    analysis["created_at"] = time.time()
    analysis["title"] = "3-Swing Range Demo"
    analysis["user_id"] = user_id
    analysis["check_frames"] = check_urls
    (jdir / "analysis.json").write_text(json.dumps(analysis))
    auth_store.record_swing_session(job_id, user_id, analysis["title"], analysis)

    JOBS[job_id] = {
        "job_id": job_id,
        "user_id": user_id,
        "status": "done",
        "progress": 1.0,
        "message": "Demo ready!",
        "created_at": analysis["created_at"],
        "title": analysis["title"],
        "video_url": f"/media/{job_id}/normalized.mp4",
        "coach_mp4_url": None,
        "check_frames": check_urls,
        "analysis": analysis,
    }
    return JSONResponse({"job_id": job_id})


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> JSONResponse:
    job = _load_existing_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Session not found")
    coach_mp4 = _job_dir(job_id) / "coach_1080x1350.mp4"
    if coach_mp4.exists():
        job["coach_mp4_url"] = f"/media/{job_id}/coach_1080x1350.mp4"
    return JSONResponse(job)


def _run_mp4_export(job_id: str) -> None:
    st = EXPORT_JOBS[job_id]
    job = _load_existing_job(job_id)
    if not job or not job.get("analysis"):
        st["status"] = "error"
        st["message"] = "Analysis not ready"
        return
    jdir = _job_dir(job_id)
    norm_path = jdir / "normalized.mp4"
    out_mp4 = jdir / "coach_1080x1350.mp4"
    try:
        st["status"] = "rendering"
        st["progress"] = 0.02
        st["message"] = "Rendering 1080×1350 coach MP4..."

        def on_prog(p: float, msg: str) -> None:
            st["progress"] = round(p, 3)
            st["message"] = msg

        render_coach_mp4(norm_path, job["analysis"], out_mp4, progress_cb=on_prog)
        st["status"] = "done"
        st["progress"] = 1.0
        st["message"] = "Coach MP4 ready!"
        st["url"] = f"/media/{job_id}/coach_1080x1350.mp4"
        job["coach_mp4_url"] = st["url"]
    except Exception as exc:
        st["status"] = "error"
        st["message"] = str(exc)


@app.post("/api/jobs/{job_id}/export-mp4")
def start_export_mp4(job_id: str) -> JSONResponse:
    job = _load_existing_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Session not found")
    out_mp4 = _job_dir(job_id) / "coach_1080x1350.mp4"
    if out_mp4.exists():
        url = f"/media/{job_id}/coach_1080x1350.mp4"
        EXPORT_JOBS[job_id] = {"status": "done", "progress": 1.0, "message": "Coach MP4 ready!", "url": url}
        return JSONResponse(EXPORT_JOBS[job_id])

    existing = EXPORT_JOBS.get(job_id)
    if existing and existing.get("status") == "rendering":
        return JSONResponse(existing)

    EXPORT_JOBS[job_id] = {"status": "rendering", "progress": 0.01, "message": "Starting render...", "url": None}
    threading.Thread(target=_run_mp4_export, args=(job_id,), daemon=True).start()
    return JSONResponse(EXPORT_JOBS[job_id])


@app.get("/api/jobs/{job_id}/export-status")
def get_export_status(job_id: str) -> JSONResponse:
    out_mp4 = _job_dir(job_id) / "coach_1080x1350.mp4"
    if out_mp4.exists():
        return JSONResponse(
            {"status": "done", "progress": 1.0, "message": "Coach MP4 ready!", "url": f"/media/{job_id}/coach_1080x1350.mp4"}
        )
    st = EXPORT_JOBS.get(job_id)
    if not st:
        return JSONResponse({"status": "idle", "progress": 0.0, "message": "", "url": None})
    return JSONResponse(st)


@app.get("/media/{job_id}/{filename}")
def serve_media(job_id: str, filename: str) -> FileResponse:
    safe_name = Path(filename).name
    target = _job_dir(job_id) / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Media file not found")
    media_type = "video/mp4" if safe_name.endswith(".mp4") else "image/jpeg"
    return FileResponse(target, media_type=media_type)


if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/manifest.webmanifest")
def serve_manifest() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/sw.js")
def serve_sw() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "sw.js", media_type="application/javascript")
