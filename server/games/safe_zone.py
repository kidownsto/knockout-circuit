from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W

CHAIR_RADIUS = 33.0


class SafeZoneGame(BaseMiniGame):
    game_id = "safe_zone"

    def setup(self, players: list[Player]) -> None:
        self.left = 54.0
        self.right = WORLD_W - 54.0
        self.top = 62.0
        self.bottom = WORLD_H - 46.0

        # Wave phase: MUSIC | SCRAMBLE | JUDGE
        self.wave = 1
        self.stage: str = "MUSIC"
        self.stage_timer: float = 2.4
        self.stage_duration: float = 2.4
        self.chairs: list[dict[str, Any]] = []
        self._last_tick_sec: int | None = None

        self.spawn_circle(players, radius=165.0)
        for p in players:
            p.radius = 17.5

    def _chair_count_for(self, alive_count: int) -> int:
        if alive_count <= 1:
            return 1
        if alive_count >= 7:
            return alive_count - 2  # 8 -> 6, 7 -> 5 for snappy early rounds
        return alive_count - 1  # 6->5->4->3->2->1 intense finale!

    def _spawn_chairs(self, count: int) -> None:
        self.chairs = []
        margin_x = 80.0
        margin_y = 75.0
        min_gap = 132.0

        for cid in range(1, count + 1):
            chosen = None
            for attempt in range(80):
                cx = random.uniform(self.left + margin_x, self.right - margin_x)
                cy = random.uniform(self.top + margin_y, self.bottom - margin_y)
                gap = min_gap if attempt < 50 else 95.0
                if all(math.hypot(cx - ch["x"], cy - ch["y"]) >= gap for ch in self.chairs):
                    chosen = (round(cx, 1), round(cy, 1))
                    break
            if chosen is None:
                chosen = (
                    round(random.uniform(self.left + margin_x, self.right - margin_x), 1),
                    round(random.uniform(self.top + margin_y, self.bottom - margin_y), 1),
                )
            self.chairs.append(
                {
                    "id": cid,
                    "x": chosen[0],
                    "y": chosen[1],
                    "r": CHAIR_RADIUS,
                    "occupantId": None,
                    "contested": False,
                }
            )

    def _update_chair_occupancy(self, players: list[Player]) -> dict[str, int]:
        """Compute which single closest player currently holds each chair.
        Returns mapping player_id -> chair_id for secured players."""
        alive = [p for p in players if p.alive]
        reach = CHAIR_RADIUS + 8.0
        assigned: dict[str, int] = {}

        for ch in self.chairs:
            in_range = []
            for p in alive:
                if p.id in assigned:
                    continue
                d = math.hypot(p.x - ch["x"], p.y - ch["y"])
                if d <= reach:
                    in_range.append((d, p))
            in_range.sort(key=lambda item: item[0])
            if in_range:
                winner = in_range[0][1]
                ch["occupantId"] = winner.id
                ch["contested"] = len(in_range) >= 2
                assigned[winner.id] = ch["id"]
            else:
                ch["occupantId"] = None
                ch["contested"] = False

        return assigned

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        player_map = {p.id: p for p in players}

        for p in players:
            self.move_player(
                p,
                dt,
                max_speed=185.0,
                accel=1380.0,
                friction=9.0,
                dash_speed=415.0,
                dash_duration=0.24,
                dash_cooldown=2.15,
            )
            if p.alive:
                self.clamp_to_rect(p, self.left, self.top, self.right, self.bottom, bounce=0.35)
                p.round_metric = self.elapsed

        self.resolve_player_collisions(players, base_bump=195.0, dash_knockback=425.0)

        # Keep chair occupancy updated live during SCRAMBLE
        if self.stage == "SCRAMBLE":
            self._update_chair_occupancy(players)
            sec = math.ceil(self.stage_timer)
            if 1 <= sec <= 3 and sec != self._last_tick_sec:
                self._last_tick_sec = sec
                self.emit("chair_tick", sec=sec)

        # Advance wave state machine
        self.stage_timer -= dt
        if self.stage_timer <= 0.0:
            if self.stage == "MUSIC":
                alive_cnt = sum(1 for p in players if p.alive)
                chair_cnt = self._chair_count_for(alive_cnt)
                self._spawn_chairs(chair_cnt)
                self._update_chair_occupancy(players)
                self.stage = "SCRAMBLE"
                # Tighter countdown in later waves for rising drama
                self.stage_duration = max(3.7, 4.9 - (self.wave - 1) * 0.25)
                self.stage_timer = self.stage_duration
                self._last_tick_sec = None
                self.emit("chairs_open", count=chair_cnt, wave=self.wave)
                self.add_feed(f"🪑 WAVE {self.wave}: 의자 {chair_cnt}개 오픈! 빨리 차지하세요!", "buff")

            elif self.stage == "SCRAMBLE":
                assigned = self._update_chair_occupancy(players)
                self.stage = "JUDGE"
                self.stage_duration = 1.65
                self.stage_timer = self.stage_duration
                self.emit("judge", wave=self.wave)

                # Eliminate every alive player who did not secure a chair!
                eliminated_names = []
                for p in players:
                    if not p.alive:
                        continue
                    if p.id not in assigned:
                        killer = None
                        if p.last_hit_by and (self.elapsed - p.last_hit_time) <= 2.6:
                            killer = player_map.get(p.last_hit_by)
                        self.eliminate(p, killer=killer, falling=False, reason="자리 실패 탈락!")
                        eliminated_names.append(p.name)
                if not eliminated_names:
                    self.add_feed(f"✅ WAVE {self.wave}: 전원 착석 성공!", "info")

            elif self.stage == "JUDGE":
                self.wave += 1
                self.chairs = []
                self.stage = "MUSIC"
                self.stage_duration = random.uniform(2.0, 3.2)
                self.stage_timer = self.stage_duration

        return self.check_survival_done(dt, players)

    def metric_label(self, player: Player) -> str:
        if player.alive:
            return f"생존 ({player.round_metric:.1f}초)"
        return f"{player.round_metric:.1f}초"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        alive_cnt = sum(1 for p in players if p.alive)
        return {
            "bounds": [self.left, self.top, self.right, self.bottom],
            "wave": self.wave,
            "stage": self.stage,
            "stageTimer": round(max(0.0, self.stage_timer), 1),
            "stageProg": round(
                min(1.0, max(0.0, 1.0 - self.stage_timer / max(0.1, self.stage_duration))),
                2,
            ),
            "nextChairs": self._chair_count_for(alive_cnt),
            "chairs": [
                {
                    "id": ch["id"],
                    "x": ch["x"],
                    "y": ch["y"],
                    "r": ch["r"],
                    "occupied": ch["occupantId"] is not None,
                    "occupantId": ch["occupantId"],
                    "contested": ch["contested"],
                }
                for ch in self.chairs
            ],
        }
