"""AI 신당 로컬 서버 — 정적 파일 + 신경망 TTS(edge-tts).

브라우저 내장 목소리는 기계적이라, 한국어 신경망 목소리(ko-KR-SunHiNeural)로
대답을 읽어 주기 위한 개발용 서버다. 음성은 조각이 나오는 대로 흘려보내
(스트리밍) 글자가 뜬 직후 바로 말소리가 시작되게 한다. 나중에는 같은 /tts
역할을 Cloudflare Worker가 맡을 수 있다 (TODO: Edge TTS를 Worker로 옮기기).

실행:  python tts_server.py [포트]     (기본 8137)
  GET  /tts?text=...   음성을 흘려보낸다 (audio/mpeg, 재생하며 받기 좋음)
  POST /tts {text}     음성을 한 번에 돌려준다 (audio/mpeg)
  POST /log {entry}    대화 기록 한 줄을 conversation-log.jsonl에 덧붙인다 (분석용)
"""

import asyncio
import json
import os
import sys
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from xml.sax.saxutils import escape

import edge_tts

ROOT = os.path.dirname(os.path.abspath(__file__))
VOICE = "ko-KR-SunHiNeural"  # 한국어 여성 신경망 목소리
RATE = "-10%"               # 할머니 느낌은 조금 느리게
PITCH = "-3Hz"              # 조금 낮게
MAX_CHARS = 600

# Azure Speech (키가 있으면 edge-tts 대신 사용). .env.local 에서 읽는다.
AZURE_KEY = ""
AZURE_REGION = "koreacentral"
AZURE_VOICE = "ko-KR-SoonBokNeural"
AZURE_RATE = "12%"
AZURE_PITCH = "-25Hz"


def load_env_local():
    """로컬 .env.local 의 Azure 키를 읽는다 (커밋 금지 파일)."""
    global AZURE_KEY, AZURE_REGION
    AZURE_KEY = os.environ.get("AZURE_SPEECH_KEY", "")
    AZURE_REGION = os.environ.get("AZURE_SPEECH_REGION", "koreacentral")
    path = os.path.join(ROOT, ".env.local")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            if name.strip() == "AZURE_SPEECH_KEY" and not AZURE_KEY:
                AZURE_KEY = value.strip()
            elif name.strip() == "AZURE_SPEECH_REGION":
                AZURE_REGION = value.strip()


def azure_tts(text: str) -> bytes:
    """Azure Speech REST API로 한국어 신경망 음성(mp3)을 만든다."""
    ssml = (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'>"
        f"<voice name='{AZURE_VOICE}'><prosody rate='{AZURE_RATE}' pitch='{AZURE_PITCH}'>"
        f"{escape(text[:MAX_CHARS])}</prosody></voice>"
        "</speak>"
    )
    request = urllib.request.Request(
        f"https://{AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1",
        data=ssml.encode("utf-8"),
        headers={
            "Ocp-Apim-Subscription-Key": AZURE_KEY,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
            "User-Agent": "ai-shrine-local",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


async def iter_audio(text: str):
    communicate = edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH)
    async for chunk in communicate.stream():
        if chunk["type"] == "audio" and chunk["data"]:
            yield chunk["data"]


class Handler(SimpleHTTPRequestHandler):
    # 윈도우 mimetypes가 webp를 모르는 경우가 있어 직접 지정한다
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webp": "image/webp"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # 개발 중에는 항상 새 파일을 쓰게 한다 (고친 화면이 캐시에 가리지 않도록)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("[ai-shrine] %s\n" % (fmt % args))

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/tts":
            text = parse_qs(parsed.query).get("text", [""])[0].strip()
            self.stream_tts(text)
            return
        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)

        # 개발용: 작업 폴더(assets/)에 그림 같은 파일을 저장한다
        if parsed.path == "/save":
            self.save_file()
            return

        # 개발용: 대화 기록을 프로젝트 폴더 파일에 남긴다
        if parsed.path == "/log":
            self.save_log()
            return

        if parsed.path != "/tts":
            self.send_error(404, "not found")
            return

        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            text = str(json.loads(raw or b"{}").get("text", "")).strip()
        except (ValueError, AttributeError):
            text = ""

        if not text:
            self.send_error(400, "text required")
            return

        async def collect():
            return b"".join([chunk async for chunk in iter_audio(text[:MAX_CHARS])])

        try:
            audio = azure_tts(text) if AZURE_KEY else asyncio.run(collect())
        except Exception as error:  # noqa: BLE001 - 서버는 살아 있어야 한다
            self.send_error(502, "tts failed: %s" % error)
            return

        if not audio:
            self.send_error(502, "tts returned no audio")
            return

        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(audio)))
        self.end_headers()
        self.wfile.write(audio)

    def save_log(self):
        """개발용: 대화 기록 한 줄(JSON)을 conversation-log.jsonl에 덧붙인다."""
        length = int(self.headers.get("Content-Length") or 0)
        try:
            entry = json.loads(self.rfile.read(length) or b"{}")
        except ValueError as error:
            self.send_error(400, "bad payload: %s" % error)
            return

        target = os.path.join(ROOT, "conversation-log.jsonl")
        with open(target, "a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry, ensure_ascii=False) + "\n")

        body = b'{"saved": true}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def save_file(self):
        """개발용: {"name": "seonnyeo.jpg", "data": "<base64>"} 를 assets/에 저장한다."""
        import base64
        import re

        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
            name = str(payload.get("name", ""))
            data = base64.b64decode(str(payload.get("data", "")), validate=True)
        except Exception as error:  # noqa: BLE001
            self.send_error(400, "bad payload: %s" % error)
            return

        if not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|mp3|wav)", name):
            self.send_error(400, "bad name")
            return

        target_dir = os.path.join(ROOT, "assets")
        os.makedirs(target_dir, exist_ok=True)
        target = os.path.join(target_dir, name)
        with open(target, "wb") as handle:
            handle.write(data)

        body = json.dumps({"saved": name, "bytes": len(data)}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def stream_tts(self, text: str):
        if not text:
            self.send_error(400, "text required")
            return

        # Azure 키가 있으면 한 번에 받아 길이를 붙여 보낸다
        if AZURE_KEY:
            try:
                audio = azure_tts(text)
            except Exception as error:  # noqa: BLE001
                self.send_error(502, "azure tts failed: %s" % error)
                return
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(audio)))
            self.end_headers()
            self.wfile.write(audio)
            return

        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.end_headers()  # 길이 없이 흘려보낸다: 다 되면 연결이 닫힌다
        self.wfile.flush()

        async def pump():
            async for data in iter_audio(text[:MAX_CHARS]):
                self.wfile.write(data)
                self.wfile.flush()

        try:
            asyncio.run(pump())
        except (BrokenPipeError, ConnectionResetError):
            pass  # 듣던 사람이 멈췄다: 조용히 끝낸다
        except Exception as error:  # noqa: BLE001 - 이미 보낸 부분은 그대로 둔다
            self.log_message("tts stream failed: %s", error)


def main():
    load_env_local()
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8137
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    voice = f"Azure {AZURE_VOICE} ({AZURE_REGION})" if AZURE_KEY else VOICE
    print(f"AI 신당 서버: http://localhost:{port}/  (TTS: {voice})")
    server.serve_forever()


if __name__ == "__main__":
    main()
