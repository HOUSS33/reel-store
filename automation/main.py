"""FastAPI app: public store API + admin pipeline API."""
import json
import logging
import secrets
import shutil
from pathlib import Path
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session

import llm
import scheduler
import youtube_client
from config import settings
from db import get_db, init_db, session_scope, utcnow
from models import Job, JobStatus, Order, Product
from pipeline import _executor, backfill_web_videos, cleanup_job_files, enqueue_job
from rules import find_next_slot, get_rules, parse_admin_datetime, preflight, save_rules

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("main")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    with session_scope() as db:
        get_rules(db)  # seeds DB from rules.json on first run
        stuck = db.query(Job).filter(Job.status == JobStatus.QUEUED_INGEST).all()
        stuck_ids = [j.id for j in stuck]
    _executor.submit(backfill_web_videos)  # one-off: clean website videos for older jobs
    for jid in stuck_ids:  # resume ingests interrupted by a restart/redeploy
        enqueue_job(jid)
    if settings.ADMIN_TOKEN == "change-me":
        log.warning("ADMIN_TOKEN is the default 'change-me'. Set a real one before deploying.")
    scheduler.start()
    import threading

    threading.Thread(target=llm.self_check, daemon=True).start()
    yield
    scheduler.shutdown()


app = FastAPI(title="Reel-to-Store Automation", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/media", StaticFiles(directory=settings.MEDIA_DIR), name="media")
app.mount("/processed", StaticFiles(directory=settings.PROCESSED_DIR), name="processed")


def require_admin(x_admin_token: str | None = Header(default=None)):
    if not secrets.compare_digest((x_admin_token or "").encode(), settings.ADMIN_TOKEN.encode()):
        raise HTTPException(401, "Invalid admin token")


Admin = Depends(require_admin)


# ================================================================ schemas

class JobIn(BaseModel):
    url: str = Field(min_length=8, max_length=500)
    price: float | None = Field(default=None, gt=0, le=100000)
    category: str | None = Field(default=None, max_length=60)
    custom_notes: str = Field(default="", max_length=1000)

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        v = v.strip()
        if not v.startswith(("http://", "https://")):
            raise ValueError("url must start with http(s)://")
        return v


class RescheduleIn(BaseModel):
    scheduled_at: str | None = None  # ISO; naive = rules timezone. None = auto


class JobEditIn(BaseModel):
    yt_title: str | None = Field(default=None, max_length=100)
    yt_description: str | None = Field(default=None, max_length=5000)
    yt_tags: list[str] | None = None


class ProductPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    short_description: str | None = Field(default=None, max_length=2000)
    price: float | None = Field(default=None, gt=0, le=100000)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    is_active: bool | None = None


class OrderItemIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=99)


class OrderIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: str = Field(min_length=6, max_length=40)
    address: str = Field(min_length=4, max_length=300)
    city: str = Field(min_length=2, max_length=100)
    payment_method: Literal["COD", "MOCK_CARD"] = "COD"
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)


ORDER_STATUSES = ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"]


class OrderPatch(BaseModel):
    status: Literal["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"]


# ================================================================ public

@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    return {
        "ok": True,
        "dry_run": settings.DRY_RUN,
        "ffmpeg": bool(shutil.which(settings.FFMPEG_BIN)),
        "llm_providers": llm.active_providers(),
        "youtube": youtube_client.status(),
        "jobs": db.query(Job).count(),
    }


@app.get("/api/products")
def list_products(category: str | None = None, q: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Product).filter(Product.is_active.is_(True))
    if category:
        query = query.filter(Product.category == category)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(Product.name.ilike(like), Product.short_description.ilike(like)))
    return [p.to_dict() for p in query.order_by(Product.created_at.desc()).all()]


@app.get("/api/categories")
def categories(db: Session = Depends(get_db)):
    rows = db.query(Product.category).filter(Product.is_active.is_(True)).distinct().all()
    return sorted(r[0] for r in rows if r[0])


