"""ORM models."""
import json
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db import Base, iso, utcnow


class JobStatus:
    QUEUED_INGEST = "QUEUED_INGEST"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    SCHEDULED = "SCHEDULED"
    PUBLISHED = "PUBLISHED"
    HOLD_RULE_BLOCKED = "HOLD_RULE_BLOCKED"
    FAILED = "FAILED"

    ALL = [QUEUED_INGEST, PENDING_APPROVAL, SCHEDULED, PUBLISHED, HOLD_RULE_BLOCKED, FAILED]


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    short_description: Mapped[str] = mapped_column(Text, default="")
    price: Mapped[float] = mapped_column(Float, default=0.0)
    category: Mapped[str] = mapped_column(String(80), default="general", index=True)
    image_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    video_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    youtube_video_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slug": self.slug,
            "name": self.name,
            "short_description": self.short_description,
            "price": round(self.price or 0, 2),
            "category": self.category,
            "image_url": self.image_url,
            "video_url": self.video_url,
            "youtube_video_id": self.youtube_video_id,
            "is_active": self.is_active,
            "created_at": iso(self.created_at),
        }


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_url: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(32), default=JobStatus.QUEUED_INGEST, index=True)
    product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    raw_video_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    final_video_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    thumb_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    yt_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    yt_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    yt_tags_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    youtube_video_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # Extras beyond the base schema
    input_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # price/category/notes
    log: Mapped[str] = mapped_column(Text, default="")
    approved: Mapped[bool] = mapped_column(Boolean, default=False)

    product: Mapped[Product | None] = relationship(Product, lazy="joined")

    @property
    def tags(self) -> list[str]:
        try:
            return json.loads(self.yt_tags_json or "[]")
        except ValueError:
            return []

    @property
    def category(self) -> str | None:
        return self.product.category if self.product else None

    def add_log(self, msg: str) -> None:
        stamp = utcnow().strftime("%Y-%m-%d %H:%M:%S")
        self.log = (self.log or "") + f"[{stamp} UTC] {msg}\n"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "source_url": self.source_url,
            "status": self.status,
            "product_id": self.product_id,
            "product": self.product.to_dict() if self.product else None,
            "thumb_url": self.product.image_url if self.product else None,
            "has_final_video": bool(self.final_video_path),
            # Badged version that goes to YouTube (admin preview only)
            "final_video_url": f"/processed/{self.id}_final.mp4" if self.final_video_path else None,
            "yt_title": self.yt_title,
            "yt_description": self.yt_description,
            "yt_tags": self.tags,
            "scheduled_at": iso(self.scheduled_at),
            "published_at": iso(self.published_at),
            "youtube_video_id": self.youtube_video_id,
            "error_message": self.error_message,
            "log": self.log,
            "approved": self.approved,
            "created_at": iso(self.created_at),
        }


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str] = mapped_column(String(40))
    address: Mapped[str] = mapped_column(String(300))
    city: Mapped[str] = mapped_column(String(100))
    items_json: Mapped[str] = mapped_column(Text)
    total_amount: Mapped[float] = mapped_column(Float)
    payment_method: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="NEW")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "customer_name": self.customer_name,
            "email": self.email,
            "phone": self.phone,
            "address": self.address,
            "city": self.city,
            "items": json.loads(self.items_json or "[]"),
            "total_amount": round(self.total_amount, 2),
            "payment_method": self.payment_method,
            "status": self.status,
            "created_at": iso(self.created_at),
        }


class PostingRules(Base):
    __tablename__ = "posting_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # always 1
    data_json: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class UploadMetric(Base):
    __tablename__ = "upload_metrics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_id: Mapped[int | None] = mapped_column(
        ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True
    )
    weekday: Mapped[int] = mapped_column(Integer)
    hour: Mapped[int] = mapped_column(Integer)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    views_24h: Mapped[int] = mapped_column(Integer, default=0)
    clicks: Mapped[int] = mapped_column(Integer, default=0)
