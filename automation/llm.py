"""Pluggable metadata generator: OpenAI-compatible API, local Ollama, or deterministic fallback."""
import json
import logging
import re
from collections import Counter

import httpx

from config import settings

log = logging.getLogger("llm")

SYSTEM_PROMPT = """You write metadata for YouTube Shorts that sell a single physical product.
The store link lives in the channel bio (never put URLs in the copy).
Return ONLY a JSON object with exactly these keys:
- "yt_title": string, max 90 characters, punchy, must end with " #shorts"
- "yt_description": string, 2-4 short lines of SEO copy, must tell viewers to tap the link in the channel bio to shop
- "yt_tags": array of 5 to 12 short lowercase tags, no "#"
- "product_name": string, clear retail product name, max 60 characters
- "short_description": string, 1-3 sentences for the product page, benefit-focused, no hype words like "insane"
- "category": string, one lowercase word or slug (e.g. gadgets, kitchen, beauty, home, fitness, fashion, pets, toys, car, general)
- "suggested_price": number, a realistic retail price in USD
No markdown, no commentary."""

STOPWORDS = set("""a an the and or but for with this that these those you your our we are is was were be been
to of in on at by from it its as how what why when who will can just get got new best most very really
shorts short reel reels video viral fyp foryou trending must have dont don't amazing wow omg
insane yours crazy link bio shop buy""".split())

CATEGORY_KEYWORDS = {
    "kitchen": ["kitchen", "cook", "knife", "pan", "blender", "chopper", "peeler", "coffee", "food", "slicer"],
    "beauty": ["beauty", "skin", "hair", "makeup", "serum", "nail", "lash", "face", "massager"],
    "home": ["home", "clean", "storage", "organizer", "lamp", "light", "led", "bathroom", "mop", "decor"],
    "fitness": ["fitness", "gym", "workout", "yoga", "muscle", "exercise", "posture", "massage gun"],
    "fashion": ["fashion", "bag", "watch", "shoe", "wallet", "jewelry", "sunglasses", "ring"],
    "pets": ["pet", "dog", "cat", "puppy", "kitten", "leash"],
    "toys": ["toy", "kids", "game", "puzzle", "lego", "slime"],
    "car": ["car", "vehicle", "dashboard", "tire", "driving"],
    "gadgets": ["gadget", "phone", "charger", "usb", "wireless", "bluetooth", "earbuds", "smart", "tech", "mini"],
}


# ---------------------------------------------------------------- helpers

_URL_RE = re.compile(r"https?://\S+")
_HASHTAG_RE = re.compile(r"#(\w+)", re.UNICODE)
_JUNK_RE = re.compile(r"[^\w\s\-\.,!?'&:/()%+]", re.UNICODE)


def _clean_text(s: str) -> str:
    s = _URL_RE.sub("", s or "").replace("_", " ")
    s = _HASHTAG_RE.sub("", s)
    s = _JUNK_RE.sub("", s)
    return re.sub(r"\s+", " ", s).strip(" -|:,.")


