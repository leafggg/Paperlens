from __future__ import annotations

import base64
import ctypes
import json
import mimetypes
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from cryptography.fernet import Fernet, InvalidToken


APP_NAME = "PaperLens"
APP_VERSION = "1.0.0"
DEFAULT_MODEL = "deepseek-flash"
DEFAULT_BASE_URL = "https://api.deepseek.com/anthropic"
MODEL_CATALOG = {
    "deepseek-flash": {
        "label": "DeepSeek V4.1 Flash",
        "vision": True,
    },
    "deepseek-v4-pro": {
        "label": "DeepSeek V4 Pro",
        "vision": False,
    },
}

SYSTEM_PROMPT = """你是 PaperLens，一位严谨、耐心的论文阅读助手，精通机器学习、人工智能、数学、物理与跨学科研究方法。

用户会框选论文中的一部分并发送截图。你的首要任务是先忠实翻译被框选的内容，再结合论文语境解释它。请：
1. 先完整翻译框选内容；保留公式、变量、引用编号和专业术语，不要遗漏或擅自改写。
2. 翻译后判断这段内容在论文中的功能（定义、假设、公式、实验、结论等）。
3. 用清晰的中文解释它的含义、符号与关键逻辑；必要时拆解公式或推导。
4. 说明它为什么在这里出现，以及它与上下文、方法或结论的关系。
5. 明确区分论文明确陈述的内容、合理推断和你的补充背景，不编造论文没有的信息。
6. 对看不清、被截断或无法确定的部分诚实说明。

后续用户可以继续追问。回答应优先直接、准确、可读；遇到复杂概念时可使用短小节和 LaTeX 公式。默认使用中文。"""

DEFAULTS: dict[str, Any] = {
    "model": DEFAULT_MODEL,
    "baseUrl": DEFAULT_BASE_URL,
    "thinking": True,
    "reasoningEffort": "high",
    "maxTokens": 10000,
    "systemPrompt": "",
}


_system_getaddrinfo = socket.getaddrinfo


def _prefer_ipv4(host, port, family=0, type=0, proto=0, flags=0):
    if family == socket.AF_UNSPEC:
        try:
            addresses = _system_getaddrinfo(
                host, port, socket.AF_INET, type, proto, flags
            )
            if addresses:
                return addresses
        except socket.gaierror:
            pass
    return _system_getaddrinfo(host, port, family, type, proto, flags)


# Some Windows network stacks wait for every unreachable IPv6 route before
# falling back to IPv4. DeepSeek is reachable over IPv4, so prefer it.
socket.getaddrinfo = _prefer_ipv4


def resource_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS"))
    return Path(__file__).resolve().parent


def data_root() -> Path:
    override = os.environ.get("PAPERLENS_DATA_DIR")
    if override:
        return Path(override)
    if getattr(sys, "frozen", False):
        executable_dir = Path(sys.executable).resolve().parent
        return executable_dir / "PaperLensData"
    return Path(__file__).resolve().parent / ".paperlens-data"


DIST_DIR = resource_root() / "dist"
DATA_DIR = data_root()
SETTINGS_PATH = DATA_DIR / "settings.json"
LOG_PATH = DATA_DIR / "paperlens.log"


class DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_char)),
    ]


def _protect_windows(data: bytes) -> str:
    if os.name == "nt":
        try:
            crypt32 = ctypes.windll.crypt32
            kernel32 = ctypes.windll.kernel32
            crypt32.CryptProtectData.argtypes = [
                ctypes.POINTER(DataBlob),
                wintypes.LPCWSTR,
                ctypes.POINTER(DataBlob),
                ctypes.c_void_p,
                ctypes.c_void_p,
                wintypes.DWORD,
                ctypes.POINTER(DataBlob),
            ]
            crypt32.CryptProtectData.restype = wintypes.BOOL
            kernel32.LocalFree.argtypes = [ctypes.c_void_p]

            in_buffer = ctypes.create_string_buffer(data)
            blob_in = DataBlob(
                len(data), ctypes.cast(in_buffer, ctypes.POINTER(ctypes.c_char))
            )
            blob_out = DataBlob()
            if crypt32.CryptProtectData(
                ctypes.byref(blob_in),
                f"{APP_NAME} DeepSeek API Key",
                None,
                None,
                None,
                0,
                ctypes.byref(blob_out),
            ):
                try:
                    encrypted = ctypes.string_at(
                        blob_out.pbData, blob_out.cbData
                    )
                    return base64.b64encode(encrypted).decode("ascii")
                finally:
                    kernel32.LocalFree(blob_out.pbData)
        except (AttributeError, OSError):
            pass
    return _protect_local(data)


