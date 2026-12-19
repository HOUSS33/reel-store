"""Posting rules: storage (rules.json + DB override), slot evaluator, pre-flight checks."""
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from config import settings
from db import utcnow
from models import Job, JobStatus, PostingRules

log = logging.getLogger("rules")

HARD_MAX_UPLOADS_PER_DAY = 6  # 10,000 quota units / 1,600 per videos.insert

DEFAULT_RULES = {
    "timezone": "Africa/Casablanca",
    "allowed_weekdays": [1, 2, 3, 4, 5],
    "posting_windows": [[12, 14], [18, 21]],
    "max_uploads_per_day": 3,
    "min_gap_hours": 4,
    "category_cooldown_hours": 24,
    "require_approval": True,
    "default_privacy": "private",
}


class RulesModel(BaseModel):
    timezone: str = DEFAULT_RULES["timezone"]
    allowed_weekdays: list[int] = Field(default_factory=lambda: list(DEFAULT_RULES["allowed_weekdays"]))
    posting_windows: list[list[int]] = Field(default_factory=lambda: [list(w) for w in DEFAULT_RULES["posting_windows"]])
    max_uploads_per_day: int = Field(DEFAULT_RULES["max_uploads_per_day"], ge=1, le=HARD_MAX_UPLOADS_PER_DAY)
    min_gap_hours: float = Field(DEFAULT_RULES["min_gap_hours"], ge=0, le=168)
    category_cooldown_hours: float = Field(DEFAULT_RULES["category_cooldown_hours"], ge=0, le=720)
    require_approval: bool = True
    default_privacy: str = "private"

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as e:
            raise ValueError(f"Unknown timezone: {v}") from e
        return v

    @field_validator("allowed_weekdays")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        days = sorted(set(v))
        if not days or any(d < 0 or d > 6 for d in days):
            raise ValueError("allowed_weekdays must be a non-empty list of 0..6 (0=Mon)")
        return days

    @field_validator("posting_windows")
    @classmethod
    def _windows(cls, v: list[list[int]]) -> list[list[int]]:
        if not v:
            raise ValueError("posting_windows must contain at least one [start, end] pair")
        out = []
        for w in v:
            if len(w) != 2:
                raise ValueError("each window must be [start_hour, end_hour]")
            s, e = int(w[0]), int(w[1])
            if not (0 <= s < e <= 24):
                raise ValueError(f"invalid window {w}: need 0 <= start < end <= 24")
            out.append([s, e])
        return sorted(out)

    @field_validator("default_privacy")
    @classmethod
    def _privacy(cls, v: str) -> str:
        v = v.lower()
        if v not in ("private", "unlisted", "public"):
            raise ValueError("default_privacy must be private, unlisted or public")
        return v

    @model_validator(mode="after")
    def _cap(self):
        self.max_uploads_per_day = min(self.max_uploads_per_day, HARD_MAX_UPLOADS_PER_DAY)
        return self


# ---------------------------------------------------------------- storage

def load_rules_file(path: Path | None = None) -> dict:
    path = path or settings.RULES_PATH
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return RulesModel(**data).model_dump()
    except FileNotFoundError:
        return RulesModel(**DEFAULT_RULES).model_dump()
    except Exception as e:  # invalid file: fall back but say so
        log.warning("rules.json invalid (%s); using defaults", e)
        return RulesModel(**DEFAULT_RULES).model_dump()


def get_rules(db: Session) -> dict:
    row = db.get(PostingRules, 1)
    if row is None:
        data = load_rules_file()
        row = PostingRules(id=1, data_json=json.dumps(data))
        db.add(row)
        db.commit()
        return data
    try:
        return RulesModel(**json.loads(row.data_json)).model_dump()
    except Exception:
        return RulesModel(**DEFAULT_RULES).model_dump()


def save_rules(db: Session, data: dict) -> dict:
    clean = RulesModel(**data).model_dump()
    row = db.get(PostingRules, 1)
    if row is None:
        row = PostingRules(id=1, data_json="{}")
        db.add(row)
    row.data_json = json.dumps(clean)
    row.updated_at = utcnow()
    db.commit()
    try:  # keep rules.json in sync (best effort; read-only FS on some hosts)
        settings.RULES_PATH.write_text(json.dumps(clean, indent=2), encoding="utf-8")
    except OSError as e:
        log.info("could not write rules.json (%s); DB copy is authoritative", e)
    return clean


# ---------------------------------------------------------------- time helpers

def to_local(dt_utc_naive: datetime, tz: ZoneInfo) -> datetime:
    return dt_utc_naive.replace(tzinfo=timezone.utc).astimezone(tz)


def to_utc_naive(dt: datetime) -> datetime:
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