def _slug(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return s[:40] or "general"


def _guess_category(text: str) -> str:
    low = text.lower()
    scores = {cat: sum(low.count(k) for k in kws) for cat, kws in CATEGORY_KEYWORDS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else "general"


def _to_float(v, default: float) -> float:
    try:
        f = float(str(v).replace("$", "").replace(",", ".").strip())
        return round(f, 2) if f > 0 else default
    except (TypeError, ValueError):
        return default


# ---------------------------------------------------------------- fallback

def fallback_generate(source: dict, category_hint: str | None, price_hint: float | None, notes: str = "") -> dict:
    raw_title = source.get("title") or ""
    raw_desc = source.get("description") or ""
    text = f"{raw_title} {raw_desc} {notes}"
    title = _clean_text(raw_title) or _clean_text(notes) or "Trending Find"
    words = title.split()
    product_name = " ".join(words[:7]).title()[:60] or "Trending Find"
    category = _slug(category_hint) if category_hint else _guess_category(text)

    tags: list[str] = []
    tags += [h.lower() for h in _HASHTAG_RE.findall(text)]
    tags += [str(t).lower().lstrip("#") for t in (source.get("tags") or [])]
    counts = Counter(
        w.lower() for w in re.findall(r"[A-Za-zÀ-ÿ]{4,}", _clean_text(text)) if w.lower() not in STOPWORDS
    )
    tags += [w for w, _ in counts.most_common(10)]
    tags += [category, "shorts", "musthave", "productreview", "onlineshopping"]

    desc_core = _clean_text(raw_desc)[:220] or f"{product_name}: simple, useful and ready to ship."
    return {
        "yt_title": f"{product_name} #shorts",
        "yt_description": f"{desc_core}\n\nWant one? Tap the link in our channel bio to shop.",
        "yt_tags": tags,
        "product_name": product_name,
        "short_description": desc_core,
        "category": category,
        "suggested_price": price_hint or 19.99,
    }


# ---------------------------------------------------------------- normalisation

def normalize(data: dict, fallback: dict, category_hint: str | None, price_hint: float | None) -> dict:
    def pick(key):
        v = data.get(key)
        return v if v not in (None, "", []) else fallback[key]

    title = re.sub(r"\s+", " ", str(pick("yt_title"))).strip()
    if "#shorts" not in title.lower():
        title = f"{title} #shorts"
    if len(title) > 100:
        base = re.sub(r"(?i)#shorts", "", title).strip()
        base = base[: 100 - len(" #shorts")].rstrip(" -|,.")
        title = f"{base} #shorts"

    desc = str(pick("yt_description")).strip()
    desc = _URL_RE.sub("", desc).strip()
    if "bio" not in desc.lower():
        desc += "\n\nShop this product: tap the link in our channel bio."
    desc = desc[:4900]

    raw_tags = data.get("yt_tags") if isinstance(data.get("yt_tags"), list) else []
    seen, tags = set(), []
    for t in list(raw_tags) + list(fallback["yt_tags"]):
        t = re.sub(r"\s+", " ", str(t).lower().lstrip("#")).strip()[:30]
        if t and t not in seen and "<" not in t and ">" not in t:
            seen.add(t)
            tags.append(t)
        if len(tags) >= 12:
            break
    while len(tags) < 5:
        filler = ["shorts", "musthave", "gadgets", "shopping", "review"][len(tags)]
        if filler not in seen:
            tags.append(filler)
            seen.add(filler)
    # YouTube's total tag budget is 500 chars
    while sum(len(t) + 1 for t in tags) > 480 and len(tags) > 5:
        tags.pop()

    category = _slug(category_hint) if category_hint else _slug(str(pick("category")))
    price = price_hint if price_hint else _to_float(data.get("suggested_price"), fallback["suggested_price"])

    return {
        "yt_title": title,
        "yt_description": desc,
        "yt_tags": tags,
        "product_name": str(pick("product_name")).strip()[:80],
        "short_description": str(pick("short_description")).strip()[:1000],
        "category": category,
        "suggested_price": round(float(price), 2),
    }


# ---------------------------------------------------------------- providers

def _extract_json(text: str) -> dict:
    text = text.strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.MULTILINE).strip()
    try:
        return json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if not m:
            raise
        return json.loads(m.group(0))


def _user_prompt(source: dict, category_hint, price_hint, notes) -> str:
    return json.dumps({
        "original_title": (source.get("title") or "")[:300],
        "original_description": (source.get("description") or "")[:1500],
        "original_tags": (source.get("tags") or [])[:20],
        "category_hint": category_hint,
        "price_hint": price_hint,
        "seller_notes": notes or "",
    }, ensure_ascii=False)


def _call_openai(prompt: str) -> dict:
    headers = {"Authorization": f"Bearer {settings.OPENAI_API_KEY}"}
    body = {
        "model": settings.OPENAI_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.6,
        "response_format": {"type": "json_object"},
    }
    url = f"{settings.OPENAI_BASE_URL}/chat/completions"
    with httpx.Client(timeout=settings.LLM_TIMEOUT) as c:
        r = c.post(url, headers=headers, json=body)
        if r.status_code == 400:  # some compatible servers reject response_format
            body.pop("response_format")
            r = c.post(url, headers=headers, json=body)
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP {r.status_code} from {url}: {r.text[:400]}")
        return _extract_json(r.json()["choices"][0]["message"]["content"])


def _call_ollama(prompt: str) -> dict:
    body = {
        "model": settings.OLLAMA_MODEL,
        "system": SYSTEM_PROMPT,
        "prompt": prompt,
        "format": "json",
        "stream": False,
        "options": {"temperature": 0.6},
    }
    with httpx.Client(timeout=settings.LLM_TIMEOUT) as c:
        r = c.post(f"{settings.OLLAMA_URL}/api/generate", json=body)
        r.raise_for_status()
        return _extract_json(r.json()["response"])


def ollama_available() -> bool:
    try:
        with httpx.Client(timeout=2) as c:
            return c.get(f"{settings.OLLAMA_URL}/api/tags").status_code == 200
    except Exception:
        return False


def provider_order() -> list[str]:
    p = settings.LLM_PROVIDER
    if p == "none":
        return []
    if p == "openai":
        return ["openai"] if settings.OPENAI_API_KEY else []
    if p == "ollama":
        return ["ollama"]
    order = []
    if settings.OPENAI_API_KEY:
        order.append("openai")
    order.append("ollama")
    return order


def self_check() -> None:
    """Log what the OpenAI-compatible endpoint says at startup (models + a tiny call)."""
    if not settings.OPENAI_API_KEY or settings.LLM_PROVIDER not in ("auto", "openai"):
        return
    headers = {"Authorization": f"Bearer {settings.OPENAI_API_KEY}"}
    try:
        with httpx.Client(timeout=20) as c:
            r = c.get(f"{settings.OPENAI_BASE_URL}/models", headers=headers)
            if r.status_code == 200:
                ids = sorted(m.get("id", "") for m in r.json().get("data", []))
                ok = settings.OPENAI_MODEL in ids
                log.info("LLM self-check: %d models available; configured model %r %s. Models: %s",
                         len(ids), settings.OPENAI_MODEL, "FOUND" if ok else "NOT FOUND", ", ".join(ids))
            else:
                log.warning("LLM self-check: GET /models -> HTTP %s: %s", r.status_code, r.text[:300])
            r = c.post(f"{settings.OPENAI_BASE_URL}/chat/completions", headers=headers, json={
                "model": settings.OPENAI_MODEL,
                "messages": [{"role": "user", "content": "Reply with the JSON {\"ok\": true}"}],
                "max_tokens": 20,
            })
            log.info("LLM self-check: chat/completions -> HTTP %s: %s", r.status_code, r.text[:300])
    except Exception as e:
        log.warning("LLM self-check failed: %s", e)


def active_providers() -> list[str]:
    """Providers that look usable right now (for the health endpoint)."""
    out = []
    for prov in provider_order():
        if prov == "openai" or ollama_available():
            out.append(prov)
    return out or ["fallback"]


def generate_metadata(source: dict, category_hint: str | None = None,
                      price_hint: float | None = None, notes: str = "") -> tuple[dict, str]:
    """Return (metadata, provider_used)."""
    fb = fallback_generate(source, category_hint, price_hint, notes)
    prompt = _user_prompt(source, category_hint, price_hint, notes)
    for prov in provider_order():
        try:
            if prov == "ollama" and settings.LLM_PROVIDER == "auto" and not ollama_available():
                continue
            raw = _call_openai(prompt) if prov == "openai" else _call_ollama(prompt)
            return normalize(raw, fb, category_hint, price_hint), prov
        except Exception as e:
            log.warning("LLM provider %s failed: %s", prov, e)
    return normalize({}, fb, category_hint, price_hint), "fallback"
