"""YouTube Data API v3 uploader with DRY_RUN support.

First-time auth (run on your own PC, it opens a browser):
    python youtube_client.py --auth
Then for Railway, print the token as base64 and paste it into YT_TOKEN_JSON:
    python youtube_client.py --print-token
"""
import argparse
import base64
import json
import logging
import time
import uuid
from pathlib import Path

from config import settings

log = logging.getLogger("youtube")

SCOPES = ["https://www.googleapis.com/auth/youtube.upload"]
RETRY_STATUSES = {500, 502, 503, 504}


class YouTubeNotConfigured(Exception):
    pass


def _maybe_b64_json(value: str) -> dict:
    value = value.strip()
    if value.startswith("{"):
        return json.loads(value)
    return json.loads(base64.b64decode(value).decode("utf-8"))


def _client_config() -> dict | None:
    if settings.YT_CLIENT_SECRETS_JSON:
        return _maybe_b64_json(settings.YT_CLIENT_SECRETS_JSON)
    if settings.YT_CLIENT_SECRETS.exists():
        return json.loads(settings.YT_CLIENT_SECRETS.read_text(encoding="utf-8"))
    return None


def _token_info() -> dict | None:
    # A token saved on disk (refreshed copy) wins over the env seed.
    if settings.YT_TOKEN_PATH.exists():
        return json.loads(settings.YT_TOKEN_PATH.read_text(encoding="utf-8"))
    if settings.YT_TOKEN_JSON:
        return _maybe_b64_json(settings.YT_TOKEN_JSON)
    return None


def _save_token(creds) -> None:
    settings.YT_TOKEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    settings.YT_TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")


def status() -> dict:
    return {
        "dry_run": settings.DRY_RUN,
        "client_secrets_present": _client_config() is not None,
        "token_present": _token_info() is not None,
    }


def get_credentials(interactive: bool = False):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    info = _token_info()
    creds = Credentials.from_authorized_user_info(info, SCOPES) if info else None
    if creds and creds.valid:
        return creds
    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        _save_token(creds)
        return creds
    if not interactive:
        raise YouTubeNotConfigured(
            "No valid YouTube token. Run `python youtube_client.py --auth` locally, "
            "then set YT_TOKEN_JSON (or copy token.json into the data/secrets folder)."
        )
    cfg = _client_config()
    if cfg is None:
        raise YouTubeNotConfigured(
            "client_secrets.json not found. Download an OAuth Desktop client from Google Cloud Console."
        )
    from google_auth_oauthlib.flow import InstalledAppFlow

    flow = InstalledAppFlow.from_client_config(cfg, SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent", access_type="offline")
    _save_token(creds)
    return creds


def upload_video(path: str, title: str, description: str, tags: list[str],
                 privacy: str = "private", dry_run: bool | None = None) -> dict:
    dry = settings.DRY_RUN if dry_run is None else dry_run
    p = Path(path)
    if not p.exists() or p.stat().st_size == 0:
        raise FileNotFoundError(f"Video not found or empty: {path}")

    if dry:
        log.info("[DRY_RUN] would upload %s (%s, %d bytes)", p.name, privacy, p.stat().st_size)
        return {"video_id": f"dryrun-{uuid.uuid4().hex[:10]}", "dry_run": True}

    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    from googleapiclient.http import MediaFileUpload

    creds = get_credentials(interactive=False)
    youtube = build("youtube", "v3", credentials=creds, cache_discovery=False)
    body = {
        "snippet": {
            "title": title,
            "description": description,
            "tags": tags,
            "categoryId": settings.YT_CATEGORY_ID,
        },
        "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": False},
    }
    media = MediaFileUpload(str(p), mimetype="video/mp4", chunksize=8 * 1024 * 1024, resumable=True)
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)

    response, retries = None, 0
    while response is None:
        try:
            _, response = request.next_chunk()
        except HttpError as e:
            if e.resp.status in RETRY_STATUSES and retries < 5:
                retries += 1
                time.sleep(2 ** retries)
                continue
            raise
        except (ConnectionError, TimeoutError, OSError):
            if retries < 5:
                retries += 1
                time.sleep(2 ** retries)
                continue
            raise
    if "id" not in response:
        raise RuntimeError(f"Unexpected upload response: {response}")
    return {"video_id": response["id"], "dry_run": False}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--auth", action="store_true", help="Run the browser OAuth flow and save token.json")
    ap.add_argument("--print-token", action="store_true", help="Print token as base64 for YT_TOKEN_JSON")
    args = ap.parse_args()
    if args.auth:
        get_credentials(interactive=True)
        print(f"Token saved to {settings.YT_TOKEN_PATH}")
    if args.print_token:
        info = _token_info()
        if not info:
            raise SystemExit("No token yet. Run with --auth first.")
        print(base64.b64encode(json.dumps(info).encode()).decode())
    if not (args.auth or args.print_token):
        print(json.dumps(status(), indent=2))