@app.get("/api/products/{slug}")
def get_product(slug: str, db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.slug == slug, Product.is_active.is_(True)).first()
    if not p:
        raise HTTPException(404, "Product not found")
    return p.to_dict()


@app.post("/api/orders", status_code=201)
def create_order(body: OrderIn, db: Session = Depends(get_db)):
    items, total = [], 0.0
    for it in body.items:
        p = db.get(Product, it.product_id)
        if not p or not p.is_active:
            raise HTTPException(400, f"Product {it.product_id} is unavailable")
        line = round(p.price * it.quantity, 2)  # server-side prices, never trust the client
        total += line
        items.append({"product_id": p.id, "name": p.name, "slug": p.slug,
                      "unit_price": round(p.price, 2), "quantity": it.quantity, "line_total": line})
    order = Order(
        customer_name=body.customer_name.strip(), email=body.email.strip().lower(), phone=body.phone.strip(),
        address=body.address.strip(), city=body.city.strip(),
        items_json=json.dumps(items, ensure_ascii=False), total_amount=round(total, 2),
        payment_method=body.payment_method, status="NEW",
    )
    db.add(order)
    db.commit()
    return order.to_dict()


# ================================================================ admin: auth/status

@app.get("/api/admin/ping", dependencies=[Admin])
def admin_ping():
    return {"ok": True}


# ================================================================ admin: jobs

def _job_or_404(db: Session, job_id: int) -> Job:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return job


@app.post("/api/jobs", status_code=201, dependencies=[Admin])
def create_job(body: JobIn, db: Session = Depends(get_db)):
    job = Job(
        source_url=body.url, status=JobStatus.QUEUED_INGEST,
        input_json=json.dumps(body.model_dump(exclude={"url"})),
    )
    job.add_log("Job created")
    db.add(job)
    db.commit()
    enqueue_job(job.id)
    return job.to_dict()


ALLOWED_UPLOAD_EXTS = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}


@app.post("/api/jobs/upload", status_code=201, dependencies=[Admin])
def create_job_from_upload(
    file: UploadFile = File(...),
    price: float | None = Form(default=None),
    category: str | None = Form(default=None),
    custom_notes: str = Form(default=""),
    db: Session = Depends(get_db),
):
    """Same pipeline as POST /api/jobs, but with a video file instead of a URL (no download step)."""
    name = file.filename or "upload.mp4"
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTS:
        raise HTTPException(400, f"Unsupported file type {ext or '(none)'}; use mp4, mov, webm or mkv")
    if price is not None and not (0 < price <= 100000):
        raise HTTPException(400, "Invalid price")

    job = Job(source_url=f"upload://{name}"[:500], status=JobStatus.QUEUED_INGEST, input_json="{}")
    job.add_log(f"Job created from uploaded file {name}")
    db.add(job)
    db.commit()

    out_dir = settings.DOWNLOADS_DIR / str(job.id)
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"source{ext}"
    limit = settings.MAX_UPLOAD_MB * 1024 * 1024
    written = 0
    try:
        with dest.open("wb") as f:
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > limit:
                    raise HTTPException(413, f"File is larger than {settings.MAX_UPLOAD_MB} MB")
                f.write(chunk)
    except HTTPException:
        shutil.rmtree(out_dir, ignore_errors=True)
        db.delete(job)
        db.commit()
        raise
    if written == 0:
        shutil.rmtree(out_dir, ignore_errors=True)
        db.delete(job)
        db.commit()
        raise HTTPException(400, "Empty file")

    job.input_json = json.dumps({
        "price": price, "category": (category or "").strip() or None, "custom_notes": custom_notes,
        "uploaded": True, "upload_path": str(dest), "original_filename": name,
    })
    db.commit()
    enqueue_job(job.id)
    return job.to_dict()


