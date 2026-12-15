from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W


class RedLightGame(BaseMiniGame):
    game_id = "red_light"

    def setup(self, players: list[Player]) -> None:
        self.start_x = 85.0
        self.checkpoint_x = 475.0
        self.finish_x = 865.0
        self.top_y = 65.0
        self.bottom_y = WORLD_H - 65.0

        self.light: str = "GREEN"  # GREEN | YELLOW | RED
        self.light_timer: float = random.uniform(0.75, 1.85)
        self.red_started_at: float = -10.0
        self._last_green_tier: str = "mid"
        self.zaps: list[dict[str, Any]] = []

        # Fixed pillars along the track for dodging variety
        self.pillars = [
            {"x": 270.0, "y": 195.0, "r": 25.0},
            {"x": 270.0, "y": 405.0, "r": 25.0},
            {"x": 475.0, "y": 300.0, "r": 28.0},
            {"x": 665.0, "y": 175.0, "r": 25.0},
            {"x": 665.0, "y": 425.0, "r": 25.0},
        ]

        # Line up players at start line
        n = max(1, len(players))
        span = (self.bottom_y - self.top_y) - 70.0
        for idx, p in enumerate(players):
            y = (self.top_y + 35.0) + (span * idx / max(1, n - 1)) if n > 1 else WORLD_H / 2
            p.reset_for_round(self.start_x, y)
            p.checkpoint_x = self.start_x
            p.facing_x = 1.0
            p.facing_y = 0.0
        self._finish_rank_counter = 0

    def _next_green_duration(self) -> float:
        # Unpredictable short fake-outs, medium sprints, and long greedy baits
        if self._last_green_tier == "short":
            weights = (0.18, 0.44, 0.38)
        elif self._last_green_tier == "long":
            weights = (0.45, 0.37, 0.18)
        else:
            weights = (0.34, 0.36, 0.30)
        tier = random.choices(["short", "mid", "long"], weights=weights, k=1)[0]
        self._last_green_tier = tier
        if tier == "short":
            return random.uniform(0.45, 0.85)
        if tier == "mid":
            return random.uniform(1.05, 1.85)
        return random.uniform(2.15, 3.05)

    def _next_yellow_duration(self) -> float:
        tier = random.choices(["snap", "mid", "feint"], weights=(0.42, 0.36, 0.22), k=1)[0]
        if tier == "snap":
            return random.uniform(0.28, 0.42)
        if tier == "mid":
            return random.uniform(0.46, 0.64)
        return random.uniform(0.70, 0.94)

    def _next_red_duration(self) -> float:
        tier = random.choices(["quick", "mid", "stare"], weights=(0.30, 0.40, 0.30), k=1)[0]
        if tier == "quick":
            return random.uniform(0.68, 1.12)
        if tier == "mid":
            return random.uniform(1.30, 2.02)
        return random.uniform(2.25, 3.05)

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt

        # Expire visual zap beams
        self.zaps = [z for z in self.zaps if z["until"] > self.elapsed]

        # Irregular, unpredictable light cycle to keep constant high-tension suspense!
        self.light_timer -= dt
        if self.light_timer <= 0.0:
            if self.light == "GREEN":
                self.light = "YELLOW"
                self.light_timer = self._next_yellow_duration()
                self.emit("light", state="YELLOW")
            elif self.light == "YELLOW":
                self.light = "RED"
                self.light_timer = self._next_red_duration()
                self.red_started_at = self.elapsed
                self.emit("light", state="RED")
            else:
                self.light = "GREEN"
                self.light_timer = self._next_green_duration()
                self.emit("light", state="GREEN")

        allow_dash = self.light == "GREEN"

        for p in players:
            if p.finish_time is not None:
                p.vx *= 0.82
                p.vy *= 0.82
                continue

            self.move_player(
                p,
                dt,
                max_speed=118.0,
                accel=1300.0,
                friction=18.5,  # Ultra-crisp braking for sharp reflex stops!
                dash_speed=235.0,
                dash_duration=0.18,
                dash_cooldown=3.2,
                allow_dash=allow_dash,
            )
            self.clamp_to_rect(p, 52.0, self.top_y, WORLD_W - 40.0, self.bottom_y)
            for pil in self.pillars:
                self.resolve_circle_obstacle(p, pil["x"], pil["y"], pil["r"])

            # Checkpoint pass
            if p.x >= self.checkpoint_x and p.checkpoint_x < self.checkpoint_x:
                p.checkpoint_x = self.checkpoint_x
                self.emit("checkpoint", x=round(p.x, 1), y=round(p.y, 1), pid=p.id)

            # Progress percentage metric (live current track progress)
            progress = max(0.0, min(100.0, (p.x - self.start_x) / (self.finish_x - self.start_x) * 100.0))
            p.round_metric = progress

            # Finish line reached!
            if p.x >= self.finish_x:
                p.finish_time = self.elapsed
                p.round_metric = 100.0
                self._finish_rank_counter += 1
                if self._finish_rank_counter == 1:
                    p.round_bonus += 15
                self.emit("finish", x=round(p.x, 1), y=round(p.y, 1), pid=p.id, name=p.name)
                self.add_feed(
                    f"🏁 {p.name} {self._finish_rank_counter}등 완주! ({self.elapsed:.1f}초)",
                    "win",
                )

        # Resolve bumps only for unfinished players (light collisions)
        racing = [p for p in players if p.finish_time is None]
        self.resolve_player_collisions(racing, base_bump=110.0, dash_knockback=200.0)

        # RED LIGHT detection (0.16s fairness grace for sharp reflex test)
        if self.light == "RED" and (self.elapsed - self.red_started_at) >= 0.16:
            for p in racing:
                if self.elapsed < p.stun_until:
                    continue
                input_mag = math.hypot(p.input_dx, p.input_dy)
                speed = math.hypot(p.vx, p.vy)
                if input_mag > 0.15 or speed > 44.0:
                    # Caught moving! Zap and send back to checkpoint/start
                    self.zaps.append(
                        {
                            "x": round(p.x, 1),
                            "y": round(p.y, 1),
                            "until": self.elapsed + 0.45,
                        }
                    )
                    self.emit("zap", x=round(p.x, 1), y=round(p.y, 1), pid=p.id)
                    back_label = "체크포인트" if p.checkpoint_x >= self.checkpoint_x else "출발선"
                    self.add_feed(f"🚨 {p.name} 적발! {back_label}으로 복귀", "ko")
                    p.x = p.checkpoint_x
                    p.vx = 0.0
                    p.vy = 0.0
                    p.stun_until = self.elapsed + 0.65

        # End when everyone finishes or time is up
        all_finished = all(p.finish_time is not None for p in players)
        if all_finished:
            if self._end_countdown is None:
                self._end_countdown = 1.5
            else:
                self._end_countdown -= dt
                if self._end_countdown <= 0.0:
                    return True
        return self.elapsed >= self.duration

    def sort_key(self, player: Player) -> tuple[Any, ...]:
        if player.finish_time is not None:
            return (2, -player.finish_time, player.round_bonus)
        return (1, player.x, player.round_metric)

    def metric_label(self, player: Player) -> str:
        if player.finish_time is not None:
            return f"완주 {player.finish_time:.1f}초"
        pct = max(0.0, min(99.0, (player.x - self.start_x) / (self.finish_x - self.start_x) * 100.0))
        return f"진행 {pct:.0f}%"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {
            "startX": self.start_x,
            "checkpointX": self.checkpoint_x,
            "finishX": self.finish_x,
            "topY": self.top_y,
            "bottomY": self.bottom_y,
            "light": self.light,
            "pillars": self.pillars,
            "zaps": [[z["x"], z["y"]] for z in self.zaps],
        }
