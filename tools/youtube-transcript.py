#!/usr/bin/env python3
"""Выгрузка субтитров YouTube для подготовки лекций.

Пример:
  python3 tools/youtube-transcript.py 'https://www.youtube.com/watch?v=KHKfSyfhgNg' --lang ru
  python3 tools/youtube-transcript.py KHKfSyfhgNg --lang ru --output /tmp/transcript.md

Зависимость: youtube-transcript-api. В проекте уже лежит в .chrome-tmp/pylibs.
Если пакета нет:
  python3 -m pip install --target .tools/pylibs youtube-transcript-api
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
for extra in (ROOT / ".tools" / "pylibs", ROOT / ".chrome-tmp" / "pylibs"):
    if extra.exists():
        sys.path.insert(0, str(extra))

try:
    from youtube_transcript_api import YouTubeTranscriptApi
except ImportError:
    print(
        "Нет youtube-transcript-api. Установи:\n"
        "  python3 -m pip install --target .tools/pylibs youtube-transcript-api",
        file=sys.stderr,
    )
    raise SystemExit(2)


def video_id(value: str) -> str:
    value = value.strip()
    match = re.search(r"(?:v=|youtu\.be/|shorts/|embed/)([A-Za-z0-9_-]{11})", value)
    if match:
        return match.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", value):
        return value
    raise SystemExit(f"Не понял video id: {value}")


def stamp(seconds: float) -> str:
    total = max(0, int(seconds))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Скачать субтитры YouTube в markdown")
    parser.add_argument("url", help="URL или 11-символьный video id")
    parser.add_argument("--lang", default="ru", help="язык субтитров, по умолчанию ru")
    parser.add_argument("--output", "-o", help="файл; по умолчанию stdout")
    args = parser.parse_args()

    vid = video_id(args.url)
    api = YouTubeTranscriptApi()
    try:
        transcript = api.fetch(vid, languages=[args.lang, "en"])
    except Exception as error:  # noqa: BLE001 - CLI должен показать причину
        print(f"Не удалось получить субтитры: {error}", file=sys.stderr)
        raise SystemExit(1)

    lines = [f"# YouTube transcript · {vid}", f"Язык: {args.lang}", ""]
    for item in transcript:
        lines.append(f"**[{stamp(item.start)}]** {item.text}")

    text = "\n".join(lines) + "\n"
    if args.output:
        Path(args.output).write_text(text, encoding="utf-8")
        print(f"Сохранено: {args.output} ({len(list(transcript))} реплик)")
    else:
        print(text)


if __name__ == "__main__":
    main()