def parse_admin_datetime(value: str, tz_name: str) -> datetime:
    """Parse ISO string from admin UI. Naive values are read in the rules timezone."""
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo(tz_name))
    return to_utc_naive(dt)


def _in_window(local: datetime, windows: list[list[int]]) -> bool:
    return any(s <= local.hour < e for s, e in windows)


# ---------------------------------------------------------------- evaluator

def _occupied(db: Session, exclude_job_id: int | None) -> list[tuple[datetime, str | None]]:
    q = db.query(Job).filter(
        Job.status.in_([JobStatus.SCHEDULED, JobStatus.PENDING_APPROVAL, JobStatus.PUBLISHED])
    )
    if exclude_job_id is not None:
        q = q.filter(Job.id != exclude_job_id)
    out = []
    for j in q.all():
        t = j.published_at if j.status == JobStatus.PUBLISHED else j.scheduled_at
        if t:
            out.append((t, j.category))
    return out


def find_next_slot(
    db: Session,
    rules: dict,
    category: str | None,
    exclude_job_id: int | None = None,
    not_before: datetime | None = None,
    horizon_days: int = 60,
) -> datetime | None:
    """Earliest naive-UTC time that satisfies every posting rule, or None."""
    tz = ZoneInfo(rules["timezone"])
    start = max(utcnow(), not_before or utcnow()) + timedelta(minutes=settings.SCHEDULE_LEAD_MINUTES)
    # align to next quarter hour
    start = start.replace(second=0, microsecond=0)
    start += timedelta(minutes=(15 - start.minute % 15) % 15)

    occupied = _occupied(db, exclude_job_id)
    occ_local_dates = [to_local(t, tz).date() for t, _ in occupied]
    gap = timedelta(hours=rules["min_gap_hours"])
    cooldown = timedelta(hours=rules["category_cooldown_hours"])
    max_day = rules["max_uploads_per_day"]

    cand = start
    end = start + timedelta(days=horizon_days)
    step = timedelta(minutes=15)
    while cand < end:
        local = to_local(cand, tz)
        if local.weekday() not in rules["allowed_weekdays"] or not _in_window(local, rules["posting_windows"]):
            cand += step
            continue
        day = local.date()
        if sum(1 for d in occ_local_dates if d == day) >= max_day:
            cand += step
            continue
        if any(abs(t - cand) < gap for t, _ in occupied):
            cand += step
            continue
        if category and cooldown and any(
            c == category and abs(t - cand) < cooldown for t, c in occupied
        ):
            cand += step
            continue
        return cand
    return None


def next_local_midnight_utc(rules: dict) -> datetime:
    tz = ZoneInfo(rules["timezone"])
    local_now = to_local(utcnow(), tz)
    nxt = (local_now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return to_utc_naive(nxt)


# ---------------------------------------------------------------- pre-flight

def uploads_today(db: Session, rules: dict) -> int:
    tz = ZoneInfo(rules["timezone"])
    today = to_local(utcnow(), tz).date()
    rows = db.query(Job.published_at).filter(
        Job.status == JobStatus.PUBLISHED, Job.published_at.isnot(None)
    ).all()
    return sum(1 for (p,) in rows if to_local(p, tz).date() == today)


def preflight(db: Session, job: Job, rules: dict) -> list[dict]:
    """Return a list of failed checks: [{"code": ..., "message": ...}]. Empty = OK."""
    errors: list[dict] = []
    title = job.yt_title or ""
    if not title:
        errors.append({"code": "title_missing", "message": "Title is empty"})
    else:
        if len(title) > 100:
            errors.append({"code": "title_too_long", "message": f"Title is {len(title)} chars (max 100)"})
        if "#shorts" not in title.lower():
            errors.append({"code": "title_no_shorts", "message": "Title must contain #shorts"})

    p = Path(job.final_video_path) if job.final_video_path else None
    if not p or not p.exists() or p.stat().st_size == 0:
        errors.append({"code": "video_missing", "message": "Processed MP4 is missing or empty"})

    prod = job.product
    if prod is None:
        errors.append({"code": "product_missing", "message": "Linked product does not exist"})
    else:
        if not prod.is_active:
            errors.append({"code": "product_inactive", "message": "Linked product is hidden/inactive"})
        thumb = Path(job.thumb_path) if job.thumb_path else None
        if not prod.image_url or not thumb or not thumb.exists() or thumb.stat().st_size == 0:
            errors.append({"code": "thumb_missing", "message": "Product thumbnail is missing"})

    count = uploads_today(db, rules)
    if count >= rules["max_uploads_per_day"]:
        errors.append({
            "code": "daily_cap",
            "message": f"Daily upload cap reached ({count}/{rules['max_uploads_per_day']})",
        })
    return errors
