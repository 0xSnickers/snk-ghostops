"""AI CLI remix provider abstraction supporting claude, codex, gemini, and mock."""

import json
import re
import subprocess
from dataclasses import dataclass, field

HIGH_RISK_KEYWORDS = (
    "guaranteed profit",
    "稳赚",
    "保本高收益",
    "内幕消息",
    "必涨",
    "百倍币",
    "100x guaranteed",
)


@dataclass
class RemixResult:
    main_text: str
    first_comment_cta: str = ""
    media_strategy: str = "text_only"
    topic_tags: list[str] = field(default_factory=list)
    risk_level: str = "low"
    risk_reason: str = ""
    provider: str = "mock"


def _extract_json_block(raw_output: str) -> dict:
    """Extract the first JSON object from CLI stdout."""
    text = (raw_output or "").strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else text
    if not candidate.startswith("{"):
        match = re.search(r"\{.*\}", candidate, flags=re.DOTALL)
        if not match:
            raise ValueError("No JSON object found in AI CLI output")
        candidate = match.group(0)
    return json.loads(candidate)


def _scan_risk(text: str, requested_level: str, requested_reason: str) -> tuple[str, str]:
    lowered = text.lower()
    for kw in HIGH_RISK_KEYWORDS:
        if kw in lowered:
            return "high", f"命中高风险关键词: {kw}"
    if requested_level in {"low", "medium", "high"}:
        return requested_level, requested_reason
    return "medium", "未提供明确风险等级，默认转为待审"


def _build_prompt(raw_text: str, platform: str, style_prompt: str, forbidden_tags: bool) -> str:
    tag_rule = "严禁使用任何 #Hashtag。" if forbidden_tags else "可按平台习惯附带少量标签。"
    return (
        f"你是一名全平台社媒运营助手，目标平台：{platform}。\n"
        f"写作风格要求：{style_prompt}\n"
        f"{tag_rule}\n"
        "请基于以下原始素材重组为可发布内容，只返回 JSON 对象，字段固定为：\n"
        '{"mainText": "...", "firstCommentCta": "...", '
        '"mediaStrategy": "text_only|keep_modified|extract_keyframes", '
        '"topicTags": ["..."], "riskLevel": "low|medium|high", "riskReason": "..."}\n\n'
        f"原始素材：\n{raw_text}"
    )


def _run_cli_command(provider: str, prompt: str, timeout: int = 90) -> str:
    commands: dict[str, list[str]] = {
        "claude": ["claude", "-p", prompt, "--output-format", "text"],
        "codex": ["codex", "exec", prompt],
        "gemini": ["gemini", "-p", prompt],
    }
    cmd = commands.get(provider)
    if not cmd:
        raise ValueError(f"Unsupported CLI provider: {provider}")
    completed = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if completed.returncode != 0:
        err = (completed.stderr or completed.stdout or "").strip()[:300]
        raise RuntimeError(f"CLI {provider} failed (code={completed.returncode}): {err}")
    return completed.stdout


def remix_material(
    *,
    raw_text: str,
    platform: str = "x",
    style_prompt: str = "短句换行、自然活人感、有观点反差、结尾留轻量互动钩子。",
    forbidden_tags: bool = True,
    provider: str = "mock",
    has_media: bool = False,
) -> RemixResult:
    """Remix raw material using the selected AI CLI provider (or offline mock)."""
    normalized_provider = (provider or "mock").strip().lower()

    if normalized_provider == "mock":
        snippet = re.sub(r"\s+", " ", raw_text.strip())[:140]
        if platform == "x":
            main_text = (
                f"讲真，刚刷到一个很值得琢磨的事：\n\n{snippet}\n\n"
                "别急着跟风，先看清楚底层逻辑再动。"
            )
            cta = "换成你，会先观望还是直接上手试一轮？"
        else:
            main_text = f"{snippet}\n\n拆解成三条可执行的思路，先收藏慢慢看。"
            cta = "你平时遇到这种情况会怎么处理？评论区聊聊。"
        risk_level, risk_reason = _scan_risk(main_text + " " + raw_text, "low", "")
        return RemixResult(
            main_text=main_text,
            first_comment_cta=cta,
            media_strategy="keep_modified" if has_media else "text_only",
            topic_tags=[platform, "auto-remix"],
            risk_level=risk_level,
            risk_reason=risk_reason,
            provider="mock",
        )

    prompt = _build_prompt(raw_text, platform, style_prompt, forbidden_tags)
    stdout = _run_cli_command(normalized_provider, prompt)
    data = _extract_json_block(stdout)

    main_text = str(data.get("mainText", "")).strip()
    if forbidden_tags:
        main_text = re.sub(r"(?<!\S)#\S+", "", main_text).strip()
    if not main_text:
        raise ValueError("AI CLI returned empty mainText")

    first_comment_cta = str(data.get("firstCommentCta", "")).strip()
    media_strategy = str(data.get("mediaStrategy", "text_only")).strip() or "text_only"
    topic_tags = [str(t).strip() for t in data.get("topicTags", []) if str(t).strip()][:5]
    risk_level, risk_reason = _scan_risk(
        main_text + " " + first_comment_cta + " " + raw_text,
        str(data.get("riskLevel", "medium")).strip().lower(),
        str(data.get("riskReason", "")).strip(),
    )

    return RemixResult(
        main_text=main_text,
        first_comment_cta=first_comment_cta,
        media_strategy=media_strategy,
        topic_tags=topic_tags,
        risk_level=risk_level,
        risk_reason=risk_reason,
        provider=normalized_provider,
    )
