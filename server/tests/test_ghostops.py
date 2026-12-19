"""Tests for GhostOps pure logic (scheduler, remix, deduplication) and REST API."""

import random
from datetime import UTC, datetime

import pytest

from apps.ghostops.models import compute_material_fingerprint
from apps.ghostops.remix import _extract_json_block, remix_material
from apps.ghostops.scheduler import compute_next_slot


def test_material_fingerprint_normalizes_url_and_whitespace():
    a = compute_material_fingerprint(
        "xiaohongshu", "https://example.com/p/1?xhs_token=abc", "Hello   world"
    )
    b = compute_material_fingerprint("Xiaohongshu", "https://example.com/p/1/", "hello world")
    assert a == b


def test_extract_json_block_handles_markdown_fence():
    raw = 'Here is the result:\n```json\n{"mainText": "hi", "riskLevel": "low"}\n```'
    parsed = _extract_json_block(raw)
    assert parsed["mainText"] == "hi"


def test_remix_mock_flags_high_risk_keywords():
    res = remix_material(raw_text="某项目宣称稳赚保本高收益", platform="x", provider="mock")
    assert res.risk_level == "high"
    assert res.main_text
    assert res.first_comment_cta


def test_compute_next_slot_respects_min_interval_and_avoids_exact_minute():
    now = datetime(2026, 12, 19, 10, 0, 0, tzinfo=UTC)
    rng = random.Random(42)
    first = compute_next_slot(
        now=now,
        active_window_start="09:30",
        active_window_end="23:30",
        daily_quota=4,
        min_interval_minutes=90,
        jitter_minutes=15,
        existing_slots=[],
        rng=rng,
    )
    second = compute_next_slot(
        now=now,
        active_window_start="09:30",
        active_window_end="23:30",
        daily_quota=4,
        min_interval_minutes=90,
        jitter_minutes=15,
        existing_slots=[first],
        rng=rng,
    )
    assert (second - first).total_seconds() >= 90 * 60
    assert first.second != 0


