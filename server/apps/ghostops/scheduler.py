"""Randomized anti-pattern scheduling engine for social channels."""

from datetime import datetime, time, timedelta
import random


def _parse_hhmm(raw: str) -> time:
    hour_str, minute_str = raw.strip().split(":", 1)
    return time(hour=int(hour_str), minute=int(minute_str))


def compute_next_slot(
    *,
    now: datetime,
    active_window_start: str,
    active_window_end: str,
    daily_quota: int,
    min_interval_minutes: int,
    jitter_minutes: int,
    existing_slots: list[datetime],
    rng: random.Random | None = None,
) -> datetime:
    """Compute the next randomized publish slot respecting quota, window, and min interval."""
    rand = rng or random.Random()
    win_start = _parse_hhmm(active_window_start)
    win_end = _parse_hhmm(active_window_end)
    quota = max(1, daily_quota)
    min_gap = max(1, min_interval_minutes)
    jitter_max = max(0, jitter_minutes)

    day_cursor = now.date()
    for _ in range(30):
        window_start_dt = datetime.combine(day_cursor, win_start, tzinfo=now.tzinfo)
        window_end_dt = datetime.combine(day_cursor, win_end, tzinfo=now.tzinfo)
        if window_end_dt <= window_start_dt:
            window_end_dt += timedelta(days=1)

        day_slots = sorted(
            slot for slot in existing_slots if window_start_dt.date() == slot.date()
        )
        if len(day_slots) >= quota:
            day_cursor += timedelta(days=1)
            continue

        jitter_sec = rand.randint(15, max(15, jitter_max * 60)) if jitter_max > 0 else 15
        candidate = max(window_start_dt, now + timedelta(seconds=jitter_sec))
        if day_slots:
            latest_slot = day_slots[-1]
            candidate = max(
                candidate,
                latest_slot + timedelta(minutes=min_gap) + timedelta(seconds=jitter_sec),
            )

        # Avoid landing exactly on :00 seconds to look less robotic.
        if candidate.second == 0:
            candidate += timedelta(seconds=rand.randint(7, 53))

        if candidate <= window_end_dt:
            return candidate

        day_cursor += timedelta(days=1)

    return now + timedelta(days=1, minutes=min_gap)
