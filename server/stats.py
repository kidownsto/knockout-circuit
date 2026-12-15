from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

KST = timezone(timedelta(hours=9))


def _kst_today() -> str:
    return datetime.now(KST).strftime("%Y-%m-%d")


class StatsTracker:
    """Lightweight KST-aware daily & cumulative play counter with safe JSON persistence."""

    def __init__(self, store_path: Path | None = None) -> None:
        self.store_path = store_path
        self.today_date: str = _kst_today()
        self.today_plays: int = 0
        self.total_plays: int = 0
        self.solo_plays: int = 0
        self.multi_plays: int = 0
        self._load()

        try:
            base = max(0, int(os.environ.get("STATS_BASE_PLAYS", "0").strip() or "0"))
        except ValueError:
            base = 0
        if self.total_plays < base:
            self.total_plays = base

    def _rollover_if_needed(self) -> None:
        today = _kst_today()
        if self.today_date != today:
            self.today_date = today
            self.today_plays = 0

    def _load(self) -> None:
        if not self.store_path or not self.store_path.exists():
            return
        try:
            raw = json.loads(self.store_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                self.today_date = str(raw.get("todayDate") or _kst_today())
                self.today_plays = max(0, int(raw.get("todayPlays", 0)))
                self.total_plays = max(0, int(raw.get("totalPlays", 0)))
                self.solo_plays = max(0, int(raw.get("soloPlays", 0)))
                self.multi_plays = max(0, int(raw.get("multiPlays", 0)))
                self._rollover_if_needed()
        except Exception:
            pass

    def _save(self) -> None:
        if not self.store_path:
            return
        try:
            self.store_path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.store_path.with_suffix(".tmp")
            payload = {
                "todayDate": self.today_date,
                "todayPlays": self.today_plays,
                "totalPlays": self.total_plays,
                "soloPlays": self.solo_plays,
                "multiPlays": self.multi_plays,
            }
            tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(self.store_path)
        except Exception:
            pass

    def record_match_start(self, *, is_solo: bool = False) -> None:
        self._rollover_if_needed()
        self.today_plays += 1
        self.total_plays += 1
        if is_solo:
            self.solo_plays += 1
        else:
            self.multi_plays += 1
        self._save()

    def snapshot(self) -> dict[str, Any]:
        self._rollover_if_needed()
        return {
            "todayDate": self.today_date,
            "todayPlays": self.today_plays,
            "totalPlays": self.total_plays,
            "soloPlays": self.solo_plays,
            "multiPlays": self.multi_plays,
        }
