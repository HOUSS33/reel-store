"""Ingestion pipeline: download -> thumbnail -> badge/encode -> LLM -> product -> schedule."""
import base64
import hashlib
import json
import logging
import re
import shutil
import subprocess
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from config import settings
from db import session_scope
from llm import generate_metadata
from models import Job, JobStatus, Product
from rules import find_next_slot, get_rules

log = logging.getLogger("pipeline")

# One worker keeps RAM/CPU predictable on small machines and small Railway plans.
_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ingest")

VIDEO_EXTS = {".mp4", ".mkv", ".webm", ".mov", ".m4v"}


def enqueue_job(job_id: int) -> None:
    _executor.submit(_run_safe, job_id)


def _update(job_id: int, **fields) -> None:
    msg = fields.pop("_log", None)
    with session_scope() as db:
        job = db.get(Job, job_id)
        if not job:
            return
        for k, v in fields.items():
            setattr(job, k, v)
        if msg:
            job.add_log(msg)


def _run_safe(job_id: int) -> None:
    try:
        run_job(job_id)
    except Exception as e:
        log.exception("job %s failed", job_id)
        tb = traceback.format_exc(limit=3)
        _update(job_id, status=JobStatus.FAILED, error_message=str(e)[:1000], _log=f"FAILED: {e}\n{tb}")


# ---------------------------------------------------------------- subprocess helpers

def _run(cmd: list[str], what: str) -> subprocess.CompletedProcess:
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    except FileNotFoundError as e:
        raise RuntimeError(f"{what}: executable not found ({cmd[0]}). Is FFmpeg installed and on PATH?") from e
    if res.returncode != 0:
        tail = "\n".join((res.stderr or "").strip().splitlines()[-8:])
        raise RuntimeError(f"{what} failed (code {res.returncode}): {tail}")
    return res


def probe(path: Path) -> dict:
    res = _run([
        settings.FFPROBE_BIN, "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration", "-of", "json", str(path),
    ], "ffprobe")
    data = json.loads(res.stdout or "{}")
    stream = (data.get("streams") or [{}])[0]
    return {
        "width": int(stream.get("width") or 1080),
        "height": int(stream.get("height") or 1920),
        "duration": float((data.get("format") or {}).get("duration") or 0),
    }


# ---------------------------------------------------------------- steps

def _cookie_file() -> str | None:
    if settings.YTDLP_COOKIES_FILE and Path(settings.YTDLP_COOKIES_FILE).exists():
        return settings.YTDLP_COOKIES_FILE
    if settings.YTDLP_COOKIES_B64:
        p = settings.SECRETS_DIR / "cookies.txt"
        marker = settings.SECRETS_DIR / "cookies.src.sha256"
        digest = hashlib.sha256(settings.YTDLP_COOKIES_B64.encode()).hexdigest()
        # Rewrite when the env value changes (new export), otherwise keep the
        # copy yt-dlp has refreshed in place.
        if not p.exists() or not marker.exists() or marker.read_text().strip() != digest:
            raw = base64.b64decode(settings.YTDLP_COOKIES_B64)
            p.write_bytes(raw.replace(b"\r\n", b"\n"))
            marker.write_text(digest)
        return str(p)
    return None


class _YtdlpLogger:
    """Route yt-dlp messages into our logs (warnings explain most download failures)."""

    def debug(self, msg: str) -> None:
        if msg.startswith("[debug] "):
            return
        log.info("yt-dlp: %s", msg)

    def info(self, msg: str) -> None:
        log.info("yt-dlp: %s", msg)

    def warning(self, msg: str) -> None:
        log.warning("yt-dlp: %s", msg)

    def error(self, msg: str) -> None:
        log.error("yt-dlp: %s", msg)