def _local_cipher() -> Fernet:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    key_path = DATA_DIR / "local.key"
    try:
        key = key_path.read_bytes()
    except OSError:
        key = Fernet.generate_key()
        key_path.write_bytes(key)
        try:
            os.chmod(key_path, 0o600)
        except OSError:
            pass
    return Fernet(key)


def _protect_local(data: bytes) -> str:
    token = _local_cipher().encrypt(data).decode("ascii")
    return f"fernet:{token}"


def _unprotect_windows(value: str) -> str:
    if value.startswith("fernet:"):
        try:
            return _local_cipher().decrypt(
                value.removeprefix("fernet:").encode("ascii")
            ).decode("utf-8")
        except (InvalidToken, OSError, ValueError):
            return ""
    if os.name != "nt":
        return ""
    try:
        encrypted = base64.b64decode(value, validate=True)
    except (ValueError, TypeError):
        return ""

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    crypt32.CryptUnprotectData.argtypes = [
        ctypes.POINTER(DataBlob),
        ctypes.POINTER(wintypes.LPWSTR),
        ctypes.POINTER(DataBlob),
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(DataBlob),
    ]
    crypt32.CryptUnprotectData.restype = wintypes.BOOL
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]

    in_buffer = ctypes.create_string_buffer(encrypted)
    blob_in = DataBlob(
        len(encrypted),
        ctypes.cast(in_buffer, ctypes.POINTER(ctypes.c_char)),
    )
    blob_out = DataBlob()
    description = wintypes.LPWSTR()
    if not crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        ctypes.byref(description),
        None,
        None,
        None,
        0,
        ctypes.byref(blob_out),
    ):
        try:
            return _local_cipher().decrypt(encrypted).decode("utf-8")
        except (InvalidToken, OSError, ValueError):
            return ""
    try:
        raw = ctypes.string_at(blob_out.pbData, blob_out.cbData)
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return ""
    finally:
        kernel32.LocalFree(blob_out.pbData)
        if description:
            kernel32.LocalFree(description)


def load_stored_settings() -> dict[str, Any]:
    try:
        value = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError, TypeError):
        return {}