@pytest.mark.django_db
def test_ghostops_full_api_lifecycle(client, member_token):
    auth = {"HTTP_AUTHORIZATION": f"Bearer {member_token}"}

    ch_res = client.post(
        "/api/v1/ghostops/channels",
        {"name": "Main X", "platform": "x", "handle": "@demo_x", "runMode": "approve"},
        format="json",
        **auth,
    )
    assert ch_res.status_code == 201
    channel_id = ch_res.json()["data"]["id"]

    mat_res = client.post(
        "/api/v1/ghostops/materials",
        {
            "sourcePlatform": "telegram",
            "rawText": "AI CLI 自动化工作流实测很顺手",
            "heatScore": 88.5,
        },
        format="json",
        **auth,
    )
    assert mat_res.status_code == 201
    material_id = mat_res.json()["data"]["id"]

    dup_res = client.post(
        "/api/v1/ghostops/materials",
        {"sourcePlatform": "telegram", "rawText": "AI CLI 自动化工作流实测很顺手"},
        format="json",
        **auth,
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["code"] == "DUPLICATE_MATERIAL"

    remix_res = client.post(
        f"/api/v1/ghostops/materials/{material_id}/remix",
        {"channelId": channel_id, "cliProvider": "mock"},
        format="json",
        **auth,
    )
    assert remix_res.status_code == 201
    draft = remix_res.json()["data"]
    assert draft["status"] == "pending_review"

    approve_res = client.post(
        f"/api/v1/ghostops/drafts/{draft['id']}/approve",
        {"schedule": True},
        format="json",
        **auth,
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["data"]["status"] == "scheduled"
    assert approve_res.json()["data"]["scheduledAt"] is not None

    pub_res = client.post(
        f"/api/v1/ghostops/drafts/{draft['id']}/publish",
        {"mode": "dry_run"},
        format="json",
        **auth,
    )
    assert pub_res.status_code == 200
    assert pub_res.json()["data"]["status"] == "published"
    assert pub_res.json()["data"]["externalPostId"].startswith("dry-x-")


def test_parse_rss_xml_and_media_cmd():
    from apps.ghostops.collectors import parse_rss_xml
    from apps.ghostops.media import build_video_transcode_cmd

    rss_sample = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><item>
      <title>AI CLI Release</title>
      <link>https://example.com/post/1</link>
      <description>&lt;p&gt;New workflow&lt;/p&gt;</description>
    </item></channel></rss>"""
    items = parse_rss_xml(rss_sample, limit=5)
    assert len(items) == 1
    assert items[0].source_url == "https://example.com/post/1"
    assert "New workflow" in items[0].raw_text

    cmd = build_video_transcode_cmd("in.mp4", "out.mp4", trim_start_sec=1.5, max_duration_sec=30)
    assert cmd[0] == "ffmpeg"
    assert "-map_metadata" in cmd
    assert "-1" in cmd


def test_tg_bot_card_and_callback():
    from apps.ghostops.tg_bot import build_approval_card_payload, parse_callback_action

    card = build_approval_card_payload(
        chat_id="12345",
        draft_id="abc-123",
        platform="x",
        handle="@demo",
        main_text="测试推文 <script> & Array<T>",
        first_comment_cta="你怎么看？",
        risk_level="low",
    )
    assert card["chat_id"] == "12345"
    assert "&lt;script&gt; &amp; Array&lt;T&gt;" in card["text"]
    assert card["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == "approve:abc-123"
    assert parse_callback_action("approve:abc-123") == ("approve", "abc-123")
    assert parse_callback_action("reject:xyz-789") == ("reject", "xyz-789")
    assert parse_callback_action("unknown:1") is None


def test_tg_bot_reremix_and_incoming_message():
    from apps.ghostops.tg_bot import parse_callback_action, parse_incoming_message

    assert parse_callback_action("reremix:draft-42") == ("reremix", "draft-42")
    xhs_msg = {
        "chat": {"id": 999},
        "text": "快看这篇笔记 https://www.xiaohongshu.com/explore/123456 很有启发",
    }
    parsed = parse_incoming_message(xhs_msg)
    assert parsed is not None
    assert parsed["sourcePlatform"] == "xiaohongshu"
    assert parsed["sourceUrl"] == "https://www.xiaohongshu.com/explore/123456"

    fwd_msg = {
        "chat": {"id": 999},
        "forward_from_chat": {"id": -1001, "title": "Tech"},
        "text": "Telegram 频道转发的快讯",
    }
    parsed_fwd = parse_incoming_message(fwd_msg)
    assert parsed_fwd is not None
    assert parsed_fwd["sourcePlatform"] == "telegram"


def test_collector_keyword_normalization_and_filtering():
    from apps.ghostops.collectors import (
        NormalizedMaterial,
        filter_materials_by_keywords,
        normalize_keywords,
    )

    kws = normalize_keywords("AI, Agent，开源\nAI")
    assert kws == ["AI", "Agent", "开源"]

    items = [
        NormalizedMaterial(
            source_platform="telegram", source_url="", raw_text="全新 AI Agent 框架发布"
        ),
        NormalizedMaterial(source_platform="telegram", source_url="", raw_text="AI 抽奖广告推广"),
        NormalizedMaterial(source_platform="telegram", source_url="", raw_text="今天天气真不错"),
    ]
    matched = filter_materials_by_keywords(items, keywords=kws, exclude_keywords=["广告"])
    assert len(matched) == 1
    assert "框架发布" in matched[0].raw_text


@pytest.mark.django_db
def test_ghostops_edit_endpoints(client, member_token):
    auth = {"HTTP_AUTHORIZATION": f"Bearer {member_token}"}

    src_res = client.post(
        "/api/v1/ghostops/sources",
        {
            "name": "TG Source",
            "platform": "telegram",
            "identifier": "@demo_chan",
            "configJson": {"keywords": ["AI"]},
        },
        format="json",
        **auth,
    )
    assert src_res.status_code == 201
    src_id = src_res.json()["data"]["id"]

    src_patch = client.patch(
        f"/api/v1/ghostops/sources/{src_id}",
        {
            "name": "TG Source Updated",
            "enabled": False,
            "configJson": {"keywords": ["AI", "Agent"], "minHeatScore": 80},
        },
        format="json",
        **auth,
    )
    assert src_patch.status_code == 200
    assert src_patch.json()["data"]["name"] == "TG Source Updated"
    assert src_patch.json()["data"]["enabled"] is False
    assert src_patch.json()["data"]["configJson"]["keywords"] == ["AI", "Agent"]

    mat_res = client.post(
        "/api/v1/ghostops/materials",
        {"sourcePlatform": "rss", "rawText": "原始素材内容", "heatScore": 50},
        format="json",
        **auth,
    )
    assert mat_res.status_code == 201
    mat_id = mat_res.json()["data"]["id"]

    mat_patch = client.patch(
        f"/api/v1/ghostops/materials/{mat_id}",
        {"rawText": "修改后的素材内容", "heatScore": 95, "status": "ignored"},
        format="json",
        **auth,
    )
    assert mat_patch.status_code == 200
    assert mat_patch.json()["data"]["rawText"] == "修改后的素材内容"
    assert mat_patch.json()["data"]["heatScore"] == 95.0
    assert mat_patch.json()["data"]["status"] == "ignored"
