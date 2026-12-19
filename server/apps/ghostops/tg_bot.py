"""Minimal Telegram Bot approval card & link-ingestion helper (stdlib HTTP, zero extra deps)."""

import html
import json
import os
import re
import urllib.request

URL_RE = re.compile(r"https?://[^\s<>\"']+")


def _bot_api_url(token: str, method: str) -> str:
    return f"https://api.telegram.org/bot{token}/{method}"


def detect_platform_from_url(url: str) -> str:
    lowered = (url or "").lower()
    if "xiaohongshu.com" in lowered or "xhslink.com" in lowered:
        return "xiaohongshu"
    if "t.me/" in lowered or "telegram.me/" in lowered:
        return "telegram"
    if "x.com/" in lowered or "twitter.com/" in lowered:
        return "x"
    return "manual"


def parse_incoming_message(message: dict) -> dict | None:
    """Extract material fields from a Telegram Bot incoming text/caption message."""
    text = (message.get("text") or message.get("caption") or "").strip()
    if not text or text.startswith("/"):
        return None
    urls = URL_RE.findall(text)
    first_url = urls[0] if urls else ""
    if message.get("forward_from_chat") or message.get("forward_origin"):
        platform = "telegram"
    else:
        platform = detect_platform_from_url(first_url)
    return {
        "chatId": str(message.get("chat", {}).get("id", "")),
        "sourcePlatform": platform,
        "sourceUrl": first_url,
        "rawText": text[:2000],
    }


def build_approval_card_payload(
    *,
    chat_id: str,
    draft_id: str,
    platform: str,
    handle: str,
    main_text: str,
    first_comment_cta: str = "",
    risk_level: str = "low",
) -> dict:
    """Build a Telegram sendMessage payload with approve/reremix/reject inline buttons."""
    safe_platform = html.escape(platform)
    safe_handle = html.escape(handle)
    safe_risk = html.escape(risk_level)
    safe_main = html.escape(main_text.strip())
    lines = [
        f"<b>[GhostOps 待审核]</b> {safe_platform} · {safe_handle} · 风险: <b>{safe_risk}</b>",
        "",
        safe_main,
    ]
    if first_comment_cta.strip():
        lines.extend(["", f"<i>首评 CTA: {html.escape(first_comment_cta.strip())}</i>"])
    return {
        "chat_id": chat_id,
        "text": "\n".join(lines)[:4000],
        "parse_mode": "HTML",
        "reply_markup": {
            "inline_keyboard": [
                [
                    {"text": "✅ 通过并排期", "callback_data": f"approve:{draft_id}"},
                    {"text": "🔄 换一版", "callback_data": f"reremix:{draft_id}"},
                    {"text": "❌ 驳回", "callback_data": f"reject:{draft_id}"},
                ]
            ]
        },
    }


def parse_callback_action(callback_data: str) -> tuple[str, str] | None:
    """Parse `approve:<uuid>`, `reremix:<uuid>`, or `reject:<uuid>` callback payloads."""
    raw = (callback_data or "").strip()
    if ":" not in raw:
        return None
    action, draft_id = raw.split(":", 1)
    if action not in {"approve", "reremix", "reject"} or not draft_id:
        return None
    return action, draft_id


def _post_json(token: str, method: str, payload: dict, timeout: int = 15) -> dict:
    req = urllib.request.Request(
        _bot_api_url(token, method),
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def send_text_message(chat_id: str, text: str) -> dict:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is required in .env.")
    return _post_json(token, "sendMessage", {"chat_id": chat_id, "text": text[:4000]})


def send_approval_card(
    *,
    draft_id: str,
    platform: str,
    handle: str,
    main_text: str,
    first_comment_cta: str = "",
    risk_level: str = "low",
) -> dict:
    """Send a pending draft approval card to the configured Telegram chat."""
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_BOT_CHAT_ID", "").strip()
    if not token or not chat_id:
        raise RuntimeError(
            "TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_CHAT_ID are required in .env "
            "to send approval cards."
        )
    payload = build_approval_card_payload(
        chat_id=chat_id,
        draft_id=draft_id,
        platform=platform,
        handle=handle,
        main_text=main_text,
        first_comment_cta=first_comment_cta,
        risk_level=risk_level,
    )
    return _post_json(token, "sendMessage", payload)


def answer_callback_query(callback_query_id: str, text: str) -> dict:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is required in .env.")
    return _post_json(
        token, "answerCallbackQuery", {"callback_query_id": callback_query_id, "text": text}
    )


def fetch_updates(offset: int | None = None) -> list[dict]:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is required in .env.")
    payload: dict = {"timeout": 0, "allowed_updates": ["callback_query", "message"]}
    if offset is not None:
        payload["offset"] = offset
    res = _post_json(token, "getUpdates", payload)
    return list(res.get("result", []))