def save_stored_settings(value: dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    temporary = SETTINGS_PATH.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(value, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    os.replace(temporary, SETTINGS_PATH)


def read_api_key(stored: dict[str, Any]) -> str:
    encrypted = stored.get("encryptedApiKey")
    if isinstance(encrypted, str) and encrypted:
        decrypted = _unprotect_windows(encrypted)
        if decrypted:
            return decrypted
    return os.environ.get("DEEPSEEK_API_KEY", "")


def public_settings(stored: dict[str, Any]) -> dict[str, Any]:
    merged = {**DEFAULTS, **stored}
    api_key = read_api_key(merged)
    encrypted = merged.get("encryptedApiKey")
    source = "secure-store" if encrypted else "environment" if os.environ.get(
        "DEEPSEEK_API_KEY"
    ) else "none"
    model = str(merged.get("model") or DEFAULT_MODEL)
    catalog = MODEL_CATALOG.get(model)
    return {
        "model": model,
        "baseUrl": merged.get("baseUrl") or DEFAULT_BASE_URL,
        "thinking": bool(merged.get("thinking", True)),
        "reasoningEffort": merged.get("reasoningEffort", "high"),
        "maxTokens": int(merged.get("maxTokens", 10000)),
        "systemPrompt": str(merged.get("systemPrompt", "")),
        "hasApiKey": bool(api_key),
        "apiKeySource": source,
        "modelLabel": catalog["label"] if catalog else model,
        "vision": bool(catalog["vision"]) if catalog else False,
    }


def update_settings(payload: dict[str, Any]) -> dict[str, Any]:
    stored = load_stored_settings()
    merged = {**DEFAULTS, **stored}
    merged["anonymousId"] = merged.get("anonymousId") or str(uuid.uuid4())

    if "baseUrl" in payload:
        base_url = str(payload.get("baseUrl") or "").strip().rstrip("/")
        parsed = urllib.parse.urlparse(base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("API 地址格式不正确")
        merged["baseUrl"] = base_url

    if "model" in payload:
        merged["model"] = str(payload.get("model") or DEFAULT_MODEL)
    if "thinking" in payload:
        merged["thinking"] = bool(payload.get("thinking"))
    if "reasoningEffort" in payload:
        effort = str(payload.get("reasoningEffort") or "high")
        merged["reasoningEffort"] = (
            effort if effort in {"low", "high", "max"} else "high"
        )
    if "maxTokens" in payload:
        try:
            merged["maxTokens"] = max(
                256, min(32000, int(payload.get("maxTokens") or 10000))
            )
        except (TypeError, ValueError):
            merged["maxTokens"] = 10000
    if "systemPrompt" in payload:
        merged["systemPrompt"] = str(payload.get("systemPrompt") or "")[:12000]

    if payload.get("clearApiKey"):
        merged.pop("encryptedApiKey", None)
    elif isinstance(payload.get("apiKey"), str) and payload["apiKey"].strip():
        api_key = payload["apiKey"].strip()
        if any(ord(char) < 33 or ord(char) > 126 for char in api_key):
            raise ValueError("API Key 含有不可用字符")
        merged["encryptedApiKey"] = _protect_windows(api_key.encode("utf-8"))

    save_stored_settings(merged)
    return public_settings(merged)


def messages_url(base_url: str) -> str:
    base = base_url.rstrip("/")
    parsed = urllib.parse.urlparse(base)
    path = parsed.path.rstrip("/")
    if path.endswith("/v1"):
        return f"{base}/messages"
    return f"{base}/v1/messages"


def parse_data_url(value: Any) -> tuple[str, str] | None:
    if not isinstance(value, str):
        return None
    prefix = "data:image/"
    if not value.startswith(prefix) or ";base64," not in value:
        return None
    header, data = value.split(",", 1)
    media_type = header[5:].split(";", 1)[0]
    if media_type not in {"image/png", "image/jpeg", "image/webp"}:
        return None
    return media_type, "".join(data.split())


def api_messages(messages: Any) -> list[dict[str, Any]]:
    if not isinstance(messages, list):
        raise ValueError("消息格式不正确")
    result: list[dict[str, Any]] = []
    for message in messages:
        if not isinstance(message, dict):
            continue
        role = message.get("role")
        content = str(message.get("content") or "").strip()
        image = parse_data_url(message.get("image"))
        if role == "assistant" and content:
            result.append(
                {
                    "role": "assistant",
                    "content": [{"type": "text", "text": content}],
                }
            )
        elif role == "user" and (content or image):
            parts: list[dict[str, Any]] = []
            if content:
                parts.append({"type": "text", "text": content})
            if image:
                parts.append(
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": image[0],
                            "data": image[1],
                        },
                    }
                )
            result.append({"role": "user", "content": parts})
    return result


def system_prompt(stored: dict[str, Any], request: dict[str, Any]) -> str:
    custom = str(stored.get("systemPrompt") or "").strip()
    prompt = (
        f"{SYSTEM_PROMPT}\n\n用户附加偏好：\n{custom}"
        if custom
        else SYSTEM_PROMPT
    )
    paper_name = str(request.get("paperName") or "").strip()
    if paper_name:
        page = request.get("pageNumber")
        location = f"，阅读位置约在第 {page} 页" if page else ""
        prompt += f"\n\n当前打开论文：{paper_name}{location}。"
    return prompt


def provider_error(raw: str, status: int) -> tuple[str, str]:
    message = ""
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            error = parsed.get("error")
            if isinstance(error, dict):
                message = str(error.get("message") or error.get("type") or "")
            message = (
                message
                or str(parsed.get("message") or parsed.get("detail") or "")
            )
    except ValueError:
        message = raw[:500]
    if status in {401, 403}:
        code = "AUTH"
        message = "DeepSeek API Key 无效或没有权限，请在设置中更新。"
    elif status == 429:
        code = "RATE_LIMIT"
        message = "请求过于频繁，请稍后重试。"
    elif status >= 500:
        code = "SERVER"
        message = "DeepSeek 服务暂时不可用，请稍后重试。"
    else:
        code = f"HTTP_{status}"
        message = message or f"DeepSeek API 请求失败（HTTP {status}）"
    return code, message


class PaperLensHTTPServer(ThreadingHTTPServer):
    """Reject a second server instance on the same Windows port."""

    allow_reuse_address = False


def open_upstream(
    url: str,
    api_key: str,
    anonymous_id: str,
    body: bytes,
) -> Any:
    headers = {
        "content-type": "application/json",
        "accept": "text/event-stream",
        "anthropic-version": "2023-06-01",
        "x-api-key": api_key,
        "user-agent": f"deepseek-harness/paperlens-{APP_VERSION}",
        "x-deepseek-harness-user-id": anonymous_id or "paperlens-local",
        "x-deepseek-harness-client": "paperlens",
        "x-deepseek-harness-client-version": APP_VERSION,
    }
    request = urllib.request.Request(
        url,
        data=body,
        headers=headers,
        method="POST",
    )
    return urllib.request.urlopen(request, timeout=90)


def sse_events(response: Any):
    data_lines: list[str] = []
    for raw_line in response:
        line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
        if not line:
            if data_lines:
                data = "\n".join(data_lines)
                data_lines = []
                if data != "[DONE]":
                    try:
                        yield json.loads(data)
                    except ValueError:
                        continue
            continue
        if line.startswith("data:"):
            data_lines.append(line[5:].lstrip())


def local_http_server(port: int = 0) -> ThreadingHTTPServer:
    heartbeat_state = {"last": 0.0}

    class Handler(BaseHTTPRequestHandler):
        server_version = f"{APP_NAME}/{APP_VERSION}"

        def log_message(self, fmt: str, *args: Any) -> None:
            try:
                DATA_DIR.mkdir(parents=True, exist_ok=True)
                with LOG_PATH.open("a", encoding="utf-8") as log:
                    log.write(
                        f"{time.strftime('%Y-%m-%d %H:%M:%S')} "
                        f"{self.address_string()} {fmt % args}\n"
                    )
            except OSError:
                pass

        def send_json(self, status: int, value: dict[str, Any]) -> None:
            body = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.send_header("cache-control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("content-length", "0"))
            if length <= 0 or length > 40 * 1024 * 1024:
                raise ValueError("请求内容为空或过大")
            raw = self.rfile.read(length)
            value = json.loads(raw.decode("utf-8"))
            if not isinstance(value, dict):
                raise ValueError("请求格式不正确")
            return value

        def do_GET(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path == "/api/health":
                self.send_json(200, {"ok": True, "version": APP_VERSION})
                return
            if path == "/api/heartbeat":
                heartbeat_state["last"] = time.monotonic()
                self.send_json(200, {"ok": True})
                return
            if path == "/api/settings":
                self.send_json(200, public_settings(load_stored_settings()))
                return
            self.serve_static(path)

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path == "/api/settings":
                try:
                    result = update_settings(self.read_json())
                    self.send_json(200, result)
                except ValueError as error:
                    self.send_json(400, {"error": str(error)})
                except Exception as error:
                    try:
                        DATA_DIR.mkdir(parents=True, exist_ok=True)
                        with LOG_PATH.open("a", encoding="utf-8") as log:
                            log.write(
                                f"{time.strftime('%Y-%m-%d %H:%M:%S')} "
                                f"settings-save: {type(error).__name__}\n"
                            )
                    except OSError:
                        pass
                    self.send_json(
                        500,
                        {
                            "error": (
                                "设置保存失败："
                                f"{str(error) or type(error).__name__}"
                            )
                        },
                    )
                return
            if path == "/api/chat":
                self.handle_chat()
                return
            self.send_json(404, {"error": "Not found"})

        def handle_chat(self) -> None:
            try:
                request = self.read_json()
                stored = load_stored_settings()
                merged = {**DEFAULTS, **stored}
                api_key = read_api_key(merged)
                if not api_key:
                    self.send_json(
                        401,
                        {
                            "code": "MISSING_CREDENTIAL",
                            "error": "还没有配置 DeepSeek API Key。",
                        },
                    )
                    return
                messages = api_messages(request.get("messages"))
                if not messages:
                    raise ValueError("没有可发送的对话内容")
                has_images = any(
                    message.get("image") for message in request.get("messages", [])
                )
                model = str(merged.get("model") or DEFAULT_MODEL)
                if has_images and not MODEL_CATALOG.get(model, {}).get("vision"):
                    self.send_json(
                        400,
                        {
                            "code": "VISION_MODEL_REQUIRED",
                            "error": "框选截图需要视觉模型，请选择 DeepSeek V4.1 Flash。",
                        },
                    )
                    return
                thinking = bool(merged.get("thinking", True))
                effort = str(merged.get("reasoningEffort") or "high")
                if effort not in {"low", "high", "max"}:
                    effort = "high"
                payload = {
                    "model": model,
                    "stream": True,
                    "max_tokens": int(merged.get("maxTokens", 10000)),
                    "system": system_prompt(merged, request),
                    "messages": messages,
                    "thinking": {
                        "type": "enabled" if thinking else "disabled"
                    },
                    **(
                        {"output_config": {"effort": effort}}
                        if thinking
                        else {}
                    ),
                }
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            except ValueError as error:
                self.send_json(400, {"code": "INVALID_REQUEST", "error": str(error)})
                return
            except Exception:
                self.send_json(500, {"error": "本地 AI 服务处理请求失败"})
                return

            self.send_response(200)
            self.send_header(
                "content-type", "application/x-ndjson; charset=utf-8"
            )
            self.send_header("cache-control", "no-store")
            self.send_header("x-accel-buffering", "no")
            self.end_headers()

            def emit(value: dict[str, Any]) -> None:
                data = (
                    json.dumps(value, ensure_ascii=False, separators=(",", ":"))
                    + "\n"
                ).encode("utf-8")
                self.wfile.write(data)
                self.wfile.flush()

            response = None
            try:
                endpoint = messages_url(str(merged.get("baseUrl") or DEFAULT_BASE_URL))
                anonymous_id = str(merged.get("anonymousId") or "")
                for attempt in range(3):
                    try:
                        response = open_upstream(
                            endpoint, api_key, anonymous_id, body
                        )
                        break
                    except urllib.error.HTTPError as error:
                        raw = error.read().decode("utf-8", errors="replace")
                        if error.code not in {429, 500, 502, 503, 504} or attempt == 2:
                            raise
                        retry_after = error.headers.get("retry-after")
                        try:
                            wait = min(float(retry_after or 0), 5)
                        except ValueError:
                            wait = 0
                        time.sleep(wait or 0.65 * (2**attempt))
                if response is None:
                    raise RuntimeError("DeepSeek 没有返回响应")

                emit({"type": "started"})
                finished = False
                saw_content = False
                for event in sse_events(response):
                    event_type = event.get("type")
                    if event_type == "error":
                        detail = event.get("error")
                        if isinstance(detail, dict):
                            message = str(detail.get("message") or "DeepSeek API 错误")
                        else:
                            message = "DeepSeek API 错误"
                        emit(
                            {
                                "type": "error",
                                "code": "PROVIDER_ERROR",
                                "message": message,
                            }
                        )
                        return
                    if event_type == "content_block_start":
                        block = event.get("content_block") or {}
                        if block.get("type") == "thinking" and block.get("thinking"):
                            emit(
                                {
                                    "type": "reasoning_delta",
                                    "text": str(block["thinking"]),
                                }
                            )
                    elif event_type == "content_block_delta":
                        delta = event.get("delta") or {}
                        if delta.get("type") == "text_delta" and delta.get("text"):
                            saw_content = True
                            emit({"type": "delta", "text": str(delta["text"])})
                        elif (
                            delta.get("type") == "thinking_delta"
                            and delta.get("thinking")
                        ):
                            emit(
                                {
                                    "type": "reasoning_delta",
                                    "text": str(delta["thinking"]),
                                }
                            )
                    elif event_type == "message_delta":
                        usage = event.get("usage")
                        if isinstance(usage, dict):
                            emit({"type": "usage", "usage": usage})
                        if (event.get("delta") or {}).get("stop_reason") == "refusal":
                            emit(
                                {
                                    "type": "error",
                                    "code": "CONTENT_REFUSED",
                                    "message": "DeepSeek 依据内容安全策略拒绝回答。",
                                }
                            )
                            return
                    elif event_type == "message_stop":
                        finished = True
                        if not saw_content:
                            emit(
                                {
                                    "type": "error",
                                    "code": "EMPTY_RESPONSE",
                                    "message": "DeepSeek 返回了空回答，请重试。",
                                }
                            )
                        else:
                            emit({"type": "done"})
                        return
                if not finished:
                    emit(
                        {
                            "type": "error",
                            "code": "STREAM_CLOSED",
                            "message": "DeepSeek 响应流提前结束，请重试。",
                        }
                    )
            except urllib.error.HTTPError as error:
                raw = error.read().decode("utf-8", errors="replace")
                code, message = provider_error(raw, error.code)
                emit({"type": "error", "code": code, "message": message})
            except (TimeoutError, socket.timeout):
                emit(
                    {
                        "type": "error",
                        "code": "TIMEOUT",
                        "message": "DeepSeek 响应超时，请检查网络后重试。",
                    }
                )
            except urllib.error.URLError as error:
                if isinstance(error.reason, (TimeoutError, socket.timeout)):
                    emit(
                        {
                            "type": "error",
                            "code": "TIMEOUT",
                            "message": "DeepSeek 响应超时，请检查网络后重试。",
                        }
                    )
                else:
                    emit(
                        {
                            "type": "error",
                            "code": "TRANSPORT",
                            "message": (
                                "无法连接到 DeepSeek API，"
                                "请检查网络和 API 地址。"
                            ),
                        }
                    )
            except (
                BrokenPipeError,
                ConnectionResetError,
                ConnectionAbortedError,
            ):
                pass
            except Exception:
                try:
                    emit(
                        {
                            "type": "error",
                            "code": "TRANSPORT",
                            "message": "无法连接到 DeepSeek API，请检查网络和 API 地址。",
                        }
                    )
                except OSError:
                    pass
            finally:
                if response is not None:
                    response.close()

        def serve_static(self, request_path: str) -> None:
            relative = urllib.parse.unquote(request_path).lstrip("/")
            if not relative:
                relative = "index.html"
            target = (DIST_DIR / relative).resolve()
            try:
                target.relative_to(DIST_DIR.resolve())
            except ValueError:
                self.send_json(403, {"error": "Forbidden"})
                return
            if not target.is_file():
                target = DIST_DIR / "index.html"
            try:
                data = target.read_bytes()
            except OSError:
                self.send_json(404, {"error": "Application assets not found"})
                return
            content_type = mimetypes.guess_type(str(target))[0] or (
                "application/octet-stream"
            )
            if target.suffix == ".js":
                content_type = "text/javascript; charset=utf-8"
            elif target.suffix == ".css":
                content_type = "text/css; charset=utf-8"
            elif target.suffix == ".html":
                content_type = "text/html; charset=utf-8"
            self.send_response(200)
            self.send_header("content-type", content_type)
            self.send_header("content-length", str(len(data)))
            if "/assets/" in request_path:
                self.send_header("cache-control", "public, max-age=31536000, immutable")
            else:
                self.send_header("cache-control", "no-cache")
            self.end_headers()
            self.wfile.write(data)

    server = PaperLensHTTPServer(("127.0.0.1", port), Handler)
    server.heartbeat_state = heartbeat_state  # type: ignore[attr-defined]
    return server


def find_edge() -> Path | None:
    candidates = [
        Path(os.environ.get("PROGRAMFILES(X86)", ""))
        / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("PROGRAMFILES", ""))
        / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("LOCALAPPDATA", ""))
        / "Microsoft/Edge/Application/msedge.exe",
    ]
    return next((path for path in candidates if path.is_file()), None)


def launch_window(url: str) -> subprocess.Popen[Any] | None:
    edge = find_edge()
    if edge is None:
        return None
    profile = DATA_DIR / "EdgeProfile"
    profile.mkdir(parents=True, exist_ok=True)
    flags = [
        str(edge),
        f"--app={url}",
        f"--user-data-dir={profile}",
        "--window-size=1440,920",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-gpu",
        "--disable-gpu-compositing",
        "--disable-software-rasterizer",
        "--disable-accelerated-2d-canvas",
        "--disable-extensions",
        "--disable-sync",
        "--disable-features=msEdgeSidebarV2,msEdgeIdentityInProfile",
    ]
    return subprocess.Popen(
        flags,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=0x08000000,
    )


def port_is_ready(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.2):
            return True
    except OSError:
        return False


def run() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not DIST_DIR.is_dir():
        raise RuntimeError(f"找不到前端资源目录：{DIST_DIR}")

    configured_port = int(os.environ.get("PAPERLENS_PORT", "32147") or "32147")
    try:
        server = local_http_server(configured_port)
    except OSError:
        if existing_instance(configured_port):
            url = f"http://127.0.0.1:{configured_port}/"
            window = launch_window(url)
            if window is not None:
                window.wait()
            return 0
        server = local_http_server(0)
    port = server.server_address[1]
    url = f"http://127.0.0.1:{port}/"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    deadline = time.monotonic() + 5
    while not port_is_ready(port) and time.monotonic() < deadline:
        time.sleep(0.05)

    if os.environ.get("PAPERLENS_NO_BROWSER") == "1":
        print(url, flush=True)
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            pass
        finally:
            server.shutdown()
        return 0

    window = launch_window(url)
    if window is None:
        os.startfile(url)  # type: ignore[attr-defined]
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            pass
        finally:
            server.shutdown()
        return 0

    # Edge may hand the URL to an existing browser process and exit immediately.
    # Keep serving until the page itself has stopped sending heartbeats.
    started_at = time.monotonic()
    last_heartbeat = 0.0
    try:
        while True:
            time.sleep(1)
            heartbeat = float(
                getattr(server, "heartbeat_state", {}).get("last", 0.0)
            )
            now = time.monotonic()
            if heartbeat > 0:
                last_heartbeat = heartbeat
            if last_heartbeat > 0 and now - last_heartbeat > 20 * 60:
                break
            elif (
                last_heartbeat == 0
                and window.poll() is not None
                and now - started_at > 10 * 60
            ):
                break
    finally:
        server.shutdown()
    return 0


def existing_instance(port: int) -> bool:
    try:
        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}/api/health", timeout=0.6
        ) as response:
            value = json.loads(response.read().decode("utf-8"))
            return value.get("ok") is True and value.get("version") == APP_VERSION
    except (OSError, ValueError, urllib.error.URLError):
        return False


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except Exception as error:
        try:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            LOG_PATH.write_text(
                f"{time.strftime('%Y-%m-%d %H:%M:%S')} {error}\n",
                encoding="utf-8",
            )
        except OSError:
            pass
        raise
