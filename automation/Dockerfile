FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data

# FFmpeg for processing, DejaVu for the badge font
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Recent yt-dlp releases need a JavaScript runtime for full YouTube support
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .

EXPOSE 8000
# "::" listens on IPv4 and IPv6 so Railway's private network can reach it too.
CMD ["sh", "-c", "uvicorn main:app --host :: --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
