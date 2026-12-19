"""Central settings, loaded from environment / .env."""
import os
import platform
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool = False) -> bool:
    v = os.getenv(name)
    if v is None or v.strip() == "":
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


def _path(name: str, default: Path) -> Path:
    """Env path; relative values resolve against the automation folder."""
    raw = os.getenv(name, "").strip()
    p = Path(raw) if raw else default
    return (p if p.is_absolute() else BASE_DIR / p).resolve()


def _default_font() -> str:
    candidates = []
    if platform.system() == "Windows":
        candidates = [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\arial.ttf",
        ]
    else:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]
    for c in candidates:
        if Path(c).exists():
            return c
    return ""


class Settings:
    # Storage. On Railway, mount a volume at /data and set DATA_DIR=/data.
    DATA_DIR = _path("DATA_DIR", BASE_DIR / "data")
    DOWNLOADS_DIR = DATA_DIR / "downloads"
    MEDIA_DIR = DATA_DIR / "media"
    PROCESSED_DIR = DATA_DIR / "processed"
    SECRETS_DIR = DATA_DIR / "secrets"
    DB_PATH = DATA_DIR / "app.db"
    RULES_PATH = _path("RULES_PATH", BASE_DIR / "rules.json")

    DRY_RUN = _bool("DRY_RUN", True)
    ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "change-me")
    CORS_ORIGINS = [
        o.strip().rstrip("/")
        for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
        if o.strip()
    ]

    # Media processing
    FFMPEG_BIN = os.getenv("FFMPEG_BIN", "ffmpeg")
    FFPROBE_BIN = os.getenv("FFPROBE_BIN", "ffprobe")
    THUMB_TIMESTAMP = float(os.getenv("THUMB_TIMESTAMP", "2"))
    BADGE_TEXT = os.getenv("BADGE_TEXT", "Shop link in channel bio")
    BADGE_FONT_PATH = os.getenv("BADGE_FONT_PATH", "") or _default_font()
    # Distance of the badge from the bottom edge, as a fraction of video height.
    # Shorts UI covers roughly the bottom 20%, so 0.22 keeps the badge visible.
    BADGE_BOTTOM_OFFSET = float(os.getenv("BADGE_BOTTOM_OFFSET", "0.22"))
    # The badge fades in for the last N seconds of the YouTube video only.
    # On very short clips it never covers more than the second half. 0 = whole video.
    BADGE_SHOW_LAST_SECONDS = float(os.getenv("BADGE_SHOW_LAST_SECONDS", "4"))
    BADGE_FADE_SECONDS = float(os.getenv("BADGE_FADE_SECONDS", "0.5"))
    # yt-dlp cookies (Netscape cookies.txt). Needed on cloud hosts where
    # YouTube/Instagram block anonymous datacenter traffic.
    YTDLP_COOKIES_FILE = os.getenv("YTDLP_COOKIES_FILE", "")
    YTDLP_COOKIES_B64 = os.getenv("YTDLP_COOKIES_B64", "")
    # Route downloads through a (residential) proxy, e.g. http://user:pass@host:port
    # or socks5://user:pass@host:port. Fixes YouTube's datacenter-IP bot check.
    YTDLP_PROXY = os.getenv("YTDLP_PROXY", "")
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "300"))

    # LLM
    LLM_PROVIDER = os.getenv("LLM_PROVIDER", "auto").lower()  # auto | ollama | openai | none
    OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
    OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5-coder:3b")
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "90"))

    # YouTube
    YT_CLIENT_SECRETS = _path("YT_CLIENT_SECRETS", BASE_DIR / "client_secrets.json")
    YT_TOKEN_PATH = _path("YT_TOKEN_PATH", DATA_DIR / "secrets" / "token.json")
    # Alternative to files (handy on Railway): paste the raw JSON or base64 of it.
    YT_CLIENT_SECRETS_JSON = os.getenv("YT_CLIENT_SECRETS_JSON", "")
    YT_TOKEN_JSON = os.getenv("YT_TOKEN_JSON", "")
    YT_CATEGORY_ID = os.getenv("YT_CATEGORY_ID", "22")

    SCHEDULER_INTERVAL_MINUTES = max(1, int(os.getenv("SCHEDULER_INTERVAL_MINUTES", "5")))
    SCHEDULE_LEAD_MINUTES = int(os.getenv("SCHEDULE_LEAD_MINUTES", "15"))


settings = Settings()

for _d in (
    settings.DATA_DIR,
    settings.DOWNLOADS_DIR,
    settings.MEDIA_DIR,
    settings.PROCESSED_DIR,
    settings.SECRETS_DIR,
):
    _d.mkdir(parents=True, exist_ok=True)
