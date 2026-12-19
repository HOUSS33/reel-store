"""Background publisher: ticks every N minutes and uploads due jobs after pre-flight checks."""
import logging
import threading
from datetime import timedelta
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy.orm import Session

import youtube_client
from config import settings
from db import session_scope, utcnow
from models import Job, JobStatus, UploadMetric
from rules import find_next_slot, get_rules, next_local_midnight_utc, preflight, to_local

log = logging.getLogger("scheduler")

_scheduler = BackgroundScheduler(timezone="UTC")
_publish_lock = threading.Lock()


def publish_job(db: Session, job: Job, rules: dict) -> dict:
    """Run pre-flight and upload a single job. Caller commits."""
    errors = preflight(db, job, rules)
    codes = {e["code"] for e in errors}

    if codes == {"daily_cap"}:
        slot = find_next_slot(db, rules, job.category, exclude_job_id=job.id,
                              not_before=next_local_midnight_utc(rules))
        job.scheduled_at = slot
        if slot is None:
            job.status = JobStatus.HOLD_RULE_BLOCKED
            job.error_message = "Daily cap reached and no later slot available"
        job.add_log(f"Daily cap reached, rescheduled to {slot.isoformat() + 'Z' if slot else 'none'}")
        return {"ok": False, "rescheduled": True, "errors": errors}

    if errors:
        job.status = JobStatus.HOLD_RULE_BLOCKED
        job.error_message = "; ".join(e["message"] for e in errors)
        job.add_log(f"Pre-flight blocked: {job.error_message}")
        return {"ok": False, "errors": errors}

    try:
        res = youtube_client.upload_video(
            job.final_video_path, job.yt_title, job.yt_description or "", job.tags,
            privacy=rules["default_privacy"],
        )
    except Exception as e:
        job.status = JobStatus.FAILED
        job.error_message = f"Upload failed: {e}"[:1000]
        job.add_log(job.error_message)
        log.exception("upload failed for job %s", job.id)
        return {"ok": False, "errors": [{"code": "upload_failed", "message": str(e)}]}

    now = utcnow()
    job.status = JobStatus.PUBLISHED
    job.published_at = now
    job.youtube_video_id = res["video_id"]
    job.error_message = None
    if job.product and not res["dry_run"]:
        job.product.youtube_video_id = res["video_id"]
    local = to_local(now, ZoneInfo(rules["timezone"]))
    db.add(UploadMetric(job_id=job.id, weekday=local.weekday(), hour=local.hour, category=job.category))
    job.add_log(f"Published{' (DRY RUN)' if res['dry_run'] else ''}: {res['video_id']} [{rules['default_privacy']}]")
    return {"ok": True, "video_id": res["video_id"], "dry_run": res["dry_run"]}


def tick() -> None:
    if not _publish_lock.acquire(blocking=False):
        return
    try:
        with session_scope() as db:
            rules = get_rules(db)
            due = (
                db.query(Job)
                .filter(Job.status == JobStatus.SCHEDULED, Job.scheduled_at <= utcnow())
                .order_by(Job.scheduled_at)
                .all()
            )
            for job in due:
                log.info("publishing job %s", job.id)
                publish_job(db, job, rules)
                db.commit()
    except Exception:
        log.exception("scheduler tick failed")
    finally:
        _publish_lock.release()


def start() -> None:
    if _scheduler.running:
        return
    _scheduler.add_job(
        tick, "interval", minutes=settings.SCHEDULER_INTERVAL_MINUTES, id="publish_tick",
        max_instances=1, coalesce=True, next_run_time=utcnow() + timedelta(seconds=20),
        replace_existing=True,
    )
    _scheduler.start()
    log.info("scheduler started (every %s min, DRY_RUN=%s)", settings.SCHEDULER_INTERVAL_MINUTES, settings.DRY_RUN)


def shutdown() -> None:
    if _scheduler.running:
        _scheduler.shutdown(wait=False)