def download(job_id: int, url: str) -> tuple[Path, dict]:
    from yt_dlp import YoutubeDL

    out_dir = settings.DOWNLOADS_DIR / str(job_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    opts = {
        "outtmpl": str(out_dir / "source.%(ext)s"),
        # Any container is fine: FFmpeg re-encodes to H.264/AAC afterwards.
        "format": "bv*+ba/b",
        "format_sort": ["res:1920", "ext:mp4:m4a"],
        "merge_output_format": "mp4",
        "noplaylist": True,
        "quiet": True,
        "noprogress": True,
        "retries": 3,
        "logger": _YtdlpLogger(),
    }
    ff = shutil.which(settings.FFMPEG_BIN) or settings.FFMPEG_BIN
    if Path(ff).exists():
        opts["ffmpeg_location"] = str(Path(ff).parent)
    cookies = _cookie_file()
    if cookies:
        opts["cookiefile"] = cookies
    if settings.YTDLP_PROXY:
        opts["proxy"] = settings.YTDLP_PROXY

    from yt_dlp.utils import DownloadError

    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
    except DownloadError as e:
        if "Requested format is not available" not in str(e):
            raise
        log.warning("format selection failed, retrying with yt-dlp defaults")
        opts.pop("format", None)
        opts.pop("format_sort", None)
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
    if info and info.get("entries"):
        info = info["entries"][0]

    files = sorted(
        (f for f in out_dir.iterdir() if f.suffix.lower() in VIDEO_EXTS and f.stem == "source"),
        key=lambda f: f.stat().st_size, reverse=True,
    )
    if not files:
        raise RuntimeError("yt-dlp finished but no video file was found")
    meta = {
        "title": info.get("title") or "",
        "description": info.get("description") or "",
        "tags": info.get("tags") or [],
        "uploader": info.get("uploader"),
        "duration": info.get("duration"),
        "webpage_url": info.get("webpage_url") or url,
        "extractor": info.get("extractor_key"),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return files[0], meta


def extract_thumbnail(src: Path, job_id: int, duration: float) -> Path:
    out = settings.MEDIA_DIR / f"{job_id}_thumb.jpg"
    ts = settings.THUMB_TIMESTAMP
    if duration and ts >= duration:
        ts = max(0.0, duration / 2)
    _run([
        settings.FFMPEG_BIN, "-y", "-ss", f"{ts:.2f}", "-i", str(src),
        "-frames:v", "1", "-q:v", "2", str(out),
    ], "thumbnail extraction")
    if not out.exists() or out.stat().st_size == 0:
        raise RuntimeError("Thumbnail extraction produced no image")
    return out


def _load_font(size: int):
    if settings.BADGE_FONT_PATH:
        try:
            return ImageFont.truetype(settings.BADGE_FONT_PATH, size)
        except OSError:
            log.warning("Badge font not loadable: %s", settings.BADGE_FONT_PATH)
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def render_badge(text: str, video_w: int, out: Path) -> Path:
    """Rounded pill PNG: dark translucent fill, thin light border, white text."""
    scale = 2  # draw at 2x then downsample for smooth edges
    size = max(18, int(video_w * 0.040)) * scale
    font = _load_font(size)
    probe_img = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    l, t, r, b = probe_img.textbbox((0, 0), text, font=font)
    tw, th = r - l, b - t
    pad_x, pad_y = int(size * 0.95), int(size * 0.6)
    w, h = tw + 2 * pad_x, th + 2 * pad_y
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    border = max(2, scale * 2)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=h // 2, fill=(255, 255, 255, 60))
    d.rounded_rectangle([border, border, w - 1 - border, h - 1 - border],
                        radius=(h - 2 * border) // 2, fill=(15, 15, 15, 215))
    d.text((pad_x - l, pad_y - t), text, font=font, fill=(255, 255, 255, 255))
    img = img.resize((w // scale, h // scale), Image.LANCZOS)
    img.save(out)
    return out


ENC_ARGS = [
    "-map_metadata", "-1", "-map_chapters", "-1",
    "-c:v", "libx264", "-preset", "fast", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
]


def web_video_path(job_id: int) -> Path:
    return settings.PROCESSED_DIR / f"{job_id}_web.mp4"


def badge_start(duration: float) -> float:
    """Second at which the badge appears on the YouTube version."""
    last = settings.BADGE_SHOW_LAST_SECONDS
    if last <= 0 or duration <= 0:
        return 0.0
    return round(max(duration - last, duration / 2), 2)


def process_video(src: Path, job_id: int, width: int, duration: float = 0.0) -> tuple[Path, Path]:
    """One decode, two encodes: badged MP4 for YouTube, clean MP4 for the website."""
    badge = settings.DOWNLOADS_DIR / str(job_id) / "badge.png"
    render_badge(settings.BADGE_TEXT, width, badge)
    yt_out = settings.PROCESSED_DIR / f"{job_id}_final.mp4"
    web_out = web_video_path(job_id)
    off = settings.BADGE_BOTTOM_OFFSET
    start = badge_start(duration)
    fade = f",fade=t=in:st={start}:d={settings.BADGE_FADE_SECONDS}:alpha=1" if start > 0 else ""
    enable = f":enable='gte(t,{start})'" if start > 0 else ""
    flt = (
        "[0:v]split=2[base][clean];"
        f"[1:v]format=rgba{fade}[bd];"
        f"[base][bd]overlay=x=(main_w-overlay_w)/2:y=main_h-overlay_h-main_h*{off}"
        f":format=auto:shortest=1{enable},format=yuv420p[yt];"
        "[clean]format=yuv420p[web]"
    )
    _run([
        settings.FFMPEG_BIN, "-y", "-i", str(src), "-loop", "1", "-i", str(badge),
        "-filter_complex", flt,
        "-map", "[yt]", "-map", "0:a?", *ENC_ARGS, str(yt_out),
        "-map", "[web]", "-map", "0:a?", *ENC_ARGS, str(web_out),
    ], "video processing")
    for out in (yt_out, web_out):
        if not out.exists() or out.stat().st_size == 0:
            raise RuntimeError(f"FFmpeg produced an empty output file: {out.name}")
    return yt_out, web_out


def make_web_video(src: Path, job_id: int) -> Path:
    """Clean (no badge) website copy, used to backfill older jobs."""
    out = web_video_path(job_id)
    _run([
        settings.FFMPEG_BIN, "-y", "-i", str(src), "-map", "0:v:0", "-map", "0:a?",
        "-vf", "format=yuv420p", *ENC_ARGS, str(out),
    ], "web video encode")
    return out


def backfill_web_videos() -> None:
    """Point products made before the clean-video change at a badge-free copy."""
    with session_scope() as db:
        rows = [(j.id, j.raw_video_path) for j in db.query(Job).all()
                if j.product and j.product.video_url and j.product.video_url.endswith("_final.mp4")]
    for job_id, raw in rows:
        try:
            web = web_video_path(job_id)
            if not web.exists():
                if not raw or not Path(raw).exists():
                    continue
                make_web_video(Path(raw), job_id)
            with session_scope() as db:
                job = db.get(Job, job_id)
                if job and job.product:
                    job.product.video_url = f"/processed/{web.name}"
                    job.add_log("Website video switched to clean (no badge) copy")
            log.info("backfilled clean web video for job %s", job_id)
        except Exception as e:
            log.warning("web video backfill failed for job %s: %s", job_id, e)


def unique_slug(db, name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:80] or "product"
    slug, n = base, 2
    while db.query(Product.id).filter(Product.slug == slug).first():
        slug = f"{base}-{n}"
        n += 1
    return slug


# ---------------------------------------------------------------- orchestrator

def run_job(job_id: int) -> None:
    with session_scope() as db:
        job = db.get(Job, job_id)
        if not job:
            return
        url = job.source_url
        params = json.loads(job.input_json or "{}")
        job.status = JobStatus.QUEUED_INGEST
        job.error_message = None
        job.add_log("Ingest started")

    price_hint = params.get("price")
    category_hint = params.get("category") or None
    notes = params.get("custom_notes") or ""

    # 1. download (skipped for uploaded files)
    if params.get("uploaded"):
        raw = Path(params["upload_path"])
        if not raw.exists() or raw.stat().st_size == 0:
            raise RuntimeError("Uploaded file is missing on disk; upload it again")
        stem = Path(params.get("original_filename") or raw.name).stem
        meta = {"title": stem, "description": notes, "tags": [], "webpage_url": None}
        _update(job_id, raw_video_path=str(raw), _log=f"Using uploaded file: {raw.name} ({raw.stat().st_size // 1024} KB)")
    else:
        raw, meta = download(job_id, url)
        _update(job_id, raw_video_path=str(raw), _log=f"Downloaded: {raw.name} ({raw.stat().st_size // 1024} KB)")

    # 2-3. ffmpeg
    info = probe(raw)
    thumb = extract_thumbnail(raw, job_id, info["duration"])
    _update(job_id, thumb_path=str(thumb), _log="Thumbnail extracted")
    final, web = process_video(raw, job_id, info["width"], info["duration"])
    _update(job_id, final_video_path=str(final),
            _log=f"Processed videos: {final.name} for YouTube, badge from {badge_start(info['duration'])}s "
                 f"({final.stat().st_size // 1024} KB), "
                 f"{web.name} for the website ({web.stat().st_size // 1024} KB)")

    # 4. LLM metadata
    meta_out, provider = generate_metadata(meta, category_hint, price_hint, notes)
    _update(
        job_id,
        yt_title=meta_out["yt_title"],
        yt_description=meta_out["yt_description"],
        yt_tags_json=json.dumps(meta_out["yt_tags"], ensure_ascii=False),
        _log=f"Metadata generated via {provider}",
    )

    # 5-7. product + schedule + status
    with session_scope() as db:
        job = db.get(Job, job_id)
        product = db.get(Product, job.product_id) if job.product_id else None
        if product is None:
            product = Product(
                slug=unique_slug(db, meta_out["product_name"]),
                name=meta_out["product_name"],
                short_description=meta_out["short_description"],
                price=float(price_hint) if price_hint else meta_out["suggested_price"],
                category=meta_out["category"],
                image_url=f"/media/{thumb.name}",
                video_url=f"/processed/{web.name}",
                is_active=True,
            )
            db.add(product)
            db.flush()
            job.product_id = product.id
            job.add_log(f"Product created: #{product.id} {product.slug}")
        else:
            product.image_url = f"/media/{thumb.name}"
            product.video_url = f"/processed/{web.name}"
        db.flush()
        db.refresh(job)

        rules = get_rules(db)
        slot = find_next_slot(db, rules, product.category, exclude_job_id=job.id)
        job.scheduled_at = slot
        if slot is None:
            job.status = JobStatus.HOLD_RULE_BLOCKED
            job.error_message = "No slot found in the next 60 days with current rules"
        elif rules["require_approval"] and not job.approved:
            job.status = JobStatus.PENDING_APPROVAL
        else:
            job.status = JobStatus.SCHEDULED
        job.add_log(f"Ingest done -> {job.status}" + (f", slot {slot.isoformat()}Z" if slot else ""))


def cleanup_job_files(job: Job, keep_product_media: bool) -> None:
    shutil.rmtree(settings.DOWNLOADS_DIR / str(job.id), ignore_errors=True)
    if not keep_product_media:
        for p in (job.final_video_path, job.thumb_path, str(web_video_path(job.id))):
            if p:
                Path(p).unlink(missing_ok=True)