@app.get("/api/jobs", dependencies=[Admin])
def list_jobs(status: str | None = None, db: Session = Depends(get_db)):
    q = db.query(Job)
    if status:
        q = q.filter(Job.status == status)
    return [j.to_dict() for j in q.order_by(Job.created_at.desc()).limit(500).all()]


@app.get("/api/jobs/{job_id}", dependencies=[Admin])
def get_job(job_id: int, db: Session = Depends(get_db)):
    return _job_or_404(db, job_id).to_dict()


@app.patch("/api/jobs/{job_id}", dependencies=[Admin])
def edit_job(job_id: int, body: JobEditIn, db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    if job.status == JobStatus.PUBLISHED:
        raise HTTPException(400, "Already published")
    if body.yt_title is not None:
        job.yt_title = body.yt_title.strip()
    if body.yt_description is not None:
        job.yt_description = body.yt_description
    if body.yt_tags is not None:
        job.yt_tags_json = json.dumps([t.strip().lstrip("#") for t in body.yt_tags if t.strip()][:15])
    job.add_log("Metadata edited by admin")
    db.commit()
    return job.to_dict()


@app.post("/api/jobs/{job_id}/approve", dependencies=[Admin])
def approve_job(job_id: int, db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    if job.status not in (JobStatus.PENDING_APPROVAL, JobStatus.HOLD_RULE_BLOCKED):
        raise HTTPException(400, f"Cannot approve a job in status {job.status}")
    if not job.final_video_path:
        raise HTTPException(400, "Job has no processed video yet")
    rules = get_rules(db)
    if job.scheduled_at is None or job.scheduled_at < utcnow() + timedelta(minutes=5):
        job.scheduled_at = find_next_slot(db, rules, job.category, exclude_job_id=job.id)
    if job.scheduled_at is None:
        job.status = JobStatus.HOLD_RULE_BLOCKED
        job.error_message = "No slot available with current rules"
    else:
        job.status = JobStatus.SCHEDULED
        job.error_message = None
    job.approved = True
    job.add_log(f"Approved by admin -> {job.status}")
    db.commit()
    return job.to_dict()


@app.post("/api/jobs/{job_id}/hold", dependencies=[Admin])
def hold_job(job_id: int, db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    if job.status not in (JobStatus.PENDING_APPROVAL, JobStatus.SCHEDULED):
        raise HTTPException(400, f"Cannot hold a job in status {job.status}")
    job.status = JobStatus.HOLD_RULE_BLOCKED
    job.error_message = "Held manually by admin"
    job.add_log("Held by admin")
    db.commit()
    return job.to_dict()


@app.post("/api/jobs/{job_id}/reschedule", dependencies=[Admin])
def reschedule_job(job_id: int, body: RescheduleIn, db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    if job.status in (JobStatus.PUBLISHED, JobStatus.QUEUED_INGEST):
        raise HTTPException(400, f"Cannot reschedule a job in status {job.status}")
    if not job.final_video_path:
        raise HTTPException(400, "Job has no processed video yet")
    rules = get_rules(db)
    if body.scheduled_at:
        try:
            when = parse_admin_datetime(body.scheduled_at, rules["timezone"])
        except ValueError:
            raise HTTPException(400, "Invalid datetime")
        if when < utcnow():
            raise HTTPException(400, "Time is in the past")
        job.scheduled_at = when
        job.add_log(f"Manually rescheduled to {when.isoformat()}Z")
    else:
        slot = find_next_slot(db, rules, job.category, exclude_job_id=job.id)
        if slot is None:
            raise HTTPException(409, "No slot available with current rules")
        job.scheduled_at = slot
        job.add_log(f"Auto-rescheduled to {slot.isoformat()}Z")
    if job.status != JobStatus.PENDING_APPROVAL:
        job.status = JobStatus.SCHEDULED
        job.error_message = None
    db.commit()
    return job.to_dict()


@app.post("/api/jobs/{job_id}/dry-run", dependencies=[Admin])
def force_dry_run(job_id: int, db: Session = Depends(get_db)):
    """Pre-flight + simulated upload right now. Never publishes and never changes status."""
    job = _job_or_404(db, job_id)
    rules = get_rules(db)
    errors = preflight(db, job, rules)
    result = {"job_id": job.id, "preflight_ok": not errors, "errors": errors, "simulated_video_id": None}
    if not errors:
        try:
            res = youtube_client.upload_video(job.final_video_path, job.yt_title, job.yt_description or "",
                                              job.tags, privacy=rules["default_privacy"], dry_run=True)
            result["simulated_video_id"] = res["video_id"]
        except Exception as e:
            result["errors"].append({"code": "simulation_failed", "message": str(e)})
    job.add_log("Force dry-run: " + ("OK" if not result["errors"] else
                                      "; ".join(e["message"] for e in result["errors"])))
    db.commit()
    return result


@app.post("/api/jobs/{job_id}/retry", dependencies=[Admin])
def retry_job(job_id: int, db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    if job.status not in (JobStatus.FAILED, JobStatus.HOLD_RULE_BLOCKED):
        raise HTTPException(400, "Only FAILED or HOLD jobs can be retried")
    if job.final_video_path and job.product_id and job.yt_title:
        rules = get_rules(db)
        job.scheduled_at = find_next_slot(db, rules, job.category, exclude_job_id=job.id)
        job.status = (JobStatus.PENDING_APPROVAL if rules["require_approval"] and not job.approved
                      else JobStatus.SCHEDULED)
        job.error_message = None
        job.add_log(f"Retry -> {job.status}")
        db.commit()
    else:
        job.status = JobStatus.QUEUED_INGEST
        job.error_message = None
        job.add_log("Retry -> re-running ingest")
        db.commit()
        enqueue_job(job.id)
    return job.to_dict()


@app.delete("/api/jobs/{job_id}", dependencies=[Admin])
def delete_job(job_id: int, delete_product: bool = Query(False), db: Session = Depends(get_db)):
    job = _job_or_404(db, job_id)
    product = job.product
    cleanup_job_files(job, keep_product_media=not delete_product)
    db.delete(job)
    if delete_product and product:
        db.delete(product)
    db.commit()
    return {"ok": True}


# ================================================================ admin: products

@app.get("/api/admin/products", dependencies=[Admin])
def admin_products(db: Session = Depends(get_db)):
    return [p.to_dict() for p in db.query(Product).order_by(Product.created_at.desc()).all()]


@app.patch("/api/products/{product_id}", dependencies=[Admin])
def patch_product(product_id: int, body: ProductPatch, db: Session = Depends(get_db)):
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Product not found")
    data = body.model_dump(exclude_none=True)
    if "category" in data:
        data["category"] = llm._slug(data["category"])
    for k, v in data.items():
        setattr(p, k, v)
    db.commit()
    return p.to_dict()


# ================================================================ admin: orders

@app.get("/api/orders", dependencies=[Admin])
def list_orders(db: Session = Depends(get_db)):
    return [o.to_dict() for o in db.query(Order).order_by(Order.created_at.desc()).limit(1000).all()]


@app.patch("/api/orders/{order_id}", dependencies=[Admin])
def patch_order(order_id: int, body: OrderPatch, db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o:
        raise HTTPException(404, "Order not found")
    o.status = body.status
    db.commit()
    return o.to_dict()


# ================================================================ admin: rules

@app.get("/api/rules", dependencies=[Admin])
def read_rules(db: Session = Depends(get_db)):
    return get_rules(db)


@app.put("/api/rules", dependencies=[Admin])
def update_rules(body: dict, db: Session = Depends(get_db)):
    try:
        return save_rules(db, body)
    except ValueError as e:
        raise HTTPException(422, str(e))


if __name__ == "__main__":
    import os

    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
